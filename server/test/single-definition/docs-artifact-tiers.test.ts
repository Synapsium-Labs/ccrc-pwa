// Single-definition scanners, area: the artifact tier against the walls tier (see ./helpers.ts for the doctrine and
// the shared walkers). Native Docs HTML artifacts, spec 2026-11-19 section 6.3, plan MX5.36.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { BASH, ccrcRoot, codeLines, rel, sources } from './helpers.js';

describe('single-definition: no shared policy between tiers', () => {
  const MOCKUP_IDENT = /\bMOCKUP_[A-Z0-9_]+/;
  /** A module specifier in any import form (`from '…'`, a bare `import '…'`, a dynamic `import('…')`) ending in
   *  `shared/artifacts`, with or without `.js`. */
  const ARTIFACTS_SPEC = /(?:\bfrom|\bimport)\s*\(?\s*['"][^'"]*shared\/artifacts(?:\.js)?['"]/;
  /** The same, for any module under the walls tier's `docs/mockup/` folder. */
  const MOCKUP_SPEC = /(?:\bfrom|\bimport)\s*\(?\s*['"][^'"]*docs\/mockup\/[^'"]*['"]/;

  it('CONTROL: the matchers fire on planted text', () => {
    expect(MOCKUP_IDENT.test("import { MOCKUP_CSP } from '../x';")).toBe(true);
    expect(MOCKUP_IDENT.test('const a = MOCKUP_SANDBOX_STATIC;')).toBe(true);
    expect(MOCKUP_IDENT.test('const a = ARTIFACT_CSP;')).toBe(false);
    expect(ARTIFACTS_SPEC.test("import { X } from '../../../../shared/artifacts';")).toBe(true);
    expect(ARTIFACTS_SPEC.test("export { X } from '../../../../shared/artifacts.js';")).toBe(true);
    expect(ARTIFACTS_SPEC.test("import '../../../../shared/artifacts.js';")).toBe(true);
    expect(ARTIFACTS_SPEC.test("const m = await import('../../../../shared/artifacts.js');")).toBe(true);
    expect(ARTIFACTS_SPEC.test("import { X } from '../../../../shared/docs';")).toBe(false);
    expect(MOCKUP_SPEC.test("import { mockupCsp } from '../../../pwa/src/docs/mockup/policy';")).toBe(true);
    expect(MOCKUP_SPEC.test("import { isMockupOrigin } from '../docs/mockup/origins.js';")).toBe(true);
    expect(MOCKUP_SPEC.test("import { isExactHttpsOrigin } from '../../../shared/httpsOrigin.js';")).toBe(false);
  });

  const artifactTier = (): string[] => {
    const dir = path.join(ccrcRoot, 'server', 'src', 'artifacts');
    return [...(existsSync(dir) ? sources(dir) : []), path.join(ccrcRoot, 'shared', 'artifacts.ts')];
  };

  it('the scanned artifact tier names its members, so the scans below never pass on an empty list', () => {
    const members = artifactTier().map(rel);
    expect(members).toContain('server/src/artifacts/policy.ts');
    expect(members).toContain('server/src/artifacts/routes.ts');
  });

  it('no artifact-tier file names a MOCKUP_ identifier', () => {
    const holders = artifactTier().filter((f) => MOCKUP_IDENT.test(readFileSync(f, 'utf8'))).map(rel);
    expect(holders).toEqual([]);
  });

  it('no artifact-tier file imports a module of the walls tier (docs/mockup/)', () => {
    const holders = artifactTier().filter((f) => MOCKUP_SPEC.test(readFileSync(f, 'utf8'))).map(rel);
    expect(holders).toEqual([]);
  });

  /** The walls tier: every module under `docs/mockup/`, and the two views that apply its policy (`MockupFrame.tsx` puts the
   *  sandbox on the frame, `MockupView.tsx` draws the viewer and imports the budgets). Widened in X5 A5 from the folder alone
   *  (review 3947's A8), so the views that carry the walls' policy are held to the same rule as the policy's own module. */
  const wallsTier = (): string[] => [
    ...sources(path.join(ccrcRoot, 'pwa', 'src', 'docs', 'mockup')),
    path.join(ccrcRoot, 'pwa', 'src', 'docs', 'MockupFrame.tsx'),
    path.join(ccrcRoot, 'pwa', 'src', 'docs', 'MockupView.tsx'),
  ];

  it('no module of the walls tier imports shared/artifacts', () => {
    const files = wallsTier();
    // The folder walk must find the policy module; the two views are named by hand, and a missing one throws at the read below.
    expect(files.map(rel)).toContain('pwa/src/docs/mockup/policy.ts');
    const holders = files.filter((f) => ARTIFACTS_SPEC.test(readFileSync(f, 'utf8'))).map(rel);
    expect(holders).toEqual([]);
  });
});

// Wave 128, point 5: the unit-environment reader (`_box_unit_env`, `ccd/ccrc`) refuses an undecidable ccrc.env only when its
// source is not the exposure file, and with CCRC_EXPOSURE_FILE empty that comparison can hold for no file at all, so the
// refusal is skipped and the key reads as unset. A box script sets the key aside only by naming the file with `/.` after
// it, a path that is no regular file, so the readers take the exposure file as absent while every print still names it.
describe('single-definition: no box script empties CCRC_EXPOSURE_FILE', () => {
  /** The forms this measures: an assignment (bare, a command's prefix, after export, local, declare, readonly or env), with the
   *  word that follows `=` up to a blank or a control operator; an `unset` of the key, or an `env -u` of it; a bare `local`,
   *  `declare` or `typeset` of it, which empties it for the function. Not measured (review 5703 F6, a known limit): a bare
   *  `local` or `declare` after another assignment (`local LC_ALL=C CCRC_EXPOSURE_FILE`), `printf -v`, `read`, `mapfile`,
   *  `readarray`, and an assignment built at run time (`eval`, an indirect name). */
  const ASSIGN = /(?<![A-Za-z0-9_$])CCRC_EXPOSURE_FILE\+?=([^\s;&|)]*)/g;
  const UNSET = /(?:\bunset\b[^;&|#]*|\benv\b[^;&|#]*\s-u\s*)(?<![A-Za-z0-9_$])CCRC_EXPOSURE_FILE\b/;
  const BARE = /\b(?:local|declare|typeset)\b[^;&|#=]*(?<![A-Za-z0-9_$])CCRC_EXPOSURE_FILE\b(?!\+?=)/;
  const DEFINITION = '"$HOME/.ccrc/exposure.env"';
  /** The set-aside spelling, of the two names the tree sets the key aside from (a knob reader's `$f`, the key itself). */
  const SET_ASIDE = /^"\$(?:f|\{f\}|CCRC_EXPOSURE_FILE|\{CCRC_EXPOSURE_FILE\})\/\."$/;

  /** Each refused assignment in one file's code lines, as `file: line`. The definition is allowed in `ccd/ccrc` alone. */
  const refused = (file: string, lines: readonly string[]): string[] => lines.flatMap((l) => {
    const bad = [...l.matchAll(ASSIGN)].some(([, v]) => !SET_ASIDE.test(v ?? '') && !(file === 'ccd/ccrc' && v === DEFINITION));
    return bad || UNSET.test(l) || BARE.test(l) ? [`${file}: ${l.trim()}`] : [];
  });
  const assignments = (lines: readonly string[]): number => lines.reduce((n, l) => n + [...l.matchAll(ASSIGN)].length, 0);

  it('CONTROL: an emptying or other assignment is refused, the set-aside spelling and the definition are not', () => {
    for (const l of ['CCRC_EXPOSURE_FILE= _box_unit_env CCRC_PORT', 'CCRC_EXPOSURE_FILE=""', "local CCRC_EXPOSURE_FILE=''",
      'export CCRC_EXPOSURE_FILE=', 'env CCRC_EXPOSURE_FILE= ccd x', 'CCRC_EXPOSURE_FILE="$f"', 'CCRC_EXPOSURE_FILE=/dev/null',
      'unset CCRC_EXPOSURE_FILE', 'unset -v A CCRC_EXPOSURE_FILE', 'X=1 CCRC_EXPOSURE_FILE+=x f', 'env -u CCRC_EXPOSURE_FILE ccd x',
      'local CCRC_EXPOSURE_FILE', 'declare -x CCRC_EXPOSURE_FILE', 'CCRC_EXPOSURE_FILE="$unset_name/." g',
      'CCRC_EXPOSURE_FILE=; g', 'CCRC_EXPOSURE_FILE=&& g', 'CCRC_EXPOSURE_FILE="$f/.x"; g']) {
      expect(refused('ccd/ccrc', [l]), l).toHaveLength(1);
    }
    for (const l of ['CCRC_EXPOSURE_FILE="$f/." _box_unit_env "$key"', 'CCRC_EXPOSURE_FILE="$CCRC_EXPOSURE_FILE/." _exp_art_cport',
      'CCRC_EXPOSURE_FILE="${f}/." g', 'echo "$CCRC_EXPOSURE_FILE"', '[ -e "$CCRC_EXPOSURE_FILE" ]', `CCRC_EXPOSURE_FILE=${DEFINITION}`,
      'local f="$CCRC_EXPOSURE_FILE"', 'env -u OTHER CCRC_EXPOSURE_FILE="$f/." g',
      // A set-aside ended by a control operator, not a blank (review 5703 F6: it was refused).
      'CCRC_EXPOSURE_FILE="$f/."; g', 'CCRC_EXPOSURE_FILE="$f/."&& g', '( CCRC_EXPOSURE_FILE="$f/.")']) {
      expect(refused('ccd/ccrc', [l]), l).toEqual([]);
    }
    expect(refused('ccd/lib/ccrc-settings.sh', [`CCRC_EXPOSURE_FILE=${DEFINITION}`])).toHaveLength(1);
  });

  it('every assignment in the box scripts is the definition or the set-aside spelling', () => {
    const files = BASH.map((f) => ({ name: rel(f), lines: codeLines(f) }));
    // Liveness: the scan reads the definition and the set-aside uses it knows of, so it never passes on an empty corpus.
    const holders = files.filter(({ lines }) => assignments(lines) > 0).map(({ name }) => name).sort();
    expect(holders).toEqual(expect.arrayContaining(['ccd/ccrc', 'ccd/lib/ccrc-settings.sh']));
    expect(files.reduce((n, { lines }) => n + assignments(lines), 0)).toBeGreaterThanOrEqual(3);
    expect(files.flatMap(({ name, lines }) => refused(name, lines))).toEqual([]);
  });
});
