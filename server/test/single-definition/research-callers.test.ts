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
  // PR 3 (the rows and the switch): the moves and the shadow ask, the throttle, the retention cutoffs. Pure deciders, no log.
  'server/src/coord/researchAsk.ts', 'server/src/coord/egressThrottle.ts', 'server/src/coord/researchRetention.ts',
];
/** The classifier's research half: its home, and the research modules that may call it. */
const CLASSIFIER_HOME = 'server/src/coord/decisionModel.ts';
const CLASSIFIER_FNS = ['addressClassOf', 'isGlobalUnicast', 'addressKeyOf'];
/** Each later caller's file. PR 3 (the ask door, in shadow): the door, the facts reader, the private store's research rows and
 *  their owner, and the response lane's retention pass. None of them reaches the network: the door's imports are held below. */
export const RESEARCH_CALLERS: readonly string[] = [
  'server/src/coord/overlordResearchRoutes.ts', 'server/src/coord/researchFacts.ts', 'server/src/operatorModel/researchStore.ts',
  'server/src/operatorModel/store.ts', 'server/src/responses/lane.ts',
];
/** The ask door's file (PR 3): in shadow it reaches nothing outside the server, which its imports and calls show. */
const ASK_DOOR = 'server/src/coord/overlordResearchRoutes.ts';
/** What would let a file reach out: a network or process module, a fetcher, a name lookup, a session host or a mail sender. */
const EGRESS_IMPORT = /^node:(?:dns|http|https|http2|net|tls|dgram|child_process)$|^(?:undici|node-fetch)$|fetch|Fetcher|sessionHost|renewalHost|mail/iu;
const EGRESS_CALL = /^(?:fetch|lookup|resolve4|resolve6|request|get|spawn|exec|execFile|insertMail|queueMail|sendMail|prompt)$/u;
/** Every way a file could reach outside the server, one line each (the ask door's census, PR 3). */
function egressOf(file: string, parsed: Pick<ParsedFile, 'imports' | 'calls'>): string[] {
  return [
    ...parsed.imports.filter((e) => EGRESS_IMPORT.test(e.specifier)).map((e) => `${file} imports ${e.specifier}`),
    ...parsed.calls.filter((c) => c.name !== null && EGRESS_CALL.test(c.name) && !/^app\./u.test(c.callee)).map((c) => `${file} calls ${c.callee}`),
  ];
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

describe('the ask door reaches nothing outside the server (W2r PR 3: in shadow, nothing leaves)', () => {
  it('its file imports no network or process module, fetcher, session host or mail sender, and calls none', () => {
    const f = ALL.find((x) => rel(x) === ASK_DOOR);
    expect(f, ASK_DOOR).toBeDefined();
    expect(egressOf(ASK_DOOR, parsedFile(f!))).toEqual([]);
  });

  const EGRESS_CONTROLS: readonly [string, string, RegExp | null][] = [
    ['a name lookup module', "import { lookup } from 'node:dns';", /imports node:dns/],
    ['an https module', "import https from 'node:https';", /imports node:https/],
    ['a fetcher', "import { fetchPage } from './researchFetcher.js';", /imports \.\/researchFetcher\.js/],
    ['a session host', "import { renewalHostOf } from '../continuity/sessionHost.js';", /imports \.\.\/continuity\/sessionHost\.js/],
    ['a mail sender', "import { sendMail } from './mailSend.js';", /imports \.\/mailSend\.js/],
    ['a global fetch call', "const r = await fetch('https://a.example');", /calls fetch/],
    ['a route registration holds', "app.get('/x', () => null);", null],
    ['the store write holds', "store.recordResearchAsk(a, line);", null],
  ];
  it.each(EGRESS_CONTROLS)('CONTROL: %s', (_name, src, red) => {
    const found = egressOf(ASK_DOOR, parseSource(src));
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
