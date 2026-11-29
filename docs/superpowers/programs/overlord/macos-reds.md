# The macOS-only reds of the Overlord programme's server suites (issue #3607)

Run 4255, wave 270. One pull request of portability fixes, each proved on the macOS workflow. No deviation number was
issued for this piece; departures are recorded below by slug.

## In short

`main`'s daily run 46102328247 (at `26a369d9fb`) was red on all eight macOS shards and green on Linux. The Overlord
programme's share was ten server test files. One was a product defect: the client refused a history argument that is not
valid UTF-8 through the platform's `iconv`, whose Mac build accepted two forms that Linux refuses. The other nine were test
assumptions: cases that need the history store (which exists only on a Linux session host, by design), cases that run the
test box's own programs (Linux by design) on the host running the suite, a fixture that forgot one platform helper, and a
key-set pin that did not know the one key the Mac's runtime adds to a child's environment.

This piece adds no dependence on the coding harness: it makes the product's own client portable and the product's own
tests honest about the platform they measure.

## Step 0: cause and side, per file

Read from every red job's log of run 46102328247 (the job, the case, the whole failure).

| File | Rows red on the Mac | Cause | Side |
|---|---|---|---|
| `server/test/ccrc-api.test.ts` | 2 | The client checked a history argument with `iconv -f UTF-8 -t UTF-16LE`; the Mac's iconv converted a code point past U+10FFFF and the old five-byte form without complaint, so the client sent them there and refused them on Linux. | product (`ccd/ccrc-api`) |
| `server/test/overlord-read-context.test.ts` | 6 | The history CLI answers exit 9, no store on this box, on darwin before any read (history spec 2026-10-05 section 8.3's table; section 9.5 "macOS installs no sweep ... the CLI answers exit 9"; ruling Q10; O24 "CLI tests skip on darwin except the Darwin row"). Five cases need a store; the sixth pinned `darwin: false` for the reach measure. | test |
| `server/test/overlord-read-scope.test.ts` | 1 | The same exit 9, where a scope refusal word was expected. | test |
| `server/test/overlord-read.test.ts` | 8 | The Overlord's read answers `store-refused` `no-store` on darwin, by the same table. #3690 (on `main` since this piece began) added a "touched" block whose nine fixture-store cases meet the same answer; its two cases that read no store run on a Mac. #3690 also gave "writes nothing" (green on the Mac before, with nothing read) a CONTROL that the touched read answers rows, so it needs a store too; the first macOS run of this branch showed it. | test |
| `server/test/overlord-chat-earlier.test.ts` | 1 | The same `no-store` answer, where rows were expected. | test |
| `server/test/testbox-admin-user-writes.test.ts` | 18 (from 15 test calls, one an `.each` of four) | The cases run the test box's own programs (`ccd/testbox-user-write`: "the box programs the verb sends over its one way to the box") on this host: `mv -T`, `stat -c`, `setpriv`, `/proc` are GNU or Linux. The verb is Linux only ("LINUX ONLY. On macOS every sub but status answers unsupported-os", `ccd/ccrc-testbox-admin`), and the box's preflight needs systemd, nftables and XFS (connect spec 2026-11-07 section 2.4). | test |
| `server/test/testbox-admin-connect-retry.test.ts` | 1 | The service token writer `TBA_TOKEN_PUT_SH` is a test box program (the same header; the verb sends it through `_tba_cx_out`), run here: `mv -T`. | test |
| `server/test/testbox-admin-key-rotate.test.ts` | 17 | The access key file's edits (`TBA_AK_ADD`, `TBA_AK_DROP`) are test box programs run here through the fixture's ssh. | test |
| `server/test/testbox-admin-acts.test.ts` | 28 | Two causes. 17 cases run the build copy's box programs for real (`mv -fT`, `setpriv`, `/proc`): test box programs. 11 cases stub the box and failed on the fleet side: the fixture forces `CCD_OS=linux` to pass the verb's gate and hands the platform helpers back to the host's arm, but its list named `_plat_mode` and `_plat_sha256`, not `_plat_size`, which `ccd/testbox-build-copy` calls, so every copy read no size on the Mac and refused `build-copy-failed` (even with no connection). | test |
| `server/test/history-quiz-unattended.test.ts` | 2 | The issue's second half. The runner builds the children's environment by name (HOME, LANG, PATH); a node child on the Mac also holds `__CF_USER_TEXT_ENCODING`, which the Mac's runtime sets as a process starts. | test |

## Fixes

- **The client** (`ccd/ccrc-api`, `parse_overlord_history`): each argument is passed to jq, the tool that builds the body,
  and compared with what jq sends (`jq -jn --arg a "$x" '$a'`); a difference is `bad-args`, unsent, as before. jq keeps a
  valid UTF-8 string's bytes and changes any other byte form to U+FFFD with its own decoder, so the answer is the same on
  every platform and needs no iconv. On a host with iconv (the fleet box, Linux CI) the refusal word, exit code and order
  are unchanged; on a host with none they are not (the departure `no-iconv-now-refuses`, below). jq's answer is read
  through a command substitution, which strips trailing newlines, so a `printf .` after jq, cut off again before the
  comparison, keeps a valid argument that ends in a newline from reading as changed; two cases pin it (an argument ending in
  one newline, and a newline alone, each sent unchanged), and the jq pin carries the same two strings (review 4299 F1).
  The file was held by run 4149; its holder said yes to this exact diff (peer packet, sha256 896e8194...).
- **jq versions**: the fleet box and the test box carry jq 1.8.1; the Linux CI runner (ubuntu-24.04) jq 1.7; the macOS
  runner (macos-26-arm64, image 20261123.0526) jq 1.8.2. A case in `ccrc-api.test.ts` pins the jq behaviour the check rests
  on, on whatever jq is on PATH, and names its version when it fails.
- **Named Linux-only skips** (`platformFixtures.ts`): `itLinuxOnly(reason)` and `describeLinuxOnly(reason)` skip on a
  Mac and put `[Linux only by design: <reason>]` in the case's title. The reasons are the rows of `LINUX_ONLY_BY_DESIGN`,
  each with the design sentence it rests on. Each row has one census:
  - `history-store`: the history spec's O24 census in `history-sweep.test.ts`, widened (call 2092) to count every such
    skip under `server/test` by file;
  - `test-box`: `testbox-linux-only-skips.test.ts`, which counts that reason's skips by file.
  Skips are by case, or by describe block where every case of the block is red on the Mac (`key-rotate`'s "a line is removed
  by the key it holds"). A case that runs on a Mac stays.
- **The reach row** of `overlord-read-context.test.ts` is fixed, not skipped: it pins `darwin` as the platform says, and on
  a Mac that the Darwin row reads nothing of the store.
- **The build copy's fixture** hands `_plat_size` back to the host's arm too, and a census case holds the list against every
  platform helper `ccd/testbox-build-copy` calls.
- **The quiz pin** names `__CF_USER_TEXT_ENCODING` in one constant with its reason and compares the key set less that one
  key on a Mac only; any other extra key is still red there, and Linux pins the exact set.

## Skips added

| File | Skips | Reason |
|---|---|---|
| `overlord-read-context.test.ts` | 5 cases | `history-store` |
| `overlord-chat-earlier.test.ts` | 1 case | `history-store` |
| `overlord-read.test.ts` | 18 cases (the 8 red rows, 9 of #3690's touched block, and "writes nothing" with #3690's CONTROL) | `history-store` |
| `overlord-read-scope.test.ts` | 1 case | `history-store` |
| `testbox-admin-acts.test.ts` | 11 calls (17 cases with two `.each` of four) | `test-box` |
| `testbox-admin-user-writes.test.ts` | 15 calls (18 cases with one `.each` of four) | `test-box` |
| `testbox-admin-connect-retry.test.ts` | 1 case | `test-box` |
| `testbox-admin-key-rotate.test.ts` | 13 calls (12 cases and 1 block of 14: the block had 5 at the daily run's commit, and #3711 split its looped case into an `.each` of ten) | `test-box` |

In all, 87 cases skip on a Mac: 25 `history-store` cases (25 calls) and 62 `test-box` cases (from 40 calls), which is
what vitest reported across the two macOS runs, file by file (the second run's shard 8 was cancelled before `overlord-chat-earlier.test.ts`, whose one skip is the first run's). The censuses count calls. The read runner's suite and the scope
suite were held by #3690's run; this branch merged `main` once after #3690 landed (the coordinator's licence, not a
conflict) and then took both, #3690's new cases included.

## Guards and their mutants

Each measured red with the mutant applied and green without it, on Linux, by hand (the skill's mutation runner drives
Python modules, not these TypeScript cases):

| Mutant | Case that went red |
|---|---|
| `_plat_size` taken out of the build copy fixture's helper list | the fixture's platform layer case |
| one test box skip turned back into a plain case | the test box census's count |
| one history skip turned back into a plain case | the O24 census's count |
| the counter's pattern loses its `describe` arm | the census CONTROL case |
| the client's check put back to `iconv` (the code on `main`) | seven "an iconv that takes every byte" cases |
| the client's `printf .` guard removed (jq's answer compared bare) | the two final-newline cases (refused `bad-args`; measured in a scratch copy of the branch) |

## Departures

- **`no-iconv-now-refuses`.** On `main` the client ran its UTF-8 check only when `iconv` was on PATH. With no iconv, a
  history argument that is not valid UTF-8 was sent as U+FFFD and the client exited 0. That was pinned on purpose by the
  old case's second arm ("changed to U+FFFD and sent when it is not", `HAS_ICONV` in `ccrc-api.test.ts`). Now the same
  argument is refused `bad-args`, exit 2, unsent, on every host. So Linux does move on a host with no iconv, from exit 0 to
  exit 2. The tightening is intended: the no-iconv path was the hole review 3749 F1 named. Hosts with iconv, the fleet box
  and Linux CI among them, see no change. The new "on every platform" cases replace the old pin.

## What differed and what was not measured here

- The full tests typecheck (`tsc -p test/tsconfig.tests.json`) is killed by the fleet test slice's memory cap on the fleet
  box; the touched files were checked under the same options through a narrowed project, and CI runs the full one.
- The shellcheck ratchet is killed the same way; the one shell file changed has no finding at the ratchet's settings, as on
  `main`.
- On the fleet's test box runner, five key-revoke cases of `testbox-admin-key-rotate.test.ts` are red on the base file too
  (`revoked-unpair-failed`: the disconnect body logs the box's unpair as unfinished there). Linux CI was green on the same
  cases; not this piece's.
- The Mac's answer after the fixes: two macOS runs, 46174658784 at `7a660a3a2d` and 46186171257 at `6b9384505c`, whose
  per-file lines are in the wave-done mail of run 4255. Every touched file is green there, its skips as counted above,
  except `overlord-chat-earlier.test.ts` in the second run: that run's shard 8 hit the job's 55-minute cap before the file
  ran, so it is not measured at `6b9384505c` (it was green, one case skipped, in the first run, and its text did not change
  between them).
- The two final-newline cases (review 4299 F1) were added after both macOS runs, and are measured on Linux only.

## Corrected on the programme's ledger PR after review 4311 (2026-11-29)

The second review (round 2, narrow, at 6de7819954) found nothing that held the landing (call 2206). This wording point is
corrected here:

- The 87 skips are what vitest reported across the two macOS runs, not on the second alone: its shard 8 was cancelled
  before `overlord-chat-earlier.test.ts`, whose one skip comes from the first run.
