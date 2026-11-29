// The done-test deciders' cases (Overlord W2 done tests A, Task A3; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-done-tests.md §5, Table 3), written once as suite cases over a module: `done-tests-policy.test.ts` runs them against
// the real `server/src/coord/doneTests.ts`, and `sim/doneTestSets.ts` runs them against each named mutant. Every expected
// word is spelled out here, never read from the code the cases judge.
import { expect } from 'vitest';
import { REQUEST_STATES } from '../../shared/overlordRequests.js';
import type { DonePredicate, DoneTarget, DoneVerdict, TargetAnswer, TargetAnswerWord } from '../../shared/doneTests.js';
import type { DoneTestAsk, DoneTestParse, DoneTestRefusal, TargetFacts, TargetRunFacts } from '../src/coord/doneTests.js';
import type { SuiteCase } from './sim/mutate.js';

export type DoneTestDeciders = typeof import('../src/coord/doneTests.js');

/** A run opened at this wall millisecond; `.prhistory` records whole seconds, so its window opens at `OPENED_S`. */
export const OPENED = 1_790_000_000_500;
export const OPENED_S = 1_790_000_000;
export const HEAD = 'c'.repeat(40);

export const closePr = (pr: number, merged: boolean, head = HEAD): string => JSON.stringify({ pr, merged, head });
export const lin = (pr: number, phase: string, recordedAt = OPENED_S + 60) => ({ pr, branch: 'ws/a', phase, recordedAt });

export const runFacts = (o: Partial<TargetRunFacts> = {}, reviews?: readonly { state: string }[]): TargetFacts => ({
  kind: 'run',
  run: { state: 'done', kind: 'work', openedAt: OPENED, closeDetail: null, closePr: closePr(7, true), lineage: [], ...o },
  ...(reviews === undefined ? {} : { reviews }),
});
export const itemFacts = (state: string): TargetFacts => ({ kind: 'item', item: { state } });

export const RUN_CLOSED: DoneTarget = { predicate: 'run-closed', runId: 4 };
export const PR_MERGED: DoneTarget = { predicate: 'pr-merged', runId: 4, pr: 7 };
export const PR_REPLACED: DoneTarget = { predicate: 'pr-merged', runId: 4, pr: 5 };
export const REVIEW: DoneTarget = { predicate: 'review-passed', runId: 4 };
export const ITEM: DoneTarget = { predicate: 'operator-confirms', itemId: 9 };

/** One answer as one word: `kind:evidence` or `kind:why`. */
export const word = (a: TargetAnswer): string => ('evidence' in a ? `${a.kind}:${a.evidence}` : `${a.kind}:${a.why}`);

/** The seven known non-terminal run states, written out. */
export const OPEN_STATES = ['planned', 'dispatched', 'working', 'awaiting-review', 'merging', 'closing', 'unknown'];

export function parseDoneTestCases(m: Pick<DoneTestDeciders, 'parseDoneTest'>): Record<string, SuiteCase> {
  const why = (v: unknown): string => {
    const r = m.parseDoneTest(v);
    return r.ok ? `ok:${r.test.map((e) => e.predicate).join(',')}` : r.why;
  };
  const p = (predicate: unknown): unknown => ({ predicate });
  return {
    'anything but a list is not-a-list': () => {
      for (const v of [undefined, null, 'run-closed', 7, { predicate: 'run-closed' }, { 0: p('run-closed'), length: 1 }]) {
        expect(why(v)).toBe('not-a-list');
      }
    },
    'an empty list is empty': () => { expect(why([])).toBe('empty'); },
    'six entries are too-many, before any entry is read': () => {
      expect(why([p('run-closed'), p('pr-merged'), p('goals-modified'), p('review-passed'), p('operator-confirms'), p('run-closed')]))
        .toBe('too-many');
      expect(why(['x', 'x', 'x', 'x', 'x', 'x'])).toBe('too-many');
    },
    'a word outside the vocabulary, a missing predicate, or any other key is unknown-predicate': () => {
      expect(why([p('merged')])).toBe('unknown-predicate');
      expect(why([p('Run-Closed')])).toBe('unknown-predicate');
      expect(why([p(7)])).toBe('unknown-predicate');
      expect(why(['run-closed'])).toBe('unknown-predicate');
      expect(why([null])).toBe('unknown-predicate');
      expect(why([[p('run-closed')]])).toBe('unknown-predicate');
      expect(why([Object.assign([], { predicate: 'run-closed' })])).toBe('unknown-predicate');
      expect(why([{}])).toBe('unknown-predicate');
      expect(why([{ predicate: 'run-closed', note: 'the PR merged' }])).toBe('unknown-predicate');
      expect(why([p('run-closed'), { kind: 'run-closed', runId: 4 }])).toBe('unknown-predicate');
    },
    'a relay-shaped object with a kind field and no predicate is unknown-predicate': () => {
      expect(why([{ kind: 'pr-merged', pr: 7 }])).toBe('unknown-predicate');
    },
    'a predicate named twice is duplicate, after every entry is known': () => {
      expect(why([p('run-closed'), p('run-closed')])).toBe('duplicate');
      expect(why([p('review-passed'), p('review-passed')])).toBe('duplicate');
      expect(why([p('run-closed'), p('run-closed'), p('nope')])).toBe('unknown-predicate');
    },
    'a test of only unmeasured predicates is no-measured-predicate (DT9)': () => {
      expect(why([p('review-passed')])).toBe('no-measured-predicate');
      expect(why([p('operator-confirms')])).toBe('no-measured-predicate');
      expect(why([p('review-passed'), p('operator-confirms')])).toBe('no-measured-predicate');
    },
    'one measured predicate is enough, each of the three': () => {
      for (const w of ['run-closed', 'pr-merged', 'goals-modified']) expect(why([p(w)])).toBe(`ok:${w}`);
      expect(why([p('operator-confirms'), p('goals-modified')])).toBe('ok:operator-confirms,goals-modified');
    },
    'a valid test of each size from one to five, in its order': () => {
      const all = ['pr-merged', 'run-closed', 'goals-modified', 'review-passed', 'operator-confirms'];
      for (let n = 1; n <= 5; n++) expect(why(all.slice(0, n).map(p))).toBe(`ok:${all.slice(0, n).join(',')}`);
    },
    'the accepted test is rebuilt from the words, never the caller\'s objects': () => {
      const entry = { predicate: 'run-closed' };
      const r = m.parseDoneTest([entry]);
      expect(r).toEqual({ ok: true, test: [{ predicate: 'run-closed' }] });
      if (r.ok) expect(r.test[0]).not.toBe(entry);
    },
  };
}

export function targetVerdictCases(m: Pick<DoneTestDeciders, 'targetVerdict'>): Record<string, SuiteCase> {
  const at = (t: DoneTarget, f: TargetFacts): string => word(m.targetVerdict(t, f));
  const targets = [RUN_CLOSED, PR_MERGED, REVIEW];
  return {
    'row 1: a read that threw is unmeasured, for every target': () => {
      for (const t of [...targets, ITEM]) expect(at(t, { kind: 'threw', why: 'SqliteError' })).toBe('unmeasured:SqliteError');
    },
    'row 2: an absent or unreadable row is unmeasurable, never pending': () => {
      for (const t of targets) {
        expect(at(t, { kind: 'run', run: 'absent' })).toBe('unmeasurable:no-such-row');
        expect(at(t, { kind: 'run', run: 'unreadable' })).toBe('unmeasurable:run-unreadable');
      }
      expect(at(ITEM, { kind: 'item', item: 'absent' })).toBe('unmeasurable:no-such-row');
    },
    'row 3: a state word outside RunState or ItemState is unmeasurable, never open': () => {
      for (const t of targets) for (const s of ['bogus', 'Done', '', 'closed']) expect(at(t, runFacts({ state: s }))).toBe('unmeasurable:state-unknown');
      for (const s of ['bogus', 'Done', 'closed']) expect(at(ITEM, itemFacts(s))).toBe('unmeasurable:state-unknown');
    },
    'facts of the wrong kind are unmeasurable': () => {
      expect(at(ITEM, runFacts())).toBe('unmeasurable:facts-mismatch');
      for (const t of targets) expect(at(t, itemFacts('done'))).toBe('unmeasurable:facts-mismatch');
    },
    'row 4: run-closed on each known open state is pending': () => {
      for (const s of OPEN_STATES) expect(at(RUN_CLOSED, runFacts({ state: s }))).toBe(`pending:run-4-${s}`);
    },
    'row 5: run-closed on a failed run is ended, with its close detail\'s first word': () => {
      expect(at(RUN_CLOSED, runFacts({ state: 'failed', closeDetail: 'abandon:never-started' }))).toBe('ended:abandon');
      expect(at(RUN_CLOSED, runFacts({ state: 'failed', closeDetail: null }))).toBe('ended:failed');
      expect(at(RUN_CLOSED, runFacts({ state: 'failed', closeDetail: 'The PR merged, honest' }))).toBe('ended:failed');
    },
    'row 6: run-closed on a done run whose closePr is unparsable': () => {
      for (const c of ['{', '"x"', '7', JSON.stringify({ pr: 7, merged: 'yes', head: HEAD }), JSON.stringify({ pr: 0, merged: true, head: HEAD }),
        JSON.stringify({ pr: 7, merged: true, head: 'abc' }), JSON.stringify({ merged: true, head: HEAD }), 42, { pr: 7 }]) {
        expect(at(RUN_CLOSED, runFacts({ closePr: c }))).toBe('unmeasurable:close-record-unreadable');
      }
    },
    'row 7: run-closed on a done run whose closePr merged passes, with its PR': () => {
      expect(at(RUN_CLOSED, runFacts({ closePr: closePr(12, true) }))).toBe('passed:pr-12');
    },
    'row 8: run-closed on a done run whose closePr is not merged is ended': () => {
      expect(at(RUN_CLOSED, runFacts({ closePr: closePr(12, false) }))).toBe('ended:pr-12-not-merged');
    },
    'row 9: run-closed on a done run with no closePr is unmeasurable, never passed': () => {
      expect(at(RUN_CLOSED, runFacts({ closePr: null }))).toBe('unmeasurable:no-close-record');
      expect(at(RUN_CLOSED, runFacts({ closePr: undefined }))).toBe('unmeasurable:no-close-record');
    },
    'the reuse case (F1): an earlier wave\'s merged lineage entry never passes run-closed': () => {
      const f = runFacts({ closePr: closePr(7, false), lineage: [lin(5, 'merged', OPENED_S - 3600), lin(5, 'merged')] });
      expect(at(RUN_CLOSED, f)).toBe('ended:pr-7-not-merged');
      expect(at(RUN_CLOSED, runFacts({ closePr: null, lineage: [lin(5, 'merged')] }))).toBe('unmeasurable:no-close-record');
    },
    'row 10: pr-merged on each known open state is pending': () => {
      for (const s of OPEN_STATES) expect(at(PR_MERGED, runFacts({ state: s }))).toBe(`pending:run-4-${s}`);
    },
    'row 11: pr-merged whose closePr names the PR: passed if merged, ended if not, whatever the lineage says': () => {
      expect(at(PR_MERGED, runFacts({ closePr: closePr(7, true) }))).toBe('passed:pr-7');
      expect(at(PR_MERGED, runFacts({ closePr: closePr(7, false) }))).toBe('ended:pr-7-not-merged');
      expect(at(PR_MERGED, runFacts({ closePr: closePr(7, false), lineage: [lin(7, 'merged')] }))).toBe('ended:pr-7-not-merged');
      expect(at(PR_MERGED, runFacts({ state: 'failed', closePr: closePr(7, true) }))).toBe('passed:pr-7');
    },
    'pr-merged on an unparsable closePr is unmeasurable before the lineage is read': () => {
      expect(at(PR_REPLACED, runFacts({ closePr: '{', lineage: [lin(5, 'merged')] }))).toBe('unmeasurable:close-record-unreadable');
    },
    'row 12 (F2): a PR only the lineage names is unattributed, never passed or ended, whatever its phase': () => {
      for (const w of ['merged', 'closed', 'open', 'draft', 'MERGED', 'x']) {
        expect(at(PR_REPLACED, runFacts({ closePr: closePr(7, false), lineage: [lin(5, w)] }))).toBe('unmeasurable:lineage-unattributed');
        expect(at(PR_REPLACED, runFacts({ closePr: null, lineage: [lin(5, w)] }))).toBe('unmeasurable:lineage-unattributed');
      }
      expect(at(PR_REPLACED, runFacts({ state: 'failed', closePr: null, lineage: [lin(5, 'merged', OPENED_S)] })))
        .toBe('unmeasurable:lineage-unattributed');
    },
    'row 12 (F2), the timing case: wave 1\'s PR recorded inside wave 2\'s window, when wave 2 opened its own, is unattributed': () => {
      // ccd appends the OUTGOING PR to `.prhistory` when the bound number is replaced, stamped when it is observed: inside
      // the window of the run that replaced it. Nothing attributes the entry to a run, so it never answers for this one.
      expect(at(PR_REPLACED, runFacts({ closePr: closePr(7, true), lineage: [lin(5, 'merged', OPENED_S + 120)] })))
        .toBe('unmeasurable:lineage-unattributed');
      expect(at(PR_REPLACED, runFacts({ closePr: closePr(7, false), lineage: [lin(5, 'merged', OPENED_S + 120)] })))
        .toBe('unmeasurable:lineage-unattributed');
    },
    'row 12: the window is the run\'s own, measured in seconds: an entry before it is not this run\'s PR': () => {
      expect(at(PR_REPLACED, runFacts({ closePr: null, lineage: [lin(5, 'merged', OPENED_S - 1)] }))).toBe('unmeasurable:not-this-runs-pr');
      expect(at(PR_REPLACED, runFacts({ closePr: null, lineage: [lin(5, 'merged', OPENED_S)] }))).toBe('unmeasurable:lineage-unattributed');
      expect(at(PR_REPLACED, runFacts({ closePr: null, lineage: [lin(5, 'merged', OPENED_S - 1), lin(5, 'closed', OPENED_S + 9)] })))
        .toBe('unmeasurable:lineage-unattributed');
      expect(at(PR_REPLACED, runFacts({ closePr: null, lineage: [lin(6, 'merged'), lin(5, 'merged', OPENED_S - 1)] })))
        .toBe('unmeasurable:not-this-runs-pr');
    },
    'a later PR-less wave after wave 1\'s PR merged (F1): no close record, and wave 1\'s PR passes neither target': () => {
      // What the close records for a claim that names no PR (`closePrFactsOf`): nothing, never the earlier wave's row.
      const f = runFacts({ closePr: null, lineage: [lin(5, 'merged')] });
      expect(at(RUN_CLOSED, f)).toBe('unmeasurable:no-close-record');
      expect(at(PR_REPLACED, f)).toBe('unmeasurable:lineage-unattributed');
    },
    'row 15: an unparsable lineage is unmeasurable': () => {
      for (const l of ['[]', null, {}, [null], [{ pr: '5', recordedAt: OPENED_S + 1 }], [{ pr: 5 }], [7]]) {
        expect(at(PR_REPLACED, runFacts({ closePr: null, lineage: l }))).toBe('unmeasurable:lineage-unreadable');
      }
    },
    'row 16: a terminal run whose PR is neither its closePr nor in its window is unmeasurable': () => {
      expect(at(PR_REPLACED, runFacts({ closePr: closePr(7, true), lineage: [] }))).toBe('unmeasurable:not-this-runs-pr');
      expect(at(PR_REPLACED, runFacts({ state: 'failed', closePr: null, lineage: [lin(6, 'merged')] }))).toBe('unmeasurable:not-this-runs-pr');
    },
    'row 17: review-passed on a failed work run is ended': () => {
      expect(at(REVIEW, runFacts({ state: 'failed', closeDetail: 'abandon:x' }, [{ state: 'done' }]))).toBe('ended:abandon');
    },
    'row 18: review-passed with a review open is pending': () => {
      for (const s of OPEN_STATES) expect(at(REVIEW, runFacts({}, [{ state: 'done' }, { state: s }]))).toBe('pending:run-4-review-open');
    },
    'row 19: review-passed with a review closed done is unmeasurable: the verdict is not recorded (DT4)': () => {
      expect(at(REVIEW, runFacts({}, [{ state: 'done' }]))).toBe('unmeasurable:verdict-not-recorded');
      expect(at(REVIEW, runFacts({}, [{ state: 'failed' }, { state: 'done' }]))).toBe('unmeasurable:verdict-not-recorded');
    },
    'row 20: review-passed with no review, or only failed ones, is pending': () => {
      expect(at(REVIEW, runFacts({}, []))).toBe('pending:run-4-no-review');
      expect(at(REVIEW, runFacts({ state: 'working' }, []))).toBe('pending:run-4-no-review');
      expect(at(REVIEW, runFacts({}, [{ state: 'failed' }, { state: 'failed' }]))).toBe('pending:run-4-no-review');
    },
    'review-passed naming a run that is not a work run is facts-mismatch (F6)': () => {
      for (const kind of ['review', 'unknown', 'bogus']) {
        expect(at(REVIEW, runFacts({ kind }, [{ state: 'done' }]))).toBe('unmeasurable:facts-mismatch');
        expect(at(REVIEW, runFacts({ kind }, []))).toBe('unmeasurable:facts-mismatch');
        expect(at(REVIEW, runFacts({ kind, state: 'failed' }, []))).toBe('unmeasurable:facts-mismatch');
      }
    },
    'review-passed with reviews unread, or a review state outside RunState, is unmeasurable': () => {
      expect(at(REVIEW, runFacts({}))).toBe('unmeasurable:reviews-unread');
      expect(at(REVIEW, runFacts({}, [{ state: 'done' }, { state: 'bogus' }]))).toBe('unmeasurable:state-unknown');
    },
    'row 21: operator-confirms on a done item passes': () => { expect(at(ITEM, itemFacts('done'))).toBe('passed:item-9-done'); },
    'row 22: operator-confirms on a dismissed or withdrawn item is ended': () => {
      expect(at(ITEM, itemFacts('dismissed'))).toBe('ended:dismissed');
      expect(at(ITEM, itemFacts('withdrawn'))).toBe('ended:withdrawn');
    },
    'row 23 and the tick case (F2): open and checking are pending, and checking then return then open stays pending': () => {
      for (const s of ['checking', 'open', 'checking', 'open']) expect(at(ITEM, itemFacts(s))).toBe(`pending:item-9-${s}`);
    },
    'the sweep: every target, run state, closePr, lineage and review set answers one word, ids and words only': () => {
      const states = ['planned', 'dispatched', 'working', 'awaiting-review', 'merging', 'closing', 'done', 'failed', 'unknown', 'bogus'];
      const cps = [closePr(7, true), closePr(7, false), closePr(5, true), null, '{'];
      const lins = [[], [lin(5, 'merged')], [lin(5, 'merged', OPENED_S - 1)], [lin(5, 'closed')], [lin(5, 'draft')], [lin(5, 'x')], 'bad'];
      const revs = [undefined, [], [{ state: 'done' }], [{ state: 'working' }], [{ state: 'failed' }], [{ state: 'bogus' }]];
      const words = ['passed', 'ended', 'pending', 'unmeasured', 'unmeasurable'];
      let n = 0;
      for (const t of [RUN_CLOSED, PR_MERGED, PR_REPLACED, REVIEW]) for (const state of states) for (const c of cps) for (const l of lins) {
        for (const r of revs) {
          const a = m.targetVerdict(t, runFacts({ state, closePr: c, lineage: l }, r));
          expect(words).toContain(a.kind);
          expect('evidence' in a ? a.evidence : a.why).toMatch(/^[a-z0-9][a-z0-9:-]*$/);
          if (state === 'bogus') expect(word(a)).toBe('unmeasurable:state-unknown');
          else if (OPEN_STATES.includes(state) && t !== REVIEW) expect(word(a)).toBe(`pending:run-4-${state}`);
          else if (a.kind === 'passed' && t === RUN_CLOSED) expect([closePr(7, true), closePr(5, true)]).toContain(c);
          // F2: pr-merged passes or ends only on the run's own close record naming that PR, never on the lineage.
          else if ((a.kind === 'passed' || a.kind === 'ended') && t.predicate === 'pr-merged') {
            expect(JSON.parse(c as string)).toMatchObject({ pr: t.pr });
          }
          n++;
        }
      }
      for (const s of ['open', 'checking', 'done', 'withdrawn', 'dismissed', 'bogus']) {
        expect(words).toContain(m.targetVerdict(ITEM, itemFacts(s)).kind);
        n++;
      }
      expect(n).toBe(4 * 10 * 5 * 7 * 6 + 6);
    },
    'the property: degrading any fact never moves an answer to passed or ended': () => {
      const bases: [DoneTarget, TargetFacts][] = [
        [RUN_CLOSED, runFacts()], [RUN_CLOSED, runFacts({ closePr: closePr(7, false) })],
        [RUN_CLOSED, runFacts({ state: 'failed', closeDetail: 'abandon:x' })], [RUN_CLOSED, runFacts({ state: 'working' })],
        [PR_MERGED, runFacts()], [PR_MERGED, runFacts({ closePr: closePr(7, false) })],
        [PR_REPLACED, runFacts({ closePr: closePr(7, false), lineage: [lin(5, 'merged')] })],
        [PR_REPLACED, runFacts({ closePr: null, lineage: [lin(5, 'closed')] })],
        [REVIEW, runFacts({ state: 'failed' }, [])], [REVIEW, runFacts({}, [{ state: 'done' }])], [REVIEW, runFacts({}, [])],
        [ITEM, itemFacts('done')], [ITEM, itemFacts('dismissed')], [ITEM, itemFacts('checking')],
      ];
      const degraded = (f: TargetFacts): TargetFacts[] => {
        const out: TargetFacts[] = [{ kind: 'threw', why: 'Error' }];
        if (f.kind === 'item') return [...out, { kind: 'item', item: 'absent' }, itemFacts('bogus')];
        if (f.kind !== 'run' || typeof f.run === 'string') return out;
        const r = f.run;
        const re = f.reviews;
        return [...out, { kind: 'run', run: 'absent' }, { kind: 'run', run: 'unreadable' },
          runFacts({ ...r, state: 'bogus' }, re), runFacts({ ...r, closePr: '{' }, re), runFacts({ ...r, lineage: 'bad' }, re),
          runFacts(r, undefined), runFacts(r, [...(re ?? []), { state: 'bogus' }])];
      };
      for (const [t, f] of bases) {
        const was = word(m.targetVerdict(t, f));
        for (const d of degraded(f)) {
          const now = m.targetVerdict(t, d);
          if (now.kind === 'passed' || now.kind === 'ended') expect(word(now)).toBe(was);
        }
      }
    },
  };
}

/** One answer of the given word, with fixed neutral evidence or reason words. */
export const answerOf = (kind: TargetAnswerWord): TargetAnswer =>
  kind === 'unmeasured' || kind === 'unmeasurable'
    ? { kind, why: kind === 'unmeasured' ? 'read-failed' : 'no-close-record' }
    : { kind, evidence: 'pr-7' };

const ANSWER_WORDS: readonly TargetAnswerWord[] = ['passed', 'ended', 'pending', 'unmeasured', 'unmeasurable'];
const SWEEP_PREDICATES: readonly DonePredicate[] = ['run-closed', 'pr-merged', 'goals-modified'];
const REFUSALS: readonly DoneTestRefusal[] =
  ['not-a-list', 'empty', 'too-many', 'unknown-predicate', 'duplicate', 'no-measured-predicate'];

/** The independent oracle: Table 4's first match over answer words, written from the plan, plus this piece's one departure from
 *  it (`answers-must-match-the-test`: an answer list whose length is not the test's holds). */
function oracleVerdict(parse: DoneTestParse, words: readonly TargetAnswerWord[], ask: DoneTestAsk): DoneVerdict {
  if (!parse.ok) return 'none';
  if (words.length !== parse.test.length) return 'hold';
  const read = words.map((w): TargetAnswerWord => (w === 'ended' ? 'pending' : w));
  if (read.includes('unmeasured')) return 'hold';
  if (read.every((w) => w === 'passed')) return 'close';
  if (read.includes('pending')) return 'none';
  if (read.includes('passed')) return 'close-unverified';
  return ask === 'door' ? 'close-unverified' : 'none';
}

export function doneTestVerdictCases(m: Pick<DoneTestDeciders, 'doneTestVerdict'>): Record<string, SuiteCase> {
  const ok = (...ps: DonePredicate[]): DoneTestParse => ({ ok: true, test: ps.map((predicate) => ({ predicate })) });
  const v = (parse: DoneTestParse, words: readonly TargetAnswerWord[], ask: DoneTestAsk): DoneVerdict =>
    m.doneTestVerdict(parse, words.map(answerOf), ask);
  /** Every (test, words, ask) of the sweep: k = 1..3, 5^k word combinations, both asks. */
  const sweep = (): { parse: DoneTestParse; words: TargetAnswerWord[]; ask: DoneTestAsk }[] => {
    const out: { parse: DoneTestParse; words: TargetAnswerWord[]; ask: DoneTestAsk }[] = [];
    for (let k = 1; k <= 3; k++) {
      const parse = ok(...SWEEP_PREDICATES.slice(0, k));
      let combos: TargetAnswerWord[][] = [[]];
      for (let i = 0; i < k; i++) combos = combos.flatMap((c) => ANSWER_WORDS.map((w) => [...c, w]));
      for (const words of combos) for (const ask of ['lane', 'door'] as const) out.push({ parse, words, ask });
    }
    return out;
  };
  return {
    'row 1: a test that does not parse is none, for each of the six refusal words, whatever the answers and the ask': () => {
      for (const why of REFUSALS) {
        for (const ask of ['lane', 'door'] as const) {
          expect(m.doneTestVerdict({ ok: false, why }, [], ask)).toBe('none');
          expect(v({ ok: false, why }, ['passed'], ask)).toBe('none');
          expect(v({ ok: false, why }, ['unmeasured'], ask)).toBe('none');
          expect(v({ ok: false, why }, ['pending', 'passed'], ask)).toBe('none');
          expect(v({ ok: false, why }, ['unmeasurable'], ask)).toBe('none');
        }
      }
    },
    'addition A: zero answers for a test that parsed is hold, never close': () => {
      expect(m.doneTestVerdict(ok('run-closed'), [], 'lane')).toBe('hold');
      expect(m.doneTestVerdict(ok('run-closed'), [], 'door')).toBe('hold');
      expect(m.doneTestVerdict(ok('run-closed', 'pr-merged'), [], 'door')).toBe('hold');
    },
    'addition A: one answer too few or one too many is hold, even when every answer passed': () => {
      expect(v(ok('run-closed', 'pr-merged'), ['passed'], 'lane')).toBe('hold');
      expect(v(ok('run-closed', 'pr-merged'), ['passed'], 'door')).toBe('hold');
      expect(v(ok('run-closed'), ['passed', 'passed'], 'lane')).toBe('hold');
      expect(v(ok('run-closed'), ['passed', 'passed'], 'door')).toBe('hold');
      expect(v(ok('run-closed', 'pr-merged', 'goals-modified'), ['passed', 'passed'], 'lane')).toBe('hold');
      expect(v(ok('run-closed'), ['unmeasurable', 'unmeasurable'], 'door')).toBe('hold');
      expect(v(ok('run-closed', 'pr-merged'), ['pending'], 'lane')).toBe('hold');
    },
    'row 2: any unmeasured is hold, at either ask': () => {
      for (const ask of ['lane', 'door'] as const) {
        expect(v(ok('run-closed'), ['unmeasured'], ask)).toBe('hold');
        expect(v(ok('run-closed', 'pr-merged'), ['unmeasured', 'unmeasurable'], ask)).toBe('hold');
        expect(v(ok('run-closed', 'pr-merged'), ['passed', 'unmeasured'], ask)).toBe('hold');
        expect(v(ok('run-closed', 'pr-merged', 'goals-modified'), ['unmeasurable', 'unmeasured', 'unmeasurable'], ask)).toBe('hold');
      }
    },
    'row 3: every answer passed is close, at either ask': () => {
      for (const ask of ['lane', 'door'] as const) {
        expect(v(ok('run-closed'), ['passed'], ask)).toBe('close');
        expect(v(ok('run-closed', 'pr-merged'), ['passed', 'passed'], ask)).toBe('close');
        expect(v(ok('run-closed', 'pr-merged', 'goals-modified'), ['passed', 'passed', 'passed'], ask)).toBe('close');
      }
    },
    'row 4: any pending is none, at either ask': () => {
      for (const ask of ['lane', 'door'] as const) {
        expect(v(ok('run-closed'), ['pending'], ask)).toBe('none');
        expect(v(ok('run-closed', 'pr-merged'), ['passed', 'pending'], ask)).toBe('none');
        expect(v(ok('run-closed', 'pr-merged'), ['pending', 'pending'], ask)).toBe('none');
        expect(v(ok('run-closed', 'pr-merged'), ['pending', 'unmeasurable'], ask)).toBe('none');
      }
    },
    'row 5: none pending, one passed, the rest unmeasurable is close-unverified, at either ask': () => {
      for (const ask of ['lane', 'door'] as const) {
        expect(v(ok('run-closed', 'pr-merged'), ['passed', 'unmeasurable'], ask)).toBe('close-unverified');
        expect(v(ok('run-closed', 'pr-merged'), ['unmeasurable', 'passed'], ask)).toBe('close-unverified');
        expect(v(ok('run-closed', 'pr-merged', 'goals-modified'), ['passed', 'unmeasurable', 'unmeasurable'], ask))
          .toBe('close-unverified');
        expect(v(ok('run-closed', 'pr-merged', 'goals-modified'), ['passed', 'passed', 'unmeasurable'], ask))
          .toBe('close-unverified');
      }
    },
    'row 6: every answer unmeasurable at the door is close-unverified': () => {
      expect(v(ok('run-closed'), ['unmeasurable'], 'door')).toBe('close-unverified');
      expect(v(ok('run-closed', 'pr-merged'), ['unmeasurable', 'unmeasurable'], 'door')).toBe('close-unverified');
      expect(v(ok('run-closed', 'pr-merged', 'goals-modified'), ['unmeasurable', 'unmeasurable', 'unmeasurable'], 'door'))
        .toBe('close-unverified');
    },
    'row 7: every answer unmeasurable at the lane is none': () => {
      expect(v(ok('run-closed'), ['unmeasurable'], 'lane')).toBe('none');
      expect(v(ok('run-closed', 'pr-merged'), ['unmeasurable', 'unmeasurable'], 'lane')).toBe('none');
      expect(v(ok('run-closed', 'pr-merged', 'goals-modified'), ['unmeasurable', 'unmeasurable', 'unmeasurable'], 'lane'))
        .toBe('none');
    },
    'DT8: an ended answer is read as pending before the table': () => {
      for (const ask of ['lane', 'door'] as const) {
        expect(v(ok('run-closed'), ['ended'], ask)).toBe('none');
        expect(v(ok('run-closed', 'pr-merged'), ['passed', 'ended'], ask)).toBe('none');
        expect(v(ok('run-closed', 'pr-merged'), ['ended', 'passed'], ask)).toBe('none');
        expect(v(ok('run-closed', 'pr-merged'), ['ended', 'unmeasurable'], ask)).toBe('none');
        expect(v(ok('run-closed', 'pr-merged'), ['unmeasurable', 'ended'], ask)).toBe('none');
        expect(v(ok('run-closed', 'pr-merged'), ['ended', 'ended'], ask)).toBe('none');
        expect(v(ok('run-closed', 'pr-merged'), ['ended', 'unmeasured'], ask)).toBe('hold');
      }
    },
    'first match: unmeasured beats passed and pending, at either ask': () => {
      for (const ask of ['lane', 'door'] as const) {
        expect(v(ok('run-closed', 'pr-merged'), ['passed', 'unmeasured'], ask)).toBe('hold');
        expect(v(ok('run-closed', 'pr-merged'), ['pending', 'unmeasured'], ask)).toBe('hold');
        expect(v(ok('run-closed', 'pr-merged', 'goals-modified'), ['passed', 'pending', 'unmeasured'], ask)).toBe('hold');
        expect(v(ok('run-closed', 'pr-merged'), ['ended', 'unmeasured'], ask)).toBe('hold');
      }
    },
    'first match: pending beats unmeasurable, at the door too': () => {
      expect(v(ok('run-closed', 'pr-merged'), ['pending', 'unmeasurable'], 'door')).toBe('none');
      expect(v(ok('run-closed', 'pr-merged'), ['unmeasurable', 'pending'], 'door')).toBe('none');
      expect(v(ok('run-closed', 'pr-merged', 'goals-modified'), ['unmeasurable', 'unmeasurable', 'pending'], 'door')).toBe('none');
      expect(v(ok('run-closed', 'pr-merged'), ['ended', 'unmeasurable'], 'door')).toBe('none');
    },
    'the verdict does not depend on the evidence or reason words': () => {
      const t = ok('run-closed', 'pr-merged');
      const a: TargetAnswer[] = [{ kind: 'passed', evidence: 'pr-9' }, { kind: 'unmeasurable', why: 'lineage-unattributed' }];
      expect(m.doneTestVerdict(t, a, 'lane')).toBe('close-unverified');
      expect(m.doneTestVerdict(t, [{ kind: 'passed', evidence: 'x' }, { kind: 'pending', evidence: 'run-4-working' }], 'door'))
        .toBe('none');
    },
    'the sweep: every test of 1 to 3 entries, every answer combination, both asks, against the oracle': () => {
      let n = 0;
      for (const { parse, words, ask } of sweep()) {
        expect(v(parse, words, ask), `${words.join(',')} @${ask}`).toBe(oracleVerdict(parse, words, ask));
        n++;
      }
      expect(n).toBe(2 * (5 + 25 + 125));
    },
    'the sweep: a test that does not parse is none for every answer combination and ask': () => {
      for (const { words, ask } of sweep()) {
        for (const why of REFUSALS) expect(v({ ok: false, why }, words, ask)).toBe('none');
      }
    },
    'the property: turning any one answer into unmeasured never yields close or close-unverified': () => {
      let n = 0;
      for (const { parse, words, ask } of sweep()) {
        for (let i = 0; i < words.length; i++) {
          const turned = words.map((w, j): TargetAnswerWord => (j === i ? 'unmeasured' : w));
          const got = v(parse, turned, ask);
          expect(got, `${turned.join(',')} @${ask}`).not.toBe('close');
          expect(got, `${turned.join(',')} @${ask}`).not.toBe('close-unverified');
          n++;
        }
      }
      expect(n).toBe(2 * (1 * 5 + 2 * 25 + 3 * 125));
    },
    'the property: turning any one passed into pending never yields close': () => {
      let n = 0;
      for (const { parse, words, ask } of sweep()) {
        for (let i = 0; i < words.length; i++) {
          if (words[i] !== 'passed') continue;
          const turned = words.map((w, j): TargetAnswerWord => (j === i ? 'pending' : w));
          expect(v(parse, turned, ask), `${turned.join(',')} @${ask}`).not.toBe('close');
          n++;
        }
      }
      expect(n).toBeGreaterThan(0);
    },
  };
}

// ── requestAnswer (done tests B, Task B1; plan §6): one predicate of a request over its linked rows ────────────────────────

type RequestAnswerFacts = import('../src/coord/doneTests.js').RequestAnswerFacts;
type ReqMod = { id: number; pr: number | null; mergedAt: number | null };

const RUN_PREDICATES: readonly DonePredicate[] = ['run-closed', 'pr-merged', 'review-passed'];
const EVERY_PREDICATE: readonly DonePredicate[] = ['run-closed', 'pr-merged', 'goals-modified', 'review-passed', 'operator-confirms'];

/** One answer of a kind, with fixed neutral words; a slot number tags the words so a sweep can tell which answer came back. */
const slotAnswer = (kind: TargetAnswerWord, slot?: number): TargetAnswer => {
  const t = slot === undefined ? '' : `-s${slot}`;
  switch (kind) {
    case 'passed': return { kind, evidence: `pr-7${t}` };
    case 'ended': return { kind, evidence: `pr-8-not-merged${t}` };
    case 'pending': return { kind, evidence: `run-4-working${t}` };
    case 'unmeasured': return { kind, why: `SqliteError${t}` };
    case 'unmeasurable': return { kind, why: `no-close-record${t}` };
  }
};
const wordOf = (a: TargetAnswer): string => ('evidence' in a ? a.evidence : a.why);

/** Every list of 0 to 3 answer words drawn from the five kinds: 1 + 5 + 25 + 125 lists. */
const kindLists = (): TargetAnswerWord[][] => {
  const out: TargetAnswerWord[][] = [[]];
  let layer: TargetAnswerWord[][] = [[]];
  for (let k = 1; k <= 3; k++) {
    layer = layer.flatMap((c) => ANSWER_WORDS.map((w) => [...c, w]));
    out.push(...layer);
  }
  return out;
};

/** The independent oracle for a run predicate: the plan's rule 5, sub-rules a to g, first match. */
function oracleRunAnswer(predicate: DonePredicate, answers: readonly TargetAnswer[]): TargetAnswer {
  const first = (k: TargetAnswerWord): TargetAnswer | undefined => answers.find((a) => a.kind === k);
  const unmeasured = first('unmeasured');
  if (unmeasured !== undefined) return unmeasured;
  if (answers.length === 0) return { kind: 'pending', evidence: 'no-linked-run' };
  const passed = first('passed');
  const pendings = answers.filter((a) => a.kind === 'pending');
  if (predicate === 'pr-merged' && passed !== undefined) return passed;
  if (passed !== undefined && pendings.length === 0) return passed;
  const endeds = answers.filter((a) => a.kind === 'ended');
  if (pendings.length > 0) return { kind: 'pending', evidence: [...pendings, ...endeds].map(wordOf).join(',') };
  const unmeasurable = first('unmeasurable');
  if (unmeasurable !== undefined) return unmeasurable;
  return { kind: 'pending', evidence: endeds.map(wordOf).join(',') };
}

/** The independent oracle for goals-modified over its modifications (rule 4). */
function oracleModifications(mods: readonly ReqMod[]): TargetAnswer {
  const hit = mods.find((x) => x.pr === null || x.mergedAt !== null);
  if (hit !== undefined) return { kind: 'passed', evidence: `modification-${hit.id}` };
  return { kind: 'pending', evidence: mods.length === 0 ? 'no-modification' : mods.map((x) => `modification-${x.id}-unmerged`).join(',') };
}

export function requestAnswerCases(m: Pick<DoneTestDeciders, 'requestAnswer'>): Record<string, SuiteCase> {
  const ra = (p: DonePredicate, f: RequestAnswerFacts): TargetAnswer => m.requestAnswer(p, f);
  const runs = (...answers: TargetAnswer[]): RequestAnswerFacts => ({ kind: 'runs', answers });
  const mods = (...list: ReqMod[]): RequestAnswerFacts => ({ kind: 'modifications', mods: list });
  const passed = (e: string): TargetAnswer => ({ kind: 'passed', evidence: e });
  const ended = (e: string): TargetAnswer => ({ kind: 'ended', evidence: e });
  const pending = (e: string): TargetAnswer => ({ kind: 'pending', evidence: e });
  const unmeasured = (w: string): TargetAnswer => ({ kind: 'unmeasured', why: w });
  const unmeasurable = (w: string): TargetAnswer => ({ kind: 'unmeasurable', why: w });
  const threw: RequestAnswerFacts = { kind: 'threw', why: 'SqliteError' };
  const noOwner: RequestAnswerFacts = { kind: 'no-owner' };
  /** The sweep's lists, each answer tagged by its slot when `tag`. */
  const answerLists = (tag: boolean): TargetAnswer[][] => kindLists().map((ws) => ws.map((w, i) => slotAnswer(w, tag ? i : undefined)));
  return {
    'rule 1: operator-confirms is unmeasurable no-linked-item, whatever the facts': () => {
      const want = unmeasurable('no-linked-item');
      const every = [threw, noOwner, runs(), runs(passed('pr-7')), runs(unmeasured('x')), mods(),
        mods({ id: 1, pr: null, mergedAt: null })];
      for (const f of every) {
        expect(ra('operator-confirms', f)).toEqual(want);
      }
    },
    'rule 2: a read that threw is unmeasured with its word, for every other predicate': () => {
      for (const p of EVERY_PREDICATE) {
        if (p !== 'operator-confirms') expect(ra(p, { kind: 'threw', why: 'SqliteError' })).toEqual(unmeasured('SqliteError'));
      }
      expect(ra('run-closed', { kind: 'threw', why: 'thrown' })).toEqual(unmeasured('thrown'));
    },
    'rule 3: no owner is pending no-owner, for every other predicate': () => {
      for (const p of EVERY_PREDICATE) if (p !== 'operator-confirms') expect(ra(p, noOwner)).toEqual(pending('no-owner'));
    },
    'rule 4: goals-modified with facts that are not modifications is unmeasurable facts-mismatch': () => {
      expect(ra('goals-modified', runs())).toEqual(unmeasurable('facts-mismatch'));
      expect(ra('goals-modified', runs(passed('pr-7')))).toEqual(unmeasurable('facts-mismatch'));
    },
    'rule 4: no modification at all is pending no-modification': () => {
      expect(ra('goals-modified', mods())).toEqual(pending('no-modification'));
    },
    'rule 4: a modification that names no PR counts at once': () => {
      expect(ra('goals-modified', mods({ id: 3, pr: null, mergedAt: null }))).toEqual(passed('modification-3'));
    },
    'rule 4: a modification naming a PR counts once mergedAt is set, and not before': () => {
      expect(ra('goals-modified', mods({ id: 5, pr: 41, mergedAt: null }))).toEqual(pending('modification-5-unmerged'));
      expect(ra('goals-modified', mods({ id: 5, pr: 41, mergedAt: 500 }))).toEqual(passed('modification-5'));
    },
    'rule 4: several unmerged modifications are pending with every one named, joined by a comma, in list order': () => {
      expect(ra('goals-modified', mods({ id: 5, pr: 41, mergedAt: null }, { id: 2, pr: 42, mergedAt: null })))
        .toEqual(pending('modification-5-unmerged,modification-2-unmerged'));
    },
    'rule 4: the first counting modification in list order names the evidence, not the lowest id': () => {
      const third = { id: 4, pr: null, mergedAt: null };
      expect(ra('goals-modified', mods({ id: 9, pr: 41, mergedAt: null }, { id: 8, pr: 42, mergedAt: 7 }, third)))
        .toEqual(passed('modification-8'));
      expect(ra('goals-modified', mods({ id: 9, pr: null, mergedAt: null }, { id: 8, pr: 42, mergedAt: 7 })))
        .toEqual(passed('modification-9'));
    },
    'rule 4: a PR-less modification with a merge time counts too': () => {
      expect(ra('goals-modified', mods({ id: 6, pr: null, mergedAt: 9 }))).toEqual(passed('modification-6'));
    },
    'rule 5: a run predicate with facts that are not runs is unmeasurable facts-mismatch': () => {
      for (const p of RUN_PREDICATES) {
        expect(ra(p, mods())).toEqual(unmeasurable('facts-mismatch'));
        expect(ra(p, mods({ id: 1, pr: null, mergedAt: null }))).toEqual(unmeasurable('facts-mismatch'));
      }
    },
    'rule 5a: the first unmeasured answer is returned as it is, even beside a passed one': () => {
      for (const p of RUN_PREDICATES) {
        expect(ra(p, runs(unmeasured('a'), unmeasured('b')))).toEqual(unmeasured('a'));
        expect(ra(p, runs(passed('pr-7'), unmeasured('SqliteError'), pending('run-4-working')))).toEqual(unmeasured('SqliteError'));
        expect(ra(p, runs(pending('run-4-working'), unmeasurable('x'), unmeasured('b'), unmeasured('c')))).toEqual(unmeasured('b'));
      }
    },
    'rule 5b: no linked run is pending no-linked-run': () => {
      for (const p of RUN_PREDICATES) expect(ra(p, runs())).toEqual(pending('no-linked-run'));
    },
    'rule 5c: pr-merged with any passed answer is the first passed answer, even with open runs': () => {
      expect(ra('pr-merged', runs(pending('run-4-working'), passed('pr-9'), passed('pr-7')))).toEqual(passed('pr-9'));
      expect(ra('pr-merged', runs(ended('pr-8-not-merged'), unmeasurable('no-close-record'), passed('pr-7')))).toEqual(passed('pr-7'));
      expect(ra('pr-merged', runs(passed('pr-7'), pending('run-5-planned')))).toEqual(passed('pr-7'));
    },
    'rule 5c does not apply to the other run predicates: an open run holds them pending': () => {
      for (const p of ['run-closed', 'review-passed'] as const) {
        expect(ra(p, runs(pending('run-4-working'), passed('pr-7')))).toEqual(pending('run-4-working'));
        expect(ra(p, runs(passed('pr-7'), pending('run-5-planned')))).toEqual(pending('run-5-planned'));
      }
    },
    'rule 5d: a passed answer and no pending one is the first passed answer, ended and unmeasurable beside it': () => {
      for (const p of RUN_PREDICATES) {
        expect(ra(p, runs(passed('pr-9'), passed('pr-7')))).toEqual(passed('pr-9'));
        expect(ra(p, runs(ended('pr-8-not-merged'), passed('pr-7')))).toEqual(passed('pr-7'));
        expect(ra(p, runs(unmeasurable('no-close-record'), passed('pr-7'), ended('pr-8-not-merged')))).toEqual(passed('pr-7'));
      }
    },
    'rule 5e: a pending answer is pending, with the pending words then the ended words, joined by a comma': () => {
      for (const p of RUN_PREDICATES) {
        expect(ra(p, runs(pending('run-4-working')))).toEqual(pending('run-4-working'));
        expect(ra(p, runs(ended('pr-8-not-merged'), pending('run-4-working'), pending('run-5-planned'))))
          .toEqual(pending('run-4-working,run-5-planned,pr-8-not-merged'));
        expect(ra(p, runs(ended('abandon'), pending('run-4-working'), ended('failed'))))
          .toEqual(pending('run-4-working,abandon,failed'));
        expect(ra(p, runs(unmeasurable('no-close-record'), pending('run-4-working')))).toEqual(pending('run-4-working'));
      }
    },
    'rule 5e: the words of a passed answer and an unmeasurable one are left out of the evidence': () => {
      expect(ra('run-closed', runs(passed('pr-7'), unmeasurable('x'), pending('run-4-working'), ended('pr-8-not-merged'))))
        .toEqual(pending('run-4-working,pr-8-not-merged'));
    },
    'rule 5f: an unmeasurable answer with no passed or pending one is the first unmeasurable answer': () => {
      for (const p of RUN_PREDICATES) {
        expect(ra(p, runs(unmeasurable('no-close-record')))).toEqual(unmeasurable('no-close-record'));
        expect(ra(p, runs(unmeasurable('a'), unmeasurable('b')))).toEqual(unmeasurable('a'));
        expect(ra(p, runs(ended('pr-8-not-merged'), unmeasurable('b')))).toEqual(unmeasurable('b'));
      }
    },
    'rule 5g: all ended is pending, with the ended words joined by a comma': () => {
      for (const p of RUN_PREDICATES) {
        expect(ra(p, runs(ended('pr-8-not-merged')))).toEqual(pending('pr-8-not-merged'));
        expect(ra(p, runs(ended('abandon'), ended('pr-8-not-merged')))).toEqual(pending('abandon,pr-8-not-merged'));
      }
    },
    'first match: operator-confirms beats every other fact, even a throw or no owner': () => {
      expect(ra('operator-confirms', threw)).toEqual(unmeasurable('no-linked-item'));
      expect(ra('operator-confirms', noOwner)).toEqual(unmeasurable('no-linked-item'));
    },
    'first match: a throw beats a facts mismatch, and no owner beats it too': () => {
      expect(ra('goals-modified', threw)).toEqual(unmeasured('SqliteError'));
      expect(ra('run-closed', threw)).toEqual(unmeasured('SqliteError'));
      expect(ra('goals-modified', noOwner)).toEqual(pending('no-owner'));
      expect(ra('pr-merged', noOwner)).toEqual(pending('no-owner'));
    },
    'first match: unmeasured (5a) beats the empty list, passed (5c, 5d), pending and unmeasurable': () => {
      expect(ra('pr-merged', runs(passed('pr-7'), unmeasured('SqliteError')))).toEqual(unmeasured('SqliteError'));
      expect(ra('run-closed', runs(unmeasurable('x'), unmeasured('SqliteError')))).toEqual(unmeasured('SqliteError'));
    },
    'first match: passed (5d) beats unmeasurable (5f), and pending (5e) beats unmeasurable (5f) and passed': () => {
      expect(ra('run-closed', runs(unmeasurable('x'), passed('pr-7')))).toEqual(passed('pr-7'));
      expect(ra('run-closed', runs(unmeasurable('x'), pending('run-4-working')))).toEqual(pending('run-4-working'));
      expect(ra('review-passed', runs(passed('pr-7'), pending('run-4-working')))).toEqual(pending('run-4-working'));
    },
    'the sweep: each run predicate over every list of 0 to 3 answers of the five kinds, against the oracle': () => {
      let n = 0;
      for (const tag of [false, true]) {
        for (const p of RUN_PREDICATES) {
          for (const list of answerLists(tag)) {
            expect(ra(p, runs(...list)), `${p}: ${list.map(word).join(' | ')}`).toEqual(oracleRunAnswer(p, list));
            n++;
          }
        }
      }
      expect(n).toBe(2 * 3 * (1 + 5 + 25 + 125));
    },
    'the sweep: goals-modified over every list of 0 to 3 modifications of four shapes, against the oracle': () => {
      const shapes = [{ pr: null, mergedAt: null }, { pr: null, mergedAt: 5 }, { pr: 41, mergedAt: null }, { pr: 41, mergedAt: 500 }];
      let lists: ReqMod[][] = [[]];
      let layer: ReqMod[][] = [[]];
      for (let k = 1; k <= 3; k++) {
        layer = layer.flatMap((c) => shapes.map((s) => [...c, { id: 10 + c.length, ...s }]));
        lists = [...lists, ...layer];
      }
      for (const list of lists) expect(ra('goals-modified', mods(...list)), JSON.stringify(list)).toEqual(oracleModifications(list));
      expect(lists.length).toBe(1 + 4 + 16 + 64);
    },
    'the sweep: operator-confirms, a throw and no owner over every predicate and list answer as their rule': () => {
      for (const list of answerLists(true)) {
        expect(ra('operator-confirms', runs(...list))).toEqual(unmeasurable('no-linked-item'));
        for (const p of RUN_PREDICATES) {
          expect(ra(p, threw)).toEqual(unmeasured('SqliteError'));
          expect(ra(p, noOwner)).toEqual(pending('no-owner'));
        }
      }
    },
    'the property: turning any one answer into unmeasured never yields passed, and no answer is ever ended': () => {
      let turnedCount = 0;
      for (const p of RUN_PREDICATES) {
        for (const list of answerLists(true)) {
          expect(ra(p, runs(...list)).kind, `${p}: ${list.map(word).join(' | ')}`).not.toBe('ended');
          for (let i = 0; i < list.length; i++) {
            const turned = list.map((a, j): TargetAnswer => (j === i ? unmeasured('turned') : a));
            const got = ra(p, runs(...turned));
            expect(got.kind, `${p}: ${turned.map(word).join(' | ')}`).not.toBe('passed');
            expect(got.kind, `${p}: ${turned.map(word).join(' | ')}`).not.toBe('ended');
            expect(got.kind, `${p}: ${turned.map(word).join(' | ')}`).toBe('unmeasured');
            turnedCount++;
          }
        }
      }
      expect(turnedCount).toBe(3 * (1 * 5 + 2 * 25 + 3 * 125));
    },
  };
}

// ── laneMoveOf (done tests B, Task B3; plan §8): the lane's move on a verdict ───────────────────────────────────────────────

type LaneMove = 'close' | 'close-unverified' | null;
const VERDICTS: readonly DoneVerdict[] = ['close', 'close-unverified', 'hold', 'none'];

/** The independent oracle, written from the plan's rule alone: `close` moves an in-progress or done-unverified request;
 *  `close-unverified` moves an in-progress one only (a done-unverified request can only close); anything else is no move. */
function oracleLaneMove(state: string, verdict: DoneVerdict): LaneMove {
  if (verdict === 'close') return state === 'in-progress' || state === 'done-unverified' ? 'close' : null;
  if (verdict === 'close-unverified') return state === 'in-progress' ? 'close-unverified' : null;
  return null;
}

export function laneMoveOfCases(m: Pick<DoneTestDeciders, 'laneMoveOf'>): Record<string, SuiteCase> {
  return {
    'a close verdict closes an in-progress request': () => {
      expect(m.laneMoveOf('in-progress', 'close')).toBe('close');
    },
    'a close verdict closes a done-unverified request': () => {
      expect(m.laneMoveOf('done-unverified', 'close')).toBe('close');
    },
    'a close-unverified verdict closes an in-progress request unverified': () => {
      expect(m.laneMoveOf('in-progress', 'close-unverified')).toBe('close-unverified');
    },
    'a close-unverified verdict moves a done-unverified request nowhere: it can only close': () => {
      expect(m.laneMoveOf('done-unverified', 'close-unverified')).toBeNull();
    },
    'a hold or a none verdict moves no request, in either open state': () => {
      for (const s of ['in-progress', 'done-unverified']) {
        expect(m.laneMoveOf(s, 'hold')).toBeNull();
        expect(m.laneMoveOf(s, 'none')).toBeNull();
      }
    },
    'every other request state moves nowhere, whatever the verdict': () => {
      for (const s of ['received', 'routed', 'blocked', 'declined', 'needs-you', 'done', 'failed', 'dropped']) {
        for (const v of VERDICTS) expect(m.laneMoveOf(s, v), `${s} @${v}`).toBeNull();
      }
    },
    'an unknown state word moves nowhere, whatever the verdict': () => {
      for (const s of ['gone', '', 'bogus', 'In-Progress', 'DONE-UNVERIFIED', 'in-progress ', 'done-unverified\n']) {
        for (const v of VERDICTS) expect(m.laneMoveOf(s, v), `${JSON.stringify(s)} @${v}`).toBeNull();
      }
    },
    'the sweep: every request state and an unknown one, over the four verdicts, against the oracle': () => {
      let n = 0;
      for (const s of [...REQUEST_STATES, 'gone']) {
        for (const v of VERDICTS) {
          expect(m.laneMoveOf(s, v), `${s} @${v}`).toBe(oracleLaneMove(s, v));
          n++;
        }
      }
      expect(n).toBe(11 * 4);
    },
    'the property: no verdict but close or close-unverified ever moves a request, and only from an open state': () => {
      for (const s of [...REQUEST_STATES, 'gone']) {
        for (const v of VERDICTS) {
          const got = m.laneMoveOf(s, v);
          if (got === null) continue;
          expect(['close', 'close-unverified']).toContain(v);
          expect(['in-progress', 'done-unverified']).toContain(s);
          expect(got).toBe(v);
        }
      }
    },
  };
}

/** The request reader's module, for its own mutant set (review 4306 A7). */
export type DoneTestReaderModule = typeof import('../src/coord/doneTestRead.js');

/** `readDoneTest` over a port double: only an owner's WORK runs that carry the request's id are its linked runs (a review run
 *  carries the id too, `store.ts#runsForRequest` reads every kind), so a review run is never read as a work target. Each run read
 *  throws here, so a run that IS read answers `unmeasured`, and a run that is not read leaves the predicate with no linked run. */
export function readDoneTestCases(m: Pick<DoneTestReaderModule, 'readDoneTest'>): Record<string, SuiteCase> {
  const throwing = (): never => { throw new Error('a run read'); };
  const port = (kinds: readonly ('work' | 'review')[]) => ({
    run: throwing, runsReviewing: throwing, itemById: throwing, modificationsForRequest: () => [],
    runsForRequest: () => kinds.map((kind, i) => ({ id: 10 + i, kind })),
  }) as unknown as Parameters<DoneTestReaderModule['readDoneTest']>[0];
  const TEST = JSON.stringify([{ predicate: 'run-closed' }]);
  const answerOf = (kinds: readonly ('work' | 'review')[]): TargetAnswer =>
    m.readDoneTest(port(kinds), { id: 1, owner: 'programme-a', doneTest: TEST }).answers[0]!.answer;
  return {
    'a review run that carries the request id is not a linked run: run-closed reads no linked run': () => {
      expect(answerOf(['review'])).toEqual({ kind: 'pending', evidence: 'no-linked-run' });
    },
    'a work run beside it is the run read (its read throws, so the answer holds)': () => {
      expect(answerOf(['review', 'work']).kind).toBe('unmeasured');
      expect(answerOf(['work']).kind).toBe('unmeasured');
    },
  };
}
