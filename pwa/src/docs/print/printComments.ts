// Which parts of a Markdown text in parts Print prints as their plain text because of an HTML comment (ticket
// x2-fu-plain-view-print-comments). Ring L1: pure, no DOM, no I/O, no React, no imports.
//
// Why Print asks. Print renders each part of a text in parts alone. The library hides a comment only when its `-->` follows the
// `<!--` in the same source, and the cutters can put the two in different parts, so a part rendered alone could show, as prose or as
// code, text the whole text's render hides. Print never prints a render of such a part (it may prepare one; the plan does not print
// it): the plan prints the part as its plain source (a comment is text there, by definition), under `PRINT_PART_IN_COMMENT`.
//
// THE RULE, which fails closed: it reads no grammar (no fence block, no code, no list, no quote), only the two tokens and one
// lexical shape on a closer's line (below), so where it cannot tell it marks. The parts are read in order as one text, linear in it,
// holding a few numbers a part and no copy of any of the text.
//   - `<!--` is an opener and `-->` a closer, wherever they stand, a token cut across parts included.
//   - An opener is pending until a closer that starts after the opener's own four characters ends it (so `<!-->` and `<!--->` end
//     nothing they may begin). A closer that follows a run of three or more backticks or tildes on its line (since the last `\n`) ends
//     nothing: a cutter's fence reopen line copies the first word of the opener's info string, which may hold `-->`.
//   - The cut between two parts is OPEN when an opener is pending there and a closer that may end it comes later in the text. Both
//     parts beside an open cut are marked. An opener that no closer follows marks nothing: the library shows it as text in the whole
//     render too, as each part alone does.
//   - A part that holds an opener with a closer after it is marked too, the first part included, even when the comment closes inside
//     it: alone, a part's start or end can be read in another context than in the whole, and in that context the comment's text shows.
// Why each clause, by the shapes that leak without it (each is a case in the test file). Open cuts alone leak in the four F3 shapes
// of review 5542 (a fence under a list item, a list item's fence closed four or five columns in, an unclosed fence that ends with
// its item, front matter holding a fence-looking line), in four where a part alone has another context (a fence the cutter reopens
// after a comment that held its opener line, a list item's comment indented four columns, which alone is indented code, a code span
// whose first backtick the cut took away, a fence a lone carriage return closed), and in two first parts of review 5555 F3 (a cut
// that takes one backtick of a run, and a line-end cut inside a paragraph, each alone a code span around a comment): the clause for
// a part holding a whole comment closes all ten. Without the fence-run clause two shapes leak: a reopened fence whose info string
// holds `-->`, after a lone carriage return closed it for the library, and one whose opener line a comment held. Without the overlap
// rule, `<!-->` after a false opener leaks the inline comment it opens.
// What it costs, measured: a part is marked whenever a comment, or text that only looks like one, may be involved, and a first part
// that holds a closed comment prints plain. A document of the same shape as review 5542's F5 document (an opener in inline code, then
// about 4.4 MiB of prose) marks 0 of its 9 parts; the same with one closed comment at its end marks 9 of 9, because the false opener
// stays pending until that closer.
// What it guarantees: no part the rule leaves unmarked shows, rendered alone, text of a comment the whole text's render hides, through
// the block cutter and the line cutter in everything measured. The library hides a
// block comment from its opener to the first `-->` at or after it, an inline one from its opener to the first `-->` after the
// opener's four characters (`blockComment` and `safeInlineHtml` in its `allowlist.js`), so a hidden span never runs past the first
// closer after its opener's four characters: a cut inside such a span is open, and every other span lies in a part the rule marks.
// The cases in `pwa/test/print-comments.test.ts` hold it end to end, through the real cutters, the render job and the plan.
// A marked part prints as the plain view shows it, so nothing is lost but its formatting. What the rule depends on in the line
// cutter, since wave 124 (ticket x2-fu-line-cutter-added-lines-leak-comment-text; review 5555 F1 and F2, review 5561 F1 and F2,
// review 5586 F2 and F6): a reopen line carries no text past its fence line's end, since its info word, read after the info string's
// leading spaces and tabs, ends at a space, a tab or a lone carriage return, and is empty when what is left starts with a carriage
// return (review 5598 M3; other white space stays in the word and adds no line) (the word is the opener's own, a comment's text when the
// fence-looking line sits inside a comment, and the library draws no fence info string); and no line it adds stands between the
// halves of a token the rule needs. A cut in the middle of a line that it follows with a close line never lands inside `<!--`, and
// inside `-->` only where an opener overlaps it (`<!-->`, `<!--->`: that `-->` ends nothing the opener begins); a cut it follows
// with no line (a part with less than four bytes of room beside its reopen line) can split either token, and the halves meet when
// the parts are read in order (`mdParts.ts#codePointCut`). The block cutter's own mid-line cuts can end a part inside a token on a
// line of a fence or a comment it cuts (its residual class 12, D-9513); measured, no part printed hidden text at any such split, and
// that the rule fails closed there (a closer it does not see leaves the opener pending, so more parts are marked) is by reading: no
// case shows it is what prevents a leak (review 5598 F4). Before, a reopen line copied
// a comment's text past a carriage return into every later part, and a mid-line cut put a close and a reopen line between a token's
// halves, wherever a line did not fit beside the fence lines the cutter adds; the rule then saw no token, and a part printed the
// comment's text, as code or as an ordinary paragraph. The cases that pinned that leak now hold that nothing hidden prints.
// Beside it, one that is not a comment and not this rule's: a link reference definition prints as indented code when a part the line
// cutter cut inside a list item starts with it (alone, the part has lost its item), as the parts view shows it. Measured on one shape
// (a list item, ten paragraphs indented two columns, a definition indented four, ten more paragraphs) at every fourth part size from
// 24 to 160 bytes: 30 of 35 cuts. It is the line cutter's residual class 5 (`mdParts.ts`), pinned as today's behaviour by a case.
// Why a reader beside `pwa/src/docs/range/` (legitimately different, not a second parser): the cutters decide where a part ends;
// this decides how a part prints, and reads no grammar of its own, only the two tokens. What it depends on in the cutters as they are: a `-->` a cutter adds at a part's end is
// followed by `<!--` at the next part's start (the comment cutter's close and reopen lines). The end-to-end cases guard that.

/** The characters the scan reads one by one (`<`, `!`, `-`, `>`, a line feed, a backtick, a tilde), by ASCII code; any other only
 *  breaks a token or a fence run. */
const TOKEN_CHAR = ((): Uint8Array => {
  const t = new Uint8Array(128);
  for (const ch of '<!->\n`~') t[ch.charCodeAt(0)] = 1;
  return t;
})();

/** Entry k is true when part k must print as its plain text (see the header). One part, or none, marks nothing. */
export function partsInComment(parts: readonly string[]): boolean[] {
  const n = parts.length;
  const out = new Array<boolean>(n).fill(false);
  if (n < 2) return out;
  const ends = new Array<number>(n).fill(0); // the offset each part ends at, in the parts read in order as one text
  const pendingAt = new Array<number>(n - 1).fill(-1); // the cut after part k: the pending opener there, or -1
  const firstOpener = new Array<number>(n).fill(-1); // the start of the first opener that starts in part k, or -1
  let pos = 0;
  let opn = 0; // progress through `<!--`
  let dashes = 0; // consecutive `-`
  let runCh = 0; // the fence character of the run being read on this line, and its length
  let runLen = 0;
  let fenceRun = false; // a run of three or more backticks or tildes stands earlier on this line
  let pending = -1; // the start of the earliest opener no closer has ended, or -1
  let lastOpener = -1;
  let lastCloser = -1; // the start of the last `-->` read, on any line
  for (let k = 0; k < n; k += 1) {
    const s = parts[k] ?? '';
    for (let i = 0; i < s.length; i += 1, pos += 1) {
      // Characters that are none of `<!->`, a line feed, a backtick or a tilde only break a token or a run: skip them in a tight loop.
      let j = i;
      for (let c = s.charCodeAt(j); j < s.length && !(c < 128 && TOKEN_CHAR[c] === 1); c = s.charCodeAt(j)) j += 1;
      if (j > i) {
        opn = 0;
        dashes = 0;
        runLen = 0;
        pos += j - i;
        i = j;
        if (i >= s.length) break;
      }
      const c = s.charCodeAt(i);
      if (c === 10) {
        fenceRun = false;
        runLen = 0;
      } else if (c === 96 || c === 126) {
        runLen = c === runCh ? runLen + 1 : 1;
        runCh = c;
        if (runLen >= 3) fenceRun = true;
      } else runLen = 0;
      if (c === 60) opn = 1;
      else if (opn === 1 && c === 33) opn = 2;
      else if (opn === 2 && c === 45) opn = 3;
      else if (opn === 3 && c === 45) {
        opn = 0;
        const o = pos - 3;
        lastOpener = o;
        if (pending === -1) pending = o;
        // The part the opener starts in, and the cuts it straddles (a cut inside its four characters): pending there too.
        let at = k;
        while (at > 0 && ends[at - 1]! > o) {
          at -= 1;
          if (pendingAt[at] === -1) pendingAt[at] = o;
        }
        if (firstOpener[at] === -1) firstOpener[at] = o;
      } else opn = 0;
      if (c === 45) dashes += 1;
      else {
        if (c === 62 && dashes >= 2) {
          const q = pos - 2;
          lastCloser = q;
          // An opener whose four characters this closer overlaps is not ended by it; only the latest opener can overlap it.
          if (pending !== -1 && q >= pending + 4 && !fenceRun) pending = lastOpener > pending && lastOpener + 4 > q ? lastOpener : -1;
        }
        dashes = 0;
      }
    }
    ends[k] = pos;
    if (k < n - 1) pendingAt[k] = pending;
  }
  for (let k = 0; k < n - 1; k += 1) {
    const p = pendingAt[k]!;
    // Open: a closer that may end the pending opener comes after the cut (it ends after it, or it overlaps the opener and the cut
    // is inside the two).
    if (p !== -1 && (lastCloser >= p + 4 || (lastCloser >= p + 2 && lastCloser + 3 > ends[k]!))) {
      out[k] = true;
      out[k + 1] = true;
    }
  }
  for (let k = 0; k < n; k += 1) {
    const o = firstOpener[k]!;
    if (o !== -1 && lastCloser >= o + 2) out[k] = true;
  }
  return out;
}
