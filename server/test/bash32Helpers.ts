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
// message string that happens to contain one is not a finding either. What bash 3.2 DOES have is deliberately outside
// the list: `${#s}`, `${s%%"$m"*}`, `${s: -1}`, `${!name:-}`, `${BASH_REMATCH[1]}`, `printf -v`, `[[ =~ ]]`.

/** One bash 4.x-only construct: its name (what a finding prints), the regex over a line's code, and one
 *  representative line the mutation table plants to prove the scan still sees it. */
export interface Bash32Construct {
  readonly name: string;
  readonly re: RegExp;
  readonly sample: string;
}

/** The start of a command: line start, after `; & | ( {`, or after a keyword that introduces one. */
const CMD = '(?:^|[;&|({]|\\b(?:then|do|else|elif|if|while|until)\\b)\\s*';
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

/** A line's code: comments cut, single-quoted contents blanked. Quote state is per line. */
function codeOf(line: string): string {
  let out = '';
  let sq = false;
  let dq = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (sq) {
      if (ch === "'") { sq = false; out += ch; } else out += ' ';
      continue;
    }
    if (ch === '\\') { out += ch + (line[i + 1] ?? ''); i++; continue; }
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
