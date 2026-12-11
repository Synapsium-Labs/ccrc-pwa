import { describe, it, expect, vi } from 'vitest';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { matchesShape, SHAPE_MASK } from '../src/accounts/shapes.js';
import {
  configDirFor, deriveRole, derivedRoleNote, loadConfig, parseReleaseSource, readReleaseSource,
  DEFAULT_RELEASE_API_URL, DEFAULT_UPDATE_DEADLINE_MS, depsShedConfigOf, dispatchAbandonMsOf, wakeGateConfigOf,
} from '../src/config.js';
import { MASKED_VALUE } from '../src/artifacts/policy.js';
import { mungePath } from '../src/munge.js';
import { RosterError } from '../../shared/roster.js';
import { mkTmp } from './tmpHelpers.js';
import { seedRoster, DEFAULT_TEST_ROSTER } from './helpers.js';

const REPO = fileURLToPath(new URL('../..', import.meta.url));

// Several tests below exercise `CCRC_HOME` as a bare, never-created string
// (`/fake/home`, `/h`) — `loadConfig` never touches most of what it derives
// from `home` (they are `path.join`s, nothing more), but it DOES read
// `accountsPath` synchronously now (it refuses to boot without a roster), so
// every one of them pairs the fake home with `CCRC_ACCOUNTS` pointed at a
// real, seeded fixture file rather than needing `/fake/home` itself to exist.
const rosterFixtureDir = mkTmp('cfg-roster-');
seedRoster(rosterFixtureDir);
const ROSTER_PATH = path.join(rosterFixtureDir, '.ccrc', 'accounts.json');

describe('loadConfig', () => {
  it('derives all paths from CCRC_HOME', () => {
    const cfg = loadConfig({ CCRC_HOME: '/fake/home', CCRC_ACCOUNTS: ROSTER_PATH });
    expect(cfg.registryDir).toBe('/fake/home/.cc-sessions');
    expect(cfg.limitsDir).toBe('/fake/home/.cc-limits');
    expect(cfg.ccdBin).toBe('/fake/home/.local/bin/ccd');
    expect(configDirFor(cfg, 'claude-a')).toBe('/fake/home/.claude-a');
    expect(configDirFor(cfg, 'gpt')).toBe('/fake/home/.claude-gpt');
    expect(configDirFor(cfg, 'claude-d')).toBe('/fake/home/.claude-d');
    expect(cfg.host).toBe('127.0.0.1');
    expect(cfg.port).toBe(7788);
  });

  it('loads the roster from ~/.ccrc/accounts.json, and exposes where it came from', () => {
    const home = mkTmp('cfg-');
    seedRoster(home);
    const cfg = loadConfig({ CCRC_HOME: home });
    expect(cfg.roster.accounts.map((a) => a.id))
      .toEqual(['claude', 'claude-a', 'claude-b', 'gpt', 'claude-d']);
    expect(cfg.accountsPath).toBe(path.join(home, '.ccrc', 'accounts.json'));
    expect(configDirFor(cfg, 'claude')).toBe(path.join(home, '.claude'));
  });

  // The postmortem `configDirFor`'s own docstring names, applied here at the
  // level `loadConfig`'s caller actually sees it: `claude-d` was missing
  // from the map `configDirFor` reads, for its entire life, because that map
  // used to be a hand-typed literal kept BESIDE the roster rather than
  // derived FROM it (`resolve()` in `sessionws.ts` returned null; the client
  // only ever saw "unknown session" — indistinguishable from a reaped one).
  // NOTE what this test does and does not prove: its expectation is derived
  // from `cfg.roster.accounts` itself, the same list it iterates, so on its
  // own it cannot catch a roster member silently missing a mapping (it would
  // pass identically for a roster of any size, including a shrunk one). What
  // it DOES prove is that `configDirFor` resolves EVERY entry the roster
  // claims to have, not merely a hardcoded subset of ids — the fixed
  // five-account SET is pinned separately, by the sibling test above
  // ('loads the roster...'), which is where a 6th account silently missing
  // its mapping would actually be caught.
  it('maps every account the roster declares — an unmapped one is invisible, not loud', () => {
    const home = mkTmp('cfg-');
    seedRoster(home);
    const cfg = loadConfig({ CCRC_HOME: home });
    const mapped = cfg.roster.accounts.map((a) => configDirFor(cfg, a.id));
    expect(mapped).toEqual(cfg.roster.accounts.map((a) => path.join(home, a.configDirSuffix)));
  });

  it('refuses to boot on a malformed roster, naming the remedy', () => {
    const home = mkTmp('cfg-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    writeFileSync(path.join(home, '.ccrc', 'accounts.json'), '{"version":1,"accounts":[]}');
    // Same two-step shape as roster.test.ts's own `refuses %s` table: throws
    // RosterError AND carries a non-empty remedy — `toThrow(RosterError)`
    // alone passed against a mutant that replaced the remedy with `''`.
    expect(() => loadConfig({ CCRC_HOME: home })).toThrow(RosterError);
    try {
      loadConfig({ CCRC_HOME: home });
    } catch (e) {
      expect((e as RosterError).remedy).toBeTruthy();
    }
  });

  // Companion to the malformed-roster case above, on the OTHER side of
  // `loadRoster`'s two try/catches: `'{"version":1,"accounts":[]}'` is valid
  // JSON that `parseRoster` rejects, so it never reaches the `JSON.parse`
  // catch at all. This fixture is invalid JSON itself (an operator's
  // trailing comma after hand-editing the file — the likeliest real-world
  // shape of this failure) so it actually exercises that second arm.
  it('refuses to boot when accounts.json is not valid JSON, naming the remedy', () => {
    const home = mkTmp('cfg-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    writeFileSync(
      path.join(home, '.ccrc', 'accounts.json'),
      '{\n  "version": 1,\n  "accounts": [\n    {"id": "claude"},\n  ]\n}\n',
    );
    expect(() => loadConfig({ CCRC_HOME: home })).toThrow(RosterError);
    try {
      loadConfig({ CCRC_HOME: home });
    } catch (e) {
      expect((e as RosterError).remedy).toBeTruthy();
    }
  });

  it('refuses to boot when accounts.json is absent, rather than running an empty roster', () => {
    const home = mkTmp('cfg-');
    expect(() => loadConfig({ CCRC_HOME: home })).toThrow(/accounts\.json/);
    try {
      loadConfig({ CCRC_HOME: home });
    } catch (e) {
      expect((e as RosterError).remedy).toBeTruthy();
      expect((e as RosterError).remedy).toMatch(/ccrc install/);
    }
  });

  // Finding 2 (fix round 1): MISSING and UNREADABLE must not collapse to the
  // same remedy — a `chmod 000` file plainly EXISTS, and sending the operator
  // to `ccrc install` (which would not touch, let alone fix, a permissions
  // problem) is actively misleading. Root reads through any mode bit, so this
  // cannot discriminate when the suite runs as root (CI does not; the fleet
  // host does not) — same guard, same reasoning, as `coord-token.test.ts`'s
  // identical `chmod 000` case.
  it.skipIf(process.getuid?.() === 0)(
    'refuses to boot with a DISTINCT remedy when accounts.json exists but cannot be read, never claiming ' +
    'it is missing', () => {
      const home = mkTmp('cfg-');
      mkdirSync(path.join(home, '.ccrc'), { recursive: true });
      const p = path.join(home, '.ccrc', 'accounts.json');
      writeFileSync(p, JSON.stringify(DEFAULT_TEST_ROSTER));
      chmodSync(p, 0o000);
      try {
        expect(() => loadConfig({ CCRC_HOME: home })).toThrow(RosterError);
        try {
          loadConfig({ CCRC_HOME: home });
        } catch (e) {
          const err = e as RosterError;
          expect(err.message).not.toMatch(/no account roster at/);
          expect(err.remedy).not.toMatch(/ccrc install/);
          expect(err.remedy).toMatch(/permission/i);
        }
      } finally {
        chmodSync(p, 0o644); // restore — afterAll's recursive rm needs to read/unlink it
      }
    },
  );

  it('derives coordDbPath from CCRC_HOME by default, and honours CCRC_COORD_DB as an override', () => {
    // The precedent this pins is `fleetstate.test.ts`'s `defaultCachePath`
    // check: without an assertion HERE, a rename in `defaultCoordDbPath` (or a
    // typo in the `CCRC_COORD_DB` key) goes green everywhere — no test imports
    // the helper and none asserts `cfg.coordDbPath`.
    expect(loadConfig({ CCRC_HOME: '/fake/home', CCRC_ACCOUNTS: ROSTER_PATH }).coordDbPath)
      .toBe('/fake/home/.ccrc/coord.db');
    expect(loadConfig({
      CCRC_HOME: '/fake/home', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_COORD_DB: '/elsewhere/coord.db',
    }).coordDbPath).toBe('/elsewhere/coord.db');
  });

  it('derives mailTokenPath from CCRC_HOME by default, and honours CCRC_MAIL_TOKEN_PATH as an override', () => {
    // Same precedent as the `coordDbPath` check above, for the same reason:
    // without an assertion HERE, a rename in the `.ccrc/mail.token` literal
    // (or a typo in the `CCRC_MAIL_TOKEN_PATH` key) goes green everywhere —
    // `readMailToken` reads nothing, `mailToken` is `null`, and
    // `checkMailToken(null, …)` accepts every caller. Fix-round finding
    // 4(a): this exact gap was named as the one construct in this task with
    // no test anywhere in the repo.
    expect(loadConfig({ CCRC_HOME: '/fake/home', CCRC_ACCOUNTS: ROSTER_PATH }).mailTokenPath)
      .toBe('/fake/home/.ccrc/mail.token');
    expect(loadConfig({
      CCRC_HOME: '/fake/home', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_MAIL_TOKEN_PATH: '/elsewhere/mail.token',
    }).mailTokenPath).toBe('/elsewhere/mail.token');
  });

  it('honours env overrides', () => {
    const cfg = loadConfig({
      CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_HOST: '203.0.113.7', CCRC_PORT: '9000',
      CCRC_PROJECTS_ROOT: '/data/projects',
    });
    expect(cfg.host).toBe('203.0.113.7');
    expect(cfg.port).toBe(9000);
    expect(cfg.projectsRoot).toBe('/data/projects');
  });

  // Stage 5 (spec §4): a VAPID contact must PARSE, not resolve — and the old
  // default named the reference server box. `localhost` parses everywhere and
  // names nobody's machine.
  it('vapidSubject defaults to mailto:ccrc@localhost, and the env override wins (S5)', () => {
    const cfg = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH });
    expect(cfg.vapidSubject).toBe('mailto:ccrc@localhost');
    expect(loadConfig({
      CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_VAPID_SUBJECT: 'mailto:you@mybox.example.com',
    }).vapidSubject).toBe('mailto:you@mybox.example.com');
  });

  // Stage 3b design D8 (docs/superpowers/specs/2026-08-21-stage3b-exposure-design.md):
  // a bare `CCRC_HOST=` line — exactly how an EnvironmentFile ships a
  // defaulted key — must fall back to loopback, never reach
  // `listen({host: ''})`, which binds EVERY interface: the exact opposite of
  // the loopback confinement the exposure stage's whole premise rests on.
  // Same bug class D-130 closed for CCRC_PORT; every auth key already uses
  // `||` for this reason (config.ts's own docstring at the auth block).
  it('an empty CCRC_HOST falls back to loopback, never a bind-all listen (3b D8)', () => {
    const cfg = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_HOST: '' });
    expect(cfg.host).toBe('127.0.0.1');
  });

  // Spec §2 (docs/superpowers/specs/2026-08-11-ccrc-oss-single-dev-infra-design.md):
  // "the three disagreeing projects-root definitions ($HOME/projects,
  // /data/projects, /srv/projects) reconcile to one
  // configured CCRC_PROJECTS_ROOT" — the agent and ccd already default to
  // `$HOME/projects` (an unconfigured box, e.g. a fresh install); this server
  // default was the lone holdout at `/data/projects`, a path specific to the
  // reference fleet's own volume layout. The live production box is
  // unaffected: its `~/.ccrc/ccrc.env` sets `CCRC_PROJECTS_ROOT` explicitly,
  // so this default is never reached there.
  it('defaults projectsRoot to $HOME/projects when CCRC_PROJECTS_ROOT is unset (spec §2)', () => {
    const cfg = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH });
    expect(cfg.projectsRoot).toBe(path.join('/h', 'projects'));
  });

  it('defaults fleetMode to local with no agent/hetzner config', () => {
    const cfg = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH });
    expect(cfg.fleetMode).toBe('local');
    expect(cfg.agentUrl).toBeNull();
    expect(cfg.agentToken).toBeNull();
    expect(cfg.hetznerToken).toBeNull();
    expect(cfg.fleetServerId).toBeNull();
  });

  it('CCRC_FLEET=remote plus agent/hetzner env vars populate the remote fleet config', () => {
    const cfg = loadConfig({
      CCRC_HOME: '/h',
      CCRC_ACCOUNTS: ROSTER_PATH,
      CCRC_FLEET: 'remote',
      CCRC_AGENT_URL: 'wss://198.51.100.7:7789',
      CCRC_AGENT_TOKEN: 'secret-token',
      CCRC_HETZNER_TOKEN: 'hetzner-secret',
      CCRC_FLEET_SERVER_ID: '12345',
    });
    expect(cfg.fleetMode).toBe('remote');
    expect(cfg.agentUrl).toBe('wss://198.51.100.7:7789');
    expect(cfg.agentToken).toBe('secret-token');
    expect(cfg.hetznerToken).toBe('hetzner-secret');
    expect(cfg.fleetServerId).toBe('12345');
  });

  it('any CCRC_FLEET value other than "remote" stays local', () => {
    const cfg = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_FLEET: 'bogus' });
    expect(cfg.fleetMode).toBe('local');
  });

  // ── the WebAuthn relying party (Task 8) ────────────────────────────────

  it('defaults the relying party to localhost, with the origin built from the SAME port', () => {
    // The default is deliberately one that cannot silently work in production:
    // a credential enrolled under `localhost` is RECORDED with `localhost`
    // (`credentials.ts`), so a box that later gets a real name refuses it
    // loudly ("re-enrol") instead of failing an opaque signature check.
    const cfg = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH });
    expect(cfg.rpId).toBe('localhost');
    expect(cfg.origin).toBe('http://localhost:7788');
    expect(cfg.passkeysPath).toBe(path.join('/h', '.ccrc', 'passkeys.json'));
  });

  it('the default origin follows CCRC_PORT — one port, not two that can drift', () => {
    const cfg = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: '9001' });
    expect(cfg.port).toBe(9001);
    expect(cfg.origin).toBe('http://localhost:9001');
  });

  it('a BARE `CCRC_PORT=` line reads as unset — it must not become port 0 (D-130)', () => {
    // The `||` rule was applied to the three new auth keys and NOT to `port`,
    // from which `origin`'s default derives. `Number('') === 0`, so a bare line
    // used to give `http://localhost:0` — which `new URL` parses and
    // `originProblem` ACCEPTS (loopback host, http scheme), so the boot warning
    // stayed silent while every `/ws/*` upgrade and every non-exempt write was
    // refused for an origin no browser will ever send. A misconfiguration with
    // no red anywhere.
    const cfg = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: '' });
    expect(cfg.port).toBe(7788);
    expect(cfg.origin).toBe('http://localhost:7788');
  });

  it('a nonsense CCRC_PORT falls back rather than carrying NaN into listen()', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const bad of ['abc', '0', '-1', '70000', '80.5', 'NaN']) {
        const cfg = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: bad });
        expect(cfg.port, bad).toBe(7788);
        expect(cfg.origin, bad).toBe('http://localhost:7788');
      }
      // …and a real one still works, so the guard is not refusing everything.
      expect(loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: '443' }).port).toBe(443);
    } finally { warn.mockRestore(); }
  });

  it('SAYS SO when it rejects a CCRC_PORT — the fallback must not be quieter than the crash', () => {
    // The range check is strictly safer than the old `Number(env.CCRC_PORT ??
    // 7788)`, but it is also quieter: `CCRC_PORT=70000` used to reach `listen()`
    // and die with ERR_SOCKET_BAD_PORT, which is ugly and unmissable. Falling
    // back in silence would turn a loud typo into a box listening somewhere
    // nobody asked for — and, because `origin` derives from the same value, one
    // whose every socket and non-exempt write is refused.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: '70000' });
      const said = warn.mock.calls.flat().join(' ');
      expect(said).toContain('CCRC_PORT');
      expect(said).toContain('70000');   // names the value the operator typed
      expect(said).toContain('7788');    // …and what it fell back to

      // ABSENT and EMPTY stay SILENT — 7788 is the right answer for both, and a
      // warning about a key nobody set is noise in every journal on every boot.
      warn.mockClear();
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH });
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: '' });
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: '9001' });
      // NARROWED, deliberately, and this is what it now claims: loadConfig says
      // nothing ABOUT CCRC_PORT for an absent, empty or valid value. It used to
      // assert global silence, which was a stronger claim than the test was
      // written to make and became false the moment `parseRoster` gained a
      // migration warning for a roster that names no exec.provider — which
      // ROSTER_PATH, i.e. DEFAULT_TEST_ROSTER, is. What is NOT lost: the
      // positive half above still pins that a REJECTED port warns and names
      // itself, the value and the fallback, so deleting the warn entirely still
      // reds three assertions.
      //
      // `saidLater`, NOT a second `const said`: `:304` already declares `said`
      // in this same `try { … }` block (opened at `:302`), so re-declaring it
      // is `SyntaxError: Identifier 'said' has already been declared` — which
      // fails the whole FILE to load, not one assertion, and reds
      // `typecheck-tests.test.ts` with TS2451 besides.
      const saidLater = warn.mock.calls.flat().join(' ');
      expect(saidLater).not.toContain('CCRC_PORT');
      expect(saidLater).not.toContain('7788');
    } finally { warn.mockRestore(); }
  });

  it('a rejected CCRC_PORT with a credential\'s shape is named by its key only; an ordinary bad value is still quoted (X5-FU2 item 3)', () => {
    // Built per run: `sk-` and twelve token characters, which the shape half of the answer mask matches.
    const shaped = 'sk-' + randomBytes(6).toString('hex');
    expect(matchesShape(shaped), 'CONTROL: the value has a credential\'s shape').toBe(true);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: shaped }).port).toBe(7788);
      const said = warn.mock.calls.flat().join(' ');
      expect(said).toContain('CCRC_PORT=(a value with a credential\'s shape, not shown) is not a TCP port');
      expect(said).toContain('7788');
      expect(said).not.toContain(shaped.slice(3));   // no part of the token, quoted or not
      // Judged on the whole value: a token that starts before the 40th character and is cut there is withheld too.
      warn.mockClear();
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: `${'9'.repeat(35)}-${shaped}` });
      const cut = warn.mock.calls.flat().join(' ');
      expect(cut).toContain('CCRC_PORT=(a value with a credential\'s shape, not shown) is not a TCP port');
      expect(cut).not.toContain('9'.repeat(35));
      // The whole shape half, escapes stripped: a token split by a terminal escape is withheld, though the raw text
      // matches no shape.
      const split = `sk-abc\x1b[0m${randomBytes(4).toString('hex')}`;
      expect(matchesShape(split), 'CONTROL: the raw text matches no shape').toBe(false);
      expect(SHAPE_MASK.maskDeep(split), 'CONTROL: the shape half alters it').not.toBe(split);
      warn.mockClear();
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: split });
      expect(warn.mock.calls.flat().join(' ')).toContain('CCRC_PORT=(a value with a credential\'s shape, not shown) is not a TCP port');
      // A value longer than a port's few characters that no shape knows is described by its length, never quoted.
      const long = randomBytes(20).toString('hex');
      expect(SHAPE_MASK.maskDeep(long), 'CONTROL: no shape alters it').toBe(long);
      warn.mockClear();
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: long });
      const described = warn.mock.calls.flat().join(' ');
      expect(described).toContain('CCRC_PORT=(a value of 40 characters, not shown) is not a TCP port');
      expect(described).not.toContain(long.slice(0, 9));
      // An ordinary short bad value is quoted, as before; eight characters is the longest quoted.
      warn.mockClear();
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: '7790x' });
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: '7790/tcp' });
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_PORT: '7790/tcp6' });
      const plain = warn.mock.calls.flat().join(' ');
      expect(plain).toContain('CCRC_PORT="7790x" is not a TCP port');
      expect(plain).toContain('CCRC_PORT="7790/tcp" is not a TCP port');
      expect(plain).toContain('CCRC_PORT=(a value of 9 characters, not shown) is not a TCP port');
    } finally { warn.mockRestore(); }
  });

  describe('one printer for a rejected value in a boot warning (wave 128, point 3)', () => {
    const BASE = { CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH };
    // Each of the four keys that quote a rejected value, as a call that returns what the warning said.
    const FOUR: [string, (v: string) => void][] = [
      ['CCRC_DISPATCH_ABANDON_MS', (v) => { dispatchAbandonMsOf(v); }],
      ['CCRC_DEPS_SHED_PER_PASS', (v) => { depsShedConfigOf({ CCRC_DEPS_SHED_PER_PASS: v }); }],
      ['CCRC_WAKE_PRESSURE_GATE', (v) => { wakeGateConfigOf({ CCRC_WAKE_PRESSURE_GATE: v }); }],
      ['CCRC_WAKE_HEADROOM_MIN_GIB', (v) => { wakeGateConfigOf({ CCRC_WAKE_HEADROOM_MIN_GIB: v }); }],
    ];
    const said = (run: () => void): string => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try { run(); return warn.mock.calls.flat().join('\n'); } finally { warn.mockRestore(); }
    };
    // A split token: the raw text matches no shape, the mask (escapes stripped) alters it.
    const splitToken = (): string => `sk-abc\x1b[0m${randomBytes(4).toString('hex')}`;
    // DEL, a C1 control, and a right-to-left override: JSON.stringify prints all three raw.
    // Built from code points, so this file holds no direction mark itself.
    const RLO = String.fromCharCode(0x202e);
    const RAW_CHARS = `a\x7fb\u009bc${RLO}d`;
    const ESCAPED = 'a\\u007fb\\u009bc\\u202ed';

    it.each(FOUR)('%s: a value with a credential\'s shape is named by its key only; an ordinary one is quoted', (key, call) => {
      const shaped = 'sk-' + randomBytes(6).toString('hex');
      const out = said(() => call(shaped));
      expect(out).toContain(`${key}=${MASKED_VALUE} `);
      expect(out).not.toContain(shaped.slice(3));
      // Judged on the whole value: a token that starts before the cut and is cut there is withheld too.
      const cut = said(() => call(`${'9'.repeat(38)}-${shaped}`));
      expect(cut).toContain(`${key}=${MASKED_VALUE} `);
      expect(cut).not.toContain('9'.repeat(38));
      // An OSC closed past the cut hides the token from the whole value's mask; the raw test still finds it there (the `]`
      // is a boundary), so this row holds with or without the cut's test.
      const osc = `zz\x1b]${shaped}${'q'.repeat(30)}\x07tail`;
      expect(SHAPE_MASK.maskDeep(osc), 'CONTROL: the whole value\'s mask does not alter it').toBe(osc);
      const outOsc = said(() => call(osc));
      expect(outOsc).toContain(`${key}=${MASKED_VALUE} `);
      expect(outOsc).not.toContain(shaped.slice(3));
      // Judged on the cut, and ONLY there (review 5703 F3): a token glued to a DCS introducer, closed one character past the
      // cut. The whole value is clean by both tests (the `P` hides the shape's start from the raw test, and the mask strips
      // the closed sequence with the token in it); the cut leaves the sequence open, so its mask finds the token.
      const dcs = `${'x'.repeat(20)}\x1bP${shaped}zz\x1b\\tail`;
      expect(matchesShape(dcs), 'CONTROL: the whole value\'s raw text matches no shape').toBe(false);
      expect(SHAPE_MASK.maskDeep(dcs), 'CONTROL: the whole value\'s mask does not alter it').toBe(dcs);
      expect(SHAPE_MASK.maskDeep(dcs.slice(0, 40)), 'CONTROL: the cut\'s mask alters it').not.toBe(dcs.slice(0, 40));
      const outDcs = said(() => call(dcs));
      expect(outDcs).toContain(`${key}=${MASKED_VALUE} `);
      expect(outDcs).not.toContain(shaped.slice(3));
      // A token that starts inside the first 40 characters and ends outside them is withheld too.
      const tail = said(() => call(`${'9'.repeat(30)}-${shaped}`));
      expect(tail).toContain(`${key}=${MASKED_VALUE} `);
      const split = splitToken();
      expect(matchesShape(split), 'CONTROL: the raw text matches no shape').toBe(false);
      expect(SHAPE_MASK.maskDeep(split), 'CONTROL: the mask alters it').not.toBe(split);
      const outSplit = said(() => call(split));
      expect(outSplit).toContain(`${key}=${MASKED_VALUE} `);
      expect(outSplit).not.toContain(split.slice(-8));
      // Ordinary: quoted as before, to the first 40 characters.
      const plain = 'zz' + 'q'.repeat(60);
      expect(SHAPE_MASK.maskDeep(plain), 'CONTROL: no shape alters it').toBe(plain);
      expect(said(() => call(plain))).toContain(`${key}=${JSON.stringify(plain.slice(0, 40))} `);
    });

    it.each(FOUR)('%s: DEL, a C1 control and a direction mark print escaped, never raw', (key, call) => {
      expect(SHAPE_MASK.maskDeep(RAW_CHARS), 'CONTROL: no shape alters it').toBe(RAW_CHARS);
      const out = said(() => call(RAW_CHARS));
      expect(out).toContain(`${key}="${ESCAPED}" `);
      for (const raw of ['\x7f', '\u009b', RLO]) expect(out).not.toContain(raw);
    });

    // The answer mask leaves a token inside an escape sequence as it is; the raw-text test finds it there (the ruling's either-or).
    const inEscape = (tok: string): Array<[string, string]> => [
      ['an OSC', `\x1b]${tok}\x07`], ['a CSI', `\x1b[${tok}`], ['an APC', `\x1b_${tok}\x1b\\`]];

    it.each(FOUR)('%s: a token inside an OSC, a CSI or an APC is named by its key only; an ordinary escape is quoted', (key, call) => {
      const tok = 'sk-' + randomBytes(6).toString('hex');
      for (const [what, v] of inEscape(tok)) {
        expect(SHAPE_MASK.maskDeep(v), `CONTROL (${what}): the mask leaves it as it is`).toBe(v);
        const out = said(() => call(v));
        expect(out, what).toContain(`${key}=${MASKED_VALUE} `);
        expect(out, what).not.toContain(tok.slice(3));
      }
      // An escape that holds no shape is quoted, escaped, to the first 40 characters.
      const plain = `\x1b]0;title\x07${'w'.repeat(50)}`;
      expect(matchesShape(plain), 'CONTROL: no shape in it').toBe(false);
      expect(said(() => call(plain))).toContain(`${key}=${JSON.stringify(plain.slice(0, 40))} `);
    });

    it('CCRC_PORT: a shaped value the mask catches is withheld, a DEL/C1/mark value prints escaped (and is bounded at 8)', () => {
      expect(said(() => { loadConfig({ ...BASE, CCRC_PORT: splitToken() }); })).toContain(`CCRC_PORT=${MASKED_VALUE} is not a TCP port`);
      const out = said(() => { loadConfig({ ...BASE, CCRC_PORT: `a\x7fb\u009bc${RLO}` }); });
      expect(out).toContain('CCRC_PORT="a\\u007fb\\u009bc\\u202e" is not a TCP port');
      for (const raw of ['\x7f', '\u009b', RLO]) expect(out).not.toContain(raw);
    });

    it('the artifact tier\'s refusal detail withholds a split token and escapes DEL, a C1 control and a direction mark', () => {
      const env = (origin: string) => ({
        ...BASE, CCRC_ARTIFACT_ORIGIN: origin, CCRC_ARTIFACT_CONTENT_ORIGIN: 'http://127.0.0.1:9101', CCRC_ARTIFACT_PORT: '9102',
      });
      const split = splitToken();
      const out = said(() => { loadConfig(env(split)); });
      expect(out).toContain('artifact tier off —');
      expect(out).toContain(`CCRC_ARTIFACT_ORIGIN=${MASKED_VALUE}`);
      expect(out).not.toContain(split.slice(-8));
      const raw = said(() => { loadConfig(env(RAW_CHARS)); });
      expect(raw).toContain(`CCRC_ARTIFACT_ORIGIN="${ESCAPED}"`);
      for (const c of ['\x7f', '\u009b', RLO]) expect(raw).not.toContain(c);
      // A token inside an OSC, a CSI or an APC: the mask leaves it, the raw-text test withholds it.
      const tok = 'sk-' + randomBytes(6).toString('hex');
      for (const [what, v] of inEscape(tok)) {
        const o = said(() => { loadConfig(env(v)); });
        expect(o, what).toContain(`CCRC_ARTIFACT_ORIGIN=${MASKED_VALUE}`);
        expect(o, what).not.toContain(tok.slice(3));
      }
    });
  });

  it('takes CCRC_RP_ID / CCRC_ORIGIN / CCRC_PASSKEYS_PATH as written', () => {
    const cfg = loadConfig({
      CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH,
      CCRC_RP_ID: 'mybox.example.com',
      CCRC_ORIGIN: 'https://fleet.mybox.example.com',
      CCRC_PASSKEYS_PATH: '/elsewhere/keys.json',
    });
    expect(cfg.rpId).toBe('mybox.example.com');
    expect(cfg.origin).toBe('https://fleet.mybox.example.com');
    expect(cfg.passkeysPath).toBe('/elsewhere/keys.json');
  });

  it('a BARE `CCRC_RP_ID=` line reads as unset, not as the empty domain', () => {
    // The house `||` vs `??` rule (`accountsPath`, :185-191): that is exactly
    // how `deploy/ccrc.env.example` ships a key whose default lives in this
    // file. With `??` the ceremony would be handed `rpId: ''`, which every
    // browser refuses with an opaque SecurityError and no server-side trace —
    // and `origin: ''`, which no `clientDataJSON.origin` could ever equal.
    const cfg = loadConfig({
      CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH,
      CCRC_RP_ID: '', CCRC_ORIGIN: '', CCRC_PASSKEYS_PATH: '',
    });
    expect(cfg.rpId).toBe('localhost');
    expect(cfg.origin).toBe('http://localhost:7788');
    expect(cfg.passkeysPath).toBe(path.join('/h', '.ccrc', 'passkeys.json'));
  });

  it('originSet says whether CCRC_ORIGIN was set: true when set, false unset or bare (the one owner of that fact)', () => {
    expect(loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_ORIGIN: 'https://fleet.mybox.example.com' }).originSet).toBe(true);
    expect(loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH }).originSet).toBe(false);
    expect(loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_ORIGIN: '' }).originSet).toBe(false);
  });
});

describe('configDirFor — the ONE place a wrapper becomes a directory', () => {
  it('joins a known wrapper\'s configDirSuffix onto the given home', () => {
    const cfg = loadConfig({ CCRC_HOME: '/fake/home', CCRC_ACCOUNTS: ROSTER_PATH });
    expect(configDirFor(cfg, 'claude-a')).toBe('/fake/home/.claude-a');
    expect(configDirFor(cfg, 'claude-d')).toBe('/fake/home/.claude-d');
  });

  // `SessionRecord.wrapper` is an untrusted string read off disk (this
  // fixture writes `'ghost-wrapper'` on purpose, standing in for a stale or
  // renamed account) — `configDirFor` must answer `undefined`, not throw
  // and not silently build a path under a wrapper that doesn't exist.
  it('answers undefined for a wrapper the roster does not have, rather than fabricating a path', () => {
    const cfg = loadConfig({ CCRC_HOME: '/fake/home', CCRC_ACCOUNTS: ROSTER_PATH });
    expect(configDirFor(cfg, 'ghost-wrapper')).toBeUndefined();
    expect(configDirFor(cfg, '')).toBeUndefined();
  });
});

describe('DEFAULT_TEST_ROSTER', () => {
  // Guards the fixture itself: every other test in this suite that seeds a
  // bare `seedRoster(home)` is trusting this shape to mirror today's five
  // production accounts exactly — a drift here would desync dozens of tests
  // from what it silently changes. Doubly so since Task 6 deleted
  // `shared/api.ts`'s `ACCOUNTS`: this fixture is now the tree's only
  // TypeScript copy of those names, and `single-definition.test.ts`'s roster
  // scanner reads its own hunt list out of it.
  it('mirrors the five production accounts, in roster declaration order', () => {
    expect(DEFAULT_TEST_ROSTER.accounts.map((a) => a.id))
      .toEqual(['claude', 'claude-a', 'claude-b', 'gpt', 'claude-d']);
  });
});

describe('mungePath', () => {
  it('replaces / . _ with - (ccd cmd_swap rule)', () => {
    expect(mungePath('/data/projects/demo-app-ts')).toBe('-data-projects-demo-app-ts');
    expect(mungePath('/data/projects/foo/.claude/worktrees/ui')).toBe('-data-projects-foo--claude-worktrees-ui');
    expect(mungePath('/a/b_c.d')).toBe('-a-b-c-d');
  });
});

// ── design 2026-09-20 (W2): what the update control plane reads from config ──

/** A fixture INSTALLED tree — `<home>/ccrc/ccd/ccrc`, the path `ccrc.service`'s
 *  ExecStart runs from — carrying the two release-source lines the real one
 *  carries, with an INVENTED owner/repo: no TS root may name the real org, and
 *  this suite only needs the shape. */
function plantTree(home: string, body: string): string {
  const p = path.join(home, 'ccrc', 'ccd', 'ccrc');
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, body);
  return p;
}
const TREE_BODY = [
  '#!/usr/bin/env bash',
  '# a fixture ccrc — the release source, as ccd/ccrc spells it',
  'CCRC_RELEASE_OWNER="example-owner"',
  'CCRC_RELEASE_REPO="example-repo"',
  'base="https://github.com/$CCRC_RELEASE_OWNER/$CCRC_RELEASE_REPO/releases"',
  '',
].join('\n');

describe('deriveRole — the server\'s own role (D-3174)', () => {
  // `ccrc.service` reads `~/.ccrc/ccrc.env` as its first EnvironmentFile, and
  // `_inst_env` writes `CCRC_ROLE=<role>` into that file's first write — so a
  // recorded role is already in process.env. A box `deploy.sh` seeded (the
  // example file's bare `CCRC_ROLE=` line) records none, and derives.
  it.each(['server', 'fleet', 'both'] as const)('a recorded %s wins in either fleet mode', (r) => {
    expect(deriveRole({ CCRC_ROLE: r }, 'remote')).toEqual({ role: r, roleSource: 'recorded' });
    expect(deriveRole({ CCRC_ROLE: r }, 'local')).toEqual({ role: r, roleSource: 'recorded' });
  });

  it('absent: remote mode is the server box, local mode is the single box', () => {
    expect(deriveRole({}, 'remote')).toEqual({ role: 'server', roleSource: 'derived-absent' });
    expect(deriveRole({}, 'local')).toEqual({ role: 'both', roleSource: 'derived-absent' });
  });

  it('a BARE `CCRC_ROLE=` line is absent, not a role named the empty string', () => {
    expect(deriveRole({ CCRC_ROLE: '' }, 'remote')).toEqual({ role: 'server', roleSource: 'derived-absent' });
  });

  it.each(['SERVER', 'server ', 'agent', 'both,server'])('an out-of-vocabulary %j derives — and says INVALID, never absent', (raw) => {
    // The two are different remedies: absent = record a role; invalid = fix a typo.
    expect(deriveRole({ CCRC_ROLE: raw }, 'remote')).toEqual({ role: 'server', roleSource: 'derived-invalid' });
    expect(deriveRole({ CCRC_ROLE: raw }, 'local')).toEqual({ role: 'both', roleSource: 'derived-invalid' });
  });

  it('loadConfig carries both, from CCRC_ROLE and CCRC_FLEET', () => {
    const derived = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_FLEET: 'remote' });
    expect([derived.role, derived.roleSource]).toEqual(['server', 'derived-absent']);
    const recorded = loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_FLEET: 'remote', CCRC_ROLE: 'both' });
    expect([recorded.role, recorded.roleSource]).toEqual(['both', 'recorded']);
    expect(loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH }).role).toBe('both');
  });

  // `roleSource`'s one reader: without it a derived role is visible nowhere —
  // `NodeWire` carries the role, never where it came from.
  it('derivedRoleNote: a recorded role says nothing; a derived one names absent or invalid, the role and the mode', () => {
    expect(derivedRoleNote({ role: 'fleet', roleSource: 'recorded', fleetMode: 'remote' })).toBeNull();
    expect(derivedRoleNote({ role: 'server', roleSource: 'derived-absent', fleetMode: 'remote' })).toBe(
      'ccrc-server: CCRC_ROLE is absent in the environment — this box\'s role reads server (derived from CCRC_FLEET=remote)');
    expect(derivedRoleNote({ role: 'both', roleSource: 'derived-invalid', fleetMode: 'local' })).toBe(
      'ccrc-server: CCRC_ROLE is invalid in the environment — this box\'s role reads both (derived from CCRC_FLEET=local)');
    expect(derivedRoleNote(loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_ROLE: 'both' }))).toBeNull();
    expect(derivedRoleNote(loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_ROLE: 'agent' })))
      .toBe('ccrc-server: CCRC_ROLE is invalid in the environment — this box\'s role reads both (derived from CCRC_FLEET=local)');
  });

  it('index.ts says it once at boot, on the booted config — the note has a reader', () => {
    const src = readFileSync(path.join(REPO, 'server', 'src', 'index.ts'), 'utf8');
    expect(src).toMatch(/^import \{ derivedRoleNote, loadConfig \} from '\.\/config\.js';$/m);
    expect(src.match(/\bderivedRoleNote\(/g) ?? [], 'called exactly once').toHaveLength(1);
    expect(src).toMatch(/^const roleNote = derivedRoleNote\(cfg\);\nif \(roleNote !== null\) console\.warn\(roleNote\);$/m);
  });
});

describe('the release source — read from the INSTALLED tree, env override when both are set (D-3175)', () => {
  it('parses the two lines, each exactly once', () => {
    expect(parseReleaseSource(TREE_BODY)).toEqual({ owner: 'example-owner', repo: 'example-repo' });
    expect(parseReleaseSource(TREE_BODY.replace('example-repo', 'my.repo_2'))).toEqual({ owner: 'example-owner', repo: 'my.repo_2' });
  });

  it.each([
    ['no repo line', TREE_BODY.replace(/^CCRC_RELEASE_REPO=.*$/m, '')],
    ['no owner line', TREE_BODY.replace(/^CCRC_RELEASE_OWNER=.*$/m, '')],
    ['the owner twice', `${TREE_BODY}CCRC_RELEASE_OWNER="other-owner"\n`],
    ['an indented assignment only', TREE_BODY.replace(/^CCRC_RELEASE_OWNER=/m, '  CCRC_RELEASE_OWNER=')],
    ['an unquoted value', TREE_BODY.replace('"example-owner"', 'example-owner')],
    ['a slash in a value', TREE_BODY.replace('example-repo', 'a/b')],
    ['a value of two dots', TREE_BODY.replace('example-repo', '..')],
    ['a value of one dot', TREE_BODY.replace('example-owner', '.')],
    ['a 101-character value', TREE_BODY.replace('example-repo', 'r'.repeat(101))],
    ['a CRLF line', TREE_BODY.replace('"example-owner"\n', '"example-owner"\r\n')],
    ['an empty file', ''],
  ])('refuses %s — null, never a guess', (_label, body) => {
    expect(parseReleaseSource(body)).toBeNull();
  });

  it('the REAL ccd/ccrc parses, and agrees with install.sh — without this file spelling the org', () => {
    const real = parseReleaseSource(readFileSync(path.join(REPO, 'ccd', 'ccrc'), 'utf8'));
    expect(real, 'ccd/ccrc no longer carries exactly one release-source pair this parser accepts').not.toBeNull();
    expect(real).toEqual(parseReleaseSource(readFileSync(path.join(REPO, 'install.sh'), 'utf8')));
  });

  it('reads the installed tree by default', () => {
    const home = mkTmp('cfg-release-');
    const p = plantTree(home, TREE_BODY);
    expect(readReleaseSource({}, p)).toEqual({ ok: true, owner: 'example-owner', repo: 'example-repo', from: 'tree' });
  });

  it('BOTH env keys override the tree — and need no tree at all', () => {
    const home = mkTmp('cfg-release-');
    const p = plantTree(home, TREE_BODY);
    const env = { CCRC_RELEASE_OWNER: 'fork-owner', CCRC_RELEASE_REPO: 'fork-repo' };
    expect(readReleaseSource(env, p)).toEqual({ ok: true, owner: 'fork-owner', repo: 'fork-repo', from: 'env' });
    expect(readReleaseSource(env, path.join(home, 'nope', 'ccrc'))).toEqual({ ok: true, owner: 'fork-owner', repo: 'fork-repo', from: 'env' });
  });

  it('ONE env key set is ignored — the tree decides, including its failure', () => {
    const home = mkTmp('cfg-release-');
    const p = plantTree(home, TREE_BODY);
    expect(readReleaseSource({ CCRC_RELEASE_OWNER: 'fork-owner' }, p))
      .toEqual({ ok: true, owner: 'example-owner', repo: 'example-repo', from: 'tree' });
    expect(readReleaseSource({ CCRC_RELEASE_REPO: 'fork-repo', CCRC_RELEASE_OWNER: '' }, p))
      .toEqual({ ok: true, owner: 'example-owner', repo: 'example-repo', from: 'tree' });
    const missing = path.join(home, 'nope', 'ccrc');
    expect(readReleaseSource({ CCRC_RELEASE_OWNER: 'fork-owner' }, missing)).toEqual({ ok: false, why: 'tree-absent', path: missing });
  });

  it('both env keys set with a value that is not a plain name REFUSES — never silently falls back to the tree', () => {
    const home = mkTmp('cfg-release-');
    const p = plantTree(home, TREE_BODY);
    expect(readReleaseSource({ CCRC_RELEASE_OWNER: 'fork-owner', CCRC_RELEASE_REPO: '../x' }, p))
      .toEqual({ ok: false, why: 'env-malformed', path: null });
    expect(readReleaseSource({ CCRC_RELEASE_OWNER: '..', CCRC_RELEASE_REPO: 'fork-repo' }, p))
      .toEqual({ ok: false, why: 'env-malformed', path: null });
  });

  it('keeps ABSENT, UNREADABLE and MALFORMED apart — three remedies, three words', () => {
    const home = mkTmp('cfg-release-');
    const missing = path.join(home, 'ccrc', 'ccd', 'ccrc');
    expect(readReleaseSource({}, missing)).toEqual({ ok: false, why: 'tree-absent', path: missing });
    const dir = path.join(home, 'as-a-dir');
    mkdirSync(dir, { recursive: true });
    expect(readReleaseSource({}, dir)).toEqual({ ok: false, why: 'tree-unreadable', path: dir });
    const p = plantTree(home, '#!/usr/bin/env bash\necho no release source here\n');
    expect(readReleaseSource({}, p)).toEqual({ ok: false, why: 'tree-malformed', path: p });
  });

  // Root reads through any mode bit — `accounts.json`'s identical guard above.
  it.skipIf(process.getuid?.() === 0)('a tree that exists but cannot be read is UNREADABLE, never absent', () => {
    const home = mkTmp('cfg-release-');
    const p = plantTree(home, TREE_BODY);
    chmodSync(p, 0o000);
    try {
      expect(readReleaseSource({}, p)).toEqual({ ok: false, why: 'tree-unreadable', path: p });
    } finally {
      chmodSync(p, 0o644);
    }
  });

  it('loadConfig reads <home>/ccrc/ccd/ccrc, and a box with no tree still boots', () => {
    const home = mkTmp('cfg-release-');
    seedRoster(home);
    plantTree(home, TREE_BODY);
    const cfg = loadConfig({ CCRC_HOME: home });
    expect(cfg.installedCcrcPath).toBe(path.join(home, 'ccrc', 'ccd', 'ccrc'));
    expect(cfg.releaseSource).toEqual({ ok: true, owner: 'example-owner', repo: 'example-repo', from: 'tree' });
    expect(loadConfig({ CCRC_HOME: '/fake/home', CCRC_ACCOUNTS: ROSTER_PATH }).releaseSource)
      .toEqual({ ok: false, why: 'tree-absent', path: '/fake/home/ccrc/ccd/ccrc' });
  });
});

describe('ccrcDir and the two update knobs', () => {
  it('derive from CCRC_HOME, with the documented defaults', () => {
    const cfg = loadConfig({ CCRC_HOME: '/fake/home', CCRC_ACCOUNTS: ROSTER_PATH });
    expect(cfg.ccrcDir).toBe('/fake/home/.ccrc');
    expect(cfg.releaseApiUrl).toBe(DEFAULT_RELEASE_API_URL);
    expect(DEFAULT_RELEASE_API_URL).toBe('https://api.github.com');
    expect(cfg.updateDeadlineMs).toBe(DEFAULT_UPDATE_DEADLINE_MS);
    expect(DEFAULT_UPDATE_DEADLINE_MS).toBe(15 * 60_000);
  });

  it('CCRC_RELEASE_API_URL overrides, a trailing slash trimmed; a bare line or bare slashes is unset', () => {
    const at = (v: string): string =>
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_RELEASE_API_URL: v }).releaseApiUrl;
    expect(at('http://127.0.0.1:9999')).toBe('http://127.0.0.1:9999');
    expect(at('http://127.0.0.1:9999/')).toBe('http://127.0.0.1:9999');
    expect(at('https://mirror.example.com/api//')).toBe('https://mirror.example.com/api');
    expect(at('')).toBe(DEFAULT_RELEASE_API_URL);
    expect(at('///')).toBe(DEFAULT_RELEASE_API_URL);
  });

  it('CCRC_UPDATE_DEADLINE_MS takes a positive integer; anything else is the default', () => {
    const at = (v: string): number =>
      loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, CCRC_UPDATE_DEADLINE_MS: v }).updateDeadlineMs;
    expect(at('60000')).toBe(60_000);
    for (const bad of ['', 'abc', '0', '-1', '1.5', 'Infinity']) {
      expect(at(bad), JSON.stringify(bad)).toBe(DEFAULT_UPDATE_DEADLINE_MS);
    }
  });
});

// D-7278: the deps-shed arm's three server thresholds are deployment config with neutral defaults (the operator rule of
// 2026-10-28: ccrc code is never machine-specific). A value that is not a positive whole number falls back, saying so.
describe('the deps-shed thresholds (D-7278)', () => {
  const HOUR = 3_600_000;
  const cfgOf = (extra: Record<string, string>) => loadConfig({ CCRC_HOME: '/h', CCRC_ACCOUNTS: ROSTER_PATH, ...extra });
  it('defaults: 24 hours, parked runs never, one row a pass', () => {
    expect(cfgOf({}).depsShed).toEqual({ afterMs: 24 * HOUR, parkedAfterMs: null, perPass: 1 });
  });
  it('each key is read', () => {
    expect(cfgOf({ CCRC_DEPS_SHED_AFTER_HOURS: '48', CCRC_DEPS_SHED_PARKED_AFTER_HOURS: '72', CCRC_DEPS_SHED_PER_PASS: '3' }).depsShed)
      .toEqual({ afterMs: 48 * HOUR, parkedAfterMs: 72 * HOUR, perPass: 3 });
  });
  it('an empty line is unset, silently; anything else that is not a positive whole number falls back with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(cfgOf({ CCRC_DEPS_SHED_AFTER_HOURS: '', CCRC_DEPS_SHED_PARKED_AFTER_HOURS: '', CCRC_DEPS_SHED_PER_PASS: '' }).depsShed)
        .toEqual({ afterMs: 24 * HOUR, parkedAfterMs: null, perPass: 1 });
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('DEPS_SHED'))).toEqual([]);
      for (const bad of ['0', '-1', '1.5', 'abc', '1e3', ' 5', '99999999999']) {
        warn.mockClear();
        expect(cfgOf({ CCRC_DEPS_SHED_AFTER_HOURS: bad, CCRC_DEPS_SHED_PARKED_AFTER_HOURS: bad, CCRC_DEPS_SHED_PER_PASS: bad }).depsShed, bad)
          .toEqual({ afterMs: 24 * HOUR, parkedAfterMs: null, perPass: 1 });
        expect(warn.mock.calls.filter((c) => String(c[0]).includes('DEPS_SHED')).length, bad).toBe(3);
      }
    } finally {
      warn.mockRestore();
    }
  });
});

describe('the coordinator review-cap lift is always on (D-8165)', () => {
  it('the config has no switch for it, and a box whose ccrc.env still sets the retired key loads quietly and unchanged', () => {
    const home = mkTmp('ccrc-cfg-rclift-');
    seedRoster(home);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const plain = loadConfig({ CCRC_HOME: home });
      expect(Object.keys(plain)).not.toContain('reviewCapCoordLift');
      for (const raw of ['on', 'off', 'nope', '']) {
        expect(loadConfig({ CCRC_HOME: home, CCRC_REVIEW_CAP_COORD_LIFT: raw }), raw).toEqual(plain);
      }
      expect(warn.mock.calls.flat().join(' ')).not.toContain('REVIEW_CAP_COORD_LIFT');
    } finally {
      warn.mockRestore();
    }
  });
});
