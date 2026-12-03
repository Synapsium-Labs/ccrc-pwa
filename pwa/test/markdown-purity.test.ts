// The parse worker's first-party import closure stays pure (native Docs reader, W4 Task 3; design 2026-10-01 section
// 4.10 and the W4 plan's ring rule): starting from the worker-side roots, every first-party file the closure reaches
// imports only other closure files, `unified`, `remark-parse`, `remark-gfm`, `remark-rehype`, the shared Markdown library's
// renderer entry, the HTML parser `hast-util-from-html` (from `renderTree.ts` alone, X2 P6.1) and the types-only `hast`
// and `mdast`. So no first-party import brings React, react-dom, highlight.js, `../session/*`, `./api` or a stylesheet
// to the worker. The walk stops at those package names: what the allowed packages import in turn, and which entry
// of theirs the bundler picks by export condition, are not read here. That is how the DOM reached the built worker
// once (`decode-named-character-reference`'s `browser` entry, review 408's F1) while this scan stayed green; the
// guarantee for the built artefact is `markdown-worker-built.test.ts`, which loads the emitted chunk with no DOM.
// Specifiers are read from TypeScript's full parser (`ts.createSourceFile` and a walk of its tree), not by a regex and
// not by `ts.preProcessFile`, whose scanner misses `export * as ns from` and loses every import after a regex literal
// that holds a backtick. The walk takes every `import` and `export ... from` (`import type` included), `import x =
// require()`, `import('x')` type, `import()` call and `require()` call. An `import()` or `require()` whose argument is
// not a string literal, and any `import.meta.glob`, cannot be proved pure, so each is itself a violation, reported by
// file, line and column. `hast` and `mdast` have no runtime module (their only package is `@types/*`), so naming
// them can only ever be a type import. ROOTS end at `markdownWorker.ts`, the entry.
//
// The scan is not exhaustive. It reads first-party module specifiers only: a DOM global used without an import
// (`window`, `document`), `eval`, `new Function`, `importScripts`, a `require` reached through an alias, a worker or
// asset URL built with `new URL(..., import.meta.url)` and a file the closure does not resolve are not seen here, and
// the worker, which has no DOM, is where such a use would fail.
//
// The six direct dependencies the closure rests on are pinned exactly, in `package.json` and in the lock's root; the sixth
// is the HTML parser, `hast-util-from-html` (X2 P6.1), which only `renderTree.ts` may import.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ts } from '../../server/test/scan/parse';
import { describe, expect, it } from 'vitest';

const PWA = path.join(import.meta.dirname, '..');
const LIB = path.join(PWA, 'src', 'lib');
const ROOTS: readonly string[] = [
  'markdownLimits.ts', 'markdownGuard.ts', 'remarkAlerts.ts', 'markdownParse.ts', 'markdownWorker.ts',
  'readerRenderJob.ts', 'readerLimits.ts',
  // Chat's marks (chat reading Task M, D-8060): the chat profile's plugin and the recogniser table it reads.
  'chatMarks.ts', 'remarkChatMarks.ts',
  // Print and the block-boundary cutter (X2 P6.1): the render job's HTML parse, which alone imports the parser.
  'renderTree.ts', 'printAllow.ts',
  // Print mode's words (X2 P5.5): the reader's addressees and qualifiers, one set for the frame and the print render; it imports nothing.
  'readerVocabulary.ts',
  // The item profile's guard (desktop-polish wave 186): it imports nothing.
  'remarkItemGuard.ts',
  // The tracker job (X2 P5.2): the render job's chunk carries it, and it imports the rule core alone.
  'trackerLinkJob.ts',
];
/**
 * The shared kernel files the closure reaches, relative to the package: the one UTF-8 byte counter, which
 * `markdownGuard.ts` re-exports (desktop-polish server carry, row 27), and the tracker rule core (X2 P5.2, D-9183),
 * which `trackerLinkJob.ts` imports and which is split from `shared/docsTracker.ts` so that it can. Both import
 * nothing, so they add no specifier. And the section line check (section comments SC4, D-9238), which `renderTree.ts`'s
 * headings job imports and which is split from `shared/docComments.ts` so that it can, with the one file it imports,
 * `shared/unprintable.ts` (its `stripLine`), which imports nothing.
 */
const SHARED_FILES: readonly string[] = [
  '../shared/utf8.ts', '../shared/docsTrackerRule.ts', '../shared/docHeadingLines.ts', '../shared/unprintable.ts',
];
const ALLOWED_PACKAGES: ReadonlySet<string> = new Set([
  'unified', 'remark-parse', 'remark-gfm', 'remark-rehype', 'hast', 'mdast', '@synapsium-labs/pinax-lib/render',
  'hast-util-from-html',
]);
/** The one closure file that may import the HTML parser (X2 P6.1): the render job's own parse of the library's output. */
const PARSER_HOME = 'src/lib/renderTree.ts';

/** The file a relative specifier names, or `undefined` when no `.ts`/`.tsx` file answers it. */
function resolveRelative(from: string, spec: string): string | undefined {
  const base = path.resolve(path.dirname(from), spec);
  // A `shared/` file names a sibling as `./x.js`, as the server's module resolution needs, and TypeScript reads it as `./x.ts`
  // (`shared/docHeadingLines.ts`'s import of `./unprintable.js`, SC4); so does this walk.
  const fromJs = base.endsWith('.js') ? [`${base.slice(0, -3)}.ts`] : [];
  return [...fromJs, `${base}.ts`, `${base}.tsx`, base, path.join(base, 'index.ts')]
    .find((p) => /\.tsx?$/.test(p) && existsSync(p));
}

/** What one module's source names: every specifier it loads, and every use it cannot prove pure. */
interface ModuleScan {
  specs: string[];
  unprovable: string[];
}

const GLOB_NAMES: ReadonlySet<string> = new Set(['glob', 'globEager']);

/**
 * Reads one module with TypeScript's full parser and walks every node: each `import` and `export ... from`
 * specifier (`export * as ns from` and `import type` included), `import x = require()`, `import('x')` types, and every
 * `import()` and `require()` call. A call whose argument is not a string literal, and any `import.meta.glob`, cannot be
 * proved pure, so each is reported under its line and column in `unprovable`. With `runtimeOnly`, a whole-declaration
 * `import type` or `export type ... from` and an `import('x')` type are skipped: they load nothing when the code runs (a
 * named `{ type X }` inside a value import still counts, as the import statement stays). The worker's cases never pass it.
 */
function scanModule(source: string, fileName: string, runtimeOnly = false): ModuleScan {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false,
    fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const specs: string[] = [];
  const unprovable: string[] = [];
  const literal = (n: ts.Node | undefined): string | undefined =>
    n !== undefined && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : undefined;
  const refuse = (n: ts.Node, what: string): void => {
    const { line, character } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
    unprovable.push(`${line + 1}:${character + 1}: ${what}`);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const typeOnly = ts.isImportDeclaration(node) ? node.importClause?.isTypeOnly === true : node.isTypeOnly;
      const spec = literal(node.moduleSpecifier);
      if (spec !== undefined && !(runtimeOnly && typeOnly)) specs.push(spec);
    } else if (ts.isImportEqualsDeclaration(node)) {
      if (ts.isExternalModuleReference(node.moduleReference)) {
        const spec = literal(node.moduleReference.expression);
        if (spec !== undefined) specs.push(spec);
      }
    } else if (ts.isImportTypeNode(node)) {
      const spec = ts.isLiteralTypeNode(node.argument) ? literal(node.argument.literal) : undefined;
      if (spec !== undefined && !runtimeOnly) specs.push(spec);
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const kind = callee.kind === ts.SyntaxKind.ImportKeyword ? 'import()'
        : ts.isIdentifier(callee) && callee.text === 'require' ? 'require()' : undefined;
      if (kind !== undefined) {
        const spec = literal(node.arguments[0]);
        if (spec !== undefined) specs.push(spec);
        else refuse(node, `${kind} with an argument that is not a string literal`);
      }
    } else if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const base = node.expression;
      const member = ts.isPropertyAccessExpression(node) ? node.name.text : literal(node.argumentExpression);
      if (ts.isMetaProperty(base) && base.keywordToken === ts.SyntaxKind.ImportKeyword
        && member !== undefined && GLOB_NAMES.has(member)) refuse(node, `import.meta.${member}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { specs, unprovable };
}

/**
 * Walks the closure from ROOTS: the files reached, and every specifier that is neither a closure file nor allowed.
 * `read` answers a file's source (the real file by default; a case passes a reader that appends to one). `runtimeOnly`
 * is `scanModule`'s: only the edges that load a module when the code runs.
 */
function closure(read: (file: string) => string = (f) => readFileSync(f, 'utf8'), roots: readonly string[] = ROOTS, allowed: ReadonlySet<string> = ALLOWED_PACKAGES, runtimeOnly = false): { files: string[]; refused: string[] } {
  const seen = new Set<string>();
  const refused: string[] = [];
  const todo = roots.map((r) => path.join(LIB, r));
  while (todo.length > 0) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const rel = path.relative(PWA, file).split(path.sep).join('/');
    const scan = scanModule(read(file), file, runtimeOnly);
    for (const u of scan.unprovable) refused.push(`${rel}:${u}`);
    for (const spec of scan.specs) {
      if (spec.startsWith('.')) {
        const target = resolveRelative(file, spec);
        if (target === undefined) refused.push(`${rel}: ${spec}`);
        else todo.push(target);
      } else if (!allowed.has(spec)) refused.push(`${rel}: ${spec}`);
    }
  }
  return { files: [...seen].map((f) => path.relative(PWA, f).split(path.sep).join('/')).sort(), refused };
}

/** A specifier naming the section line check, written with or without its extension (review 4659 A3: an importer written
 *  `…/docHeadingLines.js` must count as one). */
const HEADING_LINES_SPEC = /(^|\/)docHeadingLines(\.[cm]?[jt]sx?)?$/;

describe('the parse worker closure', () => {
  const { files, refused } = closure();

  it('is exactly the worker-side lib files and the shared byte counter', () => {
    expect(files).toEqual([...ROOTS.map((r) => `src/lib/${r}`), ...SHARED_FILES].sort());
  });

  it('imports nothing outside the closure but unified, the three remark plugins and the hast/mdast types', () => {
    expect(refused).toEqual([]);
  });

  it('the HTML parser is imported by renderTree.ts alone (X2 P6.1)', () => {
    const importers = files.filter((f) => scanModule(readFileSync(path.join(PWA, f), 'utf8'), f).specs.includes('hast-util-from-html'));
    expect(importers).toEqual([PARSER_HOME]);
  });

  it('the tracker rule core imports nothing, and only the tracker job in the closure imports it (X2 P5.2)', () => {
    const RULE_CORE = '../shared/docsTrackerRule.ts';
    expect(scanModule(readFileSync(path.join(PWA, RULE_CORE), 'utf8'), RULE_CORE)).toEqual({ specs: [], unprovable: [] });
    const importers = files.filter((f) => f.startsWith('src/') && scanModule(readFileSync(path.join(PWA, f), 'utf8'), f)
      .specs.some((s) => /(^|\/)docsTrackerRule$/.test(s)));
    expect(importers).toEqual(['src/lib/trackerLinkJob.ts']);
  });

  it('the section line check imports only unprintable.ts, and only the tree renderer in the closure imports it (section comments SC4)', () => {
    const CHECK = '../shared/docHeadingLines.ts';
    expect(scanModule(readFileSync(path.join(PWA, CHECK), 'utf8'), CHECK)).toEqual({ specs: ['./unprintable.js'], unprovable: [] });
    const importers = files.filter((f) => f.startsWith('src/') && scanModule(readFileSync(path.join(PWA, f), 'utf8'), f)
      .specs.some((s) => HEADING_LINES_SPEC.test(s)));
    expect(importers).toEqual([PARSER_HOME]);
  });

  it('the line check\'s importer match takes a specifier with or without its extension (review 4659 A3)', () => {
    for (const s of ['../shared/docHeadingLines', '../../shared/docHeadingLines.js', './docHeadingLines.ts', 'docHeadingLines.mjs']) {
      expect(HEADING_LINES_SPEC.test(s), s).toBe(true);
    }
    for (const s of ['../shared/docHeadingLinesX', '../shared/myDocHeadingLines.js', '../shared/docHeadingLines.json']) {
      expect(HEADING_LINES_SPEC.test(s), s).toBe(false);
    }
  });
});

// The comment composer's words module is L1, and an L1 module loads no fetch adapter (`server/test/rings/pwa-rings.test.ts`'s
// rule, which reads direct edges only). Review 4647 F7 found it reaching `lib/api.ts` through the passkey module for the
// four-line base64url encoder; the encoder moved to `lib/base64url.ts`, a pure module. This walk is the closure walk above, from
// the words module, over the edges that load a module at run time (a whole `import type` loads nothing: `docs/failures.ts`
// names the adapter's error type that way), so it is red on any runtime path back to the adapter, direct or not.
describe('the comment words module never reaches the fetch adapter (section comments, review 4647 F7)', () => {
  const WORDS = '../docs/comments/commentWords.ts';
  /** What the walk from the words module cannot follow, named one by one (review 4659 A3): a bare package outside the worker's
   *  allowed set, or a relative name the walk cannot map to a `.ts` file. Each stops the walk there, so an entry nobody named
   *  could hide a runtime path back to the adapter; a new one fails the case below until it is read and named here. The two
   *  named are `shared/*.mjs` modules, which import no `pwa/` file (the shared `.mjs` carve-out allows `node:` modules only). */
  const WORDS_REFUSED_NAMED: readonly string[] = ['../shared/api.ts: ./injected-prompts.mjs', '../shared/docs.ts: ./redact.mjs'];

  it('commentWords.ts\'s runtime import closure does not hold lib/api.ts', () => {
    const { files, refused } = closure(undefined, [WORDS], ALLOWED_PACKAGES, true);
    expect(files, 'the walk did not start at the words module, so this case would prove nothing').toContain('src/docs/comments/commentWords.ts');
    expect(files).toContain('src/lib/base64url.ts');
    expect(files.filter((f) => f === 'src/lib/api.ts')).toEqual([]);
    expect([...refused].sort(), 'the walk stopped at an import nobody named, which could hide a path to lib/api.ts').toEqual(WORDS_REFUSED_NAMED);
  });

  it('a relative import the walk cannot map, planted in the words module, is refused, so the case above goes red', () => {
    const words = path.join(LIB, WORDS);
    const planted = (file: string): string => {
      const real = readFileSync(file, 'utf8');
      return file === words ? `${real}\nimport { plantedHop } from './plantedHop.mjs';\nexport const plantedUse = plantedHop;\n` : real;
    };
    const { refused } = closure(planted, [WORDS], ALLOWED_PACKAGES, true);
    expect(refused).toContain("src/docs/comments/commentWords.ts: ./plantedHop.mjs");
    expect([...refused].sort()).not.toEqual(WORDS_REFUSED_NAMED);
  });
});

const PINS: Readonly<Record<string, string>> = {
  'hast-util-from-html': '2.1.0',
  'hast-util-to-jsx-runtime': '2.3.7',
  'html-url-attributes': '3.0.1',
  'remark-parse': '11.0.0',
  'remark-rehype': '11.1.2',
  unified: '11.0.5',
};

describe('the six direct dependencies are pinned exactly', () => {
  const pkg = JSON.parse(readFileSync(path.join(PWA, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  const lock = JSON.parse(readFileSync(path.join(PWA, 'package-lock.json'), 'utf8')) as {
    packages: Record<string, { version?: string; dependencies?: Record<string, string> }>;
  };

  it.each(Object.entries(PINS))('%s is %s in package.json, in the lock root, and installed at it', (name, version) => {
    expect(pkg.dependencies[name]).toBe(version);
    expect(lock.packages['']?.dependencies?.[name]).toBe(version);
    expect(lock.packages[`node_modules/${name}`]?.version).toBe(version);
  });
});

/** A reader that returns each file as it is, with `text` added to the end of the one lib file named `name`. */
const appendTo = (name: string, text: string) => (file: string): string => {
  const real = readFileSync(file, 'utf8');
  return file === path.join(LIB, name) ? `${real}\n${text}\n` : real;
};

describe('T11 review 1-1: the scan reads every re-export form, `export * as ns from` included', () => {
  it.each([
    ["export * as R from 'react';", 'react'],
    ["export * from 'react';", 'react'],
    ["export { a } from 'react';", 'react'],
    ["export type { A } from 'react';", 'react'],
    ["export * as ns from './markdownLimits';", './markdownLimits'],
    ["import type { A } from 'hast';", 'hast'],
    ["import * as R from 'react';", 'react'],
    ["import 'highlight.js/lib/core';", 'highlight.js/lib/core'],
  ])('%s names %s', (src, spec) => {
    expect(scanModule(src, 'fixture.ts').specs).toEqual([spec]);
  });

  it('refuses a namespace re-export of highlight.js and walks into a re-exported session component', () => {
    const { files, refused } = closure(appendTo('markdownLimits.ts', [
      "export * as HighlightInWorker from 'highlight.js/lib/core';",
      "export * as BubbleInWorker from '../session/MessageBubble';",
    ].join('\n')));
    expect(refused).toContain('src/lib/markdownLimits.ts: highlight.js/lib/core');
    expect(files).toContain('src/session/MessageBubble.tsx');
    expect(refused).toContain('src/session/MessageBubble.tsx: react');
  });
});

describe('T11 review 1-2: a regex literal holding a backtick hides no import that follows it', () => {
  it.each([
    ["const BT = /`/;\nimport React from 'react';", ['react']],
    ["const BT = /`/;\nexport const f = () => import('react');", ['react']],
    ["const BT = /`+/g;\nexport * as H from 'highlight.js';\nconst r = require('react');", ['highlight.js', 'react']],
  ])('%j names %j', (src, specs) => {
    expect(scanModule(src, 'fixture.ts').specs).toEqual(specs);
  });

  it('refuses react imported after a backtick regex in a closure file', () => {
    const { refused } = closure(appendTo('remarkAlerts.ts', [
      'const BACKTICK = /`/;',
      'export const backtickSource = BACKTICK.source;',
      "import { createElement } from 'react';",
      'export const ce = createElement;',
    ].join('\n')));
    expect(refused).toContain('src/lib/remarkAlerts.ts: react');
  });
});

describe('T11 review 1-3: an import() or require() that cannot be proved pure, and import.meta.glob, are violations', () => {
  it.each([
    ["const n = 'react';\nexport const d = () => import(n);", /^2:\d+: import\(\) with an argument that is not a string literal$/],
    ['export const d = (x: string) => import(`react-${x}`);', /^1:\d+: import\(\) with an argument that is not a string literal$/],
    ['export const d = () => import();', /^1:\d+: import\(\) with an argument that is not a string literal$/],
    ["const n = 'react';\nconst r = require(n);", /^2:\d+: require\(\) with an argument that is not a string literal$/],
    ["export const g = import.meta.glob('../session/*.tsx', { eager: true });", /^1:\d+: import\.meta\.glob$/],
    ["export const g = import.meta['globEager']('../session/*.tsx');", /^1:\d+: import\.meta\.globEager$/],
  ])('%j is reported once, by position', (src, report) => {
    const scan = scanModule(src, 'fixture.ts');
    expect(scan.unprovable).toHaveLength(1);
    expect(scan.unprovable[0]).toMatch(report);
    expect(scan.specs).toEqual([]);
  });

  it.each([
    ["export const d = () => import('react');", 'react'],
    ['export const d = () => import(`react`);', 'react'],
    ["const r = require('react');", 'react'],
    ["import r = require('react');", 'react'],
    ["export type T = import('react').FC;", 'react'],
  ])('%j names %s and is not reported', (src, spec) => {
    const scan = scanModule(src, 'fixture.ts');
    expect(scan.specs).toEqual([spec]);
    expect(scan.unprovable).toEqual([]);
  });

  it('does not report the other import.meta members', () => {
    const scan = scanModule("export const u = import.meta.url + import.meta.env.MODE + import.meta['hot'];", 'fixture.ts');
    expect(scan).toEqual({ specs: [], unprovable: [] });
  });

  it('refuses a glob and a variable import() appended to a closure file, each under file, line and column', () => {
    const { refused } = closure(appendTo('markdownGuard.ts', [
      "export const __g = import.meta.glob('../session/*.tsx', { eager: true });",
      "const __n = 'react';",
      'export const __d = () => import(__n);',
    ].join('\n')));
    const here = refused.filter((r) => r.startsWith('src/lib/markdownGuard.ts:'));
    expect(here).toHaveLength(2);
    expect(here[0]).toMatch(/^src\/lib\/markdownGuard\.ts:\d+:\d+: import\.meta\.glob$/);
    expect(here[1]).toMatch(/^src\/lib\/markdownGuard\.ts:\d+:\d+: import\(\) with an argument that is not a string literal$/);
  });
});

// Docs W8a Task 4 (A6, M8.21): the reader's render job is a lazily loaded chunk. The worker entry reaches it through
// ONE literal `import('./readerRenderJob')` and names its reply type as the type query
// `import('./readerRenderJob').ReaderRenderReply`, so the parse's chunk carries none of the renderer.
describe('W8a Task 4: the reader\'s render job is a lazily loaded chunk', () => {
  it('the worker entry holds no static import of readerRenderJob', () => {
    const file = path.join(LIB, 'markdownWorker.ts');
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
    const isJob = (spec: string): boolean => /(^|\/)readerRenderJob(\.ts)?$/.test(spec);
    const staticImports: string[] = [];
    const dynamicCalls: (string | undefined)[] = [];
    const visit = (node: ts.Node): void => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined
        && ts.isStringLiteral(node.moduleSpecifier) && isJob(node.moduleSpecifier.text)) {
        staticImports.push(node.moduleSpecifier.text);
      }
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const arg = node.arguments.length === 1 ? node.arguments[0] : undefined;
        dynamicCalls.push(arg !== undefined && ts.isStringLiteral(arg) ? arg.text : undefined);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(staticImports).toEqual([]);
    expect(dynamicCalls.filter((c) => c === './readerRenderJob')).toHaveLength(1);
    expect(dynamicCalls).toEqual(['./readerRenderJob']);
  });
});

// Docs W5h-a Task 3 (base spec 2026-10-01 section 4.10's Guards, M4.H3): the highlight worker's closure. From its two
// roots it reaches only first-party lib files, and of packages only `highlight.js/lib/core` and the 15 language modules
// part 1 registers; React, unified and the full `highlight.js` entry are refused (planted). The parse worker's closure
// above is unchanged, and highlight.js is still its planted refusal (T11 review 1-1's case). The message tokens are
// M4.H3's other half, in `markdown-runner.test.ts`'s source pins.
const HIGHLIGHT_ROOTS: readonly string[] = ['markdownHighlightWorker.ts', 'highlightGrammars.ts'];
const HIGHLIGHT_LANGUAGES: readonly string[] = [
  'bash', 'typescript', 'javascript', 'json', 'python', 'css', 'xml', 'yaml', 'markdown', 'diff', 'sql', 'dockerfile',
  'rust', 'go', 'php',
];
const HIGHLIGHT_PACKAGES: ReadonlySet<string> = new Set([
  'highlight.js/lib/core', ...HIGHLIGHT_LANGUAGES.map((l) => `highlight.js/lib/languages/${l}`),
]);

describe('M4.H3: the highlight worker closure', () => {
  const { files, refused } = closure(undefined, HIGHLIGHT_ROOTS, HIGHLIGHT_PACKAGES);

  it('is exactly the highlight worker\'s lib files', () => {
    expect(files).toEqual([
      'src/lib/highlightCache.ts', 'src/lib/highlightGrammars.ts', 'src/lib/highlightJob.ts',
      'src/lib/highlightProtocol.ts', 'src/lib/markdownHighlightWorker.ts', 'src/lib/markdownLimits.ts',
    ]);
  });

  it('imports nothing but highlight.js/lib/core and the 15 language modules', () => {
    expect(refused).toEqual([]);
  });

  it('planted: react and unified in the closure are refused', () => {
    const { refused: r } = closure(appendTo('highlightJob.ts', [
      "import { createElement } from 'react';",
      "import { unified } from 'unified';",
      'export const plantedPair = [createElement, unified];',
    ].join('\n')), HIGHLIGHT_ROOTS, HIGHLIGHT_PACKAGES);
    expect(r).toEqual(expect.arrayContaining(['src/lib/highlightJob.ts: react', 'src/lib/highlightJob.ts: unified']));
  });

  it('planted: the full highlight.js entry is refused', () => {
    const { refused: r } = closure(appendTo('highlightGrammars.ts', "import plantedAll from 'highlight.js';\nexport const plantedEntry = plantedAll;"),
      HIGHLIGHT_ROOTS, HIGHLIGHT_PACKAGES);
    expect(r).toContain('src/lib/highlightGrammars.ts: highlight.js');
  });

  it('planted: highlightGrammars imported by the parse worker is refused in the parse closure', () => {
    const { files: f, refused: r } = closure(appendTo('markdownWorker.ts', "import { HLJS } from './highlightGrammars';\nexport const plantedH = HLJS;"));
    expect(f).toContain('src/lib/highlightGrammars.ts');
    expect(r).toContain('src/lib/highlightGrammars.ts: highlight.js/lib/core');
  });
});
