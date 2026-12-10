// Every relative link in the manual resolves (spec 2026-12-09-readme-rewrite-design.md §2.1). The manual is the README's
// text moved two levels down, to `docs/manual/README.md`, so a link written for the root (`LICENSE`, `deploy/…`,
// `docs/superpowers/…`) points at nothing once it moved. Each relative Markdown link target, resolved from the manual's
// own directory, must name a file `git ls-files` lists, or a directory holding one.
//
// KNOWN WIDTH: a link inside a fenced block or an inline code span is not a link and is not read; a raw HTML `href`
// and an anchor (`#section`, or the part after `#`) are not checked.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANUAL_PATH, readManual } from './manualText.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The relative link targets of a Markdown text, outside fenced blocks and inline code: inline links and images
 *  (`[t](x)`, `![t](x)`) and reference definitions (`[t]: x`), less any address with a scheme and any bare anchor. */
function relativeTargets(md: string): string[] {
  const out: string[] = [];
  let fenced = false;
  for (const raw of md.split('\n')) {
    if (/^\s*(```|~~~)/.test(raw)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const line = raw.replace(/`[^`]*`/g, '');
    for (const m of line.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) out.push(m[1]!);
    const def = /^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/.exec(line);
    if (def) out.push(def[1]!);
  }
  return out.filter((t) => !/^[a-z][a-z0-9+.-]*:/i.test(t) && !t.startsWith('#'));
}

/** Each target, resolved from `from` (a repository-relative file), that names no listed file and no directory holding
 *  one, as written. */
function brokenLinks(from: string, md: string, listed: ReadonlySet<string>): string[] {
  const dir = path.posix.dirname(from);
  return relativeTargets(md).filter((t) => {
    const bare = decodeURIComponent(t.replace(/[?#].*$/, ''));
    const at = path.posix.normalize(path.posix.join(dir, bare)).replace(/\/$/, '');
    if (at === '..' || at.startsWith('../')) return true;
    return !listed.has(at) && ![...listed].some((f) => f.startsWith(`${at}/`));
  });
}

const LISTED: ReadonlySet<string> = new Set(execFileSync('git', ['ls-files', '-z', '--cached', '--others',
  '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean));

describe('the manual\'s relative links resolve from docs/manual/', () => {
  it('every relative link target names a tracked file or directory', () => {
    const manual = readManual();
    expect(relativeTargets(manual).length, 'the manual has relative links to check').toBeGreaterThan(0);
    expect(brokenLinks(MANUAL_PATH, manual, LISTED)).toEqual([]);
  });

  it('a link written for the root is broken from the manual, and the same link climbing two levels is not', () => {
    const listed = new Set(['LICENSE', 'deploy/ccrc.env.example', 'docs/manual/README.md', 'docs/a/b.md']);
    const md = [
      'See [the licence](LICENSE), [the example](deploy/ccrc.env.example "env") and [the docs](docs/a).',
      'Fine: [l](../../LICENSE), [e](../../deploy/ccrc.env.example#top), [d](../a/b.md), [self](README.md).',
      'Skipped: [web](https://example.com/x), [anchor](#license), [mail](mailto:a@example.com), `[code](LICENSE)`.',
      '```', '[fenced](LICENSE)', '```',
      '[ref]: deploy/ccrc.env.example',
      'Above the root: [up](../../../x).',
    ].join('\n');
    expect(brokenLinks('docs/manual/README.md', md, listed))
      .toEqual(['LICENSE', 'deploy/ccrc.env.example', 'docs/a', 'deploy/ccrc.env.example', '../../../x']);
  });
});
