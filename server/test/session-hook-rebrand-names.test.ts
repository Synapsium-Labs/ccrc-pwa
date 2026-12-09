/**
 * The hook's BEHAVIOUR under the second command names (rebrand phase 3): `ovd` for `ccd`, `overlord` for `ccrc`,
 * `overlord-api` for `ccrc-api`. Before any second name is placed, every guard learns it; `rebrand-command-names.test.ts`
 * covers the TypeScript classifier, the deny lists and a text census, and this file runs the shell guards for real, in a
 * fixture HOME, one case per name with its old-name twin beside it so both are seen to behave alike:
 *   1. the child's forbidden-verb, account and approval-surface denies (the prefilter globs and the jq rows),
 *   2. the swap verbs a child still runs, which no second name may close,
 *   3. the account and quiz denies on a top-level session,
 *   4. the child's workspace deny (`CCD_WSADD_RE`),
 *   5. the mail hold's jq module (`mh_acts`, `mh_rawacts`, `mh_ack`),
 *   6. the test wrapper's shell classifier (`ccd/ccrc-test --classify-shell`).
 * Each row goes red when its name is taken out of the one guard it exercises (measured, not a comment).
 *
 * Never the live HOME: the hook and the wrapper run with `HOME` set to a fixture, and no `ccd`, `ccrc` or client is run.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const LIB = path.resolve(__dirname, '../../ccd/lib');
const CCRC_TEST = path.resolve(__dirname, '../../ccd/ccrc-test');
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const TOP = 'project-a-calm-mesa';
const CHILD = 'project-b-quiet-basin';
/** A neutral `cwd`: one naming a command would pass a prefilter for every call and leave it untested. */
const CWD = '/srv/work/project-a';

let home: string;
beforeAll(() => {
  home = mkTmp('ccrc-rebrand-names-');
  const reg = path.join(home, '.cc-sessions');
  fs.mkdirSync(reg, { recursive: true });
  for (const id of [TOP, CHILD]) fs.writeFileSync(path.join(reg, `${id}.generation`), GENERATION);
  fs.writeFileSync(path.join(reg, `${CHILD}.child`), '7');
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'tmux'), '#!/bin/sh\nprintf "cc-%s\\n" "${TMUX_PANE#%}"\n', { mode: 0o755 });
});
afterAll(() => { fs.rmSync(home, { recursive: true, force: true }); });

type Envelope = { hookSpecificOutput: { hookEventName?: string; permissionDecision?: string; permissionDecisionReason?: string } };
const hookEnv = (id: string): NodeJS.ProcessEnv => ({
  ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
  TMUX_PANE: `%${id}`, CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION,
});
/** One Bash PreToolUse event through the real hook: the deny reason, or null when nothing was denied. */
const fire = (id: string, command: string): string | null => {
  const payload = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: CWD });
  const r = spawnSync('bash', [HOOK], { input: payload, encoding: 'utf8', env: hookEnv(id) });
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  expect(r.stderr, 'the hook contract: silent on stderr').toBe('');
  const line = r.stdout.trim();
  if (line === '') return null;
  const env = JSON.parse(line) as Envelope;
  return env.hookSpecificOutput.permissionDecision === 'deny' ? String(env.hookSpecificOutput.permissionDecisionReason) : null;
};

/** The two spellings of a command line: the first name (what the guard already read) and its second name. */
const BOTH = (build: (ccd: string, ccrc: string, api: string) => string): Array<[string, string]> =>
  [['old names', build('ccd', 'ccrc', 'ccrc-api')], ['new names', build('ovd', 'overlord', 'overlord-api')]];

// What the deny says, by kind: the forbidden-verb row, the account row and the approval-surface row of the hook's jq.
const VERB = (label: string): RegExp => new RegExp(`runs \`${label}\`, which a dispatched child never runs in any form`);
const ACCOUNT = (label: string): RegExp => new RegExp(`this call is ${label}: an account-management act no fleet session runs`);
const SURFACE = /reaches the approval surface/;
const QUIZ = /replay quiz's record, confirmation and status are the weekly timer's acts/;
const WSADD = 'a child never creates a workspace (`ccd ws-add`)';

describe('1. a child is refused the SAFETY verbs under either name', () => {
  // [the command, built from the names; what its deny must say]. The deny labels keep the FIRST names, one reason a name.
  const ROWS: Array<[string, (c: string, r: string, a: string) => string, RegExp]> = [
    ['ws-rm', (c) => `${c} ws-rm x`, VERB('ccd ws-rm')],
    ['ws-gc --prune by path', (c) => `~/.local/bin/${c} ws-gc --prune`, VERB('ccd ws-gc --prune')],
    ['roll after an assignment', (c) => `FOO=1 ${c} roll`, VERB('ccd roll')],
    ['update', (_c, r) => `${r} update`, VERB('ccrc update, rollback or rollout')],
    ['rollback', (_c, r) => `${r} rollback`, VERB('ccrc update, rollback or rollout')],
    ['account add', (_c, r) => `${r} account add --id lane-x`, ACCOUNT('ccrc account add')],
    ['account-pane', (c) => `${c} account-pane --id lane-x`, ACCOUNT('ccd account-pane')],
    ['the client\'s approval verb', (_c, _r, a) => `${a} approvals list`, SURFACE],
    ['an account-pane held in a variable', (c) => `X=${c}; $X account-pane`, ACCOUNT('ccd account-pane')],
    // The variable-program clauses of the update and account rows (review 4554 F1): the name held in a variable, then the verb.
    ['update held in a variable', (_c, r) => `C=${r}; $C update`, VERB('ccrc update, rollback or rollout')],
    ['account add held in a variable', (_c, r) => `C=${r}; $C account add --id lane-x`, ACCOUNT('ccrc account add')],
  ];
  it('every row is denied with its own reason, old names and new names alike', () => {
    const misses: string[] = [];   // every miss is listed, so a red run names each row the guard lost
    for (const [what, build, reason] of ROWS) {
      for (const [names, command] of BOTH(build)) {
        const why = fire(CHILD, command);
        if (why === null) misses.push(`${what}, ${names}: not denied: ${command}`);
        else if (!reason.test(why)) misses.push(`${what}, ${names}: wrong reason: ${command}`);
      }
    }
    expect(misses).toEqual([]);
  }, 120_000);
});

describe('2. a child still swaps accounts under either name', () => {
  it('swap-self, prefer and account roster are never refused', () => {
    for (const build of [
      (c: string) => `${c} swap-self lane-b`,
      (c: string) => `${c} prefer project-a-x lane-b`,
      (_c: string, r: string) => `${r} account roster`,
    ]) {
      for (const [names, command] of BOTH(build)) expect(fire(CHILD, command), `${names}: ${command}`).toBeNull();
    }
  }, 60_000);
});

describe('3. a top-level session is refused the account and quiz acts under either name', () => {
  it('account remove and account-pane get the account deny', () => {
    for (const [build, label] of [
      [(_c: string, r: string) => `${r} account remove --id lane-x`, 'ccrc account remove'],
      [(c: string) => `${c} account-pane --id lane-x`, 'ccd account-pane'],
    ] as const) {
      for (const [names, command] of BOTH(build)) {
        const why = fire(TOP, command);
        expect(why, `${names}: ${command}`).not.toBeNull();
        expect(why, `${names}: ${command}`).toMatch(ACCOUNT(label));
        expect(why).toMatch(/Switching accounts is never refused/);
      }
    }
  }, 60_000);
  it('the client\'s quiz record and the shell verb quiz-record get the quiz deny, on a top-level session and a child', () => {
    for (const build of [
      (_c: string, _r: string, a: string) => `${a} quiz record --id 12`,
      (_c: string, r: string) => `${r} quiz-record --report r.json --confirm`,
      // The row's variable-program clause (review 4554 F1): the name held in a variable, then the verb.
      (_c: string, r: string) => `C=${r}; $C quiz-record --report r.json`,
    ]) {
      for (const id of [TOP, CHILD]) {
        for (const [names, command] of BOTH(build)) {
          const why = fire(id, command);
          expect(why, `${id}, ${names}: ${command}`).not.toBeNull();
          expect(why, `${id}, ${names}: ${command}`).toMatch(QUIZ);
        }
      }
    }
    // `quiz live` stays open under both names (the coordinator's door).
    for (const [names, command] of BOTH((_c, _r, a) => `${a} quiz live`)) expect(fire(TOP, command), `${names}: ${command}`).toBeNull();
  }, 120_000);
});

describe('4. a child never creates a workspace, under either name', () => {
  it('`ws-add` gets the workspace deny, a top-level session is not asked', () => {
    for (const [names, command] of BOTH((c) => `${c} ws-add x`)) {
      const why = fire(CHILD, command);
      expect(why, `${names}: ${command}`).toContain(WSADD);
      expect(fire(TOP, command), `top-level, ${names}: ${command}`).toBeNull();
    }
  }, 60_000);
  // Kit W3 PR B: the person's hand run is a child's never, under either name, with its own reason.
  it('`kit-run` gets the hand-run deny, a top-level session is not asked', () => {
    for (const [names, command] of BOTH((c) => `${c} kit-run --kit x`)) {
      expect(fire(CHILD, command), `${names}: ${command}`).toContain('`ccd kit-run` is the person\'s own hand run');
      expect(fire(TOP, command), `top-level, ${names}: ${command}`).toBeNull();
    }
  }, 60_000);
});

describe('5. the mail hold reads the second names', () => {
  const HOOK_TEXT = fs.readFileSync(HOOK, 'utf8');
  const STRIP = (/^MERGE_STRIP_JQ='([\s\S]*?)'$/m.exec(HOOK_TEXT) ?? [])[1] ?? '';
  const ALLOW = (/^ALLOW_ADMIN_RE='(.*)'$/m.exec(HOOK_TEXT) ?? [])[1] ?? '';
  const CAP = Number((/^MERGE_PARSE_CAP=(\d+)$/m.exec(HOOK_TEXT) ?? [])[1]);
  const BOUND = { timeout: 30_000, killSignal: 'SIGKILL' } as const;
  const payloadOf = (command: string): string =>
    JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
  /** The strip's answer for one command, as the hook's `$( )` capture holds it (the module suite's `strip`). */
  const strip = (command: string): string => {
    const r = spawnSync('jq', ['-L', LIB, '-r', '--arg', 'q', "'", '--argjson', 'cap', String(CAP), '--arg', 'allow', ALLOW,
      `include "mail-hold"; mh_prep | ${STRIP}`], { input: payloadOf(command), encoding: 'utf8', ...BOUND });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout.replace(/\n+$/, '');
  };
  /** One module call, as the hook makes it. `stripped` '' reads the RAW text (`mh_rawacts`), undefined the stripped one (`mh_acts`). */
  const hold = (command: string, o: { stripped?: string; sub?: boolean } = {}): { outcome: string; text: string; log: string } => {
    const args: Record<string, string> = {
      strip: o.stripped === undefined ? strip(command) : o.stripped, ran: '1', cap: String(CAP),
      thread: o.sub === true ? 'sub' : '', pairs: o.sub === true ? '' : 'coordinator.42', state: o.sub === true ? '' : 'live',
      armed: 'notice,refuse', sid: 'lane-a-project-a', now: '1795000000', seen: '', ack: o.sub === true ? '1' : '',
    };
    const argv = ['-L', LIB, '-j', ...Object.entries(args).flatMap(([k, v]) => ['--arg', k, v]), 'include "mail-hold"; mail_hold($ARGS.named)'];
    const r = spawnSync('jq', argv, { input: payloadOf(command), encoding: 'utf8', ...BOUND });
    expect(r.status, r.stderr).toBe(0);
    const [outcome, text, log] = r.stdout.split('\u001f');
    return { outcome: outcome ?? '', text: text ?? '', log: log ?? '' };
  };
  const HELD = 'ccrc: this ccd pr-admin-merge is held because urgent mail is waiting for this session: delivery 42 from its coordinator. Read it with ~/.local/bin/ccrc-api mail inbox, run bare (no pipe, no redirect), then treat it as you would any mail from that sender and retry only if the act still stands. The hold lifts a few seconds after the read.';

  it('`pr-admin-merge` under either name is the act "ccd pr-admin-merge", on the stripped read and on the raw read', () => {
    for (const [names, command] of BOTH((c) => `${c} pr-admin-merge 42`)) {
      expect(hold(command), `stripped read, ${names}`).toMatchObject({ outcome: 'deny', text: HELD });
      expect(hold(command, { stripped: '' }), `raw read, ${names}`).toMatchObject({ outcome: 'deny', text: HELD });
    }
    // The head grammar is unchanged: a longer name is no door.
    for (const c of ['xovd pr-admin-merge 42', 'ovd pr-admin-merges 42']) {
      expect(hold(c), c).toMatchObject({ outcome: 'notice' });
      expect(hold(c, { stripped: '' }), `raw, ${c}`).toMatchObject({ outcome: 'notice' });
    }
  }, 120_000);

  it('a subagent\'s `mail ack` and `mail inbox` through either client name are refused as acks', () => {
    const ACK = 'ccrc: a subagent does not ack ccrc mail. Report to your parent instead.';
    for (const [names, command] of BOTH((_c, _r, a) => `~/.local/bin/${a} mail ack 7`)) {
      const v = hold(command, { sub: true });
      expect(v, names).toMatchObject({ outcome: 'deny', text: ACK });
      expect(v.log, names).toBe('1795000000\tlane-a-project-a\tack\tdid\t7\tmail-ack\n');
    }
    for (const [names, command] of BOTH((_c, _r, a) => `${a} mail inbox`)) {
      expect(hold(command, { sub: true }), names).toMatchObject({ outcome: 'deny', text: ACK });
    }
    // A piped inbox only shows, so it passes under both names.
    for (const [names, command] of BOTH((_c, _r, a) => `${a} mail inbox | cat`)) {
      expect(hold(command, { sub: true }), names).toEqual({ outcome: '', text: '', log: '' });
    }
  }, 120_000);
});

describe('6. the test wrapper\'s shell classifier reads `overlord test` as it reads `ccrc test`', () => {
  const classify = (line: string): string => {
    const r = spawnSyncGroup('bash', [CCRC_TEST, '--classify-shell', '--', line], {
      encoding: 'utf8', env: { ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}` }, timeout: 60_000,
    });
    return r.stdout.trim();
  };
  const heredoc = (head: string): string => [`${head} <<'EOF'`, 'npm test', 'EOF'].join('\n');
  const ROWS: Array<[string, (c: string, a: string) => string, string]> = [
    ['a contained run', (c) => `${c} test -- npx vitest run test/x.test.ts`, 'light'],
    ['a contained run after a cd', (c) => `cd server && ${c} test -- npx tsc --noEmit -p test/tsconfig.tests.json`, 'light'],
    ['a systemd-run inside the wrapper', (c) => `${c} test -- systemd-run --user --scope npx vitest run`, 'wrapped'],
    ['a heredoc body beside the wrapper is text', (c) => heredoc(`${c} test --heavy -- npx vitest run && git commit -F -`), 'light'],
    ['a bare client line', (_c, a) => `${a} mail inbox`, 'light'],
    ['a heredoc body beside the client is text', (_c, a) => heredoc(`${a} mail send --json -`), 'light'],
  ];
  it('each line reads the same under both names', () => {
    for (const [what, build, want] of ROWS) {
      for (const [names, line] of [['old names', build('ccrc', 'ccrc-api')], ['new names', build('overlord', 'overlord-api')]] as const) {
        expect(classify(line), `${what}, ${names}: ${JSON.stringify(line)}`).toBe(want);
      }
    }
  }, 120_000);
});
