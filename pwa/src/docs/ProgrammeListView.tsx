// The programme list (W98 build 3, Tasks 3.3 and 3.4; design 2026-12-03 sections 4.3 and 6): a path page in `programs` that
// `programmePageOf` decided is a programme, drawn from the read's slot. In order: the small word above the programme's name (an `h1`
// that takes focus by script), the count line and the notes under it, then each group as an `h2` and its rows. A row that opens is
// `DocLinkRow` (the tree view's one row renderer, with its marks and its own title); a switched-off row is a `docs-row-off` `div`
// with its note, no link and no tab stop. Loading is the screen's own loading line; a failure is the arm's sentence and its one
// action, or `DocsFailureView` for a word the programme read has no row for.
//
// It decides nothing: every word, address, mark, line, action and focus target is `programmeList.ts`'s (L1); this draws them. The
// two redirects (rows 6 and 9) are the screen's, whose chain they join. Ring L4 delivery.
//
// THE FOCUS RECORD (design 6.4, N21). A row's plain click writes `{ [PROGRAMME_FOCUS_KEY]: href }` into the current entry through the
// Docs host BEFORE the follow, so the record lands on the entry being left (the follow then pushes the next one). On mount, and at
// each `arrival` (the drawer's Previous), once the list is drawn, `programmeListFocus` says where focus goes: the recorded row, the
// heading, or nowhere; once per arrival, never on a render.
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@overlord/ui';
import type { DocsPageLocation } from '../../../shared/docs';
import { useDocsHost } from './browserDocsHost';
import { DocLinkRow, DocsPageLink } from './DocsTreeView';
import { DocsFailureView } from './DocsFailureView';
import { DOCS_BANNER_TEXT, DOCS_VIEW_TEXT } from './docsText';
import { leafName } from './docsTree';
import type { DocsNotOk } from './failures';
import {
  PROGRAMME_FOCUS_KEY, PROGRAMME_LIST_TEXT, programmeFailureView, programmeGroupHeading, programmeListFocus, programmeListLines,
  programmeRowView, programmeWordOf, type ProgrammeFailureView, type ProgrammeView,
} from './programmeList';
import type { ProgrammeReadState } from './useProgrammeRead';

type PathPage = DocsPageLocation & { kind: 'path' };

export interface ProgrammeListViewProps {
  readonly page: PathPage;
  /** What `programmePageOf` answered: the slug (the page's own path) and the name built from it. */
  readonly programme: { readonly slug: string; readonly name: string };
  /** The read's slot, with its Retry. */
  readonly read: { readonly state: ProgrammeReadState; readonly retry: () => void };
  /** Where the list is drawn: the focus decision reads it (design 6.4). */
  readonly surface: 'page' | 'drawer';
  /** The screen's `arrival` (the drawer's Previous count): focus is decided again at each rise. */
  readonly arrival?: number;
  /** The project refresh the screen already has (the freshness chip's tap). */
  readonly refresh: () => void;
}

/** A programme read that failed: what `programmeFailureView` says to draw. `docs`: the reader's ordinary failure view, with its
 *  Retry where the word's class has one. `arm`: the programme read's own sentence and its one action. */
function ProgrammeFailure(p: ProgrammeListViewProps & { readonly notOk: DocsNotOk; readonly view: ProgrammeView }): ReactNode {
  const { notOk } = p;
  const word = programmeWordOf(notOk);
  const why = notOk.s === 'failed' ? notOk.body.why : undefined;
  const fv: ProgrammeFailureView = programmeFailureView(
    word, why, p.view, { ...(notOk.s === 'failed' ? { context: notOk.body } : {}), name: p.programme.name }, p.page,
  );
  if (fv.draw === 'docs') return <DocsFailureView answer={notOk} onRetry={p.read.retry} />;
  let action: ReactNode = null;
  switch (fv.action) {
    case null:
      break;
    case 'refresh':
      action = <Button variant="ghost" className="docs-fail-action" onClick={p.refresh}>{PROGRAMME_LIST_TEXT.refresh}</Button>;
      break;
    case 'retry':
      action = <Button variant="ghost" className="docs-fail-action" onClick={p.read.retry}>{DOCS_BANNER_TEXT.retry}</Button>;
      break;
    default:
      action = fv.href === null || fv.linkText === null ? null : (
        <DocsPageLink className="docs-hint-link" href={fv.href}>{fv.linkText}</DocsPageLink>
      );
  }
  return (
    <section className="docs-fail docs-programme-failure" role="alert" data-state={notOk.s}>
      <p className="docs-fail-sentence">{fv.sentence}</p>
      {action !== null && <div className="docs-fail-actions">{action}</div>}
    </section>
  );
}

export function ProgrammeListView(p: ProgrammeListViewProps): ReactNode {
  const { page, programme, read, surface } = p;
  const host = useDocsHost();
  const view: ProgrammeView = page.ref === null ? 'default' : 'ref';
  const state = read.state;
  const answer = state.s === 'ok' ? state.answer : null;
  const groups = answer === null
    ? []
    : answer.groups.map((g) => ({ group: g, rows: g.entries.map((e) => programmeRowView(e, page, view)) }));

  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The arrival the focus was last decided for: once per mount and per rise of the count, whatever re-renders in between.
  const decidedFor = useRef<string | null>(null);
  const arrival = String(p.arrival ?? 0);
  useEffect(() => {
    if (answer === null || decidedFor.current === arrival) return;
    decidedFor.current = arrival;
    const hrefs = groups.flatMap((g) => g.rows.flatMap((r) => (r.kind === 'link' ? [r.href] : [])));
    const target = programmeListFocus(host.entryState()[PROGRAMME_FOCUS_KEY], hrefs, surface);
    if (target.kind === 'heading') {
      // In view as well as focused (wave 126, review 5010 A5): a phone's Back restores the window's scroll far down the list after
      // the page is drawn, so the heading focus would sit out of sight. It is brought into view after that restore.
      const h = headingRef.current;
      h?.focus();
      if (h !== null) requestAnimationFrame(() => { if (document.activeElement === h) h.scrollIntoView({ block: 'nearest' }); });
    } else if (target.kind === 'row') {
      const links = listRef.current?.querySelectorAll<HTMLAnchorElement>('a.docs-row') ?? [];
      for (const a of links) {
        if (a.getAttribute('href') === target.href) { a.focus(); break; }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `groups` is derived from `answer`, which is the dependency
  }, [answer, arrival, host, surface]);

  if (state.s === 'loading') return <p className="docs-loading">{DOCS_VIEW_TEXT.loading}</p>;
  if (state.s !== 'ok') return <ProgrammeFailure {...p} notOk={state} view={view} />;

  const lines = programmeListLines(state.answer);
  return (
    <div className="docs-programme" ref={listRef}>
      <p className="docs-programme-eyebrow docs-row-note">{PROGRAMME_LIST_TEXT.eyebrow}</p>
      <h1 ref={headingRef} tabIndex={-1} className="docs-programme-name docs-row-name">{programme.name}</h1>
      <p className="docs-note docs-programme-count">{lines.count}</p>
      {lines.notes.map((n) => (
        <div key={n.text} className="docs-programme-notes">
          <p className="docs-note docs-programme-note">{n.text}</p>
          {n.retry && <Button variant="ghost" className="docs-fail-action" onClick={read.retry}>{DOCS_BANNER_TEXT.retry}</Button>}
        </div>
      ))}
      {groups.map((g) => (
        <div key={g.group.group} className="docs-programme-group">
          <h2 className="docs-programme-group-name docs-row-name">{programmeGroupHeading(g.group)}</h2>
          <ul className="docs-rows">
            {g.rows.map((r, i) => {
              const e = g.group.entries[i]!;
              return (
                <li key={`${e.section}\u0000${e.path}`}>
                  {r.kind === 'link' ? (
                    <DocLinkRow
                      href={r.href} name={leafName(r.detail)} detail={r.detail} words={{ title: r.title, date: r.date }}
                      marks={r.marks} beforeFollow={() => { host.setEntryState({ [PROGRAMME_FOCUS_KEY]: r.href }); }}
                    />
                  ) : (
                    <div className="docs-row docs-row-off" title={r.detail}>
                      <span className="docs-row-name">{r.title}</span>
                      {r.date !== null && <> <span className="docs-row-note">{r.date}</span></>}
                      {' '}<span className="docs-row-note">{r.note}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
