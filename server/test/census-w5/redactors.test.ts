// W5's redactor census, held two ways (D-7071; ARCH-67, Task C5d; plan 2026-10-27-consolidation-w5-ccd-helpers.md): a
// FIXTURE tree, so each query counts what it claims and passes over what it must not (a heredoc's body, a generated
// byte-equal copy), and the REAL tree. Two REAL rows REPORT, as `accountMarkers.test.ts` (C5a) does
// (`reportRow.ts#expectReportRow`), because their tasks move them: `pythonRedactorTables()` 1 at base (C5h takes it to 0)
// and `logLineRedactors()` 2 (C5i takes it to 1). Each prints its sites and holds only that every name is a base site or
// the plan's target, each once, and that the query still finds one where the target keeps a site; the exact
// may-only-shrink pin lands in that task's ratchet commit. Doctor's release base uses `_upd_url_origin` (D-7918), so
// `inlineUserinfoStrips()` pins only the Kit marketplace field projection described beside its row below.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inlineUserinfoStrips, logLineRedactors, pythonRedactorTables, type RedactorSite } from './redactors.js';
import { expectReportRow } from './reportRow.js';
import { AUTHDEAD_REGION_BEGIN, AUTHDEAD_REGION_END } from '../../../shared/hook-helpers.mjs';

const SH = '#!/usr/bin/env bash\n';
const show = (name: string, sites: readonly RedactorSite[]): void => {
  console.log(`census ${name}: ${sites.length}\n${sites.map((s) => `  ${s.name}  (${s.file}:${s.line}  ${s.text.trim()})`).join('\n')}`);
};

let roots: string[] = [];
afterEach(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); roots = []; });
const tree = (files: Record<string, string>): string => {
  const t = mkdtempSync(path.join(tmpdir(), 'w5-redact-'));
  roots.push(t);
  for (const [rel, body] of Object.entries(files)) {
    const p = path.join(t, rel);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, body, { mode: 0o755 });
  }
  return t;
};

/** A line redactor, in the two shapes the base has: a userinfo strip, and a `$HOME` -> `~` rewrite. */
const FX_REDACT = [
  'fx_redact() {',
  '  local s="${1:-}"',
  '  local sre=\':(/+)[^/@?#[:space:]]+@\'; while [[ "$s" =~ $sre ]]; do s="${s/"${BASH_REMATCH[0]}"/":${BASH_REMATCH[1]}"}"; done',
  '  printf \'%s\' "$s"',
  '}',
].join('\n');
const FX_HOME = [
  'fx_home() {',
  '  local s="$1" home="${HOME:-}"',
  '  [ -n "$home" ] && s="${s//"$home"/\\~}" && s="${s//"\\~"/~}"',
  '  printf \'%s\\n\' "$s"',
  '}',
].join('\n');
const region = (body: string): string =>
  `# ── BEGIN GENERATED REDACTOR (fixture) ──\n# ccrc:generated 1 sha256=${'0'.repeat(64)}\n${body}\n# ── END GENERATED REDACTOR ──\n`;

describe('logLineRedactors: bash functions that redact a line (D-7071)', () => {
  it('FIXTURE: a userinfo strip and a home rewrite are redactors; a function that only names $HOME, or strips without printing its line, is not', () => {
    const t = tree({
      'ccd/ccd': `${SH}${FX_REDACT}\n${FX_HOME}\nnames_home() { local d="$1"; echo "$HOME/$d"; }\n`,
      'ccd/sibling': `${SH}strip_only() { local v="$1"; [[ ! "$v" =~ ^([^/@[:space:]]*@)+ ]] || v="x"; KNOB="$v"; }\n`,
    });
    expect(logLineRedactors(t).map((s) => s.name)).toEqual(['ccd/ccd#fx_redact', 'ccd/ccd#fx_home']);
  });

  it('FIXTURE: a generated region\'s byte-equal copy of a ccd/ccd function counts zero; one byte changed counts as its own', () => {
    const copy = tree({ 'ccd/ccd': `${SH}${FX_REDACT}\n`, 'ccd/sibling': `${SH}${region(FX_REDACT)}main() { fx_redact "$1"; }\n` });
    expect(logLineRedactors(copy).map((s) => s.name)).toEqual(['ccd/ccd#fx_redact']);
    const edited = tree({ 'ccd/ccd': `${SH}${FX_REDACT}\n`, 'ccd/sibling': `${SH}${region(FX_REDACT.replace('${1:-}', '${1-}'))}` });
    expect(logLineRedactors(edited).map((s) => s.name)).toEqual(['ccd/ccd#fx_redact', 'ccd/sibling#fx_redact']);
  });

  // C5i: a generated body is compared with the file its region row is given (`REGIONS[].file`). The auth-dead row is
  // given `ccd/ccd`, so a copy under its real BEGIN line is still compared with ccd/ccd's function.
  it('FIXTURE: a copy under a region row given ccd/ccd counts zero when ccd/ccd holds the function, and one when it does not', () => {
    const real = (body: string): string =>
      `${AUTHDEAD_REGION_BEGIN}\n# ccrc:generated 1 sha256=${'0'.repeat(64)}\n${body}\n${AUTHDEAD_REGION_END}\n`;
    const held = tree({ 'ccd/ccd': `${SH}${FX_REDACT}\n`, 'ccd/sibling': `${SH}${real(FX_REDACT)}` });
    expect(logLineRedactors(held).map((s) => s.name)).toEqual(['ccd/ccd#fx_redact']);
    const absent = tree({ 'ccd/ccd': `${SH}names_home() { local d="$1"; echo "$HOME/$d"; }\n`, 'ccd/sibling': `${SH}${real(FX_REDACT)}` });
    expect(logLineRedactors(absent).map((s) => s.name)).toEqual(['ccd/sibling#fx_redact']);
  });

  // C5i: the log-line row is given ccd/ccrc, so a copy under its BEGIN line is compared with ccd/ccrc's function, not
  // ccd/ccd's. The BEGIN line is spelled here: the row's own constant is imported only once the row exists.
  it('FIXTURE: a copy under the log-line region is compared with ccd/ccrc: byte-equal counts zero, one byte changed counts', () => {
    const ll = (body: string): string =>
      `# ── BEGIN GENERATED LOG-LINE REDACTOR (shared/hook-helpers.mjs; edit it in ccd/ccrc, then regenerate) ──\n# ccrc:generated 1 sha256=${'0'.repeat(64)}\n${body}\n# ── END GENERATED LOG-LINE REDACTOR ──\n`;
    const ccdNo = `${SH}names_home() { local d="$1"; echo "$HOME/$d"; }\n`;
    const copy = tree({ 'ccd/ccd': ccdNo, 'ccd/ccrc': `${SH}${FX_REDACT}\n`, 'ccd/sibling': `${SH}${ll(FX_REDACT)}` });
    expect(logLineRedactors(copy).map((s) => s.name)).toEqual(['ccd/ccrc#fx_redact']);
    const edited = tree({ 'ccd/ccd': ccdNo, 'ccd/ccrc': `${SH}${FX_REDACT}\n`, 'ccd/sibling': `${SH}${ll(FX_REDACT.replace('${1:-}', '${1-}'))}` });
    expect(logLineRedactors(edited).map((s) => s.name)).toEqual(['ccd/ccrc#fx_redact', 'ccd/sibling#fx_redact']);
  });

  it('REAL: reported by name (2 at base, `ccd/ccrc#_upd_redact` and `ccd/ccd-update-sync#redact`; C5i takes it to 1)', () => {
    const sites = logLineRedactors();
    show('logLineRedactors', sites);
    expectReportRow('logLineRedactors', sites.map((s) => s.name), ['ccd/ccd-update-sync#redact', 'ccd/ccrc#_upd_redact'], ['ccd/ccrc#_upd_redact'], 1);
  });
});

describe('inlineUserinfoStrips: userinfo strips outside a counted function, in bash code only (D-7071)', () => {
  const PY_HEREDOC = [
    '_fx_py() {',
    "  python3 /dev/fd/3 \"$@\" 3<<'FX_PY'",
    "RULES=((r'(://)[^/@\\t\\n\\v\\f\\r ]+@','***@'),)",
    'FX_PY',
    '}',
  ].join('\n');
  const BASH_STRIP = 'knob_show() {\n  local v="$1"\n  [[ ! "$v" =~ ^([^/@[:space:]]*@)+ ]] || v="${v#"${BASH_REMATCH[0]}"}"; KNOB="$v"\n}';

  it('FIXTURE: a heredoc whose body holds the shape reports nothing; the same shape on a bash line outside a counted function reports one', () => {
    expect(inlineUserinfoStrips(tree({ 'ccd/ccd': `${SH}${PY_HEREDOC}\n` }))).toEqual([]);
    expect(inlineUserinfoStrips(tree({ 'ccd/ccd': `${SH}${PY_HEREDOC}\n`, 'ccd/checks': `${SH}${BASH_STRIP}\n` })).map((s) => s.name))
      .toEqual(['ccd/checks#knob_show']);
  });

  it('FIXTURE: a line redactor\'s own strip is not inline; a generated byte-equal copy is a counted function too, and one byte changed reports one', () => {
    expect(inlineUserinfoStrips(tree({ 'ccd/ccd': `${SH}${FX_REDACT}\n` }))).toEqual([]);
    const copy = tree({ 'ccd/ccd': `${SH}${FX_REDACT}\n`, 'ccd/sibling': `${SH}${region(FX_REDACT)}` });
    expect(inlineUserinfoStrips(copy)).toEqual([]);
    const edited = tree({ 'ccd/ccd': `${SH}${FX_REDACT}\n`, 'ccd/sibling': `${SH}${region(FX_REDACT.replace('${1:-}', '${1-}'))}` });
    expect(inlineUserinfoStrips(edited).map((s) => s.name)).toEqual(['ccd/sibling#fx_redact']);
  });

  it('FIXTURE: an anchored greedy jq userinfo strip is inline; an unanchored non-userinfo substitution is not', () => {
    const t = tree({ 'ccd/ccd': `${SH}strip_remote() {\n  jq 'sub("^[^/]*@"; "")'\n}\nstrip_scp() {\n  jq 'sub("^[^/]*@(?=[^/:@]+:)"; "")'\n}\nstrip_label() {\n  jq 'sub("[^/]*#"; "")'\n}\n` });
    expect(inlineUserinfoStrips(t).map((s) => s.name)).toEqual(['ccd/ccd#strip_remote', 'ccd/ccd#strip_scp']);
  });

  // Kit W1 A6: ONE recorded site, `ccd/ccd#_kit_marketplaces`, legitimately different (a security boundary: the census line
  // leaves ccd over the agent link, so a marketplace location loses its userinfo, query and fragment where it is read, and the
  // kit store needs repository paths and SCP sources, which `_upd_url_origin` cannot supply). See Task A6 in
  // docs/superpowers/plans/2026-11-29-kit-w1-store.md. Doctor's release base stays at no inline strip (D-7918).
  it('REAL: 1, may only shrink: doctor\'s release base shows its origin through _upd_url_origin (D-7918); the one site left is the kit census\'s marketplace location (Kit W1 A6)', () => {
    const sites = inlineUserinfoStrips();
    show('inlineUserinfoStrips', sites);
    expect(sites.map((s) => s.name)).toEqual(['ccd/ccd#_kit_marketplaces']);
  });
});

describe('pythonRedactorTables: python (pattern, suffix) tables fed to re.compile (D-7071)', () => {
  it('FIXTURE: a table in a bash heredoc and one in a .py file count, named by function or file; a table nothing compiles does not', () => {
    const t = tree({
      'ccd/ccd': `${SH}_fx_py() {\n  python3 /dev/fd/3 3<<'FX'\nRULES=((r'a','b'),(r'c','d'))\nCOMPILED = tuple((re.compile(p), s) for p, s in RULES)\nFX\n}\n`,
      'ccd/tool.py': "TABLE = [(r'x', 'y')]\nPATTERNS = [re.compile(p) for p, _ in TABLE]\nUNUSED = [('a', 'b')]\n",
    });
    expect(pythonRedactorTables(t).map((s) => s.name)).toEqual(['ccd/ccd#_fx_py:RULES', 'ccd/tool.py:TABLE']);
  });

  // #3666: the scan reads each file once, by the file a body's lines are in (a library body's own file, never `ccd/ccd`).
  it('FIXTURE: a later body\'s table counts, and a table only another file compiles does not, a library file\'s included (#3666)', () => {
    const t = tree({
      'ccd/aaa': `${SH}_fx_a() {\n  python3 /dev/fd/3 3<<'FX'\nONLY_THERE=((r'a','b'),)\nFX\n}\n`,
      'ccd/ccd': `${SH}_fx_b() {\n  echo b\n}\n_fx_c() {\n  python3 /dev/fd/3 3<<'FX'\nLATE=((r'c','d'),)\nPATS = [re.compile(p) for p, _ in LATE]\nX = [re.compile(p) for p, _ in ONLY_THERE]\nY = [re.compile(p) for p, _ in IN_LIB]\nFX\n}\n`,
      'ccd/lib/pool-set.sh': `_fx_lib() {\n  python3 /dev/fd/3 3<<'FX'\nLIBT=((r'e','f'),)\nQ = [re.compile(p) for p, _ in LIBT]\nIN_LIB=((r'g','h'),)\nFX\n}\n`,
    });
    expect(pythonRedactorTables(t).map((s) => s.name)).toEqual(['ccd/ccd#_fx_c:LATE', 'ccd/ccd#_fx_lib:LIBT']);
  });

  it('REAL: reported by name (1 at base, `ccd/ccd#_docs_py:REDACT_RULES`; C5h takes it to 0)', () => {
    const sites = pythonRedactorTables();
    show('pythonRedactorTables', sites);
    expectReportRow('pythonRedactorTables', sites.map((s) => s.name), ['ccd/ccd#_docs_py:REDACT_RULES'], [], 0);
  });
});
