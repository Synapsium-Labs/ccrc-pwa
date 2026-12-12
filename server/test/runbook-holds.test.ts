// docs/superpowers/specs/2026-08-19-stage2-vm-gate-runbook.md quotes exact
// doctor-transcript lines and tells an operator to diff their real run
// against them ("On failure": any mismatch is "a real regression... file
// it"). Stage 2e Task 7, fix round 1: the runbook's first draft quoted
// `PASS rc: off (default)` for the state right after `bash install.sh` — the
// WRONG line for that scenario. `off (default)` is `_dr_rc_state`'s
// absent-FILE answer (`ccd/ccrc-doctor-checks`), but by the time doctor runs
// inside `cmd_install`, `_inst_rc` has ALREADY seeded the file (`off\n`) —
// same function body, `_inst_rc` called before the closing `cmd_doctor` — so
// the absent-file branch never fires and the real line is the bare
// `PASS rc: off`. The wrong quote grepped clean against `ccrc-doctor-checks`'
// SOURCE (the string "off (default)" genuinely exists there, just for a
// different scenario) — a naive text pin would not have caught it, because
// the defect was about WHICH branch a given scenario reaches, not a typo in
// a literal. What catches it here is composing three separately-measured
// facts about the real scenario rather than trusting a single grep:
//   1. ORDER — `_inst_rc` runs before `cmd_doctor` inside `cmd_install`
//      (source-order, the same `indexOf` idiom `deploy-verify.test.ts` uses
//      for D-99's fleet-lane seed).
//   2. BYTES — `_inst_rc` writes exactly `off\n` when the file is absent
//      (source-literal).
//   3. BEHAVIOUR — `_dr_rc_state`, the REAL function (sourced from the
//      repository, not re-implemented), given a file holding exactly those
//      bytes, returns the bare string `off`.
// Together, (1)+(2)+(3) are the causal chain the runbook's Step 2 depends on,
// each backed by either a source citation or a real execution — not a fixed
// expected string with no link back to why it is true.
//
// NARROW BY DESIGN: this does not pin the runbook's prose, only the
// exact-match transcript lines it stakes an operator's diff against, and it
// does not run the full `ccrc install` fixture (`ccrc-install-*.test.ts`
// already pays that cost once per file it needs it in — importing that file
// here would re-register its ~75 tests as a side effect of the module
// import, which is waste, not reuse).
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ccrcContainedEnv } from './ccrcContainment.js';
import { assertNoRealTool } from './containedTools.js';
import { mkTmp } from './tmpHelpers.js';
import { ccdFunctionDefinition } from '../../shared/hook-helpers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CCRC = join(root, 'ccd/ccrc');
const DOCTOR_CHECKS = join(root, 'ccd/ccrc-doctor-checks');
const runbookPath = path.join(root, 'docs/superpowers/specs/2026-08-19-stage2-vm-gate-runbook.md');
const runbook = readFileSync(runbookPath, 'utf8');
const ccrcSrc = readFileSync(CCRC, 'utf8');
const doctorChecksSrc = readFileSync(DOCTOR_CHECKS, 'utf8');
const installShSrc = readFileSync(join(root, 'install.sh'), 'utf8');
const releaseArtifactSrc = readFileSync(join(root, 'deploy/release-artifact.sh'), 'utf8');
const releaseWorkflowSrc = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8');
const privateNodeSrc = readFileSync(join(root, 'ccd/lib/private-node.sh'), 'utf8');

/** Step 2's own subsection — from its heading to the next `### ` heading —
 *  so a fence search below cannot wander into Step 5's or Step 7's blocks. */
const step2Section = (): string => {
  const start = runbook.indexOf('### 2. `bash install.sh`');
  expect(start, runbook).toBeGreaterThan(-1);
  const end = runbook.indexOf('\n### ', start);
  expect(end, 'Step 2 section never closes').toBeGreaterThan(start);
  return runbook.slice(start, end);
};

/** Every fenced (``` ... ```) code block inside `section`, body lines only
 *  (fence markers stripped), in document order. Step 2 has exactly three: the
 *  `bash install.sh` command itself, the FAIL wrappers block, and the PASS rc
 *  block — indexed below by position, since position IS the runbook's own
 *  structure. */
const fencedBlocks = (section: string): string[][] => {
  const lines = section.split('\n');
  const blocks: string[][] = [];
  let cur: string[] | null = null;
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (cur === null) { cur = []; } else { blocks.push(cur); cur = null; }
      continue;
    }
    if (cur !== null) cur.push(line);
  }
  return blocks;
};

/** `cmd_install`'s own body, column-1-`}`-bounded — the same truncation rule
 *  `agent/test/deploy-verify.test.ts` uses for its function-body regexes
 *  (this plan's own Global Constraints spell it out), so a nested `}` inside
 *  the function cannot end the match early. */
const cmdInstallBody = (): string => {
  const m = /^cmd_install\(\) \{\n([\s\S]*?)\n\}/m.exec(ccrcSrc);
  expect(m, 'cmd_install() { ... } not found in ccd/ccrc').not.toBeNull();
  return m![1];
};

/** `HOME=<home> bash -c '. ccrc-doctor-checks; _dr_rc_state'` — the REAL
 *  function, sourced from the repository (never re-implemented here), run
 *  against a throwaway HOME holding exactly the given flag-file bytes (or no
 *  file at all, if `body` is undefined). */
const runDrRcState = (body: string | undefined): string => {
  const home = mkdtempSync(join(tmpdir(), 'ccrc-runbook-holds-'));
  try {
    if (body !== undefined) {
      mkdirSync(join(home, '.ccrc'), { recursive: true });
      writeFileSync(join(home, '.ccrc', 'remote-control'), body);
    }
    // Contained like the spawn below (wave 18, D-5255): the doctor checks are outside the raw-spawn census's names, so
    // no census row sees this env. The assertion reads the SAME binding the spawn takes (review 535 F11). The checks'
    // path rides that env, not argv, so the command text stays constant (fix round 3, D-5259: CodeQL reads every argv
    // element of a `bash -c` as part of the command).
    const env = { ...ccrcContainedEnv(home, process.env, { managers: true, curl: 'poison' }), DOCTOR_CHECKS };
    assertNoRealTool(env, home);
    const r = spawnSync('bash', ['-c', '. "$DOCTOR_CHECKS"; _dr_rc_state'], { env, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
};

/** Step 11's own section — from its heading to the next top-level (`## `)
 *  heading — same slicing rule as step2Section, same reason. */
const step11Section = (): string => {
  const start = runbook.indexOf('### 11. ');
  expect(start, 'the runbook has no step 11').toBeGreaterThan(-1);
  const end = runbook.indexOf('\n## ', start);
  expect(end, 'Step 11 section never closes').toBeGreaterThan(start);
  return runbook.slice(start, end);
};

/** The worked example step 11 stakes its transcript on: a duckdns box named
 *  `mybox.duckdns.org`. One fixture builder so every behavioural pin below
 *  measures the SAME box the runbook describes. */
const EXAMPLE_HOST = 'mybox.duckdns.org';

/** `HOME=<throwaway> bash -c '. ccrc; . ccrc-doctor-checks; <fn>'` — the REAL
 *  check function (ccrc is source-able by design: its dispatch is guarded by
 *  `BASH_SOURCE[0] == $0`), run against a fixture exposure.env holding the
 *  worked example, with optional stub binaries planted FIRST on PATH. The
 *  token value is a fixture; nothing here reads a real secret. */
const runExposureCheck = (fn: string, stubs?: Record<string, string>): string => {
  const home = mkdtempSync(join(tmpdir(), 'ccrc-runbook-holds-exp-'));
  try {
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'exposure.env'), [
      "# ccrc exposure config — regenerated by 'ccrc expose'; delete it to go dark.",
      `CCRC_ORIGIN=https://${EXAMPLE_HOST}`,
      `CCRC_RP_ID=${EXAMPLE_HOST}`,
      'CCRC_DDNS_PROVIDER=duckdns',
      `CCRC_DDNS_DOMAIN=${EXAMPLE_HOST}`,
      'CCRC_DDNS_TOKEN=fixture-token-not-real',
      '',
    ].join('\n'), { mode: 0o600 });
    // Contained (wave 18, R14(b)): the fixture HOME, the fixture bus, and a recording poison for every
    // CONTAINED_TOOLS name, first on PATH. The stubs go ahead of the poisons; none of them is a contained tool.
    let env: NodeJS.ProcessEnv = ccrcContainedEnv(home, process.env, { managers: true, curl: 'poison' });
    if (stubs) {
      const bin = join(home, 'stub-bin');
      mkdirSync(bin);
      for (const [name, body] of Object.entries(stubs)) {
        writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
      }
      env = { ...env, PATH: `${bin}:${env['PATH'] ?? ''}` };
    }
    assertNoRealTool(env, home);
    const r = spawnSync('bash', ['-c', `. "$1"; . "$2"; ${fn}`, 'bash', CCRC, DOCTOR_CHECKS],
      { env, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
};

describe('the VM-gate runbook quotes what a real fresh install actually prints', () => {
  it('Step 2 has exactly the three fenced blocks this file indexes by position', () => {
    // Guards every assertion below against a silently-added or -reordered
    // fence: if this count ever changes, the positional indexing downstream
    // needs a human decision, not a wrong match.
    expect(fencedBlocks(step2Section())).toHaveLength(3);
  });

  it("Step 2's expected exit (and the sentence that repeats it) is the number _inst_doctor_tail maps a failing doctor to", () => {
    // Step 2 runs checkout-mode `bash install.sh`, which execs `ccrc install`; its closing doctor FAILs on `wrappers` (no
    // Claude Code binary), and a failing doctor after a completed install is install's own exit, not the doctor's 1
    // (D-9572). The number is read off the one mapping line, so the runbook follows the code.
    const tail = ccdFunctionDefinition(ccrcSrc, '_inst_doctor_tail');
    expect(tail, 'ccrc has no _inst_doctor_tail').not.toBeNull();
    const mapping = /\[ "\$drc" -eq 0 \] \|\| drc=(\d+)/.exec(tail!);
    expect(mapping, "_inst_doctor_tail's failing-doctor mapping line is gone or changed; re-read it").not.toBeNull();
    const rc = mapping![1]!;
    const s = step2Section();
    expect(s, "step 2's headline exit").toContain(`**Expected result: exit ${rc}.**`);
    expect(s, "step 2's PASS rc sentence").toContain(`even though the run exits ${rc} overall`);
    for (const m of s.matchAll(/\bexits? (\d+)\b/g)) {
      expect(m[1], `step 2 names another exit: ${m[0]}`).toBe(rc);
    }
  });

  it("Step 2's FAIL wrappers remedy is the real remedy, not a paraphrase", () => {
    const [, failBlock] = fencedBlocks(step2Section());
    // The default seeded roster's one account — the id both templates below
    // substitute in. `bash install.sh`'s premise is this exact roster.
    const roster = JSON.parse(readFileSync(join(root, 'deploy/accounts.default.json'), 'utf8'));
    expect(roster.accounts).toHaveLength(1);
    const id = roster.accounts[0].id;
    expect(id).toBe('claude');

    const detailTemplate = /_wrp_bucket\+=\("\$id has no executable at \\\$HOME\/\.local\/bin\/\$id"\)/
      .exec(doctorChecksSrc);
    expect(detailTemplate, 'detail template not found in ccrc-doctor-checks').not.toBeNull();
    expect(failBlock[0]).toBe(`FAIL wrappers: ${id} has no executable at $HOME/.local/bin/${id}`);

    const remedyTemplate = /"install Claude Code so its binary lands at \\\$HOME\/\.local\/bin\/\$upstream_id — ([^"]+)"/
      .exec(doctorChecksSrc);
    expect(remedyTemplate, 'remedy template not found in ccrc-doctor-checks').not.toBeNull();
    // The table prints `ccrc` by the name the box proves (`$DR_CCRC`, rebrand phase 3, the text). The dated runbook
    // quotes the old name; a fresh install on this tree places `overlord` and prints `overlord doctor`. The pin
    // compares the quote with the template on the old name, and holds the runbook's paragraph that says the other
    // spelling: the template's clause with each name, which the paragraph quotes.
    const expectedRemedy = `install Claude Code so its binary lands at $HOME/.local/bin/${id} — ${remedyTemplate![1]!.replaceAll('$DR_CCRC', 'ccrc')}`;
    const clause = /then re-run '\$DR_CCRC doctor'\./.exec(remedyTemplate![1]!);
    expect(clause, 'the remedy template has no re-run clause').not.toBeNull();
    for (const name of ['ccrc', 'overlord']) {
      expect(step2Section(), `the runbook's paragraph quotes the clause with ${name}`)
        .toContain(`\`${clause![0].replace('$DR_CCRC', name)}\``);
    }
    // The runbook manually word-wraps the remedy across markdown lines for
    // readability, with a "remedy: " label on the first of them (matching
    // `_dr_fail`'s own `"  remedy: %s\n"` line); `_dr_fail`'s printf never
    // embeds a newline in what it prints, so the real terminal output is ONE
    // physical line. Strip the label and rejoin the wrapped continuation
    // before comparing.
    const [remedyLabelLine, ...remedyRest] = failBlock.slice(1);
    expect(remedyLabelLine.trim()).toMatch(/^remedy: /);
    const runbookRemedy = [remedyLabelLine.trim().replace(/^remedy: /, ''),
      ...remedyRest.map((l) => l.trim())].join(' ');
    expect(runbookRemedy).toBe(expectedRemedy);
  });

  it('Step 2\'s closing "install: done" line matches the SOURCE\'s clean-run sentence', () => {
    expect(ccrcSrc).toContain('echo "install: done — every step above converged"');
    expect(runbook).toContain('`install: done — every step above converged`');
  });

  it("Step 2's PASS rc line is the state right after install, not the absent-file default", () => {
    // FACT 1 — ORDER: _inst_rc is a step of the spine, and cmd_install runs
    // the spine before cmd_doctor, same function body. Since W4 Task 4 the
    // spine is the `CCRC_INST_SPINE` array, iterated through `_inst_step`.
    const spine = /^CCRC_INST_SPINE=\(([\s\S]*?)\n\)/m.exec(ccrcSrc);
    expect(spine, 'ccd/ccrc has no CCRC_INST_SPINE').not.toBeNull();
    expect(spine![1]!.split('\n').map((l) => l.trim())).toContain('_inst_rc');
    const body = cmdInstallBody();
    // #4395: the loop carries one hook after the banner (`_inst_cleanup_arms`); the order it pins is the loop's.
    const loopIdx = body.search(/^\s*for inst_fn in "\$\{CCRC_INST_SPINE\[@\]\}"; do _inst_step "\$inst_fn";(?: \[ "\$inst_fn" != _inst_banner \] \|\| _inst_cleanup_arms "\$cleanup";)? done\s*$/m);
    // W6 Task 3: doctor runs inside `_inst_doctor_tail`, which runs it FIRST
    // and returns its rc (ccrc-install-*.test.ts pins both), so the tail's line
    // is where the spine hands over to doctor.
    const doctorIdx = body.search(/^\s*_inst_doctor_tail\s*$/m);
    expect(loopIdx, body).toBeGreaterThan(-1);
    expect(doctorIdx, body).toBeGreaterThan(-1);
    expect(loopIdx).toBeLessThan(doctorIdx);

    // FACT 2 — BYTES: _inst_rc writes exactly `off\n` when the file is absent.
    expect(ccrcSrc).toContain('printf \'%s\\n\' "off" > "$tmp"');

    // FACT 3 — BEHAVIOUR: the real _dr_rc_state, given those exact bytes,
    // answers the bare string `off`.
    // MUTATION MEASURED (2026-08-19, fix round 1): reverting the expectation
    // below to 'PASS rc: off (default)\n' — the runbook's original, wrong
    // quote for this scenario — reds this assertion alone (runDrRcState's
    // real output does not change; only the expectation is mutated), which
    // is exactly the check that would have caught the defect the review
    // found before it shipped.
    expect(runDrRcState('off\n')).toBe('off');

    const [, , rcBlock] = fencedBlocks(step2Section());
    expect(rcBlock.map((l) => l.trim()).filter(Boolean).join('\n')).toBe('PASS rc: off');
  });

  it('the absent-file case is still "off (default)" — the branch the runbook\'s wrong quote actually described', () => {
    // Sanity check on runDrRcState itself: proves the harness can produce the
    // OTHER form too, so "off" above is not an artifact of a harness that can
    // only ever answer one way.
    expect(runDrRcState(undefined)).toBe('off (default)');
  });

  it('Step 5\'s "unparseable" form is the literal string _dr_rc_state actually holds', () => {
    // A static literal (`garbled=...` inside `_dr_rc_state`), not a branch
    // whose SCENARIO can be gotten wrong the way the PASS rc: line above
    // was — a source-text pin is the right-sized check for it.
    const quoted = "off (unparseable — the file must hold one line reading 'on' or 'off')";
    expect(doctorChecksSrc).toContain(quoted);
    // Runbook prose, unlike the fenced blocks above, word-wraps mid-sentence
    // for markdown readability — this inline quote itself is split across two
    // lines in the source file. Collapse whitespace before searching so the
    // wrap point doesn't defeat a `toContain`.
    expect(runbook.replace(/\s+/g, ' ')).toContain(`PASS rc: ${quoted}`);
  });
});

// Stage 3b, Task 7: step 11 quotes the four exposure-check PASS lines and the
// root ceremony, and rewrites the two step-10 "does NOT prove" claims that 3b
// made stale. Same doctrine as the step-2 pins above: exact-match transcript
// lines are measured against the REAL functions (or, for static literals and
// templates, against the source that prints them), never restated as fixed
// strings with no link back to why they are true.
describe("step 11 quotes what the exposure doctor checks actually print", () => {
  it("the exposure PASS line is the REAL _check_exposure's answer for the worked example", () => {
    const line = `PASS exposure: configured — CCRC_ORIGIN=https://${EXAMPLE_HOST} (rp id: ${EXAMPLE_HOST}), mode 0600`;
    // BEHAVIOUR: the real function, real fixture file, 0600, all keys.
    expect(runExposureCheck('_check_exposure')).toBe(`${line}\n`);
    expect(step11Section()).toContain(line);
  });

  it("the caddy PASS line is _check_caddy's own static literal", () => {
    // A static source literal, like Step 5's unparseable form above — a
    // source-text pin is the right-sized check for it.
    const detail = "the caddy system unit is active — TLS terminates there and proxies to this box's loopback server";
    expect(doctorChecksSrc).toContain(detail);
    expect(step11Section()).toContain(`PASS caddy: ${detail}`);
  });

  it("the cert PASS line matches _check_cert's template, with the worked host and SOME day count", () => {
    // The template, pinned in the source it is printed from… ($addr since the
    // probe walks the box's addresses — loopback is candidate ONE, so the
    // worked line below is what the typical all-interfaces Caddy prints. $shost is
    // the host as the check's one printer shows it: the host itself, or words in
    // its place when it has a credential's shape, which the worked host has not.)
    expect(doctorChecksSrc).toMatch(
      /_dr_pass cert "\$addr:443 serves a certificate for \$shost, valid another \$days days"/,
    );
    expect(doctorChecksSrc).toMatch(/local shost; shost="\$\(_dr_host_shown "\$host" CCRC_ORIGIN\)"/);
    // …and the runbook's quoted line is that template with the worked host and
    // worked address substituted and a day count (the parts the runbook's own
    // prose says vary box to box).
    expect(step11Section()).toMatch(
      new RegExp(`^PASS cert: 127\\.0\\.0\\.1:443 serves a certificate for ${EXAMPLE_HOST.replace(/\./g, '\\.')}, valid another \\d+ days$`, 'm'),
    );
  });

  it("the cert PASS line is the REAL _check_cert's answer for the worked host, word for word", () => {
    // BEHAVIOUR: real function, stubbed TLS probe. The handshake answers on
    // loopback (candidate one) and the certificate ends 90 days and an hour
    // out, in openssl's own `notAfter=` spelling, so the day count is 90. The
    // worked host is an ordinary name, so the check's printer shows it as it is.
    const end = new Date(Date.now() + 90 * 86400_000 + 3600_000);
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][end.getUTCMonth()];
    const two = (n: number): string => String(n).padStart(2, '0');
    const notAfter = `${mon} ${String(end.getUTCDate()).padStart(2, ' ')} ${two(end.getUTCHours())}:${two(end.getUTCMinutes())}:`
      + `${two(end.getUTCSeconds())} ${end.getUTCFullYear()} GMT`;
    const out = runExposureCheck('_check_cert', {
      openssl: `case "$1" in s_client) echo 'a served certificate' ;; x509) echo 'notAfter=${notAfter}' ;; *) exit 1 ;; esac`,
      hostname: 'exit 0',
    });
    const line = `PASS cert: 127.0.0.1:443 serves a certificate for ${EXAMPLE_HOST}, valid another 90 days`;
    expect(out).toBe(`${line}\n`);
    // Every metacharacter escaped, not only the dots, then the day count freed.
    const escaped = line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    expect(step11Section()).toMatch(new RegExp(`^${escaped.replace(/90 days$/, '\\d+ days')}$`, 'm'));
  });

  it("the name PASS line is the REAL _check_name's answer when the record points at this box", () => {
    // BEHAVIOUR: real function, stubbed resolver and interface list — the
    // documentation address (TEST-NET-3) plays the box's public IP, which
    // _dr_ip4_global classifies as global.
    const out = runExposureCheck('_check_name', {
      getent: `echo "203.0.113.7     ${EXAMPLE_HOST}"`,
      hostname: 'echo "203.0.113.7"',
    });
    const line = `PASS name: ${EXAMPLE_HOST} resolves to this box (203.0.113.7)`;
    expect(out).toBe(`${line}\n`);
    expect(step11Section()).toContain(line);
  });

  it('the four PASS lines appear in one fenced block, in the check table\'s own order', () => {
    // The table order is the order doctor prints in; a transcript quoted in
    // any other order would never diff clean against a real run.
    const section = step11Section();
    const blocks = fencedBlocks(section);
    const transcript = blocks.find((b) => b.some((l) => l.startsWith('PASS exposure:')));
    expect(transcript, 'no fenced block quoting the exposure transcript').toBeTruthy();
    const names = transcript!.map((l) => /^PASS (\w+):/.exec(l)?.[1]).filter(Boolean);
    expect(names).toEqual(['exposure', 'caddy', 'cert', 'name']);
  });

  it('the root ceremony is the same three commands the verb prints and the caddy remedy repeats', () => {
    // Grounded in both printers: `_exp_landing` (ccrc) and `_check_caddy`'s
    // remedy (ccrc-doctor-checks) each carry the enable command; the runbook's
    // ceremony must name all three steps.
    expect(ccrcSrc).toContain('sudo systemctl enable --now caddy');
    expect(doctorChecksSrc).toContain('sudo systemctl enable --now caddy');
    expect(ccrcSrc).toContain('apt install caddy');
    const section = step11Section();
    expect(section).toContain('apt install caddy');
    // D-165: a COPY. The runbook printed `ln -sf` alongside the verb, and the
    // symlink cannot work — caddy runs as its own user and cannot traverse
    // `$HOME/.ccrc` (0700, ccrc's own doing), so it fails to load with a
    // permission error nowhere near the instruction that caused it. Pinned in
    // both directions so the doc and the verb cannot drift apart again.
    expect(section).toMatch(/sudo install -m 0644 .*\.ccrc\/Caddyfile \/etc\/caddy\/Caddyfile/);
    expect(section, 'the runbook still teaches the symlink that never worked')
      .not.toMatch(/ln -s/);
    expect(ccrcSrc, 'the verb still prints the symlink form').not.toContain('ln -sf $CCRC_CADDYFILE');
    expect(section).toContain('sudo systemctl enable --now caddy');
  });

  it('the rename sentence quoted is the shipped LoginScreen sentence — and the never-shipped one is gone', () => {
    // The 3a draft promised a refusal reading "enrolled for localhost —
    // re-enrol"; what shipped (stage 3b Task 5) is LoginScreen's rename
    // sentence. The runbook must quote the shipped words and must no longer
    // carry the invented ones, anywhere.
    const login = readFileSync(path.join(root, 'pwa/src/components/LoginScreen.tsx'), 'utf8');
    expect(login).toContain('Your passkeys were enrolled for a different box name (');
    expect(login).toContain('Sign in with the passphrase and re-enrol.');
    const collapsed = runbook.replace(/\s+/g, ' ');
    expect(collapsed).toContain('Your passkeys were enrolled for a different box name');
    expect(collapsed).toContain('Sign in with the passphrase and re-enrol.');
    expect(collapsed).not.toContain('enrolled for localhost — re-enrol');
  });

  it('the "does NOT prove" list points at step 11, and reports trustProxy as settled', () => {
    const start = runbook.indexOf('## What this run does NOT prove');
    expect(start).toBeGreaterThan(-1);
    const sec = runbook.slice(start);
    // The real-name/TLS proof now EXISTS in this document; the list must send
    // the reader there instead of at an unbuilt stage.
    expect(sec).toMatch(/step 11/);
    // And the proxy-trust half must state the settlement the code records
    // (config.ts: "settled: none"), not a decision still pending.
    expect(sec).toMatch(/trustProxy/);
    expect(sec.toLowerCase()).toContain('settled');
    const configTs = readFileSync(path.join(root, 'server/src/config.ts'), 'utf8');
    expect(configTs).toContain('The proxy-trust decision is settled: none');
  });
});

// ── Step 12 — the stage-4 release round-trip (spec §9) ─────────────────────
// Step 12 stakes an operator's diff against exact transcript lines from FOUR
// verbs that did not exist when this file was written: `install.sh --release`,
// `ccrc update`, `ccrc status` (its fleet line) and `ccrc uninstall`. Same
// doctrine as above — every pinned line is DERIVED from the source template
// that prints it (never a free-floating expected string), and only the
// exact-match lines the runbook fences are pinned, not its prose. The worked
// example uses two throwaway tags, v0.0.1 and v0.0.2, the way
// `deploy/ccrc.env.example` uses worked triples: concrete enough to diff
// against, obviously not a real release.
describe('step 12 (the release round-trip) quotes what the release verbs actually print', () => {
  /** Step 12's own section — from its heading to the next `### `/`## `
   *  heading (its `#### 12x.` sub-headings do not match either terminator). */
  const step12Section = (): string => {
    const start = runbook.indexOf('### 12.');
    expect(start, 'step 12 heading not found in the runbook').toBeGreaterThan(-1);
    const ends = [runbook.indexOf('\n### ', start), runbook.indexOf('\n## ', start)]
      .filter((i) => i > start);
    expect(ends.length, 'step 12 section never closes').toBeGreaterThan(0);
    return runbook.slice(start, Math.min(...ends));
  };

  it('the worked example is the two throwaway tags, and both appear', () => {
    const s = step12Section();
    expect(s).toContain('v0.0.1');
    expect(s).toContain('v0.0.2');
  });

  /** One of step 12's `#### 12x.` sub-sections (from `from` to the next `to`), whitespace folded to single spaces so a
   *  sentence the runbook wraps across lines still reads as one; `fold = false` keeps its lines as written. */
  const step12Sub = (from: string, to: string, fold = true): string => {
    const s = step12Section();
    const a = s.indexOf(from);
    const b = s.indexOf(to, a);
    expect(a, `${from} not found in step 12`).toBeGreaterThan(-1);
    expect(b, `${to} not found after ${from}`).toBeGreaterThan(a);
    return fold ? s.slice(a, b).replace(/\s+/g, ' ') : s.slice(a, b);
  };

  const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
    'twelve', 'thirteen'];

  /** The release's platform bundles, in the order `deploy/release-artifact.sh` composes them into SHA256SUMS. */
  const releasePlatforms = (): string[] => {
    const m = /^PLATFORMS=\(([^)\n]*)\)/m.exec(releaseArtifactSrc);
    expect(m, 'release-artifact.sh names no PLATFORMS').not.toBeNull();
    return m![1]!.trim().split(/\s+/);
  };

  const TAG = 'v0.0.1';

  /** install.sh's own `_inst_pick_asset`, its text cut out of the script and run under bash for `BS_OS=linux` and the
   *  given `BS_ARCH`, over a SHA256SUMS shaped like the release's (the tarball, each platform bundle, install.sh; one
   *  distinct 64-hex digest a line). Returns the asset it picked (`ASSET_NAME`) and the line it printed. */
  const pickAsset = (bsArch: string): { name: string; said: string } => {
    const def = ccdFunctionDefinition(installShSrc, '_inst_pick_asset');
    expect(def, 'install.sh has no _inst_pick_asset').not.toBeNull();
    const work = mkTmp('runbook-holds-pick-');
    const files = [`ccrc-${TAG}.tar.gz`, ...releasePlatforms().map((p) => `ccrc-${TAG}-${p}.tar.gz`), 'install.sh'];
    const digestOf = (i: number): string => '0123456789abcdef'[i]!.repeat(64);
    writeFileSync(join(work, 'SHA256SUMS'), files.map((f, i) => `${digestOf(i)}  ${f}\n`).join(''));
    writeFileSync(join(work, 'picker.sh'), `${def!}\n`);
    writeFileSync(join(work, 'driver.sh'), [
      '. "$1"', '_inst_pick_asset "$2" "$3" "$4" "$5"', "printf 'NAME=%s\\n' \"$ASSET_NAME\"", '',
    ].join('\n'));
    const r = spawnSync('bash', ['--noprofile', '--norc', join(work, 'driver.sh'), join(work, 'picker.sh'),
      join(work, 'SHA256SUMS'), TAG, files[0]!, digestOf(0)],
    { env: { HOME: work, PATH: process.env['PATH'] ?? '', BS_OS: 'linux', BS_ARCH: bsArch }, encoding: 'utf8' });
    expect(r.status, `the picker failed: ${r.stderr}`).toBe(0);
    const out = r.stdout.split('\n');
    const name = out.find((l) => l.startsWith('NAME='));
    const said = out.find((l) => l.startsWith('install.sh: asset: '));
    expect(name, `the picker set no ASSET_NAME: ${r.stdout}`).toBeDefined();
    expect(said, `the picker printed no asset line: ${r.stdout}`).toBeDefined();
    return { name: name!.slice('NAME='.length), said: said! };
  };

  it("install.sh --release's asset, verify and hand-off lines are derived from install.sh's own picker and templates", () => {
    // The two templates, verbatim from install.sh — if the wording in either changes,
    // this red says the runbook's quoted transcript is now stale. They are no longer one line: the verify line
    // prints after the extract and the hand-off line after the private Node, Claude Code and the profile line.
    const verified = 'echo "install.sh: verified $TARNAME against its SHA256SUMS line"';
    const handoff = 'echo "install.sh: handing off to the staged \'ccrc install\'"';
    expect(installShSrc).toContain(verified);
    expect(installShSrc).toContain(handoff);
    expect(installShSrc.indexOf(verified), 'the verify line comes first').toBeLessThan(installShSrc.indexOf(handoff));
    // $TARNAME in the verify line is the PICKED asset, not line 1 of SHA256SUMS: the picker's name is assigned to it
    // before the line prints.
    const adopt = 'TARNAME="$ASSET_NAME"';
    expect(installShSrc, 'the picked asset is no longer what TARNAME holds').toContain(adopt);
    expect(installShSrc.indexOf(adopt)).toBeLessThan(installShSrc.indexOf(verified));
    // The picker itself, run: an x86-64 Linux box takes the linux-amd64 bundle, and says so in one line. The worked
    // example installs v0.0.1, so the names below come out of the picker, not out of this file.
    const amd = pickAsset('amd64');
    expect(amd.said, 'the fixture must reach the bundle arm, not the fallback').toContain('the linux-amd64 bundle');
    expect(amd.name, 'the picker took line 1 (the platform-free tarball)').not.toBe(`ccrc-${TAG}.tar.gz`);
    const s = step12Section();
    const assetLine = amd.said;
    const verifiedLine = `install.sh: verified ${amd.name} against its SHA256SUMS line`;
    const handoffLine = "install.sh: handing off to the staged 'ccrc install'";
    expect(s).toContain(assetLine);
    expect(s).toContain(verifiedLine);
    expect(s).toContain(handoffLine);
    expect(s.indexOf(assetLine), 'the asset line comes first').toBeLessThan(s.indexOf(verifiedLine));
    expect(s.indexOf(verifiedLine), 'the verify line comes before the hand-off').toBeLessThan(s.indexOf(handoffLine));
    // The one clause for an Arm VM, in step 12b's own text (12a names the arm64 bundle too, so the whole step would
    // pass with the clause gone), names the bundle the picker takes for BS_ARCH=arm64.
    expect(step12Sub('#### 12b.', '#### 12c.')).toContain(`an Arm VM names \`${pickAsset('arm64').name}\` instead`);
  });

  /** The `install.sh: fetching …` lines a fresh Linux VM prints, as install.sh prints them: its own `echo` statements
   *  for them (given as source lines), run under bash with the release URL left as the placeholder `<release URL>` and
   *  `TARNAME` as the picked asset, over install.sh's own `_inst_redact` and its own default for Claude Code's
   *  installer URL (the box's environment names no other). */
  const printFetching = (echoes: string[], tarname: string): string[] => {
    const redact = ccdFunctionDefinition(installShSrc, '_inst_redact');
    expect(redact, 'install.sh has no _inst_redact').not.toBeNull();
    const assign = /^\s*CLAUDE_URL=.*$/m.exec(installShSrc);
    expect(assign, 'install.sh no longer sets CLAUDE_URL').not.toBeNull();
    const work = mkTmp('runbook-holds-fetching-');
    writeFileSync(join(work, 'redact.sh'), `${redact!}\n`);
    writeFileSync(join(work, 'driver.sh'), [
      '. "$1"', "URL_SAFE='<release URL>'", 'TARNAME="$2"', assign![0].trim(), ...echoes.map((l) => l.trim()), '',
    ].join('\n'));
    const r = spawnSync('bash', ['--noprofile', '--norc', join(work, 'driver.sh'), join(work, 'redact.sh'), tarname],
      { env: { HOME: work, PATH: process.env['PATH'] ?? '' }, encoding: 'utf8' });
    expect(r.status, `the fetching lines did not print: ${r.stderr}`).toBe(0);
    return r.stdout.split('\n').filter((l) => l !== '');
  };

  it("step 12b quotes the install.sh: fetching lines a fresh Linux VM prints, off install.sh's own echo lines and in the order it prints them", () => {
    // Every `echo "install.sh: fetching …"` in install.sh, less Homebrew's (macOS only): the SHA256SUMS, the asset and
    // Claude Code's installer. The private Node's download is the staged library's `curl -fsSL` and says nothing of its own.
    const fetching = installShSrc.match(/^\s*echo "install\.sh: fetching [^\n]*$/gm) ?? [];
    const linux = fetching.filter((l) => !l.includes("Homebrew's installer"));
    expect(fetching.length, 'Homebrew\'s fetching line is gone or a new one was added; recount').toBe(linux.length + 1);
    expect(privateNodeSrc).not.toContain('install.sh: fetching');
    expect(step12Sub('#### 12b.', '#### 12c.')).toContain(
      `all ${NUMBER_WORDS[linux.length]} \`install.sh: fetching …\` lines of a fresh VM`);
    // The lines themselves, as install.sh prints them for the picked asset, found by what each one names.
    const amd = pickAsset('amd64');
    const printed = printFetching(linux, amd.name);
    expect(printed.length, 'the echo lines printed a different number of lines').toBe(linux.length);
    const sumsFetch = printed.find((l) => l.includes('/SHA256SUMS'));
    const assetFetch = printed.find((l) => l.includes(amd.name));
    const claudeFetch = printed.find((l) => l.includes("Claude Code's installer"));
    expect([sumsFetch, assetFetch, claudeFetch].every((l) => l !== undefined), `the fetching lines are: ${printed.join(' | ')}`).toBe(true);
    // Not the shell's blanks for an unset variable: the placeholder and the vendor's URL are what a person reads.
    expect(sumsFetch).toContain('<release URL>/SHA256SUMS');
    expect(claudeFetch).toContain('https://');
    // The runbook quotes them, with the asset line, the verify line and the hand-off, in the order install.sh prints
    // them: SHA256SUMS fetched, the asset picked, the asset fetched, verified, Claude Code's installer fetched, the hand-off.
    const quoted = [sumsFetch!, amd.said, assetFetch!, `install.sh: verified ${amd.name} against its SHA256SUMS line`,
      claudeFetch!, "install.sh: handing off to the staged 'ccrc install'"];
    const raw = step12Sub('#### 12b.', '#### 12c.', false);
    const seen = quoted.map((l) => {
      const i = raw.indexOf(l);
      expect(i, `step 12b does not quote: ${l}`).toBeGreaterThan(-1);
      return i;
    });
    expect(seen, 'step 12b quotes the lines in another order than install.sh prints them').toEqual([...seen].sort((a, b) => a - b));
    // And install.sh prints them in that order: the same echo lines, by their position in the source.
    const at = (needle: string): number => {
      const i = installShSrc.indexOf(needle);
      expect(i, `install.sh no longer holds: ${needle}`).toBeGreaterThan(-1);
      return i;
    };
    const order = [
      at(linux.find((l) => l.includes('/SHA256SUMS'))!.trim()),
      at('_inst_pick_asset "$STAGING/SHA256SUMS"'),
      at(linux.find((l) => l.includes('$TARNAME'))!.trim()),
      at('echo "install.sh: verified $TARNAME against its SHA256SUMS line"'),
      at(linux.find((l) => l.includes("Claude Code's installer"))!.trim()),
      at('echo "install.sh: handing off to the staged \'ccrc install\'"'),
    ];
    expect(order, 'install.sh prints these in another order').toEqual([...order].sort((a, b) => a - b));
  });

  it("step 12a names the assets and the SHA256SUMS lines release.yml publishes, counted off the release's own platform list", () => {
    // The platforms release.yml builds bundles for are the ones release-artifact.sh composes into SHA256SUMS.
    const platforms = releasePlatforms();
    const matrix = [...releaseWorkflowSrc.matchAll(/^\s*- platform: (\S+)\s*$/gm)].map((m) => m[1]!);
    expect([...matrix].sort(), 'release.yml builds bundles for other platforms than release-artifact.sh composes')
      .toEqual([...platforms].sort());
    // SHA256SUMS: the tarball, each bundle, install.sh. Assets: those, SHA256SUMS itself, and one .sigstore.json for
    // the tarball, each bundle and install.sh.
    const lines = platforms.length + 2;
    const assets = lines + 1 + lines;
    const a = step12Sub('#### 12a.', '#### 12b.');
    expect(a).toContain(`holds ${NUMBER_WORDS[assets]} assets`);
    expect(a).toContain(`\`SHA256SUMS\` has ${NUMBER_WORDS[lines]} lines`);
    expect(a).toContain(`${NUMBER_WORDS[lines]} \`.sigstore.json\` provenance bundles`);
    for (const f of [`ccrc-${TAG}.tar.gz`, ...platforms.map((p) => `ccrc-${TAG}-${p}.tar.gz`), 'SHA256SUMS', 'install.sh']) {
      expect(a, `step 12a does not name ${f}`).toContain(f);
    }
  });

  it("`ccrc version`'s tag line is quoted for both tags, off the one echo that prints it", () => {
    expect(ccrcSrc).toContain('echo "version ${BOX_BUILD[4]}"');
    const s = step12Section();
    expect(s).toMatch(/^version v0\.0\.1$/m);
    expect(s).toMatch(/^version v0\.0\.2$/m);
  });

  it("`ccrc update`'s verified line is derived from _upd_fetch's template", () => {
    // D-3141 (Tasks 9-13, centralised-update-management part B): the
    // provenance bundle is now verified between the transport checksum and
    // the per-file MANIFEST, and the success line says so — re-measured by
    // content against the current source, not retyped from memory.
    const template = 'echo "update: verified $UPD_TARNAME (transport checksum, provenance, then the per-file MANIFEST)"';
    expect(ccrcSrc).toContain(template);
    // The update in the worked example crosses to v0.0.2, on a box that runs the private Node (12c installed it from
    // the release), so what it verifies is the picked platform bundle, not line 1 of SHA256SUMS: the name comes out of
    // the real `_upd_pick_asset`, as 12b's names come out of install.sh's own picker.
    expect(ccrcSrc, '$UPD_TARNAME in the verified line is no longer what _upd_pick_asset chose').toContain(
      '_upd_pick_asset   # a bundle\'s line when the box runs the private Node');
    const picked = updPickAsset('amd64');
    expect(picked.name, 'the picker took line 1 (the platform-free tarball)').not.toBe(`ccrc-${UPD_TAG}.tar.gz`);
    expect(step12Sub('#### 12e.', '#### 12f.')).toContain(
      `update: verified ${picked.name} (transport checksum, provenance, then the per-file MANIFEST)`);
  });

  const UPD_TAG = 'v0.0.2';
  const bundleLibSrc = readFileSync(join(root, 'ccd/lib/ccrc-install-bundle.sh'), 'utf8');
  /** The update's real `_upd_pick_asset` (ccd/lib/ccrc-install-bundle.sh) and the real `_pn_platform` it asks
   *  (ccd/lib/private-node.sh), cut out and run under bash for a private-Node box on Linux of the given machine type
   *  (`uname` is the one stub), over a SHA256SUMS shaped like the release's for the worked example's second tag.
   *  Returns the asset it picked (`UPD_TARNAME`) and the line it printed. */
  const updPickAsset = (machine: string): { name: string; said: string } => {
    const pick = ccdFunctionDefinition(bundleLibSrc, '_upd_pick_asset');
    const plat = ccdFunctionDefinition(privateNodeSrc, '_pn_platform');
    expect(pick, 'ccrc-install-bundle.sh has no _upd_pick_asset').not.toBeNull();
    expect(plat, 'private-node.sh has no _pn_platform').not.toBeNull();
    const work = mkTmp('runbook-holds-updpick-');
    const files = [`ccrc-${UPD_TAG}.tar.gz`, ...releasePlatforms().map((p) => `ccrc-${UPD_TAG}-${p}.tar.gz`), 'install.sh'];
    const digestOf = (i: number): string => '0123456789abcdef'[i]!.repeat(64);
    writeFileSync(join(work, 'SHA256SUMS'), files.map((f, i) => `${digestOf(i)}  ${f}\n`).join(''));
    writeFileSync(join(work, 'picker.sh'), `${plat!}\n${pick!}\n`);
    writeFileSync(join(work, 'driver.sh'), [
      '. "$1"',
      'uname() { case "$1" in -s) echo Linux ;; -m) echo "$MACHINE" ;; esac; }',
      'INST_PRIVATE_NODE=yes; UPD_VERSION="$3"; UPD_SUMS_FILE="$2"; UPD_TARNAME="$4"; UPD_TARSUM="$5"',
      '_upd_pick_asset',
      "printf 'NAME=%s\\n' \"$UPD_TARNAME\"", '',
    ].join('\n'));
    const r = spawnSync('bash', ['--noprofile', '--norc', join(work, 'driver.sh'), join(work, 'picker.sh'),
      join(work, 'SHA256SUMS'), UPD_TAG, files[0]!, digestOf(0)],
    { env: { HOME: work, PATH: process.env['PATH'] ?? '', MACHINE: machine === 'amd64' ? 'x86_64' : 'aarch64' }, encoding: 'utf8' });
    expect(r.status, `the update's picker failed: ${r.stderr}`).toBe(0);
    const out = r.stdout.split('\n');
    const name = out.find((l) => l.startsWith('NAME='));
    const said = out.find((l) => l.startsWith('update: asset: '));
    expect(name, `the picker set no UPD_TARNAME: ${r.stdout}`).toBeDefined();
    expect(said, `the picker printed no asset line: ${r.stdout}`).toBeDefined();
    return { name: name!.slice('NAME='.length), said: said! };
  };

  it("step 12e quotes the update: lines a private-Node box prints, off the updater's own echo lines and in the order it prints them", () => {
    // The asset line is a template in the picker's own file, and the picker, run, prints it for the bundle it takes.
    expect(bundleLibSrc).toContain(
      'echo "update: asset: $UPD_TARNAME (the $plat bundle; this box runs the private Node)"');
    const picked = updPickAsset('amd64');
    expect(picked.said, 'the fixture must reach the bundle arm, not the fallback').toContain('the linux-amd64 bundle');
    // Every `echo "update: fetching …"` in ccd/ccrc: SHA256SUMS (in _upd_resolve), the asset and its provenance file (in
    // _upd_fetch). Run over the picked name, with the release URL left as the placeholder.
    const fetching = ccrcSrc.match(/^\s*echo "update: fetching [^\n]*$/gm) ?? [];
    const work = mkTmp('runbook-holds-updfetch-');
    writeFileSync(join(work, 'driver.sh'), [
      "UPD_URL_DIR_SAFE='<release URL>'", 'UPD_TARNAME="$1"', ...fetching.map((l) => l.trim()), '',
    ].join('\n'));
    const r = spawnSync('bash', ['--noprofile', '--norc', join(work, 'driver.sh'), picked.name],
      { env: { HOME: work, PATH: process.env['PATH'] ?? '' }, encoding: 'utf8' });
    expect(r.status, `the fetching lines did not print: ${r.stderr}`).toBe(0);
    const printed = r.stdout.split('\n').filter((l) => l !== '');
    expect(printed.length, 'the echo lines printed a different number of lines').toBe(fetching.length);
    const sumsFetch = printed.find((l) => l.includes('/SHA256SUMS'));
    const assetFetch = printed.find((l) => l.endsWith(`/${picked.name} …`));
    const provenanceFetch = printed.find((l) => l.endsWith(`/${picked.name}.sigstore.json …`));
    expect([sumsFetch, assetFetch, provenanceFetch].every((l) => l !== undefined), `the fetching lines are: ${printed.join(' | ')}`).toBe(true);
    expect(sumsFetch).toContain('<release URL>/SHA256SUMS');
    const sub = step12Sub('#### 12e.', '#### 12f.');
    expect(sub, 'step 12e states another count of fetching lines than the updater prints').toContain(
      `${NUMBER_WORDS[fetching.length]} \`update: fetching …\` lines`);
    // Between the provenance file's fetching line and the verified line, the updater prints one more: the installed
    // verifier's own stdout (`_upd_fetch` leaves it inherited), `verified <subject> sha256:<digest> as <identity> (<how>)`.
    // For a bundle the subject is the picked asset's name (`--subject "$UPD_TARNAME"`). Its templates are read from the
    // verifier's source (the sigstore backend's and the gh backend's), so a reworded line reds here.
    expect(ccrcSrc, 'the verifier is no longer told the bundle as its subject').toContain('${UPD_ASSET_PLATFORM:+--subject "$UPD_TARNAME"}');
    expect(ccrcSrc, "the verifier's stdout is no longer left inherited").toContain('Its stdout (the one `verified …` line) stays inherited.');
    const verifierSrc = readFileSync(join(root, 'deploy/verify-provenance.mjs'), 'utf8');
    const verifierLine = (how: string): string => {
      const m = new RegExp('process\\.stdout\\.write\\(`(verified \\$\\{expectSubject\\} sha256:\\$\\{digest\\} as \\$\\{[A-Za-z.]+\\} \\(' + how + '\\))\\\\n`\\)').exec(verifierSrc);
      expect(m, `verify-provenance.mjs no longer prints its (${how}) verified line in this shape`).not.toBeNull();
      return m![1]!.replace('${expectSubject}', picked.name).replace('${digest}', '<digest>').replace(/\$\{[A-Za-z.]+\}/, '<workflow identity>');
    };
    const verifierSigstore = verifierLine('sigstore');
    const verifierGh = verifierLine('gh');
    expect(sub, 'step 12e names no gh-backend variant of the verifier line').toContain(`\`(gh)\` in place of \`(sigstore)\``);
    expect(verifierGh).toBe(verifierSigstore.replace('(sigstore)', '(gh)'));
    // The runbook quotes them with the asset line, the verifier's line and the verified line, in the order the updater prints them.
    const quoted = [sumsFetch!, picked.said, assetFetch!, provenanceFetch!, verifierSigstore,
      `update: verified ${picked.name} (transport checksum, provenance, then the per-file MANIFEST)`];
    const raw = step12Sub('#### 12e.', '#### 12f.', false);
    const seen = quoted.map((l) => {
      const i = raw.indexOf(l);
      expect(i, `step 12e does not quote: ${l}`).toBeGreaterThan(-1);
      return i;
    });
    expect(seen, 'step 12e quotes the lines in another order than the updater prints them').toEqual([...seen].sort((a, b) => a - b));
    // And the updater prints them in that order: the same lines, by their position in the source.
    const at = (needle: string): number => {
      const i = ccrcSrc.indexOf(needle);
      expect(i, `ccrc no longer holds: ${needle}`).toBeGreaterThan(-1);
      return i;
    };
    const order = [
      at(fetching.find((l) => l.includes('/SHA256SUMS'))!.trim()),
      at('_upd_pick_asset   # a bundle'),
      at(fetching.find((l) => l.includes('/$UPD_TARNAME …'))!.trim()),
      at(fetching.find((l) => l.includes('.sigstore.json'))!.trim()),
      at('verifier="$CCRC_HERE/../deploy/verify-provenance.mjs"'),
      at('echo "update: verified $UPD_TARNAME (transport checksum, provenance, then the per-file MANIFEST)"'),
    ];
    expect(order, 'ccrc prints these in another order').toEqual([...order].sort((a, b) => a - b));
  });

  it('the sweep close line is quoted verbatim — it is a constant in _upd_sweep', () => {
    const line = 'update: sweep: every live claude-session@ supervisor now runs the ccd this update installed (KillMode=process verified per unit before any restart; panes untouched)';
    expect(ccrcSrc).toContain(`echo "${line}"`);
    expect(step12Section()).toContain(line);
  });

  // Wave 8 item G: the sweep's OTHER close line — a box with no live sessions
  // does not run the line above (nothing was restarted, so nothing was
  // "verified … before any restart"), and the runbook now quotes the real one.
  it('the zero-supervisors sweep close line is quoted verbatim — it is a constant in _upd_sweep', () => {
    const line = 'update: sweep: no claude-session@ supervisor was active when the sweep began, so try-restart had nothing running to restart (KillMode=process verified before the restart; panes untouched)';
    expect(ccrcSrc).toContain(`echo "${line}"`);
    expect(step12Section()).toContain(line);
  });

  it("the from→to report line matches _upd_report's template and its versioned-desc shape", () => {
    // The template and the shape a VERSIONED stamp renders as ("vX.Y.Z (sha)")
    // — both source facts; the runbook line substitutes the two tags and marks
    // the shas as the box's own with explicit placeholders.
    expect(ccrcSrc).toContain('echo "update: build: $old_desc -> $new_desc"');
    expect(ccrcSrc).toContain('new_desc="${BOX_BUILD[4]} (${BOX_BUILD[0]})"');
    expect(step12Section()).toMatch(
      /^update: build: v0\.0\.1 \(<old sha>\) -> v0\.0\.2 \(<new sha>\)$/m);
  });

  it("`ccrc status`'s fleet line is quoted in both states, formatted off the one printf", () => {
    // The printf template is the single renderer of the fleet line
    // (`cmd_status`); the two quoted states are (skewed while one box is
    // stale) and (agreed after both updated) — R3's two halves. The empty
    // fourth field is the connected:true arm (link=""), which is the state a
    // live two-box run measures.
    const template = "printf 'fleet:     %s — build %s, roster %s%s\\n'";
    expect(ccrcSrc).toContain(template);
    const render = (overall: string, build: string, roster: string, link: string) =>
      `fleet:     ${overall} — build ${build}, roster ${roster}${link}`;
    const s = step12Section();
    expect(s).toContain(render('disagreed', 'skewed', 'agreed', ''));
    expect(s).toContain(render('agreed', 'agreed', 'agreed', ''));
  });

  it("`ccrc uninstall`'s close line is quoted verbatim — it is a constant in cmd_uninstall", () => {
    const line = 'uninstall: done — this box is off ccrc, and reinstall is safe: ~/.ccrc (config, roster, identity, and every project\'s memory), the session registry rows, worktrees and ~/ccrc-backups were all preserved';
    expect(ccrcSrc).toContain(`echo "${line}"`);
    expect(step12Section()).toContain(line);
  });

  // Review 5760 N2: release mode always asks `_bs_consent`'s one question before anything else, unless `--yes` is given.
  // The question, off `_bs_consent`'s own printf, so a reworded prompt reds here and not on a VM.
  const consentQuestion = (): string => {
    const m = /printf 'install\.sh: ([^']*\?[^']*) ' > \/dev\/tty/.exec(installShSrc);
    expect(m, "_bs_consent's printf not found in install.sh").not.toBeNull();
    return `install.sh: ${m![1]!}`;
  };

  it("step 12c names the bootstrap's consent question among the terminal's prompts, off _bs_consent's own printf", () => {
    expect(consentQuestion()).toBe('install.sh: proceed with this plan? [y/N]');
    expect(step12Sub('#### 12c.', '#### 12d.')).toContain(`\`${consentQuestion()}\``);
  });

  it("step 12f's reinstall passes --yes, so its NO prompts claim holds: the consent question is the one --yes skips", () => {
    const s = step12Section();
    const a = s.indexOf('#### 12f.');
    expect(a, '#### 12f. not found in step 12').toBeGreaterThan(-1);
    const sub = s.slice(a);
    const reinstall = sub.split('\n').filter((l) => l.startsWith('bash install.sh --release'));
    expect(reinstall).toEqual(['bash install.sh --release v0.0.2 --role fleet --yes']);
    // `--yes` is what makes the claim true: it answers the consent question (install.sh's own --yes line).
    expect(installShSrc).toContain('echo "install.sh: --yes: proceeding with this plan"');
    const folded = sub.replace(/\s+/g, ' ');
    expect(folded).toContain('It converges with NO prompts');
    expect(folded).toContain(`\`--yes\` answers the consent question (\`${consentQuestion()}\`)`);
  });
});
