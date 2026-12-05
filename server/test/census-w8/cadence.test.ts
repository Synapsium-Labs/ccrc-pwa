// The cadence chain's census queries (`census-w8/cadence.ts`; W8 Task C8a, D-7053; ARCH-69 (#804)), held the two ways
// `consolidation-census.test.ts` holds its own: against a fixture tree, where every shape a query must see or must
// skip is planted on purpose, and against the real tree, where the counts a PR body quotes are measured.
import { describe, it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkTmp } from '../tmpHelpers.js';
import { QUIZ_SLOT_HOURS_UTC, QUIZ_SLOT_MINUTE } from '../../../shared/lane-arm.js';
import { ddnsTranscriptCadences, doctorRestatedCadences, doctorSourceTimeCalls, launchdCadenceLiterals, timerSpellings } from './cadence.js';

/** A fixture tree: `ccd/ccrc`, `ccd/ccd` and `deploy/systemd/*.timer`, each as given. */
function tree(files: Record<string, string>): string {
  const root = mkTmp('census-w8-cadence-');
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}

const plist = (value: string): string => [
  '    cat > "$gen" <<PL',
  '<dict>',
  `  <key>StartInterval</key>${value}`,
  '</dict>',
  'PL',
].join('\n');

const CCRC_FIXTURE = [
  '#!/usr/bin/env bash',
  '# a comment naming <key>StartInterval</key><integer>300</integer> is no writer',
  '_job_literal() {',
  plist('<integer>300</integer>'),
  '}',
  '_job_inline() {',
  plist('<integer>$(_timer_period_s "$t")</integer>'),
  '}',
  '_job_foreign() {',
  '  local p',
  plist('<integer>$PERIOD</integer>'),
  '}',
  '_job_unassigned_local() {',
  '  local p',
  '  p=300',
  plist('<integer>$p</integer>'),
  '}',
  '_job_calendar() {',
  '  local p',
  '  p="$(_timer_period_s "$t")" || return 1',
  '  cat > "$gen" <<PL',
  '  <key>StartCalendarInterval</key><dict><key>Minute</key><integer>$p</integer></dict>',
  'PL',
  '}',
  '_job_accepted() {',
  '  local t="$1" gen period',
  '  period="$(_timer_period_s "$t")" || return 1',
  plist('<integer>$period</integer>'),
  '}',
  '_job_assigned_in_another_function() {',
  plist('<integer>$period</integer>'),
  '}',
  '_exp_ddns_units() {',
  '  # the next 5-minute tick, in a comment: not a sentence',
  '  if [ "$CCD_OS" = darwin ]; then',
  '    echo "expose: a missed refresh waits for the next 5-minute tick"',
  '    if true; then',
  '      echo "expose: enabled — the record refreshes every 5 minutes"',
  '    fi',
  '    echo "expose: nothing timed here"',
  '    return 0',
  '  fi',
  '  echo "expose: enabled — the record refreshes every five minutes"',
  '  echo "expose: or every minute, or 90 seconds"',
  '  echo "curl --max-time 30 is not a cadence"',
  '}',
  '_elsewhere() {',
  '  echo "refreshes every 5 minutes, outside the ddns function"',
  '}',
  '',
].join('\n');

const CCD_FIXTURE = ['#!/usr/bin/env bash', '_ccd_job() {', plist('<integer>60</integer>'), '}', ''].join('\n');

const TIMER = (lines: string[]): string => ['[Unit]', 'Description=fixture', '[Timer]', ...lines, '[Install]', 'WantedBy=timers.target', ''].join('\n');

describe('the cadence census, on a fixture tree', () => {
  const root = tree({
    'ccd/ccrc': CCRC_FIXTURE,
    'ccd/ccd': CCD_FIXTURE,
    'deploy/systemd/a.timer': TIMER(['OnBootSec=45s', 'OnUnitActiveSec=60s', 'AccuracySec=10s']),
    'deploy/systemd/b.timer': TIMER(['OnActiveSec=2min', 'OnUnitActiveSec=60s', 'RandomizedDelaySec=5min', 'Persistent=true']),
    'deploy/systemd/c.timer': TIMER(['  OnCalendar=*:0/5', 'Persistent=true', '# OnUnitActiveSec=1h in a comment']),
    'deploy/systemd/c.service': TIMER(['OnUnitActiveSec=9h']),
  });

  it('launchdCadenceLiterals: a literal, an inline $(…), a foreign variable, a local not read from the timer and every StartCalendarInterval count; the accepted shape does not', () => {
    const rows = launchdCadenceLiterals(root).map((s) => `${s.file} ${s.text.trim()}`);
    expect(rows).toEqual([
      'ccd/ccrc <key>StartInterval</key><integer>300</integer>',
      'ccd/ccrc <key>StartInterval</key><integer>$(_timer_period_s "$t")</integer>',
      'ccd/ccrc <key>StartInterval</key><integer>$PERIOD</integer>',
      'ccd/ccrc <key>StartInterval</key><integer>$p</integer>',
      'ccd/ccrc <key>StartCalendarInterval</key><dict><key>Minute</key><integer>$p</integer></dict>',
      'ccd/ccrc <key>StartInterval</key><integer>$period</integer>',
      'ccd/ccd <key>StartInterval</key><integer>60</integer>',
    ]);
    // The one accepted site is `_job_accepted`'s; the same text in a function that never assigned it is counted.
    const accepted = CCRC_FIXTURE.split('\n').indexOf(plist('<integer>$period</integer>').split('\n')[2]!) + 1;
    expect(launchdCadenceLiterals(root).map((s) => s.line)).not.toContain(accepted);
  });

  it('ddnsTranscriptCadences: the duration sentences of _exp_ddns_units only, tagged by arm, comments skipped', () => {
    expect(ddnsTranscriptCadences(root).map((s) => [s.arm, s.text.trim()])).toEqual([
      ['darwin', 'echo "expose: a missed refresh waits for the next 5-minute tick"'],
      ['darwin', 'echo "expose: enabled — the record refreshes every 5 minutes"'],
      ['linux', 'echo "expose: enabled — the record refreshes every five minutes"'],
      ['linux', 'echo "expose: or every minute, or 90 seconds"'],
    ]);
  });

  it('timerSpellings: the cadence lines of the .timer files only, distinct and sorted; every other key, a comment and a .service are not listed', () => {
    expect(timerSpellings(root)).toEqual(['OnCalendar=*:0/5', 'OnUnitActiveSec=60s']);
  });

  it('a tree with none of the files answers no rows', () => {
    const empty = mkTmp('census-w8-cadence-empty-');
    expect(launchdCadenceLiterals(empty)).toEqual([]);
    expect(ddnsTranscriptCadences(empty)).toEqual([]);
    expect(timerSpellings(empty)).toEqual([]);
  });
});

describe('the cadence census, on the real tree', () => {
  it('launchdCadenceLiterals: none (1 at the base, the ddns job\'s literal 300)', () => {
    expect(launchdCadenceLiterals().map((s) => `${s.file} ${s.text.trim()}`)).toEqual([]);
  });

  it('ddnsTranscriptCadences: the Linux arm\'s enable sentence alone (3 at the base: two Darwin, one Linux)', () => {
    expect(ddnsTranscriptCadences().map((s) => [s.arm, s.text.trim()])).toEqual([
      ['linux', 'echo "expose: $CCRC_DDNS_UNIT.timer enabled — the DuckDNS record refreshes every 5 minutes"'],
    ]);
  });

  it('timerSpellings: the shipped spellings', () => {
    expect(timerSpellings()).toEqual([
      'OnCalendar=*-*-* 00/6:17:00 UTC',   // run 3508: ccd-quiz-weekly.timer fires on the wall clock, every six hours from midnight UTC
      'OnCalendar=*:0/5',
      'OnUnitActiveSec=15min',
      'OnUnitActiveSec=1h',
      'OnUnitActiveSec=24h',   // test box TB11 (D-7413): ccd-testbox-times.timer, daily
      'OnUnitActiveSec=2min',
      'OnUnitActiveSec=4h',
      'OnUnitActiveSec=5min',
      'OnUnitActiveSec=60min',
      'OnUnitActiveSec=60s',
      'OnUnitInactiveSec=15min',   // D-7876: ccd-graph-sweep.timer counts its period from the previous pass's end
    ]);
  });

  // Auto-start PR 4, D-9431: the console names the quiz's next slot from L0 constants, and this line is the timer's own spelling.
  it('the quiz slots of shared/lane-arm.ts spell the quiz timer\'s OnCalendar line', () => {
    const line = timerSpellings().find((s) => s.startsWith('OnCalendar=*-*-* 00/') && s.endsWith(' UTC'));
    expect(line).toBeDefined();
    const m = /^OnCalendar=\*-\*-\* 00\/(\d+):(\d{2}):00 UTC$/.exec(line ?? '');
    expect(m).not.toBeNull();
    const step = Number(m?.[1]);
    const hours: number[] = [];
    for (let h = 0; h < 24; h += step) hours.push(h);
    expect(hours).toEqual([...QUIZ_SLOT_HOURS_UTC]);
    expect(Number(m?.[2])).toBe(QUIZ_SLOT_MINUTE);
  });

  // The ISO week key is spelled in two places that cannot share one module: `shared/iso-week.ts#utcIsoWeek`, which the server's
  // clock rules re-export and the console's baseline wait reads (D-9444, review 5093 CF5), and the weekly runner
  // (`deploy/*.mjs`, run by the timer, which bundles no TypeScript). Held equal here, through all three readers, over every day
  // of four years and the year edges, so the console's "next run is in week …" names the week the runner keys on (review of
  // #4358).
  it('the console\'s ISO week, the runner\'s week key and the server\'s are one rule', async () => {
    const root = join(import.meta.dirname, '../../..');
    const { isoWeekOf } = await import(join(root, 'pwa/src/overlord/consentWords.ts')) as { isoWeekOf: (at: number) => string };
    const { weekKeyOf } = await import(join(root, 'deploy/history-quiz-unattended.mjs')) as { weekKeyOf: (at: number) => string };
    const { utcIsoWeek } = await import('../../src/time/rules.js');
    const DAY = 86_400_000;
    const instants: number[] = [];
    for (let t = Date.UTC(2024, 0, 1); t < Date.UTC(2028, 0, 8); t += DAY) instants.push(t, t + DAY - 1, t + 12 * 3_600_000);
    for (const y of [2020, 2021, 2026, 2027, 2032]) instants.push(Date.UTC(y, 0, 1), Date.UTC(y, 0, 3, 23, 59), Date.UTC(y, 11, 28), Date.UTC(y, 11, 31, 23, 59, 59));
    const disagree = instants.filter((t) => isoWeekOf(t) !== weekKeyOf(t) || isoWeekOf(t) !== utcIsoWeek(t).key);
    expect(disagree.map((t) => new Date(t).toISOString())).toEqual([]);
    expect(isoWeekOf(Date.UTC(2026, 11, 31))).toBe('2026-W53');
    expect(isoWeekOf(Date.UTC(2027, 0, 4))).toBe('2027-W01');
  });
});

// ── C8b (D-7054): the doctor's restated cadences and its source-time calls ─────────────────────────────────────────
const DOCTOR_FIXTURE = [
  '#!/usr/bin/env bash',
  '# a comment: the timer fires every 60s, and [ "$age" -gt 2700 ] — never a site',
  'if [ -z "${CCRC_HERE:-}" ]; then',
  '  CCRC_HERE="$(cd "${CCRC_HERE%/*}" && pwd)"',
  'fi',
  '_dr_pass() { _dr_line PASS "$1" "$2"; return 0; }',
  '_FIXTURE_TOP_BOUND=$(_dr_cycles_s a.timer 3)',
  'FIXTURE_LIMIT=4096',
  '_dr_timer_period_s() {',
  '  local stale_bound=900',
  '}',
  '_dr_cycles_s() {',
  '  printf "every 15 minutes, read here and never restated"',
  '}',
  '_check_words() {',
  '  _dr_warn words "the sweep runs every minute, so it has stopped" "fix"',
  '  _dr_warn words "the timer fires every five minutes" "fix"',
  '  _dr_warn words "a missed refresh waits for the next 5-minute tick" "fix"',
  '  note+=("the first poll runs five minutes after enable")',
  '  _dr_warn words "it has fired every 15min (up to ~900s late)" "fix"',
  '  _dr_warn words "the timer fires every 15 min" "fix"',
  '  _dr_warn words "it polls every 90 seconds" "fix"',
  "  printf 'every minute, single-quoted, is no sentence'",
  '  _dr_pass words "$((fetchedAt / 60)) min old, $((age / 3600)) h old"',
  '  _dr_pass words "nothing timed here: written $((now - at))s ago"',
  '  _dr_warn words "$(_dr_every_words "$p") is read, not restated" "fix"',
  '}',
  '_check_bounds() {',
  '  local grace=$((2 * 60)) other',
  '  local small_grace=30 limit=600',
  '  if [ "$age" -gt 2700 ]; then :; fi',
  '  if [ 10800 -lt "$age" ]; then :; fi',
  '  if (( age > 300 )); then :; fi',
  '  if [ "$age" -gt 30 ]; then :; fi',
  '  if [ "$age" -gt "$bound" ]; then :; fi',
  '  bound=$(_dr_cycles_s ccrc-models.timer 3)',
  '  stale=${FIXTURE_STALE_S:-300}',
  '  _dr_fixture_call',
  '}',
  '_check_server-caps() {',
  '  writer="this box\'s own ccrc server (it rewrites the file every minute)"',
  '  _dr_skip server-caps "a server here would derive the role both and write the file every minute"',
  '  writer="ccd-update-sync (it asks the server\'s /health every minute)"',
  '}',
  '_dr_codex_usage() {',
  '  note+=("no usage row yet (the first poll runs five minutes after enable)")',
  '}',
  '_DR_FIXTURE_STALE_S=2700',
  '',
].join('\n');

describe('the doctor\'s cadence census, on a fixture tree', () => {
  const root = tree({ 'ccd/ccrc-doctor-checks': DOCTOR_FIXTURE });
  const rows = (): string[] => doctorRestatedCadences(root).map((s) => `${s.check}${s.kept === null ? '' : ' (kept)'} ${s.text.trim()}`);

  it('doctorRestatedCadences: each word form, each age comparison >= 60 either way round, each grace/stale/bound literal; display arithmetic, a comment, a single-quoted string, the reader\'s own helpers and the two server-beat lines are passed over', () => {
    expect(rows()).toEqual([
      'words _dr_warn words "the sweep runs every minute, so it has stopped" "fix"',
      'words _dr_warn words "the timer fires every five minutes" "fix"',
      'words _dr_warn words "a missed refresh waits for the next 5-minute tick" "fix"',
      'words note+=("the first poll runs five minutes after enable")',
      'words _dr_warn words "it has fired every 15min (up to ~900s late)" "fix"',
      'words _dr_warn words "the timer fires every 15 min" "fix"',
      'words _dr_warn words "it polls every 90 seconds" "fix"',
      'bounds local grace=$((2 * 60)) other',
      'bounds local small_grace=30 limit=600',
      'bounds if [ "$age" -gt 2700 ]; then :; fi',
      'bounds if [ 10800 -lt "$age" ]; then :; fi',
      'bounds if (( age > 300 )); then :; fi',
      'bounds stale=${FIXTURE_STALE_S:-300}',
      'server-caps writer="ccd-update-sync (it asks the server\'s /health every minute)"',
      'codex (kept) note+=("no usage row yet (the first poll runs five minutes after enable)")',
      '(top level) _DR_FIXTURE_STALE_S=2700',
    ]);
  });

  it('doctorSourceTimeCalls: a top-level line calling a _dr_* helper; the CCRC_HERE resolution, a one-line definition, a plain assignment and every call inside a function are not', () => {
    expect(doctorSourceTimeCalls(root).map((s) => s.text)).toEqual(['_FIXTURE_TOP_BOUND=$(_dr_cycles_s a.timer 3)']);
  });

  it('a tree with no doctor table answers no rows', () => {
    const empty = mkTmp('census-w8-cadence-doctor-empty-');
    expect(doctorRestatedCadences(empty)).toEqual([]);
    expect(doctorSourceTimeCalls(empty)).toEqual([]);
  });
});

/** One real-tree row: its check, ` (kept)` for a kept row, and the first 60 characters of its line. */
const realRow = (s: { check: string; kept: string | null; text: string }): string =>
  `${s.check}${s.kept === null ? '' : ' (kept)'} ${s.text.trim().slice(0, 60).trimEnd()}`;

/** The rows that still restate a timer's period on this tree, and the kept set. The base (`e664a6e11`): 14 rows in 7
 *  checks, the scope-sweep default among them (kept: call-bound), plus the kept OnActiveSec note. Each move commit of
 *  C8b removes its own row from this list. */
const REAL_BASE: string[] = [
  'codex (kept) note+=("no usage row yet (enabled $((now - en))s ago; the fi',
  'scope-sweep (kept) stale=${CCRC_SCOPE_SWEEP_STALE_S:-300}; [[ "$stale" =~ ^[1-9',
];

describe('the doctor\'s cadence census, on the real tree', () => {
  // The base (`e664a6e11`): 14 rows in 7 checks, the scope-sweep default among them (kept: call-bound), plus the kept
  // OnActiveSec note. Each move commit of C8b removes its own row from this list.
  it('doctorRestatedCadences: the rows still restated, and the kept set', () => {
    expect(doctorRestatedCadences().map(realRow)).toEqual(REAL_BASE);
  });

  it('doctorSourceTimeCalls: none', () => {
    expect(doctorSourceTimeCalls()).toEqual([]);
  });
});
