// The live artifact links, listed with Revoke and Revoke all (X5 A5.3; spec 2026-11-19 §3.3 "Revocation" and "Re-hand"). Ring L4: it
// draws the store's live rows and calls the two revoke doors; every choice (which rows, the words, the times, the sentence of a
// refusal) is `listWords.ts`'s. With a `scope` it lists that one page's rows (Page details); without one, every live row on the box
// (the Docs index). It draws nothing until the availability read is ok, and nothing when no row is left to show. On mount it asks the
// store to read again when the list it holds is older than `ARTIFACT_LIST_FRESH_MS`.
// NEVER a URL: a row shows its page, short id, version, times, windows and outside-host count, and the component draws no anchor, no
// token and no Copy control, because a link is not meant to travel (spec §3.3). Revoke ends one capability and Revoke all every one
// on the box (also those another page's list shows); each then reads the list again, and a refused or failed revoke keeps the rows
// and says one sentence in a status line that stays mounted, so a screen reader hears the change. When the store could not read the
// list again (`stale`) the rows stay as last read, with their Revoke, and one plain sentence under the heading says so; it is not
// the status line, so a revoke tap never clears it, and the next good read does. A stale list is drawn even with no row in scope
// (the sentence and Revoke all stay), drops the "in all" count (it would be short), and lists, after the rows, every capability this
// console minted that the list last read lacks (`artifactUnlisted`), by page and short id with its own Revoke and never its URL.
// The revoke under way and a failed revoke's sentence are NOT this component's state: the artifact store runs the revoke and holds
// both by this list's key (the page's `artifactPageKey`, or one fixed key for the unscoped list), and the list only shows them
// (Revoke and Revoke all disabled, the sentence in the status line). The reason is the desk: the Docs page's Page details panel
// mounts this list only while it is open, so a revoke started there must outlive the list. Closed and opened again, the list finds
// the revoke still under way, with its buttons disabled and no second request possible, or the sentence a failure left; a
// success while it was closed has already read the list again. A tap while that key's revoke is under way is ignored by the
// store, in the tap's own tick, since the disabled state only lands with the next render. One page's revoke shows on no other
// page's list. After a revoke that ended, a list still mounted moves focus to its heading, which the dropped row's button no
// longer holds.
import { useContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { Button, useNow } from '@overlord/ui';
import type { ArtifactRow } from '../../../../shared/artifacts';
import { fillSentence } from '../docsText';
import type { ArtifactAnswer, ArtifactKnown } from './tier';
import {
  ARTIFACT_LIST_FRESH_MS, ARTIFACT_LIST_TEXT, artifactNamesProject, artifactPageName, artifactRevokeLabel,
  artifactRowsFor, artifactShortId, artifactUnlisted, artifactWhen, type ArtifactListScope,
} from './listWords';
import { ARTIFACT_INDEX_KEY, ArtifactDoorsContext, artifactPageKey, useArtifactPageStay, useArtifacts } from './useArtifacts';

/** How often the relative times are drawn again: a minute is the finest word they hold. */
const TICK_MS = 60000;

/** One row's layout, the same for a live row and an unlisted one. */
const ROW_CLASS = 'grid gap-[var(--sp-1)]';

function RowView(p: {
  readonly row: ArtifactRow; readonly now: number; readonly named: boolean; readonly busy: boolean; readonly onRevoke: () => void;
}): ReactNode {
  const { row } = p;
  const when = artifactWhen(row, p.now);
  return (
    <li className={ROW_CLASS}>
      <span className="docs-row-name">{artifactPageName(row)}</span>
      {p.named && <span className="docs-row-note">{row.project}</span>}
      <span className="docs-row-note">{fillSentence(ARTIFACT_LIST_TEXT.id, { id: artifactShortId(row) })}</span>
      <span className="docs-row-note">{fillSentence(ARTIFACT_LIST_TEXT.pinned, { pin: row.pinLabel })}</span>
      <span className="docs-row-note">{when.minted}</span>
      <span className="docs-row-note">{when.last}</span>
      <span className="docs-row-note">{when.expires}</span>
      <span className="docs-row-note">
        {row.windows ? ARTIFACT_LIST_TEXT.windowsAllowed : ARTIFACT_LIST_TEXT.windowsClosed}
        {' · '}
        {fillSentence(ARTIFACT_LIST_TEXT.hosts, { n: row.origins.length })}
      </span>
      <Button variant="ghost" size="fit" disabled={p.busy} onClick={p.onRevoke} aria-label={artifactRevokeLabel(row, p.named)}>
        {ARTIFACT_LIST_TEXT.revoke}
      </Button>
    </li>
  );
}

/** A capability this console minted that the stale list does not hold: its page, short id and a note, with its own Revoke. */
function UnlistedView(p: {
  readonly known: ArtifactKnown; readonly named: boolean; readonly busy: boolean; readonly onRevoke: () => void;
}): ReactNode {
  const { known } = p;
  return (
    <li className={ROW_CLASS}>
      <span className="docs-row-name">{artifactPageName(known)}</span>
      {p.named && <span className="docs-row-note">{known.project}</span>}
      <span className="docs-row-note">{fillSentence(ARTIFACT_LIST_TEXT.id, { id: artifactShortId(known) })}</span>
      <span className="docs-row-note">{ARTIFACT_LIST_TEXT.unlisted}</span>
      <Button variant="ghost" size="fit" disabled={p.busy} onClick={p.onRevoke} aria-label={artifactRevokeLabel(known, p.named)}>
        {ARTIFACT_LIST_TEXT.revoke}
      </Button>
    </li>
  );
}

export function ArtifactList(p: { readonly scope?: ArtifactListScope }): ReactNode {
  const { state, ensureFresh, forgetKnown, forgetAllKnown, revoke } = useArtifacts();
  // The index's list is mounted for the whole stay on the Docs index, so it holds that stay itself: leaving the index forgets its
  // failed Revoke's sentence (review 4798 F6). A page's list does not: the Docs head holds the page's stay, and the panel's list
  // comes and goes with the panel inside it.
  useArtifactPageStay(p.scope === undefined ? ARTIFACT_INDEX_KEY : null);
  const doors = useContext(ArtifactDoorsContext);
  const now = useNow(TICK_MS);
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ensureFresh(ARTIFACT_LIST_FRESH_MS); }, [ensureFresh]);
  if (state.list.s !== 'ok') return null;
  const live = state.list.live;
  const rows = artifactRowsFor(live, p.scope);
  const stale = state.list.stale;
  if (rows.length === 0 && !stale) return null;
  // While the list is stale it may lack a link this console minted: those are listed too, until a good read settles them.
  const unlisted = stale ? artifactUnlisted(state.known, live, p.scope) : [];

  // The revoke under way and its failure sentence are the store's, by this list's key: the list only shows them.
  const key = p.scope === undefined ? ARTIFACT_INDEX_KEY : artifactPageKey(p.scope.project, p.scope.section, p.scope.path);
  const busy = state.revoking[key]?.busy ?? false;
  const said = state.revoking[key]?.said ?? null;
  /** Asks the store to run one revoke door; when it ended and this list is still mounted, focus moves to the heading (`ref` is
   *  null once the list has unmounted). */
  const run = async (door: () => Promise<ArtifactAnswer<unknown>>, plain: string, ended: () => void): Promise<void> => {
    if (await revoke(key, door, plain, ended)) heading.current?.focus();
  };

  const named = artifactNamesProject(p.scope);
  return (
    <section className="grid gap-[var(--sp-2)]" aria-labelledby={headingId}>
      <h2 id={headingId} ref={heading} tabIndex={-1} className="docs-note">{ARTIFACT_LIST_TEXT.heading}</h2>
      {stale && <p className="docs-note">{ARTIFACT_LIST_TEXT.stale}</p>}
      <ul className="docs-rows gap-[var(--sp-2)]">
        {rows.map((row) => (
          <RowView
            key={row.id} row={row} now={now} named={named} busy={busy}
            onRevoke={() => void run(() => doors.revoke(row.id), ARTIFACT_LIST_TEXT.failed, () => forgetKnown(row.id))}
          />
        ))}
        {unlisted.map((k) => (
          <UnlistedView
            key={k.id} known={k} named={named} busy={busy}
            onRevoke={() => void run(() => doors.revoke(k.id), ARTIFACT_LIST_TEXT.failed, () => forgetKnown(k.id))}
          />
        ))}
      </ul>
      <p className="docs-note" role="status">{said ?? ''}</p>
      {!stale && <p className="docs-note">{fillSentence(ARTIFACT_LIST_TEXT.revokeAllNote, { n: live.length })}</p>}
      <Button
        variant="ghost" size="fit" disabled={busy} aria-label={ARTIFACT_LIST_TEXT.revokeAllLabel}
        onClick={() => void run(() => doors.revokeAll(), ARTIFACT_LIST_TEXT.failedAll, forgetAllKnown)}
      >
        {ARTIFACT_LIST_TEXT.revokeAll}
      </Button>
    </section>
  );
}
