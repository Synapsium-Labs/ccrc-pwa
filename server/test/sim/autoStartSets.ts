// The start lane's mutant sets (Overlord auto-start PR 2, plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`; the
// floors rule is D-8217's: a new L1 decider adds one entry to MUTANT_SETS and one floor, every floor 1): the seven pure deciders of
// server/src/coord/overlordAutoStart.ts, each run against the cases of `../overlordAutoStartCases.ts` over the mutated copy.
// Registered in mutation-floors.test.ts's MUTANT_SETS, with a floor each in mutation-floors.json.
// Left out on purpose, as equivalent mutants: dropping `now >= lastAskedAt &&` in `autoStartMayAskProbe` (a last ask in the future
// gives a negative distance, which the bound refuses anyway; the mutant that matters takes the distance absolute as well), the
// `row.nextTryAt !== null &&` guard of the back-off in `autoStartCounts` (`now < null` is false), and the record's `attemptId !== null
// &&` guard (a null id never equals a session id).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AUTOSTART_ACT_CASES, AUTOSTART_COUNTS_CASES, AUTOSTART_DIGEST_CASES, AUTOSTART_INTENT_CASES, AUTOSTART_ITEM_CASES,
  AUTOSTART_NEXT_TRY_CASES, AUTOSTART_PROBE_CASES, AUTOSTART_RECORD_CASES, AUTOSTART_SIGN_IN_CASES, AUTOSTART_VERDICT_CASES,
  type AutoStartCase, type AutoStartModule,
} from '../overlordAutoStartCases.js';
import { expect } from 'vitest';
import type { ActorWire } from '../../../shared/overlord-identity.js';
import type { Mutant, MutantSet, SuiteCase } from './mutate.js';

const MODULE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/coord/overlordAutoStart.ts');
const KEY = (name: string): string => `server/src/coord/overlordAutoStart.ts#${name}`;

const setOf = (cases: readonly AutoStartCase[], mutants: readonly Mutant[]): MutantSet<AutoStartModule> => ({
  modulePath: MODULE,
  suite: (m: AutoStartModule): Record<string, SuiteCase> => Object.fromEntries(cases.map((c) => [c.name, () => c.run(m)])),
  mutants,
});

/** The bound arm's answer for a body that is not live, moved up the door's order (review 4891 A1's mutant). */
const BOUND_ARM_AHEAD = "  if (f.read.kind === 'designated' && (f.body?.kind === 'asleep' || f.body?.kind === 'gone')) return { word: 'restart', sessionId: f.read.sessionId, endAttempt: null, ...early };\n";

const VERDICT: readonly Mutant[] = [
  { id: 'V1 the home asked with the consent\'s class and set', old: 'home: f.homeOf(model, set) }', new: 'home: f.homeOf(consent.values.model, consent.values.accountPools) }' },
  { id: 'V2 a stored stop read over a live body', old: "  if (f.read.kind === 'designated' && (f.body?.kind === 'up' || f.body?.kind === 'down')) {\n    return { word: 'live', sessionId: f.read.sessionId, ...carries };\n  }\n", new: '' },
  { id: 'V3 an unreadable row counts afresh', old: "  if (f.row.kind === 'unreadable') return { word: 'unmeasured', detail: `the start lane's row could not be read: ${f.row.detail}`, ...early };\n", new: '' },
  { id: 'V4 the consent off is not read', old: "  if (consent.word === 'off') return { word: 'consent-off', ...early };\n", new: '' },
  { id: 'V5 the sign-in off reads inverted', old: "if (f.signIn === 'off') return", new: "if (f.signIn !== 'off') return" },
  { id: 'V6 a rolled-back journal is unreadable', old: "gate: 'authority-rolled-back', detail: f.authority.cause", new: "gate: 'journal-unreadable', detail: f.authority.cause" },
  { id: 'V7 a never-designated row takes the row\'s class', old: 'const model = never ? on.values.model : designation.model;', new: 'const model = designation === null ? on.values.model : designation.model;' },
  { id: 'V8 the set is the consent\'s once designated', old: 'const set = never ? on.values.accountPools : designation.accountPools;', new: 'const set = on.values.accountPools;' },
  { id: 'V9 only up is live for the 2-hour rule', old: "liveNow: f.body?.kind === 'up' || f.body?.kind === 'down',", new: "liveNow: f.body?.kind === 'up'," },
  { id: 'V10 a stop does not fail the lane', old: "if (counts.stop !== null) return { word: 'failed', stop: counts.stop, ...carries };", new: '' },
  { id: 'V11 the recovery ceiling is one more', old: 'if (counts.recoveries >= AUTOSTART_RECOVERIES_MAX)', new: 'if (counts.recoveries > AUTOSTART_RECOVERIES_MAX)' },
  { id: 'V12 a restart ignores the back-off', old: "    if (counts.backoffUntil !== null) return { word: 'backing-off', until: counts.backoffUntil, ...carries };\n    if (body.kind === 'gone'", new: "    if (body.kind === 'gone'" },
  { id: 'V13 a start ignores the back-off', old: "  // 8. nothing bound.\n  if (counts.backoffUntil !== null) return { word: 'backing-off', until: counts.backoffUntil, ...carries };\n", new: '  // 8. nothing bound.\n' },
  { id: 'V14 a probe exactly a minute old is fresh', old: 'f.now - f.probe.at < AUTOSTART_PROBE_EVERY_MS', new: 'f.now - f.probe.at <= AUTOSTART_PROBE_EVERY_MS' },
  { id: 'V15 a not-run probe is fresh', old: " && f.probe.read.kind !== 'not-run'", new: '' },
  { id: 'V16 a due probe still creates', old: "      if (!fresh) return { word: 'probe-due', ...carries };\n", new: '' },
  { id: 'V17 a missing anchor view is read as present', old: 'if (anchor === undefined) {', new: 'if (anchor === undefined && false) {' },
  { id: 'V18 a rebind answers start', old: 'return previous === null\n        ? {', new: 'return previous !== null\n        ? {' },
  { id: 'V19 the create refusal for a bad set is another gate', old: "gate: 'bad-request', detail: `the account set cannot be spelled", new: "gate: 'auth-off', detail: `the account set cannot be spelled" },
  { id: 'V20 the needs of a refusal dropped', old: '...(v.needs === undefined ? {} : { needs: v.needs }),', new: '' },
  { id: 'V21 the count of a refusal dropped', old: '...(v.count === undefined ? {} : { count: v.count }),', new: '' },
  { id: 'V22 a spent mark of another record counts', old: 'f.row.lanesSpentFor === consent.values.opKey', new: 'f.row.kind === \'row\'' },
  { id: 'V23 a spent live lane is marked spent again', old: 'if (isTicked(lane) && !isSpent(lane)) markSpent.push(lane);', new: 'if (isTicked(lane)) markSpent.push(lane);' },
  { id: 'V24 a live lane that is not ticked is marked spent', old: 'if (isTicked(lane) && !isSpent(lane)) markSpent.push(lane);', new: 'if (!isSpent(lane)) markSpent.push(lane);' },
  { id: 'V25 no write still arms', old: 'if (write.length > 0) return', new: 'if (write.length >= 0) return' },
  { id: 'V26 the baseline blocker is a lane that reads', old: 'laneReadingOf(f.lanes.find((v) => v.lane === lane)) === null);', new: 'laneReadingOf(f.lanes.find((v) => v.lane === lane)) !== null);' },
  { id: 'V27 the unmeasured body detail is the missing-read one', old: "detail: body === null ? 'the bound body was not read' : body.why,", new: "detail: 'the bound body was not read'," },
  { id: 'V28 the Try again flag is dropped from the carry', old: 'const carries: Carries = { tryAgain: counts.tryAgain, digest };', new: 'const carries: Carries = { tryAgain: false, digest };' },
  { id: 'V29 the digest is not carried', old: 'const carries: Carries = { tryAgain: counts.tryAgain, digest };', new: 'const carries: Carries = { tryAgain: counts.tryAgain, digest: null };' },
  { id: 'V30 a pending attempt is read after the stop', old: "if (designation !== null && designation.pending !== null) return", new: "if (designation !== null && designation.pending !== null && false) return" },
  // review 4891 A2: freshness is two-sided
  { id: 'V31 a probe stamped after the clock is fresh', old: 'f.now >= f.probe.at && ', new: '' },
  // review 4891 A1: the bound arm (C87) moved ahead of the sign-in, or ahead of the journal
  { id: 'V32 the bound arm reads before the sign-in', old: "  // 3. the console's sign-in (row 1; row 2's step-up is no input).\n", new: `${BOUND_ARM_AHEAD}  // 3. the console's sign-in (row 1; row 2's step-up is no input).\n` },
  { id: 'V33 the bound arm reads before the journal', old: '  // 4. the authority journal (row 3).\n', new: `${BOUND_ARM_AHEAD}  // 4. the authority journal (row 3).\n` },
];

const COUNTS: readonly Mutant[] = [
  { id: 'C1 Try again is read inverted', old: 'if (i.tryAgainAt !== null) return', new: 'if (i.tryAgainAt === null) return' },
  { id: 'C2 the window excludes exactly 24 hours', old: 'i.now - t <= AUTOSTART_WINDOW_MS', new: 'i.now - t < AUTOSTART_WINDOW_MS' },
  { id: 'C3 the tap\'s own time counts', old: '(tap === null || t > tap)', new: '(tap === null || t >= tap)' },
  { id: 'C4 the tap is ignored', old: '(tap === null || t > tap)', new: 'true' },
  { id: 'C5 the digest compare is inverted', old: 'const sameDigest = row.digest === i.digest;', new: 'const sameDigest = row.digest !== i.digest;' },
  { id: 'C6 the 2-hour rule is strict', old: 'i.now - row.wentLiveAt >= AUTOSTART_LIVE_CLEARS_MS', new: 'i.now - row.wentLiveAt > AUTOSTART_LIVE_CLEARS_MS' },
  { id: 'C7 the 2-hour rule needs no live body', old: 'const cleared = i.liveNow && row.wentLiveAt', new: 'const cleared = row.wentLiveAt' },
  { id: 'C8 the 2-hour rule needs no recorded time', old: 'row.wentLiveAt !== null && i.now - row.wentLiveAt >=', new: 'i.now - (row.wentLiveAt ?? 0) >=' },
  { id: 'C9 a stored recoveries stop is not kept', old: "if (row.stopped === 'ceiling' || row.stopped === 'recoveries') stop = row.stopped;", new: "if (row.stopped === 'ceiling') stop = row.stopped;" },
  { id: 'C10 a stored third stands on any digest', old: "row.stopped === 'third' && sameDigest", new: "row.stopped === 'third'" },
  { id: 'C11 the ceiling is one more', old: 'else if (failed >= AUTOSTART_FAILED_STARTS_MAX) stop = \'ceiling\';', new: 'else if (failed > AUTOSTART_FAILED_STARTS_MAX) stop = \'ceiling\';' },
  { id: 'C12 the third derivation ignores the digest', old: 'else if (sameDigest && !cleared && row.backoffCount', new: 'else if (!cleared && row.backoffCount' },
  { id: 'C13 the third derivation ignores the 2-hour rule', old: 'else if (sameDigest && !cleared && row.backoffCount', new: 'else if (sameDigest && row.backoffCount' },
  { id: 'C14 the third is one more', old: 'row.backoffCount >= AUTOSTART_FAILED_STARTS_MAX) stop = \'third\'', new: 'row.backoffCount > AUTOSTART_FAILED_STARTS_MAX) stop = \'third\'' },
  { id: 'C15 the wait ends after its time', old: 'i.now < row.nextTryAt ?', new: 'i.now <= row.nextTryAt ?' },
  { id: 'C16 the wait ignores the digest', old: 'const backoffUntil = sameDigest && !cleared &&', new: 'const backoffUntil = !cleared &&' },
  { id: 'C17 the wait ignores the 2-hour rule', old: 'const backoffUntil = sameDigest && !cleared &&', new: 'const backoffUntil = sameDigest &&' },
  { id: 'C18 the recoveries are not windowed', old: 'const recoveries = row.recoveries.filter(counts).length;', new: 'const recoveries = row.recoveries.length;' },
  { id: 'C19 the failed starts are not windowed', old: 'const failed = row.failedStarts.filter(counts).length;', new: 'const failed = row.failedStarts.length;' },
  { id: 'C20 Try again keeps the recoveries', old: 'return { stop: null, backoffUntil: null, recoveries: 0, failed: 0, tryAgain: true, cleared: false };', new: 'return { stop: null, backoffUntil: null, recoveries: row.recoveries.length, failed: 0, tryAgain: true, cleared: false };' },
  { id: 'C21 a counted pass says Try again', old: 'return { stop, backoffUntil, recoveries, failed, tryAgain: false, cleared };', new: 'return { stop, backoffUntil, recoveries, failed, tryAgain: true, cleared };' },
  { id: 'C22 the cleared flag is not answered', old: 'return { stop, backoffUntil, recoveries, failed, tryAgain: false, cleared };', new: 'return { stop, backoffUntil, recoveries, failed, tryAgain: false, cleared: false };' },
];

const NEXT_TRY: readonly Mutant[] = [
  { id: 'N1 the first wait is the second', old: 'return at + AUTOSTART_BACKOFF_FIRST_MS;', new: 'return at + AUTOSTART_BACKOFF_SECOND_MS;' },
  { id: 'N2 the second wait is the first', old: 'return at + AUTOSTART_BACKOFF_SECOND_MS;', new: 'return at + AUTOSTART_BACKOFF_FIRST_MS;' },
  { id: 'N3 the first wait is measured from zero', old: 'return at + AUTOSTART_BACKOFF_FIRST_MS;', new: 'return AUTOSTART_BACKOFF_FIRST_MS;' },
  { id: 'N4 the third waits too', old: '  if (backoffCount === 2) return at + AUTOSTART_BACKOFF_SECOND_MS;\n  return null;', new: '  if (backoffCount === 2) return at + AUTOSTART_BACKOFF_SECOND_MS;\n  return at + AUTOSTART_BACKOFF_SECOND_MS;' },
  { id: 'N5 no failure waits too', old: 'if (backoffCount === 1) return', new: 'if (backoffCount <= 1) return' },
  { id: 'N6 the second is the third', old: 'if (backoffCount === 2) return', new: 'if (backoffCount >= 2) return' },
];

const DIGEST: readonly Mutant[] = [
  { id: 'D1 the opKey dropped from the digest', old: ', lanesPart, i.consentOpKey]', new: ', lanesPart]' },
  { id: 'D2 members not sorted', old: '[...i.members].sort()', new: '[...i.members]' },
  { id: 'D3 the version tag dropped', old: "'autostart-digest-v1', ", new: '' },
  { id: 'D4 the server build dropped', old: 'i.builds.server, i.builds.fleet,', new: 'i.builds.fleet,' },
  { id: 'D5 the fleet build dropped', old: 'i.builds.server, i.builds.fleet,', new: 'i.builds.server,' },
  { id: 'D6 the profile digest dropped', old: 'i.builds.fleet, i.profileDigest, [', new: 'i.builds.fleet, [' },
  { id: 'D7 the members dropped', old: ' i.profileDigest, [...i.members].sort(),', new: ' i.profileDigest,' },
  { id: 'D8 the lanes dropped', old: '[...i.members].sort(), lanesPart,', new: '[...i.members].sort(),' },
  { id: 'D9 a lane absent reads as live', old: "?.stored ?? 'unread'", new: "?.stored ?? 'live'" },
  { id: 'D10 the lane found by position', old: 'i.lanes.find((v) => v.lane === l)', new: 'i.lanes.find(() => true)' },
];

const SIGN_IN: readonly Mutant[] = [
  { id: 'S1 sign-in off is not off', old: "if (!enabled) return 'off';", new: '' },
  { id: 'S2 sign-in off reads inverted', old: "if (!enabled) return 'off';", new: "if (enabled) return 'off';" },
  { id: 'S3 an insecure origin reads inverted', old: "origin === 'insecure' ?", new: "origin !== 'insecure' ?" },
  { id: 'S4 an insecure origin reads off', old: "'insecure-origin' : 'armed'", new: "'off' : 'armed'" },
  { id: 'S5 a secure origin reads insecure', old: "'insecure-origin' : 'armed'", new: "'insecure-origin' : 'insecure-origin'" },
  { id: 'S6 loopback is insecure', old: "origin === 'insecure' ?", new: "origin !== 'https' ?" },
];

const PROBE: readonly Mutant[] = [
  { id: 'P1 the bound removed', old: '(now >= lastAskedAt && now - lastAskedAt >= AUTOSTART_PROBE_EVERY_MS)', new: 'true' },
  { id: 'P2 a stepped-back clock asks', old: '(now >= lastAskedAt && now - lastAskedAt >= AUTOSTART_PROBE_EVERY_MS)', new: '(Math.abs(now - lastAskedAt) >= AUTOSTART_PROBE_EVERY_MS)' },
  { id: 'P3 exactly a minute may not ask', old: 'now - lastAskedAt >= AUTOSTART_PROBE_EVERY_MS', new: 'now - lastAskedAt > AUTOSTART_PROBE_EVERY_MS' },
  { id: 'P4 never asked may not ask', old: 'lastAskedAt === null || (', new: 'lastAskedAt !== null && (' },
  { id: 'P5 the bound is a tick shorter', old: 'now - lastAskedAt >= AUTOSTART_PROBE_EVERY_MS', new: 'now - lastAskedAt >= AUTOSTART_PROBE_EVERY_MS - 1' },
  { id: 'P6 the bound is measured the wrong way', old: 'now - lastAskedAt >= AUTOSTART_PROBE_EVERY_MS', new: 'lastAskedAt - now >= AUTOSTART_PROBE_EVERY_MS' },
];

const RECORD: readonly Mutant[] = [
  { id: 'R1 another door\'s attempt folded', old: 'la.sessionId === attemptId && ', new: '' },
  { id: 'R2 no-change writes', old: 'return sameRecord(was, next) ? null : next;', new: 'return next;' },
  { id: 'R3 a retired outcome is a failure', old: 'FAILING_OUTCOMES.has(la.outcome)', new: 'true' },
  { id: 'R4 the count carries over a changed digest', old: "c = { ...c, backoffCount: 0, nextTryAt: null, stopped: c.stopped === 'third'", new: "c = { ...c, nextTryAt: null, stopped: c.stopped === 'third'" },
  { id: 'R5 the window excludes exactly 24 hours', old: 'now - t <= AUTOSTART_WINDOW_MS && (c.tryAgain', new: 'now - t < AUTOSTART_WINDOW_MS && (c.tryAgain' },
  { id: 'R6 the consumed tap is ignored by the ceiling', old: ' && (c.tryAgainConsumedAt === null || t > c.tryAgainConsumedAt)).length;', new: ').length;' },
  { id: 'R7 the tap\'s own time counts toward the ceiling', old: 't > c.tryAgainConsumedAt)).length;', new: 't >= c.tryAgainConsumedAt)).length;' },
  { id: 'R8 the third is one more', old: 'backoffCount >= AUTOSTART_FAILED_STARTS_MAX ? \'third\'', new: 'backoffCount > AUTOSTART_FAILED_STARTS_MAX ? \'third\'' },
  { id: 'R9 the ceiling is one more', old: 'inWindow >= AUTOSTART_FAILED_STARTS_MAX ? \'ceiling\'', new: 'inWindow > AUTOSTART_FAILED_STARTS_MAX ? \'ceiling\'' },
  { id: 'R10 a fold clears a stored stop', old: "? 'third' : c.stopped;", new: "? 'third' : null;" },
  { id: 'R11 the wait is measured from the pass', old: 'c = foldFailedStart(c, la.at, f.now);', new: 'c = foldFailedStart(c, f.now, f.now);' },
  { id: 'R12 the folded id is kept', old: '    attemptId = null;\n', new: '' },
  { id: 'R13 a go-live needs no body', old: 'if (bodyUp && f.binding !== null && (', new: 'if (f.binding !== null && (' },
  { id: 'R14 a new generation is no go-live', old: 'f.binding.sessionId !== liveSessionId || f.binding.generation !== liveGeneration', new: 'f.binding.sessionId !== liveSessionId' },
  { id: 'R15 a new session at one generation is no go-live', old: 'f.binding.sessionId !== liveSessionId || f.binding.generation !== liveGeneration', new: 'f.binding.generation !== liveGeneration' },
  { id: 'R16 the go-live keeps its first time', old: 'c = { ...c, wentLiveAt: f.now,', new: 'c = { ...c, wentLiveAt: c.wentLiveAt ?? f.now,' },
  { id: 'R17 any go-live clears a stop', old: "stopped: own && c.stopped === 'third' ? null : c.stopped }", new: 'stopped: null }' },
  { id: 'R18 no go-live clears a stop', old: "stopped: own && c.stopped === 'third' ? null : c.stopped }", new: 'stopped: c.stopped }' },
  { id: 'R19 the own id is read after the fold', old: 'const own = was.attemptId !== null && f.binding.sessionId === was.attemptId;', new: 'const own = attemptId !== null && f.binding.sessionId === attemptId;' },
  { id: 'R20 the 2-hour rule is strict', old: 'f.now - c.wentLiveAt >= AUTOSTART_LIVE_CLEARS_MS && c.backoffCount > 0', new: 'f.now - c.wentLiveAt > AUTOSTART_LIVE_CLEARS_MS && c.backoffCount > 0' },
  { id: 'R21 the 2-hour rule clears without a back-off', old: 'AUTOSTART_LIVE_CLEARS_MS && c.backoffCount > 0', new: 'AUTOSTART_LIVE_CLEARS_MS && c.backoffCount >= 0' },
  { id: 'R22 the 2-hour rule needs no body', old: 'if (bodyUp && c.wentLiveAt !== null &&', new: 'if (c.wentLiveAt !== null &&' },
  { id: 'R23 the 2-hour rule needs no recorded time', old: 'if (bodyUp && c.wentLiveAt !== null && f.now - c.wentLiveAt >=', new: 'if (bodyUp && f.now - (c.wentLiveAt ?? 0) >=' },
  { id: 'R24 the 2-hour rule clears the lists too', old: 'c = { ...c, backoffCount: 0, nextTryAt: null };', new: 'c = { ...c, backoffCount: 0, nextTryAt: null, failedStarts: [] };' },
  { id: 'R25 the 2-hour rule keeps the wait', old: 'c = { ...c, backoffCount: 0, nextTryAt: null };', new: 'c = { ...c, backoffCount: 0 };' },
  { id: 'R26 a pass with no digest erases it', old: 'const digest = verdict.digest ?? c.digest;', new: 'const digest = verdict.digest;' },
  { id: 'R27 an arm has no gate', old: " : verdict.word === 'arm' ? 'overlord-lanes-unarmed' : null,", new: ' : null,' },
  { id: 'R28 a pass with no probe erases the time', old: 'probeAskedAt: f.probeAskedAt ?? was.probeAskedAt,', new: 'probeAskedAt: f.probeAskedAt,' },
  { id: 'R29 the probe time is never updated', old: 'probeAskedAt: f.probeAskedAt ?? was.probeAskedAt,', new: 'probeAskedAt: was.probeAskedAt,' },
  { id: 'R30 the cause is not recorded', old: 'cause: autoStartCauseOf(verdict),', new: 'cause: null,' },
  { id: 'R31 the outcome is not recorded', old: 'lastOutcome: verdict.word, cause', new: 'lastOutcome: null, cause' },
  { id: 'R32 the sameness ignores the probe time', old: '    && a.probeAskedAt === b.probeAskedAt && a.attemptId', new: '    && a.attemptId' },
  { id: 'R33 the sameness ignores the gate', old: ' && a.gate === b.gate\n', new: '\n' },
  { id: 'R34 the sameness ignores the digest', old: 'x.nextTryAt === y.nextTryAt && x.digest === y.digest && ', new: 'x.nextTryAt === y.nextTryAt && ' },
  { id: 'R35 the sameness ignores the live session', old: ' && a.liveSessionId === b.liveSessionId && a.liveGeneration', new: ' && a.liveGeneration' },
  { id: 'R36 the sameness ignores the live generation', old: ' && a.liveGeneration === b.liveGeneration;', new: ';' },
  { id: 'R37 the sameness ignores the outcome', old: ' && a.lastOutcome === b.lastOutcome', new: '' },
  { id: 'R38 no row starts from a stale probe time', old: 'counts: NO_COUNTS, lastOutcome: null, cause: null, gate: null, probeAskedAt: null,', new: 'counts: NO_COUNTS, lastOutcome: null, cause: null, gate: null, probeAskedAt: 7,' },
  // review 4891 F2: a changed digest starts a fresh count on the pass that sees it
  { id: 'R39 a changed digest keeps the wait', old: "c = { ...c, backoffCount: 0, nextTryAt: null, stopped: c.stopped === 'third'", new: "c = { ...c, backoffCount: 0, stopped: c.stopped === 'third'" },
  { id: 'R40 a changed digest keeps a stored third', old: "stopped: c.stopped === 'third' ? null : c.stopped }", new: 'stopped: c.stopped }' },
  { id: 'R41 a changed digest lifts every stop', old: "stopped: c.stopped === 'third' ? null : c.stopped }", new: 'stopped: null }' },
  // review 4891 F1: the permanent ceiling is stored over the third, and never lowered
  { id: 'R42 the third is stored over the ceiling', old: ": inWindow >= AUTOSTART_FAILED_STARTS_MAX ? 'ceiling' : backoffCount >= AUTOSTART_FAILED_STARTS_MAX ? 'third'", new: ": backoffCount >= AUTOSTART_FAILED_STARTS_MAX ? 'third' : inWindow >= AUTOSTART_FAILED_STARTS_MAX ? 'ceiling'" },
  { id: 'R43 a fold lowers a stored ceiling', old: "c.stopped === 'ceiling' || c.stopped === 'recoveries' ? c.stopped", new: "c.stopped === 'recoveries' ? c.stopped" },
  // review 4891 F3: a death within 2 hours of going live is a failed start, once
  { id: 'R44 an early death is not counted', old: '  if (died) {', new: '  if (false) {' },
  { id: 'R45 a death at exactly 2 hours counts', old: 'f.now - c.wentLiveAt < AUTOSTART_LIVE_CLEARS_MS', new: 'f.now - c.wentLiveAt <= AUTOSTART_LIVE_CLEARS_MS' },
  { id: 'R46 a death of another generation counts', old: '&& f.binding.generation === liveGeneration && ', new: '&& ' },
  { id: 'R47 a death of another session counts', old: 'f.binding !== null && f.binding.sessionId === liveSessionId', new: 'f.binding !== null' },
  { id: 'R48 a counted death keeps the live binding', old: '    liveSessionId = null;\n    liveGeneration = null;\n', new: '' },
  { id: 'R49 down is a death', old: "(['asleep', 'gone'])", new: "(['asleep', 'gone', 'down'])" },
  { id: 'R50 asleep is no death', old: "(['asleep', 'gone'])", new: "(['gone'])" },
  { id: 'R51 a death needs no went-live time', old: 'c.wentLiveAt !== null && f.now - c.wentLiveAt < AUTOSTART_LIVE_CLEARS_MS', new: 'f.now - (c.wentLiveAt ?? f.now) < AUTOSTART_LIVE_CLEARS_MS' },
  { id: 'R52 a death needs no body reading', old: 'const died = f.body !== null && DEATHS.has(f.body.kind) && ', new: 'const died = ' },
  // Review 4897: F1 (a bound body read down or unmeasured is not up), F2 (a pass with no digest keeps the count, the wait and a
  // stored third) and A4 (a fold keeps a stored recoveries).
  { id: 'R53 a bound body read down is up', old: "const bodyUp = f.body?.kind === 'up';", new: "const bodyUp = f.body?.kind === 'up' || f.body?.kind === 'down';" },
  { id: 'R54 a bound body read unmeasured is up', old: "const bodyUp = f.body?.kind === 'up';", new: "const bodyUp = f.body?.kind === 'up' || f.body?.kind === 'unmeasured';" },
  { id: 'R55 a pass with no digest resets the count', old: 'if (digest !== c.digest) c = {', new: 'if (verdict.digest !== c.digest) c = {' },
  { id: 'R56 a fold lowers a stored recoveries', old: "c.stopped === 'ceiling' || c.stopped === 'recoveries' ? c.stopped", new: "c.stopped === 'ceiling' ? c.stopped" },
  // The record's log line (`autoStartRecordLine`, review 4897 A2 and A5): the record's own companion, so its mutants run here
  // against the record cases rather than in a set and floor of their own.
  { id: 'R57 a first write logs nothing', old: 'const same = was !== null && ', new: 'const same = was === null || ' },
  { id: 'R58 a new word logs nothing', old: 'was.lastOutcome === next.lastOutcome && ', new: '' },
  { id: 'R59 a new stop logs nothing', old: ' && was.counts.stopped === next.counts.stopped', new: '' },
  { id: 'R60 a wait on a new gate logs nothing', old: ' && was.gate === next.gate;', new: ';' },
  { id: 'R61 the probe time logs', old: 'if (same) return null;', new: 'if (same && was.probeAskedAt === next.probeAskedAt) return null;' },
  { id: 'R62 the line names no gate or stop', old: "return parts.length === 0 ? `${next.lastOutcome}` : `${next.lastOutcome} (${parts.join('; ')})`;", new: 'return `${next.lastOutcome}`;' },
  // Review 4903 (auto-start PR 3, Task 1): A1 the gate, then the stop; A3 a stop under any word; A5 a failed verdict's stop stored.
  { id: 'R63 the stop is named before the gate', old: "[next.lastOutcome === 'waiting' ? next.gate : null, next.counts.stopped]", new: "[next.counts.stopped, next.lastOutcome === 'waiting' ? next.gate : null]" },
  { id: 'R64 the stop is dropped from the line', old: "next.lastOutcome === 'waiting' ? next.gate : null, next.counts.stopped]", new: "next.lastOutcome === 'waiting' ? next.gate : null]" },
  { id: 'R65 a gate is named under any word', old: "[next.lastOutcome === 'waiting' ? next.gate : null,", new: '[next.gate,' },
  { id: 'R66 a failed verdict\'s stop is not stored', old: "  if (verdict.word === 'failed' && c.stopped === null) c = { ...c, stopped: verdict.stop };\n", new: '' },
  { id: 'R67 a failed verdict\'s stop replaces a stored one', old: "if (verdict.word === 'failed' && c.stopped === null)", new: "if (verdict.word === 'failed')" },
  // Auto-start PR 3, Tasks 3 and 4: the own go-live lifts `third` only and spends its id; `consent-off` counts nowhere.
  { id: 'R68 the own go-live lifts every stop', old: "stopped: own && c.stopped === 'third' ? null : c.stopped }", new: 'stopped: own ? null : c.stopped }' },
  { id: 'R69 the own go-live keeps its id', old: '    if (own) attemptId = null;\n', new: '' },
  { id: 'R70 another door\'s go-live spends the lane\'s id', old: 'if (own) attemptId = null;', new: 'attemptId = null;' },
  { id: 'R71 consent-off is a failing outcome', old: "'deadline-passed', 'authority-unrecorded']);", new: "'deadline-passed', 'authority-unrecorded', 'consent-off']);" },
  // Review 4992 F2: with no standing consent the record folds no attempt and no death.
  { id: 'R72 an early death counts with no consent', old: '    if (counting) c = foldFailedStart(c, f.now, f.now);', new: '    c = foldFailedStart(c, f.now, f.now);' },
  { id: 'R73 a failed attempt folds with no consent', old: 'if (counting) c = foldFailedStart(c, la.at, f.now);', new: 'c = foldFailedStart(c, la.at, f.now);' },
  { id: 'R74 a held consent counts', old: "(['consent-off', 'unconfirmed'])", new: "(['consent-off'])" },
  { id: 'R75 only a lane with no consent counts', old: 'const counting = !NOT_UNDER_CONSENT.has(verdict.word);', new: 'const counting = NOT_UNDER_CONSENT.has(verdict.word);' },
];

// Auto-start PR 3, Task 4: the second decision (D-9340), the intent (D-9341) and the item (D-9344).
const ACT: readonly Mutant[] = [
  { id: 'A1 a word that is no act acts', old: 'if (!isAct(verdict)) return', new: 'if (false) return' },
  { id: 'A2 a recorded stop does not hold the act', old: "  if (c.stop !== null) return { act: 'none', why: 'stopped' };\n", new: '' },
  { id: 'A3 a recorded wait does not hold the act', old: "  if (c.backoffUntil !== null) return { act: 'none', why: 'backing-off' };\n", new: '' },
  { id: 'A4 the recovery ceiling is one more', old: "c.recoveries >= AUTOSTART_RECOVERIES_MAX) return { act: 'none', why: 'recoveries' }", new: "c.recoveries > AUTOSTART_RECOVERIES_MAX) return { act: 'none', why: 'recoveries' }" },
  { id: 'A5 a start is a recovery', old: "if ((verdict.word === 'restart' || verdict.word === 'rebind') && c.recoveries", new: 'if (c.recoveries' },
  { id: 'A6 a rebind is no recovery', old: " || verdict.word === 'rebind') && c.recoveries", new: ') && c.recoveries' },
  { id: 'A7 a Try again stands at the second decision', old: "digest: verdict.digest ?? '', tryAgainAt: null,", new: "digest: verdict.digest ?? '', tryAgainAt: now," },
  { id: 'A8 the verdict\'s digest is not the counts\' key', old: "digest: verdict.digest ?? '', tryAgainAt: null,", new: "digest: '', tryAgainAt: null," },
];
const INTENT: readonly Mutant[] = [
  { id: 'I1 a start names no id', old: "case 'start': return { ...rec, attemptId: i.newId };", new: "case 'start': return rec;" },
  { id: 'I2 a start counts a recovery', old: "case 'start': return { ...rec, attemptId: i.newId };", new: "case 'start': return { ...rec, attemptId: i.newId, counts: recovered() };" },
  { id: 'I3 a rebind names no id', old: "case 'rebind': return { ...rec, attemptId: i.newId, counts: recovered() };", new: "case 'rebind': return { ...rec, counts: recovered() };" },
  { id: 'I4 a rebind counts no recovery', old: "case 'rebind': return { ...rec, attemptId: i.newId, counts: recovered() };", new: "case 'rebind': return { ...rec, attemptId: i.newId };" },
  { id: 'I5 a restart counts no recovery', old: "case 'restart': return { ...rec, counts: recovered() };", new: "case 'restart': return rec;" },
  { id: 'I6 a recovery replaces the list', old: 'recoveries: [...rec.counts.recoveries, i.now]', new: 'recoveries: [i.now]' },
  { id: 'I7 an arm names an id', old: "case 'arm': return rec;", new: "case 'arm': return { ...rec, attemptId: i.newId };" },
  // Review 4992 F1: the restart's answer (`autoStartRestartOutcomeOf`), the intent's companion, run against the intent cases.
  { id: 'I8 a failed restart counts nothing', old: 'if (!i.ok) return { ...rec, counts: foldFailedStart(rec.counts, i.now, i.now), liveSessionId', new: 'if (!i.ok) return { ...rec, liveSessionId' },
  { id: 'I9 a failed restart keeps the live binding', old: 'foldFailedStart(rec.counts, i.now, i.now), liveSessionId: null, liveGeneration: null };', new: 'foldFailedStart(rec.counts, i.now, i.now) };' },
  { id: 'I10 an ok restart is no go-live', old: 'return { ...rec, counts: { ...rec.counts, wentLiveAt: i.now }, liveSessionId: i.binding.sessionId, liveGeneration: i.binding.generation };', new: 'return rec;' },
  { id: 'I11 an ok restart keeps the old go-live time', old: 'counts: { ...rec.counts, wentLiveAt: i.now }, liveSessionId', new: 'counts: rec.counts, liveSessionId' },
  { id: 'I12 an ok restart with no binding is a go-live', old: '  if (i.binding === null) return rec;\n', new: '' },
];
const ITEM: readonly Mutant[] = [
  { id: 'T1 a stop raises a second item', old: 'if (stopped !== null && itemOpen === null) return', new: 'if (stopped !== null) return' },
  { id: 'T2 an open item settles under a stop', old: "if (stopped === null && itemOpen !== null) return 'settle';", new: "if (itemOpen !== null) return 'settle';" },
  { id: 'T3 a stop raises nothing', old: "? 'none' : 'raise';", new: "? 'none' : 'none';" },
  // Review 4992 F2: with no standing consent a stop raises nothing.
  { id: 'T5 a stop raises with no consent', old: "return NOT_UNDER_CONSENT.has(word) ? 'none' : 'raise';", new: "return 'raise';" },
  { id: 'T4 a lifted stop settles nothing', old: "itemOpen !== null) return 'settle';", new: "itemOpen !== null) return 'none';" },
];

// Auto-start PR 3, Task 6: go-live re-reads the consent for the lane's own attempt only (D-9342). Its cases live here, beside its
// mutants, because the cases module is another open PR's file; `overlord-autostart-go-live.test.ts` runs the store around it.
const LANE_ACTOR: ActorWire = { kind: 'server', subject: 'overlord-start', issuer: 'server', strength: 'attributed' };
const GO_LIVE_CASES: readonly AutoStartCase[] = [
  { name: 'go-live: the lane\'s own attempt goes only while the consent reads on', run: (m) => {
    expect(m.goLiveConsentVerdict(LANE_ACTOR, LANE_ACTOR, 'on')).toBe('go');
    for (const w of ['off', 'unconfirmed', 'unmeasured'] as const) expect([w, m.goLiveConsentVerdict(LANE_ACTOR, LANE_ACTOR, w)]).toEqual([w, 'fail']);
  } },
  { name: 'go-live: another door\'s attempt, or one with no actor, is never re-checked', run: (m) => {
    expect(m.goLiveConsentVerdict(undefined, LANE_ACTOR, 'off')).toBe('go');
    expect(m.goLiveConsentVerdict({ ...LANE_ACTOR, kind: 'operator' }, LANE_ACTOR, 'off')).toBe('go');
  } },
  { name: 'go-live: an actor that differs from the lane\'s in any one field is another door\'s', run: (m) => {
    const others: ActorWire[] = [
      { ...LANE_ACTOR, subject: 'someone-else' }, { ...LANE_ACTOR, issuer: 'attribution' }, { ...LANE_ACTOR, strength: 'operator' },
    ];
    for (const o of others) expect([o, m.goLiveConsentVerdict(o, LANE_ACTOR, 'off')]).toEqual([o, 'go']);
  } },
];
const GO_LIVE: readonly Mutant[] = [
  { id: 'G1 every attempt re-checked', old: "return lane && consent !== 'on' ? 'fail' : 'go';", new: "return consent !== 'on' ? 'fail' : 'go';" },
  { id: 'G2 the consent never read', old: "return lane && consent !== 'on' ? 'fail' : 'go';", new: "return lane && false ? 'fail' : 'go';" },
  { id: 'G3 a missing actor read as the lane\'s', old: 'const lane = pending !== undefined && pending.kind', new: 'const lane = pending === undefined || pending.kind' },
  { id: 'G4 the kind not compared', old: 'pending.kind === laneActor.kind && ', new: '' },
  { id: 'G5 the subject not compared', old: ' && pending.subject === laneActor.subject', new: '' },
  { id: 'G6 the issuer not compared', old: 'pending.issuer === laneActor.issuer && ', new: '' },
  { id: 'G7 the strength not compared', old: ' && pending.strength === laneActor.strength', new: '' },
];

export const AUTOSTART_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [KEY('autoStartVerdict')]: setOf(AUTOSTART_VERDICT_CASES, VERDICT) as MutantSet<never>,
  [KEY('autoStartCounts')]: setOf(AUTOSTART_COUNTS_CASES, COUNTS) as MutantSet<never>,
  [KEY('autoStartDigestOf')]: setOf(AUTOSTART_DIGEST_CASES, DIGEST) as MutantSet<never>,
  [KEY('autoStartNextTryOf')]: setOf(AUTOSTART_NEXT_TRY_CASES, NEXT_TRY) as MutantSet<never>,
  [KEY('autoStartRecordOf')]: setOf(AUTOSTART_RECORD_CASES, RECORD) as MutantSet<never>,
  [KEY('autoStartSignInOf')]: setOf(AUTOSTART_SIGN_IN_CASES, SIGN_IN) as MutantSet<never>,
  [KEY('autoStartMayAskProbe')]: setOf(AUTOSTART_PROBE_CASES, PROBE) as MutantSet<never>,
  [KEY('autoStartActOf')]: setOf(AUTOSTART_ACT_CASES, ACT) as MutantSet<never>,
  [KEY('autoStartIntentOf')]: setOf(AUTOSTART_INTENT_CASES, INTENT) as MutantSet<never>,
  [KEY('autoStartItemOf')]: setOf(AUTOSTART_ITEM_CASES, ITEM) as MutantSet<never>,
  [KEY('goLiveConsentVerdict')]: setOf(GO_LIVE_CASES, GO_LIVE) as MutantSet<never>,
};
