// The worktrees a session holds (D-8782): they moved from the fleet list's rows to the session's own details, with the row's
// words and its three controls (Keep worktree, Attach to…, Not delegated), going through the same doors and refusals; since
// desktop polish wave 231 (spec 2026-11-29 §2.8) the overview card's Worktrees section draws them (`WorktreesSection`), not
// the Session section's details. The words are `delegationWords.ts`'s and the controls `WorktreeControls`'; this draws what
// they say and decides nothing.
//
// Each worktree is ONE row, like a list row (wave 231): an icon, its short name (`worktreeShortName`, the last part of its
// path), cut with an ellipsis by the card's stylesheet, and its controls at the row's end, drawn small. After the name, small,
// the row draws the warnings a touch screen cannot hover for (`worktreeRestMarks`, review fix round 1 F1): `inferred` when
// nothing upstream confirms the link, and until when the worktree is kept. Every other word the old line said (what made it,
// its full path, `via` its worker, its disposition, the other project whose code it is, the inferred and Bash-call chips with
// their explanations: the full Bash call id, and how the link was inferred) is said on hover (`title`) and opens below the
// row on a tap, a click, Enter or Space on its name, which is a real button (`aria-expanded`), as the header's title is since
// wave 229; the same control closes it. The row's accessible name holds those words too, and while the row is closed a
// screen reader reads them in the row. A row opened on one session is closed on another. A row says no liveness word
// (session helpers H3, D-8875; spec §4.4); a presence on disk not measured is said once, above the rows.
import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '@ccrc/ui';
import { WorktreeControls } from '../fleet/WorktreeControls';
import { workingOnCard } from '../fleet/fleetTree';
import type { SessionWorktree } from '../fleet/sessionWorktrees';
import {
  creatorChip, inferredChip, offerOf, presenceUnmeasured, presenceWord, worktreeControls, worktreeLine, worktreeRestMarks,
  worktreeStateParts,
} from '../fleet/delegationWords';
import { worktreeShortName } from '../inspector/overviewWords';

/** Every word a worktree's row says beyond its short name, in the old line's order: what made it, its path, `via` its worker,
 *  its disposition, the other project whose code it is, then its chips; and each chip's explanation, which the old line said
 *  on hover (the full Bash call id; how the link was inferred). */
function rowWords(sw: SessionWorktree, project: string, now: number): {
  words: readonly string[]; details: readonly string[]; path: string;
} {
  const { lease: l, viaLabel } = sw;
  const w = worktreeLine(l, viaLabel, workingOnCard({ project: l.project }, project));
  const chips = [inferredChip(l), creatorChip(l)].flatMap((c) => (c === null ? [] : [c]));
  const other = w.sourceProject === null ? [] : [`works on ${w.sourceProject}’s code`];
  const said = [...w.parts, ...worktreeStateParts(l, now), ...other];
  return {
    // The row's words, the chips' as they read on the row.
    words: [...said, ...chips.map((c) => c.text)],
    // The same words with each chip explained, for the hover text and the opened details (F4).
    details: [...said, ...chips.map((c) => `${c.text}: ${c.title}`)],
    path: w.title,
  };
}

/** The session's worktrees, one row each, in a list the Worktrees section names (`listId`, its See all's target). `getHeading`
 *  is where the focus goes when a row leaves, or loses its controls, while one of them or its name holds it: the section's own
 *  heading while the section stays, else the overview card (`WorktreesSection`). `sessionId` is whose rows these are: a row
 *  opened on one session is closed on another. Nothing when it holds none. */
export function SessionWorktrees({ worktrees, project, sessionId, nowMs, listId, getHeading }: {
  worktrees: readonly SessionWorktree[];
  /** This session's project: a worktree of another project's code says so, as the fleet row did. */
  project: string;
  sessionId: string;
  nowMs?: number;
  listId?: string;
  getHeading: () => HTMLElement | null;
}): ReactNode {
  // Read through a ref, never a closure: a control registers its leave-time hand-off once, at mount, so a prop read there would
  // be the first render's (review 2995 F2).
  const heading = useRef(getHeading);
  heading.current = getHeading;
  // The rows shown whole, and on which session: another session's are closed.
  const [opened, setOpened] = useState<{ session: string; ids: ReadonlySet<string> }>({ session: sessionId, ids: new Set() });
  const openIds = opened.session === sessionId ? opened.ids : NONE;
  const toggle = (leaseId: string): void => setOpened((o) => {
    const ids = new Set(o.session === sessionId ? o.ids : NONE);
    if (ids.has(leaseId)) ids.delete(leaseId);
    else ids.add(leaseId);
    return { session: sessionId, ids };
  });
  if (worktrees.length === 0) return null;
  const now = nowMs ?? Date.now();
  // The presence on disk the wire did not measure, said once above the rows (spec §4.4), in the Archive's words and by its
  // count (`presenceWord`, `presenceUnmeasured`).
  const presence = presenceWord(presenceUnmeasured(worktrees.map(({ lease: l }) => l)));
  return (
    <>
      {presence !== null && <p className="sess-worktrees-presence" data-presence="">{presence}</p>}
      <ul className="sess-worktrees" id={listId}>
        {worktrees.map((sw) => (
          <WorktreeRow key={sw.lease.leaseId} sw={sw} project={project} now={now} open={openIds.has(sw.lease.leaseId)}
            onToggle={() => toggle(sw.lease.leaseId)} getHeading={() => heading.current()} />
        ))}
      </ul>
    </>
  );
}

const NONE: ReadonlySet<string> = new Set();

function WorktreeRow({ sw, project, now, open, onToggle, getHeading }: {
  sw: SessionWorktree; project: string; now: number; open: boolean; onToggle: () => void;
  getHeading: () => HTMLElement | null;
}): ReactNode {
  const { lease: l, attachLabel } = sw;
  const detailsId = useId();
  const marksId = useId();
  const name = useRef<HTMLButtonElement>(null);
  const read = useRef(getHeading);
  read.current = getHeading;
  // The row leaves while its name holds the focus: the focus goes where a leaving control's goes (`getHeading`), never the body.
  useLayoutEffect(() => () => {
    if (name.current !== null && name.current === document.activeElement) read.current()?.focus({ preventScroll: true });
  }, []);
  const { words, details, path } = rowWords(sw, project, now);
  const label = words.join(' · ');
  const marks = worktreeRestMarks(l, now);
  // D-6999: the chips are words, never colour alone, and nothing acts on the row but the operator's own tap (PR10). A
  // row from an older server (without PR7's fields) adds no word and no control (W5-U10).
  const controls = worktreeControls(l, attachLabel);
  // Review 4902 F3 (wave 232): the marks describe the name button, so the Tab path, where the button is all a screen reader
  // announces, hears them too. A description may point at `aria-hidden` content, so browse order still reads them once.
  const markIds = marks.map((_, i) => `${marksId}-${i}`);
  return (
    <li className="sess-worktree" title={details.join(' · ')} aria-label={label} data-path={path}
      data-open={open ? 'true' : 'false'}>
      <Icon name="folder-code" className="sess-worktree-icon" />
      <button type="button" ref={name} className="sess-worktree-name" aria-expanded={open} aria-controls={detailsId}
        aria-describedby={markIds.length === 0 ? undefined : markIds.join(' ')} onClick={onToggle}>
        {worktreeShortName(path)}
      </button>
      {/* Review 4902 F4 (wave 232): the details come straight after the name in reading order, so Enter then read-on says
          them before the row's controls; the stylesheet draws them on the row's last line (`order`). */}
      <div className="sess-worktree-details" id={detailsId} hidden={!open}>
        {open && details.map((word, i) => <span key={i} className="sess-worktree-detail">{word}</span>)}
      </div>
      {/* Drawn for the eye: a screen reader reads the same words among the row's own, once. */}
      {marks.map((m, i) => <span key={m} id={markIds[i]} className="sess-worktree-mark" aria-hidden="true">{m}</span>)}
      {!open && (
        <span className="sr-only">
          {words.map((word, i) => (
            <Fragment key={i}>{i === 0 ? null : ' · '}<span className="sess-worktree-word">{word}</span></Fragment>
          ))}
        </span>
      )}
      {controls !== null && <WorktreeControls leaseId={l.leaseId} worktree={l.adminRecord} controls={controls}
        offer={offerOf(l.leaseId, controls, l)} nowMs={now} getHeading={() => read.current()} />}
    </li>
  );
}
