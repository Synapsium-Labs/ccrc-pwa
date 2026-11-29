// THE ACT WRITERS' CALLERS (Overlord W2, act rows A; plan `w2-act-rows.md` Task A6, F5; part three replaces part one's pin).
// - Every call of `writeActInTx` in `server/src` (outside the store, which defines it) passes, as its write's `allow`, an allow
//   that the SAME function took from a call of the decider's W2 door, `mayActW2`: `answer.allow` where `const answer =
//   mayActW2(…)` in that function, or a local `const` holding that, or a local `const` write object whose `allow` is one of
//   those. An allow from a parameter, a module variable, a literal, the decider called past its door, or a destructuring is red,
//   and so is a call that passes the writer on instead of calling it. A forgery this text census cannot see still fails the
//   decider's run-time check inside the write (`overlord-acts-store.test.ts`).
// - `settleActInTx` has no caller in `server/src` outside the store: the settling lane and its boot pass (act rows B) add the
//   first, and replace that half of this pin.
// - AT MERGE NO PRODUCTION CALLER EXISTS. The act journal (act journal A) implements the writer's port, and the first caller
//   waits for act journal B: no act writer gains a production caller before B's adoption is on main (act journal A's note,
//   section 8, limit 7). The census holds that there is none today, and holds every caller to the rule above once there is one.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ALL, rel } from './single-definition/helpers.js';
import { ts } from './scan/parse.js';

const STORE = 'server/src/coord/overlordActsStore.ts';
const WRITE = 'writeActInTx';
const SETTLE = 'settleActInTx';
const DOOR = 'mayActW2';
const NAMED = new RegExp(`\\b(?:${WRITE}|${SETTLE})\\b`);

type Fn = ts.FunctionLikeDeclaration;
const isFn = (n: ts.Node): n is Fn => ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n)
  || ts.isMethodDeclaration(n) || ts.isConstructorDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n);
const enclosing = (n: ts.Node): Fn | null => { for (let p = n.parent; p !== undefined; p = p.parent) if (isFn(p)) return p; return null; };
const strip = (e: ts.Expression): ts.Expression => {
  let x = e;
  while (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x)) x = x.expression;
  return x;
};

/** The initializer of a `const` named `name` declared in `fn` itself (not in a function nested inside it), or `null`. */
function localConst(fn: Fn, name: string): ts.Expression | null {
  let found: ts.Expression | null = null;
  const visit = (n: ts.Node): void => {
    if (found !== null) return;
    if (n !== fn && isFn(n)) return;
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name && n.initializer !== undefined
      && ts.isVariableDeclarationList(n.parent) && (n.parent.flags & ts.NodeFlags.Const) !== 0) {
      found = n.initializer;
      return;
    }
    ts.forEachChild(n, visit);
  };
  if (fn.body !== undefined) visit(fn.body);
  return found;
}
const isDoorCall = (e: ts.Expression): boolean => { const x = strip(e); return ts.isCallExpression(x) && ts.isIdentifier(x.expression) && x.expression.text === DOOR; };

/** Whether `e` is an allow this function took from its own call of the W2 door. */
function allowFromDoor(fn: Fn, e: ts.Expression, depth = 0): boolean {
  if (depth > 4) return false;
  const x = strip(e);
  if (ts.isPropertyAccessExpression(x) && x.name.text === 'allow' && ts.isIdentifier(x.expression)) {
    const init = localConst(fn, x.expression.text);
    return init !== null && isDoorCall(init);
  }
  if (ts.isIdentifier(x)) {
    const init = localConst(fn, x.text);
    return init !== null && allowFromDoor(fn, init, depth + 1);
  }
  return false;
}
/** The `allow` the write argument carries: an object literal's `allow`, or a local `const` holding such a literal. */
function allowOf(fn: Fn, arg: ts.Expression, depth = 0): ts.Expression | null {
  if (depth > 4) return null;
  const x = strip(arg);
  if (ts.isObjectLiteralExpression(x)) {
    for (const p of x.properties) {
      if (ts.isPropertyAssignment(p) && p.name.getText() === 'allow') return p.initializer;
      if (ts.isShorthandPropertyAssignment(p) && p.name.text === 'allow') return p.name;
    }
    return null;
  }
  if (ts.isIdentifier(x)) { const init = localConst(fn, x.text); return init === null ? null : allowOf(fn, init, depth + 1); }
  return null;
}

/** Every problem in one file: a write whose allow does not come from the door, a settle call, or a writer named but not called. */
export function writerProblems(file: string, text: string): string[] {
  if (file === STORE || !NAMED.test(text)) return [];
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const problems: string[] = [];
  const at = (n: ts.Node): string => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  const visit = (n: ts.Node): void => {
    if (ts.isIdentifier(n) && (n.text === WRITE || n.text === SETTLE) && !ts.isImportSpecifier(n.parent)) {
      const call = ts.isCallExpression(n.parent) && n.parent.expression === n ? n.parent : null;
      if (call === null) problems.push(`${at(n)}: names ${n.text} without calling it`);
      else if (n.text === SETTLE) problems.push(`${at(n)}: calls ${SETTLE}, which has no caller until the settling lane`);
      else {
        const fn = enclosing(call);
        const arg = call.arguments[2];
        const allow = fn === null || arg === undefined ? null : allowOf(fn, arg);
        if (fn === null || allow === null || !allowFromDoor(fn, allow)) {
          problems.push(`${at(n)}: calls ${WRITE} with an allow its function did not take from its own call of ${DOOR}`);
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return problems;
}

const SERVER_SRC = ALL.filter((f) => rel(f).startsWith('server/src/'));

describe('every act write passes the allow its own function took from the decider\'s W2 door (F5)', () => {
  it('no file of server/src writes an act with an allow from anywhere else, or settles one, or passes a writer on', () => {
    expect(SERVER_SRC.map(rel)).toContain(STORE);
    expect(SERVER_SRC.length).toBeGreaterThan(200);
    expect(SERVER_SRC.flatMap((f) => writerProblems(rel(f), readFileSync(f, 'utf8')))).toEqual([]);
  });
  it('at merge no production caller exists: the first caller waits for act journal B', () => {
    const callers = SERVER_SRC.filter((f) => rel(f) !== STORE && NAMED.test(readFileSync(f, 'utf8'))).map(rel);
    expect(callers).toEqual([]);
  });
  it('the store itself defines both writers', () => {
    const src = readFileSync(SERVER_SRC.find((f) => rel(f) === STORE)!, 'utf8');
    for (const w of [WRITE, SETTLE]) expect(src).toMatch(new RegExp(`export function ${w}\\(`));
  });

  const F = 'server/src/coord/planted.ts';
  const IMPORTS = "import { writeActInTx, settleActInTx } from './overlordActsStore.js';\nimport { mayActW2 } from './overlordMayActW2.js';\n";
  const ok = (body: string): string => `${IMPORTS}function door(db: D, j: J, g: G, at: number) {\n${body}\n}`;
  it.each([
    ['the answer\'s allow in the write literal', ok("  const answer = mayActW2('relay', null, t, g, at);\n  if (answer.kind !== 'allowed') return;\n  return writeActInTx(db, j, { allow: answer.allow, kind: 'relay' }, at);")],
    ['a local const holding the answer\'s allow, passed by shorthand', ok("  const answer = mayActW2('relay', null, t, g, at);\n  const allow = answer.allow;\n  return writeActInTx(db, j, { allow, kind: 'relay' }, at);")],
    ['a local write object whose allow is the answer\'s', ok("  const a = mayActW2('relay', null, t, g, at);\n  const w = { allow: a.allow, kind: 'relay' };\n  return writeActInTx(db, j, w, at);")],
    ['the door\'s answer behind a non-null assertion', ok("  const a = mayActW2('relay', null, t, g, at)!;\n  return writeActInTx(db, j, { allow: (a.allow), kind: 'relay' }, at);")],
  ])('CONTROL: %s passes', (_name, src) => {
    expect(writerProblems(F, src)).toEqual([]);
  });
  it.each([
    ['a literal allow', ok("  return writeActInTx(db, j, { allow: { act: 'relay' }, kind: 'relay' }, at);"), /did not take from its own call/],
    ['an allow from a parameter', `${IMPORTS}function door(db: D, j: J, allow: A, at: number) {\n  return writeActInTx(db, j, { allow, kind: 'relay' }, at);\n}`, /did not take from its own call/],
    ['an allow from a parameter\'s answer', `${IMPORTS}function door(db: D, j: J, answer: R, at: number) {\n  return writeActInTx(db, j, { allow: answer.allow }, at);\n}`, /did not take from its own call/],
    ['an allow from a module variable', `${IMPORTS}const ANSWER = mayActW2('relay', null, t, g, 1);\nfunction door(db: D, j: J, at: number) {\n  return writeActInTx(db, j, { allow: ANSWER.allow }, at);\n}`, /did not take from its own call/],
    ['an allow from the decider called past its door', ok("  const a = overlordMayAct('relay', null, t, [], f, at);\n  return writeActInTx(db, j, { allow: a.allow }, at);"), /did not take from its own call/],
    ['an allow from the door called in a nested function', ok("  const inner = () => { const a = mayActW2('relay', null, t, g, at); return a; };\n  const a = inner();\n  return writeActInTx(db, j, { allow: a.allow }, at);"), /did not take from its own call/],
    ['a destructured allow', ok("  const { allow } = mayActW2('relay', null, t, g, at) as never;\n  return writeActInTx(db, j, { allow }, at);"), /did not take from its own call/],
    ['a write object from a parameter', `${IMPORTS}function door(db: D, j: J, w: W, at: number) {\n  return writeActInTx(db, j, w, at);\n}`, /did not take from its own call/],
    ['a write with no allow', ok("  return writeActInTx(db, j, { kind: 'relay' }, at);"), /did not take from its own call/],
    ['a write call at module scope', `${IMPORTS}writeActInTx(db, j, { allow: mayActW2('relay', null, t, g, 1).allow }, 1);`, /did not take from its own call/],
    ['a settle call', ok("  return settleActInTx(db, j, 1, 'done', 'door', at);"), /calls settleActInTx/],
    ['a writer passed on', ok('  const go = { write: writeActInTx };\n  return go;'), /names writeActInTx without calling it/],
  ] as const)('CONTROL: %s is red', (_name, src, red) => {
    const p = writerProblems(F, src);
    expect(p.some((x) => red.test(x)), p.join('\n')).toBe(true);
  });
  it('CONTROL: an unrelated name and the store itself are not read', () => {
    expect(writerProblems(F, 'function f() { writeActInTxLater(db); }')).toEqual([]);
    expect(writerProblems(STORE, ok("  return writeActInTx(db, j, { allow: { act: 'relay' } }, at);"))).toEqual([]);
  });
});

// THE WRITER KEEPS NO RECORD OF ITS OWN (the coordinator's call 2084). Whether an allow is fresh, spent or forged is the decider's
// one read, `mayActAllowState`: the store builds no collection (where a record of spent allows would live), names neither of the
// refusing words itself, and its `allowRead` takes the state from a call of the decider's read.
const READ = 'mayActAllowState';
export function allowRecordProblems(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const problems: string[] = [];
  const at = (n: ts.Node): string => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  let readFn: ts.FunctionDeclaration | null = null;
  const visit = (n: ts.Node): void => {
    if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && /^(?:Weak)?(?:Set|Map)$/.test(n.expression.text)) {
      problems.push(`${at(n)}: builds a ${n.expression.text}, a record the decider's read makes needless`);
    }
    if (ts.isStringLiteral(n) && (n.text === 'spent' || n.text === 'forged')) problems.push(`${at(n)}: names '${n.text}' itself`);
    if (ts.isFunctionDeclaration(n) && n.name?.text === 'allowRead') readFn = n;
    ts.forEachChild(n, visit);
  };
  visit(sf);
  let callsRead = false;
  const seek = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === READ) callsRead = true;
    ts.forEachChild(n, seek);
  };
  if (readFn !== null) seek(readFn);
  if (!callsRead) problems.push(`${file}: allowRead does not take the state from a call of ${READ}`);
  return problems;
}

describe('the act writer reads the allow\'s state from the decider alone (call 2084)', () => {
  it('the store keeps no record of allows and its allowRead calls the decider\'s read', () => {
    expect(allowRecordProblems(STORE, readFileSync(SERVER_SRC.find((f) => rel(f) === STORE)!, 'utf8'))).toEqual([]);
  });
  const READER = "function allowRead(a: MayActAllow): ActAllowRead {\n  const state = mayActAllowState(a);\n  if (state !== 'fresh') return { kind: state };\n  return { kind: 'fresh' };\n}\n";
  it('CONTROL: the decider\'s read alone passes', () => {
    expect(allowRecordProblems(STORE, READER)).toEqual([]);
  });
  it.each([
    ['the interim this piece carried until the merge', "const spentHere = new WeakSet<object>();\nfunction allowStateInterim(v: unknown) {\n  if (isMayActAllow(v)) return 'fresh';\n  return typeof v === 'object' && v !== null && spentHere.has(v) ? 'spent' : 'forged';\n}\nfunction allowRead(a: MayActAllow) {\n  const state = allowStateInterim(a);\n  return { kind: state };\n}\n", /builds a WeakSet/],
    ['a record of spent allows kept as a map beside the decider\'s read', `const spent = new Map<object, number>();\n${READER}`, /builds a Map/],
    ['a state made from the boolean check', "function allowRead(a: MayActAllow) {\n  const state = isMayActAllow(a) ? 'fresh' : 'forged';\n  return { kind: state };\n}\n", /does not take the state from a call of mayActAllowState/],
    ['the decider\'s read beside a spent word of its own', `${READER}const late = (a: object) => (used(a) ? 'spent' : mayActAllowState(a));\n`, /names 'spent' itself/],
    ['no allowRead at all', 'const x = 1;\n', /does not take the state/],
  ] as const)('CONTROL: %s is red', (_name, src, red) => {
    const p = allowRecordProblems(STORE, src);
    expect(p.some((x) => red.test(x)), p.join('\n')).toBe(true);
  });
});
