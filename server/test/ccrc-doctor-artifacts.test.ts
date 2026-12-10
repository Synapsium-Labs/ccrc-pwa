// `ccrc doctor`, part: the artifact names (X5 A4.2). `name` resolves every host of CCRC_DDNS_DOMAIN's comma list, and `artifacts`
// judges the three keys `ccrc expose artifacts` writes, the Caddyfile block for the two hosts and the listener behind it.
// Hosts here are reserved test names, or `duckdns.org` names whose label is generated per run.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { installDoctorHooks, BASH, CHECKS_SRC, EXPOSED_HOST, ccrcIn, doctorEnv, healthy, runDoctor, lineFor, skipLineFor, remedyFor, writeExposureEnv, stub, stubBin, curlCalls, performCaddyCeremony } from './ccrc-doctorFixture.js';
import { ARTIFACT_NOT_FOUND_BODY } from '../src/artifacts/routes.js';

removeTmpFixturesEachTest();
installDoctorHooks();

interface Names { a: string; b: string; port: number }
const label = (): string => 't' + randomBytes(6).toString('hex');
const names = (): Names => ({ a: `${label()}.duckdns.org`, b: `${label()}.duckdns.org`, port: 7791 });
// The cases that assert the Linux unit reader's words run as Linux on every runner: on a Mac `_box_unit_env_shell` words an
// undecided line otherwise (review 4211 A1), as `FORCE_LINUX` does in ccrc-expose-artifacts.test.ts.
const AS_LINUX = { OSTYPE: 'linux-gnu' };
/** A Mac, for the one case that measures the Mac arm of the port remedy (X5-FU2 item 1); it reads the artifacts line only. */
const AS_DARWIN = { OSTYPE: 'darwin23' };

/** The three keys as `ccrc expose artifacts` writes them, appended to the fixture's exposure file; `omit` drops keys. */
function plantKeys(home: string, n: Names, omit: string[] = []): void {
  const rows: [string, string][] = [
    ['CCRC_ARTIFACT_ORIGIN', `https://${n.a}`], ['CCRC_ARTIFACT_CONTENT_ORIGIN', `https://${n.b}`], ['CCRC_ARTIFACT_PORT', String(n.port)]];
  appendFileSync(join(home, '.ccrc', 'exposure.env'), rows.filter(([k]) => !omit.includes(k)).map(([k, v]) => `${k}=${v}\n`).join(''));
}

/** The artifact block after the console's, in the shape the expose arm writes, then the ceremony again (the copy is current). */
function plantBlock(home: string, n: Names, port = n.port): void {
  appendFileSync(join(home, '.ccrc', 'Caddyfile'), `\n${n.a}, ${n.b} {\n    reverse_proxy 127.0.0.1:${port}\n}\n`);
  performCaddyCeremony(home);
}

/** A `curl` that answers the probe URL from `fixture-art-{code,body,exit}` and every other URL as the fixture's own stub does
 *  (renamed `curl-base`); every argv is logged. Builtins only: this PATH holds no system directory. */
function stubProbe(home: string, port: number, answer: { code?: number; body?: string; exit?: number }): void {
  const base = join(stubBin(home), 'curl-base');
  if (!existsSync(base)) renameSync(join(stubBin(home), 'curl'), base);   // the first call only: later ones replace the probe stub
  stub(home, 'curl', [
    'printf \'%s\\n\' "$*" >> "$HOME/curl-calls"',
    'url=; for a in "$@"; do url="$a"; done',
    `if [ "$url" = "http://127.0.0.1:${port}/" ]; then`,
    '  if [ -f "$HOME/fixture-art-exit" ]; then read -r c < "$HOME/fixture-art-exit"; echo "curl: ($c) fixture" >&2; exit "$c"; fi',
    // A per-Host answer (`fixture-art-{code,body}-<host>`) wins over the shared one, as a listener fencing one name would.
    '  h=; for a in "$@"; do case "$a" in "Host: "*) h="${a#Host: }" ;; esac; done',
    '  cf="$HOME/fixture-art-code"; [ -f "$cf-$h" ] && cf="$cf-$h"; bf="$HOME/fixture-art-body"; [ -f "$bf-$h" ] && bf="$bf-$h"',
    '  code=200; [ -f "$cf" ] && read -r code < "$cf"',
    '  body=; [ -f "$bf" ] && read -r body < "$bf"',
    '  printf \'%s\\n%s\' "$body" "$code"; exit 0',
    'fi',
    `exec "$HOME/stub-bin/curl-base" "$@"`,
  ].join('\n'));
  writeFileSync(join(home, 'fixture-art-code'), String(answer.code ?? 404));
  writeFileSync(join(home, 'fixture-art-body'), answer.body ?? ARTIFACT_NOT_FOUND_BODY);
  if (answer.exit === undefined) rmSync(join(home, 'fixture-art-exit'), { force: true });
  else writeFileSync(join(home, 'fixture-art-exit'), String(answer.exit));
}

/** A healthy box whose exposure file carries the artifact keys and whose Caddyfile carries their block. */
function artifactBox(prefix: string, n: Names, answer: { code?: number; body?: string; exit?: number } = {}): string {
  const home = healthy(prefix);
  plantKeys(home, n);
  plantBlock(home, n);
  stubProbe(home, n.port, answer);
  return home;
}

/** A case that runs the whole doctor more than once outlasts vitest's 20 s on a loaded box. */
const SLOW = 120_000;
const artifactLine =(out: string): string => lineFor(out, 'artifacts') ?? '';

describe('ccrc doctor: artifacts', () => {
  it('doctor: name resolves every host in the list', () => {
    const n = names();
    const home = healthy('ccrc-doctor-art-name-');
    writeExposureEnv(home, { domain: `${EXPOSED_HOST},${n.a},${n.b}` });
    const r = runDoctor(home);
    const l = lineFor(r.stdout, 'name');
    expect(l, r.stdout).toMatch(/^PASS name: /);
    expect(l).toContain(`(and ${n.a}, ${n.b} resolve)`);
    // …and one host that does not resolve is named, with today's remedy.
    stub(home, 'getent', [
      'printf \'%s\\n\' "$*" >> "$HOME/getent-calls"',
      'while IFS= read -r bad; do [ "$bad" = "$2" ] && exit 2; done < "$HOME/fixture-getent-down"',
      'while IFS= read -r l; do printf \'%s\\n\' "$l"; done < "$HOME/fixture-getent"',
    ].join('\n'));
    writeFileSync(join(home, 'fixture-getent-down'), `${n.a}\n`);
    const r2 = runDoctor(home);
    const f = lineFor(r2.stdout, 'name');
    expect(f, r2.stdout).toMatch(/^FAIL name: /);
    expect(f).toContain(`${n.a} does not resolve`);
    expect(f).not.toContain(n.b);
    expect(remedyFor(r2.stdout, 'name')).toContain('ccrc-ddns');
  }, SLOW);

  it('doctor: name never prints a host with a credential\'s shape, naming its key; an ordinary host is still shown (X5-FU2 item 2)', () => {
    // A DuckDNS label written before X5-FU's refusal: `sk-` and twelve token characters, built per run.
    const shaped = `sk-${randomBytes(6).toString('hex')}.duckdns.org`;
    const token = shaped.slice(3, 15);
    const HIDDEN = 'a host of CCRC_DDNS_DOMAIN (a value with a credential\'s shape, not shown)';
    const n = names();
    const home = healthy('ccrc-doctor-art-name-shaped-');
    const said = (): string => { const r = runDoctor(home); return [lineFor(r.stdout, 'name') ?? '', remedyFor(r.stdout, 'name') ?? ''].join('\n'); };
    // An artifact host with the shape, beside an ordinary one: both resolve.
    writeExposureEnv(home, { domain: `${EXPOSED_HOST},${shaped},${n.b}` });
    let s = said();
    expect(s).toMatch(/^PASS name: /);
    expect(s).toContain(`(and ${HIDDEN}, ${n.b} resolve)`);
    expect(s).not.toContain(token);
    // The console's own host with the shape (the first, the one compared with this box's addresses).
    writeExposureEnv(home, { domain: `${shaped},${n.a}` });
    s = said();
    expect(s).toContain(`${HIDDEN} resolves`);
    expect(s).toContain(`(and ${n.a} resolve)`);
    expect(s).not.toContain(token);
    // The shaped host does not resolve: the FAIL names the key.
    stub(home, 'getent', [
      'while IFS= read -r bad; do [ "$bad" = "$2" ] && exit 2; done < "$HOME/fixture-getent-down"',
      'while IFS= read -r l; do printf \'%s\\n\' "$l"; done < "$HOME/fixture-getent"',
    ].join('\n'));
    writeFileSync(join(home, 'fixture-getent-down'), `${shaped}\n`);
    writeExposureEnv(home, { domain: `${EXPOSED_HOST},${shaped},${n.b}` });
    s = said();
    expect(s).toMatch(/^FAIL name: /);
    expect(s).toContain(`${HIDDEN} does not resolve`);
    expect(s).not.toContain(token);
    // No getent: the WARN and its remedy name every host as shown, the list joined as written.
    rmSync(join(stubBin(home), 'getent'));
    s = said();
    expect(s).toMatch(/^WARN name: /);
    expect(s).toContain(`whether ${EXPOSED_HOST},${HIDDEN},${n.b} resolves`);
    expect(s).toContain(`getent hosts ${EXPOSED_HOST},${HIDDEN},${n.b}`);
    expect(s).not.toContain(token);
    // The `eyJ` start is withheld too; an `sk-` after a letter is no shape's start and is shown.
    const jwtish = `eyJ${randomBytes(6).toString('hex')}.duckdns.org`;
    const after = `xsk-${randomBytes(6).toString('hex')}.duckdns.org`;
    writeExposureEnv(home, { domain: `${EXPOSED_HOST},${jwtish},${after}` });
    s = said();
    expect(s).toContain(`whether ${EXPOSED_HOST},${HIDDEN},${after} resolves`);
    expect(s).not.toContain(jwtish.slice(3, 15));
    // A terminal escape before a shaped label is withheld as the shape is, since the server's mask strips the escape and masks
    // the token (review 4266 A1); the ordinary label beside it is still shown.
    writeExposureEnv(home, { domain: `${EXPOSED_HOST},\u001b[0m${shaped},${n.b}` });
    s = said();
    expect(s).toContain(`whether ${EXPOSED_HOST},${HIDDEN},${n.b} resolves`);
    expect(s).not.toContain(token);
    expect(s).not.toContain('\u001b');
    // A withheld host inside another withheld host leaves no part of the outer one shown.
    const outer = `sk-${randomBytes(6).toString('hex')}${shaped}`;
    writeExposureEnv(home, { domain: `${EXPOSED_HOST},${shaped},${outer}` });
    s = said();
    expect(s).toContain(`whether ${EXPOSED_HOST},${HIDDEN},${HIDDEN} resolves`);
    expect(s).not.toContain(outer.slice(3, 15));
    // An ordinary list is printed exactly as written, empty fields included.
    for (const domain of [`${EXPOSED_HOST},,${n.b}`, `${EXPOSED_HOST},${n.b},`, `,${EXPOSED_HOST}`]) {
      writeExposureEnv(home, { domain });
      expect(said(), domain).toContain(`whether ${domain} resolves was never measured`);
    }
  }, SLOW);

  it('doctor: name\'s host printer fails closed when ccrc\'s shape predicate is not loaded (X5-FU2 item 2)', () => {
    const home = healthy('ccrc-doctor-art-name-closed-');
    const plain = `${label()}.duckdns.org`;   // built at run time, never a fixed registrable name (the plan's Global Constraints)
    const s = spawnSync(BASH, ['-c', '. "$1"; . "$2"; _dr_host_shown "$3"; printf "|"; unset -f _art_hidden; _dr_host_shown "$3"',
      '_', ccrcIn(home), CHECKS_SRC, plain], { env: doctorEnv(home), encoding: 'utf8' });
    expect(s.stdout).toBe(`${plain}|a host of CCRC_DDNS_DOMAIN (a value with a credential's shape, not shown)`);
  });

  it('doctor: a host withheld only for a control character is named by that, never by a shape it lacks (wave 128, point 7)', () => {
    const home = healthy('ccrc-doctor-art-name-ctrl-');
    const tok = `sk-${randomBytes(12).toString('hex')}`;
    const s = spawnSync(BASH, ['-c', '. "$1"; . "$2"; _dr_host_shown "$3" CCRC_HOST; printf "|"; _dr_kv_shown K "$4"',
      '_', ccrcIn(home), CHECKS_SRC, `${label()}${String.fromCharCode(7)}.duckdns.org`, `${tok}\u0007`], { env: doctorEnv(home), encoding: 'utf8' });
    expect(s.stdout).toBe('a host of CCRC_HOST (a value with a control character, not shown)'
      + '|a host of K (a value with a credential\'s shape, not shown)');
    // Without ccrc's words helper, the printer still withholds, in the shape's words.
    const f = spawnSync(BASH, ['-c', '. "$1"; . "$2"; unset -f _art_words; _dr_host_shown "$3" CCRC_HOST',
      '_', ccrcIn(home), CHECKS_SRC, `${label()}${String.fromCharCode(7)}.duckdns.org`], { env: doctorEnv(home), encoding: 'utf8' });
    expect(f.stdout).toBe('a host of CCRC_HOST (a value with a credential\'s shape, not shown)');
  });

  it('doctor: exposure, cert and artifacts print an ordinary host byte for byte, and withhold a host with a credential\'s shape in name\'s words, in one run (X5-FU2 point 2)', () => {
    const phrase = (key: string): string => `a host of ${key} (a value with a credential's shape, not shown)`;
    // An ordinary box prints every host as written.
    const n0 = names();
    const plainHome = artifactBox('ccrc-doctor-art-shape-plain-', n0);
    const plain = runDoctor(plainHome).stdout;
    expect(lineFor(plain, 'exposure'), plain).toContain(`configured — CCRC_ORIGIN=https://${EXPOSED_HOST} (rp id: ${EXPOSED_HOST})`);
    expect(lineFor(plain, 'cert'), plain).toContain(`serves a certificate for ${EXPOSED_HOST}, valid another`);
    expect(lineFor(plain, 'artifacts'), plain).toContain(`PASS artifacts: ${n0.a} and ${n0.b} are set`);
    // Labels `sk-` plus 1 to 4 hex characters: `_art_hidden` withholds them, `_art_masked` (8+) does not alter them, so the
    // artifacts config accepts them and the one printer alone keeps them off the page.
    const short = (): string => `sk-${randomBytes(2).toString('hex')}`;
    const con = short(), art = short(), cnt = short();
    const hosts = [con, art, cnt].map((l) => `${l}.duckdns.org`);
    const bare = [con, art, cnt].map((l) => l.slice(3) + '.duckdns.org');
    const n: Names = { a: hosts[1], b: hosts[2], port: 7791 };
    const home = healthy('ccrc-doctor-art-shape-hidden-');
    writeExposureEnv(home, { origin: `https://${hosts[0]}`, rpid: hosts[0] });
    plantKeys(home, n);
    plantBlock(home, n);
    stubProbe(home, n.port, {});
    const nothing = (out: string): void => { for (const h of [...hosts, ...bare]) expect(out, h).not.toContain(h); };
    let out = runDoctor(home).stdout;
    expect(lineFor(out, 'exposure'), out).toContain(`configured — ${phrase('CCRC_ORIGIN')} (rp id: ${phrase('CCRC_RP_ID')})`);
    expect(lineFor(out, 'cert'), out).toContain(`serves a certificate for ${phrase('CCRC_ORIGIN')}, valid another`);
    expect(lineFor(out, 'artifacts'), out).toContain(`PASS artifacts: ${phrase('CCRC_ARTIFACT_ORIGIN')} and ${phrase('CCRC_ARTIFACT_CONTENT_ORIGIN')} are set`);
    nothing(out);
    // The listener answers wrongly for the shaped content host: its name is withheld in the FAIL as well.
    writeFileSync(join(home, `fixture-art-code-${hosts[2]}`), '421');
    out = runDoctor(home).stdout;
    expect(lineFor(out, 'artifacts'), out).toContain(`answered 421 for ${phrase('CCRC_ARTIFACT_CONTENT_ORIGIN')} (`);
    nothing(out);
    // A bind host with the shape (a colon makes it a judged address): the FAIL names the key alone.
    appendFileSync(join(home, '.ccrc', 'exposure.env'), `CCRC_HOST=${con}:1\n`);
    out = runDoctor(home).stdout;
    expect(lineFor(out, 'exposure'), out).toContain(`binds the server to ${phrase('CCRC_HOST')}, which is not loopback`);
    expect(out).not.toContain(`${con}:1`);
    // The helper fails closed when ccrc's shape predicate is not loaded, as `_dr_host_shown` does.
    const s = spawnSync(BASH, ['-c', '. "$1"; . "$2"; _dr_kv_shown K "$3"; printf "|"; unset -f _art_hidden; _dr_kv_shown K "$3"',
      '_', ccrcIn(home), CHECKS_SRC, EXPOSED_HOST], { env: doctorEnv(home), encoding: 'utf8' });
    expect(s.stdout).toBe(`K=${EXPOSED_HOST}|${phrase('K')}`);
  }, SLOW);

  it('doctor: no artifact keys is a skip', () => {
    const home = healthy('ccrc-doctor-art-unset-');
    const r = runDoctor(home);
    const l = skipLineFor(r.stdout, 'artifacts');
    expect(l, r.stdout).toContain('no artifact names set');
    expect(l).toContain('ccrc expose artifacts');
    expect(r.stdout).not.toMatch(/^(PASS|WARN|FAIL) artifacts: /m);
  });

  it('doctor: partial keys FAIL', () => {
    for (const key of ['CCRC_ARTIFACT_ORIGIN', 'CCRC_ARTIFACT_CONTENT_ORIGIN', 'CCRC_ARTIFACT_PORT']) {
      const n = names();
      const home = healthy('ccrc-doctor-art-partial-');
      plantKeys(home, n, [key]);
      plantBlock(home, n);
      stubProbe(home, n.port, {});
      const r = runDoctor(home);
      const l = artifactLine(r.stdout);
      expect(l, `${key}\n${r.stdout}`).toMatch(/^FAIL artifacts: /);
      expect(l).toContain(`missing ${key};`);
      expect(remedyFor(r.stdout, 'artifacts')).toContain('ccrc expose artifacts');
    }
  }, SLOW);

  it('doctor: a site-rule breach FAILs', () => {
    const home = healthy('ccrc-doctor-art-site-');
    writeExposureEnv(home, { duckdns: false, origin: 'https://ccrc.example.test', rpid: 'ccrc.example.test' });
    appendFileSync(join(home, '.ccrc', 'exposure.env'),
      'CCRC_ARTIFACT_ORIGIN=https://art.example.test\nCCRC_ARTIFACT_CONTENT_ORIGIN=https://usr.example.test\nCCRC_ARTIFACT_PORT=7791\n');
    const r = runDoctor(home);
    const l = artifactLine(r.stdout);
    expect(l, r.stdout).toMatch(/^FAIL artifacts: /);
    expect(l).toContain('shares the site example.test with the console');
    expect(remedyFor(r.stdout, 'artifacts')).toContain('ccrc expose artifacts');
  });

  it('doctor: the Caddyfile without the artifact block FAILs', () => {
    const n = names();
    const home = healthy('ccrc-doctor-art-noblock-');
    plantKeys(home, n);
    stubProbe(home, n.port, {});
    const r = runDoctor(home);
    const l = artifactLine(r.stdout);
    expect(l, r.stdout).toMatch(/^FAIL artifacts: /);
    expect(l).toContain(`has no site block for ${n.a} and ${n.b} proxying to 127.0.0.1:${n.port}`);
    expect(remedyFor(r.stdout, 'artifacts')).toBe('  remedy: ccrc expose artifacts');
    // A block that proxies to another port is no block for this one.
    plantBlock(home, n, n.port + 1);
    const r2 = runDoctor(home);
    expect(artifactLine(r2.stdout), r2.stdout).toMatch(/^FAIL artifacts: .*has no site block/);
  }, SLOW);

  it('doctor: the loopback probe', () => {
    const n = names();
    const home = artifactBox('ccrc-doctor-art-probe-', n);
    const r = runDoctor(home);
    const l = artifactLine(r.stdout);
    expect(l, r.stdout).toMatch(/^PASS artifacts: /);
    expect(l).toContain(`${n.a} and ${n.b} are set, the Caddyfile routes both to 127.0.0.1:${n.port}`);
    // Both names are asked, each as Host, on loopback, with the operator's curlrc and any proxy kept out.
    const calls = curlCalls(home).filter((c) => c.includes(`http://127.0.0.1:${n.port}/`));
    expect(calls.map((c) => (c.includes(`Host: ${n.a}`) ? 'a' : c.includes(`Host: ${n.b}`) ? 'b' : '?')), calls.join('\n'))
      .toEqual(['a', 'b']);
    for (const c of calls) expect(c.startsWith('-q '), c).toBe(true);
    for (const c of calls) expect(c).toContain('--noproxy *');
    // A 421, a 200 and a 404 with another body are each a FAIL naming what came back.
    for (const [code, body] of [[421, 'Misdirected request.'], [200, '<html>a console page</html>'], [404, '<p>not the artifact page</p>']] as const) {
      stubProbe(home, n.port, { code, body });
      const r2 = runDoctor(home);
      const f = artifactLine(r2.stdout);
      expect(f, r2.stdout).toMatch(/^FAIL artifacts: /);
      expect(f).toContain(`answered ${code} for ${n.a} (${body})`);
      expect(remedyFor(r2.stdout, 'artifacts')).toContain(`check what listens on 127.0.0.1:${n.port}`);
    }
    // A listener started before the content name changed fences it with 421 while the artifact name still answers.
    stubProbe(home, n.port, {});
    writeFileSync(join(home, `fixture-art-code-${n.b}`), '421');
    writeFileSync(join(home, `fixture-art-body-${n.b}`), 'Misdirected request.');
    const r3 = runDoctor(home);
    expect(artifactLine(r3.stdout), r3.stdout).toContain(`FAIL artifacts: the listener on 127.0.0.1:${n.port} answered 421 for ${n.b}`);
  }, SLOW);

  it('doctor: reads the Caddyfile the expose arm writes', () => {
    // The block as `_exp_caddyfile` itself writes it, global log block and stored bind included, not a hand-typed copy.
    const n = names();
    const home = healthy('ccrc-doctor-art-writer-');
    plantKeys(home, n);
    const w = spawnSync(BASH, ['-c', 'source "$1"; _exp_caddyfile "$2" "$3" duckdns', '_', ccrcIn(home), EXPOSED_HOST, '203.0.113.9'],
      { env: { ...doctorEnv(home), PATH: process.env.PATH ?? '' }, encoding: 'utf8' });
    expect(w.status, w.stderr).toBe(0);
    const cf = readFileSync(join(home, '.ccrc', 'Caddyfile'), 'utf8');
    expect(cf.startsWith('{\n\tlog default {'), cf).toBe(true);
    expect(cf).toContain(`${n.a}, ${n.b} {\n    bind 203.0.113.9\n    reverse_proxy 127.0.0.1:${n.port}\n}`);
    performCaddyCeremony(home);
    stubProbe(home, n.port, {});
    const r = runDoctor(home);
    expect(artifactLine(r.stdout), r.stdout).toMatch(/^PASS artifacts: /);
  }, SLOW);

  it('doctor: a listener that is down', () => {
    const n = names();
    const home = artifactBox('ccrc-doctor-art-down-', n, { exit: 7 });
    const r = runDoctor(home);
    expect(artifactLine(r.stdout), r.stdout).toBe(
      `FAIL artifacts: nothing listens on 127.0.0.1:${n.port}; the server could not take that port at its last start, `
      + 'or has not restarted since ccrc expose artifacts; free the port, then restart the server');
    expect(remedyFor(r.stdout, 'artifacts')).toContain(`free 127.0.0.1:${n.port}, then restart the server: `);
    // Any other curl exit is a FAIL too, naming the exit.
    stubProbe(home, n.port, { exit: 28 });
    const r2 = runDoctor(home);
    expect(artifactLine(r2.stdout), r2.stdout).toContain(`did not answer for ${n.a} (curl exited 28)`);
  }, SLOW);

  it('doctor: the ip arm skips', () => {
    const home = healthy('ccrc-doctor-art-ip-');
    writeExposureEnv(home, { ip: '203.0.113.9' });
    const r = runDoctor(home);
    const l = skipLineFor(r.stdout, 'artifacts');
    expect(l, r.stdout).toContain('mode ip');
    expect(l).toContain('the artifact tier is off by design');
    expect(r.stdout).not.toMatch(/^(PASS|WARN|FAIL) artifacts: /m);
  });

  it('doctor: artifact keys beside an address FAIL', () => {
    // A hand-made state no command writes (the ip arm drops the keys): the tier cannot serve, said by name.
    const n = names();
    const home = healthy('ccrc-doctor-art-ip-keys-');
    writeExposureEnv(home, { ip: '203.0.113.9' });
    plantKeys(home, n);
    const r = runDoctor(home);
    expect(artifactLine(r.stdout), r.stdout).toBe(
      'FAIL artifacts: artifact keys stand on a box exposed by address, where the artifact tier cannot serve (an address has no second site)');
    expect(remedyFor(r.stdout, 'artifacts')).toBe('  remedy: ccrc expose ip — a re-run drops them');

    // The same state with no mode saying so: the console origin itself is an address (review 4022 F2).
    const addr = healthy('ccrc-doctor-art-addr-origin-');
    writeExposureEnv(addr, { duckdns: false, origin: 'https://203.0.113.9', rpid: '203.0.113.9' });
    plantKeys(addr, n);
    const a = runDoctor(addr);
    expect(artifactLine(a.stdout), a.stdout).toBe(
      'FAIL artifacts: artifact keys stand beside a console reached by address (CCRC_ORIGIN in '
      + `${join(addr, '.ccrc', 'exposure.env')}), where the artifact tier cannot serve (an address has no second site)`);
    expect(remedyFor(a.stdout, 'artifacts')).toBe('  remedy: ccrc expose artifacts --off — it removes them');
  }, SLOW);

  it('doctor: a CCRC_PORT that is not plain digits FAILs', () => {
    // config.ts reads 07790 as 7790 and the bash reader would not: the value is refused by name, never read (review 4022 F1).
    const n = names();
    const home = artifactBox('ccrc-doctor-art-cport-', n);
    const env = join(home, '.ccrc', 'ccrc.env');
    writeFileSync(env, readFileSync(env, 'utf8').replace('CCRC_PORT=7788\n', 'CCRC_PORT=07790\n'));
    const r = runDoctor(home);
    expect(artifactLine(r.stdout), r.stdout).toBe(
      'FAIL artifacts: CCRC_PORT="07790" is not a plain port number: write it as digits only (1 to 65535, no leading zero)');
    expect(remedyFor(r.stdout, 'artifacts')).toMatch(
      /^ {2}remedy: write CCRC_PORT in .*\/\.ccrc\/ccrc\.env as digits only \(1 to 65535, no leading zero\), or remove the line for 7788, then restart: /);
  }, SLOW);

  it('doctor: a stored artifact port the console cannot keep names --off', () => {
    // A bare re-run keeps the stored port (the arm has no port flag), so the remedy turns the tier off first (review 4022 L2-F1).
    const n = { ...names(), port: 7788 };
    const home = artifactBox('ccrc-doctor-art-aport-', n);
    const r = runDoctor(home);
    expect(artifactLine(r.stdout), r.stdout).toBe('FAIL artifacts: CCRC_ARTIFACT_PORT="7788" is the console\'s own port');
    expect(remedyFor(r.stdout, 'artifacts'))
      .toBe('  remedy: ccrc expose artifacts --off, then ccrc expose artifacts — a bare re-run keeps the stored port');
  }, SLOW);

  it('doctor: artifact keys beside an incomplete sign-in FAIL', () => {
    // Each of the three sign-in keys missing in turn, with the artifact keys standing: no command writes this.
    for (const omit of ['CCRC_AUTH', 'CCRC_RP_ID', 'CCRC_ORIGIN']) {
      const n = names();
      const home = healthy('ccrc-doctor-art-signin-');
      writeExposureEnv(home, { omit: [omit] });
      plantKeys(home, n);
      plantBlock(home, n);
      stubProbe(home, n.port, {});
      const r = runDoctor(home);
      const l = artifactLine(r.stdout);
      expect(l, `${omit}\n${r.stdout}`).toMatch(/^FAIL artifacts: artifact keys stand while .* does not carry the console's sign-in/);
      expect(l).toContain('so the artifact tier cannot serve');
      expect(remedyFor(r.stdout, 'artifacts')).toContain('ccrc expose duckdns or ccrc expose byo');
    }
  }, SLOW);

  it('doctor: a file the check reads that is a directory or unreadable is unmeasured', () => {
    // The exposure file, ccrc.env (the console's port) and the generated Caddyfile, each a directory and each unreadable:
    // the check reads none of them, says nothing on stderr, and WARNs naming the file (fix round 1, the hosted red on
    // ccrc-doctor-core-state). Unreadable is skipped as root, who reads every file.
    // The check runs alone, sourced after ccrc: older checks (exposure, auth, name) read the exposure file too, and what
    // they print for a directory is theirs, not this check's.
    const ROOT = process.getuid?.() === 0;
    for (const file of ['exposure.env', 'ccrc.env', 'Caddyfile']) {
      for (const shape of ROOT ? ['directory'] : ['directory', 'unreadable']) {
        const n = names();
        const home = artifactBox('ccrc-doctor-art-unread-', n);
        const p = join(home, '.ccrc', file);
        if (shape === 'directory') { rmSync(p, { force: true }); mkdirSync(p); } else chmodSync(p, 0o000);
        const s = spawnSync(BASH, ['-c', '. "$1"; . "$2"; _check_artifacts', '_', ccrcIn(home), CHECKS_SRC],
          { env: doctorEnv(home), encoding: 'utf8' });
        const r = { stdout: s.stdout ?? '', stderr: s.stderr ?? '' };
        const what = `${file} ${shape}`;
        expect(artifactLine(r.stdout), `${what}\n${r.stdout}`).toBe(file === 'exposure.env'
          ? `WARN artifacts: ${p} is not a readable regular file, so the artifact names were never read`
          : `WARN artifacts: ${p} is not a readable regular file, so the artifact tier was never measured against it`);
        expect(remedyFor(r.stdout, 'artifacts'), what).toBe(`  remedy: look at what is really there: ls -ld ${p}`);
        expect(r.stderr, what).toBe('');
        if (shape === 'unreadable') chmodSync(p, 0o600);
      }
    }
  }, SLOW);

  it('doctor: a file the check reads that is absent', () => {
    // No exposure file is a skip; no ccrc.env is the server's default port, 7788, so the tier passes; no Caddyfile is the
    // block missing. With no artifact keys, a ccrc.env that is a directory is not this check's: it skips, and only config WARNs.
    const n = names();
    const noExp = artifactBox('ccrc-doctor-art-absent-', n);
    rmSync(join(noExp, '.ccrc', 'exposure.env'));
    expect(skipLineFor(runDoctor(noExp).stdout, 'artifacts')).toContain('no exposure configured');
    const noEnv = artifactBox('ccrc-doctor-art-absent-', n);
    rmSync(join(noEnv, '.ccrc', 'ccrc.env'));
    const e = runDoctor(noEnv);
    expect(artifactLine(e.stdout), e.stdout).toMatch(/^PASS artifacts: /);
    expect(e.stderr).toBe('');
    const noCf = artifactBox('ccrc-doctor-art-absent-', n);
    rmSync(join(noCf, '.ccrc', 'Caddyfile'));
    const c = runDoctor(noCf);
    expect(artifactLine(c.stdout), c.stdout).toMatch(/^FAIL artifacts: the generated Caddyfile \(.*\) has no site block for /);
    expect(c.stderr).toBe('');
    const bare = healthy('ccrc-doctor-art-absent-');
    rmSync(join(bare, '.ccrc', 'ccrc.env'), { force: true });
    mkdirSync(join(bare, '.ccrc', 'ccrc.env'));
    const b = runDoctor(bare);
    expect(skipLineFor(b.stdout, 'artifacts'), b.stdout).toContain('no artifact names set');
    expect(b.stderr).toBe('');
  }, 2 * SLOW);

  it('doctor: the fixed sentence is the listener\'s', () => {
    const m = /^_DR_ARTIFACT_FIXED='([^'\n]+)'$/m.exec(readFileSync(CHECKS_SRC, 'utf8'));
    expect(m, 'ccd/ccrc-doctor-checks holds _DR_ARTIFACT_FIXED').not.toBeNull();
    expect(ARTIFACT_NOT_FOUND_BODY).toContain(m![1]!);
  });
});

// X5-FU items 3 and 4: a shaped artifact label, the console port as the service manager reads it, the stored-port remedy only
// where it can work, and no shell read error from any check when the exposure file is a directory.
describe('ccrc doctor: artifacts (X5-FU)', () => {
  it('doctor: a shaped artifact label FAILs, naming the key and never the value', () => {
    const shaped = `sk-${randomBytes(5).toString('hex')}`;
    const n = { ...names(), a: `${shaped}.duckdns.org` };
    const home = artifactBox('ccrc-doctor-art-mask-', n);
    const r = runDoctor(home);
    expect(artifactLine(r.stdout), r.stdout).toBe('FAIL artifacts: CCRC_ARTIFACT_ORIGIN has a name the console\'s answer mask would alter '
      + '(it has a credential\'s shape), so no link could reach you; choose another label');
    expect(r.stdout, 'the value is never printed').not.toContain(shaped);
    expect(r.stderr).toBe('');
  }, SLOW);

  it('doctor: a CCRC_PORT line with a space before its = FAILs', () => {
    const n = names();
    const home = artifactBox('ccrc-doctor-art-spaced-', n);
    const env = join(home, '.ccrc', 'ccrc.env');
    writeFileSync(env, readFileSync(env, 'utf8').replace('CCRC_PORT=7788\n', 'CCRC_PORT =7788\n'));
    const r = runDoctor(home, ['doctor'], AS_LINUX);
    expect(artifactLine(r.stdout), r.stdout).toMatch(/^FAIL artifacts: .*\/\.ccrc\/ccrc\.env names CCRC_PORT in a shape this reader does not decide \(a space around '='/);
    expect(remedyFor(r.stdout, 'artifacts')).toMatch(/^ {2}remedy: rewrite the line naming CCRC_PORT in .*\/\.ccrc\/ccrc\.env, .*, then restart: /);
  }, SLOW);

  it('doctor: a CCRC_PORT the exposure file names FAILs, and the remedy sends the line to ccrc.env (review 4202 F4)', () => {
    // Every ccrc expose write drops that line, so doctor judges as the arm does and never names the exposure file as its home.
    const home = artifactBox('ccrc-doctor-art-expport-', names());
    const exp = join(home, '.ccrc', 'exposure.env');
    writeFileSync(exp, readFileSync(exp, 'utf8') + 'CCRC_PORT=07789\n');
    const r = runDoctor(home, ['doctor'], AS_LINUX);
    expect(artifactLine(r.stdout), r.stdout).toMatch(/^FAIL artifacts: .*\/\.ccrc\/exposure\.env names CCRC_PORT, and every ccrc expose write rewrites that file without it/);
    const remedy = remedyFor(r.stdout, 'artifacts');
    // Review 4266 L1-5: the remedy tells the operator to check what ccrc.env already names, so the move leaves one line there.
    expect(remedy).toMatch(/^ {2}remedy: move the CCRC_PORT line to .*\/\.ccrc\/ccrc\.env, after checking what CCRC_PORT that file already names: keep one line there, then restart: /);
    expect(remedy).not.toContain('exposure.env');
    // A line there in a shape the reader does not decide: the remedy is still to move it, never to rewrite it in place, on
    // Linux and, since X5-FU2 item 1, on a Mac, whose shell reader names the line by its number.
    writeFileSync(exp, readFileSync(exp, 'utf8').replace('CCRC_PORT=07789\n', 'CCRC_PORT =7789\n'));
    const u = runDoctor(home, ['doctor'], AS_LINUX);
    expect(artifactLine(u.stdout), u.stdout).toMatch(/^FAIL artifacts: .*\/\.ccrc\/exposure\.env names CCRC_PORT in a shape this reader does not decide/);
    expect(remedyFor(u.stdout, 'artifacts')).toMatch(/^ {2}remedy: remove the CCRC_PORT line from .*\/\.ccrc\/exposure\.env and write it in .*\/\.ccrc\/ccrc\.env as KEY=value, digits only, after checking what CCRC_PORT that file already names: keep one line there, then restart: /);
    const mac = runDoctor(home, ['doctor'], AS_DARWIN);
    expect(artifactLine(mac.stdout), mac.stdout).toMatch(/^FAIL artifacts: .*\/\.ccrc\/exposure\.env line [0-9]+ is not a plain NAME=value line/);
    expect(remedyFor(mac.stdout, 'artifacts')).toMatch(/^ {2}remedy: remove the CCRC_PORT line from .*\/\.ccrc\/exposure\.env and write it in .*\/\.ccrc\/ccrc\.env as KEY=value, digits only, after checking what CCRC_PORT that file already names: keep one line there, then restart: /);
  }, 3 * SLOW);

  it('doctor: with no artifact keys, a CCRC_PORT line with a space before its = is still a skip', () => {
    // The port is read only for keys that stand: a box with no tier is not failed for a line the tier would refuse.
    const home = healthy('ccrc-doctor-art-unset-spaced-');
    writeFileSync(join(home, '.ccrc', 'ccrc.env'), 'CCRC_PORT =7788\n');
    const r = runDoctor(home);
    expect(skipLineFor(r.stdout, 'artifacts'), r.stdout).toContain('no artifact names set');
    expect(r.stdout).not.toMatch(/^(PASS|WARN|FAIL) artifacts: /m);
  }, SLOW);

  it('doctor: beside a console on the default artifact port the stored-port remedy is the console\'s, not --off', () => {
    const n = { ...names(), port: 7790 };
    const home = artifactBox('ccrc-doctor-art-defport-', n);
    const env = join(home, '.ccrc', 'ccrc.env');
    writeFileSync(env, readFileSync(env, 'utf8').replace('CCRC_PORT=7788\n', 'CCRC_PORT=7790\n'));
    const r = runDoctor(home);
    expect(artifactLine(r.stdout), r.stdout).toBe('FAIL artifacts: CCRC_ARTIFACT_PORT="7790" is the console\'s own port');
    expect(remedyFor(r.stdout, 'artifacts')).toMatch(/^ {2}remedy: the console itself listens on 7790, the port ccrc expose artifacts writes for the tier: move the console \(CCRC_PORT in .*\/\.ccrc\/ccrc\.env\) and restart: .*, then ccrc expose artifacts --off and ccrc expose artifacts$/);
  }, SLOW);

  it('doctor: a whole run with the exposure file a directory prints no shell read error', () => {
    const home = healthy('ccrc-doctor-art-expdir-');
    const p = join(home, '.ccrc', 'exposure.env');
    rmSync(p, { force: true });
    mkdirSync(p);
    const r = runDoctor(home);
    expect(r.stderr, 'no check reads the directory aloud').toBe('');
    expect(lineFor(r.stdout, 'exposure'), r.stdout).toMatch(/^FAIL exposure: .*is there and cannot be read/);
    expect(lineFor(r.stdout, 'artifacts'), r.stdout).toMatch(/^WARN artifacts: .*is not a readable regular file/);
  }, SLOW);
});
