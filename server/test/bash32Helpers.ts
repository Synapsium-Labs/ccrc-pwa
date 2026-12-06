// The one scan for bash 4.x-only syntax, taking the script's TEXT (never a path) so a second script can reuse it.
//
// WHY: on macOS `install.sh` runs under /bin/bash 3.2.57, the only bash there is before Homebrew's exists, and that is
// the very run that installs Homebrew's bash. A construct bash 3.2 does not know (an associative array, a case-
// modification expansion, `mapfile`, ...) is a syntax error or a silent wrong answer there, on the first command a
// person types. So the bootstrap holds a bash 3.2 subset and this scan is its mechanism: a red suite, not a comment.
//
// The scan reads the code of each line only: a full-line comment, a trailing ` #` comment and the inside of a
// single-quoted string are blanked first, so prose that mentions `local -A` or `mapfile` is never flagged. Words that
// are commands (`mapfile`, `readarray`, `coproc`, `declare`, `local`, `typeset`) count only in command position, so a
// message string that happens to contain one is not a finding either. Command position is the line's start; after
// `;`, `&`, `|`, `(`, `{` or an opening backtick; after `then`, `do`, `else`, `elif`, `if`, `while` or `until`; and
// after a one-line case arm's head (`in a)`, `;; a|b)`, or `a)` at the line's start); each may be followed by `!` and
// `time [-p]`. What bash 3.2 DOES have is deliberately outside the list: `${#s}`, `${s%%"$m"*}`, `${s: -1}`,
// `${!name:-}`, `${BASH_REMATCH[1]}`, `printf -v`, `[[ =~ ]]`.
//
// What the scan does NOT handle, and what each does:
// - A single-quoted string that spans lines. Quote state is per line, so the string is blanked on its first line only.
//   Its middle lines are scanned as code: a listed construct there is a false finding (fails safe). On its closing
//   line the closing quote reads as an opening one, so the rest of that line is blanked and NOT scanned.
// - Double-quoted text. It is scanned as code (only `'` and `#` lose their meaning inside it), so a listed construct
//   inside a message, such as `echo "pipe both: |& cat"`, is a false finding (fails safe).
// - Heredocs. A heredoc body is scanned line by line as code: a listed construct there is a false finding (fails
//   safe), and an apostrophe in it opens a single quote that blanks the rest of its line, which is NOT scanned.
// - A case arm whose pattern holds a parenthesis or a backtick (`"$(f)")`) is not read as an arm head, so a construct
//   as that arm's first command on the same line is NOT found.

/** One bash 4.x-only construct: its name (what a finding prints), the regex over a line's code, and one
 *  representative line the mutation table plants to prove the scan still sees it. */
export interface Bash32Construct {
  readonly name: string;
  readonly re: RegExp;
  readonly sample: string;
}

/** One word of a case pattern: double- or single-quoted text, or a run of anything but white space, a paren, `;`,
 *  `|`, a quote or a backtick. So the `)` that closes `$(…)` or follows `${x}` inside one is never an arm's. */
const PAT_WORD = '(?:"[^"]*"|\'[^\']*\'|[^\\s()\';|"`])+';
/** A one-line case arm's head: `in`, `;;`, `;;&`, `;&` or the line's start, then `pat)`, `pat|pat)` or `(pat)`. */
const ARM = `(?:^|\\bin\\s|;;&?|;&)\\s*\\(?\\s*${PAT_WORD}(?:\\s*\\|\\s*${PAT_WORD})*\\s*\\)`;
/** The start of a command: line start, after `; & | ( {` or an opening backtick (`codeOf` blanks a closing one), after
 *  a keyword that introduces one, or after a case arm's head; then any `!` and `time [-p]` prefixes. */
const CMD = `(?:^|[;&|({\`]|\\b(?:then|do|else|elif|if|while|until)\\b|${ARM})\\s*(?:(?:!|time(?:\\s+-p)?)\\s+)*`;
/** A `${` parameter head: a name, a positional, or `@`/`*`, with an optional subscript. */
const PARAM = '\\$\\{(?:[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[@*])(?:\\[[^\\]]*\\])?';

const flagged = (cmd: string, flag: string): Bash32Construct => ({
  name: `${cmd} -${flag}`,
  re: new RegExp(`${CMD}${cmd}\\s+(?:-[a-zA-Z]*\\s+)*-[a-zA-Z]*${flag}[a-zA-Z]*(?=\\s|$)`),
  sample: `${cmd} -${flag} table`,
});

export const BASH32_FORBIDDEN: readonly Bash32Construct[] = [
  ...(['declare', 'local', 'typeset'] as const).map((c) => flagged(c, 'A')),
  ...(['declare', 'local', 'typeset'] as const).map((c) => flagged(c, 'n')),
  { name: '${x,,}', re: new RegExp(`${PARAM},,`), sample: 'y="${x,,}"' },
  { name: '${x,}', re: new RegExp(`${PARAM},(?!,)`), sample: 'y="${x,}"' },
  { name: '${x^^}', re: new RegExp(`${PARAM}\\^\\^`), sample: 'y="${x^^}"' },
  { name: '${x^}', re: new RegExp(`${PARAM}\\^(?!\\^)`), sample: 'y="${x^}"' },
  { name: 'mapfile', re: new RegExp(`${CMD}mapfile\\b`), sample: 'mapfile -t lines < file' },
  { name: 'readarray', re: new RegExp(`${CMD}readarray\\b`), sample: 'readarray -t lines < file' },
  { name: 'coproc', re: new RegExp(`${CMD}coproc\\b`), sample: 'coproc sleep 1' },
  { name: '|&', re: /\|&/, sample: 'ls |& cat' },
  { name: '&>>', re: /&>>/, sample: 'echo x &>> log' },
  { name: '[[ -v', re: /\[\[\s+(?:!\s+)?-v\s/, sample: '[[ -v name ]] && :' },
  {
    name: '${x@Q}',
    re: /\$\{[A-Za-z_!][A-Za-z0-9_]*(?:\[[^\]]*\])?@[QEPAaKkULu]\}/,
    sample: 'y="${x@Q}"',
  },
  { name: ';;&', re: /;;&/, sample: 'case $x in a) :;;& b) :;; esac' },
  { name: ';&', re: /;&(?!&)/, sample: 'case $x in a) :;& b) :;; esac' },
  { name: '{fd}>', re: /(?<!\$)\{[A-Za-z_][A-Za-z0-9_]*\}[<>]/, sample: 'exec {fd}>file' },
  { name: '$BASHPID', re: /\$\{?BASHPID\b/, sample: 'echo "$BASHPID"' },
];

/** A line's code: comments cut, single-quoted contents blanked, a closing backtick blanked (an opening one is kept, as
 *  a command start). Quote and backtick state are per line. */
function codeOf(line: string): string {
  let out = '';
  let sq = false;
  let dq = false;
  let bq = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (sq) {
      if (ch === "'") { sq = false; out += ch; } else out += ' ';
      continue;
    }
    if (ch === '\\') { out += ch + (line[i + 1] ?? ''); i++; continue; }
    if (ch === '`') { out += bq ? ' ' : ch; bq = !bq; continue; }
    if (dq) {
      if (ch === '"') dq = false;
      out += ch;
      continue;
    }
    if (ch === "'") { sq = true; out += ch; continue; }
    if (ch === '"') { dq = true; out += ch; continue; }
    if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]!))) break;
    out += ch;
  }
  return out;
}

/** Every bash 4.x-only construct in `text`, as `line <n>: <construct>` (1-based), in line order. */
export function bash32Violations(text: string): string[] {
  const found: string[] = [];
  text.split('\n').forEach((line, i) => {
    const code = codeOf(line);
    if (code.trim() === '') return;
    for (const c of BASH32_FORBIDDEN) {
      if (c.re.test(code)) found.push(`line ${i + 1}: ${c.name}`);
    }
  });
  return found;
}
