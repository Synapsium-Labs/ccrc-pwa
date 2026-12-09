// The design system's package names: the one list every reader of the name takes (rebrand phase 2, departure
// `ui-package-two-names`).
//
// ui/package.json's `name` is the package's name of record. While the rename is in flight, pwa links ui's folder
// under a second, former name as well: two dependency keys, each `file:../ui`, so an import written before the rename
// and one written after reach the same folder and load one module. B2 removes the former key once no import at main or
// in an open pull request still names it, and this list shrinks with it.
//
// Every reader that keys on the package's name takes it from here, never from a literal: the React singleton's inline
// list (vite.react-singleton.ts), the guards that find the design system's imports in pwa/test, and the ring resolver in
// server/test/rings/resolveVite.ts. A guard keyed on a name nothing imports any more would pass everything, so the name
// is read, not spelled. Node-only: configs and tests import this file, never pwa/src.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const readJson = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(import.meta.dirname, file), 'utf8')) as Record<string, unknown>;

const uiName = readJson('../ui/package.json').name;
if (typeof uiName !== 'string' || uiName === '') throw new Error('ui/package.json declares no package name');

/** ui/package.json's name: the package's name of record. */
export const UI_PACKAGE: string = uiName;

const deps = (readJson('package.json').dependencies ?? {}) as Record<string, string>;
const linked = Object.keys(deps).filter((key) => deps[key] === 'file:../ui');
if (!linked.includes(UI_PACKAGE)) {
  throw new Error(`pwa/package.json does not link ui's folder under its name of record, ${UI_PACKAGE}`);
}

/** Every name pwa links ui's folder under, the name of record first: during the rename, the former name too. */
export const UI_PACKAGE_NAMES: readonly string[] = [UI_PACKAGE, ...linked.filter((key) => key !== UI_PACKAGE)];

/** True when `specifier` names the design system's entry: one of its names, with no subpath. */
export const isUiPackage = (specifier: string): boolean => UI_PACKAGE_NAMES.includes(specifier);
