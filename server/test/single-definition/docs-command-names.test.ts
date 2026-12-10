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
// README moved after #4051 landed (rebrand phase 3, the README piece): what it keeps is a head or a literal per command,
// each with why and its exact count, so a moved line put back is red, as a new old command is, or one more kept one.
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
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ccdSource } from '../ccdWsHelpers.js';
import { ccrcRoot } from './helpers.js';
import { MANUAL_PATH } from '../manualText.js';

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

// The root README.md is the front page and the manual holds the README's old text (spec 2026-12-09-readme-rewrite-design.md
// §2.1): both are read, so neither the front page nor the manual can carry an old command unseen.
const DOC_FILES = ['README.md', MANUAL_PATH, 'CLAUDE.md', 'agent/CLAUDE.md', 'SECURITY.md', 'CONTRIBUTING.md'] as const;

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
 *  a hit whose span is, or begins with, those words, for the commands every line keeps. */
interface DocKeep { readonly file: string; readonly sentence?: string; readonly literal?: string; readonly head?: string;
  readonly count: number; readonly why: string }
/** The reasons a doc keeps an old command, each the coordinator's rule (call 2844) or a case of it. */
const BOX = 'a box that predates the new names, or rolls back below them, answers to the old name only';
const CCD = 'names a ccd verb as the system runs it: the server through the agent, a unit, a timer or a session skill';
const API = 'the client every skill, timer and gateway calls, which the skills still name by its old name';
const AGENT = 'the agent\'s own argv for this op, run on a fleet box that may predate the new names';
const SYSTEM = 'names what the system runs by itself: the installer\'s hand-off, a timer, a launcher, the agent or doctor';
const SESSION = 'a session runs it by this name because its skill or the session hook says so';
const QUOTE = 'quotes words the product prints today, and those words still name the old command';
/** README's keeps: a head per command a line keeps, and a literal where the command does not open its span. */
const readme = (head: string, count: number, why: string): DocKeep => ({ file: MANUAL_PATH, head, count, why });
const readmeLiteral = (literal: string, count: number, why: string): DocKeep => ({ file: MANUAL_PATH, literal, count, why });
const DOC_KEEPS: readonly DocKeep[] = [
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
  // README (the README piece of rebrand phase 3): every command a person types moved; these name what a box that may
  // predate the new names runs, what the system or a session's skill runs, or what the product prints today.
  readme('ccrc update', 60, BOX),
  readme('ccrc rollout', 14, BOX),
  readme('ccrc rollback', 8, BOX),
  readme('ccrc version', 6, BOX),
  readmeLiteral('ssh <box> ccrc version', 1, BOX),
  readmeLiteral('ssh <box> ccrc update --to vX.Y.Z', 1, BOX),
  readmeLiteral('~/.local/bin/ccrc update --to <tag> --detach --from pwa', 1, BOX),
  readmeLiteral('~/.local/bin/ccrc update', 1, BOX),
  readme('ccrc-api', 28, API),
  readmeLiteral('~/.local/bin/ccrc-api', 3, API),
  readmeLiteral('~/.local/bin/ccrc-api peers list --of <id>', 1, API),
  readmeLiteral('~/.local/bin/ccrc-api runs list', 2, API),
  readmeLiteral('~/.local/bin/ccrc-api mail list --to <id>', 1, API),
  readmeLiteral('API="$HOME/.local/bin/ccrc-api"', 1, API),
  readmeLiteral('for c in ccrc ccd ccrc-api graphify; do PATH="$sp" command -v "$c" || echo "MISSING: $c"; done', 1,
    'a check that the old names stand on the unit PATH, where every skill and timer calls them'),
  readme('ccrc test', 16, `${SESSION}; one line quotes the comment the product writes`),
  readme('ccrc restamp', 2, SESSION),
  readmeLiteral('~/.local/bin/ccrc restamp <file>', 1, SESSION),
  readme('ccrc history', 4,`${SESSION}, or doctor reads it itself, or the line ${QUOTE}`),
  readmeLiteral('History: node L03a9c1… (this compaction) · parent N7c1e2f… · ~/.local/bin/ccrc history describe L03a9c1', 1, QUOTE),
  readme('ccrc install', 9, `${SYSTEM}; or the line ${QUOTE}`),
  readme('ccrc doctor', 7, `${SYSTEM}; or the line ${QUOTE}`),
  readme('ccrc codex', 12, `${SYSTEM}; or the line ${QUOTE}`),
  readme('ccrc models', 7, SYSTEM),
  readme('ccrc token', 2, SYSTEM),
  readmeLiteral('~/.local/bin/ccrc token sync --from agent', 1, SYSTEM),
  readme('ccrc settings', 2, SYSTEM),
  readme('ccrc wrappers', 1, SYSTEM),
  readme('ccrc watchdog', 1, SYSTEM),
  readme('ccrc quiz-record', 1, SYSTEM),
  readme('ccd caps', 15, CCD),
  readme('ccd ensure', 10, CCD),
  readme('ccd supervise', 5, CCD),
  readmeLiteral('U["claude-session@ID.service<br/>ExecStart: ccd supervise ID"]', 1, CCD),
  readme('ccd ws-rename', 6, `${CCD}; or the line ${QUOTE}`),
  readme('ccd start', 6, CCD),
  readme('ccd hibernate', 6, CCD),
  readme('ccd ws-hold', 5, CCD),
  readme('ccd ws-audit', 5, CCD),
  readme('ccd stop', 5, CCD),
  readme('ccd pr-state', 5, CCD),
  readme('ccd pr-admin-merge', 5, CCD),
  readme('ccd ws-add', 4, CCD),
  readme('ccd ws-release', 3, CCD),
  readme('ccd route', 3, CCD),
  readme('ccd coord-pause', 3, CCD),
  readme('ccd carry-dedupe', 3, CCD),
  readme('ccd ws-reclaim', 2, CCD),
  readme('ccd ws-archive', 2, CCD),
  readme('ccd swap-self', 2, CCD),
  readme('ccd swap', 2, `${CCD}; or the line ${QUOTE}`),
  readme('ccd pr-open', 2, CCD),
  readme('ccd keep-awake', 2, CCD),
  readme('ccd enable', 2, CCD),
  readme('ccd ws-reap', 1, CCD),
  readme('ccd ws-orphan', 1, CCD),
  readme('ccd ws-expire', 1, CCD),
  readme('ccd ws-collect', 1, CCD),
  readme('ccd testbox-remote', 1, CCD),
  readme('ccd scope-sweep-busy', 1, CCD),
  readme('ccd repo-visibility', 1, CCD),
  readme('ccd reclaim-pause', 1, CCD),
  readme('ccd project-pool', 1, CCD),
  readme('ccd project-add', 1, CCD),
  readme('ccd pr-train-prove', 1, CCD),
  readme('ccd pr-landing', 1, CCD),
  readme('ccd path-users', 1, CCD),
  readme('ccd pane-scope-stop', 1, CCD),
  readme('ccd limit-wait', 1, CCD),
  readme('ccd delegation-adopt', 1, CCD),
  readme('ccd clip', 1, CCD),
  readme('ccd account-pane', 1, CCD),
];

const docKeeps = (k: DocKeep, h: DocHit): boolean => {
  if (k.file !== h.file || !h.old) return false;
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
const wordsOf = (k: DocKeep): string => k.sentence ?? k.literal ?? k.head!;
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
    expect(naming.map((d) => d.file)).toEqual(expect.arrayContaining([MANUAL_PATH, 'CLAUDE.md', 'SECURITY.md']));
    for (const d of naming) {
      const n = docBlocks(d.file, d.md).filter((b) => plain(b.text).includes(OLD_NAMES_SENTENCE)).length;
      expect(n, `${d.file} says the old names keep working, in these words, once`).toBe(1);
    }
  });

  it('the five docs name no old command outside DOC_KEEPS', () => {
    expect(docRed(DOC_HITS).map((h) => `${show(h)}: name it overlord, ovd or overlord-api, or keep it with why`)).toEqual([]);
  });

  it('every keep stands, excuses exactly its count, is one of a sentence, a literal or a head, and says why', () => {
    for (const k of DOC_KEEPS) {
      const words = wordsOf(k);
      expect([k.sentence, k.literal, k.head].filter((x) => x !== undefined), `DOC_KEEPS ${k.file}: "${words}"`).toHaveLength(1);
      if (k.sentence !== undefined) {
        expect(k.sentence.trim().split(/\s+/).length, `DOC_KEEPS ${k.file}: "${k.sentence}" is more than two words`).toBeGreaterThan(2);
      }
      expect(k.count, `DOC_KEEPS ${k.file}: "${words}" counts its hits`).toBeGreaterThan(0);
      expect(k.why.split(/\s+/).length, `DOC_KEEPS ${k.file}: "${words}" says why`).toBeGreaterThan(5);
    }
    const keys = DOC_KEEPS.map((k) => `${k.file} ${wordsOf(k)}`);
    expect(keys.filter((x, i) => keys.indexOf(x) !== i), 'one keep per file and words').toEqual([]);
    // A hit two keeps excuse would be counted by both, so each kept hit has one keep.
    expect(DOC_HITS.filter((h) => DOC_KEEPS.filter((k) => docKeeps(k, h)).length > 1).map(show), 'a hit two keeps excuse').toEqual([]);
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

  it('README names the commands a person types by their new names, and a moved line put back is red', () => {
    const readmeHits = DOC_HITS.filter((h) => h.file === MANUAL_PATH);
    // What a person types at the box is named the new way, and the moved commands are there under it.
    for (const c of ['overlord install', 'overlord doctor', 'overlord expose', 'overlord passwd', 'overlord account', 'overlord models',
      'overlord uninstall', 'ovd start', 'ovd swap', 'ovd prefer']) {
      expect(readmeHits.some((h) => !h.old && h.name === c), `README names ${c}`).toBe(true);
    }
    // A command with no keep put back is red; one with a keep put back is red by that keep's count.
    expect(docRed(docHitsOf(MANUAL_PATH, 'Run `ccrc expose duckdns` now.')).map((h) => h.name)).toEqual(['ccrc expose']);
    const doctor = DOC_KEEPS.find((k) => k.file === MANUAL_PATH && k.head === 'ccrc doctor')!;
    const putBack = docHitsOf(MANUAL_PATH, 'Then:\n\n```bash\nccrc doctor      # one PASS/WARN/FAIL/SKIP line per check\n```\n');
    expect(putBack.map((h) => docKeeps(doctor, h))).toEqual([true]);
    expect(docMiscounted([...DOC_HITS, ...putBack])).toEqual([`${MANUAL_PATH}: "ccrc doctor" excuses ${doctor.count + 1}, counted ${doctor.count}`]);
    // README's keeps excuse README only, and never a new name.
    expect(docRed(docHitsOf('SECURITY.md', 'Run `ccrc doctor` now.'))).toHaveLength(1);
    expect(docHitsOf(MANUAL_PATH, 'Run `overlord doctor` now.').map((h) => docKeeps(doctor, h))).toEqual([false]);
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

// THE FULL NAME IS THE README'S TITLE AND NOTHING ELSE (the operator's ruling of 2026-12-04; spec 2026-11-29 §4.1, the row
// "The README's title"). README.md's first heading is the full product name, `README_TITLE`, and nothing else a person
// reads or the product ships says it: not another README line, not the other docs in `DOC_FILES`, and not a tracked file
// under the roots that ship (`SHIPPED_ROOTS`, listed by `git ls-files`), where the app's name, its `<title>`, the
// wordmark and the logo say Overlord. The abbreviation alone is refused there too, as a whole word in capitals. Plans,
// specs and task notes under `docs/superpowers/` record the ruling and may name it, so they are not read.
// KNOWN WIDTH: a file git does not track, a binary file (one holding a NUL byte), the abbreviation in lower case or split
// across a line, and this file, which must spell the title it pins, are not read.
const README_TITLE = '# Overlord ADE';
const FULL_NAME = /\bOverlord\s+ADE\b/i;
const ABBREVIATION = /\bADE\b/;
const SHIPPED_ROOTS = ['pwa', 'ui', 'server', 'shared', 'ccd', 'agent', 'deploy', 'install.sh'] as const;
const THIS_FILE = 'server/test/single-definition/docs-command-names.test.ts';

/** A Markdown file's first heading outside a fenced block, with its 1-based line, or null when it has none. */
function firstHeading(md: string): { readonly line: number; readonly text: string } | null {
  let fenced = false;
  const lines = md.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^\s*(```|~~~)/.test(l)) { fenced = !fenced; continue; }
    if (!fenced && /^#{1,6}\s/.test(l)) return { line: i + 1, text: l.trimEnd() };
  }
  return null;
}

/** The files whose first heading is not counted: README.md's, which `README_TITLE` pins on its own, and the manual's.
 *  The manual is the README's old text moved unchanged (spec 2026-12-09-readme-rewrite-design.md §2.1), so it still opens
 *  with the README's old title. CARRY to the README rewrite's PR 2, which retitles the manual: it drops `MANUAL_PATH`
 *  here. The move changes link targets only, so the manual's heading is not edited in the move's PR. Every other line
 *  of the manual is read. */
const TITLE_EXEMPT: ReadonlySet<string> = new Set(['README.md', MANUAL_PATH]);

/** Each line of one file that names the full name or its abbreviation, as `<file> line <n>`; a `TITLE_EXEMPT` file's
 *  first heading is not counted. */
function fullNameHits(file: string, text: string): string[] {
  const title = TITLE_EXEMPT.has(file) ? firstHeading(text)?.line : undefined;
  return text.split('\n').flatMap((l, i) =>
    i + 1 !== title && (FULL_NAME.test(l) || ABBREVIATION.test(l)) ? [`${file} line ${i + 1}`] : []);
}

/** Every tracked text file under `SHIPPED_ROOTS` but this one, with its text. */
const SHIPPED_FILES: readonly { readonly file: string; readonly text: string }[] = execFileSync(
  'git', ['ls-files', '-z', '--', ...SHIPPED_ROOTS], { cwd: ccrcRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
).split('\0').filter((f) => f !== '' && f !== THIS_FILE).flatMap((file) => {
  const abs = path.join(ccrcRoot, file);
  if (!statSync(abs, { throwIfNoEntry: false })?.isFile()) return [];
  const bytes = readFileSync(abs);
  return bytes.includes(0) ? [] : [{ file, text: bytes.toString('utf8') }];
});

describe('the full product name is the README\'s title and nothing else (the operator\'s ruling of 2026-12-04)', () => {
  it('README\'s first heading is the full name, and no other README line names it or its abbreviation', () => {
    const readme = DOC_SOURCES.find((d) => d.file === 'README.md')!.md;
    expect(firstHeading(readme)?.text).toBe(README_TITLE);
    expect(fullNameHits('README.md', readme)).toEqual([]);
    // The title put back to the short name is red; the full name on a later line, or the abbreviation alone, is a hit.
    expect(firstHeading('<div align="center">\n\n# Overlord\n')?.text).not.toBe(README_TITLE);
    expect(fullNameHits('README.md', `${README_TITLE}\n\nOverlord ADE runs a fleet.\n`)).toEqual(['README.md line 3']);
    expect(fullNameHits('README.md', `${README_TITLE}\n\n## The ADE\n`)).toEqual(['README.md line 3']);
    // A fenced heading is not the title, and a word that only contains the letters is not a hit.
    expect(firstHeading('```\n# Overlord ADE\n```\n# Overlord\n')).toEqual({ line: 4, text: '# Overlord' });
    expect(fullNameHits('README.md', '# Overlord\n\nMADE, FADED and ADEPT.\n')).toEqual([]);
    // The manual's exemption is its first heading only (a carry to the rewrite's PR 2): a later line of it is a hit.
    expect(fullNameHits(MANUAL_PATH, `${README_TITLE}\n\nOverlord ADE runs a fleet.\n`)).toEqual([`${MANUAL_PATH} line 3`]);
  });

  it('no shipped file and no other doc a person reads names the full name or its abbreviation', () => {
    // The walk reads the shipped tree, the app's name and `<title>` among it, so the case below never passes over nothing.
    expect(SHIPPED_FILES.length, 'git ls-files listed the shipped roots').toBeGreaterThan(1000);
    expect(SHIPPED_FILES.some((f) => f.file === 'pwa/index.html' && f.text.includes('<title>Overlord</title>'))).toBe(true);
    const others = DOC_SOURCES.filter((d) => d.file !== 'README.md').map((d) => ({ file: d.file, text: d.md }));
    expect(others.map((d) => d.file), 'the manual is read beside the other docs').toContain(MANUAL_PATH);
    expect([...SHIPPED_FILES, ...others].flatMap((f) => fullNameHits(f.file, f.text))).toEqual([]);
    // The app's title or a manifest name carrying the full name is red, and so is a first heading of another doc.
    expect(fullNameHits('pwa/index.html', '    <title>Overlord ADE</title>')).toEqual(['pwa/index.html line 1']);
    expect(fullNameHits('pwa/vite.config.ts', "        name: 'overlord ade',")).toEqual(['pwa/vite.config.ts line 1']);
    expect(fullNameHits('CLAUDE.md', '# Overlord ADE\n')).toEqual(['CLAUDE.md line 1']);
  });
});
