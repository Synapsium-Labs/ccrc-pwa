// deploy/verify-provenance.mjs — design 2026-09-20 §5. Is this tarball the one
// the release workflow built for this tag? Four checks on either backend:
// signature against the vendored trusted root, subject NAME, OIDC issuer,
// and a SAN in a set of EXACTLY TWO workflow URIs. Fixtures are REAL bundles
// from real releases (release-main.yml's identity at refs/heads/main,
// release.yml's at refs/tags/<tag>) and one from ANOTHER repo's workflow —
// plus the tarballs' DIGESTS, never the 3 MB tarballs (D-3116).
// The sigstore backend runs for real, offline (Task 1 measured it); the gh
// backend runs under a stub that records argv and models gh's identity
// check as an allowlist.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const VERIFIER = join(REPO, 'deploy', 'verify-provenance.mjs');
const FIX = join(here, 'fixtures', 'provenance');

/** The release identity, read from ccd/ccrc's pair — the same pick the
 *  ccrc-update source pin makes; this file spells no org. */
function pick(name: string): string {
  const m = new RegExp(`^${name}="([^"]+)"$`, 'm').exec(readFileSync(join(REPO, 'ccd', 'ccrc'), 'utf8'));
  if (m === null) throw new Error(`ccd/ccrc does not spell ${name}`);
  return m[1]!;
}
const OWNER = pick('CCRC_RELEASE_OWNER');
const REPO_NAME = pick('CCRC_RELEASE_REPO');
// Overlord wave 308: the repository's other name, the one the updater passes
// the verifier beside the release source (the same owner: a rename within it).
const ALSO_REPO = pick('CCRC_RELEASE_ALSO_REPO');
const ISSUER = 'https://token.actions.githubusercontent.com';
// Coupling to note when a case here reds for a reason that isn't the
// verifier: the fixture bundle's SAN is frozen at download time (it names
// whatever OWNER/REPO_NAME were when `gh release download` ran), while
// OWNER/REPO_NAME below are read live from ccd/ccrc — editing
// CCRC_RELEASE_OWNER/CCRC_RELEASE_REPO reds the main-identity case for a
// reason that has nothing to do with this file's verifier.
const mainMeta = JSON.parse(readFileSync(join(FIX, 'release-main.meta.json'), 'utf8')) as { tag: string; sha256: string };
const thirdMeta = JSON.parse(readFileSync(join(FIX, 'third-workflow.meta.json'), 'utf8')) as { owner: string; repo: string; sha256: string; identity: string };
const RELEASE_TAG_META = join(FIX, 'release-tag.meta.json');

interface Result { code: number; stdout: string; stderr: string }
function verify(args: string[], env: NodeJS.ProcessEnv = {}, pathPrefix = ''): Result {
  const r = spawnSync('node', [VERIFIER, ...args], {
    env: { ...process.env, ...env, PATH: pathPrefix === '' ? process.env.PATH : `${pathPrefix}:${process.env.PATH ?? ''}` },
    encoding: 'utf8',
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
const mainArgs = (over: Record<string, string> = {}): string[] => {
  const o = { bundle: join(FIX, 'release-main.sigstore.json'), digest: mainMeta.sha256, tag: mainMeta.tag, owner: OWNER, repo: REPO_NAME, ...over };
  return ['--bundle', o.bundle, '--blob-sha256', o.digest, '--tag', o.tag, '--owner', o.owner, '--repo', o.repo];
};
const flip = (hex: string): string => `${hex.slice(0, -1)}${hex.endsWith('0') ? '1' : '0'}`;

describe('verify-provenance.mjs: the sigstore backend, offline, against real bundles', () => {
  it('release-main.yml\'s bundle verifies under the main identity', () => {
    const r = verify(mainArgs());
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe(`verified ccrc-${mainMeta.tag}.tar.gz sha256:${mainMeta.sha256} as https://github.com/${OWNER}/${REPO_NAME}/.github/workflows/release-main.yml@refs/heads/main (sigstore)`);
  });

  it('offered for a DIFFERENT tag it refuses on the subject name (§5 refusal 3; §18 "the verifier asserts the subject name")', () => {
    const r = verify(mainArgs({ tag: 'v9.9.9' }));
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/subject is ccrc-v[0-9.]+\.tar\.gz, not ccrc-v9\.9\.9\.tar\.gz - a tarball attested under another tag/);
  });

  it('a different --owner refuses — the identity set is built from owner/repo', () => {
    const r = verify(mainArgs({ owner: 'someone-else' }));
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/no bundle verified against the trusted root for either release workflow of someone-else\//);
  });

  it('one flipped digit in the blob\'s digest refuses — the bytes are bound', () => {
    const r = verify(mainArgs({ digest: flip(mainMeta.sha256) }));
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/but the blob's is [0-9a-f]{64} - not the bytes the workflow built/);
  });

  it('--blob with a file that is not the tarball refuses the same way', () => {
    const home = mkTmp('ccrc-verify-blob-');
    writeFileSync(join(home, 'blob'), 'not the tarball\n');
    const r = verify(['--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', join(home, 'blob'), '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME]);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/not the bytes the workflow built/);
  });

  it('a bundle whose SAN names a third workflow refuses — the set is exactly two URIs, never owner/repo alone (§18)', () => {
    // cli/cli's own release bundle, with cli/cli as owner/repo: the identity
    // set becomes cli/cli/…/release-main.yml@main and …/release.yml@tag, and
    // the bundle's SAN (deployment workflow) matches neither.
    const r = verify(['--bundle', join(FIX, 'third-workflow.sigstore.jsonl'), '--blob-sha256', thirdMeta.sha256, '--tag', 'v9.9.9', '--owner', thirdMeta.owner, '--repo', thirdMeta.repo]);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/no bundle verified against the trusted root for either release workflow of cli\/cli/);
    expect(thirdMeta.identity).not.toMatch(/release-main\.yml|\/release\.yml/);
  });

  it('a wrong trusted root refuses; CCRC_SIGSTORE_TRUSTED_ROOT is the override (D-3119)', () => {
    const home = mkTmp('ccrc-verify-root-');
    writeFileSync(join(home, 'empty.jsonl'), '\n');
    const r = verify(mainArgs(), { CCRC_SIGSTORE_TRUSTED_ROOT: join(home, 'empty.jsonl') });
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/holds no trusted root/);
    const ok = verify(mainArgs(), { CCRC_SIGSTORE_TRUSTED_ROOT: join(REPO, 'deploy', 'sigstore-trusted-root.jsonl') });
    expect(ok.code, ok.stderr).toBe(0);
  });

  it('--trusted-root is the flag form of the same override, and wins over the env var (precedence: flag ?? env ?? default)', () => {
    const home = mkTmp('ccrc-verify-flagroot-');
    writeFileSync(join(home, 'empty.jsonl'), '\n');
    // The flag points at the bad root while the env var points at the good
    // one: the flag wins, so this refuses.
    const bad = verify([...mainArgs(), '--trusted-root', join(home, 'empty.jsonl')], { CCRC_SIGSTORE_TRUSTED_ROOT: join(REPO, 'deploy', 'sigstore-trusted-root.jsonl') });
    expect(bad.code).toBe(1);
    expect(bad.stderr).toMatch(/holds no trusted root/);
    // The flag alone (no env var set) verifies normally.
    const ok = verify([...mainArgs(), '--trusted-root', join(REPO, 'deploy', 'sigstore-trusted-root.jsonl')]);
    expect(ok.code, ok.stderr).toBe(0);
  });

  // W1 minor M2: the OIDC issuer is the fourth check, a single clause in the
  // sigstore arm's `v.verify` call (`extensions: { issuer: ISSUER }`), and no
  // case here could tell it was there — every real fixture bundle carries
  // the right issuer. So the SHIPPED verifier is copied with its one ISSUER
  // literal swapped for a foreign issuer, beside a link to `server/` (so its
  // `createRequire(HERE/../server/package.json)` resolves the same deps) and
  // to the vendored root (its DEFAULT_ROOT). The unmodified copy is the
  // control: it verifies, so the refusal is the issuer's and not the layout's.
  // Deleting the clause from deploy/verify-provenance.mjs makes the foreign
  // copy verify too — this case reds.
  it('a bundle whose issuer is not the one the verifier trusts refuses — the issuer clause is load-bearing (M2; §18 "the identity set is exactly two workflow URIs")', () => {
    const LITERAL = `const ISSUER = '${ISSUER}';`;
    const src = readFileSync(VERIFIER, 'utf8');
    expect(src.split(LITERAL).length - 1, 'the verifier spells its issuer in exactly one literal').toBe(1);
    const copyAt = (prefix: string, text: string): string => {
      const root = mkTmp(prefix);
      mkdirSync(join(root, 'deploy'), { recursive: true });
      writeFileSync(join(root, 'deploy', 'verify-provenance.mjs'), text);
      symlinkSync(join(REPO, 'deploy', 'sigstore-trusted-root.jsonl'), join(root, 'deploy', 'sigstore-trusted-root.jsonl'));
      symlinkSync(join(REPO, 'server'), join(root, 'server'));
      return join(root, 'deploy', 'verify-provenance.mjs');
    };
    const runCopy = (file: string): Result => {
      const r = spawnSync('node', [file, ...mainArgs()], { env: { ...process.env }, encoding: 'utf8' });
      return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
    };
    const control = runCopy(copyAt('ccrc-verify-issuer-control-', src));
    expect(control.code, control.stderr).toBe(0);
    const foreign = runCopy(copyAt('ccrc-verify-issuer-foreign-', src.replace(LITERAL, "const ISSUER = 'https://issuer.invalid';")));
    expect(foreign.code, foreign.stdout).toBe(1);
    expect(foreign.stderr).toMatch(new RegExp(`^verify-provenance: no bundle verified against the trusted root for either release workflow of ${OWNER}/${REPO_NAME} `));
    expect(foreign.stdout).toBe('');
  });
});

// The library's own refusals, each pinned on the real bundle with ONE thing
// changed, so a dependency bump (or a verifier edit) that stops checking any
// of them reds here rather than in the field: a bad signature, a tampered
// statement retargeted at the tag being asked for, a certificate lifted from
// another bundle, a moved log timestamp, a CA the root does not trust, and a
// CA whose validity window closed before the signing time. Every case has
// the same shape: exit 1, nothing on stdout, the one refusal line.
describe('verify-provenance.mjs: the sigstore backend refuses a tampered bundle or an untrusted certificate', () => {
  interface Bundle {
    verificationMaterial: { certificate: { rawBytes: string }; tlogEntries: { integratedTime: string }[] };
    dsseEnvelope: { payload: string; signatures: { sig: string }[] };
  }
  const goodBundle = (): Bundle => JSON.parse(readFileSync(join(FIX, 'release-main.sigstore.json'), 'utf8')) as Bundle;
  const writeBundle = (b: Bundle): string => {
    const file = join(mkTmp('ccrc-verify-tamper-'), 'bundle.json');
    writeFileSync(file, JSON.stringify(b));
    return file;
  };
  /** One byte flipped in the middle of a base64 field, re-encoded. */
  const flipByte = (b64: string): string => {
    const buf = Buffer.from(b64, 'base64');
    const i = Math.floor(buf.length / 2);
    buf[i] = buf[i]! ^ 0x01;
    return buf.toString('base64');
  };
  /** Refused, in one line, with the library's own reason. The reason is the
   *  LAST failure the verifier saw, so every case runs against ONE root (the
   *  vendored public-good root alone): with both roots, the GitHub root's
   *  chain failure would always be the one reported, whatever was tampered. */
  const refused = (r: Result, reason: RegExp): void => {
    expect(r.code, `stdout: ${r.stdout}`).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(new RegExp(`^verify-provenance: no bundle verified against the trusted root for either release workflow of ${OWNER}/${REPO_NAME} `));
    expect(r.stderr.split('\n').filter((l) => l !== '')).toHaveLength(1);
    expect(r.stderr).toMatch(reason);
  };
  const ROOT_LINES = readFileSync(join(REPO, 'deploy', 'sigstore-trusted-root.jsonl'), 'utf8').split('\n').filter((l) => l.trim() !== '');
  interface Root { certificateAuthorities: { uri: string; validFor: { start: string; end?: string } }[] }
  /** The public-good root alone (line 1 of the vendored file), transformed. */
  const writeRoot = (edit: (r: Root) => void = () => {}): string => {
    const r = JSON.parse(ROOT_LINES[0]!) as Root;
    edit(r);
    const file = join(mkTmp('ccrc-verify-rootedit-'), 'root.jsonl');
    writeFileSync(file, `${JSON.stringify(r)}\n`);
    return file;
  };
  const PG_ROOT = writeRoot();
  const verifyPG = (bundle: string, tag = mainMeta.tag): Result => verify([...mainArgs({ bundle, tag }), '--trusted-root', PG_ROOT]);

  it('control: the unmodified bundle, rewritten through the same harness, verifies against the public-good root alone', () => {
    const r = verifyPG(writeBundle(goodBundle()));
    expect(r.code, r.stderr).toBe(0);
  });

  it('a bad signature refuses — one byte flipped in the DSSE signature', () => {
    const b = goodBundle();
    b.dsseEnvelope.signatures[0]!.sig = flipByte(b.dsseEnvelope.signatures[0]!.sig);
    // The log entry commits to the signature, so the library refuses at that
    // comparison before it reaches the signature check itself.
    refused(verifyPG(writeBundle(b)), /last reason: tlog entry signature mismatch\)$/m);
  });

  it('a tampered statement refuses — the signed payload rewritten to name the tag being asked for', () => {
    const b = goodBundle();
    const stmt = Buffer.from(b.dsseEnvelope.payload, 'base64').toString('utf8');
    const forged = stmt.replaceAll(`ccrc-${mainMeta.tag}.tar.gz`, 'ccrc-v9.9.9.tar.gz');
    expect(forged, 'non-vacuity: the subject name was in the payload').not.toBe(stmt);
    b.dsseEnvelope.payload = Buffer.from(forged, 'utf8').toString('base64');
    refused(verifyPG(writeBundle(b), 'v9.9.9'), /last reason: DSSE payload hash mismatch\)$/m);
  });

  it('a certificate lifted from another bundle refuses — it does not chain at this bundle\'s signing time', () => {
    const third = readFileSync(join(FIX, 'third-workflow.sigstore.jsonl'), 'utf8').split('\n').filter((l) => l.trim() !== '')
      .map((l) => JSON.parse(l) as Bundle).find((x) => x.verificationMaterial?.certificate?.rawBytes !== undefined);
    expect(third, 'the third-workflow fixture carries a certificate').toBeDefined();
    const b = goodBundle();
    b.verificationMaterial.certificate.rawBytes = third!.verificationMaterial.certificate.rawBytes;
    refused(verifyPG(writeBundle(b)), /last reason: Failed to verify certificate chain\)$/m);
  });

  it('an expired certificate refuses — the signing time moved an hour on, past the leaf\'s ten-minute window', () => {
    const b = goodBundle();
    const t = b.verificationMaterial.tlogEntries[0]!;
    t.integratedTime = String(Number(t.integratedTime) + 3600);
    refused(verifyPG(writeBundle(b)), /last reason: Failed to verify certificate chain\)$/m);
  });

  it('a signing time moved one second, still inside the leaf\'s window, refuses — the log\'s signed promise covers it', () => {
    const b = goodBundle();
    const t = b.verificationMaterial.tlogEntries[0]!;
    t.integratedTime = String(Number(t.integratedTime) + 1);
    refused(verifyPG(writeBundle(b)), /last reason: inclusion promise could not be verified\)$/m);
  });

  it('an untrusted certificate refuses — the root\'s certificate authorities swapped for another issuer\'s', () => {
    const other = JSON.parse(ROOT_LINES[1]!) as Root;
    expect(other.certificateAuthorities.length).toBeGreaterThan(0);
    refused(verify([...mainArgs(), '--trusted-root', writeRoot((r) => { r.certificateAuthorities = other.certificateAuthorities; })]), /last reason: Failed to verify certificate chain\)$/m);
  });

  it('an expired certificate authority refuses — every CA window closed before the signing time', () => {
    const signed = new Date(Number(goodBundle().verificationMaterial.tlogEntries[0]!.integratedTime) * 1000);
    const closed = new Date(signed.getTime() - 86_400_000).toISOString();
    refused(verify([...mainArgs(), '--trusted-root', writeRoot((r) => {
      for (const ca of r.certificateAuthorities) if (ca.validFor.end === undefined || ca.validFor.end > closed) ca.validFor.end = closed;
    })]), /last reason: Failed to verify certificate chain\)$/m);
  });
});

describe('verify-provenance.mjs: release.yml\'s identity (the hand-cut tag)', () => {
  const present = existsSync(RELEASE_TAG_META);
  const tagMeta = present ? JSON.parse(readFileSync(RELEASE_TAG_META, 'utf8')) as { tag: string; sha256: string } : null;
  // Override (D-3132): the plan's original presence case
  // (`expect(present…).toBe(true)`) would be a permanently red required CI
  // check while Task 7 Step 5's hand-cut tag stays undecided. Green here
  // means EITHER the fixture landed, OR its absence is written into the plan
  // beside D-3132's own filename — deleting that record reds this case.
  it('the release-tag fixture is present, or its absence is recorded as D-3132 beside its filename', () => {
    if (present) return;
    const planPath = join(REPO, 'docs', 'superpowers', 'plans', '2026-09-20-centralised-update-w1-release-and-provenance.md');
    const plan = readFileSync(planPath, 'utf8');
    const line = plan.split('\n').find((l) => l.startsWith('- **D-3132**'));
    expect(line, `no D-3132 entry found in ${planPath}`).toBeDefined();
    expect(line).toContain('release-tag.*');
  });
  it('verifies under …/release.yml@refs/tags/<tag>, and under no other tag', () => {
    if (tagMeta === null) return;
    const args = ['--bundle', join(FIX, 'release-tag.sigstore.json'), '--blob-sha256', tagMeta.sha256, '--tag', tagMeta.tag, '--owner', OWNER, '--repo', REPO_NAME];
    const r = verify(args);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain(`as https://github.com/${OWNER}/${REPO_NAME}/.github/workflows/release.yml@refs/tags/${tagMeta.tag} (sigstore)`);
    // The tag is inside the identity URI: another tag is another identity.
    const other = verify(['--bundle', join(FIX, 'release-tag.sigstore.json'), '--blob-sha256', tagMeta.sha256, '--tag', 'v9.9.9', '--owner', OWNER, '--repo', REPO_NAME]);
    expect(other.code).toBe(1);
  });
});

// Overlord wave 308, the rename made safe. A release workflow signs under the
// repository's name as it is when the job runs, so the releases cut after a
// rename carry the new name and every earlier one the old. The updater passes
// both (`--also-owner`/`--also-repo`), and the set is the same two exact URIs
// for each name. No real bundle signed under the new name can exist before the
// rename, so the sigstore arm is measured through its symmetry on the real
// release-main bundle (signed under the release source's name): a bundle is
// admitted when its signing name sits in EITHER slot, and in neither it is
// refused. The gh arm, under its stub, is asked about the new name directly.
describe('verify-provenance.mjs: the repository\'s second name (sigstore, real bundle)', () => {
  const withAlso = (repo: string, alsoRepo: string, over: Record<string, string> = {}): string[] =>
    [...mainArgs({ repo, ...over }), '--also-owner', OWNER, '--also-repo', alsoRepo];
  const mainSan = (repo: string): string => `https://github.com/${OWNER}/${repo}/.github/workflows/release-main.yml@refs/heads/main`;

  it('the updater\'s other name is a plain name, and not the release source itself', () => {
    expect(ALSO_REPO).toMatch(/^[A-Za-z0-9_.-]+$/);
    expect(ALSO_REPO).not.toBe(REPO_NAME);
  });

  it('today: the release source first, the new name second; a bundle signed under the source verifies and the line names that identity', () => {
    const r = verify(withAlso(REPO_NAME, ALSO_REPO));
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe(`verified ccrc-${mainMeta.tag}.tar.gz sha256:${mainMeta.sha256} as ${mainSan(REPO_NAME)} (sigstore)`);
  });

  it('after the flip: the new name first, the old one second; a bundle signed under the old name still verifies, by the second name', () => {
    const r = verify(withAlso(ALSO_REPO, REPO_NAME));
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe(`verified ccrc-${mainMeta.tag}.tar.gz sha256:${mainMeta.sha256} as ${mainSan(REPO_NAME)} (sigstore)`);
  });

  it('control: the new name alone refuses the same bundle, so the second name is what admits it', () => {
    const r = verify(mainArgs({ repo: ALSO_REPO }));
    expect(r.code).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(new RegExp(`^verify-provenance: no bundle verified against the trusted root for either release workflow of ${OWNER}/${ALSO_REPO} \\(last reason: `));
  });

  it('a third repository of the same owner refuses in either slot: each identity is an exact URI, never a pattern over the owner', () => {
    // The real bundle is signed under the release source's name; neither name
    // here is that one, so only an identity wider than an exact URI (an owner
    // wildcard, a RegExp, which the library would accept) could admit it.
    for (const [repo, alsoRepo] of [[ALSO_REPO, 'another-repo'], ['another-repo', ALSO_REPO]] as const) {
      const r = verify(withAlso(repo, alsoRepo));
      expect(r.code, `${repo} + ${alsoRepo}: ${r.stdout}`).toBe(1);
      expect(r.stdout).toBe('');
      expect(r.stderr).toMatch(new RegExp(`^verify-provenance: no bundle verified against the trusted root for either release workflow of ${OWNER}/${repo} or ${OWNER}/${alsoRepo} \\(last reason: `));
    }
  });

  it('each identity is matched whole and literally: a name whose dot stands where the signer has another character refuses', () => {
    // @sigstore/verify reads a STRING identity as an unanchored regular
    // expression (`signerIdentity.match(policyIdentity)`), so a bare URI
    // there matched as a substring, every dot matching any character: a
    // signer on a branch `main2`, or a repository whose name differs where
    // this one has a dot, passed. The verifier now passes each URI anchored
    // and escaped. Measured on the real bundle: the release source's name
    // with every `-` written as `.` (a legal repository name) is another
    // repository and must refuse.
    expect(REPO_NAME, 'non-vacuity: the source name has a dash to swap').toMatch(/-/);
    const dotted = REPO_NAME.replaceAll('-', '.');
    for (const args of [mainArgs({ repo: dotted }), withAlso(ALSO_REPO, dotted)]) {
      const r = verify(args);
      expect(r.code, r.stdout).toBe(1);
      expect(r.stdout).toBe('');
    }
  });

  // Review 4790 F4: the dot case above pins the ESCAPING half of the match
  // only; dropping the anchors left every case green. A real bundle whose
  // identity extends the release workflow's (a `main2` branch, a prefix) cannot
  // be signed for a fixture, so this reads `exactly` out of the verifier's own
  // source, in the D-3145 style below, and runs it: the function that ships,
  // not a copy. The sigstore call is pinned to pass every identity through it.
  it('the identity pattern is anchored at both ends: a longer ref, a suffix and a prefix refuse, the exact URI matches', () => {
    const src = readFileSync(VERIFIER, 'utf8');
    const lines = src.split('\n');
    const start = lines.findIndex((l) => l === 'function exactly(uri) {');
    expect(start, 'exactly one `exactly` definition').toBeGreaterThan(-1);
    expect(lines.filter((l) => l.startsWith('function exactly(')), 'defined once').toHaveLength(1);
    const end = lines.findIndex((l, i) => i > start && l === '}');
    const body = lines.slice(start + 1, end).join('\n');
    const exactly = new Function('uri', body) as (uri: string) => RegExp;
    const san = `https://github.com/${OWNER}/${ALSO_REPO}/.github/workflows/release-main.yml@refs/heads/main`;
    const re = exactly(san);
    expect(re).toBeInstanceOf(RegExp);
    expect(re.test(san), 'the exact identity').toBe(true);
    expect(re.test(`${san}2`), 'a branch main2').toBe(false);
    expect(re.test(`${san}/x`), 'a suffix').toBe(false);
    expect(re.test(`x${san}`), 'a prefix').toBe(false);
    expect(re.test(`https://evil.example/?${san}`), 'a prefixed URI').toBe(false);
    expect(re.test(san.replace('release-main.yml', 'release-main0yml')), 'a dot matched as any character').toBe(false);
    // Review 4803 F6: an `m` flag would anchor at each line, so a probe
    // spanning two lines refuses only while the anchors bind the whole string.
    expect(re.test(`x\n${san}`), 'a line before').toBe(false);
    expect(re.test(`${san}\nx`), 'a line after').toBe(false);
    // The sigstore arm asks the library with this pattern and nothing else.
    const calls = lines.filter((l) => l.includes('subjectAlternativeName:'));
    expect(calls, 'one sigstore policy').toHaveLength(1);
    expect(calls[0]).toMatch(/subjectAlternativeName:\s*exactly\(san\)/);
  });

  it('another workflow refuses whichever name is second: a deployment workflow\'s real bundle under its own repository', () => {
    const r = verify(['--bundle', join(FIX, 'third-workflow.sigstore.jsonl'), '--blob-sha256', thirdMeta.sha256, '--tag', 'v9.9.9',
      '--owner', thirdMeta.owner, '--repo', thirdMeta.repo, '--also-owner', OWNER, '--also-repo', ALSO_REPO]);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(new RegExp(`for either release workflow of ${thirdMeta.owner}/${thirdMeta.repo} or ${OWNER}/${ALSO_REPO} `));
  });

  it('the same name twice is one name, and the refusal names it once', () => {
    const r = verify(withAlso(ALSO_REPO, ALSO_REPO));
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(new RegExp(`for either release workflow of ${OWNER}/${ALSO_REPO} \\(last reason: `));
  });

  it('half a second name, or a malformed one, is a usage error (exit 2), never a name borrowed from the first', () => {
    expect(verify([...mainArgs(), '--also-owner', OWNER]).code).toBe(2);
    expect(verify([...mainArgs(), '--also-repo', ALSO_REPO]).code).toBe(2);
    expect(verify([...mainArgs(), '--also-owner', OWNER, '--also-repo', '../x']).code).toBe(2);
    expect(verify([...mainArgs(), '--also-owner', 'a/b', '--also-repo', ALSO_REPO]).code).toBe(2);
    expect(verify(['-h']).stderr).toMatch(/\[--also-owner <owner> --also-repo <repo>\]/);
  });
});

describe('verify-provenance.mjs: the gh backend under a recording stub', () => {
  /** Models gh's identity check: exit 0 only when --cert-identity is one of
   *  the two ccrc URIs for the tag (the fixture's allowlist), records argv.
   *  A `--cert-identity-regex` (which the verifier never sends) is modelled
   *  as gh applies it, a pattern over the allowlist, so a wildcard identity
   *  is admitted here exactly as it would be in the field (wave 308).
   *  On the allowed path it prints `$HOME/gh-verified.json` to stdout —
   *  `writeVerified` below is how a case supplies that fixture — modeling
   *  `--format json`'s output (D-3133): the verifier must read the SUBJECT
   *  from what this stub prints, never from the bundle file on disk. */
  function plantGh(home: string, allow: string[], exit = 0): string {
    const bin = join(home, 'bin'); mkdirSync(bin, { recursive: true });
    writeFileSync(join(home, 'gh-allow'), `${allow.join('\n')}\n`);
    writeFileSync(join(bin, 'gh'), [
      '#!/bin/sh',
      'printf \'%s\\n\' "$*" >> "$HOME/gh-argv"',
      'id=""; re=""; while [ $# -gt 0 ]; do case "$1" in --cert-identity) id="$2"; shift 2 ;; --cert-identity-regex) re="$2"; shift 2 ;; *) shift ;; esac; done',
      `[ ${exit} -eq 0 ] || exit ${exit}`,
      '[ -n "$re" ] && grep -qE -- "$re" "$HOME/gh-allow" && { cat "$HOME/gh-verified.json"; exit 0; }',
      '[ -n "$id" ] && grep -qxF -- "$id" "$HOME/gh-allow" && { cat "$HOME/gh-verified.json"; exit 0; }',
      'echo "fixture gh: identity not in the allowlist: $id" >&2; exit 1',
    ].join('\n') + '\n', { mode: 0o755 });
    return bin;
  }
  /** The `--format json` fixture a plantGh success path prints: one element
   *  per subject/digest pair, shaped exactly as gh 2.101.0 was measured to
   *  print it (D-3133). */
  function writeVerified(home: string, subjects: Array<{ name: string; sha256: string }>): void {
    const doc = [{
      attestation: {},
      verificationResult: {
        statement: {
          _type: 'https://in-toto.io/Statement/v1',
          predicateType: 'https://slsa.dev/provenance/v1',
          subject: subjects.map((s) => ({ name: s.name, digest: { sha256: s.sha256 } })),
        },
        signature: { certificate: { subjectAlternativeName: '', issuer: '' } },
        verifiedIdentity: {},
        verifiedTimestamps: [],
        mediaType: 'application/vnd.dev.sigstore.bundle.v0.3+json',
      },
    }];
    writeFileSync(join(home, 'gh-verified.json'), JSON.stringify(doc));
  }
  const ids = (tag: string): string[] => [
    `https://github.com/${OWNER}/${REPO_NAME}/.github/workflows/release-main.yml@refs/heads/main`,
    `https://github.com/${OWNER}/${REPO_NAME}/.github/workflows/release.yml@refs/tags/${tag}`,
  ];
  const BLOB_CONTENT = 'gh hashes this itself\n';
  const BLOB_SHA256 = createHash('sha256').update(BLOB_CONTENT).digest('hex');
  function blobFile(home: string): string { const p = join(home, 'blob'); writeFileSync(p, BLOB_CONTENT); return p; }

  it('the argv carries --cert-identity, --cert-oidc-issuer, --custom-trusted-root, --deny-self-hosted-runners, --format json, --bundle and --repo; the first identity tried is release-main\'s', () => {
    const home = mkTmp('ccrc-verify-gh-');
    const bin = plantGh(home, ids(mainMeta.tag));
    writeVerified(home, [{ name: `ccrc-${mainMeta.tag}.tar.gz`, sha256: BLOB_SHA256 }]);
    const r = verify(['--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', blobFile(home), '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME], { HOME: home }, bin);
    expect(r.code, r.stderr).toBe(0);
    const argv = readFileSync(join(home, 'gh-argv'), 'utf8').split('\n').filter((l) => l !== '');
    expect(argv).toEqual([
      `attestation verify ${join(home, 'blob')} --bundle ${join(FIX, 'release-main.sigstore.json')} --repo ${OWNER}/${REPO_NAME} --cert-identity ${ids(mainMeta.tag)[0]} --cert-oidc-issuer ${ISSUER} --custom-trusted-root ${join(REPO, 'deploy', 'sigstore-trusted-root.jsonl')} --deny-self-hosted-runners --format json`,
    ]);
    expect(r.stdout).toContain('(gh)');
  });

  it('the second identity is tried when the first is refused; a third workflow is never sent (§18, both backends)', () => {
    const home = mkTmp('ccrc-verify-gh2-');
    const bin = plantGh(home, [ids(mainMeta.tag)[1]!]);
    writeVerified(home, [{ name: `ccrc-${mainMeta.tag}.tar.gz`, sha256: BLOB_SHA256 }]);
    const r = verify(['--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', blobFile(home), '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME], { HOME: home }, bin);
    expect(r.code, r.stderr).toBe(0);
    const argv = readFileSync(join(home, 'gh-argv'), 'utf8').split('\n').filter((l) => l !== '');
    expect(argv.length).toBe(2);
    expect(argv.map((l) => / --cert-identity (\S+) /.exec(l)![1])).toEqual(ids(mainMeta.tag));
    // cli/cli's bundle: neither of OUR two URIs is its SAN, so nothing gh
    // could accept is ever on the argv — the stub's allowlist is the two.
    const third = verify(['--backend', 'gh', '--bundle', join(FIX, 'third-workflow.sigstore.jsonl'), '--blob', blobFile(home), '--tag', 'v9.9.9', '--owner', thirdMeta.owner, '--repo', thirdMeta.repo], { HOME: home }, bin);
    expect(third.code).toBe(1);
  });

  // Wave 308: both names, four exact identities, each asked under its own
  // repository.
  const idsOf = (repo: string, tag: string): string[] => [
    `https://github.com/${OWNER}/${repo}/.github/workflows/release-main.yml@refs/heads/main`,
    `https://github.com/${OWNER}/${repo}/.github/workflows/release.yml@refs/tags/${tag}`,
  ];
  const bothArgs = (home: string, tag = mainMeta.tag): string[] => ['--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'),
    '--blob', blobFile(home), '--tag', tag, '--owner', OWNER, '--repo', REPO_NAME, '--also-owner', OWNER, '--also-repo', ALSO_REPO];
  const argvOf = (home: string): Array<{ repo: string; id: string }> => readFileSync(join(home, 'gh-argv'), 'utf8').split('\n')
    .filter((l) => l !== '').map((l) => ({ repo: / --repo (\S+) /.exec(l)![1]!, id: / --cert-identity (\S+) /.exec(l)![1]! }));

  it('a release signed under the new name verifies: the identities are tried in order, each under its own --repo, and the line names the new one', () => {
    for (const [i, newId] of idsOf(ALSO_REPO, mainMeta.tag).entries()) {
      const home = mkTmp('ccrc-verify-gh-new-');
      const bin = plantGh(home, [newId]);
      writeVerified(home, [{ name: `ccrc-${mainMeta.tag}.tar.gz`, sha256: BLOB_SHA256 }]);
      const r = verify(bothArgs(home), { HOME: home }, bin);
      expect(r.code, r.stderr).toBe(0);
      expect(r.stdout.trim()).toBe(`verified ccrc-${mainMeta.tag}.tar.gz sha256:${BLOB_SHA256} as ${newId} (gh)`);
      const want = [...idsOf(REPO_NAME, mainMeta.tag).map((id) => ({ repo: `${OWNER}/${REPO_NAME}`, id })),
        ...idsOf(ALSO_REPO, mainMeta.tag).map((id) => ({ repo: `${OWNER}/${ALSO_REPO}`, id }))].slice(0, 3 + i);
      expect(argvOf(home)).toEqual(want);
    }
  });

  it('a release signed under the old name still verifies with both names given, asked under the old name first', () => {
    const home = mkTmp('ccrc-verify-gh-old-');
    const bin = plantGh(home, [idsOf(REPO_NAME, mainMeta.tag)[0]!]);
    writeVerified(home, [{ name: `ccrc-${mainMeta.tag}.tar.gz`, sha256: BLOB_SHA256 }]);
    const r = verify(bothArgs(home), { HOME: home }, bin);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain(`as ${idsOf(REPO_NAME, mainMeta.tag)[0]} (gh)`);
    expect(argvOf(home)).toEqual([{ repo: `${OWNER}/${REPO_NAME}`, id: idsOf(REPO_NAME, mainMeta.tag)[0] }]);
  });

  it('a third repository of the same owner, another workflow of either name, or another branch is refused; only the four exact identities are ever sent', () => {
    const home = mkTmp('ccrc-verify-gh-third-');
    const bin = plantGh(home, [
      ...idsOf('another-repo', mainMeta.tag),
      `https://github.com/${OWNER}/${ALSO_REPO}/.github/workflows/release-nightly.yml@refs/heads/main`,
      `https://github.com/${OWNER}/${REPO_NAME}/.github/workflows/deploy.yml@refs/heads/main`,
      `https://github.com/${OWNER}/${ALSO_REPO}/.github/workflows/release-main.yml@refs/heads/dev`,
      `https://github.com/${OWNER}/${REPO_NAME}/.github/workflows/release.yml@refs/tags/v9.9.9`,
    ]);
    writeVerified(home, [{ name: `ccrc-${mainMeta.tag}.tar.gz`, sha256: BLOB_SHA256 }]);
    const r = verify(bothArgs(home), { HOME: home }, bin);
    expect(r.code, r.stdout).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(new RegExp(`^verify-provenance: gh attestation verify refused for either release workflow of ${OWNER}/${REPO_NAME} or ${OWNER}/${ALSO_REPO} `));
    expect(argvOf(home).map((a) => a.id)).toEqual([...idsOf(REPO_NAME, mainMeta.tag), ...idsOf(ALSO_REPO, mainMeta.tag)]);
    expect(readFileSync(join(home, 'gh-argv'), 'utf8')).not.toMatch(/--cert-identity-regex/);
  });

  it('gh refusing both identities refuses; the subject NAME is still checked here (D-3123)', () => {
    const home = mkTmp('ccrc-verify-gh3-');
    const bin = plantGh(home, ids(mainMeta.tag), 1);
    const r = verify(['--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', blobFile(home), '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME], { HOME: home }, bin);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/gh attestation verify refused for either release workflow/);
    const home2 = mkTmp('ccrc-verify-gh4-');
    const bin2 = plantGh(home2, ids('v9.9.9'));
    // gh accepts (release-main's identity is tag-independent, so it's in
    // this allowlist too); what it returns as verified names the REAL v0.0.9
    // tag, not the v9.9.9 this call asks for — the subject-NAME check still
    // refuses it, now against gh's own returned statement (D-3133).
    writeVerified(home2, [{ name: `ccrc-${mainMeta.tag}.tar.gz`, sha256: BLOB_SHA256 }]);
    const wrongTag = verify(['--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', blobFile(home2), '--tag', 'v9.9.9', '--owner', OWNER, '--repo', REPO_NAME], { HOME: home2 }, bin2);
    expect(wrongTag.code).toBe(1);
    expect(wrongTag.stderr).toMatch(/not ccrc-v9\.9\.9\.tar\.gz/);
  });

  it('the gh arm reads the subject from what gh verified, not from the bundle file (D-3133)', () => {
    const home = mkTmp('ccrc-verify-gh5-');
    const bin = plantGh(home, ids(mainMeta.tag));
    // The bundle FILE on disk is the real v0.0.9 bundle (its own statement
    // names ccrc-<mainMeta.tag>.tar.gz); the stub's --format json fixture
    // claims gh verified a DIFFERENT subject. The arm must trust the latter.
    writeVerified(home, [{ name: 'ccrc-v0.0.8.tar.gz', sha256: BLOB_SHA256 }]);
    const r = verify(['--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', blobFile(home), '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME], { HOME: home }, bin);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(new RegExp(`the attestation's subject is ccrc-v0\\.0\\.8\\.tar\\.gz, not ccrc-${mainMeta.tag}\\.tar\\.gz`));
  });

  it('right name, another digest (D-3133)', () => {
    const home = mkTmp('ccrc-verify-gh6-');
    const bin = plantGh(home, ids(mainMeta.tag));
    writeVerified(home, [{ name: `ccrc-${mainMeta.tag}.tar.gz`, sha256: '1'.repeat(64) }]);
    const r = verify(['--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', blobFile(home), '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME], { HOME: home }, bin);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/but the blob's is [0-9a-f]{64} - not the bytes the workflow built/);
  });

  // The install bundles (effortless-install W4): one attestation statement
  // names the three platform bundles and install.sh, so `--subject` picks the
  // one name the blob must be. The gh stub prints the statement as gh
  // verified it, which is how a multi-subject statement reaches the verifier
  // without a real signed one.
  describe('--subject names which subject of a multi-subject statement the blob is', () => {
    const TAG = mainMeta.tag;
    const BUNDLES = ['darwin-arm64', 'linux-amd64', 'linux-arm64'].map((p) => `ccrc-${TAG}-${p}.tar.gz`);
    const multi = (home: string, blobAs: string): void => writeVerified(home, [
      ...BUNDLES.map((name, i) => ({ name, sha256: name === blobAs ? BLOB_SHA256 : String(i + 1).repeat(64) })),
      { name: 'install.sh', sha256: blobAs === 'install.sh' ? BLOB_SHA256 : '9'.repeat(64) },
    ]);
    const call = (home: string, bin: string, extra: string[]): Result =>
      verify(['--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', blobFile(home), '--tag', TAG, '--owner', OWNER, '--repo', REPO_NAME, ...extra], { HOME: home }, bin);

    it('a bundle name passes against the four-subject statement when its digest is the blob\'s', () => {
      const home = mkTmp('ccrc-verify-subj1-');
      const bin = plantGh(home, ids(TAG));
      multi(home, BUNDLES[1]!);
      const r = call(home, bin, ['--subject', BUNDLES[1]!]);
      expect(r.code, r.stderr).toBe(0);
      expect(r.stdout).toContain(`verified ${BUNDLES[1]} sha256:${BLOB_SHA256} as `);
    });

    it('install.sh passes the same way', () => {
      const home = mkTmp('ccrc-verify-subj2-');
      const bin = plantGh(home, ids(TAG));
      multi(home, 'install.sh');
      const r = call(home, bin, ['--subject', 'install.sh']);
      expect(r.code, r.stderr).toBe(0);
      expect(r.stdout).toContain(`verified install.sh sha256:${BLOB_SHA256} as `);
    });

    // install.sh's name carries no tag, so the statement that names it must bind it: an older release's genuine
    // install.sh and its attestation, offered under a newer tag, would otherwise pass (a rollback).
    it('install.sh refuses in a statement that names no bundle of this tag (install.sh carries no tag of its own)', () => {
      const home = mkTmp('ccrc-verify-subj6-');
      const bin = plantGh(home, ids(TAG));
      writeVerified(home, [{ name: 'install.sh', sha256: BLOB_SHA256 }]);
      const r = call(home, bin, ['--subject', 'install.sh']);
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(new RegExp(`names install\\.sh but no bundle of ${TAG.replace(/\./g, '\\.')}`));
    });

    it('install.sh refuses in a statement whose bundles belong to another tag (an older release offered under this tag)', () => {
      const home = mkTmp('ccrc-verify-subj7-');
      const bin = plantGh(home, ids(TAG));
      writeVerified(home, [
        ...BUNDLES.map((name, i) => ({ name, sha256: String(i + 1).repeat(64) })),
        { name: 'ccrc-v0.0.1-linux-amd64.tar.gz', sha256: '8'.repeat(64) },
        { name: 'install.sh', sha256: BLOB_SHA256 },
      ]);
      const r = call(home, bin, ['--subject', 'install.sh']);
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('ccrc-v0.0.1-linux-amd64.tar.gz');
    });

    it('the digest is bound to the named subject, not to any subject in the statement', () => {
      const home = mkTmp('ccrc-verify-subj3-');
      const bin = plantGh(home, ids(TAG));
      multi(home, BUNDLES[0]!); // the blob's digest belongs to the darwin bundle
      const r = call(home, bin, ['--subject', BUNDLES[2]!]);
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(/but the blob's is [0-9a-f]{64} - not the bytes the workflow built/);
    });

    it.each([
      ['a bundle name under another tag', 'ccrc-v9.9.9-linux-amd64.tar.gz'],
      ['an unknown platform suffix', `ccrc-${TAG}-linux-riscv64.tar.gz`],
      ['a bundle\'s attestation file name', `ccrc-${TAG}-linux-amd64.tar.gz.sigstore.json`],
      ['a path', '../install.sh'],
      ['another file', 'SHA256SUMS'],
      ['an empty name', ''],
    ])('%s is a usage refusal — nothing is verified', (_n, subject) => {
      const home = mkTmp('ccrc-verify-subj4-');
      const bin = plantGh(home, ids(TAG));
      multi(home, BUNDLES[1]!);
      const r = call(home, bin, ['--subject', subject]);
      expect(r.code).toBe(2);
      expect(existsSync(join(home, 'gh-argv')), 'gh was never asked').toBe(false);
    });

    it('--subject needs a value', () => {
      expect(verify([...mainArgs(), '--subject']).code).toBe(2);
    });

    it('without --subject the subject is still ccrc-<tag>.tar.gz: a statement naming only the bundles refuses', () => {
      const home = mkTmp('ccrc-verify-subj5-');
      const bin = plantGh(home, ids(TAG));
      multi(home, BUNDLES[1]!);
      const r = call(home, bin, []);
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(new RegExp(`not ccrc-${TAG.replace(/\./g, '\\.')}\\.tar\\.gz`));
    });

    it('the platform-free tarball is still an accepted --subject, and the sigstore backend takes the flag too', () => {
      const r = verify([...mainArgs(), '--subject', `ccrc-${TAG}.tar.gz`]);
      expect(r.code, r.stderr).toBe(0);
      const other = verify([...mainArgs(), '--subject', BUNDLES[0]!]);
      expect(other.code).toBe(1);
      expect(other.stderr).toContain(`not ${BUNDLES[0]}`);
    });
  });

  it('unparseable --format json output is refused (D-3133)', () => {
    const home = mkTmp('ccrc-verify-gh7-');
    const bin = join(home, 'bin'); mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'gh'), [
      '#!/bin/sh',
      'printf \'%s\\n\' "$*" >> "$HOME/gh-argv"',
      'echo "not json"',
      'exit 0',
    ].join('\n') + '\n', { mode: 0o755 });
    const r = verify(['--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', blobFile(home), '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME], { HOME: home }, bin);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/--format json/);
  });

  it('the gh backend needs the file: --blob-sha256 is a usage error there', () => {
    const r = verify(['--backend', 'gh', ...mainArgs()]);
    expect(r.code).toBe(2);
  });

  it('gh absent from PATH refuses with the run-failure message', () => {
    const home = mkTmp('ccrc-verify-nogh-');
    const emptyBin = join(home, 'bin'); mkdirSync(emptyBin, { recursive: true }); // deliberately no gh here
    // Bypass the `verify()` helper's PATH-prepend (it keeps the real PATH
    // around it, which would still find the box's real gh): give the CHILD
    // process a PATH with nothing in it, and launch node by its absolute
    // path so the launch itself doesn't need PATH to find node.
    const r = spawnSync(process.execPath, [VERIFIER, '--backend', 'gh', '--bundle', join(FIX, 'release-main.sigstore.json'), '--blob', blobFile(home), '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME], {
      env: { ...process.env, HOME: home, PATH: emptyBin },
      encoding: 'utf8',
    });
    expect(r.status).toBe(1);
    expect(r.stderr ?? '').toMatch(/gh could not be run/);
  });
});

describe('verify-provenance.mjs: usage', () => {
  it('missing arguments, a malformed tag, a malformed digest, both blob forms, an unknown backend — all exit 2 with usage on stderr', () => {
    expect(verify([]).code).toBe(2);
    expect(verify(mainArgs({ tag: '0.0.9' })).code).toBe(2);
    expect(verify(mainArgs({ digest: 'abc' })).code).toBe(2);
    expect(verify([...mainArgs(), '--blob', VERIFIER]).code).toBe(2);
    expect(verify([...mainArgs(), '--backend', 'cosign']).code).toBe(2);
    const help = verify(['-h']);
    expect(help.code).toBe(0);
    expect(help.stderr).toMatch(/^usage: node verify-provenance\.mjs/);
  });
});

describe('verify-provenance.mjs: a dependency-load failure is not a bundle verdict (D-3144)', () => {
  it('an unresolvable sigstore dependency path exits 3 with one stderr line that does not say FAILED', () => {
    // The verifier resolves its deps via createRequire against a
    // package.json beside its own HERE/../server — reproduce that shape in
    // a scratch tree whose "server" has a package.json but no
    // node_modules, so `req('@sigstore/verify')` cannot resolve, exactly
    // the "partial npm ci under server/node_modules" case D-3144 is about.
    // Argument validation happens before the load, and the load happens
    // before the bundle is ever opened, so a placeholder --bundle path
    // that does not exist is fine here.
    const scratch = mkTmp('ccrc-verify-nodeps-');
    const deployDir = join(scratch, 'deploy');
    mkdirSync(deployDir, { recursive: true });
    mkdirSync(join(scratch, 'server'), { recursive: true });
    writeFileSync(join(scratch, 'server', 'package.json'), '{"name":"scratch-server"}\n');
    const verifierCopy = join(deployDir, 'verify-provenance.mjs');
    copyFileSync(VERIFIER, verifierCopy);
    const r = spawnSync(process.execPath, [verifierCopy, '--bundle', join(scratch, 'no-such-bundle.json'),
      '--blob-sha256', mainMeta.sha256, '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME],
    { encoding: 'utf8' });
    expect(r.status).toBe(3);
    const lines = (r.stderr ?? '').split('\n').filter((l) => l !== '');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^verify-provenance: could not load the sigstore verifier's dependencies/);
    expect(lines[0]).not.toMatch(/FAILED/);
    expect(r.stdout ?? '').toBe('');
  });

  // D-8389 (R48's second gap): the dependency-load sentence goes through refuse's own filter, so a dependency whose
  // load error carries terminal control, a newline or a multibyte character prints one line of printable ASCII,
  // each byte outside it written `?`, and the sentence's own dash is ASCII (D-6843's spelling).
  it('a dependency whose load error carries terminal control prints one line of printable ASCII, exit 3 (D-8389)', () => {
    const scratch = mkTmp('ccrc-verify-depfilter-');
    mkdirSync(join(scratch, 'deploy'), { recursive: true });
    const dep = join(scratch, 'server', 'node_modules', '@sigstore', 'verify');
    mkdirSync(dep, { recursive: true });
    writeFileSync(join(scratch, 'server', 'package.json'), '{"name":"scratch-server"}\n');
    writeFileSync(join(dep, 'package.json'), '{"name":"@sigstore/verify","main":"index.js"}\n');
    writeFileSync(join(dep, 'index.js'),
      'throw new Error("load \\u001b]52;c;aGVsbG8=\\u0007 broke\\nsecond line \\u00e9 \\u009b2J");\n');
    const verifierCopy = join(scratch, 'deploy', 'verify-provenance.mjs');
    copyFileSync(VERIFIER, verifierCopy);
    const r = spawnSync(process.execPath, [verifierCopy, '--bundle', join(scratch, 'no-such-bundle.json'),
      '--blob-sha256', mainMeta.sha256, '--tag', mainMeta.tag, '--owner', OWNER, '--repo', REPO_NAME],
    { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(3);
    const lines = (r.stderr ?? '').split('\n').filter((l) => l !== '');
    expect(lines).toHaveLength(1);
    expect(lines[0], 'a byte outside printable ASCII reached stderr').toMatch(/^[\x20-\x7e]+$/);
    expect(lines[0]).toContain('(load ?]52;c;aGVsbG8=? broke; second line ?? ??2J)');
    expect(lines[0]).toMatch(/^verify-provenance: could not load the sigstore verifier's dependencies \(.*\) - a local dependency problem, not a verdict on the bundle$/);
    expect(r.stdout ?? '').toBe('');
  });
});

describe('verify-provenance.mjs: malformed or missing inputs refuse with one line, never a stack trace (D-3134)', () => {
  it('a missing --bundle path refuses with one stderr line, no stack frame', () => {
    const r = verify(mainArgs({ bundle: join(FIX, 'does-not-exist.sigstore.json') }));
    expect(r.code).toBe(1);
    expect(r.stderr.split('\n').filter((l) => l !== '')).toHaveLength(1);
    expect(r.stderr).toMatch(/^verify-provenance: /);
    expect(r.stderr).not.toMatch(/^\s+at /m); // a real V8 stack frame, not an in-message 'at'
  });

  it('a truncated JSONL bundle refuses with one stderr line, no stack frame', () => {
    const home = mkTmp('ccrc-verify-truncated-');
    const real = readFileSync(join(FIX, 'third-workflow.sigstore.jsonl'), 'utf8');
    const truncated = join(home, 'truncated.jsonl');
    writeFileSync(truncated, real.slice(0, 100));
    const r = verify(mainArgs({ bundle: truncated }));
    expect(r.code).toBe(1);
    expect(r.stderr.split('\n').filter((l) => l !== '')).toHaveLength(1);
    expect(r.stderr).toMatch(/^verify-provenance: /);
    expect(r.stderr).not.toMatch(/^\s+at /m); // a real V8 stack frame, not an in-message 'at'
  });

  it('--trusted-root pointed at a nonexistent path refuses with one stderr line, no stack frame', () => {
    const r = verify([...mainArgs(), '--trusted-root', '/nonexistent/path/to/root.jsonl']);
    expect(r.code).toBe(1);
    expect(r.stderr.split('\n').filter((l) => l !== '')).toHaveLength(1);
    expect(r.stderr).toMatch(/^verify-provenance: /);
    expect(r.stderr).not.toMatch(/^\s+at /m); // a real V8 stack frame, not an in-message 'at'
  });

  // D-3145 is a REMOVAL, so no fixture's outcome changes and no behavioural
  // case can red on it — `tsaThreshold: 0` propagated to the library's
  // `timestampThreshold` and made `verifyCertificate` run its chain check
  // ZERO times, which the bundles we ship as fixtures never depended on.
  // A literal-absence pin is the honest instrument for "removed, and not
  // re-introduced in some other falsy spelling": it reds on `tsaThreshold: 0`
  // coming back, and on `: false`, `: -1` or `: undefined` equally, none of
  // which any behavioural assertion here would notice.
  // Scoped to the CONSTRUCTOR CALL, never the whole file: D-3145's own
  // comment above that call names `tsaThreshold: 0` to say what used to sit
  // there and why it was removed, so a file-wide absence scan reds on the
  // CORRECT tree — measured, it did. A false red is worse than an unpinned
  // claim, and it would have taught the next reader to delete the comment.
  it('the Verifier is constructed with no tsaThreshold at all — a removal, not a re-weakening (D-3145)', () => {
    const src = readFileSync(VERIFIER, 'utf8');
    // Line-scoped, not paren-balanced: the first argument is itself a call
    // (`toTrustMaterial(root)`), so a `\([^)]*\)` match stops inside it and
    // never reaches the option object — measured, it did, and the
    // non-vacuity assertions below caught that rather than passing blind.
    const call = src.split('\n').filter((l) => l.includes('new Verifier('));
    expect(call, 'exactly one Verifier construction').toHaveLength(1);
    expect(call[0]).not.toMatch(/tsaThreshold/);
    // Non-vacuity: the two thresholds that ARE load-bearing are passed at
    // this same call, so this measures the option list rather than matching
    // an empty or unrelated string.
    expect(call[0]).toMatch(/ctlogThreshold:\s*1/);
    expect(call[0]).toMatch(/tlogThreshold:\s*1/);
  });
});
