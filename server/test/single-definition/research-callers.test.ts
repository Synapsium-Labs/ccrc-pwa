// THE RESEARCH LANE'S CALLERS, AND ITS LISTS DEFINED ONCE (Overlord W2r PR 2, the guards; plan
// `docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md`, "In short" and Task 2). This pull request ships pure deciders with
// no production caller, and no egress: nothing in `server/src` but the research modules imports them, and nothing but the
// research modules calls the classifier's fetcher question (`addressClassOf`, `isGlobalUnicast`, `addressKeyOf`; the peer
// locality alone may call `addressKeyOf`, the one fold of the IPv4-mapped form, `ADDRESS_KEY_CALLERS`). PR 3 (the
// ask door, in shadow) and PR 4 (the fetcher) add their files to `RESEARCH_CALLERS` in their own pull requests. The research
// modules write no log line, so no question, name or page can reach one. Calls are matched by the name at the call: an aliased
// import, a reference passed as a value and a bare import are not seen, as in `relay-callers.test.ts`.
//
// The suffix lists (`shared/suffixTraps.ts`) and the research vocabulary (`shared/research.ts`) are each defined once: no other
// source in the four roots spells a trap suffix or the research project's name as a string literal.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL, rel } from './helpers.js';
import { parseSource, ts, type ParsedFile } from '../scan/parse.js';
import { parsedFile } from '../scan/symbols.js';

/** The research lane's own modules: they may import each other and the classifier's research half. */
const RESEARCH_MODULES = [
  'server/src/coord/registrableDomain.ts', 'server/src/coord/researchSuffixes.ts', 'server/src/coord/researchNames.ts',
  'server/src/coord/researchFetchTarget.ts', 'server/src/coord/researchQuestion.ts', 'server/src/coord/researchRecord.ts',
  // PR 3 (the rows and the switch): the moves and the shadow ask, the throttle, the retention cutoffs. Pure deciders, no log.
  'server/src/coord/researchAsk.ts', 'server/src/coord/egressThrottle.ts', 'server/src/coord/researchRetention.ts',
  // PR 4 (the fetcher): the hop decider and the fetch ports. Pure, no log, no egress (`FETCH_EGRESS` below holds the rest).
  'server/src/coord/researchFetchHop.ts', 'server/src/coord/researchPorts.ts',
];
/** The classifier's research half: its home, and the research modules that may call it. */
const CLASSIFIER_HOME = 'server/src/coord/decisionModel.ts';
const CLASSIFIER_FNS = ['addressClassOf', 'isGlobalUnicast', 'addressKeyOf'];
/** Each later caller's file. PR 3 (the ask door, in shadow): the door, the facts reader, the private store's research rows and
 *  their owner, and the response lane's retention pass. None of them reaches the network: the door's imports are held below. */
export const RESEARCH_CALLERS: readonly string[] = [
  'server/src/coord/overlordResearchRoutes.ts', 'server/src/coord/researchFacts.ts', 'server/src/operatorModel/researchStore.ts',
  'server/src/operatorModel/store.ts', 'server/src/responses/lane.ts',
  // PR 4 (the fetcher): the lane's one egress, `FETCH_EGRESS` below. Built, not composed: PR 5's fetch door composes it (D-9479).
  'server/src/coord/researchFetcher.ts', 'server/src/coord/researchResolver.ts', 'server/src/coord/researchFetchChild.ts',
  // PR 4 (Task 8): the server's own facts, read through the resolver port it is handed; no network module of its own.
  'server/src/coord/researchOwnFacts.ts',
];
/** The research lane's one egress (PR 4): the fetcher adapter, its resolver and its child. Each may reach the network; nothing in
 *  `server/src` outside this set imports one of them, but an importer `FETCH_EGRESS_IMPORTERS` names for it. */
const FETCH_EGRESS: readonly string[] = [
  'server/src/coord/researchFetcher.ts', 'server/src/coord/researchResolver.ts', 'server/src/coord/researchFetchChild.ts',
];
const FETCH_EGRESS_IMPORTERS: Readonly<Record<string, readonly string[]>> = {};
/** The child's whole import list: four Node modules, nothing under `server/src` or `shared/` (it runs from its source too). */
const CHILD_FILE = 'server/src/coord/researchFetchChild.ts';
const CHILD_IMPORTS = ['node:crypto', 'node:http', 'node:https', 'node:zlib'];
/** The ask door's file (PR 3): in shadow it reaches nothing outside the server, which its imports and calls show. */
const ASK_DOOR = 'server/src/coord/overlordResearchRoutes.ts';
/** Network/process modules and named outbound adapters, not the pure address rule or a type-only edge. */
const EGRESS_IMPORT = /^(?:node:)?(?:dns(?:\/promises)?|http|https|http2|net|tls|dgram|child_process)$|^(?:undici|node-fetch)$|fetcher|sessionHost|renewalHost|mail/iu;
const EGRESS_CALL = /^(?:fetch|lookup|resolve4|resolve6|request|get|spawn|exec|execFile|insertMail|queueMail|sendMail|prompt)$/u;
const runtimeEdge = (e: ParsedFile['imports'][number]): boolean => !e.typeOnly
  && !(e.names.length > 0 && e.names.every((n) => e.typeNames?.includes(n)));

/** Syntax census, not a proof against aliases, dynamically assembled names or transitive callees. */
function egressOf(file: string, parsed: ParsedFile): string[] {
  const found = [
    ...parsed.imports.filter((e) => runtimeEdge(e) && EGRESS_IMPORT.test(e.specifier)).map((e) => `${file} imports ${e.specifier}`),
    ...parsed.calls.filter((c) => c.name !== null && EGRESS_CALL.test(c.name) && !/^app\./u.test(c.callee)
      && !(c.name === 'exec' && c.callee.startsWith('/'))).map((c) => `${file} calls ${c.callee}`),
  ];
  const sf = ts.createSourceFile(file, parsed.text, ts.ScriptTarget.Latest, true);
  const visit = (n: ts.Node): void => {
    if (ts.isNewExpression(n) && (/^(?:(?:globalThis|window)\.)?(?:WebSocket|EventSource)$/u.test(n.expression.getText(sf))
      || (ts.isElementAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression)
        && /^(?:globalThis|window)$/u.test(n.expression.expression.text) && ts.isStringLiteralLike(n.expression.argumentExpression)
        && /^(?:WebSocket|EventSource)$/u.test(n.expression.argumentExpression.text)))) {
      found.push(`${file} constructs ${n.expression.getText(sf)}`);
    }
    if (ts.isCallExpression(n) && ts.isElementAccessExpression(n.expression)
      && ts.isStringLiteralLike(n.expression.argumentExpression) && n.expression.argumentExpression.text === 'fetch') {
      found.push(`${file} calls ${n.expression.getText(sf)}`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

/** Only the research registration and local function-valued bindings it references, not neighbouring routes. */
function researchWiringOf(text: string): { source: string; names: Set<string>; count: number } {
  const sf = ts.createSourceFile('server.ts', text, ts.ScriptTarget.Latest, true);
  const registrations: ts.CallExpression[] = [];
  const collect = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'registerOverlordResearchRoutes') registrations.push(n);
    ts.forEachChild(n, collect);
  };
  collect(sf);
  const bindings = new Map<string, ts.Expression>();
  for (const registration of registrations) {
    let scope: ts.Node = registration;
    while (scope.parent && !ts.isBlock(scope) && !ts.isSourceFile(scope)) scope = scope.parent;
    if (ts.isBlock(scope) || ts.isSourceFile(scope)) {
      for (const st of scope.statements) if (ts.isVariableStatement(st)) {
        for (const d of st.declarationList.declarations) {
          if (ts.isIdentifier(d.name) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) {
            bindings.set(d.name.text, d.initializer);
          }
        }
      }
    }
  }
  const names = new Set<string>();
  const chunks: string[] = [];
  const seen = new Set<ts.Node>();
  const follow = (root: ts.Node): void => {
    if (seen.has(root)) return;
    seen.add(root);
    chunks.push(root.getText(sf));
    const visit = (n: ts.Node): void => {
      if (ts.isIdentifier(n)) {
        names.add(n.text);
        const binding = /^research/u.test(n.text) ? bindings.get(n.text) : undefined;
        if (binding) follow(binding);
      }
      ts.forEachChild(n, visit);
    };
    visit(root);
  };
  registrations.forEach(follow);
  return { source: chunks.join(';\n'), names, count: registrations.length };
}

/** Imports in server.ts are shared: count a dangerous one only when its local binding is used by the research closures. */
function wiringEgressOf(text: string): string[] {
  const wiring = researchWiringOf(text);
  const sf = ts.createSourceFile('server.ts', text, ts.ScriptTarget.Latest, true);
  const imports: string[] = [];
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier) || !st.importClause || st.importClause.isTypeOnly) continue;
    const clause = st.importClause;
    const local = [clause.name?.text];
    if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) local.push(clause.namedBindings.name.text);
    if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      local.push(...clause.namedBindings.elements.filter((e) => !e.isTypeOnly).map((e) => e.name.text));
    }
    if (EGRESS_IMPORT.test(st.moduleSpecifier.text) && local.some((n) => n !== undefined && wiring.names.has(n))) {
      imports.push(`server.ts imports ${st.moduleSpecifier.text}`);
    }
  }
  return [...(wiring.count === 1 ? [] : [`server.ts research registrations: ${wiring.count}`]), ...imports,
    ...egressOf('server.ts research wiring', parseSource(wiring.source))];
}
/** The one file outside the research modules that keys addresses through `addressKeyOf`, for a question of its own: the peer
 *  locality's `canonicalAddress`, since `addressKeyOf` is the one fold of the IPv4-mapped form (fix round 1, F4). It may call
 *  that function alone: never the fetcher's question (`addressClassOf`, `isGlobalUnicast`), and never a research module. */
const ADDRESS_KEY_CALLERS: readonly string[] = ['server/src/isolationFacts.ts'];

const resolve = (file: string, spec: string): string | null =>
  (spec.startsWith('.') ? path.posix.join(path.posix.dirname(file), spec).replace(/\.js$/u, '.ts') : null);

/** Every problem in one parsed file, as one line each. */
function problemsOf(file: string, parsed: Pick<ParsedFile, 'imports' | 'calls'>, callers: readonly string[]): string[] {
  const problems: string[] = [];
  const isResearch = RESEARCH_MODULES.includes(file);
  const allowed = isResearch || callers.includes(file);
  if (!allowed) {
    for (const edge of parsed.imports) {
      const target = resolve(file, edge.specifier);
      if (target !== null && RESEARCH_MODULES.includes(target)) problems.push(`${file} imports ${target} and is not in RESEARCH_CALLERS`);
    }
  }
  for (const c of parsed.calls) {
    const keyOnly = c.name === 'addressKeyOf' && ADDRESS_KEY_CALLERS.includes(file);
    if (c.name !== null && CLASSIFIER_FNS.includes(c.name) && file !== CLASSIFIER_HOME && !allowed && !keyOnly) {
      problems.push(`${file} calls ${c.name} and is not in RESEARCH_CALLERS`);
    }
    if (isResearch && /^console\./u.test(c.callee)) problems.push(`${file} writes a log line (${c.callee})`);
  }
  return problems;
}

const SERVER_SRC = ALL.filter((f) => rel(f).startsWith('server/src/'));

describe('the research lane\'s callers (W2r PR 2: nothing is reachable at merge, no egress)', () => {
  it('no file in server/src but the research modules imports them or calls the classifier\'s research half, and none of them logs', () => {
    const problems = SERVER_SRC.flatMap((f) => problemsOf(rel(f), parsedFile(f), RESEARCH_CALLERS));
    expect(problems).toEqual([]);
  });

  it('the research modules exist, and RESEARCH_CALLERS names only files that exist', () => {
    const files = new Set(SERVER_SRC.map(rel));
    for (const f of [...RESEARCH_MODULES, CLASSIFIER_HOME, ...RESEARCH_CALLERS, ...ADDRESS_KEY_CALLERS]) expect(files.has(f), f).toBe(true);
  });

  const DOOR = 'server/src/coord/overlordRoutes.ts';
  const CONTROLS: readonly [string, string, string, readonly string[], RegExp | null][] = [
    ['a door that imports the question check', DOOR, "import { researchQuestionVerdict } from './researchQuestion.js';", [], /imports server\/src\/coord\/researchQuestion\.ts/],
    ['a door that imports the fetch rule by type only', DOOR, "import type { FetchFacts } from './researchFetchTarget.js';", [], /imports server\/src\/coord\/researchFetchTarget\.ts/],
    ['a door that calls isGlobalUnicast', DOOR, "const g = isGlobalUnicast('a');", [], /calls isGlobalUnicast/],
    ['the decision model calling its own classifier holds', CLASSIFIER_HOME, "const c = addressClassOf('a');", [], null],
    ['a research module calling the classifier holds', 'server/src/coord/researchFetchTarget.ts', "const g = isGlobalUnicast('a');", [], null],
    ['a research module that logs', 'server/src/coord/researchRecord.ts', "console.warn('ccrc-server: record');", [], /writes a log line/],
    ['a listed caller holds', DOOR, "import { researchQuestionVerdict } from './researchQuestion.js';", [DOOR], null],
    // Fix round 1, F4: the address key's one other caller may key an address, and nothing more.
    ['the peer locality keying an address holds', 'server/src/isolationFacts.ts', "const k = addressKeyOf('a');", [], null],
    ['the peer locality asking the fetcher\'s question', 'server/src/isolationFacts.ts', "const c = addressClassOf('a');", [], /calls addressClassOf/],
    ['the peer locality importing a research module', 'server/src/isolationFacts.ts', "import { fetchUrlVerdict } from './coord/researchFetchTarget.js';", [], /imports server\/src\/coord\/researchFetchTarget\.ts/],
    ['a door keying an address', DOOR, "const k = addressKeyOf('a');", [], /calls addressKeyOf/],
  ];
  it.each(CONTROLS)('CONTROL: %s', (_name, file, src, callers, red) => {
    const problems = problemsOf(file, parseSource(src), callers);
    if (red === null) expect(problems).toEqual([]);
    else expect(problems.some((p) => red.test(p)), problems.join('\n')).toBe(true);
  });
});

/** An import of a fetch egress file from outside the set, not named for it. */
function egressImportsOf(file: string, parsed: Pick<ParsedFile, 'imports'>): string[] {
  if (FETCH_EGRESS.includes(file)) return [];
  return parsed.imports.flatMap((edge) => {
    const target = resolve(file, edge.specifier);
    return target !== null && FETCH_EGRESS.includes(target) && !(FETCH_EGRESS_IMPORTERS[target] ?? []).includes(file)
      ? [`${file} imports ${target}, the research lane's egress`] : [];
  });
}

describe('the fetcher is the research lane\'s one egress (W2r PR 4)', () => {
  const parsedOf = (file: string): ParsedFile => {
    const f = ALL.find((x) => rel(x) === file);
    expect(f, file).toBeDefined();
    return parsedFile(f!);
  };

  it('no file in server/src outside the egress imports one of its files', () => {
    expect(SERVER_SRC.flatMap((f) => egressImportsOf(rel(f), parsedFile(f)))).toEqual([]);
  });

  // Imports only: the call census matches by name, and a pure module's `URLSearchParams#get` or `RegExp#exec` is no egress.
  it('the research modules import no network or process module and no outbound adapter', () => {
    expect(RESEARCH_MODULES.flatMap((file) => parsedOf(file).imports.filter((e) => runtimeEdge(e) && EGRESS_IMPORT.test(e.specifier))
      .map((e) => `${file} imports ${e.specifier}`))).toEqual([]);
  });

  it('the child imports four Node modules and nothing else', () => {
    expect(parsedOf(CHILD_FILE).imports.map((e) => e.specifier).sort()).toEqual(CHILD_IMPORTS);
  });

  it('the egress files exist, and none writes a log line', () => {
    for (const file of FETCH_EGRESS) {
      expect(parsedOf(file).calls.filter((c) => /^console\./u.test(c.callee)).map((c) => c.callee), file).toEqual([]);
    }
  });

  it.each([
    ['a door importing the fetcher', 'server/src/coord/overlordRoutes.ts', "import { researchFetcher } from './researchFetcher.js';", /researchFetcher\.ts, the research lane's egress/],
    ['the ask door importing the resolver', ASK_DOOR, "import { systemResolver } from './researchResolver.js';", /researchResolver\.ts, the research lane's egress/],
    ['the fetcher importing its child holds', 'server/src/coord/researchFetcher.ts', "import { FETCH_CHILD_FLAG } from './researchFetchChild.js';", null],
  ] as const)('CONTROL: %s', (_name, file, src, red) => {
    const problems = egressImportsOf(file, parseSource(src));
    if (red === null) expect(problems).toEqual([]);
    else expect(problems.some((p) => red.test(p)), problems.join('\n')).toBe(true);
  });
});

describe('the shadow ask reaches nothing outside the server (W2r PR 3)', () => {
  const SHADOW_FILES = [ASK_DOOR, 'server/src/coord/researchAsk.ts', 'server/src/coord/researchFacts.ts'];
  it.each(SHADOW_FILES)('%s imports no outbound adapter and calls no egress primitive', (file) => {
    const f = ALL.find((x) => rel(x) === file);
    expect(f, file).toBeDefined();
    expect(egressOf(file, parsedFile(f!))).toEqual([]);
  });

  it('checks only the research registration and its local research closures in the composition root', () => {
    const f = ALL.find((x) => rel(x) === 'server/src/server.ts');
    expect(f).toBeDefined();
    const text = readFileSync(f!, 'utf8');
    const wiring = researchWiringOf(text);
    expect(wiring.names.has('researchFactsOf')).toBe(true);
    expect(wiring.names.has('serverResearchSourcesOf')).toBe(true);
    expect(wiring.names.has('SHAPE_ONLY_MASKER')).toBe(true);
    expect(wiringEgressOf(text)).toEqual([]);
  });

  const EGRESS_CONTROLS: readonly [string, string, RegExp | null][] = [
    ['a name lookup module', "import { lookup } from 'node:dns';", /imports node:dns/],
    ['a bare name lookup module', "import { lookup } from 'dns';", /imports dns/],
    ['node dns promises', "import { resolve } from 'node:dns/promises';", /imports node:dns\/promises/],
    ['bare dns promises', "import { resolve } from 'dns/promises';", /imports dns\/promises/],
    ['a bare network module', "import net from 'net';", /imports net/],
    ['a process module', "import { spawn } from 'child_process';", /imports child_process/],
    ['a type-only address rule holds', "import type { ResearchNameListState } from './researchFetchTarget.js';", null],
    ['a per-name type import holds', "import { type ResearchNameListState } from './researchFetchTarget.js';", null],
    ['the pure address rule is not a fetcher', "import { fetchTargetVerdict } from './researchFetchTarget.js';", null],
    ['an https module', "import https from 'node:https';", /imports node:https/],
    ['a fetcher', "import { fetchPage } from './researchFetcher.js';", /imports \.\/researchFetcher\.js/],
    ['a session host', "import { renewalHostOf } from '../continuity/sessionHost.js';", /imports \.\.\/continuity\/sessionHost\.js/],
    ['a mail sender', "import { sendMail } from './mailSend.js';", /imports \.\/mailSend\.js/],
    ['a global fetch call', "const r = await fetch('https://a.example');", /calls fetch/],
    ['a bracket fetch call', "globalThis['fetch']('https://a.example');", /calls globalThis\['fetch'\]/],
    ['a WebSocket constructor', "new WebSocket('wss://a.example');", /constructs WebSocket/],
    ['a global EventSource constructor', "new globalThis.EventSource('https://a.example');", /constructs globalThis\.EventSource/],
    ['a regular expression match holds', "const match = /^user/.exec(value);", null],
    ['a route registration holds', "app.get('/x', () => null);", null],
    ['the store write holds', "store.recordResearchAsk(a, line);", null],
  ];
  it.each(EGRESS_CONTROLS)('CONTROL: %s', (_name, src, red) => {
    const found = egressOf(ASK_DOOR, parseSource(src));
    if (red === null) expect(found).toEqual([]);
    else expect(found.some((p) => red.test(p)), found.join('\n')).toBe(true);
  });

  const WIRING_CONTROLS: readonly [string, string, RegExp | null][] = [
    ['a fetch in facts', "registerOverlordResearchRoutes(app, { facts: () => fetch('https://a.example') });", /calls fetch/],
    ['a constructor in a local research closure', "const researchMask = () => new WebSocket('wss://a.example'); registerOverlordResearchRoutes(app, { maskText: researchMask });", /constructs WebSocket/],
    ['an imported lookup used through an alias', "import { lookup as findName } from 'dns/promises'; registerOverlordResearchRoutes(app, { facts: () => findName('a.example') });", /imports dns\/promises/],
    ['an unused outbound import and neighbouring route hold', "import { lookup } from 'node:dns'; app.get('/other', () => fetch('https://a.example')); registerOverlordResearchRoutes(app, { facts: () => null });", null],
    ['a missing registration fails closed', "app.get('/other', () => null);", /research registrations: 0/],
  ];
  it.each(WIRING_CONTROLS)('WIRING CONTROL: %s', (_name, src, red) => {
    const found = wiringEgressOf(src);
    if (red === null) expect(found).toEqual([]);
    else expect(found.some((p) => red.test(p)), found.join('\n')).toBe(true);
  });
});

describe('the suffix lists and the research project\'s name are each defined once', () => {
  // The research project's name has ONE named second home (PR 3): coord.db's migration that seeds the `overlord-research` row of
  // the Shadow lanes card, because a frozen migration's SQL cannot import a constant. Every other source reads `RESEARCH_PROJECT`.
  const HOMES: Readonly<Record<string, readonly string[]>> = {
    "'trycloudflare.com'": ['shared/suffixTraps.ts'],
    "'sslip.io'": ['shared/suffixTraps.ts'],
    "'overlord-research'": ['server/src/coord/schema.ts', 'shared/research.ts'],
  };
  it.each(Object.entries(HOMES))('%s is spelled in its homes only, %s', (literal, homes) => {
    const holders = ALL.filter((f) => readFileSync(f, 'utf8').includes(literal)).map(rel).sort();
    expect(holders).toEqual(homes);
  });
});
