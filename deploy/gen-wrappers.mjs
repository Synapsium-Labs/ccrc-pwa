#!/usr/bin/env node
// deploy/gen-wrappers.mjs — Task 5 of the stage-2c wrapper-generation plan.
//
// Reads a box's `~/.ccrc/accounts.json` (path in argv[2]) and, for every
// ccrc-owned `generated` or `codex` account, writes the finished wrapper text — body plus
// provenance marker — into a STAGING directory (argv[4]), one file per
// account id, at mode 0755. It then prints a manifest to STDOUT describing
// what it found: which staged files agree with what is already installed,
// which do not, which existing files it doesn't recognise as its own, and
// which files under the "bin" directory (argv[3]) look like a wrapper this
// tool once wrote but the roster no longer names.
//
// It NEVER TOUCHES THE BIN DIRECTORY. It only READS from it — `readdirSync`
// and `readFileSync`, nothing that writes, chmods, renames or removes a
// single byte there. D5 of the plan states why: "node stages, bash mutates."
// Every actual mutation of `~/.local/bin` — write, chmod, backup, rename —
// happens in `ccd/ccrc` (Task 6, not this file), because that is where the
// wrapper-shape reader (`_wrap_parse_shape`) lives and where every refusal in
// the decision table (plan D3) has to be enforced. This file's whole job is
// to answer, truthfully and without side effects on the box's real launchers,
// "what would happen if you ran the converger right now."
//
// STDOUT is the manifest, and ONLY the manifest — nothing else is ever
// written there. STDERR is diagnostics: a validation failure's message plus,
// for a `RosterInvalid`/`WrapperInvalid`, a `gen-wrappers: remedy: …` line
// naming the fix. Exit 0 means the manifest on stdout is complete and
// trustworthy; exit 1 means the roster was invalid or a staged write failed,
// and — this is the load-bearing half of that contract — NOTHING reaches
// stdout in that case, not even a partial line. `deploy/gen-accounts.mjs`
// states the identical rule for the same reason: a half-written manifest
// that Task 6's bash reads with `IFS=$'\t' read -r kind rest` is worse than
// no manifest at all, because bash cannot tell "truncated" from "complete"
// by looking at what arrived. So every stage below — reading the roster,
// staging every account, classifying every wrapper, scanning for orphans —
// runs to completion (or throws) BEFORE a single byte reaches
// `process.stdout`; the manifest is assembled as one string and written once,
// at the very end of a successful run. Exit 2 is a usage error (wrong argc)
// and writes to stderr only, same as exit 1.
//
// ── THE MANIFEST GRAMMAR (plan D6) ────────────────────────────────────────
// Tab-separated lines on stdout, in this order:
//
//   summary\t<total>\t<generated>\t<upstream>\t<external>\t<codex>
//   wrapper\t<id>\t<classify>\t<equal>      (one per ccrc-owned `generated` or `codex` account)
//   protected\t<id>                         (one per `upstream` or `external` account)
//   orphan\t<id>                            (zero or more)
//
// `<classify>` is one of `absent | unreadable | oversize | foreign |
// ccrc-edited | ccrc-unmodified` — see `classify()` below for what puts a
// wrapper in each bucket. `<equal>` is `yes` or `no`: whether the on-disk
// text is byte-for-byte identical to what this run staged: always `no` when
// the file is `absent`, `unreadable` or `oversize`, since there is no text
// to compare (D-81: `oversize` is never even read).
//
// ── `protected` — SAYING THE UNTOUCHABLE IDS OUT LOUD (D-80) ───────────────
// One record for every `upstream` and `external` account. `generated` and
// `codex` are ccrc-owned wrapper records instead. It carries no state and asks for
// nothing to be done; it exists so that "this id is an account ccrc must not
// touch" and "this id is not in the roster at all" are DIFFERENT THINGS ON THE
// WIRE. Until this record existed both arrived in Task 6's bash as the same
// thing — nothing at all — which is the overloaded-null-at-a-seam defect this
// repo bans by name, and it was not theoretical: a manifest emitting
// `wrapper<TAB>gpt<TAB>ccrc-unmodified<TAB>no` made `ccrc wrappers` rewrite an
// external account's hand-written launcher with NO FLAGS AT ALL and exit 0.
//
// TWO INDEPENDENT LOCKS ON ONE DOOR, and this is the LAXER one. This file's
// other lock is the ccrc-owned `generated`/`codex` filter below, which decides
// which accounts get a `wrapper` record; `ccd/ccrc`'s reader is STRICTER than
// both — it refuses the WHOLE RUN if any id appears in both lists, rather than
// preferring either one, because an overlap is never a fact about the box, it
// is proof this file is broken and its other verdicts cannot be trusted
// either. Deliberately NOT derived from the `wrapper` list (`every account not
// named there`): that would make the two lists one statement wearing two hats,
// and a filter bug would corrupt both identically. Both are walked out of
// `roster.accounts` independently, exactly as the summary counts are.
//
// EVERY FIELD IN THIS MANIFEST IS NON-EMPTY BY CONSTRUCTION. `id` matched
// `ID_RE` (so it's at least one character of `[a-z][a-z0-9-]*`), and every
// other field is a literal drawn from a small closed set. That is what lets
// Task 6 read a record with `IFS=$'\t' read -r kind id classify equal` and
// trust the result: a tab is IFS whitespace, so bash collapses a RUN of
// them, and an empty field between two tabs would silently merge with its
// neighbour and shift every later field left. There is no such field here —
// but if a future change ever adds one that CAN be empty (an optional
// annotation, say), the safe idiom is NOT to keep relying on whitespace-
// collapsing `read`: split the line by hand on literal tabs instead, the way
// `_check_wrappers`'s roster reader already does (`ccd/ccrc-doctor-checks`).
// Silently keeping the `IFS=$'\t' read` idiom with a field that CAN be empty
// is how a manifest reader starts reading the wrong column without ever
// producing an error.
//
// ── IT NEVER OPENS A SECRET ────────────────────────────────────────────────
// `secretsFile` is a PATH that gets embedded in the generated wrapper text
// and nothing else — this file never opens, reads, stats or hashes the file
// it names, exactly as `shared/wrapper.mjs` (the emitter it calls) does not.
// Same rule, same reason: what an operator pastes into a ticket must never
// be the contents of an OAuth token file.
//
// ── TASK 6 DRIVES OFF THE MANIFEST, NEVER OFF A STAGING-DIR LISTING ───────
// This file makes NO PROMISE that the staging directory contains nothing but
// what this run staged. It only ever WRITES the ccrc-managed ids it just
// computed; it never reads the staging directory back, and a stray file
// dropped there before the run — a leftover from a previous invocation
// against a different roster, or anything else a caller put there — is left
// exactly where it was, unreported and unremoved. The `wrapper` lines in the
// manifest are the complete and authoritative list of what THIS run staged
// and for which ids; a directory listing of the staging dir is not a
// substitute for it and can disagree with it. So Task 6 (or any future
// consumer) MUST iterate the manifest's `wrapper` records to decide what to
// install, and must never install "everything found in the staging
// directory" instead. The risk a directory-driven consumer takes on is
// concrete, not hypothetical: it would install a stale entry left over from
// an earlier run, under an account id the CURRENT roster no longer even
// declares — exactly the kind of drift this whole stage exists to prevent.

import {
  readFileSync, writeFileSync, chmodSync, readdirSync, openSync, readSync, closeSync, statSync,
} from 'node:fs';
import { join } from 'node:path';
import { rosterFromJson, RosterInvalid } from '../shared/roster-json.mjs';
import { generateWrapperBody, WrapperInvalid } from '../shared/wrapper.mjs';
import { markGenerated, verifyMarker } from '../shared/mark.mjs';

/** Mirrors `shared/roster.ts`'s `ID_RE` (also mirrored in
 *  `shared/roster-json.mjs` and `shared/wrapper.mjs`) — needed here as its
 *  own copy because the orphan scan below judges raw directory-entry NAMES
 *  that have never passed through either validator. A name that doesn't
 *  match this can never be an account id, so it can never be an orphan of
 *  one either. */
const ID_RE = /^[a-z][a-z0-9-]{0,31}$/;

/** ccrc's OWN executables, installed into the same `$HOME/.local/bin` the
 *  orphan scan below walks. They are not account wrappers and never can be —
 *  and the scan cannot tell that from the bytes, because `ccd` carries the
 *  provenance marker on line 2 DELIBERATELY (`41bdf60`: a computed digest,
 *  gated by `server/test/ownership.test.ts:139-153`, so that ccrc's own shipped
 *  `ccd` reports `ccrc-unmodified` and the installer may therefore replace it
 *  on a box). Marked, id-shaped, in the bin dir, claimed by no account: five
 *  for five against the orphan predicate. (Since install-time stamping the marker
 *  is written by `ccd/ccd-entry-install.py` into the installed BODY under
 *  `~/.local/libexec/ccrc`, not committed; the list stays as the defence.)
 *
 *  MEASURED CONSEQUENCE, which is why this list exists (D-93): every `ccrc
 *  install` printed `ORPHAN ccd: … remedy: … or remove $HOME/.local/bin/ccd by
 *  hand once you are sure nothing runs it` — four lines above the same
 *  transcript's own closing advice, "next: add your first session with: ccd
 *  menu". Self-destructive advice about the binary the next line tells the
 *  operator to run, on the first verb a new user types.
 *
 *  BEFORE the marker test, and after `rosterIds`: a roster that legitimately
 *  declares an account named `ccd` is already skipped one line earlier, so this
 *  can never mask a real account. It is the single source for these three
 *  names as a SET — `_inst_bins` (ccd/ccrc) and `deploy.sh` each enumerate what
 *  they install, which is a different question with a different answer the day
 *  one of them installs a fourth thing.
 *
 *  THAT DAY IS graphify Task 10 (O3/O6b): `ccd-graph-sweep` is `_inst_bins`'
 *  fourth executable, shipped into the same `$HOME/.local/bin` on every role
 *  (its unit and enable are role-gated; the binary is not). It carries no
 *  provenance marker today either, same as `ccd-cap-scopes` — this set is the
 *  defence regardless, exactly as its own header already promised.
 *
 *  AND AGAIN, spec 2026-09-07 §C: `ccd-telemetry-keepalive` is `_inst_bins`'
 *  SIXTH executable — the account-health probe (in the Set below, though it
 *  gained no paragraph of its own here) already took the fifth. Id-shaped and
 *  in the same `$HOME/.local/bin`. Measured: like the two before it, it
 *  carries no provenance marker, so the scan's `verifyMarker(text) ===
 *  'foreign'` clause already skips it today — this entry is the defence that
 *  survives the day one of them gains a marker, exactly as this header
 *  already promised for the other two.
 *
 *  AND ONCE MORE, the account wave: `ccd-account-auth` is the SEVENTH, and
 *  the only one `_inst_bins` places on BOTH platform arms — so on a macOS box
 *  it is the one non-`ccd` toolchain name this scan will actually meet.
 *
 *  Routing slice 0 Task 7: `ccd-usage-sweep` is the EIGHTH, on the sweep's own
 *  terms again — non-Darwin only, no marker. Its scanner, `ccd-usage-sweep.py`,
 *  is placed alongside it but carries a dot, which `ID_RE` never matches before
 *  this Set is even consulted — so it needs no entry here, the same property
 *  `ccd/ccrc`'s own orphan-scan comment documents for that name.
 *
 *  account-pool-membership wave 1, Task 4 fix round 1 (F3): `ccd-pool-sync`
 *  joins on `ccd-graph-sweep`'s own terms — non-Darwin only (its only runner
 *  is a systemd timer) and carrying no provenance marker. NO ORDINAL, and
 *  that is the fix rather than an omission (ruling T4-R4, fix round 2):
 *  `ccd/ccrc:11856-11865` retired the ordinals from its own twin census after
 *  it was caught stale three times (D-1347, D-2594) — "nothing can measure a
 *  spelled-out ordinal, so the numbering was a standing request for a reader
 *  to do a machine's job." The Set below is the list; counting it is the
 *  reader's, in one line, and cannot go stale.
 *
 *  `ccd-tmp-sweep`, the per-uid temp-dir reaper, joins on the same terms as
 *  `ccd-pool-sync` above: non-Darwin only, timer-run, no marker.
 *
 *  `ccd-update-sync`, the update-intent puller (programme wave 4), joins on
 *  them again: non-Darwin only, timer-run (fleet role), no marker.
 *
 *  `ccd-scope-sweep`, the pane-scope sweep (session-continuity wave 4), joins
 *  on `ccd-tmp-sweep`'s terms: non-Darwin only, timer-run, no marker.
 *
 *  `ccd-land-probe`, the read-only conflict radar (landing order wave 3b), joins
 *  on `ccd-tmp-sweep`'s terms: non-Darwin only, timer-run, no marker.
 *
 *  `ccd-testbox-times`, the test box's daily durations fetch (D-7413), joins on
 *  the radar's terms: non-Darwin only, timer-run, no marker.
 *
 *  `ccd-carry-dedupe-sweep`, the daily carry dedupe (D-7857), joins on the
 *  radar's terms: non-Darwin only, timer-run, no marker.
 *
 *  `ccd-tool-adj`, the tool-child priority's shell prefix (D-5241), joins on
 *  the same terms but for its runner: non-Darwin only, no marker, run by
 *  Claude Code through CLAUDE_CODE_SHELL_PREFIX rather than by a timer.
 *
 *  AND THE CLAUSE ORDER, stated correctly here because three paragraphs above
 *  state it backwards (fix round 2, B4): the scan tests THIS SET FIRST
 *  (`TOOLCHAIN_EXECUTABLES.has(name)`) and the marker only afterwards
 *  (`verifyMarker(text) === 'foreign'`) — which is what the header at the top
 *  of this comment already says, "BEFORE the marker test, and after
 *  `rosterIds`". So for every name IN this Set the marker clause is
 *  unreachable, and "the marker clause already skips it today" is true only
 *  of a name that is NOT here. What an entry buys is therefore not redundancy
 *  with the marker clause — it is the skip that no longer depends on the FILE
 *  happening to stay unmarked, which is the day this entry starts mattering
 *  and the reason it was added ahead of that day. */
const TOOLCHAIN_EXECUTABLES = new Set(['ccd', 'ccrc', 'ccd-cap-scopes', 'ccd-graph-sweep', 'ccd-account-health',
  'ccd-telemetry-keepalive', 'ccd-account-auth', 'ccd-usage-sweep', 'ccd-pool-sync', 'ccd-tmp-sweep', 'ccd-scope-sweep', 'ccd-land-probe', 'ccd-testbox-times', 'ccd-carry-dedupe-sweep', 'ccd-tool-adj', 'ccd-update-sync', 'ccd-history-sweep',
  // GPT-lane launcher and runtime builder, placed by _inst_bins since Plan 2b-2; ccgpt is not ours (D-3478).
  'ccrc-codex', 'ccgpt-runtime',
  // The closed client the role skills call, placed by _inst_bins since wave 17 (D-5313).
  'ccrc-api',
  // The second names of ccrc, ccd and the client (rebrand phase 3 PR B): links _inst_bins places through ccd/ccrc-second-names.
  'overlord', 'ovd', 'overlord-api']);

/** Reads an existing wrapper at `path` and reports what is there against the
 *  text this run staged for it. SIX outcomes, never five: `absent` (nothing
 *  is there yet), `unreadable` (something is there and this process could
 *  not read it) and `oversize` (something is there, this process COULD read
 *  it, and chose not to because it is categorically not a wrapper — D-81)
 *  are three different facts about the box, and an operator does a
 *  different thing about each — installing over an absent path is routine;
 *  installing over one you could not even read is not; and no remedy can
 *  ever make a >1 MiB file "readable" when it already was, which is exactly
 *  the defect `oversize` exists to stop happening again. The other three
 *  come straight from `verifyMarker`.
 *
 *  `oversize` is judged BEFORE any read is attempted — see `classify()`
 *  below — so a file this big is never pulled into a JS string at all, not
 *  even once. That is the fix: past V8's string cap, `readFileSync` used to
 *  THROW, and the generic catch below turned a perfectly readable (just
 *  huge) file into `unreadable`, whose remedy ("make it readable") could
 *  never work.
 *
 * @param {string} path
 * @param {string} staged
 * @returns {{ classify: 'absent'|'unreadable'|'oversize'|'foreign'|'ccrc-edited'|'ccrc-unmodified', equal: 'yes'|'no' }}
 */
/** The whole text of `path`, but ONLY if its first two bytes are `#!` —
 *  otherwise `null`, with nothing past byte 2 ever read.
 *
 *  This is `_wrap_is_script`'s rule (`ccd/ccrc-wrapper-shape:75-89`) in the
 *  other language, and it is here for the reason that file's header gives for
 *  its own copy, measured: `~/.local/bin/claude` is the ~304 MB Claude Code
 *  binary. On the reference box it happens to be a SYMLINK, so the orphan
 *  scan's `isFile()` gate skipped it and nobody noticed; on a box where the
 *  binary is a regular file, a bare `readFileSync(…, 'utf8')` pulls all 304 MB
 *  into a JS string — on the box `ccrc wrappers` is most likely to be run on,
 *  as an installer, with the fleet live. "Never read a candidate whole" is the
 *  discipline; two bytes is the implementation.
 *
 *  Only files a `#!` opens can be ccrc's: `generateWrapperBody` always emits
 *  `#!/usr/bin/env bash` as line 1, so `markGenerated` always puts the marker
 *  on line 2 of a shebang file. A file that does not start `#!` therefore
 *  cannot carry a marker this pipeline wrote.
 *
 * @param {string} path
 * @returns {string | null}
 */
function readIfScript(path) {
  let fd;
  try {
    fd = openSync(path, 'r');
  } catch {
    return null;
  }
  try {
    const head = Buffer.alloc(2);
    // An explicit `position` of 0 leaves the descriptor's own offset untouched
    // (node:fs contract), so the `readFileSync(fd)` below still starts at byte
    // 0 — no seek, and no second `open`.
    if (readSync(fd, head, 0, 2, 0) < 2) return null;
    if (head[0] !== 0x23 || head[1] !== 0x21) return null;   // '#', '!'
    return readFileSync(fd, 'utf8');
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

const OVERSIZE_BYTES = 1024 * 1024; // a generated wrapper is ~300 bytes; anything
// past this is categorically not a wrapper, and past V8's string cap readFileSync
// THROWS — which used to misclassify a perfectly readable big file as unreadable (D-81).

function classify(path, staged) {
  let st;
  try {
    st = statSync(path);
  } catch (e) {
    return { classify: e && e.code === 'ENOENT' ? 'absent' : 'unreadable', equal: 'no' };
  }
  if (st.size > OVERSIZE_BYTES) return { classify: 'oversize', equal: 'no' };
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    return { classify: e && e.code === 'ENOENT' ? 'absent' : 'unreadable', equal: 'no' };
  }
  return { classify: verifyMarker(text), equal: text === staged ? 'yes' : 'no' };
}

/**
 * @param {string[]} argv
 * @returns {number} the process exit code
 */
function main(argv) {
  if (argv.length !== 5) {
    process.stderr.write('usage: node deploy/gen-wrappers.mjs <accounts.json> <bin-dir> <staging-dir>\n');
    return 2;
  }
  const [, , accountsFile, binDir, stagingDir] = argv;

  let raw;
  try {
    raw = readFileSync(accountsFile, 'utf8');
  } catch (e) {
    process.stderr.write(`gen-wrappers: cannot read ${accountsFile}: ${e.message}\n`);
    return 1;
  }

  let json;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    process.stderr.write(`gen-wrappers: ${accountsFile} is not valid JSON: ${e.message}\n`);
    return 1;
  }

  let roster;
  try {
    roster = rosterFromJson(json);
  } catch (e) {
    process.stderr.write(`gen-wrappers: ${e.message}\n`);
    if (e instanceof RosterInvalid) process.stderr.write(`gen-wrappers: remedy: ${e.remedy}\n`);
    return 1;
  }

  // Both kinds are ccrc-managed wrapper records; their bodies differ only in
  // the exec target selected by `shared/wrapper.mjs`.
  const managed = roster.accounts.filter((a) => a.execKind === 'generated' || a.execKind === 'codex');

  // Step 3: stage every ccrc-managed account's finished text. Nothing is
  // written to stdout regardless of how this turns out — a staging failure
  // here (a bad account, or a staging directory this process cannot write
  // into) exits 1 with no manifest, same as an invalid roster above.
  const staged = new Map();
  for (const a of managed) {
    const dest = join(stagingDir, a.id);
    try {
      const text = markGenerated(generateWrapperBody(a, roster.upstreamId));
      writeFileSync(dest, text);
      chmodSync(dest, 0o755);
      staged.set(a.id, text);
    } catch (e) {
      process.stderr.write(`gen-wrappers: ${a.id}: ${e.message}\n`);
      if (e instanceof WrapperInvalid) process.stderr.write(`gen-wrappers: remedy: ${e.remedy}\n`);
      return 1;
    }
  }

  // Step 4: classify every ccrc-managed account against what is (or isn't) at
  // `<bin-dir>/<id>` today. Read-only — see the header.
  const wrapperLines = managed.map((a) => {
    const { classify: c, equal } = classify(join(binDir, a.id), staged.get(a.id));
    return `wrapper\t${a.id}\t${c}\t${equal}`;
  });

  // Step 5: scan the bin dir for orphans — a file whose name is a legal id,
  // is claimed by NO account in the roster (of any exec.kind, not merely
  // `generated`), and carries a ccrc marker this process can actually verify.
  // A file this process cannot read is left alone entirely: it is not
  // counted as an orphan, not counted as anything — silence beats a claim
  // about a file nobody read. Read-only, same as classify() above.
  //
  // D-83: the exclusion set used to be `generatedIds` only, and that made an
  // orphan mean "id is not a `generated` roster account" — narrower than what
  // the printed remedy text (`ccd/ccrc`'s `ORPHAN` line: "no account in the
  // roster claims it") actually says. The gap surfaced through `ccrc
  // wrappers`'s own remedy path: its `ccrc-edited` refusal tells an operator
  // to "keep the edit by setting exec.kind to \"external\"", and an operator
  // who follows that got a STANDING FALSE orphan report on every subsequent
  // run — the roster DOES claim the id (as `external` now), and the printed
  // remedy ("add an account \"<id>\" to accounts.json") is doubly false: it
  // would be a duplicate-id error. Walked out of `roster.accounts` directly
  // — the same independent-walk discipline as the `protected` records above
  // — rather than derived from the `wrapper` filter or `protectedLines`
  // below, so a bug in one exclusion set cannot silently widen this one too.
  //
  // A ccrc marker surviving on a protected account's file (e.g. the
  // `external` file above, still carrying the marker from when it was
  // `generated`) is deliberately NOT reported here: bash's `protected` lock
  // already refuses to ever write over it, so nothing is at risk, and
  // reporting a roster/disk marker mismatch is `ccrc doctor`'s surface, not
  // this generator's.
  const rosterIds = new Set(roster.accounts.map((a) => a.id));
  let entries;
  try {
    entries = readdirSync(binDir, { withFileTypes: true });
  } catch (e) {
    process.stderr.write(`gen-wrappers: cannot list ${binDir}: ${e.message}\n`);
    return 1;
  }
  const orphanLines = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const name = entry.name;
    if (!ID_RE.test(name) || rosterIds.has(name)) continue;
    // ccrc's own toolchain — see `TOOLCHAIN_EXECUTABLES`. After `rosterIds`,
    // so an account really named `ccd` is settled by the roster and not by
    // this list; before the marker test, because the marker is exactly what
    // made these three reachable here.
    if (TOOLCHAIN_EXECUTABLES.has(name)) continue;
    // `readIfScript` answers `null` for BOTH "this process could not read it"
    // and "it is not a script at all", and that collapse is correct HERE and
    // only here: the orphan scan does the same thing about each — nothing.
    // Silence beats a claim about a file nobody read, and a non-script cannot
    // carry a marker this pipeline wrote (see `readIfScript`). It is also what
    // keeps the ~304 MB upstream binary from being read whole by an installer.
    const text = readIfScript(join(binDir, name));
    if (text === null) continue;
    if (verifyMarker(text) === 'foreign') continue;
    orphanLines.push(`orphan\t${name}`);
  }

  // Step 6: build the whole manifest, then write it once. This is the line
  // that makes the header's promise true — everything above can still fail
  // and return 1 with an empty stdout; nothing below this point can fail.
  const generatedCount = roster.accounts.filter((a) => a.execKind === 'generated').length;
  const upstreamCount = roster.accounts.filter((a) => a.execKind === 'upstream').length;
  const externalCount = roster.accounts.filter((a) => a.execKind === 'external').length;
  const codexCount = roster.accounts.filter((a) => a.execKind === 'codex').length;
  // D-80. Walked out of `roster.accounts` on its own terms, exactly as the two
  // counts above are, and deliberately NOT computed as "the accounts with no
  // `wrapper` record" — see the header: two locks that share one derivation are
  // one lock. The count assertion `ccd/ccrc` makes against `<upstream>` +
  // `<external>` is what turns this from a list into a mechanism: a manifest
  // truncated exactly at these records would otherwise drop the whole lock
  // silently, which is the same hole the `wrapper` record count already closes.
  const protectedLines = roster.accounts
    .filter((a) => a.execKind === 'upstream' || a.execKind === 'external')
    .map((a) => `protected\t${a.id}`);
  const summaryLine = `summary\t${roster.accounts.length}\t${generatedCount}\t${upstreamCount}\t${externalCount}\t${codexCount}`;
  const manifest = [summaryLine, ...wrapperLines, ...protectedLines, ...orphanLines].join('\n') + '\n';

  process.stdout.write(manifest);
  return 0;
}

process.exitCode = main(process.argv);
