// server/test/ccd-spawn-child-settings.test.ts
//
// Plan Task 15 (spec §6.6, D-5299, D-5391): a dispatched child (a row with `.child`) spawns with the box's one managed
// deny file through `--settings` and with its Bash tool pinned to bash, and the spawn records both
// (`$REG/<id>.deny-settings`, `$REG/<id>.childshell`); a row without `.child` writes neither. The CHILD layer is
// measured here alone: `install()` removes the account deny file the installer also writes (D-6202), whose layer on
// every row, this file's child lines merged with it included, is `ccd-spawn-account-settings.test.ts`'s. The harness and the RESUME_DIES substrate are `ccd-route-spawn.test.ts`'s, so both spawn lines (the
// `--resume` primary and the `--session-id` retry) are measured.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ghContainedEnv, type CcdHarness, toolAdjToken as adj, sessionTmpToken, sessionPanePath } from './ccdWsHelpers.js';
import { paneFragment } from './worktreeIdentityFixture.js';   // path-identity W3 (R8): the pane's entry-identity writer, read from ccd's composer
import { CHILD_DENY_RULES, CHILD_DENY_PATH_QUALIFIED, childDenyRules } from '../../shared/api.js';
import { FORBIDDEN_CCD_VERBS } from '../src/coord/approvalguard.js';
import { childShellOf, denySettingsOf, readSessionRecord } from '../src/registry.js';
import { loadConfig } from '../src/config.js';
import { localIO } from '../src/io.js';
import { mkTmp } from './tmpHelpers.js';
import { seedRoster } from './helpers.js';

const INSTALLER = path.resolve(__dirname, '../../ccd/install-session-hooks.sh');

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-ccd-child-deny-'); });
afterEach(() => { h.cleanup(); });

const RESUME_DIES = `sleep() { :; };
    tmux() {
      echo "tmux $*" >> "$HOME/ccd-calls"
      case "$1" in
        new-session)  case "$*" in *--session-id*) : > "$HOME/pane-up" ;; esac ;;
        has-session)  [[ -e "$HOME/pane-up" ]] ;;
        list-sessions) return 0 ;;
      esac
    };`;
const UUID = 'deadbeef-0000-4000-8000-000000000000';
const CHILD = 'project-a-quiet-basin';
const TOP = 'project-a-calm-mesa';
const denyFile = (): string => path.join(h.home, '.cc-sessions', 'child-deny.settings.json');
const sha = (p: string): string => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const install = (): void => {
  execFileSync('bash', [INSTALLER, '--homes'], { env: ghContainedEnv(h.home, { ...process.env, HOME: h.home }, { systemd: true, tmux: true }) });
  fs.rmSync(path.join(h.home, '.cc-sessions', 'account-deny.settings.json'), { force: true });   // the child layer alone (D-6202)
};
const seed = (id: string, child: boolean): void => {
  h.sh(`_reg_set ${id} wrapper claude
        _reg_set ${id} workdir '${h.home}'
        _reg_set ${id} uuid ${UUID}${child ? `\n        _reg_set ${id} child 17` : ''}`);
};
const composed = (line: string): string => {
  const m = /^tmux new-session -d -s \S+ -x \d+ -y \d+ (.*)$/.exec(line);
  expect(m, line).not.toBeNull();
  return m![1]!;
};
const spawnBoth = (id: string): string[] => {
  h.sh(`rm -f "$HOME/ccd-calls" "$HOME/pane-up"`);
  h.sh(`${RESUME_DIES} _spawn_start ${id} resume 2>/dev/null`);
  const lines = h.calls().filter((c) => c.startsWith('tmux new-session'));
  expect(lines).toHaveLength(2);
  return lines.map(composed);
};
/** Today's argv for a top-level row, spelled from ccd's own `_resume_env` and `_tool_adj_env` (D-5241, Linux only)
 *  (`ccd-route-spawn.test.ts`'s rule). */
const today = (sidflag: string): string =>
  `cd '${h.home}' && ${paneFragment(h, TOP, h.home)}true; cd '${h.home}' && exec env COLORTERM=truecolor ${h.sh('_resume_env')}${adj(h)}${sessionTmpToken(h)} ${sessionPanePath(h)} '${h.home}/.local/bin/claude' --effort high ${sidflag} --dangerously-skip-permissions`;
/** A child's argv: today's, plus its temp root and the shell pin in the env, and `--settings` before the id flag. */
const childLine = (id: string, settings: string, sidflag: string): string =>
  `cd '${h.home}' && ${paneFragment(h, id, h.home)}true; cd '${h.home}' && exec env COLORTERM=truecolor ${h.sh('_resume_env')}${adj(h)} TMPDIR='${h.home}/.cc-tmp/${id}'${sessionTmpToken(h, `${h.home}/.cc-tmp/${id}`)} `
  + `CLAUDE_CODE_SHELL=/bin/bash ${sessionPanePath(h)} '${h.home}/.local/bin/claude' --effort high --settings '${settings}' ${sidflag} --dangerously-skip-permissions`;

describe('CHILD_DENY_RULES (spec §6.6)', () => {
  it('is Task 12\'s forbidden ccd verbs, then the child-scope `ccd ws-add` (D-8978), then ccrc update, rollback and rollout, then claude install and update; the path-qualified forms wait on Task 13', () => {
    expect(CHILD_DENY_PATH_QUALIFIED).toBe(false);
    // Each ccd and ccrc rule under both names, the old one first (rebrand phase 3, `commandNames`).
    expect(CHILD_DENY_RULES).toEqual([
      ...FORBIDDEN_CCD_VERBS.flatMap((v) => [`Bash(ccd ${v}:*)`, `Bash(ovd ${v}:*)`]), 'Bash(ccd ws-add:*)', 'Bash(ovd ws-add:*)',
      'Bash(ccd kit-run:*)', 'Bash(ovd kit-run:*)',
      'Bash(ccrc update:*)', 'Bash(overlord update:*)', 'Bash(ccrc rollback:*)', 'Bash(overlord rollback:*)',
      'Bash(ccrc rollout:*)', 'Bash(overlord rollout:*)',
      'Bash(ccrc setup:*)', 'Bash(overlord setup:*)',   // the operator's terminal finish (effortless install wave 9)
      'Bash(ccrc sizing apply:*)', 'Bash(overlord sizing apply:*)',   // the operator's sizing adopt (effortless install wave 3)
      'Bash(claude install:*)', 'Bash(claude update:*)',
    ]);
  });
  // D-5696 (spec §7.6): rolling, installing and selecting a build are never a session's.
  it('a child\'s `ccd roll` and `ccd claude …` are deny rules, so under default-escalate they are never an approvable prompt', () => {
    expect(CHILD_DENY_RULES).toContain('Bash(ccd roll:*)');
    expect(CHILD_DENY_RULES).toContain('Bash(ccd claude:*)');
  });
  it('`claude install` and `claude update` are denied to a child, and the same under the roster\'s upstream id', () => {
    const rules = childDenyRules('upstream-a');
    for (const r of ['Bash(claude install:*)', 'Bash(claude update:*)', 'Bash(upstream-a install:*)', 'Bash(upstream-a update:*)']) {
      expect(rules, r).toContain(r);
    }
    expect(rules.slice(0, CHILD_DENY_RULES.length)).toEqual([...CHILD_DENY_RULES]);
    expect(childDenyRules('claude')).toEqual([...CHILD_DENY_RULES]);       // the upstream id that is Claude Code's own name
    expect(childDenyRules(null)).toEqual([...CHILD_DENY_RULES]);
  });
  it('W5-G8: `ws-lease-mark` is forbidden and child-denied, and the two lists stay equal (delegation broker wave 5)', () => {
    expect(FORBIDDEN_CCD_VERBS).toContain('ws-lease-mark');
    expect(CHILD_DENY_RULES).toContain('Bash(ccd ws-lease-mark:*)');
    expect(CHILD_DENY_RULES.filter((r) => r.startsWith('Bash(ccd ')).map((r) => r.slice('Bash(ccd '.length, -':*)'.length)))
      .toEqual([...FORBIDDEN_CCD_VERBS, 'ws-add', 'kit-run']);
  });
  it('X2 P2.3: `docs-folder` is forbidden and child-denied, whole verb, right after `delegation-adopt`, and the two lists stay equal', () => {
    expect(FORBIDDEN_CCD_VERBS).toContain('docs-folder');
    expect(FORBIDDEN_CCD_VERBS.indexOf('docs-folder')).toBe(FORBIDDEN_CCD_VERBS.indexOf('delegation-adopt') + 1);
    expect(CHILD_DENY_RULES).toContain('Bash(ccd docs-folder:*)');
    expect(childDenyRules('upstream-a')).toContain('Bash(ccd docs-folder:*)');
    // Right after `delegation-adopt`'s two names (`ccd`, then its second name `ovd`: rebrand phase 3).
    expect(CHILD_DENY_RULES.indexOf('Bash(ccd docs-folder:*)')).toBe(CHILD_DENY_RULES.indexOf('Bash(ovd delegation-adopt:*)') + 1);
    expect(CHILD_DENY_RULES.indexOf('Bash(ovd delegation-adopt:*)')).toBe(CHILD_DENY_RULES.indexOf('Bash(ccd delegation-adopt:*)') + 1);
    expect(CHILD_DENY_RULES.filter((r) => r.startsWith('Bash(ccd ')).map((r) => r.slice('Bash(ccd '.length, -':*)'.length)))
      .toEqual([...FORBIDDEN_CCD_VERBS, 'ws-add', 'kit-run']);
    expect(CHILD_DENY_RULES, 'the read verb is no deny rule').not.toContain('Bash(ccd docs-folder-read:*)');
  });
  it('D-8978: `ws-add` is child-denied but is no SAFETY verb, so the classifier\'s forbidden list never names it', () => {
    expect(CHILD_DENY_RULES).toContain('Bash(ccd ws-add:*)');
    expect(childDenyRules('upstream-a')).toContain('Bash(ccd ws-add:*)');
    expect(FORBIDDEN_CCD_VERBS).not.toContain('ws-add');
  });
  it('Kit W3 PR B: `kit-run` (the person\'s hand run) is child-denied but is no SAFETY verb: the verb itself refuses a session', () => {
    expect(CHILD_DENY_RULES).toContain('Bash(ccd kit-run:*)');
    expect(childDenyRules('upstream-a')).toContain('Bash(ccd kit-run:*)');
    expect(FORBIDDEN_CCD_VERBS).not.toContain('kit-run');
  });
  it('no account verb is denied: `ccd swap` and `ccd swap-self` stay open (the 2026-10-19 ruling)', () => {
    for (const r of childDenyRules('upstream-a')) expect(r, r).not.toMatch(/^Bash\(ccd swap/);
  });
});

// D-6202 replaced CF15's "a top-level spawn is byte-identical" with "differs only by the account rules inside its one
// `--settings`" (`ccd-spawn-account-settings.test.ts`); with no account file, the child layer still adds nothing here.
describe('_spawn_start of a row WITHOUT .child takes nothing from the child layer (plan Task 15, D-6202)', () => {
  it('with no account file, both lines equal today\'s spelling and the spawn with no deny file at all, and no field is written', () => {
    seed(TOP, false);
    const without = spawnBoth(TOP);
    install();
    expect(fs.existsSync(denyFile())).toBe(true);
    const withFile = spawnBoth(TOP);
    expect(withFile).toEqual(without);                                    // byte comparison: the file changes nothing
    expect(withFile[0]).toBe(today(`--resume '${UUID}'`));
    expect(withFile[1]).toBe(today(`--session-id '${UUID}'`));
    for (const l of withFile) { expect(l).not.toContain('--settings'); expect(l).not.toContain('CLAUDE_CODE_SHELL='); }
    expect(h.reg(TOP, 'deny-settings')).toBeNull();
    expect(h.reg(TOP, 'childshell')).toBeNull();
  });
});

describe('_spawn_start of a .child row passes the deny file and the shell pin, and records them (plan Task 15)', () => {
  it('both lines carry --settings <file> and CLAUDE_CODE_SHELL=/bin/bash; .deny-settings is the file\'s sha256', () => {
    install(); seed(CHILD, true);
    const [primary, retry] = spawnBoth(CHILD);
    expect(primary).toBe(childLine(CHILD, denyFile(), `--resume '${UUID}'`));
    expect(retry).toBe(childLine(CHILD, denyFile(), `--session-id '${UUID}'`));
    expect(h.reg(CHILD, 'deny-settings')).toBe(sha(denyFile()));
    expect(h.reg(CHILD, 'childshell')).toBe('/bin/bash');
  });

  it('a resume after the file changed rewrites .deny-settings to the new digest', () => {
    install(); seed(CHILD, true);
    spawnBoth(CHILD);
    const first = h.reg(CHILD, 'deny-settings');
    const doc = JSON.parse(fs.readFileSync(denyFile(), 'utf8'));
    doc.permissions.deny.push('Bash(ccd ws-extra:*)');
    fs.writeFileSync(denyFile(), JSON.stringify(doc));
    spawnBoth(CHILD);
    expect(h.reg(CHILD, 'deny-settings')).toBe(sha(denyFile()));
    expect(h.reg(CHILD, 'deny-settings')).not.toBe(first);
  });

  it('a spawn with the file missing passes no --settings and writes no .deny-settings (a stale one is removed)', () => {
    install(); seed(CHILD, true);
    spawnBoth(CHILD);
    expect(h.reg(CHILD, 'deny-settings')).not.toBeNull();
    fs.rmSync(denyFile());
    const lines = spawnBoth(CHILD);
    for (const l of lines) expect(l).not.toContain('--settings');
    expect(h.reg(CHILD, 'deny-settings')).toBeNull();
    expect(h.reg(CHILD, 'childshell')).toBe('/bin/bash');                // the pin does not depend on the file
  });

  it('a file that is not a deny file is not passed and not recorded', () => {
    install(); seed(CHILD, true);
    fs.writeFileSync(denyFile(), '{"permissions":{"deny":[]}}\n');
    for (const l of spawnBoth(CHILD)) expect(l).not.toContain('--settings');
    expect(h.reg(CHILD, 'deny-settings')).toBeNull();
  });

  it('a child whose route composed --settings gets ONE --settings: the route JSON merged with the deny file (D-5391)', () => {
    install(); seed(CHILD, true);
    h.sh(`_reg_set ${CHILD} class opus; _reg_set ${CHILD} workflow on`);
    const lines = spawnBoth(CHILD);
    for (const l of lines) {
      expect(l.match(/--settings /g)).toHaveLength(1);
      const m = /--model opus --settings '([^']*)' --effort high --resume|--model opus --settings '([^']*)' --effort high --session-id/.exec(l);
      expect(m, l).not.toBeNull();
      const merged = JSON.parse(m![1] ?? m![2]!);
      expect(merged.enableWorkflows).toBe(true);
      expect(merged.permissions.deny).toEqual([...CHILD_DENY_RULES]);
    }
    expect(h.reg(CHILD, 'deny-settings')).toBe(sha(denyFile()));
  });
});

describe('a child\'s FIRST spawn, the shell pin\'s absence, and a merge that fails (plan Task 15, review defects)', () => {
  /** `_spawn_start <id> new` — the path after `ws-add-child`: one `--session-id` line, no retry. */
  const spawnNew = (id: string, pre = ''): string[] => {
    h.sh(`rm -f "$HOME/ccd-calls" "$HOME/pane-up"`);
    h.sh(`${RESUME_DIES} ${pre} _spawn_start ${id} new 2>/dev/null`);
    return h.calls().filter((c) => c.startsWith('tmux new-session')).map(composed);
  };

  it('a .child row\'s first spawn (mode new) carries --settings and the pin on its one --session-id line, and records both', () => {
    install(); seed(CHILD, true);
    const lines = spawnNew(CHILD);
    expect(lines).toEqual([childLine(CHILD, denyFile(), `--session-id '${UUID}'`)]);
    expect(h.reg(CHILD, 'deny-settings')).toBe(sha(denyFile()));
    expect(h.reg(CHILD, 'childshell')).toBe('/bin/bash');
  });

  it('a row without .child spawns new with today\'s line, deny file installed or not', () => {
    seed(TOP, false);
    const without = spawnNew(TOP);
    install();
    expect(spawnNew(TOP)).toEqual(without);
    expect(without).toEqual([today(`--session-id '${UUID}'`)]);
    expect(h.reg(TOP, 'deny-settings')).toBeNull();
    expect(h.reg(TOP, 'childshell')).toBeNull();
  });

  it('a pin that is not executable passes no CLAUDE_CODE_SHELL and removes a stale .childshell', () => {
    install(); seed(CHILD, true);
    spawnBoth(CHILD);
    expect(h.reg(CHILD, 'childshell')).toBe('/bin/bash');
    h.sh(`rm -f "$HOME/ccd-calls" "$HOME/pane-up"`);
    h.sh(`${RESUME_DIES} CHILD_SHELL_PIN='${h.home}/no-such-shell'; _spawn_start ${CHILD} resume 2>/dev/null`);
    const lines = h.calls().filter((c) => c.startsWith('tmux new-session')).map(composed);
    expect(lines).toHaveLength(2);
    for (const l of lines) { expect(l).not.toContain('CLAUDE_CODE_SHELL='); expect(l).toContain(`--settings '${denyFile()}'`); }
    expect(h.reg(CHILD, 'childshell')).toBeNull();
    expect(h.reg(CHILD, 'deny-settings')).toBe(sha(denyFile()));
  });

  it('a routed child whose merge fails keeps the route\'s ONE --settings and records no .deny-settings (D-5391)', () => {
    install(); seed(CHILD, true);
    h.sh(`_reg_set ${CHILD} class opus; _reg_set ${CHILD} workflow on`);
    spawnBoth(CHILD);
    expect(h.reg(CHILD, 'deny-settings')).not.toBeNull();
    // The merge is the one jq call that takes --slurpfile; failing it alone is the fault.
    const failMerge = 'jq() { case " $* " in *" --slurpfile "*) return 5 ;; esac; command jq "$@"; };';
    h.sh(`rm -f "$HOME/ccd-calls" "$HOME/pane-up"`);
    h.sh(`${RESUME_DIES} ${failMerge} _spawn_start ${CHILD} resume 2>/dev/null`);
    const lines = h.calls().filter((c) => c.startsWith('tmux new-session')).map(composed);
    expect(lines).toHaveLength(2);
    for (const l of lines) {
      expect(l.match(/--settings /g)).toHaveLength(1);
      expect(l).not.toContain(denyFile());
      const m = /--settings '([^']*)'/.exec(l);
      expect(JSON.parse(m![1]!).permissions).toBeUndefined();
    }
    expect(h.reg(CHILD, 'deny-settings')).toBeNull();
  });
});

describe('the registry reads the spawn record three ways (plan Task 15)', () => {
  const D = 'a'.repeat(64);
  it('.deny-settings: unlisted is none, a sha256 is a digest, anything else listed is unreadable', () => {
    expect(denySettingsOf(null)).toEqual({ kind: 'none' });
    expect(denySettingsOf({ ok: true, content: D })).toEqual({ kind: 'digest', sha256: D });
    expect(denySettingsOf({ ok: true, content: `${D}x` })).toEqual({ kind: 'unreadable' });
    expect(denySettingsOf({ ok: true, content: '' })).toEqual({ kind: 'unreadable' });
    expect(denySettingsOf({ ok: false, reason: 'unreadable' })).toEqual({ kind: 'unreadable' });
  });
  it('.childshell: unlisted is none, an absolute path is pinned, anything else listed is unreadable', () => {
    expect(childShellOf(null)).toEqual({ kind: 'none' });
    expect(childShellOf({ ok: true, content: '/bin/bash' })).toEqual({ kind: 'pinned', shell: '/bin/bash' });
    expect(childShellOf({ ok: true, content: 'bash' })).toEqual({ kind: 'unreadable' });
    expect(childShellOf({ ok: false, reason: 'absent' })).toEqual({ kind: 'unreadable' });
  });
});

describe('the registry listing carries the spawn record (plan Task 15, for Task 16\'s 409 deny-not-engaged)', () => {
  it('a record with neither field keeps today\'s shape; a listed field reads through the one reader', async () => {
    const home = mkTmp('ccrc-child-deny-reg-');
    try {
      seedRoster(home);
      const reg = path.join(home, '.cc-sessions');
      fs.mkdirSync(reg, { recursive: true });
      const id = CHILD;
      for (const [k, v] of Object.entries({ wrapper: 'claude', project: 'project-a', workdir: `/w/${id}`, uuid: `u-${id}`, started: '1', child: '17' })) {
        fs.writeFileSync(path.join(reg, `${id}.${k}`), v);
      }
      const read = async () => {
        const r = await readSessionRecord(localIO, loadConfig({ CCRC_HOME: home }), id);
        if (r.kind !== 'found') throw new Error(r.kind);
        return r.record;
      };
      const bare = await read();
      expect('denySettings' in bare).toBe(false);
      expect('childShell' in bare).toBe(false);
      const D = 'b'.repeat(64);
      fs.writeFileSync(path.join(reg, `${id}.deny-settings`), D);
      fs.writeFileSync(path.join(reg, `${id}.childshell`), '/bin/bash');
      const full = await read();
      expect(full.denySettings).toEqual({ kind: 'digest', sha256: D });
      expect(full.childShell).toEqual({ kind: 'pinned', shell: '/bin/bash' });
      fs.writeFileSync(path.join(reg, `${id}.deny-settings`), 'not-a-digest');
      expect((await read()).denySettings).toEqual({ kind: 'unreadable' });
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
  });
});
