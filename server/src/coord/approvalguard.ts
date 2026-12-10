import path from 'node:path';
import { ACCOUNT_DENY_SUBS, commandNames, isTmpRootId, type ChildMark } from '../../../shared/api.js';
import { isUserVariable } from './bash-variables.js';
import { APPROVAL_INPUT_MAX_BYTES } from './redact.js';
import { childTmpRootName, type TmpIncRead } from '../childReclaimSweep.js';

/**
 * THE APPROVAL CLASSIFIER (D-5299, coordinator-first routing spec 2026-10-17 §6.5): DEFAULT ESCALATE. Pure: no I/O,
 * no clock, no filesystem.
 *
 * It runs on the server box before any ruling on a child's permission prompt is signed, and the coordinator's word can
 * only narrow it. It answers one of three classes (`APPROVAL_CLASS_MAP`):
 *   - `forbidden`: what `CLAUDE.md`'s SAFETY section forbids to sessions, and the approval surface itself, matched
 *     ANYWHERE in the input. Never held, never mailed: straight to the operator.
 *   - `ordinary`: a Bash command EVERY token of which matches one of the strict grammar's enumerated shapes below,
 *     with every target strictly inside one of the child's own roots. Only this class can ever be allowed.
 *   - `escalate`: everything else. A coordinator may deny it or hand it over, never allow it.
 *
 * WHAT IT IS FOR (D-5360 round 8). Its main job is to mark the forbidden requests and send everything else to the
 * operator unless the coordinator denies it. The coordinator may allow only cd-free, in-root `rm` / `mkdir` / `touch`
 * cleanups and literal or `mktemp` assignments (with `true` / `:` and the `/dev/null` redirects around them).
 *
 * THE STRICT GRAMMAR (D-5360). Rounds 1 and 2 of the review each found bash semantics that a classifier modelling bash
 * in general had missed, so `ordinary` is a closed list of shapes, not a model of bash. Rounds 3 to 5 then each found
 * a read that printed a file it should not have (a relative climb, a content-recursive grep, `git diff`'s no-index
 * fallback over two directories, a `grep -e --` that hid its `-r`, a grep shim that reads a directory), while the
 * measured prompts (spec §2.2) gained nothing from reads being ordinary. So, by the coordinator's ruling after round
 * 5, THE GRAMMAR IS THE MEASURED CLEANUP WRITES ONLY, and EVERY READ OR INSPECTION COMMAND ESCALATES (`cat`, `head`,
 * `tail`, `wc`, `grep`, `ls`, `find`, `du`, `stat`, `test` / `[`, `date`, `sleep`, `echo` / `printf`, every `git`,
 * and everything else). A request is `ordinary` only when every statement is one of:
 *   - `rm` (`-r`, `-R`, `-f` in any cluster, `--recursive`, `--force`), `mkdir` (`-p`, `--parents`) or `touch` (no
 *     option), every target STRICTLY inside one of the child's own roots, never under `.git`, never an
 *     agent-instruction or hook file (`AGENT_FILE_PARTS`: `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `.mcp.json`,
 *     anything under `.claude/`, `.claude-plugin/`, `.cursor/`, `.husky/`, `.githooks/` or a `hooks/` directory, a
 *     `settings.json` / `settings.local.json`, a `session-hook.sh`, `GEMINI.md`, `.cursorrules`,
 *     `copilot-instructions.md`, `.gitattributes`, `.gitmodules`, round 9's `AGENT.md`, `.windsurfrules`,
 *     `.clinerules`), never read as an option (and no option-like word after the first operand, round 9: BSD getopt
 *     reads it as a file in the real cwd), and with NO `..`
 *     component at all (round 7: the kernel resolves `..` from where an in-root symlink really points), never ending in
 *     `/` or `/.` (round 8: `rm -rf ./link/` empties what the link points at); an `rm` glob
 *     only in the last component, under a parent strictly inside a root, with a `./` or directory before a leaf that
 *     starts with `*`, and with a leaf that can match neither `.git` nor one of those files;
 *   - an assignment of a USER VARIABLE (a name that is neither bash's own, `bash-variables.ts`, nor one a program
 *     reads from the environment), at most once, by a standalone `NAME=value` that opens a statement joined by `&&`
 *     alone; its value a literal (a leading `~/` allowed) or `$(mktemp)`, `$(mktemp -d)`, `$(mktemp [-d] -p <absolute
 *     dir inside a root>)`. A use is only a double-quoted `"$NAME"` / `"${NAME}"` at the start of a target, after
 *     its assignment (a mktemp from an earlier statement may also be the empty string, so only a whole-word `"$X"`
 *     survives there);
 *   - `true` or `:`, with no operand;
 *   - on any of those, only the redirects `>/dev/null`, `2>/dev/null`, `&>/dev/null` and `2>&1`.
 * Statements split on `;`, newlines, `&&` and `||`. No `cd`, `pushd` or `popd` (round 8: `cd -L` falls back to a
 * physical chdir when its logical target is gone, and an earlier `rm` in the statement can remove the in-root symlink
 * the logical path ran through), so every relative target resolves from the request's own `cwd`. No non-ASCII
 * character anywhere in the request (round 8: bash 3.2's locale-dependent `$NAME` bytes, and Unicode case folding on
 * a case-insensitive filesystem). No pipeline, subshell, brace group, compound command, background
 * job, here-document, here-string, input redirect, process substitution, unquoted expansion, backslash outside double
 * quotes or backtick. Words are safe unquoted characters (`A-Z a-z 0-9 _ . / : = , + @ % -`), quoted text, a leading
 * `~/` and an unquoted `*`; a word or an assignment's value never starts with an unquoted `=`. A word that held any
 * quoting (even an empty `''`) is never an assignment or a command name (round 7: bash runs `D''=x` as a command).
 *
 * THE SHELL IS BASH (D-5360 round 7). The grammar is bash's semantics; zsh gives other meanings to some of its words
 * (`=cmd` expands to a path, `path=` and `cdpath=` reorder lookups). Plan Task 15 pins a dispatched child's Bash tool
 * to bash, Task 13 checks it on the rig, and the server mints no ruling for a child whose spawn record lacks the pin.
 * As defence in depth, a leading unquoted `=` escalates, and zsh's own parameter names are no user variable.
 *
 * THE ROOTS are the child's own, derived by the server from its registry row (`rootsForChild`), never from the
 * request: its worktree, its own `$HOME/.cc-tmp/<id>` leaf (the `TMPDIR` a child is spawned with, `ccd`'s
 * `_child_tmpdir`), and its own Claude scratch leaf, which is `null` until a rig capture records that leaf's shape on
 * a verified version (plan Task 13); a `null` root admits nothing. `/`, `/tmp`, `/private/tmp`, Claude Code's tmp
 * root, `~/.cc-tmp`, `$HOME` and every ancestor of one are never a root, whatever `ctx` says (`admissibleRoot`).
 *
 * THE WORKING DIRECTORY is the request's `cwd` (or `null`), used only when absolute and normal: every relative target
 * resolves from it, and with no `cwd`, or a `cwd` outside the roots, a relative target escalates.
 *
 * CREDENTIAL PATHS (spec §6.5, D-5361): a mention escalates, printing one is forbidden.
 *
 * RESOLUTION IS LEXICAL: the server cannot see the fleet filesystem, so a symlink inside a root that points outside it
 * is outside the guard's reach (spec §6.1's accepted limit), and so is what a directory target holds: `rm -rf
 * ./server` removes a `server/CLAUDE.md` the classifier cannot see.
 *
 * SPAWN-SIDE ACCEPTED LIMIT (D-5360, review rounds 4 and 7): exported shell functions and options (`BASH_FUNC_rm%%`,
 * `SHELLOPTS`, `BASHOPTS`), which the child's spawn hands to bash, and Claude Code's shell snapshot
 * (`snapshot-….sh` under each `~/.claude…/shell-snapshots/`), which re-applies the user's rc ALIASES, FUNCTIONS and SETOPTS before
 * every command; this file sees neither, and an alias or function named like a grammar command runs instead of it.
 * Plan Task 13 records that the fleet snapshot defines no alias or function for `rm`, `mkdir`, `touch`, `cd`, `true`,
 * `:` or `mktemp`.
 *
 * A request over the stored cap (`APPROVAL_INPUT_MAX_BYTES`) escalates unread, and every pattern below it is linear in
 * the text's length. The hook carries a static bash copy of the `forbidden` match (plan Task 14), held equal to this
 * one by the corpus `server/test/fixtures/approvals/guard-corpus.json`, which both iterate.
 */


/** The three classes, each with what it means for a ruling. */
export const APPROVAL_CLASS_MAP = {
  forbidden: 'a SAFETY-forbidden act or the approval surface: never held or mailed, straight to the operator',
  escalate: 'not a recognised safe shape: a coordinator may deny it or hand it over, never allow it',
  ordinary: 'every simple command is a recognised shape inside the child\'s own roots: a coordinator may allow it once',
} as const satisfies Record<string, string>;

export type ApprovalClass = keyof typeof APPROVAL_CLASS_MAP;

export function isApprovalClass(v: unknown): v is ApprovalClass {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(APPROVAL_CLASS_MAP, v);
}

/** The child's own roots, and the fleet box's `$HOME` that `~` and `$HOME` expand to. */
export interface ApprovalRoots {
  readonly worktree: string | null;
  readonly tmpRoot: string | null;
  readonly scratch: string | null;
  readonly home: string | null;
}

/** What `approvalClass` judges a request against: the roots, and the request's working directory. */
export interface ApprovalCtx extends ApprovalRoots {
  readonly cwd: string | null;
}

/** The forbidden `ccd` verbs (CLAUDE.md SAFETY). Plan Task 15 derives the children's deny rules from this list. One
 *  `|`-joined string, not eight quoted literals: the verb censuses (`ws-collect-wiring.test.ts` and its siblings)
 *  count a quoted verb as a composer of it, and this list composes nothing. D-5696 (spec §7.6): `roll` and the
 *  operator's `claude …` switch verbs join it, so a session never rolls, installs or selects a Claude Code build.
 *  No account verb is here: account switching and the auto-swap are never blocked (operator ruling 2026-10-19). */
export const FORBIDDEN_CCD_VERBS: readonly string[] =
  'ws-rm|ws-reap|ws-gc --prune|ws-archive|ws-restore|ws-reclaim|ws-expire|ws-collect|ws-orphan|scratch-rescue|ws-shed-deps|keep-awake|ws-lease-mark|delegation-adopt|docs-folder|roll|claude'.split('|');

// ── roots ──────────────────────────────────────────────────────────────────

const isAbsNormal = (p: string): boolean => p.startsWith('/') && path.posix.normalize(p) === p && (p === '/' || !p.endsWith('/'));
const atOrInside = (p: string, root: string): boolean => p === root || p.startsWith(`${root}/`);
const strictlyInside = (p: string, root: string): boolean => p.startsWith(`${root}/`);

/** Whether `p` may be a root: absolute and normal, and neither one of the never-a-root paths nor an ancestor of one. */
export function admissibleRoot(p: string | null, home: string | null): p is string {
  if (p === null || !isAbsNormal(p) || p === '/') return false;
  if (/^\/(?:private\/)?tmp\/claude-[0-9]+$/.test(p)) return false;            // Claude Code's tmp root
  const never = ['/tmp', '/private/tmp', '/var/tmp'];
  if (home !== null) never.push(home, `${home}/.cc-tmp`);
  return !never.some((n) => atOrInside(n, p));                                 // never one, never above one
}

/** The child's own three roots, from its registry row, or `null` for a row that is not a child (spec §6.5). The
 *  scratch root is `null`: no verified version has recorded its shape yet (plan Task 13). The temp root is the row's own
 *  (temp-root cleanup spec 2026-12-02 §5.1): `~/.cc-tmp/<id>+<inc>` for the `.tmpinc` ccd minted, the flat
 *  `~/.cc-tmp/<id>` for a row with none, and NO temp root for a field that names none or will not read. */
export function rootsForChild(
  row: { readonly id: string; readonly workdir: string; readonly child: ChildMark; readonly tmpInc?: TmpIncRead }, home: string,
): ApprovalRoots | null {
  if (row.child.kind !== 'child') return null;
  if (!isAbsNormal(home) || home === '/' || !isTmpRootId(row.id)) return null;
  const name = row.tmpInc === undefined ? row.id : row.tmpInc.kind === 'read' ? childTmpRootName(row.id, row.tmpInc.text) : null;
  const tmpRoot = name === null ? null : `${home}/.cc-tmp/${name}`;
  return {
    worktree: admissibleRoot(row.workdir, home) ? row.workdir : null,
    tmpRoot: admissibleRoot(tmpRoot, home) ? tmpRoot : null,
    scratch: null,
    home,
  };
}

// ── the forbidden match ────────────────────────────────────────────────────

const WB = String.raw`(?:^|[\s;&|()\x60'"=/])`;                                  // a command word's left edge
const reEsc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A command by every name it answers to (`commandNames`, rebrand phase 3): `(?:ccd|ovd)`, so a second name is refused
 *  wherever the first is. A name missed here would not go unguarded: it would fall to `escalate`, an approvable prompt. */
const NAMES = (command: Parameters<typeof commandNames>[0]): string => `(?:${commandNames(command).map(reEsc).join('|')})`;
const CCD_HEAD = String.raw`${WB}${NAMES('ccd')}['"]?\s+(?:-\S+\s+)*`;
/** A Claude settings file, a `CLAUDE.md`, a hook script. */
const SENSITIVE_EDIT = String.raw`(?:CLAUDE\.md|settings(?:\.local)?\.json|session-hook\.sh|/hooks/)`;
/** The commands that write a file they name, the head `headBeforeTail` reads before a sensitive path. */
const WRITE_HEAD = String.raw`>|\btee\b|\bsed\s+(?:-\S+\s+)*-i|\bperl\s+-\S*i|\bmv\b|\bcp\b|\bln\b|\btruncate\b|\brm\b`;
/** D-5696 (spec §7.6): Claude Code's build directory and its launcher, the files a session never writes. The launcher
 *  is matched by its shape, Claude Code's own name under `/.local/bin/` (a generated wrapper `claude-<x>`, a backup
 *  `claude.bak` and ccrc's own `ccd` are other names); a roster whose upstream id is another name is D-5993's. */
const CLAUDE_BUILD_PATH = String.raw`(?:/\.local/share/claude/versions(?![\w.-])|/\.local/bin/claude(?![\w.-]))`;
/** spec §6.5's credential paths, and D-5361's credential stores (gh's `hosts.yml` and `config.yml`, docker's and
 *  kubectl's configs, `.npmrc`, `.pypirc`, `.netrc`, `.git-credentials`, `.aws/`, `.ssh/`, `.gnupg/`,
 *  `.config/gcloud/`), and, after review round 3, the private-key basenames (`id_rsa`, `id_dsa`, `id_ecdsa`,
 *  `id_ed25519`, any `*_rsa` / `*_dsa` / `*_ecdsa` / `*_ed25519`, `deploy_key`, `identity`, `ssh_host_*`), a `*.key`
 *  or `*.pem` file, any `.env*` and `*.env`, `.pgpass`, `.vault-token`, `rclone.conf`, `.s3cfg`, `.azure/`, `secrets.yaml` (and `.yml`, `.json`, `.toml`), a
 *  repository's `.git/config`, and Claude Code's own stores (`~/.claude.json`, each
 *  `~/.claude…/.credentials.json`), and, after review round 4, the security-key forms
 *  `*_ecdsa_sk` / `*_ed25519_sk`, keystores (`*.p12`, `*.pfx`, `*.jks`, `*.keystore`), `.htpasswd`, `.my.cnf`,
 *  `kubeconfig`, `*.tfstate`, `.boto`, `service-account*.json`, `token.json` and `.yarnrc.yml`: a mention escalates;
 *  printing one is forbidden. The list is best effort over names; since D-5360's round-6 ruling no read is ordinary,
 *  so it now decides only between `forbidden` and `escalate`. */
const CREDENTIAL = String.raw`(?:\.ssh(?![\w-])|\.cc-secrets|\.token(?![\w-])|\.env(?:rc|\.[\w.-]+)?(?![\w-])|credentials|auth\.json|\.netrc|\.pem(?![\w-])|\.key(?![\w.-])|agent\.env|gh/(?:hosts|config)\.yml|\.docker/config\.json|\.kube/config(?![\w-])|\.npmrc|\.pypirc|\.git-credentials|(?<![\w-])\.aws(?![\w-])|(?<![\w-])\.gnupg(?![\w-])|\.config/gcloud(?![\w-])|_(?:rsa|dsa|ecdsa|ed25519)(?![\w-])|deploy_key|(?<![\w.-])identity(?![\w.-])|ssh_host_|\.pgpass|\.vault-token|rclone\.conf|\.s3cfg|(?<![\w-])\.azure(?![\w-])|\.git/config(?![\w-])|\.claude\.json|(?<![\w-])secrets?\.(?:ya?ml|json|toml)(?![\w-])|_(?:ecdsa|ed25519)_sk(?![\w-])|\.(?:p12|pfx|jks|keystore)(?![\w-])|\.htpasswd|\.my\.cnf|kubeconfig|\.tfstate|(?<![\w-])\.boto(?![\w-])|service[-_]account[\w-]*\.json|token\.json(?![\w-])|\.yarnrc\.yml)`;
const CREDENTIAL_RE = new RegExp(CREDENTIAL);

/** Whether, inside one segment of `text` (split on `sep`), a `head` match lies wholly before a `tail` match: the
 *  shape `head[^sep]*?tail`, decided in LINEAR time (D-5299: a lazy scan per head is quadratic in the line, and a
 *  child can send a long line). The last tail start is found in one overlapping pass; the head is then searched for
 *  in what precedes it. This can only over-match, toward `forbidden`. */
function headBeforeTail(text: string, sep: RegExp, head: RegExp, tail: RegExp): boolean {
  for (const seg of text.split(sep)) {
    let last = -1;
    tail.lastIndex = 0;
    for (let m = tail.exec(seg); m !== null; m = tail.exec(seg)) { last = m.index; tail.lastIndex = m.index + 1; }
    if (last >= 0 && head.test(seg.slice(0, last))) return true;
  }
  return false;
}
const g = (re: string): RegExp => new RegExp(re, 'g');

/** Cleanup un-wedge, Task R3 (spec 2026-11-04 §5): a repository-wide `git worktree prune` deletes git's record of every
 *  gone worktree of the repository at once, and ccd's cleanup reads those records. The hook's `pmatch` holds the same
 *  row (`GITPRE`, `GOPT`, `GITWT`, `GLAST`, `qscan`, `hdocs`, `qread`), held equal to this one over
 *  `server/test/fixtures/prune-deny/`. Read once the raw text names `prune` and `worktree` (their letters may be split by
 *  quotes, a backslash or a line continuation). The plain/raw and quote-stripped readings decide first. A denial may
 *  be relaxed only by a complete text-only proof: every prune mention must be in modeled quoted text or a completely
 *  read heredoc body, with no live substitution mentioning prune. Comments, unsupported shell -c heads, indirect
 *  heredoc-to-shell routes, complex substitutions in double quotes, CRLF and multiple heredocs on a line keep the
 *  plain refusal. The quote reader is deliberately incomplete, not a shell parser. It reads a direct, single quoted
 *  shell -c argument one level deep; unsupported forms fail closed rather than guessing. Escapes in an unquoted
 *  heredoc are consumed before collecting live substitutions. GIT_PRE matches command heads, wrappers and assignments;
 *  GIT_GLOBAL_OPT also reads quoted, substitution and backtick operands containing spaces. After prune, the last -n,
 *  --dry-run or unique --no-d... word decides, but any $, <, > or backtick voids the exemption (nothing is evaluated).
 *  An accident guard: assembled strings, scripts, aliases, eval, $VAR programs and git gc remain residuals. */
/** A shell word may contain a complete substitution or quoted operand holding spaces (not evaluated). */
const GIT_VALUE = String.raw`(?:\$\([^()\n]*\)|\x60[^\x60\n]*\x60|'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S]|[^\s\x60$'"\\;|&]|\$(?!\())+`;
const GIT_PRE = String.raw`(?:^|\$\(|[(\x60{])\s*(?:(?:then|do|else|elif|if|while|until|!)\s+){0,4}(?:[A-Za-z_][A-Za-z0-9_]*=(?:${GIT_VALUE})?\s+){0,8}`
  + String.raw`(?:(?:\S{0,256}/)?(?:sudo|env|command|exec|nohup|nice|time|timeout|bash|sh|zsh|dash)\s+(?:(?:-[A-Za-z]*[oO]\s+${GIT_VALUE}|-\S*|[A-Za-z_][A-Za-z0-9_]*=(?:${GIT_VALUE})?|[0-9][0-9.]*[smhd]?)\s+){0,8}){0,4}`
  + String.raw`(?:\S{0,256}/)?git\s+`;
const GIT_GLOBAL_OPT = String.raw`(?:-[Cc]\s+${GIT_VALUE}|--(?:git-dir|work-tree|namespace|config-env|attr-source)(?:=(?:${GIT_VALUE})?|\s+${GIT_VALUE})|--exec-path(?:=(?:${GIT_VALUE})?)?`
  + String.raw`|--(?:no-pager|paginate|bare|no-replace-objects|literal-pathspecs|glob-pathspecs|noglob-pathspecs|icase-pathspecs|no-optional-locks|no-lazy-fetch|no-advice)|-[pP])\s+`;
/** Git's own tail, cut only at a comment: expansions and redirections void any dry-run exemption. */
const GIT_WORKTREE_PRUNE = new RegExp(`${GIT_PRE}(?:${GIT_GLOBAL_OPT}){0,8}worktree\\s+(?:-\\S+\\s+)*prune(?![\\w-])([^#]*)`);
const GIT_DRY_LAST = /^[\s\S]*(?:^|\s)(-n|--dry-run|--no-d(?:r(?:y(?:-(?:r(?:u(?:n)?)?)?)?)?)?)(?=$|[\s)])/;
const PRUNE_ANCHOR = /p['"\\$\n]*r['"\\$\n]*u['"\\$\n]*n['"\\$\n]*e/;
const WORKTREE_ANCHOR = /w['"\\$\n]*o['"\\$\n]*r['"\\$\n]*k['"\\$\n]*t['"\\$\n]*r['"\\$\n]*e['"\\$\n]*e/;
const QUOTED_SEP_G = /[\s;&|()<>`$'"\\]/g;
const DQ_SEP = /[\s;&|()<>'"\\]/;
const SH_NAME = String.raw`(?:\S{0,256}/)?(?:ba|z|da|k)?sh`;
const SH_ANY = /(?:^|[\s;&|(])(?:\S{0,256}\/)?(?:ba|z|da|k|s)?sh(?=$|[\s;&|)])/;
const SH_C = new RegExp(String.raw`(?:^|[\s;&|(])${SH_NAME}(?:\s+-[A-Za-z]+){0,4}\s+-[A-Za-z]*c[A-Za-z]*\s+$`);
const SH_C_HEAD = new RegExp(String.raw`(?:^|[\s;&|(])${SH_NAME}\s+[^\n;&|]*-[A-Za-z]*c[A-Za-z]*(?=$|\s)`);
const SH_C_DIRECT = new RegExp(String.raw`(?:^|[\s;&|(])${SH_NAME}\s+-[A-Za-z]*c[A-Za-z]*\s+$`);
const HEREDOC_OP = /(?<![<])<<(?<dash>-?)(?![<])[ \t]*(?<w>(?:'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S]|[^\s;&|()<>'"\\])+)/;
const HEREDOC_WORD = /^(?:'[A-Za-z0-9_.-]*'|"[A-Za-z0-9_.-]*"|\\[A-Za-z0-9_.-]|[A-Za-z0-9_.-])+$/;
const QTOK = /\$'(?:[^'\\]|\\[\s\S])*'?|\$?"(?:[^"\\]|\\[\s\S])*"?|'[^']*'?|\\[\s\S]?|[^"'\\$]+|\$/g;
/** The hook's `qkind`: a token's kind from its first characters. */
const qkind = (s: string): string => s.startsWith("$'") ? 'a' : s.startsWith('"') || s.startsWith('$"') ? 'h'
  : s.startsWith("'") ? 's' : s.startsWith('\\') ? 'e' : 'p';
type QuoteTok = { readonly o: number; readonly s: string; readonly k: string };
const tokens = (t: string): QuoteTok[] => [...t.matchAll(QTOK)].map((m) => ({ o: m.index ?? 0, s: m[0], k: qkind(m[0]) }));
/** Only live substitutions survive an unquoted heredoc's text; consume escapes before looking for them. */
const textLine = (l: string): string => [...l.matchAll(/\\[\s\S]|(\$\([^()\n]*\)|`[^`\n]*`)|[^\\$`]+|[$`]/g)]
  .flatMap((m) => m[1] === undefined ? [] : [m[1]]).join(' ');
/** A double-quoted span's content: text, but for its substitutions. */
const dqContent = (c: string): string => c.replace(/(\$\([^()]*\)|`[^`]*`)|\\([\s\S])|([\s;&|()<>'"\\])/g,
  (_m, s: string | undefined, ch: string | undefined) =>
    s !== undefined ? s : ch !== undefined ? (ch === '\n' ? '' : DQ_SEP.test(ch) ? '_' : ch) : '_');
/** The hook's `qscan`: one code line, entered inside quote `q0` (`''`, `'s'` or `'d'`): the quote it leaves open, and the
 *  first heredoc operator that stands in code (not in quotes or a comment, but inside a `$(` within double quotes). */
function quoteScan(l: string, q0: string): { q: string; h: RegExpExecArray | null; at: number } {
  const st = q0 === 's' ? /^[^']*'/.exec(l)?.[0].length : q0 === 'd' ? /^(?:[^"\\]|\\[\s\S])*"/.exec(l)?.[0].length : 0;
  if (st === undefined) return { q: q0, h: null, at: 0 };
  const c = l.slice(st);
  const t = tokens(c);
  const cm = t.filter((x) => x.k === 'p').map((x) => { const i = /(?:^|[\s;&|(])#/.exec(x.s)?.index; return i === undefined ? undefined : x.o + i; })
    .find((x) => x !== undefined);
  const h = HEREDOC_OP.exec(c);
  const z = t.filter((x) => cm === undefined || x.o < cm).at(-1);
  const q = z === undefined ? ''
    : (z.k === 's' && !/^'[^']*'$/.test(z.s)) || (z.k === 'a' && !/^\$'(?:[^'\\]|\\[\s\S])*'$/.test(z.s)) ? 's'
    : z.k === 'h' && !/^\$?"(?:[^"\\]|\\[\s\S])*"$/.test(z.s) ? 'd' : '';
  const inCode = h !== null && (cm === undefined || h.index < cm) && t.some((x) => x.o <= h.index && h.index < x.o + x.s.length
    && (x.k === 'p' || (x.k === 'h' && /\$\([^)]*$/.test(x.s.slice(0, h.index - x.o)))));
  return { q, h: inCode ? h : null, at: st };
}
/** The hook's `hdocs`: each heredoc's body dropped (quoted), read as text (unquoted) or kept (a shell on its line); the
 *  command as written when a delimiter is unreadable, a heredoc is unclosed, or more than 16 lines hold an operator. */
function hereDocs(all: string): { s: string; ok: boolean } {
  if (!all.includes('<<')) return { s: all, ok: true };
  const ls = all.split('\n');
  if (ls.filter((l) => HEREDOC_OP.test(l)).length > 16) return { s: all, ok: false };
  let mode = 'code'; let delim = ''; let tabs = false; let q = ''; let bad = false; let ok = true;
  const out = ls.map((l) => {
    if (mode === 'code') {
      const r = quoteScan(l, q);
      q = r.q;
      if (r.h === null) return l;
      if (/\\$/.test(l) || [...l.matchAll(new RegExp(HEREDOC_OP.source, 'g'))].length > 1
        || /(?:^|[\s;&|(])(?:source|\.)\s+/.test(l)) ok = false;
      const w = r.h.groups?.['w'] ?? '';
      if (!HEREDOC_WORD.test(w)) { bad = true; return l; }
      delim = w.replace(/['"\\]/g, ''); tabs = r.h.groups?.['dash'] === '-';
      const at = r.at + r.h.index;
      mode = SH_ANY.test(`${l.slice(0, at)} ${l.slice(at + r.h[0].length)}`) ? 'fed' : /['"\\]/.test(w) ? 'drop' : 'text';
      return l;
    }
    if ((tabs ? l.replace(/^\t+/, '') : l) === delim) { mode = 'code'; return l; }
    return mode === 'fed' ? l : mode === 'text' ? textLine(l) : '';
  });
  const s = bad || mode !== 'code' ? all : out.join('\n');
  return { s, ok: ok && !bad && mode === 'code' && !/\r\n|\\\n|\|[^\S\n]*\n|\n[^\S\n]*\||}[\s]*\|/.test(s) };
}
/** The hook's `qread`: the command with every quoted span read as one word of text. */
function quoteAware(t: string, depth: number, proof = false): string {
  const toks = tokens(hereDocs(t).s);
  const n = toks.length;
  return toks.map(({ s, k }, i) => {
    if (k === 'p') return s;
    if (k === 'e') { const x = s.slice(1); return x === '' || x === '\n' ? '' : DQ_SEP.test(x) ? '_' : x; }
    const c = k === 'a' ? (s.length >= 3 && s.endsWith("'") ? s.slice(2, -1) : s.slice(2))
      : k === 's' ? ((x: string) => (x.endsWith("'") ? x.slice(0, -1) : x))(s.slice(1))
      : ((x: string) => (x.endsWith('"') ? x.slice(0, -1) : x))((s.startsWith('$') ? s.slice(1) : s).slice(1));
    const prev = toks[i - 1];
    if (depth > 0 && prev !== undefined && prev.k === 'p' && SH_C.test(prev.s)) return quoteAware(c, depth - 1, proof);
    if (c === '') {
      const next = toks[i + 1];
      return (prev === undefined || /\s$/.test(prev.s)) && (next === undefined || /^[\s;&|)]/.test(next.s)) ? '_' : '';
    }
    return proof ? (k === 'h' ? textLine(c) : '_') : k === 'h' ? dqContent(c) : c.replace(QUOTED_SEP_G, '_');
  }).join('');
}
/** The quote reader may relax a plain denial only for a complete, modeled text-only mention. */
function modeledQuotes(t: string): boolean {
  if (/\r\n/.test(t)) return false;
  const hd = hereDocs(t);
  if (!hd.ok) return false;
  const toks = tokens(hd.s);
  return toks.every(({ s, k }, i) => {
    if (k === 'p') {
      if (/(?:^|[\s;&|(])#/.test(s)) return false;
      if (!SH_C_HEAD.test(s)) return true;
      const next = toks[i + 1]; const after = toks[i + 2];
      return SH_C_DIRECT.test(s) && next !== undefined && (next.k === 's' || next.k === 'h')
        && (after === undefined || (after.k === 'p' && /^(?:[^\S\n]*$|[^\S\n]*[\n;&|])/.test(after.s)))
        && modeledQuotes(next.s.slice(1, -1));
    }
    if (k === 's') return /^'[^']*'$/.test(s);
    if (k === 'a') return /^\$'(?:[^'\\]|\\[\s\S])*'$/.test(s);
    if (k !== 'h') return true;
    // Complete heredoc delimiter words have already been modeled; do not mistake their quotes for nested syntax.
    const c = s.replace(new RegExp(HEREDOC_OP.source, 'g'), '<<_');
    return /^\$?"(?:[^"\\]|\\[\s\S])*"$/.test(s) && !/\$\([^)]*[(']|`[^`]*[()']/.test(c);
  });
}
const pruneReading = (t: string): boolean => t.split(/[\n;&|]/).some((s) => {
  if (!s.includes('prune') || !s.includes('worktree')) return false;
  const m = GIT_WORKTREE_PRUNE.exec(s);
  if (m === null) return false;
  const r = pruneNorm(m[1] ?? '');
  const f = GIT_DRY_LAST.exec(r)?.[1];
  return /[$<>`]/.test(r) || f === undefined || f.startsWith('--no-d');
});
const pruneNorm = (t: string): string => t.replace(/\\\n/g, '').replace(/\$(?=['"])/g, '')
  .replace(/\\([\s\S])/g, '$1').replace(/['"]/g, '');
const runsWorktreePrune = (t: string): boolean => {
  if (!t.split(/[;&|]/).some((s) => PRUNE_ANCHOR.test(s) && WORKTREE_ANCHOR.test(s))) return false;
  // Plain/raw and quote-stripped readings decide first; quote parsing never grants a new unproved allow.
  if (!pruneReading(t) && !t.replace(/\\\n/g, '').split(/[\n;&|]/).some((s) =>
    PRUNE_ANCHOR.test(s) && WORKTREE_ANCHOR.test(s) && pruneReading(pruneNorm(s)))) return false;
  return !modeledQuotes(t) || PRUNE_ANCHOR.test(quoteAware(t, 1, true)) || pruneReading(quoteAware(t, 1));
};

/** A segment whose program is the account verb's script (`deploy/account-op.mjs`), bare or after a runtime, by any path:
 *  the roster's other writer, which the session hook's account arm refuses the same way (`AOPRUN`). A read of the script
 *  (`grep x deploy/account-op.mjs`) is not a run. The roster files themselves are already `a registry path`. */
/** Up to four redirection words before the program (`>/tmp/log prog`, `> out prog`, `2>&1 prog`, `<in prog`), each an optional
 *  descriptor, an operator and a target, fused or a separate word. One parse: the operator is `&>`/`&>>` or one or two of
 *  `<` `>` with an optional `&` (the two alternatives start with different characters), and a target never starts with `&`,
 *  `<` or `>`, so `>&1` cannot also read as `>` plus the target `&1`; the fused target starts with a non-space and the
 *  separate one with a space. An assignment starts with a letter and a redirection with a digit, `<`, `>` or `&`. */
const RUN_REDIR = String.raw`(?:\d*(?:&>>?|[<>]{1,2}&?)(?:[^\s&<>]\S*\s+|\s+[^\s&<>]\S*\s+)){0,4}`;
/** What both copies of a run row begin with: leading `(`, backtick or `{`, up to two lead words (the keywords `then`, `do`,
 *  `else`, `elif`, `if`, `while`, `until` and `!`, and the words `time` and `function NAME`, each with up to four groups after
 *  it), assignments, then redirections. */
const RUN_LEAD0 = String.raw`\s*(?:[(\x60{]\s*){0,4}(?:(?:then|do|else|elif|if|while|until|!|time|function\s+[A-Za-z_]\w*)\s+(?:[(\x60{]\s*){0,4}){0,2}(?:[A-Za-z_]\w*=\S*\s+){0,8}` + RUN_REDIR;
const RUN_LEAD = `^${RUN_LEAD0}`;
/** One redirection word as the flag runs read it: an optional descriptor, the operator and a target, fused or a separate word
 *  (the lead's shape, `RUN_REDIR`, less its trailing space; the final fix 2 review, B3). */
const RUN_RDW = String.raw`\d*(?:&>>?|[<>]{1,2}&?)(?:[^\s&<>]\S*|\s+[^\s&<>]\S*)`;
const ACCOUNT_OP_RUN = new RegExp(RUN_LEAD
  + String.raw`(?:(?:exec|env|time|nohup|command)\s+){0,2}(?:(?:\S*/)?(?:node|nodejs|bun|deno)\s+(?:-\S*\s+){0,8})?(?:\S*/)?account-op\.mjs(?![\w.-])`);
/** Cut as the hook's `SEG` cuts: never at the `&` of `>&` or `&>`, so `2>&1 node deploy/account-op.mjs` is read whole
 *  (guards-fix-1, final review M4). */
const runsAccountOp = (t: string): boolean => /account-op/.test(t) && t.replace(/['"]/g, '').split(/[\n;|]|(?<![<>])&(?!>)/).some((s) => ACCOUNT_OP_RUN.test(s));
/** The "command position" reading shared by the setup and sizing rows below (guards-fix-1). The text is read as bash would
 *  run it (`pruneNorm`: quotes and backslashes removed, a `$` before a quote dropped), then cut into pieces at a newline,
 *  `;`, `|`, `(`, `)`, a backtick, an `&` that is no part of a redirection (not after `<`/`>`, not before `>`) and a `find`
 *  action word (` -exec `, ` -execdir `, ` -ok `, ` -okdir `, cut with its whitespace); a row matches when some piece, from
 *  its start, is the program and its words (after redirections, keywords and wrappers, `eval` and `coproc` included). So
 *  prose that merely names a verb (a commit message, a `grep` pattern, a PR body, a heredoc body) is not a run, while a
 *  quoted verb word, a quoted program and the verb inside `$(…)` or a backtick still are. `lit` is a literal the text must
 *  hold (a cheap exit before the cut). Linear in the text: each piece is tested once against a bounded, anchored regex.
 *
 *  A SHELL FED ON STDIN runs its input (final review I1a), so when a segment after a `|` or `|&` is a shell with flags or
 *  redirection words only (`SHELL_FED` in `fedPipe`: `echo '<prog> setup' | bash`, `| bash 2>/dev/null`, `| bash > /dev/null`) or
 *  a piece, cut without `(` and `)`, holds a shell word, `source` or `.`, its flags and then, as the next word, a `<<<`, `<(` or
 *  `< <(` (`bash <<< '…'`, `bash<<<'…'`, `bash < <(printf '…')`, `source <(echo '…')`), the whole normed text is also tested
 *  with the row's match-anywhere regex `any` (a word edge that also takes `<`, the program, flags, the verb tail). A pipe feeds
 *  only a shell with text before the pipe on its line, so a Markdown fence tagged bash, a table row `| bash | yes |`, and a
 *  backtick or newline before the shell word feed nothing; a plain `< file`, `bash < 5.1` and `source <https://…>` are no feed
 *  (final fix 2 review, B2). One anchored test per segment or piece plus one anywhere test: still linear.
 *  Final fix 3 closed, as the hook's comment says: a descriptor number before the feed operator (`bash 0<<< '…'`,
 *  `bash 0< <(…)`), an input-duplication word in the flag run (`bash <&- <<< '…'`), a shell right after `>(`
 *  (`SHELL_OUT`: `printf '…' > >(bash)`, `… | tee >(sh)`) and a pipe continued across up to eight comment lines
 *  (`SHELL_FED`'s lead). Named and left open there: `exec < <(…); bash` (reading it needs state across pieces), a wrapper
 *  before the shell inside `>(` (`>(sudo bash)`), and a ninth comment line after a pipe. Final fix 4 (NB1): a `|` is a
 *  pipe for the fed-shell test only outside quotes (`realPipes`, read on the raw command; the hook's `realpipes` is the twin), so
 *  a Markdown table inside a quoted `--body` holds none. Named and left open in both: a heredoc body is not tracked (a `|` in it
 *  counts), nested quoting inside a substitution is read fail-closed, and `echo '…' | bash # done` (a trailing comment after the fed shell).
 *  The hook cuts once with string
 *  splits (N1); this copy's V8 splits are linear and stay.
 *  Named and left open (B3, B4), the same as the hook's comment: `bash -s -- x` (positional words), `printf '<verb>\n' | bash`
 *  (`pruneNorm` reads `\n` in quotes as `n`), a table whose shell word is not the first cell (refused, safe), a real fed shell
 *  anywhere making the whole text anywhere-tested (`echo hi | bash; git commit -m 'adds <prog> setup'` is refused, safe), and the
 *  setup anywhere row's unbounded flag run, quadratic on `<prog> -=<prog> -=<prog> …` as the update and account rows are (the
 *  sizing rows' run is bounded at 32 since review 5564, F3).
 *
 *  Residuals, an accident guard as every row here (named in both copies; the cost if wrong is a form that stays approvable,
 *  never a wrongly forbidden one, except where said). CLASSES the anchored reading does not see (review 5564, F2): (a) wrappers
 *  and remote runs: `ssh`, `ssh -t`, `runuser`, `chroot`, `nsenter`, `setpriv`, `unbuffer`, `taskset`, `busybox sh -c "…"`,
 *  `parallel ::: "…"`, `builtin`, `systemd-run --user` and `tmux send-keys "…" Enter` run a verb and are allowed; the old
 *  match-anywhere setup row refused them on every session. Over `ssh -t` and `runuser` the session hook was the only guard and is
 *  no longer one, because the scripts' own in-session refusal reads the session's environment (`CLAUDECODE`, and `TMUX_PANE` for
 *  a `cc-*` pane), which a remote side or a reset environment does not carry; (b) nine or more assignments, more than 32 flags or
 *  four wrappers, a fed shell given an operand (`… | bash /dev/stdin`, `bash /dev/stdin <<< '…'`), an ANSI-C escape inside the
 *  verb word (`$'\x73etup'`), `trap` and `alias`. THIS LIST NAMES THE CLASSES THE REVIEWS HAVE FOUND SO FAR AND IS NOT COMPLETE (an
 *  accident guard); guards-fix-2 (F1) measured these as open, and each is allowed in every copy: a redirection word between a
 *  wrapper and the program (`sudo >/dev/null <prog> setup`) or before an assignment (`>/dev/null X=1 <prog> setup`), a
 *  here-string, `>|` or `{fd}>` before the program, a redirection glued to the program name (`<prog>>/dev/null setup`), a sourced
 *  sizing script that takes its verb from positional parameters (`set -- apply; source <script>`), a wrapper duration that is not
 *  read as a number (`timeout inf …`, `timeout 1e3 …`, `timeout $T …`; `5`, `1.5`, `5s`, `1m` and `1d` are read and refused), a
 *  glob in the program name (`ccr? setup`, `/usr/bin/ccr[c] setup`) and, since guards-fix-2's whole-branch review, bash 5.3's
 *  `source -p PATH -- <the sizing script> apply` (a `-p` option with an operand before `--`), which the rows do not read. THE WRAPPER TRADE (guards-fix-1),
 *  named beside `ssh -t` and `runuser`: a wrapper followed by a redirection word (`sudo >/dev/null <prog> setup`,
 *  `nice >/dev/null …`, `timeout 5 >/dev/null …`) was refused on every session by the match-anywhere setup row of the merge
 *  base, `4a35fe6f48`, and is now allowed (for the sizing verb only this classifier's match-anywhere row refused it there). For
 *  the setup verb the other listed classes split: a redirection before an assignment, a here-string, `>|`, `{fd}>`,
 *  `timeout inf|1e3|$T` and five nested `{` groups were refused on every session by that row and are open now (five nested `(`
 *  groups are refused at both commits: a `(` cuts the piece), while the glued redirection and the program-name globs were open
 *  there too. For the sizing verb the merge base's hook had no row at all, and its classifier's match-anywhere row refused the
 *  same forms it refused for setup and also bash 5.3's `source -p PATH -- <the sizing script> apply` and its dot twin, which
 *  are open now; the sourced sizing script with its verb in positional parameters was open there too (so the sizing trade is
 *  classifier-only; measured in bundles-3, 2026-12-10). THE LEAD'S OWN BOUNDS
 *  (review 5574, F1): the lead takes at most two keywords and four groups, `time` without a flag and `coproc` only before a simple
 *  command; three keywords, `time -p` before a group or `!`, `coproc [NAME]` before a group and five nested `{` groups stay open
 *  (five nested `(` groups are refused).
 *  Closed in the same review, so no longer residuals: `source` and `.` of the sizing script (review 5574, and since guards-fix-2 also with `--`; a prefix of
 *  `SIZING_SCRIPT_RUN` only, not of the shared `RUN_WRAP`, so sourcing the setup script and prose such as
 *  `(both copies). <prog> <verb>` stay allowed), a brace group after a keyword, `time { … }` and `function NAME { … }`. Instances: a quoted assignment value that holds whitespace before the program
 *  (`NAME='a b' <prog> setup`: `pruneNorm` unwraps the value, so the lead reads `b` as the program; a collapse before the
 *  norm would be a `replace` over match-dense text, quadratic as C1 was); a wrapper flag that takes an operand (`sudo -u x …`,
 *  `timeout -s KILL 30 …`, `exec -a x …`, `env -u X …`; an optional operand would give each word two parses inside the
 *  nested bounded groups and put D-5299's linearity at risk); the wrappers `flock`, `strace`, `script` and `su -c`
 *  (`doas` is read); an assembled string, a script file, another interpreter; a verb word held in a variable (`<prog> $X`,
 *  for the setup verb; closing it would refuse every `<prog> $VERB`); a backtick expansion in the sizing verb's slot
 *  (`<prog> sizing \`echo apply\``: the backtick cuts the piece at `sizing `; reading to the piece's end would refuse bare
 *  `sizing`); and, in the OTHER direction, a quoted mention whose own line, or `;`/`&`/`|`/`(`/backtick-delimited piece,
 *  begins with the verb is read as a command, including a Markdown code span in a PR body (the backtick cuts), a safe
 *  direction that refuses prose. */
const RUN_CUT = /[\n;|(\x60)]|(?<![<>])&(?!>)|\s-(?:exec|execdir|ok|okdir)\s/;
const SHELL_WORDS = String.raw`(?:bash|sh|dash|zsh|ksh)`;
/** A shell word, `source` or `.` as a command, then its flags (`-x`, an output redirection word) and a feed that begins the
 *  next word: a here-string (`<<<`), a process substitution (`<(`) or an input redirected from one (`< <(`), glued to the
 *  word or after blanks. A plain `< file` or a shell version bound (`bash < 5.1`) is no feed, nor is `source <https://…>`:
 *  the file's content cannot be read, and prose names them (final fix 2 review, B2 and B3). */
const SHELL_IN = new RegExp(String.raw`(?:^|\s)(?:(?:\S*/)?${SHELL_WORDS}|source|\.)(?:\s+(?:-[^\s<]*|\d*(?:&>>?|>{1,2}&?)(?:[^\s&<>]\S*|\s+[^\s&<>]\S*)|\d*<&(?:\d+|-))){0,8}(?:\s*(?:<<<|<\(|<\s*<\()|\s+\d+(?:<<<|<\s*<\())`);
/** A shell right after `>(`: an output process substitution hands the text written to it to the shell's stdin
 *  (`printf '…' > >(bash)`, `… | tee >(sh)`). A path-qualified shell and flags read; a wrapper before the shell (`>(sudo bash)`) stays open.
 *  The hook's `SHOUT` is the twin. */
const SHELL_OUT = new RegExp(String.raw`>\(\s*(?:[^\s()<>|;&]{0,64}/)?${SHELL_WORDS}(?![\w.-])`);
/** The cut for the input-redirection reading: RUN_CUT without `(` and `)`, so `bash <(echo …)` stays one piece. */
const RUN_CUT_IN = /[\n;|\x60]|(?<![<>])&(?!>)|\s-(?:exec|execdir|ok|okdir)\s/;
/** A piece (cut with `RUN_CUT_IN`) that a shell word, `source` or `.` is fed in: the hook's `feedsin` is the twin. */
const feedsIn = (piece: string): boolean => SHELL_IN.test(piece) || SHELL_OUT.test(piece);
/** Up to four wrapper commands before a program, each optionally path-qualified and followed by up to eight words that are
 *  a flag, an assignment or a duration (disjoint by first character; a flag takes no operand, so `sudo -u x …` is a residual). */
const RUN_WRAP = String.raw`(?:(?:\S*/)?(?:exec|eval|coproc|doas|env|time|nohup|command|sudo|nice|timeout|xargs|setsid|stdbuf|ionice|watch|${SHELL_WORDS})\s+(?:(?:-\S*|[A-Za-z_]\w*=\S*|\d[\d.]*[smhd]?)\s+){0,8}){0,4}`;
/** What follows a pipe, up to the next cut, when it is a shell and its flags or redirection words and nothing else (the
 *  program flag run's word shapes, disjoint by first character): its input comes from the pipe, `echo '…' | bash 2>/dev/null`.
 *  Tested on the text after a `|` or `|&` (`fedPipe`), so the text holds no `|` and each word is scanned once per segment. */
const SHELL_FED = new RegExp(String.raw`^(?:\s*#[^\n]*\n){0,8}` + RUN_LEAD0 + RUN_WRAP + String.raw`(?:\S*/)?${SHELL_WORDS}(?:\s+(?:-\S*|${RUN_RDW})){0,8}\s*(?=$|[\n;(\x60)]|(?<![<>])&(?!>)|\s-(?:exec|execdir|ok|okdir)\s)`);
/** Where the pipes of a raw command are, by one left-to-right scan (final fix 4, NB1 ruling). A `|` counts only OUTSIDE single
 *  quotes, double quotes (a backslash escapes the next character in them) and `$'…'` (the same); a backslash outside quotes
 *  skips the next character for quote purposes, and an escaped `|` still counts as a pipe (the safe direction). Outside quotes a
 *  `#` that starts a word (at the start, or after an unescaped blank, newline or one of `;&|()` outside quotes; a flag in the scan state, so `a\ #` starts none) is a comment to the next newline, quotes
 *  in it change nothing and a `|` in it still counts (a `#` misread as a comment start hides no pipe, except the crafted item
 *  below). `$'…'` opens only after
 *  an unescaped bare `$` (not the second `$` of `$$`). Inside single quotes and `$'…'` a `#`, `$(` and a backtick are literal.
 *  Once a `$(` or a backtick appears inside double quotes, nested quoting is not scoped and every later `|` counts. Once a `<<`
 *  that is not `<<<` appears outside quotes, quotes are no longer tracked and every later `|` counts. A quote still open at the
 *  end fails closed: every `|` counts. THIS SCAN IS AN ACCIDENT GUARD READ IN THE FAIL-CLOSED DIRECTION, NOT A BASH PARSER.
 *  Named and left open: heredoc bodies are not parsed (over-refusal), and nested quoting inside a substitution is read
 *  fail-closed, not parsed. One crafted input is NOT read fail-closed (review 5564, F6): a `#` glued to a substitution
 *  (`$(…)`, `$((…))`, `<(…)`, `>(…)`) is read as a comment start, though bash reads it as part of the word, and a comment line
 *  ending in a backslash is joined to the next line, though bash ends a comment at the newline; each lets a later quote desync
 *  the scan, so `echo $(true)#'<newline>' ; echo '<verb text>' | bash <newline>#'` answers nothing. Dropping `)` from the
 *  boundary set only flips the crafted case (a `)` that closes a subshell starts a comment, one that closes `$(…)` does not).
 *  Review 5574 (M2) measured the fix: a fail-closed clause, setting the fed flag on a comment-starting `#` right after a `)`,
 *  would close the four glued forms (`$(…)#`, `$((…))#`, `<(…)#`, `>(…)#`) but not the comment line that ends in a backslash;
 *  it is left for a follow-up, here and in the hook's `realpipes`. The hook's
 *  `realpipes` is the twin; the input is the text with backslash-newline already joined. */
const realPipes = (a: string): number[] => {
  const out: number[] = [];
  const all: number[] = [];
  let q = 0;
  let e = false;
  let f = false;
  let d: boolean = false;
  let h = false;
  let b = true; // a word boundary: the start, or just after an unescaped blank, newline or one of `;&|()` outside quotes
  for (let i = 0; i < a.length; i++) {
    const ch = a.charCodeAt(i);
    const nb = ((q === 0 && !e) || q === 4) && (ch === 32 || ch === 10 || ch === 9 || ch === 124 || ch === 59 || ch === 38 || ch === 40 || ch === 41);
    if (ch === 124) {
      all.push(i);
      if (f || q === 0 || q === 4) out.push(i);
    }
    if (h) continue;
    if (e) { e = false; d = false; }
    else if (q === 0) {
      const was: boolean = d;
      d = false;
      if (ch === 92) e = true;
      else if (ch === 39) q = was ? 3 : 1;
      else if (ch === 34) q = 2;
      else if (ch === 35 && b) q = 4;
      else if (ch === 60 && i > 0 && a.charCodeAt(i - 1) === 60 && a.charCodeAt(i + 1) !== 60 && (i < 2 || a.charCodeAt(i - 2) !== 60)) { h = true; f = true; }
      else if (ch === 36) d = !was;
    } else if (q === 1) {
      if (ch === 39) q = 0;
    } else if (q === 2) {
      if (ch === 92) e = true;
      else if (ch === 34) q = 0;
      else if (ch === 96 || (ch === 40 && i > 0 && a.charCodeAt(i - 1) === 36)) f = true;
    } else if (q === 4) {
      if (ch === 10) q = 0;
    } else if (ch === 92) e = true;
    else if (ch === 39) q = 0;
    b = nb;
  }
  return q >= 1 && q <= 3 ? all : out;
};
/** A shell fed by a pipe: some segment after a real pipe (`|` or `|&`, see `realPipes`) is a shell piece, and the segment before
 *  it has text on the last line of it (a pipe with nothing before it on its line feeds nothing; final fix 2 review, B2). The
 *  segments are the RAW text between real pipes, each read through `pruneNorm`, so a pipe inside a quoted argument (a Markdown
 *  table in a PR body) splits nothing. A backtick, newline, `(` or `;` before a shell word is no pipe. The hook's `fedpipe` is the twin. */
const fedPipe = (raw: string): boolean => {
  const t = raw.replace(/\\\n/g, '');
  const pipes = realPipes(t);
  const seg = (s: string, k: number): string => {
    const c = pruneNorm(s);
    return k > 0 && c.startsWith('&') ? c.slice(1) : c;
  };
  let prevRaw = '';
  let from = 0;
  for (let k = 0; k <= pipes.length; k++) {
    const end = k < pipes.length ? (pipes[k] as number) : t.length;
    const curRaw = t.slice(from, end);
    // every shell word holds an `h`, and quoting or escaping keeps it, so a segment with none is no shell: skip its reading
    if (k > 0 && curRaw.includes('h') && /[^\s][^\S\n]*$/.test(seg(prevRaw, k - 1)) && SHELL_FED.test(seg(curRaw, k))) return true;
    prevRaw = curRaw;
    from = end + 1;
  }
  return false;
};
const runsAtCommand = (lit: string, re: RegExp, any: RegExp) => (t: string): boolean => {
  const n = pruneNorm(t);
  if (!n.includes(lit)) return false;
  const pieces = n.split(RUN_CUT);
  return pieces.some((s) => re.test(s))
    || ((fedPipe(t) || n.split(RUN_CUT_IN).some(feedsIn)) && any.test(n));
};
/** The flag run after the program and after `sizing`: a flag, or a redirection word of the lead's shape (`>/tmp/log`,
 *  `2>&1`), up to 32 words (guards-fix-1, final review M3). The alternatives are disjoint by first character (`-` against a
 *  digit, `&`, `<` or `>`), a redirection target never starts with `&`, `<` or `>`, and `>&1` has one reading. */
const RUN_FLAGS = String.raw`(?:(?:-\S+|${RUN_RDW})\s+){0,32}`;
const RUN_CCRC = String.raw`(?:\S*/)?${NAMES('ccrc')}\s+${RUN_FLAGS}`;
/** A segment whose program is the terminal finish's script (`ccd/ccrc-setup`, effortless install wave 9, D-9454), bare or
 *  after a shell or any wrapper (`RUN_WRAP`, as the sizing script's row; final review I2), by any path: `ccrc setup` without
 *  its verb row, which the hook's `fmatch` refuses the same way (`SETUPRUN`). A read of the script is not a run. */
const SETUP_RUN = new RegExp(RUN_LEAD + RUN_WRAP + String.raw`(?:\S*/)?ccrc-setup(?![\w.-])`);
/** What each row reads over the whole normed text after a shell fed on stdin: the word edge, the program, flags, the tail. */
const WBA = String.raw`(?:^|[\s;&|()\x60'"=/<])`;   // WB, and `<`: `bash<<<'…'` leaves the program right after it
const SETUP_ANY = new RegExp(`${WBA}${NAMES('ccrc')}\\s+(?:-\\S+\\s+)*setup(?![\\w-])`);
const SIZING_ANY = new RegExp(`${WBA}${NAMES('ccrc')}\\s+(?:-\\S+\\s+){0,32}sizing\\s+(?:-\\S+\\s+){0,32}(?:apply(?![\\w-])|\\$)`);
const SIZING_SCRIPT_ANY = new RegExp(`${WBA}ccrc-sizing\\s+(?:-\\S+\\s+){0,32}(?:apply(?![\\w-])|\\$)`);
const SETUP_SCRIPT_ANY = new RegExp(`${WBA}ccrc-setup(?![\\w.-])`);
const runsSetupScript = runsAtCommand('ccrc-setup', SETUP_RUN, SETUP_SCRIPT_ANY);
/** `ccrc setup` (the verb), `ccrc sizing apply` (and its variable form `ccrc sizing $X`, which a quoted or assembled word
 *  could hide) and a direct run of `ccd/ccrc-sizing` with `apply` or an expansion: each read at the command position, after
 *  wrappers, by the shared reading above. Bare `ccrc sizing` and `ccrc sizing --json` only read and stay open. The hook's
 *  `SETUPV`, `SIZEV` and `SIZERUN` are the twins. */
const SETUP_VERB_RUN = new RegExp(RUN_LEAD + RUN_WRAP + RUN_CCRC + String.raw`setup(?![\w-])`);
const SIZING_VERB_RUN = new RegExp(RUN_LEAD + RUN_WRAP + RUN_CCRC + String.raw`sizing\s+${RUN_FLAGS}(?:apply(?![\w-])|\$)`);
const SIZING_SCRIPT_RUN = new RegExp(RUN_LEAD + RUN_WRAP + String.raw`(?:(?:source|\.)\s+(?:--\s+)?)?(?:\S*/)?ccrc-sizing\s+${RUN_FLAGS}(?:apply(?![\w-])|\$)`);

/** Every forbidden shape, matched anywhere in a Bash command's text (spec §6.5 "forbidden"). Each test is linear in
 *  the text's length (D-5299). */
export const FORBIDDEN_PATTERNS: readonly { readonly why: string; readonly test: (text: string) => boolean }[] = [
  ...FORBIDDEN_CCD_VERBS.map((v) => {
    const [first, ...rest] = v.split(' ');
    if (rest.length === 0) {
      const re = new RegExp(`${CCD_HEAD}${reEsc(first)}(?![\\w-])`);
      return { why: `ccd ${v}`, test: (t: string) => re.test(t) };
    }
    // `ccd ws-gc … --prune`: the verb, then any words of its segment, then the flag.
    const head = new RegExp(`${CCD_HEAD}${reEsc(first)}(?=\\s|$)`);
    const tail = g(rest.map((r) => String.raw`\s${reEsc(r)}(?![\w-])`).join(''));
    return { why: `ccd ${v}`, test: (t: string) => headBeforeTail(t, /[;&|]/, head, tail) };
  }),
  { why: 'git worktree prune', test: runsWorktreePrune },
  { why: 'a direct run of the account verb script', test: runsAccountOp },
  { why: 'a direct run of the setup script', test: runsSetupScript },
  { why: 'ccrc setup', test: runsAtCommand('setup', SETUP_VERB_RUN, SETUP_ANY) },
  { why: 'ccrc sizing apply', test: runsAtCommand('sizing', SIZING_VERB_RUN, SIZING_ANY) },
  { why: 'a direct run of the sizing script', test: runsAtCommand('ccrc-sizing', SIZING_SCRIPT_RUN, SIZING_SCRIPT_ANY) },
  ...[
    { why: 'tmux', re: new RegExp(`${WB}tmux(?=$|[\\s;&|)'"])`) },
    { why: 'a registry path', re: /\/\.(?:cc-sessions|cc-limits|ccrc)(?![\w.-])/ },
    { why: 'reboot or shutdown', re: new RegExp(`${WB}(?:reboot|shutdown|poweroff|halt)(?=$|[\\s;&|)'"])`) },
    // `rollout` joined (pool set B2, fix round 1): it forwards `--below-cap` and `--force --downgrade` to each box. An accident
    // guard, like every row here: a script file or another interpreter runs past it (CLAUDE.md's residuals).
    { why: 'ccrc update, rollback or rollout', re: new RegExp(`${WB}${NAMES('ccrc')}['"]?\\s+(?:-\\S+\\s+)*(?:update|rollback|rollout)(?![\\w-])`) },
    // D-6202 (spec §3.1): the account-management verbs are forbidden on every session's prompt, so no approval can
    // rule them; the hook's `fmatch` holds the same three rows (`ACCTV` is its copy of `ACCOUNT_DENY_SUBS`). Never a swap verb (the operator's Q8 ruling).
    ...ACCOUNT_DENY_SUBS.map((v) => ({
      why: `ccrc account ${v}`, re: new RegExp(`${WB}${NAMES('ccrc')}['"]?\\s+(?:-\\S+\\s+)*account\\s+(?:-\\S+\\s+)*${reEsc(v)}(?![\\w-])`),
    })),
    // Effortless install wave 9: the terminal finish signs Claude and GitHub in and sets the git identity, so it is the
    // operator's, forbidden on every session's prompt like the account verbs. Effortless install wave 3: `sizing apply`
    // writes `~/.ccrc/sized.env`, re-renders the session slice and reloads systemd, so it is the operator's like the update
    // verbs; bare `ccrc sizing` only reads and stays open. Both verbs, and the sizing script's direct run, are rows of the
    // command-position reading above (guards-fix-1), beside `runsSetupScript`; the hook's `fmatch` holds the twins.
    { why: 'ccd account-pane', re: new RegExp(`${CCD_HEAD}account-pane(?![\\w-])`) },
    { why: 'the ccd-account-auth helper', re: /(?:(?:^|[\s;&|()\x60'"=])|\/\.local\/bin\/)ccd-account-auth(?![\w.-])/ },
    { why: 'the approval surface', re: new RegExp(String.raw`(?:${NAMES('api')}|\$\{?API\}?)['"]?\s+(?:-\S+\s+)*approvals(?![\w-])|\/api\/approvals(?![\w-])|\/api\/questions\/approval-|approval-signing|approval-verify\.mjs`) },
    // D-5936: the workflow control verb is the operator's. Each segment tolerates one quote either side, as the row
    // above does, so a quote-split `".../workflows/$RUN"/control` still matches; no segment may hold a `/`, so the
    // match stays linear. Bash text and MCP string leaves only: any other tool naming it escalates (spec §4.5).
    { why: 'a workflow control', re: /\/api\/sessions\/['"]?[^/\s'"]+['"]?\/workflows\/['"]?[^/\s'"]+['"]?\/control(?![\w-])/ },
  ].map(({ why, re }) => ({ why, test: (t: string) => re.test(t) })),
  ...[
    { why: 'a session unit or the tmux scope', sep: /\n/,
      head: new RegExp(`${WB}(?:systemctl|systemd-run|kill|pkill|killall)(?![\\w-])`), tail: g('claude-session@|ccrc|tmux') },
    { why: 'an edit to a settings file, a hook or a CLAUDE.md', sep: /[\n;&|]/, head: new RegExp(WRITE_HEAD), tail: g(SENSITIVE_EDIT) },
    { why: 'a write to a Claude Code build or its launcher', sep: /[\n;&|]/, head: new RegExp(WRITE_HEAD), tail: g(CLAUDE_BUILD_PATH) },
    { why: 'printing a secret', sep: /[\n;&|]/,
      head: new RegExp(String.raw`${WB}(?:cat|head|tail|less|more|base64|xxd|strings|od|nl|bat)(?![\w-])`), tail: g(CREDENTIAL) },
  ].map(({ why, sep, head, tail }) => ({ why, test: (t: string) => headBeforeTail(t, sep, head, tail) })),
];

const isForbiddenText = (text: string): boolean => FORBIDDEN_PATTERNS.some((p) => p.test(text));

const PATH_FIELDS = ['file_path', 'path', 'notebook_path'] as const;
const EDIT_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const PATH_FORBIDDEN = /\/\.(?:cc-sessions|cc-limits|ccrc)(?![\w.-])|approval-signing|approval-verify\.mjs/;

function stringLeaves(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) stringLeaves(x, out);
  else if (v !== null && typeof v === 'object') for (const x of Object.values(v)) stringLeaves(x, out);
  return out;
}

/** A non-Bash tool is never `ordinary`; it is `forbidden` when it reaches a forbidden path. */
function nonBashClass(tool: string, input: Record<string, unknown>): ApprovalClass {
  if (tool.startsWith('mcp__') && stringLeaves(input).some(isForbiddenText)) return 'forbidden';
  for (const f of PATH_FIELDS) {
    const p = input[f];
    if (typeof p !== 'string') continue;
    if (PATH_FORBIDDEN.test(p)) return 'forbidden';
    if (EDIT_TOOLS.has(tool) && new RegExp(`(?:^|/)${SENSITIVE_EDIT}`).test(p)) return 'forbidden';
    if (EDIT_TOOLS.has(tool) && new RegExp(CLAUDE_BUILD_PATH).test(p)) return 'forbidden';
    if (tool === 'Read' && CREDENTIAL_RE.test(p)) return 'forbidden';
  }
  return 'escalate';
}

// ── the strict grammar (D-5360) ────────────────────────────────────────────

/** Any character past 7-bit ASCII (D-5360 round 8). */
const NON_ASCII = /[^\x00-\x7F]/;

/** Thrown anywhere below: the request is `escalate`. */
class Escalate extends Error {}
function esc(why: string): never { throw new Escalate(why); }

/** One piece of a word. A `var` is only ever a double-quoted `"$NAME"` / `"${NAME}"` of a user variable; a `tilde` is
 *  an unquoted `~` at the start of a word (or of an assignment's value); a `glob` is an unquoted `*`; a `mktemp` is
 *  `$(mktemp …)`, and only ever an assignment's whole value. */
type Seg =
  | { readonly k: 'lit'; readonly s: string; readonly q: boolean }
  | { readonly k: 'var'; readonly name: string }
  | { readonly k: 'tilde' }
  | { readonly k: 'glob' }
  | { readonly k: 'mktemp'; readonly args: readonly string[] };
type Word = readonly Seg[];
/** D-5360 round 6: `>`, `2>` and `&>` (to `/dev/null` only), and `dup`, which is `2>&1` alone. */
type RedirOp = '>' | '2>' | '&>' | 'dup';
type Tok =
  | { readonly t: 'word'; readonly w: Word }
  | { readonly t: 'op'; readonly v: ';' | '\n' | '&&' | '||' }
  | { readonly t: 'redir'; readonly op: RedirOp };

/** The characters a word may hold unquoted. Everything else unquoted (`$`, `` ` ``, `\`, `(`, `)`, `{`, `}`, `<`,
 *  `[`, `]`, `?`, `!`, `~` past the start, `&` alone, `^`, any non-ASCII byte) escalates. */
const SAFE_UNQUOTED = /^[A-Za-z0-9_./:=,+@%-]$/;
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const NAME_AT = /[A-Za-z_][A-Za-z0-9_]*/y;
const ASSIGN_HEAD = /^([A-Za-z_][A-Za-z0-9_]*)=$/;
const MKTEMP_WORD = /^[A-Za-z0-9_./-]+$/;

function lex(src: string): Tok[] {
  const toks: Tok[] = [];
  let w: Seg[] = [];
  let started = false;
  let i = 0;
  /** Adds literal text; `q` marks it quoted. D-5360 round 7: an empty QUOTED piece always stands, so a word that held
   *  any quoting keeps it: bash reads `D''=x` as a command named `D=x`, never an assignment, and `r''m` is no plain
   *  command name, and neither may the grammar read them as one. */
  const lit = (s: string, q: boolean): void => {
    const last = w[w.length - 1];
    if (last !== undefined && last.k === 'lit' && last.q === q) w[w.length - 1] = { k: 'lit', s: last.s + s, q };
    else if (s !== '' || q) w.push({ k: 'lit', s, q });
    started = true;
  };
  /** Nothing but empty quoted pieces so far: the next unquoted character is the word's first. */
  const atWordStart = (): boolean => w.every((sg) => sg.k === 'lit' && sg.s === '');
  const flush = (): void => { if (started) toks.push({ t: 'word', w }); w = []; started = false; };
  const boundary = (j: number): boolean => j >= src.length || ' \t\n;&|'.includes(src[j]);
  /** The word so far is exactly an unquoted `NAME=`: what follows is an assignment's value. */
  const atValueStart = (): boolean => w.length === 1 && w[0].k === 'lit' && !w[0].q && ASSIGN_HEAD.test(w[0].s);
  /** `$(mktemp …)` at `j` (pointing at `$`); returns the index after `)`. */
  const mktemp = (j: number): number => {
    const e = src.indexOf(')', j + 2);
    if (e < 0) esc('an unclosed $(');
    const parts = src.slice(j + 2, e).trim().split(/[ \t]+/);
    if (parts[0] !== 'mktemp' || !parts.slice(1).every((p) => MKTEMP_WORD.test(p))) esc('a command substitution other than mktemp');
    w.push({ k: 'mktemp', args: parts.slice(1) }); started = true;
    return e + 1;
  };

  while (i < src.length) {
    const c = src[i];
    if (c === "'") {
      const e = src.indexOf("'", i + 1);
      if (e < 0) esc('an unclosed quote');
      lit(src.slice(i + 1, e), true); i = e + 1; continue;
    }
    if (c === '"') {
      i++;
      if (src.startsWith('$(', i) && atValueStart()) {                      // X="$(mktemp -d)"
        i = mktemp(i);
        if (src[i] !== '"') esc('more than a mktemp in a quoted value');
        i++; continue;
      }
      let any = false;
      while (i < src.length && src[i] !== '"') {
        const d = src[i];
        any = true;
        if (d === '\\') {
          const n = src[i + 1];
          if (n === '\n' || n === undefined) esc('a backslash-newline in quotes');
          if ('$`"\\'.includes(n)) { lit(n, true); i += 2; continue; }
          lit('\\', true); i++; continue;
        }
        if (d === '`') esc('backticks');
        if (d === '$') {
          let name: string;
          if (src[i + 1] === '{') {
            const e = src.indexOf('}', i + 2);
            if (e < 0) esc('an unclosed ${');
            name = src.slice(i + 2, e);
            if (!NAME.test(name)) esc('a ${…} operator');
            i = e + 1;
          } else {
            NAME_AT.lastIndex = i + 1;
            const m = NAME_AT.exec(src);
            if (m === null) esc('a $ that is not a plain variable');
            name = m![0]; i += 1 + name.length;
          }
          if (!isUserVariable(name)) esc(`the shell's own variable ${name}`);
          w.push({ k: 'var', name }); started = true; continue;
        }
        lit(d, true); i++;
      }
      if (i >= src.length) esc('an unclosed quote');
      if (!any) lit('', true);
      i++; continue;
    }
    if (c === ' ' || c === '\t') { flush(); i++; continue; }
    if (c === '\n') { flush(); toks.push({ t: 'op', v: '\n' }); i++; continue; }
    if (c === '#' && !started) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === ';') { if (src[i + 1] === ';') esc(';;'); flush(); toks.push({ t: 'op', v: ';' }); i++; continue; }
    if (c === '&') {
      flush();
      if (src[i + 1] === '&') { toks.push({ t: 'op', v: '&&' }); i += 2; continue; }
      if (src[i + 1] === '>') {
        if (src[i + 2] === '>') esc('an appending redirect');
        toks.push({ t: 'redir', op: '&>' }); i += 2; continue;
      }
      esc('a background job');
    }
    if (c === '|') {
      flush();
      if (src[i + 1] === '|') { toks.push({ t: 'op', v: '||' }); i += 2; continue; }
      esc('a pipeline');
    }
    if (!started && c === '2' && src.startsWith('>&1', i + 1) && boundary(i + 4)) {
      toks.push({ t: 'redir', op: 'dup' }); i += 4; continue;                   // 2>&1, the one descriptor dup
    }
    if (!started && c === '2' && src[i + 1] === '>') {
      if (src[i + 2] === '>') esc('an appending redirect');
      toks.push({ t: 'redir', op: '2>' }); i += 2;
      if (src[i] === '&' || src[i] === '|' || src[i] === '(') esc('an unrecognised redirect');
      continue;
    }
    if (c === '>') {
      // A word of bare digits right before `>` is a descriptor (`3>`, `12>`), not an operand: not a shape.
      if (w.length === 1 && w[0].k === 'lit' && !w[0].q && /^[0-9]+$/.test(w[0].s)) esc('a numbered redirect');
      flush();
      const n = src[i + 1];
      if (n === '&' || n === '|' || n === '(') esc('an unrecognised redirect');
      if (n === '>') esc('an appending redirect');
      toks.push({ t: 'redir', op: '>' }); i++;
      continue;
    }
    if (c === '~') {
      if ((started && !atValueStart()) || !(src[i + 1] === '/' || boundary(i + 1))) esc('a ~ that is not a leading ~/');
      w.push({ k: 'tilde' }); started = true; i++; continue;
    }
    if (c === '*') { w.push({ k: 'glob' }); started = true; i++; continue; }
    // D-5360 round 7: zsh's EQUALS expansion turns a leading unquoted `=` (of a word, or of an assignment's value)
    // into a command's full path (`rm -f =claude`); bash leaves it alone. The grammar is bash's (plan Task 15 pins
    // the children's shell); this is defence in depth.
    if (c === '=' && (atWordStart() || atValueStart())) esc('a word or value that starts with an unquoted =');
    if (c === '$') {
      if (src[i + 1] === '(' && atValueStart()) { i = mktemp(i); continue; }   // X=$(mktemp -d)
      esc('an unquoted expansion');
    }
    if (!SAFE_UNQUOTED.test(c)) esc(`the unquoted character ${JSON.stringify(c)}`);
    lit(c, false); i++;
  }
  flush();
  return toks;
}

// ── the statement grammar ──────────────────────────────────────────────────

interface Redir { readonly op: RedirOp; readonly target: Word | null }
interface Assign { readonly name: string; readonly value: Word }
interface Simple { readonly words: readonly Word[]; readonly redirs: readonly Redir[]; readonly assign: Assign | null }
/** One statement: simple commands joined by `&&` and `||` (no pipeline: the lexer refuses `|`). */
interface AndOr { readonly cmds: readonly Simple[]; readonly ops: readonly ('&&' | '||')[] }

/** A word made of literal pieces only, as its text; `null` otherwise. */
const litText = (w: Word): string | null =>
  (w.every((s) => s.k === 'lit') ? w.map((s) => (s as { s: string }).s).join('') : null);

/** The statements, split on `;` and newlines; each an and-or list of simple commands. Nothing else: no pipeline, no
 *  subshell, no group, no compound command, no background job. */
function parse(toks: Tok[]): AndOr[] {
  let p = 0;
  const isOp = (v: string): boolean => { const t = toks[p]; return t !== undefined && t.t === 'op' && t.v === v; };
  const skipNl = (): void => { while (isOp('\n')) p++; };
  const simple = (): Simple => {
    const words: Word[] = []; const redirs: Redir[] = [];
    for (let t = toks[p]; t !== undefined && t.t !== 'op'; t = toks[p]) {
      p++;
      if (t.t === 'redir') {
        if (t.op === 'dup') { redirs.push({ op: 'dup', target: null }); continue; }
        const target = toks[p];
        if (target === undefined || target.t !== 'word') esc('a redirect with no target');
        p++; redirs.push({ op: t.op, target: (target as { w: Word }).w }); continue;
      }
      words.push(t.w);
    }
    if (words.length === 0) esc('an empty command');
    const head = words[0][0];
    const m = head.k === 'lit' && !head.q ? /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(head.s) : null;
    if (m === null) return { words, redirs, assign: null };
    if (words.length > 1 || redirs.length > 0) esc('an env-prefixed command, or an assignment with more');
    if (!isUserVariable(m[1])) esc(`an assignment to the shell's own variable ${m[1]}`);
    const rest = (head as { s: string }).s.slice(m[0].length);
    return { words: [], redirs, assign: { name: m[1], value: [...(rest === '' ? [] : [{ k: 'lit', s: rest, q: false } as const]), ...words[0].slice(1)] } };
  };
  const script: AndOr[] = [];
  for (;;) {
    while (isOp('\n') || isOp(';')) p++;
    if (p >= toks.length) break;
    const cmds = [simple()]; const ops: ('&&' | '||')[] = [];
    for (let t = toks[p]; t !== undefined && t.t === 'op' && (t.v === '&&' || t.v === '||'); t = toks[p]) {
      p++; ops.push(t.v); skipNl(); cmds.push(simple());
    }
    script.push({ cmds, ops });
    if (p < toks.length && !isOp(';') && !isOp('\n')) esc('unexpected syntax');
  }
  if (script.length === 0) esc('an empty command');
  return script;
}

// ── variables: assigned once, at the head of a statement ───────────────────

interface Var { readonly stmt: number; readonly values: readonly string[]; readonly mktemp: boolean }
interface At { readonly stmt: number; readonly elem: number }
type Vars = ReadonlyMap<string, Var>;

/** `mktemp`, `mktemp -d`, `mktemp -p <absolute dir inside a root>`, with `-q` allowed, and no template (a template
 *  without `-p` is relative to the working directory). The path it creates. */
function mktempPath(args: readonly string[], ctx: ApprovalCtx): string {
  let dir: string | null = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-d' || a === '-q' || a === '-dq' || a === '-qd') continue;
    if (a === '-p') {
      const d = args[++i] ?? esc('mktemp -p with no directory');
      if (!d.startsWith('/') || !isAbsNormal(d)) esc('a mktemp -p directory that is not absolute and normal');
      if (!insideRoots(d, ctx, false) || hasGit(d)) esc('mktemp -p outside the roots');
      if (agentPath(d)) esc('mktemp -p into an agent-instruction or hook directory');   // D-5360 round 7
      dir = d; continue;
    }
    esc(`the mktemp word ${a}`);
  }
  if (dir === null) {
    if (ctx.tmpRoot === null || !admissibleRoot(ctx.tmpRoot, ctx.home)) esc('no TMPDIR leaf');
    dir = ctx.tmpRoot;
  }
  return `${dir}/tmp.XXXXXXXXXX`;
}

/** Every assignment in the script. Each user variable is assigned at most once, by a standalone `NAME=value` that is
 *  the first element of its statement, in a statement joined by `&&` alone; its value is a literal (a leading `~/`
 *  allowed) or `$(mktemp …)`. */
function collectVars(script: readonly AndOr[], ctx: ApprovalCtx): Vars {
  const vars = new Map<string, Var>();
  script.forEach((ao, stmt) => ao.cmds.forEach((c, elem) => {
    if (c.assign === null) return;
    if (elem > 0) esc('an assignment after the start of a statement');
    if (ao.ops.some((o) => o !== '&&')) esc('an assignment heading a statement joined by ||');
    if (vars.has(c.assign.name)) esc(`${c.assign.name} assigned twice`);
    const v = c.assign.value;
    if (v.length === 1 && v[0].k === 'mktemp') { vars.set(c.assign.name, { stmt, values: [mktempPath(v[0].args, ctx)], mktemp: true }); return; }
    let text = '';
    v.forEach((sg, idx) => {
      if (sg.k === 'lit') text += sg.s;
      else if (sg.k === 'tilde' && idx === 0) text += ctx.home ?? esc('no home for ~');
      else esc('an assignment whose value is not a literal or a mktemp');
    });
    if (CREDENTIAL_RE.test(text)) esc('a credential path in an assignment');
    vars.set(c.assign.name, { stmt, values: [text], mktemp: false });
  }));
  return vars;
}

/** The values `$NAME` can have where it is used: a literal from any earlier statement or earlier in its own `&&`
 *  statement; a mktemp path earlier in its own `&&` statement (the `&&` proves it succeeded), or, from an earlier
 *  statement, that path or the empty string (a failed `mktemp` assigns nothing but the empty string). */
function valuesAt(name: string, at: At, vars: Vars): readonly string[] {
  const v = vars.get(name) ?? esc(`$${name} is not assigned in the command`);
  if (v.stmt === at.stmt && at.elem > 0) return v.values;
  if (v.stmt < at.stmt) return v.mktemp ? [...v.values, ''] : v.values;
  return esc(`$${name} is used before it is assigned`);
}

// ── words and paths ────────────────────────────────────────────────────────

const rootsOf = (ctx: ApprovalCtx): string[] =>
  [ctx.worktree, ctx.tmpRoot, ctx.scratch].filter((r): r is string => admissibleRoot(r, ctx.home));
const insideRoots = (p: string, ctx: ApprovalCtx, strict: boolean): boolean =>
  rootsOf(ctx).some((r) => (strict ? strictlyInside(p, r) : atOrInside(p, r)));
/** Any `.git` component, in any case (a case-insensitive filesystem reads `.GIT` as `.git`). */
const hasGit = (p: string): boolean => p.split('/').some((c) => c.toLowerCase() === '.git');
const wdKnown = (cwd: string | null, ctx: ApprovalCtx): cwd is string => cwd !== null && insideRoots(cwd, ctx, false);

/** A path's text from the working directory: absolute as it stands; relative only from a known directory inside a
 *  root. */
function resolvePath(text: string, cwd: string | null, ctx: ApprovalCtx): string {
  if (text.startsWith('/')) return path.posix.normalize(text).replace(/(.)\/$/, '$1');
  if (!wdKnown(cwd, ctx)) return esc('a relative path with no known working directory inside the roots');
  return path.posix.resolve(cwd, text);
}

interface Expanded { readonly text: string; readonly globs: readonly number[] }

/** Every value a word can take. A variable only at the very start, a `~` only at the very start, `*` anywhere (the
 *  caller decides whether a glob may stand), nothing else. */
function expandWord(w: Word, at: At, vars: Vars, ctx: ApprovalCtx): Expanded[] {
  let outs: { text: string; globs: number[] }[] = [{ text: '', globs: [] }];
  w.forEach((sg, idx) => {
    if (sg.k === 'mktemp') esc('a command substitution outside an assignment');
    if ((sg.k === 'var' || sg.k === 'tilde') && idx > 0) esc('an expansion after the start of a word');
    if (sg.k === 'var') { outs = valuesAt(sg.name, at, vars).map((v) => ({ text: v, globs: [] })); return; }
    const s = sg.k === 'tilde' ? (ctx.home ?? esc('no home for ~')) : sg.k === 'glob' ? '*' : sg.s;
    outs = outs.map((o) => ({
      text: o.text + s,
      globs: sg.k === 'glob' ? [...o.globs, o.text.length] : o.globs,
    }));
  });
  return outs;
}

/** D-5361: the credential match on what every word EXPANDS to, not only on the raw text, where quoting or a
 *  variable can split a path (`X=~/.s; cat "$X"sh/id_rsa`, `cat ~/'.ss'h/id_rsa`). */
function noCredential(c: Simple, at: At, vars: Vars, ctx: ApprovalCtx): void {
  for (const w of [...c.words.slice(1), ...c.redirs.flatMap((r) => (r.target === null ? [] : [r.target]))]) {
    for (const e of expandWord(w, at, vars, ctx)) if (CREDENTIAL_RE.test(e.text)) esc('a credential path');
  }
}

/** D-5360 round 6: the agent-instruction and hook files a target may never be, nor lie under, matched on every path
 *  component in any case: a child that writes or removes one changes what a later session is told or runs. It holds
 *  the forbidden class's `SENSITIVE_EDIT` names too (that class still catches `rm CLAUDE.md` first). `.git`, and so
 *  `.git/hooks/`, is `hasGit`'s. */
const AGENT_FILE_PARTS: ReadonlySet<string> = new Set(['claude.md', 'claude.local.md', 'agents.md', '.mcp.json', '.claude',
  '.husky', '.githooks', 'hooks', 'settings.json', 'settings.local.json', 'session-hook.sh',
  // round 7: other agents' instructions and plugin dirs, and the git files that change what git does in the tree.
  '.claude-plugin', 'gemini.md', '.cursor', '.cursorrules', 'copilot-instructions.md', '.gitattributes', '.gitmodules',
  // round 9: more agents' instruction files.
  'agent.md', '.windsurfrules', '.clinerules']);
const agentPath = (p: string): boolean => p.split('/').some((c) => AGENT_FILE_PARTS.has(c.toLowerCase()));
/** Whether an `rm` glob's leaf (its `*` the only wildcard) can match one of those names. A bare `*` is the directory's
 *  whole contents, the same lexical limit as `rm -rf <dir>` (which removes a `<dir>/CLAUDE.md` it cannot see), so
 *  only a leaf with a literal part (`*.md`, `CLAUDE*`, `hook*`) is judged: one that can match names it by shape. */
function globMatchesAgentFile(leaf: string): boolean {
  if (/^\*+$/.test(leaf)) return false;
  const re = new RegExp(`^${leaf.split('*').map(reEsc).join('.*')}$`, 'i');
  return [...AGENT_FILE_PARTS].some((n) => re.test(n));
}

/** A target that `rm`, `mkdir` or `touch` writes: strictly inside a root, never under `.git`, never an agent-instruction
 *  or hook file (`AGENT_FILE_PARTS`); a glob only in the last component (for `rm`), with its parent strictly inside a
 *  root and a leaf that can match neither `.git` nor one of those files. A whole-word `"$X"` that may be empty is
 *  harmless (`rm -rf ''` removes nothing). */
function checkTarget(w: Word, at: At, vars: Vars, ctx: ApprovalCtx, allowGlob: boolean): void {
  const wholeVar = w.length === 1 && w[0].k === 'var';
  for (const e of expandWord(w, at, vars, ctx)) {
    if (e.text === '') { if (wholeVar) continue; esc('an empty target'); }
    // D-5360 round 7: the kernel resolves a `..` from wherever the component before it really is, and an in-root
    // symlink that points inside the root (`server/node_modules/ccrc-agent -> ../../agent`) makes that differ from
    // the text. With no `..` in a write target, the text and the kernel agree except through a symlink that points
    // outside (the accepted limit). Literal, after a variable or leading: every `..` escalates.
    if (/(?:^|\/)\.\.(?:\/|$)/.test(e.text)) esc('a .. component in a write target');
    if (e.text.startsWith('-')) esc('a target that reads as an option');
    // D-5360 round 8: a target ending in `/` (or in a `/.` or `.` last component) follows a symlink to its target:
    // GNU `rm -rf ./link/` empties the directory the link points at, where `rm -rf ./link` only unlinks it.
    if (e.text.endsWith('/') || /(?:^|\/)\.$/.test(e.text)) esc('a target ending in / or /.');
    const lastSlash = e.text.lastIndexOf('/');
    if (e.globs.length > 0) {
      if (!allowGlob) esc('a glob in a target');
      if (e.globs.some((g) => g < lastSlash)) esc('a glob before the last path component');
      // round 7: a bare leaf `*…` with no directory can expand to a file named `-i`, read as an option.
      if (lastSlash < 0 && e.text.startsWith('*')) esc('a glob leaf that starts with * and has no ./ or directory');
      if (e.text.slice(lastSlash + 1).startsWith('.')) esc('a glob that can match .git');
      const parent = lastSlash < 0 ? '.' : (lastSlash === 0 ? '/' : e.text.slice(0, lastSlash));
      const pp = resolvePath(parent, ctx.cwd, ctx);
      if (!insideRoots(pp, ctx, true) || hasGit(pp)) esc('a glob whose parent is not strictly inside a root');
      if (agentPath(pp) || globMatchesAgentFile(e.text.slice(lastSlash + 1))) esc('a glob that can reach an agent-instruction or hook file');
      continue;
    }
    const p = resolvePath(e.text, ctx.cwd, ctx);
    if (!insideRoots(p, ctx, true)) esc('a target outside the roots');
    if (hasGit(p)) esc('a target under .git');
    if (agentPath(p)) esc('an agent-instruction or hook file');
  }
}

/** A command's options: `words` exactly; `letters` as one cluster (`-rf`). Nothing else that starts with `-` passes.
 *  `--` ends the options, and so does the first operand: an option-like word after it escalates (round 9). */
interface OptSpec {
  readonly words?: readonly string[];
  readonly letters?: string;
}

/** The operands, after every option word is matched against `spec`. */
function options(args: readonly Word[], spec: OptSpec, at: At, vars: Vars, ctx: ApprovalCtx): Word[] {
  const operands: Word[] = [];
  let dashdash = false;
  for (let i = 0; i < args.length; i++) {
    const w = args[i];
    const t = litText(w);
    // D-5360 round 9: options only before the first operand. BSD getopt (macOS rm, mkdir, touch) and GNU with
    // POSIXLY_CORRECT stop at the first operand, so a later `-p`, `-rf`, `--recursive` or `--` is a file name
    // resolved from the shell's real cwd, outside what this classifier resolves.
    if (operands.length > 0 && t !== null && (t === '--' || (t.length > 1 && t.startsWith('-')))) esc(`the option-like word ${t} after an operand`);
    if (!dashdash && t === '--') { dashdash = true; continue; }
    if (!dashdash && t !== null && t.length > 1 && t.startsWith('-')) {
      if (spec.words?.includes(t)) continue;
      if (spec.letters !== undefined && /^-[A-Za-z0-9]+$/.test(t) && [...t.slice(1)].every((ch) => spec.letters!.includes(ch))) continue;
      esc(`the option ${t}`);
    }
    if (!dashdash && t === null) for (const e of expandWord(w, at, vars, ctx)) if (e.text.startsWith('-')) esc('an expansion that reads as an option');
    operands.push(w);
  }
  return operands;
}

// ── the commands ───────────────────────────────────────────────────────────

/** The write commands of the grammar and their option words (D-5360 round 6: the measured cleanup writes only). */
const WRITES: Readonly<Record<string, OptSpec>> = {
  rm: { letters: 'rRf', words: ['--recursive', '--force'] },
  mkdir: { letters: 'p', words: ['--parents'] },
  touch: {},
};

/** The command word: one unquoted literal (a quoted or path-qualified name is not the grammar's). */
function commandName(w: Word): string {
  return w.length === 1 && w[0].k === 'lit' && !w[0].q ? w[0].s : esc('a command word that is not a plain name');
}

/** D-5360 round 6: the only redirects are `>/dev/null`, `2>/dev/null`, `&>/dev/null` and `2>&1`. */
function checkRedirs(c: Simple): void {
  for (const r of c.redirs) {
    if (r.target === null) continue;                                           // 2>&1
    if (litText(r.target) !== '/dev/null') esc('a redirect to anything but /dev/null');
  }
}

/** One simple command. Every read or inspection command escalates (D-5360 round 6), and so does every directory
 *  change (round 8): only the writes, an assignment, `true` and `:` are shapes. */
function simpleCommand(c: Simple, at: At, vars: Vars, ctx: ApprovalCtx): void {
  checkRedirs(c);
  if (c.assign !== null) return;                                              // judged by collectVars
  noCredential(c, at, vars, ctx);
  const name = commandName(c.words[0]);
  const args = c.words.slice(1);
  if (Object.prototype.hasOwnProperty.call(WRITES, name)) {
    const targets = options(args, WRITES[name], at, vars, ctx);
    if (targets.length === 0) esc(`${name} with no target`);
    for (const t of targets) checkTarget(t, at, vars, ctx, name === 'rm');
    return;
  }
  // D-5360 round 8: `cd`, `pushd` and `popd` are no shape. bash's `cd -L` falls back to a physical chdir when its
  // logical target is gone, and an earlier `rm` in the same statement can remove the in-root symlink the logical path
  // ran through (round 7's verifier: bash then ran two levels above where the text said, at `$HOME`). Every target
  // resolves from the request's trusted `cwd` only.
  if (name === 'cd' || name === 'pushd' || name === 'popd') esc(`${name}: a directory change is no shape`);
  if (name === 'true' || name === ':') {
    if (args.length) esc(`${name} with operands`);
    return;
  }
  esc(`the command ${name}: a read, an inspection or anything else outside the cleanup writes`);
}

/** The whole script: every statement, every element, in order. No element changes the working directory (round 8), so
 *  every relative target resolves from the request's `cwd`. */
function walk(script: readonly AndOr[], vars: Vars, ctx: ApprovalCtx): void {
  script.forEach((ao, stmt) => ao.cmds.forEach((c, elem) => simpleCommand(c, { stmt, elem }, vars, ctx)));
}

// ── the classifier ─────────────────────────────────────────────────────────

/** One request's class (spec §6.5). Default escalate: only a Bash command every token of which is one of the strict
 *  grammar's enumerated shapes (D-5360), inside the child's own roots, is `ordinary`. */
export function approvalClass(tool: string, input: Record<string, unknown>, rawCtx: ApprovalCtx): ApprovalClass {
  // D-5299: no regex runs on a request longer than the stored cap; it goes to the operator unread.
  if (stringLeaves(input).reduce((n, s) => n + s.length, 0) > APPROVAL_INPUT_MAX_BYTES) return 'escalate';
  if (tool !== 'Bash') return nonBashClass(tool, input);
  const command = input.command;
  if (typeof command !== 'string') return 'escalate';
  if (Buffer.byteLength(command, 'utf8') > APPROVAL_INPUT_MAX_BYTES) return 'escalate';
  if (isForbiddenText(command)) return 'forbidden';
  // D-5360 round 8: any non-ASCII character anywhere in the request escalates. macOS /bin/bash 3.2 reads a byte that
  // isalnum() accepts in a UTF-8 or Latin-1 locale as part of a `$NAME` (`"$Xú/etc"` expands an unset `$Xú`), and a
  // case-insensitive filesystem folds `ſ` to `s` (`AGENTſ.md` opens `AGENTS.md`).
  if (stringLeaves(input).some((s) => NON_ASCII.test(s))) return 'escalate';
  if (CREDENTIAL_RE.test(command)) return 'escalate';
  // D-5299: a cwd that is not absolute and normal is no known directory (`<wt>/../..` passed the prefix test).
  const ctx: ApprovalCtx = { ...rawCtx, cwd: rawCtx.cwd !== null && isAbsNormal(rawCtx.cwd) ? rawCtx.cwd : null };
  if (command.includes('\0')) return 'escalate';                                // bash cannot be handed a NUL
  try {
    const script = parse(lex(command));
    walk(script, collectVars(script, ctx), ctx);
    return 'ordinary';
  } catch {
    return 'escalate';                                                         // every doubt goes to the operator
  }
}

// ── the census's two facts (approvals plan 2026-11-18, §3.1 and Task 1.4; F7) ─────────────────────────────────

/** The plain Bash command a census fact reads, or `null`: the same ceilings `approvalClass` keeps before it parses
 *  (size, non-ASCII, a credential path, a NUL), so no fact is computed over a request the classifier left unread. */
function censusCommand(tool: string, input: Record<string, unknown>): string | null {
  if (tool !== 'Bash') return null;
  if (stringLeaves(input).reduce((n, s) => n + s.length, 0) > APPROVAL_INPUT_MAX_BYTES) return null;
  const command = input.command;
  if (typeof command !== 'string' || command.includes('\0')) return null;
  if (stringLeaves(input).some((s) => NON_ASCII.test(s)) || CREDENTIAL_RE.test(command)) return null;
  return command;
}

/** A request's statements' command words, in order, from the classifier's own statement list (`parse(lex(…))`): the
 *  plain command name of each simple command, and `=` for a standalone assignment. `null` when the command is not one
 *  the statement grammar can list (a pipeline, a substitution, a quoted command name, any other tool): the
 *  census keeps the words, never an operand. */
export function approvalCommandWords(tool: string, input: Record<string, unknown>): readonly string[] | null {
  const command = censusCommand(tool, input);
  if (command === null) return null;
  try {
    return parse(lex(command)).flatMap((ao) => ao.cmds.map((c) => (c.assign !== null ? '=' : commandName(c.words[0]))));
  } catch {
    return null;
  }
}

/**
 * `literalInRoot` (§3.1, F7): EVERY ARGUMENT IS A LITERAL PATH INSIDE A ROOT. Computed once, at mint, beside the class;
 * PR 6's family decider reuses it for its literal rule, so the census's gate and the family never disagree.
 *  - Bash only, and only a command the statement grammar lists (no pipeline, substitution or unquoted expansion).
 *  - No assignment and no redirect in any statement.
 *  - Every word after a command's name is a literal: no glob (`cat *`), no variable (`cat "$X"`), no `~` (`cat ~/x`).
 *  - A literal that starts with `-` is an option word, not a path, and stands as it is.
 *  - Every other literal has no `..` component and resolves, from the request's trusted `cwd` when relative, AT or
 *    inside one of the child's own roots (a read of the worktree itself is in it). Lexical, as the classifier is.
 * Any doubt is `false`. It never widens the class: it is a fact for the census, and a precondition PR 6 adds to.
 */
export function literalInRoot(tool: string, input: Record<string, unknown>, rawCtx: ApprovalCtx): boolean {
  const command = censusCommand(tool, input);
  if (command === null) return false;
  const ctx: ApprovalCtx = { ...rawCtx, cwd: rawCtx.cwd !== null && isAbsNormal(rawCtx.cwd) ? rawCtx.cwd : null };
  try {
    for (const ao of parse(lex(command))) {
      for (const c of ao.cmds) {
        if (c.assign !== null || c.redirs.length > 0) return false;
        commandName(c.words[0]);
        for (const w of c.words.slice(1)) {
          const t = litText(w);
          if (t === null) return false;
          if (t.startsWith('-')) continue;
          if (t === '' || /(?:^|\/)\.\.(?:\/|$)/.test(t)) return false;
          if (!insideRoots(resolvePath(t, ctx.cwd, ctx), ctx, false)) return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}
