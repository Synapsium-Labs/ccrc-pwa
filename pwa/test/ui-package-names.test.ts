// The design system's names during the rename (rebrand phase 2, departure `ui-package-two-names`).
//
// ui/package.json names the package `@overlord/ui`; pwa links ui's folder under that name and, until B2 removes it,
// under the former name too. Both names must reach ONE module: two copies of the design system would be two React
// trees' worth of state, two theme catalogues and two sets of class constants, failing as a component that renders
// but does not match its siblings. This file measures that, through vitest's own resolver (the one the app's tests
// use, which `vite.react-singleton.ts`'s inline list routes both names through), rather than asserting it from the
// configs. Every name is read from `ui-package.ts`, so after B2 the file still holds with one name.
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { UI_PACKAGE, UI_PACKAGE_NAMES } from '../ui-package';

const PWA = path.join(import.meta.dirname, '..');
const UI = path.join(PWA, '..', 'ui');

describe('the design system under every name pwa links it by', () => {
  it('its name of record is the design\'s, read from ui/package.json', () => {
    const declared = (JSON.parse(readFileSync(path.join(UI, 'package.json'), 'utf8')) as { name: string }).name;
    expect(UI_PACKAGE).toBe(declared);
    expect(UI_PACKAGE).toBe('@overlord/ui');
    expect(UI_PACKAGE_NAMES[0]).toBe(UI_PACKAGE);
  });

  it('every name is a dependency of pwa on ui\'s folder, and no other dependency is', () => {
    const deps = (JSON.parse(readFileSync(path.join(PWA, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }).dependencies;
    expect(Object.keys(deps).filter((k) => deps[k] === 'file:../ui').sort()).toEqual([...UI_PACKAGE_NAMES].sort());
  });

  it.each([...UI_PACKAGE_NAMES])('the installed %s is a link to ui\'s folder', (name) => {
    expect(realpathSync(path.join(PWA, 'node_modules', name))).toBe(realpathSync(UI));
  });

  it('every name loads one and the same module', async () => {
    const loaded = await Promise.all(UI_PACKAGE_NAMES.map((name) => import(/* @vite-ignore */ name) as Promise<Record<string, unknown>>));
    const [first, ...rest] = loaded;
    expect(first?.Button).toBeDefined();
    for (const [i, other] of rest.entries()) {
      expect(other, `${UI_PACKAGE_NAMES[i + 1]} loaded a second copy of the design system`).toBe(first);
      expect(other?.THEMES).toBe(first?.THEMES);
    }
  });
});
