// The class an item raise and an ask release state (collaboration spec 2026-12-01 §4.3 to §4.5; plan
// `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md` Tasks 2 and 7): the cases over `readStatedClass`,
// `classToStore`, `askClassOf` and `classMixOf`, written once here as suite cases over the module. `ask-class.test.ts` runs
// them against the real module, then against each mutant below, which `mutate.ts#runMutants` builds in memory (the contract of
// the coordinator's `mutation-run.py`). The expected words are written out, never read from the code the cases judge.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { MutantSet, SuiteCase } from './mutate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DECIDER_TS = path.join(ROOT, 'server/src/coord/askClass.ts');

export type AskClassDecider = typeof import('../../src/coord/askClass.js');

const N4_TEXT = 'A question you already ruled on (the ledger, the calls record or the digest has it)';
const f = (cls: unknown, more: { notInferable?: unknown; reservedBy?: unknown } = {}) =>
  ({ cls, notInferable: more.notInferable, reservedBy: more.reservedBy });

export function readCases(m: Pick<AskClassDecider, 'readStatedClass'>): Record<string, SuiteCase> {
  const why = (fields: ReturnType<typeof f>, subject: Parameters<AskClassDecider['readStatedClass']>[1]): string => {
    const r = m.readStatedClass(fields, subject);
    return r.ok ? (r.stated === null ? 'no class stated' : `${r.stated.cls}${r.stated.proof === null ? '' : `:${r.stated.proof}`}`) : r.why;
  };
  return {
    'no class on a decide, do or value item or an ask reads as none stated': () => {
      for (const s of ['decide', 'do', 'value', 'ask'] as const) {
        expect(why(f(undefined), s), s).toBe('no class stated');
        expect(why(f(null), s), s).toBe('no class stated');
      }
    },
    'no class on a secret item reads as O4 (red case 5)': () => {
      expect(why(f(undefined), 'secret')).toBe('O4');
      expect(why(f(null), 'secret')).toBe('O4');
    },
    'a secret item stating O4 is O4; stating any other class is bad-class (D-9317)': () => {
      expect(why(f('O4'), 'secret')).toBe('O4');
      for (const c of ['O1', 'O3', 'O5', 'O8']) expect(why(f(c), 'secret'), c).toBe('bad-class');
    },
    'each of O1 to O6 is read on every subject but secret': () => {
      for (const c of ['O1', 'O2', 'O3', 'O4', 'O5', 'O6']) {
        for (const s of ['decide', 'do', 'value', 'ask'] as const) expect(why(f(c), s), `${c} ${s}`).toBe(c);
      }
    },
    'none is a stated class on every subject but secret, where it is bad-class (O4 by its kind); a proof on it is bad-request': () => {
      for (const s of ['decide', 'do', 'value', 'ask'] as const) expect(why(f('none'), s), s).toBe('none');
      expect(why(f('none'), 'secret')).toBe('bad-class');
      expect(why(f('none', { notInferable: 'x' }), 'decide')).toBe('bad-request');
      expect(why(f('none', { reservedBy: 'x' }), 'decide')).toBe('bad-request');
    },
    'a class outside the list is bad-class: O9, unknown, a lower-case word, a number, an empty string': () => {
      for (const c of ['O9', 'unknown', 'None', 'NONE', 'o1', '', 3, true, {}]) expect(why(f(c), 'decide'), String(c)).toBe('bad-class');
      expect(why(f('unclassed'), 'ask')).toBe('bad-class');
      expect(why(f('unchecked'), 'ask')).toBe('bad-class');
    },
    'an N code is not-an-ask, with its own text in the detail (red case 3)': () => {
      for (const s of ['ask', 'decide'] as const) {
        const r = m.readStatedClass(f('N4'), s);
        expect(r.ok).toBe(false);
        if (r.ok) return;
        expect(r.why).toBe('not-an-ask');
        expect(r.detail).toContain('N4');
        expect(r.detail).toContain(N4_TEXT);
      }
      expect(why(f('N1'), 'ask')).toBe('not-an-ask');
      expect(why(f('N8'), 'secret')).toBe('not-an-ask');
    },
    'O7 without notInferable is needs-reason; with it, O7 and its trimmed proof': () => {
      expect(why(f('O7'), 'decide')).toBe('needs-reason');
      expect(why(f('O7', { notInferable: '   ' }), 'ask')).toBe('needs-reason');
      expect(why(f('O7', { notInferable: null }), 'ask')).toBe('needs-reason');
      expect(why(f('O7', { notInferable: '  read the spec; two layouts cost the same ' }), 'ask')).toBe('O7:read the spec; two layouts cost the same');
    },
    'O8 without reservedBy is needs-reservation (red case 4); with it, O8 and its proof': () => {
      expect(why(f('O8'), 'decide')).toBe('needs-reservation');
      expect(why(f('O8'), 'ask')).toBe('needs-reservation');
      expect(why(f('O8', { reservedBy: '' }), 'ask')).toBe('needs-reservation');
      expect(why(f('O8', { reservedBy: 'item 812, the ruling of 2026-12-02' }), 'value')).toBe('O8:item 812, the ruling of 2026-12-02');
    },
    'a proof that is not a text, or longer than the item text bound, is bad-request': () => {
      expect(why(f('O7', { notInferable: 7 }), 'ask')).toBe('bad-request');
      expect(why(f('O8', { reservedBy: ['x'] }), 'ask')).toBe('bad-request');
      expect(why(f('O8', { reservedBy: 'x'.repeat(2001) }), 'ask')).toBe('bad-request');
      expect(why(f('O8', { reservedBy: 'x'.repeat(2000) }), 'ask')).toBe(`O8:${'x'.repeat(2000)}`);
    },
    'a proof belongs to its class only: on another class, or with no class, it is bad-request': () => {
      expect(why(f('O1', { reservedBy: 'item 5' }), 'decide')).toBe('bad-request');
      expect(why(f('O7', { notInferable: 'a', reservedBy: 'b' }), 'ask')).toBe('bad-request');
      expect(why(f('O8', { reservedBy: 'a', notInferable: 'b' }), 'ask')).toBe('bad-request');
      expect(why(f(undefined, { notInferable: 'a' }), 'ask')).toBe('bad-request');
      expect(why(f(undefined, { reservedBy: 'a' }), 'secret')).toBe('bad-request');
      expect(why(f('O3', { notInferable: null, reservedBy: null }), 'ask')).toBe('O3');
    },
  };
}

const PICK = 'pick-option';
type StatedArg =Parameters<AskClassDecider['readStatedEffect']>[2];
const NONE: StatedArg = { cls: 'none', proof: null };
const O3: StatedArg = { cls: 'O3', proof: null };

/** The effect a raise states (delegated rulings spec §2.3; plan `2026-12-04-dr-stated-none-effect.md` Task 2): `pick-option` goes
 *  with a stated `none` on a `decide` item, and nothing else goes with either. */
export function effectCases(m: Pick<AskClassDecider, 'readStatedEffect'>): Record<string, SuiteCase> {
  const why = (effect: unknown, subject: Parameters<AskClassDecider['readStatedEffect']>[1], stated: StatedArg, present = true): string => {
    const r = m.readStatedEffect(present ? { effect } : {}, subject, stated);
    return r.ok ? (r.effect === null ? 'no-effect' : r.effect) : r.why;
  };
  return {
    'no effect (absent or null) on a raise that is not none is no effect, with any stated class or none': () => {
      for (const s of [null, O3, { cls: 'O1', proof: null }] as const) {
        expect(why(undefined, 'decide', s, false), 'absent').toBe('no-effect');
        expect(why(null, 'decide', s), 'null').toBe('no-effect');
      }
      for (const k of ['do', 'value', 'secret'] as const) expect(why(undefined, k, null, false), k).toBe('no-effect');
    },
    'a real non-carrier effect on a class that is not none is itself, on any subject (it is optional on O1 to O8, Q4)': () => {
      expect(why('approve-spec', 'decide', O3)).toBe('approve-spec');
      expect(why('state-a-fact', 'value', { cls: 'O5', proof: null })).toBe('state-a-fact');
      expect(why('approve-spec', 'decide', null)).toBe('approve-spec');
    },
    'none without the effect is effect-mismatch: absent, null, or another effect': () => {
      expect(why(undefined, 'decide', NONE, false)).toBe('effect-mismatch');
      expect(why(null, 'decide', NONE)).toBe('effect-mismatch');
      expect(why('approve-spec', 'decide', NONE)).toBe('effect-mismatch');
      expect(why('relay', 'decide', NONE)).toBe('effect-mismatch');
    },
    'pick-option with none on a decide item is pick-option': () => {
      expect(why(PICK, 'decide', NONE)).toBe(PICK);
    },
    'pick-option with any class but none, or with no class stated, is effect-mismatch': () => {
      expect(why(PICK, 'decide', O3)).toBe('effect-mismatch');
      expect(why(PICK, 'decide', { cls: 'O7', proof: 'p' })).toBe('effect-mismatch');
      expect(why(PICK, 'decide', null)).toBe('effect-mismatch');
    },
    'pick-option, with none or without, on an item that is not a decide item is effect-mismatch (D-9356)': () => {
      for (const k of ['do', 'value', 'secret', 'ask'] as const) {
        expect(why(PICK, k, NONE), `${k} none`).toBe('effect-mismatch');
        expect(why(PICK, k, O3), `${k} O3`).toBe('effect-mismatch');
        expect(why(undefined, k, NONE, false), `${k} none, no effect`).toBe('effect-mismatch');
      }
    },
    'an unknown word, a carrier, a server act or an ill-typed effect is bad-effect': () => {
      for (const e of ['zzz', '', 'Pick-Option', 'answer-item', 'answer-ask', 'renew', 7, true, {}, ['pick-option']]) {
        expect(why(e, 'decide', NONE), `${String(e)} none`).toBe('bad-effect');
        expect(why(e, 'decide', null), `${String(e)} unstated`).toBe('bad-effect');
        expect(why(e, 'do', O3), `${String(e)} do`).toBe('bad-effect');
      }
    },
  };
}

/** The L0 words of this PR (`shared/overlord.ts`): the stored class's members, the stated none, and the effect. */
type Overlord = typeof import('../../../shared/overlord.js');
export function statedWordCases(
  m: Pick<Overlord, 'classMembersOf' | 'isStatedClass' | 'readStoredEffect' | 'isItemEffect' | 'readStoredClass' | 'STATED_CLASSES' | 'statedClassText'>,
): Record<string, SuiteCase> {
  return {
    'the stated list is O1 to O8 then none; none has a text of its own, and O1 to O8 keep theirs': () => {
      expect(m.STATED_CLASSES).toEqual(['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'none']);
      expect(m.statedClassText('none')).toMatch(/operator-only class/);
      expect(m.statedClassText('O2')).toBe('spend beyond plan');
    },
    'classMembersOf: none is the empty set': () => {
      expect(m.classMembersOf('none')).toEqual([]);
    },
    'classMembersOf: each of O1 to O8 is that class alone': () => {
      for (const c of ['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8']) expect(m.classMembersOf(c), c).toEqual([c]);
    },
    'classMembersOf: unclassed, NULL, absent, unknown, unchecked and any other text read as unknown, never none': () => {
      for (const v of ['unclassed', null, undefined, 'unknown', 'unchecked', 'O9', '', 'None', 'N4', 'o1']) {
        expect(m.classMembersOf(v), String(v)).toEqual(['unknown']);
      }
    },
    'isStatedClass: none is stated; unknown, unclassed, unchecked, an N code and a non-string are not': () => {
      expect(m.isStatedClass('none')).toBe(true);
      for (const v of ['O1', 'O8']) expect(m.isStatedClass(v), v).toBe(true);
      for (const v of ['unknown', 'unclassed', 'unchecked', 'N4', 'None', '', 3, null, undefined]) expect(m.isStatedClass(v), String(v)).toBe(false);
    },
    'readStoredClass: none is itself, and still unknown for a word this build lacks': () => {
      expect(m.readStoredClass('none')).toBe('none');
      expect(m.readStoredClass(null)).toBe(null);
      expect(m.readStoredClass('O9')).toBe('unknown');
    },
    'isItemEffect: a non-carrier Overlord act is an effect; carriers, server acts, unknown words and non-strings are not': () => {
      for (const v of [PICK, 'approve-spec', 'state-a-fact', 'relay', 'link-team']) expect(m.isItemEffect(v), v).toBe(true);
      for (const v of ['answer-item', 'answer-ask', 'renew', 'zzz', '', 'none', 5, null, undefined, {}]) expect(m.isItemEffect(v), String(v)).toBe(false);
    },
    'readStoredEffect: NULL or absent is null, a known effect is itself, any other value is unknown and never null': () => {
      expect(m.readStoredEffect(null)).toBe(null);
      expect(m.readStoredEffect(undefined)).toBe(null);
      expect(m.readStoredEffect(PICK)).toBe(PICK);
      expect(m.readStoredEffect('approve-spec')).toBe('approve-spec');
      for (const v of ['answer-item', 'answer-ask', 'renew', 'zzz', '', 5, {}, false]) expect(m.readStoredEffect(v), String(v)).toBe('unknown');
    },
  };
}

export function storeCases(m: Pick<AskClassDecider, 'classToStore'>): Record<string, SuiteCase> {
  const word = (stated: { cls: 'O2' | 'O7'; proof: string | null } | null, live: boolean): string => {
    const r = m.classToStore(stated, live);
    return r.ok ? `${r.cls}${r.proof === null ? '' : `:${r.proof}`}` : r.why;
  };
  return {
    'a stated class is stored, live or shadow, with its proof': () => {
      expect(word({ cls: 'O2', proof: null }, true)).toBe('O2');
      expect(word({ cls: 'O2', proof: null }, false)).toBe('O2');
      expect(word({ cls: 'O7', proof: 'p' }, true)).toBe('O7:p');
    },
    'no class while live is class-required; its detail names O1 to O8 or none (red case 1)': () => {
      expect(m.classToStore(null, true)).toMatchObject({
        ok: false, why: 'class-required', detail: expect.stringContaining('O1 to O8, or none'),
      });
    },
    'no class while shadow is stored unclassed (red case 2, D-9318)': () => {
      expect(word(null, false)).toBe('unclassed');
    },
  };
}

export function shownCases(m: Pick<AskClassDecider, 'askClassOf'>): Record<string, SuiteCase> {
  return {
    'a lapsed ask shows unchecked (red case 7)': () => {
      expect(m.askClassOf({ how: 'lapsed', releaseClass: null })).toBe('unchecked');
    },
    'an ask minted released shows unchecked (D-9319)': () => {
      expect(m.askClassOf({ how: 'released-at-mint', releaseClass: null })).toBe('unchecked');
    },
    'a declined ask shows the class its parent stored, unclassed included': () => {
      expect(m.askClassOf({ how: 'declined', releaseClass: 'O2' })).toBe('O2');
      expect(m.askClassOf({ how: 'declined', releaseClass: 'unclassed' })).toBe('unclassed');
    },
    'a declined ask from before migration 158 shows no class': () => {
      expect(m.askClassOf({ how: 'declined', releaseClass: null })).toBe(null);
    },
    'an answered ask shows its stored class, or unchecked when it reached the operator unchecked': () => {
      expect(m.askClassOf({ how: 'answered', releaseClass: 'O5' })).toBe('O5');
      expect(m.askClassOf({ how: 'answered', releaseClass: null })).toBe('unchecked');
    },
    'a stored class wins over how, so a declined ask taken into answering keeps its class': () => {
      expect(m.askClassOf({ how: 'lapsed', releaseClass: 'O3' })).toBe('O3');
    },
  };
}

const marked = { state: 'marked', id: 1, at: 1, signedIn: true } as const;
const never = { state: 'never' } as const;
const unmeasured = { state: 'unmeasured', detail: 'read failed' } as const;

export function mixCases(m: Pick<AskClassDecider, 'classMixOf'>): Record<string, SuiteCase> {
  return {
    'counts each class word over items and asks, and how many carry a marked could-answer': () => {
      const mix = m.classMixOf(
        [{ operatorClass: 'O3', answerMarks: { couldAnswer: marked } }, { operatorClass: 'O3', answerMarks: { couldAnswer: never } },
          { operatorClass: 'unclassed', answerMarks: { couldAnswer: marked } }],
        [{ askClass: 'unchecked', answerMarks: { couldAnswer: marked, unsure: never } },
          { askClass: 'O1', answerMarks: { couldAnswer: { state: 'withdrawn', id: 2, at: 2, signedIn: true }, unsure: never } }],
      );
      expect(mix).toEqual({
        O3: { shown: 2, couldAnswer: 1, unmeasured: 0 },
        unclassed: { shown: 1, couldAnswer: 1, unmeasured: 0 },
        unchecked: { shown: 1, couldAnswer: 1, unmeasured: 0 },
        O1: { shown: 1, couldAnswer: 0, unmeasured: 0 },
      });
    },
    'an unmeasured mark is counted apart and never as marked': () => {
      expect(m.classMixOf([{ operatorClass: 'O5', answerMarks: { couldAnswer: unmeasured } }], [])).toEqual({
        O5: { shown: 1, couldAnswer: 0, unmeasured: 1 },
      });
    },
    'a row with no class (before migration 158) and a row with no marks are left out or counted unmarked': () => {
      expect(m.classMixOf([{ answerMarks: { couldAnswer: marked } }, { operatorClass: 'O2' }], [{ askClass: null }])).toEqual({
        O2: { shown: 1, couldAnswer: 0, unmeasured: 0 },
      });
    },
  };
}

export const READ_SET: MutantSet<AskClassDecider> = {
  modulePath: DECIDER_TS,
  suite: readCases,
  mutants: [
    { id: 'AC-READ-1', old: "if (subject === 'secret' && stated !== 'O4')", new: "if (false && stated !== 'O4')" },
    { id: 'AC-READ-2', old: "if (subject === 'secret') return { ok: true, stated: { cls: 'O4', proof: null } };", new: '' },
    { id: 'AC-READ-3', old: 'if (isNotAnAskCode(stated))', new: 'if (false)' },
    { id: 'AC-READ-4', old: '${stated}: ${notAnAskText(stated)}', new: '${stated}' },
    { id: 'AC-READ-5', old: 'if (!isStatedClass(stated))', new: "if (typeof stated !== 'string')" },
    { id: 'AC-READ-6', old: "return refuse('needs-reason'", new: "return refuse('needs-reservation'" },
    { id: 'AC-READ-7', old: "return refuse('needs-reservation'", new: "return refuse('needs-reason'" },
    { id: 'AC-READ-8', old: 'if (foreign !== null)', new: 'if (false)' },
    { id: 'AC-READ-9', old: 'v.length > ITEM_TEXT_MAX', new: 'v.length > ITEM_TEXT_MAX + 1' },
    { id: 'AC-READ-10', old: "if (cls === undefined || cls === null) {", new: "if (cls === undefined) {" },
    { id: 'AC-READ-11', old: 'v.trim()', new: 'v' },
    { id: 'AC-READ-12', old: "if (given(fields.notInferable) || given(fields.reservedBy))", new: 'if (false)' },
    { id: 'AC-READ-13 a stated none reads as an omitted class',
      old: 'if (own === undefined) return { ok: true, stated: { cls: stated, proof: null } };',
      new: 'if (own === undefined) return { ok: true, stated: stated === STATED_NONE ? null : { cls: stated, proof: null } };' },
  ],
};

export const EFFECT_SET: MutantSet<AskClassDecider> = {
  modulePath: DECIDER_TS,
  suite: effectCases,
  mutants: [
    { id: 'AC-EFFECT-1 none without an effect passes', old: 'if (none) return refuse(', new: 'if (false) return refuse(' },
    { id: 'AC-EFFECT-2 an effect that is no item effect passes', old: 'if (!isItemEffect(effect)) return', new: 'if (false) return' },
    { id: 'AC-EFFECT-3 a carrier is an item effect', old: 'if (!isItemEffect(effect)) return',
      new: "if (!(isItemEffect(effect) || effect === 'answer-item' || effect === 'answer-ask')) return" },
    { id: 'AC-EFFECT-4 none takes any effect', old: 'if (none && effect !== PICK_OPTION)', new: 'if (false)' },
    { id: 'AC-EFFECT-5 pick-option takes any class', old: 'if (!none) return refuse(', new: 'if (false) return refuse(' },
    { id: 'AC-EFFECT-6 pick-option on any subject', old: "if (subject !== 'decide') return refuse(", new: 'if (false) return refuse(' },
    { id: 'AC-EFFECT-7 a null effect is an effect', old: 'if (effect === undefined || effect === null) {', new: 'if (effect === undefined) {' },
    { id: 'AC-EFFECT-8 any stated class is none', old: 'const none = stated !== null && stated.cls === STATED_NONE;', new: 'const none = stated !== null;' },
    { id: 'AC-EFFECT-9 the effect is dropped', old: 'return { ok: true, effect };', new: 'return { ok: true, effect: null };' },
  ],
};

export const STORE_SET: MutantSet<AskClassDecider> = {
  modulePath: DECIDER_TS,
  suite: storeCases,
  mutants: [
    { id: 'AC-STORE-1', old: 'if (laneLive) return', new: 'if (!laneLive) return' },
    { id: 'AC-STORE-2', old: 'if (laneLive) return', new: 'if (false) return' },
    { id: 'AC-STORE-3', old: 'cls: ASK_CLASS_UNCLASSED, proof: null', new: "cls: 'O1', proof: null" },
    { id: 'AC-STORE-4 class-required omits the stated none', old: ', or ${STATED_NONE} (shared/overlord.ts)',
      new: ' (shared/overlord.ts)' },
  ],
};

export const SHOWN_SET: MutantSet<AskClassDecider> = {
  modulePath: DECIDER_TS,
  suite: shownCases,
  mutants: [
    { id: 'AC-SHOWN-1', old: "row.how === 'declined' ? null : ASK_CLASS_UNCHECKED", new: 'ASK_CLASS_UNCHECKED' },
    { id: 'AC-SHOWN-2', old: "row.how === 'declined' ? null : ASK_CLASS_UNCHECKED", new: 'null' },
    { id: 'AC-SHOWN-3', old: 'if (row.releaseClass !== null) return row.releaseClass;', new: '' },
    { id: 'AC-SHOWN-4', old: "row.how === 'declined' ? null : ASK_CLASS_UNCHECKED", new: "row.how === 'lapsed' ? ASK_CLASS_UNCHECKED : null" },
  ],
};

export const MIX_SET: MutantSet<AskClassDecider> = {
  modulePath: DECIDER_TS,
  suite: mixCases,
  mutants: [
    { id: 'AC-MIX-1', old: "mark?.state === 'marked'", new: "mark !== undefined && mark.state !== 'never'" },
    { id: 'AC-MIX-2', old: "mark?.state === 'unmeasured'", new: 'false' },
    { id: 'AC-MIX-3', old: 'if (cls === null || cls === undefined) return;', new: 'if (cls === undefined) return;' },
    { id: 'AC-MIX-4', old: 'for (const a of asks) add(a.askClass, a.answerMarks?.couldAnswer);', new: '' },
  ],
};

/** The L0 words of the stated none and the effect, mutated in `shared/overlord.ts` itself. */
export const STATED_WORDS_SET: MutantSet<Overlord> = {
  modulePath: path.join(ROOT, 'shared/overlord.ts'),
  suite: statedWordCases,
  mutants: [
    { id: 'W-1 classMembersOf reads NULL as none', old: 'if (stored === STATED_NONE) return [];', new: 'if (stored === STATED_NONE || stored === null) return [];' },
    { id: 'W-2 classMembersOf reads unclassed as none', old: 'if (stored === STATED_NONE) return [];', new: "if (stored === STATED_NONE || stored === 'unclassed') return [];" },
    { id: 'W-3 classMembersOf reads absent as none', old: 'if (stored === STATED_NONE) return [];', new: 'if (stored === STATED_NONE || stored === undefined) return [];' },
    { id: 'W-4 classMembersOf reads any other word as none', old: "typeof STATED_NONE>] : ['unknown'];", new: 'typeof STATED_NONE>] : [];' },
    { id: 'W-5 classMembersOf reads none as unknown', old: 'if (stored === STATED_NONE) return [];', new: '' },
    { id: 'W-6 isStatedClass drops none', old: '|| Object.prototype.hasOwnProperty.call(STATED_NONE_MAP, v));', new: ');' },
    { id: 'W-7 the stated list drops none', old: '...(Object.keys(STATED_NONE_MAP) as (typeof STATED_NONE)[]),', new: '' },
    { id: 'W-8 none has no text of its own', old: 'c === STATED_NONE ? STATED_NONE_MAP[c] : OVERLORD_CLASS_MAP[c]', new: 'OVERLORD_CLASS_MAP[c as never]' },
    { id: 'W-9 readStoredEffect folds an unknown word into null', old: "return isItemEffect(v) ? v : 'unknown';", new: 'return isItemEffect(v) ? v : null;' },
    { id: 'W-10 readStoredEffect reads NULL as unknown', old: 'if (v === null || v === undefined) return null;\n  return isItemEffect(v)', new: 'return isItemEffect(v)' },
    { id: 'W-11 isItemEffect admits a carrier', old: ' && !OVERLORD_ACT_KIND_MAP[v].carrier;', new: ';' },
    { id: 'W-12 isItemEffect refuses a real effect', old: ' && !OVERLORD_ACT_KIND_MAP[v].carrier;', new: " && !OVERLORD_ACT_KIND_MAP[v].carrier && v !== 'pick-option';" },
    { id: 'W-13 isItemEffect admits the server’s own act', old: "OVERLORD_ACT_KIND_MAP[v].actor === 'overlord' && ", new: '' },
  ],
};

export const ASK_CLASS_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'shared/overlord.ts#classMembersOf': STATED_WORDS_SET as MutantSet<never>,
  'server/src/coord/askClass.ts#readStatedEffect': EFFECT_SET as MutantSet<never>,
  'server/src/coord/askClass.ts#readStatedClass': READ_SET as MutantSet<never>,
  'server/src/coord/askClass.ts#classToStore': STORE_SET as MutantSet<never>,
  'server/src/coord/askClass.ts#askClassOf': SHOWN_SET as MutantSet<never>,
  'server/src/coord/askClass.ts#classMixOf': MIX_SET as MutantSet<never>,
};
