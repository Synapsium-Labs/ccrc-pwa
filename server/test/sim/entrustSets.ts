// The entrustment vocabulary's cases and mutant sets (delegated rulings spec 2026-12-02 section 2.2 to 2.7, Tables 2b, 2f, 2g
// and 2h and Figure 1; plan `docs/superpowers/plans/2026-12-06-dr-vocabulary-cell.md` Task 2, ENT-V-1 to ENT-V-14). The cases
// are written ONCE here, as suite cases over a module: `dr-entrust-vocabulary.test.ts` runs them against the real
// `shared/entrust.ts`, and `mutation-floors.test.ts` runs them against each textual mutant. Every expected value is written
// out by hand, never read from the table the case judges.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { MutantSet, SuiteCase } from './mutate.js';
import { LADDER_READERS } from '../../../shared/overlord-ladder.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ENTRUST_TS = path.join(ROOT, 'shared/entrust.ts');

export type EntrustModule = typeof import('../../../shared/entrust.js');

const MIN = 60_000;
const HOUR = 3_600_000;

/** Figure 1's six states, in the order the figure introduces them, and its ten edges, `from>to`. */
const STATES = ['queued', 'handed', 'staged', 'ruled', 'returned', 'withdrawn'] as const;
const FIGURE_1_EDGES: readonly string[] = [
  'queued>handed', 'queued>withdrawn', 'queued>returned',
  'handed>ruled', 'handed>staged', 'handed>returned', 'handed>withdrawn',
  'staged>ruled', 'staged>withdrawn', 'staged>returned',
];
const TERMINALS = ['ruled', 'returned', 'withdrawn'] as const;

// ------------------------------------------------------------------------------------------------ states, moves, deadlines

export function entrustMovesCases(m: EntrustModule): Record<string, SuiteCase> {
  return {
    'the states are Figure 1\'s six, and only they read as states': () => {
      expect([...m.ENTRUST_STATES]).toEqual([...STATES]);
      expect(Object.keys(m.ENTRUST_STATE_MAP)).toEqual([...STATES]);
      for (const s of STATES) { expect(m.isEntrustState(s), s).toBe(true); expect(m.ENTRUST_STATE_MAP[s].length, s).toBeGreaterThan(5); }
      for (const bad of ['constructor', 'toString', '__proto__', '', 'Queued', 'ruled ', null, undefined, 1, {}, []]) expect(m.isEntrustState(bad), String(bad)).toBe(false);
    },
    'the edge list is exactly Figure 1\'s ten, each with a trigger in words': () => {
      const edges = m.ENTRUST_TRANSITIONS.map((t) => `${t.from}>${t.to}`);
      expect(edges.length).toBe(10);
      expect([...edges].sort()).toEqual([...FIGURE_1_EDGES].sort());
      for (const t of m.ENTRUST_TRANSITIONS) expect(t.trigger.length, `${t.from}>${t.to}`).toBeGreaterThan(5);
    },
    'entrustMoveAllowed over all 36 pairs agrees with the hand-written edges': () => {
      for (const from of STATES) for (const to of STATES) {
        expect(m.entrustMoveAllowed(from, to), `${from}>${to}`).toBe(FIGURE_1_EDGES.includes(`${from}>${to}`));
      }
    },
    'the terminal states are exactly ruled, returned and withdrawn': () => {
      expect([...m.ENTRUST_TERMINAL_STATES].sort()).toEqual([...TERMINALS].sort());
    },
    'D1, derived from the table: every non-terminal has a deadline and an edge to a terminal, no terminal has an edge out, every state is reachable from queued': () => {
      const terminal = new Set<string>(m.ENTRUST_TERMINAL_STATES);
      const edgesFrom = (s: string) => m.ENTRUST_TRANSITIONS.filter((t) => t.from === s);
      for (const s of m.ENTRUST_STATES) {
        if (terminal.has(s)) { expect(edgesFrom(s), `${s} has an edge out`).toEqual([]); continue; }
        const deadlines = Object.values(m.ENTRUST_DEADLINES).filter((d) => d.state === s);
        expect(deadlines.length, `${s} has a deadline`).toBeGreaterThan(0);
        expect(edgesFrom(s).some((t) => terminal.has(t.to)), `${s} has an edge to a terminal`).toBe(true);
        for (const d of deadlines) for (const end of d.endsIn) {
          expect(terminal.has(end), `${s} deadline ends in a terminal`).toBe(true);
          expect(m.entrustMoveAllowed(s as never, end), `${s} to ${end}`).toBe(true);
        }
      }
      const seen = new Set<string>(['queued']);
      for (let grew = true; grew;) {
        grew = false;
        for (const t of m.ENTRUST_TRANSITIONS) if (seen.has(t.from) && !seen.has(t.to)) { seen.add(t.to); grew = true; }
      }
      expect([...seen].sort()).toEqual([...STATES].sort());
    },
    'Table 2g: the four deadlines and their values': () => {
      expect(Object.keys(m.ENTRUST_DEADLINES)).toEqual(['queued-tap', 'queued-batch', 'handed', 'staged']);
      expect(m.ENTRUST_DEADLINES['queued-tap']).toEqual({ state: 'queued', wallMs: 30 * MIN, observedMs: null, endsIn: ['returned'], reasons: ['not-ready', 'queued-too-long'] });
      expect(m.ENTRUST_DEADLINES['queued-batch']).toEqual({ state: 'queued', wallMs: 3 * HOUR, observedMs: null, endsIn: ['returned'], reasons: ['timed-out'] });
      expect(m.ENTRUST_DEADLINES.handed).toEqual({ state: 'handed', wallMs: 20 * MIN, observedMs: null, endsIn: ['returned'], reasons: ['timed-out'] });
      expect(m.ENTRUST_DEADLINES.staged).toEqual({ state: 'staged', wallMs: 8 * HOUR, observedMs: 10 * MIN, endsIn: ['ruled', 'returned'], reasons: ['window-not-run'] });
    },
    'the batch bound is 50, and a ruling is allowed only in handed or staged': () => {
      expect(m.ENTRUST_BATCH_MAX).toBe(50);
      expect([...m.ENTRUST_RULING_STATES]).toEqual(['handed', 'staged']);
    },
  };
}

// ------------------------------------------------------------------------------------------------------- return reasons

/** Table 2h's heads with a parameter that reads (null where it takes none), plus the door's `not-entrustable`. */
const HEAD_PARAMS: Readonly<Record<string, string | null>> = {
  'no-stated-class': null, 'operator-only': 'O2', 'only-you-know': null, 'needs-your-direction': null, 'options-do-not-fit': null,
  'evidence-too-weak': null, 'server-not-isolated': null, unmeasured: null, 'entrust-refused': 'act-ceiling-hit', 'not-ready': 'renewing',
  'queued-too-long': null, 'rung-not-raised': null, released: 'rung', 'ceiling-reached': null, 'timed-out': null, 'window-not-run': null,
  voided: null, 'row-moved': null, 'switch-refused': 'quiz-baseline-missing', restored: null, 'no-other-way': null, 'not-entrustable': 'secret',
};
const DECIDED_BY: Readonly<Record<string, readonly string[]>> = {
  'no-stated-class': ['door'], 'operator-only': ['overlord', 'cell'], 'only-you-know': ['overlord'], 'needs-your-direction': ['overlord'],
  'options-do-not-fit': ['overlord'], 'evidence-too-weak': ['cell'], 'server-not-isolated': ['cell'], unmeasured: ['cell'],
  'entrust-refused': ['cell'], 'not-ready': ['lane'], 'queued-too-long': ['lane'], 'rung-not-raised': ['door', 'lane'],
  released: ['door', 'lane'], 'ceiling-reached': ['lane'], 'timed-out': ['lane'], 'window-not-run': ['lane'], voided: ['lane'],
  'row-moved': ['lane'], 'switch-refused': ['decider'], restored: ['restore'], 'no-other-way': ['coordinator'], 'not-entrustable': ['door'],
};
const PARAM_KINDS: Readonly<Record<string, string | null>> = {
  'no-stated-class': null, 'operator-only': 'member', 'only-you-know': null, 'needs-your-direction': null, 'options-do-not-fit': null,
  'evidence-too-weak': null, 'server-not-isolated': null, unmeasured: null, 'entrust-refused': 'cause', 'not-ready': 'readiness',
  'queued-too-long': null, 'rung-not-raised': null, released: 'release', 'ceiling-reached': null, 'timed-out': null, 'window-not-run': null,
  voided: null, 'row-moved': null, 'switch-refused': 'verdict', restored: null, 'no-other-way': null, 'not-entrustable': 'why',
};
const WHYS = ['secret', 'action', 'task', 'no-options', 'ask-me', 'unknown-effect', 'spec-or-scope-in-a-batch'];
const textOf = (head: string, param: string | null): string => (param === null ? head : `${head}:${param}`);

export function entrustReasonCases(m: EntrustModule): Record<string, SuiteCase> {
  return {
    'the return heads are Table 2h\'s, written out, plus the door\'s not-entrustable': () => {
      expect([...m.ENTRUST_RETURN_HEADS].sort()).toEqual(Object.keys(HEAD_PARAMS).sort());
      expect(Object.keys(m.ENTRUST_RETURN_REASON_MAP).sort()).toEqual(Object.keys(HEAD_PARAMS).sort());
    },
    'each head names who decides it and what its parameter is': () => {
      for (const [head, kind] of Object.entries(PARAM_KINDS)) {
        const row = m.ENTRUST_RETURN_REASON_MAP[head as never] as { decidedBy: readonly string[]; param: string | null };
        expect(row.param, head).toBe(kind);
        expect([...row.decidedBy], head).toEqual([...DECIDED_BY[head]!]);
      }
    },
    'the why-words are Q6\'s seven': () => {
      expect([...m.NOT_ENTRUSTABLE_WHYS]).toEqual(WHYS);
      expect(Object.keys(m.NOT_ENTRUSTABLE_WHY_MAP)).toEqual(WHYS);
      for (const w of WHYS) expect((m.NOT_ENTRUSTABLE_WHY_MAP as Record<string, string>)[w]!.length, w).toBeGreaterThan(5);
    },
    'every head round-trips through its text and back': () => {
      for (const [head, param] of Object.entries(HEAD_PARAMS)) {
        const reason = { head: head as never, param };
        expect(m.entrustReasonText(reason), head).toBe(textOf(head, param));
        expect(m.readEntrustReason(textOf(head, param)), head).toEqual(reason);
      }
    },
    'the parameter kinds each accept their own values': () => {
      for (const member of ['O1', 'O3', 'O8', 'approve-spec', 'link-team', 'pick-option', 'change-goal']) expect(m.readEntrustReason(`operator-only:${member}`), member).toEqual({ head: 'operator-only', param: member });
      for (const cause of ['act-ceiling-hit', 'staging-absent', 'unknown', 'off-model']) expect(m.readEntrustReason(`entrust-refused:${cause}`), cause).toEqual({ head: 'entrust-refused', param: cause });
      for (const why of WHYS) expect(m.readEntrustReason(`not-entrustable:${why}`), why).toEqual({ head: 'not-entrustable', param: why });
      expect(m.readEntrustReason('released:rung')).toEqual({ head: 'released', param: 'rung' });
      expect(m.readEntrustReason('switch-refused:sign-in-off')).toEqual({ head: 'switch-refused', param: 'sign-in-off' });
    },
    'text it does not know reads unknown: an unknown head, a near word, a missing or stray or malformed parameter': () => {
      const bad = [
        '', ':', 'made-up', 'entrust-refuse:x', 'Operator-only:O2', 'OPERATOR-ONLY:O2', ' operator-only:O2', 'operator-only:O2 ',
        'constructor', 'toString', '__proto__', 'hasOwnProperty:x',
        'operator-only', 'entrust-refused', 'not-ready', 'released', 'switch-refused', 'not-entrustable',
        'no-stated-class:x', 'only-you-know:x', 'rung-not-raised:x', 'timed-out:x', 'no-other-way:',
        'operator-only:', 'operator-only:O9', 'operator-only:unknown', 'operator-only:o2', 'operator-only:Spend Money', 'operator-only:O2:x',
        'entrust-refused:Bad Cause', 'entrust-refused:', 'entrust-refused:-x', 'entrust-refused:x-', 'entrust-refused:x--y', 'not-ready:Renewing',
        'switch-refused:x y', 'released:other', 'released:Rung', 'not-entrustable:made-up', 'not-entrustable:Secret', 'not-entrustable:',
      ];
      for (const t of bad) expect(m.readEntrustReason(t), JSON.stringify(t)).toBe('unknown');
    },
    'a value that is not text reads unknown': () => {
      for (const v of [null, undefined, 0, 1, true, {}, [], ['no-stated-class'], { head: 'no-stated-class', param: null }]) expect(m.readEntrustReason(v), String(v)).toBe('unknown');
    },
    'the cell\'s own heads, their parameters and their text': () => {
      expect([...m.ENTRUST_CELL_HEADS]).toEqual(['entrust-refused', 'operator-only', 'server-not-isolated', 'unmeasured', 'revision-stale', 'not-the-entrusted-row',
        'not-the-entrusted-effect', 'entrustment-ended']);
      const kinds: Record<string, string | null> = { 'entrust-refused': 'cause', 'operator-only': 'member', 'server-not-isolated': null, unmeasured: null, 'revision-stale': null,
        'not-the-entrusted-row': null, 'not-the-entrusted-effect': null, 'entrustment-ended': null };
      for (const [head, kind] of Object.entries(kinds)) expect((m.ENTRUST_CELL_REASON_MAP[head as never] as { param: string | null }).param, head).toBe(kind);
      expect(m.ENTRUST_STAGING_ABSENT).toBe('staging-absent');
      expect(m.ENTRUST_UNKNOWN_CAUSE).toBe('unknown');
      expect(m.entrustReasonText({ head: 'entrust-refused', param: 'staging-absent' })).toBe('entrust-refused:staging-absent');
      expect(m.entrustReasonText({ head: 'entrust-refused', param: 'unknown' })).toBe('entrust-refused:unknown');
      expect(m.entrustReasonText({ head: 'revision-stale', param: null })).toBe('revision-stale');
      expect(m.entrustReasonText({ head: 'not-the-entrusted-row', param: null })).toBe('not-the-entrusted-row');
      expect(m.entrustReasonText({ head: 'not-the-entrusted-effect', param: null })).toBe('not-the-entrusted-effect');
      expect(m.entrustReasonText({ head: 'entrustment-ended', param: null })).toBe('entrustment-ended');
      expect(m.entrustReasonText({ head: 'operator-only', param: 'change-goal' })).toBe('operator-only:change-goal');
      expect(m.entrustReasonText({ head: 'server-not-isolated', param: null })).toBe('server-not-isolated');
    },
  };
}

// ----------------------------------------------------------------------------------------------------------- the rung reason

const RUNG_WORDS = ['off', 'chat', 'advise', 'full'] as const;
const BELOW_ADVISE: readonly string[] = ['off', 'chat'];
/** The rule, written by hand: the operator's own rung below `advise` wins; else a cap holding the effective rung below it. */
const rungRule = (operator: string, effective: string): string | null =>
  (BELOW_ADVISE.includes(operator) ? 'rung-not-raised' : BELOW_ADVISE.includes(effective) ? 'released:rung' : null);

export function entrustRungCases(m: EntrustModule): Record<string, SuiteCase> {
  return {
    'over every pair of operator rung and effective rung, the answer is the hand-written rule': () => {
      for (const op of RUNG_WORDS) for (const eff of RUNG_WORDS) expect(m.entrustRungReason(op, eff), `${op}/${eff}`).toBe(rungRule(op, eff));
    },
    'Pause (operator chat) answers rung-not-raised, and the word wins when a cap also holds': () => {
      expect(m.entrustRungReason('chat', 'chat')).toBe('rung-not-raised');
      expect(m.entrustRungReason('chat', 'off')).toBe('rung-not-raised');
      expect(m.entrustRungReason('off', 'off')).toBe('rung-not-raised');
      expect(m.entrustRungReason('off', 'chat')).toBe('rung-not-raised');
    },
    'a cap alone answers released:rung': () => {
      expect(m.entrustRungReason('full', 'chat')).toBe('released:rung');
      expect(m.entrustRungReason('advise', 'chat')).toBe('released:rung');
      expect(m.entrustRungReason('full', 'off')).toBe('released:rung');
    },
    'advise and above answer null': () => {
      expect(m.entrustRungReason('advise', 'advise')).toBeNull();
      expect(m.entrustRungReason('full', 'advise')).toBeNull();
      expect(m.entrustRungReason('full', 'full')).toBeNull();
    },
    'the answers read back as return reasons': () => {
      expect(m.readEntrustReason('rung-not-raised')).toEqual({ head: 'rung-not-raised', param: null });
      expect(m.readEntrustReason('released:rung')).toEqual({ head: 'released', param: 'rung' });
    },
  };
}

// ---------------------------------------------------------------------------------------------- the readers and the exemption

export function entrustReadersCases(m: EntrustModule): Record<string, SuiteCase> {
  return {
    'every ladder reader is placed, refuses or passes': () => {
      expect(LADDER_READERS.length).toBeGreaterThan(0);
      for (const r of LADDER_READERS) expect(['refuses', 'passes'], r).toContain(m.ENTRUST_READER_PLACES[r]);
    },
    'launch-profile-unmet passes: the gate order\'s step 6 refuses it first': () => {
      expect(m.ENTRUST_READER_PLACES['launch-profile-unmet']).toBe('passes');
    },
    'the refusing readers are empty today, and are the placed-refuses readers': () => {
      expect([...m.ENTRUST_REFUSING_READERS]).toEqual([]);
      for (const r of LADDER_READERS) expect(m.ENTRUST_REFUSING_READERS.includes(r), r).toBe(m.ENTRUST_READER_PLACES[r] === 'refuses');
    },
    'the exempt causes are exactly shared-user': () => {
      expect([...m.ENTRUST_EXEMPT_CAUSES]).toEqual(['shared-user']);
    },
  };
}

// -------------------------------------------------------------------------------------------------- the entrustable predicate

type Row = Parameters<EntrustModule['entrustable']>[0];
const row = (over: Partial<Row> = {}): Row => ({
  rowKind: 'item', itemKind: 'decide', hasAction: false, optionsCount: 2, storedClass: 'none', storedEffect: 'pick-option',
  askMe: 'not-marked', via: 'tap', ...over,
});
const ask = (over: Partial<Row> = {}): Row => row({ rowKind: 'ask', itemKind: null, ...over });

export function entrustableCases(m: EntrustModule): Record<string, SuiteCase> {
  /** The answer as one word: `ok:<effect>:<members>` or the refusal's text, written by hand. */
  const said = (r: Row): string => {
    const a = m.entrustable(r);
    return a.ok ? `ok:${a.effect}:${a.members.join(',')}` : `${a.reason.head}${a.reason.param === null ? '' : `:${a.reason.param}`}`;
  };
  const each = (name: string, cases: readonly (readonly [Row, string])[]): [string, SuiteCase] =>
    [name, () => { for (const [r, want] of cases) expect(said(r), `${JSON.stringify(r)}`).toBe(want); }];
  return Object.fromEntries([
    each('Table 2b: none with pick-option on a decide item is one tap, with no members', [
      [row(), 'ok:pick-option:'],
      [row({ optionsCount: 1 }), 'ok:pick-option:'],
      [row({ storedClass: 'none', via: 'batch' }), 'ok:pick-option:'],
    ]),
    each('Table 2b: O3 with approve-spec or widen-scope is one tap, and never in a batch', [
      [row({ storedClass: 'O3', storedEffect: 'approve-spec' }), 'ok:approve-spec:O3'],
      [row({ storedClass: 'O3', storedEffect: 'widen-scope' }), 'ok:widen-scope:O3'],
      [row({ storedClass: 'O3', storedEffect: 'approve-spec', via: 'batch' }), 'not-entrustable:spec-or-scope-in-a-batch'],
      [row({ storedClass: 'O3', storedEffect: 'widen-scope', via: 'batch' }), 'not-entrustable:spec-or-scope-in-a-batch'],
      [row({ storedClass: 'none', storedEffect: 'approve-spec' }), 'ok:approve-spec:O3'],
      [row({ storedClass: 'none', storedEffect: 'approve-spec', via: 'batch' }), 'not-entrustable:spec-or-scope-in-a-batch'],
    ]),
    each('Table 2b: O3 with approve-dod or accept-limit is the operator\'s, and a pick-option with O3 names the effect', [
      [row({ storedClass: 'O3', storedEffect: 'approve-dod' }), 'operator-only:approve-dod'],
      [row({ storedClass: 'O3', storedEffect: 'accept-limit' }), 'operator-only:accept-limit'],
      [row({ storedClass: 'O3', storedEffect: 'pick-option' }), 'operator-only:pick-option'],
      [row({ storedClass: 'O3', storedEffect: 'state-a-fact' }), 'operator-only:state-a-fact'],
    ]),
    each('Table 2b: O5 with state-a-fact on a value item is one tap, with no options needed', [
      [row({ itemKind: 'value', optionsCount: 0, storedClass: 'O5', storedEffect: 'state-a-fact' }), 'ok:state-a-fact:O5'],
      [row({ itemKind: 'value', optionsCount: 3, storedClass: 'O5', storedEffect: 'state-a-fact' }), 'ok:state-a-fact:O5'],
      [row({ storedClass: 'none', storedEffect: 'state-a-fact' }), 'ok:state-a-fact:O5'],
      [row({ storedClass: 'O5', storedEffect: 'pick-option' }), 'operator-only:pick-option'],
      [row({ storedClass: 'O5', storedEffect: 'widen-scope' }), 'operator-only:widen-scope'],
    ]),
    each('Table 2b: O7 and O8 are never entrusted, whatever the effect', ['O7', 'O8'].flatMap((c) =>
      ['pick-option', 'approve-spec', 'state-a-fact', 'link-team'].map((e): [Row, string] => [row({ storedClass: c, storedEffect: e }), `operator-only:${c}`]))),
    each('Table 2b: O1, O2, O4 and O6 are never entrusted', ['O1', 'O2', 'O4', 'O6'].flatMap((c) =>
      ['pick-option', 'approve-spec'].map((e): [Row, string] => [row({ storedClass: c, storedEffect: e }), `operator-only:${c}`]))),
    each('Table 2b: no class, unclassed and unknown are never entrusted: no-stated-class', [
      [row({ storedClass: null }), 'no-stated-class'],
      [row({ storedClass: 'unclassed' }), 'no-stated-class'],
      [row({ storedClass: 'unknown' }), 'no-stated-class'],
      [row({ storedClass: 'unchecked' }), 'no-stated-class'],
      [row({ storedClass: 'O9' }), 'no-stated-class'],
      [row({ storedClass: null, storedEffect: 'publish' }), 'no-stated-class'],
    ]),
    each('Table 2b: no effect is no-stated-class, and an effect this build does not know is not-entrustable', [
      [row({ storedEffect: null }), 'no-stated-class'],
      [row({ storedEffect: undefined }), 'no-stated-class'],
      [row({ storedEffect: 'made-up' }), 'not-entrustable:unknown-effect'],
      [row({ storedEffect: 'answer-item' }), 'not-entrustable:unknown-effect'],
      [row({ storedEffect: 'rule-entrusted' }), 'not-entrustable:unknown-effect'],
      [row({ storedEffect: 'renew' }), 'not-entrustable:unknown-effect'],
      [row({ storedEffect: 42 }), 'not-entrustable:unknown-effect'],
    ]),
    each('Table 2b: an irreversible effect, or one refused at every rung, is the operator\'s', [
      [row({ storedEffect: 'publish' }), 'operator-only:publish'],
      [row({ storedEffect: 'message-people' }), 'operator-only:message-people'],
      [row({ storedEffect: 'deploy' }), 'operator-only:deploy'],
      [row({ storedEffect: 'accept-limit' }), 'operator-only:accept-limit'],
      [row({ storedClass: 'O1', storedEffect: 'publish' }), 'operator-only:publish'],
      [row({ storedEffect: 'spend' }), 'operator-only:spend'],
    ]),
    each('Table 2b: a stated none with another effect covers nothing', [
      [row({ storedEffect: 'link-team' }), 'operator-only:link-team'],
      [row({ storedEffect: 'relay' }), 'operator-only:relay'],
      [row({ storedEffect: 'approve-dod' }), 'operator-only:approve-dod'],
    ]),
    each('Table 2f: a secret, an action, a task and an item with no options to pick have no control', [
      [row({ itemKind: 'secret' }), 'not-entrustable:secret'],
      [row({ hasAction: true }), 'not-entrustable:action'],
      [row({ itemKind: 'do' }), 'not-entrustable:task'],
      [row({ optionsCount: 0 }), 'not-entrustable:no-options'],
      // A value item needs no options for its fact, but pick-option on one with none has nothing to pick (review 5210 F6).
      [row({ itemKind: 'value', optionsCount: 0, storedClass: 'none', storedEffect: 'pick-option' }), 'not-entrustable:no-options'],
      [row({ itemKind: 'value', optionsCount: 2, storedClass: 'none', storedEffect: 'pick-option' }), 'ok:pick-option:'],
      [row({ itemKind: 'value', optionsCount: 0, storedClass: 'O5', storedEffect: 'state-a-fact' }), 'ok:state-a-fact:O5'],
      [row({ itemKind: 'secret', optionsCount: 0 }), 'not-entrustable:secret'],
      [row({ itemKind: 'secret', hasAction: true }), 'not-entrustable:secret'],
      [row({ itemKind: 'do', hasAction: true }), 'not-entrustable:action'],
      [row({ itemKind: 'do', optionsCount: 0 }), 'not-entrustable:task'],
    ]),
    each('Table 2f: an "Ask me" row has no control, and an unmeasured mark is unmeasured', [
      [row({ askMe: 'marked' }), 'not-entrustable:ask-me'],
      [row({ askMe: 'unmeasured' }), 'unmeasured'],
      [row({ askMe: 'marked', itemKind: 'secret' }), 'not-entrustable:ask-me'],
      [row({ askMe: 'unmeasured', itemKind: 'secret' }), 'unmeasured'],
      [ask({ askMe: 'marked' }), 'not-entrustable:ask-me'],
      [ask({ askMe: 'unmeasured' }), 'unmeasured'],
    ]),
    each('a row whose kind and item kind disagree is unmeasured', [
      [row({ itemKind: null }), 'unmeasured'],
      [ask({ itemKind: 'decide' }), 'unmeasured'],
      [ask({ itemKind: 'do' }), 'unmeasured'],
    ]),
    each('Table 2f: an ask is entrustable only as none with pick-option', [
      [ask(), 'ok:pick-option:'],
      [ask({ via: 'batch' }), 'ok:pick-option:'],
      [ask({ storedClass: 'O3', storedEffect: 'pick-option' }), 'operator-only:O3'],
      [ask({ storedClass: 'O3', storedEffect: 'approve-spec' }), 'operator-only:O3'],
      [ask({ storedClass: 'none', storedEffect: 'approve-spec' }), 'operator-only:O3'],
      [ask({ storedClass: 'O5', storedEffect: 'state-a-fact' }), 'operator-only:O5'],
      [ask({ storedClass: 'none', storedEffect: 'link-team' }), 'operator-only:link-team'],
      [ask({ storedClass: 'O7' }), 'operator-only:O7'],
      [ask({ optionsCount: 0 }), 'not-entrustable:no-options'],
      [ask({ storedClass: null }), 'no-stated-class'],
      [ask({ storedEffect: null }), 'no-stated-class'],
    ]),
    each('the answer names the members in class order, without repeats', [
      [row({ storedClass: 'O3', storedEffect: 'widen-scope' }), 'ok:widen-scope:O3'],
      [row({ storedClass: 'none', storedEffect: 'widen-scope' }), 'ok:widen-scope:O3'],
    ]),
  ]);
}

// -------------------------------------------------------------------------------------------------------------- mutant sets

const KEY = 'shared/entrust.ts';
const set = (cases: (m: EntrustModule) => Record<string, SuiteCase>, mutants: MutantSet<EntrustModule>['mutants']): MutantSet<EntrustModule> =>
  ({ modulePath: ENTRUST_TS, mutants, suite: cases });

const MOVES_SET = set(entrustMovesCases, [
  { id: 'ENT-V-1 an extra edge ruled to queued', old: "  { from: 'staged', to: 'returned', trigger: 'voided, row moved, or the window not run in eight hours' },\n];",
    new: "  { from: 'staged', to: 'returned', trigger: 'voided, row moved, or the window not run in eight hours' },\n  { from: 'ruled', to: 'queued', trigger: 'a ruling undone' },\n];" },
  { id: 'ENT-V-2 the edge handed to returned dropped', old: "  { from: 'handed', to: 'returned', trigger: 'hand-back, deadline, not ready, refused, row moved' },\n", new: '' },
  { id: 'ENT-V-3 the handed deadline dropped', old: "  handed: { state: 'handed', wallMs: 20 * MINUTE, observedMs: null, endsIn: ['returned'], reasons: ['timed-out'] },\n", new: '' },
  { id: 'ENT-V-4 a terminal derived as a state nothing enters', old: '!ENTRUST_TRANSITIONS.some((t) => t.from === s)', new: '!ENTRUST_TRANSITIONS.some((t) => t.to === s)' },
]);

const REASON_SET = set(entrustReasonCases, [
  { id: 'ENT-V-5 an unknown head read as entrust-refused', old: "if (!isEntrustReturnHead(head)) return 'unknown';", new: "if (!isEntrustReturnHead(head)) return { head: 'entrust-refused', param: 'unknown' };" },
]);

const RUNG_SET = set(entrustRungCases, [
  { id: 'ENT-V-8 released:rung when both hold', old: "if (rungRank(operatorRung) < advise) return 'rung-not-raised';",
    new: "if (rungRank(operatorRung) < advise && rungRank(effectiveRung) >= advise) return 'rung-not-raised';" },
  { id: 'ENT-V-9 advise read as below', old: "if (rungRank(effectiveRung) < advise) return 'released:rung';", new: "if (rungRank(effectiveRung) <= advise) return 'released:rung';" },
]);

const READERS_SET = set(entrustReadersCases, [
  { id: 'ENT-V-6 the reader derivation inverted', old: "ENTRUST_READER_PLACES[r] === 'refuses'", new: "ENTRUST_READER_PLACES[r] === 'passes'" },
  { id: 'ENT-V-7 the exemption gains unwitnessed-third', old: "ENTRUST_EXEMPT_CAUSES: readonly LadderCause[] = ['shared-user'];", new: "ENTRUST_EXEMPT_CAUSES: readonly LadderCause[] = ['shared-user', 'unwitnessed-third'];" },
]);

const ENTRUSTABLE_SET = set(entrustableCases, [
  { id: 'ENT-V-10 unknown read as no member', old: 'const stated = classMembersOf(row.storedClass);', new: "const stated = classMembersOf(row.storedClass).filter((c) => c !== 'unknown');" },
  { id: 'ENT-V-11 an effect with none stated admitted', old: "if (effect === null) return refused('no-stated-class');", new: "if (effect === null) return { ok: true, effect: PICK_OPTION, members: stated };" },
  { id: 'ENT-V-12 a secret admitted', old: "if (row.itemKind === 'secret') return refused('not-entrustable', 'secret');\n", new: '' },
  { id: 'ENT-V-13 O3 admitted in a batch', old: "if (row.via === 'batch' && members.includes('O3'))", new: 'if (false)' },
  { id: 'ENT-V-14 coverage read from the class only', old: 'ENTRUST_COVERS.includes(c) && effectRow.covers.includes(c))', new: 'ENTRUST_COVERS.includes(c))' },
  { id: 'ENT-V-15 a pick-option with no options admitted on a value item', old: "if (effect === PICK_OPTION && row.optionsCount < 1) return refused(", new: 'if (false) return refused(' },
]);

export const ENTRUST_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [`${KEY}#entrustMoveAllowed`]: MOVES_SET as MutantSet<never>,
  [`${KEY}#readEntrustReason`]: REASON_SET as MutantSet<never>,
  [`${KEY}#entrustRungReason`]: RUNG_SET as MutantSet<never>,
  [`${KEY}#ENTRUST_REFUSING_READERS`]: READERS_SET as MutantSet<never>,
  [`${KEY}#entrustable`]: ENTRUSTABLE_SET as MutantSet<never>,
};
