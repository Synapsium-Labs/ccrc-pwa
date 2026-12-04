// `ccd/ccrc-models-probe` — the catalogue fetcher (§5), its atomic write and
// its stale-on-failure rule (§11).
//
// IT IS KEYED BY PROBE KIND, not by a roster provider (round-2 ruling 10): the
// three arms are `codex`, `openrouter` and `compatible`, which is exactly the
// `probe` field of `~/.ccrc/models/<id>.classes.json`.
//
// ── HOW THE FIXTURE CONTAINS IT ──────────────────────────────────────────
//  1. HOME is a throwaway `mkTmp` directory. The probe writes
//     `$HOME/.ccrc/models/<id>.json` and nothing else; the live `~/.ccrc` on
//     the box this suite runs on holds the operator's real catalogues.
//  2. `ghContainedEnv` plants the poisoned `gh`, and this file plants a
//     poisoned `curl` beside it. The probe must reach the network through
//     NOTHING in these tests, and the cases that could reach it assert the curl
//     log is EMPTY. The D-8743 describe at the end replaces that curl with a
//     recording stand-in in the cases that drive the release lookup's own curl.
//  3. Two seams make (2) possible. `CCRC_MODELS_PROBE_FIXTURE` replaces the
//     FETCH with a `cat` of the named file and touches no other line of the
//     probe; a missing file through it is exactly a failed fetch, which is how
//     the stale path below is driven. `CCRC_MODELS_PROBE_RELEASE_FIXTURE`
//     (D-8743) replaces npm's answer to the Codex arm's release lookup alone;
//     `ghContainedEnv` sets it to a missing file for every case that names
//     none.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { ghContainedEnv } from './ccdWsHelpers.js';
import { parseCatalogue } from '../../shared/models.js';
import { pythonOrSkip } from './ccgptHarness.js';
import { codexAuthDir, probeArgv0, probeRuntime, probeRuntimeCalls, type ProbeRuntime } from './codexLaneFixture.js';
import { AUTH_LIB, driverLines, fakeAuthServer, plantBackendCredential, runAuthDriver } from './codexAuthFixture.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const PROBE = path.join(REPO, 'ccd', 'ccrc-models-probe');
const CODEX_RAW = path.join(here, 'fixtures', 'catalogues', 'codex-raw-2026-09-08.json');
const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();

let home: string;

function env(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const e = ghContainedEnv(home, { ...process.env, HOME: home, ...extra });
  fs.writeFileSync(path.join(home, '.local', 'bin', 'curl'),
    '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$HOME/curl-poison"\n'
    + 'echo "the probe must never reach the network under test" >&2\nexit 97\n', { mode: 0o755 });
  return e;
}

interface Result { code: number; stdout: string; stderr: string }
function run(args: string[], extra: NodeJS.ProcessEnv = {}): Result {
  const r = spawnSync(BASH, [PROBE, ...args], { env: env(extra), encoding: 'utf8' });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

const curlCalls = (): string[] => {
  const p = path.join(home, 'curl-poison');
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [];
};

const catalogueAt = (id: string): unknown =>
  JSON.parse(fs.readFileSync(path.join(home, '.ccrc', 'models', `${id}.json`), 'utf8'));

/** The named function's own text, brace-counted out of the probe — same idiom
 *  `deploy-env-guard.test.ts`'s `extractFn` uses on `deploy.sh`. Run it
 *  standalone (via {@link isLoopback}) instead of through the whole probe:
 *  it takes no fixture, no HOME, no network, just a string. */
function extractFn(name: string): string {
  const src = fs.readFileSync(PROBE, 'utf8').split('\n');
  const start = src.findIndex((l) => l.startsWith(`${name}() {`));
  if (start === -1) throw new Error(`ccrc-models-probe no longer defines ${name}()`);
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    for (const ch of src[i]!) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    if (depth === 0) return src.slice(start, i + 1).join('\n');
  }
  throw new Error(`unbalanced braces reading ${name}() out of ccrc-models-probe`);
}

const isLoopback = (url: string): boolean => {
  const body = extractFn('_models_probe_base_is_loopback');
  const r = spawnSync(BASH, ['-c', `${body}\n_models_probe_base_is_loopback "$1"`, '_', url], { encoding: 'utf8' });
  return r.status === 0;
};

beforeEach(() => { home = mkTmp('ccrc-models-probe-'); });
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

describe('usage', () => {
  it('with no arguments exits 2 and prints the usage line', () => {
    const r = run([]);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/usage: ccrc-models-probe <accountId> <probe>/);
  });

  it('refuses an unknown probe kind at exit 2, naming the three', () => {
    const r = run(['gpt', 'gemini']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/codex, openrouter, compatible/);
  });

  it('refuses `openai` by name — that is the account-connections PROVIDER spelling', () => {
    // Round-2 ruling 10: probes are keyed by `registry.probe`. `openai` is a
    // ProviderId on a branch that is not on main, and accepting it here would
    // let a stale caller write a catalogue this build cannot parse.
    const r = run(['gpt', 'openai']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/the Codex probe kind is spelled "codex"/);
  });

  it('refuses `anthropic` with its own sentence — those classes are the client\'s defaults (§5)', () => {
    const r = run(['claude', 'anthropic']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/anthropic lanes have no catalogue/);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models'))).toBe(false);
  });

  it('refuses an account id that is not an id', () => {
    const r = run(['../escape', 'codex']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/account id/);
  });
});

describe('the Codex arm (§5)', () => {
  it('writes the nine models, hidden flagged, efforts carried', () => {
    const r = run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(curlCalls()).toEqual([]);
    const cat = parseCatalogue(catalogueAt('gpt'));
    expect(cat.probe).toBe('codex');
    expect(cat.stale).toBe(false);
    expect(cat.models.map((m) => m.id)).toEqual([
      'gpt-6-astra', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna',
      'gpt-5.5', 'gpt-5.4-mini', 'gpt-5.3-codex-spark',
      'gpt-reserve', 'codex-auto-review',
    ]);
    expect(cat.models.filter((m) => m.hidden).map((m) => m.id))
      .toEqual(['gpt-reserve', 'codex-auto-review']);
    const astra = cat.models[0]!;
    expect(astra.label).toBe('GPT-6-Astra');
    expect(astra.context).toBe(272000);
    expect(astra.maxContext).toBe(872000);
    expect(astra.efforts).toEqual(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
    // Luna has no `ultra` and Astra does — the asymmetry §4.1 validates
    // `effort` against, so it has to survive the probe.
    expect(cat.models.find((m) => m.id === 'gpt-5.6-luna')!.efforts).not.toContain('ultra');
    // A Codex row carries no prices.
    expect(astra.priceIn).toBeNull();
    expect(astra.priceOut).toBeNull();
  });

  it('stamps fetchedAt with a plausible epoch second, not a millisecond', () => {
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    const cat = parseCatalogue(catalogueAt('gpt'));
    const now = Math.floor(Date.now() / 1000);
    expect(cat.fetchedAt).toBeGreaterThan(now - 120);
    expect(cat.fetchedAt).toBeLessThanOrEqual(now + 1);
  });

  it('stamps fetchedAt from CCRC_MODELS_NOW when it is a time of the file form, and from the clock otherwise (D-8838)', () => {
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW, CCRC_MODELS_NOW: '2026-11-10T22:16:58Z' });
    expect(parseCatalogue(catalogueAt('gpt')).fetchedAt).toBe(Date.parse('2026-11-10T22:16:58Z') / 1000);
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW, CCRC_MODELS_NOW: '2026-11-10 22:16:58' });
    const now = Math.floor(Date.now() / 1000);
    expect(parseCatalogue(catalogueAt('gpt')).fetchedAt, 'another form reads the clock').toBeGreaterThan(now - 120);
  });

  it('writes atomically — no temp file survives, and the mode is 0600', () => {
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    expect(fs.readdirSync(path.join(home, '.ccrc', 'models'))).toEqual(['gpt.json']);
    const mode = fs.statSync(path.join(home, '.ccrc', 'models', 'gpt.json')).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  // the staging-mode minors: `$NORM` used to be CREATED by a plain
  // `> "$NORM"` redirect (the normaliser's python) or `open(dst, "w")`
  // (`_mark_stale`'s rewrite) — at the ambient umask, in `~/.ccrc/models`,
  // which `mkdir -p` leaves 0775 — so the staged file was world-readable for
  // the WHOLE write, not "the width of an fchmod" as the old comment claimed.
  // A live poll of the mid-write mode needs a slow/large fixture and syscall-
  // grade timing this suite does not carry (the sibling minor on the symlink
  // test makes the same call: an end-state/source check here, not a race-
  // window witness). `install -m 600` at CREATION is what closes the window —
  // a later `chmod` cannot, because by the time it runs the file has already
  // existed, readable, for the whole write. This pins the mechanism: reds if
  // the pre-create is removed and the file goes back to being created bare.
  it('stages the catalogue write at 0600 from the moment it exists, not chmod-after', () => {
    const src = fs.readFileSync(PROBE, 'utf8');
    expect(src).toMatch(/install -m 600 \/dev\/null "\$NORM"/);
  });

  it('stages the catalogue write beside its destination, not in a shared temp dir (§4.2)', () => {
    // spec §4.2 is tmp + mv in the SAME directory as the destination: a
    // cross-filesystem `mv` (staging under `$TMPDIR`/`mktemp -d`, then moving
    // into `~/.ccrc/models`) degrades to copy+unlink, which a reader (the
    // fleet poll, ccd, the verbs) can observe mid-write. A temp DIRECTORY is
    // still fine for the RAW fetch's own scratch space — it is only ever
    // read, never renamed into place — so this checks the lines that actually
    // get moved onto the destination, not every temp-file use in the file.
    const src = fs.readFileSync(PROBE, 'utf8');
    expect(src).toContain('"$OUT.tmp.$$"');
    expect(src).toMatch(/mktemp -d/); // the RAW fetch's scratch dir — still fine, see above
    // The probe is a standalone executable and cannot source ccd's platform
    // block, so the rename goes through the local `_probe_mv_notdir` helper,
    // not a bare GNU `mv -fT` — `macos-platform.test.ts`'s GNU-only scan
    // forbids that flag at any call site outside the block.
    const movedLines = src.split('\n').filter((l) => l.includes('_probe_mv_notdir "$NORM" "$OUT"'));
    expect(movedLines.length).toBeGreaterThan(0);
    for (const l of movedLines) expect(l).not.toMatch(/\$TMPD\b/);
    const codeLines = src.split('\n').filter((l) => !/^\s*#/.test(l));
    expect(codeLines.some((l) => /(?<![-_a-zA-Z])mv\s+-[a-zA-Z]*T/.test(l)),
      'a bare mv -T outside a comment means the write stopped routing through _probe_mv_notdir')
      .toBe(false);
  });

  it('--out an existing directory refuses instead of writing inside it', () => {
    // `_probe_mv_notdir`, not a bare `mv -f`: it REFUSES when the destination
    // is a directory rather than moving the staged file inside it, which
    // would "succeed" into the wrong place. Exit 1 — the same family as every
    // other write failure past usage validation (`die`), not exit 2 (usage):
    // the arguments themselves were fine, the destination was not.
    const dir = path.join(home, 'existing-dir');
    fs.mkdirSync(dir);
    const r = run(['gpt', 'codex', '--out', dir], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    expect(r.code).toBe(1);
    expect(fs.readdirSync(dir)).toEqual([]);
    // The explicit `[ ! -L "$2" ] && [ -d "$2" ]` guard is what keeps this
    // refusal clean: measured, `os.rename(2)` on its own already refuses a
    // real directory (`IsADirectoryError`, rc 1 — the same exit code), but it
    // does so by raising, and an unhandled python exception prints its
    // Traceback to stderr. The bash guard short-circuits before python ever
    // runs, so this stays a one-line message, not a leaked stack.
    expect(r.stderr, 'a python Traceback on stderr means the -d guard was skipped, not just that the write happened to be refused')
      .not.toContain('Traceback');
  });

  it('--out a symlink to a directory replaces the link, like GNU mv -fT does', () => {
    // `[ -d "$2" ]` alone follows symlinks, so a naive fix would just exclude
    // a symlink from the refusal above and leave the actual write as a plain
    // `mv -f` — and measured, `mv -f "$1" symlink-to-dir` (no `-T` available
    // to this file) FOLLOWS the link and drops the file INSIDE the target
    // directory, which is the exact wrong-place write the refusal exists for,
    // now silent instead of refused. `_probe_mv_notdir` uses `os.rename(2)`
    // through python3 instead: measured to replace the link entry in one
    // syscall, whatever it points at — the link itself ends up holding the
    // catalogue, and the directory it pointed at stays untouched.
    const target = path.join(home, 'symlink-target-dir');
    fs.mkdirSync(target);
    const link = path.join(home, 'out-link');
    fs.symlinkSync(target, link);
    const r = run(['gpt', 'codex', '--out', link], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    expect(r.code).toBe(0);
    expect(fs.lstatSync(link).isSymbolicLink(), 'the link must be REPLACED, not left pointing at a now-populated directory').toBe(false);
    const cat = parseCatalogue(JSON.parse(fs.readFileSync(link, 'utf8')));
    expect(cat.probe).toBe('codex');
    expect(fs.readdirSync(target), 'the directory the link pointed at must stay untouched').toEqual([]);
    // This is an END-STATE check, not a race-window witness: a live poll of
    // "does $OUT ever name nothing mid-write" needs syscall-grade timing this
    // suite does not carry (the sibling minor on the staging-mode test above
    // makes the same call). Measured: that end state is the SAME whether the
    // move is the real `rename(2)` or a remove-then-rename pair — these
    // assertions cannot tell the two apart, and do not claim to. What they DO
    // red on is a plain `mv -f`, which follows the symlink and drops the file
    // INSIDE the target directory instead of replacing the link.
    expect(fs.readdirSync(home).filter((n) => n.startsWith('out-link')),
      'no .tmp staging file may survive beside the destination, and nothing but the destination itself may be there')
      .toEqual(['out-link']);
  });

  it('--out redirects the write and leaves the default path alone', () => {
    const out = path.join(home, 'elsewhere.json');
    const r = run(['gpt', 'codex', '--out', out], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    expect(r.code).toBe(0);
    expect(fs.existsSync(out)).toBe(true);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models', 'gpt.json'))).toBe(false);
  });

  it('never touches the lane\'s REGISTRY file', () => {
    // The probe writes catalogues. The registry is the operator's, written only
    // by the verbs (§4.1) — a probe that could rewrite it would be a second
    // opinion about what a lane routes to.
    fs.mkdirSync(path.join(home, '.ccrc', 'models'), { recursive: true });
    const regPath = path.join(home, '.ccrc', 'models', 'gpt.classes.json');
    fs.writeFileSync(regPath, '{"kept":true}');
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    expect(fs.readFileSync(regPath, 'utf8')).toBe('{"kept":true}');
  });
});

describe('failure keeps the previous catalogue and marks it stale (§11)', () => {
  it('a failed fetch rewrites the previous file with stale:true and lastError, and NOTHING else changes', () => {
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    // Pin fetchedAt to a sentinel the failure path could never reproduce by
    // coincidence. `Date.now()`-derived timestamps are `int(time.time())` —
    // whole SECONDS — and the two `run()` calls in this test are typically
    // well under a second apart, so comparing "before" and "after" against
    // each other lets a mutant that refreshes fetchedAt slip through most of
    // the time (measured: 18/20 mutant reds in a tight repeat loop, not a
    // reliable single-run signal). A sentinel far from `Date.now()` makes the
    // check deterministic instead of probabilistic.
    const seededPath = path.join(home, '.ccrc', 'models', 'gpt.json');
    const seeded = JSON.parse(fs.readFileSync(seededPath, 'utf8')) as { fetchedAt: number };
    seeded.fetchedAt = 1600000000;
    fs.writeFileSync(seededPath, JSON.stringify(seeded));
    const before = parseCatalogue(catalogueAt('gpt'));
    const r = run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'no-such-file') });
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/keeping the previous catalogue/);
    const after = parseCatalogue(catalogueAt('gpt'));
    expect(after.stale).toBe(true);
    expect(after.lastError).toBeTruthy();
    expect(after.models).toEqual(before.models);
    expect(after.fetchedAt).toBe(1600000000);
  });

  it('a failed probe does not downgrade the catalogue\'s mode', () => {
    // Measured before the fix: 0600 after the successful seed, 0664 after the
    // next failed run — `_mark_stale`'s python rewrite created the staged
    // file with `open(dst, "w")`, which takes the umask, and nothing chmod'd
    // it before the rename. An OpenRouter catalogue carries the lane's price
    // list, so a failure must not loosen its mode.
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    const out = path.join(home, '.ccrc', 'models', 'gpt.json');
    expect(fs.statSync(out).mode & 0o777).toBe(0o600);
    const r = run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'no-such-file') });
    expect(r.code).toBe(1);
    expect(fs.statSync(out).mode & 0o777).toBe(0o600);
  });

  it('a failed fetch with NO previous catalogue writes nothing at all', () => {
    const r = run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'no-such-file') });
    expect(r.code).toBe(1);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models', 'gpt.json'))).toBe(false);
  });

  it('a SUCCESSFUL probe clears the stale flag and the error', () => {
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'nope') });
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'nope') });
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    const cat = parseCatalogue(catalogueAt('gpt'));
    expect(cat.stale).toBe(false);
    expect(cat.lastError).toBeUndefined();
  });

  // C4: `_mark_stale`'s two `|| return 1` guards used to return silently —
  // `_models_refresh_one` (ccd/ccrc) reads this function's first stderr line
  // as the refresh row's `reason`, so a silent guard here became `reason:""`.
  it('an unparseable previous catalogue: the guard names why, not silence', () => {
    const gptJson = path.join(home, '.ccrc', 'models', 'gpt.json');
    fs.mkdirSync(path.dirname(gptJson), { recursive: true });
    fs.writeFileSync(gptJson, 'not json', { mode: 0o600 });
    const r = run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'no-such-file') });
    expect(r.code).toBe(1);
    expect(r.stderr.trim().length, 'the stale-rewrite failure must not be silent').toBeGreaterThan(0);
    expect(r.stderr).toMatch(/^ccrc-models-probe: /m);
    expect(fs.readFileSync(gptJson, 'utf8')).toBe('not json');
  });

  it('a previous catalogue that is valid JSON but not an object: no traceback, a named reason', () => {
    const gptJson = path.join(home, '.ccrc', 'models', 'gpt.json');
    fs.mkdirSync(path.dirname(gptJson), { recursive: true });
    fs.writeFileSync(gptJson, '[1,2,3]', { mode: 0o600 });
    const r = run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'no-such-file') });
    expect(r.code).toBe(1);
    expect(r.stderr).not.toContain('Traceback');
    expect(r.stderr).toMatch(/^ccrc-models-probe: /m);
    // The exact reason, not just "some non-empty line": deleting the
    // `isinstance(cat, dict)` guard lets `cat["stale"] = True` run on the
    // list and raise a TypeError instead, which the outer catch-all turns
    // into a DIFFERENT `$PROG:` line (`could not mark the catalogue stale:
    // TypeError: …`) — so this exact text only survives while the guard is
    // still the thing that catches the case.
    expect(r.stderr).toContain('is valid JSON but not an object');
    expect(fs.readFileSync(gptJson, 'utf8')).toBe('[1,2,3]');
  });

  it('a previous catalogue this process cannot read (chmod 000) reports a permission reason, not the JSON one', () => {
    // whoami must not be root for this: root ignores a mode-000 refusal.
    const gptJson = path.join(home, '.ccrc', 'models', 'gpt.json');
    fs.mkdirSync(path.dirname(gptJson), { recursive: true });
    fs.writeFileSync(gptJson, JSON.stringify({ probe: 'codex', fetchedAt: 1, stale: false, models: [] }),
      { mode: 0o600 });
    fs.chmodSync(gptJson, 0o000);
    try {
      const r = run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'no-such-file') });
      expect(r.code).toBe(1);
      expect(r.stderr).not.toContain('Traceback');
      expect(r.stderr).toMatch(/^ccrc-models-probe: /m);
      expect(r.stderr).toContain('could not be read');
      // The old unconditional message named a JSON-shape problem this
      // catalogue does not have — it parses cleanly once readable.
      expect(r.stderr).not.toContain('is not a JSON object');
      expect(r.stderr).not.toContain('not a parseable JSON object');
    } finally {
      fs.chmodSync(gptJson, 0o600); // afterEach's rmSync needs to see inside it
    }
  });
});

describe('schema drift refuses the WHOLE response (§11)', () => {
  const bad = (name: string, body: unknown): string => {
    const p = path.join(home, name);
    fs.writeFileSync(p, JSON.stringify(body));
    return p;
  };

  it.each([
    ['no models array', { data: [] }],
    ['a model with no slug', { models: [{ display_name: 'x' }] }],
    ['a model that is not an object', { models: ['gpt-5.6-sol'] }],
    ['a body that is not an object', [1, 2, 3]],
  ] as const)('refuses %s, keeping the previous catalogue', (why, body) => {
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    const before = catalogueAt('gpt');
    const r = run(['gpt', 'codex'],
      { CCRC_MODELS_PROBE_FIXTURE: bad(`drift-${why.replace(/\W+/g, '-')}.json`, body) });
    expect(r.code).toBe(1);
    const after = parseCatalogue(catalogueAt('gpt'));
    expect(after.stale).toBe(true);
    expect(after.models).toEqual(parseCatalogue(before).models);
  });

  it('a partial catalogue is never written — one bad model kills the whole file', () => {
    // Eight good rows and one with no slug. Writing the eight would RETIRE the
    // ninth on every surface (§4.3), which is a warning about a model that
    // answers fine.
    const raw = JSON.parse(fs.readFileSync(CODEX_RAW, 'utf8')) as { models: unknown[] };
    raw.models.push({ display_name: 'no slug here' });
    const r = run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: bad('partial.json', raw) });
    expect(r.code).toBe(1);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models', 'gpt.json'))).toBe(false);
  });

  // Fix round 1 (review 4982, F3): the catalogue's load passes the same depth bound as npm's answer, so a deep
  // catalogue is "not JSON" on every platform. Before it, 600 levels parsed on Linux and were refused for their shape,
  // and 100k raised RecursionError there, whose traceback became the recorded reason; the Mac's python parsed both.
  it.each([600, 100_000])('a catalogue nested %i deep is not JSON, the same word on every platform', (depth) => {
    run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW });
    const before = catalogueAt('gpt');
    const deep = path.join(home, `deep-${depth}.json`);
    fs.writeFileSync(deep, `{"models": ${'['.repeat(depth)}${']'.repeat(depth)}}`);
    const r = run(['gpt', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: deep });
    expect(r.code).toBe(1);
    const after = parseCatalogue(catalogueAt('gpt'));
    expect(after.stale).toBe(true);
    expect(after.models).toEqual(parseCatalogue(before).models);
    expect(after.lastError).toBe(
      'the codex response for "gpt" was refused: the provider\'s response is not JSON: nested past 64 levels ');
  });

  it('the depth scan has one owner: one fragment, printed into both programs that parse an answer from outside', () => {
    const src = fs.readFileSync(PROBE, 'utf8');
    expect(src.match(/^def too_deep\(/gm)).toHaveLength(1);
    expect(src.match(/^DEPTH = /gm)).toHaveLength(1);
    const body = (fn: string): string => {
      const at = src.indexOf(`\n${fn}() {\n`);
      expect(at, fn).toBeGreaterThan(0);
      return src.slice(at, src.indexOf('\n}\n', at));
    };
    expect(body('_codex_release_lookup_program')).toContain('\n  _json_depth_program\n');
    expect(body('_normalise')).toContain('{ _json_depth_program; cat <<');
  });
});

// D-8620: the Codex catalogue's request-shape fields. The fixture is SYNTHETIC
// (the real reply's field names and value shapes, no prose): one model with all
// five valid, one with each malformed in its own way, one with none.
const PARITY_RAW = path.join(here, 'fixtures', 'catalogues', 'codex-parity-fields.json');
const EIGHT_KEYS = ['context', 'efforts', 'hidden', 'id', 'label', 'maxContext', 'priceIn', 'priceOut'];
const SHAPE_KEYS = ['useResponsesLite', 'supportVerbosity', 'defaultVerbosity', 'defaultReasoningLevel', 'truncationPolicy'];

describe('the Codex arm keeps the request-shape fields, each optional (D-8620)', () => {
  const rowsOf = (id: string): Record<string, unknown>[] =>
    (catalogueAt(id) as { models: Record<string, unknown>[] }).models;
  const rowOf = (rows: Record<string, unknown>[], id: string): Record<string, unknown> => {
    const row = rows.find((r) => r['id'] === id);
    if (row === undefined) throw new Error(`no row ${id}`);
    return row;
  };
  const writeRaw = (name: string, body: unknown): string => {
    const p = path.join(home, name);
    fs.writeFileSync(p, JSON.stringify(body));
    return p;
  };

  it('the valid model\'s row carries the five keys exactly, and nothing else of the reply', () => {
    const r = run(['lane-a', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: PARITY_RAW });
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(curlCalls()).toEqual([]);
    expect(rowOf(rowsOf('lane-a'), 'gpt-6.1-sol')).toStrictEqual({
      id: 'gpt-6.1-sol', label: 'gpt-6.1-sol', context: 272000, maxContext: 872000,
      efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], hidden: false, priceIn: null, priceOut: null,
      useResponsesLite: true, supportVerbosity: true, defaultVerbosity: 'low', defaultReasoningLevel: 'low',
      truncationPolicy: { mode: 'tokens', limit: 10000 },
    });
  });

  it('the malformed model\'s row omits each bad key and keeps every good one', () => {
    run(['lane-a', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: PARITY_RAW });
    const row = rowOf(rowsOf('lane-a'), 'gpt-5.5');
    // "false" is a string (wrong type), "terse" no verbosity, `lines` no mode and 0 out of range.
    expect(row).not.toHaveProperty('useResponsesLite');
    expect(row).not.toHaveProperty('defaultVerbosity');
    expect(row).not.toHaveProperty('truncationPolicy');
    // A genuine false is a fact, kept, never folded into absence.
    expect(row['supportVerbosity']).toBe(false);
    // `max` is not in this model's own effort list, and is kept anyway: its validity does not depend on it.
    expect(row['efforts']).not.toContain('max');
    expect(row['defaultReasoningLevel']).toBe('max');
    expect(Object.keys(row).sort()).toEqual([...EIGHT_KEYS, 'defaultReasoningLevel', 'supportVerbosity'].sort());
  });

  it('the bare model\'s row is today\'s eight-key row', () => {
    run(['lane-a', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: PARITY_RAW });
    expect(rowOf(rowsOf('lane-a'), 'codex-auto-review')).toStrictEqual({
      id: 'codex-auto-review', label: 'codex-auto-review', context: 272000, maxContext: 872000,
      efforts: ['low', 'medium', 'high', 'xhigh', 'max'], hidden: true, priceIn: null, priceOut: null,
    });
  });

  it('parseCatalogue reads the probe\'s rows back unchanged', () => {
    run(['lane-a', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: PARITY_RAW });
    expect(parseCatalogue(catalogueAt('lane-a')).models).toStrictEqual(rowsOf('lane-a'));
  });

  it('keeps no text block: the reply\'s other fields never reach the catalogue', () => {
    const raw = JSON.parse(fs.readFileSync(PARITY_RAW, 'utf8')) as { models: Record<string, unknown>[] };
    raw.models[0]!['model_messages'] = { instructions_template: 'x' };
    raw.models[0]!['base_instructions'] = 'x';
    run(['lane-a', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: writeRaw('texts.json', raw) });
    const row = rowOf(rowsOf('lane-a'), 'gpt-6.1-sol');
    expect(Object.keys(row).sort()).toEqual([...EIGHT_KEYS, ...SHAPE_KEYS].sort());
  });

  it.each([
    ['openrouter', 'router', [], { data: [{ id: 'z-ai/glm-5.2' }] }],
    ['compatible', 'lane-b', ['--base-url', 'https://api.example.com'], { data: [{ id: 'glm-5.2' }] }],
  ] as const)('the %s arm never carries the keys, even when its raw reply has them', (_kind, id, extra, body) => {
    const shaped = {
      ...body.data[0],
      use_responses_lite: true, support_verbosity: true, default_verbosity: 'low',
      default_reasoning_level: 'low', truncation_policy: { mode: 'tokens', limit: 10000 },
      useResponsesLite: true, supportVerbosity: true, defaultVerbosity: 'low',
      defaultReasoningLevel: 'low', truncationPolicy: { mode: 'tokens', limit: 10000 },
    };
    const r = run([id, _kind, ...extra], { CCRC_MODELS_PROBE_FIXTURE: writeRaw(`${_kind}.json`, { data: [shaped] }) });
    expect(r.code).toBe(0);
    const [row] = rowsOf(id);
    expect(Object.keys(row!).sort()).toEqual(EIGHT_KEYS);
  });

  // The probe is Python and parseCatalogue is JavaScript, so each spells the bounds in its own language. This
  // case is what makes the two one rule: every candidate goes through both, and they must agree on each.
  it('the probe and parseCatalogue agree on every candidate value, valid or not', () => {
    const CANDIDATES: [string, string, unknown[]][] = [
      ['use_responses_lite', 'useResponsesLite', [true, false, 'true', 1, 0, null, {}]],
      ['support_verbosity', 'supportVerbosity', [true, false, 'false', 1, null]],
      ['default_verbosity', 'defaultVerbosity', ['low', 'medium', 'high', 'LOW', 'terse', '', 1, true, null]],
      ['default_reasoning_level', 'defaultReasoningLevel', ['low', 'max', 'ultra', 'none', '', 7, true, null, ['low']]],
      ['truncation_policy', 'truncationPolicy', [
        { mode: 'tokens', limit: 10000 }, { mode: 'bytes', limit: 10000 },
        { mode: 'tokens', limit: 1 }, { mode: 'tokens', limit: 10_000_000 },
        { mode: 'tokens', limit: 0 }, { mode: 'tokens', limit: -1 }, { mode: 'tokens', limit: 10_000_001 },
        { mode: 'tokens', limit: 10000.5 }, { mode: 'tokens', limit: '10000' }, { mode: 'tokens', limit: true },
        { mode: 'tokens' }, { limit: 10000 }, { mode: 'lines', limit: 10000 }, { mode: 'Tokens', limit: 10000 },
        { mode: 'tokens', limit: 10000, extra: 'x' }, 'tokens', null, [],
      ]],
    ];
    const models: Record<string, unknown>[] = [];
    const expected: [string, string, unknown][] = [];
    for (const [raw, key, values] of CANDIDATES) {
      values.forEach((v, i) => {
        const id = `gpt-${raw.replace(/_/g, '-')}-${i}`;
        models.push({ slug: id, [raw]: v });
        expected.push([id, key, v]);
      });
    }
    const r = run(['lane-a', 'codex'], { CCRC_MODELS_PROBE_FIXTURE: writeRaw('candidates.json', { models }) });
    expect(r.code).toBe(0);
    const rows = rowsOf('lane-a');
    let kept = 0;
    for (const [id, key, v] of expected) {
      const js = parseCatalogue({ probe: 'codex', fetchedAt: 1, models: [{ id, [key]: v }] }).models[0] as
        unknown as Record<string, unknown>;
      const py = rowOf(rows, id);
      expect(py[key], `${key} = ${JSON.stringify(v)}`).toStrictEqual(js[key]);
      expect(key in py, `${key} = ${JSON.stringify(v)} present`).toBe(key in js);
      if (key in py) kept++;
    }
    // CONTROL: the table has both kinds: 2 + 2 + 3 + 4 + 5 kept, the rest refused.
    expect(kept).toBe(16);
    expect(expected.length - kept).toBeGreaterThan(30);
  });
});

describe('the test seam is a seam and not a second code path', () => {
  it('CCRC_MODELS_PROBE_FIXTURE is read in exactly one place', () => {
    // A seam that appeared in two branches would be a second implementation of
    // "fetch", and the network arm would stop being the thing under test.
    const src = fs.readFileSync(PROBE, 'utf8');
    const code = src.split('\n').filter((l) => !l.trim().startsWith('#'));
    expect(code.filter((l) => l.includes('CCRC_MODELS_PROBE_FIXTURE'))).toHaveLength(1);
  });

  // C13: `curl -H "Authorization: Bearer $tok"` lands the key on
  // /proc/<pid>/cmdline, world-readable for the whole request window —
  // measured directly against this exact shape before the fix.
  // `ccd/ccd-account-health:211-213` already solved this for the identical
  // credential with `-K -` on stdin; both arms here that send the header
  // (openrouter --endpoints, compatible) must follow the same shape. A live
  // curl-argv assertion cannot drive this file (every case here runs through
  // `CCRC_MODELS_PROBE_FIXTURE`, which bypasses the fetch entirely, per this
  // describe's own header) — `server/test/ccrc-models.test.ts` measures the
  // live argv/stdin split through the real fetch arms; this is the static
  // pin on the source shape.
  it('never puts the bearer token on curl\'s argv — the header goes in via -K - on stdin (C13)', () => {
    const src = fs.readFileSync(PROBE, 'utf8');
    const code = src.split('\n').filter((l) => !l.trim().startsWith('#'));
    expect(code.filter((l) => /-H\s+"?Authorization/.test(l))).toEqual([]);
    expect(code.filter((l) => l.includes('curl') && l.includes('-K -')).length).toBeGreaterThanOrEqual(2);
  });

  it('the probe is executable and has a bash shebang', () => {
    expect(fs.statSync(PROBE).mode & 0o111).toBeGreaterThan(0);
    expect(fs.readFileSync(PROBE, 'utf8').split('\n')[0]).toBe('#!/usr/bin/env bash');
  });
});

const OPENROUTER_RAW = path.join(here, 'fixtures', 'catalogues', 'openrouter-raw-page.json');
const COMPATIBLE_RAW = path.join(here, 'fixtures', 'catalogues', 'compatible-raw.json');
const ENDPOINTS_RAW = path.join(here, 'fixtures', 'catalogues', 'openrouter-endpoints-raw.json');

describe('the OpenRouter arm (§5)', () => {
  it('carries ids, labels, context and PRICES, and flags nothing hidden', () => {
    const r = run(['router', 'openrouter'], { CCRC_MODELS_PROBE_FIXTURE: OPENROUTER_RAW });
    expect(r.code).toBe(0);
    expect(curlCalls()).toEqual([]);
    const cat = parseCatalogue(catalogueAt('router'));
    expect(cat.probe).toBe('openrouter');
    expect(cat.models.map((m) => m.id))
      .toEqual(['anthropic/claude-opus-4.5', 'z-ai/glm-5.2', 'qwen/qwen3.5-9b']);
    const opus = cat.models[0]!;
    expect(opus.label).toBe('Anthropic: Claude Opus 4.5');
    expect(opus.context).toBe(200000);
    expect(opus.maxContext).toBe(64000);
    expect(opus.priceIn).toBeCloseTo(0.000005, 12);
    expect(opus.priceOut).toBeCloseTo(0.000025, 12);
    // OpenRouter advertises no reasoning levels — an EMPTY list, which
    // `effortFile` reads as "unknown", never as "none offered".
    expect(opus.efforts).toEqual([]);
    expect(cat.models.every((m) => !m.hidden)).toBe(true);
  });

  it('a null max_completion_tokens is null, not zero', () => {
    run(['router', 'openrouter'], { CCRC_MODELS_PROBE_FIXTURE: OPENROUTER_RAW });
    const cat = parseCatalogue(catalogueAt('router'));
    expect(cat.models.find((m) => m.id === 'qwen/qwen3.5-9b')!.maxContext).toBeNull();
  });

  it('a zero price is ZERO, not null — a free model is a fact, not a gap', () => {
    run(['router', 'openrouter'], { CCRC_MODELS_PROBE_FIXTURE: OPENROUTER_RAW });
    const cat = parseCatalogue(catalogueAt('router'));
    expect(cat.models.find((m) => m.id === 'qwen/qwen3.5-9b')!.priceIn).toBe(0);
  });

  it('refuses a body with no data array', () => {
    const p = path.join(home, 'no-data.json');
    fs.writeFileSync(p, JSON.stringify({ models: [] }));
    expect(run(['router', 'openrouter'], { CCRC_MODELS_PROBE_FIXTURE: p }).code).toBe(1);
  });
});

describe('the compatible arm (§5)', () => {
  it('needs a base URL', () => {
    const r = run(['lane', 'compatible']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/--base-url/);
  });

  it('carries the ids and nothing else — a bare /v1/models says nothing more', () => {
    const r = run(['lane', 'compatible', '--base-url', 'https://api.cortecs.ai'],
      { CCRC_MODELS_PROBE_FIXTURE: COMPATIBLE_RAW });
    expect(r.code).toBe(0);
    const cat = parseCatalogue(catalogueAt('lane'));
    expect(cat.probe).toBe('compatible');
    expect(cat.models).toEqual([
      { id: 'glm-5.2', label: 'glm-5.2', context: null, maxContext: null, efforts: [], hidden: false, priceIn: null, priceOut: null },
      { id: 'qwen3.5-9b', label: 'qwen3.5-9b', context: null, maxContext: null, efforts: [], hidden: false, priceIn: null, priceOut: null },
    ]);
  });

  it('a 404 leaves "never probed" — no file, exit 1 (§5)', () => {
    const r = run(['lane', 'compatible', '--base-url', 'https://api.cortecs.ai'],
      { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'nope') });
    expect(r.code).toBe(1);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models', 'lane.json'))).toBe(false);
  });
});

// Round 3 re-review, M6: this block was titled as if the bash helper below
// accepted "the same set parseRegistry's host check accepts" — false.
// `parseRegistry` compares `new URL(baseUrl).hostname` against
// `LOOPBACK_HOSTS` (shared/models.mjs:65,266), and Node's `URL` canonicalises
// alternate IPv4 forms and case before handing back `.hostname`; this helper
// is a raw shell text compare against exactly `127.0.0.1`, `localhost` and
// `[::1]` and does none of that — it is a STRICT SUBSET, not the same set.
describe('_models_probe_base_is_loopback — a strict SUBSET of parseRegistry\'s host check', () => {
  it('a real loopback host with an explicit port is loopback', () => {
    expect(isLoopback('http://127.0.0.1:8080/v1/models')).toBe(true);
    expect(isLoopback('http://localhost/v1/models')).toBe(true);
    expect(isLoopback('http://[::1]:8080/v1/models')).toBe(true);
  });

  it('userinfo ahead of a loopback-shaped port is NOT loopback — the host is what follows the @', () => {
    // `new URL('http://127.0.0.1:8080@evil.com/').hostname` is 'evil.com': the
    // port strip below takes the FIRST `:` it finds, which — with userinfo
    // still attached — is the one INSIDE `127.0.0.1:8080`, not a real
    // host:port separator, so `evil.com` was dropped and `127.0.0.1` read as
    // the host. Stripping userinfo first makes this ONE case match
    // `parseRegistry`'s `new URL(...).hostname` too — both call `evil.com`
    // not loopback — though the two checks are not the same set in general
    // (below).
    expect(isLoopback('http://127.0.0.1:8080@evil.com/')).toBe(false);
    expect(isLoopback('http://user:pass@evil.com/')).toBe(false);
  });

  // Measured: all four forms below parse to a loopback `.hostname` under
  // Node (`new URL(...).hostname` is `127.0.0.1` for the first three,
  // `localhost` for the last, once Node lowercases it and folds the
  // alternate IPv4 forms) — so `parseRegistry` treats every one of them as
  // loopback — but this shell helper's raw text compare calls all four NOT
  // loopback. The divergence fails SAFE: a URL this helper misses simply
  // keeps `--proto '=https'`, so http:// stays refused rather than let
  // through, never the other way around. Documented here as a known subset,
  // not fixed by canonicalising the helper — bash has no `new URL()`, and a
  // from-scratch canonicaliser is its own attack surface for a check whose
  // only job is loosening one protocol flag.
  it('four parseRegistry-loopback forms this helper does NOT recognise (documented subset, fails safe)', () => {
    expect(isLoopback('http://127.1/v1/models')).toBe(false);
    expect(isLoopback('http://2130706433/v1/models')).toBe(false);
    expect(isLoopback('http://0177.0.0.1/v1/models')).toBe(false);
    expect(isLoopback('http://LOCALHOST/v1/models')).toBe(false);
  });
});

describe('--endpoints: the ownership-whitelist question (§5, §8)', () => {
  it('writes the RAW endpoints body to --out and no catalogue at all', () => {
    const out = path.join(home, 'endpoints.json');
    const r = run(['router', 'openrouter', '--endpoints', 'z-ai/glm-5.2', '--out', out],
      { CCRC_MODELS_PROBE_FIXTURE: ENDPOINTS_RAW, ANTHROPIC_AUTH_TOKEN: 'lane-token' });
    expect(r.code).toBe(0);
    const body = JSON.parse(fs.readFileSync(out, 'utf8')) as { data: { endpoints: unknown[] } };
    expect(body.data.endpoints).toHaveLength(2);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models', 'router.json'))).toBe(false);
  });

  it('requires --out — the body is an ANSWER to one question, not a lane\'s catalogue', () => {
    const r = run(['router', 'openrouter', '--endpoints', 'z-ai/glm-5.2'],
      { CCRC_MODELS_PROBE_FIXTURE: ENDPOINTS_RAW, ANTHROPIC_AUTH_TOKEN: 'lane-token' });
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/--endpoints needs --out/);
  });

  it('is refused on any probe kind but openrouter', () => {
    const r = run(['gpt', 'codex', '--endpoints', 'gpt-5.6-sol', '--out', path.join(home, 'e.json')]);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/--endpoints is an OpenRouter question/);
  });

  it('a failed fetch under --endpoints never marks any catalogue stale', () => {
    run(['router', 'openrouter'], { CCRC_MODELS_PROBE_FIXTURE: OPENROUTER_RAW });
    const before = fs.readFileSync(path.join(home, '.ccrc', 'models', 'router.json'), 'utf8');
    const r = run(['router', 'openrouter', '--endpoints', 'z-ai/glm-5.2', '--out', path.join(home, 'e.json')],
      { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'nope') });
    expect(r.code).toBe(1);
    expect(fs.readFileSync(path.join(home, '.ccrc', 'models', 'router.json'), 'utf8')).toBe(before);
  });

  it('a failed fetch under --endpoints never rewrites a PRE-EXISTING --out file either (fix round 1, finding 1)', () => {
    // The previous test proves `router.json` is untouched, but that is true
    // even without the short-circuit, because `--out` for `--endpoints` is
    // never `router.json` (it is mandatory and always names a different
    // path). The guard's real job is protecting whatever already sits AT
    // `--out` — a previous, valid endpoints answer — from `_mark_stale`
    // finding it, treating it as a catalogue, and rewriting it with
    // `stale`/`lastError` keys.
    const out = path.join(home, 'e.json');
    const previousAnswer = JSON.stringify({ data: { endpoints: [] } });
    fs.writeFileSync(out, previousAnswer);
    const r = run(['router', 'openrouter', '--endpoints', 'z-ai/glm-5.2', '--out', out],
      { CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'nope') });
    expect(r.code).toBe(1);
    expect(fs.readFileSync(out, 'utf8')).toBe(previousAnswer);
  });

  it('--out an existing directory refuses instead of writing inside it (fix round 1, finding 2)', () => {
    // Mirrors the Codex catalogue arm's own directory-refusal test:
    // `_probe_mv_notdir` on the final rename must REFUSE when --out names an
    // existing directory, not "succeed" by dropping the answer inside it
    // under $RAW's basename.
    const dir = path.join(home, 'endpoints-existing-dir');
    fs.mkdirSync(dir);
    const r = run(['router', 'openrouter', '--endpoints', 'z-ai/glm-5.2', '--out', dir],
      { CCRC_MODELS_PROBE_FIXTURE: ENDPOINTS_RAW, ANTHROPIC_AUTH_TOKEN: 'lane-token' });
    expect(r.code).toBe(1);
    expect(fs.readdirSync(dir)).toEqual([]);
    // Same guard, same helper — see the Codex catalogue arm's own version of
    // this assertion for what a skipped `-d` guard would leak here instead.
    expect(r.stderr).not.toContain('Traceback');
  });

  it('the endpoints call needs the lane\'s key — the LIST stays credential-free (fix round 1, finding 3)', () => {
    // NO fixture here, deliberately: the fixture seam short-circuits `_fetch`
    // before the credential check ever runs (it answers for the whole
    // function, real network or not), so routing this case through the seam
    // would make it pass trivially without ever exercising the check. Leaving
    // the seam unset drives the refusal off the real openrouter arm's own
    // token gate, which sits before its `curl` call — so the poisoned curl in
    // this suite must still see nothing, proving the token is never sent.
    //
    // `ANTHROPIC_AUTH_TOKEN: ''` is required, not optional: `env()` spreads
    // `process.env` before `extra`, so an ambient token in the vitest
    // process's own environment would otherwise leak through and satisfy the
    // probe's `[ -n … ]` check, making this refusal test pass or fail on the
    // operator's shell rather than on the code (fix round 2 — reviewer
    // reproduced with `ANTHROPIC_AUTH_TOKEN=sk-ambient-leak-test`). An empty
    // string overrides the spread and still fails `[ -n … ]`.
    const r = run(['router', 'openrouter', '--endpoints', 'z-ai/glm-5.2', '--out', path.join(home, 'e.json')],
      { ANTHROPIC_AUTH_TOKEN: '' });
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/the endpoints question needs the lane's key: set ANTHROPIC_AUTH_TOKEN/);
    expect(fs.existsSync(path.join(home, 'e.json'))).toBe(false);
    expect(curlCalls()).toEqual([]);
  });
});

// ── Plan 3a Task 1, codex-bridge Stage 1 Task 7: a codex lane's Codex arm reads only what its caller hands it
// `ccrc`'s `_models_run_probe` exports CHATGPT_TOKEN_DIR (the row's own
// exec.authDir), CCRC_CODEX_PYTHON (the interpreter `ccgpt-runtime python`
// resolved) and CCRC_MODELS_AUTH_LIB (the placed auth library) for an
// exec.kind "codex" row, and no directory or interpreter for any other row.
// These cases hand the probe those values directly, so what they pin is the
// PROBE's own contract:
//   - no default for any input;
//   - three refusals before any interpreter runs;
//   - the interpreter run isolated and scrubbed;
//   - a credential READ through the auth library, never refreshed and never
//     signed in: each reading has its own refusal word (codex-bridge Stage 1,
//     Task 7), and no reading sends a token request;
//   - and every caller now takes the codex-lane arm (Plan 4): the last cases.
// CONTAINMENT FIRST: every case plants a poisoned `litellm` and a poisoned
// `python` beside it on the fixture PATH. An old or mutated probe that goes
// looking for a PATH LiteLLM runs a recorder, never the runner's own LiteLLM.
// The fixture runtime wrapper denies every socket and records every
// `urlopen`, so "no request" is read off its record: a `fakeAuthServer` could
// see nothing there either way.
describe.skipIf(pythonOrSkip() === null)('the Codex arm: a codex lane gets no default token directory, its own runtime, and a credential it only reads (Plan 3a Task 1; codex-bridge Stage 1 Task 7)', () => {
  let pr: ProbeRuntime;
  let py: string;
  let lib: string;
  const authDir = (): string => path.join(home, codexAuthDir('codex-a'));
  // auth.json is compared by lstat (size, mtime, inode) before and after, and
  // its bytes are never read by a test.
  const authStat = (): { size: number; mtimeMs: number; ino: number } => {
    const s = fs.lstatSync(path.join(authDir(), 'auth.json'));
    return { size: s.size, mtimeMs: s.mtimeMs, ino: s.ino };
  };
  // What the authDir holds: a reader adds nothing to it (no lock, no status, no checkpoint).
  const authDirFiles = (): string[] => (fs.existsSync(authDir()) ? fs.readdirSync(authDir()).sort() : []);
  const poisonRan = (): boolean => fs.existsSync(path.join(home, 'python-poison'));
  // A signed-in lane: the library's backend format, fresh, with its own account id.
  const signIn = (o: Parameters<typeof plantBackendCredential>[1] = {}): ReturnType<typeof plantBackendCredential> =>
    plantBackendCredential(authDir(), { accountId: 'acct-codex-a', ...o });
  // The tier's refresher meets a refusal: the library's own `ensure_fresh`, run by the driver against a fake token
  // endpoint, writes the status file a reader then reads (needs-signin for invalid_grant, config-error for
  // invalid_client). Nothing here writes a status by hand. By default the credential is planted expiring; `o` can
  // plant it fresh and have the driver refresh it early (`withinS`), and `o.consts` are set on the driver's copy of
  // the library only, so a status recorded under another `CLIENT_ID` carries another `configHash` than the probe's
  // library computes.
  const recordRefusal = async (
    error: string, word: string, o: { expiresIn?: number; withinS?: number; consts?: Record<string, unknown> } = {},
  ): Promise<void> => {
    signIn({ expiresIn: o.expiresIn ?? 30 });
    const srv = await fakeAuthServer({ token: [{ status: 400, body: { error } }] });
    try {
      const op = { op: 'ensure_fresh', lane: 'codex-a', ...(o.withinS === undefined ? {} : { withinS: o.withinS }) };
      const r = await runAuthDriver(home, { authDir: authDir(), ops: [op], ...(o.consts ? { consts: o.consts } : {}) },
        { CCRC_CODEX_AUTH_BASE: srv.base });
      expect(driverLines(r.stdout)[0]?.['error'], r.stderr).toBe(word);
      expect(srv.requests).toHaveLength(1);
    } finally {
      await srv.close();
    }
  };

  beforeEach(() => {
    const bin = path.join(home, '.local', 'bin');
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'litellm'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'python'),
      '#!/bin/sh\nprintf \'%s %s|%s\\n\' "$0" "$*" "${CHATGPT_TOKEN_DIR:-}" >> "$HOME/python-poison"\nexit 1\n', { mode: 0o755 });
    // The library where `ccrc` places it, beside the shim; `_models_probe_codex_env` names it.
    lib = path.join(bin, 'ccgpt-auth.py');
    fs.copyFileSync(AUTH_LIB, lib);
    pr = probeRuntime(home, CODEX_RAW);
    py = path.join(home, 'probe-runtime-python');
    fs.writeFileSync(py, pr.python, { mode: 0o755 });
    fs.mkdirSync(authDir(), { recursive: true });
    // An empty object: the library reads it `absent`, so a case signs the lane in when it needs a credential.
    fs.writeFileSync(path.join(authDir(), 'auth.json'), '{}');
  });

  const codex = (extra: NodeJS.ProcessEnv = {}): Result =>
    run(['codex-a', 'codex'], { CHATGPT_TOKEN_DIR: authDir(), CCRC_CODEX_PYTHON: py, CCRC_MODELS_AUTH_LIB: lib, ...extra });

  it('handed no CHATGPT_TOKEN_DIR it refuses no-token-dir — there is no default directory — and no interpreter runs', () => {
    const r = codex({ CHATGPT_TOKEN_DIR: '' });
    expect(r.code).toBe(1);
    // A boolean, not `toMatch`: the pre-Plan-3a probe answers from its old default
    // directory, a real lane's path, so a failing `toMatch` would print it.
    expect(/no-token-dir: run it through 'ccrc models refresh codex-a' — this codex-lane fetch/.test(r.stderr),
      'the no-token-dir refusal').toBe(true);
    expect(probeArgv0(pr.rec), 'an interpreter ran with no token directory').toEqual([]);
    expect(poisonRan()).toBe(false);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models', 'codex-a.json'))).toBe(false);
    expect(curlCalls()).toEqual([]);
  });

  it('handed no interpreter it refuses runtime-absent, naming ccrc install — and never falls back to the python beside a litellm on PATH', () => {
    for (const handed of ['', path.join(home, 'no-such-python')]) {
      const r = codex({ CCRC_CODEX_PYTHON: handed });
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(/runtime-absent: run ccrc install \(it builds the Codex runtime\), then ccrc models refresh codex-a/);
    }
    expect(poisonRan(), 'the PATH litellm\'s python ran').toBe(false);
    expect(probeArgv0(pr.rec)).toEqual([]);
  });

  it('no CCRC_MODELS_AUTH_LIB: auth-library-absent, naming ccrc update, before any interpreter runs', () => {
    signIn();
    // Unset, a path that does not exist, and a directory: none is a regular readable file.
    for (const handed of ['', path.join(home, 'no-such-library.py'), path.join(home, '.local')]) {
      const r = codex({ CCRC_MODELS_AUTH_LIB: handed });
      expect(r.code, handed).toBe(1);
      expect(r.stderr).toMatch(/auth-library-absent: run ccrc update — /);
    }
    expect(probeArgv0(pr.rec), 'an interpreter ran with no auth library').toEqual([]);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models', 'codex-a.json'))).toBe(false);
  });

  // A library that is there but cannot serve. Mode 000: the bash half's readable test refuses before any interpreter
  // runs. One that raises on import, and one that defines `read` only: the program's own load refuses, FIRST on
  // stderr, naming the exception's class and never its arguments, with no traceback and no request.
  it('a library that cannot be read, does not import, or lacks a reader: auth-library-absent, naming only the class', () => {
    signIn();
    const bad = path.join(home, 'bad-lib');
    fs.mkdirSync(bad, { recursive: true });
    const unreadable = path.join(bad, 'mode-000.py');
    fs.copyFileSync(AUTH_LIB, unreadable);
    fs.chmodSync(unreadable, 0o000);
    const r0 = codex({ CCRC_MODELS_AUTH_LIB: unreadable });
    expect(r0.code).toBe(1);
    expect(r0.stderr).toMatch(/auth-library-absent: run ccrc update — this fetch was handed no readable auth library/);
    expect(probeArgv0(pr.rec), 'an interpreter ran with an unreadable library').toEqual([]);
    const shapes = {
      'raises-on-import': { src: 'raise RuntimeError("arg-text-the-refusal-never-prints")\n', cls: 'RuntimeError' },
      'read-only': {
        src: 'class _R:\n    credential = "present"\n    detail = ""\n    access_token = "x"\n'
          + '    account_id = None\n    expires_at = None\n\n\ndef read(auth_dir):\n    return _R()\n',
        cls: 'AttributeError',
      },
    } as const;
    for (const [shape, { src, cls }] of Object.entries(shapes)) {
      const file = path.join(bad, `${shape}.py`);
      fs.writeFileSync(file, src);
      const r = codex({ CCRC_MODELS_AUTH_LIB: file });
      expect(r.code, shape).toBe(1);
      expect(r.stderr.startsWith('ccrc-models-probe: the codex catalogue fetch for "codex-a" failed: '
        + 'ccrc-models-probe: auth-library-absent: run ccrc update — '), `${shape}: ${r.stderr}`).toBe(true);
      expect(r.stderr.includes(`(${cls})`), `${shape}: the class is named`).toBe(true);
      expect(r.stderr.includes('arg-text-the-refusal-never-prints'), `${shape}: the exception's argument printed`).toBe(false);
      expect(r.stderr.includes('Traceback'), `${shape}: a traceback`).toBe(false);
    }
    const calls = probeRuntimeCalls(pr.rec);
    expect(calls, 'the program loads the two libraries itself').toHaveLength(2);
    expect(calls.flatMap((c) => c.requests), 'a request was made').toEqual([]);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models', 'codex-a.json'))).toBe(false);
  });

  it('with no credential in the handed directory it refuses not-logged-in, naming ccrc codex login: the library answers, no request is made and nothing is written', () => {
    // `{}` (beforeEach) and no file at all both read `absent`.
    for (const shape of ['empty-object', 'no-file'] as const) {
      if (shape === 'no-file') fs.rmSync(path.join(authDir(), 'auth.json'));
      const before = authDirFiles();
      const r = codex();
      expect(r.code, shape).toBe(1);
      expect(r.stderr).toMatch(/not-logged-in: run ccrc codex login codex-a — /);
      expect(authDirFiles(), `${shape}: the reader wrote into the authDir`).toEqual(before);
    }
    const calls = probeRuntimeCalls(pr.rec);
    expect(calls, 'the library answers inside the interpreter').toHaveLength(2);
    expect(calls.flatMap((c) => c.requests), 'a request was made').toEqual([]);
  });

  it('runs the handed interpreter as `-I -`, every ambient CHATGPT_/LITELLM_/OPENAI_ variable gone, the cost map local, reading the handed directory', () => {
    signIn();
    const r = codex({
      CHATGPT_AUTH_FILE: path.join(home, 'ambient', 'elsewhere.json'),
      OPENAI_API_KEY: 'ambient-not-a-secret',
      LITELLM_LOG: 'DEBUG',
    });
    expect(r.code, r.stderr).toBe(0);
    expect(probeArgv0(pr.rec)).toEqual([py]);
    const calls = probeRuntimeCalls(pr.rec);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.env).toEqual({
      CHATGPT_TOKEN_DIR: authDir(),
      LITELLM_LOCAL_MODEL_COST_MAP: 'True',
    });
    expect((catalogueAt('codex-a') as { models: unknown[] }).models).toHaveLength(9);
    expect(poisonRan()).toBe(false);
    expect(curlCalls()).toEqual([]);
  });

  it('sends ChatGPT-Account-Id from the library\'s reading, and only the library opens auth.json', () => {
    const planted = signIn();
    expect(codex().code).toBe(0);
    const [call] = probeRuntimeCalls(pr.rec);
    expect(call!.requests).toHaveLength(1);
    expect(call!.requests[0]!.url).toMatch(/^https:\/\/chatgpt\.com\/backend-api\/codex\/models\?client_version=/);
    // Booleans: a failing `toBe` would print the planted (synthetic) token.
    expect(call!.requests[0]!.headers['authorization'] === `Bearer ${planted.access}`, 'the bearer is the credential\'s').toBe(true);
    expect(call!.requests[0]!.headers['chatgpt-account-id']).toBe('acct-codex-a');
    // The wrapper records, for every open of a file named auth.json, the file of the frame that called open().
    expect(call!.authOpens.length, 'nothing opened auth.json').toBeGreaterThan(0);
    expect(call!.authOpens.filter((f) => !f.endsWith('ccgpt-auth.py')), 'a caller other than the library opened auth.json')
      .toEqual([]);
  });

  it('a credential that carries no account id sends no ChatGPT-Account-Id at all', () => {
    signIn({ accountId: null, claimAccountId: null });
    expect(codex().code).toBe(0);
    expect(probeRuntimeCalls(pr.rec)[0]!.requests[0]!.headers).not.toHaveProperty('chatgpt-account-id');
  });

  it('a dead credential is login-required AT ONCE: no request is made, and the credential is never written', () => {
    // The marker an abandoned device sign-in leaves: backend family, no tokens. The library reads it `incomplete`.
    fs.writeFileSync(path.join(authDir(), 'auth.json'), JSON.stringify({ device_code_requested_at: 1 }));
    const before = authStat();
    const files = authDirFiles();
    const r = codex();
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/login-required: run ccrc codex login codex-a — /);
    expect(probeRuntimeCalls(pr.rec)[0]!.requests, 'a request was made').toEqual([]);
    expect(authStat(), 'auth.json was written').toEqual(before);
    expect(authDirFiles()).toEqual(files);
  });

  it('a needs-signin the tier recorded for this credential is login-required, FIRST on stderr and never token-expired: no request, the credential unchanged', async () => {
    await recordRefusal('invalid_grant', 'needs-signin');
    const before = authStat();
    const r = codex();
    expect(r.code).toBe(1);
    expect(r.stderr.startsWith('ccrc-models-probe: the codex catalogue fetch for "codex-a" failed: '
      + 'ccrc-models-probe: login-required: run ccrc codex login codex-a — '), r.stderr).toBe(true);
    expect(r.stderr.includes('token-expired'), 'the expiry answered ahead of the needs-signin').toBe(false);
    expect(probeRuntimeCalls(pr.rec)[0]!.requests).toEqual([]);
    expect(authStat()).toEqual(before);
  });

  it('another family\'s file is credential-unusable, naming ccrc doctor, and is never written', () => {
    // The Codex CLI's own shape: a `tokens` object. The library reads it `foreign-family`.
    fs.writeFileSync(path.join(authDir(), 'auth.json'), JSON.stringify({ tokens: {} }));
    const before = authStat();
    const r = codex();
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/credential-unusable: run ccrc doctor — /);
    expect(probeRuntimeCalls(pr.rec)[0]!.requests).toEqual([]);
    expect(authStat()).toEqual(before);
  });

  it('a config-error the tier recorded is credential-unusable, naming ccrc update, then ccrc codex login', async () => {
    await recordRefusal('invalid_client', 'config-error');
    const r = codex();
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/credential-unusable: run ccrc update, then ccrc codex login codex-a — /);
    expect(probeRuntimeCalls(pr.rec)[0]!.requests).toEqual([]);
  });

  // The library's own `_bars` rule, which the probe asks through `bars` (D-6692): a config-error measured under
  // another OAuth configuration is stale (a `ccrc update` that fixed the client cures it), so it bars nothing.
  it('a config-error recorded under another OAuth configuration bars nothing: the catalogue request is sent', async () => {
    // A fresh credential, refreshed early by a library whose CLIENT_ID is another one.
    await recordRefusal('invalid_client', 'config-error',
      { expiresIn: 3600, withinS: 7200, consts: { CLIENT_ID: 'app_fixture_older_client' } });
    const r = codex();
    expect(r.code, r.stderr).toBe(0);
    expect(r.stderr.includes('credential-unusable'), 'a stale config-error barred the probe').toBe(false);
    expect(probeRuntimeCalls(pr.rec)[0]!.requests).toHaveLength(1);
    expect((catalogueAt('codex-a') as { models: unknown[] }).models).toHaveLength(9);
  });

  // Review Focus 1: a torn or unparseable credential is never answered with a sign-in.
  it('an unparseable credential is credential-unusable, naming ccrc doctor, never login-required, and is never written', () => {
    // Torn JSON: the library re-reads it, then reads it `unreadable`.
    fs.writeFileSync(path.join(authDir(), 'auth.json'), '{"access_token":');
    const before = authStat();
    const files = authDirFiles();
    const r = codex();
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/credential-unusable: run ccrc doctor — /);
    expect(r.stderr.includes('login-required'), 'a torn credential was answered with a sign-in').toBe(false);
    expect(probeRuntimeCalls(pr.rec)[0]!.requests).toEqual([]);
    expect(authStat(), 'auth.json was written').toEqual(before);
    expect(authDirFiles()).toEqual(files);
  });

  // Review Focus 3: an idle lane whose access token expired. In litellm mode only the tier refreshes, on its next
  // request; a reader that refreshed would spend the single-use refresh token outside the tier's lock.
  it('an expired token is never refreshed by a reader: token-expired, no request, the catalogue kept', () => {
    signIn();
    expect(codex().code, 'the first, fresh probe').toBe(0);
    expect((catalogueAt('codex-a') as { models: unknown[] }).models).toHaveLength(9);
    signIn({ expiresIn: -600 });
    const before = authStat();
    const r = codex();
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/token-expired: none needed — the lane's tier refreshes it on its next request; if its refresh token is dead, that request records needs-signin/);
    const calls = probeRuntimeCalls(pr.rec);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.requests, 'the expired run made a request').toEqual([]);
    expect(authStat(), 'the reader wrote the credential').toEqual(before);
    const kept = catalogueAt('codex-a') as { models: unknown[]; stale?: unknown };
    expect(kept.models, 'the catalogue was lost').toHaveLength(9);
    expect(kept.stale).toBe(true);
  });

  it('neither the probe nor the publisher imports LiteLLM\'s Authenticator', () => {
    for (const file of [PROBE, path.join(REPO, 'ccd', 'ccgpt-usage.py')]) {
      const src = fs.readFileSync(file, 'utf8');
      expect(src.includes('authenticator import'), `${path.basename(file)} imports the Authenticator`).toBe(false);
      expect(src.includes('_unattended'), `${path.basename(file)} keeps the unattended guard`).toBe(false);
    }
  });

  // `--check` (accounts plan Task A24, D-8016): the same run, with an exit status that says how far it got. Without
  // the flag each of these is the exit 1 the rest of this file pins.
  describe('`--check`: did a request go, and what came back', () => {
    const answered = (body: string): void => {
      const f = path.join(home, 'answer');
      fs.writeFileSync(f, body);
      pr = probeRuntime(home, f);
      fs.writeFileSync(py, pr.python, { mode: 0o755 });
    };
    const check = (extra: NodeJS.ProcessEnv = {}): Result =>
      run(['codex-a', 'codex', '--check'], { CHATGPT_TOKEN_DIR: authDir(), CCRC_CODEX_PYTHON: py, CCRC_MODELS_AUTH_LIB: lib, ...extra });

    it('0 for a catalogue, which it writes as any run does', () => {
      signIn();
      expect(check().code).toBe(0);
      expect((catalogueAt('codex-a') as { models: unknown[] }).models).toHaveLength(9);
    });

    it('3 for a credential refused before any request: absent, expired, incomplete, unreadable', () => {
      const plants: Array<[string, () => void]> = [
        ['absent', () => { fs.writeFileSync(path.join(authDir(), 'auth.json'), '{}'); }],
        ['expired', () => { signIn({ expiresIn: -60 }); }],
        ['incomplete', () => { fs.writeFileSync(path.join(authDir(), 'auth.json'), JSON.stringify({ device_code_requested_at: 1 })); }],
        ['unreadable', () => { fs.writeFileSync(path.join(authDir(), 'auth.json'), 'not json'); }],
      ];
      for (const [name, plant] of plants) {
        plant();
        expect(check().code, name).toBe(3);
        expect(codex().code, `${name}, without the flag`).toBe(1);
      }
      expect(probeRuntimeCalls(pr.rec).flatMap((c) => c.requests), 'a request was made').toEqual([]);
    });

    it('3 for a status that bars the credential, and no request', async () => {
      await recordRefusal('invalid_grant', 'needs-signin');
      expect(check().code).toBe(3);
      expect(probeRuntimeCalls(pr.rec).flatMap((c) => c.requests), 'a request was made').toEqual([]);
    });

    it('1 for a box that cannot run the check: it says nothing of the credential', () => {
      signIn();
      expect(check({ CCRC_CODEX_PYTHON: '' }).code).toBe(1);
      expect(check({ CCRC_MODELS_AUTH_LIB: '' }).code).toBe(1);
      expect(check({ CHATGPT_TOKEN_DIR: '' }).code).toBe(1);
      expect(probeArgv0(pr.rec), 'an interpreter ran').toEqual([]);
    });

    it('4 for a request that got no answer, its traceback still on stderr', () => {
      signIn();
      answered('{}');
      fs.rmSync(path.join(home, 'answer'));
      const r = check();
      expect(r.code).toBe(4);
      expect(r.stderr).toContain('FileNotFoundError');
      expect(probeRuntimeCalls(pr.rec).flatMap((c) => c.requests)).toHaveLength(1);
      expect(codex().code, 'without the flag').toBe(1);
    });

    it('5 for an answer the normaliser refuses, undecodable bytes included', () => {
      signIn();
      answered('{"not":"a catalogue"}');
      expect(check().code).toBe(5);
      expect(codex().code, 'without the flag').toBe(1);
      fs.writeFileSync(path.join(home, 'answer'), Buffer.from([0xff, 0xfe, 0x20]));
      expect(check().code).toBe(5);
    });

    it('through the seam a missing file is 4 and a bad body 5, as on the arm', () => {
      expect(check({ CCRC_MODELS_PROBE_FIXTURE: path.join(home, 'no-such-answer') }).code).toBe(4);
      const bad = path.join(home, 'bad-answer');
      fs.writeFileSync(bad, '{}');
      expect(check({ CCRC_MODELS_PROBE_FIXTURE: bad }).code).toBe(5);
    });

    it('is the codex arm\'s alone', () => {
      const r = run(['router', 'openrouter', '--check']);
      expect(r.code).toBe(2);
      expect(r.stderr).toContain('--check is the codex arm');
    });
  });

  it('the codex-lane arm spells no default token directory and no PATH-derived interpreter', () => {
    const body = extractFn('_fetch_codex_lane');
    // Booleans, never `not.toMatch(body)`: a failure prints its subject.
    expect(/CHATGPT_TOKEN_DIR:-[^}]/.test(body), 'a default token directory').toBe(false);
    expect(body.includes('command -v litellm'), 'a PATH-derived interpreter').toBe(false);
    expect(body.includes('readlink'), 'readlink').toBe(false);
  });

  // Review Focus 4 (Plan 4): the deleted external fetch used a default token
  // directory, and a caller that carried no lane inputs reached it. Now nothing
  // does: the one codex arm refuses first, and no interpreter runs.
  it('a codex probe handed no lane inputs refuses no-token-dir, and never reads the retired default directory (Plan 4)', () => {
    // The retired default is read off the spec's own code span (§9 item 1) and
    // never spelled here: it is a real lane's directory (ruling R13).
    const spec = fs.readFileSync(path.join(REPO, 'docs', 'superpowers', 'specs', '2026-09-20-gpt-lane-ownership-design.md'), 'utf8');
    const m = /\$\{CHATGPT_TOKEN_DIR:-\$HOME\/([^}]+)\}/.exec(spec);
    expect(m !== null, 'spec §9 item 1 names the retired default as a code span').toBe(true);
    const retired = path.join(home, m![1]!);
    fs.mkdirSync(retired, { recursive: true });
    fs.writeFileSync(path.join(retired, 'auth.json'), '{}');
    const r = run(['ext-a', 'codex'], { CHATGPT_TOKEN_DIR: '', CCRC_CODEX_PYTHON: '', CCRC_PROBE_LANE_KIND: '' });
    expect(r.code).toBe(1);
    // Booleans: a probe that still falls back to the default prints it.
    expect(/no-token-dir/.test(r.stderr), 'the no-token-dir refusal').toBe(true);
    expect(poisonRan(), 'the PATH litellm\'s python ran').toBe(false);
    expect(probeArgv0(pr.rec), 'an interpreter ran with no token directory').toEqual([]);
    expect(fs.existsSync(path.join(home, '.ccrc', 'models', 'ext-a.json'))).toBe(false);
    expect(curlCalls()).toEqual([]);
  });

  it('the probe\'s code reads no auth.json and has no token-directory default or lane-kind marker (Plan 4)', () => {
    const codeLines = (file: string): string[] =>
      fs.readFileSync(file, 'utf8').split('\n').filter((l) => !/^\s*#/.test(l));
    const probe = codeLines(PROBE);
    // None remain (codex-bridge Stage 1, Task 7): the existence test went, the
    // library decides absence, and no refusal sentence names the file. A count,
    // never the lines: a failing assertion prints its subject, and the default
    // is a real lane's directory.
    expect(probe.filter((l) => l.includes('auth.json')).length, 'code lines naming auth.json').toBe(0);
    expect(probe.some((l) => /CHATGPT_TOKEN_DIR:?-[^}]/.test(l)), 'a token-directory default').toBe(false);
    for (const file of [PROBE, path.join(REPO, 'ccd', 'ccrc')]) {
      expect(codeLines(file).some((l) => l.includes('CCRC_PROBE_LANE_KIND')), `${path.basename(file)} names the lane-kind marker`).toBe(false);
    }
  });
});

// ── model-class-advance wave 2 (D-8743): the Codex client version follows the published release ──────────────────────
// The probe asks the Codex catalogue as the greater of npm's `@openai/codex` `latest` (a plain X.Y.Z only) and its
// shipped constant, which is the floor. One box-wide cache file is looked up at most once an hour; a failed lookup
// uses the cache, else the floor. The user-agent carries the same version, and the catalogue records it.
// The release seam (`CCRC_MODELS_PROBE_RELEASE_FIXTURE`) replaces the npm request alone; every contained env defaults
// it to a missing file (`ghContainedEnv`), so no case here reaches npm. The real npm request is driven through the probe
// in one case, with a recording `curl` planted for it; the lookup program's curl arm, its lock and its skew boundary are
// run directly, in their own describe below (fix rounds 1 and 2).
describe.skipIf(pythonOrSkip() === null)('the Codex client version follows the published release (D-8743)', () => {
  // The floor's one home is the auth library since usage-user-agent (the usage poll says the same version): read off it.
  const FLOOR = /^CLIENT_VERSION_FLOOR = "(\d+\.\d+\.\d+)"$/m.exec(fs.readFileSync(AUTH_LIB, 'utf8'))?.[1] ?? '';
  const parts = (v: string): number[] => v.split('.').map(Number);
  const NEWER = ((): string => { const [a, b] = parts(FLOOR); return `${a}.${b! + 1}.0`; })();
  const NEWER2 = ((): string => { const [a, b] = parts(FLOOR); return `${a}.${b! + 2}.3`; })();
  const OLDER = ((): string => { const [a, b] = parts(FLOOR); return b! > 0 ? `${a}.${b! - 1}.9` : `${a! - 1}.999.0`; })();
  const NPM_URL = 'https://registry.npmjs.org/@openai/codex/latest';
  let pr: ProbeRuntime;
  let py: string;
  let lib: string;
  const authDir = (): string => path.join(home, codexAuthDir('codex-a'));
  const cachePath = (): string => path.join(home, '.ccrc', 'codex-client-release.json');
  const cache = (): Record<string, unknown> => JSON.parse(fs.readFileSync(cachePath(), 'utf8')) as Record<string, unknown>;
  const plantCache = (c: Record<string, unknown>): void => {
    fs.mkdirSync(path.dirname(cachePath()), { recursive: true });
    fs.writeFileSync(cachePath(), JSON.stringify(c));
  };
  const now = (): number => Math.floor(Date.now() / 1000);
  const answer = (name: string, body: string | Buffer): string => {
    const f = path.join(home, `npm-${name}`);
    fs.writeFileSync(f, body);
    return f;
  };
  const npm = (version: unknown, extra: Record<string, unknown> = {}): string =>
    JSON.stringify({ name: '@openai/codex', version, dist: { tarball: 'https://example.invalid/t.tgz' }, ...extra });
  const codex = (extra: NodeJS.ProcessEnv = {}): Result =>
    run(['codex-a', 'codex'], { CHATGPT_TOKEN_DIR: authDir(), CCRC_CODEX_PYTHON: py, CCRC_MODELS_AUTH_LIB: lib, ...extra });
  /** The version the one catalogue request of the latest run asked as, read off its URL and its user-agent, which
   *  must agree. */
  const askedAs = (): string => {
    const calls = probeRuntimeCalls(pr.rec);
    const req = calls[calls.length - 1]!.requests[0]!;
    const fromUrl = /[?&]client_version=([^&]*)$/.exec(req.url)?.[1] ?? '';
    const fromUa = /^codex_cli_rs\/(\S+) /.exec(req.headers['user-agent'] ?? '')?.[1] ?? '';
    expect(fromUa, `the user-agent (${req.headers['user-agent']}) and client_version disagree`).toBe(fromUrl);
    // The whole form, the auth library's `client_user_agent`, which the usage poll sends too (review 2825 F8a).
    expect(req.headers['user-agent']).toBe(`codex_cli_rs/${fromUrl} (Unknown 0; unknown) unknown`);
    return fromUrl;
  };

  beforeEach(() => {
    const bin = path.join(home, '.local', 'bin');
    fs.mkdirSync(bin, { recursive: true });
    lib = path.join(bin, 'ccgpt-auth.py');
    fs.copyFileSync(AUTH_LIB, lib);
    pr = probeRuntime(home, CODEX_RAW);
    py = path.join(home, 'probe-runtime-python');
    fs.writeFileSync(py, pr.python, { mode: 0o755 });
    fs.mkdirSync(authDir(), { recursive: true });
    plantBackendCredential(authDir(), { accountId: 'acct-codex-a' });
  });

  it('reads its floor off the auth library, and the cases sit around it', () => {
    expect(FLOOR).toMatch(/^\d+\.\d+\.\d+$/);
    expect(new Set([FLOOR, NEWER, NEWER2, OLDER]).size).toBe(4);
  });

  // Review 2825 F1: an auth library from before usage-user-agent has the four readers the credential gate uses and none
  // of the client version's names. The probe refuses it by name, before the credential is read or anything is sent, as
  // it refuses any library without a reader it calls: never a traceback from the version's first use.
  it('an auth library from before the client version section: the named library refusal, nothing sent', () => {
    const older = path.join(home, 'older-lib.py');
    fs.writeFileSync(older, `${fs.readFileSync(AUTH_LIB, 'utf8')}\n`
      + 'del CLIENT_VERSION_FLOOR, CLIENT_VERSION_RE, CLIENT_RELEASE_NAME, CLIENT_RELEASE_MAX_BYTES\n'
      + 'del client_release_path, read_client_release, client_version, cached_client_version, client_user_agent\n');
    const r = codex({ CCRC_MODELS_AUTH_LIB: older, CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer', npm(NEWER)) });
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr.startsWith('ccrc-models-probe: the codex catalogue fetch for "codex-a" failed: '
      + 'ccrc-models-probe: auth-library-absent:'), r.stderr).toBe(true);
    expect(r.stderr.includes('(AttributeError)'), 'the class is named').toBe(true);
    expect(r.stderr.includes('Traceback'), 'a traceback reached stderr').toBe(false);
    expect(probeRuntimeCalls(pr.rec).flatMap((c) => c.requests), 'a request was made').toEqual([]);
    expect(fs.existsSync(cachePath()), 'a lookup ran').toBe(false);
  });

  it('a newer published release is asked as, in client_version and the user-agent, and cached with when it was read', () => {
    const t0 = now();
    const r = codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer', npm(NEWER)) });
    expect(r.code, r.stderr).toBe(0);
    expect(askedAs()).toBe(NEWER);
    const c = cache();
    expect(c['version']).toBe(NEWER);
    expect(c['readAt']).toBeGreaterThanOrEqual(t0);
    expect(c['triedAt']).toBe(c['readAt']);
    expect(c).not.toHaveProperty('lastError');
    expect(fs.statSync(cachePath()).mode & 0o777).toBe(0o600);
    expect(curlCalls()).toEqual([]);
  });

  it('the catalogue records the version it was fetched as, and parseCatalogue keeps it', () => {
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer', npm(NEWER)) }).code).toBe(0);
    const raw = catalogueAt('codex-a') as Record<string, unknown>;
    expect(raw['clientVersion']).toBe(NEWER);
    expect(parseCatalogue(raw).clientVersion).toBe(NEWER);
    // From the cache too: this run is inside the hour, so it asks npm nothing and records the cached release it asked
    // as. The older-release case below records the floor.
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: path.join(home, 'no-answer') }).code).toBe(0);
    expect((catalogueAt('codex-a') as Record<string, unknown>)['clientVersion']).toBe(NEWER);
  });

  it('through the catalogue seam no lookup runs and no clientVersion is written', () => {
    const r = run(['codex-a', 'codex'], {
      CCRC_MODELS_PROBE_FIXTURE: CODEX_RAW, CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer', npm(NEWER)),
    });
    expect(r.code, r.stderr).toBe(0);
    expect(catalogueAt('codex-a')).not.toHaveProperty('clientVersion');
    expect(fs.existsSync(cachePath()), 'the seam ran a lookup').toBe(false);
  });

  it('an older release is cached as npm said it, and the floor is asked as', () => {
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('older', npm(OLDER)) }).code).toBe(0);
    expect(askedAs()).toBe(FLOOR);
    expect(cache()['version']).toBe(OLDER);
    expect((catalogueAt('codex-a') as Record<string, unknown>)['clientVersion']).toBe(FLOOR);
  });

  it.each<[string, () => string | Buffer]>([
    ['a prerelease', () => npm(`${NEWER}-alpha.1`)],
    ['a build suffix', () => npm(`${NEWER}+build.7`)],
    ['a leading zero', () => npm(`0${NEWER}`)],
    ['two parts', () => npm(NEWER.split('.').slice(0, 2).join('.'))],
    ['an oversized number', () => npm(`${'9'.repeat(12)}.0.0`)],
    ['a number, not a string', () => npm(171)],
    ['no version', () => JSON.stringify({ name: '@openai/codex' })],
    ['not JSON', () => 'garbage <html>not a registry answer</html>'],
    ['a JSON array', () => JSON.stringify([NEWER])],
    ['undecodable bytes', () => Buffer.from([0xff, 0xfe, 0x20])],
    ['an answer over the size cap', () => npm(NEWER, { padding: 'x'.repeat(300_000) })],
    // A good object padded past the cap: cut at the cap it would still parse, so only the size check refuses it.
    ['a good answer padded past the size cap', () => npm(NEWER) + ' '.repeat(300_000)],
  ])('%s is refused as a failed lookup: no cache, the floor asked as, the reason kept', (_name, body) => {
    const r = codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('refused', body()) });
    expect(r.code, r.stderr).toBe(0);
    expect(askedAs()).toBe(FLOOR);
    const c = cache();
    expect(c).not.toHaveProperty('version');
    expect(typeof c['lastError']).toBe('string');
    expect((c['lastError'] as string).length).toBeLessThanOrEqual(200);
    if (_name.includes('size cap')) expect(c['lastError']).toMatch(/over \d+ bytes/);
    expect(c['triedAt']).toBeGreaterThanOrEqual(now() - 60);
  });

  it('a failed lookup uses the cached release, keeps when it was read, and records the try', () => {
    const readAt = now() - 7200;
    plantCache({ version: NEWER, readAt, triedAt: readAt });
    const r = codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: path.join(home, 'no-answer') });
    expect(r.code, r.stderr).toBe(0);
    expect(askedAs()).toBe(NEWER);
    const c = cache();
    expect(c['version']).toBe(NEWER);
    expect(c['readAt']).toBe(readAt);
    expect(c['triedAt']).toBeGreaterThan(readAt);
    expect(typeof c['lastError']).toBe('string');
  });

  // Programme wave 3 (release-lookup-warn): the failures since the last success carry when they began, so doctor can
  // tell a lookup that has failed for a day from one that has never had a good read.
  it('a failed try records failingSince once, keeps it through later failures, and a success drops it', () => {
    const readAt = now() - 3 * 86400;
    plantCache({ version: NEWER, readAt, triedAt: now() - 7200 });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: path.join(home, 'no-answer') }).code).toBe(0);
    const first = cache();
    expect(first['failingSince']).toBe(first['triedAt']);
    const since = now() - 2 * 86400;
    plantCache({ ...first, failingSince: since, triedAt: now() - 7200 });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: path.join(home, 'no-answer') }).code).toBe(0);
    expect(cache()['failingSince'], 'a later failure keeps when the failures began').toBe(since);
    expect(cache()['readAt']).toBe(readAt);
    plantCache({ ...cache(), triedAt: now() - 7200 });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer', npm(NEWER)) }).code).toBe(0);
    expect(cache()).not.toHaveProperty('failingSince');
    expect(cache()).not.toHaveProperty('lastError');
  });

  it('a failed lookup with no cache asks as the floor; so does an unreadable cache', () => {
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: path.join(home, 'no-answer') }).code).toBe(0);
    expect(askedAs()).toBe(FLOOR);
    expect(cache()['lastError']).toMatch(/^no answer \(/);
    expect(curlCalls(), 'a missing answer file is a failed lookup, never a fall-through to curl').toEqual([]);
    fs.writeFileSync(cachePath(), '{"version":');
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: path.join(home, 'no-answer') }).code).toBe(0);
    expect(askedAs()).toBe(FLOOR);
  });

  it('a cached release below the floor never undercuts it', () => {
    plantCache({ version: OLDER, readAt: now() - 60, triedAt: now() - 60 });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer', npm(NEWER)) }).code).toBe(0);
    expect(askedAs()).toBe(FLOOR);
  });

  it('a cache tried within the hour is used and npm is not asked; one tried over an hour ago is refreshed', () => {
    const tried = now() - 60;
    plantCache({ version: NEWER, readAt: tried, triedAt: tried });
    const r = codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer2', npm(NEWER2)) });
    expect(r.code, r.stderr).toBe(0);
    expect(askedAs()).toBe(NEWER);
    expect(cache()['triedAt']).toBe(tried);
    // A failed try within the hour counts too: the box does not ask again until the hour is out.
    plantCache({ version: NEWER, readAt: now() - 7200, triedAt: tried, lastError: 'an earlier failure' });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer2', npm(NEWER2)) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER);
    plantCache({ version: NEWER, readAt: now() - 3700, triedAt: now() - 3700 });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer2', npm(NEWER2)) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER2);
    expect(cache()['version']).toBe(NEWER2);
  });

  // A bracket around the skew bound through the probe; the code's own boundary, +60 s and +61 s at a fixed clock, is
  // pinned by the direct run below (review N3).
  it('a try stamped up to a minute ahead is clock skew and trusted; one further ahead is not (a bracket)', () => {
    plantCache({ version: NEWER, readAt: now(), triedAt: now() + 30 });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer2', npm(NEWER2)) }).code).toBe(0);
    expect(askedAs(), 'a stamp 30 s ahead was not trusted').toBe(NEWER);
    plantCache({ version: NEWER, readAt: now(), triedAt: now() + 120 });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer2', npm(NEWER2)) }).code).toBe(0);
    expect(askedAs(), 'a stamp 120 s ahead was trusted').toBe(NEWER2);
  });

  it('a try stamped in the future is not trusted: the lookup runs', () => {
    plantCache({ version: NEWER, readAt: now() + 7200, triedAt: now() + 7200 });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer2', npm(NEWER2)) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER2);
  });

  // TIMING-DEPENDENT (review A4): it tells a probe that waits from one that does not only while the probe reaches the
  // lock inside the holder's hold, 3 s here. A box loaded enough to delay the probe's start past that reads green
  // against a probe that does not wait.
  it('a probe that meets another holding the lookup waits for its answer and does not ask again', () => {
    const held = path.join(home, 'lock-held');
    const holder = spawn('python3', ['-I', '-c', [
      'import fcntl, json, os, sys, time',
      'cache, held, version = sys.argv[1], sys.argv[2], sys.argv[3]',
      'os.makedirs(os.path.dirname(cache), exist_ok=True)',
      'fd = os.open(cache + ".lock", os.O_RDWR | os.O_CREAT, 0o600)',
      'fcntl.flock(fd, fcntl.LOCK_EX)',
      'open(held, "w").close()',
      'time.sleep(3)',
      't = int(time.time())',
      'json.dump({"version": version, "readAt": t, "triedAt": t}, open(cache, "w"))',
      'fcntl.flock(fd, fcntl.LOCK_UN)',
    ].join('\n'), cachePath(), held, NEWER], { stdio: 'ignore' });
    try {
      const until = Date.now() + 10_000;
      while (!fs.existsSync(held) && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      expect(fs.existsSync(held), 'the holder took the lock').toBe(true);
      const r = codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer2', npm(NEWER2)) });
      expect(r.code, r.stderr).toBe(0);
      expect(askedAs()).toBe(NEWER);
      expect(cache()['version']).toBe(NEWER);
    } finally {
      holder.kill();
    }
  });

  it('the network lookup sends no credential: curl -q, https only, no redirect, bounded, the one URL (stdin: a smoke check)', () => {
    const bin = path.join(home, '.local', 'bin');
    fs.mkdirSync(bin, { recursive: true });
    const body = answer('net', npm(NEWER));
    const e = env({ CHATGPT_TOKEN_DIR: authDir(), CCRC_CODEX_PYTHON: py, CCRC_MODELS_AUTH_LIB: lib });
    delete e['CCRC_MODELS_PROBE_RELEASE_FIXTURE'];
    // After env(): it plants the poisoned curl, which this case replaces with a recorder that answers.
    fs.writeFileSync(path.join(bin, 'curl'), [
      '#!/bin/sh',
      'for a in "$@"; do printf \'%s\\n\' "$a"; done > "$HOME/curl-argv"',
      'cat > "$HOME/curl-stdin"',
      `cat ${JSON.stringify(body)}`,
    ].join('\n') + '\n', { mode: 0o755 });
    // A non-empty stdin (review A1), as a SMOKE CHECK only (review N2): the request program's own stdin is its heredoc
    // and it starts the lookup on /dev/null, so either keeps this green. The direct run below is the case that reds.
    const r = spawnSync(BASH, [PROBE, 'codex-a', 'codex'], { env: e, encoding: 'utf8', input: 'stdin-the-lookup-must-not-pass-on\n' });
    expect(r.status, r.stderr).toBe(0);
    expect(askedAs()).toBe(NEWER);
    const argv = fs.readFileSync(path.join(home, 'curl-argv'), 'utf8').split('\n').filter(Boolean);
    expect(argv[0], 'curl -q first, so no .curlrc is read').toBe('-q');
    const after = (flag: string): string | undefined => argv[argv.indexOf(flag) + 1];
    expect(after('--proto')).toBe('=https');
    expect(after('--max-redirs')).toBe('0');
    expect(after('--max-time'), 'curl bounds the lookup at 10 s').toBe('10');
    expect(after('--max-filesize'), 'curl refuses an answer over the cap').toBe('262144');
    expect(argv.includes('--fail'), 'an HTTP error is a nonzero exit, not a body').toBe(true);
    expect(argv[argv.length - 1]).toBe(NPM_URL);
    for (const flag of ['-K', '--config', '-u', '--user', '-n', '--netrc', '--netrc-optional', '--netrc-file', '-b', '--cookie', '-E', '--cert', '--oauth2-bearer'])
      expect(argv.includes(flag), `curl was handed ${flag}`).toBe(false);
    expect(argv.some((a) => /authorization|bearer|token/i.test(a)), 'a credential-shaped argument').toBe(false);
    expect(fs.readFileSync(path.join(home, 'curl-stdin'), 'utf8'), 'curl read a config on stdin').toBe('');
  });

  it('parseCatalogue keeps clientVersion on a Codex catalogue only, and only a plain X.Y.Z', () => {
    const base = { fetchedAt: 1, stale: false, models: [] };
    expect(parseCatalogue({ probe: 'codex', ...base, clientVersion: '0.171.2' }).clientVersion).toBe('0.171.2');
    for (const bad of ['v0.171.2', '0.171.2-beta.1', '0.171', '00.1.2', 171, null, ''])
      expect(parseCatalogue({ probe: 'codex', ...base, clientVersion: bad }), String(bad)).not.toHaveProperty('clientVersion');
    expect(parseCatalogue({ probe: 'codex', ...base })).not.toHaveProperty('clientVersion');
    expect(parseCatalogue({ probe: 'openrouter', ...base, clientVersion: '0.171.2' })).not.toHaveProperty('clientVersion');
  });

  // F1 (review): a deeply nested answer or cache file is refused or read as absent, never a crash that would drop the
  // cached release, skip recording the try and leave every lane asking again on the floor.
  const nested = (depth: number): string => '['.repeat(depth) + ']'.repeat(depth);

  it('a deeply nested answer is a failed lookup: the cached release is kept and asked as, and the try is recorded', () => {
    const readAt = now() - 7200;
    plantCache({ version: NEWER, readAt, triedAt: readAt });
    const r = codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('nested', nested(100_000)) });
    expect(r.code, r.stderr).toBe(0);
    expect(askedAs()).toBe(NEWER);
    const c = cache();
    expect(c['version']).toBe(NEWER);
    expect(c['readAt']).toBe(readAt);
    expect(c['triedAt']).toBeGreaterThan(readAt);
    expect(c['lastError']).toBe('the answer is not JSON');
  });

  // PR D of the macOS legs plan: the depth bound is the probe's own rule, so an answer deeper than it is "not JSON" on
  // every platform, whether or not that platform's python could parse it. 600 levels parse on Linux python, so without
  // the bound this answer reads as "not a JSON object" there; 100k levels parse on the Mac's python, where it did.
  it('an answer nested past the depth bound is not JSON, even one python parses; a string of brackets counts nothing', () => {
    const readAt = now() - 7200;
    plantCache({ version: NEWER, readAt, triedAt: readAt });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('deep', nested(600)) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER);
    expect(cache()['lastError']).toBe('the answer is not JSON');
    // Inside a string, brackets are text: an answer whose version field is preceded by one deep-looking string still
    // passes, so the count skips strings (an escaped quote inside the string included). And depth is nesting, not
    // count: a hundred sibling lists are one level.
    const decoy = { note: `\\"${'['.repeat(600)}`, wide: Array.from({ length: 100 }, () => []), version: NEWER2 };
    plantCache({ version: NEWER, readAt, triedAt: readAt });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('decoy', JSON.stringify(decoy)) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER2);
    expect(cache()['version']).toBe(NEWER2);
  });

  // Fix round 1 (review 4982, F1): the bound's edges. An answer shaped like npm's manifest, one level for its object
  // and the rest in one field, exactly 64 deep is read and 65 deep is refused, in lists and in objects. So the value
  // of the bound and its comparison are both pinned: a looser bound, a tighter one or `>=` reds one of the four.
  const deepIn = (levels: number, kind: 'list' | 'object'): unknown => {
    let x: unknown = kind === 'list' ? [] : {};
    for (let i = 1; i < levels; i++) x = kind === 'list' ? [x] : { d: x };
    return x;
  };
  it.each(['list', 'object'] as const)('the depth bound is 64: an answer 64 deep is read, 65 deep is not JSON (%s)', (kind) => {
    const readAt = now() - 7200;
    plantCache({ version: NEWER, readAt, triedAt: readAt });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer(`at-64-${kind}`, npm(NEWER2, { deep: deepIn(63, kind) })) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER2);
    expect(cache()['version']).toBe(NEWER2);
    plantCache({ version: NEWER, readAt, triedAt: readAt });
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer(`at-65-${kind}`, npm(NEWER2, { deep: deepIn(64, kind) })) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER);
    expect(cache()['lastError']).toBe('the answer is not JSON');
  });

  // Fix round 1 (review 4982, F2): a string that ends in an escaped backslash ends at the quote after it. Read so, the
  // brackets in the next string are text and the answer is read; a scan that took `\\"` for an escaped quote would
  // run the first string on and count them. And the other way: brackets after such a string are counted.
  it('a string ending in an escaped backslash ends at its quote: brackets in the next string count nothing, outside it they do', () => {
    const readAt = now() - 7200;
    plantCache({ version: NEWER, readAt, triedAt: readAt });
    const read = npm(NEWER2, { path: 'C:\\', note: '['.repeat(600) });
    expect(read).toContain('"C:\\\\"');
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('backslash-read', read) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER2);
    expect(cache()['version']).toBe(NEWER2);
    plantCache({ version: NEWER, readAt, triedAt: readAt });
    const refused = `{"path": "C:\\\\", "deep": ${nested(100)}, "version": "${NEWER2}"}`;
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('backslash-deep', refused) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER);
    expect(cache()['lastError']).toBe('the answer is not JSON');
  });

  it('a deeply nested cache file is absent: a good lookup rewrites it, a failed one records the try over it', () => {
    fs.mkdirSync(path.dirname(cachePath()), { recursive: true });
    fs.writeFileSync(cachePath(), `{"version": ${nested(100_000)}}`);
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: answer('newer2', npm(NEWER2)) }).code).toBe(0);
    expect(askedAs()).toBe(NEWER2);
    expect(cache()['version']).toBe(NEWER2);
    fs.writeFileSync(cachePath(), nested(100_000));
    expect(codex({ CCRC_MODELS_PROBE_RELEASE_FIXTURE: path.join(home, 'no-answer') }).code).toBe(0);
    expect(askedAs()).toBe(FLOOR);
    const c = cache();
    expect(c).not.toHaveProperty('version');
    expect(c['triedAt']).toBeGreaterThanOrEqual(now() - 60);
    expect(c['lastError']).toMatch(/^no answer \(/);
  });

  // A8 (review): the lookup runs past the credential gate, so a run that sent nothing asked npm for nothing.
  it('a credential refused before any request asks npm nothing: no lookup, no cache, no curl', () => {
    fs.writeFileSync(path.join(authDir(), 'auth.json'), '{}');
    const bin = path.join(home, '.local', 'bin');
    const e = env({ CHATGPT_TOKEN_DIR: authDir(), CCRC_CODEX_PYTHON: py, CCRC_MODELS_AUTH_LIB: lib });
    delete e['CCRC_MODELS_PROBE_RELEASE_FIXTURE'];
    fs.writeFileSync(path.join(bin, 'curl'), '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$HOME/curl-asked"\nexit 7\n', { mode: 0o755 });
    const r = spawnSync(BASH, [PROBE, 'codex-a', 'codex', '--check'], { env: e, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(3);
    expect(fs.existsSync(path.join(home, 'curl-asked')), 'npm was asked before the credential gate').toBe(false);
    expect(fs.existsSync(cachePath()), 'a lookup ran before the credential gate').toBe(false);
  });

  // F2 (review): the lookup's real curl arm, driven directly. The program is the probe's own text, cut out of its
  // heredoc, run as the request program runs it, with a planted `curl` in each shape the bounds exist for.
  describe('the lookup program\'s curl arm, run directly', () => {
    // The staged program is the depth fragment's heredoc and then the lookup's, as `_codex_release_lookup_program`
    // prints them (fix round 1: the fragment has one owner, shared with the normaliser).
    const lookupProgram = (): string => {
      const src = fs.readFileSync(PROBE, 'utf8').split('\n');
      const heredoc = (tag: string): string[] => {
        const open = src.findIndex((l) => l.includes(`<<'${tag}'`));
        const close = src.findIndex((l, i) => i > open && l === tag);
        expect(open, `the probe stages a ${tag} heredoc`).toBeGreaterThan(0);
        expect(close).toBeGreaterThan(open);
        return src.slice(open + 1, close);
      };
      const file = path.join(home, 'release-lookup.py');
      fs.writeFileSync(file, [...heredoc('DEPTH_PY'), ...heredoc('RELEASE_PY')].join('\n') + '\n');
      return file;
    };
    /** Runs the lookup with `curl` as the given script (or absent), and answers what it printed (the last good release,
     *  or nothing: the floor is the request program's to apply), how long it took and the cache it left. */
    // `at` fixes the program's clock (`time.time`) at that second, so a boundary is measured exactly (review N3);
    // `seam` is its second argument, npm's answer as a file.
    const FIXED_CLOCK = 'import runpy, sys, time\nT = float(sys.argv[1])\ntime.time = lambda: T\nsys.argv = sys.argv[2:]\n'
      + 'runpy.run_path(sys.argv[0], run_name="__main__")\n';
    const lookup = (curl: string | null, o: { at?: number; seam?: string; lib?: string } = {}):{ out: string; ms: number; cache: Record<string, unknown> } => {
      const bin = path.join(home, 'lookup-bin');
      fs.mkdirSync(bin, { recursive: true });
      if (curl !== null) fs.writeFileSync(path.join(bin, 'curl'), `#!/bin/sh\n${curl}\n`, { mode: 0o755 });
      const PATH = curl === null ? bin : `${bin}:${process.env['PATH'] ?? ''}`;
      // The third argument is the auth library, the cache's one reader (usage-user-agent).
      const args = [lookupProgram(), cachePath(), o.seam ?? '', o.lib ?? lib];
      const t0 = Date.now();
      const r = spawnSync(pythonOrSkip()!, o.at === undefined ? ['-I', ...args] : ['-I', '-c', FIXED_CLOCK, String(o.at), ...args], {
        env: { HOME: home, PATH }, encoding: 'utf8', input: 'stdin-the-lookup-must-not-pass-on\n', timeout: 45_000,
      });
      const ms = Date.now() - t0;
      expect(r.status, `${r.stderr} (signal ${r.signal})`).toBe(0);
      return { out: r.stdout.trim(), ms, cache: cache() };
    };

    // Review 2825 F2: the library is loaded inside the catch-all, so one that does not load, or lacks a name the lookup
    // reads, is a failed try: recorded, nothing printed (the request asks as the floor), npm never asked.
    it.each<[string, string, string]>([
      ['a library that raises on import', 'raise RuntimeError("arg-text-not-recorded")\n', 'RuntimeError'],
      ['a library without the cache reader', 'def read(auth_dir):\n    return None\n', 'AttributeError'],
    ])('%s is a failed try: recorded, nothing printed, npm not asked', (_name, src, cls) => {
      const broken = path.join(home, 'broken-lib.py');
      fs.writeFileSync(broken, src);
      plantCache({ version: NEWER, readAt: now() - 7200, triedAt: now() - 7200 });
      const r = lookup(`echo asked >> "$HOME/curl-calls"\nprintf '%s' '${npm(NEWER2)}'`, { lib: broken });
      expect(r.out).toBe('');
      expect(r.cache['lastError']).toBe(`the auth library could not be loaded (${cls})`);
      expect(r.cache['triedAt'] as number, 'the try was not recorded').toBeGreaterThanOrEqual(now() - 60);
      expect(fs.existsSync(path.join(home, 'curl-calls')), 'npm was asked').toBe(false);
    });

    it('a curl that answers well: the release, and curl read nothing of the program\'s stdin', () => {
      const r = lookup(`cat > "$HOME/curl-stdin"\nprintf '%s' '${npm(NEWER)}'`);
      expect(r.out).toBe(NEWER);
      expect(fs.readFileSync(path.join(home, 'curl-stdin'), 'utf8'), 'curl read the lookup\'s stdin').toBe('');
    });

    it('a curl that hangs past its own bound is killed by the alarm: nothing printed, within the bound, the reason kept', () => {
      const r = lookup('exec sleep 30');
      expect(r.out).toBe('');
      expect(r.ms, 'the lookup outlived its alarm').toBeLessThan(25_000);
      expect(r.cache['lastError']).toBe('no answer within 10s');
    }, 60_000);

    it('a curl whose output passes the cap is killed at once: nothing printed, the size named', () => {
      const r = lookup(`printf '%s' '${npm(NEWER)}'\nexec yes ' '`);
      expect(r.out).toBe('');
      expect(r.ms, 'the over-cap answer waited on the alarm').toBeLessThan(8_000);
      expect(r.cache['lastError']).toMatch(/^the answer is over \d+ bytes$/);
    }, 60_000);

    it('a curl that exits nonzero is a failed lookup whatever it printed', () => {
      const r = lookup(`printf '%s' '${npm(NEWER)}'\necho 'curl: (22) The requested URL returned error: 503' >&2\nexit 22`);
      expect(r.out).toBe('');
      expect(r.cache['lastError']).toBe('curl exit 22: curl: (22) The requested URL returned error: 503');
      expect(r.cache).not.toHaveProperty('version');
    });

    it('no curl on PATH is a failed lookup, not a crash', () => {
      const r = lookup(null);
      expect(r.out).toBe('');
      expect(r.cache['lastError']).toMatch(/^curl could not run \(/);
    });

    it('the skew boundary at a fixed clock: a try stamped 60 s ahead is trusted, one 61 s ahead is looked up (review N3)', () => {
      const at = now();
      const seam = answer('newer2', npm(NEWER2));
      plantCache({ version: NEWER, readAt: at, triedAt: at + 60 });
      let r = lookup(null, { at, seam });
      expect(r.out, 'a stamp 60 s ahead was not trusted').toBe(NEWER);
      expect(r.cache, 'a trusted stamp was rewritten').toEqual({ version: NEWER, readAt: at, triedAt: at + 60 });
      plantCache({ version: NEWER, readAt: at, triedAt: at + 61 });
      r = lookup(null, { at, seam });
      expect(r.out, 'a stamp 61 s ahead was trusted').toBe(NEWER2);
      expect(r.cache).toEqual({ version: NEWER2, readAt: at, triedAt: at });
    });

    it('a lock that cannot be opened beside a writable cache: no lookup, and a failed try that names the lock (review N5)', () => {
      const old = now() - 7200;
      plantCache({ version: NEWER, readAt: old, triedAt: old });
      // A directory where the lock file goes: no process opens it for writing, root included.
      fs.mkdirSync(`${cachePath()}.lock`);
      const r = lookup(`echo asked >> "$HOME/curl-calls"\nprintf '%s' '${npm(NEWER2)}'`);
      expect(r.out, 'the cached release').toBe(NEWER);
      expect(fs.existsSync(path.join(home, 'curl-calls')), 'npm was asked without the lock').toBe(false);
      expect(r.cache['lastError']).toMatch(/^the lock could not be opened \(/);
      expect(r.cache['version']).toBe(NEWER);
      expect(r.cache['readAt']).toBe(old);
      expect(r.cache['triedAt'] as number, 'the try was not recorded').toBeGreaterThanOrEqual(now() - 60);
    });
  });

  it('the release seam is read in exactly one place', () => {
    const code = fs.readFileSync(PROBE, 'utf8').split('\n').filter((l) => !/^\s*#/.test(l));
    expect(code.filter((l) => l.includes('CCRC_MODELS_PROBE_RELEASE_FIXTURE'))).toHaveLength(1);
  });
});
