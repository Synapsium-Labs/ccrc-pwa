// Single-definition scanners, one area of the guard that used to be one file (see ./helpers.ts for the doctrine and the shared walkers).
//
// THE DOCS NAME THE NEW COMMANDS (rebrand phase 3 C2.3, spec 2026-11-29 §4.2, §5; the coordinator's ruling of call 2844).
// The five documents a person reads to install and run this product, `DOC_FILES`, name `overlord`, `ovd` and
// `overlord-api`, and each that names one says once, in `OLD_NAMES_SENTENCE`, that the old names keep working. The census
// reads each file's code, every inline code span and every line of a fenced block (a quoted fence too), and is red on an
// old command there: `ccrc <verb>` (a verb of `ccd/ccrc`'s dispatch), `ccd <verb>` (a `cmd_<verb>` of ccd, or a label of
// its dispatch) or `ccrc-api` (not the source path `ccd/ccrc-api`). A hit is excused by `DOC_KEEPS` in its own file, with
// why and the exact count of hits it excuses (a line that a box predating the new names, or rolling back below them, may
// run, or a line naming what the system itself runs), or by standing inside the old-names sentence. CLAUDE.md is read by
// agents too, so there a hit is also excused when its block (a paragraph or a list item) names the same command under
// its new name: a prohibition names both names, so a forbidden act stays forbidden under either. Its SAFETY section
// holds that both ways: a command named there under one name only is red, whichever name it is, unless a keep says why.
// README's move waits on #4051, which holds the file: until it lands, one whole-file keep (`readme-moves-after-4051`)
// excuses README's old command lines at their exact count on main, so a change in the number of README's old hits is red
// until the move (one old command swapped for another is not).
//
// KNOWN WIDTH. Prose outside code is not read: in these files a command a person types is written as code, and an
// uncoded `ccrc` is the product's old name. A command assembled across two spans, written with a variable, or with an
// old name capitalised is not seen, nor these shapes: flags before the verb (`ccd --x ws-add`), a quoted head
// (`"ccd" ws-add`), the source-path form (`./ccd/ccd ws-add`, which the lookbehind meant for `ccd/ccrc-api` also drops),
// an HTML `<code>` element in the Markdown, and a fenced command continued onto its next line with a backslash. A verb
// the source does not define is not a verb: `ccd roll` and the `ccd claude …` switch verbs are not read. Pairing in
// CLAUDE.md is per block, and a whole list item can be thousands of characters: an old-name-only mention of a command
// that the same block already names under both names stays green, and is not counted by any keep (per-block counts are
// a follow-up). The verb readers are written the way the console census's are (`offered-commands.test.ts`), with the
// same widths; one shared reader is a follow-up. Whether an `ovd <verb>` or an `overlord-api` line names a command that
// exists is not checked here (oss-metadata checks every `overlord <verb>`).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ccdSource } from '../ccdWsHelpers.js';
import { ccrcRoot } from './helpers.js';

/** The verbs of `ccd/ccrc`'s top-level dispatch, read from its `case "$VERB" in … esac`. */
const VERBS: ReadonlySet<string> = (() => {
  const cli = readFileSync(path.join(ccrcRoot, 'ccd', 'ccrc'), 'utf8');
  const start = cli.lastIndexOf('case "$VERB" in');
  if (start < 0) throw new Error('ccd/ccrc has no `case "$VERB" in` dispatch');
  const body = cli.slice(start, cli.indexOf('\nesac', start));
  return new Set([...body.matchAll(/^\s+([a-z][a-z-]*(?:\|[a-z][a-z-]*)*)\)/gm)].flatMap((m) => m[1]!.split('|')));
})();
/** The verbs of `ccd`, its libraries spliced in: every `cmd_<verb>` (an underscore read as a dash) and every label of
 *  its top-level dispatch, which adds the alias spellings. */
const CCD_VERBS: ReadonlySet<string> = (() => {
  const src = ccdSource();
  const dispatch = /^case "\$\{1:-\}" in\n([\s\S]*?)^esac/m.exec(src)?.[1] ?? '';
  return new Set([
    ...[...src.matchAll(/^cmd_([a-z0-9_]+)\s*\(\)/gm)].map((m) => m[1]!.replace(/_/g, '-')),
    ...[...dispatch.matchAll(/^[ \t]+([a-z][a-z0-9-]*(?:\|[a-z][a-z0-9-]*)*)\)/gm)].flatMap((m) => m[1]!.split('|')),
  ]);
})();

const DOC_FILES = ['README.md', 'CLAUDE.md', 'agent/CLAUDE.md', 'SECURITY.md', 'CONTRIBUTING.md'] as const;

/** The one sentence that the old names keep working, in the console's words (its `OLD_COMMAND_NAMES`); a doc writes each
 *  name in backticks. A hit inside it is not a hit. */
const OLD_NAMES_SENTENCE = 'The old names keep working: ccrc, ccd and ccrc-api run wherever they are installed, and '
  + 'where overlord, ovd or overlord-api is placed beside one, the two names run the same installed file.';

/** One block of a Markdown file: each fenced line alone, else a paragraph, list item, table row, quote line or heading,
 *  its wrapped lines joined by one space. `safety` marks CLAUDE.md's `## SAFETY` section. */
interface DocBlock { readonly file: string; readonly line: number; readonly text: string; readonly fenced: boolean; readonly safety: boolean }

function docBlocks(file: string, md: string): DocBlock[] {
  const out: DocBlock[] = [];
  let fenced = false;
  let section = '';
  let cur: { line: number; parts: string[] } | null = null;
  const safety = (): boolean => file === 'CLAUDE.md' && section.startsWith('## SAFETY');
  const flush = (): void => {
    if (cur !== null) out.push({ file, line: cur.line, text: cur.parts.join(' '), fenced: false, safety: safety() });
    cur = null;
  };
  md.split('\n').forEach((raw, i) => {
    const line = raw.replace(/^(\s*>)+\s?/, '');
    if (/^\s*(```|~~~)/.test(line)) { flush(); fenced = !fenced; return; }
    if (fenced) { out.push({ file, line: i + 1, text: line, fenced: true, safety: safety() }); return; }
    if (line.trim() === '') { flush(); return; }
    if (/^#{1,6}\s/.test(line)) {
      flush();
      if (/^##\s/.test(line)) section = line.trim();
      out.push({ file, line: i + 1, text: line.trim(), fenced: false, safety: safety() });
      return;
    }
    if (/^\s*([-*+]|\d+[.)])\s|^\s*\|/.test(line) || raw !== line) flush();
    if (cur === null) cur = { line: i + 1, parts: [] };
    cur.parts.push(line.trim());
  });
  flush();
  return out;
}

/** One command in a doc's code: `name` as found (`ccd ws-add`, `ccrc-api`), `key` the command under either name
 *  (`ccd ws-add` and `ovd ws-add` share one), `old` whether it is the old name, `span` the code it stands in, and `at`
 *  and `end` its place in its block's text. */
interface DocHit { readonly file: string; readonly line: number; readonly block: DocBlock; readonly name: string;
  readonly key: string; readonly old: boolean; readonly span: string; readonly at: number; readonly end: number }

const DOC_NAMES = /(?<![\w.-])(?<!ccd\/)(?:(ccrc-api|overlord-api)(?![\w-])|(ccrc|ccd|overlord|ovd)[ \t]+([a-z][\w-]*))/g;
const OLD_OF: Readonly<Record<string, string>> = { overlord: 'ccrc', ovd: 'ccd', 'overlord-api': 'ccrc-api' };

function docHitsOf(file: string, md: string): DocHit[] {
  const out: DocHit[] = [];
  for (const block of docBlocks(file, md)) {
    const spans: { text: string; at: number }[] = block.fenced
      ? [{ text: block.text, at: 0 }]
      : [...block.text.matchAll(/`([^`]+)`/g)].map((m) => ({ text: m[1]!, at: m.index + 1 }));
    for (const s of spans) {
      for (const m of s.text.matchAll(DOC_NAMES)) {
        const [whole, api, head, verb] = m;
        const isCommand = api !== undefined || ((head === 'ccrc' || head === 'overlord') ? VERBS : CCD_VERBS).has(verb!);
        if (!isCommand) continue;
        const name = api ?? head!;
        out.push({ file, line: block.line, block, name: whole, key: api !== undefined ? 'ccrc-api' : `${OLD_OF[name] ?? name} ${verb}`,
          old: !(name in OLD_OF), span: s.text, at: s.at + m.index, end: s.at + m.index + whole.length });
      }
    }
  }
  return out;
}

const plain = (s: string): string => s.replace(/`/g, '');
const inOldNamesSentence = (h: DocHit): boolean => {
  const at = plain(h.block.text.slice(0, h.at)).length;
  const p = plain(h.block.text);
  for (let i = p.indexOf(OLD_NAMES_SENTENCE); i >= 0; i = p.indexOf(OLD_NAMES_SENTENCE, i + 1)) {
    if (i <= at && at < i + OLD_NAMES_SENTENCE.length) return true;
  }
  return false;
};

/** A line of a doc that keeps an old command name, with why and the exact number of hits it excuses in its file, so a
 *  new line carrying a kept command is red even where the keep's words would cover it, outside a CLAUDE.md block that
 *  already pairs the command (a paired hit is no keep's: see KNOWN WIDTH). A `sentence` keep excuses a hit its words
 *  stand over, and is more than two words; a `literal` keep a hit whose whole span (or fenced line) it is; a `head` keep
 *  a hit whose span is, or begins with, those words, for the commands every line keeps. A `wholeFile` keep, named by its
 *  slug, excuses every old hit of a file whose move waits on another pull request, and is that file's only keep: its
 *  exact count reds a change in the number of the file's old hits until the move lands and the keep goes. */
interface DocKeep { readonly file: string; readonly sentence?: string; readonly literal?: string; readonly head?: string;
  readonly wholeFile?: string; readonly count: number; readonly why: string }
/** The four reasons a doc keeps an old command, each the coordinator's rule (call 2844). */
const BOX = 'a box that predates the new names, or rolls back below them, answers to the old name only';
const CCD = 'names a ccd verb as the system runs it: the server through the agent, a unit, a timer or a session skill';
const API = 'the client every skill, timer and gateway calls, which the skills still name by its old name';
const AGENT = 'the agent\'s own argv for this op, run on a fleet box that may predate the new names';
const DOC_KEEPS: readonly DocKeep[] = [
  // README's move waits on #4051, which holds the file (the coordinator's ruling): until it lands, every old command
  // line README has on main 96d59aec87 is kept, at that exact count, and the move drops this keep for per-line keeps.
  { file: 'README.md', wholeFile: 'readme-moves-after-4051', count: 654,
    why: 'README is held by another pull request until it lands, so its old command lines move in a later round' },
  { file: 'CLAUDE.md', head: 'ccrc update', count: 3, why: BOX },
  { file: 'CLAUDE.md', head: 'ccrc rollback', count: 2, why: BOX },
  { file: 'CLAUDE.md', head: 'ccrc version', count: 2, why: BOX },
  { file: 'CLAUDE.md', head: 'ccd supervise', count: 1, why: CCD },
  { file: 'CLAUDE.md', head: 'ccd caps', count: 1, why: CCD },
  { file: 'CLAUDE.md', head: 'ccd coord-pause', count: 1, why: CCD },
  { file: 'CLAUDE.md', head: 'ccrc-api', count: 1, why: API },
  { file: 'agent/CLAUDE.md', literal: '$HOME/.local/bin/ccrc update|rollback --to <tag> --detach --from pwa', count: 1, why: AGENT },
  { file: 'agent/CLAUDE.md', literal: '$HOME/.local/bin/ccrc token sync --from agent', count: 1, why: AGENT },
  { file: 'agent/CLAUDE.md', literal: '$HOME/.local/bin/ccrc test --testbox-knobs host', count: 1, why: AGENT },
];

const docKeeps = (k: DocKeep, h: DocHit): boolean => {
  if (k.file !== h.file || !h.old) return false;
  if (k.wholeFile !== undefined) return true;
  const span = h.span.trim();
  if (k.literal !== undefined) return span === k.literal;
  if (k.head !== undefined) return span === k.head || span.startsWith(`${k.head} `);
  const t = h.block.text;
  for (let i = t.indexOf(k.sentence!); i >= 0; i = t.indexOf(k.sentence!, i + 1)) {
    if (i <= h.at && h.end <= i + k.sentence!.length) return true;
  }
  return false;
};
const docKeptBy = (h: DocHit): DocKeep | undefined => DOC_KEEPS.find((k) => docKeeps(k, h));
/** A hit whose block in CLAUDE.md also names its command under the other name. */
const paired = (h: DocHit, all: readonly DocHit[]): boolean =>
  h.file === 'CLAUDE.md' && all.some((o) => o.block === h.block && o.key === h.key && o.old !== h.old);
/** Every old hit that is red: not paired in CLAUDE.md, not in the old-names sentence, not kept. */
const docRed = (hits: readonly DocHit[]): DocHit[] =>
  hits.filter((h) => h.old && !paired(h, hits) && !inOldNamesSentence(h) && docKeptBy(h) === undefined);
/** Every command in CLAUDE.md's SAFETY section named under one name only; a keep may excuse an old one, never a new one. */
const safetyUnpaired = (hits: readonly DocHit[]): DocHit[] =>
  hits.filter((h) => h.block.safety && !paired(h, hits) && !(h.old && docKeptBy(h) !== undefined));
const wordsOf = (k: DocKeep): string => k.sentence ?? k.literal ?? k.head ?? k.wholeFile!;
/** The one count guard: each keep whose number of excused hits in `hits` is not its `count`. A hit the old-names
 *  sentence or a CLAUDE.md pair already excuses is not the keep's. */
const docMiscounted = (hits: readonly DocHit[]): string[] => DOC_KEEPS.flatMap((k) => {
  const n = hits.filter((h) => docKeeps(k, h) && !paired(h, hits) && !inOldNamesSentence(h)).length;
  return n === k.count ? [] : [`${k.file}: "${wordsOf(k)}" excuses ${n}, counted ${k.count}`];
});

const DOC_SOURCES = DOC_FILES.map((f) => ({ file: f, md: readFileSync(path.join(ccrcRoot, f), 'utf8') }));
const DOC_HITS: DocHit[] = DOC_SOURCES.flatMap((d) => docHitsOf(d.file, d.md));
const show = (h: DocHit): string => `${h.file}:${h.line}: "${h.name}" in ${JSON.stringify(h.span.slice(0, 90))}`;

describe('the docs name the new commands; an old name stands only where a box may lack the new one or the system runs it (rebrand phase 3 C2.3)', () => {
  it('reads a doc\'s code under both names, and nouns, paths and prose are not hits', () => {
    for (const v of ['doctor', 'expose', 'account']) expect(VERBS.has(v), v).toBe(true);
    for (const v of ['ws-add', 'ws-collect', 'start']) expect(CCD_VERBS.has(v), v).toBe(true);
    const md = 'Run `ccrc doctor`, then `ovd ws-add lane-a`.\n\n```bash\noverlord expose duckdns\n```\n\n'
      + 'The fleet box\'s ccd is too old; see `ccd/ccrc-api`, `~/.ccrc` and `ccd-land-probe`. ccrc doctor in prose is not read.\n';
    expect(docHitsOf('probe.md', md).map((h) => [h.name, h.old])).toEqual([['ccrc doctor', true], ['ovd ws-add', false], ['overlord expose', false]]);
    expect(docHitsOf('probe.md', '> ```bash\n> ccrc expose ip\n> ```\n').map((h) => h.name)).toEqual(['ccrc expose']);
    expect(docHitsOf('probe.md', 'Call `~/.local/bin/ccrc-api mail inbox`.').map((h) => h.key)).toEqual(['ccrc-api']);
    // A span wrapped across two lines is one span.
    expect(docHitsOf('probe.md', 'Run `ccrc\ndoctor` now.').map((h) => h.name)).toEqual(['ccrc doctor']);
  });

  it('an old command in a doc is red outside DOC_KEEPS, and a keep excuses its own file only', () => {
    expect(docRed(docHitsOf('SECURITY.md', 'Run `ccrc doctor` now.')).map((h) => h.name)).toEqual(['ccrc doctor']);
    expect(docRed(docHitsOf('SECURITY.md', 'Run `ovd ws-add lane-a` now.'))).toEqual([]);
    // Outside CLAUDE.md, naming both names does not excuse the old one: a person reads the new name.
    expect(docRed(docHitsOf('SECURITY.md', 'Run `ccrc doctor` or `overlord doctor`.'))).toHaveLength(1);
    for (const k of DOC_KEEPS.filter((x) => x.head !== undefined)) {
      expect(docRed(docHitsOf(k.file, `Run \`${k.head} x\`.`)), `${k.file}: ${k.head}`).toEqual([]);
      expect(docRed(docHitsOf('CONTRIBUTING.md', `Run \`${k.head} x\`.`)), `CONTRIBUTING.md: ${k.head}`).toHaveLength(1);
    }
  });

  it('the old-names sentence excuses its own names, and only inside it', () => {
    const s = OLD_NAMES_SENTENCE.replace(/\b(ccrc-api|overlord-api|ccrc|ccd|overlord|ovd)\b/g, '`$1`');
    expect(docRed(docHitsOf('SECURITY.md', s))).toEqual([]);
    expect(docRed(docHitsOf('SECURITY.md', `${s} Then run \`ccrc-api mail inbox\`.`))).toHaveLength(1);
  });

  it('every doc that names a new command says once that the old names keep working', () => {
    const naming = DOC_SOURCES.filter((d) => DOC_HITS.some((h) => h.file === d.file && !h.old));
    expect(naming.map((d) => d.file)).toEqual(expect.arrayContaining(['CLAUDE.md', 'SECURITY.md']));
    for (const d of naming) {
      const n = docBlocks(d.file, d.md).filter((b) => plain(b.text).includes(OLD_NAMES_SENTENCE)).length;
      expect(n, `${d.file} says the old names keep working, in these words, once`).toBe(1);
    }
  });

  it('the five docs name no old command outside DOC_KEEPS', () => {
    expect(docRed(DOC_HITS).map((h) => `${show(h)}: name it overlord, ovd or overlord-api, or keep it with why`)).toEqual([]);
  });

  it('every keep stands, excuses exactly its count, is one of a sentence, a literal, a head or a whole file, and says why', () => {
    for (const k of DOC_KEEPS) {
      const words = wordsOf(k);
      expect([k.sentence, k.literal, k.head, k.wholeFile].filter((x) => x !== undefined), `DOC_KEEPS ${k.file}: "${words}"`).toHaveLength(1);
      if (k.wholeFile !== undefined) {
        expect(DOC_KEEPS.filter((x) => x.file === k.file), `DOC_KEEPS ${k.file}: a whole-file keep is its file's only keep`).toEqual([k]);
        expect(k.wholeFile, `DOC_KEEPS ${k.file}: a whole-file keep is named by a slug`).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)+$/);
      }
      if (k.sentence !== undefined) {
        expect(k.sentence.trim().split(/\s+/).length, `DOC_KEEPS ${k.file}: "${k.sentence}" is more than two words`).toBeGreaterThan(2);
      }
      expect(k.count, `DOC_KEEPS ${k.file}: "${words}" counts its hits`).toBeGreaterThan(0);
      expect(k.why.split(/\s+/).length, `DOC_KEEPS ${k.file}: "${words}" says why`).toBeGreaterThan(5);
    }
    const keys = DOC_KEEPS.map((k) => `${k.file} ${wordsOf(k)}`);
    expect(keys.filter((x, i) => keys.indexOf(x) !== i), 'one keep per file and words').toEqual([]);
    expect(docMiscounted(DOC_HITS)).toEqual([]);
  });

  it('a new line carrying a kept command is red by the count, even where a keep\'s words cover it', () => {
    const k = DOC_KEEPS.find((x) => x.head !== undefined);
    if (k === undefined) return;
    const probe = docHitsOf(k.file, `Run \`${k.head} --probe\`.`);
    expect(probe.map((h) => docKeeps(k, h))).toEqual([true]);
    expect(docMiscounted([...DOC_HITS, ...probe])).toEqual([`${k.file}: "${k.head}" excuses ${k.count + 1}, counted ${k.count}`]);
    // A literal keep excuses only a hit whose whole span it is, and a head keep only a span that begins with it.
    expect(docKeeps({ file: k.file, literal: `${k.head} x`, count: 1, why: '' }, docHitsOf(k.file, `\`${k.head} x y\``)[0]!)).toBe(false);
    expect(docKeeps(k, docHitsOf(k.file, `\`FOO=1 ${k.head} x\``)[0]!)).toBe(false);
  });

  it('a whole-file keep excuses its file\'s old commands at its exact count, so one more is red', () => {
    for (const w of DOC_KEEPS.filter((x) => x.wholeFile !== undefined)) {
      const probe = docHitsOf(w.file, 'Run `ccrc doctor` now.');
      expect(probe.map((h) => docKeeps(w, h)), `${w.file}: ${w.wholeFile}`).toEqual([true]);
      expect(docMiscounted([...DOC_HITS, ...probe])).toEqual([`${w.file}: "${w.wholeFile}" excuses ${w.count + 1}, counted ${w.count}`]);
      // It excuses its own file only, and never a new name.
      expect(docRed(docHitsOf('SECURITY.md', 'Run `ccrc doctor` now.'))).toHaveLength(1);
      expect(docHitsOf(w.file, 'Run `overlord doctor` now.').map((h) => docKeeps(w, h))).toEqual([false]);
    }
  });

  it('CLAUDE.md names a prohibited command by both names, and its SAFETY section always does', () => {
    // The SAFETY section is found, and holds commands, so the case below never passes over zero blocks (review 4721 F4).
    expect(DOC_HITS.filter((h) => h.file === 'CLAUDE.md' && h.block.safety).length, 'CLAUDE.md has a SAFETY section with commands').toBeGreaterThan(0);
    expect(safetyUnpaired(DOC_HITS).map(show)).toEqual([]);
    const safety = (body: string): DocHit[] => docHitsOf('CLAUDE.md', `## SAFETY — sacred\n${body}\n\n## Next\n`);
    // Both names in one bullet: no hit is red, and the old one needs no keep.
    const both = safety('- **Never run `ccd ws-collect`**, nor `ovd ws-collect`, against the live host.');
    expect(safetyUnpaired(both)).toEqual([]);
    expect(docRed(both)).toEqual([]);
    // The new name alone is red there, and so is the old name alone.
    expect(safetyUnpaired(safety('- **Never run `ovd ws-collect`** against the live host.')).map((h) => h.name)).toEqual(['ovd ws-collect']);
    expect(docRed(safety('- **Never run `ccd ws-collect`** against the live host.')).map((h) => h.name)).toEqual(['ccd ws-collect']);
    // The pair must be in the same bullet; outside SAFETY a new name alone is the rule.
    expect(safetyUnpaired(safety('- Never run `ccd ws-collect`.\n- Nor `ovd ws-collect`.'))).toHaveLength(2);
    expect(safetyUnpaired(docHitsOf('CLAUDE.md', '## Build\n- Run `ovd ws-add lane-a`.\n'))).toEqual([]);
  });
});
