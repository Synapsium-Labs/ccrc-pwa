// The programme screen's key documents panel (desktop polish wave 239; the Docs reader's hand-over for the programme card,
// design 2026-12-03 section 7). Ring L4: the read hook and the panel it draws. `programmeDocsWords.ts` decides every word, the
// project, the ask again and what each read draws; this file reads and draws.
//
// THE READ. The Docs reader's programme read, through its own client (`api.docs.programme`), always at the default view, shaped
// by the reader's helper (`programmeKeyDocs`, `shared/docs.ts`). The screen holds the hook, not the Work map tab, which mounts
// only while it is shown: so one read when the screen mounts (or the programme or its project changes) and one more on the
// screen's Refresh, none on a tab switch, and no polling. A `programme-elsewhere` failure that names a project is asked again
// once, in that project, and the second answer is shown whatever it is.
//
// DISPLAY ONLY. This is the one coordination-context file on the single-definition guard's display list for the Docs reader's
// ledger list: it shows the documents and See all, and decides nothing from them. No run, gate, ask or mail turns on them.
//
// THE FOLD is the Work map's own fold memory (`workTreeFolds.ts`), per programme, under one reserved row key no tree row takes.
// Folded by default. The fold head is the tree's `FoldHead`; the links go through `useTabLink`, the screen's Docs navigation,
// so a plain click opens the screen's Docs drawer as the goals' Spec link does.
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { cn } from '@overlord/ui';
import { programmeKeyDocs } from '../../../shared/docs';
import type { DocsProgrammeAnswer } from '../docs/failures';
import { programmeWordOf } from '../docs/programmeList';
import { api } from '../lib/api';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { useTabLink } from '../lib/useTabLink';
import { askAgainIn, docRowFact, docsPanelView, type KeyDocsRead } from './programmeDocsWords';
import { FoldHead } from './WorkMapTab';
import { foldsFor, rememberFold } from './workTreeFolds';

/** The panel's row in the Work map's fold memory. Tree rows start `phase:`, `epic:`, `cp:`, `other:`, `ticket:`, `group:` or
 *  `done:`, so none can take it. */
export const DOCS_FOLD_KEY = 'panel:documents';

/** One programme read in one project, at the default view. A test hands its own. */
export type KeyDocsReader = (project: string, slug: string) => Promise<DocsProgrammeAnswer>;
const readKeyDocs: KeyDocsReader = (project, slug) => api.docs.programme(project, slug, null);

const READING: KeyDocsRead = { s: 'reading' };
const NO_PROJECT: KeyDocsRead = { s: 'no-project' };
const MALFORMED: KeyDocsRead = { s: 'failed', word: programmeWordOf({ s: 'unexpected-response', status: 200, contentType: 'application/json' }) };

/** An answer as the panel holds it: the helper's shape for an ok answer, or the word of a not-ok one. */
function readOf(answer: DocsProgrammeAnswer): KeyDocsRead {
  if (answer.s !== 'ok') return { s: 'failed', word: programmeWordOf(answer) };
  const view = programmeKeyDocs(answer.value);
  return view.ok ? { s: 'shown', view } : { s: 'failed', word: view.failure.failure };
}

/** The programme's key documents. `ready` is false until the screen has heard everything the project choice reads: the runs,
 *  and with no home project the sessions and the programmes row (answered in any way), so the project is known or known to be
 *  missing, and the panel says reading until then; `epoch` is the screen's Refresh count. A Refresh keeps the last answer drawn until the new one arrives; an answer
 *  read for another programme or project is never drawn. */
export function useProgrammeKeyDocs({ slug, project, ready, epoch, reader = readKeyDocs }: {
  slug: string; project: string | null; ready: boolean; epoch: number; reader?: KeyDocsReader;
}): KeyDocsRead {
  const [held, setHeld] = useState<{ at: string; read: KeyDocsRead } | null>(null);
  const at = `${slug}\n${project ?? ''}`;
  useEffect(() => {
    if (!ready || project === null) return;
    let live = true;
    void (async () => {
      let answer: DocsProgrammeAnswer;
      try {
        answer = await reader(project, slug);
        const again = answer.s === 'failed' ? askAgainIn(answer.body, 1) : null;
        // Asked again only while this read is still the panel's: an unmounted panel, or one moved to another programme,
        // project or Refresh, sends nothing more.
        if (again !== null) {
          if (!live) return;
          answer = await reader(again, slug);
        }
      } catch {
        // The client never throws for a failure; a throw is the link's, and reads as one.
        answer = { s: 'unreachable' };
      }
      let read: KeyDocsRead;
      try {
        read = readOf(answer);
      } catch {
        // An ok answer the helper cannot shape (a malformed programme) is a failed read with the client's word for an answer
        // it cannot read, never a panel left reading for good.
        read = MALFORMED;
      }
      if (live) setHeld({ at, read });
    })();
    return () => { live = false; };
  }, [at, slug, project, ready, epoch, reader]);
  if (!ready) return READING;
  if (project === null) return NO_PROJECT;
  return held !== null && held.at === at ? held.read : READING;
}

/** The panel's fold for one programme: the stored choice, else folded; each toggle is written to the Work map's memory (a write
 *  the store refuses still folds for the visit). */
function useDocsFold(slug: string): [open: boolean, toggle: () => void] {
  const storedOpen = (s: string): boolean => foldsFor(s).get(DOCS_FOLD_KEY) ?? false;
  const [held, setHeld] = useState(() => ({ slug, open: storedOpen(slug) }));
  const open = held.slug === slug ? held.open : storedOpen(slug);
  const toggle = useCallback(() => {
    rememberFold(slug, DOCS_FOLD_KEY, !open);
    setHeld({ slug, open: !open });
  }, [slug, open]);
  return [open, toggle];
}

/** The panel: a fold head with the title and the count; open, the key documents under their group words, or the state's
 *  sentence, then See all on an ok answer. */
export function ProgrammeDocsPanel({ slug, read }: { slug: string; read: KeyDocsRead }): ReactNode {
  const [open, toggle] = useDocsFold(slug);
  const view = docsPanelView(read);
  const link = useTabLink();
  const regionId = useId();
  const body = view.body;
  const seeAll = view.seeAll === null ? null : { label: view.seeAll.label, ...link(view.seeAll.href) };
  return (
    <section className="pw-docs" data-docs={body.kind === 'list' ? 'list' : body.state}>
      <h2 className="pw-docs-head">
        <FoldHead rowKey={DOCS_FOLD_KEY} open={open} onToggle={toggle} regionId={regionId}>
          <span className="pw-title">{view.title}</span>
          {view.count !== null && <span className="pw-right">{view.count}</span>}
        </FoldHead>
      </h2>
      {open && (
        <div id={regionId} className="pw-docs-body">
          {body.kind === 'note' && (
            <p className="pw-docs-note" {...(body.state === 'failed' ? { 'data-word': body.word } : {})}>{body.sentence}</p>
          )}
          {body.kind === 'list' && body.groups.map((g) => (
            <div key={g.word} className="pw-docs-group" data-group={g.word}>
              <h3 className="pw-docs-word pw-kind">{g.word}</h3>
              <ul className="pw-docs-rows">
                {g.docs.map((d) => {
                  const fact = docRowFact(d.where);
                  const to = d.href === null ? null : link(d.href);
                  return (
                    <li key={`${d.section}/${d.path}`} className="pw-docs-row" data-doc={`${d.section}/${d.path}`}>
                      {/* A link that stands alone is a control: `buttonVariants` on an anchor (`GHOST_ANCHOR`), never a bare
                          TextLink; the same for See all below. Its `href` is written out, so the control census counts it. */}
                      {to === null ? <span className="pw-title">{d.title}</span>
                        : <a href={to.href} onClick={to.onClick} className={cn(GHOST_ANCHOR, 'pw-docs-link')}>{d.title}</a>}
                      {d.date !== null && <span className="pw-kind">{d.date}</span>}
                      {fact !== null && <span className="pw-kind">{fact}</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {seeAll !== null && (
            <a href={seeAll.href} onClick={seeAll.onClick} className={cn(GHOST_ANCHOR, 'pw-docs-link', 'pw-docs-all')}>
              {seeAll.label}
            </a>
          )}
        </div>
      )}
    </section>
  );
}
