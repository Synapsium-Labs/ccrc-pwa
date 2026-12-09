// Which parts of a text in parts begin INSIDE an HTML comment an earlier part opened (ticket x2-fu-plain-view-print-comments). Ring L1:
// pure, no DOM, no I/O, no React, no imports.
//
// Why Print asks. The plain view above 2 MiB cuts a Markdown text with the line cutter (`splitMarkdownParts`) when the reader's own
// block cut is not held, and that cutter knows fences but not comments: a part can begin in the middle of a comment whose `<!--` is in
// part k-1 and whose `-->` is in part k or later. Rendered alone, that part shows the commented text as prose, though the whole text's
// render hides it. Print therefore never renders such a part; the plan prints it as its plain source (a comment is text there, by
// definition).
//
// The answer is deliberately CONSERVATIVE: a false "open" only prints one part plain, a false "closed" leaks hidden text onto paper.
// One pass over the concatenated texts (nothing between the parts), a character state machine, linear in the text, no regular
// expression. Its state carries across parts, so a line, a `<!--` or a `-->` that straddles a cut is read as one.
//   - Outside a comment, a top-level fenced code block (a line at most 3 spaces in, three or more backticks or tildes) hides `<!--`
//     from the scan until a line of the same character, at least as long, at most 3 spaces in, with only blanks after it. A fence
//     inside a list or a quote is not recognised, so a `<!--` there counts as an opener. A backtick line whose info string holds a
//     backtick is no fence (CommonMark), so a line that begins with inline code such as ```a``` is prose, read whole.
//   - Outside a fence and a comment, `<!--` anywhere on a line opens a comment (an inline one too).
//   - Inside a comment the first `-->` closes it, on the same line or a later one; a fence line there is comment text. The rest of
//     that line is read for another `<!--`.

/** Entry k is true when the texts of parts 0..k-1, read in order as one text, leave an HTML comment open where part k begins. Part 0
 *  is always false. */
export function partsInComment(parts: readonly string[]): boolean[] {
  const out: boolean[] = [];
  // Where we are: 0 = prose, 1 = inside a comment, 2 = inside a fenced code block.
  let mode = 0;
  let fenceCh = 0;
  let fenceLen = 0;
  // The current line. `ph`: 0 = counting leading spaces, 1 = in a run of fence characters, 2 = blanks after a run (a closing fence
  // may carry them), 3 = this line cannot be a fence line any more.
  let ph = 0;
  let sp = 0;
  let runCh = 0;
  let runLen = 0;
  let openCand = false; // a prose line that opens a fence: its info string is held, not yet scanned for `<!--`
  let held: number[] = []; // that info string so far, read again as prose if a backtick shows the line is no fence
  let opn = 0; // progress through `<!--` (prose)
  let dashes = 0; // consecutive `-` (inside a comment)

  const feed = (c: number): void => {
    if (c === 10) {
      if (mode === 0) {
        if (openCand || (ph === 1 && runLen >= 3)) {
          mode = 2;
          fenceCh = runCh;
          fenceLen = runLen;
        }
      } else if (mode === 2) {
        if ((ph === 1 || ph === 2) && runCh === fenceCh && runLen >= fenceLen) mode = 0;
      }
      ph = 0;
      sp = 0;
      runLen = 0;
      openCand = false;
      held = [];
      opn = 0;
      dashes = 0;
      return;
    }
    if (mode === 1) {
      ph = 3;
      if (c === 45) dashes++;
      else if (c === 62 && dashes >= 2) {
        mode = 0;
        opn = 0;
        dashes = 0;
      } else dashes = 0;
      return;
    }
    if (mode === 2) {
      if (ph === 0) {
        if (c === 32) {
          sp++;
          if (sp > 3) ph = 3;
        } else if (c === fenceCh) {
          ph = 1;
          runCh = c;
          runLen = 1;
        } else ph = 3;
      } else if (ph === 1) {
        if (c === runCh) runLen++;
        else if (c === 32 || c === 9 || c === 13) ph = 2;
        else ph = 3;
      } else if (ph === 2) {
        if (c !== 32 && c !== 9 && c !== 13) ph = 3;
      }
      return;
    }
    // Prose.
    if (openCand) {
      if (runCh === 96 && c === 96) {
        // No fence after all: the line is prose, and what was held is read as prose now, then this backtick.
        openCand = false;
        const again = held;
        held = [];
        for (const h of again) feed(h);
        feed(c);
        return;
      }
      held.push(c);
      return;
    }
    if (ph === 0) {
      if (c === 32) {
        sp++;
        if (sp > 3) ph = 3;
        return;
      }
      if (c === 96 || c === 126) {
        ph = 1;
        runCh = c;
        runLen = 1;
        return;
      }
      ph = 3;
    } else if (ph === 1) {
      if (c === runCh) {
        runLen++;
        return;
      }
      ph = 3;
      if (runLen >= 3) {
        openCand = true;
        held = [c];
        return;
      }
    }
    // Feed `<!--`.
    if (c === 60) opn = 1;
    else if (opn === 1 && c === 33) opn = 2;
    else if (opn === 2 && c === 45) opn = 3;
    else if (opn === 3 && c === 45) {
      mode = 1;
      dashes = 0;
      opn = 0;
    } else opn = 0;
  };

  for (let k = 0; k < parts.length; k++) {
    out.push(k > 0 && mode === 1);
    const s = parts[k] ?? '';
    for (let i = 0; i < s.length; i++) feed(s.charCodeAt(i));
  }
  return out;
}
