// Effortless install wave 5: THE NODE CALL-SITE CENSUS. Every Node, `npm` or `npx` call that the install, the update or
// ccd runs, and every Node presence probe, must find the box's private Node when the tree runs one, with no Node on
// PATH at all (plan 2026-12-05-effortless-install-w05-private-node.md, Interfaces "How a call site names Node"). So a
// call site names Node in one of these forms only:
// - in bash, `"$CCRC_NODE"` or `"${CCRC_NODE:-node}"` (a quoted word, so never a bare `node` head);
// - `PATH="${CCRC_NODE_PATH_PREFIX}$PATH" npm …` (and `npx`), so npm's env-node shebang finds the private Node;
// - a probe `command -v "${CCRC_NODE:-node}"` or `command -v "$CCRC_NODE"`;
// - in units, the shim's absolute path, `%h/.local/libexec/ccrc/ccrc-node`, and in the plist and the kit file the shim
//   rendered as an absolute path;
// - in an `.mjs` file, `process.execPath` for a Node child.
// What the census refuses: a bare `node`, `npm` or `npx` command head (after any prefix: an assignment, `exec`,
// `command`, `env`, `timeout`, `xargs`, …), the same word run by a wrapper of this tree (`_plat_timeout`,
// `_plat_timeout_strict`, `_hook_timeout`, `_tp_leg`, `flock`, and a `ccrc test` run after its `--`), a bare presence probe (`command -v node`, `type node`, `which node`,
// `hash node`), the literal `/usr/bin/env node` anywhere outside a comment (so a command assembled in a string, the
// plist's template among them, is held too), a unit's `Exec…=node`, `"command": "node"` in a JSON file, a spawn of
// `'node'` in a JavaScript file and a `"node"` list element in Python. Shebang lines are exempt, and so is the shim
// itself (`ccd/ccrc-node`), whose `env node` is the definition of "the system Node".
// The bash reader is `bash32Helpers.ts`'s `bashViews` and `commandHeads`: its header says what it cannot see.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bashViews, commandHeads } from './bash32Helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');

/** The shim is the definition of "the system Node": its `env node` is the one allowed. */
const EXEMPT = new Set(['ccd/ccrc-node']);
const NODE_WORDS = new Set(['node', 'npm', 'npx']);
/** The one accepted prefix for an `npm` or `npx` head: the private Node's bin directory, for that child only. */
const NPM_PREFIX = 'PATH="${CCRC_NODE_PATH_PREFIX}$PATH" ';
const ENV_NODE = /\/usr\/bin\/env\s+(?:-\S+\s+)*node\b/;
const ARGV_NODE = /[[(,]\s*['"](?:node|npm|npx)['"]\s*[,)\]]/;
/** `flock`'s options that take a value, so the lock file is the first word after them. */
const FLOCK_VALUED = new Set(['-E', '-w', '--conflict-exit-code', '--timeout']);
/**
 * Commands of this tree that run one of their arguments as a command, and where that command word sits: the bash
 * reader sees the wrapper as the head, so the census reads the wrapped word itself. A `ccrc test` run (`ccrc test`, or
 * `bash …/ccrc-test`) runs the words after its `--`.
 */
function wrappedCommand(head: string, args: readonly string[]): string | undefined {
  switch (head) {
    case '_plat_timeout': case '_plat_timeout_strict': case '_hook_timeout': case '_tp_leg':
      return args[1];
    case 'flock': {
      let i = 0;
      while (i < args.length && args[i]!.startsWith('-')) i += FLOCK_VALUED.has(args[i]!) ? 2 : 1;
      return args[i + 1];
    }
    default: {
      const test = (head === 'ccrc' && args[0] === 'test') || /ccrc-test['"]?$/.test(head)
        || (head === 'bash' && /ccrc-test['"]?$/.test(args[0] ?? ''));
      const dd = args.indexOf('--');
      return test && dd >= 0 ? args[dd + 1] : undefined;
    }
  }
}

/**
 * The source words of one command from its head to the end of its line, quotes kept, for `wrappedCommand`: the bash
 * reader's command view blanks every quoted word, so its `args` lose the positions a wrapper's arguments are read by.
 * It stops at an unquoted `;`, `|`, `&`, `)`, `<` or `>` at depth 0; a `$(…)` and a quoted span stay inside one word.
 */
function sourceWords(text: string, at: number): string[] {
  let end = text.indexOf('\n', at);
  while (end > 0 && text[end - 1] === '\\') end = text.indexOf('\n', end + 1);   // a continued line goes on
  const s = text.slice(at, end < 0 ? text.length : end).replace(/\\\n/g, '  ');
  const words: string[] = [];
  let w = '';
  let q: '' | "'" | '"' = '';
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q !== '') {
      w += c;
      if (c === '\\' && q === '"') { w += s[++i] ?? ''; continue; }
      if (c === q) q = '';
      continue;
    }
    if (c === "'" || c === '"') { q = c; w += c; continue; }
    if (c === '$' && s[i + 1] === '(') { depth++; w += '$('; i++; continue; }
    if (depth > 0) { if (c === ')') depth--; w += c; continue; }
    if (/[;|&)<>]/.test(c)) break;
    if (c === ' ' || c === '\t') { if (w !== '') words.push(w); w = ''; continue; }
    w += c;
  }
  if (w !== '') words.push(w);
  return words;
}

type Kind = 'bash' | 'unit' | 'json' | 'js' | 'py';

/** What a file is, by name and shebang: the scans below each read one kind. */
function kindOf(rel: string, text: string): Kind | null {
  const first = text.slice(0, text.indexOf('\n') >>> 0);
  if (/\.(?:mjs|cjs|js)$/.test(rel)) return 'js';
  if (/\.py$/.test(rel) || /^#!.*\bpython/.test(first)) return 'py';
  if (/\.json$/.test(rel)) return 'json';
  if (/^deploy\//.test(rel)) return 'unit';
  if (/\.sh$/.test(rel) || /^#!.*\b(?:ba)?sh\b/.test(first)) return 'bash';
  return null;
}

const show = (line: string): string => line.trim().slice(0, 160);

/** Every census finding in one file's text, as `<rel>:<line>: <what>: <source line>`. */
function nodeCallsites(rel: string, text: string): string[] {
  if (EXEMPT.has(rel)) return [];
  const kind = kindOf(rel, text);
  if (kind === null) return [];
  const lines = text.split('\n');
  const found: string[] = [];
  const at = (line: number, what: string): void => {
    found.push(`${rel}:${line}: ${what}: ${show(lines[line - 1] ?? '')}`);
  };
  const isComment = (line: string): boolean =>
    kind === 'js' ? /^\s*(?:\/\/|\*|\/\*)/.test(line) : kind === 'unit' ? /^\s*[#;]/.test(line) : /^\s*#/.test(line);

  // The literal, anywhere but a comment line or the shebang: a command assembled in a string runs it too.
  // And a quoted `'node'` as an argv list's element, in any file: Python embedded in a bash script spawns it too.
  const envNodeLines = new Set<number>();
  lines.forEach((line, i) => {
    if (i === 0 && line.startsWith('#!')) return;
    if (isComment(line)) return;
    if (ENV_NODE.test(line)) {
      envNodeLines.add(i + 1);
      at(i + 1, 'env node');
    }
    if (kind !== 'js' && ARGV_NODE.test(line)) at(i + 1, 'argv runs node');
  });

  if (kind === 'bash') {
    const views = bashViews(text);
    for (const h of commandHeads(views.cmd)) {
      if (h.line === 1 && lines[0]!.startsWith('#!')) continue;
      if (h.head === 'node' && envNodeLines.has(h.line)) continue;   // named once, as `env node`
      const head = h.head;
      if (NODE_WORDS.has(head) || /\/(?:node|npm|npx)$/.test(head)) {
        const word = head.slice(head.lastIndexOf('/') + 1);
        if (word !== 'node' && text.slice(h.start, h.at).endsWith(NPM_PREFIX)) continue;
        at(h.line, `${word} call`);
        continue;
      }
      const wrapped = wrappedCommand(head, sourceWords(text, h.at).slice(1));
      if (wrapped !== undefined && (NODE_WORDS.has(wrapped) || /\/(?:node|npm|npx)$/.test(wrapped))) {
        const word = wrapped.slice(wrapped.lastIndexOf('/') + 1);
        if (word !== 'node' && text.slice(h.start, h.at).endsWith(NPM_PREFIX)) continue;
        at(h.line, `${word} call (run by ${head})`);
        continue;
      }
      // A tool list a loop probes one by one (`for t in curl node jq; do command -v "$t"`): the bare word is the probe.
      if (head === 'for' && h.args[1] === 'in' && h.args.slice(2).some((a) => NODE_WORDS.has(a))) {
        at(h.line, 'node in a for list');
        continue;
      }
      if (head === 'command' && (h.args[0] === '-v' || h.args[0] === '-V') && h.args[1] === 'node') at(h.line, 'probe');
      else if ((head === 'type' || head === 'which' || head === 'hash')
        && h.args.filter((a) => !a.startsWith('-')).includes('node')) at(h.line, 'probe');
    }
  } else if (kind === 'unit') {
    lines.forEach((line, i) => {
      const m = /^\s*Exec[A-Za-z]*=[-@:+!]*\s*(\S+)/.exec(line);
      if (m && /(?:^|\/)(?:node|npm|npx)$/.test(m[1]!)) at(i + 1, 'unit runs node');
    });
  } else if (kind === 'json') {
    lines.forEach((line, i) => {
      if (/"command"\s*:\s*"(?:[^"]*\/)?(?:node|npm|npx)"/.test(line)) at(i + 1, 'command: node');
    });
  } else if (kind === 'js') {
    lines.forEach((line, i) => {
      if (isComment(line)) return;
      if (/\b(?:spawn|spawnSync|execFile|execFileSync|fork)\(\s*['"`](?:node|npm|npx)['"`]/.test(line)
        || /\bexec(?:Sync)?\(\s*['"`](?:node|npm|npx)\b/.test(line)) at(i + 1, 'spawn of node');
    });
  }
  return found;
}

/** The files the census reads: every tracked file under ccd/, deploy's units and their drop-ins. */
function censusFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--', 'ccd', ':(glob)deploy/*.service', 'deploy/systemd'],
    { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.split('\0').filter((f) => f !== '');
}

describe('the census reads each shape (fixtures)', () => {
  const bash = (body: string): string[] => nodeCallsites('ccd/x', `#!/usr/bin/env bash\n${body}\n`);

  it('names every bare node, npm and npx head, after any prefix', () => {
    const cases: [string, string][] = [
      ['node -e 1', 'node call'],
      ['npm ci --omit=dev', 'npm call'],
      ['npx tsc', 'npx call'],
      ['( cd "$d" && npm ci )', 'npm call'],
      ['out="$(node "$gen" x)" || rc=$?', 'node call'],
      ['out=$(node x)', 'node call'],
      ['x=`node x`', 'node call'],
      ['echo "`node x`"', 'node call'],
      ['done < <(node --regions x)', 'node call'],
      ['printf x | node "$h"', 'node call'],
      ['exec node --no-warnings x', 'node call'],
      ['FOO=1 BAR="a b" node x', 'node call'],
      ['command node x', 'node call'],
      ['timeout -k 5 30 node x', 'node call'],
      ['env -u X Y=1 node x', 'node call'],
      ['if ! node x; then :; fi', 'node call'],
      ['case $a in b) node x ;; esac', 'node call'],
      ['/usr/local/bin/node x', 'node call'],
      ['PATH="/x:$PATH" npm ci', 'npm call'],
      ['command -v node >/dev/null', 'probe'],
      ['type -P node', 'probe'],
      ['which node', 'probe'],
      ['hash node 2>/dev/null', 'probe'],
      ['cmd="exec /usr/bin/env node \'$entry\'"', 'env node'],
      ['m="${5:-{\\}}"; node x', 'node call'],
      ['for t in curl tar node jq; do command -v "$t" || exit 1; done', 'node in a for list'],
      ['a=(x y); node z', 'node call'],
      ['( node z )', 'node call'],
    ];
    for (const [line, what] of cases) {
      expect(bash(line), line).toEqual([`ccd/x:2: ${what}: ${line}`]);
    }
  });

  it('names node, npm and npx run by a wrapper of this tree, and accepts the same forms there', () => {
    const cases: [string, string][] = [
      ['_plat_timeout "$S" node "$op" x', 'node call (run by _plat_timeout)'],
      ['out="$(_plat_timeout_strict 5 node x)"', 'node call (run by _plat_timeout_strict)'],
      ['_hook_timeout "$T" node "$HELPER" a', 'node call (run by _hook_timeout)'],
      ['flock -n -E 75 "$l" node "$op" lane-state', 'node call (run by flock)'],
      ['flock -w 3 "$l" npm ci', 'npm call (run by flock)'],
      ['flock -n -E 75 "$l" \\\n  node "$op" x', 'node call (run by flock)'],
      ['_tp_leg "$d" node "$c" run', 'node call (run by _tp_leg)'],
      ['{ _tp_bound && _tp_leg "$d" npm ci; } > f', 'npm call (run by _tp_leg)'],
      ['( cd "$d" && bash "$H/ccrc-test" --local --heavy -- npm ci )', 'npm call (run by bash)'],
      ['ccrc test -- npx vitest run', 'npx call (run by ccrc)'],
    ];
    for (const [line, what] of cases) {
      expect(bash(line), line).toEqual([`ccd/x:2: ${what}: ${line.split('\n')[0]!.trim()}`]);
    }
    const ok = [
      '_plat_timeout "$S" "$CCRC_NODE" "$op" x', '_hook_timeout "$T" "${CCRC_NODE:-node}" "$HELPER"',
      'flock -n -E 75 "$l" "$CCRC_NODE" "$op"', 'PATH="${CCRC_NODE_PATH_PREFIX}$PATH" _tp_leg "$d" npm ci',
      'PATH="${CCRC_NODE_PATH_PREFIX}$PATH" bash "$H/ccrc-test" --local -- npm ci', '_tp_leg "$d" bash x -- "$@"',
      'git grep -n -- node', 'flock -n "$l" echo node',
    ];
    for (const line of ok) expect(bash(line), line).toEqual([]);
  });

  it('accepts the forms the plan names, and prose, comments and case patterns', () => {
    const ok = [
      '"$CCRC_NODE" -e 1', '"${CCRC_NODE:-node}" x', 'out="$("$CCRC_NODE" x)"',
      'PATH="${CCRC_NODE_PATH_PREFIX}$PATH" npm ci --omit=dev', '( cd "$d" && PATH="${CCRC_NODE_PATH_PREFIX}$PATH" npx x )',
      'command -v "${CCRC_NODE:-node}" >/dev/null', 'command -v "$CCRC_NODE"',
      'echo "node is not on PATH"', "echo 'run node x'", '# node -e 1', 'x=1  # npm ci',
      'case "$w" in node|npm) : ;; esac', '  node|npm) echo x ;;', 'echo node npm npx',
      'cat <<\'EOF\'\nnode -e 1\nEOF', 'cat <<EOF\nrun node here\nEOF', 'f() { "$CCRC_NODE" "$@"; }',
      'local m="${5:-{\\}}" n=${x:-{a}}\n# a comment that reads `node -e` in backticks',
      'for t in curl "$CCRC_NODE" jq; do command -v "$t"; done', 'for w in nodes npmrc; do :; done',
      'CHECKS=(\n  node\n  tmux\n)', 'local -a a=(node npm) b=1; a+=(npx)',
    ];
    for (const line of ok) expect(bash(line), line).toEqual([]);
  });

  it('the shebang line is exempt, and the shim is exempt', () => {
    expect(nodeCallsites('ccd/x.mjs', '#!/usr/bin/env node\nconsole.log(1)\n')).toEqual([]);
    expect(nodeCallsites('ccd/ccrc-node', '#!/bin/sh\nexec /usr/bin/env node "$@"\n')).toEqual([]);
    expect(nodeCallsites('ccd/y', '#!/bin/sh\nexec /usr/bin/env node "$@"\n')).toEqual(['ccd/y:2: env node: exec /usr/bin/env node "$@"']);
  });

  it('names a unit that runs node, a JSON command, a JS spawn and a Python argv', () => {
    expect(nodeCallsites('deploy/a.service', '[Service]\nExecStart=/usr/bin/env node %h/x.js\n'))
      .toEqual(['deploy/a.service:2: env node: ExecStart=/usr/bin/env node %h/x.js']);
    expect(nodeCallsites('deploy/a.service', '[Service]\nExecStart=-/usr/bin/node %h/x.js\n'))
      .toEqual(['deploy/a.service:2: unit runs node: ExecStart=-/usr/bin/node %h/x.js']);
    expect(nodeCallsites('deploy/a.service', '# ExecStart=/usr/bin/env node\nExecStart=%h/.local/libexec/ccrc/ccrc-node %h/x.js\n'))
      .toEqual([]);
    expect(nodeCallsites('ccd/lib/k.json', '{ "command": "node", "args": [] }\n'))
      .toEqual(['ccd/lib/k.json:1: command: node: { "command": "node", "args": [] }']);
    // The finding names its file and line; built from the name, so this file holds no `path:line` citation (D-5893).
    const mjs = 'ccd/a.mjs';
    expect(nodeCallsites(mjs, "spawnSync('node', [x]);\nspawn(process.execPath, [x]);\n"))
      .toEqual([`${mjs}:1: spawn of node: spawnSync('node', [x]);`]);
    expect(nodeCallsites('ccd/a.py', 'subprocess.run(["node", x])\n# ["node", x]\n'))
      .toEqual(['ccd/a.py:1: argv runs node: subprocess.run(["node", x])']);
    expect(bash("python3 - <<'PY'\np = subprocess.Popen(['node', '-e', src])\nPY"))
      .toEqual(["ccd/x:3: argv runs node: p = subprocess.Popen(['node', '-e', src])"]);
  });

  it('MUTATION: one bare node -e, npm ci and command -v node planted in a copy of a real script are each named', () => {
    const rel = 'ccd/ccd-usage-sweep';
    const text = readFileSync(path.join(REPO, rel), 'utf8');
    const base = nodeCallsites(rel, text).length;
    const n = text.split('\n').length;
    for (const [plant, what] of [['node -e 1', 'node call'], ['npm ci', 'npm call'], ['command -v node', 'probe']]) {
      const got = nodeCallsites(rel, `${text}\n${plant}\n`);
      expect(got.length, plant).toBe(base + 1);
      expect(got[got.length - 1]).toBe(`${rel}:${n + 1}: ${what}: ${plant}`);
    }
  });
});

describe('the tree', () => {
  it('every Node, npm and npx call and every presence probe takes an accepted form', () => {
    const found: string[] = [];
    for (const rel of censusFiles()) {
      let text: string;
      try { text = readFileSync(path.join(REPO, rel), 'utf8'); } catch { continue; }
      found.push(...nodeCallsites(rel, text));
    }
    expect(found).toEqual([]);
  });
});
