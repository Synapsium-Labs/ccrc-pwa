// The `sized` settings layer (effortless install wave 2, plan step 4): `_ccrc_knob` reads `~/.ccrc/sized.env` BELOW
// `ccrc.env`, for the eleven keys of `SIZED_KEYS` alone, and says `sized` when that file answered. The order is the
// environment (outside `file` mode), then `ccrc.env`, then `sized.env`, then the default. The same cases are run against
// ccd/ccrc and against the generated library (`ccd/lib/ccrc-settings.sh`) sourced alone, as `ccd-cap-scopes` sources it.
// Every case is a fixture HOME; nothing here reaches the live HOME.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { ccrcContainedEnv } from './ccrcContainment.js';
import { assertNoRealTool } from './containedTools.js';
import { SIZED_KEYS } from '../../shared/sizing.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const CCRC = join(REPO, 'ccd', 'ccrc');
const LIB = join(REPO, 'ccd', 'lib', 'ccrc-settings.sh');
const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
const read = (p: string): string => readFileSync(p, 'utf8');

const SETTING_NAMES = [...SIZED_KEYS, 'CCRC_BACKUP_KEEP', 'CCRC_EXPOSURE_FILE', 'KNOB_FILE_ONLY'];

function box(ccrcEnv: string | null, sizedEnv: string | null): string {
  const home = mkTmp('ccrc-sized-layer-');
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  mkdirSync(join(home, 'tmp'), { recursive: true });
  if (ccrcEnv !== null) writeFileSync(join(home, '.ccrc', 'ccrc.env'), ccrcEnv);
  if (sizedEnv !== null) writeFileSync(join(home, '.ccrc', 'sized.env'), sizedEnv);
  return home;
}

/** `script` in a shell that sourced `reader` (ccd/ccrc, or the generated library alone), HOME the fixture HOME. */
function sourced(reader: string, home: string, script: string, extra: NodeJS.ProcessEnv = {}): { code: number; out: string; err: string } {
  const env = ccrcContainedEnv(home, process.env, { managers: true, curl: 'poison' });
  for (const k of SETTING_NAMES) delete env[k];
  env['TMPDIR'] = join(home, 'tmp');
  Object.assign(env, extra);
  assertNoRealTool(env, home);
  const r = spawnSyncGroup(BASH, ['-c', `. "$1"; ${script}`, 'reader-under-test', reader], { env, encoding: 'utf8', input: '', timeout: 60_000 });
  return { code: r.status ?? -1, out: r.stdout ?? '', err: r.stderr ?? '' };
}

/** One `_ccrc_knob` call, printed as `rc|KNOB|KNOB_FROM|KNOB_WHY`. */
const knob = (key: string, def: string, mode = ''): string =>
  `_ccrc_knob ${key} ${def} ${mode}; rc=$?; printf '%s|%s|%s|%s' "$rc" "$KNOB" "$KNOB_FROM" "$KNOB_WHY"`;

const READERS: [string, string][] = [['ccd/ccrc', CCRC], ['the generated library alone', LIB]];
const PANE = 'CCRC_PANE_SCOPE_MEMORY_MAX';

describe.each(READERS)('the sized layer, read through %s', (_name, reader) => {
  const ask = (home: string, script: string, extra: NodeJS.ProcessEnv = {}): string => {
    const r = sourced(reader, home, script, extra);
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
    return r.out;
  };

  it('a key named only in sized.env reads from sized', () => {
    expect(ask(box(null, `${PANE}=3G\n`), knob(PANE, '12G'))).toBe('0|3G|sized|');
  });

  it('a key sized.env does not name reads the default', () => {
    expect(ask(box(null, 'CCRC_GRAPH_BUDGET=2\n'), knob(PANE, '12G'))).toBe('0|12G|default|');
    expect(ask(box(null, null), knob(PANE, '12G'))).toBe('0|12G|default|');
  });

  it('ccrc.env beats sized.env', () => {
    expect(ask(box(`${PANE}=5G\n`, `${PANE}=3G\n`), knob(PANE, '12G'))).toBe('0|5G|file|');
  });

  it('the environment beats both', () => {
    expect(ask(box(`${PANE}=5G\n`, `${PANE}=3G\n`), knob(PANE, '12G'), { [PANE]: '7G' })).toBe('0|7G|environment|');
  });

  it('a TBOXWIDE key, read in file mode, ignores the environment and reads sized.env', () => {
    const key = 'CCRC_TEST_HEAVY_SLOTS';
    expect(ask(box(null, `${key}=3\n`), knob(key, '2', 'file'), { [key]: '9' })).toBe('0|3|sized|');
    expect(ask(box(`${key}=4\n`, `${key}=3\n`), knob(key, '2', 'file'), { [key]: '9' })).toBe('0|4|file|');
  });

  it('an empty `KEY=` line in sized.env refuses the key and names sized.env, never reading as ccrc.env\'s empty', () => {
    const [rc, v, from, why] = ask(box(null, `${PANE}=\n`), knob(PANE, '12G')).split('|');
    expect([rc, v, from]).toEqual(['1', '', '']);
    expect(why).toBe(`${PANE} cannot be measured: ~/.ccrc/sized.env names it with no value`);
    // ccrc.env's own empty line is unchanged: the default, as empty.
    expect(ask(box(`${PANE}=\n`, null), knob(PANE, '12G'))).toBe('0|12G|empty|');
    // another key of the same file is not refused
    expect(ask(box(null, `${PANE}=\n`), knob('CCRC_GRAPH_BUDGET', '4'))).toBe('0|4|default|');
  });

  // Review 5206 M-c: doctor's sized-file checks read KNOB_REFUSER, not the sentence, to tell a sized.env fault from a
  // ccrc.env one; the empty-line arm's assignment was the one thing no case could turn red.
  it('an empty `KEY=` line in sized.env names sized.env as the refuser, never ccrc.env', () => {
    const home = box(null, `${PANE}=\n`);
    const refuser = (h: string): string => ask(h, `_ccrc_knob ${PANE} 12G; printf '%s' "$KNOB_REFUSER"`);
    expect(refuser(home)).toBe(join(home, '.ccrc', 'sized.env'));
    // ccrc.env's own empty line is no refusal at all: nobody to name.
    expect(refuser(box(`${PANE}=\n`, null))).toBe('');
    // a ccrc.env refusal (an `export` line) names ccrc.env, so the two arms are told apart
    const bad = box(`export ${PANE}=3G\n`, null);
    expect(refuser(bad)).toBe(join(bad, '.ccrc', 'ccrc.env'));
  });

  it('a key outside SIZED_KEYS is never read from sized.env', () => {
    expect(ask(box(null, 'CCRC_BACKUP_KEEP=9\n'), knob('CCRC_BACKUP_KEEP', '5'))).toBe('0|5|default|');
  });

  it('reading the sized file itself is one level: from file, never sized', () => {
    expect(ask(box(null, `${PANE}=3G\n`), `BOX_ENV_FILE="$CCRC_SIZED_FILE" ${knob(PANE, '12G', 'file')}`)).toBe('0|3G|file|');
  });

  it('a malformed sized.env line refuses that key exactly as a malformed ccrc.env line does', () => {
    const bad = `export ${PANE}=3G\n`;
    const viaSized = ask(box(null, bad), knob(PANE, '12G')).split('|');
    const viaEnv = ask(box(bad, null), knob(PANE, '12G')).split('|');
    expect(viaSized[0]).toBe('1');
    expect(viaEnv[0]).toBe('1');
    expect(viaSized[1]).toBe('');
    expect(viaSized[2]).toBe('');
    expect(viaSized[3]).toContain('~/.ccrc/sized.env names it on a line this reader does not take');
    expect(viaSized[3]).toBe(viaEnv[3]!.replace('~/.ccrc/ccrc.env', '~/.ccrc/sized.env'));
    // another key of the same file is not refused
    expect(ask(box(null, bad), knob('CCRC_GRAPH_BUDGET', '4'))).toBe('0|4|default|');
  });

  it('an unreadable sized.env (a directory there) refuses every sized key, and names the file', () => {
    const home = box(null, null);
    mkdirSync(join(home, '.ccrc', 'sized.env'));
    const [rc, v, from, why] = ask(home, knob(PANE, '12G')).split('|');
    expect([rc, v, from]).toEqual(['1', '', '']);
    expect(why).toContain('~/.ccrc/sized.env');
  });
});

// The test slice's two sized keys, read by `_test_knobs` (ccd/ccrc alone: the generated library does not define it).
describe.each([
  ['CCRC_TEST_SLICE_MEMORY_MAX', '6G', '21G', '12G', '9G'],
  ['CCRC_TEST_SLICE_CPU_QUOTA', '400%', '1400%', '800%', '900%'],
])('the test slice key %s, read by _test_knobs', (key, def, sizedV, pin, envV) => {
  /** The key's own line of `_test_knobs`, split on the unit separator. */
  const line = (home: string, extra: NodeJS.ProcessEnv = {}): string[] => {
    const r = sourced(CCRC, home, '_test_knobs', extra);
    expect(r.code).toBe(0);
    const mine = r.out.split('\n').find((l) => l.startsWith(`${key}\x1f`));
    expect(mine, `a ${key} line in _test_knobs`).toBeDefined();
    return mine!.split('\x1f');
  };

  it('named only in sized.env: the sized value, from sized', () => {
    expect(line(box(null, `${key}=${sizedV}\n`))).toEqual([key, def, sizedV, 'sized']);
  });

  it('pinned in ccrc.env while sized.env names another value: the pin, from file', () => {
    expect(line(box(`${key}=${pin}\n`, `${key}=${sizedV}\n`))).toEqual([key, def, pin, 'file']);
  });

  it('named in neither file: the default (a box never sized keeps it)', () => {
    expect(line(box(null, null))).toEqual([key, def, def, 'default']);
  });

  it('the environment does not win in file mode: the file layers still decide', () => {
    expect(line(box(null, `${key}=${sizedV}\n`), { [key]: envV })).toEqual([key, def, sizedV, 'sized']);
    expect(line(box(`${key}=${pin}\n`, `${key}=${sizedV}\n`), { [key]: envV })).toEqual([key, def, pin, 'file']);
  });
});

describe('SIZED_KEYS and CCRC_SIZED_FILE are one list, spelled in the decider and in bash', () => {
  const bashList = (text: string): string[] => {
    const m = /^SIZED_KEYS=\((.*)\)$/m.exec(text);
    expect(m, 'a one-line SIZED_KEYS=(...) in the text').not.toBeNull();
    return m![1]!.split(' ');
  };

  it('ccd/ccrc lists exactly the decider\'s keys, in its order (both directions)', () => {
    const bash = bashList(read(CCRC));
    expect(bash).toEqual([...SIZED_KEYS]);
    for (const k of SIZED_KEYS) expect(bash).toContain(k);
    for (const k of bash) expect(SIZED_KEYS as readonly string[]).toContain(k);
  });

  it('the generated library carries the same two lines as ccd/ccrc', () => {
    const line = (text: string, re: RegExp): string => text.split('\n').filter((l) => re.test(l)).join('\n');
    for (const re of [/^SIZED_KEYS=\(/, /^CCRC_SIZED_FILE=/]) {
      expect(line(read(CCRC), re)).not.toBe('');
      expect(line(read(LIB), re)).toBe(line(read(CCRC), re));
    }
    expect(bashList(read(LIB))).toEqual([...SIZED_KEYS]);
    expect(read(CCRC)).toContain('CCRC_SIZED_FILE="$HOME/.ccrc/sized.env"');
  });

  it('SIZED_KEYS and TB_OVERLAY_KEYS are disjoint', () => {
    const tb = /^TB_OVERLAY_KEYS=\((.*)\)$/m.exec(read(CCRC))![1]!.split(' ');
    expect(tb.length).toBeGreaterThan(0);
    expect(tb.filter((k) => (SIZED_KEYS as readonly string[]).includes(k))).toEqual([]);
  });

  it('every sized key is one of ccrc\'s settings (CCRC_SETTINGS)', () => {
    const settings = /^CCRC_SETTINGS=\((.*)\)$/m.exec(read(CCRC))![1]!.split(' ');
    expect(SIZED_KEYS.filter((k) => !settings.includes(k))).toEqual([]);
  });
});
