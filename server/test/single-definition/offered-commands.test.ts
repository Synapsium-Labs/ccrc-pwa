// THE CONSOLE NEVER OFFERS A COMMAND THE CLI DOES NOT HAVE (desktop-polish wave 180, fix round 1). The Add account door's
// reason once offered `ccrc auth on` to copy, a verb `ccrc` did not have until wave 181, and `ccrc expose` with no
// subcommand, which exits 2: a person who ran either got the usage text and nothing else. This scan reads the CLI's own
// table, the dispatch of `ccd/ccrc` (the `case "$VERB" in` at its end), and every `ccrc <word>` in what a person sees in
// the console: the string literals, template text and JSX text of `pwa/src` (comments and test files are left out). It
// lives here, beside the scans that already read the console's source and the CLI, so no CI reach entry is needed.
//
// THE NEW NAME (rebrand phase 2, the coordinator's ruling of 2026-12-01 on ask 956). The product is Overlord now, so the
// scan reads `Overlord`/`overlord` as a product name beside `ccrc` (`PRODUCT_NAME`). A hit under the new name that is
// SHAPED as a command (in backticks, in a <code>-like element, or in a command position) was red until phase 3 placed the
// `overlord` command; since phase 3 PR B (`NEW_NAME_IS_A_COMMAND`, true) it is judged exactly as one under `ccrc` is.
// Plain prose after the new name is judged exactly as plain prose after `ccrc` is, by the rule below: so a prose
// `Overlord install` passes, as a prose `ccrc install` does, because `install` is a verb that needs no subcommand. The
// width phase 2 kept, a prose `overlord <verb>` naming a command the box did not have, closed with the command itself.
// "The Overlord" (or "the Overlord"), with its article and capital, is the designated session's name and is not read; a
// lower-case "the overlord <word>" is. Measured mutants: the new name dropped from the scan (3 red: the positive
// control, the new-name case, the stale case), the command switch flipped (1 red), the session-name skip removed (2 red).
//
// THE RULE. After the product's name and any white space (a tab, a narrow or thin space, a line wrap in JSX text), a
// word is either
//   - a verb of the dispatch: then, when the verb refuses to run without a subcommand, the next word must be one of the
//     subcommands it names, or, in prose only, the hit must stand inside a sentence AFTER_VERB_PROSE lists for that verb
//     ("(ccrc expose writes all three)"), so "run ccrc expose now" is red;
//   - a word of PLAIN_WORDS, in prose: ordinary words nobody would read as a command ("ccrc has not read…"), with one
//     shared reason, the product's name followed by an ordinary word;
//   - a word of COMMAND_LIKE, in prose, where the hit itself stands inside one of the sentences listed for it, or is one
//     exact literal of one named file (the passkey's user name, "ccrc operator"). These are words that could be read
//     as a command if they stood after the product's name in an instruction ("ccrc connect", "ccrc release"), so each
//     is excused only where it stands today, read and confirmed to be prose or a name that offers nothing to run. The
//     excuse is per hit: a second use of the word in the same text is judged on its own. The second list exists
//     because a word list can hide exactly the fault this guard is for: a new sentence that uses one of these words is
//     red until a reviewer reads it and lists it.
// A listed word excuses prose, never a command: inside backticks; anywhere inside a <code>, <kbd>, <pre> or <samp>,
// a nested element's text and a string in an expression included; or in a command position (a `fix`, a `command`, or
// anything a name with "command" in it holds, like `fixCommands`), only a verb counts. A new word is red until it is
// put in one list or the other.
//
// THE CLI READER. Verbs are the labels of the dispatch. A verb needs a subcommand when its `cmd_<verb>` body, comment
// lines left out, refuses an empty one ("missing subcommand" / "missing-subcommand"); its subcommands are then the
// `*_SUBS` list that body names, or else the four-space labels of its first `case "$sub" in`. A refusal with neither,
// or a `case` that names none, THROWS, and the reader is asked of every verb of the dispatch, so a verb it cannot read
// is a red suite, never one that accepts any next word.
//
// KNOWN WIDTH. A verb whose body runs with no subcommand, or that refuses one only inside a helper it calls, accepts any
// next word; a dispatch label counts as a verb even when its arm only refuses, and a label written `"auth")` or `auth*)`
// is not read. A command assembled from pieces at run time (`'ccrc' + ' ' + verb`, `${'ccrc'}`, a template
// substitution between the words), split across JSX elements or `{' '}`, set by an attribute's template, written in a
// comment or in CSS, JSON, Markdown or HTML under pwa/src, in a file whose name starts with `__` (the source walk
// skips those transient mutants), or with the old name capitalised (`Ccrc`, `CCRC`) or the new one in capitals
// (`OVERLORD`) is not seen; `Overlord` and `overlord` are read, as above. Only pwa/src is read: words the
// server or shared/ sends are not. The dispatch is read, not the usage text.
//
// THE CONSOLE NAMES THE NEW COMMANDS (rebrand phase 3 C2.2, spec 2026-11-29 §4.2, §5; the coordinator's ruling of call
// 2844). A person reads `overlord`, `ovd` and `overlord-api`; the old names keep working wherever they are installed, and
// the console says so once (`OLD_COMMAND_NAMES`, pwa/src/fleet/accountWords.ts). The census below reads the same shown
// text as the scan above and is red on any `ccrc <verb>` (a verb of `ccd/ccrc`'s dispatch), `ccd <verb>` (a `cmd_<verb>`
// of ccd or a label of its dispatch, the aliases included) or `ccrc-api` there, unless `OLD_NAME_KEEPS` keeps the hit in
// its file, by a sentence of more than two words or a whole literal, with why: a line a box that predates the new names
// or is rolling back below them may read, or a sentence the lists above read. Each keep counts the lines it excuses, so a
// new line with a kept command is red. `ccrc` or `ccd` as a noun ("the fleet box's ccd is too old") is not a hit. A keep
// that no longer stands is red too. The census checks only that the old names are gone: whether an `ovd <verb>` or an
// `overlord-api` line names a command that exists is not checked here (the `overlord <verb>` lines are, by the scan above).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ts } from '../scan/parse.js';
import { ccdSource } from '../ccdWsHelpers.js';
import { ccrcRoot, rel, sources } from './helpers.js';

const CCRC = readFileSync(path.join(ccrcRoot, 'ccd', 'ccrc'), 'utf8');

/** The verbs of the CLI's top-level dispatch, read from its `case "$VERB" in … esac`. */
function verbs(): Set<string> {
  const start = CCRC.lastIndexOf('case "$VERB" in');
  if (start < 0) throw new Error('ccd/ccrc has no `case "$VERB" in` dispatch');
  const body = CCRC.slice(start, CCRC.indexOf('\nesac', start));
  const out = new Set<string>();
  for (const m of body.matchAll(/^\s+([a-z][a-z-]*(?:\|[a-z][a-z-]*)*)\)/gm)) for (const v of m[1]!.split('|')) out.add(v);
  return out;
}
const VERBS = verbs();

/** The body of `cmd_<verb>` in `cli`, from its opening line to the next top-level `}`, with its comment lines left out:
 *  a comment that names the refusal ("a bare `ccrc expose` exits 2 (missing subcommand)") is not one. */
function cmdBodyOf(cli: string, verb: string): string | null {
  const head = `\ncmd_${verb.replace(/-/g, '_')}() {`;
  const start = cli.indexOf(head);
  if (start < 0) return null;
  return cli.slice(start, cli.indexOf('\n}\n', start)).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
}

/** The subcommands a verb REQUIRES in `cli`, or `null` when it runs without one. A verb requires one when its body
 *  refuses an empty subcommand (`missing subcommand` / `missing-subcommand`). Its subcommands are the `*_SUBS` list it
 *  names, or else the labels of its first `case "$sub" in`, less help and the catch-alls. A refusal with neither, or a
 *  `case` that names none, THROWS, so a verb the reader cannot read is a red suite, never a verb that accepts any word
 *  (the carry-3 case asks it of every verb of the dispatch). */
function requiredSubsOf(cli: string, verb: string): Set<string> | null {
  const body = cmdBodyOf(cli, verb);
  if (body === null || !/missing[ -]subcommand/.test(body)) return null;
  const list = /\$\{?([A-Z_]+_SUBS)\b/.exec(body);
  if (list !== null) {
    const def = new RegExp(`^${list[1]}="([^"]*)"`, 'm').exec(cli);
    if (def === null) throw new Error(`ccd/ccrc names ${list[1]} but never sets it`);
    return new Set(def[1]!.split(/\s+/).filter(Boolean));
  }
  const at = body.indexOf('case "$sub" in');
  if (at < 0) throw new Error(`cmd_${verb} refuses an empty subcommand but has no \`case "$sub" in\` to read`);
  const block = body.slice(at, body.indexOf('\n  esac', at));
  const subs = new Set<string>();
  for (const m of block.matchAll(/^\s{4}([^\s)]+)\)/gm)) {
    for (const label of m[1]!.split('|')) if (/^[a-z][a-z-]*$/.test(label)) subs.add(label);
  }
  if (subs.size === 0) throw new Error(`cmd_${verb} refuses an empty subcommand but its \`case "$sub" in\` names no subcommand`);
  return subs;
}
const requiredSubs = (verb: string): Set<string> | null => requiredSubsOf(CCRC, verb);

/** List 1: ordinary words after the product's name, in prose. One reason for all: the product's name followed by an
 *  ordinary word ("ccrc has not read this repository's visibility yet"), which nobody would read as a command. */
const PLAIN_WORDS: ReadonlySet<string> = new Set([
  'accepts', 'added', 'can', 'cannot', 'closes', 'connects', 'could', 'did', 'does', 'has', 'held', 'holds', 'is', 'keeps',
  'leaves', 'looks', 'made', 'makes', 'never', 'now', 'only', 'pinned', 'predates', 'reaches', 'reads', 'records',
  'returns', 'stopped', 'takes', 'tells', 'to', 'tried', 'tries', 'typed', 'warns', 'will', 'with', 'works', 'would', 'wrote',
]);

/** After a verb that needs a subcommand, prose that names the verb without one, each excused only in the sentence it
 *  stands in today (review run 3901 F1: a plain word after the verb once excused any instruction, "run ccrc expose now"). */
const AFTER_VERB_PROSE: Readonly<Record<string, readonly string[]>> = {
  expose: ['(ccrc expose writes all three)'],
};

/** An exact literal of one file, excused whole, with why: for a text that is the two words and no sentence. */
interface ExactLiteral { readonly file: string; readonly literal: string; readonly why: string }
/** List 2: words that could be read as a command after the product's name, each excused only inside the sentences it
 *  stands in today, or as one exact literal of one file. Every site was read (fix round 1; wave 181) and is prose or a
 *  name that offers nothing to run. A sentence excuses the hit it covers, never another use of the word in the text. */
const COMMAND_LIKE: Readonly<Record<string, readonly (string | ExactLiteral)[]>> = {
  access: ['Give Overlord access'],
  act: ['Overlord act journal'],
  close: ['Let Overlord close these on its own?'],
  connect: ['Address the box sees Overlord connect from (only if the box refused the key)', 'The box sees Overlord connect from a different address than the line allowed.'],
  designation: ['There is no Overlord designation row any more'],
  managed: ['started before Overlord managed browser tools'],
  moves: ['ccrc moves it back to'],
  next: ['when ccrc next checks what this row holds'],
  on: [
    'Update this Mac with ccrc on the Mac itself.',
    'Overlord on the fleet box does not end a revert', 'Overlord on this fleet box does not end a revert',
    'Overlord on the fleet box predates the advance record, so holds are not known.',
    'it appears once Overlord on that box is updated.', 'it cannot be changed until Overlord on it is updated.',
    'is not one Overlord on it accepts, so the lane could not be looked up',
    'Overlord on the fleet box stopped before it read the lane and printed nothing',
    'Overlord on that node predates the one-tap',
  ],
  operator: [{
    file: 'pwa/src/lib/passkey.ts', literal: 'ccrc operator',
    why: "the passkey's user name, which the browser's account picker shows, never an instruction",
  }, {
    file: 'pwa/src/lib/passkey.ts', literal: 'Overlord operator',
    why: "the passkey's display name, which the browser's account picker shows, never an instruction",
  }],
  push: ['[ccrc push] subscribe failed:', '[ccrc push] enable failed:'],
  readiness: [{
    file: 'pwa/src/overlord/ReadinessPart.tsx', literal: 'Overlord readiness',
    why: "the label of The Overlord's readiness part, which names a screen part and offers nothing to run",
  }],
  release: ['Which Overlord release the fleet runs', 'onto the current Overlord release and the newest Claude Code build'],
  reply: [{
    file: 'pwa/src/overlord/ChatReply.tsx', literal: 'Overlord reply ',
    why: "the head of a reply's label in The Overlord's chat (its row id follows), which names a message and offers nothing to run",
  }],
  restarts: ['ccrc restarts it in place.'],
  runs: ['Each machine Overlord runs on.'],
  sends: ['is not one ccrc sends'],
  session: ['rewrites it on every Overlord session.', 'The old Overlord session does not measure dead.'],
  sets: ['Overlord sets it up over ssh'],
  Settings: ['Appearance follows Overlord Settings'], // Static label naming the console's Settings screen; nothing to run.
  stops: ['Overlord stops keeping it for run'],
  was: ['The last Overlord was retired while its start was pending.'],
};

/** The product's names the scan reads (rebrand phase 2, spec 2026-11-29 §4.1). `ccrc` is the CLI's name today. The
 *  product is Overlord now, and phase 3 places `overlord` as a second name for the same CLI, so prose after `Overlord`
 *  is judged as prose after `ccrc` is. Until phase 3 PR B a command written under the new name was red
 *  (`NEW_NAME_IS_A_COMMAND` false), so the console offered no `overlord <verb>` a box could not run; since then a box
 *  this build installed carries the `overlord` link, and the new name is judged as the old. */
const PRODUCT_NAME = /\b(ccrc|[Oo]verlord)\s+([A-Za-z][\w-]*)(?:\s+([A-Za-z-][\w-]*))?/g;
/** True since phase 3 PR B places the `overlord` command beside `ccrc` (a link to the same installed file,
 *  `ccd/ccrc-second-names`): a command written under the new name is judged exactly as one under `ccrc`. Flipped back
 *  to false, the new-name case below is red: its first expectation over a shaped `overlord update` fails, and vitest
 *  stops the case there (row O1 of the placement note measured 1 failed). */
const NEW_NAME_IS_A_COMMAND = true;

/** One `<product name> <word> [<word>]` the console shows. `shaped` when it sits where a command does. `at` and `end`
 *  bound the product's name and its word in `text`, so a listed sentence excuses this hit only. */
interface Hit { file: string; line: number; text: string; name: string; word: string; next?: string; shaped: boolean; at: number; end: number }

const CODE_TAGS = new Set(['code', 'kbd', 'pre', 'samp']);
const COMMAND_NAME = /(^fix$|command)/i;

/** Whether a node sits inside a <code>, <kbd>, <pre> or <samp>, at any depth: its own text, a string in an expression
 *  of one, and an element nested in one (review run 3901 F4). */
function inCodeTag(node: ts.Node, sf: ts.SourceFile): boolean {
  for (let n: ts.Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if (ts.isJsxElement(n) && CODE_TAGS.has(n.openingElement.tagName.getText(sf))) return true;
  }
  return false;
}

/** Whether a literal sits in a command position: walking up through the expressions that only carry it, the first
 *  name it meets (a property, a variable, a JSX attribute or a function) is `fix` or has "command" in it. */
function inCommandPosition(node: ts.Node): boolean {
  for (let n: ts.Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if (ts.isPropertyAssignment(n) || ts.isVariableDeclaration(n) || ts.isJsxAttribute(n)
      || ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) {
      if (n.name !== undefined && COMMAND_NAME.test(n.name.getText())) return true;
      // An arrow in an object (`fixCommands.check`): the object's own name decides.
      if (ts.isPropertyAssignment(n) && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))) continue;
      return false;
    }
    if (!(ts.isParenthesizedExpression(n) || ts.isConditionalExpression(n) || ts.isBinaryExpression(n)
      || ts.isTemplateExpression(n) || ts.isTemplateSpan(n) || ts.isAsExpression(n) || ts.isArrowFunction(n)
      || ts.isFunctionExpression(n) || ts.isReturnStatement(n) || ts.isBlock(n) || ts.isJsxExpression(n)
      || ts.isArrayLiteralExpression(n) || ts.isObjectLiteralExpression(n) || ts.isSatisfiesExpression(n))) return false;
  }
  return false;
}

const ticksIn = (s: string): number => (s.match(/`/g) ?? []).length;

/** Every `<product name> <word>` in one text a person sees. `shapedNode` says whether the whole text sits where a command does;
 *  a backticked span inside the text is a command either way. `ticksBefore` carries the backticks of a template's
 *  earlier pieces, so a span that closes after a `${…}` is read as closed. */
function hitsIn(text: string, file: string, line: number, shapedNode: boolean, ticksBefore = 0): Hit[] {
  const out: Hit[] = [];
  // Any white space between the words (review run 3901 F2): a tab, a narrow or thin space, and a line wrap in JSX text,
  // which renders as one space.
  for (const m of text.matchAll(PRODUCT_NAME)) {
    // "The Overlord", with its article and capital, is the designated session's name (spec 2026-11-29 §3), never the
    // product's and never a command; the product's name takes no article. A lower-case "the overlord" is read.
    if (m[1] === 'Overlord' && /\b[Tt]he\s+$/.test(text.slice(0, m.index))) continue;
    const ticks = ticksBefore + ticksIn(text.slice(0, m.index));
    const end = m.index + m[0].indexOf(m[2]!, m[1]!.length) + m[2]!.length;
    out.push({ file, line, text, name: m[1]!, word: m[2]!, next: m[3], shaped: shapedNode || ticks % 2 === 1, at: m.index, end });
  }
  return out;
}

/** One piece of text a person sees: a string literal, a template's piece or JSX text, with whether it sits where a
 *  command does and the backticks of a template's earlier pieces. */
interface Shown { text: string; line: number; shaped: boolean; ticksBefore: number }

/** Every piece of shown text in one source file: its string literals, template text and JSX text. */
function shownOf(file: string, source: string): Shown[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: Shown[] = [];
  const lineOf = (n: ts.Node): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      out.push({ text: n.text, line: lineOf(n), shaped: inCommandPosition(n) || inCodeTag(n, sf), ticksBefore: 0 });
    } else if (ts.isTemplateExpression(n)) {
      const shaped = inCommandPosition(n) || inCodeTag(n, sf);
      let ticks = 0;
      for (const piece of [n.head, ...n.templateSpans.map((s) => s.literal)]) {
        out.push({ text: piece.text, line: lineOf(n), shaped, ticksBefore: ticks });
        ticks += ticksIn(piece.text);
      }
    } else if (ts.isJsxText(n)) {
      out.push({ text: n.text, line: lineOf(n), shaped: inCodeTag(n, sf), ticksBefore: 0 });
    }
    n.forEachChild(visit);
  };
  visit(sf);
  return out;
}

/** Every hit in one source file's string literals, template text and JSX text. */
function hitsOf(file: string, source: string): Hit[] {
  return shownOf(file, source).flatMap((s) => hitsIn(s.text, file, s.line, s.shaped, s.ticksBefore));
}

/** Whether `sentence` stands in the hit's text over the hit itself: one of its places in the text covers the product's
 *  name and the word this hit read, so it excuses this hit and no other use of the word (review run 3901 A4). */
function covers(h: Hit, sentence: string): boolean {
  for (let i = h.text.indexOf(sentence); i >= 0; i = h.text.indexOf(sentence, i + 1)) {
    if (i <= h.at && h.end <= i + sentence.length) return true;
  }
  return false;
}
const excusedBy = (h: Hit, e: string | ExactLiteral): boolean =>
  typeof e === 'string' ? covers(h, e) : h.file === e.file && h.text === e.literal;

/** Why a hit is not a command the CLI has and not listed prose, or `null` when it is fine. */
function problem(h: Hit): string | null {
  const where = `${h.file}:${h.line}`;
  if (h.shaped && h.name !== 'ccrc' && !NEW_NAME_IS_A_COMMAND) {
    return `${where}: "${h.name} ${h.word}" is written as a command, and no \`overlord\` command exists until the rebrand's `
      + 'phase 3 places it: offer `ccrc` until then';
  }
  if (VERBS.has(h.word)) {
    const subs = requiredSubs(h.word);
    if (subs === null || subs.has(h.next ?? '')) return null;
    if (!h.shaped && (AFTER_VERB_PROSE[h.word] ?? []).some((s) => covers(h, s))) return null;
    return `${where}: "${h.name} ${h.word} ${h.next ?? ''}" — the CLI's ${h.word} needs one of ${[...subs].join(', ')}`;
  }
  if (h.shaped) return `${where}: "${h.name} ${h.word}" is written as a command, and the CLI has no verb "${h.word}"`;
  if (PLAIN_WORDS.has(h.word)) return null;
  if ((COMMAND_LIKE[h.word] ?? []).some((e) => excusedBy(h, e))) return null;
  return `${where}: "${h.name} ${h.word}": the CLI has no verb "${h.word}" (${JSON.stringify(h.text.trim().slice(0, 120))}). A command: use a verb the `
    + 'CLI has. Prose: put the word in PLAIN_WORDS, or in COMMAND_LIKE with its sentence (see the header).';
}

const PWA_SRC = path.join(ccrcRoot, 'pwa', 'src');
const SHOWN_FILES = sources(PWA_SRC).filter((f) => !/\.test\.tsx?$/.test(f)).map((f) => ({ file: rel(f), source: readFileSync(f, 'utf8') }));
const HITS: Hit[] = SHOWN_FILES.flatMap((f) => hitsOf(f.file, f.source));
const check = (src: string, file = 'probe.tsx'): string[] => hitsOf(file, src).map(problem).filter((p) => p !== null);

describe('every ccrc command the console shows is one the CLI has (desktop-polish wave 180)', () => {
  it('reads the CLI: its verbs, and a verb that needs a subcommand', () => {
    // The reader itself, against facts of the CLI that no wave of this one changes.
    expect(VERBS.has('passwd')).toBe(true);
    expect(VERBS.has('expose')).toBe(true);
    expect(requiredSubs('passwd')).toBeNull();
    // `artifacts` since native docs X5 wave A4 (`ccrc expose artifacts`).
    expect([...requiredSubs('expose')!].sort()).toEqual(['artifacts', 'byo', 'duckdns', 'ip', 'status']);
    expect(requiredSubs('account')!.has('check')).toBe(true);
    // An invented verb nobody will build is not one, and a verb that needs a subcommand needs it.
    expect(VERBS.has('frobnicate-zz')).toBe(false);
    expect(check("const fix = 'ccrc expose';")).toHaveLength(1);
    expect(check("const fix = 'ccrc expose status';")).toEqual([]);
  });

  it('the scan sees the console: commands where they are offered, and prose where it is written (positive control)', () => {
    // Without these the case below would pass over an empty scan.
    const at = (file: string, pred: (h: Hit) => boolean): Hit[] => HITS.filter((h) => h.file === file && pred(h));
    expect(HITS.length).toBeGreaterThan(100);
    expect(at('pwa/src/fleet/accountWords.ts', (h) => h.word === 'passwd' && h.shaped), 'the door copy line, a `fix`').not.toEqual([]);
    expect(at('pwa/src/fleet/accountWords.ts', (h) => h.word === 'account' && h.next === 'disable' && h.shaped),
      'a trouble card command, through `fixCommands`').not.toEqual([]);
    expect(at('pwa/src/fleet/accountWords.ts', (h) => h.word === 'account' && h.next === 'add' && !h.shaped), 'the door reason, prose').not.toEqual([]);
    expect(at('pwa/src/fleet/FleetHostBanner.tsx', (h) => h.word === 'rollout' && h.shaped), 'a <code> command').not.toEqual([]);
    expect(HITS.filter((h) => !VERBS.has(h.word) && !h.shaped).length, 'prose after the product name').toBeGreaterThan(50);
    expect(HITS.filter((h) => h.name !== 'ccrc' && !h.shaped).length, 'prose after the new name (rebrand phase 2)').toBeGreaterThan(20);
  });

  it('the new name: prose after it is judged as prose after ccrc is; SHAPED as a command it is judged as ccrc is, since phase 3 places `overlord`', () => {
    expect(check("const s = 'Overlord has not read it yet.';")).toEqual([]);
    expect(check("const s = 'Overlord frobnicates the box.';")).toHaveLength(1);
    // The message names the name it hit.
    expect(check("const s = 'Overlord frobnicates the box.';")[0]).toContain('"Overlord frobnicates"');
    // Prose after the new name, with a verb that needs no subcommand, passes exactly as it does after ccrc. Phase 2 kept
    // this as a KNOWN WIDTH (an `overlord <verb>` in prose offered a command the box did not have); phase 3 PR B closes
    // it by placing the command, so the prose now names one the box runs.
    expect(check("const s = 'The fleet box’s Overlord install is incomplete.';")).toEqual([]);
    expect(check("const s = 'The fleet box’s ccrc install is incomplete.';")).toEqual([]);
    // A verb the CLI has, under the new name: a command the box runs (backticks, a <code>, a copy line), as under ccrc.
    expect(check('const s = "Run `overlord update` on the box.";')).toEqual([]);
    expect(check("const e = <code>overlord update</code>;")).toEqual([]);
    expect(check("const r = { fix: 'overlord update' };")).toEqual([]);
    expect(check("const r = { fix: 'ccrc update' };")).toEqual([]);
    // And judged as ccrc is: a verb the CLI lacks, or one missing its subcommand, is red under the new name too.
    expect(check('const s = "Run `overlord frobnicate-zz` on the box.";')).toHaveLength(1);
    expect(check("const e = <code>overlord frobnicate-zz</code>;")).toHaveLength(1);
    expect(check("const r = { fix: 'overlord expose' };")).toHaveLength(1);
    expect(check("const r = { fix: 'ccrc expose' };")).toHaveLength(1);
    // "The Overlord" is the designated session's name, never a command and never the product: it is not read.
    expect(check("const s = 'The Overlord frobnicates the box.';")).toEqual([]);
    expect(check("const s = 'Start the Overlord frobnicates.';")).toEqual([]);
    // Only the capitalised name with its article is the session's: a lower-case "the overlord <word>" is read.
    expect(check("const s = 'Ask the overlord frobnicates.';")).toHaveLength(1);
  });

  it('each one the console shows', () => {
    expect(HITS.map(problem).filter((p) => p !== null)).toEqual([]);
  });

  it('a missing verb is red in plain prose, in backticks, in a <code> and in a copy line', () => {
    expect(check("const s = 'If it sticks, run ccrc frobnicate-zz there.';")).toHaveLength(1);
    expect(check('const s = "Run `ccrc frobnicate-zz` there.";')).toHaveLength(1);
    expect(check('const e = <p>Run <code>ccrc frobnicate-zz</code> there.</p>;')).toHaveLength(1);
    expect(check("const r = { fix: 'ccrc frobnicate-zz' };")).toHaveLength(1);
    expect(check('const fixCommands = { go: (id: string): string => `ccrc frobnicate-zz --id ${id}` };')).toHaveLength(1);
    expect(check("const e = <CopyCommand command={'ccrc frobnicate-zz'} />;")).toHaveLength(1);
  });

  it('a listed word excuses prose, never a command', () => {
    // List 1 in prose, fine; the same word written as a command, red.
    expect(check("const s = 'ccrc has not read it yet.';")).toEqual([]);
    expect(check('const s = "Run `ccrc has` now.";')).toHaveLength(1);
    // A backticked span that closes after a `${…}` is closed: the prose after it is prose.
    expect(check('const s = `Pushes \\`${branch}\\` to the repo. ccrc cannot undo this.`;')).toEqual([]);
    expect(check('const s = `Run \\`${tool} ccrc has\\` now.`;')).toHaveLength(1);
    expect(check("const r = { fix: 'ccrc has' };")).toHaveLength(1);
    // List 2 in its listed sentence, fine; in a new sentence, red; as a command, red even in its listed sentence.
    expect(check("const s = 'ccrc restarts it in place.';")).toEqual([]);
    expect(check("const s = 'Then ccrc restarts the box.';")).toHaveLength(1);
    expect(check('const s = "Run `ccrc restarts` on the box.";')).toHaveLength(1);
    expect(check("const r = { command: 'ccrc restarts it in place.' };")).toHaveLength(1);
    // After a verb that needs a subcommand: a plain word in prose is fine, but never in a command.
    expect(check("const s = '(ccrc expose writes all three)';")).toEqual([]);
    expect(check("const r = { fix: 'ccrc expose writes' };")).toHaveLength(1);
  });

  // Desktop-polish wave 181 (review run 3901 F1, F2, F4, A4 and carry 3): each case below was red on the guard before it.
  it('after a verb that needs a subcommand, a plain word is excused only in its listed sentence (F1)', () => {
    expect(check("const s = 'Run ccrc expose now to fix it.';")).toHaveLength(1);
    expect(check("const s = 'Fix: run ccrc expose to set the https origin.';")).toHaveLength(1);
    expect(check("const s = 'Then ccrc expose writes the file for you.';")).toHaveLength(1);
    expect(check("const s = 'Each needs a restart (ccrc expose writes all three).';")).toEqual([]);
  });

  it('any white space separates the product name and the word, a line wrap in JSX text included (F2)', () => {
    for (const sep of ['\\t', '\\n', '\\u202f', '\\u2009', '\\u00a0', '  ']) {
      expect(check(`const s = 'Run ccrc${sep}frobnicate-zz there.';`), JSON.stringify(sep)).toHaveLength(1);
    }
    expect(check('const e = <p>Run ccrc\n  frobnicate-zz there.</p>;')).toHaveLength(1);
    expect(check('const e = <p>Run <code>ccrc\n  frobnicate-zz</code> there.</p>;')).toHaveLength(1);
  });

  it('inside a code tag, a string expression and a nested element are read as commands (F4)', () => {
    expect(check("const e = <code>{'ccrc has'}</code>;")).toHaveLength(1);
    expect(check("const e = <code>{ok ? 'ccrc has' : 'ccrc passwd'}</code>;")).toHaveLength(1);
    expect(check('const e = <code><span>ccrc has</span></code>;')).toHaveLength(1);
    expect(check('const e = <kbd><b><i>ccrc has</i></b></kbd>;')).toHaveLength(1);
    // Outside one, prose stays prose.
    expect(check("const e = <p>{'ccrc has not read it yet.'}</p>;")).toEqual([]);
  });

  it('a command-like word is excused per hit, never by its sentence elsewhere in the text (A4)', () => {
    expect(check("const s = 'If it sticks, run ccrc operator reset there.';")).toHaveLength(1);
    expect(check("const s = 'Then ccrc moves it back to the list, then run ccrc moves --all.';")).toHaveLength(1);
    expect(check("const s = 'Then ccrc moves it back to the list.';")).toEqual([]);
    // The passkey's user name is excused as that exact literal in that file only.
    expect(check("const o = { name: 'ccrc operator' };", 'pwa/src/lib/passkey.ts')).toEqual([]);
    expect(check("const o = { name: 'ccrc operator' };", 'pwa/src/lib/other.ts')).toHaveLength(1);
  });

  it('every listed sentence names its own word after the product name and is a sentence, not the two words', () => {
    for (const [w, entries] of Object.entries(COMMAND_LIKE)) {
      for (const e of entries) {
        if (typeof e === 'string') {
          expect(e, `COMMAND_LIKE ${w}`).toMatch(new RegExp(`\\b(?:ccrc|[Oo]verlord)\\s+${w}\\b`));
          expect(e.trim().split(/\s+/).length, `COMMAND_LIKE ${w}: "${e}" is more than the two words`).toBeGreaterThan(2);
        } else {
          expect(e.literal, `COMMAND_LIKE ${w}`).toMatch(new RegExp(`^(?:ccrc|[Oo]verlord)\\s+${w}\\s*$`));
          expect(e.file).toMatch(/^pwa\/src\//);
          expect(e.why.split(/\s+/).length, `COMMAND_LIKE ${w}: the exact literal's reason is a sentence`).toBeGreaterThan(5);
        }
      }
    }
    for (const [v, sentences] of Object.entries(AFTER_VERB_PROSE)) {
      expect(VERBS.has(v), `AFTER_VERB_PROSE ${v} is a verb`).toBe(true);
      for (const t of sentences) expect(t, `AFTER_VERB_PROSE ${v}`).toMatch(new RegExp(`\\bccrc\\s+${v}\\s+\\w`));
    }
  });

  it('the reader finds a verb\'s subcommands from its refusal, and a refusal it cannot read fails loudly (carry 3)', () => {
    expect([...requiredSubs('auth')!].sort()).toEqual(['off', 'on']);
    expect(check("const s = 'Then run ccrc auth on there.';")).toEqual([]);
    expect(check("const s = 'Then run ccrc auth now.';")).toHaveLength(1);
    // Every verb of the dispatch is readable: a refusal with no list to read throws here, whatever the console shows.
    for (const v of VERBS) expect(() => requiredSubs(v), v).not.toThrow();
    // The same reader over an invented CLI: a refusal and no list throws; a comment naming the refusal is not one.
    const cli = (body: string): string => `\ncmd_zz() {\n${body}\n}\n`;
    expect(() => requiredSubsOf(cli('  echo "zz: missing subcommand" >&2; exit 2'), 'zz')).toThrow(/no `case "\$sub" in`/);
    expect(requiredSubsOf(cli('  # a bare `ccrc zz` exits 2 (missing subcommand)\n  echo ok'), 'zz')).toBeNull();
    // A refusal whose `case` names no subcommand (only help and the catch-all) throws too.
    const empty = '  case "$sub" in\n    -h|--help) usage ;;\n    *) echo "zz: missing subcommand" >&2; exit 2 ;;\n  esac';
    expect(() => requiredSubsOf(cli(empty), 'zz')).toThrow(/names no subcommand/);
  });

  it('no sentence of the second list is stale', () => {
    // COMMAND_LIKE only: each of its sentences excuses a word that could be read as a command, so one that is gone is
    // cut. PLAIN_WORDS is not checked: a stale plain word excuses only an ordinary word, and a word another branch needs
    // ("tells", from main) is listed before that branch's sentence reaches this one.
    const prose = HITS.filter((h) => !h.shaped);
    for (const [w, entries] of Object.entries(COMMAND_LIKE)) {
      for (const e of entries) {
        expect(prose.some((h) => h.word === w && excusedBy(h, e)), `COMMAND_LIKE ${w}: ${JSON.stringify(e)} is gone`).toBe(true);
      }
    }
    for (const [v, sentences] of Object.entries(AFTER_VERB_PROSE)) {
      for (const t of sentences) expect(prose.some((h) => h.word === v && covers(h, t)), `AFTER_VERB_PROSE ${v}: "${t}" is gone`).toBe(true);
    }
  });
});

/** The verbs of `ccd`, read from its body with its libraries spliced in (`ccdSource`, the one reader of the script's
 *  path): every `cmd_<verb>` function, an underscore read as a dash (`cmd_ws_attic` is `ws-attic`), and every label of
 *  its top-level dispatch (`case "${1:-}" in` to the `esac` at the start of a line), which adds the alias spellings
 *  (`list` for `ls`, `pick` for `menu`). */
const CCD_SOURCE = ccdSource();
const CCD_DISPATCH = /^case "\$\{1:-\}" in\n([\s\S]*?)^esac/m.exec(CCD_SOURCE)?.[1] ?? '';
const CCD_VERBS: ReadonlySet<string> = new Set([
  ...[...CCD_SOURCE.matchAll(/^cmd_([a-z0-9_]+)\s*\(\)/gm)].map((m) => m[1]!.replace(/_/g, '-')),
  ...[...CCD_DISPATCH.matchAll(/^[ \t]+([a-z][a-z0-9-]*(?:\|[a-z][a-z0-9-]*)*)\)/gm)].flatMap((m) => m[1]!.split('|')),
]);

/** One old command name in shown text: `ccrc-api`, `ccrc <verb>` or `ccd <verb>`, bounded by `at` and `end` in `text`. */
interface OldHit { file: string; line: number; text: string; name: string; at: number; end: number }

const OLD_NAME = /\b(ccrc-api)\b|\b(ccrc|ccd)\s+([a-z][\w-]*)/g;

function oldHitsOf(file: string, source: string): OldHit[] {
  const out: OldHit[] = [];
  for (const s of shownOf(file, source)) {
    for (const m of s.text.matchAll(OLD_NAME)) {
      const isCommand = m[1] !== undefined || (m[2] === 'ccrc' ? VERBS.has(m[3]!) : CCD_VERBS.has(m[3]!));
      if (isCommand) out.push({ file, line: s.line, text: s.text, name: m[0], at: m.index, end: m.index + m[0].length });
    }
  }
  return out;
}

/** A line that keeps an old command name, in its file, with why. A `sentence` keep excuses a hit its sentence stands
 *  over, and is more than the two words; a `literal` keep excuses a hit whose whole literal it is (a code element's
 *  text, a template piece), as the scan's exact literals above do. `count` is how many hits it excuses in its file, so a
 *  new line carrying a kept command in a kept file is red even where a keep's words would cover it (review 4672 F1). */
interface OldNameKeep { readonly file: string; readonly sentence?: string; readonly literal?: string; readonly count: number; readonly why: string }
const BEHIND = 'a box that predates the new names, or is rolling back below them, may be the one that reads it, and there '
  + 'only the old name runs (call 2844 keeps it)';
const OLD_NAME_KEEPS: readonly OldNameKeep[] = [
  { file: 'pwa/src/fleet/FleetHostBanner.tsx', literal: 'ccrc rollout', count: 2, why: `the banner for a box left behind: ${BEHIND}` },
  { file: 'pwa/src/fleet/FleetHostBanner.tsx', literal: 'ccrc update', count: 2, why: `the banner for a box left behind: ${BEHIND}` },
  { file: 'pwa/src/screens/updates.tsx', sentence: 'run `ccrc rollback --to <tag>` on each node', count: 1,
    why: `the updates screen's way back: ${BEHIND}` },
  { file: 'pwa/src/screens/updates.tsx', sentence: '`ccrc rollout --to <tag> --downgrade` from your own machine', count: 1,
    why: `the updates screen's way back: ${BEHIND}` },
  { file: 'pwa/src/screens/updates.tsx', literal: '`ccrc update --to', count: 1, why: `the updates screen's floor line, a way back by hand: ${BEHIND}` },
  { file: 'pwa/src/lib/refusalWords.ts', sentence: 'On the node itself, ccrc rollback --to', count: 2,
    why: `noBundleRollbackText, a way back by hand: ${BEHIND}` },
  { file: 'pwa/src/lib/refusalWords.ts', sentence: 'otherwise ccrc update --to', count: 2, why: `noBundleRollbackText, a way back by hand: ${BEHIND}` },
  { file: 'pwa/src/screens/settings/boxTokenWords.ts', sentence: 'a stale ccrc-api on', count: 1,
    why: 'names the client on a box whose release predates the token verb, so it predates the new names too' },
  { file: 'pwa/src/fleet/settingsText.ts', sentence: '(ccrc expose writes all three)', count: 1,
    why: 'AFTER_VERB_PROSE above reads this sentence by its old name; the brief leaves the lists unworded' },
  { file: 'pwa/src/fleet/accountWords.ts', sentence: 'ccrc, ccd and ccrc-api run wherever they are installed', count: 1,
    why: 'OLD_COMMAND_NAMES, the one sentence that says the old names keep working, names them on purpose' },
];

const keeps = (k: OldNameKeep, h: OldHit): boolean => {
  if (k.file !== h.file) return false;
  if (k.literal !== undefined) return h.text.trim() === k.literal;
  for (let i = h.text.indexOf(k.sentence!); i >= 0; i = h.text.indexOf(k.sentence!, i + 1)) {
    if (i <= h.at && h.end <= i + k.sentence!.length) return true;
  }
  return false;
};
const keptBy = (h: OldHit): OldNameKeep | undefined => OLD_NAME_KEEPS.find((k) => keeps(k, h));
/** The one count guard (review 4673 F1): each keep whose number of excused hits in `hits` is not its `count`. */
const miscounted = (hits: readonly OldHit[]): string[] => OLD_NAME_KEEPS.flatMap((k) => {
  const n = hits.filter((h) => keeps(k, h)).length;
  return n === k.count ? [] : [`${k.file}: "${k.sentence ?? k.literal}" excuses ${n}, counted ${k.count}`];
});
const OLD_HITS: OldHit[] = SHOWN_FILES.flatMap((f) => oldHitsOf(f.file, f.source));
const oldCheck = (src: string, file = 'probe.tsx'): OldHit[] => oldHitsOf(file, src).filter((h) => keptBy(h) === undefined);

describe('the console names the new commands; an old name stands only where a box may not have the new one (rebrand phase 3 C2.2)', () => {
  it('reads both CLIs: the verbs the moved lines name are verbs, and nouns are not hits', () => {
    for (const v of ['start', 'ensure', 'route', 'ws-attic', 'ws-rename', 'list', 'pick']) expect(CCD_VERBS.has(v), v).toBe(true);
    expect(oldCheck("const s = 'run ccd list there.';").map((h) => h.name)).toEqual(['ccd list']);
    for (const v of ['doctor', 'passwd', 'expose', 'account', 'auth', 'test', 'settings', 'history']) expect(VERBS.has(v), v).toBe(true);
    expect(oldCheck("const s = \"The fleet box's ccd is too old to name a workspace.\";")).toEqual([]);
    expect(oldCheck("const s = 'ccrc has not read it yet.';")).toEqual([]);
    expect(oldCheck("const s = 'run overlord doctor there, or ovd start lane-a.';")).toEqual([]);
  });

  it('an old command name in shown text is red, in prose and as a command', () => {
    expect(oldCheck("const s = 'run ccrc doctor there.';").map((h) => h.name)).toEqual(['ccrc doctor']);
    expect(oldCheck('const s = `the same thing ccd start ${id} does`;').map((h) => h.name)).toEqual(['ccd start']);
    expect(oldCheck("const fixCommands = { a: 'ccrc account check --id x' };").map((h) => h.name)).toEqual(['ccrc account']);
    expect(oldCheck('const e = <p>Run <code>ccrc passwd</code></p>;').map((h) => h.name)).toEqual(['ccrc passwd']);
    expect(oldCheck("const s = 'a stale ccrc-api on the box';").map((h) => h.name)).toEqual(['ccrc-api']);
    // A keep excuses its sentence in its own file only.
    expect(oldCheck("const s = 'a stale ccrc-api on the box';", 'pwa/src/screens/settings/boxTokenWords.ts')).toEqual([]);
    expect(oldCheck("const s = 'Run ccrc rollout now.';", 'pwa/src/fleet/Other.tsx')).toHaveLength(1);
  });

  it('the console shows no old command name outside OLD_NAME_KEEPS', () => {
    const bad = OLD_HITS.filter((h) => keptBy(h) === undefined)
      .map((h) => `${h.file}:${h.line}: "${h.name}" — name it overlord, ovd or overlord-api, or keep it with why (${JSON.stringify(h.text.trim().slice(0, 100))})`);
    expect(bad).toEqual([]);
  });

  it('every keep still stands, excuses exactly its count of lines, is a sentence or a whole literal, and says why', () => {
    for (const k of OLD_NAME_KEEPS) {
      const words = k.sentence ?? k.literal;
      expect((k.sentence === undefined) !== (k.literal === undefined), `OLD_NAME_KEEPS ${k.file}: a sentence or a literal`).toBe(true);
      if (k.sentence !== undefined) {
        expect(k.sentence.trim().split(/\s+/).length, `OLD_NAME_KEEPS ${k.file}: "${k.sentence}" is more than the two words`).toBeGreaterThan(2);
      }
      expect(k.count, `OLD_NAME_KEEPS ${k.file}: "${words}" counts its lines`).toBeGreaterThan(0);
      expect(k.why.split(/\s+/).length, `OLD_NAME_KEEPS ${k.file}: "${words}" says why`).toBeGreaterThan(5);
    }
    expect(miscounted(OLD_HITS)).toEqual([]);
  });

  it('a new line carrying a kept command in a kept file is red, even where a keep\'s words cover it (review 4672 F1)', () => {
    const banner = OLD_NAME_KEEPS.find((k) => k.literal === 'ccrc rollout')!;
    const probe = 'const e = <p>Run <code>ccrc rollout</code> now.</p>;';
    const hits = oldHitsOf(banner.file, probe);
    expect(hits.map((h) => keeps(banner, h))).toEqual([true]);
    // Its words cover the new line, but the file then holds one more than the keep counts: the one count guard says so.
    // The number it excuses is derived from the keep's own count, never written out (review 4675 point 3).
    expect(miscounted([...OLD_HITS, ...hits])).toEqual([`${banner.file}: "ccrc rollout" excuses ${banner.count + 1}, counted ${banner.count}`]);
    // A literal keep excuses only a hit whose whole text it is; the same command inside longer text in its file is red
    // (review 4673 F2), whether the longer text holds it in its middle or starts with it (review 4675 point 4: a
    // match on the start would excuse the second probe).
    expect(oldCheck("const s = 'Run ccrc rollout now.';", banner.file)).toHaveLength(1);
    expect(oldCheck('const e = <code>ccrc rollout --to v1</code>;', banner.file)).toHaveLength(1);
    // A sentence keep covers only its own sentence; the bare command elsewhere in its file is red.
    expect(oldCheck("const s = 'Run ccrc update --to v1 by hand.';", 'pwa/src/lib/refusalWords.ts')).toHaveLength(1);
  });
});
