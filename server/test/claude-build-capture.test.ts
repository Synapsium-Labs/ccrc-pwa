// The build capture runner's replay suite (spec docs/superpowers/specs/2026-11-22-build-capture-runner-design.md §2.3):
// `shared/claudeBuildCapture.ts#replayCapture` checks a recording against the grammar tables and answers the verdict the
// record stores. A passing recording is built here from the tables' own required fields, then broken one rule at a time.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CAPTURE_EVENTS, CAPTURE_WRITE_COMMAND, HOOK_COMMON_RULES, HOOK_EVENT_RULES, STATUSLINE_RULES, STATUS_FILE_RULES, readCaptureRecords, replayCapture,
  type CaptureFieldRule, type CaptureRecord, type CaptureRecording,
} from '../../shared/claudeBuildCapture.js';
import { BUILD_CAPTURE_OUTPUT_MAX, CAPTURE_RUNNER_REVISION, captureRunnerRevisionOf } from '../../shared/claudeBuildTrust.js';
import { isHookEvent } from '../../shared/hook-events.js';

const BUILD = '2.1.320';
const CD = '/scratch/capture/work/sub';

/** A sample value of each kind a rule names. */
const SAMPLE: Record<CaptureFieldRule['type'], unknown> = { string: 's', number: 1, 'number-or-null': 1, boolean: true, object: {}, present: 'x' };
/** An object built from the required rules (dotted paths nest), so it is exactly what the grammar needs and no more. */
function built(rules: readonly CaptureFieldRule[]): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const r of rules.filter((x) => x.required)) {
    const parts = r.path.split('.');
    let cur = o;
    parts.slice(0, -1).forEach((k) => { const n = cur[k]; cur = (typeof n === 'object' && n !== null ? n : (cur[k] = {})) as Record<string, unknown>; });
    const last = parts[parts.length - 1]!;
    if (!(last in cur)) cur[last] = SAMPLE[r.type];
  }
  return o;
}
const status = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ ...built(STATUS_FILE_RULES), version: BUILD, ...over });
const hook = (event: string, over: Record<string, unknown> = {}): CaptureRecord => ({
  kind: 'hook', event, payload: { ...built([...HOOK_COMMON_RULES, ...(isHookEvent(event) ? HOOK_EVENT_RULES[event] : [])]), hook_event_name: event, ...over }, status: status(),
});
/** A statusline as a build gives it after its first answer: the required fields, and the context window's used percentage as
 *  a number, which the grammar's floor asks of at least one statusline (overlord wave 281). */
const statusline = (contextWindow: unknown = { used_percentage: 0 }): CaptureRecord =>
  ({ kind: 'statusline', payload: { ...built(STATUSLINE_RULES), context_window: contextWindow }, status: status() });
/** The drive's write, as the build's tool call carries it (spec Table 1, step 2). */
const WRITE = { tool_name: 'Bash', tool_input: { command: CAPTURE_WRITE_COMMAND } };
/** The write's permission prompt, as the recorder records it: raised in the `cd` directory, answered `allow`. */
const writeAsked = (over: Record<string, unknown> = {}, answer: string | null = 'allow'): CaptureRecord =>
  ({ ...hook('PermissionRequest', { ...WRITE, cwd: CD, ...over }), ...(answer === null ? {} : { answer }) });
/** The write's tool call id, which its PreToolUse and PostToolUse carry (its permission prompt carries none). */
const WRITE_ID = 'toolu_capture_write';
const writeCalled = (over: Record<string, unknown> = {}): CaptureRecord => hook('PreToolUse', { ...WRITE, tool_use_id: WRITE_ID, ...over });
const writeRan = (over: Record<string, unknown> = {}): CaptureRecord => hook('PostToolUse', { ...WRITE, tool_use_id: WRITE_ID, ...over });
/** Every event once, in the drive's order (the write's PreToolUse, its prompt, then its PostToolUse), and one statusline. */
const goodRecords = (): CaptureRecord[] => [
  ...CAPTURE_EVENTS.filter((e) => e !== 'PostToolUse').flatMap((e) => (
    e === 'PreToolUse' ? [writeCalled()] : e === 'PermissionRequest' ? [writeAsked(), writeRan()]
      : e === 'SessionStart' ? [hook(e, { source: 'startup' })] : [hook(e)])),
  statusline(),
];
const rec = (records: readonly CaptureRecord[], over: Partial<CaptureRecording> = {}): CaptureRecording => ({ records, unreadable: 0, cdDir: CD, finished: true, ...over });
const outputOf = (r: ReturnType<typeof replayCapture>): string[] => r.output.split('\n');

describe('replayCapture: a full recording', () => {
  it('passes, and proves the cwd fact', () => {
    const r = replayCapture(rec(goodRecords()), BUILD);
    expect(r).toMatchObject({ build: BUILD, pass: true, cwd: true });
    expect(outputOf(r).at(-1)).toBe(`verdict: pass (${goodRecords().length} records)`);
  });
  it('a PermissionRequest cwd that is not the drive\'s cd directory: still a pass, the cwd not proved', () => {
    const records = goodRecords().map((r) => (r.kind === 'hook' && r.event === 'PermissionRequest' ? writeAsked({ cwd: '/elsewhere' }) : r));
    const r = replayCapture(rec(records), BUILD);
    expect(r).toMatchObject({ pass: true, cwd: false });
    expect(r.output).toContain('cwd: not proved');
  });
  it('optional fields of the right kind are allowed, and of the wrong kind are named', () => {
    const ok = goodRecords().map((r) => (r.kind === 'hook' && r.event === 'SessionEnd' ? hook('SessionEnd', { reason: 'exit' }) : r));
    expect(replayCapture(rec(ok), BUILD).pass).toBe(true);
    const bad = goodRecords().map((r) => (r.kind === 'hook' && r.event === 'SessionEnd' ? hook('SessionEnd', { reason: 4 }) : r));
    const r = replayCapture(rec(bad), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('SessionEnd: reason: not a string');
  });
});

describe('replayCapture: the cwd fact is the write\'s own prompt (review 3226 F5)', () => {
  const withPrompts = (...prompts: CaptureRecord[]): CaptureRecord[] =>
    goodRecords().flatMap((r) => (r.kind === 'hook' && r.event === 'PermissionRequest' ? prompts : [r]));
  it('the cd\'s prompt naming the cd directory does not prove it when the write\'s prompt names another', () => {
    const cdAsked = hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'cd sub' }, cwd: CD });
    const r = replayCapture(rec(withPrompts(cdAsked, writeAsked({ cwd: '/scratch/capture/work' }))), BUILD);
    expect(r).toMatchObject({ pass: true, cwd: false });
  });
  it('a prompt of another tool naming the cd directory does not prove it', () => {
    const r = replayCapture(rec(withPrompts(writeAsked({ cwd: '/elsewhere' }), hook('PermissionRequest', { tool_name: 'Write', tool_input: { command: CAPTURE_WRITE_COMMAND }, cwd: CD }))), BUILD);
    expect(r).toMatchObject({ pass: true, cwd: false });
  });
  it('the write\'s prompt naming the cd directory proves it, whatever other prompts say', () => {
    const cdAsked = hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'cd sub' }, cwd: '/scratch/capture/work' });
    expect(replayCapture(rec(withPrompts(cdAsked, writeAsked())), BUILD)).toMatchObject({ pass: true, cwd: true });
  });
});

describe('replayCapture: the build ran the write after the hook answered allow (spec §2.6, review 3226 F7)', () => {
  const swap = (event: string, to: CaptureRecord | null): CaptureRecord[] =>
    goodRecords().flatMap((r) => (r.kind === 'hook' && r.event === event ? (to === null ? [] : [to]) : [r]));
  it('the write raised no permission prompt (only another command did): fail naming it', () => {
    const r = replayCapture(rec(swap('PermissionRequest', hook('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'cd sub' }, cwd: CD }))), BUILD);
    expect(r).toMatchObject({ pass: false, cwd: false });
    expect(r.output).toContain('approval: the write raised no permission prompt');
  });
  it('the write\'s prompt carries no recorded answer: fail naming it', () => {
    const r = replayCapture(rec(swap('PermissionRequest', writeAsked({}, null))), BUILD);
    expect(r).toMatchObject({ pass: false, cwd: false });
    expect(r.output).toContain('approval: the hook\'s allow answer to the write\'s prompt was not recorded');
  });
  it('an answer other than allow: fail', () => {
    const r = replayCapture(rec(swap('PermissionRequest', writeAsked({}, 'deny'))), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('approval: the hook\'s allow answer to the write\'s prompt was not recorded');
  });
  it('the only PostToolUse is of another command: fail, the write never ran', () => {
    const r = replayCapture(rec(swap('PostToolUse', hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'cd sub' } }))), BUILD);
    expect(r).toMatchObject({ pass: false, cwd: false });
    expect(r.output).toContain('approval: the write never ran after the hook answered allow');
  });
  it('the write\'s PostToolUse recorded BEFORE its prompt does not count: fail', () => {
    const good = goodRecords();
    const asked = good.findIndex((r) => r.kind === 'hook' && r.event === 'PermissionRequest');
    const ran = good.findIndex((r) => r.kind === 'hook' && r.event === 'PostToolUse');
    const records = [...good];
    [records[asked], records[ran]] = [good[ran]!, good[asked]!];
    expect(ran).toBeGreaterThan(asked);
    const r = replayCapture(rec(records), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('approval: the write never ran after the hook answered allow');
  });
});

describe('replayCapture: ONE write carries its cwd, its allow and its completion (review 3316 A1, A2)', () => {
  /** The good recording with the write's prompt replaced by `prompts`, and `extra` records after it. */
  const withPrompts = (prompts: readonly CaptureRecord[], extra: readonly CaptureRecord[] = []): CaptureRecord[] =>
    goodRecords().flatMap((r) => (r.kind === 'hook' && r.event === 'PermissionRequest' ? [...prompts, ...extra] : [r]));
  const replace = (event: string, to: readonly CaptureRecord[]): CaptureRecord[] =>
    goodRecords().flatMap((r) => (r.kind === 'hook' && r.event === event ? to : [r]));
  /** A prompt for another Bash command, raised in the `cd` directory and answered `allow`. */
  const CD_ALLOWED = writeAsked({ tool_input: { command: 'cd sub' } });
  const TIED = 'approval: the write that ran cannot be tied to its prompt\'s tool call (tool_use_id)';

  it('an allow on an unrelated prompt does not stand for the write\'s missing answer', () => {
    const r = replayCapture(rec(withPrompts([CD_ALLOWED, writeAsked({}, null)])), BUILD);
    expect(r).toMatchObject({ pass: false, cwd: false });
    expect(r.output).toContain('approval: the hook\'s allow answer to the write\'s prompt was not recorded');
  });
  it('two prompts for the write (one naming the cd directory with no answer, one allowed elsewhere): no one write, fail', () => {
    const r = replayCapture(rec(withPrompts([writeAsked({}, null), writeAsked({ cwd: '/elsewhere' })])), BUILD);
    expect(r).toMatchObject({ pass: false, cwd: false });
    expect(r.output).toContain('approval: 2 permission prompts for the write, so no one write carries the evidence');
  });
  it('two prompts for the write, both allowed in the cd directory: still no one write, fail', () => {
    const r = replayCapture(rec(withPrompts([writeAsked(), writeAsked()])), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('approval: 2 permission prompts for the write, so no one write carries the evidence');
  });
  it('a completion whose tool_use_id is another call\'s: fail', () => {
    const r = replayCapture(rec(replace('PostToolUse', [writeRan({ tool_use_id: 'toolu_other' })])), BUILD);
    expect(r).toMatchObject({ pass: false, cwd: false });
    expect(r.output).toContain(TIED);
  });
  it('no tool_use_id on the write\'s PreToolUse nor its PostToolUse: missing evidence fails closed', () => {
    const noId = (h: CaptureRecord): CaptureRecord => {
      const payload = { ...(h.payload as Record<string, unknown>) };
      delete payload['tool_use_id'];
      return { ...h, payload };
    };
    const r = replayCapture(rec(replace('PostToolUse', [noId(writeRan())]).map((x) => (x.kind === 'hook' && x.event === 'PreToolUse' ? noId(x) : x))), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain(TIED);
  });
  it('two completions of the write after its prompt, both naming its call: fail', () => {
    const r = replayCapture(rec(replace('PostToolUse', [writeRan(), writeRan()])), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain(TIED);
  });
  it('the write\'s PreToolUse only AFTER its prompt (none before it names the call): fail', () => {
    const records = replace('PreToolUse', []).flatMap((x) => (x.kind === 'hook' && x.event === 'PermissionRequest' ? [x, writeCalled()] : [x]));
    const r = replayCapture(rec(records), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain(TIED);
  });
  it('a second write call (another PreToolUse of the write) makes the call ambiguous: fail', () => {
    const r = replayCapture(rec(replace('PreToolUse', [writeCalled(), writeCalled({ tool_use_id: 'toolu_second' })])), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain(TIED);
  });
});

describe('replayCapture: what a pass needs', () => {
  it.each(CAPTURE_EVENTS.map((e) => [e]))('%s never recorded: fail naming it', (e) => {
    const r = replayCapture(rec(goodRecords().filter((x) => !(x.kind === 'hook' && x.event === e))), BUILD);
    expect(r).toMatchObject({ pass: false, cwd: false });
    expect(r.output).toContain(`event ${e}: never recorded`);
    expect(outputOf(r).at(-1)).toBe('verdict: fail');
  });

  const bad = (rule: CaptureFieldRule, how: 'missing' | 'mistyped'): { value: unknown; words: string } | null => {
    if (how === 'missing') return { value: undefined, words: `${rule.path}: missing` };
    if (rule.type === 'present') return null;
    const wrong = rule.type === 'string' ? 7 : 'x';
    return { value: wrong, words: `${rule.path}: not ${rule.type === 'object' ? 'an object' : `a ${rule.type}`}` };
  };
  const cases = [
    ...HOOK_COMMON_RULES.map((r) => ['*', r] as const),
    ...Object.entries(HOOK_EVENT_RULES).flatMap(([e, rs]) => rs.map((r) => [e, r] as const)),
  ].filter(([, r]) => r.required);
  for (const [ev, rule] of cases) {
    for (const how of ['missing', 'mistyped'] as const) {
      const b = bad(rule, how);
      if (b === null) continue;
      const events = ev === '*' ? ['SessionStart'] : [ev];
      for (const e of events) {
        it(`${e}: required ${rule.path} ${how}: fail naming it`, () => {
          const records = goodRecords().map((r) => {
            if (!(r.kind === 'hook' && r.event === e)) return r;
            const payload = { ...(r.payload as Record<string, unknown>) };
            if (b.value === undefined) delete payload[rule.path]; else payload[rule.path] = b.value;
            return { ...r, payload };
          });
          const r = replayCapture(rec(records), BUILD);
          expect(r.pass).toBe(false);
          // Mistyping hook_event_name is a type break AND a name mismatch; the type break is the one asserted.
          expect(r.output).toContain(b.words);
        });
      }
    }
  }
  it('a hook_event_name that names another event: fail', () => {
    const r = replayCapture(rec(goodRecords().map((x) => (x.kind === 'hook' && x.event === 'Stop' ? hook('Stop', { hook_event_name: 'SessionEnd' }) : x))), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('Stop: hook_event_name does not name Stop');
  });
  it('a nested required statusline field missing: fail naming its path', () => {
    const records = goodRecords().map((x) => (x.kind === 'statusline' ? { ...x, payload: { ...(x.payload as object), workspace: {} } } : x));
    expect(replayCapture(rec(records), BUILD).output).toContain('statusline: workspace.current_dir: missing');
  });
  it('a status file copy missing a required field: fail naming it', () => {
    const records = goodRecords().map((x) => (x.kind === 'statusline' ? { ...x, status: { ...status(), pid: 'x' } } : x));
    const r = replayCapture(rec(records), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('statusline status file: pid: not a number');
  });
  it('no statusline record: fail', () => {
    const r = replayCapture(rec(goodRecords().filter((x) => x.kind !== 'statusline')), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('statusline: never recorded');
  });
  it('no status file copy anywhere: fail', () => {
    const r = replayCapture(rec(goodRecords().map((x) => ({ ...x, status: null }))), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('status file: never recorded');
  });
  it('status copies naming another version only: fail naming the build', () => {
    const r = replayCapture(rec(goodRecords().map((x) => ({ ...x, status: status({ version: '2.1.319' }) }))), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain(`status file: no copy names version ${BUILD}`);
  });
  it('unreadable lines: fail, counted', () => {
    const r = replayCapture(rec(goodRecords(), { unreadable: 2 }), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('recording: 2 unreadable line(s)');
  });
  it('a drive that did not finish: fail', () => {
    const r = replayCapture(rec(goodRecords(), { finished: false }), BUILD);
    expect(r).toMatchObject({ pass: false, cwd: false });
    expect(r.output).toContain('drive: did not finish every step');
  });
  it('an event ccrc does not install: fail', () => {
    const r = replayCapture(rec([...goodRecords(), { kind: 'hook', event: 'Mystery', payload: {}, status: null }]), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('Mystery: not an event Overlord installs');
  });
  it('an output over the bound keeps its tail, and the verdict line stays last', () => {
    const records = [...goodRecords(), ...Array.from({ length: 400 }, (_, i) => hook('Stop', { session_id: i }))];
    const r = replayCapture(rec(records), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toHaveLength(BUILD_CAPTURE_OUTPUT_MAX);
    expect(outputOf(r).at(-1)).toBe('verdict: fail');
  });
});

// Builds from 2.1.330 (overlord wave 281, the coordinator's ruling: each row loosened keeps a positive floor). Measured on
// 2.1.330 to 2.1.332: the status file's copy taken at SessionStart has no `status` key yet (it is written about 60 ms later),
// and the statusline gives `context_window.used_percentage` as null until the build's first answer, then a number.
describe('replayCapture: the shapes of builds from 2.1.330, each with its floor', () => {
  const at = (records: CaptureRecord[], event: string, f: (r: CaptureRecord) => CaptureRecord): CaptureRecord[] =>
    records.map((r) => (r.kind === 'hook' && r.event === event ? f(r) : r));
  const noStatus = (r: CaptureRecord): CaptureRecord => { const s = { ...(r.status as Record<string, unknown>) }; delete s['status']; return { ...r, status: s }; };

  it('the SessionStart copy without a status key passes', () => {
    const r = replayCapture(rec(at(goodRecords(), 'SessionStart', noStatus)), BUILD);
    expect(r).toMatchObject({ pass: true, cwd: true });
  });
  it('only the SessionStart copy is excused: a later copy without a status key still fails, by name', () => {
    const r = replayCapture(rec(at(goodRecords(), 'Stop', noStatus)), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('Stop status file: status: missing');
  });
  it('only the copy at the session\'s start is excused: a SessionStart raised by /compact without a status key fails, by name', () => {
    const compact: CaptureRecord = noStatus(hook('SessionStart', { source: 'compact' }));
    const r = replayCapture(rec([...goodRecords(), compact]), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain(`#${goodRecords().length + 1} SessionStart status file: status: missing`);
  });
  it('the SessionStart copy is excused a missing key only: a status that is not a string still fails', () => {
    const r = replayCapture(rec(at(goodRecords(), 'SessionStart', (x) => ({ ...x, status: status({ status: 4 }) }))), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('SessionStart status file: status: not a string');
  });
  it('the floor: a recording where no copy carries status as a string fails, by name', () => {
    const records = [...goodRecords().filter((x) => x.kind === 'hook' && x.event === 'SessionStart').map(noStatus),
      ...goodRecords().filter((x) => !(x.kind === 'hook' && x.event === 'SessionStart')).map((x) => ({ ...x, status: null }))];
    const r = replayCapture(rec(records), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('status file: no copy carries status as a string');
  });

  it('a statusline whose used percentage is null passes beside one that carries a number', () => {
    const r = replayCapture(rec([statusline({ used_percentage: null }), ...goodRecords()]), BUILD);
    expect(r).toMatchObject({ pass: true, cwd: true });
  });
  it('the floor: null everywhere fails, by name', () => {
    const r = replayCapture(rec(goodRecords().map((x) => (x.kind === 'statusline' ? statusline({ used_percentage: null }) : x))), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('statusline: no copy carries context_window.used_percentage as a number');
  });
  it('the floor: a missing key everywhere fails, by name', () => {
    const r = replayCapture(rec(goodRecords().map((x) => (x.kind === 'statusline' ? statusline({}) : x))), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('statusline: no copy carries context_window.used_percentage as a number');
  });
  it.each([['a string', '5'], ['a boolean', true]])('a used percentage that is %s still fails, by name', (_n, v) => {
    const r = replayCapture(rec([statusline({ used_percentage: v }), ...goodRecords()]), BUILD);
    expect(r.pass).toBe(false);
    expect(r.output).toContain('statusline: context_window.used_percentage: not a number or null');
  });
  it('the 2.1.332 recording\'s shape, reduced: both null statuslines and the status-less SessionStart copy pass together', () => {
    const records = [...at(goodRecords(), 'SessionStart', noStatus), statusline({ used_percentage: null }), statusline({ used_percentage: null })];
    expect(replayCapture(rec(records), BUILD)).toMatchObject({ pass: true, cwd: true });
  });
});

describe('replayCapture: the output names the runner revision that judged it (overlord wave 281)', () => {
  it('one line, just before the verdict, on a pass and on a fail', () => {
    for (const r of [replayCapture(rec(goodRecords()), BUILD), replayCapture(rec(goodRecords(), { finished: false }), BUILD)]) {
      expect(outputOf(r).at(-2)).toBe(`runner: revision ${CAPTURE_RUNNER_REVISION}`);
      expect(captureRunnerRevisionOf(r.output)).toBe(CAPTURE_RUNNER_REVISION);
    }
  });
  it('an output cut to its tail keeps it', () => {
    const records = [...goodRecords(), ...Array.from({ length: 400 }, (_, i) => hook('Stop', { session_id: i }))];
    expect(captureRunnerRevisionOf(replayCapture(rec(records), BUILD).output)).toBe(CAPTURE_RUNNER_REVISION);
  });
});

describe('readCaptureRecords: the recording file\'s one reader', () => {
  const H = { kind: 'hook', event: 'Stop', payload: { a: 1 }, status: null };
  const S = { kind: 'statusline', payload: {}, status: { version: BUILD } };
  it('reads good lines and counts every bad one', () => {
    const text = [
      JSON.stringify(H), '', 'not json', '[1]', '"s"', JSON.stringify({ ...H, extra: 1 }), JSON.stringify({ kind: 'hook', payload: {}, status: null }),
      JSON.stringify({ kind: 'other', payload: {}, status: null }), JSON.stringify(S), JSON.stringify({ kind: 'hook', event: 4, payload: {}, status: null }),
    ].join('\n');
    expect(readCaptureRecords(text)).toEqual({ records: [H, S], unreadable: 7 });
  });
  it('a hook line may carry the recorder\'s answer (a string); any other answer, or one on a statusline, is not a record', () => {
    const A = { ...H, event: 'PermissionRequest', answer: 'allow' };
    const text = [JSON.stringify(A), JSON.stringify({ ...A, answer: 1 }), JSON.stringify({ ...S, answer: 'allow' })].join('\n');
    expect(readCaptureRecords(text)).toEqual({ records: [A], unreadable: 2 });
  });
  it('a line with no status key is not a record', () => {
    expect(readCaptureRecords(JSON.stringify({ kind: 'statusline', payload: {} }))).toEqual({ records: [], unreadable: 1 });
  });
  it('an empty file is no record and no bad line', () => { expect(readCaptureRecords('')).toEqual({ records: [], unreadable: 0 }); });
});

describe('the grammar names every hook event ccrc installs', () => {
  it('CAPTURE_EVENTS is install-session-hooks.sh\'s EVENTS_JSON plus PreToolUse, as sets', () => {
    const text = readFileSync(new URL('../../ccd/install-session-hooks.sh', import.meta.url), 'utf8');
    const m = /^EVENTS_JSON='(\[.*\])'$/m.exec(text);
    expect(m, 'the installer\'s EVENTS_JSON line').not.toBeNull();
    const installed = JSON.parse(m![1]!) as string[];
    expect([...new Set([...installed, 'PreToolUse'])].sort()).toEqual([...CAPTURE_EVENTS].sort());
    expect(Object.keys(HOOK_EVENT_RULES).sort()).toEqual([...CAPTURE_EVENTS].sort());
  });
});
