// The proved command names in `ccrc`'s own messages (the rebrand to Overlord, phase 3, the text, piece C2.4 PR A; spec
// 2026-11-29 §5). A message names `overlord` or `ovd` only where the second names' one decider proves that name ours on
// this box (`ccrc-second-names name`, verdict `ours`), and the old name on every other verdict, or when the decider does
// not answer.
//
// CHARACTERIZATION FIRST: the first describe pins the name helper's inputs and outputs as doctor's `_dr_proved_name`
// had them on `main`, before the helper moved into `ccd/ccrc` so that doctor and the CLI call one copy.
//
// Fixture HOMEs only. The PATH is the fixture's own `tools` directory, holding links to the runner's node and jq (the
// account and models verbs probe for both before the messages these cases read), then the two system directories:
// nothing from the real HOME, and no reliance on where a runner image keeps node.
import { describe, expect, it } from 'vitest';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { BASH, CCRC_SRC, REPO, realPath, shq } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();

const DECIDER = join(REPO, 'ccd', 'ccrc-second-names');
const SYS_PATH = '/usr/bin:/bin';
const TOOLS = ['node', 'jq'].map((t) => [t, realPath(t)] as const);

/** A fixture HOME whose `.local/bin` holds the named first names, each a small script. */
function box(prefix: string, olds: readonly string[] = ['ccrc', 'ccd', 'ccrc-api']): { home: string; bin: string } {
  const home = mkTmp(prefix);
  const bin = join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  for (const o of olds) writeFileSync(join(bin, o), `#!/bin/sh\necho ${o}\n`, { mode: 0o755 });
  return { home, bin };
}
/** `<home>/tools`, made once per HOME: a link to the runner's own node and jq. */
function tools(home: string): string {
  const t = join(home, 'tools');
  if (!existsSync(t)) {
    mkdirSync(t);
    for (const [name, real] of TOOLS) symlinkSync(real, join(t, name));
  }
  return t;
}
const env = (home: string): NodeJS.ProcessEnv => ({ HOME: home, PATH: `${tools(home)}:${SYS_PATH}`, LC_ALL: 'C' });
/** The decider's `place`, so every second name is our link. */
function place(b: { home: string; bin: string }): void {
  const r = spawnSyncGroup(BASH, [DECIDER, 'place', b.bin], { env: env(b.home), encoding: 'utf8', timeout: 30_000 });
  expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
}
/** A `$CCRC_HERE` holding a planted decider whose whole body is `body`. */
function planted(home: string, body: string): string {
  const here = join(home, 'planted');
  mkdirSync(here, { recursive: true });
  writeFileSync(join(here, 'ccrc-second-names'), `${body}\n`, { mode: 0o755 });
  return here;
}

/** The helper's answer for each old name, one per line, with `$CCRC_HERE` at `here` (the checkout's `ccd/` by default). */
function proved(home: string, here = join(REPO, 'ccd')): string {
  const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\nCCRC_HERE=${shq(here)}\n`
    + `for o in ccrc ccd ccrc-api; do _ccrc_proved_name "$o"; printf '\\n'; done`],
  { env: env(home), encoding: 'utf8', timeout: 30_000 });
  expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  return r.stdout ?? '';
}

describe('the fixture PATH', () => {
  it('finds node and jq in the fixture HOME\'s own tools directory, ahead of the system directories', () => {
    const b = box('ccrc-cli-sn-path-');
    const r = spawnSyncGroup(BASH, ['-c', 'command -v node; command -v jq'], { env: env(b.home), encoding: 'utf8', timeout: 30_000 });
    expect(r.stdout).toBe(`${join(b.home, 'tools', 'node')}\n${join(b.home, 'tools', 'jq')}\n`);
  });
});

describe('the name helper (characterization, as doctor had it on main)', () => {
  it('ours: every second name placed as our link names the second name', () => {
    const b = box('ccrc-cli-sn-char-ours-');
    place(b);
    expect(proved(b.home)).toBe('overlord\novd\noverlord-api\n');
  });

  it('foreign: a file at overlord that ccrc did not place leaves ccrc, and the others keep their own verdicts', () => {
    const b = box('ccrc-cli-sn-char-foreign-');
    place(b);
    unlinkSync(join(b.bin, 'overlord'));
    writeFileSync(join(b.bin, 'overlord'), '#!/bin/sh\necho somebody else\n', { mode: 0o755 });
    expect(proved(b.home)).toBe('ccrc\novd\noverlord-api\n');
  });

  it('absent: no second name placed leaves every old name', () => {
    expect(proved(box('ccrc-cli-sn-char-absent-').home)).toBe('ccrc\nccd\nccrc-api\n');
  });

  it('a tree with no decider leaves every old name, though every name is ours', () => {
    const b = box('ccrc-cli-sn-char-nodecider-');
    place(b);
    expect(proved(b.home, join(b.home, 'nowhere'))).toBe('ccrc\nccd\nccrc-api\n');
  });

  it('a decider that prints a name and then fails, or prints what is not one plain name, leaves the old name', () => {
    const b = box('ccrc-cli-sn-char-planted-');
    place(b);
    expect(proved(b.home, planted(b.home, 'printf "overlord\\n"; exit 3')), 'fails').toBe('ccrc\nccd\nccrc-api\n');
    expect(proved(b.home, planted(b.home, 'printf "OVERLORD\\n"')), 'capitalised').toBe('ccrc\nccd\nccrc-api\n');
    expect(proved(b.home, planted(b.home, 'printf "overlord\\novd\\n"')), 'two lines').toBe('ccrc\nccd\nccrc-api\n');
  });
});

/** A tree beside the checkout's: `<t>/ccd/*` link to the checkout's files and `<t>/deploy` to its `deploy/`, except the
 *  decider, which is `decider` (a script body) or nothing at all. `ccrc` finds its siblings through its own logical
 *  path, so a run of `<t>/ccd/ccrc` asks this tree's decider. */
function tree(home: string, decider: string | null): string {
  const t = join(home, 'tree');
  mkdirSync(join(t, 'ccd'), { recursive: true });
  for (const f of readdirSync(join(REPO, 'ccd'))) {
    if (f !== 'ccrc-second-names') symlinkSync(join(REPO, 'ccd', f), join(t, 'ccd', f));
  }
  symlinkSync(join(REPO, 'deploy'), join(t, 'deploy'));
  if (decider !== null) writeFileSync(join(t, 'ccd', 'ccrc-second-names'), `${decider}\n`, { mode: 0o755 });
  return join(t, 'ccd', 'ccrc');
}

interface Run { code: number; out: string }
/** One `ccrc` run under the fixture HOME; `out` is stdout then stderr. */
function ccrc(home: string, args: readonly string[], src = CCRC_SRC): Run {
  const r = spawnSyncGroup(BASH, [src, ...args], { env: env(home), encoding: 'utf8', timeout: 60_000 });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/** One message per family, each naming ccrc by `n`, and the refusal shape's own prefix, which keeps `ccrc`. */
const FAMILIES: ReadonlyArray<{ fam: string; args: readonly string[]; says: (n: string) => readonly string[] }> = [
  { fam: 'account', args: ['account'], says: (n) => [`"detail":"${n} account needs a subcommand. This build implements: `] },
  { fam: 'models', args: ['models'], says: (n) => [`"detail":"${n} models needs a lane id or a subcommand: ${n} models <id> {`,
    `or ${n} models {refresh|litellm}`, `\nccrc: ${n} models needs a lane id`] },
  { fam: 'codex', args: ['codex'], says: (n) => [`ccrc codex: usage: ${n} codex needs a subcommand: ${n} codex {start|stop|status|login|switch} <id>`,
    `or ${n} codex runtime remove.`] },
];

/** Every message of `fam` names ccrc by `n`, and the command is never named by the other name (the codex refusal's
 *  own `ccrc codex:` prefix aside, which names the program that speaks). */
function namesBy(r: Run, fam: (typeof FAMILIES)[number], n: string): void {
  expect(r.code, r.out).toBe(2);
  for (const s of fam.says(n)) expect(r.out, `${fam.fam}: ${s}`).toContain(s);
  const other = n === 'overlord' ? 'ccrc' : 'overlord';
  expect(r.out.replaceAll('ccrc codex: ', ''), `${fam.fam}: never "${other} ${fam.fam} "`).not.toContain(`${other} ${fam.fam} `);
}

describe('the account, models and codex verbs name ccrc by the proved name (C2.4 PR A)', () => {
  for (const fam of FAMILIES) {
    it(`${fam.fam}, ours: overlord is our link here, so the message names overlord`, () => {
      const b = box(`ccrc-cli-sn-${fam.fam}-ours-`);
      place(b);
      namesBy(ccrc(b.home, fam.args), fam, 'overlord');
    });

    it(`${fam.fam}, foreign: a file at overlord that ccrc did not place leaves ccrc`, () => {
      const b = box(`ccrc-cli-sn-${fam.fam}-foreign-`);
      place(b);
      unlinkSync(join(b.bin, 'overlord'));
      writeFileSync(join(b.bin, 'overlord'), '#!/bin/sh\necho somebody else\n', { mode: 0o755 });
      namesBy(ccrc(b.home, fam.args), fam, 'ccrc');
    });

    it(`${fam.fam}, absent: no overlord placed leaves ccrc`, () => {
      namesBy(ccrc(box(`ccrc-cli-sn-${fam.fam}-absent-`).home, fam.args), fam, 'ccrc');
    });

    it(`${fam.fam}, no answer: a tree with no decider, an unreadable one, one that fails, or one that answers what is not one plain name leaves ccrc though overlord is ours`, () => {
      const shapes: ReadonlyArray<[string, string | null, number?]> = [
        ['nodecider', null],
        ['unreadable', 'printf "overlord\\n"', 0o000],
        ['fails', 'printf "overlord\\n"; exit 3'],
        ['capitalised', 'printf "OVERLORD\\n"'],
        ['twolines', 'printf "overlord\\novd\\n"'],
      ];
      for (const [shape, body, mode] of shapes) {
        const b = box(`ccrc-cli-sn-${fam.fam}-${shape}-`);
        place(b);
        const src = tree(b.home, body);
        if (mode !== undefined) chmodSync(join(b.home, 'tree', 'ccd', 'ccrc-second-names'), mode);
        const r = ccrc(b.home, fam.args, src);
        expect(r.out, shape).not.toContain(`overlord ${fam.fam} `);
        namesBy(r, fam, 'ccrc');
      }
    });
  }

  it('the help names overlord in the models and codex paragraphs where it is ours, and ccrc where it is absent', () => {
    const b = box('ccrc-cli-sn-usage-ours-');
    place(b);
    const ours = ccrc(b.home, ['--help']);
    expect(ours.code, ours.out).toBe(0);
    expect(ours.out).toContain('"overlord models <id> show" reports it');
    expect(ours.out).toContain('"overlord codex start <id>" starts what is not');
    const absent = ccrc(box('ccrc-cli-sn-usage-absent-').home, ['--help']);
    expect(absent.out).toContain('"ccrc models <id> show" reports it');
    expect(absent.out).toContain('"ccrc codex start <id>" starts what is not');
  });

  it('a run asks the decider once for each name, however many of its messages print one', () => {
    const b = box('ccrc-cli-sn-once-');
    const log = join(b.home, 'asked.log');
    // The decider logs each ask and answers the second name, so a second ask would show in the log.
    const src = tree(b.home, `printf '%s\\n' "$2" >> ${shq(log)}\ncase "$2" in ccrc) echo overlord ;; ccd) echo ovd ;; *) echo "$2" ;; esac`);
    // `codex --help` asks in the verb, then prints the help, which asks again.
    const r = ccrc(b.home, ['codex', '--help'], src);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('"overlord codex start <id>"');
    expect(readFileSync(log, 'utf8')).toBe('ccrc\nccd\n');
  });

  /** `account remove`'s refusal when a usage poll outlives its wait (`_acct_remove_usage`), reached by sourcing `ccrc`
   *  with the unit layer stubbed: the timer either this run disabled (`enabled` 1) or one that was never enabled (0). */
  function removeRefusal(home: string, enabled: 0 | 1): string {
    const units = join(home, 'units');
    mkdirSync(units, { recursive: true });
    writeFileSync(join(units, 'ccrc-codex-usage@.service'), '');
    const body = [
      'set -uo pipefail', `. ${shq(CCRC_SRC)}`, '_ccrc_ask_names',
      `BOX_UNIT_DIR=${shq(units)}; CCD_OS=linux; ENABLED=${enabled}; n=0`,
      `_codex_usage_timer() { printf 'ccrc-codex-usage@%s.timer' "$1"; }`,
      `_codex_usage_wants() { printf '%s' "$HOME/wants"; }`,
      '_codex_bus_defaults() { :; }', 'systemctl() { return 0; }', 'sleep() { :; }',
      '_svc_is_active() { printf active; }', '_acct_usage_wait_secs() { printf 0; }',
      `_acct_refuse() { printf '%s\\n' "$3"; exit "$1"; }`,
      '_codex_usage_enabled() { n=$((n+1)); [ "$ENABLED" = 1 ] && [ "$n" -eq 1 ]; }',
      '_acct_remove_usage ext-a "The roster entry still stands."',
    ].join('\n');
    const r = spawnSyncGroup(BASH, ['-c', body], { env: env(home), encoding: 'utf8', timeout: 30_000 });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(1);
    return r.stdout ?? '';
  }

  it('account remove: a poll that outlives its wait names the proved command in its install and retry hints', () => {
    for (const enabled of [1, 0] as const) {
      const b = box(`ccrc-cli-sn-remove-ours-${enabled}-`);
      place(b);
      const ours = removeRefusal(b.home, enabled);
      expect(ours, `ours ${enabled}`).toContain(enabled ? 'this run disabled it' : 'this run did not disable it');
      expect(ours, `ours ${enabled}`).toContain(`'overlord install' enables it again for a lane that is still codex.`);
      expect(ours, `ours ${enabled}`).toContain(`Retry 'overlord account remove --id ext-a' once`);
      expect(ours, `ours ${enabled}`).not.toContain(`'ccrc install'`);
      expect(ours, `ours ${enabled}`).not.toContain(`'ccrc account remove`);
      const absent = removeRefusal(box(`ccrc-cli-sn-remove-absent-${enabled}-`).home, enabled);
      expect(absent, `absent ${enabled}`).toContain(`'ccrc install' enables it again for a lane that is still codex.`);
      expect(absent, `absent ${enabled}`).toContain(`Retry 'ccrc account remove --id ext-a' once`);
      expect(absent, `absent ${enabled}`).not.toContain('overlord');
    }
  });

  it('models show: the summary on stderr names the proved command in its init and refresh hints', () => {
    const roster = JSON.stringify({ version: 1, accounts: [{ id: 'claude', label: 'claude', configDirSuffix: '.claude',
      exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' }, { id: 'gpt', label: 'gpt', configDirSuffix: '.claude-gpt',
      exec: { kind: 'external' }, homeAble: false, hue: 'magenta', telemetry: 'none' }] });
    const show = (home: string): Run => {
      mkdirSync(join(home, '.ccrc'), { recursive: true });
      writeFileSync(join(home, '.ccrc', 'accounts.json'), roster);
      return ccrc(home, ['models', 'gpt', 'show']);
    };
    const b = box('ccrc-cli-sn-models-show-ours-');
    place(b);
    const ours = show(b.home);
    expect(ours.code, ours.out).toBe(0);
    expect(ours.out).toContain('Run: overlord models gpt init <codex|openrouter|compatible>');
    expect(ours.out).toContain('catalogue: never probed — run: overlord models refresh gpt');
    expect(ours.out).not.toContain('ccrc models');
    const absent = show(box('ccrc-cli-sn-models-show-absent-').home);
    expect(absent.code, absent.out).toBe(0);
    expect(absent.out).toContain('Run: ccrc models gpt init <codex|openrouter|compatible>');
    expect(absent.out).toContain('catalogue: never probed — run: ccrc models refresh gpt');
    expect(absent.out).not.toContain('overlord');
  });

  it('sourcing ccrc asks nothing: the names stay the old ones until a verb asks', () => {
    const b = box('ccrc-cli-sn-source-');
    place(b);
    const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\nprintf '%s %s\\n' "$NAME_CCRC" "$NAME_CCD"\n_ccrc_ask_names\nprintf '%s %s\\n' "$NAME_CCRC" "$NAME_CCD"`],
      { env: env(b.home), encoding: 'utf8', timeout: 30_000 });
    expect(r.stdout).toBe('ccrc ccd\noverlord ovd\n');
  });
});
