// THE EXPECTED-PATH READER'S DEFINITION (Overlord W2 relay A, first part, fix round 2; review 4245 F1; RQ3 of
// docs/superpowers/plans/2026-11-16-overlord-w2/w2-requests.md). A request's expected path is read by ONE reader,
// `server/src/coord/overlordRequests.ts#readExpectedPath`: a claim path's normal form holding no star, question mark or opening
// bracket. This census holds the definition side of "one reader"; `relay-callers.test.ts` holds its callers.
//   - The name `readExpectedPath` is defined or exported (a `function`, a `const`/`let`/`var`, or an `export { ... }` list, a
//     re-export included) only in the request record's deciders file.
//   - The glob spelling, a character class of exactly the star, the question mark and the opening bracket in any order, is in
//     the code of that file only, but for the one admitted holder below, whose reason is written beside it.
// It reads the code lines of every `.ts` file under `shared`, `server/src`, `pwa/src` and `agent/src` (comment lines are not
// code). KNOWN WIDTH: a glob test spelled another way (another class, a `.includes('*')`, a `.mjs` file) and a definition under
// another name are not seen; the callers census does not see an aliased import, a reference passed as a value or a bare import.
// The census is a pure function over file texts, so a planted file proves each rule fires.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL, rel, stallCodeText } from './helpers.js';

const HOME = 'server/src/coord/overlordRequests.ts';
const NAME = 'readExpectedPath';

/** Files that spell the glob class for another job, each with its reason. A new holder is red until it is written here. */
const ADMITTED_GLOB_HOLDERS: Readonly<Record<string, string>> = {
  // another process and another fact: the agent's test box budget asks whether a test run's argument is a glob
  'agent/src/testbox/budget.ts': 'the agent reads whether a test run argument is a glob, never a request path',
};

/** A definition or an export of the name: a function, a variable, or an `export { ... }` list (a re-export included). */
const DEFINES = new RegExp([
  `\\bfunction\\s*\\*?\\s*${NAME}\\b`,
  `\\b(?:const|let|var)\\s+${NAME}\\b`,
  `\\bexport\\s+(?:type\\s+)?\\{[^}]*\\b${NAME}\\b[^}]*\\}`,
].join('|'), 'u');
/** The glob class: `[`, then the star, the question mark and the opening bracket in any order, then `]`. */
const GLOB_CLASS = /\[(?:\*\?\[|\*\[\?|\?\*\[|\?\[\*|\[\*\?|\[\?\*)\]/u;

/** Every problem in a set of files, as one line each. */
export function readerProblems(files: readonly { readonly file: string; readonly code: string }[]): string[] {
  const problems: string[] = [];
  for (const { file, code } of files) {
    if (file !== HOME && DEFINES.test(code)) problems.push(`${file} defines or exports ${NAME}`);
    if (file !== HOME && !Object.hasOwn(ADMITTED_GLOB_HOLDERS, file) && GLOB_CLASS.test(code)) {
      problems.push(`${file} spells the expected-path glob class`);
    }
  }
  return problems;
}

const TREE = ALL.map((f) => ({ file: rel(f), code: stallCodeText(readFileSync(f, 'utf8')) }));

describe('the expected-path reader is defined once (review 4245 F1)', () => {
  it('only the request record\'s deciders define or export readExpectedPath, or spell the glob class', () => {
    expect(readerProblems(TREE)).toEqual([]);
  });

  it('the home defines it and spells the class, and each admitted holder still spells it', () => {
    const home = TREE.find((t) => t.file === HOME);
    expect(home && DEFINES.test(home.code)).toBe(true);
    expect(home && GLOB_CLASS.test(home.code)).toBe(true);
    for (const file of Object.keys(ADMITTED_GLOB_HOLDERS)) {
      const held = TREE.find((t) => t.file === file);
      expect(held && GLOB_CLASS.test(held.code), file).toBe(true);
    }
  });

  const DOOR = 'server/src/coord/overlordRoutes.ts';
  const CONTROLS: readonly [string, string, string, RegExp | null][] = [
    ['a second function with its own glob test', DOOR, 'export function pathOk(p: string): boolean { return !/[*?[]/u.test(p); }', /spells the expected-path glob class/],
    ['the class spelled in another order', DOOR, 'const G = /[?[*]/;', /spells the expected-path glob class/],
    ['a second export of the name', DOOR, `export { ${NAME} } from './overlordRequests.js';`, new RegExp(`defines or exports ${NAME}`)],
    ['a second definition of the name', 'shared/paths.ts', `export const ${NAME} = (p: string): string => p;`, new RegExp(`defines or exports ${NAME}`)],
    ['a second function of the name', 'pwa/src/lib/paths.ts', `function ${NAME}(p: string) { return p; }`, new RegExp(`defines or exports ${NAME}`)],
    ['the home holds', HOME, `const EXPECTED_PATH_GLOB = /[*?[]/u;\nexport function ${NAME}(raw: string) { return raw; }`, null],
    ['a caller holds', 'server/src/coord/relayBody.ts', `import { ${NAME} } from './overlordRequests.js';\nconst p = ${NAME}('a');`, null],
    ['an admitted holder holds', 'agent/src/testbox/budget.ts', 'const GLOB = /[*?[]/;', null],
    ['a class of two of the three holds', DOOR, 'const G = /[*?]/;', null],
  ];
  it.each(CONTROLS)('CONTROL: %s', (_name, file, code, red) => {
    const problems = readerProblems([{ file, code }]);
    if (red === null) expect(problems).toEqual([]);
    else expect(problems.some((p) => red.test(p)), problems.join('\n')).toBe(true);
  });
});
