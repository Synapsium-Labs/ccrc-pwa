// The follow-up's deciders' mutant sets (Overlord W2 follow-up plan, Task 2). The cases are `followUpCases.ts`, shared with
// `follow-up-policy.test.ts`; `mutation-floors.test.ts` runs each set against its textual mutants (D-8217's every-run floors).
// The plan's own list is here: rows 5 and 6 swapped (F3), an unmeasured rung read as advise (F4) and as chat at once (F5), a hold
// past 30 passes (F6), a third news pushing the clock (S8), movement pulling it in (S4) and one hour for in-progress (X1).
// Left out on purpose: `f.state === 'in-progress' &&` dropped from row 12 is equivalent, because only an in-progress request
// reaches it (received and declined end at row 7, routed at row 10, the rest at row 1); and `[...due].sort` sorting `due` in
// place is equivalent, because `due` is the filter's own new array.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantSet } from './mutate.js';
import {
  followUpDueCases, followUpStreakCases, nextFollowUpAtCases, rungStampFromCases, spreadAfterBootCases, type FollowUpModule,
} from '../followUpCases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const MODULE = path.join(ROOT, 'server/src/coord/followUp.ts');
const KEY = 'server/src/coord/followUp.ts';
type M = FollowUpModule;

const set = (suite: (m: M) => ReturnType<typeof followUpDueCases>, mutants: MutantSet<M>['mutants']): MutantSet<M> =>
  ({ modulePath: MODULE, mutants, suite });

const NOT_DUE = "  if (now < f.followUpAt) return { kind: 'none' };\n";
const UNMEASURED = "  if (f.rung.kind === 'unmeasured') {\n"
  + "    if (f.rungUnmeasuredSince === null) return { kind: 'hold', stampSince: now };\n"
  + "    if (now - f.rungUnmeasuredSince < FOLLOW_UP_RUNG_HOLD_PASSES * f.laneCadenceMs) return { kind: 'hold', stampSince: null };\n"
  + "    return needsYou('due-unarmed', 'rung: unmeasured');\n"
  + '  }\n';
const ROW_5 = "  if (f.rung.value === 'chat' || f.rung.value === 'off') return needsYou('due-unarmed', `rung: ${f.rung.value}`);\n";
const ROW_6 = "  if (f.nudges >= FOLLOW_UP_SILENT_LIMIT) return needsYou('two-silent-nudges', `nudges: ${f.nudges}`);\n";
const ROW_8 = "  if (f.coordinatorDead.kind === 'unmeasured') skipped.push('coordinatorDead');\n"
  + "  else if (f.coordinatorDead.value) return followUp('coordinator-dead', skipped);\n";
const ROW_9 = "  if (f.stallRepeated.kind === 'unmeasured') skipped.push('stallRepeated');\n"
  + "  else if (f.stallRepeated.value) return followUp('stall-repeated', skipped);\n";
const SKIPPED = '  const skipped: FollowUpInput[] = [];\n';

const DUE_SET = set(followUpDueCases, [
  { id: 'F1 an unclocked or terminal state is read', old: "if (!isClocked(f.state) || f.followUpAt === null) return { kind: 'none' };", new: "if (f.followUpAt === null) return { kind: 'none' };" },
  { id: 'F2 the clock itself is not due', old: 'if (now < f.followUpAt)', new: 'if (now <= f.followUpAt)' },
  { id: 'F2b the clock is not read', old: NOT_DUE, new: '' },
  { id: 'F3 rows 5 and 6 swapped', old: ROW_5 + ROW_6, new: ROW_6 + ROW_5 },
  { id: 'F4 an unmeasured rung is read as advise', old: UNMEASURED, new: '' },
  { id: 'F5 an unmeasured rung is read as chat at once', old: UNMEASURED, new: "  if (f.rung.kind === 'unmeasured') return needsYou('due-unarmed', 'rung: unmeasured');\n" },
  { id: 'F6 the hold lasts past 30 passes', old: 'FOLLOW_UP_RUNG_HOLD_PASSES * f.laneCadenceMs', new: '(FOLLOW_UP_RUNG_HOLD_PASSES + 1) * f.laneCadenceMs' },
  { id: 'F7 the hold lasts through its 30th pass', old: 'now - f.rungUnmeasuredSince < FOLLOW_UP_RUNG_HOLD_PASSES', new: 'now - f.rungUnmeasuredSince <= FOLLOW_UP_RUNG_HOLD_PASSES' },
  { id: 'F8 a first hold sets no stamp', old: "return { kind: 'hold', stampSince: now };", new: "return { kind: 'hold', stampSince: null };" },
  { id: 'F9 a standing hold restamps', old: "return { kind: 'hold', stampSince: null };", new: "return { kind: 'hold', stampSince: now };" },
  { id: 'F10 off is not unarmed', old: "f.rung.value === 'chat' || f.rung.value === 'off'", new: "f.rung.value === 'chat'" },
  { id: 'F11 chat is not unarmed', old: "f.rung.value === 'chat' || f.rung.value === 'off'", new: "f.rung.value === 'off'" },
  { id: 'F12 the rung evidence is fixed', old: '`rung: ${f.rung.value}`', new: "'rung: chat'" },
  { id: 'F13 two nudges are not enough', old: 'f.nudges >= FOLLOW_UP_SILENT_LIMIT', new: 'f.nudges > FOLLOW_UP_SILENT_LIMIT' },
  { id: 'F14 the nudges are not read', old: ROW_6, new: '' },
  { id: 'F15 the nudges evidence is fixed', old: '`nudges: ${f.nudges}`', new: "'nudges: 2'" },
  { id: 'F16 a declined request is owned', old: "f.state === 'received' || f.state === 'declined'", new: "f.state === 'received'" },
  { id: 'F17 a received request is owned', old: "f.state === 'received' || f.state === 'declined'", new: "f.state === 'declined'" },
  { id: 'F18 an unmeasured coordinator reads dead', old: ROW_8, new: "  if (f.coordinatorDead.kind === 'unmeasured' || f.coordinatorDead.value) return followUp('coordinator-dead', skipped);\n" },
  { id: 'F19 an unmeasured coordinator is not listed', old: "skipped.push('coordinatorDead')", new: 'void 0' },
  { id: 'F20 an unmeasured stall read is not listed', old: "skipped.push('stallRepeated')", new: 'void 0' },
  { id: 'F21 an unmeasured stall read reads repeated', old: ROW_9, new: "  if (f.stallRepeated.kind === 'unmeasured' || f.stallRepeated.value) return followUp('stall-repeated', skipped);\n" },
  { id: 'F22 rows 8 and 9 swapped', old: ROW_8 + ROW_9, new: ROW_9 + ROW_8 },
  { id: 'F23 row 10 read before rows 8 and 9', old: SKIPPED, new: `${SKIPPED}  if (f.state === 'routed') return followUp('no-ack', skipped);\n` },
  { id: 'F24 routed is not read', old: "  if (f.state === 'routed') return followUp('no-ack', skipped);\n", new: '' },
  { id: 'F25 unmeasured linked runs are not listed', old: "[...skipped, 'linkedRuns']", new: 'skipped' },
  { id: 'F26 unmeasured linked runs read as none', old: "return followUp('no-news', [...skipped, 'linkedRuns']);", new: "return followUp('no-linked-work', [...skipped, 'linkedRuns']);" },
  { id: 'F27 a closed run can be quiet', old: '  if (!run.open) return false;\n', new: '' },
  { id: 'F28 a run that never acted is active', old: 'if (run.lastActAt === null) return true;', new: 'if (run.lastActAt === null) return false;' },
  { id: 'F29 quiet at the interval itself', old: 'quietFrom < now', new: 'quietFrom <= now' },
  { id: 'F30 quiet after an hour in progress', old: 'nextFollowUpAt(state, run.lastActAt)', new: 'run.lastActAt + REQUEST_NEXT_MOVE_MS' },
  { id: 'F31 every run must be quiet', old: 'runs.some((r) => runQuiet(f.state, r, now))', new: 'runs.every((r) => runQuiet(f.state, r, now))' },
  { id: 'F32 a run-quiet follow-up lists nothing', old: "followUp('run-quiet', skipped)", new: "followUp('run-quiet', [])" },
  { id: 'F33 closed runs are no linked work', old: "f.state === 'in-progress' && runs.length === 0", new: "f.state === 'in-progress' && runs.every((r) => !r.open)" },
  { id: 'F34 no-linked-work is not read', old: "  if (f.state === 'in-progress' && runs.length === 0) return followUp('no-linked-work', skipped);\n", new: '' },
]);

const NEXT_SET = set(nextFollowUpAtCases, [
  { id: 'X1 one hour for in-progress', old: "  if (state === 'in-progress') return from + REQUEST_NEWS_EVERY_MS;\n", new: '' },
  { id: 'X2 an unclocked or terminal state gets a clock', old: '  if (!isClocked(state)) return null;\n', new: '' },
  { id: 'X3 a terminal state is clocked', old: '!UNCLOCKED_REQUEST_STATES.includes(s) && !isTerminalRequestState(s)', new: '!UNCLOCKED_REQUEST_STATES.includes(s)' },
  { id: 'X4 an unclocked state is clocked', old: '!UNCLOCKED_REQUEST_STATES.includes(s) && !isTerminalRequestState(s)', new: '!isTerminalRequestState(s)' },
  { id: 'X5 a day for every clocked state', old: '  return from + REQUEST_NEXT_MOVE_MS;\n', new: '  return from + REQUEST_NEWS_EVERY_MS;\n' },
]);

const NEWS = '    newsSeenAt = f.newsAt;\n    if (newsResets < NEWS_RESET_LIMIT) {\n';
const STREAK_SET = set(followUpStreakCases, [
  { id: 'S1 movement keeps the nudges', old: '    nudgesReset = true;\n', new: '' },
  { id: 'S2 movement keeps the news count', old: '    newsResets = 0;\n', new: '' },
  { id: 'S3 movement keeps the mark', old: '    movedAt = moved;\n', new: '' },
  { id: 'S4 movement pulls the clock earlier', old: 'followUpAt = pushed(followUpAt, nextFollowUpAt(f.state, moved));', new: 'followUpAt = nextFollowUpAt(f.state, moved);' },
  { id: 'S5 movement does not push the clock', old: '    followUpAt = pushed(followUpAt, nextFollowUpAt(f.state, moved));\n', new: '' },
  { id: 'S6 movement at the mark resets', old: 'moved > movedAt', new: 'moved >= movedAt' },
  { id: 'S7 an unmeasured movement resets', old: "f.movement.kind === 'measured' ? f.movement.value : null", new: "f.movement.kind === 'measured' ? f.movement.value : (f.movedAt ?? 0) + 1" },
  { id: 'S8 a third news pushes the clock', old: 'newsResets < NEWS_RESET_LIMIT', new: 'newsResets <= NEWS_RESET_LIMIT' },
  { id: 'S9 news pulls the clock earlier', old: 'followUpAt = pushed(followUpAt, nextFollowUpAt(f.state, f.newsAt));', new: 'followUpAt = nextFollowUpAt(f.state, f.newsAt);' },
  { id: 'S10 news past the limit is not seen', old: NEWS, new: '    if (newsResets < NEWS_RESET_LIMIT) {\n      newsSeenAt = f.newsAt;\n' },
  { id: 'S11 news at the last seen counts', old: 'f.newsAt > newsSeenAt', new: 'f.newsAt >= newsSeenAt' },
  { id: 'S12 news is not counted', old: '      newsResets += 1;\n', new: '' },
  { id: 'S13 a push invents a clock', old: '(clock === null || to === null ? clock : Math.max(clock, to))', new: '(to === null ? clock : clock === null ? to : Math.max(clock, to))' },
  { id: 'S14 news is not read', old: "  if (f.newsAt !== null && (newsSeenAt === null || f.newsAt > newsSeenAt)) {\n", new: '  if (false) {\n' },
]);

const BOOT_SET = set(spreadAfterBootCases, [
  { id: 'B1 every row is re-timed', old: 'const due = rows.filter((r) => r.followUpAt <= bootAt);', new: 'const due = rows;' },
  { id: 'B2 a row due at the boot is left', old: 'r.followUpAt <= bootAt', new: 'r.followUpAt < bootAt' },
  { id: 'B3 no tie broken by id', old: 'a.followUpAt - b.followUpAt || a.id - b.id', new: 'a.followUpAt - b.followUpAt' },
  { id: 'B4 ordered by id first', old: 'a.followUpAt - b.followUpAt || a.id - b.id', new: 'a.id - b.id || a.followUpAt - b.followUpAt' },
  { id: 'B5 no grace', old: 'bootAt + FOLLOW_UP_BOOT_GRACE_MS + i * FOLLOW_UP_BOOT_STEP_MS', new: 'bootAt + i * FOLLOW_UP_BOOT_STEP_MS' },
  { id: 'B6 no step', old: 'bootAt + FOLLOW_UP_BOOT_GRACE_MS + i * FOLLOW_UP_BOOT_STEP_MS', new: 'bootAt + FOLLOW_UP_BOOT_GRACE_MS' },
  { id: 'B7 the steps start at one', old: 'i * FOLLOW_UP_BOOT_STEP_MS', new: '(i + 1) * FOLLOW_UP_BOOT_STEP_MS' },
]);

// Fix round 1 (review 4305 F4, F6): the stamp rule the lane used to spell itself.
const STAMP_RULE = "  return f.rung.kind === 'measured' || f.streakReset ? null : f.stamp;";
const STAMP_SET = set(rungStampFromCases, [
  { id: 'R1 a measured rung keeps the stamp', old: STAMP_RULE, new: '  return f.streakReset ? null : f.stamp;' },
  { id: 'R2 a streak reset keeps the stamp', old: STAMP_RULE, new: "  return f.rung.kind === 'measured' ? null : f.stamp;" },
  { id: 'R3 the stamp is never cleared', old: STAMP_RULE, new: '  return f.stamp;' },
]);

/** One entry per decider, keyed `<path>#<function>`; `mutation-floors.test.ts` spreads it into `MUTANT_SETS`. */
export const FOLLOW_UP_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [`${KEY}#followUpDue`]: DUE_SET as MutantSet<never>,
  [`${KEY}#followUpStreak`]: STREAK_SET as MutantSet<never>,
  [`${KEY}#nextFollowUpAt`]: NEXT_SET as MutantSet<never>,
  [`${KEY}#spreadAfterBoot`]: BOOT_SET as MutantSet<never>,
  [`${KEY}#rungStampFrom`]: STAMP_SET as MutantSet<never>,
};
