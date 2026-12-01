// The installed app's manifest (the rebrand to Overlord, design 2026-11-29 §2.4 and §4.1; review 4400 F3). The name and
// the short name say Overlord; `start_url`, `scope` and the icons never change, so an app installed before the rebrand
// stays the same app on the home screen and in the app switcher, under its new name.
//
// `vite.config.ts` is read as TEXT, as `markdown-runner` and `shadcn-alias` read it: it is a module with plugins and
// imports, and the manifest is a literal inside `VitePWA({ manifest: { … } })`.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const PWA = path.join(import.meta.dirname, '..');
const config = readFileSync(path.join(PWA, 'vite.config.ts'), 'utf8');

/** The manifest literal: from `manifest: {` to the `workbox:` key that follows it. */
function manifestBlock(): string {
  const start = config.indexOf('manifest: {');
  const end = config.indexOf('workbox:', start);
  expect(start, 'the manifest literal').toBeGreaterThan(-1);
  expect(end, 'the key after it').toBeGreaterThan(start);
  return config.slice(start, end);
}

/** The value of one top-level string field of the manifest, or `null` when it is not there exactly once. */
function field(name: string): string | null {
  const hits = [...manifestBlock().matchAll(new RegExp(`^\\s*${name}: '([^']*)',$`, 'gm'))];
  return hits.length === 1 ? hits[0]![1]! : null;
}

describe('the installed app stays the same app', () => {
  it('is named Overlord, long and short', () => {
    expect(field('name')).toBe('Overlord');
    expect(field('short_name')).toBe('Overlord');
  });

  it('starts at the root, and its scope is the root', () => {
    expect(field('start_url')).toBe('/');
    expect(field('scope')).toBe('/');
  });

  it('keeps its four icons, by path, size and purpose, and each file ships', () => {
    const icons = [...manifestBlock().matchAll(/src: '([^']+)',\s*sizes: '([^']+)',\s*type: '([^']+)',\s*purpose: '([^']+)'/g)]
      .map((m) => `${m[1]} ${m[2]} ${m[3]} ${m[4]}`);
    expect(icons).toEqual([
      '/icons/icon-192.png 192x192 image/png any',
      '/icons/icon-512.png 512x512 image/png any',
      '/icons/icon-maskable-192.png 192x192 image/png maskable',
      '/icons/icon-maskable-512.png 512x512 image/png maskable',
    ]);
    for (const icon of icons) {
      const file = icon.split(' ')[0]!;
      expect(existsSync(path.join(PWA, 'public', file)), file).toBe(true);
    }
  });

  it('has no `id`, so the browser keeps deriving the app\'s identity from `start_url`, as it always has', () => {
    expect(manifestBlock()).not.toMatch(/^\s*id:/m);
  });
});
