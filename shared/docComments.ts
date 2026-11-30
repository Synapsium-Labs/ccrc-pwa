// L0 (imports only `shared/`): comments on a document section, their vocabulary and the line check (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §4, §9; plan SC1.2). The composer (PWA) and the
// server run the one `headingAtLines`, so the composer never offers a section the server refuses, and the server checks a
// section with no Markdown parser of its own.
//
// THE LINE CHECK. A section is the first and last source line of one heading (1-based, inclusive, as the reader library's
// `data-line` marks them) and its level. The text is split by the parser's line model (`\r\n`, a lone `\r`, `\n`), and
// exactly two shapes pass:
//   ATX     `line === lineEnd`: up to three spaces, exactly `level` `#`, then a space, a tab or the end of the line;
//   Setext  `lineEnd > line`: lines `line` to `lineEnd - 1` not blank, and line `lineEnd` up to three spaces, then a run of
//           `=` (level 1) or `-` (level 2), with only spaces or tabs after.
// Anything else is no heading. The residual (spec §4, stated; D-9219, the line check in place of a server parse): there is
// no parser, so a heading-shaped line inside a code fence or an HTML block passes if a client names its lines; the harm is
// a wrong label on that client's own comment.
//
// THE LABEL is read from those lines by the server, never taken from a client: the ATX text without its markers and
// without a closing `#` run, or the Setext lines joined by a space. It passes `stripLine` and is cut to
// `DOC_COMMENT_LABEL_MAX` code points. It is document text, untrusted, and shown as text only.
import { DOC_COMMENT_REFUSALS } from './refusal.js';
import { stripLine } from './unprintable.js';

/** Is `w` one of comments' own refusal words (`DOC_COMMENT_REFUSALS`, one status each)? The coordination directory's
 *  kebab-word census (`server/test/mail-routes.test.ts`) admits the decider's, the store's and the doors' words through
 *  this guard, derived from the map, never through a hand-kept allowlist. */
export function isDocCommentWord(w: string): boolean {
  return (Object.keys(DOC_COMMENT_REFUSALS) as string[]).includes(w);
}

/** One section: its heading's first and last source line (1-based, inclusive) and its level (1 to 6). */
export interface DocSectionLines {
  readonly line: number;
  readonly lineEnd: number;
  readonly level: number;
}

/** A comment's text and a coordinator's answer, after the text rule: 1 to this many code points (R4's number). */
export const DOC_COMMENT_TEXT_MAX = 2000;
/** A section's label, read from the source: cut to this many code points. */
export const DOC_COMMENT_LABEL_MAX = 200;
/** Comments not yet answered, per programme, before a send answers `too-many`. */
export const DOC_COMMENT_OPEN_PER_PROGRAMME_MAX = 50;
/** Comments accepted on this console per hour, before a send answers `too-many`. */
export const DOC_COMMENT_PER_HOUR_MAX = 30;
/** The composer's key, minted once per comment: 16 to 64 characters of `[A-Za-z0-9_-]`. */
export const DOC_COMMENT_REQUEST_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

/** The source lines, split by the parser's line model: `\r\n`, a lone `\r` and `\n` each end a line. */
export function sourceLines(text: string): string[] {
  return text.split(/\r\n|\r|\n/);
}

const isLine = (n: number): boolean => Number.isInteger(n) && n >= 1;
const isBlank = (s: string): boolean => /^[ \t]*$/.test(s);
/** Up to three spaces of indentation: four or more make an indented code block. */
const LEAD = '^ {0,3}';

/** The label as shown: `stripLine`, then cut to `DOC_COMMENT_LABEL_MAX` code points. */
function labelOf(raw: string): string {
  return [...stripLine(raw)].slice(0, DOC_COMMENT_LABEL_MAX).join('').trim();
}

/** The text of an ATX heading line of `level`, or null when the line is not one. A closing `#` run is dropped when a
 *  space or a tab stands before it (or it is the whole text), as CommonMark reads it. */
function atxText(lineText: string, level: number): string | null {
  // `s`: U+2028 and U+2029 are no line ending to the parser, so `.` must match them inside a heading's text.
  const m = new RegExp(`${LEAD}#{${level}}(?:[ \\t]+(.*))?$`, 's').exec(lineText);
  if (m === null) return null;
  const content = (m[1] ?? '').replace(/[ \t]+$/, '');
  if (/^#+$/.test(content)) return '';
  return content.replace(/[ \t]+#+$/, '');
}

/** The level a Setext underline line gives (1 for `=`, 2 for `-`), or null when the line is not one. */
function setextLevel(lineText: string): 1 | 2 | null {
  const m = new RegExp(`${LEAD}(=+|-+)[ \\t]*$`).exec(lineText);
  if (m === null) return null;
  return m[1]!.startsWith('=') ? 1 : 2;
}

/** Spec §4's line check: is there a heading of `s.level` at `s.line` to `s.lineEnd` of `text`, and what is its label? */
export function headingAtLines(text: string, s: DocSectionLines): { ok: true; label: string } | { ok: false } {
  const { line, lineEnd, level } = s;
  if (!isLine(line) || !isLine(lineEnd) || !Number.isInteger(level) || level < 1 || level > 6) return { ok: false };
  if (lineEnd < line) return { ok: false };
  const lines = sourceLines(text);
  if (lineEnd > lines.length) return { ok: false };
  if (lineEnd === line) {
    const t = atxText(lines[line - 1]!, level);
    return t === null ? { ok: false } : { ok: true, label: labelOf(t) };
  }
  if (setextLevel(lines[lineEnd - 1]!) !== level) return { ok: false };
  const body = lines.slice(line - 1, lineEnd - 1);
  if (body.some(isBlank)) return { ok: false };
  return { ok: true, label: labelOf(body.join(' ')) };
}
