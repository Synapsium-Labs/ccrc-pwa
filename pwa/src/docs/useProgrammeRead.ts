// The programme list's read slot (W98 build 3, Task 3.3; design 2026-12-03 sections 4.3, 5.7 and 6.3). One `programme` read per
// (project, slug, ref, tree answer): the key holds the tree answer the page was decided from, so a Refresh (a new listing) is a new
// read and nothing else is. A slot is `loading`, `ok` with the answer, or a `DocsNotOk`; `retry` asks the current key again. A
// loader with no `programme` member asks nothing and the slot is `null`: the screen then draws today's directory page.
//
// An auto-class word (`docsRetryPlan`'s `auto`) is read once more after its wait, once per key and visit, as the tree's and the
// where ask's are (`useDocsVisit`, `useDocsWhere`); the second failure stays and shows Retry. A request starts from an effect or a
// handler, never from render. A loader never rejects for a docs word, only for a defect: such a rejection ends the one ask as an
// `unreachable` answer (so it is never a loop) and surfaces, as the where slot's does. Ring L4 delivery: it asks and holds, and
// decides no word (`programmeList.ts` says what an answer means).
import { useEffect, useReducer, useRef } from 'react';
import { docsRefText, type DocsPageLocation, type DocsProgrammeOk } from '../../../shared/docs';
import { onAuthRegained } from '../lib/auth';
import { docsRetryPlan, type DocsNotOk, type DocsProgrammeLoader } from './failures';

/** What the slot holds for a key: the read is out, its answer, or why there is none. */
export type ProgrammeReadState = { readonly s: 'loading' } | { readonly s: 'ok'; readonly answer: DocsProgrammeOk } | DocsNotOk;

/** The slot as the view reads it: `state` is `null` when nothing is asked (no page, no slug, or a loader with no `programme`). */
export interface ProgrammeRead {
  readonly state: ProgrammeReadState | null;
  /** Ask the current key again: a failed read is replaced by the loading state, an ok list stays on screen until the new answer. */
  retry(): void;
}

type PathPage = DocsPageLocation & { kind: 'path' };

const NUL = '\u0000';

/** One read's key: the project, the slug, the ref as the page names it, and the tree answer the page was decided from. */
function readKey(page: PathPage, slug: string, treeKey: string): string {
  return [page.project, slug, page.ref === null ? '' : docsRefText(page.ref), treeKey].join(NUL);
}

export function useProgrammeRead(
  page: PathPage | null, slug: string | null, loaders: Partial<DocsProgrammeLoader>, treeKey: string,
): ProgrammeRead {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const latest = useRef({ page, slug, loaders, treeKey });
  latest.current = { page, slug, loaders, treeKey };
  const entries = useRef(new Map<string, ProgrammeReadState>());
  const inflight = useRef(new Set<string>());
  const retried = useRef(new Set<string>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const alive = useRef(false);

  /** The key of what is asked now, or null when nothing is. */
  const currentKey = (): string | null => {
    const l = latest.current;
    return l.page === null || l.slug === null || l.loaders.programme === undefined ? null : readKey(l.page, l.slug, l.treeKey);
  };

  const fetchNow = (key: string): void => {
    const l = latest.current;
    const read = l.loaders.programme;
    if (l.page === null || l.slug === null || read === undefined || inflight.current.has(key)) return;
    inflight.current.add(key);
    const ref = l.page.ref;
    const project = l.page.project;
    const slugNow = l.slug;
    const settle = (state: ProgrammeReadState): void => {
      inflight.current.delete(key);
      entries.current.set(key, state);
      if (state.s === 'failed' && !retried.current.has(key)) {
        const plan = docsRetryPlan(state.body);
        if (plan.kind === 'auto') {
          retried.current.add(key);
          const t = setTimeout(() => {
            timers.current.delete(t);
            // Only the failure this timer was set for: a Retry since then has put another state in its place.
            if (!alive.current || entries.current.get(key) !== state) return;
            entries.current.set(key, { s: 'loading' });
            fetchNow(key);
            bump();
          }, plan.afterMs);
          timers.current.add(t);
        }
      }
      if (alive.current) bump();
    };
    void read.call(l.loaders, project, slugNow, ref).then(
      (a) => { settle(a.s === 'ok' ? { s: 'ok', answer: a.value.programme } : a); },
      (err: unknown) => {
        // The entry is the mark that the one ask was made: a loader that rejects ends it as an unreachable answer, never a loop.
        settle({ s: 'unreachable' });
        throw err;
      },
    );
  };

  useEffect(() => {
    alive.current = true;
    // A sign-in that comes back ends the reads refused for want of it: they are asked again by the next render.
    const unsubscribe = onAuthRegained(() => {
      let dropped = false;
      for (const [k, e] of entries.current) {
        if (e.s === 'auth') { entries.current.delete(k); dropped = true; }
      }
      if (dropped) bump();
    });
    const pending = timers.current;
    return () => {
      alive.current = false;
      unsubscribe();
      for (const t of pending) clearTimeout(t);
      pending.clear();
    };
  }, []);

  const key = currentKey();
  const held = key !== null && entries.current.has(key);
  // An entry the sign-in dropped is asked again here, and so is a key not asked yet.
  useEffect(() => {
    if (key === null || held) return;
    entries.current.set(key, { s: 'loading' });
    fetchNow(key);
    bump();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fetchNow` reads the latest inputs through its ref
  }, [key, held]);

  return {
    state: key === null ? null : entries.current.get(key) ?? { s: 'loading' },
    retry: () => {
      const k = currentKey();
      if (k === null) return;
      const held = entries.current.get(k);
      if (held?.s === 'loading') return;
      // A failed read shows the loading line; an ok list stays until the new answer replaces it.
      if (held?.s !== 'ok') entries.current.set(k, { s: 'loading' });
      fetchNow(k);
      bump();
    },
  };
}
