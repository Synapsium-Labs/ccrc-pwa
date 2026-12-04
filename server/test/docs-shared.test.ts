// `shared/docs.ts`, the native Docs reader's L0 file (design 2026-10-01, section 1): its ring, its sections and
// its caps (section 2 (f), section 6.1, section 2 (g)'s refreshDue constants). The grammars have their own file,
// `docs-grammar.test.ts`; ccd's parity copies are bound by `docs-parity.test.ts`.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOC_SECTIONS, DOC_SECTION_SLUGS, DOC_SECTION_WORDS, isDocsSection, docRepoPath, docSectionTakesComments,
  DOCS_MAX_FILE_BYTES, DOCS_MAX_DOC_BYTES, DOCS_MAX_IMAGE_BYTES, DOCS_ENVELOPE_RESERVE, DOCS_MAX_ANSWER_BYTES,
  DOCS_MAX_LISTING_WIRE_BYTES, DOCS_MAX_ENTRIES, DOCS_DRAFT_HASH_BUDGET, DOCS_MAX_DRAFTS, DOCS_MAX_IMAGES_PER_PAGE,
  DOCS_FETCH_MIN_INTERVAL_MS, DOCS_STALE_MS, DOCS_RETRY_FLOOR_MS,
  DOCS_LOG_MAX_ENTRIES, DOCS_LOG_SUBJECT_MAX_CHARS, DOCS_LOG_AUTHOR_MAX_CHARS, DOCS_LOG_MAX_WIRE_BYTES,
  DOCS_PATH_MAX_BYTES, contentClass, sniffRaster, docsLookupPlace, isListedDocument, docsBranchAddressable,
  type DocsLogEntry, type DocsLogOk,
} from '../../shared/docs.js';

describe('ico structural validation', () => {
  it('accepts an icon with a complete table and first image', () => {
    const icon = Uint8Array.from([0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0, 1, 0, 0, 0, 22, 0, 0, 0, 42]);
    expect(contentClass('favicon.ico')).toBe('raster');
    expect(sniffRaster('ico', icon)).toBe('match');
  });

  it('rejects bad counts, incomplete tables, and first images outside the file', () => {
    const icon = Uint8Array.from([0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0, 1, 0, 0, 0, 22, 0, 0, 0, 42]);
    for (const [index, value] of [[4, 0], [4, 65], [4, 2], [14, 0], [14, 2], [18, 21], [18, 23]] as const) {
      const bad = icon.slice();
      bad[index] = value;
      expect(sniffRaster('ico', bad), `byte ${index} = ${value}`).toBe('mismatch');
    }
    expect(sniffRaster('ico', icon.slice(0, 21))).toBe('mismatch');
  });
});

const here = path.dirname(fileURLToPath(import.meta.url));
const DOCS = path.resolve(here, '..', '..', 'shared', 'docs.ts');

/** Each shape that would make `shared/docs.ts` stop being L0, as [what, pattern]. The PWA bundles the file, so
 *  any import, any re-export and any host global breaks its build or its ring. */
const L0_REFUSALS: readonly (readonly [string, RegExp])[] = [
  ['an import line', /^\s*import\b/m],
  ['a dynamic import', /\bimport\s*\(/],
  ['a require', /\brequire\s*\(/],
  ['a re-export', /^\s*export\s.*\sfrom\s/m],
  ['Buffer', /\bBuffer\b/],
  ['process', /\bprocess\./],
  ['a node: specifier', /node:/],
];

describe('shared/docs.ts is L0 and imports nothing but the redactor and the byte counter', () => {
  it('CONTROL: each refusal pattern sees its planted shape, and none fires on a plain declaration', () => {
    const planted = [
      "import type { X } from './api.js';",
      "const m = await import ('./api.js');",
      "const fs = require('fs');",
      "export { X } from './api.js';",
      'const b = Buffer.from(s);',
      'const e = process.env;',
      "const p = 'node:fs';",
    ];
    L0_REFUSALS.forEach(([what, re], i) => {
      expect(re.test(planted[i] ?? ''), what).toBe(true);
      expect(re.test("export const DOCS_MAX_ENTRIES = 5000;"), `${what} on a plain declaration`).toBe(false);
    });
  });

  // D-5867 (Task C1l; ARCH-66 (#801)) departs from the docs W1 ruling this pin comes from ("shared/docs.ts imports
  // nothing"): its one import is `./redact.mjs`, which imports nothing and names no host global. The refusal patterns
  // run over docs.ts with its import lines removed, and over redact.mjs whole. The desktop-polish server carry (row 27,
  // review 1389 A6) adds the second: `./utf8.js`, the one UTF-8 byte counter, which imports nothing either and is held
  // to the same refusals whole.
  it("imports only `./redact.mjs` and `./utf8.js`, and each of those passes every `L0_REFUSALS` pattern", () => {
    const src = readFileSync(DOCS, 'utf8');
    const imports = src.split('\n').filter((l) => /^\s*import\b/.test(l));
    for (const l of imports) expect(l, 'an import line other than ./redact.mjs or ./utf8.js').toMatch(/^import \{[^}]*\} from '\.\/(?:redact\.mjs|utf8\.js)';$/);
    expect(new Set(imports.map((l) => l.replace(/^.* from /, ''))).size, 'one line per module').toBe(imports.length);
    expect(imports.length, 'at most the two imports').toBeLessThanOrEqual(2);
    const rest = src.split('\n').filter((l) => !/^\s*import\b/.test(l)).join('\n');
    for (const [what, re] of L0_REFUSALS) expect(re.test(rest), `${what} in docs.ts`).toBe(false);
    for (const dep of ['redact.mjs', 'utf8.ts']) {
      const body = readFileSync(path.resolve(here, '..', '..', 'shared', dep), 'utf8');
      for (const [what, re] of L0_REFUSALS) expect(re.test(body), `${what} in ${dep}`).toBe(false);
    }
  });

  it('is pure ASCII, so every grammar line reaches the parity scan byte for byte', () => {
    const bytes = readFileSync(DOCS);
    const at = bytes.findIndex((b) => b > 0x7f);
    expect(at, at < 0 ? '' : `first non-ASCII byte at offset ${at}`).toBe(-1);
  });
});

describe('DOC_SECTIONS: the sections, declared once', () => {
  it('maps each slug to its repo path, in display order', () => {
    expect(DOC_SECTIONS).toEqual({
      specs: 'docs/superpowers/specs',
      plans: 'docs/superpowers/plans',
      'product-design': 'docs/product-design',
      conventions: 'docs/conventions',
      vision: 'docs/vision',
      promise: 'docs/promise',
      programs: 'docs/superpowers/programs',
    });
    expect(DOC_SECTION_SLUGS).toEqual(['specs', 'plans', 'product-design', 'conventions', 'vision', 'promise', 'programs']);
  });

  it('the programmes folder is the seventh section, last (spec 2026-12-03 §3.2, N1)', () => {
    expect(DOC_SECTION_SLUGS.at(-1)).toBe('programs');
    expect(isDocsSection('programs')).toBe(true);
    expect(docRepoPath('programs', 'programme-a.md')).toBe('docs/superpowers/programs/programme-a.md');
    expect(docRepoPath('programs', 'programme-a/note.md')).toBe('docs/superpowers/programs/programme-a/note.md');
  });

  it('the table of section words: one row per section, today\'s words unchanged, ranks 1 to 7 (N17)', () => {
    expect(Object.keys(DOC_SECTION_WORDS)).toEqual([...DOC_SECTION_SLUGS]);
    // Today's label, noun of one and order, written out, so a drift of the table is red here and not only in the reader.
    const today = (s: keyof typeof DOC_SECTION_WORDS) => {
      const w = DOC_SECTION_WORDS[s];
      return [w.label, w.one, w.order];
    };
    expect(today('specs')).toEqual(['specs', 'spec', 'newest-first']);
    expect(today('plans')).toEqual(['plans', 'plan', 'newest-first']);
    expect(today('product-design')).toEqual(['design', 'design', 'alphabetical']);
    expect(today('conventions')).toEqual(['conventions', 'convention', 'alphabetical']);
    expect(today('vision')).toEqual(['vision', 'vision', 'alphabetical']);
    expect(today('promise')).toEqual(['promise', 'promise', 'alphabetical']);
    expect(today('programs')).toEqual(['programmes', 'programme', 'alphabetical']);
    const groups = DOC_SECTION_SLUGS.map((s) => [DOC_SECTION_WORDS[s].groupRank, DOC_SECTION_WORDS[s].listGroup] as const)
      .sort((a, b) => a[0] - b[0]);
    expect(groups).toEqual([
      [1, 'Specs'], [2, 'Plans'], [3, 'Notes'], [4, 'Design'], [5, 'Conventions'], [6, 'Vision'], [7, 'Promise'],
    ]);
  });

  it('docSectionTakesComments: the programmes folder takes none, every other section does (N16)', () => {
    for (const s of DOC_SECTION_SLUGS) expect(docSectionTakesComments(s), s).toBe(s !== 'programs');
  });

  it('isDocsSection admits the slugs and nothing else, an inherited key included', () => {
    for (const s of DOC_SECTION_SLUGS) expect(isDocsSection(s), s).toBe(true);
    for (const s of ['', 'Specs', 'spec', 'docs', 'superpowers', 'product_design', 'specs/', 'toString', '__proto__', 'constructor']) {
      expect(isDocsSection(s), s).toBe(false);
    }
    expect(isDocsSection(['specs'] as unknown as string), 'an array is no section').toBe(false);
  });

  it('docRepoPath joins the section path and the relative path with one slash', () => {
    expect(docRepoPath('specs', 'x.md')).toBe('docs/superpowers/specs/x.md');
    expect(docRepoPath('product-design', 'a/b.png')).toBe('docs/product-design/a/b.png');
    expect(docRepoPath('conventions', 'c.md')).toBe('docs/conventions/c.md');
  });
});

describe('the docs caps (design section 2 (f), section 6.1)', () => {
  it('each cap holds its exact value', () => {
    expect({
      DOCS_MAX_FILE_BYTES, DOCS_MAX_DOC_BYTES, DOCS_MAX_IMAGE_BYTES, DOCS_ENVELOPE_RESERVE, DOCS_MAX_ANSWER_BYTES,
      DOCS_MAX_LISTING_WIRE_BYTES, DOCS_MAX_ENTRIES, DOCS_DRAFT_HASH_BUDGET, DOCS_MAX_DRAFTS, DOCS_MAX_IMAGES_PER_PAGE,
      DOCS_FETCH_MIN_INTERVAL_MS, DOCS_STALE_MS, DOCS_RETRY_FLOOR_MS,
    }).toEqual({
      DOCS_MAX_FILE_BYTES: 4194304,
      DOCS_MAX_DOC_BYTES: 2097152,
      DOCS_MAX_IMAGE_BYTES: 2097152,
      DOCS_ENVELOPE_RESERVE: 65536,
      DOCS_MAX_ANSWER_BYTES: 6291456,
      DOCS_MAX_LISTING_WIRE_BYTES: 1048576,
      DOCS_MAX_ENTRIES: 5000,
      DOCS_DRAFT_HASH_BUDGET: 33554432,
      DOCS_MAX_DRAFTS: 1000,
      DOCS_MAX_IMAGES_PER_PAGE: 30,
      DOCS_FETCH_MIN_INTERVAL_MS: 10000,
      DOCS_STALE_MS: 600000,
      DOCS_RETRY_FLOOR_MS: 60000,
    });
  });

  it('the ceiling chain holds: a base64 file plus the envelope fits the show guard, below the 8 MiB exec buffer', () => {
    const encodedCeiling = 4 * Math.ceil(DOCS_MAX_FILE_BYTES / 3) + DOCS_ENVELOPE_RESERVE;
    expect(encodedCeiling).toBe(5657944);
    expect(encodedCeiling).toBeLessThanOrEqual(DOCS_MAX_ANSWER_BYTES);
    expect(DOCS_MAX_ANSWER_BYTES).toBeLessThan(8 * 1024 * 1024);
  });

  it('the class-cap chain gives 2861740 for both 2 MiB classes', () => {
    expect(4 * Math.ceil(DOCS_MAX_DOC_BYTES / 3) + DOCS_ENVELOPE_RESERVE).toBe(2861740);
    expect(4 * Math.ceil(DOCS_MAX_IMAGE_BYTES / 3) + DOCS_ENVELOPE_RESERVE).toBe(2861740);
    expect(DOCS_MAX_DOC_BYTES).toBeLessThanOrEqual(DOCS_MAX_FILE_BYTES);
    expect(DOCS_MAX_IMAGE_BYTES).toBeLessThanOrEqual(DOCS_MAX_FILE_BYTES);
  });
});

// ===== Task 2: failure vocabulary, retry classes, redactor and ccd wire types =====
// Spec 2026-10-01 section 2 (b), section 2 (i), section 3.5, section 3.7 and section 7.1 (C1, C3); row 53 (L0 half:
// DOCS_FAILURE_RETRY exhaustive) and row 62 (the pattern home). `describe`, `it` and `expect` come from this file's
// vitest import (Task 1's header). An import declaration is hoisted, so this one may sit below Task 1's cases.
import {
  DOCS_CCD_FAILURES, DOCS_FAILURE_RETRY, DOCS_FAILURES, DOCS_REDACT_RULES, redactDocsText,
  type DocsCcdFailure, type DocsEntry, type DocsFailure, type DocsFailureBody, type DocsFailureContext,
  type DocsFetchFailure, type DocsFetchOk, type DocsGithub, type DocsIndexOk, type DocsIndexRow,
  type DocsNotAFileKind, type DocsRetryClass, type DocsShowOk, type DocsTreeOk, type DocsVerb, type DraftsFacts,
} from '../../shared/docs.js';

describe('docs failure vocabulary', () => {
  /** Every word, its origin and its retry class, HAND-TRANSCRIBED from the spec's tables: section 2 (i)'s seven
   *  tables in order, then section 3.7's four HTTP-layer words, with section 7.1's C1 (`caps-unknown` auto) and C3
   *  (`not-granted` manual) applied. Never derived from shared/docs.ts: a table copied from the code agrees with
   *  any mistake in it. */
  const SPEC_WORDS: readonly (readonly [word: string, origin: 'ccd' | 'server', retry: DocsRetryClass])[] = [
    // Argument
    ['bad-project', 'ccd', 'none'],
    ['bad-ref', 'ccd', 'none'],
    ['bad-commit', 'ccd', 'none'],
    ['bad-section', 'ccd', 'none'],
    ['bad-path', 'ccd', 'none'],
    ['bad-fingerprint', 'ccd', 'none'],
    // Repository
    ['unknown-project', 'ccd', 'none'],
    ['not-a-git-repo', 'ccd', 'none'],
    ['linked-worktree', 'ccd', 'none'],
    ['shared-repo', 'ccd', 'none'],
    ['partial-clone', 'ccd', 'none'],
    ['repo-unreadable', 'ccd', 'manual'],
    // Refs
    ['no-default-branch', 'ccd', 'none'],
    ['unresolved-ref', 'ccd', 'none'],
    ['ref-not-commit', 'ccd', 'none'],
    // Objects and paths
    ['unknown-commit', 'ccd', 'auto'],
    ['not-a-commit', 'ccd', 'none'],
    ['object-missing', 'ccd', 'manual'],
    ['absent-path', 'ccd', 'none'],
    ['not-a-file', 'ccd', 'none'],
    ['symlink-in-path', 'ccd', 'none'],
    ['too-large', 'ccd', 'none'],
    ['too-many-entries', 'ccd', 'none'],
    ['unreadable-path', 'ccd', 'manual'],
    // Draft pins (show)
    ['worktree-gone', 'ccd', 'auto'],
    ['ambiguous-worktree', 'ccd', 'none'],
    ['untrusted-worktree', 'ccd', 'none'],
    ['worktree-moved', 'ccd', 'auto'],
    ['draft-changed', 'ccd', 'auto'],
    // Range reads (X2 P1.2)
    ['snapshot-gone', 'ccd', 'auto'],
    ['range-too-large', 'ccd', 'none'],
    ['prepare-busy', 'ccd', 'manual'],
    // Outside folders (X2 P2): the registry and admission words of `docs-folder` and `docs-folder-read`
    ['bad-label', 'ccd', 'none'],
    ['unknown-folder', 'ccd', 'none'],
    ['label-exists', 'ccd', 'none'],
    ['absent', 'ccd', 'none'],
    ['not-a-directory', 'ccd', 'none'],
    ['foreign-owner', 'ccd', 'none'],
    ['protected', 'ccd', 'none'],
    ['unreadable', 'ccd', 'manual'],
    // Fetch
    ['remote-absent', 'ccd', 'none'],
    ['remote-branch-absent', 'ccd', 'none'],
    ['fetch-auth-failed', 'ccd', 'none'],
    ['fetch-rejected-objects', 'ccd', 'none'],
    ['fetch-transport', 'ccd', 'manual'],
    ['ref-locked', 'ccd', 'auto-while-young'],
    ['fetch-too-soon', 'ccd', 'auto'],
    ['fetch-timeout', 'ccd', 'manual'],
    ['fetch-failed', 'ccd', 'manual'],
    // ccd generic
    ['git-failed', 'ccd', 'manual'],
    ['git-timeout', 'ccd', 'manual'],
    ['helper-unavailable', 'ccd', 'none'],
    ['helper-failed', 'ccd', 'manual'],
    // Server-only
    ['unsupported', 'server', 'none'],
    ['caps-unknown', 'server', 'auto'],
    ['not-granted', 'server', 'manual'],
    ['link-failed', 'server', 'auto'],
    ['link-timeout', 'server', 'auto'],
    ['docs-busy', 'server', 'auto'],
    ['ccd-timeout', 'server', 'manual'],
    ['ccd-killed', 'server', 'manual'],
    ['ccd-fault', 'server', 'manual'],
    ['answer-overflow', 'server', 'none'],
    ['malformed-answer', 'server', 'none'],
    ['unknown-failure', 'server', 'manual'],
    // Section 3.7
    ['foreign-request', 'server', 'none'],
    ['bad-query', 'server', 'none'],
    ['raster-mismatch', 'server', 'none'],
    ['response-type-refused', 'server', 'none'],
    // The outside-folder reads' sign-in gate (X2 P2.3)
    ['auth-off', 'server', 'none'],
    ['unauthenticated', 'server', 'none'],
    // The programme read's six words (W96, design 2026-12-03 section 5.3), in a group of their own after the sign-in pair
    ['bad-programme', 'server', 'none'],
    ['no-such-programme', 'server', 'manual'],
    ['no-ledger', 'server', 'manual'],
    ['programme-elsewhere', 'server', 'none'],
    ['ledger-too-large', 'server', 'none'],
    ['programme-unmeasured', 'server', 'auto'],
  ];

  const sorted = (xs: readonly string[]): string[] => [...xs].sort();

  describe('DOCS_FAILURES and DOCS_FAILURE_RETRY (row 53, L0 half)', () => {
    // W96: the programme read's six server words took the table from 71 words (18 server) to 77 (24 server).
    it('the hand table is whole: 77 distinct words, 53 ccd and 24 server', () => {
      const words = SPEC_WORDS.map(([w]) => w);
      expect(new Set(words).size).toBe(77);
      expect(words).toHaveLength(77);
      expect(SPEC_WORDS.filter(([, o]) => o === 'ccd')).toHaveLength(53);
      expect(SPEC_WORDS.filter(([, o]) => o === 'server')).toHaveLength(24);
    });

    it('DOCS_FAILURE_RETRY and DOCS_FAILURES name the same words, in both directions', () => {
      const failures = Object.keys(DOCS_FAILURES);
      const retry = Object.keys(DOCS_FAILURE_RETRY);
      for (const w of failures) expect(retry, `${w} has no retry class`).toContain(w);
      for (const w of retry) expect(failures, `${w} is a retry class for no word`).toContain(w);
      expect(sorted(retry)).toEqual(sorted(failures));
    });

    it('the code names exactly the spec table\'s words', () => {
      expect(sorted(Object.keys(DOCS_FAILURES))).toEqual(sorted(SPEC_WORDS.map(([w]) => w)));
    });

    it.each(SPEC_WORDS.map(([w, o, r]) => [w, o, r] as const))('%s is said by %s and retries %s', (word, origin, retry) => {
      expect(DOCS_FAILURES[word as DocsFailure]).toBe(origin);
      expect(DOCS_FAILURE_RETRY[word as DocsFailure]).toBe(retry);
    });

    it('ref-locked is the only auto-while-young word', () => {
      const young = (Object.keys(DOCS_FAILURE_RETRY) as DocsFailure[]).filter((w) => DOCS_FAILURE_RETRY[w] === 'auto-while-young');
      expect(young).toEqual(['ref-locked']);
    });

    it('not-granted retries manually (C3, it was none) and caps-unknown automatically (C1)', () => {
      expect(DOCS_FAILURE_RETRY['not-granted']).toBe('manual');
      expect(DOCS_FAILURE_RETRY['caps-unknown']).toBe('auto');
    });

    it('every retry class is one of the four', () => {
      const classes: readonly DocsRetryClass[] = ['auto', 'manual', 'none', 'auto-while-young'];
      for (const c of Object.values(DOCS_FAILURE_RETRY)) expect(classes).toContain(c);
    });
  });

  describe('DOCS_CCD_FAILURES', () => {
    it('is exactly the 53 ccd words of the hand table, each once', () => {
      const ccd = SPEC_WORDS.filter(([, o]) => o === 'ccd').map(([w]) => w);
      expect(DOCS_CCD_FAILURES).toHaveLength(53);
      expect(new Set(DOCS_CCD_FAILURES).size).toBe(53);
      expect(sorted(DOCS_CCD_FAILURES)).toEqual(sorted(ccd));
    });

    it('holds no server word: ccd never prints one', () => {
      for (const [w, o] of SPEC_WORDS) if (o === 'server') expect(DOCS_CCD_FAILURES).not.toContain(w);
    });

    it('follows the table: a word moved to the server side leaves the list (the derivation, single-definition.test.ts)', () => {
      for (const w of Object.keys(DOCS_FAILURES) as DocsFailure[]) {
        expect(DOCS_CCD_FAILURES.includes(w), w).toBe(DOCS_FAILURES[w] === 'ccd');
      }
    });
  });

  describe('DocsFetchFailure', () => {
    // Exhaustive in both directions at compile time: a missing word and an extra word are both type errors.
    const STAMPABLE: Record<DocsFetchFailure, true> = {
      'fetch-timeout': true, 'remote-branch-absent': true, 'fetch-rejected-objects': true, 'fetch-auth-failed': true,
      'ref-locked': true, 'fetch-transport': true, 'fetch-failed': true,
    };

    it('is the seven words docs-fetch classifies, every one a ccd word', () => {
      const words = Object.keys(STAMPABLE);
      expect(words).toHaveLength(7);
      for (const w of words) expect(DOCS_CCD_FAILURES, w).toContain(w);
    });

    it('leaves out remote-absent and fetch-too-soon: both are answered before any attempt', () => {
      expect(Object.keys(STAMPABLE)).not.toContain('remote-absent');
      expect(Object.keys(STAMPABLE)).not.toContain('fetch-too-soon');
    });
  });
});

describe('docs redactor: redactDocsText and DOCS_REDACT_RULES (row 62, the pattern home)', () => {
  // Token bodies are built at run time so this public file never carries a contiguous token-shaped literal.
  const BODY24 = 'A1b2'.repeat(6);

  it('declares five [pattern, suffix] rules, in order, each pure ASCII and valid under the u flag (the fifth, #1444)', () => {
    expect(DOCS_REDACT_RULES).toHaveLength(5);
    for (const [pattern, suffix] of DOCS_REDACT_RULES) {
      expect(/^[\x20-\x7e]+$/.test(pattern), pattern).toBe(true);
      expect(/^[\x20-\x7e]+$/.test(suffix), suffix).toBe(true);
      expect(() => new RegExp(pattern, 'gu')).not.toThrow();
    }
    expect(DOCS_REDACT_RULES.map(([, suffix]) => suffix)).toEqual(['***@', '***', '***', '***', 'Authorization: ***']);
  });

  it('never writes \\s: the whitespace class is the explicit ASCII one', () => {
    for (const [pattern] of DOCS_REDACT_RULES) expect(pattern).not.toContain('\\s');
    expect(DOCS_REDACT_RULES[0]![0]).toContain(String.raw`[^/@\t\n\v\f\r ]`);
    expect(DOCS_REDACT_RULES[1]![0]).toContain(String.raw`[^&\t\n\v\f\r ]`);
  });

  it.each([
    ['URL userinfo', 'https://u:tok@h/x', 'https://***@h/x'],
    ['URL userinfo, a placeholder host', 'fatal: https://u:tok@example.invalid/x.git', 'fatal: https://***@example.invalid/x.git'],
    ['an access_token query value', 'GET /x?access_token=abc&x=1', 'GET /x?access_token=***&x=1'],
    ['a token query value after &', 'GET /x?a=1&token=z', 'GET /x?a=1&token=***'],
    ['a gho_ token', `remote: gho_${BODY24} rejected`, 'remote: gho_*** rejected'],
    ['a ghs_ token', `ghs_${BODY24}`, 'ghs_***'],
    ['a ghu_ token', `x ghu_${BODY24}`, 'x ghu_***'],
    ['a ghp_ token', `(ghp_${BODY24})`, '(ghp_***)'],
    ['an Authorization line, whole', 'Authorization: Basic xyz', 'Authorization: ***'],
    ['an Authorization line inside other text', 'before\n> Authorization: Basic xyz\nafter', 'before\nAuthorization: ***\nafter'],
    // Only \n bounds a line: \r, U+2028 and U+2029 are inside it, so the whole run is the match (the rule is anchored to
    // a line start by a lookbehind that names \n alone, and it must give the unanchored rule's results).
    ['an Authorization run bounded by \\r only', 'a\rAuthorization: x\rb', 'Authorization: ***'],
    ['an Authorization run bounded by U+2028 and U+2029', 'a\u2028Authorization: x\u2029b', 'Authorization: ***'],
    ['two Authorization lines', 'Authorization: a\nx\nAuthorization: b', 'Authorization: ***\nx\nAuthorization: ***'],
    ['an Authorization at the end after a newline', 'x\nAuthorization:', 'x\nAuthorization: ***'],
  ])('redacts %s', (_label, input, expected) => {
    expect(redactDocsText(input)).toBe(expected);
  });

  it.each([
    ['plain stderr', 'fatal: could not read from remote repository.'],
    ['a URL without userinfo', 'https://example.invalid/a/b@c'],
    ['a 19-character token body: below the 20 floor', `ghp_${'a'.repeat(19)}`],
    ['another gh prefix', `ghx_${BODY24}`],
    ['a key that only ends in token', 'GET /x?my_token=abc'],
    ['the empty string', ''],
  ])('leaves %s unchanged', (_label, input) => {
    expect(redactDocsText(input)).toBe(input);
  });

  // The fourth rule's work is linear in the input: it runs over unbounded stderr before the helper's cut, on the
  // server's event loop. A rule that rescans a line from every start position is quadratic (a 1 MiB line took
  // minutes). The line holds no 'Authorization', so nothing matches and every start position is tried.
  it('redacts one 1 MiB line with no newline and no Authorization in under 2000 ms', () => {
    const line = 'x'.repeat(1024 * 1024);
    const t0 = performance.now();
    const out = redactDocsText(line);
    const ms = performance.now() - t0;
    expect(out).toBe(line);
    expect(ms).toBeLessThan(2000);
  });

  it('is idempotent', () => {
    const corpus = [
      'https://u:tok@h/x', '?access_token=abc&x=1', '&token=z', `gho_${BODY24}`, 'Authorization: Basic xyz',
      'a https://u:p@h/x?token=t&access_token=q\nAuthorization: Bearer y\nz',
    ];
    for (const s of corpus) {
      const once = redactDocsText(s);
      expect(once).not.toBe(s);
      expect(redactDocsText(once)).toBe(once);
    }
  });

  it('applies every rule globally, not once', () => {
    expect(redactDocsText('https://a:b@h1/ https://c:d@h2/')).toBe('https://***@h1/ https://***@h2/');
    expect(redactDocsText(`gho_${BODY24} ghs_${BODY24}`)).toBe('gho_*** ghs_***');
  });

  // Whitespace parity: python's str \s also matches U+001C..U+001F, JS's also matches U+FEFF, and both match
  // U+00A0. None of the three is in the explicit ASCII class, so each is redacted alike on both sides;
  // an ASCII space or tab stops the userinfo match on both sides.
  it.each([
    ['U+001C', String.fromCharCode(0x1c)],
    ['U+00A0', String.fromCharCode(0xa0)],
    ['U+FEFF', String.fromCharCode(0xfeff)],
  ])('redacts userinfo carrying %s', (_label, ch) => {
    expect(redactDocsText(`https://u${ch}tok@h/x`)).toBe('https://***@h/x');
  });

  it.each([
    ['an ASCII space', ' '],
    ['a tab', '\t'],
  ])('stops the userinfo match at %s', (_label, ch) => {
    expect(redactDocsText(`https://u${ch}tok@h/x`)).toBe(`https://u${ch}tok@h/x`);
  });

  it('CONTROL: the same rule written with \\s would leave the U+FEFF row unredacted in JS', () => {
    const withS = new RegExp(DOCS_REDACT_RULES[0]![0].replace(String.raw`\t\n\v\f\r `, String.raw`\s`), 'gu');
    expect(withS.source).toContain(String.raw`[^/@\s]`);
    const input = `https://u${String.fromCharCode(0xfeff)}tok@h/x`;
    expect(input.replace(withS, '://***@')).toBe(input);
    expect(redactDocsText(input)).toBe('https://***@h/x');
  });
});

describe('docs ccd wire types: canned answers compile against the types', () => {
  const C1 = 'a'.repeat(40);
  const C2 = 'b'.repeat(40);
  const BLOB = 'c'.repeat(40);
  const FP = 'd'.repeat(64);
  const GITHUB = { state: 'named', slug: 'example-org/example-repo' } satisfies DocsGithub;

  const ENTRY = {
    section: 'specs', path: 'x.md',
    committed: { kind: 'file', blob: BLOB, size: 12 },
    draft: { state: 'modified', kind: 'file', size: 14, fp: FP, trust: 'hash' },
  } satisfies DocsEntry;

  const DRAFTS = {
    state: 'holder', branch: 'ws/a',
    worktree: { path: '/srv/worktrees/demo/a', head: C2, class: 'workspace' },
    baseEqual: true, base: { ahead: 1, behind: 0, count: 'measured' },
    caveats: [], opaque: [],
  } satisfies DraftsFacts;

  const TREE = {
    v: 1, verb: 'docs-tree', ok: true, elapsedMs: 41, project: 'demo',
    repo: { key: '0'.repeat(32), objectFormat: 'sha1', shallow: false },
    github: GITHUB,
    ref: {
      requested: 'ws/a', served: 'refs/heads/ws/a', name: 'ws/a', side: 'local', commit: C1, via: 'local',
      tried: [{ ref: 'refs/heads/ws/a', result: 'resolved' }],
      relation: 'local-ahead',
      counterpart: { ref: 'refs/remotes/origin/ws/a', commit: C2, ahead: 1, behind: 0, count: 'measured' },
    },
    mainCheckout: { path: '/srv/projects/demo', branch: 'main', head: C2 },
    sections: [
      { slug: 'specs', path: 'docs/superpowers/specs', state: 'present', count: 1 },
      { slug: 'plans', path: 'docs/superpowers/plans', state: 'absent', count: 0 },
      { slug: 'product-design', path: 'docs/product-design', state: 'absent', count: 0 },
      { slug: 'conventions', path: 'docs/conventions', state: 'not-a-directory', count: 0 },
    ],
    entries: [ENTRY],
    unlisted: { count: 1, byReason: { 'unsafe-char': 1 } },
    drafts: DRAFTS,
    freshness: {
      remote: 'origin', trackedRef: 'refs/remotes/origin/ws/a',
      stamp: { okAgeMs: null, attemptAgeMs: 5000, lastOutcome: 'ref-locked', okCommit: null },
      fetchHead: null,
    },
  } satisfies DocsTreeOk;

  const SHOW_COMMITTED = {
    v: 1, verb: 'docs-show', ok: true, elapsedMs: 9, source: 'committed', section: 'specs', path: 'x.md',
    size: 2, sha256: FP, encoding: 'utf8', text: 'hi', commit: C1, blob: BLOB, mode: '100644', onRef: 'contains',
  } satisfies DocsShowOk;

  const SHOW_DRAFT = {
    v: 1, verb: 'docs-show', ok: true, elapsedMs: 9, source: 'draft', section: 'plans', path: 'p.md',
    size: 3, sha256: FP, encoding: 'base64', b64: 'AAAA', worktree: '/srv/worktrees/demo/a', branch: 'ws/a', head: C2, fp: FP,
  } satisfies DocsShowOk;

  const FETCH = {
    v: 1, verb: 'docs-fetch', ok: true, elapsedMs: 800, branch: 'main', trackedRef: 'refs/remotes/origin/main',
    defaultVia: 'default:origin-head', before: null, after: C1, moved: 'created', stamp: 'written',
  } satisfies DocsFetchOk;

  const INDEX = {
    v: 1, verb: 'docs-index', ok: true, elapsedMs: 120, unlisted: 1,
    duplicates: [],
    projects: [
      {
        project: 'demo', state: 'ready', github: GITHUB, repoKey: '0'.repeat(32),
        default: { name: 'main', via: 'default:origin-head', commit: C1 },
        sections: { specs: 3, plans: 1, 'product-design': null, conventions: null },
        fetch: { okAgeMs: 1000, lastOutcome: 'ok' },
      },
      { project: 'example-project', state: 'not-a-git-repo', github: { state: 'none' }, sectionsOnDisk: ['specs'] },
      { project: 'demo-wt', state: 'linked-worktree', github: { state: 'none' }, owner: 'demo', branch: 'ws/a' },
    ],
  } satisfies DocsIndexOk;

  const CCD_FAIL = {
    v: 1, verb: 'docs-fetch', ok: false, elapsedMs: 0, failure: 'fetch-too-soon', retryAfterMs: 4200,
  } satisfies DocsCcdFailure;

  const NOT_A_FILE = {
    v: 1, verb: 'docs-show', ok: false, elapsedMs: 3, failure: 'not-a-file', kind: 'section-not-a-directory',
  } satisfies DocsCcdFailure;

  const BODY = {
    ok: false, failure: 'unresolved-ref', tried: [{ ref: 'refs/remotes/origin/main', result: 'absent' }], suggest: 'main',
  } satisfies DocsFailureBody;

  it('every canned answer survives the wire as JSON unchanged', () => {
    for (const o of [TREE, SHOW_COMMITTED, SHOW_DRAFT, FETCH, INDEX, CCD_FAIL, NOT_A_FILE, BODY]) {
      expect(JSON.parse(JSON.stringify(o))).toEqual(o);
    }
  });

  it('an index row is DocsIndexRow, and a show fp equals its sha256', () => {
    const row: DocsIndexRow = INDEX.projects[0]!;
    expect(row.state).toBe('ready');
    expect(SHOW_DRAFT.fp).toBe(SHOW_DRAFT.sha256);
  });

  it('the types refuse what the spec does not name', () => {
    const verbs: DocsVerb[] = ['docs-index', 'docs-tree', 'docs-show', 'docs-fetch'];
    const kind: DocsNotAFileKind = 'other-device';
    const ctx: DocsFailureContext = { lockAgeMs: null, lane: 'fetch' };
    // @ts-expect-error -- remote-absent is answered before any attempt, so no stamp records it
    const stamped: DocsFetchFailure = 'remote-absent';
    // @ts-expect-error -- a word outside DOCS_FAILURES is a compile error, never a string
    const unknownWord: DocsFailureBody = { ok: false, failure: 'not-a-word' };
    // @ts-expect-error -- show answers utf8 or base64 only
    const hex: DocsShowOk['encoding'] = 'hex';
    // @ts-expect-error -- a ccd failure line names one of the five verbs
    const verb: DocsCcdFailure['verb'] = 'docs-list';
    // @ts-expect-error -- four retry classes, no fifth
    const later: DocsRetryClass = 'later';
    // @ts-expect-error -- not-a-file's kinds are the nine of section 2 (i)
    const folder: DocsFailureContext = { kind: 'folder' };
    expect([verbs, kind, ctx, stamped, unknownWord, hex, verb, later, folder]).toHaveLength(9);
  });
});

// ---- (F)-(G): content classes, the raster table, class caps, response headers and wrappers, resolveDocRef ----
// Spec 5.1, 5.3, 6.1, 3.5, 3.6 and 4.11; the L0 cases of M5.3 and M5.7. APPENDED by Task 3. The two imports
// below bind fresh names only (a namespace and an alias), so no name an earlier block of this file imports is
// bound twice; `describe`, `it` and `expect` come from the file's own first import.
import * as DocsFG from '../../shared/docs.js';
import { readFileSync as readDocsSourceFG } from 'node:fs';

/** Bytes from a string of char codes 0-255 (no `Buffer`, so a row reads as the bytes it names). */
const bytesFG = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));

describe('(F) contentClass (spec 5.1; M5.3, L0 cases)', () => {
  it.each([
    ['A.PNG', 'raster'],
    ['x.png.html', 'html'],
    ['.png', 'other'],
    ['a.b/.png', 'other'],
    ['.notes.md', 'other'],
    ['x.', 'other'],
    ['README', 'other'],
    ['x.mar\u212Adown', 'other'],
    ['x.\u00e9', 'other'],
    ['x.svgz', 'other'],
    ['x.xhtml', 'text'],
    ['x.svg', 'svg'],
    ['a/b.c/README', 'other'],
    ['a.md/README', 'other'],
    ['x.abcdefghijk', 'other'],
    ['x.pdf', 'pdf'],
    ['dir/Report.PDF', 'pdf'],
    ['x.pdf.txt', 'text'],
    ['x.woff2', 'other'],
    ['x.tar.gz', 'other'],
    ['dir/Notes.MarkDown', 'markdown'],
    ['photo.JPEG', 'raster'],
  ] as const)('%s is %s', (p, cls) => {
    expect(DocsFG.contentClass(p)).toBe(cls);
  });

  it('CONTROL: the U+212A row is one toLowerCase() gets wrong, so it pins the ASCII-only lowering', () => {
    expect('x.mar\u212Adown'.toLowerCase()).toBe('x.markdown');
  });

  it('the table is spec 5.1 verbatim, plus pdf (X2 spec 4.4)', () => {
    expect(DocsFG.DOC_CONTENT_CLASS_BY_EXT).toEqual({
      md: 'markdown', markdown: 'markdown',
      png: 'raster', jpg: 'raster', jpeg: 'raster', gif: 'raster', webp: 'raster',
      svg: 'svg', html: 'html', htm: 'html', pdf: 'pdf',
      ico: 'raster',
      txt: 'text', json: 'text', yaml: 'text', yml: 'text', toml: 'text', csv: 'text', tsv: 'text', log: 'text',
      ts: 'text', tsx: 'text', js: 'text', mjs: 'text', cjs: 'text', css: 'text', py: 'text', sh: 'text',
      sql: 'text', diff: 'text', patch: 'text', xml: 'text', xsl: 'text', xhtml: 'text',
    });
  });

  it('maps every table key as declared, in either ASCII case, by the final component alone', () => {
    for (const [ext, cls] of Object.entries(DocsFG.DOC_CONTENT_CLASS_BY_EXT)) {
      expect(DocsFG.contentClass(`x.${ext}`), ext).toBe(cls);
      expect(DocsFG.contentClass(`a.b/X.${ext.toUpperCase()}`), ext).toBe(cls);
    }
  });
});

describe('(F) DOCS_CLASS_CAP (spec 6.1)', () => {
  it('holds each class to its cap', () => {
    expect(DocsFG.DOCS_CLASS_CAP).toEqual({
      markdown: 2097152, raster: 2097152, svg: 2097152, html: 2097152, pdf: 2097152, text: 2097152, other: 2097152,
    });
  });

  it('each value is its source constant', () => {
    for (const cls of ['raster', 'svg'] as const) {
      expect(DocsFG.DOCS_CLASS_CAP[cls], cls).toBe(DocsFG.DOCS_MAX_IMAGE_BYTES);
    }
    for (const cls of ['markdown', 'html', 'pdf', 'text', 'other'] as const) {
      expect(DocsFG.DOCS_CLASS_CAP[cls], cls).toBe(DocsFG.DOCS_MAX_DOC_BYTES);
    }
  });

  it('names its source constant per class in the source text, because the two caps are equal today', () => {
    // A swap of DOCS_MAX_IMAGE_BYTES for DOCS_MAX_DOC_BYTES is invisible to the value checks above while both
    // are 2 MiB; it stops being invisible the day either one moves. The declaration says which is which.
    const src = readDocsSourceFG(new URL('../../shared/docs.ts', import.meta.url), 'utf8');
    const decl = /^export const DOCS_CLASS_CAP: Record<DocContentClass, number> = \{\n([\s\S]*?)\n\};$/m.exec(src);
    expect(decl, 'the DOCS_CLASS_CAP declaration was not found').not.toBeNull();
    const named = Object.fromEntries([...(decl?.[1] ?? '').matchAll(/(\w+): (\w+),/g)].map((m) => [m[1], m[2]]));
    expect(named).toEqual({
      markdown: 'DOCS_MAX_DOC_BYTES', raster: 'DOCS_MAX_IMAGE_BYTES', svg: 'DOCS_MAX_IMAGE_BYTES',
      html: 'DOCS_MAX_DOC_BYTES', pdf: 'DOCS_MAX_DOC_BYTES', text: 'DOCS_MAX_DOC_BYTES', other: 'DOCS_MAX_DOC_BYTES',
    });
  });
});

describe('(F) the pdf class: sniffPdf and pdfVerdict (X2 spec 4.4; P3.1, M11.54)', () => {
  it('pdfVerdict: 4194303 and 4194304 bytes inline, 4194305 download only', () => {
    expect(DocsFG.DOCS_PDF_INLINE_MAX_BYTES).toBe(4194304);
    expect(DocsFG.pdfVerdict(4194303)).toBe('inline');
    expect(DocsFG.pdfVerdict(4194304)).toBe('inline');
    expect(DocsFG.pdfVerdict(4194305)).toBe('download');
  });

  it('pdfVerdict: a size that is not a whole byte count opens nothing', () => {
    for (const s of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(DocsFG.pdfVerdict(s), String(s)).toBe('download');
    expect(DocsFG.pdfVerdict(0)).toBe('inline');
  });

  it('contentClass: .pdf is pdf', () => {
    expect(DocsFG.contentClass('specs/x.pdf')).toBe('pdf');
    expect(DocsFG.contentClass('specs/X.Pdf')).toBe('pdf');
  });

  it('sniffPdf: %PDF- at 0 matches, else mismatch', () => {
    expect(DocsFG.sniffPdf(bytesFG('%PDF-1.7\n%\xe2\xe3\xcf\xd3'))).toBe('match');
    expect(DocsFG.sniffPdf(bytesFG('%PDF-'))).toBe('match');
    expect(DocsFG.sniffPdf(bytesFG('%PDF')), 'truncated at 4 bytes').toBe('mismatch');
    expect(DocsFG.sniffPdf(bytesFG(' %PDF-1.7')), '%PDF- at offset 1').toBe('mismatch');
    expect(DocsFG.sniffPdf(bytesFG('%pdf-1.7')), 'lower case').toBe('mismatch');
    expect(DocsFG.sniffPdf(new Uint8Array(0)), 'empty input').toBe('mismatch');
    expect(DocsFG.sniffPdf(bytesFG('\x89PNG\r\n\x1a\n')), 'PNG bytes').toBe('mismatch');
  });
});

describe('(F) the raster table and sniffRaster (spec 5.1)', () => {
  const SAMPLE: Record<DocsFG.RasterType, Uint8Array> = {
    png: bytesFG('\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR'),
    jpeg: bytesFG('\xff\xd8\xff\xe0\x00\x10JFIF\x00'),
    gif: bytesFG('GIF89a\x01\x00\x01\x00'),
    webp: bytesFG('RIFF\x1a\x00\x00\x00WEBPVP8 '),
    ico: Uint8Array.from([0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0, 1, 0, 0, 0, 22, 0, 0, 0, 42]),
  };
  const TYPES = ['png', 'jpeg', 'gif', 'webp', 'ico'] as const;

  it('names each type its MIME, and every raster extension of the class table its type', () => {
    expect(Object.fromEntries(TYPES.map((t) => [t, DocsFG.DOCS_RASTER_TYPES[t].mime]))).toEqual({
      png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon',
    });
    expect(Object.keys(DocsFG.DOCS_RASTER_TYPES)).toEqual([...TYPES]);
    expect(DocsFG.DOCS_RASTER_EXT).toEqual({ png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', ico: 'ico' });
    const rasterExts = Object.entries(DocsFG.DOC_CONTENT_CLASS_BY_EXT).filter(([, c]) => c === 'raster').map(([e]) => e);
    expect(Object.keys(DocsFG.DOCS_RASTER_EXT).sort()).toEqual(rasterExts.sort());
  });

  it('matches only on the diagonal of the 5x5 (declared, actual) matrix', () => {
    for (const declared of TYPES) {
      for (const actual of TYPES) {
        expect(DocsFG.sniffRaster(declared, SAMPLE[actual]), `${declared} declared, ${actual} bytes`)
          .toBe(declared === actual ? 'match' : 'mismatch');
      }
    }
  });

  it.each([
    ['SVG bytes', bytesFG('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['empty input', new Uint8Array(0)],
    ['the first three bytes of the PNG signature', bytesFG('\x89PN')],
    ['the first three bytes of a GIF header', bytesFG('GIF')],
  ] as const)('%s mismatch every type', (_label, b) => {
    for (const t of TYPES) expect(DocsFG.sniffRaster(t, b), t).toBe('mismatch');
  });

  it('accepts both GIF headers and nothing between them', () => {
    expect(DocsFG.sniffRaster('gif', bytesFG('GIF87a\x01\x00'))).toBe('match');
    expect(DocsFG.sniffRaster('gif', bytesFG('GIF89a\x01\x00'))).toBe('match');
    expect(DocsFG.sniffRaster('gif', bytesFG('GIF88a\x01\x00'))).toBe('mismatch');
  });

  it('needs both RIFF at offset 0 and WEBP at offset 8 for webp', () => {
    expect(DocsFG.sniffRaster('webp', bytesFG('RIFF\x00\x00\x00\x00WEBP'))).toBe('match');
    expect(DocsFG.sniffRaster('webp', bytesFG('RIFF\x00\x00\x00\x00WAVE')), 'a RIFF that is not WEBP').toBe('mismatch');
    expect(DocsFG.sniffRaster('webp', bytesFG('XXXX\x00\x00\x00\x00WEBP')), 'WEBP without RIFF').toBe('mismatch');
    expect(DocsFG.sniffRaster('webp', bytesFG('RIFFWEBP\x00\x00\x00\x00')), 'WEBP at offset 4').toBe('mismatch');
    expect(DocsFG.sniffRaster('webp', bytesFG('RIFF\x00\x00\x00\x00WEB')), 'truncated at 11 bytes').toBe('mismatch');
  });
});

describe('(F) the docs response headers (spec 5.3)', () => {
  it('carries the approved CSP, exactly', () => {
    expect(DocsFG.DOCS_RESPONSE_CSP)
      .toBe("default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox; frame-ancestors 'none'");
  });

  it('carries the four headers with exact values, the CSP by reference', () => {
    expect(DocsFG.DOCS_RESPONSE_HEADERS).toEqual({
      'x-content-type-options': 'nosniff',
      'content-security-policy': DocsFG.DOCS_RESPONSE_CSP,
      'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'same-origin',
    });
  });

  it('allows JSON and the five raster types, and nothing a browser would render as a document', () => {
    expect(DocsFG.DOCS_ALLOWED_CONTENT_TYPES)
      .toEqual(['application/json; charset=utf-8', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/x-icon']);
    for (const t of ['text/html', 'text/html; charset=utf-8', 'image/svg+xml', 'text/plain', 'application/octet-stream', 'application/xml']) {
      expect(DocsFG.DOCS_ALLOWED_CONTENT_TYPES, t).not.toContain(t);
    }
  });
});

describe('(F) the HTTP response wrappers (spec 3.5, 3.6): compiled by typecheck-tests', () => {
  const SHOW: DocsFG.DocsShowOk = {
    v: 1, verb: 'docs-show', ok: true, elapsedMs: 0, source: 'committed', section: 'specs', path: 'a.md',
    size: 2, sha256: '0'.repeat(64), encoding: 'utf8', text: 'hi', commit: '0'.repeat(40), blob: '0'.repeat(40),
    mode: '100644', onRef: 'contains',
  };
  const BUSY: DocsFG.DocsFailureBody = { ok: false, failure: 'docs-busy', lane: 'read', retryAfterMs: 3000 };

  it('a file answer carries every class but raster', () => {
    const file: DocsFG.DocsFileResponse = { ok: true, contentClass: 'markdown', show: SHOW, from: 'cache' };
    const rasterAsJson: DocsFG.DocsFileResponse = {
      ok: true,
      // @ts-expect-error a raster never rides the JSON envelope; its bytes are the answer (spec 3.6)
      contentClass: 'raster',
      show: SHOW,
      from: 'ccd',
    };
    expect([file.contentClass, rasterAsJson.from]).toEqual(['markdown', 'ccd']);
  });

  it('a refresh answer carries one of three fetch arms, and a tree or a failure body', () => {
    const fetches: DocsFG.DocsRefreshFetch[] = [
      { state: 'ran', answer: { v: 1, verb: 'docs-fetch', ok: true, elapsedMs: 0, branch: 'main',
        trackedRef: 'refs/remotes/origin/main', defaultVia: 'default:origin-head', before: null,
        after: '0'.repeat(40), moved: 'created', stamp: 'written' } },
      { state: 'failed', failure: BUSY },
      { state: 'skipped', why: 'local-ref' },
    ];
    const refresh: DocsFG.DocsRefreshResponse = { ok: true, fetch: { state: 'skipped', why: 'local-ref' }, tree: BUSY };
    // Compile-time only: a tree answer's `tree` is ccd's DocsTreeOk, unchanged.
    const treeOf = (r: DocsFG.DocsTreeResponse): DocsFG.DocsTreeOk => r.tree;
    const projects: DocsFG.DocsProjectsResponse = {
      ok: true, cacheAgeMs: null,
      index: { v: 1, verb: 'docs-index', ok: true, elapsedMs: 0, unlisted: 0, duplicates: [], projects: [] },
    };
    expect(fetches.map((f) => f.state)).toEqual(['ran', 'failed', 'skipped']);
    expect(refresh.tree.ok).toBe(false);
    expect(projects.cacheAgeMs).toBeNull();
    expect(typeof treeOf).toBe('function');
  });
});

describe('(G) resolveDocRef (spec 4.11; M5.7, L0 cases)', () => {
  type From = { section: DocsFG.DocSectionSlug; path: string };
  const SPEC: From = { section: 'specs', path: 'a.md' };
  const PLAN: From = { section: 'plans', path: 'p.md' };
  const NESTED: From = { section: 'specs', path: 'sub/n.md' };
  const refused = (why: string) => ({ kind: 'refused', why });
  const doc = (section: string, path: string, fragment: string | null = null) => ({ kind: 'doc', section, path, fragment });
  const repo = (repoPath: string) => ({ kind: 'repo', repoPath });

  it.each([
    ['a tab inside javascript:', SPEC, 'java\tscript:alert(1)', refused('malformed')],
    ['a newline inside javascript:', SPEC, 'java\nscript:alert(1)', refused('malformed')],
    ['javascript:', SPEC, 'javascript:alert(1)', refused('scheme')],
    ['a leading space', SPEC, ' https://h/x', { kind: 'external', url: 'https://h/x', scheme: 'https', origin: 'https://h' }],
    ['C0 and whitespace at both ends', SPEC, '\u0001\thttps://h/x\n ', { kind: 'external', url: 'https://h/x', scheme: 'https', origin: 'https://h' }],
    ['HTTPS://h/x', SPEC, 'HTTPS://h/x', { kind: 'external', url: 'https://h/x', scheme: 'https', origin: 'https://h' }],
    ['http with port, query and fragment', SPEC, 'http://h:8080/x?y#z', { kind: 'external', url: 'http://h:8080/x?y#z', scheme: 'http', origin: 'http://h:8080' }],
    ['mailto:', SPEC, 'mailto:a@example.invalid', { kind: 'external', url: 'mailto:a@example.invalid', scheme: 'mailto', origin: null }],
    ['an http URL that does not parse', SPEC, 'https://', refused('malformed')],
    ['another scheme', SPEC, 'ftp://h/x', refused('scheme')],
    ['a drive-letter lookalike', SPEC, 'c:/x', refused('scheme')],
    ['data:', SPEC, 'data:image/png;base64,AAAA', { kind: 'self-contained', scheme: 'data' }],
    ['DATA: in upper case', SPEC, 'DATA:,x', { kind: 'self-contained', scheme: 'data' }],
    ['blob:', SPEC, 'blob:https://h/0000', { kind: 'self-contained', scheme: 'blob' }],
    ['//h/x', SPEC, '//h/x', refused('protocol-relative')],
    ['a leading double backslash', SPEC, '\\\\h\\x', refused('malformed')],
    ['a backslash after /', SPEC, '/\\h/x', refused('malformed')],
    ['a backslash inside a relative path', SPEC, 'a\\b.md', refused('malformed')],
    ['/api/x', SPEC, '/api/x', refused('root-relative')],
    ['empty', SPEC, '', refused('empty')],
    ['only whitespace', SPEC, ' \t\n', refused('empty')],
    ['#f', SPEC, '#f', { kind: 'fragment', fragment: 'f' }],
    ['a space inside a fragment', SPEC, '#a b', refused('malformed')],
    ['# alone', SPEC, '#', { kind: 'fragment', fragment: '' }],
    ['x.png?q#f', SPEC, 'x.png?q#f', doc('specs', 'x.png', 'f')],
    ['a ? inside the fragment', SPEC, 'x.md#a?b', doc('specs', 'x.md', 'a?b')],
    ['specs/a.md from plans', PLAN, 'specs/a.md', doc('plans', 'specs/a.md')],
    ['../plans/x.md from specs', SPEC, '../plans/x.md', doc('plans', 'x.md')],
    ['a section-name lookalike', SPEC, '../specs-old/a.md', repo('docs/superpowers/specs-old/a.md')],
    ['product-design from specs', SPEC, '../../product-design/m.html', doc('product-design', 'm.html')],
    ['conventions from specs', SPEC, '../../conventions/c.md', doc('conventions', 'c.md')],
    ['../../README.md from a top-level spec', SPEC, '../../README.md', repo('docs/README.md')],
    ['../../../README.md from a top-level spec', SPEC, '../../../README.md', repo('README.md')],
    ['%2e%2e/%2e%2e/x', SPEC, '%2e%2e/%2e%2e/x', repo('docs/x')],
    ['a/../../../../x, which climbs exactly to the root', SPEC, 'a/../../../../x', repo('x')],
    ['four levels up from three', SPEC, '../../../../x', refused('above-root')],
    ['a/../../../../../x', SPEC, 'a/../../../../../x', refused('above-root')],
    ['an encoded climb past the root', SPEC, '%2e%2e/%2E%2E/.%2e/%2e./x', refused('above-root')],
    // A `.` segment stays put (climbsAboveRoot's single-dot clause): counted as a step down, each of these would
    // climb back to the root exactly and resolve as a repo link to `x`.
    ['a dot segment does not descend', SPEC, './../../../../x', refused('above-root')],
    ['an encoded dot segment does not descend', SPEC, '%2e/../../../../x', refused('above-root')],
    ['x.md from a nested spec', NESTED, 'x.md', doc('specs', 'sub/x.md')],
    ['../x.md from a nested spec', NESTED, '../x.md', doc('specs', 'x.md')],
    ['%2541.md, decoded once', SPEC, '%2541.md', doc('specs', '%41.md')],
    ['%252e%252e/x.md, decoded once', SPEC, '%252e%252e/x.md', doc('specs', '%2e%2e/x.md')],
    ['a raw non-ASCII name', SPEC, '\u00e9.md', doc('specs', '\u00e9.md')],
    ['the same name percent-encoded', SPEC, '%C3%A9.md', doc('specs', '\u00e9.md')],
    ['an encoded /', SPEC, 'a%2Fb.md', refused('bad-path')],
    ['an encoded NUL', SPEC, '%00.md', refused('bad-path')],
    ['an encoded U+202E', SPEC, '%E2%80%AE.md', refused('bad-path')],
    ['a bad percent sequence', SPEC, '%zz.md', refused('bad-path')],
    ['the section directory itself', SPEC, './', refused('bad-path')],
    ['a trailing slash', SPEC, 'sub/', refused('bad-path')],
    ['a query alone', SPEC, '?q', refused('bad-path')],
    ['the repository root', SPEC, '../../../', refused('bad-path')],
    ['an encoded NUL outside the sections', SPEC, '../../../%00', refused('bad-path')],
    ['a page in a directory named a#b', { section: 'specs', path: 'a#b/c.md' }, 'y.md', doc('specs', 'a#b/y.md')],
    ['a page in a directory named %2e%2e', { section: 'specs', path: '%2e%2e/c.md' }, 'y.md', doc('specs', '%2e%2e/y.md')],
    ['a page path outside the grammar', { section: 'specs', path: '../c.md' }, 'y.md', refused('bad-path')],
  ] as const)('%s', (_label, from, ref, want) => {
    expect(DocsFG.resolveDocRef(from, ref)).toEqual(want);
  });

  it('a long run of interior whitespace is refused as malformed in linear time (spec 5.6.2: a mockup never freezes the console)', () => {
    const ref = 'x' + ' '.repeat(200000) + 'y';
    const t0 = performance.now();
    const got = DocsFG.resolveDocRef(SPEC, ref);
    const elapsed = performance.now() - t0;
    expect(got).toEqual(refused('malformed'));
    expect(elapsed).toBeLessThan(2000);
  });

  it('CONTROL: URL itself clamps a climb at the root, so the above-root rows pin the walk and not URL', () => {
    expect(new URL('../../../../x', 'https://docs.invalid/docs/superpowers/specs/').pathname).toBe('/x');
  });

  it('CONTROL: a browser deletes a tab inside a scheme, so java<TAB>script: is malformed rather than inert', () => {
    expect(new URL('java\tscript:alert(1)').protocol).toBe('javascript:');
  });
});

// ---- Section H: entryView, admitDraft and githubBlobUrl (docs W1a, Task 4) ----------------------------------
// Spec 2026-10-01 2 (d) "What overlays", 4.6 and 3.11; row 53 (L0 half) and M3.11. APPENDED after the earlier
// tasks' blocks. One namespace import, so no binding here can collide with a name an earlier block imported.
import * as docsH from '../../shared/docs.js';

describe('docs section H: entryView, admitDraft and githubBlobUrl', () => {
  type Entry = docsH.DocsEntry;
  type Drafts = docsH.DraftsFacts;
  type Draft = NonNullable<Entry['draft']>;
  type CommittedKind = NonNullable<Entry['committed']>['kind'];
  type NonHolder = Exclude<Drafts['state'], 'holder'>;

  // Every axis is the KEY SET of a Record over the wire type's own union: a member added to the type without a
  // row here, or a row the type does not have, is a compile error (typecheck-tests), so the matrix below cannot
  // silently skip a state or a kind.
  const STATE_KEYS: Record<Draft['state'], true> = {
    modified: true, added: true, untracked: true, deleted: true, typechange: true, conflicted: true,
  };
  const KIND_KEYS: Record<Draft['kind'], true> = {
    file: true, symlink: true, directory: true, special: true, hardlink: true, 'foreign-owner': true,
    'other-device': true, unreadable: true, absent: true,
  };
  const COMMITTED_KEYS: Record<CommittedKind | 'none', true> = {
    none: true, file: true, exec: true, symlink: true, submodule: true,
  };
  const STATES = Object.keys(STATE_KEYS) as Draft['state'][];
  const KINDS = Object.keys(KIND_KEYS) as Draft['kind'][];
  const COMMITTED = Object.keys(COMMITTED_KEYS) as (CommittedKind | 'none')[];
  const MODES: docsH.EntryMode[] = ['default', 'ref'];

  const SHA_C = 'c'.repeat(40);
  const holder = (baseEqual: boolean): Drafts => ({
    state: 'holder', branch: 'ws/a',
    worktree: { path: '/srv/worktrees/demo-a', head: baseEqual ? SHA_C : 'd'.repeat(40), class: 'workspace' },
    baseEqual, base: baseEqual ? null : { ahead: 1, behind: 0, count: 'measured' }, caveats: [], opaque: [],
  });
  const NON_HOLDER: { [S in NonHolder]: Extract<Drafts, { state: S }> } = {
    none: { state: 'none', branch: 'ws/a', skipped: [] },
    ambiguous: { state: 'ambiguous', branch: 'ws/a', candidates: ['/srv/worktrees/demo-a', '/srv/worktrees/demo-b'] },
    untrusted: { state: 'untrusted', branch: 'ws/a', worktree: '/srv/worktrees/demo-a', why: 'common-dir' },
    unreadable: { state: 'unreadable', branch: 'ws/a', worktree: null, step: 'worktree-list', detail: 'timeout' },
    unsettled: { state: 'unsettled', branch: 'ws/a', worktree: '/srv/worktrees/demo-a' },
    'too-many': { state: 'too-many', branch: 'ws/a', worktree: '/srv/worktrees/demo-a', count: 1001, bytes: 1 },
  };

  /** One point of the matrix, described by its own axes; the oracle reads these, never an EntryView. */
  interface Case {
    draft: null | { state: Draft['state']; kind: Draft['kind']; fp: boolean };
    drafts: 'holder' | NonHolder;
    baseEqual: boolean;   // read only when drafts is 'holder'
    mode: docsH.EntryMode;
    committed: CommittedKind | 'none';
  }
  const entryOf = (c: Case): Entry => ({
    section: 'specs', path: '2026-01-01-demo.md',
    committed: c.committed === 'none' ? null : { kind: c.committed, blob: 'b'.repeat(40), size: 120 },
    draft: c.draft === null ? null
      : { state: c.draft.state, kind: c.draft.kind, size: 120, fp: c.draft.fp ? 'f'.repeat(64) : null, trust: 'status' },
  });
  const factsOf = (c: Case): Drafts => (c.drafts === 'holder' ? holder(c.baseEqual) : NON_HOLDER[c.drafts]);
  const label = (c: Case): string => JSON.stringify(c);

  const DRAFTS: Case['draft'][] = [null];
  for (const state of STATES) for (const kind of KINDS) for (const fp of [true, false]) DRAFTS.push({ state, kind, fp });
  const FACTS: [Case['drafts'], boolean][] = [
    ['holder', true], ['holder', false], ...(Object.keys(NON_HOLDER) as NonHolder[]).map((s): [NonHolder, boolean] => [s, false]),
  ];
  const CASES: Case[] = [];
  for (const draft of DRAFTS) for (const [drafts, baseEqual] of FACTS) for (const mode of MODES) {
    for (const committed of COMMITTED) CASES.push({ draft, drafts, baseEqual, mode, committed });
  }

  // THE ORACLE: spec 4.6's ten case rows, transcribed as data. Each row is a predicate over the case's axes and
  // the view that row requires. Nothing here calls shared/docs.ts. The overlay formula is spec 2 (d)'s, written
  // out again from the spec on purpose: `overlay = mode === 'ref' && admitDraft(e, d)`.
  //
  // Two readings, both recorded in this plan's Spec refinements list:
  //  - "opens committed" in rows 6-10 means the committed side as rows 1-2 open it: a file or exec opens
  //    committed; a symlink, a submodule or nothing committed opens nothing.
  //  - row 10 is every kind that is neither `file` nor `unreadable`. ccd emits `absent` only with `deleted`
  //    (row 6), so an `absent` under another state is off-contract, and it lands here, on not-a-file.
  const overlay = (c: Case): boolean => c.mode === 'ref' && c.drafts === 'holder' && c.baseEqual && c.draft !== null;
  const has = (c: Case, p: (d: NonNullable<Case['draft']>) => boolean): boolean => c.draft !== null && p(c.draft);
  const fileSide = (c: Case): boolean => c.committed === 'file' || c.committed === 'exec';
  const kindOf = (c: Case): docsH.EntryView['committedKind'] => (c.committed === 'none' ? null : c.committed);
  const sideOpens = (c: Case): docsH.EntryView['opens'] => (fileSide(c) ? 'committed' : 'none');
  // X2 P1: the pin the opened bytes are read by. The matrix's entries carry no `mtimeNs`, so a draft with `fp: null`
  // stays withheld (row 8), as an older ccd's does; the stat pin is pinned by its own cases below.
  const BLOB_PIN: docsH.DocsRangePin = { kind: 'blob', sha: 'b'.repeat(40) };
  const FP_PIN: docsH.DocsRangePin = { kind: 'fp', sha: 'f'.repeat(64) };
  const sidePin = (c: Case): docsH.DocsRangePin | null => (fileSide(c) ? BLOB_PIN : null);
  const notDelTc = (d: NonNullable<Case['draft']>): boolean => d.state !== 'deleted' && d.state !== 'typechange';
  const withheldRow = (c: Case, why: docsH.WithheldReason): docsH.EntryView => ({
    listed: c.committed !== 'none' || has(c, (d) => d.state === 'added' || d.state === 'untracked'),
    opens: sideOpens(c), badge: 'withheld', withheld: why, offersCommitted: false, committedKind: kindOf(c), pin: sidePin(c),
  });
  const ROWS: readonly { row: string; when: (c: Case) => boolean; view: (c: Case) => docsH.EntryView }[] = [
    {
      row: '1 no overlay, committed file/exec',
      when: (c) => !overlay(c) && fileSide(c),
      view: (c) => ({
        listed: true, opens: 'committed', badge: null, withheld: null, offersCommitted: false, committedKind: kindOf(c), pin: BLOB_PIN,
      }),
    },
    {
      row: '2 no overlay, committed symlink/submodule',
      when: (c) => !overlay(c) && (c.committed === 'symlink' || c.committed === 'submodule'),
      view: (c) => ({ listed: true, opens: 'none', badge: null, withheld: null, offersCommitted: false, committedKind: kindOf(c), pin: null }),
    },
    {
      row: '3 no overlay, no committed entry',
      when: (c) => !overlay(c) && c.committed === 'none',
      view: () => ({ listed: false, opens: 'none', badge: null, withheld: null, offersCommitted: false, committedKind: null, pin: null }),
    },
    {
      row: '4 overlay, modified/conflicted, file with fp',
      when: (c) => overlay(c) && has(c, (d) => (d.state === 'modified' || d.state === 'conflicted') && d.kind === 'file' && d.fp),
      view: (c) => ({
        listed: true, opens: 'draft', badge: c.draft?.state === 'conflicted' ? 'conflicted' : 'modified', withheld: null,
        offersCommitted: fileSide(c), committedKind: kindOf(c), pin: FP_PIN,
      }),
    },
    {
      row: '5 overlay, added/untracked, file with fp',
      when: (c) => overlay(c) && has(c, (d) => (d.state === 'added' || d.state === 'untracked') && d.kind === 'file' && d.fp),
      view: (c) => ({
        listed: true, opens: 'draft', badge: 'new', withheld: null, offersCommitted: fileSide(c), committedKind: kindOf(c), pin: FP_PIN,
      }),
    },
    {
      row: '6 overlay, deleted',
      when: (c) => overlay(c) && has(c, (d) => d.state === 'deleted'),
      view: (c) => ({
        listed: c.committed !== 'none', opens: sideOpens(c), badge: 'deleted', withheld: null, offersCommitted: false,
        committedKind: kindOf(c), pin: sidePin(c),
      }),
    },
    {
      row: '7 overlay, typechange',
      when: (c) => overlay(c) && has(c, (d) => d.state === 'typechange'),
      view: (c) => ({
        listed: c.committed !== 'none', opens: sideOpens(c), badge: 'typechange', withheld: null, offersCommitted: false,
        committedKind: kindOf(c), pin: sidePin(c),
      }),
    },
    {
      row: '8 overlay, file with fp null',
      when: (c) => overlay(c) && has(c, (d) => notDelTc(d) && d.kind === 'file' && !d.fp),
      view: (c) => withheldRow(c, 'too-large'),
    },
    {
      row: '9 overlay, kind unreadable',
      when: (c) => overlay(c) && has(c, (d) => notDelTc(d) && d.kind === 'unreadable'),
      view: (c) => withheldRow(c, 'unreadable'),
    },
    {
      row: '10 overlay, kind symlink/directory/special/hardlink/foreign-owner/other-device',
      when: (c) => overlay(c) && has(c, (d) => notDelTc(d) && d.kind !== 'file' && d.kind !== 'unreadable'),
      view: (c) => withheldRow(c, 'not-a-file'),
    },
  ];
  const VIEW_KEYS = ['listed', 'opens', 'badge', 'withheld', 'offersCommitted', 'committedKind', 'pin'] as const;

  describe('the entryView matrix against the spec 4.6 oracle (row 53, L0 half)', () => {
    it('generates the whole matrix: 109 drafts x 8 drafts facts x 2 modes x 5 committed sides', () => {
      // 109 = no draft, plus 6 states x 9 kinds x fp set or null; 8 = a holder with baseEqual true or false, plus
      // the 6 other states.
      expect(DRAFTS.length).toBe(1 + 6 * 9 * 2);
      expect(FACTS.length).toBe(8);
      expect(CASES.length).toBe(109 * 8 * 2 * 5);
    });

    it('CONTROL: the oracle matches every case exactly once, and each of its ten rows is reached', () => {
      const overlapsOrGaps: string[] = [];
      const reached = new Map<string, number>(ROWS.map((r) => [r.row, 0]));
      for (const c of CASES) {
        const m = ROWS.filter((r) => r.when(c));
        if (m.length !== 1) overlapsOrGaps.push(`${label(c)} -> ${m.map((r) => r.row).join(' + ') || 'no row'}`);
        for (const r of m) reached.set(r.row, (reached.get(r.row) ?? 0) + 1);
      }
      expect(overlapsOrGaps.slice(0, 10)).toEqual([]);
      expect([...reached].filter(([, n]) => n === 0).map(([row]) => row)).toEqual([]);
    });

    it('entryView equals the oracle on every case, field by field, with no extra field', () => {
      const wrong: string[] = [];
      for (const c of CASES) {
        const row = ROWS.find((r) => r.when(c));
        if (row === undefined) { wrong.push(`${label(c)}: no oracle row`); continue; }
        const want = row.view(c);
        const got = docsH.entryView(entryOf(c), factsOf(c), c.mode);
        const fields = VIEW_KEYS.filter((k) => JSON.stringify(got[k]) !== JSON.stringify(want[k]));
        const keys = Object.keys(got).sort().join(',');
        if (fields.length > 0 || keys !== [...VIEW_KEYS].sort().join(',')) {
          wrong.push(`${label(c)} [${row.row}]: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
        }
      }
      expect(wrong.slice(0, 10)).toEqual([]);
      expect(wrong.length).toBe(0);
    });
  });

  describe('entryView precedence (spec 2 (d), 4.6)', () => {
    const at = (committed: Entry['committed'], draft: Entry['draft']): Entry =>
      ({ section: 'plans', path: '2026-01-01-demo.md', committed, draft });
    const FILE: Entry['committed'] = { kind: 'file', blob: 'b'.repeat(40), size: 10 };
    const d = (state: Draft['state'], kind: Draft['kind'], fp: string | null): Draft =>
      ({ state, kind, size: 10, fp, trust: 'status' });
    const FP = 'f'.repeat(64);

    it('a deleted draft with kind absent and fp null is badge deleted, not withheld', () => {
      expect(docsH.entryView(at(FILE, d('deleted', 'absent', null)), holder(true), 'ref')).toEqual({
        listed: true, opens: 'committed', badge: 'deleted', withheld: null, offersCommitted: false, committedKind: 'file',
        pin: { kind: 'blob', sha: 'b'.repeat(40) },
      });
    });

    it('a typechange to a symlink is badge typechange, not withheld; the committed bytes open', () => {
      expect(docsH.entryView(at(FILE, d('typechange', 'symlink', null)), holder(true), 'ref')).toEqual({
        listed: true, opens: 'committed', badge: 'typechange', withheld: null, offersCommitted: false, committedKind: 'file',
        pin: { kind: 'blob', sha: 'b'.repeat(40) },
      });
    });

    it('a regular file with fp null is withheld too-large, and a new one is still listed', () => {
      expect(docsH.entryView(at(FILE, d('modified', 'file', null)), holder(true), 'ref')).toMatchObject({
        listed: true, opens: 'committed', badge: 'withheld', withheld: 'too-large',
      });
      expect(docsH.entryView(at(null, d('untracked', 'file', null)), holder(true), 'ref')).toEqual({
        listed: true, opens: 'none', badge: 'withheld', withheld: 'too-large', offersCommitted: false, committedKind: null,
        pin: null,
      });
    });

    it('kind unreadable is withheld unreadable', () => {
      expect(docsH.entryView(at(FILE, d('modified', 'unreadable', null)), holder(true), 'ref')).toMatchObject({
        badge: 'withheld', withheld: 'unreadable', opens: 'committed',
      });
    });

    it.each(['symlink', 'directory', 'special', 'hardlink', 'foreign-owner', 'other-device'] as const)(
      'kind %s is withheld not-a-file', (kind) => {
        expect(docsH.entryView(at(FILE, d('modified', kind, null)), holder(true), 'ref')).toMatchObject({
          badge: 'withheld', withheld: 'not-a-file', opens: 'committed',
        });
      });

    it('the default view never overlays, even over a trusted holder at the served commit', () => {
      expect(docsH.entryView(at(FILE, d('modified', 'file', FP)), holder(true), 'default')).toEqual({
        listed: true, opens: 'committed', badge: null, withheld: null, offersCommitted: false, committedKind: 'file',
        pin: { kind: 'blob', sha: 'b'.repeat(40) },
      });
      expect(docsH.entryView(at(null, d('untracked', 'file', FP)), holder(true), 'default').listed).toBe(false);
    });

    it('baseEqual false never overlays, even in a ref view', () => {
      expect(docsH.entryView(at(FILE, d('modified', 'file', FP)), holder(false), 'ref')).toEqual({
        listed: true, opens: 'committed', badge: null, withheld: null, offersCommitted: false, committedKind: 'file',
        pin: { kind: 'blob', sha: 'b'.repeat(40) },
      });
    });

    it('a modified file with an fp opens the draft and offers the committed version; an exec does too', () => {
      expect(docsH.entryView(at(FILE, d('modified', 'file', FP)), holder(true), 'ref')).toEqual({
        listed: true, opens: 'draft', badge: 'modified', withheld: null, offersCommitted: true, committedKind: 'file',
        pin: { kind: 'fp', sha: FP },
      });
      const exec: Entry['committed'] = { kind: 'exec', blob: 'b'.repeat(40), size: 10 };
      expect(docsH.entryView(at(exec, d('conflicted', 'file', FP)), holder(true), 'ref')).toMatchObject({
        opens: 'draft', badge: 'conflicted', offersCommitted: true, committedKind: 'exec',
      });
    });

    it('offersCommitted holds iff the row opens the draft and the committed side is a file or exec, on every case', () => {
      const wrong = CASES.filter((c) => {
        const v = docsH.entryView(entryOf(c), factsOf(c), c.mode);
        return v.offersCommitted !== (v.opens === 'draft' && (v.committedKind === 'file' || v.committedKind === 'exec'));
      });
      expect(wrong.map(label).slice(0, 10)).toEqual([]);
      // Non-vacuous: the matrix holds rows that offer and rows that open the draft without offering.
      const views = CASES.map((c) => docsH.entryView(entryOf(c), factsOf(c), c.mode));
      expect(views.some((v) => v.offersCommitted)).toBe(true);
      expect(views.some((v) => v.opens === 'draft' && !v.offersCommitted)).toBe(true);
    });

    it('admitDraft: a trusted holder at the served commit and a draft on the entry, nothing else', () => {
      const draft = d('modified', 'file', FP);
      expect(docsH.admitDraft(at(FILE, draft), holder(true))).toBe(true);
      expect(docsH.admitDraft(at(FILE, null), holder(true)), 'no draft').toBe(false);
      expect(docsH.admitDraft(at(FILE, draft), holder(false)), 'baseEqual false').toBe(false);
      for (const s of Object.keys(NON_HOLDER) as NonHolder[]) {
        expect(docsH.admitDraft(at(FILE, draft), NON_HOLDER[s]), s).toBe(false);
      }
    });
  });

  describe('githubBlobUrl (spec 3.11; M3.11)', () => {
    type Ref = docsH.DocsTreeOk['ref'];
    const SIDE_KEYS: Record<Ref['side'], true> = { local: true, origin: true };
    const RELATION_KEYS: Record<Ref['relation'], true> = {
      equal: true, 'local-only': true, 'origin-only': true, 'local-ahead': true, 'local-behind': true,
      diverged: true, unmeasured: true,
    };
    const VIA_KEYS: Record<Ref['via'], true> = {
      'default:origin-head': true, 'default:origin-main': true, 'default:origin-master': true,
      'default:local-main': true, 'default:local-master': true, local: true, origin: true, qualified: true,
    };
    const SIDES = Object.keys(SIDE_KEYS) as Ref['side'][];
    const RELATIONS = Object.keys(RELATION_KEYS) as Ref['relation'][];
    const VIAS = Object.keys(VIA_KEYS) as Ref['via'][];
    const NAMED: docsH.DocsGithub = { state: 'named', slug: 'example-org/example-repo' };
    const NONE: docsH.DocsGithub = { state: 'none' };
    // A slug with a dot segment: the bad-slug row (spec 3.11, amended 2026-10-13). ccd's slug fix refuses it
    // upstream; the L0 assembler refuses it whether or not that fix has landed.
    const DOT_SLUG: docsH.DocsGithub = { state: 'named', slug: 'example-org/..' };
    const GITHUBS = { named: NAMED, 'dot-slug': DOT_SLUG, none: NONE } as const;
    const GITHUB_NAMES = Object.keys(GITHUBS) as (keyof typeof GITHUBS)[];
    const refOf = (side: Ref['side'], relation: Ref['relation'], via: Ref['via'], name = 'ws/a b'): Ref => ({
      requested: null, served: (side === 'local' ? 'refs/heads/' : 'refs/remotes/origin/') + name, name, side,
      commit: 'c'.repeat(40), via, tried: [], relation, counterpart: null,
    });
    const TARGETS = {
      leaf: { kind: 'leaf', section: 'plans', path: 'sub dir/x y.md', uncommitted: false },
      newLeaf: { kind: 'leaf', section: 'plans', path: 'sub dir/x y.md', uncommitted: true },
      section: { kind: 'section', section: 'plans' },
      dir: { kind: 'dir', section: 'plans', path: 'sub dir' },
      repo: { kind: 'repo', repoPath: 'README.md' },
      root: { kind: 'root' },
      dotRepo: { kind: 'repo', repoPath: 'docs/../README.md' },
    } as const satisfies Record<string, docsH.GithubTarget>;
    type TargetName = keyof typeof TARGETS;
    // Hand-written; never built by the code under test. `newLeaf` never reaches a link (row 3 refuses it first),
    // and neither does `dotRepo` (row 1b refuses its `..` segment first).
    const URL_OF: Record<Exclude<TargetName, 'newLeaf' | 'dotRepo'>, string> = {
      leaf: 'https://github.com/example-org/example-repo/blob/ws/a%20b/docs/superpowers/plans/sub%20dir/x%20y.md',
      section: 'https://github.com/example-org/example-repo/tree/ws/a%20b/docs/superpowers/plans',
      dir: 'https://github.com/example-org/example-repo/tree/ws/a%20b/docs/superpowers/plans/sub%20dir',
      repo: 'https://github.com/example-org/example-repo/blob/ws/a%20b/README.md',
      root: 'https://github.com/example-org/example-repo/tree/ws/a%20b',
    };

    interface LinkCase {
      github: keyof typeof GITHUBS; side: Ref['side']; relation: Ref['relation']; via: Ref['via']; target: TargetName;
    }
    const urlFor = (c: LinkCase): string =>
      (c.target === 'newLeaf' || c.target === 'dotRepo' ? 'unreachable' : URL_OF[c.target]);
    // THE ORACLE: spec 3.11's table, in its order, the first match winning, plus one row the table leaves out:
    // a local side reading `origin-only` cannot arrive, and the builder gives it the cautious note.
    type LinkRow = { row: string; when: (c: LinkCase) => boolean; link: (c: LinkCase) => docsH.GithubLink };
    const LINK_ROWS: readonly LinkRow[] = [
      { row: '1 no github origin', when: (c) => c.github === 'none', link: () => ({ ok: false, why: 'no-github-origin' }) },
      { row: '1a a dot-segment slug', when: (c) => c.github === 'dot-slug', link: () => ({ ok: false, why: 'bad-slug' }) },
      { row: '1b a dot segment in the path', when: (c) => c.target === 'dotRepo', link: () => ({ ok: false, why: 'bad-target' }) },
      {
        row: '2 local-only, or a local default',
        when: (c) => c.relation === 'local-only' || c.via === 'default:local-main' || c.via === 'default:local-master',
        link: () => ({ ok: false, why: 'not-on-origin' }),
      },
      { row: '3 a new draft leaf', when: (c) => c.target === 'newLeaf', link: () => ({ ok: false, why: 'uncommitted' }) },
      {
        row: '4 origin side, or equal',
        when: (c) => c.side === 'origin' || c.relation === 'equal',
        link: (c) => ({ ok: true, url: urlFor(c), note: null }),
      },
      {
        row: '5 local side, ahead, behind, diverged or unmeasured',
        when: (c) => c.side === 'local' && ['local-ahead', 'local-behind', 'diverged', 'unmeasured'].includes(c.relation),
        link: (c) => ({ ok: true, url: urlFor(c), note: 'may-differ' }),
      },
      {
        row: '6 local side reading origin-only (off-contract)',
        when: (c) => c.side === 'local' && c.relation === 'origin-only',
        link: (c) => ({ ok: true, url: urlFor(c), note: 'may-differ' }),
      },
    ];
    const LINK_CASES: LinkCase[] = [];
    for (const github of GITHUB_NAMES) for (const side of SIDES) for (const relation of RELATIONS) {
      for (const via of VIAS) for (const target of Object.keys(TARGETS) as TargetName[]) {
        LINK_CASES.push({ github, side, relation, via, target });
      }
    }
    const canon = (o: object): string => JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
    const linkOf = (c: LinkCase): docsH.GithubLink =>
      docsH.githubBlobUrl(GITHUBS[c.github], refOf(c.side, c.relation, c.via), TARGETS[c.target]);

    it('the table covers 3 origins x 2 sides x 7 relations x 8 vias x 7 targets, and every oracle row is reached', () => {
      expect(LINK_CASES.length).toBe(3 * 2 * 7 * 8 * 7);
      const reached = new Set(LINK_CASES.map((c) => LINK_ROWS.find((r) => r.when(c))?.row ?? 'no row'));
      expect([...reached].sort()).toEqual(LINK_ROWS.map((r) => r.row).sort());
    });

    it('githubBlobUrl equals the oracle on every case', () => {
      const wrong: string[] = [];
      for (const c of LINK_CASES) {
        const row = LINK_ROWS.find((r) => r.when(c));
        const want = row === undefined ? null : row.link(c);
        const got = linkOf(c);
        if (want === null || canon(got) !== canon(want)) {
          const at = `${JSON.stringify(c)} [${row?.row ?? 'no row'}]`;
          wrong.push(`${at}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
        }
      }
      expect(wrong.slice(0, 10)).toEqual([]);
      expect(wrong.length).toBe(0);
    });

    it('no GitHub origin gives no-github-origin, ahead of every other row', () => {
      expect(docsH.githubBlobUrl(NONE, refOf('local', 'local-only', 'default:local-main'), TARGETS.newLeaf))
        .toEqual({ ok: false, why: 'no-github-origin' });
    });

    // D-5502 (the takeover's security review): the slug must be exactly owner/name, two non-empty segments, as
    // ccd's GH_SLUG_RE requires upstream. An empty segment built `https://github.com//evil.example/...`.
    it('a slug that is not exactly two non-empty segments gives bad-slug (D-5502)', () => {
      const ref = refOf('origin', 'equal', 'origin');
      for (const slug of ['', '/', '/evil.example', 'example-org/', 'example-org//x', 'example-org', 'a/b/c']) {
        expect(docsH.githubBlobUrl({ state: 'named', slug }, ref, TARGETS.leaf), JSON.stringify(slug))
          .toEqual({ ok: false, why: 'bad-slug' });
        expect(docsH.githubBlobUrl({ state: 'named', slug }, ref, TARGETS.root), JSON.stringify(slug))
          .toEqual({ ok: false, why: 'bad-slug' });
      }
      expect(docsH.githubBlobUrl({ state: 'named', slug: 'example-org/.github' }, ref, TARGETS.root).ok).toBe(true);
    });

    it('local-only, default:local-main and default:local-master give not-on-origin, even when the relation reads equal', () => {
      const refused = { ok: false, why: 'not-on-origin' };
      expect(docsH.githubBlobUrl(NAMED, refOf('local', 'local-only', 'local'), TARGETS.leaf)).toEqual(refused);
      expect(docsH.githubBlobUrl(NAMED, refOf('local', 'equal', 'default:local-main'), TARGETS.leaf)).toEqual(refused);
      expect(docsH.githubBlobUrl(NAMED, refOf('local', 'equal', 'default:local-master'), TARGETS.section)).toEqual(refused);
    });

    it('a leaf that opens a new draft gives uncommitted; the same leaf committed gets its link', () => {
      const ref = refOf('origin', 'equal', 'origin');
      expect(docsH.githubBlobUrl(NAMED, ref, TARGETS.newLeaf)).toEqual({ ok: false, why: 'uncommitted' });
      expect(docsH.githubBlobUrl(NAMED, ref, TARGETS.leaf)).toEqual({ ok: true, url: URL_OF.leaf, note: null });
    });

    it('the origin side, or the local side equal to origin, links with no note', () => {
      for (const relation of ['origin-only', 'local-ahead', 'local-behind', 'diverged', 'unmeasured', 'equal'] as const) {
        expect(docsH.githubBlobUrl(NAMED, refOf('origin', relation, 'default:origin-head'), TARGETS.dir), relation)
          .toEqual({ ok: true, url: URL_OF.dir, note: null });
      }
      expect(docsH.githubBlobUrl(NAMED, refOf('local', 'equal', 'local'), TARGETS.leaf))
        .toEqual({ ok: true, url: URL_OF.leaf, note: null });
    });

    it('the local side ahead, behind, diverged or unmeasured links with may-differ', () => {
      for (const relation of ['local-ahead', 'local-behind', 'diverged', 'unmeasured'] as const) {
        expect(docsH.githubBlobUrl(NAMED, refOf('local', relation, 'qualified'), TARGETS.section), relation)
          .toEqual({ ok: true, url: URL_OF.section, note: 'may-differ' });
      }
    });

    it('blob for a leaf, tree for a section or directory; each segment encoded, so a branch keeps its slash', () => {
      const ok = refOf('origin', 'equal', 'default:origin-main', 'main');
      expect(docsH.githubBlobUrl(NAMED, ok, { kind: 'leaf', section: 'specs', path: '2026-01-01-demo.md', uncommitted: false }))
        .toEqual({
          ok: true, note: null,
          url: 'https://github.com/example-org/example-repo/blob/main/docs/superpowers/specs/2026-01-01-demo.md',
        });
      expect(docsH.githubBlobUrl(NAMED, ok, { kind: 'section', section: 'product-design' }))
        .toEqual({ ok: true, url: 'https://github.com/example-org/example-repo/tree/main/docs/product-design', note: null });
      expect(docsH.githubBlobUrl(NAMED, ok, { kind: 'dir', section: 'conventions', path: 'a/b' }))
        .toEqual({ ok: true, url: 'https://github.com/example-org/example-repo/tree/main/docs/conventions/a/b', note: null });
      // `#`, `?`, `%` and a non-ASCII letter are each encoded inside their segment; `/` between segments is kept.
      const odd = docsH.githubBlobUrl(NAMED, refOf('origin', 'equal', 'origin', 'ws/a#1'),
        { kind: 'leaf', section: 'specs', path: 'résumé/100%?.md', uncommitted: false });
      expect(odd).toEqual({
        ok: true, note: null,
        url: 'https://github.com/example-org/example-repo/blob/ws/a%231/docs/superpowers/specs/r%C3%A9sum%C3%A9/100%25%3F.md',
      });
    });

    it('the link names the branch, never the commit', () => {
      const link = docsH.githubBlobUrl(NAMED, refOf('origin', 'equal', 'origin'), TARGETS.leaf);
      expect(link.ok && link.url.includes('c'.repeat(40))).toBe(false);
      expect(link).toMatchObject({ ok: true });
    });
  });
});

// ---- Section H, W5 part 1 Task 1: githubPermalink, the one assembler, and the repo and root targets ------------
// Spec 2026-10-01 3.11 as amended 2026-10-13 (Share and Export): M3.16, M3.17 and M3.18. M3.11's widened oracle is
// in the githubBlobUrl describe above. APPENDED after the file's last line. One namespace import, so no binding
// here can collide with a name an earlier block imported.
import * as docsP from '../../shared/docs.js';

describe('docs section H, W5: githubPermalink, the one assembler, and the repo and root targets', () => {
  type Ref = docsP.DocsTreeOk['ref'];
  type Target = docsP.GithubTarget;
  const SIDE_KEYS: Record<Ref['side'], true> = { local: true, origin: true };
  const RELATION_KEYS: Record<Ref['relation'], true> = {
    equal: true, 'local-only': true, 'origin-only': true, 'local-ahead': true, 'local-behind': true,
    diverged: true, unmeasured: true,
  };
  const VIA_KEYS: Record<Ref['via'], true> = {
    'default:origin-head': true, 'default:origin-main': true, 'default:origin-master': true,
    'default:local-main': true, 'default:local-master': true, local: true, origin: true, qualified: true,
  };
  // The target kinds as a Record over the type's own union: a kind added to GithubTarget without a row here is a
  // compile error (typecheck-tests), and the first case below checks that TARGETS reaches every kind.
  const KIND_KEYS: Record<Target['kind'], true> = { leaf: true, section: true, dir: true, repo: true, root: true };
  const SIDES = Object.keys(SIDE_KEYS) as Ref['side'][];
  const RELATIONS = Object.keys(RELATION_KEYS) as Ref['relation'][];
  const VIAS = Object.keys(VIA_KEYS) as Ref['via'][];
  const NAMED: docsP.DocsGithub = { state: 'named', slug: 'example-org/example-repo' };
  const NONE: docsP.DocsGithub = { state: 'none' };
  const named = (slug: string): docsP.DocsGithub => ({ state: 'named', slug });
  // The commit the page opened. It is neither ref.commit ('c' x 40) nor ref.name, so a builder that wrote either
  // instead of its argument is seen.
  const COMMIT = 'e'.repeat(40);
  const refOf = (side: Ref['side'], relation: Ref['relation'], via: Ref['via'], name = 'ws/a b'): Ref => ({
    requested: null, served: (side === 'local' ? 'refs/heads/' : 'refs/remotes/origin/') + name, name, side,
    commit: 'c'.repeat(40), via, tried: [], relation, counterpart: null,
  });
  const ORIGIN_EQUAL = refOf('origin', 'equal', 'origin');
  const TARGETS = {
    leaf: { kind: 'leaf', section: 'plans', path: 'sub dir/x y.md', uncommitted: false },
    newLeaf: { kind: 'leaf', section: 'plans', path: 'sub dir/x y.md', uncommitted: true },
    section: { kind: 'section', section: 'plans' },
    dir: { kind: 'dir', section: 'plans', path: 'sub dir' },
    repo: { kind: 'repo', repoPath: 'README.md' },
    root: { kind: 'root' },
  } as const satisfies Record<string, Target>;
  type TargetName = keyof typeof TARGETS;
  const TARGET_NAMES = Object.keys(TARGETS) as TargetName[];
  const GH = 'https://github.com/example-org/example-repo';
  // Hand-written; never built by the code under test. `newLeaf` never reaches a link (row 5 refuses it first).
  const PERMALINK_OF: Record<Exclude<TargetName, 'newLeaf'>, string> = {
    leaf: `${GH}/blob/${COMMIT}/docs/superpowers/plans/sub%20dir/x%20y.md`,
    section: `${GH}/tree/${COMMIT}/docs/superpowers/plans`,
    dir: `${GH}/tree/${COMMIT}/docs/superpowers/plans/sub%20dir`,
    repo: `${GH}/blob/${COMMIT}/README.md`,
    root: `${GH}/tree/${COMMIT}`,
  };
  const canon = (o: object): string => JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

  describe('githubPermalink (M3.16)', () => {
    interface PermaCase {
      github: 'named' | 'none'; side: Ref['side']; relation: Ref['relation']; via: Ref['via']; target: TargetName;
    }
    const permalinkFor = (c: PermaCase): string => (c.target === 'newLeaf' ? 'unreachable' : PERMALINK_OF[c.target]);
    // THE ORACLE: spec 3.11's permalink table, in its order, the first match winning, numbered as the table's
    // rows. Rows 2 (bad-slug) and 3 (bad-target) are off this product's axes (its slug and commit are well
    // formed); the named cases below reach them. One row the table leaves out: a local side reading `origin-only`
    // cannot arrive, and no row of the table links it, so the builder refuses it as not-on-origin.
    type PermaRow = { row: string; when: (c: PermaCase) => boolean; want: (c: PermaCase) => docsP.GithubPermalink };
    const PERMA_ROWS: readonly PermaRow[] = [
      { row: '1 no github origin', when: (c) => c.github === 'none', want: () => ({ ok: false, why: 'no-github-origin' }) },
      {
        row: '4 local-only, or a local default',
        when: (c) => c.relation === 'local-only' || c.via === 'default:local-main' || c.via === 'default:local-master',
        want: () => ({ ok: false, why: 'not-on-origin' }),
      },
      { row: '5 a new draft leaf', when: (c) => c.target === 'newLeaf', want: () => ({ ok: false, why: 'uncommitted' }) },
      {
        row: '6 origin side, or equal, or local-behind',
        when: (c) => c.side === 'origin' || c.relation === 'equal' || c.relation === 'local-behind',
        want: (c) => ({ ok: true, url: permalinkFor(c), commit: COMMIT }),
      },
      {
        row: '7 local side, ahead or diverged',
        when: (c) => c.side === 'local' && (c.relation === 'local-ahead' || c.relation === 'diverged'),
        want: () => ({ ok: false, why: 'not-on-origin' }),
      },
      { row: '8 unmeasured', when: (c) => c.relation === 'unmeasured', want: () => ({ ok: false, why: 'unmeasured' }) },
      {
        row: '9 local side reading origin-only (off-contract)',
        when: (c) => c.side === 'local' && c.relation === 'origin-only',
        want: () => ({ ok: false, why: 'not-on-origin' }),
      },
    ];
    const PERMA_CASES: PermaCase[] = [];
    for (const github of ['named', 'none'] as const) for (const side of SIDES) for (const relation of RELATIONS) {
      for (const via of VIAS) for (const target of TARGET_NAMES) PERMA_CASES.push({ github, side, relation, via, target });
    }
    const permaOf = (c: PermaCase): docsP.GithubPermalink =>
      docsP.githubPermalink(c.github === 'named' ? NAMED : NONE, refOf(c.side, c.relation, c.via), COMMIT, TARGETS[c.target]);

    it('the table covers 2 origins x 2 sides x 7 relations x 8 vias x 6 targets (every kind), and every oracle row is reached', () => {
      expect(PERMA_CASES.length).toBe(2 * 2 * 7 * 8 * 6);
      expect([...new Set(Object.values(TARGETS).map((t) => t.kind))].sort()).toEqual(Object.keys(KIND_KEYS).sort());
      const reached = new Set(PERMA_CASES.map((c) => PERMA_ROWS.find((r) => r.when(c))?.row ?? 'no row'));
      expect([...reached].sort()).toEqual(PERMA_ROWS.map((r) => r.row).sort());
    });

    it('githubPermalink equals the oracle on every case', () => {
      const wrong: string[] = [];
      for (const c of PERMA_CASES) {
        const row = PERMA_ROWS.find((r) => r.when(c));
        const want = row === undefined ? null : row.want(c);
        const got = permaOf(c);
        if (want === null || canon(got) !== canon(want)) {
          wrong.push(`${JSON.stringify(c)} [${row?.row ?? 'no row'}]: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
        }
      }
      expect(wrong.slice(0, 10)).toEqual([]);
      expect(wrong.length).toBe(0);
    });

    it('every link names the full commit it was given, never ref.name and never the served commit', () => {
      let links = 0;
      for (const c of PERMA_CASES) {
        const got = permaOf(c);
        if (!got.ok) continue;
        links += 1;
        expect(got.commit, JSON.stringify(c)).toBe(COMMIT);
        expect(got.url.includes(`/${COMMIT}`), JSON.stringify(c)).toBe(true);
        expect(got.url.includes('ws/a%20b') || got.url.includes('c'.repeat(40)), JSON.stringify(c)).toBe(false);
      }
      expect(links).toBe(6 * (6 + 2) * 5);
      const sha256 = 'e'.repeat(64);
      expect(docsP.githubPermalink(NAMED, ORIGIN_EQUAL, sha256, TARGETS.repo))
        .toEqual({ ok: true, url: `${GH}/blob/${sha256}/README.md`, commit: sha256 });
    });

    it('local-ahead and diverged give not-on-origin and unmeasured gives unmeasured, where View on GitHub links all three (decision 10)', () => {
      for (const relation of ['local-ahead', 'diverged'] as const) {
        const ref = refOf('local', relation, 'local');
        expect(docsP.githubPermalink(NAMED, ref, COMMIT, TARGETS.leaf), relation).toEqual({ ok: false, why: 'not-on-origin' });
        expect(docsP.githubBlobUrl(NAMED, ref, TARGETS.leaf), relation).toMatchObject({ ok: true, note: 'may-differ' });
      }
      const unmeasured = refOf('local', 'unmeasured', 'qualified');
      expect(docsP.githubPermalink(NAMED, unmeasured, COMMIT, TARGETS.leaf)).toEqual({ ok: false, why: 'unmeasured' });
      expect(docsP.githubBlobUrl(NAMED, unmeasured, TARGETS.leaf)).toMatchObject({ ok: true, note: 'may-differ' });
    });

    it('an origin side links whatever the relation, origin-only included; a local side links when equal or behind', () => {
      for (const relation of ['origin-only', 'local-ahead', 'local-behind', 'diverged', 'unmeasured', 'equal'] as const) {
        expect(docsP.githubPermalink(NAMED, refOf('origin', relation, 'default:origin-head'), COMMIT, TARGETS.dir), relation)
          .toEqual({ ok: true, url: PERMALINK_OF.dir, commit: COMMIT });
      }
      for (const relation of ['equal', 'local-behind'] as const) {
        expect(docsP.githubPermalink(NAMED, refOf('local', relation, 'local'), COMMIT, TARGETS.section), relation)
          .toEqual({ ok: true, url: PERMALINK_OF.section, commit: COMMIT });
      }
    });

    it('the slugs ../x, .x/y, a/.., ./x, a/. and .. give bad-slug in both builders, ahead of every later row; org/.github links', () => {
      for (const slug of ['../x', '.x/y', 'a/..', './x', 'a/.', '..']) {
        expect(docsP.githubPermalink(named(slug), ORIGIN_EQUAL, COMMIT, TARGETS.leaf), slug).toEqual({ ok: false, why: 'bad-slug' });
        expect(docsP.githubBlobUrl(named(slug), ORIGIN_EQUAL, TARGETS.leaf), slug).toEqual({ ok: false, why: 'bad-slug' });
      }
      // Ahead of bad-target, not-on-origin and uncommitted: every one of those also holds here.
      const localOnly = refOf('local', 'local-only', 'local', 'a/../b');
      expect(docsP.githubPermalink(named('../x'), localOnly, '..', TARGETS.newLeaf)).toEqual({ ok: false, why: 'bad-slug' });
      expect(docsP.githubBlobUrl(named('../x'), localOnly, TARGETS.newLeaf)).toEqual({ ok: false, why: 'bad-slug' });
      // A repository name may start with a dot; an owner may not.
      expect(docsP.githubPermalink(named('example-org/.github'), ORIGIN_EQUAL, COMMIT, TARGETS.root))
        .toEqual({ ok: true, url: `https://github.com/example-org/.github/tree/${COMMIT}`, commit: COMMIT });
      expect(docsP.githubBlobUrl(named('example-org/.github'), ORIGIN_EQUAL, TARGETS.root))
        .toEqual({ ok: true, url: 'https://github.com/example-org/.github/tree/ws/a%20b', note: null });
    });

    it('a commit that is short, empty, uppercase, .., not hex or not 40 or 64 long gives bad-target, ahead of not-on-origin and uncommitted', () => {
      const bad = ['e'.repeat(7), '', 'E'.repeat(40), '..', 'g'.repeat(40), 'e'.repeat(39), 'e'.repeat(41),
        'e'.repeat(63), `${'e'.repeat(20)}/${'e'.repeat(19)}`];
      for (const commit of bad) {
        expect(docsP.githubPermalink(NAMED, ORIGIN_EQUAL, commit, TARGETS.leaf), JSON.stringify(commit))
          .toEqual({ ok: false, why: 'bad-target' });
      }
      expect(docsP.githubPermalink(NAMED, refOf('local', 'local-only', 'local'), 'e'.repeat(7), TARGETS.newLeaf))
        .toEqual({ ok: false, why: 'bad-target' });
    });

    it('an at or path segment that is empty, . or .. gives bad-target in both builders, ahead of not-on-origin and uncommitted', () => {
      const badTargets: readonly Target[] = [
        { kind: 'repo', repoPath: '' },
        { kind: 'repo', repoPath: 'a//b.md' },
        { kind: 'repo', repoPath: './README.md' },
        { kind: 'repo', repoPath: 'docs/../README.md' },
        { kind: 'repo', repoPath: 'docs/' },
        { kind: 'leaf', section: 'specs', path: 'a/../x.md', uncommitted: false },
        { kind: 'leaf', section: 'specs', path: '../x.md', uncommitted: true },
        { kind: 'dir', section: 'conventions', path: '..' },
        { kind: 'dir', section: 'conventions', path: '' },
      ];
      for (const t of badTargets) {
        expect(docsP.githubPermalink(NAMED, ORIGIN_EQUAL, COMMIT, t), JSON.stringify(t)).toEqual({ ok: false, why: 'bad-target' });
        expect(docsP.githubBlobUrl(NAMED, ORIGIN_EQUAL, t), JSON.stringify(t)).toEqual({ ok: false, why: 'bad-target' });
        expect(docsP.githubBlobUrl(NAMED, refOf('local', 'local-only', 'local'), t), JSON.stringify(t))
          .toEqual({ ok: false, why: 'bad-target' });
      }
      // View on GitHub's `at` is ref.name, judged segment by segment too.
      for (const name of ['a/../b', '', 'ws//a', '.', 'ws/a/', '..']) {
        expect(docsP.githubBlobUrl(NAMED, refOf('origin', 'equal', 'origin', name), TARGETS.leaf), JSON.stringify(name))
          .toEqual({ ok: false, why: 'bad-target' });
        expect(docsP.githubBlobUrl(NAMED, refOf('local', 'local-only', 'local', name), TARGETS.newLeaf), JSON.stringify(name))
          .toEqual({ ok: false, why: 'bad-target' });
      }
    });
  });

  describe('one assembler (M3.17)', () => {
    // A TEXT scan of shared/docs.ts, and NOT EXHAUSTIVE: it sees GitHub's address written in a string or template
    // literal, and the host named anywhere at all, comments included. It does not see an address assembled from
    // pieces (a scheme plus a host held apart), from character codes, or read from another module. The case after
    // it is the behavioural half: wherever both builders link, their URLs agree but for the `at` segment.
    const QUOTED = /["'`]https:\/\/github\.com\//g;
    const HOST = /github\.com/g;
    const count = (re: RegExp, s: string): number => (s.match(re) ?? []).length;

    it('CONTROL: the scan sees each quoting and the bare host, and nothing else', () => {
      const planted = "const a = 'https://github.com/'; const b = \"https://github.com/x\"; const c = `https://github.com/${a}`;";
      expect(count(QUOTED, planted)).toBe(3);
      expect(count(QUOTED, '// the host is https://github.com/ here')).toBe(0);
      expect(count(HOST, '// the host is https://github.com/ here')).toBe(1);
      expect(count(HOST, "const u = 'https://example.com/';")).toBe(0);
    });

    it("shared/docs.ts holds exactly one 'https://github.com/' literal, inside githubUrlAt, and names the host nowhere else", () => {
      const src = readFileSync(DOCS, 'utf8');
      expect(count(QUOTED, src)).toBe(1);
      expect(count(HOST, src)).toBe(1);
      const start = src.indexOf('\nfunction githubUrlAt(');
      const end = src.indexOf('\n}\n', start);
      expect(start).toBeGreaterThan(0);
      expect(end).toBeGreaterThan(start);
      expect(count(QUOTED, src.slice(start, end))).toBe(1);
    });

    it('where both builders answer ok, their URLs differ only in the at segment', () => {
      const wrong: string[] = [];
      let compared = 0;
      for (const side of SIDES) for (const relation of RELATIONS) for (const via of VIAS) for (const t of TARGET_NAMES) {
        const ref = refOf(side, relation, via);
        const blob = docsP.githubBlobUrl(NAMED, ref, TARGETS[t]);
        const perma = docsP.githubPermalink(NAMED, ref, COMMIT, TARGETS[t]);
        if (!blob.ok || !perma.ok) continue;
        compared += 1;
        const a = blob.url.replace('/ws/a%20b', '/<at>');
        const b = perma.url.replace(`/${COMMIT}`, '/<at>');
        if (a !== b) wrong.push(`${side} ${relation} ${via} ${t}: ${blob.url} vs ${perma.url}`);
      }
      expect(wrong).toEqual([]);
      // Both link: a via that is not a local default, a relation that is not local-only, a committed target, and
      // the permalink's link row (origin side: 6 relations; local side: equal and local-behind).
      expect(compared).toBe(6 * (6 + 2) * 5);
    });
  });

  describe('the repo and root targets (M3.18)', () => {
    it('repo gives /blob/<at>/<repoPath> and root gives /tree/<at>, in both builders', () => {
      const main = refOf('origin', 'equal', 'default:origin-main', 'main');
      expect(docsP.githubBlobUrl(NAMED, main, TARGETS.repo)).toEqual({ ok: true, url: `${GH}/blob/main/README.md`, note: null });
      expect(docsP.githubBlobUrl(NAMED, main, TARGETS.root)).toEqual({ ok: true, url: `${GH}/tree/main`, note: null });
      expect(docsP.githubPermalink(NAMED, main, COMMIT, TARGETS.repo))
        .toEqual({ ok: true, url: `${GH}/blob/${COMMIT}/README.md`, commit: COMMIT });
      expect(docsP.githubPermalink(NAMED, main, COMMIT, TARGETS.root))
        .toEqual({ ok: true, url: `${GH}/tree/${COMMIT}`, commit: COMMIT });
    });

    it('a repo path is encoded segment by segment, its slashes kept', () => {
      const t: Target = { kind: 'repo', repoPath: 'sub dir/a#b?.md' };
      expect(docsP.githubBlobUrl(NAMED, refOf('origin', 'equal', 'origin', 'ws/a#1'), t))
        .toEqual({ ok: true, url: `${GH}/blob/ws/a%231/sub%20dir/a%23b%3F.md`, note: null });
      expect(docsP.githubPermalink(NAMED, ORIGIN_EQUAL, COMMIT, t))
        .toEqual({ ok: true, url: `${GH}/blob/${COMMIT}/sub%20dir/a%23b%3F.md`, commit: COMMIT });
    });

    it('a repo or root target is never uncommitted: only a leaf carries that flag', () => {
      for (const relation of ['local-ahead', 'unmeasured'] as const) {
        const ref = refOf('local', relation, 'local');
        expect(docsP.githubBlobUrl(NAMED, ref, TARGETS.repo), relation)
          .toEqual({ ok: true, url: `${GH}/blob/ws/a%20b/README.md`, note: 'may-differ' });
        expect(docsP.githubBlobUrl(NAMED, ref, TARGETS.root), relation)
          .toEqual({ ok: true, url: `${GH}/tree/ws/a%20b`, note: 'may-differ' });
      }
    });
  });
});

// The docs-log caps (refinement (e); rich-docs spec G4, M9.7). The wire cap is ccd's final guard on the framed answer,
// so the case below measures a worst-case answer the way ccd frames one (`line_of`, then `framed_len` in ccd's embedded
// Docs helper: compact JSON as UTF-8, then JSON-encoded once more as one string inside the agent's frame).
describe('the docs-log caps and the framed size of a worst-case history answer (docs W5b-1)', () => {
  it('holds the four caps at 100 entries, 200 and 100 code points, and 131 072 framed bytes', () => {
    expect(DOCS_LOG_MAX_ENTRIES).toBe(100);
    expect(DOCS_LOG_SUBJECT_MAX_CHARS).toBe(200);
    expect(DOCS_LOG_AUTHOR_MAX_CHARS).toBe(100);
    expect(DOCS_LOG_MAX_WIRE_BYTES).toBe(131072);
  });

  /** ccd's `framed_len(line_of(obj))`: the compact line, JSON-encoded once more as a string, in UTF-8 bytes. */
  const framedLen = (obj: unknown): number => Buffer.byteLength(JSON.stringify(JSON.stringify(obj)), 'utf8');

  /** The worst-case answer: the cap's 100 entries, each with a subject and an author at their cap in `ch`, a full
   *  1 KiB path, the longest section slug and a `hex`-long object name (40 for sha1, 64 for sha256). */
  const worst = (ch: string, hex: number): DocsLogOk => {
    const longest = [...DOC_SECTION_SLUGS].sort((a, b) => b.length - a.length)[0]!;
    const entry = (): DocsLogEntry => ({
      sha: 'a'.repeat(hex), parent: 'b'.repeat(hex), date: '2026-11-15T10:20:30+01:00',
      author: ch.repeat(DOCS_LOG_AUTHOR_MAX_CHARS), subject: ch.repeat(DOCS_LOG_SUBJECT_MAX_CHARS),
    });
    return {
      v: 1, verb: 'docs-log', ok: true, elapsedMs: 30000, commit: 'c'.repeat(hex), section: longest,
      path: 'p'.repeat(DOCS_PATH_MAX_BYTES), entries: Array.from({ length: DOCS_LOG_MAX_ENTRIES }, entry), truncated: false,
    };
  };

  /** THE ESTIMATE, written out so no figure is hand-picked. The framed answer is the outer frame's two quotes, plus the
   *  compact line, plus one more byte for every `"` in it (a quote is 1 byte raw and 2 once the line is a JSON string).
   *  The line is the wrapper (every field but the entries) plus the entries: 100 of them, 99 commas between. One entry
   *  is `{"sha":S,"parent":P,"date":D,"author":A,"subject":U}`: 2 braces, 4 commas, 5 colons, 26 key letters, the two
   *  object names (2 * hex), the 25-byte date and the two texts at `textBytes`, with 20 quotes (10 around the five
   *  keys, 10 around the five values) that cost one more byte each when framed. The wrapper is counted from the
   *  string `wrapperLine` below (ASCII only, so its length is its bytes), each of its quotes counted the same way. */
  const estimate = (hex: number, textBytes: number): number => {
    const entry = 2 + 4 + 5 + 26 + 2 * hex + 25 + textBytes + 2 * 20;
    const wrapperLine = '{"v":1,"verb":"docs-log","ok":true,"elapsedMs":30000,"commit":"' + 'c'.repeat(hex)
      + '","section":"product-design","path":"' + 'p'.repeat(DOCS_PATH_MAX_BYTES) + '","entries":[],"truncated":false}';
    const wrapper = wrapperLine.length + (wrapperLine.match(/"/g) ?? []).length;
    return 2 + wrapper + DOCS_LOG_MAX_ENTRIES * entry + (DOCS_LOG_MAX_ENTRIES - 1);
  };

  // The two character sets: a CJK ideograph (3 bytes in UTF-8) and an emoji (4 bytes). The texts are at their code-point
  // caps, so textBytes is 300 code points of the set's width.
  const THREE = '\u4e2d';
  const FOUR = '\u{1F600}';
  const TEXT = DOCS_LOG_SUBJECT_MAX_CHARS + DOCS_LOG_AUTHOR_MAX_CHARS;

  it.each([[40, 'sha1'], [64, 'sha256']] as const)('the estimate equals the measured framed size of the answer (%s, %s)', (hex, _name) => {
    expect(framedLen(worst(THREE, hex))).toBe(estimate(hex, TEXT * 3));
    expect(framedLen(worst(FOUR, hex))).toBe(estimate(hex, TEXT * 4));
  });

  it.each([[40, 'sha1'], [64, 'sha256']] as const)(
    'a worst-case history in three-byte characters fits the wire cap, and in four-byte characters it does not (%s, %s)',
    (hex, _name) => {
      // Measured with a 1 KiB path and the longest section: about 109 500 (sha1) and 114 300 (sha256) in three-byte
      // characters, about 139 500 and 144 300 in four-byte ones, against the 131 072 cap.
      expect(framedLen(worst(THREE, hex))).toBeLessThanOrEqual(DOCS_LOG_MAX_WIRE_BYTES);
      expect(framedLen(worst(FOUR, hex)), 'four-byte text answers too-many-entries, never a list').toBeGreaterThan(DOCS_LOG_MAX_WIRE_BYTES);
    });
});

// ===== X2 P1 Task P1.1: range ceilings and vocabulary (X2 spec section 4.3; plan Task P1.1) =====
// Each ceiling is one constant in shared/docs.ts, its own integer literal (the caps block's rule), at the value the
// spec's table and the plan's Global Constraints give. DOCS_RANGE_PREPARE_BUDGET_MS is set from lab RANGE-L1 (the
// plan's Results). An import declaration is hoisted, so this one may sit at the end of the file.
import * as docsR from '../../shared/docs.js';
describe('X2 P1: the range ceilings, the stat pin and the range wire types', () => {
  const RANGE_CEILINGS = {
    DOCS_RANGE_FRAME_BYTES: 524288,
    DOCS_RANGE_MAX_BYTES: 67108864,
    DOCS_PDF_INLINE_MAX_BYTES: 4194304,
    DOCS_IMAGE_VIEW_MAX_PIXELS: 67108864,
    DOCS_IMAGE_VIEW_MAX_SIDE: 16384,
    DOCS_RANGE_PREPARE_BUDGET_MS: 10000,
  } as const;

  it('range ceilings are their own literals: each holds its spec value, declared once as an integer literal, never an alias', () => {
    const src = readFileSync(DOCS, 'utf8');
    for (const [name, value] of Object.entries(RANGE_CEILINGS)) {
      expect((docsR as Record<string, unknown>)[name], name).toBe(value);
      const decl = src.match(new RegExp(`^export const ${name} = (.+);$`, 'm'));
      expect(decl, `${name} is declared on one line`).not.toBeNull();
      expect(decl![1], `${name} is an integer literal, not an alias of another constant`).toMatch(/^[1-9][0-9]*$/);
      expect(src.match(new RegExp(`\\bexport const ${name}\\b`, 'g'))?.length, `${name} is declared once`).toBe(1);
    }
  });

  it('a base64 frame plus the envelope fits the show guard; the range ceiling is a whole number of frames, and above the ccd ceiling, which stays 4 MiB', () => {
    expect(4 * Math.ceil(docsR.DOCS_RANGE_FRAME_BYTES / 3) + docsR.DOCS_ENVELOPE_RESERVE).toBeLessThanOrEqual(docsR.DOCS_MAX_ANSWER_BYTES);
    expect(docsR.DOCS_RANGE_FRAME_BYTES).toBeLessThan(docsR.DOCS_MAX_DOC_BYTES);
    expect(docsR.DOCS_RANGE_MAX_BYTES).toBeGreaterThan(DOCS_MAX_FILE_BYTES);
    expect(DOCS_MAX_FILE_BYTES).toBe(4194304);
    expect(docsR.DOCS_RANGE_MAX_BYTES % docsR.DOCS_RANGE_FRAME_BYTES).toBe(0);
  });

  it('statPin: a whole byte count and a decimal mtimeNs give a stat pin', () => {
    expect(docsR.statPin(5242880, '1795125141216123456')).toEqual({ kind: 'stat', size: 5242880, mtimeNs: '1795125141216123456' });
    expect(docsR.statPin(0, '0')).toEqual({ kind: 'stat', size: 0, mtimeNs: '0' });
    expect(docsR.statPin(Number.MAX_SAFE_INTEGER, '9'.repeat(19))).toEqual({ kind: 'stat', size: Number.MAX_SAFE_INTEGER, mtimeNs: '9'.repeat(19) });
  });

  it('statPin: an absent, empty or non-decimal mtimeNs, or a size that is not a whole byte count, gives null', () => {
    expect(docsR.statPin(10, undefined)).toBeNull();
    for (const bad of ['', '-1', '1.5', '01', ' 1', '1e9', '0x10', '1'.repeat(20), '١٢٣',
      123 as unknown as string, ['123'] as unknown as string]) {
      expect(docsR.statPin(10, bad), JSON.stringify(bad)).toBeNull();
    }
    for (const size of [null, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(docsR.statPin(size, '123'), String(size)).toBeNull();
    }
  });

  it('the range wire types hold canned answers, and each survives the wire as JSON unchanged', () => {
    const prepared: docsR.DocsRangePrepared = { snapshot: 's'.repeat(32), size: 5242880, digest: 'd'.repeat(64) };
    const frame: docsR.DocsRangeFrame = { snapshot: 's'.repeat(32), offset: 0, bytesB64: 'AA==', digest: 'e'.repeat(64), total: 5242880 };
    const pins: docsR.DocsRangePin[] = [
      { kind: 'blob', sha: 'b'.repeat(40) }, { kind: 'fp', sha: 'f'.repeat(64) }, { kind: 'stat', size: 1, mtimeNs: '2' },
    ];
    const draft: NonNullable<docsR.DocsEntry['draft']> = {
      state: 'modified', kind: 'file', size: 5242880, fp: null, trust: 'status', mtimeNs: '1795125141216123456',
    };
    expect(JSON.parse(JSON.stringify({ prepared, frame, pins, draft }))).toEqual({ prepared, frame, pins, draft });
  });

  // X2 P1 Task P1.5 (spec 4.3, "The overlay cap"): a draft above the hash ceiling opens through its snapshot.
  const MTIME = '1795125141216123456';
  const HOLDER: docsR.DraftsFacts = {
    state: 'holder', branch: 'ws/a', worktree: { path: '/srv/worktrees/demo-a', head: 'c'.repeat(40), class: 'workspace' },
    baseEqual: true, base: null, caveats: [], opaque: [],
  };
  const bigDraft = (size: number, mtimeNs: string | undefined, state: 'modified' | 'untracked' = 'modified'): docsR.DocsEntry => ({
    section: 'specs', path: '2026-01-01-big.md',
    committed: state === 'untracked' ? null : { kind: 'file', blob: 'b'.repeat(40), size: 1000 },
    draft: { state, kind: 'file', size, fp: null, trust: 'status', ...(mtimeNs === undefined ? {} : { mtimeNs }) },
  });

  it('entryView: a 5 MiB draft opens through its snapshot', () => {
    expect(docsR.entryView(bigDraft(5242880, MTIME), HOLDER, 'ref')).toEqual({
      listed: true, opens: 'draft', badge: 'modified', withheld: null, offersCommitted: true, committedKind: 'file',
      pin: { kind: 'stat', size: 5242880, mtimeNs: MTIME },
    });
    expect(docsR.entryView(bigDraft(docsR.DOCS_RANGE_MAX_BYTES, MTIME, 'untracked'), HOLDER, 'ref')).toMatchObject({
      opens: 'draft', badge: 'new', pin: { kind: 'stat', size: docsR.DOCS_RANGE_MAX_BYTES, mtimeNs: MTIME },
    });
  });

  it('entryView: a 65 MiB draft stays withheld too-large', () => {
    expect(docsR.entryView(bigDraft(docsR.DOCS_RANGE_MAX_BYTES + 1, MTIME), HOLDER, 'ref')).toEqual({
      listed: true, opens: 'committed', badge: 'withheld', withheld: 'too-large', offersCommitted: false, committedKind: 'file',
      pin: { kind: 'blob', sha: 'b'.repeat(40) },
    });
    expect(docsR.entryView(bigDraft(68157440, MTIME, 'untracked'), HOLDER, 'ref')).toMatchObject({ opens: 'none', withheld: 'too-large', pin: null });
  });

  it('entryView: a draft without mtimeNs stays withheld (an older ccd)', () => {
    for (const m of [undefined, '', '-1', 'x']) {
      expect(docsR.entryView(bigDraft(5242880, m), HOLDER, 'ref'), String(m)).toMatchObject({ badge: 'withheld', withheld: 'too-large' });
    }
  });

  it('entryView: the default view never opens a stat-pinned draft', () => {
    expect(docsR.entryView(bigDraft(5242880, MTIME), HOLDER, 'default')).toMatchObject({ opens: 'committed', badge: null, pin: { kind: 'blob' } });
  });

  it('docListPinKey: the one key of a listing pin; a stat-pinned draft is keyed by docsRangePinText\'s stat form, never as a fingerprint (X2 P1, review F2)', () => {
    const place = { kind: 'draft', branch: 'ws/a', head: 'a'.repeat(40), section: 'specs', path: 'a.md' } as const;
    const stat = { size: 5242880, mtimeNs: MTIME };
    const key = docsR.docListPinKey({ ...place, fp: null, stat });
    expect(key).toContain(docsR.docsRangePinText({ kind: 'stat', ...stat }));
    expect(key).not.toBe(docsR.docListPinKey({ ...place, fp: 'f'.repeat(64), stat }));
    expect(docsR.docListPinKey({ ...place, fp: 'f'.repeat(64) })).toContain('f'.repeat(64));
    expect(docsR.docListPinKey({ kind: 'committed', commit: 'c'.repeat(40), servedRef: 'refs/remotes/origin/main', section: 'specs', path: 'a.md' }))
      .toContain('c'.repeat(40));
  });
});

// ===== X2 P2.3: the outside-folder grammar, wire kinds and URLs (spec 2026-11-18 section 4.1 and 7) =====
describe('outside folders (L0)', () => {
  const FP = 'c'.repeat(64);

  it('DOCS_FOLDER_LABEL_RE is the anchored matcher of DOCS_FOLDER_LABEL_RE_BODY, with no state between calls', () => {
    expect(docsR.DOCS_FOLDER_LABEL_RE_BODY).toBe('[a-z0-9][a-z0-9-]{0,31}');
    expect(docsR.DOCS_FOLDER_LABEL_RE.flags).not.toMatch(/[gy]/);
    for (const ok of ['a', '9', 'team-a', 'a'.repeat(32)]) expect(docsR.DOCS_FOLDER_LABEL_RE.test(ok), ok).toBe(true);
    for (const bad of ['', '-a', '.a', 'a.b', 'a/b', 'A', 'a b', 'a\n', 'a'.repeat(33), '..']) {
      expect(docsR.DOCS_FOLDER_LABEL_RE.test(bad), JSON.stringify(bad)).toBe(false);
    }
    expect(docsR.DOCS_FOLDER_LABEL_RE.test('a')).toBe(true);
    expect(docsR.DOCS_FOLDER_LABEL_RE.test('a')).toBe(true);
  });

  it('the folder failure words are ccd\'s, the two gate words are the server\'s, and the verbs name both folder verbs', () => {
    for (const w of ['bad-label', 'absent', 'not-a-directory', 'foreign-owner', 'protected', 'unreadable', 'label-exists', 'unknown-folder'] as const) {
      expect(docsR.DOCS_FAILURES[w], w).toBe('ccd');
    }
    for (const w of ['auth-off', 'unauthenticated'] as const) expect(docsR.DOCS_FAILURES[w], w).toBe('server');
    expect(docsR.DOCS_VERBS).toEqual(expect.arrayContaining(['docs-folder', 'docs-folder-read']));
  });

  it('the entry kinds are the seven ccd lists, derived from the type', () => {
    expect([...docsR.DOCS_FOLDER_ENTRY_KINDS].sort())
      .toEqual(['file', 'foreign-owner', 'hardlink', 'other-device', 'special', 'symlink', 'unreadable']);
  });

  it('docsApi builds the seven doors\' URLs, each label through encodeURIComponent, and the paths URL once', () => {
    expect(docsR.docsApi.folders()).toBe('/api/docs-folders');
    expect(docsR.docsApi.folderPaths()).toBe('/api/docs-folders/paths');
    expect(docsR.docsApi.folderAdd()).toBe('/api/docs-folders');
    expect(docsR.docsApi.folderRemove('team-a')).toBe('/api/docs-folders/team-a');
    expect(docsR.docsApi.folderRemove('a/b')).toBe('/api/docs-folders/a%2Fb');
    expect(docsR.docsApi.folderTree('notes')).toBe('/api/docs-folders/notes/tree');
    expect(docsR.docsApi.folderFile('notes', 'specs', 'a/b c.md', FP)).toBe(`/api/docs-folders/notes/file?section=specs&path=a%2Fb%20c.md&fp=${FP}`);
    expect(docsR.docsApi.folderRangePrepare('notes', 'plans', 'a.md', { kind: 'fp', sha: FP }))
      .toBe(`/api/docs-folders/notes/range?section=plans&path=a.md&pin=${encodeURIComponent('fp:' + FP)}&prepare=1`);
    expect(docsR.docsApi.folderRangeFrame('notes', 'plans', 'a.md', { kind: 'stat', size: 3, mtimeNs: '4' }, 'e'.repeat(32), 5, 6))
      .toBe(`/api/docs-folders/notes/range?section=plans&path=a.md&pin=${encodeURIComponent('stat:3:4')}&snapshot=${'e'.repeat(32)}&offset=5&length=6`);
  });
});

// ===== W96 build 2, Task 2.1: the programme read's L0 vocabulary (design 2026-12-03 sections 5.2, 5.3 and 5.6) =====
// The wire types, the six caps, the six failure words (their table rows are above), the facts port's default and the one
// URL builder. Every runtime list is derived from its type, so a case compares a list with the members the design names.
describe('W96 the programme read\'s vocabulary', () => {
  it('the six caps each hold their own value (design 5.6)', () => {
    expect({
      DOCS_PROGRAMME_LEDGER_MAX_BYTES: docsR.DOCS_PROGRAMME_LEDGER_MAX_BYTES,
      DOCS_PROGRAMME_MAX_LINKS: docsR.DOCS_PROGRAMME_MAX_LINKS,
      DOCS_PROGRAMME_MAX_ENTRIES: docsR.DOCS_PROGRAMME_MAX_ENTRIES,
      DOCS_PROGRAMME_MAX_KEY: docsR.DOCS_PROGRAMME_MAX_KEY,
      DOCS_PROGRAMME_MAX_LOOKUPS: docsR.DOCS_PROGRAMME_MAX_LOOKUPS,
      DOCS_PROGRAMME_TITLE_MAX_CHARS: docsR.DOCS_PROGRAMME_TITLE_MAX_CHARS,
    }).toEqual({
      DOCS_PROGRAMME_LEDGER_MAX_BYTES: 2097152,
      DOCS_PROGRAMME_MAX_LINKS: 5000,
      DOCS_PROGRAMME_MAX_ENTRIES: 500,
      DOCS_PROGRAMME_MAX_KEY: 50,
      DOCS_PROGRAMME_MAX_LOOKUPS: 8,
      DOCS_PROGRAMME_TITLE_MAX_CHARS: 200,
    });
  });

  it('the six words are the server\'s, sit together after the sign-in pair, and carry their retry classes', () => {
    const SIX = ['bad-programme', 'no-such-programme', 'no-ledger', 'programme-elsewhere', 'ledger-too-large',
      'programme-unmeasured'] as const;
    const words = Object.keys(docsR.DOCS_FAILURES);
    expect(words.slice(words.indexOf('unauthenticated') + 1)).toEqual([...SIX]);
    for (const w of SIX) expect(docsR.DOCS_FAILURES[w], w).toBe('server');
    expect(SIX.map((w) => docsR.DOCS_FAILURE_RETRY[w])).toEqual(['none', 'manual', 'manual', 'none', 'none', 'auto']);
    for (const w of SIX) expect(docsR.DOCS_CCD_FAILURES, `ccd never prints ${w}`).not.toContain(w);
  });

  it('a failure context names the project of programme-elsewhere and the why, branch, size and cap of the other words', () => {
    const ctx: docsR.DocsFailureContext = { project: 'project-a', why: 'branch', branch: 'ws/a', size: 3, cap: 2 };
    const body: docsR.DocsFailureBody = { ok: false, failure: 'programme-elsewhere', ...ctx };
    expect(body.project).toBe('project-a');
  });

  it('DOCS_PROGRAMME_WHERE_WORDS lists the seven where words in the design\'s order, derived from the type', () => {
    expect(docsR.DOCS_PROGRAMME_WHERE_WORDS)
      .toEqual(['list-ref', 'default', 'unchecked', 'branch', 'default-carries', 'nowhere', 'unmeasured']);
    // One value of each arm compiles, so a type word with no list entry (or a list word with no arm) is a type error here.
    const arms: Record<docsR.DocsProgrammeWhere['word'], docsR.DocsProgrammeWhere> = {
      'list-ref': { word: 'list-ref' }, default: { word: 'default' }, unchecked: { word: 'unchecked' },
      branch: { word: 'branch', branch: 'ws/a' }, 'default-carries': { word: 'default-carries' },
      nowhere: { word: 'nowhere' }, unmeasured: { word: 'unmeasured', cause: 'cut' },
    };
    expect([...docsR.DOCS_PROGRAMME_WHERE_WORDS]).toEqual(Object.keys(arms));
    // A lookup's word is a failure word or `cut`.
    const causes: docsR.DocsProgrammeLookupWord[] = ['cut', 'git-timeout', 'unsupported'];
    expect(causes).toHaveLength(3);
  });

  it('the answer\'s other word lists are derived from their types, in the design\'s order', () => {
    expect(docsR.DOCS_ON_DEFAULTS).toEqual(['yes', 'no', 'unmeasured']);
    expect(docsR.DOCS_PROGRAMME_FACTS_WORDS).toEqual(['not-asked', 'recorded', 'unrecorded', 'unreadable', 'unavailable']);
    expect(docsR.DOCS_PROGRAMME_KEY_FROMS).toEqual(['heading', 'fallback', 'none', 'unmeasured']);
    expect(docsR.DOCS_PROGRAMME_PINS).toEqual(['not-needed', 'used', 'none', 'refused', 'unmeasured']);
    expect(docsR.DOCS_PROGRAMME_DROP_WORDS).toEqual(['bad-section', 'bad-path']);
  });

  it('the answer types compose: an entry, the ok body and the 200 wrapper', () => {
    const entry: docsR.DocsProgrammeEntry = {
      section: 'specs', path: 'a.md', title: null, titleFrom: 'file', key: false, keyRank: null,
      where: { word: 'default' }, onDefault: 'yes',
    };
    const ok: docsR.DocsProgrammeOk = {
      project: 'project-a', slug: 'slug-a', facts: 'recorded',
      ledger: { path: 'programs/slug-a.md', served: 'refs/remotes/origin/main', commit: 'c'.repeat(40), draft: false, onDefault: 'yes' },
      keyFrom: 'heading', pin: 'not-needed', groups: [{ group: 'Specs', entries: [entry] }], count: 1, listed: 1,
      bounded: { references: false, entries: false, lookups: 0 }, dropped: { 'bad-path': 1 },
    };
    const res: docsR.DocsProgrammeResponse = { ok: true, programme: ok, cacheAgeMs: null };
    expect(res.programme.groups[0]?.entries[0]?.section).toBe('specs');
  });

  it('the facts port answers unavailable by default, and the default is frozen', () => {
    expect(docsR.DOCS_PROGRAMME_FACTS_UNAVAILABLE).toEqual({ state: 'unavailable' });
    expect(Object.isFrozen(docsR.DOCS_PROGRAMME_FACTS_UNAVAILABLE)).toBe(true);
    const answers: docsR.DocsProgrammeFactsAnswer[] = [
      { state: 'recorded', homeProject: null, specPath: null }, { state: 'unrecorded' }, { state: 'unreadable' },
      docsR.DOCS_PROGRAMME_FACTS_UNAVAILABLE,
    ];
    expect(answers.map((a) => a.state)).toEqual(['recorded', 'unrecorded', 'unreadable', 'unavailable']);
  });

  it('docsApi.programme writes the slug first and the ref only when there is one, each through encodeURIComponent', () => {
    expect(docsR.docsApi.programme('demo', 'slug-a', null)).toBe('/api/docs/demo/programme?slug=slug-a');
    expect(docsR.docsApi.programme('demo', 'slug-a', { kind: 'bare', name: 'ws/a' }))
      .toBe('/api/docs/demo/programme?slug=slug-a&ref=ws%2Fa');
    expect(docsR.docsApi.programme('demo', 'slug-a', { kind: 'qualified', ref: 'refs/remotes/origin/main' }))
      .toBe('/api/docs/demo/programme?slug=slug-a&ref=refs%2Fremotes%2Forigin%2Fmain');
    // A project and a slug that need encoding.
    expect(docsR.docsApi.programme('my proj', 'a/b+c', null)).toBe('/api/docs/my%20proj/programme?slug=a%2Fb%2Bc');
  });
});

describe('docsLookupPlace (W96 2.2): the one path gate for a section and a path', () => {
  it('admits a section and a section-relative path, the seventh section included', () => {
    expect(docsLookupPlace('specs', 'a.md')).toEqual({ ok: true, section: 'specs', path: 'a.md' });
    expect(docsLookupPlace('programs', 'a/b.md')).toEqual({ ok: true, section: 'programs', path: 'a/b.md' });
  });

  it('refuses an unknown section with bad-section, before it looks at the path', () => {
    expect(docsLookupPlace('notes', 'a.md')).toEqual({ ok: false, why: 'bad-section' });
    expect(docsLookupPlace('toString', 'a.md')).toEqual({ ok: false, why: 'bad-section' });
    expect(docsLookupPlace('notes', '../x.md')).toEqual({ ok: false, why: 'bad-section' });
  });

  it('refuses a parent step, an empty component and a leading dash with bad-path', () => {
    for (const bad of ['../x.md', 'a//b.md', '-x.md', '-a/b.md']) {
      expect(docsLookupPlace('specs', bad), bad).toEqual({ ok: false, why: 'bad-path' });
    }
  });

  it('never throws on any string, and answers either an admission or one of the two words', () => {
    const HOSTILE = ['', '\u0000', 'a\u0000b.md', 'x'.repeat(100_000), '%2e%2e', '%2e%2e/x.md', 'a\\b.md', '..\\x.md',
      '‮.md', '\ud800.md', '/abs.md', ' ', '-', '--', '\n'];
    for (const section of ['', 'specs', ...HOSTILE]) {
      for (const path of HOSTILE) {
        const answer = docsLookupPlace(section, path);
        if (answer.ok) expect(DOC_SECTION_SLUGS as readonly string[]).toContain(answer.section);
        else expect(['bad-section', 'bad-path']).toContain(answer.why);
      }
    }
  });

  it('W96-M5: a leading dash is refused whatever the rest of the path is', () => {
    for (const dashed of ['-x.md', '-', '--flag', '-a/b.md']) {
      expect(docsLookupPlace('plans', dashed), dashed).toEqual({ ok: false, why: 'bad-path' });
    }
    // A dash anywhere but first is an ordinary character.
    expect(docsLookupPlace('plans', 'a-x.md')).toEqual({ ok: true, section: 'plans', path: 'a-x.md' });
  });
});

describe('isListedDocument (W96 2.2): a path the Docs reader lists as a document', () => {
  it('is true for a markdown or html extension, in any case', () => {
    for (const listed of ['x.MD', 'y.htm', 'z.markdown', 'a.html', 'dir/b.md']) expect(isListedDocument(listed), listed).toBe(true);
  });

  it('is false for any other class, no extension, and an extension that is not the last one', () => {
    for (const other of ['w.png', 'v', 'x.md.png', '.md', 'dir/.md', 'a.pdf']) expect(isListedDocument(other), other).toBe(false);
  });
});

describe('docsBranchAddressable (W96 2.2): only a bare name is an address a link may carry', () => {
  it('is true for a bare name, which includes an origin/ name and a sha-shaped name', () => {
    expect(docsBranchAddressable('ws/x')).toBe(true);
    // `origin/x` is a bare name by the grammar: the reader serves the origin branch when no local one has that whole name.
    expect(docsBranchAddressable('origin/x')).toBe(true);
    // The name grammar cannot tell a short sha from a branch, so a short sha is a bare name.
    expect(docsBranchAddressable('abc1234')).toBe(true);
  });

  it('is false for a qualified name, HEAD, a tag ref and a name outside the grammar', () => {
    for (const no of ['refs/heads/x', 'refs/remotes/origin/x', 'refs/tags/v1', 'HEAD', '', 'bad name?', 'a..b']) {
      expect(docsBranchAddressable(no), no).toBe(false);
    }
  });
});
