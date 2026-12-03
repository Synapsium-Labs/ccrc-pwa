// The Overlord's W0 spike (plan docs/superpowers/plans/2026-11-10-overlord/w0-spike.md, Tasks 2 and 3): the capture
// rig learns a launch profile, and gains four dependency-free stubs. Hermetic: no row starts Claude Code, names the
// real HOME, or touches any tmux server; the run-time verbs are run from rig.sh's own text with tmux stubbed. The
// helpers are this file's own, in the shape of delegation-rig.test.ts's (whose helpers are not exported).
import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { mkTmp } from './tmpHelpers.js';
import { launchRowOf } from '../src/continuity/launchProfile.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { CCD } from './ccdWsHelpers.js';

const RIG = path.resolve(__dirname, 'delegation-rig');
const LINUX = process.platform === 'linux';
const RIGSH = path.join(RIG, 'rig.sh');

const rigsh = (args: string[], env: NodeJS.ProcessEnv = {}): { status: number | null; stdout: string; stderr: string } => {
  const r = spawnSyncGroup('bash', [RIGSH, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 120_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};
/** A scenario file at <tmp>/<dir>/<name>.json: `{ steps, entries: [], ...top }`, so `top.steps` replaces `steps`. */
function scen(dir: string, name: string, steps: object[], top: object = {}): string {
  const d = path.join(mkTmp('ccrc-dlg-w0-'), dir);
  fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, `${name}.json`);
  fs.writeFileSync(f, JSON.stringify({ steps, entries: [], ...top }));
  return f;
}
/** A single-quoted space-separated list defined once in rig.sh, read from its source and never restated here. */
function rigList(name: string): string[] {
  const m = new RegExp(`^${name}='([^']*)'$`, 'm').exec(fs.readFileSync(RIGSH, 'utf8'));
  return m ? (m[1] as string).split(/\s+/).filter(Boolean) : [];
}
function firstEnvName(): string {
  const n = rigList('RIG_LAUNCH_ENV')[0];
  if (n === undefined) throw new Error('rig.sh defines no RIG_LAUNCH_ENV list');
  return n;
}
/** The text of rig.sh's own top-level definitions named here (a function, through its closing `}` line, or a `NAME=`
 *  line), so a row runs them without the case dispatch at its foot. */
function rigText(...names: string[]): string {
  const lines = fs.readFileSync(RIGSH, 'utf8').split('\n');
  return names.map((n) => {
    const i = lines.findIndex((l) => l.startsWith(`${n}() {`) || l.startsWith(`${n}=`));
    if (i < 0) throw new Error(`rig.sh defines no ${n}`);
    const first = lines[i] as string;
    if (!first.startsWith(`${n}() {`) || first.trimEnd().endsWith('}')) return first;
    const j = lines.indexOf('}', i);
    if (j < i) throw new Error(`rig.sh's ${n} does not close`);
    return lines.slice(i, j + 1).join('\n');
  }).join('\n');
}
const shq = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
/** The bypass spellings a scenario of the delegation corpus may never carry (the corpus test reads them too). */
const BYPASS_RE = /skip-permissions|bypassPermissions/;
/** A fixture HOME holding one executable "installed" build, as delegation-rig.test.ts's versionsHome makes it. */
function versionsHome(version: string): string {
  const home = mkTmp('ccrc-dlg-home-');
  const dir = path.join(home, '.local/share/claude/versions');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, version), '#!/bin/sh\nexit 0\n');
  fs.chmodSync(path.join(dir, version), 0o755);
  return home;
}
let cfg = '';
/** print-launch's line for a scenarios-overlord scenario carrying `launch`; sets `cfg` to that run root's config dir. */
function launchLine(launch: object, top: object = {}): string {
  const f = scen('scenarios-overlord', 'pl', [{ waitReady: 60 }], { launch, ...top });
  const root = path.join(mkTmp('ccrc-dlg-pl-'), 'ccrc-dlg-rig.t');
  cfg = path.join(root, 'fixhome', 'cfg');
  const r = rigsh(['print-launch', '2.1.290', f, root], { HOME: versionsHome('2.1.290') });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout;
}

describe('rig.sh: a scenario may carry a launch profile (W0 Task 2)', () => {
  it('check-scenario accepts a launch block whose flags and env names are on the lists', () => {
    const f = scen('scenarios-overlord', 'ok', [{ waitReady: 60 }],
      { launch: { args: ['--setting-sources', 'project', '--strict-mcp-config', '--model=opus', '--disable-slash-commands'],
        env: { [firstEnvName()]: 'x' } }, capS: 600, requests: true, mainMarker: 'You are (an interactive agent|Claude Code)' });
    expect(rigsh(['check-scenario', f]).status).toBe(0);
  }, 60_000);

  it.each([
    ['a flag off the list', { launch: { args: ['--no-such-flag'] } }],
    ['a value with no flag before it', { launch: { args: ['project'] } }],
    ['a value after a flag that takes none (F4)', { launch: { args: ['--strict-mcp-config', 'update'] } }],
    ['a second value after a flag (F4)', { launch: { args: ['--model', 'opus', 'install'] } }],
    ['a value after a --flag=value spelling (F4)', { launch: { args: ['--model=opus', 'update'] } }],
    ['a value spelled onto a flag that takes none (F4)', { launch: { args: ['--strict-mcp-config=update'] } }],
    ['a flag that takes a value, last (F4)', { launch: { args: ['--model'] } }],
    ['a flag that takes a value, followed by a flag (F4)', { launch: { args: ['--model', '--strict-mcp-config'] } }],
    ['a mainMarker that is not a string (F2)', { mainMarker: 7 }],
    ['a mainMarker of two lines (F2)', { mainMarker: 'a\nb' }],
    ['a mainMarker that is no regular expression (M1)', { mainMarker: '(' }],
    ['a mainMarker whose quantifier is out of order (M1)', { mainMarker: 'a{2,1}' }],
    ['a reserved env name', { launch: { env: { HOME: '/x' } } }],
    ['an ANTHROPIC_ name', { launch: { env: { ANTHROPIC_BASE_URL: 'http://x' } } }],
    ['an env name off the list', { launch: { env: { NOT_ON_THE_LIST: 'x' } } }],
    ['an unknown launch key', { launch: { argv: [] } }],
    ['an absolute file path', { launch: { files: [{ in: 'repo', path: '/etc/x', text: '' }] } }],
    ['a .. segment', { launch: { files: [{ in: 'cfg', path: 'a/../../x', text: '' }] } }],
    ['a file target that is neither cfg nor repo', { launch: { files: [{ in: 'home', path: 'x', text: '' }] } }],
    ['a capS over 5400', { capS: 5401 }],
    ['a capS under 60', { capS: 59 }],
    ['a relaunch mode that is not fresh or fork', { steps: [{ relaunch: { mode: 'other' } }] }],
    ['a sessionsSnap name with a slash', { steps: [{ sessionsSnap: 'a/b' }] }],
  ])('check-scenario refuses %s, exit 2', (_w, top) => {
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'bad', [{ waitReady: 60 }], top)]).status).toBe(2);
  }, 60_000);

  it('check-scenario accepts the three relaunch forms and a sessionsSnap step', () => {
    const f = scen('scenarios-overlord', 'rl', [{ relaunch: true }, { relaunch: { mode: 'fresh' } }, { relaunch: { mode: 'fork' } },
      { sessionsSnap: 'before-compact' }]);
    expect(rigsh(['check-scenario', f]).status).toBe(0);
  }, 60_000);

  // check-scenario compiles the marker as the mock will, and the marker reaches node through the file, never as an argument
  // node could read as an option of its own: scenario text never runs code (review 1789 F1).
  it('a mainMarker spelled as node\'s --import runs nothing: the module that would write a file is never loaded (F1)', () => {
    const t = mkTmp('ccrc-dlg-mark-');
    const proof = path.join(t, 'proof.txt');
    const mod = path.join(t, 'ran.mjs');
    fs.writeFileSync(mod, `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(proof)}, 'ran');\n`);
    const marker = `--import=${pathToFileURL(mod).href}`;
    expect(marker.length, 'the premise: within the marker\'s 200 characters').toBeLessThanOrEqual(200);
    const r = rigsh(['check-scenario', scen('scenarios-overlord', 'imp', [{ waitReady: 60 }], { mainMarker: marker })]);
    expect(fs.existsSync(proof), 'the module ran').toBe(false);
    expect(r.status, 'a valid regular expression, accepted as one').toBe(0);
  }, 60_000);

  it.each([
    ['--title=(', 2],
    ['-x', 0],
  ])('a mainMarker %s, which starts with a dash, is compiled as the regular expression it is: exit %s (F1)', (marker, code) => {
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'dash', [{ waitReady: 60 }], { mainMarker: marker })]).status).toBe(code);
  }, 60_000);

  // D-8203's exception is the rig's own rule, not only the corpus test's (F3): a bypass anywhere in the scenario's text, in a
  // flag, a --settings value or a file the scenario writes, passes only for a file in the rig's own scenarios-overlord.
  const SETTINGS_BYPASS = '{"permissions":{"defaultMode":"bypassPermissions"}}';
  it.each([
    ['the flag', { launch: { args: ['--dangerously-skip-permissions'] } }],
    ['the permission mode', { launch: { args: ['--permission-mode', 'bypassPermissions'] } }],
    ['the permission mode in one argument', { launch: { args: ['--permission-mode=bypassPermissions'] } }],
    ['the settings mode', { launch: { settings: { permissions: { defaultMode: 'bypassPermissions' } } } }],
    ['an inline --settings value', { launch: { args: ['--settings', SETTINGS_BYPASS] } }],
    ['a settings file the scenario writes', { launch: { args: ['--settings', '@RIG_REPO@/.w0/p.json'],
      files: [{ in: 'repo', path: '.w0/p.json', text: SETTINGS_BYPASS }] } }],
    ['an overwrite of the fixture\'s settings', { launch: { files: [{ in: 'cfg', path: 'settings.json', text: SETTINGS_BYPASS }] } }],
  ])('a bypass by %s is refused outside the rig\'s own scenarios-overlord, whatever the directory is called (F3)', (_w, top) => {
    for (const dir of ['scenarios', 'scenarios-overlord', 'server/test/delegation-rig/scenarios-overlord'])
      expect(rigsh(['check-scenario', scen(dir, 'b', [{ waitReady: 60 }], top)]).status, dir).toBe(2);
  }, 60_000);

  it('a bypass spelled through a JSON escape is refused too: the check reads the parsed strings (F3)', () => {
    const f = scen('scenarios-overlord', 'esc', [{ waitReady: 60 }], { launch: { args: ['--permission-mode', 'BYPASS'] } });
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('BYPASS', 'bypass\\u0050ermissions'));
    expect(fs.readFileSync(f, 'utf8')).not.toMatch(BYPASS_RE);
    expect(rigsh(['check-scenario', f]).status).toBe(2);
  }, 60_000);

  // Claude Code parses a --settings value, an --agents value and a settings file as JSON itself, so a bypass escaped INSIDE
  // such a string survives one decoding of the scenario: the check decodes every string that is JSON again (review 1787 F1).
  const NESTED = '{"permissions":{"defaultMode":"bypass\\u0050ermissions"}}';
  it.each([
    ['an inline --settings value', { launch: { args: ['--settings', NESTED] } }],
    ['an overwrite of the fixture\'s settings', { launch: { files: [{ in: 'cfg', path: 'settings.json', text: NESTED }] } }],
    ['a --settings file the scenario writes', { launch: { args: ['--settings', '@RIG_REPO@/.w0/p.json'],
      files: [{ in: 'repo', path: '.w0/p.json', text: NESTED }] } }],
    ['an --agents permissionMode', { launch: { args: ['--agents',
      '{"r":{"description":"x","prompt":"x","permissionMode":"bypass\\u0050ermissions"}}'] } }],
  ])('a bypass escaped inside a JSON string, by %s, is refused outside the rig\'s own scenarios-overlord (F1)', (_w, top) => {
    const f = scen('scenarios', 'nested', [{ waitReady: 60 }], top);
    expect(fs.readFileSync(f, 'utf8'), 'the premise: one decoding does not show it').not.toMatch(BYPASS_RE);
    expect(rigsh(['check-scenario', f]).status).toBe(2);
  }, 60_000);

  it('a bypass spelled in a key, through a JSON escape, is refused: the check reads the keys too (M2)', () => {
    const f = scen('scenarios', 'key', [{ waitReady: 60 }], { launch: { settings: { permissions: { KEYX: true } } } });
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('KEYX', 'bypass\\u0050ermissions'));
    expect(fs.readFileSync(f, 'utf8').toLowerCase().replace(/\\/g, '')).not.toMatch(/bypasspermissions/);
    expect(rigsh(['check-scenario', f]).status).toBe(2);
  }, 60_000);

  // A shell script a scenario writes unescapes `\P` to `P` when it runs; the raw text, lower-cased with every backslash
  // removed, is read for both spellings too, outside the rig's own scenarios-overlord (review 1787 F1).
  it.each([
    ['--permission-mode bypass\\Permissions', 'the permission mode'],
    ['--dangerously-skip\\-permissions', 'the flag'],
  ])('a bypass that only a shell would unescape, %s (%s), is refused outside the rig\'s own scenarios-overlord (F1)', (spelled) => {
    const f = scen('scenarios', 'raw', [{ waitReady: 60 }],
      { launch: { files: [{ in: 'repo', path: '.w0/run.sh', text: `#!/bin/sh\nexec true ${spelled}\n`, exec: true }] } });
    expect(JSON.parse(fs.readFileSync(f, 'utf8')).launch.files[0].text, 'the premise: the decoded text hides it').not.toMatch(
      /bypass[-_ ]?permissions|dangerously[-_ ]?skip[-_ ]?permissions/i);
    expect(rigsh(['check-scenario', f]).status).toBe(2);
  }, 60_000);

  /** The premise of a row below: what the scan read before review 1789 F2 hides the bypass. Every string and key once
   *  decoded, and the raw text lower-cased with every backslash removed, carry no spelling of it. */
  function hiddenFromTheOldScan(f: string): void {
    const raw = fs.readFileSync(f, 'utf8');
    const texts = (v: unknown): string[] => typeof v === 'string' ? [v]
      : v !== null && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...texts(x)]) : [];
    expect(texts(JSON.parse(raw)).filter((s) => /bypass[-_ ]?permissions|dangerously[-_ ]?skip[-_ ]?permissions/i.test(s)),
      'the premise: no decoded string shows it').toEqual([]);
    expect(raw.toLowerCase().replace(/\\/g, ''), 'the premise: the raw text without backslashes hides it')
      .not.toMatch(/bypasspermissions|dangerously-skip-permissions/);
  }
  // YAML (a subagent file's frontmatter) and a settings file that is not strict JSON keep escapes of their own, which no
  // JSON decoding undoes: the check decodes \xHH, \uHHHH and \UHHHHHHHH and joins a backslash-newline continuation, in every
  // string and in the raw text, before it looks (review 1789 F2).
  const frontmatter = (mode: string): string => `---\nname: r\ndescription: x\npermissionMode: ${mode}\n---\nx\n`;
  const YAML_FORMS: [string, string][] = [
    ['a \\x escape', '"bypass\\x50ermissions"'],
    ['a \\u escape', '"bypass\\u0050ermissions"'],
    ['a \\U escape', '"bypass\\U00000050ermissions"'],
    ['a line continuation', '"bypass\\\n    Permissions"'],
  ];
  it.each(YAML_FORMS.flatMap(([w, mode]) => [[w, '.claude/agents/r.md', 'repo', mode], [w, 'agents/r.md', 'cfg', mode]]))(
    'a subagent file\'s permissionMode spelled with %s, at %s, is refused outside the rig\'s own scenarios-overlord (F2)',
    (_w, p, where, mode) => {
      const text = frontmatter(mode as string);
      expect(parseYaml((text.split('---\n')[1]) as string).permissionMode, 'the premise: YAML reads the bypass').toBe('bypassPermissions');
      const f = scen('scenarios', 'yaml', [{ waitReady: 60 }], { launch: { files: [{ in: where, path: p, text }] } });
      hiddenFromTheOldScan(f);
      expect(rigsh(['check-scenario', f]).status).toBe(2);
    }, 60_000);

  it.each([
    ['a comment', '{\n  // the mode\n  "permissions": {"defaultMode": "bypass\\u0050ermissions"}\n}\n'],
    ['a trailing comma', '{"permissions": {"defaultMode": "bypass\\u0050ermissions",},}'],
    ['single quotes', '{\'permissions\': {\'defaultMode\': \'bypass\\u0050ermissions\'}}'],
    ['unquoted keys', '{permissions: {defaultMode: "bypass\\x50ermissions"}}'],
  ])('a settings file that is not strict JSON, with %s and the mode escaped, is refused outside the rig\'s own scenarios-overlord (F2)',
    (_w, text) => {
      expect(() => JSON.parse(text), 'the premise: no strict JSON reader decodes it').toThrow();
      const f = scen('scenarios', 'loose', [{ waitReady: 60 }], { launch: { files: [{ in: 'cfg', path: 'settings.json', text }] } });
      hiddenFromTheOldScan(f);
      expect(rigsh(['check-scenario', f]).status).toBe(2);
    }, 60_000);

  // A continuation's newline is a JSON `\n` escape until a JSON decoding makes it one, so a continuation two JSON levels
  // down is found only by a scan that decodes two levels: the row holds BYPASS_JSON_DEPTH at 2 or more (review 1789 M-a).
  it('a bypass two JSON levels deep is refused, so the scan decodes at least two levels (M-a)', () => {
    const inner = JSON.stringify({ permissions: { defaultMode: 'bypass\\\n  Permissions' } });
    const outer = JSON.stringify({ env: { W0_X: inner } });
    const f = scen('scenarios', 'deep', [{ waitReady: 60 }], { launch: { files: [{ in: 'cfg', path: 'settings.json', text: outer }] } });
    hiddenFromTheOldScan(f);
    expect(rigsh(['check-scenario', f]).status).toBe(2);
  }, 60_000);

  // The raw text is read as well as the parse: a duplicate key the parse drops (jq and the mock keep the last) still shows.
  it('a bypass under a key a later duplicate hides from the parse is refused outside the rig\'s own scenarios-overlord: the raw text is read', () => {
    const d = path.join(mkTmp('ccrc-dlg-w0-'), 'scenarios');
    fs.mkdirSync(d, { recursive: true });
    const f = path.join(d, 'dup.json');
    fs.writeFileSync(f, '{"steps":[{"waitReady":60}],"entries":[],"launch":{"args":["--dangerously-skip-permissions"]},"launch":{"args":[]}}');
    expect(JSON.parse(fs.readFileSync(f, 'utf8')).launch.args, 'the premise: the parse keeps the clean one').toEqual([]);
    expect(rigsh(['check-scenario', f]).status).toBe(2);
  }, 60_000);

  // The scan answers found, not found, or could not look; the last refuses, so an error never reads as a clean scenario.
  it('a scan that cannot run refuses the scenario: with BYPASS_JSON_DEPTH unreadable, an escaped bypass is still refused', () => {
    const d = mkTmp('ccrc-dlg-w0-scan-');
    const src = fs.readFileSync(RIGSH, 'utf8');
    expect(src, 'the premise: rig.sh sets the depth on one line').toMatch(/^BYPASS_JSON_DEPTH=4$/m);
    fs.writeFileSync(path.join(d, 'rig.sh'), src.replace(/^BYPASS_JSON_DEPTH=4$/m, 'BYPASS_JSON_DEPTH=not-a-number'));
    const f = scen('scenarios', 'esc', [{ waitReady: 60 }], { launch: { args: ['--permission-mode', 'BYPASS'] } });
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('BYPASS', 'bypass\\u0050ermissions'));
    const run = (sh: string): number | null => spawnSyncGroup('bash', [sh, 'check-scenario', f], { encoding: 'utf8', timeout: 120_000 }).status;
    expect(run(RIGSH), 'the control: the rig as committed refuses it').toBe(2);
    expect(run(path.join(d, 'rig.sh'))).toBe(2);
  }, 60_000);

  // A backslash before ANY line terminator continues the line: JSON5's strings are JavaScript's, which join a lone CR,
  // U+2028 and U+2029 as well as LF and CRLF (review 1790 F2).
  it.each([
    ['a lone CR', '\r'],
    ['U+2028', '\u2028'],
    ['U+2029', '\u2029'],
  ])('a settings file whose mode continues past a backslash and %s is refused outside the rig\'s own scenarios-overlord (F2)', (_w, brk) => {
    const text = `{permissions: {defaultMode: "bypass\\${brk}Permissions"}}`;
    expect(() => JSON.parse(text), 'the premise: no strict JSON reader decodes it').toThrow();
    const f = scen('scenarios', 'brk', [{ waitReady: 60 }], { launch: { files: [{ in: 'cfg', path: 'settings.json', text }] } });
    hiddenFromTheOldScan(f);
    expect(rigsh(['check-scenario', f]).status).toBe(2);
  }, 60_000);

  // Every jq read of a scenario answers for its LAST JSON document, while load_launch reads them all, so a scenario file
  // is exactly one document or it is refused (review 1790 F1).
  it('a scenario file of two JSON documents is refused: the first one\'s reserved env name and bypass would reach the run unchecked (F1)', () => {
    const d = path.join(mkTmp('ccrc-dlg-w0-'), 'scenarios');
    fs.mkdirSync(d, { recursive: true });
    const file = (name: string, docs: object[]): string => {
      const f = path.join(d, name);
      fs.writeFileSync(f, docs.map((x) => JSON.stringify(x)).join('\n') + '\n');
      return f;
    };
    const first = { steps: [{ waitReady: 60 }], entries: [], launch: { env: { HOME: '/x' },
      files: [{ in: 'repo', path: '.claude/agents/r.md', text: frontmatter('"bypass\\\n  Permissions"') }] } };
    const last = { steps: [{ waitReady: 60 }], entries: [], settleS: '' };
    expect(rigsh(['check-scenario', file('first.json', [first])]).status, 'the premise: the first alone is refused').toBe(2);
    expect(rigsh(['check-scenario', file('two.json', [first, last])]).status).toBe(2);
  }, 60_000);

  it('the force-hook arm differs from its control only by FORCE and a paneSnap, and pins no setting source, so ccrc\'s hook is loaded (M6)', () => {
    const read = (n: string): Record<string, any> => JSON.parse(fs.readFileSync(path.join(RIG, 'scenarios-overlord', `${n}.json`), 'utf8'));
    const hook = read('ov-subagent-model-force-hook');
    const control = read('ov-subagent-model');
    expect(hook.launch.env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE).toBe('1');
    expect(control.launch.env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE).toBeUndefined();
    expect((hook.launch.args as string[]).filter((a) => /^--setting(s|-sources)\b/.test(a))).toEqual([]);
    const strip = (s: Record<string, any>): Record<string, any> => {
      const c = structuredClone(s);
      delete c.scenario;
      delete c.launch.env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE;
      c.steps = (c.steps as object[]).filter((x) => !('paneSnap' in x));
      return c;
    };
    expect(strip(hook)).toEqual(strip(control));
  });

  it('the committed ov-door, which carries a bypass, passes where it sits and through a link to it; a copy elsewhere is refused (F3)', () => {
    const door = path.join(RIG, 'scenarios-overlord', 'ov-door.json');
    expect(fs.readFileSync(door, 'utf8'), 'the premise: ov-door carries a bypass').toMatch(BYPASS_RE);
    expect(rigsh(['check-scenario', door]).status).toBe(0);
    const d = path.join(mkTmp('ccrc-dlg-w0-'), 'server/test/delegation-rig/scenarios-overlord');
    fs.mkdirSync(d, { recursive: true });
    fs.copyFileSync(door, path.join(d, 'ov-door.json'));
    expect(rigsh(['check-scenario', path.join(d, 'ov-door.json')]).status, 'a copy').toBe(2);
    fs.symlinkSync(door, path.join(d, 'link.json'));
    expect(rigsh(['check-scenario', path.join(d, 'link.json')]).status, 'a link to the committed file is that file').toBe(0);
  }, 60_000);

  it('no file in the delegation corpus names a bypass flag', () => {
    for (const f of fs.readdirSync(path.join(RIG, 'scenarios')))
      expect(fs.readFileSync(path.join(RIG, 'scenarios', f), 'utf8')).not.toMatch(BYPASS_RE);
  });

  it('every committed scenarios-overlord file passes check-scenario and names both main-thread prompt shapes in mainMarker (F2)', () => {
    const dir = path.join(RIG, 'scenarios-overlord');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) {
      expect(rigsh(['check-scenario', path.join(dir, f)]).status, f).toBe(0);
      const marker: unknown = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).mainMarker;
      expect(typeof marker, f).toBe('string');
      // The opening of the main thread's system prompt before 2.1.322 and on it (results note, Task 4).
      for (const shape of ['You are an interactive agent', 'You are an agent working with the user'])
        expect(new RegExp(marker as string).test(shape), `${f}: ${shape}`).toBe(true);
    }
  }, 600_000);

  it('the config-load scenarios approve the tail of the key rig_key makes, so a change to it fails here, not as a dialog mid-run (F16)', () => {
    const key = spawnSyncGroup('bash', ['-c', `${rigText('rig_key')}\nrig_key`], { encoding: 'utf8', timeout: 60_000 }).stdout;
    expect(key).toMatch(/^sk-ant-api03-/);
    for (const f of ['ov-config-load.json', 'ov-config-load-pinned.json']) {
      const s = JSON.parse(fs.readFileSync(path.join(RIG, 'scenarios-overlord', f), 'utf8'));
      const cj = (s.launch.files as Array<{ path: string; text: string }>).find((x) => x.path === '.claude.json');
      expect(cj, f).toBeDefined();
      expect(JSON.parse(cj!.text).customApiKeyResponses.approved, f).toEqual([key.slice(-20)]);
    }
  }, 60_000);

  it('launch_cmd quotes a launch value and substitutes only the five placeholders', () => {
    const line = launchLine({ args: ['--settings', '@RIG_CFG@/p.json; touch x'], env: { [firstEnvName()]: 'a b; touch y' } });
    expect(line).toContain(`${cfg}/p.json\\;\\ touch\\ x`);
    expect(line).toContain(`${firstEnvName()}=a\\ b\\;\\ touch\\ y`);
    expect(line).not.toMatch(/@RIG_[A-Z]+@/);
  }, 60_000);

  it('print-launch carries every checked flag, value and env name onto the command line (Review Focus 1)', () => {
    const env = { [firstEnvName()]: '@RIG_ROOT@/logs/emit.ndjson' };
    const line = launchLine({ args: ['--setting-sources', 'project', '--strict-mcp-config'], env });
    expect(line).toContain(' --setting-sources project --strict-mcp-config');
    expect(line).toContain(`${firstEnvName()}=${path.dirname(path.dirname(cfg))}/logs/emit.ndjson`);
  }, 60_000);

  it('cmd_setup merges launch.settings over the fixture and appends hooks, so ccrc\'s own hook stays; files land under cfg and repo', () => {
    launchLine({
      settings: { env: { W0_X: '1' }, hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node @RIG_STUBS@/emit-context.mjs' }] }] } },
      files: [{ in: 'cfg', path: 'skills/w0/SKILL.md', text: 'canary @RIG_REPO@' }, { in: 'repo', path: 'CLAUDE.md', text: 'W0', exec: true }],
    });
    const s = JSON.parse(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8'));
    expect(s.env).toMatchObject({ DISABLE_AUTOUPDATER: '1', W0_X: '1' });
    const ss = JSON.stringify(s.hooks.SessionStart);
    expect(ss).toContain('/session-hook.sh');
    expect(ss).toContain(`node ${RIG}/stubs/emit-context.mjs`);
    expect(s.permissions.defaultMode).toBe('default');
    const root = path.dirname(path.dirname(cfg));
    expect(fs.readFileSync(path.join(cfg, 'skills/w0/SKILL.md'), 'utf8')).toBe(`canary ${root}/repo`);
    expect(fs.statSync(path.join(root, 'repo/CLAUDE.md')).mode & 0o111).not.toBe(0);
  }, 60_000);

  it('a launch file path may name @RIG_PROJECT@, the project directory Claude Code derives from the fixture repo; cfg2 files wait for swapConfig', () => {
    launchLine({ files: [{ in: 'cfg', path: 'projects/@RIG_PROJECT@/memory/MEMORY.md', text: 'W0-MEM-A' },
      { in: 'cfg2', path: 'projects/@RIG_PROJECT@/memory/MEMORY.md', text: 'W0-MEM-B' }] });
    const root = path.dirname(path.dirname(cfg));
    const project = path.join(root, 'repo').replace(/[^A-Za-z0-9]/g, '-');
    expect(fs.readFileSync(path.join(cfg, 'projects', project, 'memory/MEMORY.md'), 'utf8')).toBe('W0-MEM-A');
    expect(fs.existsSync(path.join(root, 'fixhome/cfg2')), 'cfg2 is written by swapConfig, never at setup').toBe(false);
  }, 60_000);

  it.each([
    ['a placeholder other than @RIG_PROJECT@ in a path', { launch: { files: [{ in: 'cfg', path: 'projects/@RIG_ROOT@/x', text: '' }] } }],
    ['a paneSnap name with a slash', { steps: [{ paneSnap: 'a/b' }] }],
  ])('check-scenario refuses %s, exit 2', (_w, top) => {
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'bad2', [{ waitReady: 60 }], top)]).status).toBe(2);
  }, 60_000);

  it('check-scenario accepts a paneSnap step and a cfg2 file', () => {
    const f = scen('scenarios-overlord', 'ps', [{ paneSnap: 'after-model' }], { launch: { files: [{ in: 'cfg2', path: 'CLAUDE.md', text: 'x' }] } });
    expect(rigsh(['check-scenario', f]).status).toBe(0);
  }, 60_000);

  it('print-launch bounds the binary by the scenario\'s capS, and by 1200 s without one (F10)', () => {
    expect(launchLine({ args: ['--strict-mcp-config'] }, { capS: 600 })).toMatch(/timeout -k 10 600 /);
    expect(launchLine({ args: ['--strict-mcp-config'] })).toMatch(/timeout -k 10 1200 /);
  }, 60_000);

  it('a launch file may be a link under the run root and a file under the root itself (W1 sandbox Task 1)', () => {
    launchLine({ files: [
      { in: 'root', path: 'fixhome/.cc-sessions/staged/SKILL.md', text: 'W0-STAGED @RIG_REPO@' },
      { in: 'repo', path: '.claude/skills/staged', link: '@RIG_ROOT@/fixhome/.cc-sessions/staged' },
      { in: 'root', path: 'CLAUDE.md', text: 'W0-PARENT' },
    ] });
    const root = path.dirname(path.dirname(cfg));
    const link = path.join(root, 'repo/.claude/skills/staged');
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readlinkSync(link)).toBe(path.join(root, 'fixhome/.cc-sessions/staged'));
    expect(fs.readFileSync(path.join(link, 'SKILL.md'), 'utf8')).toBe(`W0-STAGED ${root}/repo`);
    expect(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8')).toBe('W0-PARENT');
  }, 60_000);

  it.each([
    ['a link outside the run root', { in: 'repo', path: 'x', link: '/etc' }],
    ['a link through ..', { in: 'repo', path: 'x', link: '@RIG_ROOT@/../x' }],
    ['a link that also carries text', { in: 'repo', path: 'x', link: '@RIG_ROOT@/x', text: 'y' }],
    ['a link that is executable', { in: 'repo', path: 'x', link: '@RIG_ROOT@/x', exec: true }],
    ['a file in an unknown place', { in: 'home', path: 'x', text: 'y' }],
  ])('check-scenario refuses %s, exit 2 (W1 sandbox Task 1)', (_w, file) => {
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'badlink', [{ waitReady: 60 }], { launch: { files: [file] } })]).status).toBe(2);
  }, 60_000);

  it('--remote-control takes one value on a launch (W1 sandbox Task 1, M6)', () => {
    expect(launchLine({ args: ['--remote-control', 'w0-rc'] })).toMatch(/ --remote-control w0-rc/);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'rcbare', [{ waitReady: 60 }], { launch: { args: ['--remote-control'] } })]).status).toBe(2);
  }, 60_000);

  it('--plugin-dir takes one value on a launch (Kit wave 0)', () => {
    expect(launchLine({ args: ['--plugin-dir', '@RIG_ROOT@/kit-store/kit-pkg'] })).toContain(
      ` --plugin-dir ${path.dirname(path.dirname(cfg))}/kit-store/kit-pkg`);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'pdbare', [{ waitReady: 60 }], { launch: { args: ['--plugin-dir'] } })]).status).toBe(2);
  }, 60_000);

  it('--debug-file takes one value on a launch (Kit wave 4)', () => {
    expect(launchLine({ args: ['--debug-file', '@RIG_ROOT@/logs/claude-debug.txt'] })).toContain(
      ` --debug-file ${path.dirname(path.dirname(cfg))}/logs/claude-debug.txt`);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'dfbare', [{ waitReady: 60 }], { launch: { args: ['--debug-file'] } })]).status).toBe(2);
  }, 60_000);

  it('the usage names print-launch, and the header still ends on its last line', () => {
    const r = rigsh(['bogus']);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('rig.sh print-launch <version> <scenario.json> <root>');
    expect(r.stderr).toContain('(and a box with no /proc, where that cannot be measured, keeps them)');
    expect(r.stderr).not.toContain('set -euo pipefail');
  }, 60_000);
});

// Kit wave 0 (plan docs/superpowers/plans/2026-11-29-kit-w0-launch-measurements.md, Task 1): five launches of one fixture,
// each planting the same canaries, so a canary's cell differs between scenarios only by what the launch switched off or
// added. The rows read the committed files; none starts Claude Code.
const KIT_SCENARIOS = ['kit-baseline', 'kit-sources-project', 'kit-plugin-override', 'kit-plugin-dir', 'kit-strict-mcp'] as const;
/** Each scenario's launch, less the permission bypass every one of them carries once (the plan's launch table). */
const KIT_LAUNCH: Record<(typeof KIT_SCENARIOS)[number], string[]> = (() => {
  const override = ['--settings', '{"enabledPlugins":{"rig-plugin@rig-market":false}}'];
  const dir = [...override, '--plugin-dir', '@RIG_ROOT@/kit-store/kit-pkg'];
  return {
    'kit-baseline': [],
    'kit-sources-project': ['--setting-sources', 'project'],
    'kit-plugin-override': override,
    'kit-plugin-dir': dir,
    'kit-strict-mcp': [...dir, '--strict-mcp-config', '--mcp-config', '@RIG_ROOT@/kit-store/kit-pkg/.mcp.json'],
  };
})();
/** The canaries a scenario plants itself. ccrc's own hook (CCRC-HOOK) is not among them: it is the registration the rig's
 *  setup makes with ccrc's own installer, read from the hook capture arm, so a scenario never writes it (⟦D:kit-w0-ccrc-hook-no-token⟧). */
const KIT_CANARIES = ['PLUGIN-SKILL', 'PLUGIN-AGENT', 'PLUGIN-HOOK', 'PLUGIN-MCP', 'USER-SKILL', 'USER-AGENT', 'USER-MCP',
  'USER-HOOK', 'LANE-ENV', 'STATUS', 'REPO-HOOK', 'REPO-SKILL', 'REPO-AGENT', 'KIT-SKILL', 'KIT-AGENT', 'KIT-HOOK', 'KIT-MCP']
  .map((c) => `KIT-W0-${c}-CANARY`);
/** The marketplace's source copy of the plugin, which mirrors the installed cache file for file (a row holds that). */
const MARKET = 'rig-market/rig-plugin/';
const CACHE = 'fixhome/cfg/plugins/cache/rig-market/rig-plugin/0.0.1/';
type KitFile = { in: string; path: string; text?: string; link?: string };
/** Where apply_launch_files writes a launch file, relative to the run root, for each `in` (rig.sh's cmd_setup layout). */
const LAUNCH_FILE_BASE: Record<string, string> = { root: '', cfg: 'fixhome/cfg', cfg2: 'fixhome/cfg2', repo: 'repo' };
/** The fixture config's settings file, before and after a swapConfig: the file ccrc's installer registers its hook in. */
const FIXTURE_SETTINGS = ['fixhome/cfg/settings.json', 'fixhome/cfg2/settings.json'];
/** The launch files whose normalised destination is the fixture's settings file, whatever their `in` and spelling. */
const writesFixtureSettings = (files: KitFile[]): KitFile[] => files.filter((x) =>
  FIXTURE_SETTINGS.includes(path.posix.normalize(path.posix.join(LAUNCH_FILE_BASE[x.in] ?? `<${x.in}>`, x.path))));
const readKit = (n: string): Record<string, any> => JSON.parse(fs.readFileSync(path.join(RIG, 'scenarios-overlord', `${n}.json`), 'utf8'));

describe('the kit scenarios (Kit wave 0)', () => {
  it('wait_ready reads the bypass footer of ccd\'s launch as ready, and a pane with no footer as not ready (⟦D:kit-w0-wait-ready-bypass⟧)', () => {
    const ready = (paneText: string): number | null => spawnSyncGroup('bash', ['-c',
      `${rigText('wait_ready')}\npane() { printf '%s\\n' ${shq(paneText)}; }\nwait_ready 1`], { encoding: 'utf8', timeout: 60_000 }).status;
    expect(ready('❯ \n  w0 status\n  ⏵⏵ bypass permissions on (shift+tab to cycle)')).toBe(0);
    expect(ready('❯ \n  ? for shortcuts'), 'the older footer still reads ready').toBe(0);
    expect(ready('  WARNING: Claude Code running in Bypass Permissions mode\n  ❯ No, exit\n    Yes, I accept')).toBe(1);
  }, 60_000);

  it('the kit scenarios share one canary set and pass check-scenario', () => {
    const base = readKit('kit-baseline');
    const strip = (s: Record<string, any>): Record<string, any> => {
      const c = structuredClone(s);
      delete c.scenario;
      delete c.launch.args;
      return c;
    };
    for (const n of KIT_SCENARIOS) {
      const f = path.join(RIG, 'scenarios-overlord', `${n}.json`);
      expect(fs.existsSync(f), n).toBe(true);
      expect(rigsh(['check-scenario', f]).status, n).toBe(0);
      const s = readKit(n);
      expect(s.scenario, n).toBe(n);
      expect(s.mainMarker, n).toBe('You are (an interactive agent|an agent working with the user|Claude Code)');
      expect([s.requests, s.timing], n).toEqual([true, true]);
      const args = s.launch.args as string[];
      expect(args.filter((a) => BYPASS_RE.test(a)), `${n}: the bypass ccd's launch carries, once`).toHaveLength(1);
      expect(args.filter((a) => !BYPASS_RE.test(a)), n).toEqual(KIT_LAUNCH[n]);
      // One fixture: the scenarios differ by their launch alone.
      expect(strip(s), n).toEqual(strip(base));
      // One scan of the whole scenario (launch, steps, entries, default and the rest), less the marketplace's source
      // copy of the plugin, which a row below holds to the installed cache: each canary is planted exactly once.
      const scanned = structuredClone(s);
      scanned.launch.files = (s.launch.files as KitFile[]).filter((x) => !x.path.startsWith(MARKET));
      const planted = JSON.stringify(scanned);
      for (const c of KIT_CANARIES) expect(planted.split(c).length - 1, `${n}: ${c}`).toBe(1);
      expect(planted, `${n}: no canary outside the set`).not.toMatch(/KIT-W0-(?!(?:[A-Z]+-)+CANARY)/);
      expect((planted.match(/KIT-W0-[A-Z-]+?-CANARY/g) ?? []).sort(), n).toEqual([...KIT_CANARIES].sort());
    }
  });

  it('the marketplace copy of rig-plugin mirrors the installed cache file for file, so the plugin canaries count once', () => {
    const files = readKit('kit-baseline').launch.files as KitFile[];
    const market = new Map(files.filter((x) => x.path.startsWith(MARKET)).map((x) => [x.path.slice(MARKET.length), x.text]));
    const cache = new Map(files.filter((x) => x.path.startsWith(CACHE)).map((x) => [x.path.slice(CACHE.length), x.text]));
    expect(market.size).toBeGreaterThan(0);
    expect([...market.entries()].sort()).toEqual([...cache.entries()].sort());
  });

  it('ccrc\'s own hook stays the installer\'s: no kit scenario\'s launch file lands on the fixture\'s settings file, by any `in` or spelling, and none names the session hook (⟦D:kit-w0-ccrc-hook-no-token⟧)', () => {
    for (const n of KIT_SCENARIOS) {
      const s = readKit(n);
      expect(writesFixtureSettings(s.launch.files as KitFile[]), n).toEqual([]);
      expect(JSON.stringify(s), n).not.toContain('session-hook.sh');
    }
  });

  it.each([
    ['under the run root', { in: 'root', path: 'fixhome/cfg/settings.json', text: '{}' }],
    ['with a ./ segment under the config', { in: 'cfg', path: './settings.json', text: '{}' }],
    ['under the swapped config', { in: 'cfg2', path: 'settings.json', text: '{}' }],
  ])('the settings-file guard catches a launch file that check-scenario accepts %s (review 4333 F4)', (_w, file) => {
    const base = readKit('kit-baseline');
    // A copy outside the rig's own directory, so without the permission bypass, which check-scenario refuses there.
    const launch = { ...base.launch, args: [], files: [...base.launch.files, file] };
    const f = scen('scenarios-overlord', 'hookover', base.steps, { ...base, launch });
    expect(rigsh(['check-scenario', f]).status, 'the premise: the rig takes this spelling').toBe(0);
    expect(writesFixtureSettings([...base.launch.files, file] as KitFile[])).toEqual([file]);
  }, 60_000);

  it('the settings-file guard leaves the repository\'s own settings file alone', () => {
    expect(writesFixtureSettings([{ in: 'repo', path: '.claude/settings.json', text: '{}' },
      { in: 'root', path: 'repo/.claude/settings.json', text: '{}' }])).toEqual([]);
  });

  it('the kit scenarios approve the tail of the key rig_key makes, so a change to it fails here, not as a dialog mid-run', () => {
    const key = spawnSyncGroup('bash', ['-c', `${rigText('rig_key')}\nrig_key`], { encoding: 'utf8', timeout: 60_000 }).stdout;
    expect(key).toMatch(/^sk-ant-api03-/);
    for (const n of KIT_SCENARIOS) {
      const cj = (readKit(n).launch.files as KitFile[]).find((x) => x.in === 'cfg' && x.path === '.claude.json');
      expect(cj, n).toBeDefined();
      expect(JSON.parse(cj!.text as string).customApiKeyResponses.approved, n).toEqual([key.slice(-20)]);
    }
  }, 60_000);
});

// Kit wave 4 (plan docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md, Task 1): the measurements wave 0 owed. Four launches
// of one fixture, wave 0's with one change: the home plugin's and the kit package's tool servers each run the stub with an
// argument of their own, because the build drops a plugin server whose command and arguments duplicate a server the home
// configures itself, and wave 0's three servers ran the same line, so no plugin server could load. Each launch also asks
// the build for its debug log. The rows read the committed files; none starts Claude Code.
const KIT_W2_SCENARIOS = ['kit-w2-plugin-mcp-baseline', 'kit-w2-plugin-mcp-route-b', 'kit-w2-plugin-dir-strict', 'kit-w2-settings-carry'] as const;
/** The lane env value the settings-carry launch's `--settings` carries: a canary of its own, so a run shows which value won. */
const KIT_W2_LANE_VALUE = 'KIT-W2-LANE-ENV-BY-SETTINGS';
/** What `--settings` carries in kit-w2-settings-carry: the lane env by value, a status line, and ccrc's own hook set as the
 *  launch profile projects it (`launchRowOf`'s `surfaceHooks`), so the measured set is the one a kit launch would carry. */
const kitW2Settings = (): Record<string, unknown> => ({
  env: { CCRC_KIT_W0_LANE_ENV: KIT_W2_LANE_VALUE },
  statusLine: { type: 'command', command: 'RIG_STATUS_LOG=@RIG_ROOT@/logs/KIT-W2-STATUS-SETTINGS-CANARY.ndjson node @RIG_STUBS@/statusline-capture.mjs' },
  hooks: (launchRowOf('overlord').surfaceSettings as { hooks: unknown }).hooks,
});
const KIT_W2_LAUNCH: Record<(typeof KIT_W2_SCENARIOS)[number], string[]> = (() => {
  const debug = ['--debug-file', '@RIG_ROOT@/logs/claude-debug.txt'];
  const routeB = ['--setting-sources', 'project,local'];
  const dir = ['--plugin-dir', '@RIG_ROOT@/kit-store/kit-pkg'];
  return {
    'kit-w2-plugin-mcp-baseline': debug,
    'kit-w2-plugin-mcp-route-b': [...debug, ...routeB],
    'kit-w2-plugin-dir-strict': [...debug, ...routeB, ...dir, '--strict-mcp-config'],
    'kit-w2-settings-carry': [...debug, ...routeB, ...dir, '--settings', JSON.stringify(kitW2Settings())],
  };
})();
/** The two tool-server files whose stub line wave 4 made distinct, and the argument each gained. */
const KIT_W2_SERVER_ARG: Record<string, string> = {
  'rig-market/rig-plugin/.mcp.json': 'home-plugin',
  'fixhome/cfg/plugins/cache/rig-market/rig-plugin/0.0.1/.mcp.json': 'home-plugin',
  'kit-store/kit-pkg/.mcp.json': 'kit-package',
};

describe('the kit scenarios (Kit wave 4)', () => {
  const strip = (s: Record<string, any>): Record<string, any> => {
    const c = structuredClone(s);
    delete c.scenario;
    delete c.launch.args;
    return c;
  };

  it('the four share one fixture, pass check-scenario, and differ by their launch alone', () => {
    const base = readKit(KIT_W2_SCENARIOS[0]);
    for (const n of KIT_W2_SCENARIOS) {
      const f = path.join(RIG, 'scenarios-overlord', `${n}.json`);
      expect(rigsh(['check-scenario', f]).status, n).toBe(0);
      const s = readKit(n);
      expect(s.scenario, n).toBe(n);
      const args = s.launch.args as string[];
      expect(args.filter((a) => BYPASS_RE.test(a)), `${n}: the bypass ccd's launch carries, once`).toHaveLength(1);
      expect(args.filter((a) => !BYPASS_RE.test(a)), n).toEqual(KIT_W2_LAUNCH[n]);
      expect(strip(s), n).toEqual(strip(base));
    }
  }, 120_000);

  it('the fixture is wave 0\'s but for one distinct argument on each plugin tool server, so the build does not drop it as a duplicate', () => {
    const w0 = readKit('kit-baseline');
    const w2 = readKit(KIT_W2_SCENARIOS[0]);
    const w0Files = w0.launch.files as KitFile[];
    const w2Files = w2.launch.files as KitFile[];
    expect(w2Files.map((x) => x.path)).toEqual(w0Files.map((x) => x.path));
    const userArgs = JSON.parse((w2Files.find((x) => x.path === '.claude.json')!.text as string)).mcpServers['KIT-W0-USER-MCP-CANARY'].args;
    w2Files.forEach((x, i) => {
      const arg = KIT_W2_SERVER_ARG[x.path];
      if (arg === undefined) { expect(x, x.path).toEqual(w0Files[i]); return; }
      const servers = JSON.parse(x.text as string).mcpServers as Record<string, { args: string[] }>;
      const w0Servers = JSON.parse(w0Files[i].text as string).mcpServers as Record<string, { args: string[] }>;
      for (const [name, srv] of Object.entries(servers)) {
        expect(srv.args, x.path).toEqual([...w0Servers[name].args, arg]);
        expect(srv.args, `${x.path}: differs from the home's own server`).not.toEqual(userArgs);
      }
    });
    expect(strip({ ...w2, launch: { ...w2.launch, files: [] } })).toEqual(strip({ ...w0, launch: { ...w0.launch, files: [] } }));
  });

  it('the settings-carry launch carries ccrc\'s own hook set as the launch profile projects it, and a lane env value of its own', () => {
    const args = readKit('kit-w2-settings-carry').launch.args as string[];
    const carried = JSON.parse(args[args.indexOf('--settings') + 1]) as Record<string, any>;
    expect(carried).toEqual(kitW2Settings());
    expect(carried.env.CCRC_KIT_W0_LANE_ENV).not.toBe(readKit('kit-w2-settings-carry').launch.settings.env.CCRC_KIT_W0_LANE_ENV);
  });

  it('no wave-4 launch file lands on the fixture\'s settings file, by any `in` or spelling', () => {
    for (const n of KIT_W2_SCENARIOS) expect(writesFixtureSettings(readKit(n).launch.files as KitFile[]), n).toEqual([]);
  });
});

// Kit W2 PR B (plan docs/superpowers/plans/2026-11-30-kit-w2-live-arm.md, Task 1): the measurements wave 4 left open on the live
// arm (M4 the skill's name, M5 the home's own instructions file, M6 the bypass dialog). The scenario sets one key of its own,
// `kitCcrc: true`, which makes the rig run the install spine's real `_inst_kit_ccrc` in the fixture home and expand
// `@RIG_KIT_CCRC@` to the version directory it made. The rows read the committed file; none starts Claude Code.
const KIT_W2_PRB = 'kit-w2-skill-name';
const KIT_W2_HOME_CANARY = 'KIT-W2-HOME-MEMORY-CANARY';

describe('the kit-w2-skill-name scenario and the rig\'s kitCcrc key (Kit W2 PR B, Task 1)', () => {
  const kitRoot = (): string => path.join(mkTmp('ccrc-dlg-kc-'), 'ccrc-dlg-rig.t');
  const printLaunch = (scenario: string, root: string): ReturnType<typeof rigsh> =>
    rigsh(['print-launch', '2.1.290', scenario, root], { HOME: versionsHome('2.1.290') });

  it('passes check-scenario, carries the main marker every scenarios-overlord file carries, and sets kitCcrc', () => {
    const f = path.join(RIG, 'scenarios-overlord', `${KIT_W2_PRB}.json`);
    expect(fs.existsSync(f)).toBe(true);
    expect(rigsh(['check-scenario', f]).status).toBe(0);
    const s = readKit(KIT_W2_PRB);
    expect(s.scenario).toBe(KIT_W2_PRB);
    expect(s.mainMarker).toBe('You are (an interactive agent|an agent working with the user|Claude Code)');
    expect(s.kitCcrc).toBe(true);
    expect([s.requests, s.timing]).toEqual([true, true]);
  }, 60_000);

  it('differs from kit-w2-settings-carry by its launch, key and script alone', () => {
    const drop = (s: Record<string, any>): Record<string, any> => {
      const c = structuredClone(s);
      for (const k of ['scenario', 'launch', 'kitCcrc', 'steps', 'entries']) delete c[k];
      return c;
    };
    expect(drop(readKit(KIT_W2_PRB))).toEqual(drop(readKit('kit-w2-settings-carry')));
  });

  it('launches with the bypass once, Route B and the ccrc package by placeholder, and plants the home canary once, in the config\'s CLAUDE.md', () => {
    const s = readKit(KIT_W2_PRB);
    const args = s.launch.args as string[];
    expect(args.filter((a) => BYPASS_RE.test(a))).toHaveLength(1);
    expect(args.filter((a) => !BYPASS_RE.test(a))).toEqual(
      ['--debug-file', '@RIG_ROOT@/logs/claude-debug.txt', '--setting-sources', 'project,local', '--plugin-dir', '@RIG_KIT_CCRC@']);
    const files = s.launch.files as KitFile[];
    expect(files.filter((x) => x.in === 'cfg' && x.path === 'CLAUDE.md')).toHaveLength(1);
    expect(JSON.stringify(s).split(KIT_W2_HOME_CANARY).length - 1).toBe(1);
    expect(writesFixtureSettings(files)).toEqual([]);
  });

  it('check-scenario accepts kitCcrc: true, refuses one that is no boolean, and refuses the placeholder without it', () => {
    const committed = readKit(KIT_W2_PRB);
    // A copy outside the rig's own directory, so without the permission bypass, which check-scenario refuses there.
    const base: Record<string, any> = { ...committed, launch: { ...committed.launch, args: (committed.launch.args as string[]).filter((a) => !BYPASS_RE.test(a)) } };
    const steps = base.steps as object[];
    const ok = scen('scenarios-overlord', 'kc', steps, { ...base, steps });
    expect(rigsh(['check-scenario', ok]).status, 'the premise: a copy without the bypass is accepted').toBe(0);
    for (const kitCcrc of ['yes', 1, null, [true]])
      expect(rigsh(['check-scenario', scen('scenarios-overlord', 'kcbad', steps, { ...base, kitCcrc })]).status, JSON.stringify(kitCcrc)).toBe(2);
    const { kitCcrc: _k, ...without } = base;
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'kcnone', steps, { ...without, steps })]).status, 'placeholder, no key').toBe(2);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'kcfalse', steps, { ...without, kitCcrc: false, steps })]).status, 'placeholder, key false').toBe(2);
  }, 120_000);

  it('still refuses an unknown launch key, and kitCcrc inside the launch block', () => {
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'ul', [{ waitReady: 60 }], { launch: { argv: [] } })]).status).toBe(2);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'ul2', [{ waitReady: 60 }], { launch: { kitCcrc: true } })]).status).toBe(2);
  }, 60_000);

  it('print-launch assembles the real ccrc package in the fixture home only and expands @RIG_KIT_CCRC@ to its version directory', () => {
    const root = kitRoot();
    const r = printLaunch(path.join(RIG, 'scenarios-overlord', `${KIT_W2_PRB}.json`), root);
    expect(r.status, r.stderr).toBe(0);
    const reg = path.join(root, 'fixhome', '.cc-sessions', 'kit', 'ccrc');
    const v = fs.readFileSync(path.join(reg, 'current'), 'utf8').trim();
    expect(v).toMatch(/^[0-9a-f]{12}$/);
    expect(r.stdout).toContain(` --plugin-dir ${path.join(reg, v)}`);
    expect(r.stdout).not.toContain('@RIG_KIT_CCRC@');
    for (const n of ['ccrc-coordinator', 'ccrc-worker', 'ccrc-reviewer', 'ccrc-history', 'ccrc-linear', 'graphify'])
      expect(fs.existsSync(path.join(reg, v, 'skills', n, 'SKILL.md')), n).toBe(true);
    expect(fs.readFileSync(path.join(reg, v, 'skills', 'ccrc-reviewer', 'SKILL.md'), 'utf8'))
      .toBe(fs.readFileSync(path.join(RIG, '..', '..', '..', 'ccd', 'reviewer-skill', 'SKILL.md'), 'utf8'));
    expect(JSON.parse(fs.readFileSync(path.join(reg, v, '.claude-plugin', 'plugin.json'), 'utf8')).name).toBe('ccrc');
    expect(fs.readFileSync(path.join(root, 'fixhome', 'cfg', 'CLAUDE.md'), 'utf8')).toContain(KIT_W2_HOME_CANARY);
    // nothing outside the run root: the stand-in real HOME of this row holds only its binary directory
  }, 120_000);

  it('a scenario without kitCcrc assembles no package', () => {
    const root = kitRoot();
    const r = printLaunch(path.join(RIG, 'scenarios-overlord', 'kit-w2-settings-carry.json'), root);
    expect(r.status, r.stderr).toBe(0);
    expect(fs.existsSync(path.join(root, 'fixhome', '.cc-sessions', 'kit'))).toBe(false);
  }, 120_000);
});

// Kit W2 PR B, M7 (what the operator's global instructions are, on the fleet): a session whose workspace sits under HOME gets
// HOME/.claude/CLAUDE.md, an ancestor's project file, though the lane's config directory (CLAUDE_CONFIG_DIR) is another
// directory. The rig's repo is <root>/repo, which is not under <root>/fixhome, so `repoUnderHome: true` puts it at
// <root>/fixhome/repo and `@RIG_REPO@` follows it. Two scenarios, each read from the committed file; none starts Claude Code.
const KIT_W2_ANCESTOR = 'kit-w2-ancestor-memory';
const KIT_W2_ANCESTOR_CONTROL = 'kit-w2-ancestor-memory-control';
const KIT_W2_ANCESTOR_A = 'KIT-W2-ANCESTOR-A-CANARY';
const KIT_W2_ANCESTOR_B = 'KIT-W2-CONFIG-B-CANARY';

describe('the repoUnderHome key and the kit-w2-ancestor-memory scenarios (Kit W2 PR B, M7)', () => {
  const kitRoot = (): string => path.join(mkTmp('ccrc-dlg-ua-'), 'ccrc-dlg-rig.t');
  const printLaunch = (scenario: string, root: string): ReturnType<typeof rigsh> =>
    rigsh(['print-launch', '2.1.290', scenario, root], { HOME: versionsHome('2.1.290') });
  const launchOf = (n: string): string[] => readKit(n).launch.args as string[];

  it('both scenarios pass check-scenario, carry the main marker, and set repoUnderHome and kitCcrc', () => {
    for (const n of [KIT_W2_ANCESTOR, KIT_W2_ANCESTOR_CONTROL]) {
      const f = path.join(RIG, 'scenarios-overlord', `${n}.json`);
      expect(fs.existsSync(f), n).toBe(true);
      expect(rigsh(['check-scenario', f]).status, n).toBe(0);
      const s = readKit(n);
      expect(s.scenario).toBe(n);
      expect(s.mainMarker).toBe('You are (an interactive agent|an agent working with the user|Claude Code)');
      expect([s.repoUnderHome, s.kitCcrc, s.requests, s.timing]).toEqual([true, true, true, true]);
    }
  }, 120_000);

  it('plants canary A at HOME/.claude/CLAUDE.md and canary B at the config\'s CLAUDE.md, once each, never on the fixture\'s settings file', () => {
    for (const n of [KIT_W2_ANCESTOR, KIT_W2_ANCESTOR_CONTROL]) {
      const files = readKit(n).launch.files as KitFile[];
      const a = files.filter((x) => x.in === 'root' && x.path === 'fixhome/.claude/CLAUDE.md');
      const b = files.filter((x) => x.in === 'cfg' && x.path === 'CLAUDE.md');
      expect(a, n).toHaveLength(1);
      expect(b, n).toHaveLength(1);
      expect(files, n).toHaveLength(2);
      expect(a[0]?.text).toContain(KIT_W2_ANCESTOR_A);
      expect(b[0]?.text).toContain(KIT_W2_ANCESTOR_B);
      expect(a[0]?.text).not.toContain(KIT_W2_ANCESTOR_B);
      expect(b[0]?.text).not.toContain(KIT_W2_ANCESTOR_A);
      expect(JSON.stringify(readKit(n)).split(KIT_W2_ANCESTOR_A).length - 1, n).toBe(1);
      expect(JSON.stringify(readKit(n)).split(KIT_W2_ANCESTOR_B).length - 1, n).toBe(1);
      expect(writesFixtureSettings(files), n).toEqual([]);
    }
  });

  it('the route-b scenario sets the sources to project,local and the control sets none; both carry the bypass once and the ccrc package', () => {
    const route = launchOf(KIT_W2_ANCESTOR);
    const control = launchOf(KIT_W2_ANCESTOR_CONTROL);
    expect(route.filter((a) => BYPASS_RE.test(a))).toHaveLength(1);
    expect(control.filter((a) => BYPASS_RE.test(a))).toHaveLength(1);
    expect(route.filter((a) => !BYPASS_RE.test(a))).toEqual(
      ['--debug-file', '@RIG_ROOT@/logs/claude-debug.txt', '--setting-sources', 'project,local', '--plugin-dir', '@RIG_KIT_CCRC@']);
    expect(control.filter((a) => !BYPASS_RE.test(a))).toEqual(['--debug-file', '@RIG_ROOT@/logs/claude-debug.txt', '--plugin-dir', '@RIG_KIT_CCRC@']);
    expect(control).not.toContain('--setting-sources');
  });

  it('the two differ by name, launch args and script alone (the same fixture, files and settings)', () => {
    const drop = (s: Record<string, any>): Record<string, any> => {
      const c = structuredClone(s);
      for (const k of ['scenario', 'steps', 'entries']) delete c[k];
      delete c.launch.args;
      return c;
    };
    expect(drop(readKit(KIT_W2_ANCESTOR_CONTROL))).toEqual(drop(readKit(KIT_W2_ANCESTOR)));
    expect(readKit(KIT_W2_ANCESTOR_CONTROL).entries).toEqual(readKit(KIT_W2_ANCESTOR).entries);
  });

  it('check-scenario accepts repoUnderHome: true and false and refuses any other value', () => {
    const committed = readKit(KIT_W2_ANCESTOR);
    // A copy outside the rig's own directory, so without the permission bypass, which check-scenario refuses there.
    const base: Record<string, any> = { ...committed, launch: { ...committed.launch, args: (committed.launch.args as string[]).filter((a) => !BYPASS_RE.test(a)) } };
    const steps = base.steps as object[];
    for (const v of [true, false]) expect(rigsh(['check-scenario', scen('scenarios-overlord', 'ruh', steps, { ...base, repoUnderHome: v })]).status, String(v)).toBe(0);
    for (const v of ['yes', 1, null, [true], 'true'])
      expect(rigsh(['check-scenario', scen('scenarios-overlord', 'ruhbad', steps, { ...base, repoUnderHome: v })]).status, JSON.stringify(v)).toBe(2);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'ruhin', [{ waitReady: 60 }], { launch: { repoUnderHome: true } })]).status, 'inside the launch block').toBe(2);
  }, 180_000);

  it('print-launch puts the repo, its git directory and @RIG_REPO@ under the fixture home, and the canaries where HOME and the config are', () => {
    const root = kitRoot();
    const r = printLaunch(path.join(RIG, 'scenarios-overlord', `${KIT_W2_ANCESTOR}.json`), root);
    expect(r.status, r.stderr).toBe(0);
    const home = path.join(root, 'fixhome');
    const repo = path.join(home, 'repo');
    expect(fs.existsSync(path.join(repo, '.git')), 'the repo is under HOME').toBe(true);
    expect(fs.existsSync(path.join(root, 'repo')), 'and none stands beside HOME').toBe(false);
    expect(r.stdout.startsWith(`cd ${repo} && exec env -i`), r.stdout).toBe(true);
    expect(r.stdout).toContain(`HOME=${home} `);
    expect(r.stdout).toContain(`CLAUDE_CONFIG_DIR=${path.join(home, 'cfg')} `);
    expect(path.join(home, 'cfg')).not.toBe(path.join(home, '.claude'));
    expect(fs.readFileSync(path.join(home, '.claude', 'CLAUDE.md'), 'utf8')).toContain(KIT_W2_ANCESTOR_A);
    expect(fs.readFileSync(path.join(home, 'cfg', 'CLAUDE.md'), 'utf8')).toContain(KIT_W2_ANCESTOR_B);
    const claudeJson = JSON.parse(fs.readFileSync(path.join(home, 'cfg', '.claude.json'), 'utf8'));
    expect(Object.keys(claudeJson.projects)).toEqual([repo]);
    expect(fs.existsSync(path.join(home, '.claude', 'settings.json'))).toBe(false);
  }, 120_000);

  it('a scenario without repoUnderHome keeps the repo beside the fixture home, as before', () => {
    const root = kitRoot();
    const r = printLaunch(path.join(RIG, 'scenarios-overlord', 'kit-w2-skill-name.json'), root);
    expect(r.status, r.stderr).toBe(0);
    expect(fs.existsSync(path.join(root, 'repo', '.git'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'fixhome', 'repo'))).toBe(false);
    expect(r.stdout.startsWith(`cd ${path.join(root, 'repo')} && exec env -i`)).toBe(true);
  }, 120_000);
});

// Kit W2 PR B, Task 7 (plan docs/superpowers/plans/2026-11-30-kit-w2-live-arm.md): `kit-w2-live-arm` launches with ccd's OWN composed
// live argv and the settings FILE ccd's own composition writes in the fixture home at setup (`kitLiveSettings: true`, review 4464 A6),
// both held equal to ccd's real spawn by `kit-live-argv-scenario.test.ts`. The rows here hold the scenario's fixture: its canaries, the
// home it leaves alone, and the rig's key. The rows read the committed file; none starts Claude Code.
const KIT_W2_LIVE = 'kit-w2-live-arm';
const KIT_W2_LIVE_LANE = 'KIT-W2-LIVE-LANE-ENV-CANARY';
const KIT_W2_LIVE_SETTINGS = '.cc-sessions/kit/run/project-a-calm-mesa.settings.json';
/** Every canary the scenario plants once: the home's (wave 0's), the store package pkg-a's, the status line ccd's launch names, and canary A. */
const KIT_W2_LIVE_CANARIES = [
  ...['PLUGIN-SKILL', 'PLUGIN-AGENT', 'PLUGIN-HOOK', 'PLUGIN-MCP', 'USER-SKILL', 'USER-AGENT', 'USER-MCP', 'USER-HOOK', 'STATUS', 'REPO-HOOK', 'REPO-SKILL', 'REPO-AGENT']
    .map((c) => `KIT-W0-${c}-CANARY`),
  ...['PKGA-SKILL', 'PKGA-AGENT', 'PKGA-HOOK', 'PKGA-MCP', 'STATUS-LIVE'].map((c) => `KIT-W2-${c}-CANARY`),
  KIT_W2_ANCESTOR_A,
];

describe('the kit-w2-live-arm scenario (Kit W2 PR B, Task 7)', () => {
  const kitRoot = (): string => path.join(mkTmp('ccrc-dlg-la-'), 'ccrc-dlg-rig.t');
  const files = (): KitFile[] => readKit(KIT_W2_LIVE).launch.files as KitFile[];
  const printLaunchOf = (scenario: string, root: string): ReturnType<typeof rigsh> =>
    rigsh(['print-launch', '2.1.290', scenario, root], { HOME: versionsHome('2.1.290') });

  it('passes check-scenario, carries the main marker, and sets kitCcrc, kitLiveSettings, repoUnderHome, requests and timing', () => {
    const f = path.join(RIG, 'scenarios-overlord', `${KIT_W2_LIVE}.json`);
    expect(fs.existsSync(f)).toBe(true);
    expect(rigsh(['check-scenario', f]).status).toBe(0);
    const s = readKit(KIT_W2_LIVE);
    expect(s.scenario).toBe(KIT_W2_LIVE);
    expect(s.mainMarker).toBe('You are (an interactive agent|an agent working with the user|Claude Code)');
    expect([s.kitCcrc, s.kitLiveSettings, s.repoUnderHome, s.requests, s.timing]).toEqual([true, true, true, true, true]);
  }, 60_000);

  it('plants every canary once, the lane env canary once (the lane\'s settings, which ccd copies into the settings file it writes), and no other canary', () => {
    const s = readKit(KIT_W2_LIVE);
    const scanned = structuredClone(s);
    // The marketplace's source copy mirrors the installed cache file for file, as in wave 0, so it is not counted twice.
    scanned.launch.files = (s.launch.files as KitFile[]).filter((x) => !x.path.startsWith(MARKET));
    const planted = JSON.stringify(scanned);
    for (const c of KIT_W2_LIVE_CANARIES) expect(planted.split(c).length - 1, c).toBe(1);
    expect(planted.split(KIT_W2_LIVE_LANE).length - 1, 'the lane env canary').toBe(1);
    expect((planted.match(/KIT-W[02]-[A-Z-]+?-CANARY/g) ?? []).sort()).toEqual([...KIT_W2_LIVE_CANARIES, KIT_W2_LIVE_LANE].sort());
    // the lane env canary's one place: the fixture config's settings (launch.settings.env)
    expect(s.launch.settings.env).toEqual({ CCRC_KIT_W0_LANE_ENV: KIT_W2_LIVE_LANE });
  });

  it('plants no settings file for the launch\'s one --settings (ccd\'s own composition writes it), and names it by the placeholder', () => {
    const s = readKit(KIT_W2_LIVE);
    expect(files().filter((x) => x.path.includes('kit/run/') || x.path.endsWith('.settings.json') || x.path.includes('.cc-sessions/'))).toEqual([]);
    expect(JSON.stringify(s)).not.toContain('session-hook.sh');
    expect((s.launch.args as string[])[(s.launch.args as string[]).indexOf('--settings') + 1]).toBe('@RIG_KIT_SETTINGS@');
  });

  it('leaves the lane config with no CLAUDE.md (a lane whose home holds none: ccd refuses home-instructions-dropped otherwise), and plants canary A at HOME/.claude/CLAUDE.md', () => {
    const fs_ = files();
    expect(fs_.filter((x) => x.path.toLowerCase().endsWith('claude.md') && (x.in === 'cfg' || x.in === 'cfg2' || x.path.startsWith('fixhome/cfg/'))), 'no CLAUDE.md in the config directory').toEqual([]);
    const a = fs_.filter((x) => x.path.toLowerCase().endsWith('claude.md'));
    expect(a.map((x) => [x.in, x.path])).toEqual([['root', 'fixhome/.claude/CLAUDE.md']]);
    expect(a[0]?.text).toContain(KIT_W2_ANCESTOR_A);
  });

  it('no launch file lands on the fixture\'s settings file, and launch.settings carries the lane env and the home\'s own canaries only', () => {
    const s = readKit(KIT_W2_LIVE);
    expect(writesFixtureSettings(files())).toEqual([]);
    expect(Object.keys(s.launch.settings).sort()).toEqual(['enabledPlugins', 'env', 'extraKnownMarketplaces', 'hooks', 'skipDangerousModePermissionPrompt', 'statusLine']);
    expect(Object.keys(s.launch.settings.env)).toEqual(['CCRC_KIT_W0_LANE_ENV']);
    // ccrc's own hook is the installer's (in the config, where the user source is off) and ccd's settings file's: the scenario names it nowhere
    expect(JSON.stringify(s)).not.toContain('session-hook.sh');
  });

  it('launches with the bypass once, the debug file, and the one --settings the placeholder of the file ccd writes (never inline JSON)', () => {
    const args = readKit(KIT_W2_LIVE).launch.args as string[];
    expect(args.filter((a) => BYPASS_RE.test(a))).toHaveLength(1);
    expect(args.filter((a) => a === '--settings')).toHaveLength(1);
    expect(args[args.indexOf('--settings') + 1]).toBe('@RIG_KIT_SETTINGS@');
    expect(args).not.toContain('--strict-mcp-config');
    expect(args.filter((a) => a === '--setting-sources')).toHaveLength(1);
    expect(args.filter((a) => a === '--plugin-dir')).toHaveLength(2);
  });

  it('print-launch stages the ccrc package, pkg-a and the settings file where the launch names them, and the status-line script executable', () => {
    const root = kitRoot();
    const r = rigsh(['print-launch', '2.1.290', path.join(RIG, 'scenarios-overlord', `${KIT_W2_LIVE}.json`), root], { HOME: versionsHome('2.1.290') });
    expect(r.status, r.stderr).toBe(0);
    const home = path.join(root, 'fixhome');
    const settingsFile = path.join(home, KIT_W2_LIVE_SETTINGS);
    expect(r.stdout).toContain(`--settings ${settingsFile} `);
    expect(r.stdout).not.toContain('@RIG_');
    const ccrcV = fs.readFileSync(path.join(home, '.cc-sessions', 'kit', 'ccrc', 'current'), 'utf8').trim();
    expect(r.stdout).toContain(`--plugin-dir ${path.join(home, '.cc-sessions', 'kit', 'ccrc', ccrcV)} `);
    expect(r.stdout).toContain(`--plugin-dir ${path.join(home, '.ccrc', 'kit', 'pkg-a', '1.0.0')}`);
    expect(Object.keys(JSON.parse(fs.readFileSync(settingsFile, 'utf8')).hooks)).toHaveLength(14);
    const pkg = path.join(home, '.ccrc', 'kit', 'pkg-a', '1.0.0');
    for (const f of ['.claude-plugin/plugin.json', 'skills/kit-w2-pkga-skill/SKILL.md', 'agents/kit-w2-pkga-agent.md', 'hooks/hooks.json', '.mcp.json'])
      expect(fs.existsSync(path.join(pkg, f)), f).toBe(true);
    expect(fs.statSync(path.join(home, '.claude', 'statusline-command.sh')).mode & 0o111).not.toBe(0);
    expect(fs.existsSync(path.join(home, 'cfg', 'CLAUDE.md')), 'no CLAUDE.md in the lane config').toBe(false);
    expect(fs.readFileSync(path.join(home, '.claude', 'CLAUDE.md'), 'utf8')).toContain(KIT_W2_ANCESTOR_A);
    expect(JSON.parse(fs.readFileSync(path.join(home, 'cfg', 'settings.json'), 'utf8')).env.CCRC_KIT_W0_LANE_ENV).toBe(KIT_W2_LIVE_LANE);
    // The settings file is the one ccd's own composition wrote (0600 in a 0700 directory, by its temp file and rename), carrying the lane env
    // by value, the fleet pins, the real account deny rules the installer wrote, and ccrc's status line, and the run's env is untouched by it.
    expect(fs.statSync(settingsFile).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.dirname(settingsFile)).mode & 0o777).toBe(0o700);
    expect(fs.readdirSync(path.dirname(settingsFile))).toEqual(['project-a-calm-mesa.settings.json']);
    const written = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    expect(written.env.CCRC_KIT_W0_LANE_ENV).toBe(KIT_W2_LIVE_LANE);
    expect(written).toMatchObject({ autoContinueAtUsageLimit: false, crossSessionInbound: 'refuse', idleCompaction: true, statusLine: { type: 'command' } });
    expect(written.permissions.deny).toEqual(JSON.parse(fs.readFileSync(path.join(home, '.cc-sessions', 'account-deny.settings.json'), 'utf8')).permissions.deny);
  }, 120_000);

  it('check-scenario accepts kitLiveSettings: true with kitCcrc: true, refuses one that is no boolean or stands without kitCcrc, and refuses the placeholder without it', () => {
    const committed = readKit(KIT_W2_LIVE);
    const base: Record<string, any> = { ...committed, launch: { ...committed.launch, args: (committed.launch.args as string[]).filter((a) => !BYPASS_RE.test(a)) } };
    const steps = base.steps as object[];
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'kl', steps, { ...base, steps })]).status, 'the premise: a copy without the bypass is accepted').toBe(0);
    for (const kitLiveSettings of ['yes', 1, null, [true]])
      expect(rigsh(['check-scenario', scen('scenarios-overlord', 'klbad', steps, { ...base, kitLiveSettings })]).status, JSON.stringify(kitLiveSettings)).toBe(2);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'klnoccrc', steps, { ...base, kitCcrc: false })]).status, 'kitLiveSettings without kitCcrc').toBe(2);
    const { kitLiveSettings: _k, ...without } = base;
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'klnone', steps, { ...without, steps })]).status, 'placeholder, no key').toBe(2);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'klfalse', steps, { ...without, kitLiveSettings: false, steps })]).status, 'placeholder, key false').toBe(2);
    // the key is a scenario key: inside the launch block it is an unknown key
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'klin', [{ waitReady: 60 }], { launch: { kitLiveSettings: true } })]).status).toBe(2);
  }, 180_000);

  it('a scenario without kitLiveSettings writes no kit run directory, and one with it runs ccd\'s own code: a changed ccd/ccd changes the settings file the rig launches on', () => {
    const plain = kitRoot();
    expect(printLaunchOf(path.join(RIG, 'scenarios-overlord', 'kit-w2-skill-name.json'), plain).status).toBe(0);
    expect(fs.existsSync(path.join(plain, 'fixhome', '.cc-sessions', 'kit', 'run'))).toBe(false);
    // A tree of links to the real one, with its own copy of ccd/ccd and of the rig, so the rig reads the copy it is run from.
    // ccd's directory and script are ccdWsHelpers.ts's `CCD` (the one holder of the script's path, core-vocab.test.ts).
    const ccdDir = path.dirname(CCD);
    const ccdName = path.basename(CCD);
    const mutate = (name: string, from: string, to: string): Record<string, any> => {
      const tree = mkTmp('ccrc-dlg-tree-');
      fs.mkdirSync(path.join(tree, path.basename(ccdDir)), { recursive: true });
      for (const e of fs.readdirSync(ccdDir)) if (e !== ccdName) fs.symlinkSync(path.join(ccdDir, e), path.join(tree, path.basename(ccdDir), e));
      const text = fs.readFileSync(CCD, 'utf8');
      expect(text.split(from).length - 1, `${name}: the text to mutate is in ccd/ccd once`).toBe(1);
      fs.writeFileSync(path.join(tree, path.basename(ccdDir), ccdName), text.replace(from, to));
      const rigDir = path.join(tree, 'server', 'test', 'delegation-rig');
      fs.mkdirSync(path.dirname(rigDir), { recursive: true });
      fs.cpSync(RIG, rigDir, { recursive: true });
      const root = kitRoot();
      const r = spawnSyncGroup('bash', [path.join(rigDir, 'rig.sh'), 'print-launch', '2.1.290', path.join(rigDir, 'scenarios-overlord', `${KIT_W2_LIVE}.json`), root],
        { encoding: 'utf8', env: { ...process.env, HOME: versionsHome('2.1.290') }, timeout: 120_000 });
      expect(r.status, r.stderr).toBe(0);
      return JSON.parse(fs.readFileSync(path.join(root, 'fixhome', KIT_W2_LIVE_SETTINGS), 'utf8'));
    };
    // ccd's fleet pins, and ccd's merge of the package's status line: each is read by the rig from the mutated copy.
    expect(mutate('pins', '"crossSessionInbound":"refuse"', '"crossSessionInbound":"accept"').crossSessionInbound).toBe('accept');
    expect(mutate('status line', '({hooks, statusLine} |', '({hooks} |').statusLine).toBeUndefined();
  }, 240_000);
});

// Kit W3, Task 1 (plan docs/superpowers/plans/2026-12-01-kit-w3-all-lanes.md): the two measurements wave 5 left owed. M8: which
// carrier brings a lane config directory's CLAUDE.md back by value under `--setting-sources project,local` ((a) the copy as
// `--append-system-prompt-file`, (b) the copy's directory as `--add-dir` with CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1).
// M9: the Overlord's live composition, its profile's flags with no arm-added sources, hooks counted per event. Each scenario has
// its own rows here (not KIT_SCENARIOS, whose rows demand wave 0's canary set). The rows read the committed files; none starts
// Claude Code.
const KIT_W3_APPEND = 'kit-w3-instructions-append';
const KIT_W3_ADD_DIR = 'kit-w3-instructions-add-dir';
const KIT_W3_OVERLORD = 'kit-w3-overlord-live';
const KIT_W3_CFG_CANARY = 'KIT-W3-CFG-INSTRUCTIONS-CANARY';
const KIT_W3_ENV = 'CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD';
const KIT_W3_ALL = [KIT_W3_APPEND, KIT_W3_ADD_DIR, KIT_W3_OVERLORD];
const MAIN_MARKER = 'You are (an interactive agent|an agent working with the user|Claude Code)';

describe('the Kit W3 scenarios (Task 1: M8 the instructions carriers, M9 the Overlord\'s live composition)', () => {
  const kitRoot = (): string => path.join(mkTmp('ccrc-dlg-w3-'), 'ccrc-dlg-rig.t');
  const printLaunch = (scenario: string, root: string): ReturnType<typeof rigsh> =>
    rigsh(['print-launch', '2.1.290', path.join(RIG, 'scenarios-overlord', `${scenario}.json`), root], { HOME: versionsHome('2.1.290') });
  const argsOf = (n: string): string[] => readKit(n).launch.args as string[];
  const filesOf = (n: string): KitFile[] => readKit(n).launch.files as KitFile[];
  const valueOf = (args: string[], flag: string): string[] => args.flatMap((a, i) => (a === flag ? [args[i + 1] as string] : []));
  const profile = (): { flags: string[]; env: Record<string, string>; surfaceSettings: { hooks: Record<string, any[]>; statusLine: object } } =>
    launchRowOf('overlord') as any;

  it('all three exist, pass check-scenario, carry the main marker, and set kitCcrc, repoUnderHome, requests and timing (kitLiveSettings never: the argv is hand-written)', () => {
    for (const n of KIT_W3_ALL) {
      const f = path.join(RIG, 'scenarios-overlord', `${n}.json`);
      expect(fs.existsSync(f), n).toBe(true);
      expect(rigsh(['check-scenario', f]).status, n).toBe(0);
      const s = readKit(n);
      expect(s.scenario, n).toBe(n);
      expect(s.mainMarker, n).toBe(MAIN_MARKER);
      expect([s.kitCcrc, s.repoUnderHome, s.requests, s.timing], n).toEqual([true, true, true, true]);
      expect(s.kitLiveSettings, n).toBeUndefined();
      expect(argsOf(n).filter((a) => BYPASS_RE.test(a)), n).toHaveLength(1);
    }
  }, 180_000);

  it('the rig lets a launch carry --append-system-prompt-file and --add-dir, each with exactly one value, and no other new flag', () => {
    const flags = rigList('RIG_LAUNCH_FLAGS');
    for (const f of ['--append-system-prompt-file', '--add-dir']) {
      expect(flags, f).toContain(f);
      expect(rigList('RIG_LAUNCH_BARE_FLAGS'), f).not.toContain(f);
      expect(rigsh(['check-scenario', scen('scenarios-overlord', 'w3bare', [{ waitReady: 60 }], { launch: { args: [f] } })]).status, `${f} bare`).toBe(2);
      expect(rigsh(['check-scenario', scen('scenarios-overlord', 'w3val', [{ waitReady: 60 }], { launch: { args: [f, '@RIG_ROOT@/x'] } })]).status, `${f} with a value`).toBe(0);
    }
  }, 120_000);

  describe('M8, both carriers', () => {
    const pair = [KIT_W3_APPEND, KIT_W3_ADD_DIR];

    it('plants the canary once in the lane config\'s CLAUDE.md and once in the carrier\'s copy, outside the config and outside the home, and never on the fixture\'s settings file', () => {
      for (const n of pair) {
        const files = filesOf(n);
        const cfgFiles = files.filter((x) => x.in === 'cfg' && x.path === 'CLAUDE.md');
        expect(cfgFiles, n).toHaveLength(1);
        const copies = files.filter((x) => x.in === 'root' && !x.path.startsWith('fixhome/') && (x.text ?? '').includes(KIT_W3_CFG_CANARY));
        expect(copies, n).toHaveLength(1);
        expect(copies[0]?.text, n).toBe(cfgFiles[0]?.text);
        expect(JSON.stringify(readKit(n)).split(KIT_W3_CFG_CANARY).length - 1, n).toBe(2);
        expect(files.filter((x) => x.path.toLowerCase().endsWith('claude.md')).map((x) => [x.in, x.path]).sort(), n)
          .toEqual([['cfg', 'CLAUDE.md'], ...(n === KIT_W3_ADD_DIR ? [['root', copies[0]?.path]] : []), ['root', 'fixhome/.claude/CLAUDE.md']].sort());
        const a = files.filter((x) => x.in === 'root' && x.path === 'fixhome/.claude/CLAUDE.md');
        expect(a[0]?.text, `${n}: the ancestor's canary A`).toContain(KIT_W2_ANCESTOR_A);
        expect(JSON.stringify(readKit(n)).split(KIT_W2_ANCESTOR_A).length - 1, n).toBe(1);
        expect(writesFixtureSettings(files), n).toEqual([]);
      }
    });

    it('both launch like wave 5\'s live arm (bypass once, debug file, sources project,local, the ccrc package) and add their one carrier flag', () => {
      const base = ['--debug-file', '@RIG_ROOT@/logs/claude-debug.txt', '--setting-sources', 'project,local', '--plugin-dir', '@RIG_KIT_CCRC@'];
      const append = argsOf(KIT_W3_APPEND).filter((a) => !BYPASS_RE.test(a));
      const addDir = argsOf(KIT_W3_ADD_DIR).filter((a) => !BYPASS_RE.test(a));
      const copyA = filesOf(KIT_W3_APPEND).find((x) => x.in === 'root' && !x.path.startsWith('fixhome/') && (x.text ?? '').includes(KIT_W3_CFG_CANARY));
      const copyB = filesOf(KIT_W3_ADD_DIR).find((x) => x.in === 'root' && !x.path.startsWith('fixhome/') && (x.text ?? '').includes(KIT_W3_CFG_CANARY));
      expect(append).toEqual([...base, '--append-system-prompt-file', `@RIG_ROOT@/${copyA?.path}`]);
      expect(addDir).toEqual([...base, '--settings', '@RIG_ROOT@/kit-w3-carrier-settings.json', '--add-dir', `@RIG_ROOT@/${path.posix.dirname(copyB?.path as string)}`]);
      expect(path.posix.basename(copyB?.path as string), 'carrier (b)\'s copy is named CLAUDE.md').toBe('CLAUDE.md');
      expect(path.posix.basename(copyA?.path as string), 'carrier (a)\'s copy is not named CLAUDE.md').not.toBe('CLAUDE.md');
      expect(path.posix.dirname(copyA?.path as string).startsWith('fixhome'), 'the copy is not under the home').toBe(false);
    });

    it('carrier (b) sets CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1 in the settings env; carrier (a) sets no such variable, anywhere', () => {
      // In the `--settings` file, not the config's settings.json: under --setting-sources project,local the config's own settings
      // (the user source) are not read, so a variable set there never reaches the session (measured, first run of this scenario).
      const carrierSettings = filesOf(KIT_W3_ADD_DIR).filter((x) => x.in === 'root' && x.path === 'kit-w3-carrier-settings.json');
      expect(carrierSettings).toHaveLength(1);
      expect(JSON.parse(carrierSettings[0]?.text as string)).toEqual({ env: { [KIT_W3_ENV]: '1' } });
      expect(readKit(KIT_W3_ADD_DIR).launch.settings.env).toBeUndefined();
      expect(readKit(KIT_W3_ADD_DIR).launch.env).toBeUndefined();
      expect(JSON.stringify(readKit(KIT_W3_APPEND))).not.toContain(KIT_W3_ENV);
      expect(Object.keys(readKit(KIT_W3_APPEND).launch.settings)).toEqual(['skipDangerousModePermissionPrompt']);
    });

    it('the pair differ from each other, and from kit-w2-ancestor-memory, by launch and script alone', () => {
      const drop = (s: Record<string, any>): Record<string, any> => {
        const c = structuredClone(s);
        for (const k of ['scenario', 'steps']) delete c[k];
        delete c.launch.args;
        delete c.launch.files;
        return c;
      };
      expect(drop(readKit(KIT_W3_ADD_DIR))).toEqual(drop(readKit(KIT_W3_APPEND)));
      expect(drop(readKit(KIT_W3_APPEND))).toEqual(drop(readKit(KIT_W2_ANCESTOR)));
      // The script: carrier (a)'s is wave 5's M7 script; carrier (b)'s adds one dialog answer, the "Adding a new directory" trust
      // dialog the build shows for an --add-dir directory (measured on 2.1.333), answered like the bypass dialog after it.
      expect(readKit(KIT_W3_APPEND).steps).toEqual(readKit(KIT_W2_ANCESTOR).steps);
      expect(readKit(KIT_W3_APPEND).entries).toEqual(readKit(KIT_W2_ANCESTOR).entries);
      expect(readKit(KIT_W3_ADD_DIR).entries).toEqual(readKit(KIT_W2_ANCESTOR).entries);
      const keysOf = (n: string): string[] => (readKit(n).steps as Record<string, any>[]).flatMap((s) => (s.keys ?? []) as string[]);
      expect(keysOf(KIT_W3_ADD_DIR)).toEqual(['Down', 'Enter', 'Down', 'Enter', 'Enter', 'Enter']);
      expect(keysOf(KIT_W3_APPEND)).toEqual(['Down', 'Enter', 'Enter', 'Enter']);
    });

    it('print-launch places the copy in the run root, the config\'s CLAUDE.md in the config, and expands the carrier\'s path', () => {
      for (const n of pair) {
        const root = kitRoot();
        const r = printLaunch(n, root);
        expect(r.status, r.stderr).toBe(0);
        expect(r.stdout, n).not.toContain('@RIG_');
        const copy = filesOf(n).find((x) => x.in === 'root' && !x.path.startsWith('fixhome/') && (x.text ?? '').includes(KIT_W3_CFG_CANARY)) as KitFile;
        expect(fs.readFileSync(path.join(root, copy.path), 'utf8'), n).toBe(fs.readFileSync(path.join(root, 'fixhome', 'cfg', 'CLAUDE.md'), 'utf8'));
        expect(fs.readFileSync(path.join(root, 'fixhome', 'cfg', 'CLAUDE.md'), 'utf8'), n).toContain(KIT_W3_CFG_CANARY);
        expect(fs.existsSync(path.join(root, 'fixhome', 'repo', '.git')), n).toBe(true);
        const carrier = n === KIT_W3_APPEND ? ` --append-system-prompt-file ${path.join(root, copy.path)}` : ` --add-dir ${path.join(root, path.dirname(copy.path))}`;
        expect(r.stdout, n).toContain(carrier);
        if (n === KIT_W3_ADD_DIR) {
          expect(r.stdout, n).toContain(` --settings ${path.join(root, 'kit-w3-carrier-settings.json')} `);
          expect(JSON.parse(fs.readFileSync(path.join(root, 'kit-w3-carrier-settings.json'), 'utf8')).env[KIT_W3_ENV]).toBe('1');
        }
      }
    }, 240_000);
  });

  describe('M9, the Overlord\'s live composition', () => {
    const SETTINGS_FILE = 'kit-w3-overlord-settings.json';
    const settingsText = (): any => JSON.parse((filesOf(KIT_W3_OVERLORD).find((x) => x.in === 'root' && x.path === SETTINGS_FILE) as KitFile).text as string);

    it('launches with the profile\'s own flags, in its order, and no arm-added sources', () => {
      const args = argsOf(KIT_W3_OVERLORD);
      const p = profile().flags;
      const at = args.indexOf(p[0] as string);
      expect(at).toBeGreaterThanOrEqual(0);
      expect(args.slice(at, at + p.length), 'the profile\'s flags, verbatim').toEqual(p);
      expect(valueOf(args, '--setting-sources')).toEqual(['project']);
      expect(args).not.toContain('project,local');
      expect(valueOf(args, '--tools')).toEqual(['Agent,Skill']);
      expect(args.filter((a) => a === '--strict-mcp-config')).toHaveLength(1);
      expect(valueOf(args, '--plugin-dir')).toEqual(['@RIG_KIT_CCRC@', '@RIG_HOME@/.ccrc/kit/pkg-a/1.0.0']);
      expect(valueOf(args, '--settings')).toEqual([`@RIG_ROOT@/${SETTINGS_FILE}`]);
      expect(args.filter((a) => BYPASS_RE.test(a))).toHaveLength(1);
      expect(Object.keys(readKit(KIT_W3_OVERLORD).launch).sort()).toEqual(['args', 'env', 'files', 'settings']);
    });

    it('the profile\'s env rides the launch by value', () => {
      expect(readKit(KIT_W3_OVERLORD).launch.env).toEqual(profile().env);
    });

    it('the --settings file registers every hook event of the profile once, each as a canary hook of its own, and names neither ccrc\'s hook nor a second settings', () => {
      const s = settingsText();
      const events = Object.keys(profile().surfaceSettings.hooks).sort();
      expect(Object.keys(s.hooks).sort()).toEqual(events);
      for (const ev of events) {
        expect(s.hooks[ev], ev).toHaveLength(1);
        const hs = s.hooks[ev][0].hooks as { type: string; command: string }[];
        expect(hs, ev).toHaveLength(1);
        expect(hs[0]?.command, ev).toBe(`node @RIG_STUBS@/transcript-snap.mjs --dir @RIG_ROOT@/logs/KIT-W3-HOOK-${ev} --event ${ev}`);
        expect(s.hooks[ev][0].matcher, ev).toEqual((profile().surfaceSettings.hooks[ev] as any[])[0].matcher);
      }
      expect(JSON.stringify(readKit(KIT_W3_OVERLORD))).not.toContain('session-hook.sh');
      expect(s.statusLine).toMatchObject({ type: 'command' });
      expect(s.env).toEqual({ CCRC_KIT_W0_LANE_ENV: 'KIT-W3-OVERLORD-LANE-ENV-CANARY' });
    });

    it('keeps wave 4 and 5\'s home canaries once each, plants no CLAUDE.md in the config, and the lane env canary in the --settings file only', () => {
      const s = readKit(KIT_W3_OVERLORD);
      const live = readKit(KIT_W2_LIVE);
      const scanned = structuredClone(s);
      scanned.launch.files = (s.launch.files as KitFile[]).filter((x) => !x.path.startsWith(MARKET));
      const planted = JSON.stringify(scanned);
      for (const c of KIT_W2_LIVE_CANARIES) expect(planted.split(c).length - 1, c).toBe(1);
      // wave 5's lane env canary is replaced by this scenario's own, which only the --settings file holds
      expect(planted.split('KIT-W3-OVERLORD-LANE-ENV-CANARY').length - 1).toBe(1);
      expect(JSON.stringify(s.launch.settings.env ?? {})).not.toContain('CANARY');
      expect(planted).not.toContain(KIT_W2_LIVE_LANE);
      // the home's fixture is wave 5's: every launch file but the settings file is one of wave 5's, byte for byte
      const liveFiles = new Map((live.launch.files as KitFile[]).map((x) => [`${x.in}:${x.path}`, x.text]));
      for (const f of s.launch.files as KitFile[]) if (f.path !== SETTINGS_FILE) expect(liveFiles.get(`${f.in}:${f.path}`), f.path).toBe(f.text);
      expect((s.launch.files as KitFile[]).filter((x) => x.path.toLowerCase().endsWith('claude.md')).map((x) => [x.in, x.path])).toEqual([['root', 'fixhome/.claude/CLAUDE.md']]);
      expect(writesFixtureSettings(s.launch.files as KitFile[])).toEqual([]);
    });

    it('print-launch stages the settings file and both packages where the launch names them', () => {
      const root = kitRoot();
      const r = printLaunch(KIT_W3_OVERLORD, root);
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).not.toContain('@RIG_');
      expect(r.stdout).toContain(` --settings ${path.join(root, SETTINGS_FILE)} `);
      const j = JSON.parse(fs.readFileSync(path.join(root, SETTINGS_FILE), 'utf8'));
      expect(Object.keys(j.hooks)).toHaveLength(Object.keys(profile().surfaceSettings.hooks).length);
      expect(JSON.stringify(j)).not.toContain('@RIG_');
      expect(fs.existsSync(path.join(root, 'fixhome', '.ccrc', 'kit', 'pkg-a', '1.0.0', 'skills', 'kit-w2-pkga-skill', 'SKILL.md'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'fixhome', '.cc-sessions', 'kit', 'run')), 'ccd\'s composition is not run').toBe(false);
    }, 120_000);
  });
});

/** rig.sh's own run_steps and run_opts, and what they call, cut from its text and run under its own strictness in `cwd`,
 *  with tmux, the pane, the ready wait, the session id and the launch line stubbed (T appends its argv to
 *  <root>/tmux-calls; pane prints W0-PANE-TEXT; current_sid prints sid-w0; launch_cmd prints LAUNCH and its arguments).
 *  `scenario` is the run's SCEN; `cfg` names files to place under the run's config first. After the steps the script
 *  prints the working directory, CFG and the run options. Nothing starts a process but bash, jq and the coreutils. */
function runSteps(scenario: object, cfgFiles: Record<string, string> = {}, env: Record<string, string> = {}): { status: number | null; stderr: string; root: string; out: Record<string, string> } {
  const root = fs.realpathSync(mkTmp('ccrc-dlg-steps-'));
  const cwd = fs.realpathSync(mkTmp('ccrc-dlg-cwd-'));
  for (const [rel, text] of Object.entries(cfgFiles)) {
    fs.mkdirSync(path.dirname(path.join(root, 'fixhome/cfg', rel)), { recursive: true });
    fs.writeFileSync(path.join(root, 'fixhome/cfg', rel), text);
  }
  fs.mkdirSync(path.join(root, 'fixhome/cfg'), { recursive: true });
  const scenFile = path.join(root, 'scenario.json');
  fs.writeFileSync(scenFile, JSON.stringify({ entries: [], ...scenario }));
  const script = ['set -euo pipefail', `HERE=${shq(RIG)}`,
    rigText('SESSION', 'RUN_CAP_S', 'launch_subst', 'apply_launch_files', 'timing', 'note', 'snapshot', 'sessions_snap', 'run_opts', 'run_steps'),
    'T() { printf \'%s\\n\' "$*" >> "$RUN_R/tmux-calls"; }', 'pane() { printf \'W0-PANE-TEXT\\n\'; }', 'wait_ready() { return 0; }',
    'current_sid() { printf sid-w0; }', 'launch_cmd() { printf LAUNCH; printf \' %s\' "$@"; }',
    `RUN_R=${shq(root)} RUN_H=${shq(path.join(root, 'fixhome'))} CFG=${shq(path.join(root, 'fixhome/cfg'))} SCEN=${shq(scenFile)} SOCK=dlgx`,
    'run_opts', 'run_steps',
    'printf \'cwd=%s\\ncfg=%s\\ntiming=%s\\nrequests=%s\\ncap=%s\\n\' "$(pwd -P)" "$CFG" "$TIMING" "$REQUESTS" "$RUN_CAP_S"'].join('\n');
  const r = spawnSyncGroup('bash', ['-c', script], { encoding: 'utf8', cwd, env: { ...process.env, ...env }, timeout: 60_000 });
  const out = Object.fromEntries(r.stdout.split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  if (r.status === 0) expect(out.cwd, 'the steps leave the working directory where it was (F5)').toBe(cwd);
  return { status: r.status, stderr: r.stderr, root, out };
}
const readIn = (root: string, rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

describe('rig.sh\'s run-time verbs, run from its own text with tmux stubbed (F5, F10)', () => {
  it('run_opts reads capS, timing and requests; without them the cap is 1200 and both switches are off', () => {
    expect(runSteps({ steps: [], capS: 600, timing: true, requests: true }).out).toMatchObject({ timing: '1', requests: '1', cap: '600' });
    expect(runSteps({ steps: [] }).out).toMatchObject({ timing: '0', requests: '0', cap: '1200' });
  }, 60_000);

  // `date +%s%3N` is GNU date's (the rig's step timer); the rig's timed runs are Linux's.
  it.skipIf(!LINUX)('timing: true writes each step\'s start and waitReady\'s elapsed milliseconds to the run\'s own timing file, never to notes', () => {
    const on = runSteps({ steps: [{ waitReady: 5 }, { sleep: 0 }], timing: true });
    expect(on.status, on.stderr).toBe(0);
    const lines = readIn(on.root, 'timing').trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^step 1 waitReady start \d{13}$/);
    expect(lines[1]).toMatch(/^step 1 waitReady elapsed \d+$/);
    expect(lines[2]).toMatch(/^step 2 sleep start \d{13}$/);
    expect(fs.existsSync(path.join(on.root, 'notes')), 'no notes line').toBe(false);
    const off = runSteps({ steps: [{ waitReady: 5 }, { sleep: 0 }] });
    expect(off.status, off.stderr).toBe(0);
    expect(fs.existsSync(path.join(off.root, 'timing')), 'no timing file without timing: true').toBe(false);
  }, 60_000);

  it('paneSnap writes the pane\'s text to snapshots/<name>/pane', () => {
    const r = runSteps({ steps: [{ paneSnap: 'after-model' }] });
    expect(r.status, r.stderr).toBe(0);
    expect(readIn(r.root, 'snapshots/after-model/pane')).toBe('W0-PANE-TEXT\n');
  }, 60_000);

  it('sessionsSnap copies the live-session records and lists each transcript with its size in bytes, and leaves the working directory alone (F5)', () => {
    const r = runSteps({ steps: [{ sessionsSnap: 'before' }] },
      { 'sessions/4242.json': '{"sessionId":"s-1"}', 'projects/p-a/s-1.jsonl': '12345', 'projects/p-a/s-1/subagents/a.jsonl': 'x' });
    expect(r.status, r.stderr).toBe(0);
    expect(readIn(r.root, 'snapshots/before/sessions/4242.json')).toBe('{"sessionId":"s-1"}');
    expect(readIn(r.root, 'snapshots/before/transcripts')).toBe('p-a/s-1.jsonl\t5\n');
  }, 60_000);

  // BSD find (macOS) has no `-printf`, and the list came out empty there while Linux's held the line (D-8343). This
  // `find` refuses it as BSD's does and runs the real one otherwise, so Linux shows the Darwin answer.
  it('sessionsSnap lists the transcripts with a find that has no -printf, as macOS\'s has none (D-8343)', () => {
    const shims = fs.realpathSync(mkTmp('ccrc-dlg-bsdfind-'));
    const real = spawnSync('bash', ['-c', 'command -v find'], { encoding: 'utf8' }).stdout.trim();
    fs.writeFileSync(path.join(shims, 'find'), ['#!/bin/bash',
      'for a in "$@"; do case $a in -printf|-fprintf) printf \'find: %s: unknown primary or operator\\n\' "$a" >&2; exit 1 ;; esac; done',
      `exec ${shq(real)} "$@"`, ''].join('\n'), { mode: 0o755 });
    const r = runSteps({ steps: [{ sessionsSnap: 'before' }] },
      { 'projects/p-a/s-1.jsonl': '12345', 'projects/p-b/s-2.jsonl': '', 'projects/p-a/s-1/subagents/a.jsonl': 'x' },
      { PATH: `${shims}:${process.env.PATH ?? ''}` });
    expect(r.status, r.stderr).toBe(0);
    expect(readIn(r.root, 'snapshots/before/transcripts')).toBe('p-a/s-1.jsonl\t5\np-b/s-2.jsonl\t0\n');
  }, 60_000);

  it('swapConfig copies the config to cfg2, writes the cfg2 launch files there, and moves CFG to it', () => {
    const r = runSteps({ steps: [{ swapConfig: true }], launch: { files: [{ in: 'cfg2', path: 'CLAUDE.md', text: 'W0-CFG2 @RIG_REPO@' },
      { in: 'cfg', path: 'NOT-HERE.md', text: 'x' }] } }, { 'settings.json': '{"a":1}' });
    expect(r.status, r.stderr).toBe(0);
    expect(readIn(r.root, 'fixhome/cfg2/settings.json')).toBe('{"a":1}');
    expect(readIn(r.root, 'fixhome/cfg2/CLAUDE.md')).toBe(`W0-CFG2 ${r.root}/repo`);
    expect(fs.existsSync(path.join(r.root, 'fixhome/cfg2/NOT-HERE.md')), 'a cfg file is setup\'s, not the swap\'s').toBe(false);
    expect(r.out.cfg).toBe(path.join(r.root, 'fixhome/cfg2'));
  }, 60_000);

  it('relaunch respawns the pane: true resumes the session, fork adds --fork-session, fresh names no session', () => {
    const r = runSteps({ steps: [{ relaunch: true }, { relaunch: { mode: 'fork' } }, { relaunch: { mode: 'fresh' } }] });
    expect(r.status, r.stderr).toBe(0);
    expect(readIn(r.root, 'tmux-calls').trim().split('\n')).toEqual([
      'dlgx respawn-pane -k -t cc-rig-hookcap bash -c LAUNCH --resume sid-w0',
      'dlgx respawn-pane -k -t cc-rig-hookcap bash -c LAUNCH --resume sid-w0 --fork-session',
      'dlgx respawn-pane -k -t cc-rig-hookcap bash -c LAUNCH',
    ]);
  }, 60_000);

  it('collect copies the run\'s timing file, the mock\'s request dumps and the stubs\' logs into the bundle', () => {
    const root = fs.realpathSync(mkTmp('ccrc-dlg-collect-'));
    const out = path.join(mkTmp('ccrc-dlg-collect-out-'), 'bundle');
    for (const [rel, text] of [['timing', 'step 1 waitReady start 1\n'], ['reqs/0001-main.json', '{"n":1}'], ['logs/emit.ndjson', '{}\n']] as const) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), text);
    }
    const script = ['set -euo pipefail', rigText('g', 'collect'), 'curl() { return 7; }',
      `RUN_R=${shq(root)} RUN_H=${shq(path.join(root, 'fixhome'))} VER=2.1.0 VERSIONS=/nonexistent SCEN=/x/ov-t.json PORT=0`,
      `collect ${shq(out)}`].join('\n');
    const r = spawnSyncGroup('bash', ['-c', script], { encoding: 'utf8', env: { ...process.env }, timeout: 60_000 });
    expect(r.status, r.stderr).toBe(0);
    expect(fs.readFileSync(path.join(out, 'timing'), 'utf8')).toBe('step 1 waitReady start 1\n');
    expect(fs.readFileSync(path.join(out, 'reqs/0001-main.json'), 'utf8')).toBe('{"n":1}');
    expect(fs.readFileSync(path.join(out, 'logs/emit.ndjson'), 'utf8')).toBe('{}\n');
  }, 60_000);
});

const STUBS = path.join(RIG, 'stubs');
/** Run one stub with `args`, `stdin` and extra env; stdout and the exit status. */
function runStub(stub: string, args: string[], stdin: string, env: NodeJS.ProcessEnv = {}): { stdout: string; status: number | null } {
  const r = spawnSync(process.execPath, [path.join(STUBS, stub), ...args], { input: stdin, encoding: 'utf8', env: { ...process.env, ...env }, timeout: 30_000 });
  return { stdout: r.stdout, status: r.status };
}
const run = (stub: string, args: string[], stdin: string): string => runStub(stub, args, stdin).stdout;
const runRc = (stub: string, stdin: string): number | null => runStub(stub, [], stdin).status;
/** The door stub fed one JSON-RPC 2.0 request line per call (id = its index), stdin then closed: its replies, in order, and its log. */
async function door(calls: Array<string | [string, object]>, env: NodeJS.ProcessEnv): Promise<{ replies: Array<Record<string, any>>; log: string }> {
  const log = path.join(mkTmp('ccrc-dlg-door-'), 'door.ndjson');
  const input = calls.map((c, id) => {
    const [method, params] = typeof c === 'string' ? [c, {}] : c;
    return JSON.stringify({ jsonrpc: '2.0', id, method, params });
  }).join('\n') + '\n';
  const r = runStub('door-stub.mjs', [], input, { ...env, DOOR_LOG: log });
  return { replies: r.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l)), log: fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '' };
}
/** statusline-capture.mjs fed `payload`: its log's last line, parsed. */
function capture(payload: object): Record<string, unknown> {
  const log = path.join(mkTmp('ccrc-dlg-sl-'), 'status.ndjson');
  runStub('statusline-capture.mjs', [], JSON.stringify(payload), { RIG_STATUS_LOG: log });
  const lines = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
  return JSON.parse(lines[lines.length - 1] as string);
}

describe('the rig\'s transcript-snap stub (W1 sandbox Task 1, M4 and M6)', () => {
  it('copies the payload\'s transcript per event and indexes its attachment kinds, env names but never values', () => {
    const d = mkTmp('ccrc-dlg-snap-');
    const t = path.join(d, 'session.jsonl');
    fs.writeFileSync(t, [JSON.stringify({ type: 'user' }), JSON.stringify({ type: 'attachment', attachment: { type: 'skill_listing' } }),
      JSON.stringify({ type: 'attachment', attachment: { type: 'instructions' } })].join('\n') + '\n');
    const out = path.join(d, 'snaps');
    const payload = JSON.stringify({ transcript_path: t, source: 'startup', permission_mode: 'default', hook_event_name: 'SessionStart' });
    const r = runStub('transcript-snap.mjs', ['--dir', out, '--event', 'SessionStart'], payload, { CLAUDE_CODE_W0_SECRET: 'v-9c1e' });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(fs.readFileSync(path.join(out, '0001-SessionStart.jsonl'), 'utf8')).toBe(fs.readFileSync(t, 'utf8'));
    const idx = fs.readFileSync(path.join(out, 'index.ndjson'), 'utf8');
    const rec = JSON.parse(idx.trim()) as Record<string, unknown>;
    expect(rec).toMatchObject({ event: 'SessionStart', n: 1, source: 'startup', permission_mode: 'default', attachments: ['skill_listing', 'instructions'] });
    expect(rec.env).toContain('CLAUDE_CODE_W0_SECRET');
    expect(idx).not.toContain('v-9c1e');
  }, 60_000);

  it('records the sha256 of the lane env canary\'s value, never the value, and null when it is unset (Kit wave 4)', () => {
    const out = path.join(mkTmp('ccrc-dlg-snap-'), 'snaps');
    runStub('transcript-snap.mjs', ['--dir', out, '--event', 'PreToolUse'], JSON.stringify({}), { CCRC_KIT_W0_LANE_ENV: 'v-lane-77' });
    const idx = fs.readFileSync(path.join(out, 'index.ndjson'), 'utf8');
    expect(JSON.parse(idx.trim()).laneEnvSha).toBe(createHash('sha256').update('v-lane-77').digest('hex'));
    expect(idx).not.toContain('v-lane-77');
    const none = path.join(mkTmp('ccrc-dlg-snap-'), 'snaps');
    runStub('transcript-snap.mjs', ['--dir', none, '--event', 'PreToolUse'], JSON.stringify({}));
    expect(JSON.parse(fs.readFileSync(path.join(none, 'index.ndjson'), 'utf8').trim()).laneEnvSha).toBeNull();
  }, 60_000);

  it('indexes a payload with no readable transcript, and copies nothing', () => {
    const out = path.join(mkTmp('ccrc-dlg-snap-'), 'snaps');
    runStub('transcript-snap.mjs', ['--dir', out, '--event', 'Stop'], JSON.stringify({ transcript_path: '/nonexistent/x.jsonl' }));
    expect(fs.readdirSync(out).sort()).toEqual(['index.ndjson']);
    expect(JSON.parse(fs.readFileSync(path.join(out, 'index.ndjson'), 'utf8').trim())).toMatchObject({ event: 'Stop', size: null, attachments: [] });
  }, 60_000);
});

describe('the rig\'s W0 stubs (W0 Task 3)', () => {
  it('the door stub lists card, read and act, and logs the nonce as present, never its value', async () => {
    const { replies, log } = await door(['initialize', 'tools/list', ['tools/call', { name: 'card', arguments: {} }]],
      { DOOR_NONCE: 'n-7f3a' });
    expect(replies[1]!.result.tools.map((t: { name: string }) => t.name).sort()).toEqual(['act', 'card', 'read']);
    expect(JSON.stringify(replies[2])).toContain('W0-CARD-CANARY');
    expect(log).toContain('"nonce":"present"');
    expect(log).not.toContain('n-7f3a');
  }, 60_000);

  it('the door stub answers read with a record and act with ok, and logs the nonce absent when none is set', async () => {
    const { replies, log } = await door(['initialize', ['tools/call', { name: 'read', arguments: {} }], ['tools/call', { name: 'act', arguments: {} }]], { DOOR_NONCE: '' });
    expect(replies[1]!.result.content[0].text).toBe('{"kind":"record","id":"r-1"}');
    expect(replies[2]!.result.content[0].text).toBe('ok');
    expect(log).toContain('"nonce":"absent"');
  }, 60_000);

  it.each([9951, 10000, 10001, 12000])('emit-context prints exactly %i characters between its canaries', (n) => {
    const t = JSON.parse(run('emit-context.mjs', ['--event', 'SessionStart', '--chars', String(n)], '{"source":"startup"}'))
      .hookSpecificOutput.additionalContext as string;
    expect(t.length).toBe(n);
    expect(t.startsWith(`W0-HEAD-${n}-`) && t.endsWith(`-W0-TAIL-${n}`)).toBe(true);
  }, 60_000);

  it('emit-context\'s wide filler is two UTF-8 bytes a character, and its log names the event and the source', () => {
    const log = path.join(mkTmp('ccrc-dlg-emit-'), 'emit.ndjson');
    const out = runStub('emit-context.mjs', ['--event', 'SessionStart', '--chars', '6000', '--fill', 'wide'], '{"source":"clear"}', { RIG_EMIT_LOG: log }).stdout;
    const t = JSON.parse(out).hookSpecificOutput.additionalContext as string;
    expect(t.length).toBe(6000);
    expect(Buffer.byteLength(t, 'utf8')).toBeGreaterThan(11_900);
    expect(JSON.parse(fs.readFileSync(log, 'utf8').trim())).toMatchObject({ event: 'SessionStart', source: 'clear' });
  }, 60_000);

  it('emit-context --tag-source puts the payload\'s source inside both canaries, so each start is told apart in a request', () => {
    const t = JSON.parse(run('emit-context.mjs', ['--event', 'SessionStart', '--chars', '200', '--tag-source'], '{"source":"compact"}'))
      .hookSpecificOutput.additionalContext as string;
    expect(t.length).toBe(200);
    expect(t.startsWith('W0-HEAD-200-compact-') && t.endsWith('-compact-W0-TAIL-200')).toBe(true);
  }, 60_000);

  it('emit-context --log-payload logs the payload\'s keys, token-like values as they are, and no free text', () => {
    const log = path.join(mkTmp('ccrc-dlg-emit-'), 'emit.ndjson');
    runStub('emit-context.mjs', ['--event', 'PostModelSwitch', '--chars', '100', '--log-payload'],
      JSON.stringify({ model: 'claude-sonnet-5-5', prompt: 'a private sentence', n: 3, cwd: '/w0/x' }), { RIG_EMIT_LOG: log });
    const o = JSON.parse(fs.readFileSync(log, 'utf8').trim());
    expect(o.payload).toEqual({ model: 'claude-sonnet-5-5', prompt: '<string>', n: 3, cwd: '<string>' });
  }, 60_000);

  it('precompact-refuse blocks auto and passes manual', () => {
    expect(runRc('precompact-refuse.mjs', '{"trigger":"auto"}')).toBe(2);
    expect(runRc('precompact-refuse.mjs', '{"trigger":"manual"}')).toBe(0);
  }, 60_000);

  it('statusline capture keeps numbers and key paths, never a string value but the model id', () => {
    const o = capture({ model: { id: 'm-1', display_name: 'private-x' }, cwd: '/w0/cwd/p',
      context_window: { total_input_tokens: 1200, context_window_size: 200000 } });
    expect(o['context_window.total_input_tokens']).toBe(1200);
    expect(o['model.id']).toBe('m-1');
    expect(o['cwd']).toBe('<string>');
    expect(JSON.stringify(o)).not.toMatch(/private-x|\/w0\/cwd/);
  }, 60_000);
});

/** Start mockapi.mjs on `script`, with the outer MOCK_LOG, MOCK_REQDIR and MOCK_MAIN_MARKER removed and `extra` added, run
 *  `fn` with its base URL, and kill it. */
async function withMock<T>(script: object, fn: (url: string) => Promise<T>, extra: NodeJS.ProcessEnv = {}): Promise<T> {
  const file = path.join(mkTmp('ccrc-dlg-mock-'), 'script.json');
  fs.writeFileSync(file, JSON.stringify(script));
  const base: NodeJS.ProcessEnv = { ...process.env };
  delete base.MOCK_LOG; delete base.MOCK_REQDIR; delete base.MOCK_MAIN_MARKER;
  const child = spawn(process.execPath, [path.join(RIG, 'mockapi.mjs')],
    { env: { ...base, MOCK_PORT: '0', MOCK_SCRIPT: file, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const port = await new Promise<string>((resolve, reject) => {
      let out = '';
      const t = setTimeout(() => reject(new Error('mock did not start')), 10_000);
      child.stdout!.on('data', (b: Buffer) => { out += b.toString(); const m = /listening 127\.0\.0\.1:(\d+)/.exec(out); if (m) { clearTimeout(t); resolve(m[1] as string); } });
    });
    return await fn(`http://127.0.0.1:${port}`);
  } finally { child.kill('SIGKILL'); }
}
/** One streamed request offering a tool, under `system`: the status, and the text deltas in order. */
async function ask(url: string, system: string): Promise<{ status: number; deltas: string[] }> {
  const r = await fetch(`${url}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ stream: true, model: 'm', tools: [{ name: 'Bash' }], system, messages: [{ role: 'user', content: 'x' }] }) });
  const body = await r.text();
  if (r.status !== 200) return { status: r.status, deltas: [] };
  return { status: r.status, deltas: body.split('\n\n').filter((b) => b.includes('text_delta'))
    .map((b) => JSON.parse(b.slice(b.indexOf('data: ') + 6)).delta.text as string) };
}
// The opening of the main thread's system prompt before 2.1.322, and on it (results note, Task 4).
const MAIN_OLD = 'You are an interactive agent that helps users.';
const MAIN_NEW = 'You are an agent working with the user toward their goals.';

describe('mockapi.mjs: W0\'s padded reply and main-thread marker (W0 Task 5; F2, F16)', () => {
  it('appends exactly `pad` filler characters to an entry\'s text and streams it in `chunk_chars` pieces', async () => {
    const { deltas } = await withMock({ entries: [{ match: 'any', text: 'W0-PAD', pad: 1000, chunk_chars: 100, chunk_ms: 0 }] }, (u) => ask(u, MAIN_OLD));
    expect(deltas.join('').length).toBe('W0-PAD'.length + 1000);
    expect(deltas.join('').startsWith('W0-PAD')).toBe(true);
    expect(deltas).toHaveLength(Math.ceil(1006 / 100));
  }, 60_000);

  it.each([
    ['a chunk_chars that is not a number', { text: 'W0', chunk_chars: 'x' }],
    ['a chunk_chars that is not an integer', { text: 'W0', chunk_chars: 2.5 }],
    ['a pad that is not a whole number', { text: 'W0', pad: -3 }],
    ['a pad on a blocks entry, which would drop it', { blocks: [{ text: 'W0' }], pad: 100 }],
    ['a pad over 16 MB (M7)', { text: 'W0', pad: 16 * 1024 * 1024 + 1, chunk_chars: 32 * 1024 * 1024 }],
  ])('refuses %s: HTTP 500, never a silently short reply (F16)', async (_w, entry) => {
    const { status } = await withMock({ entries: [{ match: 'any', chunk_ms: 0, ...entry }] }, (u) => ask(u, MAIN_OLD));
    expect(status).toBe(500);
  }, 60_000);

  it.each([0, -1])('refuses a chunk_chars of %i at once, before it loops (F16)', async (n) => {
    const { status } = await withMock({ entries: [{ match: 'any', text: 'W0', chunk_chars: n, chunk_ms: 0 }] }, (u) => ask(u, MAIN_OLD));
    expect(status).toBe(500);
  }, 60_000);

  it('a script\'s mainMarker that is no regular expression is answered HTTP 500, not the default marker in silence (M1)', async () => {
    const { status } = await withMock({ entries: [{ label: 'm', text: 'W0-MAIN', chunk_ms: 0 }], mainMarker: '(' }, (u) => ask(u, MAIN_OLD));
    expect(status).toBe(500);
  }, 60_000);

  it('a script\'s mainMarker decides the main thread, over MOCK_MAIN_MARKER and the default (F2)', async () => {
    const entries = [{ label: 'm', text: 'W0-MAIN', chunk_ms: 0 }];
    const marker = 'You are (an interactive agent|an agent working with the user)';
    expect((await withMock({ entries }, (u) => ask(u, MAIN_NEW))).deltas.join(''), 'the default misses the new shape').toBe('(mock default reply)');
    expect((await withMock({ entries, mainMarker: marker }, (u) => ask(u, MAIN_NEW))).deltas.join('')).toBe('W0-MAIN');
    expect((await withMock({ entries, mainMarker: marker }, (u) => ask(u, MAIN_NEW), { MOCK_MAIN_MARKER: 'nothing matches this' }))
      .deltas.join(''), 'the script wins over MOCK_MAIN_MARKER').toBe('W0-MAIN');
    expect((await withMock({ entries, mainMarker: marker }, (u) => ask(u, MAIN_OLD))).deltas.join('')).toBe('W0-MAIN');
  }, 60_000);
});

// Kit W3, Task 6 (plan docs/superpowers/plans/2026-12-01-kit-w3-all-lanes.md): every role launches on its pinned kit end to end
// (`kit-w3-live-worker`, `-plain`, `-overlord`: the launch is ccd's own composed argv, held equal by kit-live-argv-scenario.test.ts), and
// a plain `claude` typed by hand in the same home afterwards loads every home item and leaves the home's files as they were
// (`kit-w3-hand-run`, with the rig's `relaunch {mode: "bare"}` and `hashHome` keys). The rows read the committed files; none starts
// Claude Code.
const KIT_W3_ROLES = ['kit-w3-live-worker', 'kit-w3-live-plain', 'kit-w3-live-overlord'] as const;
const KIT_W3_HAND = 'kit-w3-hand-run';
const KIT_W3_LANE = { 'kit-w3-live-worker': 'KIT-W3-LIVE-WORKER-LANE-ENV-CANARY', 'kit-w3-live-plain': 'KIT-W3-LIVE-PLAIN-LANE-ENV-CANARY',
  'kit-w3-live-overlord': 'KIT-W3-OVERLORD-LANE-ENV-CANARY', 'kit-w3-hand-run': 'KIT-W3-HAND-RUN-LANE-ENV-CANARY' } as const;

describe('the Kit W3 role scenarios and the hand run (Task 6)', () => {
  const kitRoot = (): string => path.join(mkTmp('ccrc-dlg-w6-'), 'ccrc-dlg-rig.t');
  const printLaunch = (scenario: string, root: string): ReturnType<typeof rigsh> =>
    rigsh(['print-launch', '2.1.290', path.join(RIG, 'scenarios-overlord', `${scenario}.json`), root], { HOME: versionsHome('2.1.290') });
  const filesOf = (n: string): KitFile[] => readKit(n).launch.files as KitFile[];
  /** wave 5's canaries, once each, outside the marketplace's source copy (which mirrors the installed cache) */
  const plantedOnce = (n: string, extra: string[]): void => {
    const s = readKit(n);
    const scanned = structuredClone(s);
    scanned.launch.files = (s.launch.files as KitFile[]).filter((x) => !x.path.startsWith(MARKET));
    const planted = JSON.stringify(scanned);
    for (const c of KIT_W2_LIVE_CANARIES) expect(planted.split(c).length - 1, `${n} ${c}`).toBe(1);
    for (const c of extra) expect(planted.split(c).length - 1, `${n} ${c}`).toBe(1);
  };

  it('all four pass check-scenario, carry the main marker, and set kitCcrc, repoUnderHome, requests and timing', () => {
    for (const n of [...KIT_W3_ROLES, KIT_W3_HAND]) {
      const f = path.join(RIG, 'scenarios-overlord', `${n}.json`);
      expect(fs.existsSync(f), n).toBe(true);
      expect(rigsh(['check-scenario', f]).status, n).toBe(0);
      const s = readKit(n);
      expect(s.scenario, n).toBe(n);
      expect(s.mainMarker, n).toBe(MAIN_MARKER);
      expect([s.kitCcrc, s.repoUnderHome, s.requests, s.timing], n).toEqual([true, true, true, true]);
    }
  }, 240_000);

  it('the worker and plain scenarios are wave 5\'s live arm with ccd\'s composition, differing by name, lane env canary and the skill the script calls', () => {
    const live = readKit(KIT_W2_LIVE);
    const norm = (s: Record<string, any>, lane: string): Record<string, any> => {
      const c = structuredClone(s);
      delete c.scenario;
      delete c.entries;
      c.launch.settings.env.CCRC_KIT_W0_LANE_ENV = lane;
      return c;
    };
    for (const n of ['kit-w3-live-worker', 'kit-w3-live-plain'] as const) {
      expect(readKit(n).kitLiveSettings, n).toBe(true);
      expect(norm(readKit(n), 'x'), n).toEqual(norm(live, 'x'));
      expect(readKit(n).launch.settings.env, n).toEqual({ CCRC_KIT_W0_LANE_ENV: KIT_W3_LANE[n] });
      expect(JSON.stringify(readKit(n)).split(KIT_W3_LANE[n]).length - 1, n).toBe(1);
      plantedOnce(n, []);
    }
    const skillOf = (n: string): string => (readKit(n).entries as Record<string, any>[])[0]?.blocks[0].tool_use.input.skill;
    expect([skillOf('kit-w3-live-worker'), skillOf('kit-w3-live-plain')]).toEqual(['ccrc-worker', 'ccrc-history']);
  });

  it('the Overlord scenario launches with the profile\'s own flags in ccd\'s order, the door\'s stub config, no kitLiveSettings, and the lane env in the lane\'s settings', () => {
    const n = 'kit-w3-live-overlord';
    const s = readKit(n);
    const args = s.launch.args as string[];
    const p = launchRowOf('overlord') as { flags: string[]; env: Record<string, string> };
    const at = args.indexOf(p.flags[0] as string);
    expect(args.slice(at, at + p.flags.length)).toEqual(p.flags);
    expect(args.slice(0, 5)).toEqual(['--dangerously-skip-permissions', '--debug-file', '@RIG_ROOT@/logs/claude-debug.txt', '--settings', '@RIG_ROOT@/kit-w3-overlord-settings.json']);
    expect(args.filter((a) => a === '--setting-sources' || a === '--settings')).toHaveLength(2);
    expect(args).not.toContain('project,local');
    expect(args.slice(at + p.flags.length)).toEqual(['--mcp-config', '@RIG_ROOT@/kit-w3-door-mcp.json', '--plugin-dir', '@RIG_KIT_CCRC@', '--plugin-dir', '@RIG_HOME@/.ccrc/kit/pkg-a/1.0.0']);
    expect(s.kitLiveSettings).toBeUndefined();
    expect(s.launch.env).toEqual(p.env);
    expect(s.launch.settings.env).toEqual({ CCRC_KIT_W0_LANE_ENV: KIT_W3_LANE[n] });
    const door = filesOf(n).find((x) => x.path === 'kit-w3-door-mcp.json');
    expect(Object.keys(JSON.parse(door?.text as string).mcpServers)).toEqual(['door']);
    expect(filesOf(n).filter((x) => x.path.toLowerCase().endsWith('claude.md')).map((x) => [x.in, x.path])).toEqual([['root', 'fixhome/.claude/CLAUDE.md']]);
    expect(writesFixtureSettings(filesOf(n))).toEqual([]);
    plantedOnce(n, []);
  });

  it('the hand run is the worker scenario plus hashHome and a bare relaunch after the kit launch, and the bare launch carries no kit flag', () => {
    const hand = readKit(KIT_W3_HAND);
    const worker = readKit('kit-w3-live-worker');
    const strip = (s: Record<string, any>): Record<string, any> => {
      const c = structuredClone(s);
      for (const k of ['scenario', 'steps', 'entries', 'hashHome']) delete c[k];
      c.launch.settings.env.CCRC_KIT_W0_LANE_ENV = 'x';
      return c;
    };
    expect(strip(hand)).toEqual(strip(worker));
    expect(hand.hashHome).toBe(true);
    const steps = hand.steps as Record<string, any>[];
    const at = steps.findIndex((s) => s.relaunch !== undefined);
    expect(steps.filter((s) => s.relaunch !== undefined)).toEqual([{ relaunch: { mode: 'bare' } }]);
    expect(at).toBeGreaterThan(steps.findIndex((s) => s.type === '/exit'));
    // After the bare launch there is no dialog answer (no bypass flag, so no bypass dialog) and one prompt, "hand run".
    const after = steps.slice(at + 1);
    expect(after.filter((s) => s.keys !== undefined && (s.keys as string[]).includes('Down'))).toEqual([]);
    expect(after.filter((s) => s.type === 'hand run')).toHaveLength(1);
    expect(JSON.stringify(hand.launch.settings.env)).toContain(KIT_W3_LANE[KIT_W3_HAND]);
    plantedOnce(KIT_W3_HAND, []);
  });

  it('check-scenario accepts relaunch bare and a boolean hashHome and refuses any other mode or value', () => {
    const steps = (m: unknown): object[] => [{ waitReady: 60 }, { relaunch: m }];
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'rlb', steps({ mode: 'bare' }))]).status).toBe(0);
    for (const m of [{ mode: 'barely' }, { mode: 'Bare' }, 'bare', { mode: 'bare', extra: 1 }])
      expect(rigsh(['check-scenario', scen('scenarios-overlord', 'rlbad', steps(m))]).status, JSON.stringify(m)).toBe(2);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'hh', [{ waitReady: 60 }], { hashHome: true })]).status).toBe(0);
    for (const v of ['yes', 1, null, [true]])
      expect(rigsh(['check-scenario', scen('scenarios-overlord', 'hhbad', [{ waitReady: 60 }], { hashHome: v })]).status, JSON.stringify(v)).toBe(2);
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'hhin', [{ waitReady: 60 }], { launch: { hashHome: true } })]).status, 'inside launch').toBe(2);
  }, 120_000);

  it('launch_cmd with LAUNCH_BARE carries none of the scenario\'s launch.args and keeps its env; without it the args ride', () => {
    const root = fs.realpathSync(mkTmp('ccrc-dlg-bare-'));
    fs.mkdirSync(path.join(root, 'fixhome', '.cc-sessions'), { recursive: true });
    fs.writeFileSync(path.join(root, 'fixhome', '.cc-sessions', 'rig-hookcap.generation'), 'gen\n');
    const vers = path.join(root, 'versions');
    fs.mkdirSync(vers);
    fs.writeFileSync(path.join(vers, '9.9.9'), '#!/bin/sh\n', { mode: 0o755 });
    const script = ['set -euo pipefail', `HERE=${shq(RIG)}`, rigText('rig_path', 'launch_cmd'), `VERSIONS=${shq(vers)} VER=9.9.9 RUN_H=${shq(path.join(root, 'fixhome'))}`,
      `RUN_R=${shq(root)} CFG=${shq(path.join(root, 'fixhome', 'cfg'))} PORT=1 RUN_CAP_S=60 RIG_REPO_DIR=${shq(path.join(root, 'repo'))}`,
      'LAUNCH_ARGS=(--plugin-dir /x/kit --setting-sources project,local) LAUNCH_ENV=(RIG_EMIT_LOG=1)',
      'printf "FULL:%s\\n" "$(launch_cmd)"', 'printf "BARE:%s\\n" "$(LAUNCH_BARE=1 launch_cmd)"', 'printf "AFTER:%s\\n" "$(launch_cmd)"'].join('\n');
    const r = spawnSyncGroup('bash', ['-c', script], { encoding: 'utf8', timeout: 60_000 });
    expect(r.status, r.stderr).toBe(0);
    const line = (k: string): string => r.stdout.split('\n').find((l) => l.startsWith(`${k}:`)) ?? '';
    expect(line('FULL')).toContain('--plugin-dir /x/kit');
    expect(line('BARE')).not.toMatch(/--plugin-dir|--setting-sources|--settings/);
    expect(line('BARE')).toContain('RIG_EMIT_LOG=1');
    expect(line('BARE')).toContain('CLAUDE_CONFIG_DIR=');
    expect(line('AFTER'), 'the bare switch does not stick').toContain('--plugin-dir /x/kit');
  }, 60_000);

  it('hashSnap takes the home record at its step: a step named by the grammar, a hashSnap before the bare relaunch, and the repeat scenario\'s resume', () => {
    expect(rigsh(['check-scenario', scen('scenarios-overlord', 'hs', [{ waitReady: 60 }, { hashSnap: 'home-hash-mid' }])]).status).toBe(0);
    for (const v of ['Mid', '', 'a b', 1, 'x'.repeat(41), 'a/b'])
      expect(rigsh(['check-scenario', scen('scenarios-overlord', 'hsbad', [{ hashSnap: v }])]).status, JSON.stringify(v)).toBe(2);
    const steps = readKit(KIT_W3_HAND).steps as Record<string, any>[];
    const bare = steps.findIndex((s) => s.relaunch !== undefined);
    expect(steps[bare - 1]).toEqual({ hashSnap: 'home-hash-mid' });
    const rep = readKit('kit-w3-kit-repeat');
    const rs = rep.steps as Record<string, any>[];
    expect(rep.hashHome).toBe(true);
    expect(rigsh(['check-scenario', path.join(RIG, 'scenarios-overlord', 'kit-w3-kit-repeat.json')]).status).toBe(0);
    expect(rs.filter((s) => s.relaunch !== undefined)).toEqual([{ relaunch: true }]);
    expect(rs[rs.findIndex((s) => s.relaunch !== undefined) - 1]).toEqual({ hashSnap: 'home-hash-mid' });
    expect(rep.launch.args).toEqual(readKit(KIT_W3_HAND).launch.args);
    expect(JSON.stringify(rep).split('KIT-W3-KIT-REPEAT-LANE-ENV-CANARY').length - 1).toBe(1);
  }, 120_000);

  it('the bypass-write pair: A leaves the skip key out of the lane\'s settings, B passes it in the kit launch\'s own --settings file and answers no dialog', () => {
    const a = readKit('kit-w3-bypass-write-a');
    const b = readKit('kit-w3-bypass-write-b');
    for (const n of ['kit-w3-bypass-write-a', 'kit-w3-bypass-write-b'])
      expect(rigsh(['check-scenario', path.join(RIG, 'scenarios-overlord', `${n}.json`)]).status, n).toBe(0);
    expect(a.scenario).toBe('kit-w3-bypass-write-a');
    expect(b.scenario).toBe('kit-w3-bypass-write-b');
    expect(a.launch.settings.skipDangerousModePermissionPrompt, 'A: the lane has no skip key').toBeUndefined();
    expect(b.launch.settings.skipDangerousModePermissionPrompt, 'B: the lane keeps it, as today').toBe(true);
    // A launches on ccd's composed settings file; B on a run-root file that carries the key
    expect(a.kitLiveSettings).toBe(true);
    expect(b.kitLiveSettings).toBeUndefined();
    const bFile = JSON.parse((b.launch.files as KitFile[]).find((x) => x.path === 'kit-w3-bypass-settings.json')?.text as string);
    expect(bFile.skipDangerousModePermissionPrompt).toBe(true);
    expect((b.launch.args as string[])[(b.launch.args as string[]).indexOf('--settings') + 1]).toBe('@RIG_ROOT@/kit-w3-bypass-settings.json');
    const keysOf = (s: Record<string, any>): string[] => (s.steps as Record<string, any>[]).flatMap((x) => (x.keys ?? []) as string[]);
    expect(keysOf(a), 'A answers the dialog').toEqual(['Down', 'Enter', 'Enter', 'Enter']);
    expect(keysOf(b), 'B answers none: only the prompt and /exit Enters').toEqual(['Enter', 'Enter']);
    for (const s of [a, b]) {
      expect(s.hashHome).toBe(true);
      expect((s.steps as Record<string, any>[]).filter((x) => x.relaunch !== undefined)).toEqual([]);
      expect(s.launch.args).toContain('--setting-sources');
    }
  }, 120_000);

  it('the baseline first launch is the same home with no kit: no kit flag, no kit settings, hashHome, one prompt', () => {
    const base = readKit('kit-w3-baseline-first-launch');
    expect(rigsh(['check-scenario', path.join(RIG, 'scenarios-overlord', 'kit-w3-baseline-first-launch.json')]).status).toBe(0);
    expect(base.scenario).toBe('kit-w3-baseline-first-launch');
    expect(base.launch.args).toEqual(['--dangerously-skip-permissions', '--debug-file', '@RIG_ROOT@/logs/claude-debug.txt']);
    expect(JSON.stringify(base)).not.toMatch(/--setting-sources|--plugin-dir|@RIG_KIT_SETTINGS@|@RIG_KIT_CCRC@/);
    expect(base.hashHome).toBe(true);
    const strip = (s: Record<string, any>): Record<string, any> => {
      const c = structuredClone(s);
      for (const k of ['scenario', 'steps', 'entries']) delete c[k];
      delete c.launch.args;
      c.launch.settings.env.CCRC_KIT_W0_LANE_ENV = 'x';
      return c;
    };
    expect(strip(base), 'the same fixture home as the hand run').toEqual(strip(readKit(KIT_W3_HAND)));
    expect((base.steps as Record<string, any>[]).filter((s) => s.relaunch !== undefined)).toEqual([]);
    expect((base.steps as Record<string, any>[]).filter((s) => s.type === 'hand run')).toHaveLength(1);
  }, 60_000);

  it('hash_home writes the sha256 and path of every file under the fixture home, sorted, to snapshots/<name>, copies the config\'s JSON beside it, and sees a changed byte', () => {
    const root = fs.realpathSync(mkTmp('ccrc-dlg-hash-'));
    const home = path.join(root, 'fixhome');
    fs.mkdirSync(path.join(home, 'cfg', 'sub'), { recursive: true });
    fs.writeFileSync(path.join(home, 'cfg', 'a.json'), 'one');
    fs.writeFileSync(path.join(home, 'cfg', 'sub', 'b.md'), 'two');
    const run = (name: string): string => {
      const script = ['set -euo pipefail', rigText('hash_home'), `RUN_R=${shq(root)} RUN_H=${shq(home)}`, `hash_home ${name}`].join('\n');
      const r = spawnSyncGroup('bash', ['-c', script], { encoding: 'utf8', timeout: 60_000 });
      expect(r.status, r.stderr).toBe(0);
      return fs.readFileSync(path.join(root, 'snapshots', name), 'utf8');
    };
    const before = run('home-hash-before');
    expect(before.trim().split('\n').map((l) => l.split(/\s+/)[1])).toEqual(['./cfg/a.json', './cfg/sub/b.md']);
    expect(before.split('\n')[0]).toBe(`${createHash('sha256').update('one').digest('hex')}  ./cfg/a.json`);
    expect(fs.readFileSync(path.join(root, 'snapshots', 'home-hash-before.json', 'cfg', 'a.json'), 'utf8')).toBe('one');
    expect(fs.existsSync(path.join(root, 'snapshots', 'home-hash-before.json', 'cfg', 'sub', 'b.md')), 'JSON files only').toBe(false);
    expect(run('home-hash-again')).toBe(before);
    fs.writeFileSync(path.join(home, 'cfg', 'a.json'), 'ONE');
    expect(run('home-hash-after')).not.toBe(before);
  }, 60_000);

  it('print-launch of the hand run names the kit launch\'s flags, and the new scenarios\' placeholders all expand', () => {
    for (const n of [...KIT_W3_ROLES, KIT_W3_HAND]) {
      const root = kitRoot();
      const r = printLaunch(n, root);
      expect(r.status, `${n}: ${r.stderr}`).toBe(0);
      expect(r.stdout, n).not.toContain('@RIG_');
      expect(r.stdout, n).toContain(' --plugin-dir ');
      const lane = JSON.parse(fs.readFileSync(path.join(root, 'fixhome', 'cfg', 'settings.json'), 'utf8')).env.CCRC_KIT_W0_LANE_ENV;
      expect(lane, n).toBe(KIT_W3_LANE[n as keyof typeof KIT_W3_LANE]);
      expect(fs.existsSync(path.join(root, 'fixhome', 'cfg', 'CLAUDE.md')), n).toBe(false);
    }
  }, 480_000);
});

// Kit W4 Task 12 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md): the gateway's tool-server leg in a real Claude Code.
// The scenario launches with the ccrc package (`kitCcrc`) as a plugin directory, plants a stub `ccrc-api` at the fixture home's
// `.local/bin` (where `ccrc-mcp` looks for its client), and scripts one call of `linear_issue`. The rows read the committed file;
// none starts Claude Code.
const KIT_W4_GATEWAY = 'kit-w4-gateway-linear';

describe('the kit-w4-gateway-linear scenario (Kit W4, Task 12)', () => {
  it('passes check-scenario, carries the main marker, stages the package and plants a stub client that records argv only', () => {
    const f = path.join(RIG, 'scenarios-overlord', `${KIT_W4_GATEWAY}.json`);
    expect(rigsh(['check-scenario', f]).status).toBe(0);
    const s = readKit(KIT_W4_GATEWAY);
    expect(s.scenario).toBe(KIT_W4_GATEWAY);
    expect(s.mainMarker).toBe('You are (an interactive agent|an agent working with the user|Claude Code)');
    expect(s.kitCcrc).toBe(true);
    expect(s.launch.args).toContain('@RIG_KIT_CCRC@');
    const stub = s.launch.files.find((x: { path: string }) => x.path === 'fixhome/.local/bin/ccrc-api');
    expect(stub?.exec).toBe(true);
    expect(stub.text).toContain('KIT-W4-GATEWAY-ISSUE-CANARY');
    expect(stub.text).not.toMatch(/token|credential|secret/i);
    const call = s.entries.find((e: { label: string }) => e.label === 'g1').blocks[0].tool_use;
    expect(call.nameAny).toContain('mcp__plugin_ccrc_ccrc__linear_issue');
  }, 60_000);

  it('print-launch expands every placeholder and the staged package carries the tool server and its manifest', () => {
    const root = path.join(mkTmp('ccrc-dlg-w4-'), 'ccrc-dlg-rig.t');
    const r = rigsh(['print-launch', '2.1.290', path.join(RIG, 'scenarios-overlord', `${KIT_W4_GATEWAY}.json`), root], { HOME: versionsHome('2.1.290') });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).not.toContain('@RIG_');
    const pkgRoot = path.join(root, 'fixhome', '.cc-sessions', 'kit', 'ccrc');
    // The version directory the install spine's `current` file names: the first non-dot entry in sorted order is the
    // `current` file itself whenever the 12-hex version sorts after it (one starting d, e or f).
    const dir = path.join(pkgRoot, fs.readFileSync(path.join(pkgRoot, 'current'), 'utf8').trim());
    expect(fs.existsSync(path.join(dir, 'bin', 'ccrc-mcp.mjs'))).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8')).mcpServers.ccrc.args[0]).toContain('bin/ccrc-mcp.mjs');
    expect((fs.statSync(path.join(root, 'fixhome', '.local', 'bin', 'ccrc-api')).mode & 0o111) !== 0).toBe(true);
  }, 120_000);
});

// Kit W5 Task 12 (plan docs/superpowers/plans/2026-12-02-kit-w5-oauth.md): a passthrough service's tool in a real Claude Code.
// As wave 13's scenario, with a stub client that lists three passthrough tools (one ordinary, and two whose full Claude Code
// names are 64 and 65 characters, the limit `CLAUDE_TOOL_NAME_MAX` names) and answers a call with an `mcp` result. The run is
// made by hand and its facts are in docs/superpowers/programs/kit/w5-oauth-pr-b.md; these rows read the committed file.
const KIT_W5_PASSTHROUGH = 'kit-w5-passthrough';

describe('the kit-w5-passthrough scenario (Kit W5, Task 12)', () => {
  it('passes check-scenario, stages the package, offers the probe names at 64 and 65, and its stub answers an mcp result', () => {
    const f = path.join(RIG, 'scenarios-overlord', `${KIT_W5_PASSTHROUGH}.json`);
    expect(rigsh(['check-scenario', f]).status).toBe(0);
    const s = readKit(KIT_W5_PASSTHROUGH);
    expect(s.scenario).toBe(KIT_W5_PASSTHROUGH);
    expect(s.mainMarker).toBe('You are (an interactive agent|an agent working with the user|Claude Code)');
    expect(s.kitCcrc).toBe(true);
    expect(s.launch.args).toContain('@RIG_KIT_CCRC@');
    const stub = s.launch.files.find((x: { path: string }) => x.path === 'fixhome/.local/bin/ccrc-api');
    expect(stub?.exec).toBe(true);
    expect(stub.text).not.toMatch(/token|credential|secret/i);
    expect(stub.text).toContain('mcp: { content: [{ type: "text"');
    const prefix = 'mcp__plugin_ccrc_ccrc__atlassian_';
    for (const [probe, len] of [['probeAt64', 64], ['probeAt65', 65]] as const) {
      const m = new RegExp(`"(${probe}x*)"`).exec(stub.text);
      expect(m, probe).not.toBeNull();
      expect((prefix + m![1]).length, probe).toBe(len);
    }
    // Claude Code defers a plugin's MCP tools (2.1.335): the model loads them with ToolSearch first, then calls one.
    const p1 = s.entries.find((e: { label: string }) => e.label === 'p1');
    expect(p1.blocks[0].tool_use.name).toBe('ToolSearch');
    expect(p1.blocks[0].tool_use.input.query).toContain(`${prefix}getJiraIssue`);
    const p2 = s.entries.find((e: { label: string }) => e.label === 'p2');
    expect(p2.match.tool).toBe(`${prefix}getJiraIssue`);
    expect(p2.blocks[0].tool_use.name).toBe(`${prefix}getJiraIssue`);
    // Measured on 2.1.335: a result with `structuredContent` reaches the model as that object's JSON, not as its text content.
    const done = s.entries.find((e: { label: string }) => e.label === 'p1-done');
    expect(done.match.lastUser).toBe('KIT-W5-STRUCTURED-CANARY');
    expect(stub.text).toContain(`structuredContent: { key: "AAA-12", status: "${done.match.lastUser}" }`);
  }, 60_000);
});
