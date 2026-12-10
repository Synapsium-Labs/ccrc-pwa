// The root README.md is the front page, and this file pins what it must and must not say (spec
// 2026-12-09-readme-rewrite-design.md §3). The full text of the old README lives in the manual
// (`docs/manual/README.md`, read through `./manualText.js`); this test reads the root file by its own path.
//
// What it pins:
// - the first heading is the full product name, `# Overlord ADE`, and the manual's first heading is not;
// - the clone line names the repository's new name, and the licence is named;
// - none of the claims the front page must not make (a feature the product does not sell on the front page, a
//   superlative, or the old repository name) appears, and neither the front page nor the manual names the old
//   repository path;
// - every relative link in the front page names a file git lists.
// Each forbidden pattern has a guard on the guard: a sample sentence containing the phrase must match it, so a mistyped
// pattern cannot pass over nothing.
//
// D-9521: the front page says the old names keep working in the census's own sentence (OLD_NAMES_SENTENCE,
// docs-command-names.test.ts) instead of the spec draft's short parenthetical, because the README names a new command
// and that census requires the sentence once in every doc that does.
//
// KNOWN WIDTH: a forbidden idea worded another way is not seen; a link inside a fenced block or an inline code span, a
// raw HTML `href`, and an anchor are not read.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManual } from './manualText.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const README = readFileSync(path.join(ROOT, 'README.md'), 'utf8');

const OLD_REPO = /Synapsium-Labs\/ccrc-pwa/;

/** What the front page must not say, each with a sample sentence that contains the phrase. */
const FORBIDDEN: readonly { readonly name: string; readonly re: RegExp; readonly sample: string }[] = [
  { name: 'across accounts', re: /across (an )?accounts?/i, sample: 'It works across an account boundary, across accounts too.' },
  { name: 'auto-swap', re: /auto-?swap/i, sample: 'The Auto-Swap moves a session; so does autoswap.' },
  { name: 'usage credits', re: /usage credits/i, sample: 'It never spends Usage Credits.' },
  { name: 'subscription', re: /subscription/i, sample: 'Your Subscription pays for it.' },
  { name: 'the only', re: /\bthe only\b/i, sample: 'It is the only tool that does this.' },
  { name: 'the old repository path', re: OLD_REPO, sample: 'git clone https://github.com/Synapsium-Labs/ccrc-pwa.git' },
  {
    name: 'a comparison that rests on accounts or fences',
    re: /found no other tool that[^.]*(how far|fences?|accounts)/i,
    sample: 'We found no other tool that fences projects to the accounts they may use.',
  },
];

/** A Markdown text's relative link targets, outside fenced blocks and inline code, fragments stripped (the pattern of
 *  `manual-links.test.ts`, which resolves the manual's links from its own directory). */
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
  return out.filter((t) => !/^[a-z][a-z0-9+.-]*:/i.test(t) && !t.startsWith('#')).map((t) => decodeURIComponent(t.replace(/[?#].*$/, '')));
}

/** Each target, from the repository root, that names no listed file and no directory holding one. */
function brokenLinks(md: string, listed: ReadonlySet<string>): string[] {
  return relativeTargets(md).filter((t) => {
    const at = path.posix.normalize(t).replace(/\/$/, '');
    if (at === '..' || at.startsWith('../')) return true;
    return !listed.has(at) && ![...listed].some((f) => f.startsWith(`${at}/`));
  });
}

const LISTED: ReadonlySet<string> = new Set(execFileSync('git', ['ls-files', '-z', '--cached', '--others',
  '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean));

/** The first line of a Markdown text that is a level-1 heading, outside a fenced block. */
function firstH1(md: string): string | null {
  let fenced = false;
  for (const l of md.split('\n')) {
    if (/^\s*(```|~~~)/.test(l)) { fenced = !fenced; continue; }
    if (!fenced && /^#\s/.test(l)) return l.trimEnd();
  }
  return null;
}

describe('the root README is the front page', () => {
  it('its first heading is the full name', () => {
    expect(firstH1(README)).toBe('# Overlord ADE');
  });

  it('the full name stands once: a second line naming it is not the front page', () => {
    expect(README.split('\n').filter((l) => /Overlord ADE/.test(l))).toEqual(['# Overlord ADE']);
  });

  it('it names the clone address and the licence', () => {
    expect(README).toContain('https://github.com/Synapsium-Labs/overlord.git');
    expect(README).toContain('AGPL-3.0');
  });

  it('it makes none of the claims the front page must not make', () => {
    for (const f of FORBIDDEN) expect(README, f.name).not.toMatch(f.re);
  });

  it('each forbidden pattern matches its own sample (the guard on the guard)', () => {
    for (const f of FORBIDDEN) expect(f.sample, f.name).toMatch(f.re);
    expect('We found no other tool that puts every wave of a plan past an independent reviewer.')
      .not.toMatch(FORBIDDEN.find((f) => f.name.startsWith('a comparison'))!.re);
  });

  it('every relative link names a tracked file or directory', () => {
    expect(relativeTargets(README).length, 'the front page has relative links to check').toBeGreaterThan(0);
    expect(brokenLinks(README, LISTED)).toEqual([]);
  });

  it('a link to a missing file is found, and an anchor, an address and a code span are not', () => {
    const listed = new Set(['LICENSE', 'docs/manual/README.md']);
    const md = '[a](LICENSE) [b](docs/manual/README.md#privacy) [c](NOPE.md) [d](#x) [e](https://example.com/y) `[f](NOPE2.md)`';
    expect(brokenLinks(md, listed)).toEqual(['NOPE.md']);
  });
});

describe('the manual is the manual, under the new repository name', () => {
  it('it names the old repository path nowhere', () => {
    expect(readManual()).not.toMatch(OLD_REPO);
  });

  it('its first heading is not the product\'s full name', () => {
    const h = firstH1(readManual());
    expect(h).not.toBeNull();
    expect(h).not.toMatch(/\bADE\b/);
  });

  it('the first-heading reader finds a heading after a fenced one and none in a text without one', () => {
    expect(firstH1('```\n# Overlord ADE\n```\n# The manual\n')).toBe('# The manual');
    expect(firstH1('no heading\n')).toBeNull();
    expect('# Overlord ADE').toMatch(/\bADE\b/);
  });
});
