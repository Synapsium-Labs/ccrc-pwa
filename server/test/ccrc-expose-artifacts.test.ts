// `ccrc expose artifacts`, step 1: the bash mirror of the artifact tier's site rule and config decision. `ccd/ccrc`'s
// `_art_site_problem` and `_art_config` must refuse exactly what `server/src/artifacts/policy.ts` refuses and accept exactly
// what it accepts, so the `expose artifacts` arm and doctor's check (the next steps) never write or bless a set the server
// would turn off at boot. This file proves it from the ONE table both read, `fixtures/artifact-site-rule.json`: that the
// accept list in the bash is the table's, and that every site and config case in the table answers the same in bash.
// `artifacts-config.test.ts` runs the same table against the TypeScript.
//
// ── HOW THE FIXTURE CONTAINS IT (ccrc-expose.test.ts's harness) ───────────
//  1. HOME is a throwaway `mkTmp` directory, and bash runs with it as cwd. The mirror reads and writes no file and names
//     no external binary; the one process only sources `ccd/ccrc` and loops over an input file kept in that HOME.
//  2. `ghContainedEnv` (with `net`) plants the poisoned `gh`, `ssh`, `scp` and `curl` and the fixture user bus, and `curl`
//     and `systemctl` are poisoned beside it in the same form `ccrc-expose.test.ts` writes them, so a stray call from
//     the sourced file could neither reach a server nor the box's systemd. The teardown fails the test if one was met.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pty from 'node-pty';
import { mkTmp } from './tmpHelpers.js';
import { ghContainedEnv } from './ccdWsHelpers.js';
import { ledgerHitLine, takeExpectedPoison } from './containedTools.js';
import { plantConsoleUnit } from './authFixtures.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const CCRC_SRC = path.resolve(REPO, 'ccd', 'ccrc');

/** bash's absolute path, resolved once under this process's real PATH. */
const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();

const genLabel = (): string => 't' + randomBytes(6).toString('hex');

/** Whether en_US.UTF-8 is installed: `locale -a` spells it en_US.utf8 on glibc and en_US.UTF-8 on macOS. */
const HAS_EN_US = (spawnSync('locale', ['-a'], { encoding: 'utf8' }).stdout ?? '').split('\n')
  .some((l: string): boolean => l.trim().toLowerCase().replace('-', '') === 'en_us.utf8');

interface SiteCheck { console: string; host: string; accepted: boolean; detailHas?: string[]; detailLacks?: string[] }
interface SiteCase { case: string; checks: SiteCheck[] }
interface ConfigEnv { origin?: string; content?: string; port?: string; exposeMode?: string }
interface ConfigCheck {
  console: string; consolePort: number; env: ConfigEnv; state: 'on' | 'off';
  why?: string; detailHas?: string[]; detailLacks?: string[]; hosts?: { artifact: string; content: string };
}
interface ConfigCase { describe?: string; case: string; checks: ConfigCheck[] }
interface Table { about: string; acceptList: string[]; siteCases: SiteCase[]; configCases: ConfigCase[] }

const table = JSON.parse(readFileSync(join(here, 'fixtures', 'artifact-site-rule.json'), 'utf8')) as Table;

/** One check with its placeholders filled: `{a}` to `{d}` are labels drawn fresh for this check (one label per token within
 *  it), `{A}` is `{a}` in upper case. The JSON text is substituted whole, then parsed back. */
function fresh<T>(check: T): T {
  const labels: Record<string, string> = { a: genLabel(), b: genLabel(), c: genLabel(), d: genLabel() };
  const text = JSON.stringify(check).replace(/\{([a-dA-D])\}/g,
    (_m: string, k: string): string => (k === k.toLowerCase() ? labels[k]! : labels[k.toLowerCase()]!.toUpperCase()));
  return JSON.parse(text) as T;
}

/** The env of the fixture box: contained like `ccrc-expose.test.ts`'s own, with its `curl` and `systemctl` poisons. */
function fixtureEnv(home: string): NodeJS.ProcessEnv {
  const e = ghContainedEnv(home, { ...process.env, HOME: home }, { net: true });
  for (const [name, says] of [
    ['curl', 'ccrc tests must never reach a real server'],
    ['systemctl', 'ccrc tests must never touch this box\'s real systemd'],
  ] as const) {
    writeFileSync(join(home, '.local', 'bin', name),
      `#!/bin/sh\nprintf '%s\\n' "$*" >> "$HOME/${name}-poison"\n${ledgerHitLine(`${name}-poison`)}\n`
      + `echo "${says}" >&2\nexit 97\n`, { mode: 0o755 });
  }
  return e;
}

/** Every line of the driver is one check; fields are cut by parameter expansion because a tab is IFS whitespace, which
 *  `read` would collapse, losing an empty field. */
const DRIVER = [
  'source "$1"',
  'while IFS= read -r line; do',
  '  f=(); rest="$line$TAB"',
  '  while [[ -n $rest ]]; do f+=("${rest%%"$TAB"*}"); rest=${rest#*"$TAB"}; done',
  '  if [[ ${f[0]} == site ]]; then',
  '    if p=$(_art_site_problem "${f[1]}" "${f[2]}"); then echo accepted; else printf "refused\\t%s\\n" "$p"; fi',
  '  else',
  '    ART_STATE="" ART_DETAIL="" ART_HOST="" ART_CONTENT_HOST=""',
  '    _art_config "${f[1]}" "${f[2]}" "${f[3]}" "${f[4]}" "${f[5]}" "${f[6]}"',
  '    printf "%s\\t%s\\t%s\\t%s\\n" "$ART_STATE" "$ART_DETAIL" "$ART_HOST" "$ART_CONTENT_HOST"',
  '  fi',
  'done < "$2"',
].join('\n');

type Planned =
  | { kind: 'site'; check: SiteCheck }
  | { kind: 'config'; check: ConfigCheck };

describe('ccrc expose artifacts: the bash site rule mirrors the server\'s', () => {
  it('site rule: the bash accept list is the table\'s', () => {
    const lines = readFileSync(CCRC_SRC, 'utf8').split('\n')
      .map((l: string): RegExpExecArray | null => /^_ART_PUBLIC_SUFFIXES='([^']*)'$/.exec(l))
      .filter((m: RegExpExecArray | null): m is RegExpExecArray => m !== null);
    expect(lines).toHaveLength(1);
    expect(lines[0]![1]!.split(' ')).toEqual(table.acceptList);
  });

  /** Every check of the table through the bash mirror, in one process under the given LC_ALL. */
  const tableAnswersSameInBash = (lcAll: string): void => {
    const planned: Planned[] = [
      ...table.siteCases.flatMap((sc: SiteCase): Planned[] =>
        sc.checks.map((c: SiteCheck): Planned => ({ kind: 'site', check: fresh(c) }))),
      ...table.configCases.flatMap((cc: ConfigCase): Planned[] =>
        cc.checks.map((c: ConfigCheck): Planned => ({ kind: 'config', check: fresh(c) }))),
    ];
    const input = planned.map((p: Planned): string => (p.kind === 'site'
      ? ['site', p.check.console, p.check.host]
      : ['config', p.check.console, String(p.check.consolePort), p.check.env.origin ?? '', p.check.env.content ?? '',
        p.check.env.port ?? '', p.check.env.exposeMode ?? '']).join('\t')).join('\n') + '\n';

    const home = mkTmp('artbash-');
    const inputPath = join(home, 'artifact-checks.tsv');
    writeFileSync(inputPath, input);
    const r = spawnSync(BASH, ['-c', DRIVER, '_', CCRC_SRC, inputPath], {
      env: { ...fixtureEnv(home), TAB: '\t', LC_ALL: lcAll }, cwd: home, encoding: 'utf8',
    });
    expect(r.stderr, 'bash stderr').toBe('');
    expect(r.status, 'bash exit code').toBe(0);

    const out = r.stdout.split('\n');
    out.pop(); // the newline after the last line
    expect(out, 'one result line per check').toHaveLength(planned.length);

    planned.forEach((p: Planned, i: number): void => {
      const msg = JSON.stringify(p.check);
      const cols = out[i]!.split('\t');
      if (p.kind === 'site') {
        const c = p.check;
        expect(cols[0] === 'accepted', msg).toBe(c.accepted);
        const problem = cols[1] ?? '';
        for (const w of c.detailHas ?? []) expect(problem, msg).toContain(w);
        for (const w of c.detailLacks ?? []) expect(problem, msg).not.toContain(w);
        return;
      }
      const c = p.check;
      const [state, detail, host, contentHost] = [cols[0] ?? '', cols[1] ?? '', cols[2] ?? '', cols[3] ?? ''];
      expect(state === 'on' ? 'on' : 'off', msg).toBe(c.state);
      if (c.state === 'on') {
        if (c.hosts) {
          expect(host, msg).toBe(c.hosts.artifact);
          expect(contentHost, msg).toBe(c.hosts.content);
        }
        return;
      }
      expect(state, msg).toBe(c.why);
      for (const w of c.detailHas ?? []) expect(detail, msg).toContain(w);
      for (const w of c.detailLacks ?? []) expect(detail, msg).not.toContain(w);
    });
  };

  it('site rule: every table case answers the same in bash', () => tableAnswersSameInBash('C'));

  // A UTF-8 LC_ALL, as an ssh session may forward one: under it a bracket range like [a-z] can match letters outside
  // ASCII, so the mirror pins its own collation. Where the locale is not installed, bash falls back to C and also warns
  // on stderr (`setlocale: LC_ALL: cannot change locale`) at start and each time a function's `local LC_ALL=C` unwinds,
  // so the case would test nothing and fail on the warning: it is skipped there, by a probe of `locale -a` (review 4022 F6).
  it.skipIf(!HAS_EN_US)('site rule: every table case answers the same in bash under en_US.UTF-8 (skipped where that locale is not installed)',
    () => tableAnswersSameInBash('en_US.UTF-8'));
});

// ── the arm itself: `ccrc expose artifacts` ───────────────────────────────
// The harness is `ccrc-expose.test.ts`'s in the same form (that file stays unedited): a fixture HOME, `ccrc` through a
// symlink in a deployed-box tree, a pty for the prompts, and `curl` poisoned. Every artifacts-arm run below is under a
// RECORDER for `systemctl` and `launchctl` (argv and the run's own `XDG_RUNTIME_DIR`, one line per call), never the
// poison. A console-arm run used only to seed a box may run under the poison, with the existing file's allowance.

const TOKEN = 'fixture-duckdns-token-9c2e41';   // a FIXTURE value, never a real credential
const IP_ADDR = '198.51.100.7';                 // TEST-NET-2
const BIND = '203.0.113.9';                     // TEST-NET-3
const FORCE_LINUX = { OSTYPE: 'linux-gnu' };
const FORCE_DARWIN = { OSTYPE: 'darwin23' };
const HEADER = "# ccrc exposure config — regenerated by 'ccrc expose'; delete it to go dark.";

const ccrcIn = (home: string): string => join(home, 'ccrc', 'ccd', 'ccrc');
const exposurePath = (home: string): string => join(home, '.ccrc', 'exposure.env');
const caddyfilePath = (home: string): string => join(home, '.ccrc', 'Caddyfile');
const bytesAt = (p: string): string | null => (existsSync(p) ? readFileSync(p, 'utf8') : null);
const ccrcDirEntries = (home: string): string[] =>
  (existsSync(join(home, '.ccrc')) ? readdirSync(join(home, '.ccrc')).sort() : []);

/** The three console-only exposure files, in the exact bytes `_exp_env_write` writes. */
const duckdnsEnv = (sub: string, bind = ''): string => [
  HEADER, `CCRC_ORIGIN=https://${sub}.duckdns.org`, `CCRC_RP_ID=${sub}.duckdns.org`, 'CCRC_AUTH=on',
  ...(bind ? [`CCRC_CADDY_BIND=${bind}`] : []),
  'CCRC_DDNS_PROVIDER=duckdns', `CCRC_DDNS_DOMAIN=${sub}.duckdns.org`, `CCRC_DDNS_TOKEN=${TOKEN}`,
].join('\n') + '\n';
const byoEnv = (origin: string, rpid: string): string =>
  [HEADER, `CCRC_ORIGIN=${origin}`, `CCRC_RP_ID=${rpid}`, 'CCRC_AUTH=on'].join('\n') + '\n';
const ipEnv = (addr: string): string =>
  [HEADER, `CCRC_ORIGIN=https://${addr}`, 'CCRC_AUTH=on', 'CCRC_EXPOSE_MODE=ip', `CCRC_EXPOSE_ADDR=${addr}`].join('\n') + '\n';
/** The artifact tier's three keys, as the file's last three lines. */
const artKeys = (a: string, c: string, port = 7790): string =>
  [`CCRC_ARTIFACT_ORIGIN=${a}`, `CCRC_ARTIFACT_CONTENT_ORIGIN=${c}`, `CCRC_ARTIFACT_PORT=${port}`].join('\n') + '\n';
/** The duckdns file with its artifact names: the updater's list gains both labels, console first. */
const duckdnsArtEnv = (sub: string, a: string, c: string, bind = ''): string =>
  duckdnsEnv(sub, bind).replace(`CCRC_DDNS_DOMAIN=${sub}.duckdns.org`,
    `CCRC_DDNS_DOMAIN=${sub}.duckdns.org,${a}.duckdns.org,${c}.duckdns.org`)
  + artKeys(`https://${a}.duckdns.org`, `https://${c}.duckdns.org`);

/** The console's block, exactly as the console-only Caddyfile is. */
const caddyfile = (host: string, bind = ''): string =>
  `${host} {\n${bind ? `    bind ${bind}\n` : ''}    reverse_proxy 127.0.0.1:7788\n}\n`;
const ipCaddyfile = (addr: string): string => `https://${addr} {\n    tls internal\n    reverse_proxy 127.0.0.1:7788\n}\n`;
/** The global options block: the log filter, in tabs. */
const LOG_BLOCK = [
  '{', '\tlog default {', '\t\toutput stderr', '\t\tformat filter {', '\t\t\twrap json', '\t\t\tfields {',
  '\t\t\t\trequest>uri delete', '\t\t\t\trequest>headers delete', '\t\t\t}', '\t\t}', '\t\tlevel INFO', '\t}', '}',
].join('\n') + '\n\n';
const artBlock = (aHost: string, cHost: string, bind = '', port = 7790): string =>
  `\n${aHost}, ${cHost} {\n${bind ? `    bind ${bind}\n` : ''}    reverse_proxy 127.0.0.1:${port}\n}\n`;
const artCaddyfile = (host: string, aHost: string, cHost: string, bind = ''): string =>
  LOG_BLOCK + caddyfile(host, bind) + artBlock(aHost, cHost, bind);

/** A box with the tree `ccrc expose` needs (`deploy/systemd` linked, for the console arm's updater units). */
function box(prefix: string): string {
  const home = mkTmp(prefix);
  mkdirSync(join(home, 'ccrc', 'ccd'), { recursive: true });
  symlinkSync(CCRC_SRC, join(home, 'ccrc', 'ccd', 'ccrc'));
  mkdirSync(join(home, 'ccrc', 'deploy'), { recursive: true });
  symlinkSync(join(REPO, 'deploy', 'systemd'), join(home, 'ccrc', 'deploy', 'systemd'));
  return home;
}

interface RunOpts { rec?: 'ok' | 'fail'; extra?: Record<string, string> }
interface Result { code: number; stdout: string; stderr: string }

/** The run's env: contained, with `systemctl` and `launchctl` as recorders (`rec`) or `systemctl` as the poison. The run's
 *  own `XDG_RUNTIME_DIR` and bus address are removed, so a call that logs one set it itself. */
function env(home: string, opts: RunOpts): NodeJS.ProcessEnv {
  const e = ghContainedEnv(home, { ...process.env, HOME: home }, { net: true });
  const poison = (name: string, says: string): void => writeFileSync(join(home, '.local', 'bin', name),
    `#!/bin/sh\nprintf '%s\\n' "$*" >> "$HOME/${name}-poison"\n${ledgerHitLine(`${name}-poison`)}\n`
    + `echo "${says}" >&2\nexit 97\n`, { mode: 0o755 });
  poison('curl', 'ccrc tests must never reach a real server');
  if (opts.rec) {
    for (const name of ['systemctl', 'launchctl']) {
      writeFileSync(join(home, '.local', 'bin', name),
        `#!/bin/sh\nprintf '%s XDG=%s\\n' "$*" "\${XDG_RUNTIME_DIR-unset}" >> "$HOME/${name}-calls"\n`
        + `exit ${opts.rec === 'ok' ? 0 : 1}\n`, { mode: 0o755 });
    }
  } else {
    poison('systemctl', 'ccrc tests must never touch this box\'s real systemd');
  }
  for (const k of ['CCRC_ADDR', 'CCRC_HEALTH_TIMEOUT', 'CCRC_DOCTOR_GH_TIMEOUT', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS']) delete e[k];
  return { ...e, ...(opts.extra ?? {}) };
}

/** What a recorder saw: one line per call, or none. */
const calls = (home: string, name: 'systemctl' | 'launchctl'): string[] => {
  const p = join(home, `${name}-calls`);
  return existsSync(p) ? readFileSync(p, 'utf8').split('\n').filter(Boolean) : [];
};

/** The poison runs meet `daemon-reload` and `enable --now` by design (no session bus): both runners take them. */
const DEGRADED_SYSTEMCTL = /^--user (?:daemon-reload|enable --now [A-Za-z0-9@._-]+|is-active [A-Za-z0-9@._-]+)$/;

function runPiped(home: string, args: string[], opts: RunOpts = { rec: 'ok', extra: FORCE_LINUX }): Result {
  const r = spawnSync(BASH, [ccrcIn(home), ...args], { env: env(home, opts), encoding: 'utf8', input: '' });
  takeExpectedPoison(home, 'systemctl', DEGRADED_SYSTEMCTL);
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

const PROMPTS = new RegExp('(DuckDNS subdomain|DuckDNS token|Public origin|Passkey rp id|Address for caddy to bind'
  + '|Artifact host DuckDNS label|Content host DuckDNS label)', 'g');

/** `ccrc expose <args>` on a real terminal, typing `entries` at the prompts, one per prompt seen. */
function runTty(home: string, args: string[], entries: string[], opts: RunOpts = { rec: 'ok', extra: FORCE_LINUX }): Promise<Result> {
  return runOnTty(home, ['expose', ...args], entries, opts);
}

/** `ccrc <argv>` on a real terminal. CLAUDECODE, TMUX and TMUX_PANE are removed, as `ccrc-auth.test.ts` removes them, so
 *  the operator-only verb `ccrc auth` gets past its speed bumps when this suite itself runs inside a session. */
function runOnTty(home: string, argv: string[], entries: string[], opts: RunOpts): Promise<Result> {
  const e = env(home, opts);
  for (const k of ['CLAUDECODE', 'TMUX', 'TMUX_PANE']) delete e[k];
  return new Promise((resolve) => {
    const p = pty.spawn(BASH, [ccrcIn(home), ...argv], {
      name: 'xterm-color', cols: 200, rows: 40, cwd: home, env: e as Record<string, string>,
    });
    let out = '';
    let sent = 0;
    let done = false;
    const finish = (code: number): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      takeExpectedPoison(home, 'systemctl', DEGRADED_SYSTEMCTL);
      resolve({ code, stdout: out.replace(/\r/g, ''), stderr: '' });   // a pty merges the two streams
    };
    const timer = setTimeout(() => { p.kill(); finish(-1); }, 20_000);
    p.onData((d) => {
      out += d;
      const seen = (out.match(PROMPTS) ?? []).length;
      while (sent < seen && sent < entries.length) p.write(`${entries[sent++]}\r`);
    });
    p.onExit(({ exitCode }) => finish(exitCode));
  });
}

/** Planted `ss` answering no listener, so the console arm's :443 sentence is the fixture's. */
function quietSs(home: string): void {
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 'ss'),
    '#!/bin/sh\necho "State Recv-Q Send-Q Local Address:Port Peer Address:Port"\nexit 0\n', { mode: 0o755 });
}

/** `hostname -I` answering the given line. */
function stubHostname(home: string, line: string): void {
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 'hostname'),
    `#!/bin/sh\nif [ "$1" = "-I" ]; then printf '%s\\n' "${line}"; exit 0; fi\nexit 1\n`, { mode: 0o755 });
}

/** The console arms, run for real on the pty under the poison, to seed a box. */
const POISON: RunOpts = { extra: FORCE_LINUX };
/** runPiped's own default, named at the call by the cases that assert the Linux unit reader's words (review 4211 A1). */
const AS_LINUX: RunOpts = { rec: 'ok', extra: FORCE_LINUX };
async function seedDuckdns(home: string, sub: string, bind = ''): Promise<void> {
  quietSs(home);
  const r = await runTty(home, ['duckdns'], [sub, TOKEN, bind], POISON);
  expect(r.code, r.stdout).toBe(0);
  expect(bytesAt(exposurePath(home))).toBe(duckdnsEnv(sub, bind));
}
async function seedByo(home: string, origin: string, rpid: string): Promise<void> {
  quietSs(home);
  const r = await runTty(home, ['byo'], [origin, rpid, ''], POISON);
  expect(r.code, r.stdout).toBe(0);
  expect(bytesAt(exposurePath(home))).toBe(byoEnv(origin, rpid));
}
async function seedIp(home: string): Promise<void> {
  quietSs(home);
  stubHostname(home, IP_ADDR);
  const r = await runTty(home, ['ip'], [''], POISON);
  expect(r.code, r.stdout).toBe(0);
  expect(bytesAt(exposurePath(home))).toBe(ipEnv(IP_ADDR));
}
/** A duckdns box written directly, in the bytes the arm writes: no console run, no service call. */
function seedFile(home: string, text: string): void {
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  writeFileSync(exposurePath(home), text, { mode: 0o600 });
}

const lines = (t: string): string[] => t.replace(/\r/g, '').split('\n').filter((l: string): boolean => l !== '');
const uid = (): string => String(process.getuid?.() ?? spawnSync('id', ['-u'], { encoding: 'utf8' }).stdout.trim());
/** The run's text with the sandbox HOME and the uid replaced by placeholders. */
const normal = (home: string, text: string): string =>
  text.split(home).join('<HOME>').split(`gui/${uid()}`).join('gui/<uid>');

/** The artifacts arm's landing, in full: five lines, with the fixture's values. */
const landing = (aOrigin: string, cOrigin: string, restart: string): string[] => [
  'expose: artifacts: this run started NO system service (the commands below are printed, not run). Three steps are yours:',
  "expose:   1. sudo install -m 0644 <HOME>/.ccrc/Caddyfile /etc/caddy/Caddyfile   (a COPY, as for the console's block)",
  'expose:   2. sudo systemctl reload caddy   (Caddy then obtains the two new certificates)',
  `expose:   3. restart the server so it starts the artifact listener: ${restart}`,
  `expose: once all of the above are done, ${aOrigin} and ${cOrigin} serve artifacts; ccrc doctor measures each piece`,
];
const LINUX_RESTART = 'systemctl --user restart ccrc.service';
const DARWIN_RESTART = 'launchctl kickstart -k gui/<uid>/app.ccrc.ccrc';

describe('ccrc expose artifacts: the arm', () => {
  it('expose: the duckdns arm writes the keys and the block', async () => {
    const home = box('ccrc-art-duck-');
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    await seedDuckdns(home, sub);
    const consoleBlock = bytesAt(caddyfilePath(home));
    expect(consoleBlock).toBe(caddyfile(`${sub}.duckdns.org`));
    const r = await runTty(home, ['artifacts'], [a, c]);
    expect(r.code, r.stdout).toBe(0);
    expect(bytesAt(exposurePath(home))).toBe(duckdnsArtEnv(sub, a, c));
    expect(bytesAt(caddyfilePath(home))).toBe(artCaddyfile(`${sub}.duckdns.org`, `${a}.duckdns.org`, `${c}.duckdns.org`));
    expect(bytesAt(caddyfilePath(home))).toContain(consoleBlock!);
    expect(r.stdout).toContain(`artifacts at https://${a}.duckdns.org and https://${c}.duckdns.org`);
    expect(ccrcDirEntries(home)).toEqual(['Caddyfile', 'exposure.env']);
  });

  it('expose: the artifact block carries the bind', async () => {
    const home = box('ccrc-art-bind-');
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    await seedDuckdns(home, sub, BIND);
    const r = await runTty(home, ['artifacts'], [a, c]);
    expect(r.code, r.stdout).toBe(0);
    expect(bytesAt(exposurePath(home))).toBe(duckdnsArtEnv(sub, a, c, BIND));
    const got = bytesAt(caddyfilePath(home))!;
    expect(got).toBe(artCaddyfile(`${sub}.duckdns.org`, `${a}.duckdns.org`, `${c}.duckdns.org`, BIND));
    expect(got.split(`    bind ${BIND}\n`)).toHaveLength(3);
  });

  it('expose: the log filter is written', async () => {
    const withArt = box('ccrc-art-log-');
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    await seedDuckdns(withArt, sub);
    expect((await runTty(withArt, ['artifacts'], [a, c])).code).toBe(0);
    const got = bytesAt(caddyfilePath(withArt))!;
    expect(got.startsWith(LOG_BLOCK)).toBe(true);
    for (const w of ['\t\t\t\trequest>uri delete\n', '\t\t\t\trequest>headers delete\n', '\t\tlevel INFO\n']) expect(got).toContain(w);
    expect(got.slice(LOG_BLOCK.length), 'no site block holds a log directive').not.toContain('log');
    const plain = box('ccrc-art-nolog-');
    await seedDuckdns(plain, sub);
    const bare = bytesAt(caddyfilePath(plain))!;
    expect(bare).toBe(caddyfile(`${sub}.duckdns.org`));
    expect(bare.split('\n')[0]).not.toBe('{');
  });

  it('expose: a re-run carries the artifact keys', async () => {
    // duckdns: the same console label, the same bytes.
    const home = box('ccrc-art-rerun-');
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    await seedDuckdns(home, sub);
    expect((await runTty(home, ['artifacts'], [a, c])).code).toBe(0);
    const [envBefore, cfBefore] = [bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home))];
    const again = await runTty(home, ['duckdns'], [sub, TOKEN, ''], POISON);
    expect(again.code, again.stdout).toBe(0);
    expect(again.stdout).not.toContain('turned off');
    expect(bytesAt(exposurePath(home))).toBe(envBefore);
    expect(bytesAt(caddyfilePath(home))).toBe(cfBefore);
    expect(envBefore).toBe(duckdnsArtEnv(sub, a, c));

    // byo: another console name on a .example.test domain keeps names on .example.invalid.
    const byo = box('ccrc-art-rerun-byo-');
    await seedByo(byo, 'https://ccrc.example.test', 'example.test');
    const ao = 'https://art.example.invalid';
    const co = 'https://content.example.invalid';
    const first = runPiped(byo, ['expose', 'artifacts', '--artifact-origin', ao, '--content-origin', co]);
    expect(first.code, first.stderr).toBe(0);
    const moved = await runTty(byo, ['byo'], ['https://box.example.test', 'example.test', ''], POISON);
    expect(moved.code, moved.stdout).toBe(0);
    expect(moved.stdout).not.toContain('turned off');
    expect(bytesAt(exposurePath(byo))).toBe(byoEnv('https://box.example.test', 'example.test') + artKeys(ao, co));
    expect(bytesAt(caddyfilePath(byo)))
      .toBe(artCaddyfile('box.example.test', 'art.example.invalid', 'content.example.invalid'));

    // byo: a console name on the artifact names' own domain is the same site, so the names are dropped, said once.
    const same = await runTty(byo, ['byo'], ['https://box.example.invalid', 'example.invalid', ''], POISON);
    expect(same.code, same.stdout).toBe(0);
    expect(same.stdout).toContain('artifacts turned off: CCRC_ARTIFACT_ORIGIN=');
    expect(same.stdout).toContain('shares the site example.invalid with the console');
    expect(bytesAt(exposurePath(byo))).toBe(byoEnv('https://box.example.invalid', 'example.invalid'));
    expect(bytesAt(caddyfilePath(byo))).toBe(caddyfile('box.example.invalid'));

    // ip, from a duckdns box with its names: no second site, so everything of the tier goes, said once: the three keys,
    // the two extra names on the updater's list (the address form writes no list at all), the second block and the
    // global log block. Both files equal the address form's console-only bytes.
    const ip = box('ccrc-art-rerun-ip-');
    const [ipSub, ipA, ipC] = [genLabel(), genLabel(), genLabel()];
    await seedDuckdns(ip, ipSub);
    expect((await runTty(ip, ['artifacts'], [ipA, ipC])).code).toBe(0);
    expect(bytesAt(exposurePath(ip))).toBe(duckdnsArtEnv(ipSub, ipA, ipC));
    stubHostname(ip, IP_ADDR);
    const gone = await runTty(ip, ['ip'], [''], POISON);
    expect(gone.code, gone.stdout).toBe(0);
    expect(gone.stdout).toContain('artifacts turned off: an address has no second site');
    const ipEnvAfter = bytesAt(exposurePath(ip)) ?? '';
    expect(ipEnvAfter).toBe(ipEnv(IP_ADDR));
    for (const gonePart of ['CCRC_ARTIFACT_', 'CCRC_DDNS_DOMAIN', `${ipA}.duckdns.org`, `${ipC}.duckdns.org`]) {
      expect(ipEnvAfter, gonePart).not.toContain(gonePart);
    }
    const ipCf = bytesAt(caddyfilePath(ip)) ?? '';
    expect(ipCf).toBe(ipCaddyfile(IP_ADDR));
    expect(ipCf).not.toContain('log default');
    expect(ipCf).not.toContain(`${ipA}.duckdns.org`);
  });

  it('expose: labels equal to the console\'s or to each other refuse', async () => {
    const home = box('ccrc-art-labels-');
    const [sub, a] = [genLabel(), genLabel()];
    await seedDuckdns(home, sub);
    const before = [bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home))];
    const own = await runTty(home, ['artifacts'], [sub.toUpperCase(), a]);
    expect(own.code, own.stdout).toBe(1);
    expect(own.stdout).toContain('console\'s own name');
    const same = await runTty(home, ['artifacts'], [a, a.toUpperCase()]);
    expect(same.code, same.stdout).toBe(1);
    expect(same.stdout).toContain('the artifact host already');
    expect([bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home))]).toEqual(before);
    expect(ccrcDirEntries(home)).toEqual(['Caddyfile', 'exposure.env']);
    expect(calls(home, 'systemctl')).toEqual([]);
  });

  it('expose: the byo arm applies the site rule', async () => {
    const home = box('ccrc-art-byo-');
    await seedByo(home, 'https://ccrc.example.test', 'example.test');
    const before = [bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home))];
    const bad = runPiped(home, ['expose', 'artifacts', '--artifact-origin', 'https://art.example.test',
      '--content-origin', 'https://content.example.invalid']);
    expect(bad.code).toBe(1);
    expect(bad.stderr).toContain('shares the site example.test');
    expect(bad.stderr).toContain('Nothing was written.');
    expect([bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home))]).toEqual(before);
    const ok = runPiped(home, ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid',
      '--content-origin', 'https://content.example.invalid']);
    expect(ok.code, ok.stderr).toBe(0);
    expect(ok.stdout).toContain('expose: artifacts: art.example.invalid and content.example.invalid must sit on a registrable '
      + 'domain of their own: page code can set cookies on its own registrable domain, which on a domain you share would '
      + 'reach your other services');
    expect(bytesAt(exposurePath(home)))
      .toBe(byoEnv('https://ccrc.example.test', 'example.test') + artKeys('https://art.example.invalid', 'https://content.example.invalid'));
  });

  it('expose: the ip arm refuses', async () => {
    const home = box('ccrc-art-ip-');
    await seedIp(home);
    const before = [bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home))];
    const r = runPiped(home, ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid',
      '--content-origin', 'https://content.example.invalid']);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('this box is exposed by address, which has no second site; artifacts need names');
    expect([bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home))]).toEqual(before);
    expect(bytesAt(caddyfilePath(home))).not.toContain('reverse_proxy 127.0.0.1:7790');
  });

  it('expose: the arm never stands alone', () => {
    // Beside a named console exposure that arms sign-in, or nowhere: every other box is refused with nothing written,
    // and `--off` there changes nothing and says there is nothing to turn off.
    const full = byoEnv('https://ccrc.example.test', 'example.test');
    const cases: [string, string | null, string][] = [
      ['no exposure file', null, 'this box has no exposure file yet'],
      ['an exposure file that records no console', `${HEADER}\n`, 'does not carry the console\'s sign-in'],
      ['no CCRC_AUTH', full.replace('CCRC_AUTH=on\n', ''), 'does not carry the console\'s sign-in'],
      ['CCRC_AUTH not on', full.replace('CCRC_AUTH=on\n', 'CCRC_AUTH=off\n'), 'does not carry the console\'s sign-in'],
      ['no CCRC_RP_ID', full.replace('CCRC_RP_ID=example.test\n', ''), 'does not carry the console\'s sign-in'],
      ['no CCRC_ORIGIN', full.replace('CCRC_ORIGIN=https://ccrc.example.test\n', ''), 'does not carry the console\'s sign-in'],
      ['an address', ipEnv(IP_ADDR), 'this box is exposed by address'],
    ];
    for (const [what, text, says] of cases) {
      const home = box('ccrc-art-alone-');
      if (text !== null) seedFile(home, text);
      const before = { dir: ccrcDirEntries(home), env: bytesAt(exposurePath(home)), cf: bytesAt(caddyfilePath(home)) };
      const r = runPiped(home, ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid',
        '--content-origin', 'https://content.example.invalid']);
      expect(r.code, `${what}: ${r.stderr}`).toBe(1);
      expect(r.stderr, what).toContain(says);
      expect(r.stderr, what).toContain('run ccrc expose duckdns or ccrc expose byo first');
      expect(r.stderr, what).toContain('Nothing was written.');
      const off = runPiped(home, ['expose', 'artifacts', '--off']);
      expect(off.code, `${what} --off: ${off.stderr}`).toBe(0);
      expect(off.stdout, what).toContain(`expose: artifacts: nothing to turn off — `);
      expect(off.stdout, what).toContain(says);
      expect({ dir: ccrcDirEntries(home), env: bytesAt(exposurePath(home)), cf: bytesAt(caddyfilePath(home)) }, what).toEqual(before);
    }
  });

  it('expose: --off removes the keys, the labels and the block', async () => {
    const home = box('ccrc-art-off-');
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    await seedDuckdns(home, sub);
    expect((await runTty(home, ['artifacts'], [a, c])).code).toBe(0);
    const off = runPiped(home, ['expose', 'artifacts', '--off']);
    expect(off.code, off.stderr).toBe(0);
    expect(bytesAt(exposurePath(home))).toBe(duckdnsEnv(sub));
    expect(bytesAt(caddyfilePath(home))).toBe(caddyfile(`${sub}.duckdns.org`));
    expect(lines(normal(home, off.stdout)).slice(-4)).toEqual([
      'expose: artifacts turned off: this run started NO system service (the commands below are printed, not run). Three steps are yours:',
      "expose:   1. sudo install -m 0644 <HOME>/.ccrc/Caddyfile /etc/caddy/Caddyfile   (a COPY, as for the console's block)",
      'expose:   2. sudo systemctl reload caddy',
      `expose:   3. restart the server so it stops the artifact listener: ${LINUX_RESTART}`,
    ]);
    expect(calls(home, 'systemctl'), '--off starts nothing').toHaveLength(1);
    // a byo box goes back to its console-only bytes too
    const byo = box('ccrc-art-off-byo-');
    await seedByo(byo, 'https://ccrc.example.test', 'example.test');
    expect(runPiped(byo, ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid',
      '--content-origin', 'https://content.example.invalid']).code).toBe(0);
    expect(runPiped(byo, ['expose', 'artifacts', '--off']).code).toBe(0);
    expect(bytesAt(exposurePath(byo))).toBe(byoEnv('https://ccrc.example.test', 'example.test'));
    expect(bytesAt(caddyfilePath(byo))).toBe(caddyfile('ccrc.example.test'));
  });

  it('expose: status prints both artifact origins', async () => {
    const home = box('ccrc-art-status-');
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    await seedDuckdns(home, sub);
    const plain = runPiped(home, ['expose', 'status']);
    expect(plain.stdout).toContain('expose: artifacts: not set (ccrc expose artifacts names them; a box exposed by address has none)');
    expect((await runTty(home, ['artifacts'], [a, c])).code).toBe(0);
    const set = runPiped(home, ['expose', 'status']);
    expect(set.code).toBe(0);
    expect(set.stdout).toContain(`expose: artifacts: https://${a}.duckdns.org and https://${c}.duckdns.org, served by the listener on 127.0.0.1:7790`);
  });

  it('expose: no run prints the DuckDNS token', async () => {
    const home = box('ccrc-art-token-');
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    await seedDuckdns(home, sub);
    const outs = [
      (await runTty(home, ['artifacts'], [a, c])).stdout,
      (await runTty(home, ['duckdns'], [sub, TOKEN, ''], POISON)).stdout,
      runPiped(home, ['expose', 'artifacts', '--off']).stdout,
      runPiped(home, ['expose', 'status']).stdout,
    ];
    expect(bytesAt(exposurePath(home))).toContain(TOKEN);
    for (const o of outs) expect(o).not.toContain(TOKEN);
  });

  it('expose: the artifacts arm\'s landing text', async () => {
    // duckdns, Linux: one start of the updater, printed before the steps, with the bus default set by the arm itself.
    const home = box('ccrc-art-landing-');
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    await seedDuckdns(home, sub);
    const r = await runTty(home, ['artifacts'], [a, c]);
    expect(r.code, r.stdout).toBe(0);
    const out = lines(normal(home, r.stdout));
    expect(out.slice(-5)).toEqual(landing(`https://${a}.duckdns.org`, `https://${c}.duckdns.org`, LINUX_RESTART));
    expect(r.stdout).not.toContain('enable --now');
    expect(r.stdout).not.toContain('RE-ENROL');
    const started = out.findIndex((l: string): boolean => l.startsWith('expose: started ccrc-ddns.service once'));
    const step1 = out.findIndex((l: string): boolean => l.includes('1. sudo install'));
    expect(started, r.stdout).toBeGreaterThan(-1);
    expect(started).toBeLessThan(step1);
    const seen = calls(home, 'systemctl');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatch(/^--user start ccrc-ddns\.service XDG=\/run\/user\/\d+$/);
    expect(calls(home, 'launchctl')).toEqual([]);

    // duckdns, forced Darwin: one kickstart of the job.
    const mac = box('ccrc-art-landing-mac-');
    seedFile(mac, duckdnsEnv(sub));
    const m = await runTty(mac, ['artifacts'], [a, c], { rec: 'ok', extra: FORCE_DARWIN });
    expect(m.code, m.stdout).toBe(0);
    expect(lines(normal(mac, m.stdout)).slice(-5))
      .toEqual(landing(`https://${a}.duckdns.org`, `https://${c}.duckdns.org`, DARWIN_RESTART));
    expect(calls(mac, 'launchctl').map((l: string): string => normal(mac, l.replace(/ XDG=.*$/, ''))))
      .toEqual(['kickstart gui/<uid>/app.ccrc.ccrc-ddns']);
    expect(calls(mac, 'systemctl')).toEqual([]);

    // byo: no updater, so neither manager is asked anything.
    const byo = box('ccrc-art-landing-byo-');
    seedFile(byo, byoEnv('https://ccrc.example.test', 'example.test'));
    const b = runPiped(byo, ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid',
      '--content-origin', 'https://content.example.invalid']);
    expect(b.code, b.stderr).toBe(0);
    expect(lines(normal(byo, b.stdout)).slice(-5))
      .toEqual(landing('https://art.example.invalid', 'https://content.example.invalid', LINUX_RESTART));
    expect(calls(byo, 'systemctl')).toEqual([]);
    expect(calls(byo, 'launchctl')).toEqual([]);
  });

  it('expose: a refused DDNS start degrades', async () => {
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    const cases: Array<{ os: Record<string, string>; cmd: string; restart: string }> = [
      { os: FORCE_LINUX, cmd: 'systemctl --user start ccrc-ddns.service', restart: LINUX_RESTART },
      { os: FORCE_DARWIN, cmd: 'launchctl kickstart gui/<uid>/app.ccrc.ccrc-ddns', restart: DARWIN_RESTART },
    ];
    for (const k of cases) {
      const home = box('ccrc-art-degrade-');
      seedFile(home, duckdnsEnv(sub));
      const r = await runTty(home, ['artifacts'], [a, c], { rec: 'fail', extra: k.os });
      expect(r.code, r.stdout).toBe(0);
      const out = lines(normal(home, r.stdout));
      expect(out).toContain(`expose: DEGRADED — could not start the DuckDNS update now; its timer runs it within 5 minutes, or run: ${k.cmd}`);
      expect(out.slice(-5)).toEqual(landing(`https://${a}.duckdns.org`, `https://${c}.duckdns.org`, k.restart));
      expect(bytesAt(exposurePath(home))).toBe(duckdnsArtEnv(sub, a, c));
    }
  });

  it('expose: a ccrc.env artifact key is a shadow', () => {
    for (const args of [['artifacts', '--off'], ['byo']]) {
      const home = box('ccrc-art-shadow-');
      mkdirSync(join(home, '.ccrc'), { recursive: true });
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'CCRC_ARTIFACT_PORT=7790\n');
      const r = runPiped(home, ['expose', ...args]);
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(/refusing to write .*already sets CCRC_ARTIFACT_PORT/);
      expect(r.stderr).toContain('Nothing was written.');
      expect(ccrcDirEntries(home)).toEqual(['ccrc.env']);
    }
  });

  it('expose: the ccrc auth off hint is not said beside an artifact key', () => {
    // The lines `ccrc auth on` writes, its marker line first; `ccrc auth off` removes those and never an artifact key.
    const authLines = '# ccrc auth on: sign-in at http://localhost:7788 (\'ccrc auth off\' removes these lines)\n'
      + 'CCRC_AUTH=on\nCCRC_RP_ID=localhost\nCCRC_ORIGIN=http://localhost:7788\nCCRC_COOKIE_INSECURE=on\n';
    const hint = 'These are the lines ccrc auth on writes: run ccrc auth off first';
    for (const [extra, said] of [['', true], ['CCRC_ARTIFACT_PORT=7790\n', false]] as const) {
      const home = box('ccrc-art-hint-');
      mkdirSync(join(home, '.ccrc'), { recursive: true });
      // Wave 204 (review 3971 A4): the hint is said only where `ccrc auth off` would act, so the console's unit stands.
      // The run is forced to Linux (`runPiped`'s default), so the unit planted is systemd's on any host (overlord wave 330).
      plantConsoleUnit(home, 'linux');
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), authLines + extra);
      const r = runPiped(home, ['expose', 'byo']);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/refusing to write .*already sets CCRC_ORIGIN CCRC_RP_ID CCRC_AUTH/);
      expect(r.stderr.includes(hint), r.stderr).toBe(said);
      expect(ccrcDirEntries(home)).toEqual(['ccrc.env']);
    }
  });

  it('expose: the ccrc auth off hint is not said beside an artifact key, on Darwin too, where the console\'s unit is the launchd job', () => {
    // The same lines and the same two answers as the case above, the run forced to Darwin: there `ccrc auth off` acts on
    // the job `ccrc install` writes into ~/Library/LaunchAgents, so that job stands, and the hint follows it (overlord wave 330).
    const authLines = '# ccrc auth on: sign-in at http://localhost:7788 (\'ccrc auth off\' removes these lines)\n'
      + 'CCRC_AUTH=on\nCCRC_RP_ID=localhost\nCCRC_ORIGIN=http://localhost:7788\nCCRC_COOKIE_INSECURE=on\n';
    const hint = 'These are the lines ccrc auth on writes: run ccrc auth off first';
    for (const [extra, said] of [['', true], ['CCRC_ARTIFACT_PORT=7790\n', false]] as const) {
      const home = box('ccrc-art-hint-mac-');
      mkdirSync(join(home, '.ccrc'), { recursive: true });
      plantConsoleUnit(home, 'darwin');
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), authLines + extra);
      const r = runPiped(home, ['expose', 'byo'], { rec: 'ok', extra: FORCE_DARWIN });
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/refusing to write .*already sets CCRC_ORIGIN CCRC_RP_ID CCRC_AUTH/);
      expect(r.stderr.includes(hint), r.stderr).toBe(said);
      expect(ccrcDirEntries(home)).toEqual(['ccrc.env']);
    }
  });

  it('expose: ccrc auth answers the same beside the artifact tier', async () => {
    // The sign-in verb (#3405) refuses on a box reached from elsewhere, through the one reach reader, on Linux and, since
    // desktop polish wave 193, on a Mac too, where it asks the reach before it reads the job file or launchd (so the file
    // planted below is never compared: `launchctl` is asked nothing). Adding the artifact tier to a console exposure must
    // change neither answer and write nothing:
    // the tier adds no file the reader reads (the exposure file and the Caddyfile already stand), and never the server
    // unit or job file. The verb runs on a pty with `systemctl` and `launchctl` recording, as an operator would run it.
    const [sub, a, c] = [genLabel(), genLabel(), genLabel()];
    for (const os of [FORCE_LINUX, FORCE_DARWIN]) {
      const home = box('ccrc-art-auth-');
      // On a Mac the console exposure is planted as the Linux run leaves it: the exposure file and the console's Caddyfile,
      // so the reach reader names the same files before the tier as after it.
      if (os === FORCE_LINUX) await seedDuckdns(home, sub);
      else { seedFile(home, duckdnsEnv(sub)); writeFileSync(caddyfilePath(home), caddyfile(`${sub}.duckdns.org`)); }
      const unitDir = join(home, os === FORCE_DARWIN ? 'Library/LaunchAgents' : '.config/systemd/user');
      mkdirSync(unitDir, { recursive: true });
      writeFileSync(join(unitDir, os === FORCE_DARWIN ? 'app.ccrc.ccrc.plist' : 'ccrc.service'),
        readFileSync(join(REPO, 'deploy', 'ccrc.service')));
      const ask = async (): Promise<string[]> => {
        const out: string[] = [];
        for (const sub2 of ['off', 'on']) {
          const files = (): Array<string | null> =>
            [bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home)), bytesAt(join(home, '.ccrc', 'ccrc.env'))];
          const before = files();
          const r = await runOnTty(home, ['auth', sub2], [], { rec: 'ok', extra: os });
          expect(r.code, r.stdout).toBe(1);
          expect(files()).toEqual(before);
          out.push(normal(home, r.stdout));
        }
        expect(calls(home, 'systemctl'), 'the verb restarts nothing').toEqual([]);
        expect(calls(home, 'launchctl')).toEqual([]);
        return out;
      };
      const without = await ask();
      expect(without[0], 'the reach refusal, on either platform')
        .toMatch(/auth off: this box is reached from elsewhere \(.*<HOME>\/\.ccrc\/exposure\.env exists/);
      expect(without[1]).toMatch(/auth on: this box is reached from elsewhere/);
      expect((await runTty(home, ['artifacts'], [a, c], { rec: 'ok', extra: os })).code).toBe(0);
      // The tier is set (the other cases pin the file's bytes); what it must not change is the verb's answer, below.
      expect(bytesAt(exposurePath(home))).toContain(artKeys(`https://${a}.duckdns.org`, `https://${c}.duckdns.org`));
      for (const name of ['systemctl', 'launchctl']) {
        const p = join(home, `${name}-calls`);
        if (existsSync(p)) writeFileSync(p, '');   // the arm's own DuckDNS start; the verb's calls are counted afresh
      }
      expect(await ask()).toEqual(without);
    }
  });

  it('expose: a CCRC_PORT that is not plain digits refuses', () => {
    // config.ts reads CCRC_PORT with Number(): 07788 is 7788 and 07790 is 7790, ' 7790' is 7790, and abc or 70000 fall
    // back to 7788. The bash reader takes none of them as a port and never guesses which the server took: it refuses,
    // writing nothing, and only unset or empty is the default (review 4022 F1, the coordinator's rule). This case was
    // `expose: an unusable CCRC_PORT is the default, as the server reads it`, which expected 7788 for abc, 07788 and 70000.
    const flags = ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid', '--content-origin', 'https://content.example.invalid'];
    for (const port of ['abc', '07788', '07790', '70000', ' 7790', '7790 ']) {
      const home = box('ccrc-art-badport-');
      seedFile(home, byoEnv('https://ccrc.example.test', 'example.test'));
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), `CCRC_PORT=${port}\n`);
      const r = runPiped(home, flags, AS_LINUX);
      expect(r.code, `${port}: ${r.stderr}`).toBe(1);
      expect(r.stderr, port).toContain(`CCRC_PORT="${port}" is not a plain port number: write it as digits only (1 to 65535, no leading zero). Nothing was written.`);
      expect(bytesAt(exposurePath(home)), port).toBe(byoEnv('https://ccrc.example.test', 'example.test'));
    }
    for (const line of ['CCRC_PORT=\n', 'CCRC_PORT=7789\n']) {
      const home = box('ccrc-art-port-');
      seedFile(home, byoEnv('https://ccrc.example.test', 'example.test'));
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), line);
      const r = runPiped(home, flags, AS_LINUX);
      expect(r.code, `${line}: ${r.stderr}`).toBe(0);
      expect(r.stderr, line).toBe('');
      expect(bytesAt(exposurePath(home)), line).toContain('CCRC_ARTIFACT_PORT=7790\n');
    }
  });

  it('expose: a stored artifact port the console cannot keep names --off', () => {
    // The arm has no port flag, so a bare re-run keeps the stored port; --off clears it and the next run writes 7790.
    const home = box('ccrc-art-storedport-');
    const [ao, co] = ['https://art.example.invalid', 'https://content.example.invalid'];
    seedFile(home, byoEnv('https://ccrc.example.test', 'example.test') + artKeys(ao, co, 7788));
    const flags = ['expose', 'artifacts', '--artifact-origin', ao, '--content-origin', co];
    const r = runPiped(home, flags);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('CCRC_ARTIFACT_PORT="7788" is the console\'s own port. Turn the tier off first '
      + '(ccrc expose artifacts --off), then run ccrc expose artifacts again. Nothing was written.');
    expect(runPiped(home, ['expose', 'artifacts', '--off']).code).toBe(0);
    expect(runPiped(home, flags).code).toBe(0);
    expect(bytesAt(exposurePath(home))).toContain('CCRC_ARTIFACT_PORT=7790\n');
  });

  it('expose: a file the arm reads that is a directory or unreadable refuses', () => {
    // The exposure file, ccrc.env (the console's port and the shadow keys) and the Caddyfile it rewrites, each a directory
    // and each unreadable: the arm and --off read none of them, write nothing and name the file (fix round 1). Absent, each
    // is already pinned: no exposure file by `the arm never stands alone`, no ccrc.env (7788) and no Caddyfile (written) by
    // every byo case. Unreadable is skipped as root, who reads every file.
    const ROOT = process.getuid?.() === 0;
    const flags = ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid', '--content-origin', 'https://content.example.invalid'];
    for (const file of ['exposure.env', 'ccrc.env', 'Caddyfile']) {
      for (const shape of ROOT ? ['directory'] : ['directory', 'unreadable']) {
        const home = box('ccrc-art-unread-');
        const p = join(home, '.ccrc', file);
        if (!(file === 'exposure.env' && shape === 'directory')) seedFile(home, byoEnv('https://ccrc.example.test', 'example.test'));
        if (shape === 'directory') { mkdirSync(join(home, '.ccrc'), { recursive: true }); rmSync(p, { force: true }); mkdirSync(p); }
        else { if (!existsSync(p)) writeFileSync(p, file === 'Caddyfile' ? caddyfile('ccrc.example.test') : 'CCRC_PORT=7788\n'); chmodSync(p, 0o000); }
        const before = { dir: ccrcDirEntries(home), env: file === 'exposure.env' ? null : bytesAt(exposurePath(home)) };
        const what = `${file} ${shape}`;
        for (const argv of [flags, ['expose', 'artifacts', '--off']]) {
          const r = runPiped(home, argv);
          expect(r.code, `${what} ${argv.join(' ')}: ${r.stderr}`).toBe(1);
          expect(r.stderr.trim(), what).toBe(`ccrc: ${p} is not a readable regular file, so the artifact tier's files were never read: `
            + `look at what is really there (ls -ld ${p}). Nothing was written.`);
          expect({ dir: ccrcDirEntries(home), env: file === 'exposure.env' ? null : bytesAt(exposurePath(home)) }, what).toEqual(before);
        }
        if (shape === 'unreadable') chmodSync(p, 0o600);
      }
    }
  });

  it('expose: artifacts flags that do not fit are usage errors or refusals', async () => {
    const home = box('ccrc-art-flags-');
    const sub = genLabel();
    await seedDuckdns(home, sub);
    const before = [bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home))];
    for (const args of [['--bogus'], ['--off', '--artifact-origin', 'https://x.example.invalid'], ['--artifact-origin']]) {
      expect(runPiped(home, ['expose', 'artifacts', ...args]).code, args.join(' ')).toBe(2);
    }
    const flagged = runPiped(home, ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid']);
    expect(flagged.code, 'a DuckDNS box takes labels at the prompt, never flags').toBe(1);
    expect(flagged.stderr).toContain('two more DuckDNS labels, asked at the prompt');
    expect(runPiped(home, ['expose', 'artifacts']).code, 'a pipe cannot answer the label prompts').toBe(1);
    const byo = box('ccrc-art-flags-byo-');
    seedFile(byo, byoEnv('https://ccrc.example.test', 'example.test'));
    const miss = runPiped(byo, ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid']);
    expect(miss.code).toBe(1);
    expect(miss.stderr).toContain('a byo box names both artifact origins');
    expect([bytesAt(exposurePath(home)), bytesAt(caddyfilePath(home))]).toEqual(before);
    expect(bytesAt(exposurePath(byo))).toBe(byoEnv('https://ccrc.example.test', 'example.test'));
  });
});

// X5-FU item 3 (x5-fu-expose-masked-label): the setup command refuses an artifact or content name the console's answer mask
// would alter, as the server turns the tier off at boot (D-9161), naming the key and never the value. The bash shape list is
// pinned to the server's: by id against CREDENTIAL_MASKS, and by answer against matchesShape. Every shaped label is built per
// run. Appended, with its own imports.
import { randomInt } from 'node:crypto';
import { CREDENTIAL_MASKS } from '../../shared/api.js';
import { isExactHttpsOrigin } from '../../shared/httpsOrigin.js';
import { matchesShape, SHAPES, shapeMatchers } from '../src/accounts/shapes.js';

const hex = (n: number): string => randomBytes(Math.ceil(n / 2)).toString('hex').slice(0, n);
/** A text of each shape, built per run: what a label could hold, or what no accepted origin can. */
const SHAPE_SAMPLES: Record<string, () => string> = {
  genericSk: () => `sk-${hex(10)}`,
  anthropic: () => `sk-ant-oat01-${hex(10)}`,
  openrouter: () => `sk-or-v1-${hex(10)}`,
  codexGateway: () => `sk-${hex(48)}`,
  jwt: () => `eyJ${hex(6)}.eyJ${hex(6)}.${hex(4)}`,
  codexTokenField: () => `"access_token": "${hex(12)}"`,
};
const bashList = (name: string): string[] => {
  const m = new RegExp(`^${name}='([^']*)'$`, 'm').exec(readFileSync(CCRC_SRC, 'utf8'));
  return m === null ? [] : m[1]!.split(' ');
};
/** One shape's own matcher, with the boundary the server adds. */
const ownMatcher = (id: string): RegExp => shapeMatchers(CREDENTIAL_MASKS.filter((m) => m.id === id))[0]!;
/** `fn` (`_art_masked` or `_art_hidden`) over each value, in one bash process under `lcAll`: true where it answers 0. */
function bashMasked(values: string[], fn = '_art_masked', lcAll = 'C'): boolean[] {
  const home = mkTmp('artmask-');
  const inputPath = join(home, 'values.txt');
  writeFileSync(inputPath, values.join('\n') + '\n');
  const r = spawnSync(BASH, ['-c', `source "$1"; while IFS= read -r v; do if ${fn} "$v"; then echo 1; else echo 0; fi; done < "$2"`,
    '_', CCRC_SRC, inputPath], { env: { ...fixtureEnv(home), LC_ALL: lcAll }, cwd: home, encoding: 'utf8' });
  expect(r.stderr, 'bash stderr').toBe('');
  expect(r.status).toBe(0);
  const out = r.stdout.split('\n');
  out.pop();
  expect(out).toHaveLength(values.length);
  return out.map((l: string): boolean => l === '1');
}

describe('ccrc expose artifacts: a name the answer mask would alter (X5-FU item 3)', () => {
  it('mask: the bash lists are CREDENTIAL_MASKS, by id, each once', () => {
    const shapes = bashList('_ART_MASK_SHAPES');
    const never = bashList('_ART_MASK_NEVER');
    expect(shapes.length, '_ART_MASK_SHAPES is in ccd/ccrc').toBeGreaterThan(0);
    expect(never.length, '_ART_MASK_NEVER is in ccd/ccrc').toBeGreaterThan(0);
    expect([...shapes, ...never].sort()).toEqual(CREDENTIAL_MASKS.map((m) => m.id).sort());
    expect(new Set([...shapes, ...never]).size).toBe(CREDENTIAL_MASKS.length);
    expect(Object.keys(SHAPE_SAMPLES).sort(), 'this file has a sample of every shape').toEqual(CREDENTIAL_MASKS.map((m) => m.id).sort());
  });

  it('mask: every shape a name can hold is matched in bash as matchesShape matches it; the others never make an origin', () => {
    for (const id of bashList('_ART_MASK_SHAPES')) {
      const origin = `https://${SHAPE_SAMPLES[id]!()}.art.invalid`;
      expect(isExactHttpsOrigin(origin), `${id}: an origin the grammar accepts`).toBe(true);
      expect(ownMatcher(id).test(origin), `${id}: the sample has its own shape`).toBe(true);
      expect(matchesShape(origin), `${id}: the server's mask`).toBe(true);
      expect(bashMasked([origin])[0], `${id}: the bash mask`).toBe(true);
    }
    for (const id of bashList('_ART_MASK_NEVER')) {
      const sample = SHAPE_SAMPLES[id]!();
      expect(ownMatcher(id).test(sample), `${id}: the sample has its own shape`).toBe(true);
      for (const origin of [`https://${sample}.art.invalid`, `https://x.${sample}`, `https://${sample}`]) {
        expect(isExactHttpsOrigin(origin), `${id}: never an origin the grammar accepts`).toBe(false);
      }
    }
    // Why each is never in an accepted origin, as a property of its source, so a never id's source widened past it reds here:
    // `jwt` begins with `eyJ`, an upper-case letter, and the token field needs a double quote; the grammar holds neither.
    const source = (id: string): string => CREDENTIAL_MASKS.find((m) => m.id === id)!.source;
    expect(bashList('_ART_MASK_NEVER').sort()).toEqual(['codexTokenField', 'jwt']);
    expect(source('jwt').startsWith('eyJ')).toBe(true);
    expect(source('codexTokenField')).toMatch(/^\(\?<="/);
  });

  it('mask: each shape the bash mirror covers is the server\'s matcher exactly, source and flags, by id (review 4202 F1)', () => {
    // `_art_masked` mirrors these four by hand, so any change to one of them (widened, narrowed or its boundary moved) reds
    // here, and the mirror is looked at again. The boundary is the one every shape without its own lookbehind carries.
    const boundary = String.raw`(?:(?<![A-Za-z0-9])|(?<=\\[nrt])|(?<=\\u[0-9A-Fa-f]{4})|(?<=\\x[0-9A-Fa-f]{2})|(?<=%[0-9A-Fa-f]{2}))`;
    const mirrored: Record<string, string> = {
      genericSk: String.raw`sk-[A-Za-z0-9_-]{8,}`,
      anthropic: String.raw`sk-ant-[a-z]{3}[0-9]{2}-[A-Za-z0-9_-]{8,}`,
      openrouter: String.raw`sk-or-v1-[A-Za-z0-9]{8,}`,
      codexGateway: String.raw`sk-[0-9a-f]{48}`,
    };
    expect(bashList('_ART_MASK_SHAPES').sort()).toEqual(Object.keys(mirrored).sort());
    for (const [id, source] of Object.entries(mirrored)) {
      const m = ownMatcher(id);
      expect({ source: m.source, flags: m.flags }, id).toEqual({ source: `${boundary}(?:${source})`, flags: 'g' });
    }
    // And what matchesShape asks is those matchers, built from CREDENTIAL_MASKS, nothing else.
    const pair = (r: RegExp): [string, string] => [r.source, r.flags];
    expect(SHAPES.map(pair)).toEqual(shapeMatchers(CREDENTIAL_MASKS).map(pair));
  });

  it('mask: near-miss prefixes answer as matchesShape answers them, none a shape (review 4202 F1)', () => {
    // Fixed, not sampled: a source widened to take one of these reds on every run. `pk-` and `rk-` reach `_art_masked` in
    // an accepted origin; `sk_` and `SK-` are no origin the grammar accepts, so only a refusal's quoting sees them, and
    // they are asked of `_art_hidden`, which decides that, as well.
    const values = ['pk-', 'rk-', 'sk_', 'SK-'].flatMap((p: string): string[] => {
      const label = `${p}${hex(10)}`;
      return [`https://${label}.art.invalid`, `https://art.${label}.invalid`, label];
    });
    const want = values.map((v: string): boolean => matchesShape(v));
    expect(want, 'the server answers no shape for any of them').toEqual(values.map(() => false));
    expect(bashMasked(values)).toEqual(want);
    expect(bashMasked(values, '_art_hidden'), 'and none is withheld from a refusal').toEqual(want);
  });

  it('mask: a shaped label last in the host, and directly before the port, answers as matchesShape answers it (review 4211 A2)', () => {
    // Every corpus origin puts a `.` after the label, so a mirror that needs a following `.` or `-` passed it: these end the
    // host with the shape, bare and before `:8443`, beside the same with no shape (`ask-`, a letter before it).
    const values = [`sk-${hex(8)}`, `x-sk-${hex(8)}`, `ask-${hex(8)}`].flatMap((l: string): string[] =>
      [`https://art.${l}`, `https://art.${l}:8443`]);
    for (const v of values) expect(isExactHttpsOrigin(v), `${v}: the grammar accepts it`).toBe(true);
    const want = values.map((v: string): boolean => matchesShape(v));
    expect(want, 'the server masks the four shaped ones only').toEqual([true, true, true, true, false, false]);
    expect(bashMasked(values)).toEqual(want);
    expect(bashMasked(values, '_art_hidden')).toEqual(want);
  });

  it('mask: over origins the grammar accepts, the bash answer is matchesShape\'s', () => {
    const labels: string[] = [
      'art', 'content', 'sk', 'sk-', `sk-${hex(7)}`, `sk-${hex(8)}`, `a-sk-${hex(8)}`, `ask-${hex(8)}`, `${hex(3)}sk-${hex(9)}`,
      `x-sk-${hex(7)}`, 'sk-ant', `sk-or-v1-${hex(7)}`, `sk-${hex(8)}-x`, `t${hex(12)}`,
      // The near-miss prefixes (review 4202 F1), each with eight or more token characters, where the grammar accepts them.
      `pk-${hex(10)}`, `rk-${hex(10)}`, `x-pk-${hex(9)}`, `a-rk-${hex(9)}`,
    ];
    // Generated labels over the grammar's alphabet: `sk-` and a run of 6 to 11 token characters at a random spot (where a
    // letter or digit before it means no shape), the same after a `-` (a boundary, so mostly a shape), a bare `sk-`, and none.
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789-';
    const run = (len: number): string => Array.from({ length: len }, (): string => alphabet[randomInt(alphabet.length)]!).join('');
    for (let i = 0; i < 400; i++) {
      let s = run(1 + randomInt(20));
      const at = randomInt(s.length + 1);
      const shaped = 'sk-' + run(6 + randomInt(6));
      if (i % 4 === 1) s = s.slice(0, at) + shaped + s.slice(at);
      if (i % 4 === 2) s = `x-${shaped}${s}`;
      if (i % 4 === 3) s = s.slice(0, at) + 'sk-' + s.slice(at);
      labels.push(s);
    }
    const origins = labels.flatMap((l: string): string[] => [`https://${l}.art.invalid`, `https://art.${l}.invalid`,
      `https://${l}.art.invalid:8443`]).filter((o: string): boolean => isExactHttpsOrigin(o));
    expect(origins.length).toBeGreaterThan(300);
    const want = origins.map((o: string): boolean => matchesShape(o));
    expect(want.filter(Boolean).length, 'the corpus holds shaped origins').toBeGreaterThan(50);
    expect(want.filter((w: boolean): boolean => !w).length, 'and ordinary ones').toBeGreaterThan(50);
    // Under C, and under a UTF-8 locale where one is installed (the function pins its own collation).
    for (const lc of HAS_EN_US ? ['C', 'en_US.UTF-8'] : ['C']) {
      const got = bashMasked(origins, '_art_masked', lc);
      origins.forEach((o: string, i: number): void => { expect(got[i], `${lc} ${o}`).toBe(want[i]); });
    }
  });

  it('mask: what a refusal withholds is wider than the mask: every value the server\'s mask would alter, accepted or not', () => {
    const values = [
      `https://${SHAPE_SAMPLES.jwt!()}.art.invalid`, `https://x%2F${SHAPE_SAMPLES.genericSk!()}`, `https://a\\n${SHAPE_SAMPLES.genericSk!()}.x`,
      `https://${SHAPE_SAMPLES.codexTokenField!()}`, `https://${SHAPE_SAMPLES.openrouter!()}.x.invalid`, `https://x.${SHAPE_SAMPLES.codexGateway!()}`,
    ];
    for (const v of values) expect(matchesShape(v), `${v}: the server's mask alters it`).toBe(true);
    expect(bashMasked(values, '_art_hidden')).toEqual(values.map(() => true));
    // An ordinary origin is not withheld, nor one with `sk-` or `eyJ` inside a word, where no shape starts.
    expect(bashMasked(['https://art.example.invalid', 'https://content-1.example.invalid:8443', 'https://disk-images.example.invalid',
      'https://keyjar.example.invalid'], '_art_hidden')).toEqual([false, false, false, false]);
  });

  // Wave 128, point 7 (review 4266's residuals): every refusal line of `_art_config` withholds a shaped value in the shape's
  // words, and a value withheld only for a control character is named by that, never by a shape it does not have.
  /** Each command's stdout, run in one bash with ccd/ccrc sourced; one line per command. */
  const bashSays = (cmds: string[], args: string[]): string[] => {
    const home = mkTmp('artsays-');
    const r = spawnSync(BASH, ['-c', `source "$1"; shift; ${cmds.map((c) => `${c}; printf '\\n'`).join('; ')}`, '_', CCRC_SRC, ...args],
      { env: { ...fixtureEnv(home), LC_ALL: 'C' }, cwd: home, encoding: 'utf8' });
    expect(r.stderr, 'bash stderr').toBe('');
    return r.stdout.split('\n').slice(0, cmds.length);
  };
  const SHAPE_WORDS = '(a value with a credential\'s shape, not shown)';
  const CTRL_WORDS = '(a value with a control character, not shown)';

  it('withheld: each refusal line of the artifacts config names the key and withholds a shaped value in the shape\'s words', () => {
    const tok = `sk-${randomBytes(12).toString('hex')}`;
    const con = 'https://ccrc.example.test', host = `https://${tok}.example.test`;
    const said = bashSays([
      '_art_config "$2" "$1" https://a.example.org https://b.example.net 7800; printf %s "$ART_DETAIL"',
      '_art_config "$2" 7788 https://a.example.org https://b.example.net "$1"; printf %s "$ART_DETAIL"',
      '_art_config "$1" 7788 https://a.example.org https://b.example.net 7800; printf %s "$ART_DETAIL"',
      '_art_config "$3" 7788 "$3" https://b.example.net 7800; printf %s "$ART_DETAIL"',
      '_art_config "$3" 7788 https://a.example.org "$3" 7800; printf %s "$ART_DETAIL"',
      '_art_config "$2" 7788 "$3" "$3" 7800; printf %s "$ART_DETAIL"',
      '_art_config http://localhost:7788 7788 "http://127.0.0.1:$1" http://127.0.0.1:7801 7800; printf %s "$ART_DETAIL"',
      ...['.1', '.example.org:070', '.example.org:0', '.example.org:443'].map((tail) =>
        `_art_config "$2" 7788 "https://$1${tail}" https://b.example.net 7800; printf %s "$ART_DETAIL"`),
    ], [tok, con, host]);
    expect(said).toEqual([
      `CCRC_PORT=${SHAPE_WORDS} is not a plain port number: write it as digits only (1 to 65535, no leading zero)`,
      `CCRC_ARTIFACT_PORT=${SHAPE_WORDS} is not a port (digits only, no leading zero, 1 to 65535)`,
      `CCRC_ORIGIN=${SHAPE_WORDS} is neither a bare https origin nor http://localhost:<port>`,
      `CCRC_ARTIFACT_ORIGIN=${SHAPE_WORDS} is the console origin`,
      `CCRC_ARTIFACT_CONTENT_ORIGIN=${SHAPE_WORDS} is the console origin`,
      `CCRC_ARTIFACT_CONTENT_ORIGIN=${SHAPE_WORDS} is the same origin as CCRC_ARTIFACT_ORIGIN`,
      `CCRC_ARTIFACT_ORIGIN=${SHAPE_WORDS}: beside a loopback console only http://127.0.0.1:<port> is accepted`,
      `CCRC_ARTIFACT_ORIGIN=${SHAPE_WORDS} is an address; artifacts need names`,
      `CCRC_ARTIFACT_ORIGIN=${SHAPE_WORDS} writes its port with a leading zero`,
      `CCRC_ARTIFACT_ORIGIN=${SHAPE_WORDS} names port 0, which is not a port`,
      `CCRC_ARTIFACT_ORIGIN=${SHAPE_WORDS} names the default port; write it without :443`,
    ]);
    for (const l of said) expect(l).not.toContain(tok.slice(3));
    // A refusal line whose value holds a tab (a hand edit systemd would trim): named by the control character (review 4285 L3-3).
    expect(bashSays(['_art_config "$1" 7788 https://a.example.org https://b.example.net "$2"; printf %s "$ART_DETAIL"'], [con, '7800\t']))
      .toEqual([`CCRC_ARTIFACT_PORT=${CTRL_WORDS} is not a port (digits only, no leading zero, 1 to 65535)`]);
  });

  it('withheld: a value with a control character and no shape is named by the control character, in the quote and the shown form', () => {
    const tok = `sk-${randomBytes(12).toString('hex')}`;
    // Row 5: a token behind a terminal escape (`ESC[0m`, whose `m` hides the shape's start from the bash test, review 4266 A1)
    // keeps the shape's words, since the server's mask still finds it; row 6: a shape and a control character, the shape's;
    // row 7: an escape inside the token (the server's mask reads past it), the shape's; row 8: a newline, the shape's.
    const split = `s\u001b[0m${tok.slice(1)}`;
    const said = bashSays(['_art_q "$1"', '_art_shown "$1"', '_art_q "$2"', '_art_shown "$2"', '_art_q "$3"', '_art_shown "$4"',
      '_art_q "$6"', '_art_q "$7"', '_art_q "$5"'],
    ['https://a\u0007.example.test', 'a\tb', `\u001b[0m${tok}`, `${tok}\u0007`, 'https://a.example.test', split, 'a\nb']);
    expect(said).toEqual([CTRL_WORDS, CTRL_WORDS, CTRL_WORDS, CTRL_WORDS, SHAPE_WORDS, SHAPE_WORDS, SHAPE_WORDS, SHAPE_WORDS,
      '"https://a.example.test"']);
    for (const l of said) expect(l).not.toContain(tok.slice(3));
  });

  it('withheld: a refused CCRC_PORT is quoted by the server\'s rule for that key, at most 8 characters, never a C1 or direction byte', () => {
    // Review 5703 F1: the setup command's and doctor's one port printer quotes as config.ts's shownRejected does for this key
    // (PORT_QUOTE_MAX): a longer value may be a credential no shape knows, so it is described by its length in characters,
    // and a value holding a C1 control or a direction mark (policy.ts rawInLog) is withheld, since this printer cannot
    // escape it. The 8-character row and the near misses beside the marks (U+00A0, U+2028, U+2065) are the controls.
    const why = (shown: string): string =>
      `CCRC_PORT=${shown} is not a plain port number: write it as digits only (1 to 65535, no leading zero)`;
    const MARK_WORDS = '(a value with a control or direction character, not shown)';
    const vals = ['abcdefgh', 'a'.repeat(9), 'a'.repeat(40), 'é'.repeat(8), 'é'.repeat(9), '7790 } x {',
      'a\u0085b', 'a‮b', 'a‏b', 'a⁧b', 'a؜b', 'a b', 'a b', 'a⁥b'];
    const said = bashSays(vals.map((_v, i) => `_art_port_why "\${${i + 1}}"`), vals);
    expect(said).toEqual([
      why('"abcdefgh"'), why('(a value of 9 characters, not shown)'), why('(a value of 40 characters, not shown)'),
      why(`"${'é'.repeat(8)}"`), why('(a value of 9 characters, not shown)'), why('(a value of 10 characters, not shown)'),
      why(MARK_WORDS), why(MARK_WORDS), why(MARK_WORDS), why(MARK_WORDS), why(MARK_WORDS),
      why('"a b"'), why('"a b"'), why('"a⁥b"'),
    ]);
    expect(said.join('\n')).not.toMatch(/[\u0085‮‏⁧؜]/);
  });

  it('expose: a name with sk- inside a word is refused in the server\'s own words, its value quoted', () => {
    const home = box('ccrc-art-mask-word-');
    seedFile(home, byoEnv('https://ccrc.example.test', 'example.test'));
    const r = runPiped(home, ['expose', 'artifacts', '--artifact-origin', 'https://disk-images.example.test', '--content-origin', 'https://content.example.invalid']);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('CCRC_ARTIFACT_ORIGIN="https://disk-images.example.test": ');
    expect(r.stderr).not.toContain('not shown');
  });

  it('expose: a shaped artifact or content label refuses, naming the key and never the value; an ordinary label passes', () => {
    const console0 = byoEnv('https://ccrc.example.test', 'example.test');
    for (const id of bashList('_ART_MASK_SHAPES')) {
      for (const which of ['artifact', 'content'] as const) {
        const label = SHAPE_SAMPLES[id]!();
        const home = box('ccrc-art-mask-');
        seedFile(home, console0);
        const ao = which === 'artifact' ? `https://${label}.art.invalid` : 'https://art.example.invalid';
        const co = which === 'content' ? `https://${label}.content.invalid` : 'https://content.example.invalid';
        const r = runPiped(home, ['expose', 'artifacts', '--artifact-origin', ao, '--content-origin', co]);
        const what = `${id} ${which}`;
        expect(r.code, `${what}: ${r.stderr}`).toBe(1);
        expect(r.stderr, what).toContain(which === 'artifact'
          ? 'CCRC_ARTIFACT_ORIGIN has a name the console\'s answer mask would alter (it has a credential\'s shape), so no link could reach you; choose another label. Nothing was written.'
          : 'CCRC_ARTIFACT_CONTENT_ORIGIN has a name the console\'s answer mask would alter (it has a credential\'s shape); both artifact hosts are held to the same rule; choose another label. Nothing was written.');
        expect(r.stderr + r.stdout, `${what}: the value is never printed`).not.toContain(label);
        expect(bytesAt(exposurePath(home)), what).toBe(console0);
      }
    }
    // A near miss of the shape (seven characters after sk-) and an ordinary label are written.
    for (const label of [`sk-${hex(7)}`, genLabel()]) {
      const home = box('ccrc-art-mask-ok-');
      seedFile(home, console0);
      const r = runPiped(home, ['expose', 'artifacts', '--artifact-origin', `https://${label}.art.invalid`, '--content-origin', 'https://content.example.invalid']);
      expect(r.code, `${label}: ${r.stderr}`).toBe(0);
      expect(bytesAt(exposurePath(home)), label).toContain(`CCRC_ARTIFACT_ORIGIN=https://${label}.art.invalid\n`);
    }
  });

  it('expose: the DuckDNS prompt names a label with a control character by that, never by a shape (wave 128, point 7)', async () => {
    const home = box('ccrc-art-ctrl-tty-');
    await seedDuckdns(home, genLabel());
    const before = bytesAt(exposurePath(home));
    const r = await runTty(home, ['artifacts'], [`${genLabel()}\tx`, genLabel()]);
    expect(r.code, r.stdout).toBe(1);
    expect(r.stdout).toContain('(a value with a control character, not shown) is not a bare DuckDNS label');
    expect(r.stdout).not.toContain('credential\'s shape');
    expect(bytesAt(exposurePath(home))).toBe(before);
  });

  it('expose: the DuckDNS prompt\'s refusals never print a shaped label', async () => {
    const sub = genLabel();
    const shaped = SHAPE_SAMPLES.genericSk!();
    // A label that is not bare (a character a label cannot hold), and the same shaped label typed twice.
    const notBare = box('ccrc-art-mask-tty-');
    await seedDuckdns(notBare, sub);
    const before = bytesAt(exposurePath(notBare));
    const r = await runTty(notBare, ['artifacts'], [`${shaped}!`, genLabel()]);
    expect(r.code, r.stdout).toBe(1);
    expect(r.stdout).toContain('(a value with a credential\'s shape, not shown) is not a bare DuckDNS label');
    expect(r.stdout.split(shaped).length, 'the label shows only where the terminal echoed it').toBe(2);
    const twice = await runTty(notBare, ['artifacts'], [shaped, shaped]);
    expect(twice.code, twice.stdout).toBe(1);
    expect(twice.stdout).toContain('(a value with a credential\'s shape, not shown) is the artifact host already');
    expect(twice.stdout.split(shaped).length, 'the label shows only where it was typed').toBe(3);
    expect(bytesAt(exposurePath(notBare))).toBe(before);
    // The console's own name, when that name is shaped (a box written before the tier refused such names).
    const own = box('ccrc-art-mask-tty-own-');
    seedFile(own, duckdnsEnv(shaped, ''));
    const o = await runTty(own, ['artifacts'], [shaped, genLabel()]);
    expect(o.code, o.stdout).toBe(1);
    expect(o.stdout).toContain('(a value with a credential\'s shape, not shown) is the console\'s own name');
    expect(o.stdout.split(shaped).length, 'the label shows only where it was typed').toBe(2);
  });

  it('expose: a refusal never quotes a value with a credential\'s shape, whichever rule refuses it', () => {
    // The site rule is decided before the mask (as the server decides it): a shaped label under the console's own domain is
    // refused for the site, and the refusal says so without quoting the value.
    const label = SHAPE_SAMPLES.genericSk!();
    const home = box('ccrc-art-mask-site-');
    seedFile(home, byoEnv('https://ccrc.example.test', 'example.test'));
    const r = runPiped(home, ['expose', 'artifacts', '--artifact-origin', `https://${label}.example.test`, '--content-origin', 'https://content.example.invalid']);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('CCRC_ARTIFACT_ORIGIN=(a value with a credential\'s shape, not shown): it fails the site rule against the '
      + 'console\'s host (a name with a credential\'s shape is not shown). Nothing was written.');
    expect(r.stderr).not.toContain('answer mask');
    expect(r.stderr + r.stdout).not.toContain(label);
    // A shaped console host: the site rule's words would name it and the suffix it shares; they are withheld too.
    const shapedSite = `${SHAPE_SAMPLES.genericSk!()}.test`;
    const home2 = box('ccrc-art-mask-site2-');
    seedFile(home2, byoEnv(`https://ccrc.${shapedSite}`, shapedSite));
    const r2 = runPiped(home2, ['expose', 'artifacts', '--artifact-origin', `https://art.${shapedSite}`, '--content-origin', 'https://content.example.invalid']);
    expect(r2.code, r2.stderr).toBe(1);
    expect(r2.stderr).toContain('it fails the site rule against the console\'s host (a name with a credential\'s shape is not shown)');
    expect(r2.stderr + r2.stdout).not.toContain(shapedSite.split('.')[0]!);
    // The grammar's refusal of a value that holds a token never quotes it either.
    const jwt = SHAPE_SAMPLES.jwt!();
    const home3 = box('ccrc-art-mask-grammar-');
    seedFile(home3, byoEnv('https://ccrc.example.test', 'example.test'));
    const r3 = runPiped(home3, ['expose', 'artifacts', '--artifact-origin', `https://${jwt}.art.invalid`, '--content-origin', 'https://content.example.invalid']);
    expect(r3.code, r3.stderr).toBe(1);
    expect(r3.stderr).toContain('CCRC_ARTIFACT_ORIGIN=(a value with a credential\'s shape, not shown) is not a bare https origin');
    expect(r3.stderr + r3.stdout).not.toContain(jwt);
  });
});

// X5-FU item 4 (x5-fu-a4-expose-nits): the console port as the service manager reads it, and the stored-port remedy only where it
// can work.
describe('ccrc expose artifacts: the console port (X5-FU item 4)', () => {
  const flags = ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid', '--content-origin', 'https://content.example.invalid'];

  it('expose: a CCRC_PORT line with a space before its = refuses, never read as the default', () => {
    // _box_unit_env decides what ccrc.service receives: a CCRC_PORT line it cannot decide is refused with its words.
    for (const line of ['CCRC_PORT =7790\n', 'CCRC_PORT\t=7790\n', '  CCRC_PORT =7790\n', 'export CCRC_PORT =7790\n', 'CCRC_PORT = 7790\n',
      'export CCRC_PORT=7790\n', 'export\tCCRC_PORT=7790\n', 'FOO=a\\\nCCRC_PORT=7790\n']) {
      const home = box('ccrc-art-spaced-');
      seedFile(home, byoEnv('https://ccrc.example.test', 'example.test'));
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), line);
      const r = runPiped(home, flags, AS_LINUX);
      expect(r.code, `${JSON.stringify(line)}: ${r.stderr}`).toBe(1);
      expect(r.stderr, line).toContain('ccrc.env names CCRC_PORT in a shape this reader does not decide');
      expect(r.stderr, line).toContain('as KEY=value: no space before or after \'=\', no export');
      expect(r.stderr, line).toContain('. Nothing was written.');
      expect(bytesAt(exposurePath(home)), line).toBe(byoEnv('https://ccrc.example.test', 'example.test'));
    }
    // A carriage return inside a line makes the whole file undecided, whatever names the key.
    const cr = box('ccrc-art-spaced-cr-');
    seedFile(cr, byoEnv('https://ccrc.example.test', 'example.test'));
    writeFileSync(join(cr, '.ccrc', 'ccrc.env'), 'A=1\rCCRC_PORT=7790\n');
    const rc = runPiped(cr, flags, AS_LINUX);
    expect(rc.code, rc.stderr).toBe(1);
    expect(rc.stderr).toContain('has a carriage return inside a line');
    expect(bytesAt(exposurePath(cr))).toBe(byoEnv('https://ccrc.example.test', 'example.test'));
    // A line that only names the key further on, or a comment, is no such line.
    for (const line of ['# CCRC_PORT =7790\n', 'XCCRC_PORT =1\nCCRC_PORT=7789\n']) {
      const home = box('ccrc-art-spaced-ok-');
      seedFile(home, byoEnv('https://ccrc.example.test', 'example.test'));
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), line);
      const r = runPiped(home, flags, AS_LINUX);
      expect(r.code, `${JSON.stringify(line)}: ${r.stderr}`).toBe(0);
      expect(r.stderr, line).toBe('');
    }
  });

  it('expose: a console arm\'s re-run beside a CCRC_PORT line with a space before its = drops the artifact keys and says why', async () => {
    const home = box('ccrc-art-spaced-carry-');
    await seedByo(home, 'https://ccrc.example.test', 'example.test');
    const [ao, co] = ['https://art.example.invalid', 'https://content.example.invalid'];
    expect(runPiped(home, ['expose', 'artifacts', '--artifact-origin', ao, '--content-origin', co], AS_LINUX).code).toBe(0);
    writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'CCRC_PORT =7788\n');
    // POISON runs as Linux too (FORCE_LINUX): the words below are the Linux unit reader's.
    const again = await runTty(home, ['byo'], ['https://ccrc.example.test', 'example.test', ''], POISON);
    expect(again.code, again.stdout).toBe(0);
    expect(again.stdout).toContain('artifacts turned off: ');
    expect(again.stdout).toContain('names CCRC_PORT in a shape this reader does not decide');
    expect(again.stdout, 'and how to make it decided').toContain(': rewrite the line naming CCRC_PORT in ');
    expect(bytesAt(exposurePath(home))).toBe(byoEnv('https://ccrc.example.test', 'example.test'));
  });

  it('expose: beside a console on the default artifact port the remedy is the console\'s, not --off', () => {
    for (const stored of [false, true]) {
      const home = box('ccrc-art-defport-');
      const base = byoEnv('https://ccrc.example.test', 'example.test')
        + (stored ? artKeys('https://art.example.invalid', 'https://content.example.invalid', 7790) : '');
      seedFile(home, base);
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'CCRC_PORT=7790\n');
      const r = runPiped(home, flags);
      expect(r.code, `${stored}: ${r.stderr}`).toBe(1);
      expect(r.stderr, String(stored)).toContain('CCRC_ARTIFACT_PORT="7790" is the console\'s own port. The console itself listens on 7790, '
        + 'the port this command writes for the tier, so the tier cannot be set on this box until the console\'s port (CCRC_PORT in ');
      expect(r.stderr, String(stored)).toContain(') changes and the server restarts; then run ccrc expose artifacts --off and ccrc expose artifacts again. Nothing was written.');
      expect(r.stderr, String(stored)).not.toContain('Turn the tier off first');
      expect(bytesAt(exposurePath(home)), String(stored)).toBe(base);
    }
  });

  it('reader: a directory is never read: nothing and rc 1, rc 2 (not decided) in unit mode, and no shell error', () => {
    const home = mkTmp('artdir-');
    const dir = join(home, 'ccrc.env');
    mkdirSync(dir);
    const r = spawnSync(BASH, ['-c', 'source "$1"; _box_env_value "$2" CCRC_PORT; echo "rc=$?"; _box_env_value "$2" CCRC_PORT unit; echo "rc=$?"',
      '_', CCRC_SRC, dir], { env: fixtureEnv(home), cwd: home, encoding: 'utf8' });
    expect(r.stderr).toBe('');
    expect(r.stdout).toBe('rc=1\nrc=2\n');
  });

  it('expose: on a Mac an export CCRC_PORT line is the port the job receives, never the default', () => {
    // The launchd job sources the file with bash, which drops the export word: the console is on 7790.
    const home = box('ccrc-art-mac-export-');
    seedFile(home, byoEnv('https://ccrc.example.test', 'example.test'));
    writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'export CCRC_PORT=7790\n');
    const r = runPiped(home, flags, { rec: 'ok', extra: FORCE_DARWIN });
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('CCRC_ARTIFACT_PORT="7790" is the console\'s own port. The console itself listens on 7790');
    expect(bytesAt(exposurePath(home))).toBe(byoEnv('https://ccrc.example.test', 'example.test'));
  });

  it('expose: a CCRC_PORT the exposure file names is refused, since the rewrite drops it', () => {
    // The second EnvironmentFile decides the port today, and this command writes that file again without the line, so the
    // console's port after the run is ccrc.env's: judging the tier against the line it drops would pass a clash.
    const home = box('ccrc-art-exp-port-');
    const base = byoEnv('https://ccrc.example.test', 'example.test') + 'CCRC_PORT=7800\n';
    seedFile(home, base);
    writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'CCRC_PORT=7790\n');
    const r = runPiped(home, flags, AS_LINUX);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('names CCRC_PORT, and every ccrc expose write rewrites that file without it, so the console\'s port after the next '
      + `write is not that one: move the CCRC_PORT line to ${join(home, '.ccrc', 'ccrc.env')}, after checking what CCRC_PORT that file `
      + 'already names: keep one line there. Nothing was written.');
    expect(bytesAt(exposurePath(home))).toBe(base);
  });

  it('expose: an undecided CCRC_PORT line in the exposure file gets the one-step remedy on both platforms (X5-FU2 item 1)', () => {
    // Linux's unit reader and the Mac's shell reader word an undecided line otherwise; both remedies send it to ccrc.env.
    const fix = (home: string): string => `remove the CCRC_PORT line from ${exposurePath(home)} and write it in ${join(home, '.ccrc', 'ccrc.env')} `
      + 'as KEY=value, digits only, after checking what CCRC_PORT that file already names: keep one line there. Nothing was written.';
    // The last line's value has a credential's shape: the remedy names the line, never its bytes (the review of item 1).
    const shaped = `sk-${randomBytes(12).toString('hex')}`;
    for (const os of [FORCE_LINUX, FORCE_DARWIN]) {
      for (const line of ['CCRC_PORT =7789\n', 'export CCRC_PORT =7789\n', '  CCRC_PORT\t= 7789\n', `export\tCCRC_PORT= ${shaped}\n`]) {
        const home = box('ccrc-art-exp-undecided-');
        const base = byoEnv('https://ccrc.example.test', 'example.test') + line;
        seedFile(home, base);
        const r = runPiped(home, flags, { rec: 'ok', extra: os });
        const what = `${os.OSTYPE} ${JSON.stringify(line)}`;
        expect(r.code, `${what}: ${r.stderr}`).toBe(1);
        expect(r.stderr, what).toContain(`: ${fix(home)}`);
        expect(r.stderr, what).not.toContain('or delete it');
        expect(r.stdout + r.stderr, what).not.toContain(shaped);
        expect(bytesAt(exposurePath(home)), what).toBe(base);
      }
    }
    // CONTROL, on a Mac: an undecided line of the exposure file that sets another key keeps the shell reader's own remedy.
    const other = box('ccrc-art-exp-undecided-other-');
    const base = byoEnv('https://ccrc.example.test', 'example.test') + 'NOTE=two words\n';
    seedFile(other, base);
    const r = runPiped(other, flags, { rec: 'ok', extra: FORCE_DARWIN });
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('is not a plain NAME=value line');
    expect(r.stderr).toContain(`— or delete it (ccrc expose rewrites the exposure file). Nothing was written.`);
    expect(r.stderr).not.toContain('remove the CCRC_PORT line');
    expect(bytesAt(exposurePath(other))).toBe(base);
    // CONTROL, on a Mac: an undecided CCRC_PORT line in ccrc.env keeps the shell reader's own remedy, even when the exposure
    // file's line of the same number is a CCRC_PORT line (the review of item 1).
    const envSide = box('ccrc-art-exp-undecided-env-');
    const expBase = byoEnv('https://ccrc.example.test', 'example.test') + 'CCRC_PORT=7000\n';
    seedFile(envSide, expBase);
    writeFileSync(join(envSide, '.ccrc', 'ccrc.env'), 'NOTE_A=1\nNOTE_B=2\nNOTE_C=3\nNOTE_D=4\nCCRC_PORT =7789\n');
    const e = runPiped(envSide, flags, { rec: 'ok', extra: FORCE_DARWIN });
    expect(e.code, e.stderr).toBe(1);
    expect(e.stderr).toContain(`${join(envSide, '.ccrc', 'ccrc.env')} line 5 is not a plain NAME=value line`);
    expect(e.stderr).toContain(`: rewrite line 5 of ${join(envSide, '.ccrc', 'ccrc.env')} as NAME=value`);
    expect(e.stderr).not.toContain('remove the CCRC_PORT line');
    expect(bytesAt(exposurePath(envSide))).toBe(expBase);
  }, 60_000);

  // Wave 128, point 6 (D-9557): the Mac arm's line pattern runs in the C locale, so under a UTF-8 locale a Unicode blank
  // (U+3000, U+2003, U+2000, U+1680) leading the line, after `export` or before `=` no longer counts as a blank: such a
  // line keeps the shell reader's own remedy, as it does under C. A plain blank still counts (the control).
  const LOCALE = 'C.UTF-8';
  const u = (cp: number): string => String.fromCodePoint(cp);
  it.each<[string, string, boolean]>([
    ['U+3000 leading the line', `${u(0x3000)}CCRC_PORT=7789\n`, false],
    ['U+3000 after export', `export${u(0x3000)}CCRC_PORT=7789\n`, false],
    ['U+2003 before =', `CCRC_PORT${u(0x2003)}=7789\n`, false],
    ['U+2003 after export and a space', `export ${u(0x2003)}CCRC_PORT=7789\n`, false],
    ['U+1680 leading the line', `${u(0x1680)}CCRC_PORT=7789\n`, false],
    ['U+2000 leading the line', `${u(0x2000)}CCRC_PORT=7789\n`, false],
    ['CONTROL: a tab after export, which both locales read alike', 'export\tCCRC_PORT= 7789\n', true],
  ])('expose: on a Mac under a UTF-8 locale, %s: the CCRC_PORT remedy only where C reads a blank (D-9557)', (_what, line, port) => {
    // The locale must be installed and must make bash read each of the four spaces as a blank, or the shape measures nothing.
    for (const cp of [0x3000, 0x2003, 0x2000, 0x1680]) {
      const probe = spawnSync(BASH, ['-c', '[[ $1 =~ ^[[:blank:]]$ ]]', '_', u(cp)], { env: { ...process.env, LC_ALL: LOCALE } });
      expect(probe.status, `the ${LOCALE} locale is not installed here, or bash does not read U+${cp.toString(16).toUpperCase()} `
        + 'as a blank in it: this shape was not measured').toBe(0);
    }
    const portFix = 'remove the CCRC_PORT line from';
    const home = box('ccrc-art-exp-locale-');
    const base = byoEnv('https://ccrc.example.test', 'example.test') + line;
    seedFile(home, base);
    const r = runPiped(home, flags, { rec: 'ok', extra: { ...FORCE_DARWIN, LC_ALL: LOCALE } });
    expect(r.code, r.stderr).toBe(1);
    if (port) expect(r.stderr).toContain(portFix);
    else {
      expect(r.stderr).toContain('is not a plain NAME=value line');
      expect(r.stderr).toContain('— or delete it (ccrc expose rewrites the exposure file). Nothing was written.');
      expect(r.stderr).not.toContain(portFix);
    }
    expect(bytesAt(exposurePath(home))).toBe(base);
  });

  it('expose: the Mac arm\'s read of the exposure file prints no path when the file is gone at the read (review 4266 A2)', () => {
    // Forced without a race: the reader's answer names line 1 of an exposure file that is not there when the line is read.
    const home = box('ccrc-art-exp-gone-');
    const gone = join(home, '.ccrc', 'gone.env');
    const r = spawnSync(BASH, ['-c', [
      'source "$1"; CCRC_EXPOSURE_FILE=$2',
      '_box_unit_env() { BEP_LINE=1; BUE_WHY="$CCRC_EXPOSURE_FILE line 1 is not a plain NAME=value line"; return 2; }',
      '_exp_art_cport; echo "rc=$? fix=$EXP_CPORT_FIX"',
    ].join('\n'), '_', CCRC_SRC, gone], { env: env(home, { rec: 'ok', extra: FORCE_DARWIN }), cwd: home, encoding: 'utf8' });
    expect(r.stderr).toBe('');
    // The line was not read, so it is not the CCRC_PORT remedy: the reader's own one, which the caller prints.
    expect(r.stdout).toBe(`rc=1 fix=look at what is really there (ls -ld ${gone})\n`);
  });
});

// ── the Caddyfile's console port (X5-FU2 item 4) ──────────────────────────
// Every console arm (`duckdns`, `byo`, `ip`) and `artifacts --off` writes the Caddyfile through `_exp_caddyfile`, whose
// console port is `_exp_console_port`'s: the one key reader (`_exp_art_cport`, through `_box_unit_env`), asked for the port
// ccrc.service receives after the arm's own write, wherever that reader decides, and the plain read of ccrc.env (default
// 7788) where it does not (the coordinator's ruling, way 2: move the value, not the refusal). The first case pins, for one
// shape of each class on each platform, with and without a CCRC_PORT line in the exposure file (which the arm's write drops,
// so it never moves the port), what the writer puts in each console arm's Caddyfile; the second runs each arm end to end on
// the shapes whose answer depends on the reader. No console arm refuses any of them. The plan's Results (Follow-up wave
// X5-FU2, item 4) say which of the 25 measured shapes each class stands for.

/** One shape of each class: [class, the ccrc.env bytes (null: no file), the port on Linux, the port on a Mac]. */
const PORT_CLASSES: Array<[string, string | null, string, string]> = [
  ['no port line (no file)', null, '7788', '7788'],
  ['no port line (an empty value)', 'CCRC_PORT=\n', '7788', '7788'],
  ['decided alike (quoted)', "CCRC_PORT='9999'\n", '9999', '9999'],
  ['decided alike (written as read)', 'CCRC_PORT=abc\n', 'abc', 'abc'],
  // Wave 128, point 4: on Linux too the writer takes what systemd hands the server, blanks trimmed and an empty value the
  // default, where the reader decides and the port test passes it (it wrote the value as read before).
  ['decided, read otherwise (a trailing blank)', 'CCRC_PORT=9999 \n', '9999', '9999'],
  // A Mac's reader does not decide this line (bash reads it as a command), so its writer keeps the plain read.
  ['decided on Linux only (a leading blank)', 'CCRC_PORT= 9999\n', '9999', ' 9999'],
  // More than bytes on a Mac (the coordinator's ruling A): the old writer put the quotes, or an empty port, in the proxy line.
  ['decided, read otherwise (quoted, then a blank)', "CCRC_PORT='9999' \n", '9999', '9999'],
  ['decided, read otherwise (empty, then a blank)', 'CCRC_PORT= \n', '7788', '7788'],
  ['decided on a Mac only (export)', 'export CCRC_PORT=9999\n', '7788', '9999'],
  // Review 4266 L3-2: a tab after `export` is the shell reader's too, a positive case on the Mac (wave 128, point 7).
  ['decided on a Mac only (export, then a tab)', 'export\tCCRC_PORT=9999\n', '7788', '9999'],
  // A later export line wins, or empties the port, as the job's shell has it.
  ['decided on a Mac only (a later export line)', 'CCRC_PORT=9999\nexport CCRC_PORT=8888\n', '9999', '8888'],
  ['decided on a Mac only (a later export line, empty)', 'CCRC_PORT=9999\nexport CCRC_PORT=\n', '9999', '7788'],
  // A value the server rejects on an export line keeps the old answer on a Mac: config.ts listens on 7788 for it, and the
  // writer takes the reader's value only when `_art_port` passes it (review 4266 F1); a blank and a brace too (A4).
  ['a Mac export line the server rejects (abc)', 'export CCRC_PORT=abc\n', '7788', '7788'],
  ['a Mac export line the server rejects (70000)', 'export CCRC_PORT=70000\n', '7788', '7788'],
  ['a Mac export line the server rejects (0)', 'export CCRC_PORT=0\n', '7788', '7788'],
  ['a Mac export line the server rejects (-n)', 'export CCRC_PORT=-n\n', '7788', '7788'],
  ['a Mac export line the server rejects (after a plain 7788)', 'CCRC_PORT=7788\nexport CCRC_PORT=abc\n', '7788', '7788'],
  ['a Mac export line the server rejects (a blank and a brace)', "export CCRC_PORT='7790 } x {'\n", '7788', '7788'],
  // The plain spelling of -n is printed as written on both platforms; the old writer's echo printed an empty port (A3).
  ['decided alike (-n, printed as written)', 'CCRC_PORT=-n\n', '-n', '-n'],
  ['decided on Linux only (indented)', '  CCRC_PORT=9999\n', '9999', '9999'],
  ['decided on Linux only (CRLF)', 'CCRC_PORT=9999\r\n', '9999', '9999'],
  ['undecided, the plain read finds it (non-ASCII above)', 'NOTE=café\nCCRC_PORT=9999\n', '9999', '9999'],
  ['undecided, the plain read finds it (a NUL byte)', 'A=1\u0000\nCCRC_PORT=9999\n', '9999', '9999'],
  ['undecided, the plain read misses it (a space before =)', 'CCRC_PORT =9999\n', '7788', '7788'],
  // A file the shell reader does not decide whole keeps the plain read on a Mac, even for a port line bash reads otherwise
  // (the item's review: a writer reading ccrc.env as bash does, without asking the reader, passed every class above).
  ['undecided on a Mac, bash reads the line otherwise (export)', 'NOTE=two words\nexport CCRC_PORT=9999\n', '7788', '7788'],
  ['undecided on a Mac, bash reads the line otherwise (a trailing blank)', 'NOTE=two words\nCCRC_PORT=9999 \n', '9999', '9999 '],
];
const PLATFORMS: Array<[string, Record<string, string>]> = [['linux', FORCE_LINUX], ['darwin', FORCE_DARWIN]];
const portCaddyfile = (site: string, port: string, ip = false): string =>
  `${site} {\n${ip ? '    tls internal\n' : ''}    reverse_proxy 127.0.0.1:${port}\n}\n`;

describe('ccrc expose: the Caddyfile\'s console port (X5-FU2 item 4)', () => {
  it('the writer: one shape of each class, on each platform, with and without a CCRC_PORT line in the exposure file', () => {
    const got: string[] = [];
    const want: string[] = [];
    for (const [os, extra] of PLATFORMS) {
      for (const [cls, body, linux, darwin] of PORT_CLASSES) {
        for (const expLine of [false, true]) {
          const home = box('ccrc-art-cport-w-');
          mkdirSync(join(home, '.ccrc'), { recursive: true });
          if (body !== null) writeFileSync(join(home, '.ccrc', 'ccrc.env'), body);
          writeFileSync(exposurePath(home), byoEnv('https://ccrc.example.test', 'example.test') + (expLine ? 'CCRC_PORT=7000\n' : ''));
          // The three console arms' writes, each into a fresh Caddyfile: duckdns and byo name a host, ip an address.
          const r = spawnSync(BASH, ['-c', [
            'source "$1"',
            'for a in duckdns:box.duckdns.test byo:ccrc.example.test ip:198.51.100.7; do',
            '  rm -f "$CCRC_CADDYFILE"; _exp_caddyfile "${a#*:}" "" "${a%%:*}" >/dev/null || exit 9',
            '  printf "<%s>" "$(cat "$CCRC_CADDYFILE"; printf .)"',
            'done',
          ].join('\n'), '_', CCRC_SRC], { env: env(home, { rec: 'ok', extra }), cwd: home, encoding: 'utf8' });
          const port = os === 'linux' ? linux : darwin;
          const what = `${os} | ${cls}${expLine ? ' | exposure CCRC_PORT=7000' : ''}`;
          got.push(`${what} | ${r.status} | ${r.stderr} | ${r.stdout}`);
          want.push(`${what} | 0 |  | <${portCaddyfile('box.duckdns.test', port)}.><${portCaddyfile('ccrc.example.test', port)}.>`
            + `<${portCaddyfile('https://198.51.100.7', port, true)}.>`);
        }
      }
    }
    expect(got).toEqual(want);
  }, 120_000);

  it('each console arm end to end, on the shapes whose answer depends on the reader, beside a CCRC_PORT line in the exposure file', async () => {
    const e2e = ['decided, read otherwise (a trailing blank)', 'decided on a Mac only (export)',
      'undecided, the plain read misses it (a space before =)'];
    const shapes = PORT_CLASSES.filter(([cls]) => e2e.includes(cls));
    expect(shapes).toHaveLength(3);
    for (const [os, extra] of PLATFORMS) {
      for (const [cls, body, linux, darwin] of shapes) {
        const port = os === 'linux' ? linux : darwin;
        const what = `${os} | ${cls}`;
        const plant = (home: string, exposure: string): void => {
          seedFile(home, exposure + 'CCRC_PORT=7000\n');
          writeFileSync(join(home, '.ccrc', 'ccrc.env'), body ?? '');
        };
        // duckdns, byo and ip, on the pty as an operator runs them, over a box first exposed under another name. The DuckDNS
        // label is built at run time, never a fixed registrable name (the plan's Global Constraints).
        const sub = genLabel();
        for (const [arm, entries, site, ip] of [
          ['duckdns', [sub, TOKEN, ''], `${sub}.duckdns.org`, false],
          ['byo', ['https://ccrc.example.test', 'example.test', ''], 'ccrc.example.test', false],
          ['ip', [''], `https://${IP_ADDR}`, true],
        ] as Array<[string, string[], string, boolean]>) {
          const home = box(`ccrc-art-cport-${arm}-`);
          quietSs(home);
          stubHostname(home, IP_ADDR);
          plant(home, byoEnv('https://old.example.test', 'example.test'));
          const r = await runTty(home, [arm], entries, { rec: 'ok', extra });
          expect(r.code, `${what} | ${arm}: ${r.stdout}`).toBe(0);
          expect(bytesAt(caddyfilePath(home)), `${what} | ${arm}`).toBe(portCaddyfile(site, port, ip));
          expect(bytesAt(exposurePath(home)), `${what} | ${arm}`).not.toContain('CCRC_PORT');
        }
        // artifacts --off, piped: the console's block alone, at the same port.
        const home = box('ccrc-art-cport-off-');
        plant(home, byoEnv('https://ccrc.example.test', 'example.test')
          + artKeys('https://art.example-a.test', 'https://content.example-b.test'));
        const r = runPiped(home, ['expose', 'artifacts', '--off'], { rec: 'ok', extra });
        expect(r.code, `${what} | --off: ${r.stderr}`).toBe(0);
        expect(bytesAt(caddyfilePath(home)), `${what} | --off`).toBe(portCaddyfile('ccrc.example.test', port));
      }
    }
    // The artifacts arm itself, beside an export line and no CCRC_PORT line in the exposure file: on Linux it refuses as it did
    // before this item (the reader does not decide the line); on a Mac its Caddyfile now names the port its own check read.
    for (const [os, extra] of PLATFORMS) {
      const home = box('ccrc-art-cport-on-');
      const base = byoEnv('https://ccrc.example.test', 'example.test');
      seedFile(home, base);
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'export CCRC_PORT=9999\n');
      const r = runPiped(home, ['expose', 'artifacts', '--artifact-origin', 'https://art.example.invalid', '--content-origin',
        'https://content.example.invalid'], { rec: 'ok', extra });
      if (os === 'linux') {
        expect(r.code, r.stderr).toBe(1);
        expect(r.stderr).toContain('names CCRC_PORT in a shape this reader does not decide');
        expect(bytesAt(exposurePath(home))).toBe(base);
        expect(bytesAt(caddyfilePath(home))).toBeNull();
      } else {
        expect(r.code, r.stderr).toBe(0);
        expect(bytesAt(caddyfilePath(home))).toBe(LOG_BLOCK + portCaddyfile('ccrc.example.test', '9999')
          + artBlock('art.example.invalid', 'content.example.invalid'));
      }
    }
  }, 120_000);
});
