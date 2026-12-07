// `mayActW2`, W2's one door into `overlordMayAct` (Overlord W2, the act catalogue B; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-catalogue.md` §6 "What W2 feeds it", F9, the index's question 27). Ring
// L1, context C5: pure. It is the only `server/src` file that imports the decider's function (`overlordPolicy.ts` imports the
// allow's type alone; both held by `server/test/single-definition/overlord-may-act.test.ts`), it re-exports nothing of it, and
// nothing imports it yet: the doors that call it come with later pieces (act rows B's own-record doors, request record B, the
// relay). W3 replaces it and lifts that census.
//
// DORMANT BRANCHES STAY DORMANT. Whatever the gathered object holds, the decider is given no grant, no command, no stated entry,
// no answer verdicts, no grant facts, an arming that is unmeasured and no row lookup (six arguments, so the catalogue's rows
// answer): every field is named here, never spread from the input, so a caller cannot pass a grant through. On the catalogue's
// real rows W2 can then answer `allow` (class none, and a relay carrying a widening an operator request names), `staged` with
// mode `proposal` (the same, under a `proposal` cell), `operator-only`, `unmeasured` (an answer kind, a request whose naming is
// unread, and an act under an `armed` cell that reaches the arming step, because the arming it passes is unread; an armed
// carrier with no effect answers `operator-only` at the first step instead), and the
// ceiling's words: a refusing verdict's own (`act-ceiling` or `unavailable`), or `unavailable` when the door did not ask a
// counted effect's ceiling (`not-asked`). Never `identity-too-weak` for a gathered strength, because every row a door performs
// needs `attributed`, the weakest. "It re-exports nothing" is what the census sees in this file's syntax: a re-export from the
// decider's file, a named, aliased or default export of a binding imported from it, an exported type that is one, and any
// exported declaration that names the binding in a value position other than as the callee of a call inside a function body (an
// object or array holding it, a conditional, a call argument such as a bound copy, a function returning it). It does not see a
// type exported through `typeof`, a destructured alias, or a variable assigned the binding after its declaration.
import { overlordMayAct, type ActTarget, type MayActAnswer, type MayActFacts } from './overlordMayAct.js';
import type { OverlordActKind } from '../../../shared/overlord.js';

/** What a W2 door gathers before its transaction. */
export interface W2Gathered {
  readonly caller: MayActFacts['caller']; readonly isolation: MayActFacts['isolation']; readonly request: MayActFacts['request'];
  readonly effectCeiling: MayActFacts['effectCeiling']; readonly cell: MayActFacts['cell'];
  readonly naturalKey: string; readonly generation: number;
}

const NO_ENTRY = { kind: 'none' } as const;
const NOT_AN_ANSWER = { kind: 'not-an-answer' } as const;
/** W2 passes no entrustment: a `rule-entrusted` act reaches the entrustment cell as `entrustment-ended` (delegated rulings PR 3). */
const NO_ENTRUSTMENT = { kind: 'none' } as const;

export function mayActW2(act: OverlordActKind, effect: string | null, target: ActTarget, g: W2Gathered, now: number): MayActAnswer {
  return overlordMayAct(act, effect, target, [], {
    caller: g.caller, isolation: g.isolation, command: null, request: g.request, statedEntry: NO_ENTRY, answer: NOT_AN_ANSWER,
    entrust: NO_ENTRUSTMENT, grantFacts: null, effectCeiling: g.effectCeiling, cell: g.cell, armedLive: 'unmeasured',
    naturalKey: g.naturalKey, generation: g.generation,
  }, now);
}
