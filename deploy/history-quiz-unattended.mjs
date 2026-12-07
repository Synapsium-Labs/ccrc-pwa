#!/usr/bin/env -S node --no-warnings
// deploy/history-quiz-unattended.mjs: the weekly replay quiz run by a timer, with no operator (Overlord W1a; the note
// docs/superpowers/programs/overlord/quiz-unattended.md, section 1; the operator's ruling of 2026-11-22 that supersedes the
// one W0-28 condition "the driver runs by your hand").
//
// An L4 runner, the one act of `ccd-quiz-weekly.service` (a systemd user timer on the wall clock, four slots a day, run 3508): `node --no-warnings
// ~/ccrc/deploy/history-quiz-unattended.mjs`, no arguments. Each tick it advances the quiz by as many acts as it can, in
// order: the setup, the sourced and frozen questions and the headless marker text (once, ever), then this ISO week's arms,
// judge and report, then `ccrc quiz-record --confirm`. It spawns the single-arm driver (`history-quiz-single.mjs`) exactly
// as the operator's runbook does, reading each step's `sha256 <hex>` line and its refusal line on stderr, and it never
// opens the history store itself. Every refusal the driver has stays in force: step 0b's probes, `release-moved`, the
// masking agreement, the weekly --budget and the read-only store.
//
// Where it runs: the timer's run is neither a Claude Code session nor a tmux pane, so the two refusals the driver and the
// record verb share pass honestly (`in-session` when CLAUDECODE is set at all, `in-pane` when TMUX_PANE is). Nothing here
// ever unsets either variable, and the children get a by-name environment (HOME, LANG, PATH) that carries neither.
//
// The account. The setup's (the coordinator's ruling of 2026-11-21) is chosen once, at setup, from the placement reading. The
// candidates are the roster's accounts that are not hidden, whose `exec.kind` is upstream or generated and whose telemetry is
// neither openrouter nor codex (never usage credits, never a Codex lane), less any the operator's lane kill switch turns off;
// the arm, writer and judge model stay the Opus id. Room is the driver's own reading (readLimitsRow, and decideLimits at
// LIMITS_DEFAULTS, which judges a plan with no five-hour window on its weekly figure alone): the candidate with the lowest
// `seven` among those with room is tried first, the next on `account-refused`; with none, the tick waits (`no-room`, never
// latched). The setup is never re-made for an account: its sample, freeze and hashes stand.
// Each WEEK's account is chosen again (run 3538, the coordinator's ruling 2 of 2026-11-23, revising 2026-11-21's "the
// setup's account only", whose idle account's row went past the hour and waited for good): weekAccountChoiceOf decides it,
// pure, before every `arms` and `judge`, and the runner passes it as `--account`. A week that has spawned anything stays on
// the account its folder records (history-quiz-single.mjs writes that record, the one writer, before the week's first
// spawn); one that has spawned nothing keeps the previous account when it has room, else takes the candidate with the
// lowest `seven`; when admission refuses that one (`account-refused`, before any record), the next in the choice's order
// is tried, as setup does, and with every one refused the tick waits `no-room` (fix round 1, F1); a stop ends the walk,
// `interrupted` (fix round 2). The walk is written for `arms` and `judge` alike; only `arms` can meet an unrecorded week. The week's one
// --budget is the week's, whatever the account. The status's account is the week's when
// recorded. A week still running when a new ISO week starts is closed `failed` (`week-ended`): the runner works the current
// week only.
//
// What it writes: only under `$HOME/.ccrc/quiz/` (mode 0700): the state file `unattended.json` (written whole, by a
// rename), a lock, `journal.log`, the setup's --out at `setup.<n>` and one --out per ISO week at `weeks/<YYYY-Www>`. The ONE
// write outside it is `$HOME/.ccrc/history/headless-on`, made once and atomically: the marker bytes the driver's `marker`
// step printed go into a temp file under the quiz root (0600) and are hard-linked to the target (a link fails when the target
// exists, so it never clobbers), then the temp goes; one line of the write is appended to `journal.log`. An existing marker
// is parsed by the history lib's own parser and kept when it names this store and lists EVERY frozen family (extra pairs are
// fine, `present`); otherwise the tick refuses (`headless-on-incomplete`, `headless-on-unreadable`) and writes nothing. It is
// never edited, widened or removed. Steer, agents-on and recall-off stay the operator's.
//
// The status: at the end of every tick that wrote `last` (never the `in-session`, `in-pane` or `locked` ticks), the runner
// posts it with `ccrc-api quiz status --json -`, and records `last.posted`. A failed post never fails the tick. A week whose
// arms ran under the fallback mode (run 4398: the driver's own act when restricted drops only the skill, Q26) records it in its
// row (`settings_mode`, read from the arms summary by its sha), and the tick that ends on that week done and ok, the tick the
// status posts, carries the word `settings-fallback`. A tick that stops carries its stop's word, as before.
//
// A refusal in the once-only setup phase (setup, source, freeze, marker, headless) that no resume cures is latched in the
// state file (`setup_refused: { word, detail, week }`): that phase is retried only when the ISO week differs from the latched
// one, so it makes at most one attempt a week, the bound a failed week has, and the latched ticks keep writing `last` with
// the word. A stop a resume cures (`interrupted`, the limits words) and an internal failure do not latch.
//
// One attempt, one --budget: an attempt is one directory. A stop that resuming cures (`interrupted` and the limits words)
// leaves the week `running`, and the next tick resumes the same directory. Any other driver refusal closes the week `failed`
// with its word, until a changed key reopens it as its next attempt (above) or the next ISO week starts fresh, so an attempt
// never spends more than one --budget on its arms and judge and one pilot allowance on its step 0b (run 4431: the driver's
// PILOT_ALLOWANCE, 1.0M, the operator's ruling of 2026-11-30), and a week at most ATTEMPTS_MAX of each. Both stops are soft, as
// batchGate's always was: step 0b can end up to its batch's concurrency in whole runs past 1.0M, and the arms with the judge
// up to two whole runs past --budget, so an attempt can end near 6.7M at worst. Recording is retried every tick until it
// confirms (a resend answers its own row).
//
// A closed week is not dead when the product changes (run 4809, generalising quiz-pilot-checks ruling 5 and stage B's B0):
// a week of the current ISO week closed on ANY driver word is reopened as a fresh ATTEMPT when the pilot key measured now
// differs from the key of every attempt this week has run, unless its word is one a code change cannot cure (CLOSED_FOR_GOOD,
// a table with each word's reason). An attempt is a directory of its own beside the week's first (`weeks/<YYYY-Www>.a<n>`,
// attemptDirOf), run from its arms on, with its own ledger, so its own --budget and pilot allowance (the coordinator's ruling
// on run 4809's ask 968, call 3107: the driver's `report` refuses a judge on another release than the arms, a check of the
// quiz's integrity that stays, and every merge cuts a release, so a week's arms are never finished on a new key in the old
// directory; amended by call 3133: an attempt closed on `release-moved` opens that week's fresh attempt even when the key is
// unchanged, since the fresh attempt runs every act on the release installed now, and no key comparison is made for it). Since
// the one-budget-a-week rule caps spend, a week runs at most ONE fresh attempt beyond its first
// (ATTEMPTS_MAX); a week whose fresh attempt closed too waits for the next ISO week, and its keys stay capped at PILOTS_MAX. A
// key is what can change an attempt's outcome, in four parts: the Claude Code build the driver measures (its `--version`
// line, through the week's own launcher, measureClaudeVersion), the gate's code hash as the gate computes it (codeShas), the
// same hash over the quiz's pilot files (pilotShasOf) and the skill source's sha (skillSourceOf); the release tag is not the
// key, since every merge cuts a release. The first attempt's key is read from the driver's own release pin in its directory,
// which records it; an attempt whose directory holds no pin ran on no key (the driver refused before it pinned), so it counts
// toward the cap and matches no key. A pilot entry or pin with no key field at all was written before B0: it is older, counts
// and matches no key. A key field in any other form than all four parts, or a pin that cannot be read, is unmeasured and keeps
// the week closed (stage B fix round 2, F1). reopenOf decides it, pure; the runner only moves the row to the new directory.
// The attempt is counted against its key and saved BEFORE the driver is spawned (fix round 1, F1), so a kill at any later
// point leaves a row the next tick reads as spent on that key. The runner no longer passes `arms --repilot`, which stays the
// single-arm module's door for a hand run. A past week is never reopened.
//
// The start mode (run 4809): the setup's mode is restricted, and a restricted step 0b lists no project skill, since Claude
// Code's `--restricted` ignores project settings sources and the quiz stages the skill as a project skill. Run 4398's route
// then probes it under fallback and runs one fallback round. When the newest kept attempt that started under the setup's mode
// ran its arms under fallback (startModeOf), a new week or attempt starts its step 0b under fallback (`arms --start-mode
// fallback`), saving the failed restricted round. Its row records `start_mode`, and a fallback start proves nothing about
// restricted, so once no attempt that started under restricted is kept (KEEP_WEEKS), a week starts under restricted again.
//
// A lane whose plugins step 0b cannot switch off (run 4937, the note docs/superpowers/programs/overlord/quiz-forced-plugin.md).
// Some lanes' own settings outrank the plugins-off map (Claude Code honours managed settings over `--settings`), so a plugin the
// map switched off still loads and no step 0b on that lane can pass. The runner learns it from step 0b's own result, never by
// reading a lane's files: when a week closes `pilot-failed` and its directory's step 0b result names a source the map switched
// off that a run still loaded (forcedPluginsOf), on the account the week's record names, the lane is recorded in `lanes_unfit`
// with the build and the sources. While a record stands the lane is no candidate for an unspawned week (it stands in the list
// as `plugins-forced`, without room); it lapses on a new Claude Code build measured for that lane (unmeasured keeps it) or
// UNFIT_TTL_MS after it was recorded, and a damaged record is dropped, so the lane gets one more step 0b. Such a failure spends
// no attempt: when the closed directory planned no arm batch, the row moves to a fresh placement of the same attempt
// (`<attempt dir>.p<n>`, placementDirOf; at most PLACEMENTS_MAX), its attempts and pilots kept, and the tick ends `ok` on
// FORCED_WORD so the card shows it, its detail within the post's bound (forcedNoticeOf). A placement that later closes on a
// pilot key other than the directory it replaced counts toward `pilots` (placementCountsOf, the coordinator's ruling on review
// 4948's F3), so the key cap fails closed; one on the same key stays uncounted. Every directory keeps the one account it records (rule 2): only step 0b ever spawned on the
// set-aside lane. replaceOf decides it, pure; the pass runs at a tick's start, before reopenWeek, and after an arms stop.
//
// State (`ccrc-quiz-unattended-state`, v1) is `{ kind, v, setup, setup_refused, weeks, last }`, and `lanes_unfit` once a lane is set aside; doctor reads `last` (the tick's
// time, week, act, outcome, word, detail and whether it was posted). outcome: `ok` advanced or confirmed, `waiting` a stop resuming cures (or a run
// already holding the lock), `refused` a word that needs attention, `failed` an internal error. Exit 0 for the first three
// (the word lives in the state file), 1 for `failed`, 2 for the early refusals (`in-session`, `in-pane`, `home-unset`).
//
// Environment: main gets a by-name projection {HOME, TMUX_PANE, LANG, PATH, CLAUDECODE}; nothing here reads process.env whole.
import { appendFileSync, closeSync, constants, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { userInfo } from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXIT, HEADLESS_LIST_MAX_BYTES, parseHeadlessList } from '../ccd/history/lib.mjs';
import { LIMITS_DEFAULTS, SETTINGS_MODES, TREE_ROOT, admitAccount, codeShas, decideLimits, measureClaudeVersion, readArmManifests, readLimitsRow, readReleaseStamp, readRoster } from './history-replay.mjs';
import { forcedPluginsOf, pilotKeyOf, pilotKeyValid, pilotShasOf, sameKey, skillSourceOf } from './history-quiz-pilot.mjs';
import { JUDGED_FILE, OUT_MARKER, RELEASE_PIN_FILE, RELEASE_PIN_KIND, REPORT_FILE, SECTION, SETUP_FILE, STEP0B_KIND, SUMMARY_FILE, SUMMARY_KIND, step0bRel, weekAccountOf } from './history-quiz-single.mjs';

const PREFIX = 'ccrc quiz-unattended';

// ── the words, the kinds and the constants ───────────────────────────────────────────────────────────────────────────
export const STATE_KIND = 'ccrc-quiz-unattended-state';
export const STATE_FILE = 'unattended.json';
export const LOCK_FILE = 'unattended.lock';
/** The setup's built-in values (the coordinator's ruling of 2026-11-21): the weekly cap and the arm and judge models. */
export const BUDGET = 5000000;
export const SETTINGS_MODE = 'restricted';
export const WRITER_MODEL = 'claude-opus-5-5';
export const JUDGE_MODEL = 'claude-opus-5-5';
export const ARM_MODEL = 'claude-opus-5-5';
/** The driver refusal words a resume cures: `interrupted` and the limits words (history-replay.mjs's DRIVER_REASONS holds
 *  `limits-threshold` and `limits-stale`; the test pins this list to that file's `limits-*` words). Every other word closes
 *  the week `failed`. */
export const RESUMABLE_WORDS = Object.freeze(['interrupted', 'limits-threshold', 'limits-stale']);
/** The newest weeks kept on disk (and in the state file). */
export const KEEP_WEEKS = 4;
/** The most pilot keys one week is counted against (quiz-pilot-checks ruling 5): its entries on the row's `pilots`, each a key
 *  none before it ran on. */
export const PILOTS_MAX = 3;
/** The most attempts one week runs, each with its own --budget (run 4809, the coordinator's answer to ask 968, call 3107): its
 *  first and at most ONE fresh attempt beyond it, since the one-budget-a-week rule exists to cap spend. A week whose fresh
 *  attempt closed too waits for the next ISO week, whatever its key. */
export const ATTEMPTS_MAX = 2;
/** The driver's word for an act refused because the release moved under the week's arms (D1, call 3133: it opens the fresh
 *  attempt with no key compared). */
export const RELEASE_MOVED = 'release-moved';
/** The driver's word for a pilot that did not pass. */
export const PILOT_FAILED = 'pilot-failed';
/** Run 4809: the words a closed week is NEVER reopened after, because no change to ccrc's code can cure them: each names a
 *  fact outside the code (the calendar, the operator's own switches, the operator's roster) or a setup whose own files changed
 *  under it, which every attempt of the week shares. A week closed on any other word is reopened on a changed key. */
export const CLOSED_FOR_GOOD = Object.freeze({
  'week-ended': 'the week is over: the runner works the current ISO week only',
  'family-recall-off': 'the operator switched recall off for a frozen family: their marker, not code',
  'family-unlisted': 'a frozen family is not listed headless-on: the operator\'s marker, which the runner writes once and never edits',
  'roster-invalid': 'the operator\'s roster cannot be read as one: their file, not code',
  'quiz-sha-mismatch': 'the setup\'s frozen list no longer hashes to its sha: every attempt of the week runs the same setup',
  'input-sha-mismatch': 'the setup\'s inputs no longer hash to their shas: every attempt of the week runs the same setup',
});
/** Why reopenOf keeps a closed week closed, one word each. */
export const STAY_CLOSED = Object.freeze(['no-week', 'not-failed', 'word-incurable', 'attempts-unreadable', 'attempts-spent', 'pilots-unreadable',
  'pilots-spent', 'failed-key-unmeasured', 'key-unmeasured', 'key-unchanged']);
/** Run 4809: the start mode a week or an attempt passes to `arms` (`--start-mode`), when startModeOf says so. */
export const START_FALLBACK = 'fallback';
/** The acts of the once-only setup phase: a non-resumable refusal in one of them latches for its ISO week. */
export const SETUP_ACTS = Object.freeze(['setup', 'source', 'freeze', 'marker', 'headless']);
/** The acts, in order, and the `last.act` words (`none` and `done` are not acts the runner spawns). */
export const ACTS = Object.freeze(['setup', 'source', 'freeze', 'marker', 'headless', 'arms', 'judge', 'report', 'record', 'done']);
export const LAST_ACTS = Object.freeze([...ACTS, 'none']);
export const OUTCOMES = Object.freeze(['ok', 'waiting', 'refused', 'failed']);
/** Run 4398 (the brief's condition 3): the word a done, ok tick of a week whose arms ran under the fallback mode carries, so the
 *  Shadow lanes card, which prints a tick's word, shows that week was not measured under the setup's restricted mode. It is
 *  never a stop: an ok tick with a word mails no one (the server's quizStatusMailOf mails a refused or failed tick). */
export const FALLBACK_WORD = 'settings-fallback';
/** Run 4937: the word of the tick that set a lane aside and moved the week to another lane (an ok tick: the operator has nothing
 *  to do), and the word a set-aside lane stands under among the week's candidates (in a `no-room` detail, never `last.word`). */
export const FORCED_WORD = 'lane-plugins-forced';
export const SET_ASIDE_WORD = 'plugins-forced';
/** Run 4937: how long a lane's plugins record stands before the lane gets one more step 0b (the stand-in for a change to the
 *  lane, which nothing here reads), and the most placements one attempt makes beyond its first directory. */
export const UNFIT_TTL_MS = 7 * 86_400_000;
export const PLACEMENTS_MAX = 3;
/** This file's own words that can stand in `last.word` (beside the driver's refusal words, which pass through, and the record
 *  verb's, an open set: the first token of its last stderr line). */
export const OWN_WORDS = Object.freeze(['no-account-admitted', 'no-room', 'account-disabled', 'week-account-unreadable', 'record-path-missing', 'week-ended', 'marker-sha-mismatch', 'marker-unparseable',
  'headless-on-incomplete', 'headless-on-unreadable', 'headless-on-cross-device', 'history-store-absent', 'record-failed',
  'record-unconfirmed', 'record-sha-mismatch', 'driver-failed', 'spawn-failed', 'no-sha-line', 'internal-error', FALLBACK_WORD, FORCED_WORD]);
/** The words that only ever reach stderr (a tick that prints one writes no `last`, and posts nothing). */
export const STDERR_WORDS = Object.freeze(['in-session', 'in-pane', 'home-unset', 'locked', 'state-unreadable']);
/** The roster's eligible accounts: `exec.kind` one of these, and a telemetry that is neither of the two below (never usage
 *  credits, never a Codex lane). */
export const ELIGIBLE_KINDS = Object.freeze(['upstream', 'generated']);
export const EXCLUDED_TELEMETRY = Object.freeze(['openrouter', 'codex']);
/** The status client's detail bound, and how long a post may take. */
export const STATUS_DETAIL_MAX = 200;
const POST_TIMEOUT_MS = 30_000;
const WEEK_KEY_RE = /^[0-9]{4}-W[0-9]{2}$/;
/** A directory name under `weeks/`: a week's first attempt (its key) or a later one (`<key>.a<n>`, attemptDirOf). */
const ATTEMPT_DIR_RE = /^([0-9]{4}-W[0-9]{2})(?:\.a[2-9])?(?:\.p[2-9])?$/;
/** Run 4937: an attempt's directory name and its placement suffix (placementDirOf). */
const PLACEMENT_DIR_RE = /^([0-9]{4}-W[0-9]{2}(?:\.a[2-9])?)(?:\.p[2-9])?$/;
const HEX64 = /^[0-9a-f]{64}$/;
const DAY_MS = 86_400_000;

const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex');
const plainObject = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 300);

// ── pure ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The ISO week of an instant, UTC, `YYYY-Www` (the same rule as server/src/time/rules.ts#utcIsoWeek: the ISO year is the
 *  year of the week's Thursday). Pure.  @param {number} nowMs */
export function weekKeyOf(nowMs) {
  const d = new Date(nowMs);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const monday = midnight - ((d.getUTCDay() + 6) % 7) * DAY_MS;
  const thursday = new Date(monday + 3 * DAY_MS);
  const year = thursday.getUTCFullYear();
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / DAY_MS / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** The setup is complete when every sha and the headless word stand. Pure. */
export function setupComplete(s) {
  return plainObject(s) && typeof s.setup_sha256 === 'string' && typeof s.sourced_sha256 === 'string' && typeof s.frozen_sha256 === 'string'
    && typeof s.marker_sha256 === 'string' && (s.headless === 'written' || s.headless === 'present');
}

/** The next act, from the state alone: setup, source, freeze, marker, headless once and for all; then the week's arms,
 *  judge, report and record; `done` when the week is confirmed or failed. Pure.
 *  @param {{ setup: any, weeks: Record<string, any> }} state  @param {string} weekKey  @returns {string} */
export function nextActOf(state, weekKey) {
  const s = state.setup;
  if (s === null || s === undefined) return 'setup';
  if (typeof s.sourced_sha256 !== 'string') return 'source';
  if (typeof s.frozen_sha256 !== 'string') return 'freeze';
  if (typeof s.marker_sha256 !== 'string') return 'marker';
  if (s.headless !== 'written' && s.headless !== 'present') return 'headless';
  const w = state.weeks?.[weekKey];
  if (w === undefined || w === null) return 'arms';
  if (w.state === 'confirmed' || w.state === 'failed') return 'done';
  if (typeof w.arms_sha256 !== 'string') return 'arms';
  if (typeof w.judged_sha256 !== 'string') return 'judge';
  if (typeof w.report_sha256 !== 'string') return 'report';
  return 'record';
}

/** Run 4398: the word a done, ok tick of this week carries, FALLBACK_WORD for a week row whose arms ran under fallback, else null.
 *  Pure.  @param {unknown} w  the week's row, or undefined */
export function weekModeWordOf(w) {
  return plainObject(w) && w.settings_mode === 'fallback' ? FALLBACK_WORD : null;
}

/** The last `sha256 <hex>` line of a step's stderr, and its last refusal line (`ccrc history-quiz-single: <word>: <detail>`).
 *  A line of the driver's other shapes (`internal error`, `arms stop <word>`) is neither. Pure.  @param {string} stderr */
export function stepLinesOf(stderr) {
  let sha = null;
  let refusal = null;
  for (const line of String(stderr).split('\n')) {
    const a = /^sha256 ([0-9a-f]{64})$/.exec(line);
    if (a !== null) sha = a[1];
    const r = /^ccrc history-quiz-single: ([a-z][a-z0-9-]*): (.*)$/.exec(line);
    if (r !== null) refusal = { word: r[1], detail: r[2] };
  }
  return { sha, refusal };
}

/** The word of a failed `ccrc quiz-record`: the first token of its last stderr line before `:` (a leading `quiz-record:` and
 *  `refused:` are the verb's own framing and are skipped), else `record-failed`. Pure.  @param {string} stderr */
export function recordWordOf(stderr) {
  const lines = String(stderr).split('\n').map((l) => l.trim()).filter((l) => l !== '');
  if (lines.length === 0) return { word: 'record-failed', detail: 'no output' };
  const last = lines[lines.length - 1];
  const bare = last.replace(/^quiz-record:\s*/, '');
  const framed = /^refused:\s*/.test(bare);
  const rest = bare.replace(/^refused:\s*/, '');
  const m = (framed ? /^([a-z][a-z0-9-]*)(?::|\s|$)/ : /^([a-z][a-z0-9-]*):/).exec(rest);
  return { word: m !== null ? m[1] : 'record-failed', detail: oneLine(last) };
}

/** The verb's success line: `confirmed run <id>, report sha <12 hex>` with ` (the baseline)` when the run became it. Pure. */
export function confirmedLineOf(stdout) {
  let found = null;
  for (const line of String(stdout).split('\n')) {
    const m = /^confirmed run ([0-9]+), report sha ([0-9a-f]{12})( \(the baseline\))?$/.exec(line.trim());
    if (m !== null) found = { runId: Number(m[1]), sha12: m[2], baseline: m[3] !== undefined };
  }
  return found;
}

/** One pilot entry's key (stage B, B0): an entry that carries a `key` field is read by it, a pilot key (all four parts in form,
 *  nothing else) or `unmeasured` in any other form; one that carries none and names a release was written before B0, so it is
 *  `legacy`: it counts toward the cap and matches no key. Any other entry is `unmeasured`. Fix round 2, F1: a key field in any
 *  other form is never `legacy`, reversing fix round 1's reading of a key lacking a part. Run 4809: an entry for an attempt
 *  whose directory holds no pin (`pin: 'absent'`, no key field) ran on no key, since the driver pins before it spawns: it is
 *  `legacy` too. Pure.
 *  @param {Record<string, unknown>} p */
export function pilotEntryKeyOf(p) {
  if (Object.hasOwn(p, 'key')) return pilotKeyValid(p.key) ? { state: 'key', key: p.key } : { state: 'unmeasured' };
  if (p.pin === 'absent') return { state: 'legacy' };
  return typeof p.release === 'string' && p.release !== '' ? { state: 'legacy' } : { state: 'unmeasured' };
}

/** Whether this ISO week's closed row is reopened as its next attempt (run 4809, generalising quiz-pilot-checks ruling 5,
 *  keyed by stage B's B0). `week` is the row, `pilots` the attempts it has run so far, oldest first (each `{release, key}`,
 *  the key it was counted against; pilotEntryKeyOf reads it), `key` the pilot key measured now (`{state: 'value', key}`, or
 *  unmeasured). The attempts run so far are the row's own (its first, and one per closed attempt kept on its `attempts`). Yes
 *  only for a week closed `failed` on a word outside CLOSED_FOR_GOOD, with fewer than ATTEMPTS_MAX attempts run and fewer than
 *  PILOTS_MAX keys counted, every counted key measured or older than keys, a key measured now, and that key none of theirs.
 *  Anything unreadable keeps the week closed: an unmeasured value never re-spends. The attempts are judged before the key now,
 *  so a week that cannot be reopened whatever the key needs no build measured.
 *  Fix round 1, F1 (review 4824): `ranNothing` is true when the closed attempt's directory holds neither the driver's release
 *  pin nor its account record, so the driver refused before it spawned anything (the store unreadable, step 0b's card, the
 *  skill's pin, the pilot files unmeasured). Such an attempt spent nothing and was counted against no key, so it reopens
 *  without a key comparison (`keyless`), and no key is measured for it; ATTEMPTS_MAX still caps it. So does an attempt closed on
 *  `release-moved` (D1, call 3133, amending call 3107): the release moved under it, and the fresh attempt runs every act on the
 *  release installed now, so it may open even on an unchanged key. Pure.
 *  @param {{ week: any, pilots: unknown, key: unknown, ranNothing?: boolean }} o
 *  @returns {{ reopen: true, attempt: number, keyless: boolean } | { reopen: false, why: string }} */
export function reopenOf({ week, pilots, key, ranNothing = false }) {
  const no = (why) => ({ reopen: false, why });
  if (!plainObject(week)) return no('no-week');
  if (week.state !== 'failed') return no('not-failed');
  if (typeof week.word !== 'string' || Object.hasOwn(CLOSED_FOR_GOOD, week.word)) return no('word-incurable');
  const closed = week.attempts === undefined ? [] : week.attempts;
  if (!Array.isArray(closed) || !closed.every((a) => plainObject(a))) return no('attempts-unreadable');
  const run = closed.length + 1;
  if (run >= ATTEMPTS_MAX) return no('attempts-spent');
  if (!Array.isArray(pilots) || pilots.length === 0 || !pilots.every((p) => plainObject(p))) return no('pilots-unreadable');
  if (pilots.length >= PILOTS_MAX) return no('pilots-spent');
  const keys = pilots.map(pilotEntryKeyOf);
  if (keys.some((k) => k.state === 'unmeasured')) return no('failed-key-unmeasured');
  // F1: nothing was spawned, so no key to compare; D1 (call 3133): a moved release is cured by the fresh attempt whatever the key
  if (ranNothing === true || week.word === RELEASE_MOVED) return { reopen: true, attempt: run + 1, keyless: true };
  if (!plainObject(key) || key.state !== 'value' || !pilotKeyValid(key.key)) return no('key-unmeasured');
  if (keys.some((k) => k.state === 'key' && sameKey(k.key, key.key))) return no('key-unchanged');
  return { reopen: true, attempt: run + 1, keyless: false };
}

/** Run 4809: an attempt's directory name under `weeks/`: the week's key for its first attempt, `<key>.a<n>` for a later one.
 *  Pure.  @param {string} weekKey  @param {number} n */
export function attemptDirOf(weekKey, n) {
  if (!WEEK_KEY_RE.test(weekKey) || !Number.isSafeInteger(n) || n < 1 || n > ATTEMPTS_MAX) throw new TypeError(`attemptDirOf: ${weekKey} ${String(n)}`);
  return n === 1 ? weekKey : `${weekKey}.a${n}`;
}
/** The week a directory name under `weeks/` belongs to (its first attempt's or a later one's), or null for any other name. Pure. */
export function weekOfDirName(name) {
  const m = ATTEMPT_DIR_RE.exec(String(name));
  return m === null ? null : m[1];
}

/** The week keys to keep (the newest KEEP_WEEKS of the ones named and the current one) and to drop. A later attempt's directory
 *  name counts as its week's key. Pure.
 *  @param {string[]} keys  @param {string} current */
export function pruneSplitOf(keys, current) {
  const all = [...new Set([...keys.map(weekOfDirName).filter((k) => k !== null), current])].sort().reverse();
  const keep = new Set(all.slice(0, KEEP_WEEKS));
  keep.add(current);
  return { keep: [...keep].sort(), drop: all.filter((k) => !keep.has(k)).sort() };
}

/** Run 4809: the mode a new week or attempt starts its step 0b in. The evidence is the newest kept attempt that started under
 *  the setup's mode (no `start_mode`) and finished its arms (an `arms_sha256`) under a mode its row records: fallback there
 *  means restricted failed on the skill alone and the fallback round passed (run 4398's only route to it), so the new one
 *  starts under START_FALLBACK; anything else, or no such attempt, is null (the setup's mode). An attempt that itself started
 *  under fallback is passed over: it proves nothing about restricted. `attempts` on a row are its closed earlier attempts,
 *  oldest first, and the row's own fields are its current one.
 *  Fix round 1, M1 (review 4824): the evidence is a build's, since another Claude Code build may list the skill under
 *  restricted again. So the new one starts under START_FALLBACK only when `buildOf` (the evidence attempt's build: its row's
 *  `build`, recorded when its arms finished, by default) names the build installed now, `buildNow`; an unmeasured build on
 *  either side starts under the setup's mode. Pure when `buildOf` is.
 *  @param {{ weeks: Record<string, any> }} state  @param {string | null} buildNow
 *  @param {(t: Record<string, any>) => unknown} [buildOf]  @returns {string | null} */
export function startModeOf(state, buildNow, buildOf = (t) => t.build) {
  const t = startEvidenceOf(state);
  if (t === null || t.settings_mode !== START_FALLBACK) return null;
  const build = buildOf(t);
  return typeof build === 'string' && build !== '' && build === buildNow ? START_FALLBACK : null;
}
/** The newest kept attempt that started under the setup's mode and finished its arms under a mode its row records (startModeOf's
 *  evidence), or null when none does. Pure.  @param {{ weeks: Record<string, any> }} state */
export function startEvidenceOf(state) {
  const tries = [];
  for (const key of Object.keys(state.weeks ?? {}).filter((k) => WEEK_KEY_RE.test(k)).sort().reverse()) {
    const w = state.weeks[key];
    if (!plainObject(w)) continue;
    tries.push(w, ...(Array.isArray(w.attempts) ? [...w.attempts].reverse() : []));
  }
  for (const t of tries) {
    if (!plainObject(t) || (t.start_mode !== undefined && t.start_mode !== null)) continue;
    if (typeof t.arms_sha256 !== 'string' || !SETTINGS_MODES.includes(t.settings_mode)) continue;
    return t;
  }
  return null;
}

/** A fresh state, and the shape check of a parsed one. */
export const freshState = () => ({ kind: STATE_KIND, v: 1, setup: null, setup_refused: null, weeks: {}, last: null });
export function stateShapeOk(s) {
  return plainObject(s) && s.kind === STATE_KIND && s.v === 1 && (s.setup === null || plainObject(s.setup)) && plainObject(s.weeks)
    && (s.last === null || plainObject(s.last)) && (s.setup_refused === undefined || s.setup_refused === null || plainObject(s.setup_refused))
    && (s.lanes_unfit === undefined || plainObject(s.lanes_unfit));
}

/** Run 4937: whether this ISO week's closed row re-places on another lane. `reading` is what its directory says (forcedReadingOf):
 *  `sources` (forcedPluginsOf over its failed step 0b results), `account` (theirs), `recorded` (the week's record), `build` (the
 *  results' build line) and `armsPlanned` (true, or null when unreadable, is planned). `record` says whether the lane is set
 *  aside: a forced reading of the week's own lane, measured whole. `replace` also needs no arm planned in the directory and a
 *  placement left. Anything unreadable records nothing and moves nothing. Pure.
 *  @param {{ week: unknown, reading: unknown }} o
 *  @returns {{ record: boolean, replace: true, placement: number } | { record: boolean, replace: false, why: string }} */
export function replaceOf({ week, reading }) {
  const no = (why, record = false) => ({ record, replace: false, why });
  if (!plainObject(week)) return no('no-week');
  if (week.state !== 'failed' || week.word !== PILOT_FAILED) return no('not-pilot-failed');
  if (!plainObject(reading) || !Array.isArray(reading.sources) || typeof reading.account !== 'string' || reading.account === ''
    || typeof reading.build !== 'string' || reading.build === '') return no('reading-unmeasured');
  if (reading.sources.length === 0) return no('not-forced');
  if (reading.account !== reading.recorded) return no('account-mismatch');
  const placements = week.placements === undefined ? [] : week.placements;
  if (!Array.isArray(placements)) return no('placements-unreadable', true);
  if (reading.armsPlanned !== false) return no('arms-planned', true);
  if (placements.length >= PLACEMENTS_MAX) return no('placements-spent', true);
  return { record: true, replace: true, placement: placements.length + 2 };
}
/** Run 4937: whether a lane's plugins record still stands at `nowMs`, given the build measured now for that lane (`{state:
 *  'value', build}`, unmeasured, or null when not measured yet, read as unmeasured): `damaged` (no record time at or before now,
 *  or no build), `lapsed-age` from UNFIT_TTL_MS on, `lapsed-build` on a measured build other than the record's, else `stands`.
 *  Pure.  @param {unknown} rec  @param {number} nowMs  @param {unknown} build */
export function unfitStandsOf(rec, nowMs, build) {
  if (!plainObject(rec) || !Number.isSafeInteger(rec.at_ms) || rec.at_ms > nowMs || typeof rec.build !== 'string' || rec.build === '') return 'damaged';
  if (nowMs - rec.at_ms >= UNFIT_TTL_MS) return 'lapsed-age';
  if (plainObject(build) && build.state === 'value' && typeof build.build === 'string' && build.build !== rec.build) return 'lapsed-build';
  return 'stands';
}
/** Run 4937 fix round 1, F3 (the coordinator's ruling on review 4948): whether a closed placement's pilot counts toward the row's
 *  `pilots`. A placement re-runs the same pilot on another lane, so it stays uncounted only when its pinned key and the replaced
 *  directory's key are both whole pilot keys and the same key; a key that moved, or one that cannot be read, counts, which fails
 *  closed toward the key cap. Pure.  @param {unknown} replacedKey  @param {unknown} placementKey */
export function placementCountsOf(replacedKey, placementKey) {
  return !(pilotKeyValid(replacedKey) && pilotKeyValid(placementKey) && sameKey(replacedKey, placementKey));
}
/** Run 4937 fix round 1, F4: the re-placing tick's detail, within the status post's STATUS_DETAIL_MAX. The fixed words stand
 *  whole; the lane id and the plugin part are cut, each with a visible `...`, when they would push it past the bound. Pure.
 *  @param {string} lane  @param {string[]} sources  at least one */
export function forcedNoticeOf(lane, sources) {
  const cut = (s, n) => (s.length <= n ? s : `${s.slice(0, Math.max(0, n - 3))}...`);
  const plugin = sources.length === 1 ? sources[0] : `${sources[0]} and ${sources.length - 1} more`;
  const text = (l, p) => `${l} keeps ${p} on though the quiz switches it off (a lane setting outranks it): lane set aside, week moved to another lane; nothing to do`;
  const room = STATUS_DETAIL_MAX - text('', '').length;
  const l = cut(lane, Math.min(lane.length, Math.max(12, room - Math.min(plugin.length, room - 12))));
  return text(l, cut(plugin, room - l.length));
}
/** Run 4937: placement `n` (2 to PLACEMENTS_MAX + 1) of the attempt whose directory, or one of whose placements, is named `name`:
 *  the attempt's name and `.p<n>`. Pure.  @param {string} name  @param {number} n */
export function placementDirOf(name, n) {
  const m = PLACEMENT_DIR_RE.exec(String(name));
  if (m === null || !Number.isSafeInteger(n) || n < 2 || n > PLACEMENTS_MAX + 1) throw new TypeError(`placementDirOf: ${name} ${String(n)}`);
  return `${m[1]}.p${n}`;
}

// ── the state, the lock and the directories (L3) ─────────────────────────────────────────────────────────────────────
/** The one reader of the state file and its shape check: {state}, {absent}, {unreadable: code} or {malformed: why}. */
function readState(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) {
    return e?.code === 'ENOENT' ? { absent: true } : { unreadable: String(e?.code ?? 'EUNKNOWN') };
  }
  let v;
  try { v = JSON.parse(text); } catch { return { malformed: 'not JSON' }; }
  if (!stateShapeOk(v)) return { malformed: `not a ${STATE_KIND} v1 file` };
  return { state: v };
}
function loadState(file) {
  const r = readState(file);
  if (r.absent === true) return { state: freshState() };
  if (r.unreadable !== undefined) return { unreadable: `cannot read ${STATE_FILE}: ${r.unreadable}` };
  if (r.malformed !== undefined) return { unreadable: `${STATE_FILE} is ${r.malformed}` };
  return { state: r.state };
}
/** The one line `--state-verdict` prints: ok, absent, `unreadable <code>` or `malformed <why>`. */
export function stateVerdictOf(file) {
  const r = readState(file);
  if (r.absent === true) return 'absent';
  if (r.unreadable !== undefined) return `unreadable ${r.unreadable}`;
  if (r.malformed !== undefined) return `malformed ${r.malformed}`;
  return 'ok';
}
/** Whole, by write-to-temp-then-rename. */
function saveState(file, state) {
  const tmp = `${file}.tmp.${process.pid}`;
  const fd = openSync(tmp, 'w', 0o600);
  try { writeFileSync(fd, `${JSON.stringify(state, null, 2)}\n`); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, file);
}
function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}
/** An exclusive lock holding the pid; a lock whose pid is dead is stale and taken over. null when a live run holds it. */
function takeLock(file, isAlive) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(file, 'wx', 0o600);
      try { writeFileSync(fd, `${process.pid}\n`); } finally { closeSync(fd); }
      return { release() { try { if (Number(readFileSync(file, 'utf8').trim()) === process.pid) unlinkSync(file); } catch { /* already gone */ } } };
    } catch (e) {
      if (e?.code !== 'EEXIST') throw e;
      let pid = NaN;
      try { pid = Number(readFileSync(file, 'utf8').trim()); } catch { /* vanished: retry */ }
      if (Number.isInteger(pid) && pid > 0 && isAlive(pid)) return null;
      try { unlinkSync(file); } catch { /* raced: the retry judges what is there */ }   // a dead pid, or no pid: stale
    }
  }
  return null;
}
const lstatOrNull = (p) => { try { return lstatSync(p); } catch (e) { if (e?.code === 'ENOENT') return null; throw e; } };

// ── the children (L3) ────────────────────────────────────────────────────────────────────────────────────────────────
/** One child to its end: its exit code, stdout bytes and stderr text. The environment is by name (HOME, LANG, PATH), so no
 *  child carries CLAUDECODE or TMUX_PANE. Its stderr is relayed, so the journal reads what the driver said. */
function runChild(ctx, file, args, { input = null, timeoutMs = 0 } = {}) {
  const env = {};
  for (const k of ['HOME', 'LANG', 'PATH']) if (ctx.env[k] !== undefined) env[k] = ctx.env[k];
  return new Promise((resolve) => {
    let child;
    try { child = spawn(file, args, { env, stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); } catch (e) { resolve({ error: String(e?.message ?? e) }); return; }
    ctx.child = child;
    if (input !== null) { child.stdin.on('error', () => {}); child.stdin.end(input); }
    const timer = timeoutMs > 0 ? setTimeout(() => child.kill('SIGKILL'), timeoutMs) : null;
    const out = [];
    let err = '';
    child.stdout.on('data', (b) => out.push(b));
    child.stderr.on('data', (b) => { err += b.toString('utf8'); ctx.err(b.toString('utf8')); });
    child.on('error', (e) => { clearTimeout(timer); ctx.child = null; resolve({ error: String(e?.message ?? e) }); });
    child.on('close', (code, signal) => { clearTimeout(timer); ctx.child = null; resolve({ code, signal, stdout: Buffer.concat(out), stderr: err }); });
  });
}

/** The class of a stop: a word a resume cures is `waiting`, any other is `refused`. */
const stopOf = (word, detail) => ({ stop: { outcome: RESUMABLE_WORDS.includes(word) ? 'waiting' : 'refused', word, detail: oneLine(detail), driver: true } });
const failedStop = (word, detail) => ({ stop: { outcome: 'failed', word, detail: oneLine(detail), driver: false } });

/** One driver step: `node --no-warnings <driver> <sub> <flags>`. Resolves {sha, stdout} or {stop}. */
async function driverStep(ctx, sub, flags, { wantSha = true } = {}) {
  const r = await runChild(ctx, ctx.node, ['--no-warnings', ctx.driver, sub, ...flags]);
  if (r.error !== undefined) return failedStop('spawn-failed', `${sub}: ${r.error}`);
  const lines = stepLinesOf(r.stderr);
  if (r.code === 0) {
    if (wantSha && lines.sha === null) return failedStop('no-sha-line', `${sub} exited 0 with no sha256 line`);
    return { sha: lines.sha, stdout: r.stdout };
  }
  if (r.code === 2 && lines.refusal !== null) return stopOf(lines.refusal.word, lines.refusal.detail);
  const last = String(r.stderr).split('\n').map((l) => l.trim()).filter((l) => l !== '').pop() ?? '';
  return failedStop('driver-failed', `${sub} ${r.signal !== null && r.signal !== undefined ? `killed by ${r.signal}` : `exited ${r.code}`}: ${last}`);
}

// ── the acts (L4) ────────────────────────────────────────────────────────────────────────────────────────────────────
const flagsOf = (o) => Object.entries(o).flatMap(([k, v]) => (v === true ? [`--${k}`] : [`--${k}`, String(v)]));

/** The roster's eligible account ids, in roster order: not hidden, `exec.kind` upstream or generated, telemetry neither
 *  openrouter nor codex. Pure.  @param {unknown[]} accounts */
export function eligibleAccountsOf(accounts, disabled = () => false) {
  return accounts.filter((a) => plainObject(a) && typeof a.id === 'string' && a.id !== '' && a.hidden !== true && plainObject(a.exec)
    && ELIGIBLE_KINDS.includes(a.exec.kind) && !EXCLUDED_TELEMETRY.includes(a.telemetry) && !disabled(a.id)).map((a) => a.id);
}
/** The operator's per-account lane kill switch, read as ccd's `_lane_enabled` reads it: `$HOME/.cc-sessions/<id>-disabled` is a
 *  regular file (`-f`, which follows a link). An id that is not a plain name is read as disabled (never a path out of the registry). */
function laneDisabled(home, id) {
  if (!/^[A-Za-z0-9._-]+$/.test(id) || id.startsWith('.')) return true;
  try { return statSync(path.join(home, '.cc-sessions', `${id}-disabled`)).isFile(); } catch { return false; }
}
/** The candidates with room, the lowest `seven` first, ties in roster order. Pure.
 *  @param {Array<{ id: string, room: boolean, seven?: number }>} readings  in roster order */
export function roomOrderOf(readings) {
  return readings.map((r, i) => ({ ...r, i })).filter((r) => r.room).sort((x, y) => (x.seven - y.seven) || (x.i - y.i)).map((r) => r.id);
}
/** The account this ISO week's spend acts run on (run 3538, the coordinator's ruling 2 of 2026-11-23); the runner only acts
 *  on the answer. `recorded` is the week's own record (history-quiz-single.mjs's weekAccountOf over the week's folder) with
 *  that account's room and lane kill switch, or null when the week has spawned nothing. A week that has spawned anything
 *  stays on its account, and waits while that account is switched off or has no room. A week that has spawned nothing keeps
 *  `previous` (last week's account, else the setup's) when it is a candidate with room; otherwise it takes the candidate with
 *  the lowest weekly figure among those with room, ties in roster order (roomOrderOf). `candidates` are exactly setup's (the
 *  eligible accounts not switched off, in roster order), each with roomOf's reading. With none with room it waits `no-room`,
 *  the detail naming each candidate's word by position, as setup's does.
 *  `refused` (fix round 1, F1) maps each candidate that `arms`'s admission refused this tick to that refusal's detail, as
 *  setup falls through on `account-refused`: an unspawned week's next answer skips them, in the same order, and when every
 *  candidate with room was refused it waits `no-room`, each refused one named `account-refused <detail>` in its position. A
 *  recorded week ignores it (a refusal of its own account closes it on its word). Pure.
 *  @param {{ recorded: null | { id: string, disabled: boolean, room: boolean, word?: string, detail?: string },
 *    previous: string, candidates: Array<{ id: string, room: boolean, seven?: number, word?: string }>,
 *    refused?: Record<string, string> }} o
 *  @returns {{ account: string, why: 'recorded' | 'previous' | 'lowest' } | { wait: 'no-room' | 'account-disabled', detail: string }} */
export function weekAccountChoiceOf({ recorded, previous, candidates, refused = {} }) {
  if (recorded !== null) {
    if (recorded.disabled) return { wait: 'account-disabled', detail: 'the week\'s account is switched off by the operator\'s lane kill switch' };
    if (!recorded.room) return { wait: 'no-room', detail: `the week's account: ${recorded.word} ${recorded.detail}` };
    return { account: recorded.id, why: 'recorded' };
  }
  const wasRefused = (id) => Object.hasOwn(refused, id);
  if (candidates.some((c) => c.id === previous && c.room && !wasRefused(c.id))) return { account: previous, why: 'previous' };
  const order = roomOrderOf(candidates).filter((id) => !wasRefused(id));
  if (order.length > 0) return { account: order[0], why: 'lowest' };
  if (candidates.length === 0) return { wait: 'no-room', detail: 'the roster names no eligible account' };
  return { wait: 'no-room', detail: candidates.map((c, i) => `${i + 1}: ${wasRefused(c.id) ? `account-refused ${refused[c.id]}` : c.word}`).join(', ') };
}
function candidatesOf(home) {
  let roster;
  try { roster = JSON.parse(readFileSync(path.join(home, '.ccrc', 'accounts.json'), 'utf8')); } catch (e) {
    return { error: `the roster is unreadable (${e?.code ?? 'not JSON'})` };
  }
  if (!plainObject(roster) || !Array.isArray(roster.accounts)) return { error: 'the roster has no accounts list' };
  return { ids: eligibleAccountsOf(roster.accounts, (id) => laneDisabled(home, id)) };
}
/** The driver's own reading of an account's room: its limits row, decided by decideLimits at the driver's defaults. */
function roomOf(ctx, id) {
  const nowMs = ctx.now();
  let read;
  try { read = readLimitsRow(ctx.home, id, Math.floor(nowMs / 1000)); } catch { return { room: false, word: 'limits-stale', detail: 'unusable account id' }; }
  const stop = decideLimits(read, { nowMs, thresholdPct: LIMITS_DEFAULTS.threshold_pct, maxAgeMs: LIMITS_DEFAULTS.max_age_ms });
  return stop === null ? { room: true, seven: read.row.seven } : { room: false, word: stop.word, detail: stop.detail };
}
const noRoomStop = (detail) => ({ stop: { outcome: 'waiting', word: 'no-room', detail: oneLine(detail), driver: false } });
function freshSetupOut(root) {
  for (let n = 1; ; n += 1) {
    const out = path.join(root, `setup.${n}`);
    if (lstatOrNull(out) === null) return out;
  }
}

async function actSetup(ctx) {
  const c = candidatesOf(ctx.home);
  if (c.error !== undefined) return stopOf('no-account-admitted', c.error);
  if (c.ids.length === 0) return stopOf('no-account-admitted', 'the roster names no eligible account');
  // chosen once, from the placement reading: the lowest `seven` among those with room first, the next on account-refused
  const readings = c.ids.map((id) => ({ id, ...roomOf(ctx, id) }));
  const order = roomOrderOf(readings);
  if (order.length === 0) return noRoomStop(readings.map((r, i) => `${i + 1}: ${r.word}`).join(', '));
  let lastDetail = '';
  for (const id of order) {
    const out = freshSetupOut(ctx.root);
    const r = await driverStep(ctx, 'setup', flagsOf({ out, account: id, budget: BUDGET, 'settings-mode': SETTINGS_MODE,
      'writer-model': WRITER_MODEL, 'judge-model': JUDGE_MODEL, 'arm-model': ARM_MODEL }));
    if (r.stop !== undefined && r.stop.word === 'account-refused') { lastDetail = r.stop.detail; continue; }
    if (r.stop !== undefined) return r;
    ctx.state.setup = { out, account: id, setup_sha256: r.sha, sourced_sha256: null, frozen_sha256: null, marker_sha256: null, headless: null };
    return { ok: true };
  }
  return stopOf('no-account-admitted', `every candidate with room was refused (${lastDetail})`);
}
const setupFile = (s) => path.join(s.out, SETUP_FILE);
async function actSource(ctx) {
  const s = ctx.state.setup;
  const r = await driverStep(ctx, 'source', flagsOf({ out: s.out, setup: setupFile(s), 'setup-sha256': s.setup_sha256 }));
  if (r.stop !== undefined) return r;
  s.sourced_sha256 = r.sha;
  return { ok: true };
}
async function actFreeze(ctx) {
  const s = ctx.state.setup;
  const r = await driverStep(ctx, 'freeze', flagsOf({ out: s.out, setup: setupFile(s), 'setup-sha256': s.setup_sha256,
    sourced: path.join(s.out, 'quiz', 'sourced.json'), 'sourced-sha256': s.sourced_sha256 }));
  if (r.stop !== undefined) return r;
  s.frozen_sha256 = r.sha;
  return { ok: true };
}
/** `marker`: its text on stdout and its sha on stderr; the stdout bytes must hash to the printed sha. */
async function markerOf(ctx) {
  const s = ctx.state.setup;
  const r = await driverStep(ctx, 'marker', flagsOf({ frozen: path.join(s.out, 'quiz', 'frozen.json'), 'frozen-sha256': s.frozen_sha256 }));
  if (r.stop !== undefined) return r;
  if (sha256Of(r.stdout) !== r.sha) return stopOf('marker-sha-mismatch', `the marker text hashes to ${sha256Of(r.stdout)}, the driver printed ${r.sha}`);
  return { text: r.stdout, sha: r.sha };
}
async function actMarker(ctx) {
  const m = await markerOf(ctx);
  if (m.stop !== undefined) return m;
  ctx.state.setup.marker_sha256 = m.sha;
  return { ok: true };
}
/** The marker's text on disk, or the refusal that says why it cannot be judged: a link, a non-regular file, a read past the
 *  grammar's bound or text the history lib's parser refuses is `headless-on-unreadable`. */
function readHeadlessOn(target, st) {
  if (!st.isFile() || st.isSymbolicLink()) return { stop: stopOf('headless-on-unreadable', 'headless-on is not a regular file; it is left as it is').stop };
  let text;
  try {
    const fd = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const buf = Buffer.alloc(HEADLESS_LIST_MAX_BYTES + 1);
      let n = 0;
      for (;;) { const k = readSync(fd, buf, n, buf.length - n, null); if (k === 0) break; n += k; if (n > HEADLESS_LIST_MAX_BYTES) break; }
      if (n > HEADLESS_LIST_MAX_BYTES) return { stop: stopOf('headless-on-unreadable', 'headless-on is over the grammar\'s size bound; it is left as it is').stop };
      text = buf.subarray(0, n).toString('utf8');
    } finally { closeSync(fd); }
  } catch { return { stop: stopOf('headless-on-unreadable', 'headless-on cannot be read as a regular file; it is left as it is').stop }; }
  const parsed = parseHeadlessList(text);
  if (parsed.ok !== true) return { stop: stopOf('headless-on-unreadable', 'headless-on does not parse as a headless list; it is left as it is').stop };
  return { parsed };
}
/** An existing marker is kept when it names this store and lists every frozen family (extra pairs are fine); else refused. */
function judgeHeadlessOn(existing, expected) {
  if (existing.storeId !== expected.storeId) return { stop: stopOf('headless-on-incomplete', 'headless-on names another store; it is left as it is').stop };
  const has = (p) => existing.pairs.some((q) => q.ccrcId === p.ccrcId && q.generation === p.generation);
  if (!expected.pairs.every(has)) return { stop: stopOf('headless-on-incomplete', 'headless-on does not list every frozen family; it is left as it is').stop };
  return { ok: true };
}
/** The headless marker, written ONCE and ATOMICALLY: the bytes into a temp file under the quiz root (0600), a hard link to
 *  the target (it fails if the target exists, so it never clobbers), the temp removed. EEXIST is a racer: judge its file as
 *  any existing one. EXDEV is `headless-on-cross-device`. The write is journalled once, in `journal.log`. */
async function actHeadless(ctx) {
  const s = ctx.state.setup;
  const m = await markerOf(ctx);
  if (m.stop !== undefined) return m;
  if (m.sha !== s.marker_sha256) return stopOf('marker-sha-mismatch', `the marker now hashes to ${m.sha}, the setup recorded ${s.marker_sha256}`);
  const expected = parseHeadlessList(m.text.toString('utf8'));
  if (expected.ok !== true) return stopOf('marker-unparseable', 'the marker the driver printed does not parse as a headless list');
  const dir = path.join(ctx.home, '.ccrc', 'history');
  const dst = lstatOrNull(dir);
  if (dst === null || !dst.isDirectory()) return stopOf('history-store-absent', `${dir} is not a directory; the runner never makes it`);
  const target = path.join(dir, 'headless-on');
  const tmp = path.join(ctx.root, `headless-on.tmp.${process.pid}`);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const st = lstatOrNull(target);
    if (st === null) {
      try { unlinkSync(tmp); } catch { /* none left by a crashed run */ }
      const fd = openSync(tmp, 'wx', 0o600);
      try { writeFileSync(fd, m.text); fsyncSync(fd); } finally { closeSync(fd); }   // the bytes are on disk before the link names them
      journalHeadless(ctx, expected, 'writing');   // the intent first: a crash after the link leaves a journalled marker, never an unjournalled one
      try {
        if (ctx.beforeHeadlessWrite !== undefined) ctx.beforeHeadlessWrite();   // a test's seam: the window between the probe and the link
        ctx.link(tmp, target);
      } catch (e) {
        journalNote(ctx, `headless-on not written (${e?.code ?? 'error'})`);
        if (e?.code === 'EEXIST') continue;   // a racer wrote it: judge what is there
        if (e?.code === 'EXDEV') return stopOf('headless-on-cross-device', 'the quiz root and the history store are on different devices; nothing was written');
        throw e;
      } finally {
        try { unlinkSync(tmp); } catch { /* gone */ }
      }
      s.headless = 'written';
      return { ok: true };
    }
    const read = readHeadlessOn(target, st);
    if (read.stop !== undefined) return { stop: read.stop };
    const verdict = judgeHeadlessOn(read.parsed, expected);
    if (verdict.stop !== undefined) return { stop: verdict.stop };
    s.headless = 'present';
    return { ok: true };
  }
  return stopOf('headless-on-unreadable', 'headless-on kept changing under the runner; it is left as it is');
}
/** One line: the ISO time, `headless-on written`, the store id and the frozen families' ccrc ids and generations. No history content. */
function journalHeadless(ctx, expected, word) {
  const fams = expected.pairs.map((p) => `${p.ccrcId}/${p.generation === '' ? '-' : p.generation}`).join(' ');
  journalNote(ctx, `headless-on ${word} store ${expected.storeId} families ${fams}`);
}
function journalNote(ctx, text) {
  try {
    appendFileSync(path.join(ctx.root, 'journal.log'), `${new Date(ctx.now()).toISOString()} ${text}\n`, { mode: 0o600 });
  } catch (e) { ctx.err(`${PREFIX}: journal: ${e?.code ?? e}\n`); }
}

const weekPaths = (ctx, w) => {
  const s = ctx.state.setup;
  return { out: w.out, setup: setupFile(s), frozen: path.join(s.out, 'quiz', 'frozen.json'), summary: path.join(w.out, SUMMARY_FILE),
    judged: path.join(w.out, JUDGED_FILE), report: path.join(w.out, REPORT_FILE) };
};
const baseFlags = (ctx, p) => ({ out: p.out, setup: p.setup, 'setup-sha256': ctx.state.setup.setup_sha256, frozen: p.frozen, 'frozen-sha256': ctx.state.setup.frozen_sha256 });

/** The inputs of the week's account for its spend acts (ruling 2), gathered once per act for weekAccountChoiceOf: the week's
 *  own record, then, for a week that has spawned nothing, setup's candidates with roomOf's reading and the previous account. A
 *  record it cannot read is refused `week-account-unreadable` and spends nothing (the week stays running). Resolves the
 *  choice's input or {stop}. */
async function weekAccountInputsOf(ctx, w) {
  const s = ctx.state.setup;
  const rec = weekAccountOf(w.out, s.setup_sha256, s.account);
  if (rec.state === 'unreadable') return { stop: { outcome: 'refused', word: 'week-account-unreadable', detail: oneLine(rec.detail), driver: false } };
  const reading = (id) => ({ id, ...roomOf(ctx, id) });
  const recorded = rec.state === 'recorded' ? { ...reading(rec.account), disabled: laneDisabled(ctx.home, rec.account) } : null;
  let candidates = [];
  if (recorded === null) {
    const c = candidatesOf(ctx.home);
    if (c.error !== undefined) return { stop: { outcome: 'refused', word: 'no-account-admitted', detail: c.error, driver: false } };
    // run 4937: a set-aside lane stays in the list without room, so the choice, its order and the no-room detail are unchanged
    for (const id of c.ids) candidates.push(await laneSetAside(ctx, id) ? { id, room: false, word: SET_ASIDE_WORD } : reading(id));
  }
  return { recorded, previous: previousAccountOf(ctx), candidates };
}
/** Run 4937: whether a lane's plugins record stands now (unfitStandsOf). The build is measured only for a lane whose record is
 *  young and whole, at most once a tick per lane (ctx.measureBuild); a record that lapsed or is damaged is dropped from the
 *  state, said in the journal, and the lane is admitted. */
async function laneSetAside(ctx, id) {
  const all = ctx.state.lanes_unfit;
  if (!plainObject(all) || !Object.hasOwn(all, id)) return false;
  let v = unfitStandsOf(all[id], ctx.now(), null);
  if (v === 'stands') {
    if (!Object.hasOwn(ctx.builds, id)) ctx.builds[id] = await ctx.measureBuild(ctx, id, all[id].out);
    v = unfitStandsOf(all[id], ctx.now(), ctx.builds[id]);
  }
  if (v === 'stands') return true;
  delete all[id];
  journalNote(ctx, `lane ${id} is admitted again: its plugins record lapsed (${v === 'lapsed-build' ? 'build' : v === 'lapsed-age' ? 'age' : 'damaged'})`);
  return false;
}
/** Run 4937: the real build measure for a set-aside lane, its launcher's `--version` line (measureClaudeVersion spends nothing),
 *  run beside the record's own directory (its poisoned `gh` goes there); unmeasured when that directory is gone or anything fails. */
export async function laneBuild(ctx, id, out) {
  const no = (why) => ({ state: 'unmeasured', why });
  const st = typeof out === 'string' && path.isAbsolute(out) ? lstatOrNull(out) : null;
  if (st === null || !st.isDirectory() || st.isSymbolicLink()) return no('the record\'s directory is gone');
  try {
    const { json, roster } = readRoster(ctx.home);
    const v = await measureClaudeVersion(admitAccount(json, roster, id, ctx.home), out, ctx.env.LANG);
    return v.state === 'value' ? { state: 'value', build: v.version } : no(`version failed (code ${v.code}, signal ${v.signal})`);
  } catch (e) { return no(`${e?.word ?? e?.code ?? 'error'}`); }
}
/** The account the newest earlier week ran on, by its own record; the setup's when no earlier week recorded one. */
function previousAccountOf(ctx) {
  const s = ctx.state.setup;
  for (const key of Object.keys(ctx.state.weeks).filter((k) => WEEK_KEY_RE.test(k) && k < ctx.weekKey).sort().reverse()) {
    const w = ctx.state.weeks[key];
    if (!plainObject(w) || typeof w.out !== 'string') continue;
    const r = weekAccountOf(w.out, s.setup_sha256, s.account);
    if (r.state === 'recorded') return r.account;
  }
  return s.account;
}
/** The status's account (ruling 5): this week's, when its folder records one; else the setup's. */
function statusAccountOf(ctx) {
  const s = ctx.state?.setup;
  if (!plainObject(s)) return null;
  const w = ctx.state.weeks?.[ctx.weekKey];
  if (plainObject(w) && typeof w.out === 'string' && typeof s.setup_sha256 === 'string') {
    const r = weekAccountOf(w.out, s.setup_sha256, s.account);
    if (r.state === 'recorded') return r.account;
  }
  return s.account ?? null;
}

/** A week's or an attempt's fields as it starts: its directory, nothing run, and its start mode (run 4809: startModeNow's
 *  answer, recorded only when it is fallback, so a row with none started under the setup's mode). */
function freshAttemptOf(out, mode) {
  return { out, state: 'running', arms_sha256: null, judged_sha256: null, report_sha256: null, run_id: null, baseline: false, word: null,
    ...(mode === null ? {} : { start_mode: mode }) };
}
/** Fix round 1, M1: an attempt's Claude Code build, for startModeOf: its row's `build`, or, for a row from before the field (the
 *  2026-W49 row), the key its directory's release pin names; null when neither reads. */
function attemptBuildOf(t) {
  if (typeof t.build === 'string' && t.build !== '') return t.build;
  if (typeof t.out !== 'string') return null;
  const b = pinnedPilotOf(t.out).key?.claude_code;
  return typeof b === 'string' ? b : null;
}
/** Fix round 1, M1: the start mode a new week or attempt takes now. The build installed now is measured only when the evidence
 *  says fallback: `known` is a build this tick already measured (a reopen's key); otherwise ctx.measureKey measures it through
 *  the evidence attempt's own account. Evidence for another build, or a build unmeasured, starts under the setup's mode, said
 *  in the journal. */
async function startModeNow(ctx, state, known) {
  const t = startEvidenceOf(state);
  if (t === null || t.settings_mode !== START_FALLBACK) return null;
  let now = known;
  if (typeof now !== 'string') {
    const k = await ctx.measureKey(ctx, t);
    now = plainObject(k) && k.state === 'value' && pilotKeyValid(k.key) ? k.key.claude_code : null;
  }
  const mode = startModeOf(state, now, attemptBuildOf);
  if (mode === null) {
    journalNote(ctx, `step 0b starts under the setup's mode: the fallback start's evidence ran on build ${oneLine(String(attemptBuildOf(t)))}, `
      + `this node runs ${now === null ? 'an unmeasured build' : oneLine(now)}`);
  }
  return mode;
}

/** arms, judge and report on the week's directory. A word a resume cures leaves the week running; any other word closes it. */
async function actWeek(ctx, act) {
  let w = ctx.state.weeks[ctx.weekKey];
  if (w === undefined) {
    mkdirSync(path.join(ctx.root, 'weeks'), { recursive: true, mode: 0o700 });
    w = freshAttemptOf(path.join(ctx.root, 'weeks', attemptDirOf(ctx.weekKey, 1)), await startModeNow(ctx, ctx.state, null));
    ctx.state.weeks[ctx.weekKey] = w;
    ctx.save(null);   // the row stands before the driver runs, so a crash mid-arms resumes this directory
  }
  const spend = act === 'arms' || act === 'judge';   // the spend steps run on the week's account (report and record spend nothing)
  const inputs = spend ? await weekAccountInputsOf(ctx, w) : null;
  if (inputs?.stop !== undefined) return inputs;
  const refused = {};   // fix round 1, F1: this act's admission refusals, which the choice walks past as setup does
  const choose = () => (spend ? weekAccountChoiceOf({ ...inputs, refused }) : { account: null, why: null });
  const waitOf = (d) => ({ stop: { outcome: 'waiting', word: d.wait, detail: oneLine(d.detail), driver: false } });
  let d = choose();
  if (d.wait !== undefined) return waitOf(d);
  const p = weekPaths(ctx, w);
  const arms = { 'arms-summary': p.summary, 'arms-summary-sha256': w.arms_sha256 };
  // run 4809: the row's start mode rides every arms act of its attempt, a resume's included (the driver reads it only while no
  // restricted step 0b result stands in the directory)
  const start = w.start_mode === START_FALLBACK ? { 'start-mode': START_FALLBACK } : {};
  let r;
  for (;;) {
    // fix round 2 (review 3549 F2): a stop ends the walk before its next spawn; the week stays running, resumable
    if (ctx.stopping) {
      return { stop: { outcome: 'waiting', word: 'interrupted', detail: 'a stop signal arrived during the week\'s account walk', driver: false } };
    }
    const account = d.account;
    const flags = act === 'arms' ? { ...baseFlags(ctx, p), account, ...start }
      : act === 'judge' ? { ...baseFlags(ctx, p), ...arms, account }
        : { ...baseFlags(ctx, p), ...arms, judged: p.judged, 'judged-sha256': w.judged_sha256 };
    r = await driverStep(ctx, act, flagsOf(flags));
    // An unspawned week's account refused at admission, before the driver wrote any record: the next candidate is tried, in
    // the choice's order. Only an admitted account becomes the week's record (history-quiz-single.mjs writes it after
    // admission, before any spawn), so a week whose folder records one never falls through. The walk covers judge too, but
    // a judge never meets an unrecorded week today: its arms recorded the account, or ran on an older build that left the pin.
    if (!spend || d.why === 'recorded' || r.stop?.word !== 'account-refused'
      || weekAccountOf(w.out, ctx.state.setup.setup_sha256, ctx.state.setup.account).state !== 'none') break;
    refused[account] = r.stop.detail;
    d = choose();
    if (d.wait !== undefined) return waitOf(d);
  }
  if (r.stop !== undefined) {
    if (r.stop.driver && r.stop.outcome === 'refused') {
      // the week's first attempt is counted when it closes, on any word, from the driver's pin in its directory; a later attempt
      // was counted before its spawn (F1)
      if (!Object.hasOwn(w, 'pilots')) w.pilots = [{ ...pinnedPilotOf(w.out), at_ms: ctx.now() }];
      else if (Array.isArray(w.placements) && w.placements.length > 0 && Array.isArray(w.pilots)) {
        // run 4937 fix round 1, F3: a placement closing on a key other than the directory it replaced counts toward the cap
        const pin = pinnedPilotOf(w.out);
        if (placementCountsOf(w.placements.at(-1)?.key, pin.key)) w.pilots = [...w.pilots, { ...pin, at_ms: ctx.now(), out: w.out }];
      }
      w.state = 'failed';
      w.word = r.stop.word;
    }
    return r;
  }
  w[act === 'arms' ? 'arms_sha256' : act === 'judge' ? 'judged_sha256' : 'report_sha256'] = r.sha;
  if (act === 'arms') {
    w.settings_mode = summaryModeOf(p.summary, r.sha);   // run 4398: the mode the week's arms ran under
    // fix round 1, M1: and the build they ran on, as the pin's key names it (the driver re-keys it on a re-probe, M2): the
    // fallback start's evidence holds for that build only
    const build = pinnedPilotOf(w.out).key?.claude_code;
    w.build = typeof build === 'string' ? build : null;
  }
  return { ok: true };
}

/** Run 4398: the settings mode the arms summary records, read from the file whose bytes hash to the sha the driver printed for
 *  it, of the driver's summary kind and naming a SETTINGS_MODES word; null for anything else, so an unread mode adds no word. */
function summaryModeOf(file, sha) {
  let bytes = null;
  try { bytes = readFileSync(file); } catch { return null; }
  if (sha256Of(bytes) !== sha) return null;
  let v = null;
  try { v = JSON.parse(bytes.toString('utf8')); } catch { return null; }
  return plainObject(v) && v.kind === SUMMARY_KIND && SETTINGS_MODES.includes(v.settings_mode) ? v.settings_mode : null;
}

/** `ccrc quiz-record --report <file> --sha <sha> --confirm`: confirmed, or the week stays running and the record is retried. */
async function actRecord(ctx) {
  const w = ctx.state.weeks[ctx.weekKey];
  const r = await runChild(ctx, ctx.verb, ['quiz-record', '--report', path.join(w.out, REPORT_FILE), '--sha', w.report_sha256, '--confirm']);
  if (r.error !== undefined) return failedStop('spawn-failed', `quiz-record: ${r.error}`);
  if (r.code !== 0) {
    const f = recordWordOf(r.stderr);
    return { stop: { outcome: 'refused', word: f.word, detail: f.detail, driver: false } };
  }
  const c = confirmedLineOf(r.stdout.toString('utf8'));
  if (c === null) return { stop: { outcome: 'refused', word: 'record-unconfirmed', detail: 'quiz-record exited 0 without a "confirmed run" line', driver: false } };
  if (c.sha12 !== w.report_sha256.slice(0, 12)) {
    return { stop: { outcome: 'refused', word: 'record-sha-mismatch', detail: `the verb confirmed report sha ${c.sha12}, not ${w.report_sha256.slice(0, 12)}`, driver: false } };
  }
  w.state = 'confirmed';
  w.run_id = c.runId;
  w.baseline = c.baseline;
  return { ok: true };
}

/** The attempt as the driver pinned it in its directory (its own record of the release and the pilot key the attempt's
 *  arms, and its pilot, ran on; B0): `{release, key}`, the key null when the pin's is no pilot key; `{release}` alone for a
 *  pin written before B0, which names no key (a legacy pilot); `{release: null, pin: 'absent'}` when the directory holds no
 *  pin (run 4809: the driver refused before it pinned, so the attempt ran on no key); `{release: null, key: null}` when the
 *  pin cannot be read or is not the driver's. */
function pinnedPilotOf(out) {
  let text = null;
  try { text = readFileSync(path.join(out, RELEASE_PIN_FILE), 'utf8'); } catch (e) {
    if (e?.code === 'ENOENT') return { release: null, pin: 'absent' };
  }
  let p = null;
  try { p = text === null ? null : JSON.parse(text); } catch { p = null; }
  if (!(plainObject(p) && p.kind === RELEASE_PIN_KIND && p.v === 1 && typeof p.ccrc_release === 'string' && p.ccrc_release !== '')) return { release: null, key: null };
  if (!Object.hasOwn(p, 'key')) return { release: p.ccrc_release };
  return { release: p.ccrc_release, key: pilotKeyValid(p.key) ? p.key : null };
}
/** A week's attempts so far. A row that carries `pilots` is read as it stands, a damaged list included, which reopenOf then
 *  refuses (fix round 1, A2). Only a row with no `pilots` key at all, an older closed row, stands for one attempt read from
 *  its directory's pin. */
function pilotsOf(w) {
  if (Object.hasOwn(w, 'pilots')) return w.pilots;
  if (w.state === 'failed') return [{ ...pinnedPilotOf(w.out), at_ms: null }];
  return [];
}
/** The pilot key measured now for this tick's week (B0), measured at most once a tick: `ctx.measureKey` (the real measure,
 *  measuredPilotKeyOf through the week's recorded account, or a test's stand-in). */
async function pilotKeyNow(ctx, w) {
  if (ctx.keyNow === undefined) ctx.keyNow = await ctx.measureKey(ctx, w);
  return ctx.keyNow;
}
/** The real measure: the week's own account as its folder records it (a week with no record has nothing to pilot again). */
function weekPilotKey(ctx, w) {
  const s = ctx.state.setup;
  const rec = weekAccountOf(w.out, s.setup_sha256, s.account);
  if (rec.state !== 'recorded') return { state: 'unmeasured', why: `the week's account is ${rec.state}` };
  return measuredPilotKeyOf({ home: ctx.home, out: w.out, account: rec.account, lang: ctx.env.LANG });
}
/** B0: the pilot key as the driver measures it, read now: the account admitted from the roster (admitAccount), the gate's
 *  code shas (codeShas), the quiz's pilot files' shas (pilotShasOf) and the skill source's sha (skillSourceOf), from the
 *  installed tree (fix round 1, F1), and its launcher's `--version` line (measureClaudeVersion, which spawns `--version` only,
 *  spends nothing and writes nothing but the poisoned `gh` under `out`, as the driver's own measure does). Any failure is
 *  `unmeasured` with its reason, never a throw, so a key that cannot be read keeps the week closed. `root` is the tree the pilot
 *  files and the skill are read from (TREE_ROOT; a test's fixture tree).
 *  @param {{ home: string, out: string, account: string, lang: string | undefined, root?: string }} o */
export async function measuredPilotKeyOf({ home, out, account, lang, root = TREE_ROOT }) {
  const no = (why) => ({ state: 'unmeasured', why });
  let launch;
  try {
    const { json, roster } = readRoster(home);
    launch = admitAccount(json, roster, account, home);
  } catch (e) { return no(`account ${e?.word ?? e?.code ?? 'unreadable'}`); }
  const code = codeShas();
  if (code.state !== 'measured') return no(`code ${code.path} ${code.cause}`);
  const pilot = pilotShasOf(root);
  if (pilot.state !== 'measured') return no(`pilot code ${pilot.path} ${pilot.cause}`);
  const skill = skillSourceOf(root);
  if (skill.state !== 'value') return no(`skill ${skill.detail}`);
  let v;
  try { v = await measureClaudeVersion(launch, out, lang); } catch (e) { return no(`version ${e?.word ?? e?.code ?? 'error'}`); }
  if (v.state !== 'value') return no(`version failed (code ${v.code}, signal ${v.signal})`);
  const key = pilotKeyOf(v.version, code, pilot, skill.sha256);
  return key === null ? no('key-malformed') : { state: 'value', key };
}
/** The act, keyed by B0 (run 4809, generalising ruling 5): when reopenOf says so, this ISO week's row moves to its next
 *  attempt's own directory, run from its arms on. The closed attempt's fields are kept on the row's `attempts` (its directory,
 *  word, arms sha and modes), the attempt about to run is counted against the key measured now (and the release, for the
 *  record), and the row is saved before anything is spawned (fix round 1, F1). The key is measured only for a week whose
 *  attempts leave it the one question. Fix round 1 of run 4809, F1: an attempt that ran nothing (attemptRanNothing) reopens
 *  with no key measured or compared; its pilot entry names the release alone, as an entry with no key. */
async function reopenWeek(ctx) {
  const w = ctx.state.weeks[ctx.weekKey];
  if (!plainObject(w) || w.state !== 'failed') return;
  const pilots = pilotsOf(w);
  const ranNothing = attemptRanNothing(ctx, w);
  let d = reopenOf({ week: w, pilots, key: null, ranNothing });
  let key = null;
  if (!d.reopen) {
    if (d.why !== 'key-unmeasured') return;
    key = await pilotKeyNow(ctx, w);
    d = reopenOf({ week: w, pilots, key, ranNothing });
    if (!d.reopen) {
      if (d.why === 'key-unmeasured') journalNote(ctx, `week ${ctx.weekKey} not reopened: the pilot key is unmeasured (${oneLine(key?.why ?? '')})`);
      return;
    }
  }
  const release = readReleaseStamp(ctx.home);
  const tag = release.state === 'value' ? release.tag : null;
  const closed = { out: w.out, word: w.word, arms_sha256: w.arms_sha256 ?? null, settings_mode: w.settings_mode ?? null,
    ...(w.start_mode === undefined ? {} : { start_mode: w.start_mode }), ...(w.build === undefined ? {} : { build: w.build }) };
  const attempts = [...(Array.isArray(w.attempts) ? w.attempts : []), closed];
  const dir = attemptDirOf(ctx.weekKey, d.attempt);
  const out = path.join(ctx.root, 'weeks', dir);
  const mode = await startModeNow(ctx, { weeks: { ...ctx.state.weeks, [ctx.weekKey]: { ...w, attempts } } }, d.keyless ? null : key.key.claude_code);
  const next = freshAttemptOf(out, mode);
  const counted = d.keyless ? { release: tag, at_ms: ctx.now(), out } : { release: tag, key: key.key, at_ms: ctx.now(), out };
  ctx.state.weeks[ctx.weekKey] = { ...next, attempts, pilots: [...pilots, counted] };
  const why = !d.keyless ? `build ${oneLine(key.key.claude_code)}`
    : ranNothing ? 'no key compared: the closed attempt pinned no release and recorded no account, so it spawned nothing'
      : 'no key compared: the release moved under the closed attempt, and this one runs every act on the release installed now';
  journalNote(ctx, `week ${ctx.weekKey} reopened: attempt ${d.attempt} of ${ATTEMPTS_MAX} in ${dir}, after ${oneLine(String(w.word))}, release ${tag}; `
    + `${why}${next.start_mode === undefined ? '' : `; step 0b starts under ${next.start_mode}`}`);
  ctx.save(null);
}
/** Fix round 1, F1: whether a closed attempt ran nothing: its directory holds neither the driver's release pin nor its account
 *  record (weekAccountOf's `none`), which the driver writes before its first spawn, so it refused before anything was spent. */
function attemptRanNothing(ctx, w) {
  const s = ctx.state.setup;
  if (!plainObject(s) || typeof w.out !== 'string') return false;
  return pinnedPilotOf(w.out).pin === 'absent' && weekAccountOf(w.out, s.setup_sha256, s.account).state === 'none';
}

/** Run 4937: what a closed week's directory says for replaceOf. Its failed step 0b results (one per settings mode the driver
 *  wrote, each this setup's, of the driver's kind): the sources forced in any of them, their one account and their last build
 *  line; the week's own account record; and whether an arm batch was planned there (readArmManifests; a refusal of it is
 *  planned). null when no failed result stands or any result cannot be read whole, so nothing unreadable is acted on. */
function forcedReadingOf(ctx, w) {
  const s = ctx.state.setup;
  const failed = [];
  for (const mode of SETTINGS_MODES) {
    let text;
    try { text = readFileSync(path.join(w.out, step0bRel(mode)), 'utf8'); } catch (e) { if (e?.code === 'ENOENT') continue; return null; }
    let r = null;
    try { r = JSON.parse(text); } catch { return null; }
    if (!plainObject(r) || r.kind !== STEP0B_KIND || r.setup_sha256 !== s.setup_sha256 || !Array.isArray(r.batches)) return null;
    if (r.passed !== true) failed.push(r);
  }
  if (failed.length === 0) return null;
  const sources = new Set();
  const accounts = new Set();
  let build = null;
  for (const r of failed) {
    const f = forcedPluginsOf(r);
    if (f === null) return null;
    f.forEach((x) => sources.add(x));
    accounts.add(r.account);
    const last = r.batches.at(-1);
    if (!plainObject(last) || typeof last.claude_code_version !== 'string' || last.claude_code_version === '') return null;
    build = last.claude_code_version;
  }
  if (accounts.size !== 1) return null;
  const rec = weekAccountOf(w.out, s.setup_sha256, s.account);
  let armsPlanned = null;
  try { armsPlanned = readArmManifests(w.out, SECTION).length > 0; } catch { armsPlanned = null; }
  return { sources: [...sources].sort(), account: [...accounts][0], recorded: rec.state === 'recorded' && rec.older !== true ? rec.account : null, build, armsPlanned };
}
/** Run 4937: the pass over this ISO week's closed row (replaceOf). A forced reading of the week's own lane sets the lane aside
 *  (once per directory, so a later tick keeps the record's time); a re-placement moves the row to the attempt's next placement,
 *  running, with its attempts, pilots and start mode kept and the moved-off directory on `placements`, journals it and answers
 *  the notice's detail. null when nothing moved. */
function replaceWeek(ctx) {
  const w = ctx.state.weeks[ctx.weekKey];
  if (!plainObject(w) || w.state !== 'failed' || w.word !== PILOT_FAILED || typeof w.out !== 'string' || !setupComplete(ctx.state.setup)) return null;
  const reading = forcedReadingOf(ctx, w);
  const d = replaceOf({ week: w, reading });
  let fresh = false;
  if (d.record) {
    if (!plainObject(ctx.state.lanes_unfit)) ctx.state.lanes_unfit = {};
    const had = ctx.state.lanes_unfit[reading.account];
    fresh = !plainObject(had) || had.out !== w.out;
    if (fresh) ctx.state.lanes_unfit[reading.account] = { build: reading.build, sources: reading.sources, week: ctx.weekKey, out: w.out, at_ms: ctx.now() };
  }
  if (!d.replace) {
    if (fresh) journalNote(ctx, `lane ${reading.account} set aside (it kept ${reading.sources.join(' ')} on); week ${ctx.weekKey} stays closed: ${d.why}`);
    return null;
  }
  const dir = placementDirOf(path.basename(w.out), d.placement);
  const placements = [...(Array.isArray(w.placements) ? w.placements : []),
    { out: w.out, account: reading.account, word: w.word, sources: reading.sources, build: reading.build, key: pinnedPilotOf(w.out).key ?? null }];
  const next = { ...freshAttemptOf(path.join(ctx.root, 'weeks', dir), w.start_mode === START_FALLBACK ? START_FALLBACK : null), placements };
  if (Object.hasOwn(w, 'attempts')) next.attempts = w.attempts;
  // the closed directory's pilot stays counted as it stood (an older row with no list is read from its pin, as reopenOf would)
  next.pilots = pilotsOf(w);
  ctx.state.weeks[ctx.weekKey] = next;
  const lane = reading.account;
  journalNote(ctx, `week ${ctx.weekKey} re-placed: placement ${d.placement} of ${PLACEMENTS_MAX + 1} in ${dir}, after ${lane} kept ${reading.sources.join(' ')} on `
    + `(build ${oneLine(reading.build)}); ${lane} set aside`);
  return forcedNoticeOf(lane, reading.sources);
}

const ACT_FN = Object.freeze({ setup: actSetup, source: actSource, freeze: actFreeze, marker: actMarker, headless: actHeadless,
  arms: (c) => actWeek(c, 'arms'), judge: (c) => actWeek(c, 'judge'), report: (c) => actWeek(c, 'report'), record: actRecord });

/** The week directories older than the newest KEEP_WEEKS, each attempt's (run 4809) with its week's, removed only when the
 *  directory holds the driver module's marker, by a path built from the literal root and a validated name; the state rows of
 *  those weeks go too. Never the setup. */
function prune(ctx) {
  const weeksDir = path.join(ctx.root, 'weeks');
  let names = [];
  try { names = readdirSync(weeksDir); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
  const { keep, drop } = pruneSplitOf([...names, ...Object.keys(ctx.state.weeks)], ctx.weekKey);
  for (const key of drop) {
    if (!WEEK_KEY_RE.test(key)) continue;
    for (const name of names.filter((n) => weekOfDirName(n) === key)) {
      const dir = path.join(weeksDir, name);
      const st = lstatOrNull(dir);
      if (st === null) continue;
      const mark = lstatOrNull(path.join(dir, OUT_MARKER));
      if (!st.isDirectory() || st.isSymbolicLink() || mark === null || !mark.isFile()) continue;   // not ours: leave it
      rmSync(dir, { recursive: true, force: true });
    }
    delete ctx.state.weeks[key];
  }
  for (const key of Object.keys(ctx.state.weeks)) if (!keep.includes(key)) delete ctx.state.weeks[key];
}

/** The trace `ccrc quiz-record` carries: `quiz-unattended <user> <role> <UTC time to the second>`; the user is cut to
 *  [A-Za-z0-9._-] (else `unknown`), the role is the ccrc.env file's CCRC_ROLE cut to lower-case letters (else `unknown`). */
function traceOf(ctx) {
  let user = '';
  try { user = userInfo().username.replace(/[^A-Za-z0-9._-]/g, ''); } catch { /* unknown */ }
  let role = '';
  try {
    const lines = readFileSync(path.join(ctx.home, '.ccrc', 'ccrc.env'), 'utf8').split('\n').filter((l) => /^\s*CCRC_ROLE=/.test(l));
    if (lines.length > 0) role = lines[lines.length - 1].slice(lines[lines.length - 1].indexOf('=') + 1).replace(/[^a-z]/g, '');
  } catch { /* unknown */ }
  return `quiz-unattended ${user === '' ? 'unknown' : user} ${role === '' ? 'unknown' : role} ${new Date(ctx.now()).toISOString().replace(/\.\d+Z$/, 'Z')}`;
}

// ── the status post (L4) ─────────────────────────────────────────────────────────────────────────────────────────────
/** The tick's `last`, posted with `ccrc-api quiz status --json -`. A failed post never fails the tick: `last.posted` records it. */
async function postStatus(ctx) {
  const last = ctx.state?.last;
  if (!plainObject(last)) return;
  const body = JSON.stringify({ week: last.week, act: last.act, outcome: last.outcome, word: last.word,
    detail: typeof last.detail === 'string' ? last.detail.slice(0, STATUS_DETAIL_MAX) : null, at: last.at_ms, account: statusAccountOf(ctx), by: traceOf(ctx) });
  let posted = false;
  try {
    const r = await runChild(ctx, ctx.client, ['quiz', 'status', '--json', '-'], { input: body, timeoutMs: POST_TIMEOUT_MS });
    if (r.error === undefined && r.code === 0) {
      try { posted = JSON.parse(r.stdout.toString('utf8'))?.ok === true; } catch { posted = false; }
    }
  } catch { posted = false; }
  last.posted = posted;
  try { ctx.save(null); } catch (e) { ctx.err(`${PREFIX}: status: ${e?.code ?? e}\n`); }
}

// ── main ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A refusal before anything is read: one stderr line, exit 2, nothing written. */
function early(err, word, detail) {
  err(`${PREFIX}: ${word}: ${detail}\n`);
  return EXIT.REFUSED;
}

/** One tick. The refusals come FIRST (the session, then the pane), then umask 077, then the lock, then the acts in order
 *  until one stops or the week is done; `last` is written after every act.
 *  @param {{HOME?: string, TMUX_PANE?: string, LANG?: string, PATH?: string, CLAUDECODE?: string}} env
 *  @param {{ driver?: string, verb?: string, node?: string, now?: () => number, isAlive?: (pid: number) => boolean, err?: (s: string) => void, beforeHeadlessWrite?: () => void, link?: (a: string, b: string) => void, client?: string, pilotKey?: (ctx: object, w: object) => Promise<object> }} [deps] */
export async function main(env, deps = {}) {
  const err = deps.err ?? ((s) => { process.stderr.write(s); });
  if (env.CLAUDECODE !== undefined) return early(err, 'in-session', 'CLAUDECODE is set; the weekly quiz is the timer\'s, never a session\'s');
  if (env.TMUX_PANE !== undefined) return early(err, 'in-pane', 'TMUX_PANE is set; the weekly quiz is the timer\'s, never a pane\'s');
  if (typeof env.HOME !== 'string' || !path.isAbsolute(env.HOME)) return early(err, 'home-unset', 'HOME is not an absolute path');
  process.umask(0o077);
  const tree = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const now = deps.now ?? Date.now;
  const root = path.join(env.HOME, '.ccrc', 'quiz');
  const ctx = {
    env, err, now, home: env.HOME, root, weekKey: weekKeyOf(now()), child: null, stopping: false, state: null,
    node: deps.node ?? process.execPath, driver: deps.driver ?? path.join(tree, 'deploy', 'history-quiz-single.mjs'),
    verb: deps.verb ?? path.join(env.HOME, '.local', 'bin', 'ccrc'), save: null, beforeHeadlessWrite: deps.beforeHeadlessWrite, link: deps.link ?? linkSync,
    client: deps.client ?? path.join(env.HOME, '.local', 'bin', 'ccrc-api'),
    measureKey: deps.pilotKey ?? weekPilotKey, keyNow: undefined,
    measureBuild: deps.laneBuild ?? laneBuild, builds: {},
  };
  const stateFile = path.join(root, STATE_FILE);
  const onSignal = () => { ctx.stopping = true; if (ctx.child !== null) ctx.child.kill('SIGTERM'); };
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  let lock = null;
  try {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    lock = takeLock(path.join(root, LOCK_FILE), deps.isAlive ?? pidAlive);
    if (lock === null) { err(`${PREFIX}: locked: another run holds ${LOCK_FILE}; this tick does nothing\n`); return EXIT.OK; }
    const loaded = loadState(stateFile);
    if (loaded.unreadable !== undefined) { err(`${PREFIX}: state-unreadable: ${loaded.unreadable}; nothing was changed\n`); return EXIT.OK; }
    ctx.state = loaded.state;
    ctx.save = (last) => {
      if (last !== null) ctx.state.last = { at_ms: now(), ...last };
      saveState(stateFile, ctx.state);
    };
    for (const sig of signals) process.on(sig, onSignal);
    const code = await run(ctx);
    await postStatus(ctx);
    return code;
  } catch (e) {
    err(`${PREFIX}: internal error: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
    try {
      if (ctx.state !== null && ctx.save !== null) {
        ctx.save({ week: ctx.weekKey, act: 'none', outcome: 'failed', word: 'internal-error', detail: oneLine(e instanceof Error ? e.message : e) });
        await postStatus(ctx);
      }
    } catch { /* the state file itself is the defect */ }
    return EXIT.INTERNAL;
  } finally {
    for (const sig of signals) process.off(sig, onSignal);
    if (lock !== null) lock.release();
  }
}

/** The spend guard: before ANY act (so before setup and before every week's arms and judge) the runner proves it can record: the
 *  status client is an executable regular file and the agent credential file (under the ccrc directory) is a regular file. By
 *  stat only: that file holds a secret and is never opened. null when both stand, else the detail naming which one is missing. */
function recordPathMissing(ctx) {
  let exec = false;
  try { const st = statSync(ctx.client); exec = st.isFile() && (st.mode & 0o111) !== 0; } catch { /* absent */ }
  if (!exec) return `the status client (${path.basename(ctx.client)}) is not an executable regular file; nothing was spent`;
  const e = lstatOrNull(path.join(ctx.home, '.ccrc', ['agent', 'env'].join('.')));
  if (e === null || !e.isFile()) return 'the agent credential file under the ccrc directory is not a regular file; nothing was spent';
  return null;
}

/** The acts, in order, until a stop or the week is done. */
async function run(ctx) {
  // the runner works the current ISO week only: a week still running when a new one starts is over
  for (const [key, w] of Object.entries(ctx.state.weeks)) {
    if (key !== ctx.weekKey && plainObject(w) && w.state === 'running') { w.state = 'failed'; w.word = 'week-ended'; }
  }
  // run 4937: a week closed on a lane whose plugins cannot be switched off re-places before any reopen, and the tick ends on it
  const moved = replaceWeek(ctx);
  if (moved !== null) {
    ctx.save({ week: ctx.weekKey, act: 'arms', outcome: 'ok', word: FORCED_WORD, detail: moved });
    return EXIT.OK;
  }
  await reopenWeek(ctx);
  for (;;) {
    const act = nextActOf(ctx.state, ctx.weekKey);
    const weekAct = ['arms', 'judge', 'report', 'record'].includes(act);
    const week = weekAct || act === 'done' ? ctx.weekKey : null;
    if (act === 'done') {
      const w = ctx.state.weeks[ctx.weekKey];
      const failed = w.state === 'failed';
      prune(ctx);
      ctx.save({ week, act: 'done', outcome: failed ? 'refused' : 'ok', word: failed ? (w.word ?? 'failed') : weekModeWordOf(w), detail: failed ? 'the week is closed failed' : null });
      return EXIT.OK;
    }
    if (ctx.stopping) {
      ctx.save({ week, act, outcome: 'waiting', word: 'interrupted', detail: 'a stop signal arrived between acts' });
      return EXIT.OK;
    }
    const setupAct = SETUP_ACTS.includes(act);
    const latch = ctx.state.setup_refused;
    if (setupAct && plainObject(latch) && latch.week === ctx.weekKey) {
      // latched: this phase was refused this ISO week, so it is not tried again before the next one (at most one attempt a week)
      ctx.save({ week: null, act, outcome: 'refused', word: latch.word, detail: latch.detail });
      return EXIT.OK;
    }
    const missing = recordPathMissing(ctx);
    if (missing !== null) {
      ctx.save({ week, act, outcome: 'waiting', word: 'record-path-missing', detail: missing });
      return EXIT.OK;
    }
    const r = await ACT_FN[act](ctx);
    if (r.stop === undefined && setupAct) ctx.state.setup_refused = null;
    if (r.stop !== undefined && setupAct && r.stop.outcome === 'refused') {
      ctx.state.setup_refused = { word: r.stop.word, detail: r.stop.detail, week: ctx.weekKey };
    }
    if (r.stop !== undefined) {
      const w = ctx.state.weeks[ctx.weekKey];
      const closed = weekAct && w !== undefined && w.state === 'failed';
      const moved = closed && act === 'arms' ? replaceWeek(ctx) : null;   // run 4937: the same pass, on the tick that closed it
      if (moved !== null) {
        ctx.save({ week, act, outcome: 'ok', word: FORCED_WORD, detail: moved });
        return EXIT.OK;
      }
      if (closed) prune(ctx);
      ctx.save({ week, act, outcome: r.stop.outcome, word: r.stop.word, detail: r.stop.detail });
      return r.stop.outcome === 'failed' ? EXIT.INTERNAL : EXIT.OK;
    }
    ctx.save({ week, act, outcome: 'ok', word: null, detail: null });
  }
}

// The entry guard stays the LAST block of this file. Importing the module (the tests do) runs nothing. The exit code is set,
// never forced, so stderr drains. main gets a by-name projection of the environment, never process.env whole.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href && process.argv[2] === '--state-verdict') {
  // Read-only: it reads only this runner's own state file, with no lock and no child, and writes nothing, so it may run where a
  // tick refuses (in a session or a pane): doctor asks it from either.
  const home = process.env.HOME;
  process.stdout.write(`${typeof home === 'string' && path.isAbsolute(home) ? stateVerdictOf(path.join(home, '.ccrc', 'quiz', STATE_FILE)) : 'unreadable EHOME'}\n`);
} else if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = await main({ HOME: process.env.HOME, TMUX_PANE: process.env.TMUX_PANE, LANG: process.env.LANG,
    PATH: process.env.PATH, CLAUDECODE: process.env.CLAUDECODE });
}
