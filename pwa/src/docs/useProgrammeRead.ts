// The programme list's read slot (W98 build 3, Task 3.3; design 2026-12-03 sections 4.3, 5.7 and 6.3). One `programme` read per
// (project, slug, ref, tree answer): the key holds the tree answer the page was decided from, so a Refresh (a new listing) is a new
// read and nothing else is. A slot is `loading`, `ok` with the answer, or a `DocsNotOk`; `retry` asks the current key again. A
// loader with no `programme` member asks nothing and the slot is `null`: the screen then draws today's directory page.
//
// THE CARRY. A new tree answer for the SAME (project, slug, ref) is a new read, but the list already on screen stays drawn while it
// is out, and the new answer, ok or not, replaces it, so the rows stay mounted and focus stays where it was. Each programme has its
// own carry (`carries`, by (project, slug, ref)): the answer of the newest request of that programme that has settled, whichever key
// filed it, and nothing when that answer was not ok. An answer of an older request never moves it, whatever the newer answer was,
// so an older list never comes back over a newer list or a newer failure, and a failure on screen is replaced by the loading line
// under the read that follows. A change of project, programme or ref shows the loading line, never another
// programme's rows; a programme visited again keeps its own carry, whatever was read in between.
//
// An auto-class word (`docsRetryPlan`'s `auto`) is read once more after its wait, once per key and visit, as the tree's is
// (`useDocsVisit`), when its key is still the one asked then, and otherwise at once when that key is shown again (wave 126); the
// second failure stays and shows Retry. The slot machinery (entries keyed by the read, one ask per key, a sign-in that comes back
// drops the `auth` entries) is as the where ask's is (`useDocsWhere`). A request starts from an effect or a handler, never from
// render. A loader never rejects for a docs word, only for a defect: such a rejection ends the one ask as an `unreachable` answer
// (so it is never a loop) and surfaces, as the where slot's does. Ring L4 delivery: it asks and holds, and decides no word (`programmeList.ts` says what an answer means).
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

/** What a programme is, apart from the listing it was decided from: the project, the slug and the ref as the page names it. */
function readBase(project: string, slug: string, ref: PathPage['ref']): string {
  return [project, slug, ref === null ? '' : docsRefText(ref)].join(NUL);
}

/** One read's key: its base and the tree answer the page was decided from. */
function readKey(page: PathPage, slug: string, treeKey: string): string {
  return [readBase(page.project, slug, page.ref), treeKey].join(NUL);
}

/** One programme's carry: the order of its newest settled request, and that request's answer when it was ok (else `null`). */
interface Carried { readonly seq: number; readonly answer: DocsProgrammeOk | null }

export function useProgrammeRead(
  page: PathPage | null, slug: string | null, loaders: Partial<DocsProgrammeLoader>, treeKey: string,
): ProgrammeRead {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const latest = useRef({ page, slug, loaders, treeKey });
  latest.current = { page, slug, loaders, treeKey };
  const entries = useRef(new Map<string, ProgrammeReadState>());
  const inflight = useRef(new Set<string>());
  const retried = useRef(new Set<string>());
  /** A key whose automatic re-read was skipped (its timer fired while another key was shown), with the failure it was set for. */
  const skipped = useRef(new Map<string, ProgrammeReadState>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const alive = useRef(false);
  const carries = useRef(new Map<string, Carried>());
  const seqs = useRef(0);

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
    const base = readBase(project, slugNow, ref);
    seqs.current += 1;
    const seq = seqs.current;
    const settle = (state: ProgrammeReadState): void => {
      inflight.current.delete(key);
      entries.current.set(key, state);
      // The programme's carry follows its newest settled request, whether or not that request's key is still current, and whatever its
      // answer (the rule, not what is on screen: a superseded request's failure that was never shown clears the carry too). An ok
      // answer is the list a later read keeps on screen; a not-ok answer carries nothing. Its order is kept either way, so an older
      // request that answers later moves nothing.
      const held = carries.current.get(base);
      if (held === undefined || seq > held.seq) carries.current.set(base, { seq, answer: state.s === 'ok' ? state.answer : null });
      if (state.s === 'failed' && !retried.current.has(key)) {
        const plan = docsRetryPlan(state.body);
        if (plan.kind === 'auto') {
          retried.current.add(key);
          const t = setTimeout(() => {
            timers.current.delete(t);
            // Only the failure this timer was set for: a Retry since then has put another state in its place.
            if (!alive.current || entries.current.get(key) !== state) return;
            // Only the key still shown (build 4, review 5036 H1): a key a Refresh replaced is not read again, since its answer
            // would be the programme's newest settled request and so move the carry under the key on screen. The re-read is
            // skipped, not spent: the failure it was set for is marked, and a return to that key reads it at once (below).
            if (currentKey() !== key) {
              skipped.current.set(key, state);
              return;
            }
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
  // An entry the sign-in dropped is asked again here, and so is a key not asked yet. So is a key shown again whose automatic
  // re-read was skipped while it was not shown (wave 126, the ruling on review 5051 F3): the return itself reads, one time, and
  // that read is the key's automatic re-read, so its `retried` mark stays and a failure it answers waits for Retry. It reads only
  // the key now shown, so its answer moves the programme's carry exactly as a first read of that key would (review 5036 H1).
  useEffect(() => {
    if (key === null) return;
    if (held) {
      const was = skipped.current.get(key);
      if (was === undefined) return;
      skipped.current.delete(key);
      if (entries.current.get(key) !== was) return;
    }
    entries.current.set(key, { s: 'loading' });
    fetchNow(key);
    bump();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fetchNow` reads the latest inputs through its ref
  }, [key, held]);

  // This programme's carried list stays drawn while a new read of it is out (or not yet started); with none, the loading line.
  const entry = key === null ? undefined : entries.current.get(key);
  const carried = page === null || slug === null ? null : carries.current.get(readBase(page.project, slug, page.ref))?.answer ?? null;
  const state: ProgrammeReadState | null = key === null ? null
    : entry !== undefined && entry.s !== 'loading' ? entry
      : carried !== null ? { s: 'ok', answer: carried } : { s: 'loading' };
  return {
    state,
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
