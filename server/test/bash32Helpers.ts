// The one reader of bash source for the scans that judge it, and the one scan for bash 4.x-only syntax. Both take the
// script's TEXT (never a path), so any script can be held by them.
//
// WHY the 3.2 scan: on macOS `install.sh` and `ccd/lib/private-node.sh` run under /bin/bash 3.2.57, the only bash there
// is before Homebrew's exists, and that is the very run that installs Homebrew's bash. A construct bash 3.2 does not know
// (an associative array, a case-modification expansion, `mapfile`, ...) is a syntax error or a silent wrong answer
// there, on the first command a person types. So those files hold a bash 3.2 subset and this scan is its mechanism: a red
// suite, not a comment. The second reader is the Node call-site census (`node-callsites.test.ts`), which asks the same
// reader which words stand in command position.
//
// THE READER (`bashViews`) walks the whole text once, carrying its state across lines, and answers two views of it, each
// the same length as the text with every newline in place, so a column in a view is a column in the source:
// - `code`: what bash parses as code or expands. Comments are blanked; the inside of a single-quoted string, a `$'…'`
//   string and a quoted heredoc's body are blanked; double-quoted text, `${…}` and an unquoted heredoc's body are KEPT,
//   because an expansion there is still syntax bash 3.2 must know. A closing backtick is blanked (an opening one is kept,
//   as a command start). The 3.2 scan's expression constructs (`${x,,}`, `|&`, `[[ -v`, …) are matched here, a line at a
//   time.
// - `cmd`: only what can hold a command. On top of `code`'s blanking, the quote characters, double-quoted literal text,
//   `${…}`, `$((…))` and an unquoted heredoc's literal text are blanked too; a command substitution (`$(…)`, or backticks)
//   inside any of them is kept, and its closing `)` is blanked, so what follows it reads as arguments, never as a new
//   command. `commandHeads` reads this view.
//
// THE HEADS (`commandHeads`) split the `cmd` view into simple commands at `;`, `&`, `|`, `(`, `)`, `{`, `}`, a backtick
// and a newline that is not escaped, and name each command's first word after its prefixes: assignments (`IFS=… cmd`,
// `x=1 cmd`), the keywords that start a command (`if`, `then`, `do`, `else`, `elif`, `while`, `until`, `!`, `time [-p]`)
// and the wrappers that run their argument as the command (`command`, `builtin`, `eval`, `exec`, `env`, `nice`, `nohup`,
// `setsid`, `stdbuf`, `ionice`, `timeout`, `sudo`, `xargs`), each with its own options. A case arm's pattern ends at its
// `)`, so the arm's first command is a head.
//
// What the reader does NOT handle, and what each does:
// - A `case` arm inside `$(…)`. The arm's `)` closes the substitution early, so the rest of it reads as the outer
//   command's arguments: a head there is NOT found.
// - Unbalanced parentheses inside a `$(…)` in an unquoted heredoc's body, or a substitution there that spans lines: the
//   body is read a line at a time, so such a head is NOT found.
// - A command assembled at run time (`"$cmd" …`, `eval "$s"`, `bash -c '…'`): its words are quoted text, so they are not
//   read. The census's literal rules (`/usr/bin/env node` anywhere outside a comment) are its backstop for the one
//   string shape that matters there.
// - A heredoc whose `<<` sits inside a multi-line string: its body is read as the string's continuation.

/** Both views of a bash text: see the header. Each has the text's length, with every newline where the text has it. */
export interface BashViews {
  readonly code: string;
  readonly cmd: string;
}

type FrameKind = 'code' | 'cs' | 'bq' | 'dq' | 'sq' | 'ansi' | 'arith' | 'param';
interface Frame { kind: FrameKind; depth: number }

const WORD_BREAK = new Set([' ', '\t', '\n', ';', '&', '|', '(', ')', '{', '}', '<', '>']);
const HEREDOC = /^<<(-?)[ \t]*(\\?)(['"]?)([A-Za-z_][A-Za-z0-9_]*)\3/;
/** A one-line `$(…)` with at most one level of nested parentheses, or a backtick pair: what an unquoted heredoc's body
 *  keeps in the `cmd` view. */
const BODY_SUBST = /\$\((?:[^()]|\([^()]*\))*\)|`[^`]*`/g;

/** The two views of `text` (header: THE READER). One pass, state carried across lines. */
export function bashViews(text: string): BashViews {
  const code = text.split('');
  const cmd = text.split('');
  const blank = (view: string[], from: number, to: number): void => {
    for (let k = from; k < to && k < view.length; k++) if (view[k] !== '\n') view[k] = ' ';
  };
  const stack: Frame[] = [{ kind: 'code', depth: 0 }];
  const pending: { delim: string; quoted: boolean; strip: boolean }[] = [];
  const n = text.length;
  let i = 0;

  const readBodies = (nl: number): number => {
    // The bodies start on the line after `nl`; answer the index of the newline that ends the last terminator line.
    let j = nl + 1;
    for (const h of pending) {
      while (j < n) {
        let end = text.indexOf('\n', j);
        if (end < 0) end = n;
        const line = text.slice(j, end);
        const bare = h.strip ? line.replace(/^\t+/, '') : line;
        if (bare === h.delim) {
          blank(code, j, end);
          blank(cmd, j, end);
          j = end + 1;
          break;
        }
        if (h.quoted) {
          blank(code, j, end);
          blank(cmd, j, end);
        } else {
          blank(cmd, j, end);
          for (const m of line.matchAll(BODY_SUBST)) {
            const at = j + m.index;
            for (let k = 0; k < m[0].length; k++) cmd[at + k] = text[at + k]!;
            cmd[at + m[0].length - 1] = ' ';
          }
        }
        j = end + 1;
      }
    }
    pending.length = 0;
    return j - 1;
  };

  const codeLike = (k: FrameKind): boolean => k === 'code' || k === 'cs' || k === 'bq';

  while (i < n) {
    const top = stack[stack.length - 1]!;
    const ch = text[i]!;
    const next = text[i + 1] ?? '';

    if (ch === '\n' && pending.length > 0 && codeLike(top.kind)) {
      i = readBodies(i) + 1;
      continue;
    }

    if (top.kind === 'sq' || top.kind === 'ansi') {
      if (top.kind === 'ansi' && ch === '\\') {
        blank(code, i, i + 2);
        blank(cmd, i, i + 2);
        i += 2;
        continue;
      }
      if (ch === "'") {
        stack.pop();
        cmd[i] = ' ';
        i++;
        continue;
      }
      blank(code, i, i + 1);
      blank(cmd, i, i + 1);
      i++;
      continue;
    }

    if (top.kind === 'arith') {
      blank(cmd, i, i + 1);
      if (ch === '(') top.depth++;
      else if (ch === ')') {
        if (top.depth > 0) top.depth--;
        else {
          blank(cmd, i, i + 2);
          stack.pop();
          i += 2;
          continue;
        }
      }
      i++;
      continue;
    }

    // Openers every non-literal frame shares: a command substitution, arithmetic, a parameter, a backtick.
    if (ch === '\\') {
      if (top.kind === 'dq' || top.kind === 'param') blank(cmd, i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '$' && next === '(' && text[i + 2] === '(') {
      stack.push({ kind: 'arith', depth: 0 });
      blank(cmd, i, i + 3);
      i += 3;
      continue;
    }
    if (ch === '$' && next === '(') {
      stack.push({ kind: 'cs', depth: 0 });
      i += 2;
      continue;
    }
    if (ch === '$' && next === '{') {
      stack.push({ kind: 'param', depth: 0 });
      blank(cmd, i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '`') {
      code[i] = top.kind === 'bq' ? ' ' : '`';
      if (top.kind === 'bq') {
        cmd[i] = ' ';
        stack.pop();
      } else stack.push({ kind: 'bq', depth: 0 });
      i++;
      continue;
    }

    if (top.kind === 'dq') {
      if (ch === '"') {
        stack.pop();
        cmd[i] = ' ';
      } else blank(cmd, i, i + 1);
      i++;
      continue;
    }

    if (top.kind === 'param') {
      // Only `${` nests (handled above): bash reads a bare `{` in the word as text, so `${x:-{a}}` is `{a` then `}`, and
      // `"${5:-{\}}"` is the default `{}` (measured; counting `{` here left every line after such a default misread).
      blank(cmd, i, i + 1);
      if (ch === '"') stack.push({ kind: 'dq', depth: 0 });
      else if (ch === "'") stack.push({ kind: 'sq', depth: 0 });
      else if (ch === '}') stack.pop();
      i++;
      continue;
    }

    // A code-like frame: the top level, a `$(…)` or a backtick substitution.
    const prev = i === 0 ? '\n' : text[i - 1]!;
    if (ch === '#' && WORD_BREAK.has(prev)) {
      let end = text.indexOf('\n', i);
      if (end < 0) end = n;
      blank(code, i, end);
      blank(cmd, i, end);
      i = end;
      continue;
    }
    if (ch === '$' && next === "'") {
      stack.push({ kind: 'ansi', depth: 0 });
      blank(cmd, i, i + 2);
      i += 2;
      continue;
    }
    if (ch === "'") {
      stack.push({ kind: 'sq', depth: 0 });
      cmd[i] = ' ';
      i++;
      continue;
    }
    if (ch === '"') {
      stack.push({ kind: 'dq', depth: 0 });
      cmd[i] = ' ';
      i++;
      continue;
    }
    if (ch === '<' && next === '<' && text[i + 2] !== '<') {
      const m = HEREDOC.exec(text.slice(i, i + 200));
      if (m) pending.push({ delim: m[4]!, quoted: m[2] === '\\' || m[3] !== '', strip: m[1] === '-' });
      i += 2;
      continue;
    }
    if (top.kind === 'cs') {
      if (ch === '(') top.depth++;
      else if (ch === ')') {
        if (top.depth > 0) top.depth--;
        else {
          cmd[i] = ' ';
          stack.pop();
        }
      }
    }
    i++;
  }
  return { code: code.join(''), cmd: cmd.join('') };
}

/** One simple command's head, as `commandHeads` found it: its 1-based line, the source offset of the head word, the word
 *  itself, the words after it up to the command's end, and the offset where the command began (before any prefix). */
export interface CommandHead {
  readonly line: number;
  readonly at: number;
  readonly start: number;
  readonly head: string;
  readonly args: readonly string[];
}

const SEPARATORS = new Set([';', '&', '|', '(', ')', '{', '}', '`', '\n']);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])?\+?=/;
const KEYWORDS = new Set(['if', 'then', 'do', 'else', 'elif', 'while', 'until', '!']);
/** Each wrapper that runs its argument as the command, and its options that take a value (so the value is skipped too). */
const WRAPPERS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['command', new Set<string>()],
  ['builtin', new Set<string>()],
  ['eval', new Set<string>()],
  ['exec', new Set(['-a'])],
  ['env', new Set(['-u', '-C', '-S'])],
  ['/usr/bin/env', new Set(['-u', '-C', '-S'])],
  ['nice', new Set(['-n'])],
  ['nohup', new Set<string>()],
  ['setsid', new Set<string>()],
  ['stdbuf', new Set(['-i', '-o', '-e'])],
  ['ionice', new Set(['-c', '-n', '-p'])],
  ['timeout', new Set(['-s', '-k', '--signal', '--kill-after'])],
  ['sudo', new Set(['-u', '-g', '-C', '-h', '-p', '-U'])],
  ['xargs', new Set(['-n', '-I', '-P', '-d', '-L', '-s', '-E', '-a'])],
  ['time', new Set<string>()],
]);
/** A `command` used as a probe (`-v`, `-V`) is the head itself, never a wrapper. */
const PROBE_FLAGS = new Set(['-v', '-V']);

interface Word { text: string; at: number }

/** Every simple command's head in `cmdView` (a `bashViews(...).cmd`), in source order: header, THE HEADS. */
export function commandHeads(cmdView: string): CommandHead[] {
  const out: CommandHead[] = [];
  const lineStarts: number[] = [0];
  for (let k = 0; k < cmdView.length; k++) if (cmdView[k] === '\n') lineStarts.push(k + 1);
  const lineOf = (at: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid]! <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };

  let words: Word[] = [];
  let start = -1;
  // A `(` this reader opened (a subshell, `((`, `<(`) and not yet closed. A `)` with none open ends a case arm's
  // pattern, so the words before it, and every `|`-split alternative of the same pattern, are a pattern, not commands.
  let depth = 0;
  let sincePipe: number[] = [];
  const flush = (): void => {
    if (words.length > 0) {
      const found = headOf(words);
      if (found !== null) {
        out.push({ line: lineOf(found.word.at), at: found.word.at, start, head: found.word.text,
          args: words.slice(found.index + 1).map((w) => w.text) });
      }
    }
    words = [];
    start = -1;
  };

  let k = 0;
  while (k < cmdView.length) {
    const ch = cmdView[k]!;
    if (ch === '\\' && cmdView[k + 1] === '\n') { k += 2; continue; }
    if (ch === ')' && depth === 0) {
      // A case pattern: drop it, and the alternatives a `|` split off before it.
      words = [];
      start = -1;
      for (const at of sincePipe.reverse()) out.splice(at, 1);
      sincePipe = [];
      k++;
      continue;
    }
    // An array literal (`a=(x y)`, `local -a a=(…)`, `a+=(…)`): its words are data, not commands, so the reader skips to
    // its `)` and the assignment stays a word of the command it is in. Its limit: a `$(…)` inside the literal is skipped
    // with it, so a command substitution there is not read.
    if (ch === '(' && cmdView[k - 1] === '=' && words.length > 0 && ASSIGNMENT.test(words[words.length - 1]!.text)
      && words[words.length - 1]!.at + words[words.length - 1]!.text.length === k) {
      let d = 1;
      let j = k + 1;
      for (; j < cmdView.length && d > 0; j++) {
        if (cmdView[j] === '(' && cmdView[j - 1] !== '$') d++;
        else if (cmdView[j] === ')') d--;
      }
      k = j;
      continue;
    }
    if (SEPARATORS.has(ch)) {
      const before = out.length;
      flush();
      if (ch === '|' && cmdView[k + 1] !== '|' && cmdView[k - 1] !== '|') {
        if (out.length > before) sincePipe.push(before);
      } else sincePipe = [];
      if (ch === '(' && cmdView[k - 1] !== '$') depth++;
      else if (ch === ')') depth--;
      k++;
      continue;
    }
    if (ch === ' ' || ch === '\t') { k++; continue; }
    const from = k;
    while (k < cmdView.length && !SEPARATORS.has(cmdView[k]!) && cmdView[k] !== ' ' && cmdView[k] !== '\t'
      && !(cmdView[k] === '\\' && cmdView[k + 1] === '\n')) k++;
    if (start < 0) start = from;
    words.push({ text: cmdView.slice(from, k), at: from });
  }
  flush();
  return out;
}

/** The head of one command's words, after its prefixes; null when it has none (only assignments, or a bare keyword). */
function headOf(words: readonly Word[]): { word: Word; index: number } | null {
  let i = 0;
  while (i < words.length) {
    const w = words[i]!.text;
    if (ASSIGNMENT.test(w) || KEYWORDS.has(w)) { i++; continue; }
    const opts = WRAPPERS.get(w);
    if (opts === undefined) break;
    if (w === 'command' && PROBE_FLAGS.has(words[i + 1]?.text ?? '')) break;
    i++;
    if (w === 'time' && words[i]?.text === '-p') { i++; continue; }
    // A wrapper's options (and the values of those that take one), then for env its assignments, then for timeout its
    // duration; what remains is the command it runs.
    while (i < words.length && words[i]!.text.startsWith('-') && words[i]!.text !== '-') {
      const o = words[i]!.text;
      i++;
      if (opts.has(o)) i++;
      if (o === '--') break;
    }
    if (w === 'timeout' && i < words.length) i++;
  }
  return i < words.length ? { word: words[i]!, index: i } : null;
}

/** One bash 4.x-only construct: its name (what a finding prints), how it is found — a regex over a line of the `code`
 *  view, or a test of a command's head and words — and one representative line the mutation table plants to prove the
 *  scan still sees it. */
export interface Bash32Construct {
  readonly name: string;
  readonly re?: RegExp;
  readonly head?: (head: string, args: readonly string[]) => boolean;
  readonly sample: string;
}

/** A `${` parameter head: a name, a positional, or `@`/`*`, with an optional subscript. */
const PARAM = '\\$\\{(?:[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[@*])(?:\\[[^\\]]*\\])?';

const flagged = (cmd: string, flag: string): Bash32Construct => ({
  name: `${cmd} -${flag}`,
  head: (h, args) => {
    if (h !== cmd) return false;
    for (const a of args) {
      if (!a.startsWith('-')) return false;
      if (/^-[a-zA-Z]+$/.test(a) && a.includes(flag)) return true;
    }
    return false;
  },
  sample: `${cmd} -${flag} table`,
});
const word = (cmd: string, sample: string): Bash32Construct => ({ name: cmd, head: (h) => h === cmd, sample });

export const BASH32_FORBIDDEN: readonly Bash32Construct[] = [
  ...(['declare', 'local', 'typeset'] as const).map((c) => flagged(c, 'A')),
  ...(['declare', 'local', 'typeset'] as const).map((c) => flagged(c, 'n')),
  { name: '${x,,}', re: new RegExp(`${PARAM},,`), sample: 'y="${x,,}"' },
  { name: '${x,}', re: new RegExp(`${PARAM},(?!,)`), sample: 'y="${x,}"' },
  { name: '${x^^}', re: new RegExp(`${PARAM}\\^\\^`), sample: 'y="${x^^}"' },
  { name: '${x^}', re: new RegExp(`${PARAM}\\^(?!\\^)`), sample: 'y="${x^}"' },
  word('mapfile', 'mapfile -t lines < file'),
  word('readarray', 'readarray -t lines < file'),
  word('coproc', 'coproc sleep 1'),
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

/** Every bash 4.x-only construct in `text`, as `line <n>: <construct>` (1-based), in line order, each line's findings
 *  in `BASH32_FORBIDDEN`'s order. What bash 3.2 DOES have is deliberately outside the list: `${#s}`, `${s%%"$m"*}`,
 *  `${s: -1}`, `${!name:-}`, `${BASH_REMATCH[1]}`, `printf -v`, `[[ =~ ]]`. */
export function bash32Violations(text: string): string[] {
  const views = bashViews(text);
  const codeLines = views.code.split('\n');
  const byLine = new Map<number, Set<string>>();
  const note = (line: number, name: string): void => {
    const s = byLine.get(line) ?? new Set<string>();
    s.add(name);
    byLine.set(line, s);
  };
  codeLines.forEach((line, i) => {
    if (line.trim() === '') return;
    for (const c of BASH32_FORBIDDEN) if (c.re?.test(line)) note(i + 1, c.name);
  });
  for (const h of commandHeads(views.cmd)) {
    for (const c of BASH32_FORBIDDEN) if (c.head?.(h.head, h.args)) note(h.line, c.name);
  }
  const found: string[] = [];
  for (const line of [...byLine.keys()].sort((a, b) => a - b)) {
    const names = byLine.get(line)!;
    for (const c of BASH32_FORBIDDEN) if (names.has(c.name)) found.push(`line ${line}: ${c.name}`);
  }
  return found;
}
