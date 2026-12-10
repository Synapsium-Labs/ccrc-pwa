// The proved command names in `ccrc`'s own messages (the rebrand to Overlord, phase 3, the text, piece C2.4 PR A; spec
// 2026-11-29 §5). A message names `overlord` or `ovd` only where the second names' one decider proves that name ours on
// this box (`ccrc-second-names name`, verdict `ours`), and the old name on every other verdict, or when the decider does
// not answer.
//
// CHARACTERIZATION FIRST: the first describe pins the name helper's inputs and outputs as doctor's `_dr_proved_name`
// had them on `main`, before the helper moved into `ccd/ccrc` so that doctor and the CLI call one copy.
//
// Fixture HOMEs only. The PATH is the fixture's own `tools` directory, holding links to the runner's node and jq (the
// account and models verbs probe for both before the messages these cases read) and to the runner's bash, then the two
// system directories: nothing from the real HOME, and no reliance on where a runner image keeps node. The bash link
// stands where an installed box has its own: the product needs a bash of 4.4 or later ahead of `/bin` (the install
// checks it), and a Mac's `/bin/bash` is 3.2, so a bare `bash` the product runs (deploy's remote ask) must not find it.
import { describe, expect, it } from 'vitest';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { BASH, CCRC_SRC, REPO, realPath, shq } from './ccrc-doctorFixture.js';
import { IS_DARWIN } from './platformFixtures.js';

removeTmpFixturesEachTest();

const DECIDER = join(REPO, 'ccd', 'ccrc-second-names');
const SYS_PATH = '/usr/bin:/bin';
const TOOLS = ['node', 'jq', 'bash'].map((t) => [t, realPath(t)] as const);

/** A fixture HOME whose `.local/bin` holds the named first names, each a small script. */
function box(prefix: string, olds: readonly string[] = ['ccrc', 'ccd', 'ccrc-api']): { home: string; bin: string } {
  const home = mkTmp(prefix);
  const bin = join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  for (const o of olds) writeFileSync(join(bin, o), `#!/bin/sh\necho ${o}\n`, { mode: 0o755 });
  return { home, bin };
}
/** `<home>/tools`, made once per HOME: a link to the runner's own node, jq and bash. */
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

  it('models show: the settings-drift hint names the proved command too (review 4770 F4)', () => {
    // `_models_summary` fed one body whose settings have drifted, after the verb's ask, so the third `\($ccrc)` hint is
    // pinned beside the init and refresh hints the case above pins.
    const body = JSON.stringify({ id: 'gpt', anthropic: false, registry: { probe: 'never', subagent: 'sonnet', classes: {} },
      windows: { state: 'absent' }, advance: null, derived: { unclassified: [], retired: [], available: ['a'] },
      settingsDrift: ['ANTHROPIC_MODEL'] });
    const drift = (home: string): string => {
      const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n_ccrc_ask_names\n_models_summary ${shq(body)}`],
        { env: env(home), encoding: 'utf8', timeout: 30_000 });
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      return r.stderr ?? '';
    };
    const b = box('ccrc-cli-sn-models-drift-ours-');
    place(b);
    expect(drift(b.home)).toContain('has drifted from the registry on: ANTHROPIC_MODEL — re-materialise by running any models mutation, e.g. overlord models gpt set-subagent sonnet');
    expect(drift(box('ccrc-cli-sn-models-drift-absent-').home)).toContain('e.g. ccrc models gpt set-subagent sonnet');
  });

  it('sourcing ccrc asks nothing: the names stay the old ones until a verb asks', () => {
    const b = box('ccrc-cli-sn-source-');
    place(b);
    const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\nprintf '%s %s\\n' "$NAME_CCRC" "$NAME_CCD"\n_ccrc_ask_names\nprintf '%s %s\\n' "$NAME_CCRC" "$NAME_CCD"`],
      { env: env(b.home), encoding: 'utf8', timeout: 30_000 });
    expect(r.stdout).toBe('ccrc ccd\noverlord ovd\n');
  });
});

// ── C2.4 PR B: the update, rollback, rollout, versions, channel, install and uninstall verbs, and deploy.sh ──────────
// The same rule: a message names the second name only where the decider proves it ours, the old name on every other
// verdict or no answer. A run that moves this box DOWN (rollback, `update --downgrade`, and update's `--from` rollback,
// restore and watchdog runs) asks nothing and keeps the old names, because its lines are about a build that may predate
// the second names.

/** A PATH that holds every program of the system directories and the fixture's node and jq, except `tool`: one directory
 *  of links, so the absence is exactly one program and the rest of the run finds what it needs. */
function without(home: string, tool: string): string {
  const d = join(home, `no-${tool}`);
  mkdirSync(d, { recursive: true });
  for (const [name, real] of TOOLS) if (name !== tool) symlinkSync(real, join(d, name));
  for (const sys of SYS_PATH.split(':')) {
    for (const f of readdirSync(sys)) {
      if (f !== tool && !existsSync(join(d, f))) symlinkSync(join(sys, f), join(d, f));
    }
  }
  return d;
}
/** One `ccrc` run under the fixture HOME with `tool` off the PATH. */
function ccrcWithout(home: string, tool: string, args: readonly string[], src = CCRC_SRC): Run {
  const r = spawnSyncGroup(BASH, [src, ...args], { env: { HOME: home, PATH: without(home, tool), LC_ALL: 'C' }, encoding: 'utf8', timeout: 60_000 });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/** One message per verb, reached on a bare fixture HOME, each naming ccrc by `n`. */
const VERBS: ReadonlyArray<{ verb: string; run: (home: string, src?: string) => Run; code: number; says: (n: string) => string }> = [
  { verb: 'install', run: (h, s) => ccrcWithout(h, 'node', ['install'], s), code: 1, says: (n) => `node is required by '${n} install'` },
  { verb: 'update', run: (h, s) => ccrcWithout(h, 'curl', ['update', '--check'], s), code: 1, says: (n) => `curl is required by '${n} update --check' but is not on PATH` },
  { verb: 'rollout', run: (h, s) => ccrcWithout(h, 'ssh', ['rollout'], s), code: 2, says: (n) => `rollout: ssh is required by '${n} rollout' but is not on PATH` },
  { verb: 'uninstall', run: (h, s) => ccrcWithout(h, 'node', ['uninstall'], s), code: 1, says: (n) => `node is required by '${n} uninstall' but is not on PATH` },
  // A Mac is never centrally managed, and the verb says so in its own words (`cmd_channel`'s macos arm).
  { verb: 'channel', run: (h, s) => ccrc(h, ['channel'], s), code: 1,
    says: (n) => `no control plane on this box${IS_DARWIN ? ' (macOS: not centrally managed)' : ''} — '${n} update' follows stable` },
  { verb: 'versions', run: (h, s) => { mkdirSync(join(h, 'ccrc'), { recursive: true }); return ccrc(h, ['versions'], s); }, code: 0,
    says: (n) => `versions: $HOME/ccrc is a directory — not versioned yet; the next ${n} install or update migrates it` },
];

describe('the update, rollout, versions, channel, install and uninstall verbs name ccrc by the proved name (C2.4 PR B)', () => {
  for (const v of VERBS) {
    it(`${v.verb}: ours names overlord; foreign, absent and no answer name ccrc`, () => {
      const ours = box(`ccrc-cli-sn-b-${v.verb}-ours-`);
      place(ours);
      const o = v.run(ours.home);
      expect(o.code, o.out).toBe(v.code);
      expect(o.out, 'ours').toContain(v.says('overlord'));
      expect(o.out, 'ours').not.toContain(v.says('ccrc'));

      const foreign = box(`ccrc-cli-sn-b-${v.verb}-foreign-`);
      place(foreign);
      unlinkSync(join(foreign.bin, 'overlord'));
      writeFileSync(join(foreign.bin, 'overlord'), '#!/bin/sh\necho somebody else\n', { mode: 0o755 });
      expect(v.run(foreign.home).out, 'foreign').toContain(v.says('ccrc'));

      const absent = v.run(box(`ccrc-cli-sn-b-${v.verb}-absent-`).home);
      expect(absent.out, 'absent').toContain(v.says('ccrc'));
      expect(absent.out, 'absent').not.toContain(v.says('overlord'));   // the message, not the whole output: a checkout path may hold the word

      for (const [shape, body] of [['nodecider', null], ['fails', 'printf "overlord\\n"; exit 3']] as const) {
        const b = box(`ccrc-cli-sn-b-${v.verb}-${shape}-`);
        place(b);
        const r = v.run(b.home, tree(b.home, body));
        expect(r.out, shape).toContain(v.says('ccrc'));
        expect(r.out, shape).not.toContain(v.says('overlord'));
      }
    });
  }

  it('install: both next-step hints carry the ccd name through $NAME_CCD (which the verb\'s ask sets to ovd where it is ours)', () => {
    // The two lines print only at the end of a whole install, which no fixture here runs, so the source is read: both
    // copies name ccd through the variable the sourcing case above proves, and neither keeps the literal.
    const src = readFileSync(CCRC_SRC, 'utf8');
    expect(src.split('echo "install: next: add your first session with: $NAME_CCD menu   (and read $BOX_ENV_FILE)"').length - 1).toBe(2);
    expect(src).not.toContain('add your first session with: ccd menu');
  });

  /** A tree whose decider logs every ask, answering the second names, so a run that asks shows it in `asked.log`. */
  function logged(home: string): { src: string; asked: () => string } {
    const log = join(home, 'asked.log');
    const src = tree(home, `printf '%s\\n' "$2" >> ${shq(log)}\ncase "$2" in ccrc) echo overlord ;; ccd) echo ovd ;; *) echo "$2" ;; esac`);
    return { src, asked: () => (existsSync(log) ? readFileSync(log, 'utf8') : '') };
  }

  it('rollback asks nothing: its refusal names ccrc, though overlord is ours', () => {
    const b = box('ccrc-cli-sn-b-rollback-');
    place(b);
    const t = logged(b.home);
    const r = ccrc(b.home, ['rollback'], t.src);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain('rollback: nothing to roll back to');
    expect(r.out).toContain('name one: ccrc rollback --to vX.Y.Z');
    expect(r.out).not.toContain('overlord rollback');
    expect(t.asked(), 'a rollback asked the decider').toBe('');
  });

  it('update asks once on a run that moves this box up, and never on one that moves it down', () => {
    // Each run stops at an exclusivity refusal after the ask's place in `cmd_update`, before anything is measured.
    const asks = (args: readonly string[]): string => {
      const b = box('ccrc-cli-sn-b-update-ask-');
      const t = logged(b.home);
      const r = ccrc(b.home, args, t.src);
      expect(r.code, r.out).toBe(2);
      expect(r.out).toContain('are exclusive');
      return t.asked();
    };
    expect(asks(['update', '--check', '--force']), 'an update up').toBe('ccrc\nccd\n');
    expect(asks(['update', '--check', '--downgrade']), '--downgrade').toBe('');
    for (const from of ['rollback', 'restore', 'watchdog']) expect(asks(['update', '--check', '--from', from]), `--from ${from}`).toBe('');
    expect(asks(['update', '--check', '--from', 'cli']), '--from cli').toBe('ccrc\nccd\n');
  });

  it('update: the rerun hint of an install that died midway names the proved command on a run that asked, and a rollback\'s keeps ccrc (review 4877 F1)', () => {
    // `_upd_rerun_hint` is printed as "rerun: ..." by an update whose install died after the tree moved. A run that moves
    // the box up asked the decider; the watchdog, which reads a report's own `from`, never asks.
    const hint = (home: string, from: string, ask: boolean): string => {
      const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n${ask ? '_ccrc_ask_names\n' : ''}`
        + `UPD_FROM=${from} UPD_VERSION=v9.8.7 _upd_rerun_hint`], { env: env(home), encoding: 'utf8', timeout: 30_000 });
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      return r.stdout ?? '';
    };
    const ours = box('ccrc-cli-sn-b-rerun-ours-');
    place(ours);
    for (const from of ['cli', 'pwa', 'rollout']) expect(hint(ours.home, from, true), `ours, --from ${from}`).toBe('overlord update --to v9.8.7 --force');
    for (const from of ['rollback', 'watchdog', 'restore']) expect(hint(ours.home, from, true), `ours, --from ${from}`).toBe('ccrc rollback --to v9.8.7');
    expect(hint(ours.home, 'cli', false), 'ours, a run that never asked (the watchdog)').toBe('ccrc update --to v9.8.7 --force');
    expect(hint(box('ccrc-cli-sn-b-rerun-absent-').home, 'cli', true), 'absent').toBe('ccrc update --to v9.8.7 --force');
  });

  it('the answer stays in the run that asked: a child (the staged install an update runs, and its doctor) is handed none and asks its own tree (review 4877 F2)', () => {
    const ours = box('ccrc-cli-sn-b-child-ours-');
    place(ours);
    // The parent's ask exports nothing: a child process sees no answer at all.
    const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n_ccrc_ask_names\nprintf '%s %s\\n' "$NAME_CCRC" "$NAME_CCD"\n`
      + `${shq(BASH)} -c 'printf "%s %s %s\\n" "\${NAME_CCRC-unset}" "\${NAME_CCD-unset}" "\${NAMES_ASKED-unset}"'`],
    { env: env(ours.home), encoding: 'utf8', timeout: 30_000 });
    expect(r.stdout, `${r.stdout}${r.stderr}`).toBe('overlord ovd\nunset unset unset\n');
    // And a run started with another run's answer in its environment asks its own decider: on a box where overlord is
    // absent it names ccrc, and where overlord is ours, overlord.
    const handed = (home: string, n: string, d: string, asked: string): Run => {
      const c = spawnSyncGroup(BASH, [CCRC_SRC, 'channel'], { env: { ...env(home), NAME_CCRC: n, NAME_CCD: d, NAMES_ASKED: asked }, encoding: 'utf8', timeout: 60_000 });
      return { code: c.status ?? -1, out: `${c.stdout ?? ''}${c.stderr ?? ''}` };
    };
    const says = VERBS.find((v) => v.verb === 'channel')!.says;
    const absent = handed(box('ccrc-cli-sn-b-child-absent-').home, 'overlord', 'ovd', '1');
    expect(absent.out, 'absent, handed overlord').toContain(says('ccrc'));
    expect(absent.out, 'absent, handed overlord').not.toContain(says('overlord'));   // the message: a checkout path may hold the word
    expect(handed(ours.home, 'ccrc', 'ccd', '1').out, 'ours, handed ccrc').toContain(says('overlord'));
  });

  // Both arms of `_plat_timeout`: the fixture PATH finds GNU `timeout` on Linux, and a PATH without it takes the pure-bash
  // arm, which a Mac takes on the fixture PATH too (it ships no `timeout`, and Homebrew's `gtimeout` is off this PATH).
  // That arm sends one TERM to the decider's own pid, so the planted decider becomes its sleep (`exec`): a child that
  // kept the substitution's pipe open would hold the ask past the bound on that arm, and one sent elsewhere would be
  // left running after the run, which the spawn helper kills and fails (review 4892 F1).
  it.each([
    ['the fixture PATH', (home: string, args: readonly string[], src: string) => ccrc(home, args, src)],
    ['a PATH without timeout (the pure-bash arm)', (home: string, args: readonly string[], src: string) => ccrcWithout(home, 'timeout', args, src)],
  ] as const)('a decider that outlasts its two-second bound leaves the old names, and the run waits about two seconds an ask for it, on %s (review 4877 F4, review 4892 F1, A6)', (_arm, run) => {
    const quick = box('ccrc-cli-sn-b-quick-');
    place(quick);
    const t0 = Date.now();
    const asked = run(quick.home, ['channel'], tree(quick.home, 'printf "overlord\\n"'));
    const base = Date.now() - t0;
    const says = VERBS.find((v) => v.verb === 'channel')!.says;
    expect(asked.out, 'the tree\'s own decider is the one asked').toContain(says('overlord'));
    const b = box('ccrc-cli-sn-b-slow-');
    place(b);
    // Asked twice a run (ccrc, then ccd): unbounded, these two asks alone would take twenty seconds.
    const src = tree(b.home, 'exec sleep 10');
    const t1 = Date.now();
    const r = run(b.home, ['channel'], src);
    const took = Date.now() - t1;
    expect(r.out).toContain(says('ccrc'));
    expect(r.out).not.toContain(says('overlord'));
    // Two asks bounded at two seconds add about four seconds to the same run with a decider that answers at once; a
    // bound of three seconds would add six.
    expect(took - base, `two asks bounded at two seconds (run ${took} ms, the same run with a quick decider ${base} ms)`).toBeLessThan(5_000);
  }, 60_000);
});

describe('deploy.sh names ccrc and ccd on the box by the box\'s proved names (C2.4 PR B)', () => {
  const deploySh = readFileSync(join(REPO, 'deploy', 'deploy.sh'), 'utf8');
  const asker = /^DN_CCRC=ccrc DN_CCD=ccd DN_ASKED=0\ndeploy_ask_names\(\) \{[\s\S]*?\n\}\n/m.exec(deploySh)?.[0];
  const graphify = deploySh.split('\n').find((l) => l.includes('graphify: no pin on box'))?.trim();

  /** A fixture HOME standing in for the box: `ssh` is a stub that runs the remote command there and logs each call, and
   *  `~/ccrc` is `tree` (the checkout, a tree whose ccrc lacks the helper, or nothing). Prints what deploy_ask_names
   *  set, after two asks, then the graphify hint line on a box with no pin. */
  function deploy(home: string, tree: 'checkout' | 'old' | 'none' | 'shouting', sshFails = false): { names: string; hint: string; calls: number } {
    const stub = join(home, 'ssh-stub');
    const calls = join(home, 'ssh-calls');
    writeFileSync(stub, `#!${BASH}\necho x >> ${shq(calls)}\n${sshFails ? 'exit 255\n' : ''}shift\nexec ${shq(BASH)} -c "$1"\n`, { mode: 0o755 });
    if (tree === 'checkout') symlinkSync(REPO, join(home, 'ccrc'));
    if (tree === 'old' || tree === 'shouting') {
      mkdirSync(join(home, 'ccrc', 'ccd'), { recursive: true });
      writeFileSync(join(home, 'ccrc', 'ccd', 'ccrc'), tree === 'old' ? 'PROG=ccrc\n'
        : '_ccrc_ask_names() { NAME_CCRC=OVERLORD NAME_CCD=ovd; }\n');
    }
    const script = [asker, `SSH=(${shq(stub)}); BOX=box-a`, 'deploy_ask_names', 'deploy_ask_names',
      'printf "%s %s\\n" "$DN_CCRC" "$DN_CCD"', graphify].join('\n');
    const r = spawnSyncGroup(BASH, ['-c', script], { env: env(home), encoding: 'utf8', timeout: 60_000 });
    const lines = (r.stdout ?? '').split('\n');
    return { names: lines[0] ?? '', hint: lines.slice(1).join('\n'), calls: existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').filter(Boolean).length : 0 };
  }

  it('the asker and the hint are where this suite reads them', () => {
    expect(asker, 'deploy.sh has no deploy_ask_names').toBeTruthy();
    expect(graphify, 'deploy.sh has no graphify hint').toBeTruthy();
  });

  it('ours: the box\'s decider proves both names, so the hint names overlord; asked once over two calls', () => {
    const b = box('deploy-sn-ours-');
    place(b);
    const d = deploy(b.home, 'checkout');
    expect(d.names).toBe('overlord ovd');
    expect(d.hint).toContain('graphify: no pin on box — run overlord install once; skill deferred');
    // Two ssh calls in all: the one ask, then the hint's own.
    expect(d.calls).toBe(2);
  });

  it('absent: no second name placed on the box leaves ccrc', () => {
    const d = deploy(box('deploy-sn-absent-').home, 'checkout');
    expect(d.names).toBe('ccrc ccd');
    expect(d.hint).toContain('graphify: no pin on box — run ccrc install once; skill deferred');
  });

  it('no answer: no tree on the box, a tree older than the helper, an answer that is not plain words, or a failing ssh leaves ccrc though the names are ours', () => {
    for (const [shape, tree, fails] of [['no tree', 'none', false], ['old tree', 'old', false], ['shouting', 'shouting', false],
      ['ssh fails', 'checkout', true]] as const) {
      const b = box(`deploy-sn-${tree}-${fails ? 'fail' : 'ok'}-`);
      place(b);
      const d = deploy(b.home, tree, fails);
      expect(d.names, shape).toBe('ccrc ccd');
      if (!fails) expect(d.hint, shape).toContain('run ccrc install once');
    }
  });

  it('deploy.sh asks once, after the shim step has placed the second names and before the graphify hint and the sweep read the answer (review 4892 F2)', () => {
    const lines = deploySh.split('\n');
    const code = (l: string): string => l.replace(/#.*$/, '').trim();
    const calls = lines.flatMap((l, i) => (code(l) === 'deploy_ask_names' ? [i] : []));
    expect(calls, 'one call of deploy_ask_names outside its definition').toHaveLength(1);
    const ask = calls[0];
    const shimDef = lines.findIndex((l) => /^install_ccrc_shim\(\) \{/.test(l));
    const shimEnd = lines.findIndex((l, i) => i > shimDef && l === '}');
    const placeAt = lines.findIndex((l) => l.includes('ccrc-second-names place "$HOME/.local/bin"'));
    expect(shimDef, 'install_ccrc_shim is defined').toBeGreaterThan(-1);
    expect(placeAt > shimDef && placeAt < shimEnd, 'the second names are placed inside install_ccrc_shim').toBe(true);
    let shimCall = -1;
    for (let i = shimEnd + 1; i < ask; i++) if (code(lines[i]) === 'install_ccrc_shim') shimCall = i;
    expect(shimCall, 'install_ccrc_shim runs before the ask').toBeGreaterThan(-1);
    const hint = lines.findIndex((l) => l.includes('graphify: no pin on box'));
    const sweep = lines.findIndex((l) => l.includes('"DN_CCD=$DN_CCD; $SWEEP_CMD"'));
    expect(hint, 'the graphify hint reads the answer after the ask').toBeGreaterThan(ask);
    expect(sweep, 'the sweep reads the answer after the ask').toBeGreaterThan(ask);
  });

  /** The supervisor sweep's warning loop for a FAILED unit (the box-side text's last loop), as deploy.sh sends it: the
   *  answer rides the assignment in front of the remote command. `systemctl` is stubbed on the box to list one failed
   *  unit. Prints what the box printed on stderr. */
  const failedLoop = ((): string | undefined => {
    const lines = deploySh.split('\n');
    const at = lines.findIndex((l) => l.includes('is FAILED — try-restart skipped it'));
    if (at < 1) return undefined;
    return `${lines[at - 1].trim().replace(/^&& /, '')}\n${lines[at].trim().replace(/'$/, '')}`;
  })();
  function sweepWarning(home: string): string {
    const stub = join(home, 'ssh-stub');
    writeFileSync(stub, `#!${BASH}\nshift\nexec ${shq(BASH)} -c "$1"\n`, { mode: 0o755 });
    symlinkSync(REPO, join(home, 'ccrc'));
    const remote = `systemctl() { printf 'claude-session@cc-a.service loaded failed failed x\\n'; }\n${failedLoop}`;
    const script = [asker, `SSH=(${shq(stub)}); BOX=box-a`, 'deploy_ask_names', `SWEEP=${shq(remote)}`,
      '"${SSH[@]}" "$BOX" "DN_CCD=$DN_CCD; $SWEEP"'].join('\n');
    const r = spawnSyncGroup(BASH, ['-c', script], { env: env(home), encoding: 'utf8', timeout: 60_000 });
    return r.stderr ?? '';
  }

  it('the sweep\'s warning for a failed unit names the box\'s proved ccd: ovd where it is ours, ccd where it is absent (review 4877 A4)', () => {
    expect(failedLoop, 'deploy.sh has no failed-unit warning loop').toBeTruthy();
    const b = box('deploy-sn-sweep-ours-');
    place(b);
    expect(sweepWarning(b.home)).toContain('deploy: warning: claude-session@cc-a.service is FAILED — try-restart skipped it and this sweep did not verify it. On the box: systemctl --user reset-failed claude-session@cc-a.service, then ovd start the session');
    const absent = sweepWarning(box('deploy-sn-sweep-absent-').home);
    expect(absent).toContain(', then ccd start the session');
    expect(absent).not.toContain('then ovd start');
  });
});
