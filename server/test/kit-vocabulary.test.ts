// Kit W1 Task A1: the L0 vocabulary of context C12 Kit (`shared/kit.ts`). Each derived list is the key list of the map
// the type is checked against, the refusals are the five words of the plan, and the file's one import is a type-only one (L0).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ccdSource } from './ccdWsHelpers.js';
import { CENSUS_PARTS, KIT_CCRC_PACKAGE, KIT_LAYER_SCOPES, KIT_PACKAGE_KINDS, KIT_REFUSALS, KIT_SOURCE_KINDS } from '../../shared/kit.js';

const SRC = readFileSync(new URL('../../shared/kit.ts', import.meta.url), 'utf8');

describe('shared/kit.ts, the Kit vocabulary', () => {
  it('names one package kind, two layer scopes, the five refusals and the seven census parts', () => {
    expect([...KIT_PACKAGE_KINDS]).toEqual(['claude-code-plugin']);
    expect([...KIT_SOURCE_KINDS]).toEqual(['github', 'git', 'url', 'directory', 'other']);
    expect([...KIT_LAYER_SCOPES]).toEqual(['role', 'project']);
    expect([...KIT_REFUSALS]).toEqual(['unknown-package', 'untrusted-source', 'overlord-hook', 'role-unmeasured', 'store-unreadable']);
    expect([...CENSUS_PARTS]).toEqual(['settings', 'settingsLocal', 'installedPlugins', 'marketplaces', 'skills', 'agents', 'userConfig']);
  });

  it('derives every list from a Record typed against its union, not a hand-kept array', () => {
    for (const [list, map] of [
      ['KIT_PACKAGE_KINDS', 'KIT_PACKAGE_KIND_MAP'], ['KIT_SOURCE_KINDS', 'KIT_SOURCE_KIND_MAP'],
      ['KIT_LAYER_SCOPES', 'KIT_LAYER_SCOPE_MAP'],
      ['KIT_REFUSALS', 'KIT_REFUSAL_MAP'], ['CENSUS_PARTS', 'CENSUS_PART_MAP'],
    ] as const) {
      expect(SRC, list).toMatch(new RegExp(`export const ${list}: readonly \\w+\\[\\] = Object\\.keys\\(${map}\\) as \\w+\\[\\];`));
      expect(SRC, map).toMatch(new RegExp(`const ${map}: Record<\\w+, true> =`));
    }
  });

  it('holds the built-in package every kit has (K12) as the name ccrc', () => {
    expect(KIT_CCRC_PACKAGE).toBe('ccrc');
  });

  it('is L0: its only imports are type-only, the read-failure words and (Kit W2) the role vocabulary', () => {
    expect(SRC).not.toMatch(/^import (?!type )/m);
    expect(SRC.match(/^import .*$/gm)).toEqual(["import type { ReadFailure } from './agent-protocol.js';",
      "import type { FleetRole } from './fleetRoles.js';"]);
    expect(SRC).toContain("export type CensusPartState = 'read' | 'malformed' | ReadFailure;");
  });
});

describe('ccd/ccd, the census verb\'s marketplace kinds', () => {
  it('_kit_marketplaces names exactly the source kinds of the vocabulary, less the fallback `other`', () => {
    const src = ccdSource();
    const open = src.indexOf('\n_kit_marketplaces() {');
    expect(open, '_kit_marketplaces was not found in ccd/ccd').toBeGreaterThanOrEqual(0);
    const close = src.indexOf('\n}\n', open);
    expect(close).toBeGreaterThan(open);
    const m = /\(\[([^\]]*)\] \| index\(\$k\)\)/.exec(src.slice(open, close + 3));
    expect(m, 'the kind list was not found in the body').not.toBeNull();
    const kinds = [...m![1]!.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    expect(kinds).toEqual(KIT_SOURCE_KINDS.filter((k) => k !== 'other'));
  });
});
