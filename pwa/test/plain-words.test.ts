// THE ASK SURFACES SPEAK PLAINLY (D-6325, plan docs/superpowers/plans/2026-10-22-desktop-polish.md, Task T1b).
//
// ccrc has names for its own machinery: the hook's JSON is "the envelope", Claude Code's free-text row is "the own-words
// row", the terminal is "the pane". They are right inside the code and wrong on the screen, where the operator knows a
// question, an "Other" option and "the terminal". This census walks the TypeScript syntax tree of the files an ask
// surface's words live in and refuses a forbidden word in any position an operator reads. It reuses
// the walker `literal-census.test.ts` also uses (`literalWalker.ts`: `parseTs`, `isSpecifier`, one copy, a helper module so
// that importing it registers no tests) rather than copying it.
//
// WHAT IT SCANS, by POSITION and never by shape (a class string that happens to say "pane" is not copy):
//   - JSX text;
//   - the string values of the attributes `aria-label`, `title`, `placeholder`, `alt`, `label`, `sublabel`, `kicker` and `headline`;
//   - a string that is a parameter's default (`function H({ kicker = '…' })`);
//   - a string in a JSX child expression (`{cond ? 'a' : 'b'}`);
//   - sentence constants: a top-level `const` holding a string, a template, or an arrow that returns one (exported or
//     not: a private constant is rendered all the same), and a top-level function's returned strings;
//   - the sentence values of a `Record` table (a top-level const typed `Record<…>`, typed through a type alias this file
//     declares, or whose value `satisfies` or is cast `as` one), at any depth under a value that is itself an object or
//     an array (`STATUS_GROUPS`' `{ order, label, folds }` keeps its `label` one level down);
//   - the first argument of `toast(…)`, which is a sentence the operator reads;
//   - `api.ts` only: the Error literal in the returned API object's `projects` method, which reports a malformed
//     project-list response. The two `wrong-representation` Errors in the docs loaders are internal machine
//     discriminants, so this position does not read them.
// It never scans `className`, `data-*`, object keys, import specifiers, route literals or comments.
//
// WIDER THAN THE PLAN'S LIST, ON PURPOSE (D-6325, T1b; T3a and T3d extend this file and inherit the choice). The plan
// names JSX text, six attributes, exported sentence constants and Record values. This scan also reads private top-level
// constants, strings a top-level function returns, parameter defaults, strings in JSX child expressions and the first
// argument of `toast(...)`. The reason is that the sentences an operator reads are not kept only where the plan looked:
// `ROW_HOLDS_OTHER` and its siblings are private constants rendered through `{…}`, `cursorPlace` and `ownWordsCount`
// return their sentences, and the kicker `Claude is asking` was a parameter default, which a narrower walk cannot see. A
// word the narrow rule would have missed is caught, and the measured cost is nothing: no position added here produced a
// false positive on the tree. Narrow it only by a change that says which sentence it then leaves unseen.
//
// WHOLE WORDS, case-insensitive, except the exact lowercase literal `claude is asking` (the sentence-case
// `Claude is asking` is the new kicker and is right). A word leaves the list only by a change that says why.
//
// THE FILES: the five ask-surface word homes, `lib/refusalWords.ts`'s two `dialog-open` sentences which the composer
// says when an ask is up, and `lib/api.ts`'s project-list Error. The docs loaders' internal machine discriminants stay out.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { ts } from '../../server/test/scan/parse';
import { isSpecifier, parseTs } from './literalWalker';
import { STATUS_GROUPS } from '../src/fleet/statusGroups';

const SESSION = path.join(import.meta.dirname, '..', 'src', 'session');
const REFUSAL_WORDS = path.join(import.meta.dirname, '..', 'src', 'lib', 'refusalWords.ts');
const API = path.join(import.meta.dirname, '..', 'src', 'lib', 'api.ts');

/** The words an operator never reads, each with what is said instead and why. */
const FORBIDDEN: readonly { readonly word: RegExp; readonly name: string; readonly say: string; readonly why: string }[] = [
  {
    word: /\bown-words\b/i, name: 'own-words', say: 'the answer box in the terminal, or "Other"',
    why: "ccrc's internal name for Claude Code's free-text row; the operator sees an Other option",
  },
  {
    word: /\bown words row\b/i, name: 'own words row', say: 'the answer box in the terminal, or "Other"',
    why: 'the same internal name, spelled without the hyphen',
  },
  {
    word: /\benvelope\b/i, name: 'envelope', say: 'the question',
    why: "the hook's internal name for Claude's own copy of a question; the operator sees a question",
  },
  {
    word: /\bpane\b/i, name: 'pane', say: 'the terminal',
    why: 'one word for one thing: the terminal is what the operator opens, and "pane" is its tmux name',
  },
  {
    word: /\bCoordinator row\b/i, name: 'Coordinator row', say: 'the coordinator\'s name, in a held line; "Automatic" in the class chooser',
    why: 'a registry word; the ask surface says who may answer first in a sentence, and the chooser names the routing matrix\'s pick',
  },
  {
    word: /\bhot-file\b/i, name: 'hot-file', say: 'what the file holds',
    why: "the hook's file name for its live state; never a word for the operator",
  },
  {
    word: /\bhot files\b/i, name: 'hot files', say: 'Claimed files',
    why: "the hook's internal name for contested paths; the operator sees files a session has claimed",
  },
  {
    word: /\bmixed\b/i, name: 'mixed', say: 'several accounts',
    why: 'a word for a disagreement that does not say what disagrees; the card says the accounts differ',
  },
  {
    word: /\bAttention\b/i, name: 'Attention', say: 'Needs you',
    why: 'two words for one bucket: the group heads and the chips say Needs you, and so does the rest of the screen',
  },
  {
    word: /\bDead\b/i, name: 'Dead', say: 'Exited',
    why: "one word with the row's state word: a row that is gone reads exited, so its bucket does too",
  },
  {
    word: /\bunseen\b/i, name: 'unseen', say: 'new, as in "4 new"',
    why: 'a count of what the operator has not looked at is a count of what is new; the chip says "4 new"',
  },
  {
    // Case-SENSITIVE on purpose: the lowercase literal was the old kicker's source text; the kicker is sentence case now.
    word: /claude is asking/, name: 'claude is asking', say: 'Claude is asking',
    why: 'sentence case; the header now says who asks, so the kicker starts a sentence',
  },
];

/** Every string in `expr` that the expression can evaluate to, for the shapes a sentence takes: a literal, a template, a
 *  conditional's two arms, a `&&` / `||` / `??` right side, and a parenthesised or cast expression. */
function leaves(expr: ts.Node | undefined): ts.Node[] {
  if (expr === undefined) return [];
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr) || ts.isTemplateExpression(expr)) return [expr];
  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr)) {
    return leaves(expr.expression);
  }
  if (ts.isConditionalExpression(expr)) return [...leaves(expr.whenTrue), ...leaves(expr.whenFalse)];
  if (ts.isBinaryExpression(expr)) return leaves(expr.right);
  return [];
}

/** `leaves`, and every string under an object literal's property values or an array's elements at any depth: a Record
 *  table whose value is a small record (`STATUS_GROUPS`' `{ order, label, folds }`) keeps its sentence one level down. */
function nestedLeaves(expr: ts.Node | undefined): ts.Node[] {
  if (expr === undefined) return [];
  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr)) {
    return nestedLeaves(expr.expression);
  }
  if (ts.isObjectLiteralExpression(expr)) {
    return expr.properties.flatMap((p) => (ts.isPropertyAssignment(p) ? nestedLeaves(p.initializer) : []));
  }
  if (ts.isArrayLiteralExpression(expr)) return expr.elements.flatMap(nestedLeaves);
  return leaves(expr);
}

/** The text a string-like node says. A template's expressions are dropped (they are values, not words). */
const textOf = (n: ts.Node): string => {
  if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => ` ${s.literal.text}`).join('');
  return (n as ts.StringLiteral).text;
};

/** The strings a function or arrow returns, at its own level. */
function returned(fn: ts.Node): ts.Node[] {
  const out: ts.Node[] = [];
  const body = ts.isFunctionDeclaration(fn) || ts.isArrowFunction(fn) || ts.isFunctionExpression(fn) ? fn.body : undefined;
  if (body === undefined) return out;
  if (!ts.isBlock(body)) return leaves(body);
  const visit = (n: ts.Node): void => {
    if (ts.isFunctionLike(n) && n !== fn) return;
    if (ts.isReturnStatement(n)) out.push(...leaves(n.expression));
    n.forEachChild(visit);
  };
  body.forEachChild(visit);
  return out;
}

const SENTENCE_ATTRS = new Set(['aria-label', 'title', 'placeholder', 'alt', 'label', 'sublabel', 'kicker', 'headline']);

/** One operator-visible string: where it is, which position kind found it, and what it says. */
export interface Visible {
  readonly line: number;
  readonly position: string;
  readonly text: string;
}

/** Every operator-visible string in `source`, by position (see the header). `only` limits the Record tables read to the
 *  named keys (refusalWords.ts's two `dialog-open` sentences). */
export function visibleStrings(file: string, text?: string, only?: readonly string[]): Visible[] {
  const src = parseTs(file, text);
  const found: Visible[] = [];
  const seen = new Set<ts.Node>();
  const add = (n: ts.Node, position: string): void => {
    if (seen.has(n) || isSpecifier(n)) return;
    seen.add(n);
    found.push({ line: src.getLineAndCharacterOfPosition(n.getStart()).line + 1, position, text: textOf(n) });
  };
  /** Every string under a JSX child expression, not descending into nested JSX (its own positions read it). */
  const underChild = (n: ts.Node): void => {
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) return;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n)) {
      add(n, 'a string in a JSX child');
      return;
    }
    n.forEachChild(underChild);
  };
  // A Record type by what it names, wherever it is written: `Record<…>` itself, or a type alias this file declares
  // that is one (C12 item 6), so a table retyped through an alias is still a table.
  const recordAliases = new Set<string>();
  const namesRecord = (t: ts.TypeNode): boolean => /\bRecord</.test(t.getText(src))
    || [...recordAliases].some((a) => new RegExp(`\\b${a}\\b`).test(t.getText(src)));
  for (let grew = true; grew;) {
    grew = false;
    for (const st of src.statements) {
      if (ts.isTypeAliasDeclaration(st) && !recordAliases.has(st.name.text) && namesRecord(st.type)) {
        recordAliases.add(st.name.text);
        grew = true;
      }
    }
  }
  const isRecordType = (t: ts.TypeNode | undefined): boolean => t !== undefined && namesRecord(t);
  /** The table a declaration holds: its object literal when the annotation is a Record type, or when the value itself
   *  `satisfies` (or is cast `as`) one with no annotation; else null. */
  const recordTable = (d: ts.VariableDeclaration): ts.ObjectLiteralExpression | null => {
    let init: ts.Expression | undefined = d.initializer;
    let typed = isRecordType(d.type);
    while (init !== undefined && (ts.isParenthesizedExpression(init) || ts.isSatisfiesExpression(init) || ts.isAsExpression(init))) {
      if (!ts.isParenthesizedExpression(init) && isRecordType(init.type)) typed = true;
      init = init.expression;
    }
    return typed && init !== undefined && ts.isObjectLiteralExpression(init) ? init : null;
  };
  const recordValues = (obj: ts.ObjectLiteralExpression): void => {
    for (const p of obj.properties) {
      if (!ts.isPropertyAssignment(p)) continue;
      const key = ts.isStringLiteral(p.name) || ts.isIdentifier(p.name) ? p.name.text : null;
      if (only !== undefined && (key === null || !only.includes(key))) continue;
      for (const v of nestedLeaves(p.initializer)) add(v, 'a Record table value');
    }
  };

  const visit = (n: ts.Node): void => {
    if (ts.isJsxText(n) && n.text.trim() !== '') add(n, 'JSX text');
    if (ts.isJsxAttribute(n) && SENTENCE_ATTRS.has(n.name.getText(src)) && n.initializer !== undefined) {
      const init = n.initializer;
      if (ts.isStringLiteral(init)) add(init, `the ${n.name.getText(src)} attribute`);
      else if (ts.isJsxExpression(init)) for (const v of leaves(init.expression)) add(v, `the ${n.name.getText(src)} attribute`);
    }
    if (ts.isJsxExpression(n) && n.parent !== undefined && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) {
      n.forEachChild(underChild);
    }
    if (only === undefined && (ts.isParameter(n) || ts.isBindingElement(n)) && n.initializer !== undefined) {
      for (const v of leaves(n.initializer)) add(v, 'a parameter default');
    }
    if (ts.isCallExpression(n) && n.expression.getText(src) === 'toast') {
      for (const v of leaves(n.arguments[0])) add(v, 'a toast');
    }
    n.forEachChild(visit);
  };

  // Top level only: constants, tables and functions. (A sentence assembled deep inside a component is a JSX position or
  // a toast, which the walk above reads; a bare local string is not copy.)
  if (only === undefined) visit(src);
  if (only === undefined && path.basename(file) === 'api.ts') {
    const projectErrors = (n: ts.Node): void => {
      if (ts.isNewExpression(n) && n.expression.getText(src) === 'Error') {
        for (const v of leaves(n.arguments?.[0])) add(v, 'an api.projects Error');
      }
      n.forEachChild(projectErrors);
    };
    const projectMethod = (n: ts.Node): void => {
      if (ts.isPropertyAssignment(n) && n.name.getText(src) === 'projects'
        && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))) {
        projectErrors(n.initializer.body);
      }
      n.forEachChild(projectMethod);
    };
    src.forEachChild(projectMethod);
  }
  for (const st of src.statements) {
    if (only === undefined && ts.isFunctionDeclaration(st)) {
      for (const v of returned(st)) add(v, 'a returned sentence');
    }
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (d.initializer === undefined) continue;
      const table = recordTable(d);
      if (table !== null || isRecordType(d.type)) {
        if (table !== null) recordValues(table);
        continue;
      }
      if (only !== undefined) continue;
      for (const v of leaves(d.initializer)) add(v, 'a sentence constant');
      if (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)) {
        for (const v of returned(d.initializer)) add(v, 'a returned sentence');
      }
    }
  }
  return found;
}

/** The forbidden words found in `strings`, as `file:line  name  in position: "text"` lines. */
export function offences(file: string, strings: readonly Visible[]): string[] {
  const out: string[] = [];
  for (const s of strings) {
    for (const f of FORBIDDEN) {
      if (f.word.test(s.text)) out.push(`${path.basename(file)}:${s.line}  "${f.name}" in ${s.position} (say ${f.say}): ${s.text.slice(0, 90)}`);
    }
  }
  return out;
}

const OWNED = ['AskParts.tsx', 'askWords.ts', 'EnvelopeSheet.tsx', 'DialogSheet.tsx', 'askLive.ts'].map((f) => path.join(SESSION, f));
const PALETTE = ['registry.ts', 'sessionEntries.ts'].map((f) => path.join(import.meta.dirname, '..', 'src', 'command', f));
const STRIP_FOLD = path.join(import.meta.dirname, '..', 'src', 'fleet', 'stripFold.ts');

describe('the ask surfaces speak plainly (D-6325)', () => {
  it.each(OWNED.map((f) => [path.basename(f), f] as const))('%s says none of the forbidden words where an operator reads', (_name, file) => {
    expect(offences(file, visibleStrings(file)), 'rewrite the sentence; the table above says what to say').toEqual([]);
  });

  // The top search's words (D-6714, T5a): the palette's word home and the session entries' labels and groups.
  it.each(PALETTE.map((f) => [path.relative(path.join(import.meta.dirname, '..', 'src'), f), f] as const))(
    '%s (the top search) says none of the forbidden words where an operator reads',
    (_name, file) => {
      const strings = visibleStrings(file);
      expect(strings.length, 'the scan reads its sentences').toBeGreaterThan(0);
      expect(offences(file, strings), 'rewrite the sentence; the table above says what to say').toEqual([]);
    },
  );

  it('fleet/stripFold.ts (the lanes fold\'s words) says none of the forbidden words where an operator reads', () => {
    const strings = visibleStrings(STRIP_FOLD);
    expect(strings.length, 'the scan reads its sentences').toBeGreaterThan(0);
    expect(offences(STRIP_FOLD, strings), 'rewrite the sentence; the table above says what to say').toEqual([]);
  });

  it("refusalWords.ts's dialog-open sentences and api.projects' error pass too", () => {
    const refusalStrings = visibleStrings(REFUSAL_WORDS, undefined, ['dialog-open']);
    const projectErrorStrings = visibleStrings(API).filter((s) => s.position === 'an api.projects Error');
    const strings = [...refusalStrings, ...projectErrorStrings];
    expect(strings.map((s) => s.text), 'all three sentences are read').toHaveLength(3);
    expect(offences(REFUSAL_WORDS, refusalStrings)).toEqual([]);
    expect(offences(API, projectErrorStrings)).toEqual([]);
  });

  it("reads api.projects' inline Error by position, so a forbidden replacement fails", () => {
    const source = readFileSync(API, 'utf8');
    const changed = source.replace("The server's project list could not be read.", 'The pane could not be read.');
    expect(changed).not.toBe(source);
    const errors = visibleStrings(API, changed).filter((s) => s.position === 'an api.projects Error');
    expect(offences(API, errors)).toHaveLength(1);
  });

  it('reads sentences at all: every owned file has operator-visible strings', () => {
    for (const f of OWNED) expect(visibleStrings(f).length, path.basename(f)).toBeGreaterThan(3);
  });

  it('keeps every forbidden word with a replacement and a reason', () => {
    expect(FORBIDDEN.map((f) => f.name)).toEqual([
      'own-words', 'own words row', 'envelope', 'pane', 'Coordinator row', 'hot-file', 'hot files', 'mixed', 'Attention', 'Dead', 'unseen',
      'claude is asking',
    ]);
    for (const f of FORBIDDEN) {
      expect(f.say.length, f.name).toBeGreaterThan(3);
      expect(f.why.length, f.name).toBeGreaterThan(20);
    }
  });
});

// The fleet list's words (D-6331, T3a): the card head, the claims strip and the class chooser, in both places it lives.
// The bucket chips' files are read too (BucketBar.tsx, statusGroups.ts, markSeen.ts), and Instrument's FleetTable.tsx, whose group heads speak the same vocabulary.
// The predicted-conflict chip's words are all in conflictWords.ts (wave 4b); ConflictChip.tsx holds no sentence of its own, so the scan reads zero strings there and would refuse it.
const SRC = path.join(import.meta.dirname, '..', 'src');
const FLEET_LIST = [
  ...['ProjectCardHead.tsx', 'HotFilesStrip.tsx', 'NewSessionSheet.tsx', 'BucketBar.tsx', 'statusGroups.ts', 'markSeen.ts', 'classWords.ts', 'conflictWords.ts'].map((f) => path.join(SRC, 'fleet', f)),
  path.join(SRC, 'screens', 'FleetScreen.tsx'),
  path.join(SRC, 'skins', 'instrument', 'FleetTable.tsx'),
];

describe('the fleet list speaks plainly (D-6331)', () => {
  // The real table, not a probe (C12 item 6): every STATUS_GROUPS label is among the strings the census reads, so a
  // retyped table, or a walk that stops at the value object, cannot leave the case green on `needsReason`'s words.
  it('statusGroups.ts: every STATUS_GROUPS label is read', () => {
    const labels = Object.values(STATUS_GROUPS).map((g) => g.label);
    expect(labels.length, 'the table has its groups').toBeGreaterThan(0);
    const texts = visibleStrings(path.join(SRC, 'fleet', 'statusGroups.ts')).map((v) => v.text);
    expect(texts).toEqual(expect.arrayContaining(labels));
  });

  it.each(FLEET_LIST.map((f) => [path.relative(SRC, f), f] as const))(
    '%s says none of the forbidden words where an operator reads',
    (_name, file) => {
      const strings = visibleStrings(file);
      expect(strings.length, 'the scan reads its sentences').toBeGreaterThan(0);
      expect(offences(file, strings), 'rewrite the sentence; the table above says what to say').toEqual([]);
    },
  );
});

describe('the scanner reads positions, not shapes', () => {
  /** Offences in a snippet read as a `.tsx` file, so a mutant of the scanner is caught here and not only on the tree. */
  const scan = (code: string, only?: readonly string[]): string[] =>
    offences('probe.tsx', visibleStrings('probe.tsx', code, only));

  it.each([
    ['JSX text', 'export const A = () => <p>The envelope is bad</p>;'],
    ['an aria-label', 'export const A = () => <input aria-label="the pane" />;'],
    ['a title', 'export const A = () => <b title="own-words row" />;'],
    ['a placeholder in an expression', 'export const A = (x: boolean) => <input placeholder={x ? "ok" : "hot-file"} />;'],
    ['a label', 'export const A = () => <Row label="Coordinator row" />;'],
    ['a sublabel', 'export const A = () => <Row sublabel="own words row" />;'],
    ['an alt', 'export const A = () => <img alt="the envelope" />;'],
    ['a string in a JSX child', 'export const A = (x: boolean) => <p>{x ? "fine" : "the pane"}</p>;'],
    ['an exported sentence constant', 'export const S = "answer on the pane";'],
    ['a private sentence constant', 'const S = "own-words";'],
    ['a template constant', 'export const S = `the ${x} envelope`;'],
    ['a sentence-returning arrow', 'export const S = (n: number) => `In the terminal ${n} on the pane`;'],
    ['a returned sentence', 'export function f(x: boolean) { if (x) return "own-words"; return "ok"; }'],
    ['a Record table value', 'const T: Readonly<Record<string, string>> = { a: "fine", b: "the envelope" };'],
    ['a Record table value nested in an object', 'const T: Record<string, { order: number; label: string }> = { a: { order: 1, label: "fine" }, b: { order: 2, label: "the envelope" } };'],
    ['a Record table value nested two deep', 'const T: Record<string, { a: { b: string[] } }> = { x: { a: { b: ["fine", "the pane"] } } };'],
    // C12 item 6: a table is a Record by its type, wherever the type is written, not by the annotation's text alone.
    ['a Record table typed through a local alias', 'type Words = Readonly<Record<string, string>>;\nconst T: Words = { a: "fine", b: "the envelope" };'],
    ['a Record table that satisfies Record', 'const T = { a: "fine", b: "the envelope" } satisfies Record<string, string>;'],
    ['a toast', 'toast("claude is asking");'],
    ['a headline attribute', 'export const A = (n: number) => <Strip headline={n === 1 ? "1 hot-file claim" : "fine"} />;'],
    ['a kicker attribute', 'export const A = () => <AskHeader kicker="claude is asking" />;'],
    ['a parameter default', 'export function H({ kicker = "claude is asking" }: { kicker?: string }) { return kicker; }'],
    ['a plain parameter default', 'export const H = (kicker: string = "the pane") => kicker;'],
  ])('flags %s', (_name, code) => {
    expect(scan(code).length).toBe(1);
  });

  it.each([
    ['className', 'export const A = () => <div className="ask-envelope pane" />;'],
    ['a data attribute', 'export const A = () => <div data-source="envelope" data-pane="pane" />;'],
    ['an object key', 'const T: Record<string, string> = { envelope: "fine", pane: "fine" };'],
    ['a non-Record object', 'const T = { kind: "pane" };'],
    ['an import specifier', 'import { x } from "../pane/envelope";\nexport const A = x;'],
    ['a route literal', 'export const A = (id: string) => fetch(`/api/${id}/pane/history`);'],
    ['a comment', '// the pane and the envelope\n/* own-words */\nexport const A = 1;'],
    ['a word inside a longer word', 'export const S = "panel envelopes panes";'],
    ['the sentence-case kicker', 'export const S = "Claude is asking";'],
    ['a type-level string', 'export type K = "pane" | "envelope";'],
  ])('does not flag %s', (_name, code) => {
    expect(scan(code)).toEqual([]);
  });

  it('flags the exact lowercase literal only', () => {
    expect(scan('export const S = "claude is asking";')).toHaveLength(1);
    expect(scan('export const S = "Claude is asking";')).toEqual([]);
    expect(scan('export const S = "CLAUDE IS ASKING";')).toEqual([]);
  });

  it('reads only the named keys of a Record when asked (api.ts)', () => {
    const code = 'const T: Record<string, string> = { "dialog-open": "fine", "other": "the pane" };';
    expect(scan(code, ['dialog-open'])).toEqual([]);
    expect(scan(code)).toHaveLength(1);
  });
});

// The inspector's words (D-6334, T3d): its sections and the routing line's word table (the Routing and Lane sections left
// the overview card in wave 231; the routing line's words ride the Session chips' marks, and the lane meter is `LaneMeter`;
// the PR section left it in wave 232).
describe('the inspector speaks plainly (D-6334)', () => {
  const SRC_ROOT = path.join(import.meta.dirname, '..', 'src');
  const INSPECTOR = [
    ...['TasksSection', 'MailSection', 'HistorySection']
      .map((f) => path.join(SRC_ROOT, 'inspector', `${f}.tsx`)),
    path.join(SRC_ROOT, 'session', 'routingLine.ts'),
  ];
  it.each(INSPECTOR.map((f) => [path.relative(SRC_ROOT, f), f] as const))(
    '%s (the inspector) says none of the forbidden words where an operator reads',
    (_name, file) => {
      const strings = visibleStrings(file);
      expect(strings.length, 'the scan reads its sentences').toBeGreaterThan(0);
      expect(offences(file, strings), 'rewrite the sentence; the table above says what to say').toEqual([]);
    },
  );
});
