// The skill installer, tested exactly the way install-session-hooks.test.ts
// tests its sibling: a fixture HOME, never the live one, and the properties
// that matter are convergence, non-destruction and per-home isolation.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { DEFAULT_TEST_ROSTER } from './helpers.js';
import { seedAccountsSh } from './ccdWsHelpers.js';

const INSTALLER = path.resolve(__dirname, '../../ccd/install-coordinator-skill.sh');
const SRC = path.resolve(__dirname, '../../ccd/coordinator-skill');
const HOMES = ['.claude', '.claude-home', '.claude-acme', '.claude-gpt'];

let home: string;
const skill = (d: string, ...rest: string[]): string =>
  path.join(home, d, 'skills', 'ccrc-coordinator', ...rest);

beforeEach(() => {
  home = mkTmp('ccrc-skillinstall-');
  for (const d of HOMES) fs.mkdirSync(path.join(home, d), { recursive: true });
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

const run = (...homes: string[]): void => {
  execFileSync('bash', [INSTALLER, '--homes', ...(homes.length ? homes : HOMES.map((d) => path.join(home, d)))],
    { env: { ...process.env, HOME: home, CCRC_SKILL_SRC: SRC } });
};

describe('install-coordinator-skill', () => {
  it('installs the skill into every home it is given', () => {
    run();
    for (const d of HOMES) {
      expect(fs.readFileSync(skill(d, 'SKILL.md'), 'utf8'))
        .toBe(fs.readFileSync(path.join(SRC, 'SKILL.md'), 'utf8'));
      expect(fs.existsSync(skill(d, 'references', 'wave-lifecycle.md'))).toBe(true);
      expect(fs.existsSync(skill(d, 'references', 'ledger-template.md'))).toBe(true);
      expect(fs.existsSync(skill(d, 'references', 'routing-matrix.md'))).toBe(true);
      expect(fs.existsSync(skill(d, 'references', 'review-panel.md'))).toBe(true);
      // Section comments SC3: the coordinator's comment page ships with the skill, byte for byte.
      expect(fs.readFileSync(skill(d, 'references', 'doc-comments.md'), 'utf8'))
        .toBe(fs.readFileSync(path.join(SRC, 'references', 'doc-comments.md'), 'utf8'));
    }
  });

  it('ships clause 17 (coordinator intent) to every home, and an older generation without it is replaced', () => {
    // Delegation broker wave 3, Task 15. The clause is the only thing that tells a coordinator to declare its intent, and a skill
    // reaches a home only once this installer has run there, so a home on the old generation is the case that matters.
    const clause = 'Before delegating, declare coordinator intent for this session with `ccrc-api coordinators intent set --session <id>`;';
    run();
    for (const d of HOMES) expect(fs.readFileSync(skill(d, 'SKILL.md'), 'utf8')).toContain(`\n17. ${clause}`);
    const older = fs.readFileSync(skill('.claude', 'SKILL.md'), 'utf8').replace(/\n1[78]\. [^\n]*/g, '').replace('These eighteen', 'These sixteen');
    expect(older).not.toContain('coordinators intent');
    fs.writeFileSync(skill('.claude', 'SKILL.md'), older);
    run();
    expect(fs.readFileSync(skill('.claude', 'SKILL.md'), 'utf8')).toContain(`\n17. ${clause}`);
  });

  it('re-running converges — the second run does not rewrite a converged home', () => {
    // Byte-level idempotence is what install-session-hooks promises, and the
    // observable proof here is the inode: a rewrite would replace the file.
    run();
    const before = fs.statSync(skill('.claude', 'SKILL.md'));
    run();
    const after = fs.statSync(skill('.claude', 'SKILL.md'));
    expect(after.ino).toBe(before.ino);
    expect(after.mtimeMs).toBe(before.mtimeMs);
  });

  it('replaces a stale install and backs the old one up first', () => {
    run();
    fs.writeFileSync(skill('.claude', 'SKILL.md'), 'an older generation of the skill');
    run();
    expect(fs.readFileSync(skill('.claude', 'SKILL.md'), 'utf8')).toContain('name: ccrc-coordinator');
    const backups = fs.readdirSync(path.join(home, 'ccrc-backups'));
    expect(backups.length).toBeGreaterThan(0);
    const inside = fs.readdirSync(path.join(home, 'ccrc-backups', backups[0]!));
    expect(inside.some((n) => n.includes('ccrc-coordinator'))).toBe(true);
  });

  it('skips a home that does not exist without failing the run', () => {
    // A box missing one of its wrapper homes is an ordinary box, not an error.
    fs.rmSync(path.join(home, '.claude-gpt'), { recursive: true });
    run();
    expect(fs.existsSync(skill('.claude', 'SKILL.md'))).toBe(true);
    // Fix-round finding (mutation M2): deleting the `[[ -d "$dir" ]] ||
    // continue` guard entirely still passes THIS FAR — `mkdir -p
    // "$dir/skills"` conjures the absent home right back into existence,
    // silently manufacturing a wrapper's config dir on a box that never had
    // it. The missing home must STAY missing, not merely "still process the
    // others" — that's the property the guard actually holds.
    expect(fs.existsSync(path.join(home, '.claude-gpt'))).toBe(false);
  });

  it('refuses the whole run when the source has no SKILL.md, touching nothing', () => {
    const empty = mkTmp('ccrc-skillsrc-');
    expect(() => execFileSync('bash', [INSTALLER, '--homes', path.join(home, '.claude')],
      { env: { ...process.env, HOME: home, CCRC_SKILL_SRC: empty } })).toThrow();
    expect(fs.existsSync(skill('.claude', 'SKILL.md'))).toBe(false);
    fs.rmSync(empty, { recursive: true, force: true });
  });

  // Fix, review finding 14: SKILL.md alone used to be the WHOLE guard, even
  // though the same comment two lines above it names the property this is
  // for ("a half-installed skill is worse than none"). A partial source
  // (SKILL.md present, `references/` incomplete or absent — exactly the
  // shape an interrupted `rsync -az --delete` leaves, since SKILL.md sorts
  // before `references/`) used to install cleanly: exit 0, no stderr, a home
  // left with `SKILL.md` alone even though that very file tells a live
  // coordinator to read three files under `references/` "before the first
  // dispatch of a program".
  it('refuses the whole run when the source is missing a references/ file, touching nothing', () => {
    const partial = mkTmp('ccrc-skillsrc-partial-');
    fs.mkdirSync(path.join(partial, 'references'), { recursive: true });
    fs.writeFileSync(path.join(partial, 'SKILL.md'), fs.readFileSync(path.join(SRC, 'SKILL.md')));
    // wave-lifecycle.md and mail-envelope.md are both missing — ledger-
    // template.md alone is not enough to look "complete".
    fs.writeFileSync(path.join(partial, 'references', 'ledger-template.md'),
      fs.readFileSync(path.join(SRC, 'references', 'ledger-template.md')));
    expect(() => execFileSync('bash', [INSTALLER, '--homes', path.join(home, '.claude')],
      { env: { ...process.env, HOME: home, CCRC_SKILL_SRC: partial } })).toThrow();
    expect(fs.existsSync(skill('.claude', 'SKILL.md'))).toBe(false);
    fs.rmSync(partial, { recursive: true, force: true });
  });

  it('never replaces a previously-good install with a partial source (the dangerous direction, review finding 14)', () => {
    // The MEASURED failure mode the finding names: `diff -r -q` sees a
    // partial SRC as "differs" from a converged good install and REPLACES
    // it — a stale-but-complete skill is safer than a fresh-but-broken one,
    // so this direction matters more than the fresh-home case above.
    run(path.join(home, '.claude'));
    const goodWaveLifecycle = fs.readFileSync(skill('.claude', 'references', 'wave-lifecycle.md'), 'utf8');
    expect(goodWaveLifecycle.length).toBeGreaterThan(0);

    const partial = mkTmp('ccrc-skillsrc-partial2-');
    fs.mkdirSync(path.join(partial, 'references'), { recursive: true });
    fs.writeFileSync(path.join(partial, 'SKILL.md'), 'a newer generation, shipped without its references');
    expect(() => execFileSync('bash', [INSTALLER, '--homes', path.join(home, '.claude')],
      { env: { ...process.env, HOME: home, CCRC_SKILL_SRC: partial } })).toThrow();

    // The good install must survive, byte for byte — not silently
    // downgraded to the fragment.
    expect(fs.readFileSync(skill('.claude', 'SKILL.md'), 'utf8')).toContain('name: ccrc-coordinator');
    expect(fs.readFileSync(skill('.claude', 'references', 'wave-lifecycle.md'), 'utf8')).toBe(goodWaveLifecycle);
    fs.rmSync(partial, { recursive: true, force: true });
  });

  it('reports a failed home in the exit status but still processes the others', () => {
    // Same rule as the hook installer: one bad home must not silently strand
    // the account a swap could move the coordinator onto.
    const blocked = path.join(home, '.claude-acme', 'skills');
    fs.mkdirSync(blocked, { recursive: true });
    fs.chmodSync(blocked, 0o500);
    let threw = false;
    try { run(); } catch { threw = true; }
    fs.chmodSync(blocked, 0o700);
    expect(threw).toBe(true);
    expect(fs.existsSync(skill('.claude', 'SKILL.md'))).toBe(true);
    expect(fs.existsSync(skill('.claude-home', 'SKILL.md'))).toBe(true);
    // Fix-round finding (mutation M1): asserting only the two homes
    // processed BEFORE the blocked one cannot tell "continued past the bad
    // home" from "aborted at it" — a `rc=1; continue` mutated to `exit 1`
    // still passes those two. `.claude-gpt` is the FOURTH home, processed
    // AFTER `.claude-acme` fails; only the per-home `continue` reaches it.
    expect(fs.existsSync(skill('.claude-gpt', 'SKILL.md'))).toBe(true);
  });

  it('never writes outside the homes it was given', () => {
    run(path.join(home, '.claude'));
    for (const d of ['.claude-home', '.claude-acme', '.claude-gpt']) {
      expect(fs.existsSync(path.join(home, d, 'skills'))).toBe(false);
    }
  });
});

describe('install-coordinator-skill.sh default homes are the roster, behaviourally', () => {
  // Same shape, same reason, as install-session-hooks.test.ts's own
  // behavioural pin: the installer sources the generated `~/.ccrc/accounts.sh`
  // and installs into every rostered account's config dir, so this RUNS it
  // with no --homes argv against a fixture HOME holding a config dir for each.
  //
  // Build 7 operator ruling 2 is what this protects: the coordinator is placed
  // like any other session, with no pinned account, so a swap must never land
  // it on a home without its skill. The old shape of that guarantee was
  // "ccdValid ⊆ hooksAble", an invariant between two hand-kept sets; now both
  // installers and ccd read ONE roster, so "every account ccd can place on
  // also has the skill" is the same statement as "the installer covers the
  // roster", which is what this asserts.
  let rosterHome: string;
  beforeEach(() => {
    rosterHome = mkTmp('ccrc-skillinstall-roster-');
    seedAccountsSh(rosterHome);
    for (const a of DEFAULT_TEST_ROSTER.accounts) {
      fs.mkdirSync(path.join(rosterHome, a.configDirSuffix), { recursive: true });
    }
  });
  afterEach(() => { fs.rmSync(rosterHome, { recursive: true, force: true }); });

  it("touches every rostered account's config dir when given no --homes argv", () => {
    execFileSync('bash', [INSTALLER], { env: { ...process.env, HOME: rosterHome, CCRC_SKILL_SRC: SRC } });
    for (const a of DEFAULT_TEST_ROSTER.accounts) {
      const got = fs.existsSync(path.join(rosterHome, a.configDirSuffix, 'skills', 'ccrc-coordinator', 'SKILL.md'));
      expect(got, a.id).toBe(true);
    }
  });

  it('refuses, naming the remedy, when the box has no roster at all', () => {
    const bare = mkTmp('ccrc-skillinstall-noroster-');
    try {
      expect(() => execFileSync('bash', [INSTALLER],
        { env: { ...process.env, HOME: bare, CCRC_SKILL_SRC: SRC }, stdio: 'pipe' })).toThrow(/no account roster/);
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }
  });
});

/** `text`'s lines, each with its trailing shell comment removed. A `#` opens a comment only outside quotes and at the
 *  line start or after whitespace (so `$#`, `${#x}` and a `#` inside a quoted string stay). The quote state is carried
 *  across newlines: a string that spans lines keeps a `#` line inside it as code, which is what the shell does. A
 *  comment ends at its own newline, with the quote state still `null`. The limit: this is a quote scanner, not a shell
 *  parser, so a heredoc body is read as shell and an unbalanced quote there (an apostrophe in prose) would flip the
 *  state for the rest of the file; `deploy/deploy.sh` is measured clean by the real-file row. */
function stripShellComments(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q: '"' | "'" | null = null;
  let inComment = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\n') { out.push(cur); cur = ''; inComment = false; continue; }
    if (inComment) continue;
    const next = text[i + 1];
    if (q === "'") { cur += c; if (c === "'") q = null; continue; }
    if (q === '"') {
      cur += c;
      if (c === '\\' && next !== undefined && next !== '\n') cur += text[++i]!;
      else if (c === '"') q = null;
      continue;
    }
    if (c === '\\') { cur += c; if (next !== undefined && next !== '\n') cur += text[++i]!; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === '#' && (i === 0 || /\s/.test(text[i - 1]!))) { inComment = true; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

/** The deploy.sh code lines that name the box token file (`ccrc-mail.token` or `mail.token`), less the two rsync
 *  excludes (one per arm) that keep a stale checkout copy from riding `deploy/` to a box. Empty is the pass. A count
 *  other than two excludes is reported as its own line, so a lost exclude is as red as a planted ship. */
function tokenNamingLines(text: string): string[] {
  const code = stripShellComments(text).map((l) => l.trimEnd()).filter((l) => /mail\.token/.test(l));
  const EXCLUDE = /^\s+--exclude 'ccrc-mail\.token' \\$/;
  const excludes = code.filter((l) => EXCLUDE.test(l));
  const rest = code.filter((l) => !EXCLUDE.test(l)).map((l) => l.trim());
  return excludes.length === 2 ? rest : [...rest, `<${excludes.length} rsync token excludes, not 2>`];
}

describe('the deploy ships the skill, agent-side — and no longer ships the token (its rsync excludes are kept)', () => {
  const repo = (f: string): string => readFileSync(path.resolve(__dirname, '../..', f), 'utf8');
  const deploy = repo('deploy/deploy.sh');
  const agentArm = deploy.slice(deploy.indexOf('if [ "$TARGET" = "agent" ]'), deploy.indexOf('\nelse\n'));

  it('installs the skill in the agent arm, after the hook installer', () => {
    expect(agentArm).toContain('coordinator-skill');
    expect(agentArm).toContain('install-coordinator-skill.sh');
    // Anchored on the actual RUN lines (`bash ~/.cc-sessions/…`), not a bare
    // substring: the coordinator-skill block's own explanatory comment names
    // "install-session-hooks.sh" in prose ("ccd, session-hook.sh,
    // install-session-hooks.sh, and now this") — a bare `indexOf` finds that
    // mention regardless of where the block sits, so a mutant that actually
    // swaps the two INVOCATION blocks survived this assertion untouched
    // (mutation sweep, Task 8: measured, not assumed).
    //
    // Task 8 fix round 1, finding 4: `indexOf` returns -1 for a missing
    // anchor, and `-1 < <any index>` is true — so this comparison alone
    // ALSO passed on a mutant that deleted the hook-installer invocation
    // outright (agent arm ships the installer, never runs it), the same
    // defect class the anchoring above was written to close. `toContain`
    // guards each anchor's EXISTENCE before the ordering is even asked.
    expect(agentArm).toContain('bash ~/.cc-sessions/install-session-hooks.sh');
    expect(agentArm).toContain('bash ~/.cc-sessions/install-coordinator-skill.sh');
    expect(agentArm.indexOf('bash ~/.cc-sessions/install-session-hooks.sh'))
      .toBeLessThan(agentArm.indexOf('bash ~/.cc-sessions/install-coordinator-skill.sh'));
  });

  it('rsyncs the skill with --delete, so a deleted reference dies on the box too', () => {
    const line = agentArm.split('\n').find((l) => l.includes('coordinator-skill/'))!;
    expect(line).toContain('--delete');
  });

  // The three below are assertions about PR I's token lane, deliberately. They
  // check SHAPE and EXISTENCE only: no test in this repo reads a token, and a
  // token in a fixture is a token in a CI log.
  //
  // Box-token lifecycle wave 1 (spec 4.9): deploy.sh no longer ships the token
  // at all. The server mints its own at boot and hands the fleet box its copy
  // over the agent link, so after the first rotation the gitignored
  // `deploy/ccrc-mail.token` holds the retired value, and shipping it would put
  // the leaked value back on both boxes. The pin that the agent arm ships it is
  // flipped to ABSENCE, over the whole file: the function and both of its calls.
  // The rsync excludes stay, so a stale source file left in a checkout never
  // rides `deploy/` to either box.
  it('deploy.sh ships no box token: no ship_secret function and no call, in either arm', () => {
    expect(deploy, 'deploy.sh still ships the box token').not.toMatch(/\bship_secret\b/);
    // Review 362 F5: the function's absence is not the property. ANY non-comment line naming the token file, in
    // either spelling, other than the two rsync excludes is a way to ship it back (a bare scp to either box).
    expect(tokenNamingLines(deploy), 'a non-comment deploy.sh line names the box token file').toEqual([]);
    // The two rsync argument lines (one per arm), not the comment that explains them.
    expect(deploy.match(/^\s+--exclude 'ccrc-mail\.token' \\$/gm) ?? [],
      'an rsync lost its token exclude: a stale source file would ride deploy/ to the box').toHaveLength(2);
  });

  // The scan's own rows: planted deploy.sh texts, so a scan that matched nothing could not pass for a clean file.
  describe('the no-ship scan, on planted texts', () => {
    const EX = "    --exclude 'ccrc-mail.token' \\\n";
    const base = `rsync -az \\\n${EX}    deploy/ "$BOX:x/"\nrsync -az \\\n${EX}    deploy/ "$AGENT_BOX:x/"\n`;
    it('the real file is clean, and the clean base is clean', () => {
      expect(tokenNamingLines(deploy)).toEqual([]);
      expect(tokenNamingLines(base)).toEqual([]);
    });
    it('refuses the server-arm re-ship spelling', () => {
      expect(tokenNamingLines(`${base}"\${SCP[@]}" deploy/ccrc-mail.token "$BOX:.ccrc/mail.token"\n`)).toHaveLength(1);
    });
    it('refuses the fleet-arm re-ship spelling', () => {
      expect(tokenNamingLines(`${base}"\${SCP[@]}" deploy/ccrc-mail.token "$AGENT_BOX:.cc-secrets/ccrc-mail.token"\n`)).toHaveLength(1);
    });
    it('refuses a bare mail.token line and a line whose trailing comment hides nothing', () => {
      expect(tokenNamingLines(`${base}cp x ~/.ccrc/mail.token # ship it\n`)).toHaveLength(1);
      expect(tokenNamingLines(`${base}echo "# not a comment" ; scp a ccrc-mail.token\n`)).toHaveLength(1);
    });
    it('refuses a token line inside a quoted string that spans lines, a `#` line in it being no comment', () => {
      expect(tokenNamingLines(`${base}bash -c "echo start\n  # not a comment inside the quote; scp deploy/ccrc-mail.token \\"$BOX:.ccrc/mail.token\\""\n`)).toHaveLength(1);
    });
    it('accepts a commented-out mention, whole-line or trailing', () => {
      expect(tokenNamingLines(`${base}# "\${SCP[@]}" deploy/ccrc-mail.token "$BOX:.ccrc/mail.token"\n`)).toEqual([]);
      expect(tokenNamingLines(`${base}echo ok  # ccrc-mail.token is not shipped\n`)).toEqual([]);
    });
    it('a lost or extra exclude is red too', () => {
      expect(tokenNamingLines(base.replace(EX, ''))).toHaveLength(1);
      expect(tokenNamingLines(`${base}rsync \\\n${EX}`)).toHaveLength(1);
    });
  });

  it('notify.sh presents it under the header the server actually checks', () => {
    expect(repo('deploy/notify.sh')).toContain('x-ccrc-mail-token');
  });

  it('the token is gitignored and no token is committed', () => {
    // NOT existsSync: an operator who has minted a real token for actual
    // deploys leaves it sitting gitignored on disk in THIS repo's own working
    // tree by design (PR I's own note — "shipped only when the operator has
    // minted one"), so a raw filesystem check would fail on exactly the box
    // this project runs on. `git ls-files` is what "committed" means.
    // Ask GIT whether it is ignored, not .gitignore whether it contains a
    // particular string (D-196). This asserted the literal `deploy/ccrc-mail.token`
    // and so went red when the rule was STRENGTHENED from a `deploy/…` glob —
    // which matches one directory — to an unanchored name that matches at any
    // depth. The property is "git will not add this file"; the spelling of the
    // rule that achieves it is not this test's business.
    const root = path.resolve(__dirname, '../..');
    const ignored = (rel: string): boolean =>
      spawnSync('git', ['-C', root, 'check-ignore', '-q', '--no-index', rel]).status === 0;
    expect(ignored('deploy/ccrc-mail.token'), 'the mail token is not gitignored').toBe(true);
    const tracked = execFileSync('git', ['ls-files', 'deploy/ccrc-mail.token'],
      { cwd: root, encoding: 'utf8' }).trim();
    expect(tracked, 'a real token must never be committed to this repo').toBe('');
  });
});

describe('install-coordinator-skill: the decision procedure reference (D-8126 A5-3)', () => {
  it('refuses a source that has every reference but decision-procedure.md, touching nothing', () => {
    const partial = mkTmp('ccrc-skillsrc-nodp-');
    fs.cpSync(SRC, partial, { recursive: true });
    fs.rmSync(path.join(partial, 'references', 'decision-procedure.md'));
    expect(() => execFileSync('bash', [INSTALLER, '--homes', path.join(home, '.claude')],
      { env: { ...process.env, HOME: home, CCRC_SKILL_SRC: partial }, stdio: 'pipe' })).toThrow(/decision-procedure\.md/);
    expect(fs.existsSync(skill('.claude', 'SKILL.md'))).toBe(false);
    fs.rmSync(partial, { recursive: true, force: true });
  });

  it('installs decision-procedure.md into every home, byte for byte', () => {
    run();
    const want = fs.readFileSync(path.join(SRC, 'references', 'decision-procedure.md'), 'utf8');
    for (const d of HOMES) expect(fs.readFileSync(skill(d, 'references', 'decision-procedure.md'), 'utf8')).toBe(want);
  });
});
