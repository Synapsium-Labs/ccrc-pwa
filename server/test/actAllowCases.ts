// The act write verdict's allow rules' cases (Overlord W2, act rows A, Task A6). Written from the rule text alone, as an oracle
// independent of the module: the verdict answers the FIRST rule that applies, in this order: (1) not in a transaction, (2) a
// forged allow, (3) a spent allow, (4) the row's shape (state, target, fault), (5) the allow must equal the write, naming the
// first field that differs (act, effect, programme, incarnation, natural key, cell, generation, widens), (6) the cell (only
// `allow` is built; `armed`, `proposal`, `by-grant` and any other word are `cell-not-built`), (7) the operation key, the natural
// key and the ceiling, (8) ok. Run by `overlord-acts.test.ts` against the real module, and by the mutation sets against each mutant.
import { expect } from 'vitest';
import type { ActAnswer } from '../../shared/overlordActs.js';
import type { ActsModule } from './actCases.js';
import type { SuiteCase } from './sim/mutate.js';

type M = ActsModule;
type Facts = Parameters<M['actWriteVerdict']>[0];
type Allow = Facts['allow'];
type Fresh = Extract<Allow, { kind: 'fresh' }>;
type Asked = Facts['asked'];

const KEY = '["relay","request",7,2]';
const holder = (id: number): ActAnswer => ({ id, kind: 'relay', state: 'done', outcome: null, naturalKey: 'k', targets: [], requestId: null });
const OVER = { pass: false, word: 'act-ceiling', group: 'relay', scope: 'all', limit: 30, latch: 'act-ceiling-hit' } as const;
const UNAVAILABLE = { pass: false, word: 'unavailable', group: 'relay', why: 'no count', latch: null } as const;

const fresh = (over: Partial<Omit<Fresh, 'kind'>> = {}): Fresh => ({
  kind: 'fresh', act: 'relay', effect: null, programme: 3, incarnation: 2, naturalKey: KEY, cell: 'allow', generation: 5, ...over,
});
const asked = (over: Partial<Asked> = {}): Asked => ({
  act: 'relay', effect: null, programme: { slug: 'prog-a', id: 3, incarnation: 2 }, cell: 'allow', generation: 5, widens: null, ...over,
});

interface Over extends Partial<Omit<Facts, 'allow' | 'asked'>> {
  readonly allow?: Allow;          // a whole allow read, replacing the fresh one
  readonly fresh?: Partial<Omit<Fresh, 'kind'>>;   // fields of the fresh allow to change
  readonly asked?: Partial<Asked>;
}
const facts = (m: M, over: Over = {}): Facts => {
  const { allow, fresh: freshOver, asked: askedOver, ...rest } = over;
  return {
    inTransaction: true, state: 'done', natural: m.actNaturalKey('relay', { kind: 'request', id: 7, revision: 2 }), fault: null,
    opKeyHolder: null, naturalKeyHolder: null, ceiling: { pass: true },
    allow: allow ?? fresh(freshOver), asked: asked(askedOver),
    ...rest,
  };
};
const mismatch = (detail: string) => ({ ok: false, error: 'allow-mismatch', detail });
const errorOf = (v: ReturnType<M['actWriteVerdict']>): string => (v.ok ? 'ok' : v.error);

export function actWriteAllowCases(m: M): Record<string, SuiteCase> {
  const verdict = (over: Over = {}) => m.actWriteVerdict(facts(m, over));
  const natural8 = m.actNaturalKey('relay', { kind: 'request', id: 8, revision: 2 });
  const cases: Record<string, SuiteCase> = {};

  cases['the base facts pass: an allow equal to the write, the allow cell, no holder, under the ceiling'] = () => {
    expect(verdict()).toEqual({ ok: true });
  };

  // Rules 1 to 3: the allow's own kinds.
  cases['a forged allow is allow-forged'] = () => {
    expect(errorOf(verdict({ allow: { kind: 'forged' } }))).toBe('allow-forged');
  };
  cases['a spent allow is allow-spent'] = () => {
    expect(errorOf(verdict({ allow: { kind: 'spent' } }))).toBe('allow-spent');
  };
  cases['forged wins over a bad state, a null natural, a fault, a held key, an unread key and a ceiling refusal'] = () => {
    const forged = { kind: 'forged' } as const;
    expect(errorOf(verdict({ allow: forged, state: 'refused' }))).toBe('allow-forged');
    expect(errorOf(verdict({ allow: forged, natural: null }))).toBe('allow-forged');
    expect(errorOf(verdict({ allow: forged, fault: 'op.key' }))).toBe('allow-forged');
    expect(errorOf(verdict({ allow: forged, opKeyHolder: holder(1) }))).toBe('allow-forged');
    expect(errorOf(verdict({ allow: forged, opKeyHolder: { unmeasured: 'disk' } }))).toBe('allow-forged');
    expect(errorOf(verdict({ allow: forged, naturalKeyHolder: holder(2) }))).toBe('allow-forged');
    expect(errorOf(verdict({ allow: forged, ceiling: OVER }))).toBe('allow-forged');
    expect(errorOf(verdict({ allow: forged, ceiling: UNAVAILABLE }))).toBe('allow-forged');
  };
  cases['forged wins over an asked write that would not match, and over an unbuilt cell'] = () => {
    const forged = { kind: 'forged' } as const;
    expect(errorOf(verdict({ allow: forged, asked: { act: 'escalate-request', generation: 9, cell: 'armed' } }))).toBe('allow-forged');
  };
  cases['spent wins over a bad state, a null natural, a fault, held keys and a ceiling refusal'] = () => {
    const spent = { kind: 'spent' } as const;
    expect(errorOf(verdict({ allow: spent, state: 'refused' }))).toBe('allow-spent');
    expect(errorOf(verdict({ allow: spent, natural: null }))).toBe('allow-spent');
    expect(errorOf(verdict({ allow: spent, fault: 'op.key' }))).toBe('allow-spent');
    expect(errorOf(verdict({ allow: spent, opKeyHolder: holder(1) }))).toBe('allow-spent');
    expect(errorOf(verdict({ allow: spent, naturalKeyHolder: holder(2) }))).toBe('allow-spent');
    expect(errorOf(verdict({ allow: spent, ceiling: OVER }))).toBe('allow-spent');
  };
  cases['spent wins over an asked write that would not match, and over an unbuilt cell'] = () => {
    const spent = { kind: 'spent' } as const;
    expect(errorOf(verdict({ allow: spent, asked: { act: 'escalate-request', generation: 9, cell: 'armed' } }))).toBe('allow-spent');
  };
  cases['not-in-transaction wins over a forged allow, a spent allow and a fresh one'] = () => {
    for (const allow of [{ kind: 'forged' }, { kind: 'spent' }, fresh()] as const) {
      expect(errorOf(verdict({ inTransaction: false, allow }))).toBe('not-in-transaction');
    }
    expect(errorOf(verdict({ inTransaction: false, fresh: { act: 'other' }, state: 'refused', natural: null, fault: 'f', opKeyHolder: holder(1), ceiling: OVER })))
      .toBe('not-in-transaction');
  };

  // Rule 4: the row's shape, after rules 2 and 3 and before rule 5.
  cases['a bad state, a null natural and a fault are bad-row when the allow matches'] = () => {
    expect(verdict({ state: 'refused' })).toEqual({ ok: false, error: 'bad-row', detail: 'state refused' });
    expect(verdict({ natural: null })).toEqual({ ok: false, error: 'bad-row', detail: 'target' });
    expect(verdict({ fault: 'op.key' })).toEqual({ ok: false, error: 'bad-row', detail: 'op.key' });
  };
  cases['pending and done are the states the door enters, with an allow'] = () => {
    for (const state of ['pending', 'done']) expect(verdict({ state }), state).toEqual({ ok: true });
  };
  cases['rule 4 before rule 5: a bad row with a mismatched allow is bad-row'] = () => {
    expect(verdict({ state: 'refused', fresh: { act: 'escalate-request' } })).toEqual({ ok: false, error: 'bad-row', detail: 'state refused' });
    expect(verdict({ natural: null, fresh: { act: 'escalate-request' } })).toEqual({ ok: false, error: 'bad-row', detail: 'target' });
    expect(verdict({ fault: 'op.key', fresh: { generation: 9 } })).toEqual({ ok: false, error: 'bad-row', detail: 'op.key' });
    expect(verdict({ state: 'unknown', asked: { cell: 'armed' }, fresh: { cell: 'proposal' } })).toEqual({ ok: false, error: 'bad-row', detail: 'state unknown' });
  };
  cases['rule 4 before rule 6: a bad row with an unbuilt cell is bad-row'] = () => {
    expect(verdict({ state: 'refused', fresh: { cell: 'armed' }, asked: { cell: 'armed' } })).toEqual({ ok: false, error: 'bad-row', detail: 'state refused' });
  };

  // Rule 4's programme arm: an asked programme's id and incarnation are both null or both set.
  const idAlone = { programme: { slug: 'prog-a', id: 3, incarnation: null } } as const;
  const incarnationAlone = { programme: { slug: 'prog-a', id: null, incarnation: 2 } } as const;
  const badProgramme = { ok: false, error: 'bad-row', detail: 'programme' };
  cases['an asked programme with its id alone is bad-row programme'] = () => {
    expect(verdict({ asked: idAlone })).toEqual(badProgramme);
  };
  cases['an asked programme with its incarnation alone is bad-row programme'] = () => {
    expect(verdict({ asked: incarnationAlone })).toEqual(badProgramme);
  };
  cases['a half-set asked programme is bad-row whatever the allow names'] = () => {
    for (const asked of [idAlone, incarnationAlone]) {
      expect(verdict({ asked, fresh: { programme: null, incarnation: null } })).toEqual(badProgramme);
      expect(verdict({ asked, fresh: { programme: 3, incarnation: null } })).toEqual(badProgramme);
    }
  };
  cases['a half-set asked programme loses to forged, spent and not-in-transaction'] = () => {
    for (const asked of [idAlone, incarnationAlone]) {
      expect(errorOf(verdict({ asked, allow: { kind: 'forged' } }))).toBe('allow-forged');
      expect(errorOf(verdict({ asked, allow: { kind: 'spent' } }))).toBe('allow-spent');
      expect(errorOf(verdict({ asked, inTransaction: false }))).toBe('not-in-transaction');
    }
  };
  cases['a half-set asked programme comes after the state, target and fault checks'] = () => {
    for (const asked of [idAlone, incarnationAlone]) {
      expect(verdict({ asked, state: 'refused' })).toEqual({ ok: false, error: 'bad-row', detail: 'state refused' });
      expect(verdict({ asked, natural: null })).toEqual({ ok: false, error: 'bad-row', detail: 'target' });
      expect(verdict({ asked, fault: 'op.key' })).toEqual({ ok: false, error: 'bad-row', detail: 'op.key' });
    }
  };
  cases['a half-set asked programme wins over an allow mismatch, an unbuilt cell, and the keys and ceiling'] = () => {
    for (const asked of [idAlone, incarnationAlone]) {
      expect(verdict({ asked, fresh: { act: 'escalate-request' } })).toEqual(badProgramme);
      expect(verdict({ asked, fresh: { generation: 9 } })).toEqual(badProgramme);
      expect(verdict({ asked, fresh: { programme: 4, incarnation: 3 } })).toEqual(badProgramme);
      expect(verdict({ asked: { ...asked, cell: 'armed' }, fresh: { cell: 'armed' } })).toEqual(badProgramme);
      expect(verdict({ asked: { ...asked, cell: 'armed' }, fresh: { cell: 'allow' } })).toEqual(badProgramme);
      expect(verdict({ asked, opKeyHolder: holder(3) })).toEqual(badProgramme);
      expect(verdict({ asked, naturalKeyHolder: holder(4) })).toEqual(badProgramme);
      expect(verdict({ asked, ceiling: OVER })).toEqual(badProgramme);
    }
  };
  cases['a half-set asked programme wins over a wrong widening'] = () => {
    expect(verdict({ asked: { ...idAlone, widens: { programme: 'prog-a' } } })).toEqual(badProgramme);
    expect(verdict({ fresh: { effect: 'widen-scope' }, asked: { ...incarnationAlone, effect: 'widen-scope', widens: null } })).toEqual(badProgramme);
  };
  cases['an asked programme with id and incarnation both set or both null is not bad-row'] = () => {
    expect(verdict({ asked: { programme: { slug: 'prog-a', id: 3, incarnation: 2 } } })).toEqual({ ok: true });
    expect(verdict({ fresh: { programme: null, incarnation: null }, asked: { programme: { slug: 'prog-a', id: null, incarnation: null } } })).toEqual({ ok: true });
  };

  // Rule 5's programme pairings: null/set between the allow and an asked programme that has a slug.
  cases['pairing: allow null/null against asked id null and incarnation null passes'] = () => {
    expect(verdict({ fresh: { programme: null, incarnation: null }, asked: { programme: { slug: 'prog-a', id: null, incarnation: null } } })).toEqual({ ok: true });
  };
  cases['pairing: allow 3/2 against asked 3/2 passes'] = () => {
    expect(verdict({ fresh: { programme: 3, incarnation: 2 }, asked: { programme: { slug: 'prog-a', id: 3, incarnation: 2 } } })).toEqual({ ok: true });
  };
  cases['pairing: allow 3/2 against asked id null and incarnation null is allow-mismatch programme'] = () => {
    expect(verdict({ fresh: { programme: 3, incarnation: 2 }, asked: { programme: { slug: 'prog-a', id: null, incarnation: null } } })).toEqual(mismatch('programme'));
  };
  cases['pairing: allow null/null against asked 3/2 is allow-mismatch programme'] = () => {
    expect(verdict({ fresh: { programme: null, incarnation: null }, asked: { programme: { slug: 'prog-a', id: 3, incarnation: 2 } } })).toEqual(mismatch('programme'));
  };
  cases['with id and incarnation both null, the slug alone binds nothing: prog-a and prog-b both pass'] = () => {
    const none = { programme: null, incarnation: null };
    for (const slug of ['prog-a', 'prog-b']) {
      expect(verdict({ fresh: none, asked: { programme: { slug, id: null, incarnation: null } } }), slug).toEqual({ ok: true });
    }
  };
  cases['a widening with asked id and incarnation null: the slug it names passes, another is widens'] = () => {
    const base = { fresh: { effect: 'widen-scope', programme: null, incarnation: null } } as const;
    const askedWith = (widens: string) => ({ effect: 'widen-scope', programme: { slug: 'prog-a', id: null, incarnation: null }, widens: { programme: widens } });
    expect(verdict({ ...base, asked: askedWith('prog-a') })).toEqual({ ok: true });
    expect(verdict({ ...base, asked: askedWith('prog-b') })).toEqual(mismatch('widens'));
  };

  // Rule 5: each field changed alone, on the allow side.
  const allowSide: Array<[string, Partial<Omit<Fresh, 'kind'>>, string]> = [
    ['act', { act: 'escalate-request' }, 'act'],
    ['effect', { effect: 'other-effect' }, 'effect'],
    ['programme', { programme: 4 }, 'programme'],
    ['programme null', { programme: null }, 'programme'],
    ['incarnation', { incarnation: 3 }, 'incarnation'],
    ['incarnation null', { incarnation: null }, 'incarnation'],
    ['natural key', { naturalKey: '["relay","request",8,2]' }, 'natural key'],
    ['cell', { cell: 'armed' }, 'cell'],
    ['generation', { generation: 6 }, 'generation'],
  ];
  for (const [name, change, detail] of allowSide) {
    cases[`the allow's ${name} alone differing is allow-mismatch ${detail}`] = () => {
      expect(verdict({ fresh: change })).toEqual(mismatch(detail));
    };
  }

  // Rule 5: each field changed alone, on the asked side.
  const askedSide: Array<[string, Partial<Asked>, string]> = [
    ['act', { act: 'escalate-request' }, 'act'],
    ['effect', { effect: 'other-effect' }, 'effect'],
    ['programme id', { programme: { slug: 'prog-a', id: 4, incarnation: 2 } }, 'programme'],
    ['programme incarnation', { programme: { slug: 'prog-a', id: 3, incarnation: 3 } }, 'incarnation'],
    ['cell', { cell: 'armed' }, 'cell'],
    ['generation', { generation: 6 }, 'generation'],
  ];
  for (const [name, change, detail] of askedSide) {
    cases[`the asked write's ${name} alone differing is allow-mismatch ${detail}`] = () => {
      expect(verdict({ asked: change })).toEqual(mismatch(detail));
    };
  }
  cases['the natural key alone differing on the natural side is allow-mismatch natural key'] = () => {
    expect(natural8?.key).toBe('["relay","request",8,2]');
    expect(verdict({ natural: natural8 })).toEqual(mismatch('natural key'));
  };
  cases['an asked effect set against an allow effect of null is effect, and the reverse'] = () => {
    expect(verdict({ asked: { effect: 'widen-scope' } })).toEqual(mismatch('effect'));
    expect(verdict({ fresh: { effect: 'widen-scope' } })).toEqual(mismatch('effect'));
  };
  cases['a null asked programme against an allow naming programme 3 is programme'] = () => {
    expect(verdict({ asked: { programme: null } })).toEqual(mismatch('programme'));
  };
  cases['a null asked programme against an allow naming a programme but no incarnation is programme'] = () => {
    expect(verdict({ asked: { programme: null }, fresh: { incarnation: null } })).toEqual(mismatch('programme'));
  };
  cases['an asked programme against an allow naming none is programme'] = () => {
    expect(verdict({ fresh: { programme: null, incarnation: null } })).toEqual(mismatch('programme'));
  };
  cases['an asked programme against an allow naming its id but no incarnation is incarnation'] = () => {
    expect(verdict({ fresh: { incarnation: null } })).toEqual(mismatch('incarnation'));
  };
  cases['an allow with no programme and no incarnation, against an asked write with no programme, passes'] = () => {
    expect(verdict({ fresh: { programme: null, incarnation: null }, asked: { programme: null } })).toEqual({ ok: true });
  };
  cases['an allow naming an incarnation, against an asked write with no programme and an allow with no programme, is incarnation'] = () => {
    expect(verdict({ fresh: { programme: null, incarnation: 2 }, asked: { programme: null } })).toEqual(mismatch('incarnation'));
  };

  // Rule 5's order: two fields wrong at once name the earlier one.
  const order: Array<[string, Partial<Omit<Fresh, 'kind'>>, string]> = [
    ['act', { act: 'x' }, 'act'],
    ['effect', { effect: 'x' }, 'effect'],
    ['programme', { programme: 9 }, 'programme'],
    ['incarnation', { incarnation: 9 }, 'incarnation'],
    ['natural key', { naturalKey: 'x' }, 'natural key'],
    ['cell', { cell: 'armed' }, 'cell'],
    ['generation', { generation: 9 }, 'generation'],
  ];
  for (let i = 0; i < order.length; i += 1) {
    for (let j = i + 1; j < order.length; j += 1) {
      const earlier = order[i]!;
      const later = order[j]!;
      cases[`two fields wrong at once: ${earlier[0]} is named before ${later[0]}`] = () => {
        expect(verdict({ fresh: { ...earlier[1], ...later[1] } })).toEqual(mismatch(earlier[2]));
      };
    }
  }
  cases['a wrong field before a wrong widening names the field, whichever side is wrong'] = () => {
    // The widening is wrong (asked.widens set against an allow that is not widen-scope) and so is the generation.
    expect(verdict({ asked: { widens: { programme: 'prog-a' } }, fresh: { generation: 9 } })).toEqual(mismatch('generation'));
    expect(verdict({ asked: { widens: { programme: 'prog-a' }, generation: 9 } })).toEqual(mismatch('generation'));
    // The widening is wrong and so is the act.
    expect(verdict({ asked: { widens: { programme: 'prog-a' } }, fresh: { act: 'x' } })).toEqual(mismatch('act'));
  };
  cases['mixed sides: an allow-side act and an asked-side generation name the act'] = () => {
    expect(verdict({ fresh: { act: 'x' }, asked: { generation: 9 } })).toEqual(mismatch('act'));
    expect(verdict({ fresh: { generation: 9 }, asked: { effect: 'x' } })).toEqual(mismatch('effect'));
  };
  cases['every field wrong at once names the act'] = () => {
    expect(verdict({
      fresh: { act: 'x', effect: 'x', programme: 9, incarnation: 9, naturalKey: 'x', cell: 'armed', generation: 9 },
      asked: { widens: { programme: 'prog-b' } },
    })).toEqual(mismatch('act'));
  };

  // Rule 5: the widening, in its three forms.
  const widening = { widens: { programme: 'prog-a' }, effect: 'widen-scope' } as const;
  cases['a correct widening passes: both effects widen-scope, widens naming the asked programme'] = () => {
    expect(verdict({ fresh: { effect: 'widen-scope' }, asked: widening })).toEqual({ ok: true });
  };
  cases['widens set while the allow effect is not widen-scope is widens'] = () => {
    expect(verdict({ asked: { widens: { programme: 'prog-a' } } })).toEqual(mismatch('widens'));
    expect(verdict({ fresh: { effect: 'other-effect' }, asked: { effect: 'other-effect', widens: { programme: 'prog-a' } } })).toEqual(mismatch('widens'));
  };
  cases['widens null while the allow effect is widen-scope is widens'] = () => {
    expect(verdict({ fresh: { effect: 'widen-scope' }, asked: { effect: 'widen-scope', widens: null } })).toEqual(mismatch('widens'));
  };
  cases['widens naming another programme than the asked one is widens'] = () => {
    expect(verdict({ fresh: { effect: 'widen-scope' }, asked: { effect: 'widen-scope', widens: { programme: 'prog-b' } } })).toEqual(mismatch('widens'));
  };
  cases['widens set while the asked programme is null is widens'] = () => {
    expect(verdict({
      fresh: { effect: 'widen-scope', programme: null, incarnation: null },
      asked: { effect: 'widen-scope', programme: null, widens: { programme: 'prog-a' } },
    })).toEqual(mismatch('widens'));
  };
  cases['a widen-scope allow without a programme, widens null, is widens'] = () => {
    expect(verdict({
      fresh: { effect: 'widen-scope', programme: null, incarnation: null },
      asked: { effect: 'widen-scope', programme: null, widens: null },
    })).toEqual(mismatch('widens'));
  };
  cases['the widening is checked after the generation and before the cell is built'] = () => {
    // A correct widening on an unbuilt cell reaches rule 6; a wrong one stops at rule 5.
    expect(verdict({ fresh: { effect: 'widen-scope', cell: 'armed' }, asked: { ...widening, cell: 'armed' } }))
      .toEqual({ ok: false, error: 'cell-not-built', detail: 'cell armed' });
    expect(verdict({ fresh: { effect: 'widen-scope', cell: 'armed' }, asked: { effect: 'widen-scope', widens: null, cell: 'armed' } }))
      .toEqual(mismatch('widens'));
  };

  // Rule 5 before rule 6.
  cases['rule 5 before rule 6: a mismatched cell with an unbuilt cell is allow-mismatch cell'] = () => {
    expect(verdict({ fresh: { cell: 'armed' }, asked: { cell: 'allow' } })).toEqual(mismatch('cell'));
    expect(verdict({ fresh: { cell: 'allow' }, asked: { cell: 'armed' } })).toEqual(mismatch('cell'));
    expect(verdict({ fresh: { cell: 'proposal' }, asked: { cell: 'armed' } })).toEqual(mismatch('cell'));
    expect(verdict({ fresh: { cell: 'by-grant' }, asked: { cell: 'refuse' } })).toEqual(mismatch('cell'));
  };
  cases['rule 5 before rule 6: another field wrong with an unbuilt cell names the field'] = () => {
    expect(verdict({ fresh: { cell: 'armed', generation: 9 }, asked: { cell: 'armed' } })).toEqual(mismatch('generation'));
    expect(verdict({ fresh: { cell: 'proposal', act: 'x' }, asked: { cell: 'proposal' } })).toEqual(mismatch('act'));
  };

  // Rule 6: the cell table, one row per cell word.
  cases['the allow cell writes the act row: it passes'] = () => {
    expect(verdict({ fresh: { cell: 'allow' }, asked: { cell: 'allow' } })).toEqual({ ok: true });
  };
  for (const cell of ['armed', 'proposal', 'by-grant', 'refuse', 'shadow', '']) {
    cases[`the cell ${cell === '' ? '(empty)' : cell} is not built: cell-not-built`] = () => {
      expect(verdict({ fresh: { cell }, asked: { cell } })).toEqual({ ok: false, error: 'cell-not-built', detail: `cell ${cell}` });
    };
  }

  // Rule 6 before rule 7, and rule 5 before rule 7; the allow arms before an over-ceiling verdict.
  cases['rule 6 before rule 7: an unbuilt cell with a held operation key is cell-not-built'] = () => {
    const over = { fresh: { cell: 'proposal' }, asked: { cell: 'proposal' } };
    expect(verdict({ ...over, opKeyHolder: holder(3) })).toEqual({ ok: false, error: 'cell-not-built', detail: 'cell proposal' });
    expect(verdict({ ...over, opKeyHolder: { unmeasured: 'disk' } })).toEqual({ ok: false, error: 'cell-not-built', detail: 'cell proposal' });
    expect(verdict({ ...over, naturalKeyHolder: holder(4) })).toEqual({ ok: false, error: 'cell-not-built', detail: 'cell proposal' });
    expect(verdict({ ...over, ceiling: OVER })).toEqual({ ok: false, error: 'cell-not-built', detail: 'cell proposal' });
    expect(verdict({ ...over, ceiling: UNAVAILABLE })).toEqual({ ok: false, error: 'cell-not-built', detail: 'cell proposal' });
  };
  cases['rule 5 before rule 7: an allow mismatch with a held natural key is allow-mismatch'] = () => {
    expect(verdict({ fresh: { generation: 9 }, naturalKeyHolder: holder(4) })).toEqual(mismatch('generation'));
    expect(verdict({ fresh: { generation: 9 }, opKeyHolder: holder(3) })).toEqual(mismatch('generation'));
    expect(verdict({ fresh: { act: 'x' }, naturalKeyHolder: { unmeasured: 'locked' } })).toEqual(mismatch('act'));
    expect(verdict({ fresh: { act: 'x' }, ceiling: OVER })).toEqual(mismatch('act'));
  };
  cases['the allow arms before the keys: a matching allow reaches the operation key, then the natural key'] = () => {
    expect(verdict({ opKeyHolder: holder(3), naturalKeyHolder: holder(4) })).toEqual({ ok: false, error: 'op-key-taken', detail: 'act 3', holder: holder(3) });
    expect(verdict({ opKeyHolder: { unmeasured: 'disk' } })).toEqual({ ok: false, error: 'unmeasured', detail: 'operation key: disk' });
    expect(verdict({ naturalKeyHolder: holder(4) })).toEqual({ ok: false, error: 'natural-key-taken', detail: 'act 4', holder: holder(4) });
    expect(verdict({ naturalKeyHolder: { unmeasured: 'locked' } })).toEqual({ ok: false, error: 'unmeasured', detail: 'natural key: locked' });
  };
  cases['the allow arms before an over-ceiling verdict: a matching allow reaches the ceiling'] = () => {
    expect(verdict({ ceiling: { pass: false, word: 'act-ceiling', group: 'o3-effect', scope: 'programme', limit: 1, latch: 'act-ceiling-hit' } }))
      .toEqual({ ok: false, error: 'act-ceiling', detail: 'o3-effect programme 1', group: 'o3-effect' });
    expect(errorOf(verdict({ ceiling: UNAVAILABLE }))).toBe('unmeasured');
  };
  cases['a matching widening allow reaches the keys and the ceiling too'] = () => {
    const w = { fresh: { effect: 'widen-scope' }, asked: widening } as const;
    expect(verdict({ ...w })).toEqual({ ok: true });
    expect(errorOf(verdict({ ...w, opKeyHolder: holder(3) }))).toBe('op-key-taken');
    expect(errorOf(verdict({ ...w, naturalKeyHolder: holder(4) }))).toBe('natural-key-taken');
    expect(errorOf(verdict({ ...w, ceiling: OVER }))).toBe('act-ceiling');
  };

  return cases;
}
