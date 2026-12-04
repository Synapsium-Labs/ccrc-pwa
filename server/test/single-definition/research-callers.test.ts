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
import { parseSource, type ParsedFile } from '../scan/parse.js';
import { parsedFile } from '../scan/symbols.js';

/** The research lane's own modules: they may import each other and the classifier's research half. */
const RESEARCH_MODULES = [
  'server/src/coord/registrableDomain.ts', 'server/src/coord/researchSuffixes.ts', 'server/src/coord/researchNames.ts',
  'server/src/coord/researchFetchTarget.ts', 'server/src/coord/researchQuestion.ts', 'server/src/coord/researchRecord.ts',
];
/** The classifier's research half: its home, and the research modules that may call it. */
const CLASSIFIER_HOME = 'server/src/coord/decisionModel.ts';
const CLASSIFIER_FNS = ['addressClassOf', 'isGlobalUnicast', 'addressKeyOf'];
/** Each later caller's file. Empty at this tip: nothing is reachable at merge. */
export const RESEARCH_CALLERS: readonly string[] = [];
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

describe('the suffix lists and the research project\'s name are each defined once', () => {
  const HOMES: Readonly<Record<string, string>> = {
    "'trycloudflare.com'": 'shared/suffixTraps.ts',
    "'sslip.io'": 'shared/suffixTraps.ts',
    "'overlord-research'": 'shared/research.ts',
  };
  it.each(Object.entries(HOMES))('%s is spelled in one source, %s', (literal, home) => {
    const holders = ALL.filter((f) => readFileSync(f, 'utf8').includes(literal)).map(rel);
    expect(holders).toEqual([home]);
  });
});
