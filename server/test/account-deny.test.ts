/**
 * The account deny guard's list (D-6202; accounts plan Task A9, spec §3.1, G21): `ACCOUNT_DENY_RULES`, the managed
 * `~/.cc-sessions/account-deny.settings.json` the installer writes from its bash twin, the approval classifier's
 * forbidden rows for the account verbs, and CLAUDE.md's SAFETY lines.
 *
 * AND WHAT IT NEVER REFUSES (the operator's Q8 ruling of 2026-10-19): `fixtures/account-deny/must-allow.json` is the
 * one MUST-ALLOW corpus (every swap verb in every invocation form, the swap route and the reads around a move), which
 * this suite, `session-hook-account-deny.test.ts` and the plan's Step 4b rig check iterate, never respell. No rule here
 * may match a form there under CF13's matcher grammar, and the classifier answers each as `main` did (`mainClass`,
 * recorded from `origin/main`'s classifier when the corpus was written).
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import {
  ACCOUNT_CLI_ONLY_VERBS, ACCOUNT_DENY_RULES, ACCOUNT_DENY_SUBS, ACCOUNT_READ_SUBS, ACCOUNT_SECRET_PATHS,
  ACCOUNT_OP_RUNS, ACCOUNT_ROSTER_FILES, ACCOUNT_SUBS, ACCOUNT_WRITE_DIRS, LINEAR_MCP_DENY,
} from '../../shared/api.js';
import { OPERATOR_SECRETS_DIR } from '../../shared/ledgers.js';
import { ACCOUNT_SUB_ARGV } from '../../shared/account-argv.js';
import { approvalClass, rootsForChild, type ApprovalClass } from '../src/coord/approvalguard.js';

const INSTALLER = path.resolve(__dirname, '../../ccd/install-session-hooks.sh');
const CLAUDE_MD = path.resolve(__dirname, '../../CLAUDE.md');
const SPEC = path.resolve(__dirname, '../../docs/superpowers/specs/2026-10-18-accounts-connect-design.md');
const MUST_ALLOW_FILE = path.resolve(__dirname, 'fixtures/account-deny/must-allow.json');

interface MustAllow { tool: string; input: Record<string, unknown>; mainClass: ApprovalClass }
const mustAllow = (): MustAllow[] => JSON.parse(fs.readFileSync(MUST_ALLOW_FILE, 'utf8'));

const HOMEDIR = '/rig/home';
const roots = rootsForChild({ id: 'project-a-quiet-basin', workdir: `${HOMEDIR}/ws/project-a-quiet-basin`, child: { kind: 'child', runId: 7 } }, HOMEDIR);
const classOf = (tool: string, input: Record<string, unknown>): ApprovalClass => approvalClass(tool, input, { ...roots!, cwd: null });

// ── CF13's matcher grammar, as its rig record states it ─────────────────────────────────────────────────────────────
// A `Bash(P:*)` rule is a prefix match on a command segment, a `Bash(P)` rule an exact one; each `&&`, `;`, `||` and `|`
// segment is matched on its own, after a leading `VAR=value` assignment is stripped (3c: chained and env-prefixed forms
// matched; a path-qualified one did not). `Read(…)` and `Edit(…)` rules are gitignore-style globs over a path, `~`
// anchored: `**` any depth, `*` one segment. This reading is wider than Claude Code's (it also looks inside a `bash -c`
// string), so a rule it lets through is one Claude Code lets through too. An MCP rule (#1444 §11) names a server,
// `mcp__<server>`, which refuses every tool that server offers (`mcp__<server>__<tool>`), or one tool by its whole
// name; the server name is matched whole, so `mcp__s` does not refuse a tool of a server named `s2`.
const segments = (cmd: string): string[] => {
  const inner = [...cmd.matchAll(/\b(?:bash|sh)\s+-c\s+(['"])(.*?)\1/g)].map((m) => m[2] as string);
  return [cmd, ...inner].flatMap((c) => c.split(/&&|\|\||;|\|/))
    .map((s) => s.trim().replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/, ''));
};
const glob = (g: string): RegExp =>
  new RegExp(`^${g.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*')}$`);
const ruleMatches = (rule: string, tool: string, input: Record<string, unknown>): boolean => {
  const mcp = /^mcp__([A-Za-z0-9_-]+?)(?:__([A-Za-z0-9_-]+))?$/.exec(rule);
  if (mcp !== null) {
    const [, server, name] = mcp as unknown as [string, string, string | undefined];
    const t = /^mcp__([A-Za-z0-9_-]+?)__([A-Za-z0-9_-]+)$/.exec(tool);
    return t !== null && t[1] === server && (name === undefined || t[2] === name);
  }
  const m = /^(Bash|Read|Edit)\((.*)\)$/.exec(rule);
  if (m === null) throw new Error(`a rule outside the grammar: ${rule}`);
  const [, kind, body] = m as unknown as [string, string, string];
  if (kind === 'Bash') {
    if (tool !== 'Bash' || typeof input['command'] !== 'string') return false;
    const prefix = body.endsWith(':*') ? body.slice(0, -2) : null;
    return segments(input['command']).some((s) => (prefix === null ? s === body : s.startsWith(prefix)));
  }
  const fp = input['file_path'];
  if (typeof fp !== 'string') return false;
  if (kind === 'Read' && tool !== 'Read') return false;
  if (kind === 'Edit' && !['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(tool)) return false;
  return glob(body).test(fp);
};
const anyRule = (tool: string, input: Record<string, unknown>): string | undefined =>
  ACCOUNT_DENY_RULES.find((r) => ruleMatches(r, tool, input));
const bashDenied = (command: string): string | undefined => anyRule('Bash', { command });

describe('the managed account deny file (D-6202)', () => {
  it('the managed file holds exactly ACCOUNT_DENY_RULES, iterated, not respelled, and its bash twin equals it', () => {
    const home = mkTmp('ccrc-acctdeny-');
    try {
      execFileSync('bash', [INSTALLER, '--homes', path.join(home, '.claude')], { env: { ...process.env, HOME: home }, stdio: 'ignore' });
      const doc = JSON.parse(fs.readFileSync(path.join(home, '.cc-sessions', 'account-deny.settings.json'), 'utf8'));
      expect(Object.keys(doc)).toEqual(['permissions']);
      expect(Object.keys(doc.permissions)).toEqual(['deny']);
      expect(doc.permissions.deny).toHaveLength(ACCOUNT_DENY_RULES.length);
      ACCOUNT_DENY_RULES.forEach((rule, i) => expect(doc.permissions.deny[i], `rule ${i}`).toBe(rule));
      // the children's file is untouched by it: still its own list, never joined on disk. The one deliberate overlap is
      // `setup` under both names, which the effortless install plan (wave 9) puts in both lists; anything more is a join.
      const child = JSON.parse(fs.readFileSync(path.join(home, '.cc-sessions', 'child-deny.settings.json'), 'utf8'));
      expect(ACCOUNT_DENY_RULES.filter((r) => child.permissions.deny.includes(r))).toEqual(['Bash(ccrc setup:*)', 'Bash(overlord setup:*)']);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
  });

  it('the list names every mutating sub in ACCOUNT_SUBS and every path in spec §3.1', () => {
    const mutating = ACCOUNT_SUBS.filter((s) => !ACCOUNT_READ_SUBS.includes(s));
    expect(mutating.length).toBeGreaterThan(10);
    for (const sub of mutating) {
      const cli = `ccrc account ${ACCOUNT_SUB_ARGV[sub].cli.join(' ')} --id lane-x`;
      expect(bashDenied(cli), `${sub}: ${cli}`).toBeDefined();
    }
    // spec §3.1's bullet: "Read and Bash access to <paths>; writes under <dirs>"
    const spec = fs.readFileSync(SPEC, 'utf8');
    const m = /Read and Bash access to (.*?); writes under (.*?);/.exec(spec);
    expect(m, 'spec §3.1 names the paths').not.toBeNull();
    const ticks = (s: string): string[] => [...s.matchAll(/`([^`]+)`/g)].map((x) => x[1] as string);
    const reads = ticks(m![1]!);
    const writes = ticks(m![2]!);
    expect(reads.length).toBe(4);
    expect(writes.length).toBe(2);
    const sample = (p: string): string => p.replace(/\*/g, 'x').replace(/\/$/, '/x');
    for (const p of reads) expect(anyRule('Read', { file_path: sample(p) }), p).toMatch(/^Read\(/);
    for (const p of writes) expect(anyRule('Edit', { file_path: sample(p) }), p).toMatch(/^Edit\(/);
  });

  it('the list refuses a Read of the Linear slot store and the legacy key (D-7675; #1444 §13.3)', () => {
    expect(ACCOUNT_SECRET_PATHS).toEqual(expect.arrayContaining(['~/.ccrc/linear/**', '~/.ccrc/linear.key']));
    expect(anyRule('Read', { file_path: '~/.ccrc/linear/x.key' })).toBe('Read(~/.ccrc/linear/**)');
    expect(anyRule('Read', { file_path: '~/.ccrc/linear/x.json' })).toBe('Read(~/.ccrc/linear/**)');
    expect(anyRule('Read', { file_path: '~/.ccrc/linear.key' })).toBe('Read(~/.ccrc/linear.key)');
    // the legacy details file holds no key, and stays readable
    expect(anyRule('Read', { file_path: '~/.ccrc/linear.json' })).toBeUndefined();
  });

  it('the list refuses a Read of the operator-secret slots (programme ledgers plan PL6, spec §5)', () => {
    expect(ACCOUNT_SECRET_PATHS).toContain('~/.ccrc/operator-secrets/**');
    // the same directory the store writes under (one name, two spellings held equal here)
    expect(ACCOUNT_SECRET_PATHS).toContain(`~/.ccrc/${OPERATOR_SECRETS_DIR}/**`);
    expect(anyRule('Read', { file_path: '~/.ccrc/operator-secrets/prog-a/x.secret' })).toBe('Read(~/.ccrc/operator-secrets/**)');
    expect(anyRule('Read', { file_path: '~/.ccrc/operator-secrets/prog-a/x.json' })).toBe('Read(~/.ccrc/operator-secrets/**)');
    // (a Bash read of it is the session hook's account arm, `session-hook-account-deny.test.ts`; the deny file has Read rules for paths)
    // a sibling that only begins like it is not the store
    expect(anyRule('Read', { file_path: '~/.ccrc/operator-secrets-notes.md' })).toBeUndefined();
  });

  it('the list refuses a Read of the server-level slots, the decision model\'s key among them (Overlord W2 decision model B, review 2262 F20): the glob matches the dot-directory', () => {
    for (const f of ['.server/decision-model-key.secret', '.server/decision-model-key.json', '.server/private-names-key.secret']) {
      expect(anyRule('Read', { file_path: `~/.ccrc/operator-secrets/${f}` }), f).toBe('Read(~/.ccrc/operator-secrets/**)');
    }
    // a sibling directory that only begins like the store is not the store
    expect(anyRule('Read', { file_path: '~/.ccrc/operator-secrets-notes/.server/decision-model-key.secret' })).toBeUndefined();
    // (a write under the store is the session hook's account arm, `session-hook-account-deny.test.ts`, not a deny-file rule)
  });

  it('the list refuses a Read of the operator private store, journal, quarantine, backup copy and restore leftovers (Overlord W1 private store A, spec §9.4)', () => {
    const rules: Array<[string, string]> = [
      ['~/.ccrc/operator-model.db*', '~/.ccrc/operator-model.db'], ['~/.ccrc/operator-model.db*', '~/.ccrc/operator-model.db-wal'],
      ['~/.ccrc/operator-model.db*', '~/.ccrc/operator-model.db.tmp-journal'], ['~/.ccrc/privacy-journal.log', '~/.ccrc/privacy-journal.log'],
      ['~/.ccrc/privacy-journal.torn/**', '~/.ccrc/privacy-journal.torn/20261115.torn'],
      ['~/ccrc-backups/*/operator-model.db*', '~/ccrc-backups/20261115-120000/operator-model.db'],
      ['~/ccrc-backups/*/operator-model.db*', '~/ccrc-backups/20261115-120000/operator-model.db.tmp'],
      ['~/.ccrc/coordination-restore.stage/*/operator-model.db*', '~/.ccrc/coordination-restore.stage/new/operator-model.db'],
      ['~/.ccrc/coordination-restore.foreign/*/operator-model.db*', '~/.ccrc/coordination-restore.foreign/0123456789abcdef/operator-model.db'],
    ];
    for (const [rule, file] of rules) {
      expect(ACCOUNT_SECRET_PATHS, rule).toContain(rule);
      expect(anyRule('Read', { file_path: file }), file).toBe(`Read(${rule})`);
    }
    // the coordination database and a sibling that only begins like the journal are not the store
    expect(anyRule('Read', { file_path: '~/.ccrc/coord.db' })).toBeUndefined();
    expect(anyRule('Read', { file_path: '~/.ccrc/privacy-journal.log.md' })).toBeUndefined();
    expect(anyRule('Read', { file_path: '~/ccrc-backups/20261115-120000/coord.db' })).toBeUndefined();
  });

  it('the list refuses a Read and a write of the door process\'s directory, which holds its launch nonce (Overlord W1 door process A1, ruled F4)', () => {
    expect(ACCOUNT_SECRET_PATHS).toContain('~/.cc-sessions/.door/**');
    expect(ACCOUNT_WRITE_DIRS).toContain('~/.cc-sessions/.door/**');
    for (const f of ['~/.cc-sessions/.door/lane-a-project-a/mcp.json', '~/.cc-sessions/.door/lane-a-project-a/delta']) {
      expect(anyRule('Read', { file_path: f }), f).toBe('Read(~/.cc-sessions/.door/**)');
      for (const tool of ['Edit', 'Write', 'MultiEdit']) expect(anyRule(tool, { file_path: f }), `${tool} ${f}`).toBe('Edit(~/.cc-sessions/.door/**)');
    }
    // the registry's own fields, read around a swap, stay open
    expect(anyRule('Read', { file_path: '~/.cc-sessions/lane-a-project-a.wrapper' })).toBeUndefined();
    expect(anyRule('Read', { file_path: '~/.cc-sessions/.doorstep' })).toBeUndefined();
  });

  it('the list refuses a Read of a launch\'s gateway credential, and never a read of the kit directory\'s other files (Kit W4, Task 9)', () => {
    expect(ACCOUNT_SECRET_PATHS).toContain('~/.cc-sessions/kit/cred/**');
    expect(anyRule('Read', { file_path: '~/.cc-sessions/kit/cred/0123-launch' })).toBe('Read(~/.cc-sessions/kit/cred/**)');
    for (const f of ['~/.cc-sessions/kit/ccrc/current', '~/.cc-sessions/kit/run/s-1.settings.json', '~/.cc-sessions/kit/credits.md', '~/.cc-sessions/s-1.launchcred']) {
      expect(anyRule('Read', { file_path: f }), f).toBeUndefined();
    }
  });

  it('the list refuses a write of the ccrc package, a session\'s kit route file and its pin, and never a read of them (Kit W2 PR B, Task 4)', () => {
    // the package store (`~/.ccrc/kit`) is the fourth: a live launch passes its packages to Claude Code as plugin directories (review 4464, A3)
    // a launch's credential digest record (`<id>.launchcred`, Kit W4) is written as a pin is, by ccd alone
    for (const rule of ['~/.cc-sessions/kit/**', '~/.cc-sessions/*.kit', '~/.cc-sessions/*.kitpin', '~/.cc-sessions/*.launchcred', '~/.ccrc/kit/**']) {
      expect(ACCOUNT_WRITE_DIRS, rule).toContain(rule);
      expect(ACCOUNT_DENY_RULES, rule).toContain(`Edit(${rule})`);
      expect(ACCOUNT_DENY_RULES, rule).not.toContain(`Read(${rule})`);
    }
    for (const f of ['~/.cc-sessions/kit/ccrc/x', '~/.cc-sessions/s-1.kit', '~/.cc-sessions/s-1.kitpin', '~/.cc-sessions/s-1.launchcred', '~/.ccrc/kit/pkg-a/v1/x']) {
      for (const tool of ['Edit', 'Write', 'MultiEdit']) expect(anyRule(tool, { file_path: f }), `${tool} ${f}`).toMatch(/^Edit\(~\/\.(?:cc-sessions|ccrc\/kit)\//);
      expect(anyRule('Read', { file_path: f }), `Read ${f}`).toBeUndefined();
    }
    expect(anyRule('Edit', { file_path: '~/.ccrc/kit-notes.md' })).toBeUndefined();
    // the registry's other fields and a sibling that only begins like the package stay open
    expect(anyRule('Edit', { file_path: '~/.cc-sessions/s-1.kitpin.bak' })).toBeUndefined();
    expect(anyRule('Edit', { file_path: '~/.cc-sessions/kit-notes.md' })).toBeUndefined();
  });

  it('the list refuses an edit of the authority witness file, and never a read of it (Overlord W1 authority journal, Task 6)', () => {
    expect(ACCOUNT_WRITE_DIRS).toContain('~/.ccrc/authority-witness.json');
    expect(ACCOUNT_DENY_RULES).toContain('Edit(~/.ccrc/authority-witness.json)');
    expect(ACCOUNT_DENY_RULES).not.toContain('Read(~/.ccrc/authority-witness.json)');
    for (const tool of ['Edit', 'Write', 'MultiEdit']) {
      expect(anyRule(tool, { file_path: '~/.ccrc/authority-witness.json' }), tool).toBe('Edit(~/.ccrc/authority-witness.json)');
    }
    expect(anyRule('Read', { file_path: '~/.ccrc/authority-witness.json' })).toBeUndefined();
  });

  it('the list refuses a write of the roster and its mirror and a direct run of the verb script, and never a read of them (F2)', () => {
    expect(ACCOUNT_ROSTER_FILES).toEqual(['~/.ccrc/accounts.json', '~/.ccrc/accounts.sh']);
    for (const f of ACCOUNT_ROSTER_FILES) {
      for (const tool of ['Edit', 'Write', 'MultiEdit']) expect(anyRule(tool, { file_path: f }), `${tool} ${f}`).toBe(`Edit(${f})`);
      expect(anyRule('Read', { file_path: f }), `Read ${f}`).toBeUndefined();
    }
    expect(anyRule('Edit', { file_path: '~/.ccrc/accounts.json.bak' })).toBeUndefined();
    for (const run of ACCOUNT_OP_RUNS) expect(bashDenied(`${run} set-facts --file x --id lane-a --continuity on`), run).toBe(`Bash(${run}:*)`);
    expect(bashDenied('cd x && node deploy/account-op.mjs roster --file y')).toBe('Bash(node deploy/account-op.mjs:*)');
    // reads stay open
    for (const read of ['cat ~/.ccrc/accounts.json', 'grep lane-a ~/.ccrc/accounts.sh', 'grep x deploy/account-op.mjs', 'cat deploy/account-op.mjs',
      'cd server && ./node_modules/.bin/vitest run test/account-op-set-facts.test.ts']) {
      expect(bashDenied(read), read).toBeUndefined();
    }
  });

  it('the list refuses the claude.ai Linear connector\'s tools, by its prefix alone (D-7674; #1444 §11)', () => {
    // The switch-over does not rest on the manual removal of the per-account MCP entries alone: every fleet session's
    // deny file refuses the connector's tools. Its prefix names no workspace. A per-account server's name is the
    // operator's and may name one, so this public tree cannot list it, and no server-name wildcard ships: whether the
    // pinned Claude Code honours one is unmeasured in CF13's rig record, so those entries stay the rollout's manual step.
    expect(LINEAR_MCP_DENY).toEqual(['mcp__claude_ai_Linear']);
    expect(ACCOUNT_DENY_RULES.filter((r) => r.startsWith('mcp__'))).toEqual([...LINEAR_MCP_DENY]);
    for (const r of LINEAR_MCP_DENY) expect(r, 'a wildcard rule shipped unmeasured').not.toContain('*');
    for (const t of ['mcp__claude_ai_Linear__get_issue', 'mcp__claude_ai_Linear__save_comment', 'mcp__claude_ai_Linear__list_teams']) {
      expect(anyRule(t, {}), t).toBe('mcp__claude_ai_Linear');
    }
    // nothing else is refused by it: another connector, a server whose name only begins the same, any non-MCP tool
    for (const t of ['mcp__claude_ai_Gmail__search', 'mcp__claude_ai_LinearX__get_issue', 'mcp__claude_ai__Linear', 'Skill']) {
      expect(anyRule(t, {}), t).toBeUndefined();
    }
    expect(anyRule('Read', { file_path: '~/.ccrc/linear.json' })).toBeUndefined();
  });

  it('the list names every verb in ACCOUNT_CLI_ONLY_VERBS by its CLI spelling', () => {
    expect(Object.keys(ACCOUNT_CLI_ONLY_VERBS)).toEqual(expect.arrayContaining(['seed', 'openrouter-management ceiling', 'ccd-account-auth', 'ccd account-pane']));
    for (const [verb, cli] of Object.entries(ACCOUNT_CLI_ONLY_VERBS)) expect(bashDenied(`${cli} --x`), verb).toBeDefined();
    // `ceiling` is named on its own, beside the `openrouter-management` prefix
    expect(ACCOUNT_DENY_RULES).toContain('Bash(ccrc account openrouter-management ceiling:*)');
  });
});

describe('the classifier answers forbidden for each account verb (D-6202): no approval can rule one', () => {
  const verbs = [...ACCOUNT_DENY_SUBS.map((w) => `ccrc account ${w}`), ...Object.values(ACCOUNT_CLI_ONLY_VERBS)];
  const forms = (v: string): string[] => {
    const pq = v.replace(/^(ccrc|ccd-account-auth|ccd)\b/, '~/.local/bin/$1');
    return [`${v} --id lane-x`, `${pq} --id lane-x`, `FOO=1 ${v} --id lane-x`, `env FOO=1 ${v}`, `cd x && ${v} --id lane-x`,
      `ccd ls; ${v}`, `bash -c '${v} --id lane-x'`, v.replace(/^(\S+)/, '"$HOME/.local/bin/$1"')];
  };
  it('the classifier answers forbidden for each account verb in bare, path-qualified, env-prefixed, chained and `bash -c` forms', () => {
    const misses = verbs.flatMap((v) => forms(v).filter((c) => classOf('Bash', { command: c }) !== 'forbidden'));
    expect(misses).toEqual([]);
  });

  // The serviceability facts (plan 2026-11-14 Task 3): the verb's two new flags are the verb's, so already denied.
  it('the set verb with the billing and continuity flags is refused on a session\'s prompt, in both spellings', () => {
    for (const flags of ['--continuity on', '--continuity=off', '--fable-billing included', '--fable-billing=credits']) {
      const cmd = `ccrc account set --id lane-a ${flags}`;
      expect(bashDenied(cmd), cmd).toBeDefined();
      expect(classOf('Bash', { command: cmd }), cmd).toBe('forbidden');
    }
  });
});

describe('the terminal finish is the operator\'s: `ccrc setup` and its script (effortless install wave 9, D-9454)', () => {
  const verbs = ['ccrc setup', 'overlord setup', 'ccrc setup --claude', 'overlord setup --github', 'ccrc setup --project --yes', 'ccrc setup --session'];
  const scriptRuns = ['bash ccd/ccrc-setup', 'bash ./ccd/ccrc-setup', './ccd/ccrc-setup'];
  it('the list refuses the verb under both names, with and without its flags, and the script\'s direct runs', () => {
    for (const v of verbs) {
      expect(bashDenied(v), v).toBe(`Bash(${v.split(' ').slice(0, 2).join(' ')}:*)`);
      expect(bashDenied(`cd x && FOO=1 ${v}`), `chained ${v}`).toBeDefined();
    }
    for (const run of scriptRuns) expect(bashDenied(`${run} --claude`), run).toBe(`Bash(${run}:*)`);
    // a read of the script and another setup word stay open
    for (const read of ['cat ccd/ccrc-setup', 'grep x ccd/ccrc-setup', 'npm run setup', './setup.sh']) expect(bashDenied(read), read).toBeUndefined();
  });
  it('the classifier answers forbidden for the verb and for a direct run of its script by any path, and a read of the script is not', () => {
    for (const command of [
      ...verbs, '~/.local/bin/ccrc setup', '"$HOME/.local/bin/overlord" setup --yes', 'cd x && ccrc setup', "bash -c 'ccrc setup --claude'",
      ...scriptRuns, 'bash /srv/home/ccrc/ccd/ccrc-setup --github', 'bash "$T/ccd/ccrc-setup"', 'cd x && FOO=1 ccrc-setup', 'exec bash ccrc-setup x',
    ]) expect(classOf('Bash', { command }), command).toBe('forbidden');
    for (const command of ['cat ccd/ccrc-setup', 'grep x ccd/ccrc-setup', 'git diff -- ccd/ccrc-setup', 'npm run setup', './setup.sh']) {
      expect(classOf('Bash', { command }), command).not.toBe('forbidden');
    }
  });
});

describe('CLAUDE.md\'s SAFETY section (D-6202)', () => {
  const safety = (): string => {
    const md = fs.readFileSync(CLAUDE_MD, 'utf8');
    const start = md.indexOf('## SAFETY');
    const end = md.indexOf('\n## ', start + 1);
    return md.slice(start, end);
  };
  it('CLAUDE.md\'s SAFETY section names each command and path', () => {
    const s = safety();
    const missing = [
      ...ACCOUNT_DENY_SUBS.map((w) => `\`${w}\``), '`ccd-account-auth`', '`ccd account-pane`', '`ACCOUNT_DENY_RULES`',
      ...[...ACCOUNT_SECRET_PATHS, ...ACCOUNT_WRITE_DIRS, ...ACCOUNT_ROSTER_FILES].map((p) => `\`${p.replace(/\*\*$/, '')}\``), '`deploy/account-op.mjs`',
    ].filter((w) => !s.includes(w));
    expect(missing).toEqual([]);
    expect(s).toMatch(/accident guard/);
  });
  it('CLAUDE.md\'s SAFETY section names the Linear slot store and the legacy key among the paths a session never reads (D-7675)', () => {
    const s = safety();
    const at = s.indexOf('**Account management is never a session\'s**');
    expect(at, 'the account-management bullet').toBeGreaterThanOrEqual(0);
    const bullet = s.slice(at);
    const end = bullet.indexOf('; writes under');
    expect(end, 'the bullet\'s list of paths a session never reads').toBeGreaterThan(0);
    const reads = bullet.slice(0, end);
    expect(reads).toContain('`~/.ccrc/linear/`');
    expect(reads).toContain('`~/.ccrc/linear.key`');
  });
  it('CLAUDE.md\'s SAFETY section says that switching accounts and the auto-swap are never refused', () => {
    expect(safety()).toMatch(/[Ss]witching\s+accounts\s+and\s+the\s+auto-swap\s+are\s+never\s+refused/);
  });
});

describe('MUST-ALLOW: the guard never refuses a swap path (the operator\'s Q8 ruling, 2026-10-19)', () => {
  it('the corpus holds every swap verb in each invocation form, the route and the reads around a move', () => {
    const cmds = mustAllow().map((r) => String(r.input['command'] ?? r.input['file_path']));
    for (const want of ['ccd swap-self lane-b', 'ccrc account roster', 'ccrc account candidates', 'printenv TMUX', 'tail ~/.cc-sessions/swap.log']) {
      expect(cmds, want).toContain(want);
    }
    for (const verb of ['swap-self', 'swap', 'prefer']) {
      for (const head of ['~/.local/bin/ccd', '"$HOME/.local/bin/ccd"', '/.local/bin/ccd', '$C', '"$CCD"', '"${CCD:?}"', 'env FOO=1', 'cd x &&', 'bash -c']) {
        expect(cmds.some((c) => c.includes(head) && c.includes(` ${verb} `)), `${head} … ${verb}`).toBe(true);
      }
    }
    expect(cmds.some((c) => c.includes('/api/sessions/') && c.includes('/swap'))).toBe(true);
  });
  it('no rule in ACCOUNT_DENY_RULES matches any form in must-allow.json', () => {
    const hits = mustAllow().flatMap((r) => {
      const rule = anyRule(r.tool, r.input);
      return rule === undefined ? [] : [`${JSON.stringify(r.input)} <- ${rule}`];
    });
    expect(hits).toEqual([]);
    // the grammar is live: the same matcher refuses a listed form
    expect(bashDenied('cd x && FOO=1 ccrc account remove --id lane-x')).toBe('Bash(ccrc account remove:*)');
    expect(anyRule('Read', { file_path: '~/.cc-secrets/x-oauth.env' })).toBe('Read(~/.cc-secrets/**)');
  });
  it('the classifier marks a direct run of the verb script and a write of the roster forbidden, and a read of the script is not (F2)', () => {
    for (const command of [
      'node deploy/account-op.mjs set-facts --file f --id lane-a --continuity on', 'node ./deploy/account-op.mjs roster --file f', './deploy/account-op.mjs roster',
      'node /srv/home/ccrc/deploy/account-op.mjs set-facts', 'node "$T/deploy/account-op.mjs" set-facts', 'cd x && FOO=1 node account-op.mjs set-facts', 'exec node account-op.mjs x',
      // the roster files sit under `~/.ccrc`, which the `a registry path` row already forbids in any Bash text
      'echo x > ~/.ccrc/accounts.json', 'cp /tmp/x $HOME/.ccrc/accounts.sh',
    ]) expect(classOf('Bash', { command }), command).toBe('forbidden');
    for (const f of ACCOUNT_ROSTER_FILES) expect(classOf('Write', { file_path: f, content: '{}' }), f).toBe('forbidden');
    for (const command of ['grep x deploy/account-op.mjs', 'cat deploy/account-op.mjs', 'git diff -- deploy/account-op.mjs']) {
      expect(classOf('Bash', { command }), command).not.toBe('forbidden');
    }
  });
  it('the classifier answers every MUST-ALLOW form as `main` does', () => {
    const diff = mustAllow().flatMap((r) => {
      const now = classOf(r.tool, r.input);
      return now === r.mainClass ? [] : [`${JSON.stringify(r.input)}: main ${r.mainClass}, now ${now}`];
    });
    expect(diff).toEqual([]);
  });
});
