// The root README.md is the front page, and this file pins what it must and must not say (spec
// 2026-12-09-readme-rewrite-design.md §3). The full text of the old README lives in the manual
// (`docs/manual/README.md`, read through `./manualText.js`); this test reads the root file by its own path.
//
// What it pins:
// - the clone line names the repository's new name; the front page has a `## License` section, and that section
//   names AGPL-3.0 and points to the manual for the third-party notices (the badge's alt text does not count);
// - none of the phrases the front page must not use appears: a move between accounts, an automatic swap, usage
//   credits, a subscription, a plan type, a usage limit, 'the only', 'unlike other tools', the full name spelled out,
//   a comparison beyond its one clause, and the old repository path;
// - the manual names the old repository path nowhere, and no paragraph of it that runs `gh release` or
//   `gh attestation` names the old repository name in any spelling;
// - every relative link in the front page names a file git lists.
// Each forbidden pattern has a guard on the guard: a sample sentence containing the phrase must match it, so a mistyped
// pattern cannot pass over nothing.
//
// What it does not pin: the README's title and that no other README line names the full product name are pinned once,
// by docs-command-names.test.ts (README_TITLE, TITLE_EXEMPT), which also reads the manual's first heading and refuses
// the full name there. Spelling the title here would itself be a hit of that census, which refuses the full name in
// any tracked file under server/ but its own.
//
// D-9521: the front page says the old names keep working in the census's own sentence (OLD_NAMES_SENTENCE,
// docs-command-names.test.ts) instead of the spec draft's short parenthetical, because the README names a new command
// and that census requires the sentence once in every doc that does.
// D-9522: the README's title, its uniqueness and the full name's absence from the manual's first heading have one
// owner, docs-command-names.test.ts, and this file does not pin them a second time; that census's exemption is not
// widened to let it.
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
/** The old repository name in any spelling, for the release paragraphs, where a bare name stands for the address. */
const OLD_NAME = /ccrc[-_ ]?pwa/i;
/** A paragraph that runs a release or attestation command. */
const RELEASE_COMMAND = /\bgh (?:release|attestation)\b/;

/** The text of one `## <heading>` section: from its heading to the next level-two heading or the end, or null. */
function section(md: string, heading: string): string | null {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => l.trimEnd() === `## ${heading}`);
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  return lines.slice(start, end < 0 ? undefined : end).join('\n');
}

/** Each blank-line-separated paragraph that runs a release or attestation command and names the old repository. */
function oldNameInReleaseParagraphs(md: string): string[] {
  return md.split(/\n\s*\n/).filter((p) => RELEASE_COMMAND.test(p) && OLD_NAME.test(p));
}

/** What the front page must not say, each with a sample sentence that contains the phrase. */
const FORBIDDEN: readonly { readonly name: string; readonly re: RegExp; readonly sample: string }[] = [
  { name: 'across accounts', re: /across (an )?accounts?/i, sample: 'It works across an account boundary, across accounts too.' },
  { name: 'auto-swap', re: /auto-?swap/i, sample: 'The Auto-Swap moves a session; so does autoswap.' },
  { name: 'usage credits', re: /usage credits/i, sample: 'It never spends Usage Credits.' },
  { name: 'subscription', re: /subscription/i, sample: 'Your Subscription pays for it.' },
  { name: 'a plan type', re: /\b(?:Pro|Max|Team|Enterprise|Ultra)\b/, sample: 'It runs on a Max plan.' },
  { name: 'a usage limit', re: /\blimits?\b/i, sample: 'When you hit a Limit it moves on.' },
  { name: 'the full name spelled out', re: /agentic development environment/i, sample: 'An Agentic Development Environment for you.' },
  { name: 'a comparison with other tools', re: /unlike (?:other|any other) tools?/i, sample: 'Unlike other tools, it keeps state.' },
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

describe('the root README is the front page', () => {
  it('it names the clone address', () => {
    expect(README).toContain('https://github.com/Synapsium-Labs/overlord.git');
  });

  it('its License section names AGPL-3.0 and points to the manual for the third-party notices', () => {
    const licence = section(README, 'License');
    expect(licence, 'the front page has a ## License section').not.toBeNull();
    expect(licence).toContain('AGPL-3.0');
    expect(licence).toMatch(/manual[^.]*third-party notices/i);
  });

  it('it makes none of the claims the front page must not make', () => {
    for (const f of FORBIDDEN) expect(README, f.name).not.toMatch(f.re);
  });

  it('each forbidden pattern matches its own sample (the guard on the guard)', () => {
    for (const f of FORBIDDEN) expect(f.sample, f.name).toMatch(f.re);
    expect('We found no other tool that puts every wave of a plan past an independent reviewer.')
      .not.toMatch(FORBIDDEN.find((f) => f.name === 'a comparison that rests on accounts or fences')!.re);
  });

  it('every relative link names a file git lists, or a directory holding one', () => {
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

  it('no paragraph that runs gh release or gh attestation names the old repository name', () => {
    expect(oldNameInReleaseParagraphs(readManual())).toEqual([]);
  });

  it('a release paragraph naming the old name is found, in any spelling, and a project-directory mention is not', () => {
    const md = 'Run `gh attestation verify x --repo o/r`\n(for an older one, name `ccrc-pwa`).\n\n'
      + 'gh release download v1 --repo o/CCRC_PWA\n\nThe ccrc-pwa project had five graphs.';
    expect(oldNameInReleaseParagraphs(md)).toHaveLength(2);
  });
});
