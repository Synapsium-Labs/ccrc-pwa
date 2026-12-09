// `ccd/ccrc`'s install censuses against its own uninstall censuses, and
// against the fallback installer's placement census in `deploy/deploy.sh` —
// DERIVED FROM THE SOURCE ON EVERY SIDE, never from a list typed here.
//
// WHY THIS FILE EXISTS. `_uninst_tree_bins` and `_uninst_units` are hand-kept
// `rm -f` lists describing what `_inst_bins`, `_inst_graphify_engine` and
// `_inst_units` place. D-1347 is the shape this file closes: the install grew a
// name (`graphify`) and the removal list did not, and nothing noticed. Two later
// incidents usually counted with it are a DIFFERENT shape — D-2594 and the
// routing slice were the PROSE paragraph that counts the list going stale while
// the `rm -f` itself was right. This file reads commands, not prose, and does
// not catch that shape.
//
// It is not the first guard in server/test/ to compare two source-derived
// lists: `gen-wrappers.test.ts`'s D-93 case compares `_inst_bins`' placements
// against `TOOLCHAIN_EXECUTABLES`. It is the first over the UNINSTALL censuses.
//
// AND THE ID-SHAPED NAMES (spec §5 Pin 4). A name `_inst_bins` places that
// matches `WRAPPER_ID_RE` is a file the wrapper machinery could mistake for an
// account launcher, so it needs two declarations a dotted name does not:
// `deploy/gen-wrappers.mjs`'s `TOOLCHAIN_EXECUTABLES` (the orphan scan skips
// it) and `_uninst_wrappers`' exclusion `case` (the wrapper arm skips it, so
// `_uninst_tree_bins` owns it). `gen-wrappers.test.ts`' D-93 case derives one
// edge of that, placed ⊆ Set; D-3173 measured the Set carrying two names
// nothing placed while every case stayed green. The id-shaped describe below
// reads all three lists and requires them EQUAL. Its predicate is
// `WRAPPER_ID_RE`, read out of `ccd/ccrc-wrapper-shape` — the test
// `_uninst_wrappers` applies right after its `case`, which is what makes a
// name need the entry. That is NOT the dotted-name filter refused below: that
// filter would drop names from a census; this one selects the names a third
// list must carry. Two more lists ride the same describe. The roster reserves
// the GPT lane's command names as account ids in `GPT_TOOLCHAIN_ACCOUNT_IDS`,
// kept twice (`shared/roster.ts`, `shared/roster-json.mjs`): the two must be
// one set, and it must reserve every id-shaped name `_inst_bins` places behind
// its `!= server` gate. (`gen-accounts.test.ts`' mirror parity case also
// compares the two, as ordered lists of the text between commas. This reader
// compares them as sets of string literals, and it THROWS on a member that is
// not one.) And the name `shared/wrapper.mjs` makes every Codex
// launcher exec must be one of those. `ccgpt` is reserved there and placed
// nowhere, deliberately: on a live fleet box it is another repository's
// launcher (D-3478).
//
// AND THE RELEASE (spec §11). Every `$tree/<path>` source the four bodies
// below read must lie under `deploy/build-release.sh`'s `PATHSPEC`.
// `ccrc update` installs from the release tarball, and a file present in a
// checkout but absent from the tarball is an install that dies on every
// updated box (v0.0.2, D-3105). Tracked is necessary and not sufficient: the
// tarball is `git archive HEAD -- <PATHSPEC>`, not the index.
//
// AND AGAINST `deploy/deploy.sh`, THE FALLBACK. `ccrc rollout` is the deploy
// path and `deploy.sh` the fallback, and it keeps a THIRD hand-kept placement
// census: `install_atomic … .local/bin/<name>` for binaries, and a
// `_unit_atomic … ~/.config/systemd/user/<unit>` chain for unit files. It
// ships by whole-directory `rsync`, so a name `ccrc install` grew still reached
// the box's `~/ccrc` tree, was never PLACED, and the fallback deploy exited 0
// — the four GPT-lane names, until Plan 2b-1 Task 7. The last describe below
// compares ONE WAY, install ⊆ deploy, and that is a decision, not an
// oversight: `deploy.sh` also places `ccrc-api` (and placed `ccrc-models-probe`
// until Plan 3a, ruling R-C11), which `ccrc install` places nowhere — a
// PRE-EXISTING divergence between the two installers, known and outside this
// guard, which the reverse would red on.
//
// THE RULE IS NO SILENT DROPS. Every word this file reads that lands in a census
// directory either resolves to a name or FAILS THE SUITE, naming the word and the
// function. A name the extractor cannot read would otherwise vanish from BOTH
// sides at once, and a comparison of two sets missing the same name is green.
// So a placement or removal whose NAME comes from a `for` loop variable
// (`"$bin/$n"`, `"$dir/$u"`) THROWS rather than being evaluated: this file is
// not a bash interpreter, and a loud refusal ("spell it literally, or teach
// this extractor") is the right trade against growing one. Two exclusions are
// rules rather than accidents, stated where they apply in `census` below: a
// name spelled with `$$` is a per-process staging name, and a path with a `/`
// below the census directory is a drop-in inside a subdirectory. They are not
// the only drops: every bullet under STATED SCOPE below (and under READING
// `deploy/deploy.sh`) is a further one this file makes on purpose — a verb,
// body, quoting or spelling it does not read — named there rather than hidden.
//
// HOW A WORD IS READ. Comments are cut first, by one quote-aware pass per line
// (`scanLine`): an unquoted trailing comment goes, and a whole-line comment
// becomes a BLANK line — commenting a line out is the commonest way to
// disable it, and a commented-out removal must not count as a removal. A
// comment opens where bash opens one, at a WORD-INITIAL `#`: at line start, or
// after UNESCAPED whitespace or one of `;&|(<>` (measured, bash 5: `true;# x`
// and `a|# x` are comments; `$(echo a)#b` and `{#` are not, so `)` and `{` stay
// out; `\;#x`, `\ #x` and `\\#x` are not either — a backslash-escaped
// character is part of a word, so the `#` after it is too).
// Backslash continuations are then joined, and a join never crosses a second
// newline, so a continuation into a comment or a blank line ends the command
// exactly where bash ends it. A command is recognised by its name standing as a
// word outside quotes (start of line, whitespace, or one of `;&|{(!` before
// it), and its operands are read as shell words (double-quoted, bare, or
// concatenated), up to the first unquoted operator or redirection. A variable
// resolves through THE ENCLOSING FUNCTION'S OWN assignments only — the union of
// every value that function gives it, counting a `name=` only where it stands
// outside quotes — and `${ARR[n]}` through the single file-scope `ARR=(…)`
// declaration. `${ARR[@]}` is read as N names only when it IS the whole word
// (or `${ARR[@]/#/prefix}`); inside a larger word, or in an assignment value,
// it THROWS, because bash prefixes only the first element there and an
// assignment joins them into one string. `$HOME` is never substituted: it is
// the literal root of the bin census's directory. The unit census's directory
// has two spellings, both read: `$BOX_UNIT_DIR` and its non-Darwin value, taken
// from that global's own assignment in `ccd/ccrc`. There is deliberately no file-scope scalar fallback. Measured
// before it was deleted: it changed no result on the tree as it stands; it let
// one function's locals resolve inside another, which turned three real defects
// green; and it caught one spelling — a unit named through a file-scope global —
// which the no-silent-drops rule now refuses loudly instead.
//
// THE SHAPE IS `gen-wrappers.test.ts:86-112`'s, EXTENDED, AND NO LONGER
// BYTE-IDENTICAL. That precedent reads `_inst_bins` with one regex over literal
// `"$bin/<name>"` spellings, which is right for it: it needs only the names
// spelled that way today. This file must RESOLVE — a destination written
// `"${bin}/x"`, `"$dst"`, bare, or across a line continuation is still a
// placement — so it takes the destination argument of each `_inst_atomic` call
// and resolves it. What is deliberately NOT inherited is that precedent's
// `.filter((n) => !n.includes('.'))`: correct THERE (`gen-wrappers.mjs`'s
// `ID_RE` never matches a dotted name), a blind spot HERE. Three of the names
// this census must carry are dotted (`ccd-usage-sweep.py`, `ccgpt-proxy.py`,
// `ccgpt-usage.py`), and the filter would drop all three from both sides at
// once — a green that says nothing about exactly the names the GPT-lane plan
// added. Do not add it back.
//
// NO NAME OF THE SUBJECT IS TYPED IN THIS FILE'S CODE AS A CENSUS. Comments
// name some, to explain. The code types two, `ccd` and `ccrc`, as anti-vacuity
// anchors — the tool and its launcher, which the install places on every
// platform and every role — and reads the `BOX_UNIT_NAMES` anchors out of the
// array `ccd/ccrc` declares. The id-shaped describe feeds the real emitter one
// fixture account (`codex-a`, upstream `claude`), which is an input, not a
// census name. A third hand-kept copy of the census is the defect this guard
// exists to delete.
//
// AND THE SOURCES. The last describe reads the other argument of the same
// calls: every file `_inst_bins`, `_inst_units`, `_inst_files` and
// `_inst_units_darwin` copy OUT OF the placed tree (`"$tree/<path>"`, with
// `$role_unit` resolving to both its values), and every file `deploy.sh`'s
// `install_atomic` and `_unit_atomic` copy, must be TRACKED in this
// repository. `_inst_atomic` dies on a missing source by design, so a
// placement whose source no commit carries is an install that dies on every
// real tree — a release, `ccrc update`, a fresh checkout — while a fixture
// that stubs the file stays green. That is how D-3165's shape hid: two
// placements of files Plan 2b-2 has not written, green here and in the
// install suite, because the fixture tree stubbed both.
//
// STATED SCOPE — what this file does NOT read. Each is a declared limit, not a
// hidden one:
//   - Bodies. Placements are read from `_inst_bins` and `_inst_graphify_engine`
//     (bins) and `_inst_units` (units); removals from `_uninst_tree_bins` and
//     the systemd arm of `_uninst_units`. A placement made in any other function
//     — another install step, or a helper these call — is not read, and a
//     placement into any directory but the two census directories is not this
//     census's subject.
//   - Verbs. A placement is an `_inst_atomic` destination, or an `ln -s`
//     destination inside `_inst_graphify_engine` (and nowhere else). A removal
//     is an operand of `rm -f`, that exact flag word: `rm -rf` and `rm -fv` are
//     not read. `cp`, `install -m`, `mv`, `printf >` and redirection are not
//     read — so a link that reaches its final name by `mv` is not either.
//   - Quoting. Single quotes are read as if they were double quotes. Measured
//     when this was written: every one of the 69 `rm -f` lines in `ccd/ccrc`
//     double-quotes its operands, and none spells `rm -fv`.
//   - File-scope globals. With no scalar fallback, a word that STARTS with an
//     unresolved variable cannot be placed in a directory. On the placement
//     side that THROWS, because every placement those bodies make lands in a
//     census directory. On the removal side it is read as outside the census,
//     because `_uninst_tree_bins` legitimately removes four such words
//     (`$BOX_INSTALLED_FILE` and the node's three files) under `~/.ccrc`: so a
//     STALE removal spelled through a global is invisible to direction 2, and
//     a real placement whose only removal is spelled that way reds direction 1.
//   - Gates. Platform and role conditions are ignored on both sides: each
//     census is the union over every platform and role, as uninstall is.
//   - Directories. Drop-in directories (removed by `rm -rf`) and the files
//     inside them are excluded by the `/` rule, so a new drop-in directory that
//     is placed and never removed is not caught.
//   - Slicing. A function body ends at the first line after its signature that
//     is exactly `}` — not at a `}` that merely starts a longer line. Such a
//     line inside a function is already forbidden in writing, for this same
//     reason, by the paragraph above `_inst_shim` in `ccd/ccrc`.
//   - Darwin. `_inst_units_darwin`'s plist and `_uninst_units`' Darwin arm are
//     out of scope (that arm's names are computed by `_svc_label` at run time),
//     and so is the literal target `_uninst_tree_bins` checks the graphify link
//     against before removing it.
//   - The disable census reads literal `systemctl --user … disable --now` calls
//     only. `ccd/ccrc`'s `_svc_disable_now` helper, a separate stop-then-
//     disable, and `_uninst_codex_usage`'s per-INSTANCE disable of ccrc's
//     usage template (an instance name is built from an id at run time;
//     `ccrc-uninstall.test.ts` measures it) are not read, and a
//     system-manager `systemctl disable` (no `--user`) is not a user-unit
//     disable, so it does not count.
//   - Paths are normalised (`/./` and repeated `/` collapse, on both sides, so
//     `$bin/./x` is `x`), but `~/…` and a destination whose variable is bound
//     to the empty string are not read as names.
//   - `ln` is read in one form: its flags as one leading word containing `s`
//     (`-sfn`). `ln -f -s` and `ln --symbolic` are not read.
//   - A variable's values are a union over the whole function, not the value
//     it holds at the line that uses it: a removal through a variable that is
//     reassigned counts every value it was ever given.
//   - Brace expansion (`name.{timer,service}`) is read literally, and a loop
//     over a word-split variable (`for u in $list`) is read as one word.
//   - The disable loop is tracked as a flat stack of `for … do` / `done`
//     lines: a multi-line `while` nested inside it ends it early for this
//     reader.
//   - `arrayElements` reads the raw text between the parentheses: quoted
//     elements, comments and multi-line declarations are not understood.
//   - Every placed non-template unit is required in the `disable --now` loop. A
//     unit that must deliberately NOT be stopped (a slice) would red that case
//     — none exists; it would need its own rule when one does.
//   - Commands inside `echo` arguments and heredoc bodies are read as commands,
//     and a string or heredoc spanning lines is not modelled.
//   - `#` contexts the comment cut does not model, in both directions (measured,
//     bash 5). CUT here, not a comment to bash: a word-initial-looking `#`
//     inside `${…}` (`${v%%;#*}`), inside a `[[ … =~ … ]]` regex (`=~ (#)`),
//     or inside `(( … ))` — the rest of that line is invisible to this reader,
//     so a call hidden there is an escape. NOT cut, a comment to bash: a `#`
//     right after a subshell's or a case pattern's closing `)` (`(cd x)# …`,
//     `a)# …`) — `)` stays out of the opening set so that `$(…)#` is not cut —
//     so a call written in such a comment is read as made (a phantom `rm -f`
//     there would mask an orphan). Measured when written: none of the four
//     occurs in `ccd/ccrc` or `deploy/deploy.sh`.
//   - The id-shaped names. `TOOLCHAIN_EXECUTABLES` and both
//     `GPT_TOOLCHAIN_ACCOUNT_IDS` are read as the string literals between the
//     brackets of their ONE `const … = new Set([…]);`, comments cut; anything
//     else there (a spread, an identifier) THROWS. `_uninst_wrappers`' `case`
//     is read from its ONE `case "$name" in …) continue ;; esac` line, split
//     on `|`; a glob, quote or variable there THROWS. The GPT-lane gate is the
//     ONE `if [ "$INST_ROLE" != server ]; then` line in `_inst_bins` up to the
//     first `fi`, and a nested block inside it THROWS. `_inst_graphify_engine`'s
//     link is not on the Pin 4 side: that pin names `_inst_bins`.
//   - The release. `PATHSPEC` is read from its ONE `PATHSPEC=(…)` assignment,
//     as bare words. The conditional `PATHSPEC+=("$pkg/scripts")` arm is NOT
//     read, so a source under a package's `scripts/` reds here by design —
//     none does, measured when written. Build artifacts `_inst_tree` checks for
//     (`server/dist`, …) are not `$tree/` sources of these bodies.
//
// READING `deploy/deploy.sh`. The same machinery — `scanLine`, `calls`,
// `argAt`, `census` and its normalisation — and where that file's shape makes
// a rule above inapplicable, the rule it gets instead:
//   - Read lazily. The deploy.sh cases read the file on first use
//     (`deployText`), never at import, so a tree without it reds those cases
//     alone and the ccd/ccrc describe still reports its own verdicts.
//   - Remote scripts. Its unit chain and its enables live inside single-quoted
//     assignments (`AGENT_BUILD_CMD='…'` and its siblings) that span lines and
//     are run on the box by ssh. Read a line at a time, as above, such a string
//     is code on every line but its first — and on NONE of them when that first
//     line ends in `\`, because the join carries the open quote along. So an
//     assignment whose single quote is still open at the end of its line is
//     UNWRAPPED: its `NAME='` goes, and its lines up to the next `'` are read as
//     code, which on the box they are. The rest of the closing line is the
//     assignment's local tail (the server lane's health URL) and is not read.
//     Unwrapping is for those `NAME='…'` assignments only: an INLINE ssh
//     argument — double-quoted, or single-quoted on one line
//     (`"${SSH[@]}" "$BOX" '…'`) — is read under the per-line model, where its
//     commands sit inside quotes and are not read as calls.
//   - No silent drops, AT THE VERB. Those limits could lose a call without a
//     word, so every mention of `install_atomic` and `_unit_atomic` (their
//     definitions aside) and of the words `enable` and `reenable` in the file's
//     code, comments cut, must be one this reader reads as a call, or the suite
//     fails naming each line where the two disagree. So a verb in an inline ssh
//     argument reds BY DESIGN — a declared FALSE red for a legitimate call
//     there (move it into a remote-script assignment), the intended red for a
//     hidden one — and so does the bare word in prose inside a quoted string
//     (an echo message, a remedy). The count is compared line group by line
//     group, not only in total, and mentions are counted on each line's
//     DEQUOTED form (quotes and backslash escapes removed, as bash removes
//     them), so `en""able` and `en\able` count as `enable`: an unread mention
//     cannot be balanced by a read call spelled so the count misses it, within
//     a group or across groups. Measured when written: every `enable` in the
//     file's code is a `systemctl` operand, and no `reenable` appears.
//   - Known FALSE reds, each loud and each by design rather than modelled: a
//     `systemctl` spelled by absolute path (`/usr/bin/systemctl`) is not read
//     as the command; a remote-script assignment spelled `export NAME='…'` is
//     not unwrapped; a placement or enable through a loop variable or any
//     other `$` throws (Resolution, below).
//   - Resolution: NONE. Its placements sit at the top level of its two lanes,
//     not in functions (the launcher's, inside the helper both lanes call, is
//     spelled literally), so the enclosing-function rule has no function to
//     read, and the no-scalar-fallback rule above forbids reading file scope.
//     Every destination is taken as spelled: a `$` in one under a census
//     directory throws through `census`, and an array reference throws before
//     `resolveWord` could look it up in `ccd/ccrc`, the one file it reads
//     arrays from.
//   - Directories, typed as `BIN_DIR` is. `install_atomic`'s destination is
//     HOME-relative by its own contract (`.local/bin`, and `~/.local/bin`, the
//     same directory as the box's shell would spell it); `_unit_atomic`'s is
//     expanded on the box (`~/.config/systemd/user`, and
//     `$HOME/.config/systemd/user`, the spelling its `\x2d` drop-ins use).
//     Only `.local/bin`, `~/.config/…` and `$HOME/.config/…` are in use.
//   - Lanes. The file is read WHOLE — both lanes and every helper, called or
//     not — which is the Gates rule above: its two lanes ARE its role gate, and
//     each side of the comparison is the union over roles. Measured: the
//     launcher is placed only inside that helper and `ccrc.service` only in the
//     server lane, so a reading of the agent lane alone reds on both. The union
//     cannot see a ROLE mismatch: a unit `ccrc install` places only on the fleet
//     role and `deploy.sh` only in its server lane would pass.
//   - Destinations only, and text rather than execution. A placement's SOURCE
//     and MODE are not read (`install_atomic ccd/<other> .local/bin/<name> 644`
//     passes), and the STATED SCOPE rules above hold here too: a call behind a
//     gate that never fires, after an `exit` or a `return`, in a helper nothing
//     calls, or inside a heredoc used as a block comment still counts as made.
//   - graphify. `_inst_graphify_engine` is not on the install side of this
//     comparison, by function rather than by name: `deploy.sh` never builds the
//     venv that function's link points into — it leaves the whole engine step
//     to `ccrc install`, and runs its graphify skill installer only where
//     `~/.ccrc/graphify.pin` already exists — so a fallback that placed the
//     link would place a dangling one.
//   - Enables: every operand after `enable` or `reenable` (the same effect) in
//     a `systemctl` call, `--user` or not; one carrying a `$` throws. NOT read,
//     and so not refused: operands fed through `xargs`, `systemctl add-wants`,
//     a hand-made `*.wants/` symlink, `systemctl start` (which runs an instance
//     for this boot without enabling it), an operand after a mid-command
//     redirect (`enable --now 2>/dev/null x@y.timer`: argument reading stops at
//     the redirect), and an escaped `@` (`x\@y.timer`, read with its backslash).
//
// READING THE SOURCES (the last describe). The same machinery again, and:
//   - Bodies. In `ccd/ccrc`, the SOURCE argument of each `_inst_atomic` call in
//     the four functions named above. Other install steps copy out of the tree
//     too (`_inst_skills` through a loop variable, `_inst_graph_noise`,
//     `_inst_graphify_skill`, `_inst_stamp_shipped`, `_exp_ddns_units`) and are
//     not read. In `deploy.sh`, the first argument of every `install_atomic`
//     and `_unit_atomic` call, under the same no-silent-drops rule at the verb.
//   - What a source must be. In `ccd/ccrc`, it resolves under `$BOX_TREE_DIR/`
//     (the function binds `tree` to exactly that, or binds no `tree` at all), or
//     it carries `$$` — a per-process staging file the function generated in
//     that run (the launcher, the Darwin plist). In `deploy.sh`, it is a path
//     relative to the checkout (`install_atomic`, which runs from the repository
//     root) or under `~/ccrc/` (`_unit_atomic`, on the box, out of the tree the
//     rsync landed), or it is ONE variable the file assigns `"$(mktemp)"` — a
//     file the script generates (the stamp, the launcher, `accounts.sh`).
//     Anything else THROWS, naming the word: no silent drops.
//   - Tracked means listed by `git ls-files`: the index, which is HEAD on a
//     clean checkout (CI). On a working box a file `git add`ed but not yet
//     committed counts too. The case refuses to run, rather than pass, when
//     `git ls-files` fails.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateWrapperBody } from '../../shared/wrapper.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const CCRC_PATH = path.resolve(here, '..', '..', 'ccd', 'ccrc');
const CCRC = readFileSync(CCRC_PATH, 'utf8');
const DEPLOY_PATH = path.resolve(here, '..', '..', 'deploy', 'deploy.sh');
let deployCache: string | undefined;
/** deploy.sh's text, read on FIRST USE and then kept — never at import, so a
 *  tree without the file reds the deploy.sh cases alone, by their own ENOENT,
 *  and the ccd/ccrc describe above them still reports its own verdicts. */
function deployText(): string {
  deployCache ??= readFileSync(DEPLOY_PATH, 'utf8');
  return deployCache;
}

/** The bin census's directory, as `ccd/ccrc` spells it. `$HOME` is never
 *  substituted, so this stays a literal root. */
const BIN_DIR = '$HOME/.local/bin';
/** The unit census's directory as `_inst_units` and `_uninst_units` bind `dir`
 *  to it (`bindsExactlyOnce` proves it): a file-scope global, and file-scope
 *  scalars are not resolved, so it stays a literal root. `unitDirs` adds its
 *  second spelling. */
const UNIT_DIR = '$BOX_UNIT_DIR';

/**
 * The unit census's directory in BOTH spellings `ccd/ccrc` can use: the global,
 * and that global's non-Darwin value, READ from its own assignment — never
 * typed here. A unit placed or removed at the expanded path is the same file,
 * and a census keyed on one spelling would neither count nor refuse it. The
 * Darwin value stays out, as the Darwin arms do (header).
 */
function unitDirs(): string[] {
  const m = [...CCRC.matchAll(/^if \[ "\$CCD_OS" = darwin \]; then\n  BOX_UNIT_DIR="[^"]*"\nelse\n  BOX_UNIT_DIR="([^"]*)"\nfi$/gm)];
  if (m.length !== 1) {
    throw new Error(
      'install-census.test.ts: expected exactly one `if [ "$CCD_OS" = darwin ]; then BOX_UNIT_DIR=… else '
      + `BOX_UNIT_DIR="…" fi\` block in ${CCRC_PATH}, found ${m.length} — this extractor has gone stale.`,
    );
  }
  return [UNIT_DIR, m[0]![1]!];
}

type Local = Map<string, Set<string>>;

// ── reading `ccd/ccrc` ────────────────────────────────────────────────────

/** One top-level function's body: `name() {` to the first line that is exactly `}`,
 *  with COMMENTS CUT before anything reads it — each line through `scanLine`,
 *  so an unquoted trailing comment goes, and a whole-line comment becomes a
 *  BLANK line rather than vanishing: removing the line would let a backslash
 *  continuation above it run on into the lines below, where bash ends it. */
function fnBody(name: string): string {
  const sig = `\n${name}() {`;
  const count = CCRC.split(sig).length - 1;
  if (count !== 1) {
    throw new Error(
      `install-census.test.ts: expected exactly one \`${name}() {\` in ${CCRC_PATH}, found ${count}. `
      + 'This extractor has gone stale — re-point it at wherever that function now lives. Do NOT '
      + 'retype the census here.',
    );
  }
  const i = CCRC.indexOf(sig);
  const j = CCRC.indexOf('\n}\n', i + sig.length);
  if (j < 0) throw new Error(`install-census.test.ts: \`${name}\` has no closing brace in column 0 — extractor stale`);
  return CCRC.slice(i + sig.length, j).split('\n').map((l) => scanLine(l).code).join('\n');
}

/** Continuation lines joined, so a `rm -f … \` spanning six lines is one line.
 *  A join eats only the indentation after the newline, never a second newline:
 *  a continuation into a blank line (a blank one, or a comment `fnBody` cut to
 *  its indentation) ends the command there, exactly as bash ends it. */
function logicalLines(body: string): string[] {
  return body.replace(/\\\n[ \t]*/g, ' ').split('\n');
}

/**
 * THE ONE QUOTE-AWARE PASS over a line. It tracks single- and double-quote
 * state and returns (a) the line with an UNQUOTED trailing comment cut — a `#`
 * that starts a word (line start, or after an UNESCAPED, unquoted whitespace or
 * one of `;&|(<>`), outside quotes, as bash has it (header) — and (b) for each
 * offset of what is left, whether it sits outside quotes. `fnBody` uses (a);
 * command recognition and `assignments` use (b), so a diagnostic
 * `echo "dir=$dir"` is not a second binding. One line at a time: a string
 * spanning lines, a heredoc body and an `echo`'s arguments are not modelled,
 * and neither are the `#` contexts STATED SCOPE lists (header).
 *
 * `opens` is whether the NEXT character starts a word. A backslash-escaped
 * character never opens one: `\;` is a literal `;` inside a word, so the `#`
 * after it is inside that word too (`echo \;#x` prints `;#x`).
 */
function scanLine(line: string): { code: string; outside: boolean[] } {
  const outside: boolean[] = [];
  let dq = false;
  let sq = false;
  let opens = true;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    const top = !dq && !sq;
    if (top && c === '#' && opens) return { code: line.slice(0, i), outside };
    outside.push(top);
    if (sq) { if (c === "'") sq = false; opens = false; continue; }
    if (c === '\\') { outside.push(top); i++; opens = false; continue; }
    if (c === '"') dq = !dq; else if (c === "'" && !dq) sq = true;
    opens = top && /[\s;&|(<>]/.test(c);
  }
  return { code: line, outside };
}

/**
 * Every value each name is assigned in a function body. A MULTIMAP — the union
 * of every value, whatever gate it sits under — because `role_unit` is assigned
 * twice in `_inst_units` (`ccrc.service`, then `ccrc-agent.service` under the
 * fleet gate) and BOTH are placements. Quoted and bare forms both.
 *
 * A TEXT SCAN, NOT A PARSE, with one guard: a `name=` counts only where it
 * stands OUTSIDE quotes (`scanLine`), so `echo "dir=$dir"` is no binding. A
 * `name=value` inside a `$(…)` still counts, and a quoted value is cut at its
 * first inner quote — harmless for the names this file resolves, and `bin` and
 * `dir`, whose extra values would matter, must be bound exactly once.
 */
function assignments(body: string): Local {
  const out: Local = new Map();
  for (const line of logicalLines(body)) {
    const { outside } = scanLine(line);
    for (const m of line.matchAll(/(?:^|\s)([A-Za-z_][A-Za-z0-9_]*)=(?:"([^"]*)"|([^\s;"'|&()]+))/g)) {
      const name = m[1]!;
      const value = m[2] !== undefined ? m[2] : m[3];
      if (value === undefined || !outside[m.index! + m[0].indexOf(name)]) continue;
      let set = out.get(name);
      if (set === undefined) { set = new Set(); out.set(name, set); }
      set.add(value);
    }
  }
  return out;
}

/** The elements of the one file-scope `NAME=(a b c)` declaration. */
function arrayElements(name: string): string[] {
  const all = [...CCRC.matchAll(new RegExp(`^${name}=\\(([^)]*)\\)`, 'gm'))];
  if (all.length === 0) {
    throw new Error(
      `install-census.test.ts: \${${name}[…]} names no file-scope \`${name}=(…)\` array in ${CCRC_PATH}. `
      + 'One of two: it is a FUNCTION-LOCAL array, which this census does not resolve (it reads only '
      + 'file-scope `NAME=(…)` arrays) — spell the elements literally; or the file-scope array it names '
      + 'was RENAMED or REMOVED — re-point the reference (or this extractor) at wherever it now lives.',
    );
  }
  if (all.length !== 1) {
    throw new Error(
      `install-census.test.ts: expected exactly one \`${name}=(…)\` declaration in ${CCRC_PATH}, `
      + `found ${all.length} — this extractor has gone stale.`,
    );
  }
  return all[0]![1]!.trim().split(/\s+/);
}

/**
 * A binding this file scopes a census by must have EXACTLY ONE value. `.has()`
 * alone would pass a function that also rebinds `bin` or `dir` under some gate
 * — which sends every placement under that gate to a directory the uninstall
 * never touches, while the census still reads them as the one it does.
 */
function bindsExactlyOnce(fn: string, local: Local, name: string, value: string): void {
  const bound = local.get(name);
  if (bound === undefined || bound.size !== 1 || !bound.has(value)) {
    throw new Error(
      `install-census.test.ts: ${fn} must bind \`${name}="${value}"\` and nothing else, and it binds `
      + `${bound === undefined ? 'nothing this scan can see' : [...bound].map((v) => `"${v}"`).join(', ')}. `
      + `The census this file reads out of ${fn} is scoped by that binding, so it is unproven — `
      + 're-derive it before trusting this suite.',
    );
  }
}

const REF = /\$(?:\{([A-Za-z_][A-Za-z0-9_]*)(?:\[([0-9]+)\])?\}|([A-Za-z_][A-Za-z0-9_]*))/g;
const MAX_DEPTH = 4;

/**
 * Every concrete string a shell word may denote. `$name` and `${name}` resolve
 * through `local` (the enclosing function's own assignments); `${ARR[n]}` and
 * `${ARR[@]}` through `arrayElements` — `${ARR[@]}` ONLY when it is the whole
 * word (or `${ARR[@]/#/prefix}`): inside a larger word bash prefixes only the
 * first element, and in an assignment it joins them into one string, so
 * either THROWS rather than being read as a set.
 *
 * `$HOME`, an unbound name, and anything
 * past `MAX_DEPTH` are KEPT AS WRITTEN — so `census` sees the `$` and refuses —
 * with `${name}` normalised to `$name` where that means the same thing, so a
 * brace spelling cannot step outside a prefix match.
 *
 * THIS IS HOW THE ROW WHERE NEITHER SIDE IS A LITERAL IS READ. `_inst_units`
 * writes `"$dir/$role_unit"` and `_uninst_units` writes
 * `"$dir/${BOX_UNIT_NAMES[0]}"` and `[1]`: the same two units, spelled two ways,
 * both resolvable from `ccd/ccrc`'s own text.
 */
function resolveWord(word: string, local: Local, depth = 0): Set<string> {
  if (/\$\{[A-Za-z_][A-Za-z0-9_]*\[@\]/.test(word)) {
    const whole = depth === 0 ? /^\$\{([A-Za-z_][A-Za-z0-9_]*)\[@\](?:\/#\/([^}]*))?\}$/.exec(word) : null;
    if (whole === null) {
      throw new Error(`install-census.test.ts: "${word}" expands \${…[@]} ${depth === 0
        ? 'inside a larger word: bash prefixes only the first element; index each element or use ${ARR[@]/#/prefix}'
        : 'in an assignment value: bash joins the elements into one string there; index each element'}`);
    }
    return new Set(arrayElements(whole[1]!).flatMap((el) => [...resolveWord((whole[2] ?? '') + el, local, depth + 1)]));
  }
  let outs = [''];
  let last = 0;
  for (const m of word.matchAll(REF)) {
    const lit = word.slice(last, m.index!);
    last = m.index! + m[0].length;
    const name = (m[1] ?? m[3])!;
    const index = m[2];
    let alts: string[];
    if (index !== undefined) {
      const el = arrayElements(name)[Number(index)];
      alts = el === undefined ? [m[0]] : [el];
    } else {
      const values = name === 'HOME' || depth >= MAX_DEPTH ? undefined : local.get(name);
      if (values === undefined) {
        alts = [/[A-Za-z0-9_]/.test(word.charAt(last)) ? m[0] : `$${name}`];
      } else {
        alts = [...values].flatMap((v) => [...resolveWord(v, local, depth + 1)]);
      }
    }
    outs = outs.flatMap((o) => alts.map((a) => o + lit + a));
  }
  const tail = word.slice(last);
  return new Set(outs.map((o) => o + tail));
}

/** The argument text of a simple command starting at `from`: up to its first
 *  unquoted operator or redirection (comments are already cut, by `fnBody`).
 *  A redirection's fd digit (`2>/dev/null`) is dropped with it. */
function argText(line: string, from: number): string {
  let dq = false;
  let sq = false;
  let i = from;
  for (; i < line.length; i++) {
    const c = line[i]!;
    if (sq) { if (c === "'") sq = false; continue; }
    if (c === '\\') { i++; continue; }
    if (dq) { if (c === '"') dq = false; continue; }
    if (c === '"') { dq = true; continue; }
    if (c === "'") { sq = true; continue; }
    if (';&|<>)'.includes(c)) break;
  }
  return line.slice(from, i).replace(/\s\d+$/, '');
}

/** Shell words, quotes removed: double-quoted, single-quoted and bare runs,
 *  concatenated where nothing separates them. */
function shellWords(text: string): string[] {
  return [...text.matchAll(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g)].map((m) => m[0].replace(/["']/g, ''));
}

/** The argument words of every call of `cmd` in `body` made at command
 *  position, outside quotes. */
function calls(body: string, cmd: string): string[][] {
  const re = new RegExp(`(?:^|[\\s;&|{(!])${cmd}(?=\\s|$)`, 'g');
  const out: string[][] = [];
  for (const line of logicalLines(body)) {
    const { outside } = scanLine(line);
    for (const m of line.matchAll(re)) {
      const end = m.index! + m[0].length;
      if (!outside[end - cmd.length]) continue;
      out.push(shellWords(argText(line, end)));
    }
  }
  return out;
}

/** Operands after the options, `--` ending them. */
function operands(args: string[]): string[] {
  let i = 0;
  while (i < args.length && args[i]!.startsWith('-')) {
    i++;
    if (args[i - 1] === '--') break;
  }
  return args.slice(i);
}

/**
 * The names under any of `dirs` that `words` denote (`dir` below is whichever
 * of them the resolution starts with).
 *
 * Every word is resolved, and every resolution is either a name or a decision
 * stated here — never a silent drop:
 *   - under `dir/` with a leaf that still carries a `$`: THROWS. The leaf did
 *     not resolve from the function's own text — a loop variable, an unbound
 *     local, a command substitution.
 *   - under `dir/` with a leaf spelled with `$$`: a PER-PROCESS STAGING NAME.
 *     `$$` is the shell's PID, so the name cannot outlive the run that made it;
 *     `_inst_graphify_engine` stages its link swap at
 *     `$HOME/.local/bin/.graphify.tmp.$$` and `mv`s it onto the real name.
 *     Excluded by THIS rule, and only this one.
 *   - under `dir/` with a `/` left in the leaf: a file inside a subdirectory —
 *     a drop-in, such as `claude-session@.service.d/limits.conf`, whose
 *     directory the uninstall removes with `rm -rf`. Directories are out of
 *     scope (header), and so are the files in them.
 *   - not under `dir/`, but starting with an unresolved variable: nobody can
 *     say where it lands. A PLACEMENT throws (every placement these bodies make
 *     lands in a census directory); a REMOVAL is outside the census (header).
 *   - otherwise, not under `dir/`: somewhere else, and not this census's
 *     subject — `_uninst_tree_bins`' `~/.ccrc` files, the graphify link's
 *     target inside the venv.
 */
function census(fn: string, kind: 'placement' | 'removal', words: string[], dirs: string[], local: Local): Set<string> {
  const out = new Set<string>();
  const refuse = (word: string, why: string): never => {
    throw new Error(
      `install-census.test.ts: unresolvable ${kind} "${word}" in ${fn}: ${why}. Spell it literally, or `
      + 'teach this extractor — a name it cannot read would vanish from both sides of the comparison.',
    );
  };
  for (const word of words) {
    for (const raw of resolveWord(word, local)) {
      const p = path.posix.normalize(raw); // `$bin/./x`, `$bin//x`: the same file, on both sides
      const prefix = dirs.map((d) => `${d}/`).find((pre) => p.startsWith(pre));
      if (prefix === undefined) {
        if (kind === 'placement' && p.startsWith('$') && !p.startsWith('$HOME/')) {
          refuse(word, `it resolves to "${p}", which starts with a variable ${fn} does not bind, so where it lands is unknown`);
        }
        continue;
      }
      const leaf = p.slice(prefix.length);
      const unstaged = leaf.replaceAll('$$', '');
      if (leaf === '' || unstaged.includes('$')) {
        refuse(word, `it lands under ${prefix} but its name ("${leaf}") does not resolve from the assignments in ${fn}`);
      }
      if (unstaged !== leaf) continue; // `$$`: a per-process staging name
      if (leaf.includes('/')) continue; // inside a subdirectory: a drop-in
      out.add(leaf);
    }
  }
  return out;
}

/** The argument at `index` of each call — a destination, which must exist. */
function argAt(fn: string, cmd: string, all: string[][], index: number): string[] {
  return all.map((args) => {
    const w = args[index];
    if (w === undefined) {
      throw new Error(
        `install-census.test.ts: a \`${cmd}\` call in ${fn} has no argument ${index + 1} this extractor `
        + `can read (it read: ${JSON.stringify(args)})`,
      );
    }
    return w;
  });
}

/** The operands of every `rm -f` in a body. */
function rmFOperands(body: string): string[] {
  return calls(body, 'rm').filter((args) => args[0] === '-f').flatMap(operands);
}

// ── the censuses ──────────────────────────────────────────────────────────

// ── ccd's direct-entry PAIR (D-3696) ────────────────────────────────────
// `_inst_bins` no longer places `ccd` with `_inst_atomic`, and deploy.sh no
// longer with `install_atomic`: both call ONE program, `ccd/ccd-entry-install.py`
// (`_inst_ccd_pair` in ccrc, `install_ccd_pair` in deploy.sh), which renders the
// launcher onto PATH and publishes the Bash body under ~/.local/libexec/ccrc.
// That program declares its two sources and two destinations ONCE, as four
// constant lines, and these readers derive the pair from those lines — never a
// list typed here. The launcher's destination joins the `.local/bin` censuses
// as an ordinary name, so every direction below checks it like any other; the
// body's destination is OUTSIDE `.local/bin`, so it gets a describe of its own
// (placement, removal, backup) rather than a silent drop.
const PAIR_HELPER_REL = 'ccd/ccd-entry-install.py';
const PAIR_HELPER = readFileSync(path.resolve(here, '..', '..', PAIR_HELPER_REL), 'utf8');

/** The four paths the pair publisher declares, read from its own text. */
function pairDecl(): { bodySource: string; templateSource: string; entryDest: string; bodyDest: string } {
  const one = (name: string): string => {
    const all = [...PAIR_HELPER.matchAll(new RegExp(`^${name} = '([^'\\n]+)'$`, 'gm'))];
    if (all.length !== 1) {
      throw new Error(`install-census.test.ts: expected exactly one \`${name} = '…'\` line in ${PAIR_HELPER_REL}, `
        + `found ${all.length}. This reader has gone stale — re-point it; do NOT retype the pair here.`);
    }
    return all[0]![1]!;
  };
  return { bodySource: one('BODY_SOURCE'), templateSource: one('TEMPLATE_SOURCE'), entryDest: one('ENTRY_DEST'), bodyDest: one('BODY_DEST') };
}

/** The library the body pins and the publisher places FIRST (D-6913): its source and destination, read from the same helper.
 *  `prefix` `TRAIN_` reads the second library's pair instead (D-7463), placed right after the first, `LEASE_` the third's, `POOLSET_` the fourth's (the Overlord's pool set) `LONGLIVED_` the fifth's (the Overlord's ccd arms) and `DOOR_` the sixth's (the Overlord's door process). */
function libDecl(prefix: '' | 'TRAIN_' | 'LEASE_' | 'POOLSET_' | 'LONGLIVED_' | 'DOOR_' | 'ALIASES_' = ''): { libSource: string; libDest: string } {
  const one = (name: string): string => {
    const all = [...PAIR_HELPER.matchAll(new RegExp(`^${name} = '([^'\\n]+)'$`, 'gm'))];
    if (all.length !== 1) throw new Error(`install-census.test.ts: expected exactly one \`${name} = '…'\` line in ${PAIR_HELPER_REL}, found ${all.length}`);
    return all[0]![1]!;
  };
  return { libSource: one(`${prefix}LIB_SOURCE`), libDest: one(`${prefix}LIB_DEST`) };
}

/** The `.local/bin` name the pair publisher places, when `body` calls `publisher`
 *  — exactly once, or a THROW: a second call is a second publication nobody ordered. */
function pairBin(body: string, publisher: string, where: string): Set<string> {
  const n = calls(body, publisher).length;
  if (n === 0) return new Set();
  if (n !== 1) throw new Error(`install-census.test.ts: ${where} calls ${publisher} ${n} times, not once`);
  const { entryDest } = pairDecl();
  const m = /^\.local\/bin\/([^/]+)$/.exec(entryDest);
  if (m === null) {
    throw new Error(`install-census.test.ts: ${PAIR_HELPER_REL}'s ENTRY_DEST "${entryDest}" is not one name under .local/bin — teach this reader`);
  }
  return new Set([m[1]!]);
}

/** The helper path a pair call site runs it from, read out of `text`'s
 *  `<root>ccd/…py` words, which must all be the one tracked helper. */
function pairHelperFrom(text: string, root: string, where: string): string {
  const found = new Set([...text.matchAll(/(?:"\$tree\/|~\/ccrc\/)([A-Za-z0-9_./-]+\.py)/g)].map((m) => m[1]!));
  if (found.size !== 1) {
    throw new Error(`install-census.test.ts: ${where} names ${found.size} helper path(s) under ${root} (${[...found].join(', ')}), not one`);
  }
  return [...found][0]!;
}

/** The body of deploy.sh's pair publisher. */
function deployPairBody(): string {
  const m = /\ninstall_ccd_pair\(\) \{([\s\S]*?)\n\}/.exec(deployText());
  if (m === null) throw new Error('install-census.test.ts: deploy/deploy.sh has no `install_ccd_pair() {` — extractor stale');
  return m[1]!;
}

// ── the second command names (rebrand phase 3 PR B) ──────────────────────
// `ccd/ccrc-second-names` is the one decider that places, and removes, `overlord`, `ovd` and `overlord-api` as links to
// `ccrc`, `ccd` and `ccrc-api`. It declares its pairs ONCE, as one `SECOND_NAMES=(old:new …)` line, and these readers
// derive the names from that line, as `pairDecl` derives ccd's pair from its publisher: never a list typed here. A body
// that runs the decider's `place` places every second name in `.local/bin`, and one that runs its `remove` removes them.
const SECOND_NAMES_REL = 'ccd/ccrc-second-names';

/** The `old:new` pairs the decider declares, read from its own text. */
function secondNamesDecl(): Array<{ old: string; name: string }> {
  const text = readFileSync(path.resolve(here, '..', '..', SECOND_NAMES_REL), 'utf8');
  const all = [...text.matchAll(/^SECOND_NAMES=\(([^)\n]*)\)$/gm)];
  if (all.length !== 1) {
    throw new Error(`install-census.test.ts: expected exactly one \`SECOND_NAMES=(…)\` line in ${SECOND_NAMES_REL}, found ${all.length} — `
      + 'this reader has gone stale; re-point it, do NOT retype the names here.');
  }
  return all[0]![1]!.split(/\s+/).filter((w) => w !== '').map((w) => {
    const m = /^([A-Za-z0-9._-]+):([A-Za-z0-9._-]+)$/.exec(w);
    if (m === null) throw new Error(`install-census.test.ts: ${SECOND_NAMES_REL}'s pair "${w}" is not old:new — teach this reader`);
    return { old: m[1]!, name: m[2]! };
  });
}

/** The second names `body` places (`verb` place) or removes (`verb` remove) through the decider, which it must run at
 *  most once with that verb and `.local/bin`'s directory: a second run is a second act nobody ordered. */
function secondNamesBins(body: string, verb: 'place' | 'remove', where: string): Set<string> {
  const runs = [...body.matchAll(new RegExp(`ccrc-second-names['"]? ${verb} ("[^"\\n]*"|[^\\s'"]+)`, 'g'))];
  if (runs.length === 0) return new Set();
  if (runs.length !== 1) throw new Error(`install-census.test.ts: ${where} runs ${SECOND_NAMES_REL} ${verb} ${runs.length} times, not once`);
  const dir = runs[0]![1]!;
  if (!['"$bin"', '"$HOME/.local/bin"'].includes(dir)) {
    throw new Error(`install-census.test.ts: ${where} runs ${SECOND_NAMES_REL} ${verb} over ${dir}, not .local/bin — teach this reader`);
  }
  return new Set(secondNamesDecl().map((p) => p.name));
}

/** Every name the destination argument of an `_inst_atomic` call in
 *  `_inst_bins` places in `$HOME/.local/bin`, and the second names its decider places there. */
function placedBins(): Set<string> {
  const fn = '_inst_bins';
  const body = fnBody(fn);
  const local = assignments(body);
  bindsExactlyOnce(fn, local, 'bin', BIN_DIR);
  const placed = census(fn, 'placement', argAt(fn, '_inst_atomic', calls(body, '_inst_atomic'), 1), [BIN_DIR], local);
  for (const n of pairBin(body, '_inst_ccd_pair', fn)) placed.add(n);
  for (const n of secondNamesBins(body, 'place', fn)) placed.add(n);
  return placed;
}

/** deploy.sh's `.local/bin` placements: its `install_atomic` destinations, the
 *  launcher its pair publisher places, and the second names. */
function deployPlacedBins(): Set<string> {
  const placed = deployPlaced('install_atomic', DEPLOY_BIN_DIRS);
  for (const n of pairBin(deployCode(), 'install_ccd_pair', DEPLOY_WHERE)) placed.add(n);
  for (const n of secondNamesBins(deployCode(), 'place', DEPLOY_WHERE)) placed.add(n);
  return placed;
}

/**
 * The names `_inst_graphify_engine` places in `$HOME/.local/bin` as SYMLINKS —
 * the destination of each of its `ln -s` calls.
 *
 * WHY A SECOND PLACEMENT SOURCE RATHER THAN AN EXEMPTION. `_uninst_tree_bins`
 * removes the graphify link, so a removal census that sees it and a placement
 * census that does not would red the `removed ⊆ placed` direction on a row
 * that is correct. An exemption would protect one direction only, and would
 * need its own assertion that the exempted name is removed. Read as a
 * placement, `graphify` is an ordinary member of the placed set, so direction 1
 * asserts its removal like any other name, and a second `ln -s` added INSIDE
 * this function joins the census by itself. One added anywhere else is outside
 * the bodies this file reads (header).
 *
 * Its other `ln -s` stages the swap at `.graphify.tmp.$$`, which `census`
 * excludes by the `$$` rule — not by this function's scoping.
 */
function placedLinkBins(): Set<string> {
  const fn = '_inst_graphify_engine';
  const body = fnBody(fn);
  const links = calls(body, 'ln').filter((args) => /^-[A-Za-z]*s/.test(args[0] ?? '')).map((args) => {
    const ops = operands(args);
    if (ops.length !== 2) {
      throw new Error(
        `install-census.test.ts: an \`ln -s\` in ${fn} has ${ops.length} operands, not TARGET and LINK — `
        + `this extractor reads only that form (it read: ${JSON.stringify(args)})`,
      );
    }
    return ops[1]!;
  });
  return census(fn, 'placement', links, [BIN_DIR], assignments(body));
}

/** Every name an `rm -f` operand in `_uninst_tree_bins` removes from
 *  `$HOME/.local/bin`. Variables resolve, so `rm -f -- "$glink"` counts. */
function removedBins(): Set<string> {
  const fn = '_uninst_tree_bins';
  const body = fnBody(fn);
  const removed = census(fn, 'removal', rmFOperands(body), [BIN_DIR], assignments(body));
  for (const n of secondNamesBins(body, 'remove', fn)) removed.add(n);
  return removed;
}

/**
 * Every unit file an `_inst_atomic` destination in `_inst_units` places — the
 * systemd arm, which is the whole body: its first line delegates Darwin to
 * `_inst_units_darwin` and returns. Asserted, not assumed: an inline Darwin arm
 * appearing here later would put launchd names into a systemd census.
 */
function placedUnits(): Set<string> {
  const fn = '_inst_units';
  const body = fnBody(fn);
  if (!/if \[ "\$CCD_OS" = darwin \]; then _inst_units_darwin; return \$\?; fi/.test(body)) {
    throw new Error(
      'install-census.test.ts: _inst_units no longer delegates its Darwin arm to _inst_units_darwin '
      + 'on one line. This scan reads the whole body as the systemd arm on the strength of that '
      + 'delegation — re-scope it before trusting the unit census.',
    );
  }
  const local = assignments(body);
  bindsExactlyOnce(fn, local, 'dir', UNIT_DIR);
  // D-7354: the graph sweep's two units are RENDERED from the box's graph settings, not copied, by the two functions
  // of RENDERED_UNIT_FNS; each takes `<template> <dest>`, as `_inst_atomic` does, so their destinations read the same.
  const dests = ['_inst_atomic', ...RENDERED_UNIT_FNS].flatMap((cmd) => argAt(fn, cmd, calls(body, cmd), 1));
  return census(fn, 'placement', dests, unitDirs(), local);
}
/** The `<template> <dest>` renderers `_inst_units` places a unit through instead of `_inst_atomic` (D-7354). */
const RENDERED_UNIT_FNS = ['_inst_graph_service', '_inst_graph_timer'];

/** `_uninst_units`' body with its Darwin arm cut out (header: Darwin). */
function uninstUnitsSystemdArm(): string {
  const body = fnBody('_uninst_units');
  const gate = '\n  if [ "$CCD_OS" = darwin ]; then\n';
  const i = body.indexOf(gate);
  if (i < 0 || body.indexOf(gate, i + 1) >= 0) {
    throw new Error(
      'install-census.test.ts: _uninst_units no longer opens exactly one Darwin arm with '
      + '`if [ "$CCD_OS" = darwin ]; then` at two-space indent — this slice has gone stale.',
    );
  }
  // The arm's own `fi` is the first line that is exactly two-space-indented
  // `fi`; its inner `if _have_systemctl` closes at four.
  const end = body.indexOf('\n  fi\n', i);
  if (end < 0) throw new Error('install-census.test.ts: _uninst_units\' Darwin arm has no two-space `fi` — slice stale');
  return body.slice(0, i) + body.slice(end);
}

/** Every unit file an `rm -f` operand in `_uninst_units`' systemd arm removes. */
function removedUnits(): Set<string> {
  const fn = '_uninst_units';
  const body = uninstUnitsSystemdArm();
  const local = assignments(body);
  bindsExactlyOnce(fn, local, 'dir', UNIT_DIR);
  return census(fn, 'removal', rmFOperands(body), unitDirs(), local);
}

/**
 * Every unit `_uninst_units`' systemd arm stops and disables — each operand of
 * a `systemctl … disable --now` call. An operand that is the variable of an
 * enclosing multi-line `for … in …; do` loop stands for that loop's words;
 * anything else resolves through the function's assignments. Every word must
 * resolve to a literal unit name, or this throws (no silent drops).
 */
function disabledUnits(): Set<string> {
  const fn = '_uninst_units';
  const body = uninstUnitsSystemdArm();
  const local = assignments(body);
  const loops: { name: string; list: string }[] = [];
  const out = new Set<string>();
  const resolveAll = (word: string, from: string): void => {
    for (const r of resolveWord(word, local)) {
      if (r.includes('$') || r.includes('/') || r === '') {
        throw new Error(
          `install-census.test.ts: unresolvable disable operand "${word}" (${from}) in ${fn} resolves to `
          + `"${r}". Spell it literally, or teach this extractor.`,
        );
      }
      // A resolved value with whitespace in it is SEVERAL units to bash, which
      // word-splits an unquoted `$x` — and one opaque name to this reader,
      // which would hide a template among them from the case that forbids one.
      if (/\s/.test(r)) {
        throw new Error(
          `install-census.test.ts: disable operand "${word}" (${from}) in ${fn} resolves to "${r}", which `
          + 'bash word-splits into several units and this reader would read as one. Spell each unit '
          + 'literally in the loop.',
        );
      }
      out.add(r);
    }
  };
  for (const line of logicalLines(body)) {
    const head = /^\s*for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+(.*?)\s*;\s*do\s*$/.exec(line);
    if (head !== null) { loops.push({ name: head[1]!, list: head[2]! }); continue; }
    if (/^\s*done\b/.test(line)) { loops.pop(); continue; }
    const { outside } = scanLine(line);
    for (const m of line.matchAll(/(?:^|[\s;&|{(!])systemctl(?=\s)/g)) {
      const end = m.index! + m[0].length;
      if (!outside[end - 'systemctl'.length]) continue;
      const args = shellWords(argText(line, end));
      const at = args.indexOf('disable');
      // `--user`: a system-manager disable is not a user-unit disable.
      if (at < 0 || !args.includes('--now') || !args.includes('--user')) continue;
      for (const op of args.slice(at + 1).filter((a) => !a.startsWith('-'))) {
        const v = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/.exec(op);
        const loop = v === null ? undefined : [...loops].reverse().find((l) => l.name === v[1]);
        if (loop !== undefined) {
          for (const w of shellWords(loop.list)) resolveAll(w, `a word of the loop over $${loop.name}`);
        } else {
          resolveAll(op, 'a direct operand');
        }
      }
    }
  }
  return out;
}

/** systemd's template spelling, `name@.suffix` — a rule of the unit naming
 *  scheme, not a list. */
const isTemplate = (unit: string): boolean => /@\.[A-Za-z]+$/.test(unit);

// ── reading `deploy/deploy.sh` (header: READING deploy.sh) ───────────────

/** How a refusal names deploy.sh. */
const DEPLOY_WHERE = 'deploy/deploy.sh';
/** Where `install_atomic` and `_unit_atomic` land a name, in every spelling
 *  each accepts (header: Directories). */
const DEPLOY_BIN_DIRS = ['.local/bin', '~/.local/bin'];
const DEPLOY_UNIT_DIRS = ['~/.config/systemd/user', '$HOME/.config/systemd/user'];

/**
 * deploy.sh's code as one script: every line through `scanLine`, which cuts
 * comments as `fnBody` does, and every single-quoted assignment still open at
 * the end of its line UNWRAPPED — its `NAME='` removed and its lines, up to
 * the next `'`, read as the code the box runs. A single-quoted string cannot
 * contain `'`, so the next one is its close, however many lines on.
 */
function deployCode(): string {
  const out: string[] = [];
  let open = false;
  for (const raw of deployText().split('\n')) {
    if (open) {
      const close = raw.indexOf("'");
      if (close >= 0) open = false;
      out.push(scanLine(close < 0 ? raw : raw.slice(0, close)).code);
      continue;
    }
    const { code } = scanLine(raw);
    const m = /^(\s*)[A-Za-z_][A-Za-z0-9_]*='([^']*)$/.exec(code);
    if (m === null) { out.push(code); continue; }
    open = true;
    out.push(scanLine(m[1]! + m[2]!).code);
  }
  if (open) {
    throw new Error(`install-census.test.ts: a single-quoted assignment in ${DEPLOY_PATH} never closes — this reader has gone stale`);
  }
  return out.join('\n');
}

/**
 * `deployCode`'s lines grouped the way `logicalLines` joins them — a line that
 * ends in `\` runs on into the next — each group with its first line's number
 * (1-based; `deployCode` keeps one line per line of the file), so a count taken
 * per group can be traced back to the lines it came from.
 */
function deployGroups(): { first: number; lines: number; text: string }[] {
  const out: { first: number; lines: number; text: string }[] = [];
  let buf: string[] = [];
  let first = 0;
  deployCode().split('\n').forEach((l, i) => {
    if (buf.length === 0) first = i + 1;
    buf.push(l);
    if (!l.endsWith('\\')) { out.push({ first, lines: buf.length, text: buf.join('\n') }); buf = []; }
  });
  if (buf.length > 0) out.push({ first, lines: buf.length, text: buf.join('\n') });
  return out;
}

/**
 * THE NO-SILENT-DROPS RULE, AT THE VERB (header). The mentions of `word` in
 * deploy.sh's code — comments cut a line at a time, nothing unwrapped and
 * nothing dropped, `word()` definitions aside — must be exactly what `readIn`
 * says this reader takes out of the same lines of `deployCode`, group by
 * group. Where they differ, the refusal NAMES each line carrying an unread
 * mention: a call inside a string this reader does not unwrap, a call past a
 * remote script's closing quote, or the word in prose inside a quoted string.
 */
function everyMentionRead(word: string, readIn: (group: string) => number, as: string): void {
  const raw = deployText().split('\n').map((l) => scanLine(l).code);
  const re = new RegExp(`(?<![A-Za-z0-9_-])${word}(?![A-Za-z0-9_(-])`, 'g');
  // Counted on the DEQUOTED line — backslash escapes and quote characters
  // removed, as bash removes them from a word — so `en""able` is a mention of
  // `enable` here exactly as it is a call to bash (header). Removing them can
  // only ADD mentions, never lose one.
  const dequote = (l: string): string => l.replace(/\\(.)/g, '$1').replace(/["']/g, '');
  const said = raw.map((l) => [...dequote(l).matchAll(re)].length);
  const groups = deployGroups();
  // The per-group comparison below covers every line only while `deployCode`
  // keeps one line per line of the file; a reader that lost lines would leave
  // the mentions on them compared against nothing.
  const covered = groups.reduce((n, g) => n + g.lines, 0);
  if (covered !== raw.length) {
    throw new Error(
      `install-census.test.ts: deployCode() yields ${covered} line(s) for the ${raw.length} of ${DEPLOY_PATH} — `
      + 'it must keep one line per line, or this count cannot say where a mention went. This reader has gone stale.',
    );
  }
  let total = 0;
  let read = 0;
  const unread: number[] = [];
  for (const g of groups) {
    const at = Array.from({ length: g.lines }, (_, k) => g.first + k);
    const here = at.reduce((n, ln) => n + said[ln - 1]!, 0);
    const took = readIn(g.text);
    total += here;
    read += took;
    if (here !== took) {
      const carrying = at.filter((ln) => said[ln - 1]! > 0);
      unread.push(...(carrying.length > 0 ? carrying : [g.first]));
    }
  }
  if (unread.length > 0) {
    throw new Error(
      `install-census.test.ts: ${DEPLOY_PATH} names \`${word}\` ${total} time(s) outside comments and definitions, `
      + `and this reader reads ${read} ${as} — and line by line the two disagree at: `
      + unread.map((ln) => `line ${ln} ${JSON.stringify(raw[ln - 1]!.trim().slice(0, 120))}`).join('; ')
      + '. (The count is taken on each line\'s dequoted form, so `en""able` is a mention; equal totals '
      + 'across the file can still disagree group by group.) A CALL there sits inside a '
      + 'string this reader does not unwrap, or past a remote script\'s closing '
      + 'quote, and would lose what it places or enables without a word: teach this reader, or move the call '
      + 'into a remote-script assignment where it reads. PROSE there (the word in an echo message or a remedy, '
      + `inside a quoted string) is read as a mention too: reword it so the bare word \`${word}\` does not appear.`,
    );
  }
}

/** Every name the destination argument of a `cmd` call in deploy.sh lands in
 *  one of `dirs` — through `census`, resolving nothing (header: Resolution). */
function deployPlaced(cmd: 'install_atomic' | '_unit_atomic', dirs: string[]): Set<string> {
  const all = calls(deployCode(), cmd);
  everyMentionRead(cmd, (g) => calls(g, cmd).length, 'call(s) of it');
  const dests = argAt(DEPLOY_WHERE, cmd, all, 1);
  const array = dests.find((d) => /\$\{[A-Za-z_][A-Za-z0-9_]*\[/.test(d));
  if (array !== undefined) {
    throw new Error(
      `install-census.test.ts: unresolvable placement "${array}" in ${DEPLOY_WHERE}: an array reference, and `
      + 'this reader resolves nothing in that file (`resolveWord` would read the array out of ccd/ccrc). '
      + 'Spell it literally.',
    );
  }
  return census(DEPLOY_WHERE, 'placement', dests, dirs, new Map());
}

/** Every unit deploy.sh's agent lane RENDERS through `_graph_units <kind> <template> <dest>` (D-7354): the box-side
 *  call of `_inst_units`' renderers, so its destination is argument 3. Read under the same no-silent-drops rule. */
function deployRenderedUnits(): Set<string> {
  const all = calls(deployCode(), '_graph_units');
  everyMentionRead('_graph_units', (g) => calls(g, '_graph_units').length, 'call(s) of it');
  return census(DEPLOY_WHERE, 'placement', argAt(DEPLOY_WHERE, '_graph_units', all, 2), DEPLOY_UNIT_DIRS, new Map());
}
/** Every unit file deploy.sh places: copied by `_unit_atomic`, or rendered by `_graph_units`. */
const deployPlacedUnits = (): Set<string> => new Set([...deployPlaced('_unit_atomic', DEPLOY_UNIT_DIRS), ...deployRenderedUnits()]);

/** The `systemctl` verbs that enable a unit: `reenable` is disable-then-enable,
 *  the same effect. The ones that arm a unit another way are declared, not read
 *  (header: Enables). */
const ENABLE_VERBS = ['enable', 'reenable'];

/** Every operand after an `ENABLE_VERBS` verb in a `systemctl` call in
 *  deploy.sh, `--user` or not. Each must be a literal unit name, or this
 *  throws: an operand it cannot read could be a template. */
function deployEnabled(): Set<string> {
  const verbAt = (args: string[]): number => args.findIndex((a) => ENABLE_VERBS.includes(a));
  const all = calls(deployCode(), 'systemctl').filter((args) => verbAt(args) >= 0);
  for (const verb of ENABLE_VERBS) {
    everyMentionRead(verb,
      (g) => calls(g, 'systemctl').reduce((n, args) => n + args.filter((a) => a === verb).length, 0),
      `\`systemctl … ${verb}\` call(s)`);
  }
  const out = new Set<string>();
  for (const args of all) {
    for (const op of args.slice(verbAt(args) + 1).filter((a) => !a.startsWith('-'))) {
      if (op === '' || op.includes('$')) {
        throw new Error(
          `install-census.test.ts: unresolvable enable operand "${op}" in ${DEPLOY_WHERE}: this reader resolves `
          + 'nothing there, and an operand it cannot read could be a template. Spell it literally.',
        );
      }
      out.add(op);
    }
  }
  return out;
}

// ── reading the sources (header: AND THE SOURCES) ────────────────────────

/** The placed tree's root, as `ccd/ccrc` spells it: a file-scope global, so it
 *  stays a literal root exactly as `UNIT_DIR` does. */
const TREE_DIR = '$BOX_TREE_DIR';
/** The four bodies whose `_inst_atomic` sources are read (header: READING THE SOURCES). */
const SOURCE_FNS = ['_inst_bins', '_inst_units', '_inst_files', '_inst_units_darwin'];

/**
 * Every repository path the `_inst_atomic` SOURCE argument in `SOURCE_FNS`
 * reads out of the placed tree — `"$tree/<path>"` resolved through the
 * function's own assignments, so `$role_unit` counts as both its values. A
 * source with `$$` in it is a per-process staging file the function wrote in
 * that run, excluded by that rule alone; any other source that does not land
 * under the tree THROWS.
 */
function ccrcTreeSources(): Set<string> {
  const out = new Set<string>();
  for (const fn of SOURCE_FNS) {
    const body = fnBody(fn);
    const local = assignments(body);
    if (local.has('tree')) bindsExactlyOnce(fn, local, 'tree', TREE_DIR);
    for (const word of argAt(fn, '_inst_atomic', calls(body, '_inst_atomic'), 0)) {
      for (const raw of resolveWord(word, local)) {
        const p = path.posix.normalize(raw);
        if (p.startsWith(`${TREE_DIR}/`)) {
          const rel = p.slice(TREE_DIR.length + 1);
          if (rel === '' || rel.includes('$') || rel.startsWith('../')) {
            throw new Error(
              `install-census.test.ts: unresolvable source "${word}" in ${fn}: it resolves to "${p}", whose path in `
              + 'the tree does not resolve from that function\'s assignments. Spell it literally, or teach this '
              + 'extractor — a source it cannot read is a placement nobody checks ships.',
            );
          }
          out.add(rel);
        } else if (!p.includes('$$')) {
          throw new Error(
            `install-census.test.ts: source "${word}" in ${fn} resolves to "${p}", which is neither under `
            + `${TREE_DIR}/ (\`tree\`) nor a per-process \`$$\` staging file that function generates. Spell it `
            + 'as a path in the placed tree, or teach this extractor.',
          );
        }
      }
    }
  }
  // ccd's pair: `_inst_bins` hands `"$tree"` (bound to `$BOX_TREE_DIR` above)
  // to `_inst_ccd_pair`, which runs the helper from that tree, and the helper
  // reads its two declared sources out of it.
  const bins = fnBody('_inst_bins');
  if (calls(bins, '_inst_ccd_pair').length > 0) {
    const args = calls(bins, '_inst_ccd_pair')[0]!;
    if (args.length !== 1 || args[0] !== '$tree') {
      throw new Error(`install-census.test.ts: _inst_bins calls _inst_ccd_pair with ${JSON.stringify(args)}, not the one "$tree" this reader resolves`);
    }
    const { bodySource, templateSource } = pairDecl();
    out.add(pairHelperFrom(fnBody('_inst_ccd_pair'), '$tree/', '_inst_ccd_pair'));
    out.add(bodySource);
    out.add(templateSource);
  }
  return out;
}

/** The two roots a deploy.sh source may be read from (header: READING THE
 *  SOURCES): `install_atomic` runs on this machine from the repository root,
 *  `_unit_atomic` on the box, out of the tree the rsync landed at `~/ccrc`. */
const DEPLOY_SOURCE_ROOTS: Array<['install_atomic' | '_unit_atomic', string]> = [
  ['install_atomic', ''],
  ['_unit_atomic', '~/ccrc/'],
];

/**
 * Every repository path deploy.sh's `install_atomic` and `_unit_atomic` read
 * as a SOURCE. Resolution is NONE, as for its destinations: a source that is
 * ONE variable the file assigns `"$(mktemp)"` is a file the script generates
 * and is excluded by that rule alone; any other `$`, and any path outside its
 * root, THROWS.
 */
function deployTreeSources(): Set<string> {
  const code = deployCode();
  const out = new Set<string>();
  for (const [cmd, root] of DEPLOY_SOURCE_ROOTS) {
    everyMentionRead(cmd, (g) => calls(g, cmd).length, 'call(s) of it');
    for (const word of argAt(DEPLOY_WHERE, cmd, calls(code, cmd), 0)) {
      const v = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/.exec(word);
      if (v !== null && new RegExp(`(?:^|\\s)${v[1]!}="\\$\\(mktemp\\)"`, 'm').test(code)) continue;
      const p = path.posix.normalize(word);
      if (word.includes('$') || !p.startsWith(root) || /^(?:\/|~|\.\.\/|\.$)/.test(p.slice(root.length))) {
        throw new Error(
          `install-census.test.ts: unresolvable source "${word}" of a \`${cmd}\` call in ${DEPLOY_WHERE}: it is `
          + `neither a literal path ${root === '' ? 'relative to the repository root' : `under ${root}`} nor ONE `
          + 'variable this file assigns `"$(mktemp)"`. Spell it literally, or teach this reader.',
        );
      }
      out.add(p.slice(root.length));
    }
  }
  // D-7354: the templates `_graph_units` renders, on the box, out of the rsynced ~/ccrc tree (argument 2).
  for (const word of argAt(DEPLOY_WHERE, '_graph_units', calls(code, '_graph_units'), 1)) {
    if (word.includes('$') || !word.startsWith('~/ccrc/')) {
      throw new Error(`install-census.test.ts: unresolvable source "${word}" of a \`_graph_units\` call in ${DEPLOY_WHERE}: spell it literally under ~/ccrc/`);
    }
    out.add(path.posix.normalize(word).slice('~/ccrc/'.length));
  }
  // ccd's pair, run ON THE BOX out of the rsynced ~/ccrc tree.
  if (calls(code, 'install_ccd_pair').length > 0) {
    const { bodySource, templateSource } = pairDecl();
    out.add(pairHelperFrom(deployPairBody(), '~/ccrc/', 'install_ccd_pair'));
    out.add(bodySource);
    out.add(templateSource);
  }
  return out;
}

/** Every path `git ls-files` lists in this repository. It refuses to answer —
 *  never answers "nothing is tracked" — when git cannot read the index. */
function trackedFiles(): Set<string> {
  const r = spawnSync('git', ['-C', REPO, 'ls-files', '-z'], { encoding: 'utf8' });
  if (r.status !== 0) {
    throw new Error(
      `install-census.test.ts: \`git -C ${REPO} ls-files\` exited ${String(r.status)} (${(r.stderr || '').trim()}). `
      + 'The tracked-source case needs this repository\'s index; it will not read a tree it cannot measure as tracked.',
    );
  }
  return new Set(r.stdout.split('\0').filter(Boolean));
}

// ── the id-shaped names, and the release (header: AND THE ID-SHAPED NAMES,
//    AND THE RELEASE) ─────────────────────────────────────────────────────

const SHAPE_PATH = path.resolve(here, '..', '..', 'ccd', 'ccrc-wrapper-shape');
const RELEASE_PATH = path.resolve(here, '..', '..', 'deploy', 'build-release.sh');

/** `WRAPPER_ID_RE`, read out of its one declaration in the shape contract. It
 *  is the test `_uninst_wrappers` applies right after its exclusion `case`, so
 *  it is what makes a placed name need an entry there. */
function wrapperIdRe(): RegExp {
  const all = [...readFileSync(SHAPE_PATH, 'utf8').matchAll(/^WRAPPER_ID_RE='([^']+)'$/gm)];
  if (all.length !== 1) {
    throw new Error(
      `install-census.test.ts: expected exactly one \`WRAPPER_ID_RE='…'\` in ${SHAPE_PATH}, found ${all.length} — `
      + 'this reader has gone stale. Re-point it; do NOT retype the regex here.',
    );
  }
  return new RegExp(all[0]![1]!);
}

/** The id-shaped members of `names`, sorted. */
function idShaped(names: Iterable<string>): string[] {
  const re = wrapperIdRe();
  return [...names].filter((n) => re.test(n)).sort();
}

/** `a − b`, sorted. */
function minus(a: Iterable<string>, b: Set<string>): string[] {
  return [...a].filter((n) => !b.has(n)).sort();
}

/**
 * The members of the ONE `const <name> … = new Set([…]);` in `rel`
 * (repository-relative), read as the string literals between the brackets with
 * comments cut. Anything else between them — a spread, an identifier, a
 * template — THROWS: a member this reader cannot see would vanish from one side
 * of a comparison, the silent drop this file refuses everywhere.
 */
function setLiteral(rel: string, name: string): Set<string> {
  const src = readFileSync(path.resolve(REPO, rel), 'utf8');
  const all = [...src.matchAll(new RegExp(`\\bconst ${name}\\b[^=\\n]*= new Set\\(\\[([\\s\\S]*?)\\]\\);`, 'g'))];
  if (all.length !== 1) {
    throw new Error(
      `install-census.test.ts: expected exactly one \`const ${name} … = new Set([…]);\` in ${rel}, found `
      + `${all.length} — re-point this reader at wherever it now lives; do NOT retype its members here.`,
    );
  }
  const inner = all[0]![1]!.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const members = [...inner.matchAll(/'([^'\\\n]*)'|"([^"\\\n]*)"/g)].map((m) => (m[1] ?? m[2])!);
  const rest = inner.replace(/'[^'\\\n]*'|"[^"\\\n]*"/g, '').replace(/[\s,]/g, '');
  if (rest !== '') {
    throw new Error(
      `install-census.test.ts: ${name} in ${rel} carries something that is not a string literal `
      + `(${JSON.stringify(rest)}) — this reader will not evaluate it. Spell the members as literals, or teach it.`,
    );
  }
  return new Set(members);
}

/** The names `_uninst_wrappers`' exclusion `case` skips: its ONE
 *  `case "$name" in a|b|…) continue ;; esac` line, split on `|`. A glob, quote
 *  or variable in an alternative THROWS — it is a pattern, and this reader does
 *  not evaluate patterns. */
function uninstWrappersCase(): Set<string> {
  const fn = '_uninst_wrappers';
  const arms = [...fnBody(fn).matchAll(/^\s*case "\$name" in ([^)\n]*)\) continue ;; esac\s*$/gm)];
  if (arms.length !== 1) {
    throw new Error(
      `install-census.test.ts: expected exactly one \`case "$name" in …) continue ;; esac\` line in ${fn}, `
      + `found ${arms.length} — this reader has gone stale.`,
    );
  }
  const alts = arms[0]![1]!.split('|');
  const odd = alts.filter((a) => !/^[A-Za-z0-9._-]+$/.test(a));
  if (odd.length > 0) {
    throw new Error(
      `install-census.test.ts: ${fn}'s exclusion case carries pattern(s) ${JSON.stringify(odd)} — spell each `
      + 'name literally, or teach this reader.',
    );
  }
  return new Set(alts);
}

/** The body of the ONE `if [ "$INST_ROLE" != server ]; then … fi` block in
 *  `_inst_bins`, comments cut — the GPT lane's gate, and that function's only
 *  `if`-block role gate, which this reader requires. The history sweep's shim is
 *  role-gated too, but by a one-line `[ "$INST_ROLE" = server ] ||` test this
 *  reader never sees (history spec 2026-10-05 §9.5). Nothing may nest inside
 *  it, so the first `fi` after it is its own. */
function gptGateBlock(): string {
  const fn = '_inst_bins';
  const lines = fnBody(fn).split('\n');
  const opens = lines.flatMap((l, i) => (/^\s*if \[ "\$INST_ROLE" != server \]; then\s*$/.test(l) ? [i] : []));
  if (opens.length !== 1) {
    throw new Error(
      `install-census.test.ts: expected exactly one \`if [ "$INST_ROLE" != server ]; then\` line in ${fn}, found `
      + `${opens.length} — this reader has gone stale, or the GPT lane's gate moved.`,
    );
  }
  const start = opens[0]!;
  const end = lines.findIndex((l, i) => i > start && /^\s*fi\s*$/.test(l));
  if (end < 0) throw new Error(`install-census.test.ts: the GPT-lane gate in ${fn} has no closing \`fi\` this reader can see`);
  const block = lines.slice(start + 1, end);
  const nested = block.filter((l) => /^\s*(?:if|case|for|while|until)\b/.test(l));
  if (nested.length > 0) {
    throw new Error(
      `install-census.test.ts: the GPT-lane gate in ${fn} nests ${JSON.stringify(nested)}, so its first \`fi\` `
      + 'may not be its own — teach this reader before trusting the id-shaped describe.',
    );
  }
  return block.join('\n');
}

/** Every name the GPT-lane gate's `_inst_atomic` calls place in `$HOME/.local/bin`. */
function gatedBins(): Set<string> {
  const fn = '_inst_bins';
  const local = assignments(fnBody(fn));
  bindsExactlyOnce(fn, local, 'bin', BIN_DIR);
  return census(fn, 'placement', argAt(fn, '_inst_atomic', calls(gptGateBlock(), '_inst_atomic'), 1), [BIN_DIR], local);
}

/** Every repository path the GPT-lane gate's `_inst_atomic` calls read out of the placed tree. */
function gatedSources(): Set<string> {
  const fn = '_inst_bins';
  const local = assignments(fnBody(fn));
  bindsExactlyOnce(fn, local, 'tree', TREE_DIR);
  const out = new Set<string>();
  for (const word of argAt(fn, '_inst_atomic', calls(gptGateBlock(), '_inst_atomic'), 0)) {
    for (const raw of resolveWord(word, local)) {
      const p = path.posix.normalize(raw);
      const rel = p.startsWith(`${TREE_DIR}/`) ? p.slice(TREE_DIR.length + 1) : '';
      if (rel === '' || rel.includes('$') || rel.startsWith('../')) {
        throw new Error(
          `install-census.test.ts: the GPT-lane gate's source "${word}" resolves to "${p}", which is not a path in `
          + 'the placed tree — spell it literally, or teach this reader.',
        );
      }
      out.add(rel);
    }
  }
  return out;
}

/** The name `shared/wrapper.mjs` makes every generated Codex launcher exec,
 *  read out of the real emitter's own output — the one exec line the shape
 *  reader parses — never typed here. */
function codexLauncherTarget(): string {
  const body = generateWrapperBody({ id: 'codex-a', configDirSuffix: '.codex-a', execKind: 'codex' }, 'claude');
  const m = /^exec "\$HOME\/\.local\/bin\/([^"]+)" "\$@"$/m.exec(body);
  if (m === null) {
    throw new Error(`install-census.test.ts: the emitter's Codex launcher has no \`exec "$HOME/.local/bin/<target>" "$@"\` line:\n${body}`);
  }
  return m[1]!;
}

/** `deploy/build-release.sh`'s `PATHSPEC`, read out of its ONE `PATHSPEC=(…)`
 *  assignment (comments cut) as bare words. A quoted, variable or glob entry
 *  THROWS. The conditional `PATHSPEC+=` arm is not read (header). */
function releasePathspec(): string[] {
  const code = readFileSync(RELEASE_PATH, 'utf8').split('\n').map((l) => scanLine(l).code).join('\n');
  const all = [...code.matchAll(/^PATHSPEC=\(([^)]*)\)/gm)];
  if (all.length !== 1) {
    throw new Error(
      `install-census.test.ts: expected exactly one \`PATHSPEC=(…)\` in ${RELEASE_PATH}, found ${all.length} — `
      + 'this reader has gone stale.',
    );
  }
  const words = all[0]![1]!.trim().split(/\s+/);
  const odd = words.filter((w) => !/^[A-Za-z0-9._/-]+$/.test(w));
  if (odd.length > 0) {
    throw new Error(
      `install-census.test.ts: PATHSPEC carries ${JSON.stringify(odd)}, which this reader will not evaluate — `
      + 'spell each entry as a bare path, or teach it.',
    );
  }
  return words;
}

// ── the floors ────────────────────────────────────────────────────────────
//
// A FLOOR GUARDS AGAINST AN EXTRACTOR THAT MATCHES NOTHING, or next to nothing
// — the characteristic failure of a set comparison, where an empty side makes
// both directions pass. It does NOT guard against a PARTIAL drop: an extractor
// that lost a class of names from both sides at once would still clear it.
// That is what the no-silent-drops rule is for, and the anchors, for the rows
// where a resolver could lose a name from both sides.
//
// The numbers are set well below the counts measured when they were chosen
// (2026-09-22: 12 placed and 13 removed bins, 19 placed and 19 removed units,
// 16 disabled) — 5 against 12, 8 against 16 and 19 — so retiring a few names is
// not a false red. They are not derived from the functions' gate structure. Each
// message names the EXTRACTOR as the first suspect — a floor that reds is far
// more likely a statement about this file than about `ccd/ccrc` — and names the
// other cause too, because it is the only other one a count can detect.
const BIN_FLOOR = 5;
const UNIT_FLOOR = 8;
// deploy.sh's placement extractors reuse those two (measured after Plan 2b-1
// Task 7: 14 binaries under `.local/bin`, 19 unit files), and its enables take
// a third, 4 against the 9 it makes.
const ENABLE_FLOOR = 4;
// The source readers (measured 2026-09-23, after the final review's fixes:
// 39 tree sources in `ccd/ccrc`'s four bodies, 48 in deploy.sh; `git ls-files`
// lists 1153 paths) take a fourth, and the tracked set a fifth, so an index
// git answered from the wrong directory cannot pass as one that tracks nothing.
const SOURCE_FLOOR = 15;
const TRACKED_FLOOR = 200;

const PLACED_BINS_READ = "_inst_bins' `_inst_atomic` destinations and _inst_graphify_engine's `ln -s` destinations";

describe('ccd/ccrc: the install census and the uninstall census cannot drift apart', () => {
  it('every binary the install spine places is removed by the uninstall census', () => {
    expect(placedBins().size,
      'the _inst_bins extractor found too few placed binaries — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(BIN_FLOOR);
    expect(placedLinkBins().size,
      'the _inst_graphify_engine link extractor found no symlinked placement — it has gone stale, unless that function really stopped placing one')
      .toBeGreaterThanOrEqual(1);
    const placed = new Set([...placedBins(), ...placedLinkBins()]);
    const removed = removedBins();
    expect(removed.size,
      'the _uninst_tree_bins extractor found too few removed binaries — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(BIN_FLOOR);

    expect([...placed].filter((n) => !removed.has(n)).sort(),
      `these are placed into ${BIN_DIR} (by ${PLACED_BINS_READ}) and no \`rm -f\` operand in `
      + '_uninst_tree_bins that this census can RESOLVE names them — an operand it cannot resolve '
      + '(a file-scope global, a `${x:?}` modifier) is not read as a removal. Add them to its '
      + '`rm -f`, spelled literally.')
      .toEqual([]);

    // Anchors, after the comparison: a count floor can be met by names that
    // are not the census, and the tool and its launcher cannot be absent from
    // any intact reading of an install that places both on every box.
    for (const anchor of ['ccd', 'ccrc']) {
      expect(placed,
        `the placement census does not contain \`${anchor}\`: either this extractor no longer reads `
        + `_inst_bins' placement of it, or _inst_bins no longer places it`)
        .toContain(anchor);
    }
  });

  it('the uninstall census removes nothing the install spine does not place', () => {
    const placed = new Set([...placedBins(), ...placedLinkBins()]);
    const removed = removedBins();
    expect(removed.size,
      'the _uninst_tree_bins extractor found too few removed binaries — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(BIN_FLOOR);

    expect([...removed].filter((n) => !placed.has(n)).sort(),
      `these are \`rm -f\` operands in _uninst_tree_bins under ${BIN_DIR} and no placement this file `
      + `reads (${PLACED_BINS_READ}) names them. One of three: a placement was deleted from those `
      + 'bodies, it moved somewhere this file does not read (header: STATED SCOPE), or the removal '
      + 'is stale.')
      .toEqual([]);
  });

  // REBRAND PHASE 3 PR B. The second names reach every census through the decider's one `SECOND_NAMES` line: placed by
  // `_inst_bins` and by deploy.sh, removed by `_uninst_tree_bins`, and (being id-shaped) skipped by `_uninst_wrappers`'
  // case and known to `TOOLCHAIN_EXECUTABLES`, which the id-shaped describe below holds equal. Anchored to the names
  // `shared/api.ts#commandNames` lists, so a census that lost the decider's run in one body is red here by name.
  it('the second command names are placed by both installers and removed by the uninstall, through the one decider', () => {
    const decl = secondNamesDecl();
    expect(decl.map((p) => `${p.old}:${p.name}`)).toEqual(['ccrc:overlord', 'ccd:ovd', 'ccrc-api:overlord-api']);
    const placed = placedBins();
    const removed = removedBins();
    const deployed = deployPlacedBins();
    for (const { old, name } of decl) {
      expect(placed, `_inst_bins does not place ${name}`).toContain(name);
      expect(placed, `${name} is a second name for ${old}, which _inst_bins must place too`).toContain(old);
      expect(removed, `_uninst_tree_bins does not remove ${name}`).toContain(name);
      expect(deployed, `deploy.sh does not place ${name}`).toContain(name);
      expect(uninstWrappersCase(), `_uninst_wrappers' case does not skip ${name}`).toContain(name);
    }
    // The decider runs LAST in _inst_bins, after the `ccrc` launcher, so every link reaches a file already in place.
    const body = fnBody('_inst_bins');
    expect(body.indexOf('ccrc-second-names" place'), 'the decider\'s run in _inst_bins').toBeGreaterThan(body.indexOf('_inst_atomic "$gen" "$bin/ccrc" 755'));
    // And in the uninstall it runs BEFORE the tree goes, from beside the running ccrc.
    const un = fnBody('_uninst_tree_bins');
    expect(un.indexOf('"$CCRC_HERE/ccrc-second-names" remove')).toBeGreaterThanOrEqual(0);
    expect(un.indexOf('"$CCRC_HERE/ccrc-second-names" remove')).toBeLessThan(un.indexOf('rm -rf -- "$BOX_TREE_DIR"'));
  });

  it('every systemd unit file the install spine places is removed by the uninstall census', () => {
    const placed = placedUnits();
    const removed = removedUnits();
    expect(placed.size,
      'the _inst_units extractor found too few placed unit files — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(UNIT_FLOOR);
    expect(removed.size,
      'the _uninst_units extractor found too few removed unit files — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(UNIT_FLOOR);

    expect([...placed].filter((n) => !removed.has(n)).sort(),
      'these are `_inst_atomic` destinations in _inst_units\' systemd arm and no `rm -f` operand in '
      + '_uninst_units\' systemd arm that this census can RESOLVE names them — an operand it cannot '
      + 'resolve (a file-scope global, a `${x:?}` modifier) is not read as a removal. Add them to '
      + 'that `rm -f`, spelled literally.')
      .toEqual([]);

    // THE ROW WHERE NEITHER SIDE IS A LITERAL, anchored to the array
    // `ccd/ccrc` declares. The comparison above cannot pin it alone: if the
    // resolver lost BOTH spellings (`$role_unit` here, `${BOX_UNIT_NAMES[n]}`
    // in the removal) the two sets would compare equal, both simply missing
    // the pair. After the comparison, so that a real orphan is reported as an
    // orphan rather than as a resolver fault.
    for (const u of arrayElements('BOX_UNIT_NAMES')) {
      expect(placed,
        `the placement census does not contain ${u} (a BOX_UNIT_NAMES element): either \`$role_unit\` `
        + 'no longer resolves to it, or _inst_units no longer places it')
        .toContain(u);
    }
  });

  it('the uninstall census removes no systemd unit file the install spine does not place', () => {
    const placed = placedUnits();
    const removed = removedUnits();
    expect(removed.size,
      'the _uninst_units extractor found too few removed unit files — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(UNIT_FLOOR);

    expect([...removed].filter((n) => !placed.has(n)).sort(),
      'these are `rm -f` operands in _uninst_units\' systemd arm and no `_inst_atomic` destination in '
      + '_inst_units names them. One of three: a placement was deleted from _inst_units, it moved '
      + 'somewhere this file does not read (header: STATED SCOPE), or the removal is stale.')
      .toEqual([]);

    for (const u of arrayElements('BOX_UNIT_NAMES')) {
      expect(removed,
        `the removal census does not contain ${u} (a BOX_UNIT_NAMES element): either `
        + '`${BOX_UNIT_NAMES[n]}` no longer resolves to it, or _uninst_units no longer removes it')
        .toContain(u);
    }
  });

  it('every non-template systemd unit the install spine places is stopped and disabled by the uninstall', () => {
    const placed = placedUnits();
    const disabled = disabledUnits();
    // Both floors: this case filters the PLACED set, so an empty one would
    // make it pass on its own however the disable census reads.
    expect(placed.size,
      'the _inst_units extractor found too few placed unit files — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(UNIT_FLOOR);
    expect(disabled.size,
      'the `disable --now` extractor over _uninst_units found too few units — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(UNIT_FLOOR);

    expect([...placed].filter((u) => !isTemplate(u) && !disabled.has(u)).sort(),
      'these are non-template `_inst_atomic` destinations in _inst_units and no `systemctl … disable '
      + '--now` operand in _uninst_units\' systemd arm names them. Add them to its `disable --now` loop.')
      .toEqual([]);
  });

  it('no template unit is a `disable --now` operand in the uninstall', () => {
    // A bare template name is never enabled, only its instances are, and
    // systemd refuses it for any runtime operation — so `disable --now` on one
    // fails at the `--now` stop, on every uninstall, for ever. `_uninst_units`
    // removes its template pair by `rm -f` only, and says so; this is that
    // ruling as a derived rule rather than one test's argv assertion.
    const disabled = disabledUnits();
    expect(disabled.size,
      'the `disable --now` extractor over _uninst_units found too few units — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(UNIT_FLOOR);

    expect([...disabled].filter(isTemplate).sort(),
      'these template units (`name@.suffix`) are `systemctl … disable --now` operands in '
      + '_uninst_units\' systemd arm. Remove them from that call: a template is removed by `rm -f` only.')
      .toEqual([]);
  });
});

describe('deploy/deploy.sh, the fallback installer, places everything `ccrc install` places', () => {
  // ONE WAY, install ⊆ deploy (header: AND AGAINST deploy.sh). Both floors in
  // each case: it filters the PLACED set, so an empty one would pass on its
  // own however deploy.sh reads, and an empty deploy side would red every name
  // for a reason that is this file's, not deploy.sh's.
  //
  // DEPLOY_SH_WITHHOLDS (D-3287, spec §19 of
  // docs/superpowers/specs/2026-09-20-centralised-update-management-design.md).
  // deploy.sh is deliberately NOT taught the update-sync/watchdog names: the
  // projection reader (`_upd_intent_state` in ccd/ccrc) treats an absent
  // `ccd-update-sync.timer` unit file as "not configured → follow stable", and
  // a deploy.sh fleet box must keep reading that way. Placing the timer's unit
  // file via deploy.sh would flip that box to "configured, never synced →
  // refuse" and break every no-`--to` update there. This is a declared,
  // EXACT, two-sided exemption, not the one-way kind the graphify-link comment
  // above warns against (`_inst_graphify_engine`'s "WHY A SECOND PLACEMENT
  // SOURCE RATHER THAN AN EXEMPTION": "An exemption would protect one
  // direction only"): here BOTH directions are asserted below — each withheld
  // name must be placed by `ccrc install` (a stale entry reds direction 1) and
  // must NOT be placed by deploy.sh (direction 2 reds the day someone teaches
  // deploy.sh to place one, telling them to remove it from this list).
  const DEPLOY_SH_WITHHOLDS = {
    bins: ['ccd-update-sync'],
    // The settings pair (D-6915) is withheld for its own reason, not update-sync's: it is ccrc's install spine's,
    // placed on every Linux role and enabled by `_inst_enable`, while deploy.sh places no timer of the update lane's
    // kind and writes no install record, so a deploy.sh-placed tree would run a timer over no `ccrc install` act.
    units: ['ccd-update-sync.service', 'ccd-update-sync.timer', 'ccrc-update-watchdog.service', 'ccrc-update-watchdog.timer',
      'ccrc-settings.service', 'ccrc-settings.timer'],
  } as const;

  it('every binary _inst_bins places, deploy.sh places too (except DEPLOY_SH_WITHHOLDS.bins)', () => {
    const placed = placedBins();
    const deployed = deployPlacedBins();
    expect(placed.size,
      'the _inst_bins extractor found too few placed binaries — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(BIN_FLOOR);
    expect(deployed.size,
      'the deploy.sh `install_atomic` extractor found too few binaries under .local/bin — it has gone stale, unless deploy.sh really lost most of them')
      .toBeGreaterThan(BIN_FLOOR);

    expect([...placed].filter((n) => !deployed.has(n) && !(DEPLOY_SH_WITHHOLDS.bins as readonly string[]).includes(n)).sort(),
      `these are placed into ${BIN_DIR} by _inst_bins' \`_inst_atomic\` destinations and no \`install_atomic\` `
      + `destination in ${DEPLOY_WHERE} places them under .local/bin, so a fallback deploy ships them into ~/ccrc `
      + 'and never onto PATH. Add `install_atomic ccd/<name> .local/bin/<name> 755` to its agent lane. '
      + '(_inst_graphify_engine\'s link is not compared — header: READING deploy.sh.)')
      .toEqual([]);

    // Direction 1: every withheld bin name really is placed by `ccrc install`
    // — a stale entry (renamed or dropped from _inst_bins) reds here.
    expect([...DEPLOY_SH_WITHHOLDS.bins].filter((n) => !placed.has(n)).sort(),
      'these DEPLOY_SH_WITHHOLDS.bins names are not in placedBins() (ccrc install no longer places them) — '
      + 'the exemption is stale, remove the name from DEPLOY_SH_WITHHOLDS.bins')
      .toEqual([]);
    // Direction 2: deploy.sh really does NOT place any withheld bin name — if
    // it starts to, the exemption must be removed (D-3287's whole argument).
    expect([...DEPLOY_SH_WITHHOLDS.bins].filter((n) => deployed.has(n)).sort(),
      'these DEPLOY_SH_WITHHOLDS.bins names ARE placed by deploy.sh now — the exemption no longer holds, '
      + 'remove them from DEPLOY_SH_WITHHOLDS.bins so this case checks them like any other name')
      .toEqual([]);
  });

  // THE OTHER WAY, for binaries only (wave 17, D-5313): a name the fallback
  // deploy puts on PATH and the install spine does not is a file a box moved
  // only by `ccrc update` keeps at whatever version the last fallback deploy
  // left (`ccrc-api` was that name until wave 17). No exemption list: deploy.sh
  // places nothing under .local/bin that the spine should not.
  it('every binary deploy.sh places under .local/bin, _inst_bins places too (wave 17)', () => {
    const placed = placedBins();
    const deployed = deployPlacedBins();
    expect(deployed.size,
      'the deploy.sh `install_atomic` extractor found too few binaries under .local/bin — it has gone stale, unless deploy.sh really lost most of them')
      .toBeGreaterThan(BIN_FLOOR);
    expect([...deployed].filter((n) => !placed.has(n)).sort(),
      `these are placed under .local/bin by an \`install_atomic\` in ${DEPLOY_WHERE} and by no \`_inst_atomic\` `
      + `destination in _inst_bins, so a box moved only by \`ccrc update\` keeps whatever copy the last fallback deploy `
      + 'left, or none. Place them in _inst_bins (and remove them in _uninst_tree_bins).')
      .toEqual([]);
    expect(deployed, 'this reader no longer sees `ccrc-api` in deploy.sh — the row checks a set that lost its reason')
      .toContain('ccrc-api');
  });

  it('every systemd unit file _inst_units places, deploy.sh places too (except DEPLOY_SH_WITHHOLDS.units)', () => {
    const placed = placedUnits();
    const deployed = deployPlacedUnits();
    expect(placed.size,
      'the _inst_units extractor found too few placed unit files — it has gone stale, unless the function it reads really lost most of them')
      .toBeGreaterThan(UNIT_FLOOR);
    expect(deployed.size,
      'the deploy.sh `_unit_atomic` extractor found too few unit files — it has gone stale, unless deploy.sh really lost most of them')
      .toBeGreaterThan(UNIT_FLOOR);

    expect([...placed].filter((u) => !deployed.has(u) && !(DEPLOY_SH_WITHHOLDS.units as readonly string[]).includes(u)).sort(),
      'these are `_inst_atomic` destinations in _inst_units\' systemd arm and no `_unit_atomic` destination in '
      + `${DEPLOY_WHERE} places them, in either lane's remote build command, so a fallback deploy ships them into `
      + '~/ccrc and systemd never sees them. Add `_unit_atomic ~/ccrc/deploy/systemd/<unit> '
      + '~/.config/systemd/user/<unit>` to the chain of the lane that runs the unit.')
      .toEqual([]);

    // Direction 1: every withheld unit name really is placed by `ccrc install`
    // — a stale entry reds here.
    expect([...DEPLOY_SH_WITHHOLDS.units].filter((u) => !placed.has(u)).sort(),
      'these DEPLOY_SH_WITHHOLDS.units names are not in placedUnits() (ccrc install no longer places them) — '
      + 'the exemption is stale, remove the name from DEPLOY_SH_WITHHOLDS.units')
      .toEqual([]);
    // Direction 2: deploy.sh really does NOT place any withheld unit name —
    // spec §19 keeps deploy.sh untouched on purpose (D-3287); if that changes,
    // this reds and the exemption must be removed.
    expect([...DEPLOY_SH_WITHHOLDS.units].filter((u) => deployed.has(u)).sort(),
      'these DEPLOY_SH_WITHHOLDS.units names ARE placed by deploy.sh now — the exemption no longer holds, '
      + 'remove them from DEPLOY_SH_WITHHOLDS.units so this case checks them like any other name')
      .toEqual([]);
  });

  it('deploy.sh enables no template unit, and no instance of a template either installer places or the repository ships', () => {
    // A bare template cannot be enabled, and an INSTANCE is not a deploy's to
    // arm: a session's is `ccd`'s, and a GPT lane's is the step that adopts the
    // lane (Plan 3). `ccrc install`'s `_inst_enable` arms neither. The families
    // are DERIVED from the templates the two installers place and the
    // repository ships, not typed, so this binds `claude-session@` and
    // `ccrc-codex-usage@` alike, and any template added later — plus one family named below.
    const enabled = deployEnabled();
    expect(enabled.size,
      'the `systemctl … enable` extractor over deploy.sh found too few units — it has gone stale, unless deploy.sh really stopped enabling most of them')
      .toBeGreaterThan(ENABLE_FLOOR);
    // ...and every template unit file this repository SHIPS, placed or not
    // (`git ls-files`, by basename). PLUS ONE family no file here names any
    // more: `ccgpt-usage@`, another repository's template on a live fleet box
    // (FOREIGN_LIVE_BOX_UNIT_PREFIX, below). Until Plan 3a this repository
    // shipped a pair under that name, so the derivation caught it. The rename
    // to `ccrc-codex-usage@` (D-3717)
    // would have dropped it silently, and a deploy that armed one of ITS
    // instances would arm another tool's publisher.
    const shipped = [...trackedFiles()].map((f) => path.posix.basename(f)).filter(isTemplate);
    const templates = [...placedUnits(), ...deployPlacedUnits(), ...shipped].filter(isTemplate);
    expect(templates.length,
      'neither installer places a template unit and the repository ships none, so the instance half of this case would check nothing — an extractor has gone stale')
      .toBeGreaterThan(0);
    const families = [...new Set([...templates.map((t) => t.slice(0, t.indexOf('@') + 1)), FOREIGN_LIVE_BOX_UNIT_PREFIX])];

    expect([...enabled].filter((u) => isTemplate(u) || families.some((f) => u.startsWith(f))).sort(),
      `these \`systemctl … enable\` operands in ${DEPLOY_WHERE} are a template unit (\`name@.suffix\`) or an `
      + `instance of one an installer places or the repository ships (${families.join(', ')}). Remove them from the enable chain: a template `
      + 'is placed and never enabled, and its instances are armed per session or per lane, not by a deploy.')
      .toEqual([]);
  });
});

// Review fix round 1 (mut-1, important, refuter-confirmed): the describe above
// checks ONE direction only (install ⊆ deploy) and never asks whether a
// destination — on EITHER installer — is a name another repository already
// owns on the live fleet box. `_inst_atomic`, `install_atomic` and
// `_unit_atomic` all REPLACE whatever already sits at their destination, with
// no ownership check, so a one-word slip there cuts a live lane over, or
// overwrites an enabled foreign unit, silently. Declared ONCE, so every
// reader below checks the same set: `ccgpt` is the other repository's
// launcher, `ccgpt-proxy` its shim and `ccgpt-usage` its usage-window
// publisher — none of them ours, ever (D-3478). `ccgpt-usage@` is the PREFIX
// of its unit template and of every instance of it (an enabled
// `ccgpt-usage@<id>.timer` already exists there), so a destination that only
// STARTS WITH it is refused too, not only an exact match (D-3172).
const FOREIGN_LIVE_BOX_NAMES = new Set(['ccgpt', 'ccgpt-proxy', 'ccgpt-usage']);
const FOREIGN_LIVE_BOX_UNIT_PREFIX = 'ccgpt-usage@';

describe('neither installer ever writes a name another repository owns on the live fleet box (D-3478, D-3172)', () => {
  it('no _inst_bins/_inst_units placement, and no deploy.sh install_atomic/_unit_atomic destination, is a foreign name', () => {
    const sources: [string, Set<string>][] = [
      ['_inst_bins', placedBins()],
      ['_inst_units', placedUnits()],
      [`${DEPLOY_WHERE}'s install_atomic`, deployPlacedBins()],
      [`${DEPLOY_WHERE}'s _unit_atomic`, deployPlaced('_unit_atomic', DEPLOY_UNIT_DIRS)],
      [`${DEPLOY_WHERE}'s _graph_units`, deployRenderedUnits()],
    ];
    // Vacuity, before anything else: an empty destination set would pass
    // every assertion below for free, and say nothing about the live box.
    for (const [label, set] of sources) {
      expect(set.size, `${label}'s destination reader found nothing — it has gone stale, so this pin would check nothing`)
        .toBeGreaterThan(0);
    }
    for (const [label, set] of sources) {
      const foreign = [...set]
        .filter((n) => FOREIGN_LIVE_BOX_NAMES.has(n) || n.startsWith(FOREIGN_LIVE_BOX_UNIT_PREFIX))
        .sort();
      expect(foreign,
        `${label} writes ${JSON.stringify(foreign)}: on the live fleet box another repository already owns that `
        + 'name — ccgpt is its launcher, ccgpt-proxy its shim, ccgpt-usage its publisher (D-3478), and '
        + 'ccgpt-usage@ is its unit template and every instance of it, with an instance already enabled there '
        + '(D-3172). `_inst_atomic`, `install_atomic` and `_unit_atomic` all replace whatever already sits at '
        + 'their destination, so a name here would cut the live lane over, or replace an enabled foreign unit, '
        + 'silently. Rename the destination.')
        .toEqual([]);
    }
  });

  it('ccrc\'s usage pair is placed under its OWN name, and nothing else of a usage family is (Plan 3a Task 6)', () => {
    // The rename is what keeps the guard above green. A usage template placed
    // under any other spelling, or a second one, is a decision to record here.
    const usage = [...placedUnits()].filter((u) => isTemplate(u) && /usage@/.test(u)).sort();
    expect(usage, 'the usage template _inst_units places is not ccrc\'s own pair')
      .toEqual(['ccrc-codex-usage@.service', 'ccrc-codex-usage@.timer']);
    expect(usage.filter((u) => u.startsWith(FOREIGN_LIVE_BOX_UNIT_PREFIX))).toEqual([]);
  });
});

describe('ccd\'s pair (D-3696): the body under ~/.local/libexec is placed, removed and backed up as one pair with its launcher', () => {
  it('both installers run the ONE tracked publisher, and it declares one launcher under .local/bin and one body under .local/libexec/ccrc', () => {
    const { entryDest, bodyDest, bodySource, templateSource } = pairDecl();
    expect(entryDest).toMatch(/^\.local\/bin\/[^/]+$/);
    expect(bodyDest, 'the body lives in ccrc\'s own libexec directory').toMatch(/^\.local\/libexec\/ccrc\/[^/]+$/);
    expect([bodySource, templateSource]).toEqual(['ccd/ccd', 'ccd/ccd-entry.py']);
    expect(pairBin(fnBody('_inst_bins'), '_inst_ccd_pair', '_inst_bins').size, '_inst_bins publishes the pair').toBe(1);
    expect(pairBin(deployCode(), 'install_ccd_pair', DEPLOY_WHERE).size, 'deploy.sh publishes the pair').toBe(1);
    expect(pairHelperFrom(fnBody('_inst_ccd_pair'), '$tree/', '_inst_ccd_pair')).toBe(PAIR_HELPER_REL);
    expect(pairHelperFrom(deployPairBody(), '~/ccrc/', 'install_ccd_pair')).toBe(PAIR_HELPER_REL);
  });

  it('the launcher derives its body from the SAME two paths the publisher declares (D-3699: the publisher re-asks the launcher\'s question)', () => {
    const { entryDest, bodyDest } = pairDecl();
    const launcher = readFileSync(path.resolve(here, '..', '..', 'ccd', 'ccd-entry.py'), 'utf8');
    const one = (name: string): string => {
      const all = [...launcher.matchAll(new RegExp(`^${name} = '([^'\\n]+)'$`, 'gm'))];
      expect(all, `ccd/ccd-entry.py declares ${name} once`).toHaveLength(1);
      return all[0]![1]!;
    };
    expect(one('ENTRY_SUFFIX')).toBe(`/${entryDest}`);
    expect(one('BODY_SUFFIX')).toBe(`/${bodyDest}`);
  });

  it('the uninstall census removes the body by name, and its directory only with rmdir — never rm -r', () => {
    const { bodyDest } = pairDecl();
    const body = fnBody('_uninst_tree_bins');
    expect(rmFOperands(body), `_uninst_tree_bins does not rm -f the body at $HOME/${bodyDest}`).toContain(`$HOME/${bodyDest}`);
    const dir = `$HOME/${path.posix.dirname(bodyDest)}`;
    expect(calls(body, 'rmdir').map(operands), `_uninst_tree_bins does not rmdir ${dir} (only-if-empty)`).toContainEqual([dir]);
    const recursive = calls(body, 'rm').filter((a) => /^-[A-Za-z]*[rR]/.test(a[0] ?? '')).flatMap(operands)
      .filter((o) => o === dir || o.startsWith('$HOME/.local/libexec'));
    expect(recursive, 'a recursive rm reaches into ~/.local/libexec, where an operator\'s files may live').toEqual([]);
  });

  it('the update backup takes the body and then the launcher — arm 3 restores in that order', () => {
    const { bodyDest, entryDest } = pairDecl();
    const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
    const b = sources.indexOf(`$HOME/${bodyDest}`);
    const e = sources.indexOf(`$HOME/${entryDest}`);
    expect(b, `_upd_backup_set does not back up the body at $HOME/${bodyDest}`).toBeGreaterThan(-1);
    expect(e, `_upd_backup_set does not back up the launcher at $HOME/${entryDest}`).toBeGreaterThan(-1);
    expect(b, 'the body must be backed up (and so restored) BEFORE the launcher that names its digest').toBeLessThan(e);
  });
});

// The seven libraries the body pins (D-6913, D-7463, wave 5, the Overlord W1 pool set and ccd arms, the door process, the model aliases), each held to the same four facts.
for (const prefix of ['', 'TRAIN_', 'LEASE_', 'POOLSET_', 'LONGLIVED_', 'DOOR_', 'ALIASES_'] as const) {
describe(`ccd's ${prefix === '' ? 'library (D-6913)' : prefix === 'TRAIN_' ? 'second library (D-7463)' : prefix === 'LEASE_' ? 'third library (wave 5)' : prefix === 'POOLSET_' ? 'fourth library (the pool set)' : prefix === 'LONGLIVED_' ? 'fifth library (the ccd arms)' : prefix === 'DOOR_' ? 'sixth library (the door process)' : 'seventh library (the model aliases)'}: the file the body pins is placed by the pair publisher, removed by name and backed up before the body`, () => {
  it('the publisher declares it once, under a lib/ directory beside the body, and it is a tracked file', () => {
    const { libSource, libDest } = libDecl(prefix);
    const { bodyDest } = pairDecl();
    expect(libDest, 'the library lives in lib/ beside the body').toBe(`${path.posix.dirname(bodyDest)}/lib/${path.posix.basename(libSource)}`);
    expect(trackedFiles().has(libSource), `${libSource} is not tracked`).toBe(true);
  });

  it('the uninstall removes the library by name and its directory only with rmdir, before the directory that holds it', () => {
    const { libDest } = libDecl(prefix);
    const { bodyDest } = pairDecl();
    const body = fnBody('_uninst_tree_bins');
    expect(rmFOperands(body), `_uninst_tree_bins does not rm -f the library at $HOME/${libDest}`).toContain(`$HOME/${libDest}`);
    const libDir = `$HOME/${path.posix.dirname(libDest)}`;
    const dirs = calls(body, 'rmdir').map(operands);
    expect(dirs, `_uninst_tree_bins does not rmdir ${libDir} (only-if-empty)`).toContainEqual([libDir]);
    expect(dirs.findIndex((o) => o[0] === libDir), 'the library directory is removed before its parent')
      .toBeLessThan(dirs.findIndex((o) => o[0] === `$HOME/${path.posix.dirname(bodyDest)}`));
  });

  it('the update backup takes the library BEFORE the body that pins it — arm 3 restores in that order', () => {
    const { libDest } = libDecl(prefix);
    const { bodyDest } = pairDecl();
    const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
    expect(sources.indexOf(`$HOME/${libDest}`), `_upd_backup_set does not back up the library at $HOME/${libDest}`).toBeGreaterThan(-1);
    expect(sources.indexOf(`$HOME/${libDest}`)).toBeLessThan(sources.indexOf(`$HOME/${bodyDest}`));
  });

  it('deploy.sh backs the library up before the body, in the same remote command', () => {
    const { libDest } = libDecl(prefix);
    const { bodyDest } = pairDecl();
    const text = deployText();
    const l = text.indexOf(`~/${libDest}`);
    const b = text.indexOf(`~/${bodyDest} ~/ccrc-backups`);
    expect(l, `deploy.sh does not back up the library at ~/${libDest}`).toBeGreaterThan(-1);
    expect(l).toBeLessThan(b);
  });

  if (prefix === 'TRAIN_') {
    it('the second library is backed up right after the first, by the update and by deploy.sh', () => {
      const first = libDecl().libDest; const second = libDecl(prefix).libDest;
      const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
      expect(sources.indexOf(`$HOME/${second}`)).toBe(sources.indexOf(`$HOME/${first}`) + 1);
      const text = deployText();
      expect(text.indexOf(`[ ! -f ~/${first} ] || cp -a`)).toBeLessThan(text.indexOf(`[ ! -f ~/${second} ] || cp -a`));
    });
  }
  if (prefix === 'LEASE_') {
    it('the third library is backed up right after the second, by the update and by deploy.sh', () => {
      const second = libDecl('TRAIN_').libDest; const third = libDecl(prefix).libDest;
      const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
      expect(sources.indexOf(`$HOME/${third}`)).toBe(sources.indexOf(`$HOME/${second}`) + 1);
      const text = deployText();
      expect(text.indexOf(`[ ! -f ~/${second} ] || cp -a`)).toBeLessThan(text.indexOf(`[ ! -f ~/${third} ] || cp -a`));
    });
  }
  if (prefix === 'POOLSET_') {
    it('the fourth library is backed up right after the third, by the update and by deploy.sh', () => {
      const third = libDecl('LEASE_').libDest; const fourth = libDecl(prefix).libDest;
      const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
      expect(sources.indexOf(`$HOME/${fourth}`)).toBe(sources.indexOf(`$HOME/${third}`) + 1);
      const text = deployText();
      expect(text.indexOf(`[ ! -f ~/${third} ] || cp -a`)).toBeLessThan(text.indexOf(`[ ! -f ~/${fourth} ] || cp -a`));
    });
  }
  if (prefix === 'LONGLIVED_') {
    it('the fifth library is backed up right after the fourth, by the update and by deploy.sh', () => {
      const fourth = libDecl('POOLSET_').libDest; const fifth = libDecl(prefix).libDest;
      const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
      expect(sources.indexOf(`$HOME/${fifth}`)).toBe(sources.indexOf(`$HOME/${fourth}`) + 1);
      const text = deployText();
      expect(text.indexOf(`[ ! -f ~/${fourth} ] || cp -a`)).toBeLessThan(text.indexOf(`[ ! -f ~/${fifth} ] || cp -a`));
    });
  }
  if (prefix === 'DOOR_') {
    it('the sixth library is backed up right after the fifth, by the update and by deploy.sh', () => {
      const fifth = libDecl('LONGLIVED_').libDest; const sixth = libDecl(prefix).libDest;
      const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
      expect(sources.indexOf(`$HOME/${sixth}`)).toBe(sources.indexOf(`$HOME/${fifth}`) + 1);
      const text = deployText();
      expect(text.indexOf(`[ ! -f ~/${fifth} ] || cp -a`)).toBeLessThan(text.indexOf(`[ ! -f ~/${sixth} ] || cp -a`));
    });
  }
  if (prefix === 'ALIASES_') {
    it('the seventh library is backed up right after the sixth, by the update and by deploy.sh', () => {
      const sixth = libDecl('DOOR_').libDest; const seventh = libDecl(prefix).libDest;
      const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
      expect(sources.indexOf(`$HOME/${seventh}`)).toBe(sources.indexOf(`$HOME/${sixth}`) + 1);
      const text = deployText();
      expect(text.indexOf(`[ ! -f ~/${sixth} ] || cp -a`)).toBeLessThan(text.indexOf(`[ ! -f ~/${seventh} ] || cp -a`));
    });
  }
});
}

/** The docs redactor's two files the pair publisher places beside the body (D-7077): sources and destinations, read from the
 *  same helper, in the order it renames them. */
function redactDecl(): Array<{ source: string; dest: string }> {
  const one = (name: string): string => {
    const all = [...PAIR_HELPER.matchAll(new RegExp(`^${name} = '([^'\\n]+)'$`, 'gm'))];
    if (all.length !== 1) throw new Error(`install-census.test.ts: expected exactly one \`${name} = '…'\` line in ${PAIR_HELPER_REL}, found ${all.length}`);
    return all[0]![1]!;
  };
  return [{ source: one('REDACT_SOURCE'), dest: one('REDACT_DEST') }, { source: one('REDACT_CLI_SOURCE'), dest: one('REDACT_CLI_DEST') }];
}

describe('ccd\'s docs redactor (D-7077, OA-C11 (a)): the two shared/ files the body pins are placed by the pair publisher, removed by name and backed up before the library', () => {
  it('the publisher declares both under a shared/ directory beside the body, and both are tracked files', () => {
    const { bodyDest } = pairDecl();
    for (const { source, dest } of redactDecl()) {
      expect(dest, `${source} lives in shared/ beside the body`).toBe(`${path.posix.dirname(bodyDest)}/shared/${path.posix.basename(source)}`);
      expect(trackedFiles().has(source), `${source} is not tracked`).toBe(true);
    }
  });

  it('the uninstall removes both by name, and shared/ only with rmdir, before the directory that holds it', () => {
    const { bodyDest } = pairDecl();
    const body = fnBody('_uninst_tree_bins');
    const dirs = calls(body, 'rmdir').map(operands);
    for (const { dest } of redactDecl()) {
      expect(rmFOperands(body), `_uninst_tree_bins does not rm -f $HOME/${dest}`).toContain(`$HOME/${dest}`);
    }
    const sharedDir = `$HOME/${path.posix.dirname(redactDecl()[0]!.dest)}`;
    expect(dirs, `_uninst_tree_bins does not rmdir ${sharedDir} (only-if-empty)`).toContainEqual([sharedDir]);
    expect(dirs.findIndex((o) => o[0] === sharedDir), 'shared/ is removed before its parent')
      .toBeLessThan(dirs.findIndex((o) => o[0] === `$HOME/${path.posix.dirname(bodyDest)}`));
  });

  it('the update backup takes both BEFORE the library, and the library before the body — arm 3 restores in that order', () => {
    const { libDest } = libDecl();
    const { bodyDest } = pairDecl();
    const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
    const at = redactDecl().map(({ dest }) => sources.indexOf(`$HOME/${dest}`));
    for (const [i, { dest }] of redactDecl().entries()) expect(at[i], `_upd_backup_set does not back up $HOME/${dest}`).toBeGreaterThan(-1);
    expect(at[0]!).toBeLessThan(at[1]!);
    expect(at[1]!).toBeLessThan(sources.indexOf(`$HOME/${libDest}`));
    expect(sources.indexOf(`$HOME/${libDest}`)).toBeLessThan(sources.indexOf(`$HOME/${bodyDest}`));
  });

  it('deploy.sh backs both up, in the guarded form, before the library, in the same remote command', () => {
    const { libDest } = libDecl();
    const text = deployText();
    const lib = text.indexOf(`[ ! -f ~/${libDest} ] || cp -a`);
    for (const { dest } of redactDecl()) {
      const name = `ccd-shared-${path.posix.basename(dest)}`;
      const guarded = `{ [ ! -f ~/${dest} ] || cp -a ~/${dest} ~/ccrc-backups/$TS/${name}; }`;
      expect(text.indexOf(guarded), `deploy.sh does not back up ~/${dest} as ${name}, guarded`).toBeGreaterThan(-1);
      expect(text.indexOf(guarded), `~/${dest} is backed up after the library`).toBeLessThan(lib);
    }
  });
});

describe('the door program (the Overlord door process A2): backed up by the update and by deploy.sh, before the library and the body that pins it, and removed by the uninstall', () => {
  const progDest = '.local/libexec/ccrc/door-process.mjs';

  it('the update backup takes it right after the redactor, before the library and the body — arm 3 restores in that order', () => {
    const { libDest } = libDecl();
    const { bodyDest } = pairDecl();
    const sources = calls(fnBody('_upd_backup_set'), '_upd_backup_copy').map((a) => a[0]!);
    const at = sources.indexOf(`$HOME/${progDest}`);
    expect(at, '_upd_backup_set does not back up the door program').toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(sources.indexOf(`$HOME/${redactDecl()[1]!.dest}`));
    expect(at).toBeLessThan(sources.indexOf(`$HOME/${libDest}`));
    expect(at).toBeLessThan(sources.indexOf(`$HOME/${bodyDest}`));
  });

  it('deploy.sh backs it up, guarded, before the library, in the same remote command', () => {
    const { libDest } = libDecl();
    const text = deployText();
    const guarded = `{ [ ! -f ~/${progDest} ] || cp -a ~/${progDest} ~/ccrc-backups/$TS/ccd-door-process.mjs; }`;
    expect(text.indexOf(guarded), 'deploy.sh does not back up the door program, guarded').toBeGreaterThan(-1);
    expect(text.indexOf(guarded)).toBeLessThan(text.indexOf(`[ ! -f ~/${libDest} ] || cp -a`));
  });

  it('the uninstall removes it by name', () => {
    expect(rmFOperands(fnBody('_uninst_tree_bins'))).toContain(`$HOME/${progDest}`);
  });
});

describe('every file either installer copies out of the tree is tracked in this repository', () => {
  // Header: AND THE SOURCES. A placement whose source no commit carries dies
  // on every real tree; a fixture that stubs the file hides that (D-3165).
  const tracked = (): Set<string> => {
    const t = trackedFiles();
    expect(t.size, `\`git ls-files\` in ${REPO} listed too few paths — this is not the repository's index`)
      .toBeGreaterThan(TRACKED_FLOOR);
    return t;
  };

  it('every `$tree/<path>` source _inst_bins, _inst_units, _inst_files and _inst_units_darwin read is tracked', () => {
    const t = tracked();
    const sources = ccrcTreeSources();
    expect(sources.size,
      `the source extractor over ${SOURCE_FNS.join(', ')} found too few tree sources — it has gone stale, unless those functions really stopped placing most of them`)
      .toBeGreaterThan(SOURCE_FLOOR);

    expect([...sources].filter((p) => !t.has(p)).sort(),
      `these are \`_inst_atomic\` sources in ${SOURCE_FNS.join(', ')} under the placed tree, and \`git ls-files\` `
      + 'does not list them. `_inst_atomic` dies on a missing source, so every real tree — a release, `ccrc update`, '
      + 'a fresh checkout — fails the install there, while a fixture that stubs the file stays green. Commit the file '
      + 'in the same change that places it, or remove the placement.')
      .toEqual([]);

    // Anchors, after the comparison: the tool itself, and `$role_unit`'s two
    // values — the row where the source is not a literal, so a resolver that
    // lost it would lose it silently.
    expect(sources, 'the source census does not contain `ccd/ccd`: this extractor no longer reads _inst_bins\' placement of it')
      .toContain('ccd/ccd');
    for (const u of arrayElements('BOX_UNIT_NAMES')) {
      expect(sources, `the source census does not contain deploy/${u} (a BOX_UNIT_NAMES element): \`$role_unit\` no longer resolves to it in _inst_units' source`)
        .toContain(`deploy/${u}`);
    }
  });

  it('every source deploy.sh\'s `install_atomic` and `_unit_atomic` read is tracked', () => {
    const t = tracked();
    const sources = deployTreeSources();
    expect(sources.size,
      'the deploy.sh source extractor found too few sources — it has gone stale, unless deploy.sh really stopped placing most of them')
      .toBeGreaterThan(SOURCE_FLOOR);

    expect([...sources].filter((p) => !t.has(p)).sort(),
      `these are sources of \`install_atomic\` (repository-relative) or \`_unit_atomic\` (under ~/ccrc/) in ${DEPLOY_WHERE}, `
      + 'and `git ls-files` does not list them. Either helper aborts the lane on a missing source, so a fallback deploy '
      + 'from any clean checkout dies there. Commit the file in the same change that places it, or remove the placement.')
      .toEqual([]);

    expect(sources, 'the deploy.sh source census does not contain `ccd/ccd`: this reader no longer reads its placement')
      .toContain('ccd/ccd');
  });
});

describe('the id-shaped executables: TOOLCHAIN_EXECUTABLES, _inst_bins and _uninst_wrappers\' case are one list (spec §5 Pin 4)', () => {
  it('every id-shaped name _inst_bins places is in TOOLCHAIN_EXECUTABLES, and the Set names nothing _inst_bins does not place', () => {
    const placed = new Set(idShaped(placedBins()));
    const toolchain = setLiteral('deploy/gen-wrappers.mjs', 'TOOLCHAIN_EXECUTABLES');
    expect(placed.size,
      'the _inst_bins extractor found too few id-shaped placements — it has gone stale, unless the function really lost most of them')
      .toBeGreaterThan(BIN_FLOOR);
    expect(toolchain.size,
      'the TOOLCHAIN_EXECUTABLES reader found too few members — it has gone stale, unless the Set really lost most of them')
      .toBeGreaterThan(BIN_FLOOR);

    expect(minus(placed, toolchain),
      `these are id-shaped names _inst_bins places into ${BIN_DIR}, and deploy/gen-wrappers.mjs's TOOLCHAIN_EXECUTABLES `
      + 'does not name them: the orphan scan walks that directory, and the day one gains a marker every install reports '
      + 'ccrc\'s own executable as an account wrapper nobody claims (D-93). Add them to the Set.')
      .toEqual([]);
    expect(minus(toolchain, placed),
      'these are in TOOLCHAIN_EXECUTABLES and no `_inst_atomic` in _inst_bins places them (D-3173\'s shape): the Set '
      + 'reserves a file ccrc does not ship, and so hides a real orphan at that path. Remove them from the Set, or '
      + 'place the file in the same commit.')
      .toEqual([]);

    for (const anchor of ['ccd', 'ccrc']) {
      expect(toolchain, `TOOLCHAIN_EXECUTABLES does not name \`${anchor}\`: this reader no longer reads the Set whole`)
        .toContain(anchor);
    }
  });

  it('_uninst_wrappers\' exclusion case names exactly the id-shaped names _inst_bins places', () => {
    const placed = new Set(idShaped(placedBins()));
    const skip = uninstWrappersCase();
    expect(skip.size,
      'the _uninst_wrappers case reader found too few names — it has gone stale, unless the case really lost most of them')
      .toBeGreaterThan(BIN_FLOOR);
    expect(minus(skip, new Set(idShaped(skip))),
      'these are in _uninst_wrappers\' case and WRAPPER_ID_RE never matches them, so the test after the case skips them '
      + 'anyway — a dead entry')
      .toEqual([]);

    expect(minus(placed, skip),
      `these are id-shaped names _inst_bins places into ${BIN_DIR} and _uninst_wrappers' case does not skip: a copy that `
      + 'carries a marker would be removed and reported as a WRAPPER before _uninst_tree_bins — which owns the name — '
      + 'gets a say. Add them to the case.')
      .toEqual([]);
    expect(minus(skip, placed),
      'these are in _uninst_wrappers\' case and _inst_bins places no file of that name, so a ccrc-marked wrapper of that '
      + 'name would be kept on the box for ever. Remove them from the case, or place the file.')
      .toEqual([]);
  });

  it('the name every generated Codex launcher execs is placed by _inst_bins behind its `!= server` gate', () => {
    const target = codexLauncherTarget();
    const gated = gatedBins();
    expect(gated.size, 'the GPT-lane gate in _inst_bins places nothing this reader can see — it has gone stale')
      .toBeGreaterThanOrEqual(1);
    expect(minus(gated, placedBins()),
      'the gate reader saw placements the whole-body census did not — one of the two readers is wrong')
      .toEqual([]);
    expect([...gated],
      `shared/wrapper.mjs makes every Codex launcher exec $HOME/.local/bin/${target}, and _inst_bins' GPT-lane gate does `
      + 'not place a file of that name, so every Codex lane on an installed box would exec nothing. Place it behind the '
      + 'gate, or point the emitter at what the gate places.')
      .toContain(target);
    expect([gated.size, [...gated][0]],
      'the GPT-lane block places five files, ccgpt-auth.py first: the library every other lane file will read its '
      + 'credential through is placed before them (codex bridge Stage 1, Task 5)')
      .toEqual([5, 'ccgpt-auth.py']);
  });

  it('both GPT_TOOLCHAIN_ACCOUNT_IDS mirrors are one set, and it reserves every id-shaped name the GPT-lane gate places', () => {
    const ts = setLiteral('shared/roster.ts', 'GPT_TOOLCHAIN_ACCOUNT_IDS');
    const mjs = setLiteral('shared/roster-json.mjs', 'GPT_TOOLCHAIN_ACCOUNT_IDS');
    expect([...ts].sort(),
      'shared/roster.ts and shared/roster-json.mjs reserve different account ids — a roster one parser refuses, the other accepts')
      .toEqual([...mjs].sort());
    const gated = idShaped(gatedBins());
    expect(gated.length,
      'the GPT-lane gate places no id-shaped name this reader can see — so the reservation below would check nothing')
      .toBeGreaterThanOrEqual(1);
    expect(minus(gated, ts),
      'these are id-shaped GPT-lane executables _inst_bins places, and neither roster mirror refuses them as an account '
      + 'id: an account of that name passes the roster and is refused only later, by cmd_wrappers\' locks, without '
      + 'saying why (spec §5.3). Add them to both GPT_TOOLCHAIN_ACCOUNT_IDS.')
      .toEqual([]);
  });
});

describe('every file `ccrc install` copies out of the tree rides the release tarball (spec §11)', () => {
  it('every `$tree/<path>` source _inst_bins, _inst_units, _inst_files and _inst_units_darwin read lies under deploy/build-release.sh\'s PATHSPEC', () => {
    const spec = releasePathspec();
    expect(spec.length, 'the PATHSPEC reader found too few entries — it has gone stale').toBeGreaterThanOrEqual(4);
    const sources = ccrcTreeSources();
    expect(sources.size,
      `the source extractor over ${SOURCE_FNS.join(', ')} found too few tree sources — it has gone stale, unless those functions really stopped placing most of them`)
      .toBeGreaterThan(SOURCE_FLOOR);
    const rides = (p: string): boolean => spec.some((e) => p === e || p.startsWith(`${e}/`));

    expect([...sources].filter((p) => !rides(p)).sort(),
      `these are \`_inst_atomic\` sources in ${SOURCE_FNS.join(', ')}, and deploy/build-release.sh's PATHSPEC `
      + `(${spec.join(' ')}) does not carry them: \`ccrc update\` installs from the release tarball, and \`_inst_atomic\` `
      + 'dies on a missing source after `_inst_tree` has already replaced the box\'s tree — v0.0.2\'s shape (D-3105). '
      + 'Move the file under a PATHSPEC entry, or add its directory to PATHSPEC.')
      .toEqual([]);

    // Anchors, after the comparison. Spec §11's "a release assertion names them
    // anyway" is met by DERIVATION from the gate that places the GPT lane's
    // files, not by a list typed here: every source that gate reads must be
    // one the census above read.
    const gated = gatedSources();
    expect(gated.size, 'the GPT-lane gate reads no source this reader can see — it has gone stale').toBeGreaterThanOrEqual(1);
    for (const src of gated) {
      expect(sources, `${src} is placed behind _inst_bins' GPT-lane gate and the source census does not read it`)
        .toContain(src);
    }
    // Plan 3a Task 6: every TEMPLATE `_inst_units` places is copied out of a
    // source this census read, so the tarball carries it. Derived from the
    // placement, never typed: ccrc's usage pair today.
    for (const t of [...placedUnits()].filter(isTemplate)) {
      expect([...sources].some((s) => path.posix.basename(s) === t),
        `${t} is placed by _inst_units and no tree source the release census read is that file`).toBe(true);
    }
  });
});

// ── the coordination snapshot's helper (delegation broker wave 3, Task 8B) ──────────────────────────────────────────────
// `deploy/coordination-snapshot.mjs` is RUN, never placed: `ccd/ccrc` reaches it as `$CCRC_HERE/../deploy/coordination-snapshot.mjs`
// from the installed tree (so a release carries it with `deploy/`), and the fallback deploy ships it by `scp` beside
// `backup-coord.mjs`. Neither installer copies it to a bin or unit directory, so the placement censuses above do not read it; this
// describe is the census of the other kind of dependency: every deploy helper `ccd/ccrc`'s backup callers run exists, is tracked,
// rides the release, and is shipped by the fallback. It also holds the verb's three registrations (usage line, dispatch, prose) together.
describe('the coordination snapshot helper: run from the installed tree, shipped by both installers, registered as a verb (Task 8B)', () => {
  const HELPER_REL = 'deploy/coordination-snapshot.mjs';
  const callers = ['_upd_backup', '_bak_snap_class', '_bak_thin', 'cmd_coordination_snapshot'] as const;
  const bodyOfFn = (name: string): string => {
    const m = new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?\\n\\}$`, 'm').exec(CCRC);
    if (m === null) throw new Error(`install-census.test.ts: ccd/ccrc has no ${name}() — this reader has gone stale`);
    return m[0].split('\n').map((l) => scanLine(l).code).join('\n');
  };

  it('each caller runs it as `$CCRC_HERE/../deploy/coordination-snapshot.mjs` under the resolved Node with `--no-warnings`, and the file is tracked and rides the release', () => {
    for (const fn of callers) {
      expect(bodyOfFn(fn), fn).toMatch(/\$CCRC_HERE\/\.\.\/deploy\/coordination-snapshot\.mjs/);
    }
    // The Node is `"$CCRC_NODE"`, the one `_pn_resolve` chose (effortless install wave 5), never a bare `node`.
    expect(bodyOfFn('_upd_backup'), '_upd_backup').toMatch(/"\$CCRC_NODE" --no-warnings "\$CCRC_HERE\/\.\.\/deploy\/coordination-snapshot\.mjs"/);
    // The three that name the path once, in a variable, and run `"$CCRC_NODE" --no-warnings "$helper"` (`_bak_thin` joined in wave 23, D-6353).
    for (const fn of ['_bak_snap_class', '_bak_thin', 'cmd_coordination_snapshot']) {
      expect(bodyOfFn(fn), fn).toMatch(/helper="\$CCRC_HERE\/\.\.\/deploy\/coordination-snapshot\.mjs"/);
      expect(bodyOfFn(fn), fn).toMatch(/"\$CCRC_NODE" --no-warnings "\$helper"/);
    }
    expect(trackedFiles(), `${HELPER_REL} must be tracked`).toContain(HELPER_REL);
    const spec = releasePathspec();
    expect(spec.some((e) => HELPER_REL === e || HELPER_REL.startsWith(`${e}/`)), `PATHSPEC (${spec.join(' ')}) must carry ${HELPER_REL}`).toBe(true);
  });

  it('every deploy helper those callers (and `_upd_backup`\'s SQLite step) run exists and is tracked', () => {
    const named = new Set<string>();
    for (const fn of [...callers, 'cmd_backup']) {
      for (const m of bodyOfFn(fn).matchAll(/\$CCRC_HERE\/\.\.\/(deploy\/[A-Za-z0-9._-]+\.mjs)/g)) named.add(m[1]!);
    }
    expect([...named].sort()).toEqual(['deploy/backup-coord.mjs', 'deploy/coordination-snapshot.mjs']);
    const tracked = trackedFiles();
    const spec = releasePathspec();
    for (const f of named) {
      expect(tracked, `${f} must be tracked`).toContain(f);
      expect(spec.some((e) => f === e || f.startsWith(`${e}/`)), `${f} must ride the release`).toBe(true);
    }
  });

  it('the fallback deploy ships it to the box before it runs it, as it ships backup-coord.mjs, and installs it nowhere', () => {
    const deploy = readFileSync(DEPLOY_PATH, 'utf8').split('\n').map((l) => scanLine(l).code).join('\n');
    const ship = /"\$\{SCP\[@\]\}" (deploy\/[a-z.-]+\.mjs) "\$BOX":ccrc-backups\/([a-z.-]+\.mjs)/g;
    const shipped = [...deploy.matchAll(ship)].map((m) => `${m[1]} -> ${m[2]}`);
    expect(shipped).toEqual(expect.arrayContaining([
      'deploy/backup-coord.mjs -> backup-coord.mjs', 'deploy/coordination-snapshot.mjs -> coordination-snapshot.mjs',
    ]));
    expect(deploy).not.toMatch(/install_atomic[^\n]*coordination-snapshot/);
    expect([...placedBins(), ...placedUnits()].join(' ')).not.toMatch(/coordination-snapshot/);
  });

  it('the verb is registered in all three places: the usage line, the dispatch table and the prose block', () => {
    const usage = /^usage: \$PROG \{([^}]*)\}$/m.exec(CCRC);
    expect(usage, 'ccd/ccrc has no usage line').not.toBeNull();
    const verbs = usage![1]!.split('|');
    expect(verbs).toContain('coordination-snapshot');
    expect(verbs.indexOf('coordination-snapshot')).toBe(verbs.indexOf('backup') + 1);
    expect(CCRC).toMatch(/^ {2}coordination-snapshot\) cmd_coordination_snapshot "\$@" ;;$/m);
    expect(CCRC).toMatch(/^ {2}coordination-snapshot\n {12}validate --from /m);
    // Every verb the dispatch names is in the usage line, and the reverse: the pair cannot drift.
    const dispatch = [...CCRC.matchAll(/^ {2}([a-z][a-z-]*)\) +(?:cmd_[a-z_]+|exec node)[^\n]*;;$/gm)].map((m) => m[1]!);
    expect(dispatch.length).toBeGreaterThan(15);
    for (const v of dispatch) expect(verbs, `dispatch verb ${v}`).toContain(v);
  });

  it('`settings` (D-6914) is registered in all three places, right after coordination-snapshot, and is no installed file', () => {
    const verbs = /^usage: \$PROG \{([^}]*)\}$/m.exec(CCRC)![1]!.split('|');
    expect(verbs.filter((v) => v === 'settings'), 'one usage entry').toHaveLength(1);
    expect(verbs.indexOf('settings')).toBe(verbs.indexOf('coordination-snapshot') + 1);
    expect(CCRC.match(/^ {2}settings\) cmd_settings "\$@" ;;$/gm), 'one dispatch arm').toHaveLength(1);
    expect(CCRC).toMatch(/^ {2}settings {2}print what each setting a fleet or server node reads resolves to$/m);
    // The verb writes one file of its own, and no unit, binary or helper carries it: it is the verb that writes it.
    expect(bodyOfFn('cmd_settings')).toMatch(/BOX_SETTINGS_JSON/);
    expect([...placedBins(), ...placedUnits()].join(' ')).not.toMatch(/box-settings/);
  });

  it('the backup prose names the manifest and both sidecars wherever it says what ~/ccrc-backups/<ts>/ holds', () => {
    const usageBackup = /^ {2}backup {4}take update's backup step standalone:[\s\S]*?\n {2}coordination-snapshot/m.exec(CCRC);
    expect(usageBackup, 'the usage prose for `backup` moved').not.toBeNull();
    expect(usageBackup![0]).toMatch(/coordination-snapshot\.json/);
    expect(usageBackup![0]).toMatch(/delegation journal and checkpoint/);
    expect(bodyOfFn('_upd_backup')).toMatch(/coordination sidecars and manifest/);
  });
});

// ── the box token's files (box-token lifecycle wave 1, Task B3; spec 2026-10-07 §8) ──
// The static half of `ccrc-uninstall.test.ts`'s behavioural case: the two
// node records are `rm -f` operands of `_uninst_tree_bins`, spelled through
// file-scope globals whose values are pinned to L0's `NODE_FILES.tokenGeneration`
// and the report's name; and no `rm` in any uninstall function names a box-token
// value or state file or anything under `~/.cc-secrets`. `--purge`'s `rm -rf`
// of `~/.ccrc` names none of them, so it stays legal.
describe('the box token\'s files: uninstall removes the two node records and names no value, state or fleet token file (Task B3)', () => {
  /** A file-scope `NAME="…"` assignment in ccd/ccrc, which must appear exactly once. */
  const fileScope = (name: string): string => {
    const all = [...CCRC.matchAll(new RegExp(`^${name}="([^"]*)"$`, 'gm'))];
    expect(all.length, `${name}= is assigned ${all.length} times at file scope in ccd/ccrc`).toBe(1);
    return all[0]![1]!;
  };

  it('_uninst_tree_bins removes both node records, through globals that name NODE_FILES.tokenGeneration and token-sync.json', async () => {
    const { NODE_FILES } = await import('../../shared/agent-protocol.js');
    expect(fileScope('BOX_TOKEN_GENERATION_FILE')).toBe(`$HOME/.ccrc/${NODE_FILES.tokenGeneration}`);
    expect(fileScope('BOX_TOKEN_SYNC_REPORT')).toBe('$HOME/.ccrc/token-sync.json');
    expect(rmFOperands(fnBody('_uninst_tree_bins')))
      .toEqual(expect.arrayContaining(['$BOX_TOKEN_GENERATION_FILE', '$BOX_TOKEN_SYNC_REPORT']));
  });

  it('no rm in cmd_uninstall or an _uninst_ function names a box-token value or state file, or ~/.cc-secrets', () => {
    const fns = [...CCRC.matchAll(/^(cmd_uninstall|_uninst_[a-z_]+)\(\) \{/gm)].map((m) => m[1]!);
    expect(fns.length, 'the uninstall function scan is over nothing').toBeGreaterThan(8);
    const FORBIDDEN = /mail\.token|mail-previous|mail-pending|box-token\.json|box-token-retired|\.cc-secrets/;
    const hits = fns.flatMap((fn) => calls(fnBody(fn), 'rm').flat()
      .filter((w) => FORBIDDEN.test(w)).map((w) => `${fn}: rm … ${w}`));
    expect(hits).toEqual([]);
  });

  it('CONTROL: the FORBIDDEN scan sees a planted removal of the fleet token file', () => {
    const planted = '\n  rm -f -- "$HOME/.cc-secrets/ccrc-mail.token"\n';
    const FORBIDDEN = /mail\.token|mail-previous|mail-pending|box-token\.json|box-token-retired|\.cc-secrets/;
    expect(calls(planted, 'rm').flat().filter((w) => FORBIDDEN.test(w))).toEqual(['$HOME/.cc-secrets/ccrc-mail.token']);
  });
});

// ── D-6051 (ARCH-23 (#527), plan 2026-10-19-consolidation-w0-pins.md Task C0k): the files outside PATH and the unit
// directory. The two describes above hold the `.local/bin` names and the unit files equal between the two
// installers; this one holds every other `install_atomic` / `_inst_atomic` destination either places (plus the
// roster's `mv`), as a home-relative path, so together the three cover every `install_atomic` destination in
// deploy.sh and every `_inst_atomic` one in the install spine. Out of scope: placements made by other means, such as
// the operator-owned `~/.ccrc/remote-control` seed (written with printf, deliberately different defaults per lane)
// and deploy.sh's ccd entry placed through `ccd-entry-install.py`.

/** The spine's functions that place files outside `.local/bin` and the unit directory, and how each is read. */
const FILE_FNS = ['_inst_files', '_inst_skills', '_inst_graphify_skill', '_inst_graph_noise', '_inst_stamp_shipped'];
/** The one placement in the spine that is not an `_inst_atomic`: the roster's generated `accounts.sh`, written to a
 *  `$$` staging name and moved onto its name with `mv -f`. */
const MV_FNS = ['_inst_accounts_sh'];
/** Every other function in `ccd/ccrc` that calls `_inst_atomic`, and why it is not an install lane's placement. */
const OTHER_INST_ATOMIC_FNS: Readonly<Record<string, string>> = {
  _inst_bins: 'its `.local/bin` names are the bins describe\'s; its other placements (the settings reader under '
    + '`.local/libexec/ccrc`, wave 29) are read by `spineFilePaths` beside FILE_FNS',
  _inst_units: 'its unit files are the units describe\'s',
  _inst_units_darwin: 'launchd plists, macOS only; deploy.sh deploys only to the Linux fleet box',
  _exp_ddns_units: 'the opt-in public endpoint\'s DNS units, placed by its own verb, never by install',
  _inst_slice_limits: 'the session slice\'s rendered limits drop-in, inside the user unit directory the units describe\'s',
  _inst_graph_render: 'the graph sweep\'s rendered timer and service (D-7354), whose destinations the units describe reads off `_inst_units`\' RENDERED_UNIT_FNS calls',
};

/** `for NAME in a b c; do` loops in a body, as more values of NAME. */
function loopBindings(body: string, local: Local): Local {
  const out: Local = new Map([...local].map(([k, v]) => [k, new Set(v)]));
  for (const m of body.matchAll(/(?:^|[\s;])for[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]+in[ \t]+([^;\n]+);[ \t]*do\b/g)) {
    const set = out.get(m[1]!) ?? new Set<string>();
    for (const w of shellWords(m[2]!)) set.add(w);
    out.set(m[1]!, set);
  }
  return out;
}

/** A file-scope `NAME="value"` of ccd/ccrc, exactly once, for a name a function body uses without binding it. */
function fileScope(name: string): string | undefined {
  const all = [...CCRC.matchAll(new RegExp(`^${name}="([^"]*)"$`, 'gm'))];
  return all.length === 1 ? all[0]![1]! : undefined;
}

/** A placement word as a home-relative path; throws when it does not resolve to one. */
function homeRelative(fn: string, word: string, local: Local): string[] {
  const withGlobals: Local = new Map(local);
  for (const m of word.matchAll(/\$\{?([A-Za-z_][A-Za-z0-9_]*)/g)) {
    const v = m[1] === 'HOME' || withGlobals.has(m[1]!) ? undefined : fileScope(m[1]!);
    if (v !== undefined) withGlobals.set(m[1]!, new Set([v]));
  }
  return [...resolveWord(word, withGlobals)].map((raw) => {
    const p = path.posix.normalize(raw);
    const rel = p.startsWith('$HOME/') ? p.slice('$HOME/'.length) : p.startsWith('~/') ? p.slice(2) : null;
    if (rel === null || rel.includes('$')) {
      throw new Error(`install-census.test.ts: the placement "${word}" in ${fn} resolves to "${p}", not a path under $HOME`);
    }
    return rel;
  });
}

/** What the install spine places outside `.local/bin` and the unit directory, home-relative. */
function spineFilePaths(): Set<string> {
  const out = new Set<string>();
  // `_inst_bins` places on PATH, which the bins describe holds equal, and beside ccd's body: the settings reader the
  // ccd-* sweeps source (wave 29, D-6980). Its destinations outside `.local/bin` are this describe's.
  {
    const fn = '_inst_bins';
    const body = fnBody(fn);
    const local = assignments(body);
    for (const w of argAt(fn, '_inst_atomic', calls(body, '_inst_atomic'), 1)) {
      for (const p of homeRelative(fn, w, local)) if (!p.startsWith('.local/bin/')) out.add(p);
    }
  }
  for (const fn of FILE_FNS) {
    const body = fnBody(fn);
    const local = loopBindings(body, assignments(body));
    for (const w of argAt(fn, '_inst_atomic', calls(body, '_inst_atomic'), 1)) {
      for (const p of homeRelative(fn, w, local)) out.add(p);
    }
  }
  for (const fn of MV_FNS) {
    const body = fnBody(fn);
    const moves = calls(body, 'mv').map(operands);
    if (moves.length !== 1 || moves[0]!.length !== 2) {
      throw new Error(`install-census.test.ts: ${fn} must place with one two-operand \`mv -f\`; it has ${JSON.stringify(moves)}`);
    }
    for (const p of homeRelative(fn, moves[0]![1]!, assignments(body))) out.add(p);
  }
  return out;
}

/** What deploy.sh's `install_atomic` places outside `.local/bin`, home-relative. */
function deployFilePaths(): Set<string> {
  const all = calls(deployCode(), 'install_atomic');
  everyMentionRead('install_atomic', (g) => calls(g, 'install_atomic').length, 'call(s) of it');
  const out = new Set<string>();
  for (const d of argAt(DEPLOY_WHERE, 'install_atomic', all, 1)) {
    const p = path.posix.normalize(d.replace(/^(?:~|\$HOME)\//, ''));
    if (p.includes('$') || p.startsWith('/')) {
      throw new Error(`install-census.test.ts: deploy.sh's install_atomic destination "${d}" is not a literal home-relative path`);
    }
    if (DEPLOY_BIN_DIRS.some((b) => p.startsWith(`${b.replace(/^~\//, '')}/`))) continue;
    out.add(p);
  }
  return out;
}

describe('deploy/deploy.sh and `ccrc install` place the same files outside PATH and the unit directory (D-6051)', () => {
  it('every `_inst_atomic` call in ccd/ccrc sits in a function this file reads or names', () => {
    const whole = CCRC.split('\n').map((l) => scanLine(l).code).join('\n');
    const total = calls(whole, '_inst_atomic').length;
    const read = [...FILE_FNS, ...Object.keys(OTHER_INST_ATOMIC_FNS)]
      .reduce((n, fn) => n + calls(fnBody(fn), '_inst_atomic').length, 0);
    expect(read, 'an `_inst_atomic` call outside every listed function: list its function in FILE_FNS or '
      + 'OTHER_INST_ATOMIC_FNS').toBe(total);
  });

  it('the two installers place one set of paths', () => {
    const spine = spineFilePaths();
    const deploy = deployFilePaths();
    expect(spine.size, 'the spine reader found too few files: it has gone stale').toBeGreaterThan(10);
    expect(deploy.size, 'the deploy.sh reader found too few files: it has gone stale').toBeGreaterThan(10);
    expect([...spine].filter((p) => !deploy.has(p)).sort(), '`ccrc install` places these and deploy.sh does not')
      .toEqual([]);
    expect([...deploy].filter((p) => !spine.has(p)).sort(), 'deploy.sh places these and `ccrc install` does not')
      .toEqual([]);
    expect(spine, 'the loop-bound skill installers are read').toContain('.cc-sessions/install-worker-skill.sh');
    expect(spine, 'the file-scope stamp path is read').toContain('.ccrc/build.json');
    expect(spine, 'the generated roster is read').toContain('.ccrc/accounts.sh');
  });
});

// ── wave 29 (D-6980): ~/.local/libexec/ccrc ───────────────────────────────
// ccd's body has lived there since D-3696, placed by the entry installer and held by the pair describe above. Wave 29
// adds the settings reader the ccd-* sweeps source, which `_inst_bins` and deploy.sh each place with one atomic copy
// and `_uninst_tree_bins` removes by name. The three sets are read from the source, as every census in this file is.
const LIBEXEC_DIR = '$HOME/.local/libexec/ccrc';
const DEPLOY_LIBEXEC_DIRS = ['.local/libexec/ccrc', '~/.local/libexec/ccrc'];

describe('the libexec census: what _inst_bins places under ~/.local/libexec/ccrc, _uninst_tree_bins removes and deploy.sh places', () => {
  it('W29-I4: the three sets are equal, ccd\'s body apart', () => {
    const ib = fnBody('_inst_bins');
    const placed = census('_inst_bins', 'placement', argAt('_inst_bins', '_inst_atomic', calls(ib, '_inst_atomic'), 1),
      [LIBEXEC_DIR], assignments(ib));
    const ub = fnBody('_uninst_tree_bins');
    const removed = census('_uninst_tree_bins', 'removal', rmFOperands(ub), [LIBEXEC_DIR], assignments(ub));
    const deployed = deployPlaced('install_atomic', DEPLOY_LIBEXEC_DIRS);
    for (const set of [placed, removed, deployed]) { set.delete('ccd'); set.delete('door-process.mjs'); set.delete('ccrc-second-names'); }   // the body: the pair describe's (D-3696) and the door program's, published beside it by the same pair installer (not a launcher: `_inst_bins` never places it); the name decider likewise (rebrand phase 3, install-decider-beside-body)
    expect(placed.size, 'the _inst_bins reader found nothing under ~/.local/libexec/ccrc: it has gone stale').toBeGreaterThan(0);
    expect([...placed].filter((n) => !removed.has(n)).sort(), '_inst_bins places these and _uninst_tree_bins never removes them').toEqual([]);
    expect([...removed].filter((n) => !placed.has(n)).sort(), '_uninst_tree_bins removes these and _inst_bins never places them').toEqual([]);
    expect([...placed].filter((n) => !deployed.has(n)).sort(), '_inst_bins places these and deploy.sh does not').toEqual([]);
    expect([...deployed].filter((n) => !placed.has(n)).sort(), 'deploy.sh places these and _inst_bins does not').toEqual([]);
  });
});
