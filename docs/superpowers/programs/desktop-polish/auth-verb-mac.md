# Wave 193: `ccrc auth on|off` on a Mac, and review 4061's carries (desktop polish run 4078, D-9158)

The note for wave 193, written by its worker for the coordinator to fold into the ledger. It follows the wave-181 note,
`auth-on-verb.md`, whose rule this wave keeps: the verb acts only on what it can prove, refuses anything undecidable,
writes nothing before the last refusal, and prints no secret or file value. Each claim says whether it was **measured**
(a test run by this wave) or **read** (on the tree, not run). Every run went through `ccrc test --local`, one file at a
time, on this box (Linux) unless it says the macOS leg.

Part 1 is review 4061's six follow-ups (tickets `auth-verb-review-4061-carries` and `auth-verb-remedy-dead-ends`), in
commits of their own. Part 2 is the Mac (issue #3475, ticket `auth-verb-on-a-mac`), built on the coordinator's yes to
the step-1 proposal, with the conditions it set (A1 to A4, B1 to B3, F1 to F4, g).

## 1. Part 1: review 4061's follow-ups

1. **C1: a row for `both`.** The printed-role clamp prints `server` or `both`, and only `server` had a row, so the
   reviewer's mutant that drops `both` from the clamp stayed green. Each of the two words now has a row, on `on` and
   `off`, asserting the whole printed line (`--role server`, `--role both`). Mutant C1 (`both` dropped) is red on the
   `both` row.
2. **C2: the bad-role rows on `off`.** The four rows (an unknown word, a shell metacharacter, a control character, a
   3000-character value) run on `off` as well as `on`, each asserting the whole line and no byte of the value.
3. **C3: section 13.1 of the wave-181 note.** It said mutants CL1, CL2 and M1 hold the `server` case and the R2 pin.
   CL1 and CL2 leave the `server` case green (each still prints `server`), so no mutant held it. 13.1 is corrected in
   place (the coordinator's ruling: the false sentence does not stay on main), and mutant S1 (`server` dropped from the
   clamp) is red on the `server` row.
4. **C4: an unreadable `ccrc.env`.** The role was read as empty whenever `ccrc.env` could not be read, so the way on
   said "this box records no role", which nobody had read. `_auth_role` is now the one read of the recorded role for
   both callers (`cmd_auth`, `_auth_fits_here`): empty when the file is absent or names no role, and a newline, which no
   line read can hold (the `SourcePath` idiom), when the file is there and cannot be read. The way on then says
   "`<ccrc.env>` cannot be read, so the role it records was not read, and a bare install takes role both". No refusal
   moved: the newline is not `fleet`, as the empty role was not. Row: on and off, the whole line. Mutants C4a (the
   newline read as empty) and C4b (its arm removed) are red on it.
5. **C5: every file value the verb prints.** `_box_said <value>` prints a value whole only when it is 1 to 1024 bytes of
   letters, digits and `._/@:+,%=~-[]`, read as bytes; anything else prints as `[a value this verb does not print]`. So
   an escape sequence, a newline or a quote in a value never reaches the terminal or a line the operator is told to copy.
   The print sites, each with what holds it:

   | site | value | held by |
   |---|---|---|
   | `_box_reach`'s reason (doctor's `update-exposure` shares it) | `CCRC_HOST` | `_box_said` |
   | `off`'s and `on`'s bind sentence | `CCRC_HOST` | `_box_said` |
   | `on`'s loopback-other refusal | `CCRC_HOST` | the reach check before it: only a loopback address reaches it |
   | the address printed and the `ssh -L` line | the host and the port | the reach check (a loopback address) and the port check (1 to 65535) |
   | `on`'s three passphrase sentences (none yet, unusable, relative) | `CCRC_AUTH_SECRET_PATH` | `_box_said` |
   | the sources read: an `EnvironmentFile=` value in the unit, a drop-in's file name on disk, a drop-in and an environment file systemd loaded | paths from a file or from systemd | `_box_said` |
   | the loaded-file read | `FragmentPath`, `SourcePath` | `_box_said` |
   | the failed proof's sentence | the unit's state word from the service manager | `_box_said` |
   | the way on of the installer's-unit refusal | the recorded role | the clamp (wave 190 fix round 2) |
   | `off`'s port-moved refusal and expose's port-moved hint (C6) | the port in the marker line, and `CCRC_PORT` | the digits regex, then `_box_said` (the coordinator's ruling) |
   | the reasons that name keys, the build version, the auth mode | key names from `AUTH_KEYS` and `AUTH_SOURCE_KEYS`, a version matched `vX.Y.Z`, one of three mode words | closed lists |
   | the pane guard | the tmux session name | `${pane//[![:print:]]/?}` (wave 181) |
   | the refusal while a restore copy stands beside `ccrc.env` | the copy's name after `ccrc.env.auth-restore.`, read from the directory | `_box_said` on that suffix (fix round 3, ruling 4c: older than the wave, and C5 says every file value) |
   | paths built from `$HOME` and constants (`ccrc.env`, the unit directory, the exposure file, the Caddyfile, the tree's unit) | no file value | — |

   A quote in a `CCRC_HOST` or `CCRC_AUTH_SECRET_PATH` line never reaches a print at all: the unit reader answers any
   quote that is not one whole pair as undecidable (measured: `0.0.0.0'x`, `0.0.0.0"x`, `a'b'c`, `it's` each read rc 2),
   and the refusal names the line, never its value. Three rows pin that; they were green before C5.

   Red first (measured): 18 rows red on main's `ccd/ccrc`, among them an escape sequence in `CCRC_HOST` (alone, and
   beside an exposure file), in the passphrase path in each of its three sentences, in a unit's `EnvironmentFile=`
   value, in a drop-in's name, in what systemd answers for a drop-in, an environment file, `FragmentPath` and
   `SourcePath`, and in the state word; a quote alone in an `EnvironmentFile=` value and in a drop-in's name; a newline
   alone and a space alone in a drop-in's name; and C4's row. The grammar has one mutant per byte class (a space, a
   quote, a control byte let through), each red by its own row.

   A drop-in on disk that systemd also lists as loaded is one source, named once. The de-duplication compared the
   printed words; it now compares the paths, kept in a list of their own. It had no row, and its mutant survived the
   first run; the row "names a drop-in on disk that systemd also loaded once" was added, and the mutant is red on it.
6. **C6: the ways on that led nowhere (both families, the coordinator's ruling).**
   - **The reload arms.** `_auth_unit_own` said "run systemctl --user daemon-reload, then re-run" where systemd gave no
     `NeedDaemonReload` answer and where it named no `FragmentPath`. A reload cannot make a manager print a property
     it leaves out (fix round 2's R3 found it for `SourcePath`). Both now say there is no way on from here and name the
     hand route: "this systemd does not answer NeedDaemonReload, so this verb cannot prove the unit on this box; set
     the keys by hand", and "this systemd names no file it loaded for ccrc.service, and a reload does not make it name
     one, so ...". `NeedDaemonReload=yes` keeps the reload, which cures it.
   - **The port moved after `on`.** `on` writes `CCRC_ORIGIN=http://localhost:<port>` under a marker line naming that
     port. After `CCRC_PORT` changed, `off` read its own origin as foreign and said the box looked armed by hand for
     another address. What `off` refuses is not loosened: it still refuses. Where the only address key it did not
     write is `CCRC_ORIGIN`, holding `http://localhost:<p>`, and the marker line for `<p>` stands in `ccrc.env`, the
     refusal says so, and gives the way on that works: set `CCRC_PORT` back to `<p>`, run `ccrc auth off`, then change
     the port (or remove the lines by hand). The row follows that way on and `off` then acts and proves; the same
     origin without its marker keeps the hand-armed words.
   - **Expose's hint.** On those lines expose said "run ccrc auth off first", which then refused. It now reads
     `CCRC_PORT` (the plain reader its block uses, 7788 when unset, a leading zero read as the same number) and, where
     the origin's port differs, gives `off`'s own way on: the port back, `off`, then the port again. Where they agree
     it says what it said.

### 1.1 Mutants of Part 1

Each mutant replaced one string of `ccd/ccrc` (it must occur once), ran the verb's whole suite through `ccrc test`,
and the file was put back from a saved copy and compared byte for byte. All are red.

| mutant | what it does | red rows |
|---|---|---|
| C1-both | `both` dropped from the role clamp | the `both` row |
| S1-server | `server` dropped from the clamp (C3) | the `server` row |
| C4a | the unreadable file's role read as empty | C4's row |
| C4b | the newline arm removed | C4's row |
| C5a | `_box_said` prints every value | 17 rows: every C5 row |
| C5g-space | a space let through the grammar | the drop-in row with a space |
| C5g-quote | a quote let through | the two quote-alone rows |
| C5g-control | a control byte let through | 12 rows: each escape or newline row |
| C5b | the reach reason prints the host raw | the row beside an exposure file |
| C5c | the bind sentence prints it raw | the bind row |
| C5d | the passphrase path printed raw | its three rows |
| C5e | the unit's `EnvironmentFile=` value raw | its two rows |
| C5f | a drop-in's name on disk raw | its five rows |
| C5h | a loaded drop-in raw | its row |
| C5i | a loaded environment file raw | its row |
| C5j | `FragmentPath` raw | its row |
| C5k | `SourcePath` raw | its row |
| C5l | the state word raw | its row |
| C5m | the drop-in de-duplication removed | the de-duplication row (it survived before that row) |

### 1.2 C6's mutants

The same way, in a scratch worktree (section 4.3), each against its own rows.

| mutant | what it does | red rows |
|---|---|---|
| C6a | the no-`NeedDaemonReload` arm advises the reload again | the reload row's second half |
| C6b | the no-`FragmentPath` arm advises the reload again | the empty and absent `FragmentPath` row |
| C6c | `off`'s port-moved refusal removed | the port-moved row |
| C6d | the marker line not asked (any `http://localhost:<p>` taken as `on`'s) | the port-moved row (its no-marker half) |
| C6e | expose's hint does not compare the ports | expose's wave 193 row |
| C6f | expose reads `CCRC_PORT=07788` as another port than 7788 | expose's wave 193 row (its padded half) |

### 1.3 Evidence

- Red first: the verb's suite had 135 rows at Part 1's end; 21 of them were red on main's `ccd/ccrc` (the 18 of C1 to C5
  that change behaviour, and C6's three), and expose's new row was red there.
- Part 1 alone (its `ccd/ccrc` and its test file, in the scratch worktree): the verb's suite 135 of 135, expose 67 (3
  skipped), doctor core-auth 73 (8 skipped), doctor exposure 195 (4 skipped).
- The settings census (22) and the offered-commands guard (12) pass on Part 1's code.

## 2. Part 2: the Mac

Built on the coordinator's yes (mail 39529) to the step-1 proposal, with its conditions, and the two later rulings
(mail 39576: A3 option 1, B1's one permitted key). Review 3971's ruling B (the Mac refusal) stands wherever the proof
cannot be made; it no longer stands where it can.

### 2.1 The job file (a; A1 to A4)

- **The writer.** `_inst_plist_server <label> <log> [role] [path] [class]`: the two fields that belong to the moment of
  the install are optional arguments, today's `_svc_job_path` and `_launchd_class` when absent. Install's bytes do not
  move: measured, the old and new writer print the same bytes, stdout and stderr, for roles `server`, `both`, `fleet`
  and none, each with no class file, `Interactive`, and an unknown word (12 runs, all equal).
- **The compare** (`_auth_job_cmp`, which `_auth_unit_cmp` calls on darwin, so fits-here asks it too). The verb asks
  the same writer for this home's job with a sentinel in each field and reads the installed job whole: the same number
  of lines, every line byte-equal but the two sentinel lines, a final newline, and no NUL byte anywhere (the read stops
  at a NUL, so one found is a difference: fix round 3, ruling 4b; before it the installer's bytes, a NUL and anything
  after compared equal). Each sentinel line must have the
  exact text around a value of its grammar: `ProcessType` one of `Background`, `Standard`, `Adaptive`, `Interactive`
  (the four literals `_launchd_class` prints, so the field cannot carry a byte of the class file); `PATH` one or more
  `:`-joined entries, each beginning `/`, of printable ASCII (a space allowed: an app bundle's directory) with no `<`,
  `>`, `&`, `"`, `'` or backslash, and no empty entry (a trailing `:` too, which `read -a` would drop). So the field
  cannot open a key, close the string, spell an entity, carry a newline or name a relative directory.
- **Ways on (A1).** A difference (an edit, a re-saved, CRLF or binary plist, a job an older writer wrote, a missing
  final newline, a class outside the four) refuses with `ccrc install --role <the clamped role>`, which re-lands the job
  and boots it in again. A `PATH` outside its grammar is not cured by an install from the same shell, which writes the
  same PATH, so it refuses with "an install puts the PATH of the shell it runs in into the job, so run `ccrc install`
  from a shell whose PATH holds only absolute directories, in printable ASCII only, with no <, >, &, quote or backslash
  in them; or set the keys
  by hand". Neither prints a byte of the job; the field name is all that is named.
- **The home (A2).** The writer puts `$HOME` raw into XML and inside single quotes in the job's shell line, so on a Mac
  `cmd_auth` refuses, right after the operator-only checks and before any read of the box, a home that is not in C5's
  closed form, naming no byte of it; fits-here declines it too. Rows: a quote, an ampersand, a space.
- **A link (A3, option 1).** On a Mac the job file must be a regular file; a link refuses, naming the file, before
  launchd is asked what it holds (the row asserts no `print` was asked; the domain's per-key `getenv` reads of 2.2 run
  before it), with the install as the way on (it writes a regular file in its place). A link whose target is gone fails
  the earlier check that the job is installed (`[ -f ]` follows the link), so it is told the job is not installed, not
  that it is a link. Linux does not move. **Read, not measured:** on Linux today the compare asks only that
  the installed unit is a readable file (`[ -f ]` and `[ -r ]` follow a link) and `cmp` follows the link, so a link to an
  equal file passes the compare, and only the loaded-file read can refuse it; whether systemd then names the link or its
  target in `FragmentPath` the stub cannot say, so this note claims neither. The coordinator has put "the Linux unit
  file's type is not held" on the verb's follow-up list.
- **The role (A4).** The way on names the role through the same clamp as Linux (`_auth_install_role`, the clamp of wave
  190 moved into one helper that both platforms' ways on call, with C4's unread arm). Rows on the Mac: `server` and
  `both` named, `Server` and `servers` not. A role with a control byte never gets that far on a Mac: the job's reader
  refuses its line as not a plain assignment (B3).

### 2.2 What launchd holds (b; B1, B2)

- **One read**, `launchctl print gui/<uid>/app.ccrc.ccrc`, through `_svc_launchctl` (its guard stands). Its lines of
  one tab are read by name: `path` must be the job file compared; `program` `/bin/bash`; `arguments` exactly the file's
  three (the XML's `&amp;` read as `&`; the replacement is quoted, because bash 5.2's `patsub_replacement` makes an
  unquoted `&` the matched text, which the first build tripped on); the job's own `environment` exactly `PATH` and
  `HOME` holding the file's values, plus, if present, `XPC_SERVICE_NAME` holding the label exactly (the coordinator's
  ruling) and `OSLogRateLimit` holding one to nine digits (fix round 1, ruling 40092). Each key is matched by its whole
  name; any other key there refuses, named, never its value (fix round 3, F1: `NODE_PATH`, `DYLD_LIBRARY_PATH`,
  `PYTHONPATH`, `PATHX`, `HOMEX` and `HOMEBREW_PREFIX` beside a valid `PATH` and `HOME` each refuse, a row each). The
  print's other blocks are not read. The four keys and their rules are one table in the reader (`_auth_job_env_ok`),
  whose comment says which were measured on a real launchd, on which hosted image and when.
- **A shape the reader does not know, where it reads (fix round 3, ruling 4a).** These refuse as not measured, naming
  no value, with the hand route:
  - inside the job's own environment block, a line that is not a key (letters, digits and `_`, not starting with a
    digit), ` => ` and a value;
  - inside it too, a second line for any one key (fix round 4, review 4180 F1, ruled for the class in mail 40891): a
    dictionary holds a key once, so a second line can only come from a held value's newline, and before the round the
    last line won and only it was compared. It refuses before anything is taken from the second line, naming the key
    through the key grammar and no value, for `PATH`, `HOME`, `XPC_SERVICE_NAME`, `OSLogRateLimit` and any key alike;
  - a second environment block or arguments block;
  - a second `path` or `program` line;
  - a line of two tabs, or a block's closing line, outside any block, which is what a value holding a newline and a
    closing line leaves;
  - a block still open at the end of the print.

  The job's top-level lines the reader does not use are passed over by name, as before, and so is every line inside
  another block. So the scope is the job's own environment block and the lines the reader takes once; what a print
  holds inside another block (the inherited and default environments among them) is not read, and a value that opened
  a block of another name at the top level after a closing line would be passed over as that block. Before the round,
  a value holding a newline, a closing line and a key after it, a doubled block, a restated path or program, a
  truncated print, a line with no arrow and a line with no key were each read as the job ccrc installs (each a row,
  red on the tip before the round). Whether a real `launchctl print` escapes control bytes in a value is unmeasured;
  that premise, the passed-over block and a stray line inside the arguments block (which the reader passes over, with
  no effect today) are issue #3654. (Wave 201 changed this paragraph's first half: a top-level block whose name no
  measured print held now refuses, as does a second block of one name, and the inherited section is read to refuse;
  section 6.1, items 2 and 5.)
- **What a real launchd printed** (the first full run, 46033893311, on the hosted image `macos-26-arm64`, 2026-11-27;
  headings and key names only). The four keys printed the same on both builds of that image the four full runs drew:
  20261123.0526.1 (runs 1 and 3) and 20261117.0516.1 (runs 2 and 4). The job: `arguments`; `inherited environment` (`SSH_AUTH_SOCK`); `default environment`
  (`PATH`); `environment` (`OSLogRateLimit`, `PATH`, `HOME`, `XPC_SERVICE_NAME`); `resource coalition`; `jetsam
  coalition`; `resource limits`. The domain: `security context`; `environment` (`SSH_AUTH_SOCK`); `services`;
  `unmanaged processes`; `endpoints`; `externally-hosted endpoints`; `task-special ports`; `disabled services`.
  `OSLogRateLimit` is the system's logging rate limit, which launchd adds to every job: refusing it would refuse every
  Mac of that system, so the coordinator allowed it by its exact name with a value rule, and the set stays closed,
  every key by its whole name. Its
  value was not printed; the second full run prints only its length and whether it is all digits.
- **Why it is needed**: launchd reads a job file at bootstrap only, and `kickstart -k` restarts the definition it
  holds, so an edit of the job file on disk is not what a restart applies. (The env files are re-sourced by the job's
  `bash -c` at every start, so the verb's own edit does apply.)
- **Answers**: launchd's "no such service" (113) refuses with the install as the way on; a failed print, an empty one,
  one missing the path, the program, the arguments or the environment, and one of a shape the reader does not know
  (above) refuse as not measured, with "this verb cannot prove the job on this box without that read; set the keys by
  hand".
- **The domain** (`_auth_unit_sources`' Mac arm): the caller's launchd domain, that is, the domain of the shell the verb
  runs in, through `launchctl getenv` for each key of `AUTH_SOURCE_KEYS` and for
  `BASH_ENV`, which the job's `bash -c` runs before it sources the env files. A non-zero exit refuses as not measured;
  exit zero with output names the key, never its value; exit zero with nothing is no value there. Measured on the
  hosted Mac (the first full run): `getenv` of an unset key exits 0 with no output, and `getenv` with no key exits 64,
  so a failed read is told apart from an unset key.
- **The inherited and default sections are not read (B2, ruling 40092).** The job's print lists by name what the job
  inherits (`inherited environment`) and launchd's defaults (`default environment`). The reader reads the job's own
  block only. A setting of a known key in the caller's launchd domain is covered: the per-key `getenv` read refuses any
  of the verb's keys and `BASH_ENV` that it sets, before the job is read. The read answers for the caller's domain,
  while the job print and the restart name the desktop's domain (`gui/<uid>`), so from a login session other than the
  desktop's (an SSH login, say) a value set in the desktop's domain may read as unset (review 4154 R2, ruling 3). Nobody
  has measured which domain answers there, nor that the job's inherited block shows such a value. The one dangerous key
  is `CCRC_HOST`, on `off`: the others fail shut. Both stronger measures, a read pinned to the desktop's domain and a
  refusing-only read of the job's inherited list, go on issue #3654 (the ticket `auth-verb-mac-inherited-section`)
  with this scenario, not in this wave (ruling 3). (Wave 201 built the second: the inherited section is now read, to
  refuse only. The default section is still not read. Section 6.1, item 5.)
- **What stays outside (B2), once:** any other variable of the domain (a preload variable, a node option, an exported
  shell function) reaches the job as it reaches the unit on Linux. It is the class the wave-181 note states (anything
  that changes what node runs before the server reads its keys), named here for the Mac: the verb reads only its own
  keys and `BASH_ENV`. On a Mac the job's own `PATH`, which the install writes, is the `PATH` that picks `node`.
- **An empty value.** What the server receives for a key set to an empty value is the empty string, which `config.ts`
  reads with `||` as unset. The Linux arm refuses a key the user manager's environment sets to an empty value (its
  `^KEY=` match takes `KEY=` too). `launchctl getenv` answers an empty value and an unset key the same way (exit 0, no
  output), so the Mac reads both as no value, which is what the server makes of an empty value (ruling 40092, c). The
  job's print does have a section for what it inherits; reading it is the ticket above.

### 2.3 The env files under bash (B3)

On a Mac every key the verb reads goes through the darwin arm of the one reader (`_box_unit_env_shell`), which answers
unmeasured for every key when either readable file is not plain assignments throughout. Rows: the harness logs each key
that arm is asked, and `on` asks all eight (`CCRC_HOST`, `CCRC_PORT`, the four sign-in keys, `CCRC_SESSIONS_PATH`,
`CCRC_AUTH_SECRET_PATH`), `off` the six it uses; for each key the arm answering rc 3 for that key alone refuses, on and
off where both read it, before a write (no change, no kickstart, no leftover). A line that is not a plain assignment
refuses on and off before a write. What the verb's rewrite leaves is plain to that reader, read back after `on` and
after `off`. The lines install, expose and the passphrase verb write (read on the tree, not run): install's `ccrc.env`
seed is two comments, `CCRC_HOST=127.0.0.1`, `CCRC_PORT=7788`, `CCRC_FLEET=local`, `CCRC_PROJECTS_ROOT=$HOME/projects`
and `CCRC_ROLE=<role>`; expose's file is a comment, the origin, the rp id, the flag, the ip arm's mode and address, the
Caddy bind and the DuckDNS provider, domain and token; the passphrase verb writes no env line. Each value is of the
arm's plain characters for a home in A2's closed form (which the verb requires on a Mac anyway) and for a token of
letters, digits and dashes; nothing there is refused by that arm, so neither side changed and nothing was mailed.

### 2.4 The lock (c), the restart (d), BSD tools (e)

- **No new lock**: install refuses a Mac without `flock` ("brew install flock"), so the update lock works there
  unchanged: the same file, the same `flock -n` on one descriptor, the same rc words, Linux untouched. The no-`flock`
  refusal keeps its place, and on darwin its way on is "Install it (brew install flock, as ccrc install asks on a Mac)
  and re-run". The lock-held row runs on the macOS leg with Homebrew's `flock`.
- **The restart** is `launchctl kickstart -k`; a failed one (the job not held at restart time) is a failed restart and
  takes the restore path (row). A job not running has no failed word on a Mac (`_svc_is_active` answers "unanswered"
  rather than guessing), so the failed proof says so there.
- **BSD tools, and what is the macOS leg's alone**: `_plat_mode`'s darwin arm (`stat -f%Mp%Lp`), BSD `cp`, `mv`,
  `chmod` and BWK `awk` on the rewrite, and `/bin/bash` 3.2 sourcing the env files. A simulated darwin on Linux (below)
  runs GNU tools, with a `stat` shim for `_plat_mode`'s one form, so it measures none of these.

### 2.5 Doctor and install (g)

`_auth_fits_here` stops declining on darwin and asks what needs no service manager: the home's form, the role, the job
file present and proved (2.1), the reach read, the port and the address keys, all through the reader of B3, so a file
the verb would refuse there is not offered. It does not ask launchd, as on Linux it does not ask systemd, so where only
launchd can say no (a stale definition, a domain key), doctor and install may name the verb, which then refuses by
name: the wave-181 note's stated class. Rows: in the verb's suite, the darwin helper answers 0 for the installer's job
and 1 for an edited job, a `PATH` entry it does not read, a line that is not plain, a foreign origin and a home with a
space; doctor's two darwin rows (an edited job, a line that is not plain) do not offer the verb; doctor's and install's
wave-181 positive rows now expect the verb on a Mac too (they gave the hand route under ruling B). Those darwin rows run
on the macOS leg only.

Fix round 3 (ruling 2): the wave-181 rows "where ccrc auth refuses ... a CCRC_HOST the unit reader cannot decide" in
doctor core-auth and install landing were red on the Mac in all three full runs and on main's daily. The cause, found
before any edit: on a Mac the fixture's `CCRC_HOST ="127.0.0.1"` is a command to the bash that sources ccrc.env, so the
darwin reader decides no key of the file, `CCRC_AUTH` included, and doctor and install say "line 2 [install: line 1] is
not a plain NAME=value line, and on macOS the launchd job sources both env files with bash, so that line can change what
they set, so whether ... was not measured". The rows expected Linux's answer (systemd decides `CCRC_AUTH`, so the hand
route). The Mac's sentence is the true answer for that file there, so the verb's side is right and `ccd/ccrc` does not
change for it. On darwin each row now asserts that line, and on every platform that the verb is not offered; Linux
asserts what it did. Doctor's two planted darwin rows also assert the line doctor gives (the review's nit): the hand
route for an edited job, and the not-measured line (line 4) for a line that is not plain. So that a Linux run goes red
where a Mac would, each file has a simulated darwin twin. Doctor's runs `_check_auth` alone with `ccrc` and the check
table sourced, then `CCD_OS=darwin` and both unit directories set where a Mac keeps them. Install's cuts the gate line's
block out of `cmd_install` by its first and last lines and runs it the same way. Each twin has a control: a loopback-only
box is offered `ccrc auth on` there.

### 2.6 The suite on two platforms

The verb's end-to-end describes run on both platforms through `onEach`: on a Mac, darwin with the real BSD tools; on
Linux, linux and a simulated darwin, where `ccrc` is sourced (its dispatch is skipped), `CCD_OS=darwin` and the unit
directory it fixes at load are set after, and `cmd_auth` runs on a pty. The box plants what each platform's installer
lands: the systemd unit and a `systemctl` stub, or the writer's job, launchd's answer for it and a `launchctl` stub. The
describes that read systemd's own answers (the unit's sources, the installer's unit as systemd loaded it, the `cmp` and
user-manager rows, C5's systemd rows) stay Linux only; on a Mac the rows whose Linux reason is one key's shape refuse
at the first key read, with the job reader's words, which those rows assert there. Counts on this box at fix round 3:
315 rows, 300 passed, 15 skipped (the Linux-only rows inside darwin describes).

### 2.7 The real launchd case (f; F1 to F4)

One case bootstraps a real job, on a GitHub-hosted macOS runner only: `GITHUB_ACTIONS=true`, `RUNNER_OS=macOS`,
`RUNNER_ENVIRONMENT=github-hosted` and darwin; a row on every platform proves the gate with each variable missing or
wrong. Before it bootstraps it asks whether `app.ccrc.ccrc` is held already, and stops red touching nothing if so; it
boots out only the job it bootstrapped, by its own file, in a `finally` and an `afterAll`. The guard's allow switch is
set in that case's run only. Its home is temporary and its console a stand-in on loopback at a port it picks, which
answers `/api/auth/status` from its own environment, so the proof reads what launchd's `bash -c` sourced. It prints,
for the coordinator, the section headings and key names (never values) of the job's and the domain's print, and the
exit and output size of `launchctl getenv` for an unset key and with no key. It ran in each full run with the macOS legs
(sections 4.6 and 4.7).

## 3. Unmeasured, in words for the README

The Mac path is measured on a GitHub-hosted macOS runner, through stubs elsewhere: never on a Mac in use. What that
leaves unmeasured: another macOS release, a Homebrew under `/usr/local`, a login session other than a runner's (the
domain read answers for the caller's launchd domain, section 2.2), what a real operator's `PATH` holds, `launchctl
print`'s shape on another release (inside the job's own environment block, and for the lines it takes once, the reader
refuses a shape it does not know as not measured, so a change there refuses; lines it does not use, and other blocks,
it passes over, section 2.2), whether `getenv` tells an empty value from an unset key, and which `node` the job's `PATH`
finds first. The reader's limits (the caller's domain, the inherited and default sections, the unmeasured escaping of a
value, and the arguments block) are issue #3654. (Wave 201 changed two of these: a top-level block of a name no measured
print held, or a second block of one name, now refuses rather than being passed over, and the inherited section is read
to refuse; the default section is still passed over. Section 6.1, items 2 and 5.)

## 4. Mutants of Part 2

### 4.1 The table

Each mutant replaced one string of the scratch worktree's `ccd/ccrc`, ran the verb's suite filtered to the Mac and
helper rows, and the kept copy was put back and its sha256 compared after each (section 4.3). All 32 are red. Three
survived their first run and each got a row: P7 (the empty-entry check: an inner empty entry is also caught by the
absolute-entry check, so only a trailing one, which `read -a` drops, tells them apart), P19 (a failed print accepted:
the row took either "not measured" sentence) and P31 (fits-here's home check: no row had such a home).

| mutant | what it does | red rows |
|---|---|---|
| P1 | the job's fixed lines not compared | the bind in its shell line |
| P2 | the line count not compared | the four role rows, the older writer |
| P3 | the final newline not asked | no newline after its last line |
| P4 | any `ProcessType` word | a class outside the four |
| P5 | `PATH` not held to printable ASCII | a tab, a byte above ASCII |
| P6 | `PATH`'s markup and quotes allowed | a quote, a double quote, a backslash, an entity, a second key |
| P7 | an empty entry allowed | an empty entry at its end |
| P8 | a relative entry allowed | a relative entry; fits-here's `PATH` row |
| P9 | a bad `PATH` gets the install's words | the nine `PATH` rows |
| P10 | a link allowed | the link row |
| P11 | an unreadable job read as empty | the unreadable job |
| P12 | launchd's `path` not compared | from another file |
| P13 | its `program` not compared | another program |
| P14 | its `arguments` not compared | the bind in its arguments |
| P15 | a key of its own ignored | `NODE_OPTIONS`, `XPC_SERVICE_NAME` with another label, a fourth key |
| P16 | `XPC_SERVICE_NAME` with any value | `XPC_SERVICE_NAME` with another label |
| P16b | `XPC_SERVICE_NAME` not permitted | the job launchd also gives `XPC_SERVICE_NAME` |
| P17 | its `PATH` and `HOME` not compared | another `PATH`, another `HOME` |
| P18 | "no such service" read as not measured | the job launchd does not hold |
| P19 | a failed print accepted | a print that fails |
| P20 | a print missing a section accepted | no path line, no environment block |
| P21 | the domain's value ignored | `CCRC_HOST`, `CCRC_ORIGIN`, `BASH_ENV` set there |
| P22 | the domain read's failure ignored | a domain read that does not answer |
| P23 | `BASH_ENV` not asked | `BASH_ENV` set there |
| P24 | the home not held | a quote, an ampersand, a space |
| P25 | the Linux lock words on a Mac | no `flock` on a Mac |
| P26 | the compare not dispatched to the job | 43 rows |
| P27 | the loaded read not dispatched | 18 rows |
| P28 | the domain read not dispatched | 7 rows |
| P29 | the writer ignores its `PATH` argument | 29 rows |
| P30 | `&amp;` unescaped with an unquoted `&` | 11 rows |
| P31 | fits-here's home not held | fits-here's home row |

### 4.2 Red first, and Linux before and after

The Part 2 rows were run against Part 1's `ccd/ccrc` (the Mac refusal still in place), with the final test file: 120
rows red, every one in a darwin describe or the helper's darwin row; every Linux row green there. On the final code,
every row green (269, 15 skipped).

### 4.3 How the mutants ran (the coordinator's five terms)

In a scratch detached worktree of this branch's tip in the temp root, holding copies of this wave's `ccd/ccrc` and test
file and a link to the branch's `server/node_modules`, so the branch's own tree never held a mutant. The script (the
temp root's `run2.py`, written with the file tool) kept a copy of the file and its sha256, put the copy back after each
mutant and on any exit (an `atexit` hook and SIGINT and SIGTERM handlers), compared the sha256 each time and would stop
loudly on a mismatch; none happened. One run at a time through `ccrc test --local`, in the foreground, and nothing else
moved while it ran. After the runs the branch's `ccd/ccrc` and the scratch copy compare equal (`cmp`), and the branch's
diff is the uncommitted work as it stood. Part 1's first 19 mutants ran before the terms, in place, under the same
restore-and-compare; the coordinator ruled that they stand (mail 39574).

### 4.4 On current main

Main moved after this wave's base (`f80f47760b`). Up to `183010ed67` it touched none of this wave's files and the merge
probe answered clean, so the suites ran in the scratch worktree on this branch's tip merged with main there, never on
the branch itself:

- The verb's suite on both platforms (284 rows, 269 passed, 15 skipped), expose (70, 3 skipped), doctor core-auth (83,
  10 skipped), doctor exposure (199, 4 skipped), install landing (43, 1 skipped), the platform suite (145, 11 skipped),
  the settings census (22) and the offered-commands guard (12): 8 files, 814 passed, 44 skipped, none failed.
- Every other server test that names `ccd/ccrc` in its text and reads a file (the fast run leaves that class to the
  queue), 127 files, run on the fleet test box in pieces (its one-hour bound ended the first run after 72 files), the
  last 22 one file at a time. 122 passed. Four failed, each with the same tests on a clean checkout of main at
  `183010ed67`, so they are this test box's and not this wave's: `session-hook` (2, the pane-ownership cases),
  `ccrc-models-advance` (6, the stalled-read cases), `ccrc-codex` (2, `_codex_pid_listens`) and `ccd-tmux-anchor`
  (19). One is unmeasured here: `shellcheck-ratchet` cannot parse `ccd/ccrc` within the test slice's memory cap
  (6G), on main's file as on this wave's, so the pull request's own run of it is the measurement.

### 4.5 After #3478 landed

#3478 changed `ccd/ccrc` on main (`197665f6a0`), the probe then answered a conflict, and this branch absorbed main once
(section 5). On the branch itself, after the absorption and the artifact-tier case's change:

- The eight suites of section 4.4, #3478's three (the artifact tier's expose and doctor suites and its config suite),
  `growth-check`, `deviation-refs` and `anchors`: all passed, the artifact tier's expose suite after its case's change
  (23 of 23; red on its Mac expectation before it).
- The 126 text readers of section 4.4 less `shellcheck-ratchet`, on the fleet test box in four runs: 122 passed, and
  the same four failed with the same tests as on main (`session-hook` 2, `ccrc-models-advance` 6, `ccrc-codex` 2,
  `ccd-tmux-anchor` 19). `shellcheck-ratchet` is still unmeasured here (section 4.4).

### 4.6 Fix round 1: what the first two runs on `05a0859f6b` found

Two reds were this wave's, and both are fixed in one round on the coordinator's word (mail 40018).

- **The shellcheck ratchet** (the PR's fast run, `server 12/12`): `ccd/ccrc: 86 findings, pinned at 62`, SC2178,
  SC2128, SC2190, SC2209 and SC2155. Shellcheck types a variable name across the whole file, and this wave's new
  arrays reused names that are strings elsewhere in `ccd/ccrc` (`seen`, `want`). They and the other new arrays now have
  names used nowhere else in the file (`aus_seen`, `ajc_want`, `ajc_have`, `ajc_parts`, `ajl_args`). Checked by search
  before the push: no old name (`seen`, `want`, `have`, `parts`, `args`) is left in the changed functions
  (`_auth_unit_sources`, `_auth_job_cmp`, `_auth_job_loaded`) but the launchd reader's section word `'args'`, a string,
  while the old names still stand elsewhere in the file as strings; each new name appears only in those three
  functions; and a word-level read of the round's diff shows only the renamed tokens, the quoted section words, the
  split `local` and the length test. That read was needed: the first suite pass of the round was red because two
  file-tool edits had each lost the space at the end of the matched text (`in $BRE_HOSTSRC`, and the `=` of the
  launchd arguments' comparison), found by the suites and put back. The launchd reader's section words are quoted (`sect='env'` read
  as a command name), and the bind sentence's `local` is declared apart from its assignment. The pin is not raised and
  no finding is silenced. The ratchet is measured on CI only: on this box `shellcheck` cannot parse `ccd/ccrc` within
  the test slice's memory cap (6G), on main's file as on this one. Nothing behaves differently, and no code line is added
  or removed (the bound fix below adds one comment line). The growth is 131 code lines, re-measured on the round's
  final tree: 122 before the round, and 9 for `_auth_job_env_ok`, the launchd key table (below).
- **The regex bound** (the full run, `macos / test-macos 8/8`, `ccrc-doctor-exposure`: `CCRC_HOST=127.0.0.0` printed
  as `[a value this verb does not print]`): `_box_said`'s pattern was `^[...]{1,1024}$`. macOS's regex library caps a
  counted bound at RE_DUP_MAX, 255 (glibc allows 32767), so on a real Mac it matched nothing and every value was held
  back. The length is now tested apart from the bytes (`${#v} -le 1024`, then `^[...]+$`). A search of every pattern in
  `ccd/ccrc` (bash matches, grep, sed, awk, jq and any other) for an interval bound over 255 finds only that one, on this
  branch's tip, and none on main. The new describe holds it: a text guard, no interval bound over 255 anywhere in
  `ccd/ccrc`, red on the mutant back to `{1,1024}`; and the length edges (1, 255, 256 and 1024 bytes whole; 1025, empty,
  a space and an escape held), red on the mutant without the length test. Both mutants were run in the scratch
  worktree, and the copy put back and compared.
- **What that bug would have broken on a real Mac, by condition.** It failed closed: no unsafe byte was ever printed,
  but every value was held back and every home failed the form. A2's home check (`cmd_auth`, and the fits-here
  helper's g) asks `_box_said "$HOME"`, so on a real Mac the verb would have refused on every box, `on` and `off`,
  before any proof. So nothing behind that check was reachable there: A1 (the PATH's remedy), A3 (the link), A4 (the
  clamped role), B1 (launchd's job environment), B2 (the domain's environment) and B3 (the plain read-back). Doctor and
  install would never have offered the verb on a Mac either (g). Every refusal sentence that names a file value
  would have shown the held word in its place (C5's prints, and doctor's reach reasons, which is what the shard showed).
  The simulated darwin on Linux uses glibc's regex and could never see it. Only the hosted macOS leg measures it, so
  the second full run with the macOS legs is required before the wave-done, not optional.
- **What else the first full run showed** (46033893311, on `05a0859f6b`; nothing re-run). The real launchd case ran,
  printed (section 2.2) and failed at `on` on the bound. The macOS reds of this wave all show the bound: the verb's
  suite (121), doctor exposure (8), doctor's fleet-box suite (3, the regex error on stderr), doctor's artifacts suite,
  expose, the artifact tier's expose suite and install-tree (1 each), and the "wave 181" rows of doctor core-auth and
  install landing (the fits-here helper's home check fails silently there). Nine rows of the verb's suite asserted
  only an exit code or waited out the proof, so this run cannot show that the bound is their cause; the second run's
  result is read for each:
  - `ccrc auth on: the write, the restart and the proof [darwin]`: "is idempotent", and "the four lines mean, to the
    SERVER, what the verb says they mean";
  - `ccrc auth off [darwin]`: "removes exactly what on wrote";
  - `ccrc auth on a Mac: the job proved (wave 193) [darwin]`: "leaves ccrc.env plain to the Mac's reader after on and
    after off";
  - `ccrc auth: a signal in the proof window (review 3934 F3) [darwin]`: the SIGINT, SIGTERM and SIGHUP rows, "a
    signal after the copy is made and before the write", and "a signal as the proven run removes its copy".
- **macOS reds that are not this wave's**, each red on a daily run of main with the macOS legs (45933630761 on
  `3fda0fc9b1`, 2026-11-27, unless named): `testbox-admin-user-writes` (18), `testbox-admin-key-rotate` (17),
  `ccd-launch-profile` (14), `ccd-route-holddown` (13), `ccd-fresh-pick` (8), `overlord-read` (8),
  `overlord-read-context` (6), `history-quiz-unattended` (2), one row each of `ccd-docs-folder`,
  `ccd-docs-folder-read`, `ccd-hibernate-roll`, `ccd-inflight`, `ccd-route-model-id`, `ccd-tick-budget`,
  `ccrc-doctor-quiz`, `inflight-manifest`, `overlord-read-scope`, `session-hook-precompact-refuse`,
  `testbox-admin-connect-retry`, and of doctor core-auth and install landing; `ccd-route-degrade` and
  `ccd-skill-ensure` red on 45748314113 (2026-11-26). Three are red on neither daily and in no file of this wave:
  two rows of `ccrc-api` (an out-of-range code point), one of `delivery-drive` (a key the Mac adds to an empty
  environment) and one timing row of `session-hook`. Shard 7 was cancelled at the job's 55-minute limit after 28 files,
  as a shard of main's daily of 2026-11-27 was.
- **`OSLogRateLimit` (ruling 40092).** B1's table gains the key by its exact name with a value of one to nine digits.
  The simulated darwin's launchd answer is now the block the real launchd drew (`OSLogRateLimit`, `PATH`, `HOME`,
  `XPC_SERVICE_NAME`), so every darwin row reads that block, and one row says it is accepted. Refused, on and off,
  naming the key: a value that is a word, empty, ten digits or holds a space, and the names `oslogratelimit`,
  `XOSLogRateLimit` and `OSLogRateLimitX`. Three mutants, run in the scratch worktree and the copy put back and
  compared: the table without its fourth row (the measured-block row red, with four more of the Mac describe), the
  key with any value (the four value rows red), and the name matched in any case with a prefix or suffix (the three
  name rows red).
  The real case prints the value's length and whether it is all digits, never the value; a value outside the rule
  there goes to the coordinator, and the rule is not widened here.

### 4.7 Fix round 2: what the runs on `8871ace2a3` found

The PR's fast run (46053756796) was green. The second full run (46053868645, the coordinator's, macOS on) was green on
every Linux leg and red on all eight macOS shards, none cancelled; nothing was re-run.

- **The real launchd case passed** ("on, then off, through launchd", shard 1). The job's own environment block held the
  same four keys as the first run, `OSLogRateLimit`, `PATH`, `HOME` and `XPC_SERVICE_NAME`, and no fifth; the
  `OSLogRateLimit` value was 2 bytes, all digits, inside the rule. The other sections and the two `getenv` answers were
  as in section 2.2.
- **The nine rows of section 4.6:** seven passed (`is idempotent`, `the four lines mean, to the SERVER, ...`, `removes
  exactly what on wrote`, `leaves ccrc.env plain to the Mac's reader ...`, and the SIGINT, SIGTERM and SIGHUP rows). Two
  were red: "a signal after the copy is made and before the write" and "a signal as the proven run removes its copy".
- **Four rows were this wave's, both causes in fixtures.**
  - The two signal rows and "a failed proof whose copy cannot be moved back, with the re-proof passing" plant `cp`, `mv`
    and `rm` stubs that passed through to `/usr/bin/<tool>`, where a Mac has none of the three
    (`/usr/bin/mv: No such file or directory`). The stub lines came from main; they ran on Linux only until this wave
    let the verb act on a Mac. Every stub of the file now reaches its tool through one lookup, `realTool` (`command -v`,
    as the file's other stubs did), in six places: the three that failed, the two `rm` stubs whose cases pass without
    reaching it, and the restart stub's `mv`, which a Mac has at `/bin`. A new case reads the file as text and finds no
    stub that runs a fixed `/bin`, `/usr/bin`, `/sbin` or `/usr/sbin` path with an argument (a shell aside), and a second
    case shows the reader catches the three shapes that went red.
  - Doctor core-auth's "on a loopback-only server box the dark remedy is ccrc auth on" gave the hand route on the Mac.
    Doctor runs under the fixture's contained PATH, and on a Mac the job compare asks the installer's writer,
    `_inst_plist_server`, for the bytes it expects; the writer prints them through `cat`, which that PATH lacks, so the
    compare answered not measured and the verb was not offered (reproduced here on a scratch home with only the stub
    directory on PATH: not measured without `cat`, the verb offered with it). The fixture now stubs `cat` beside its
    `cmp` stub, for the same reason. **A known behaviour, not a defect:** on a box whose PATH lacks `cat`, doctor (and
    install's gate line) cannot print the job the installer writes, so it does not offer the verb and gives the hand
    route; not measured is the safe answer there.
- **Mutants**, in the scratch worktree, the copy put back and compared: `realTool` answering a path that does not exist
  (the Mac's shape for `/usr/bin/<tool>`) reds five rows under both platforms of the suite (ten results): the three the
  Mac showed, and the two whose stubs reach the tool only there, "a failed proof whose removal of the file this run
  created fails, with the re-proof passing" (an `rm` stub) and "puts the file back when the restarted console does not
  prove sign-in on (down)" (the restart stub's `mv`); one stub put back to `exec /usr/bin/mv` reds the text guard,
  naming its line. The `cat` stub's row runs on a Mac only (the fixture
  plants the job there alone); its evidence here is the scratch trace above, and the third full run measures it.
- **The shell ratchet** on the fast run: `ccd/ccrc: 59 findings, pinned at 62` (SC2034 12, where the pin held 15; every
  other code at its pin). The ratchet asks for the entry to come down, and `server/test/shellcheck-baseline.json` was
  unclaimed and is not one of the four gate-code files, so its `ccd/ccrc` entry is now 59, the ratchet's own line.
- **macOS reds that are not this wave's** (coordinator ruling 40277: listed, not chased). Runs: R1 the first full run
  (46033893311, on `05a0859f6b`; its shard 7 was cancelled), R2 the second (46053868645, on `8871ace2a3`), D1 main's
  daily (45933630761, on `3fda0fc9b1`, 2026-11-27), D2 main's daily of 2026-11-26 (45748314113). The reason for every row
  is the same: no file of this wave is named by it, and none of it calls a helper this wave changed.

| File | Rows red in R2 | Runs that showed it red | Not this wave's |
|---|---|---|---|
| `testbox-admin-acts` | 28 | R2, D1 | no file of this wave; its verb sources `ccd/ccrc` but calls none of this wave's helpers |
| `testbox-admin-user-writes` | 18 | R1, R2, D1 | no file of this wave |
| `testbox-admin-key-rotate` | 17 | R1 (16), R2, D1 | no file of this wave |
| `ccd-launch-profile` | 14 | R1, R2, D1 | no file of this wave |
| `ccd-route-holddown` | 13 | R1, R2, D1 | no file of this wave |
| `ccd-fresh-pick` | 8 | R1, R2, D1 | no file of this wave |
| `overlord-read` | 8 | R1, R2, D1 | no file of this wave |
| `overlord-read-context` | 6 | R1, R2, D1 | no file of this wave |
| `history-quiz-unattended` | 2 | R1, R2, D1 | no file of this wave |
| `ccrc-api` | 2 | R1, R2 | no file of this wave (a code point past U+10FFFF) |
| `typecheck-tests` | 2 | R2 | no file of this wave (the pwa typecheck ran out of heap) |
| `ccrc-doctor-core-auth` | 1 | R1, R2, D1 | "a CCRC_HOST the unit reader cannot decide": the Mac's bash reader makes that line not measured, with or without this wave; fixed here in fix round 3 on the coordinator's ruling 2 (section 2.5) |
| `ccrc-install-landing` | 1 | R1, R2, D1 | the same row, at install's gate line; fixed here in fix round 3 as well |
| `ccd-route-degrade` | 1 | R1, R2, D2 | no file of this wave |
| `ccd-skill-ensure` | 1 | R1, R2, D2 | no file of this wave |
| `delivery-drive` | 1 | R1, R2 | no file of this wave (a key the Mac adds to an empty environment) |
| `models-probe` | 1 | R2, D1 | no file of this wave |
| `testbox-admin-connect-retry` | 1 | R2, D1 | no file of this wave |
| `ccd-docs-folder`, `ccd-docs-folder-read`, `ccd-hibernate-roll`, `ccd-inflight`, `ccd-route-model-id`, `ccd-tick-budget`, `ccrc-doctor-quiz`, `inflight-manifest`, `overlord-read-scope`, `session-hook-precompact-refuse` | 1 each | R1, R2, D1 | no file of this wave |

  A correction to the mail of the second run: `testbox-admin-acts`, `models-probe` and `testbox-admin-connect-retry` were
  called first measured on a Mac there. They are red on D1 too, the same rows; R1 never reached them, because its shard 7
  was cancelled.

### 4.8 Fix round 3: review 4154 of `26bfa9a9ac`

The review found nothing in the shipped behaviour to keep from main and one missing row (F1); the coordinator ruled its
four questions (mail 40529). What the round holds:

- **F1, the key table's exact names.** One table-driven row: `NODE_PATH`, `DYLD_LIBRARY_PATH`, `PYTHONPATH`, `PATHX`,
  `HOMEX` and `HOMEBREW_PREFIX`, each beside a valid `PATH` and `HOME`, refuse on and off, the key named, no value
  printed. The code did not change: the tip refused them all, and nothing proved it.
- **Ruling 1** is one line in D-9158: a `PATH` that fails its grammar is offered an install from a shell whose `PATH`
  holds none, or the hand route, because an install from the same shell writes the same field again.
- **Ruling 2**, the two "cannot decide" rows: section 2.5. The cause was the fixture, not the verb.
- **Ruling 3**, the caller's domain: sections 2.2 and 3 and the README's limits; the stronger reads go on the ticket
  `auth-verb-mac-inherited-section`, now issue #3654.
- **4a, the print reader** (section 2.2): the shapes it now refuses as not measured, with the scope stated. One shape
  more than the ruling listed: an environment line with no key before its arrow. An empty key named nothing the table
  could refuse by name, so on the tip such a job passed.
- **4b, the NUL** (section 2.1). **4c, the copy's name** (the print-site table of section 1).
- **4d, the guards.** The stub guard also takes a flag before the argument (`exec /usr/bin/rm -f "$@"`, `exec /bin/cp -p
  -- "$@"`); the bound guard also takes the open-ended form (`{,300}`). Each guard's reader case carries those near
  misses and a passing control.
- **4e, comments and words.** `_auth_fits_here`'s and `_auth_unit_sources`' comments no longer say the Mac path is dead;
  `cmd_auth`'s order list names the Mac's home check, its job-file proof and its restart; the note's link order, the
  dangling link, D-9158's lock words and state word, and "one to nine digits" for `OSLogRateLimit` are corrected.

**Red first**, measured with the new test file against the tip's `ccd/ccrc` in a scratch worktree: eight rows red.
They were the trailing NUL, the five shapes 4a lists first, and the held copy name on both platforms. The empty key,
the second program line and the second arguments block were added after that run; each is held by its mutant below.
F1's rows pass on the tip, as they should, and are held by the two mutants.

**Mutants**, in a scratch detached worktree under the coordinator's five terms (section 4.3; the runner is the temp
root's `run3.py`, a copy of `run2.py` aimed at this round's scratch tree), the restore compared by sha256 after each one,
every one killed:

| id | mutant | red on |
|---|---|---|
| O1 | `PATH` matched by suffix (`*PATH\|HOME`) | `NODE_PATH`, `DYLD_LIBRARY_PATH`, `PYTHONPATH` beside a valid `PATH` and `HOME` |
| O2 | `PATH` and `HOME` matched by prefix | `PATHX`, `HOMEX`, `HOMEBREW_PREFIX` beside a valid `PATH` and `HOME` |
| R4a-1 | the line outside a block passed over | a value holding a newline, a closing line and a key after it |
| R4a-2 | a second path line taken | a second path line, after one naming another file |
| R4a-3 | a second program line taken | a second program line, after one naming another program |
| R4a-4 | a second arguments block taken | a second arguments block |
| R4a-5 | a second environment block taken | a second environment block, after one with another `PATH` |
| R4a-6 | the key's grammar not asked | an environment line with no key before its arrow |
| R4a-7 | another line in the environment block passed over | an environment line with no arrow |
| R4a-8 | a block open at the end taken | a print that ends inside the environment block |
| R4a-9 | the not-measured answer not acted on | all eight odd rows (this table said six; review 4180 A7 replayed it) |
| R4b | the NUL not asked | the installer's bytes, then a NUL and more after its last line |
| R4c | the copy's name printed raw | a leftover copy whose suffix is not in the closed form, both platforms |
| R4d-1 | the stub guard's regex as before | its reader case (a flag before the argument) |
| R4d-2 | the bound guard's regex as before | its reader case (the open-ended form) |

The note's earlier mutants that touch the compare, the reader or the table were re-run on this round's tree, their
anchors re-taken where fix round 1 renamed the arrays and the table replaced the old XPC arm: P1 to P20 (P16 and P16b on
the table's XPC row), P26, P27 and P30, and the fix round's O4 (`OSLogRateLimit` up to ten digits). All of them were
killed again, on the rows section 4.1 names, plus F1's three for O1 and O2.

**Suites on this round's tree**, each alone through `ccrc test`, in the foreground, all green:
- the verb's suite: 300 passed and 15 skipped of 315;
- doctor core-auth: 77 passed and 10 skipped, the simulated darwin twins and their control included;
- install landing: 44 passed and 1 skipped;
- expose: 67 passed and 3 skipped;
- the expose-artifacts file: 23 passed;
- the offered-commands guard: 12 passed;
- growth-check, armed: 100 passed;
- deviation-refs: 35 passed;
- anchors: 9 passed;
- the 22 census files that read the `ccd` tree, each alone: all passed;
- the 49 files under `server/test/single-definition`, each alone: 1628 passed and 1 skipped.

The ledger guard passes on the head commit's two trailers. The probe against main (`f542bd9c8c`) exits 0; main's only
change to this wave's files since the merge base is a README hunk elsewhere, so nothing is absorbed.

### 4.9 After fix round 3: the harness census's helper list

The PR's fast run on `bf8869cb3e` (46091552104, server 7/12) and the fourth full run (46091620933, server 1/12) were
red on one case each, the same one: `ccd-harness-integrity.test.ts`, "no override names a function nothing ships",
which received `ccrc-install-landing.test.ts:799 _gate`. Fix round 3's simulated Mac twin of install's gate line wraps
the gate block it cuts out of `cmd_install` in a function, `_gate`, because the block uses `local`. No shipped script
defines that name, so the census read it as a stub of nothing. It is a helper the test defines for itself, and the
census has a table for exactly that: `TEST_LOCAL_HELPERS` now lists `_gate` under the install landing file, with a
comment. Nothing in `ccd/ccrc` and nothing in the install test changed. Renaming the wrapper, or spelling it so the
census does not see it, would hide it from the guard, and the coordinator refused both (mail 40702).

Red first: the file alone, without the entry, gives this exact red (1 failed, 12 passed); with it, 13 passed, the
stale-entry case beside it included.

**The class this round missed.** A round that adds a shell function to a test, a stub or a helper alike, also runs
every guard suite that reads the test files as text. This round's list held the suites that read `ccd` and the
shipped sources, but not those. They are: the harness census (`ccd-harness-integrity`), the raw-spawn census,
`ccd-workspaces` (its scan of the `ccd*` test files), `child-reclaim-generation`, `git-env-strip`, `history-touched`,
`skill-size-ratchet`, `topology-clean`, `closeout-claims`, `typecheck-tests`, anchors and citations, and the verb's own
suite, whose stub and bound guards read the test files. Run each alone on this tree, with the install landing suite
and the 22 census files. All are green but one:
- the harness census: 13 passed;
- `ccd-workspaces`: 125 passed;
- `child-reclaim-generation`: 24 passed;
- `git-env-strip`: 7 passed;
- `history-touched`: 79 passed and 1 skipped;
- `skill-size-ratchet`: 32 passed;
- `topology-clean`: 62 passed;
- `closeout-claims`: 8 passed;
- anchors: 9 passed;
- citations: 4 passed;
- the verb's suite: 300 passed and 15 skipped;
- install landing: 44 passed and 1 skipped;
- the 22 census files, the raw-spawn census among them: all passed.

`typecheck-tests` did not run here, so the PR's fast run on the new head is its evidence. The test box's checkout has
no `typescript` under `pwa/`, so the suite stopped at its import, and a direct `tsc` over the server's test project was
killed by the test slice's memory cap while other heavy runs held it.

### 4.10 Fix round 4: review 4180 of `261db2b6e8`

The coordinator's ruling (mail 40891) on review 4180, item by item:
- **F1, a repeated key.** Inside the job's own environment block a key printed a second time refuses as not measured,
  before anything is taken from the second line, naming the key (its grammar already held) and no value: "printed a
  second `<KEY>` line in the job's environment block, a shape this verb does not read". The ruling is for the class,
  so every key alike. Before the round the reader assigned on every matching line, so the last `PATH` or `HOME` won and
  only it was compared: the reviewer drove `on` through the fixture harness with a hostile `PATH` line followed by the
  file's own, and the verb wrote and restarted.
- **A2.** A leftover copy whose suffix the printer holds is described, not named: "a copy beside `<ccrc.env>` whose
  name this verb does not print", since the held word would name a path that does not exist.
- **A3 to A6, rows only.** `path` and `Home` in F1's whole-name row; a key padded with a space, before it or before its
  arrow, in the odd table; a closing line outside any block (the arm's second half); a print cut inside the arguments
  block and inside another block; a `ProcessType` line with no closing tag after its value. Each pins what the tip
  already did.
- **A7.** Section 4.8's R4a-9 row now says all eight odd rows.
- **A8.** The remedy for a job `PATH` outside its grammar, the README and D-9158 add "printable ASCII only".
- **A9.** The README says what section 2.2 says: the scope, the passed-over block, and the unmeasured premise.
- **A10.** The reader's comment and section 2.2 name both hosted image builds the four keys were printed on.
- **A11.** Issue #3654 is cited where the note and the README name these limits.
- Not in this round: A1, a stray line inside the arguments block, limit 4 of #3654.

**Red first.** The new test file against the tip's `ccd/ccrc` (`261db2b6e8`), in a scratch worktree: 11 rows red, 306
passed, 15 skipped. They are the nine repeated-key rows (each key twice, the hostile value first and second, and the
reviewer's X1b shape, `PATH` again through a `HOME` value that holds a newline) and the held copy's description on
both platforms. The A3 to A6 rows pass there, as rows that pin the tip should. On this round's tree: 317 passed, 15
skipped of 332.

**Mutants.** 44, under the coordinator's five terms (mail 39574): a scratch worktree detached at `261db2b6e8` holding
this round's `ccd/ccrc` and test file, the file put back and its sha256 compared after each mutant, nothing committed
or pushed during the run, the script (`run4.py`, section 4.8's `run3.py` pointed at the new scratch) in the temp root.
Every one was killed, and the restored file's sha256 equals the branch's. This round's:

| Mutant | What it does | Red rows |
|---|---|---|
| F1-a | the repeated-key check dropped | the nine repeated-key rows |
| F1-b | the check for `PATH` and `HOME` only | the four rows of `XPC_SERVICE_NAME` and `OSLogRateLimit` |
| A3-a | `path` and `Home` read as `PATH` and `HOME` | F1's rows for `path` and `Home` |
| A3-b | the key trimmed of spaces | the two padded-key rows |
| A4 | the outside-a-block arm cut to its two-tab half | the closing line after the environment block closed |
| A5 | the open-at-the-end check for the environment block only | the print cut inside the arguments block, and inside another block |
| A6 | a sentinel line's closing text not compared | the `ProcessType` line with no closing tag |
| A2 | the held copy named, as before | the held copy's description, both platforms |
| R4c | the copy's name printed raw | the same row |

The 35 earlier mutants that touch the compare, the reader or the key table were re-run on this round's tree, by case
name, each red as before: P1 to P8, P10, P12 to P20 (P16 and P16b), P26, P27, P30, O1, O2, O4, R4b and R4a-1 to R4a-9
(R4a-9 on 22 rows: the eight odd rows of section 4.8, this round's five more and its nine repeated-key rows).

**Suites on this round's tree**, each alone through `ccrc test`, all green:
- the verb's suite: 317 passed and 15 skipped of 332;
- doctor core-auth: 77 passed and 10 skipped;
- install landing: 44 passed and 1 skipped;
- expose: 67 passed and 3 skipped;
- the expose-artifacts file: 23 passed;
- the offered-commands guard: 12 passed;
- the harness census: 13 passed;
- the 22 census files that read the `ccd` tree, the raw-spawn census among them: all passed;
- section 4.9's class, the guard suites that read the test files as text: `ccd-workspaces` 125, `child-reclaim-generation`
  24, `git-env-strip` 7, `history-touched` 79 and 1 skipped, `skill-size-ratchet` 32, `topology-clean` 62,
  `closeout-claims` 8, anchors 9 and citations 4, all passed;
- growth-check, armed, on the commit: 100 passed, with `ccd/ccrc` at 15266 code lines against the merge base's 15126
  (+140, the waiver's limit) by the check's own counter;
- deviation-refs, on the commit: 35 passed.

`typecheck-tests` again could not run here: the test box's checkout has no `typescript` under `pwa/`. A `tsc` over a
project of the verb's test file alone, which extends the server's test project, exits 0. The PR's fast run on the head
is the evidence for the whole suite.

## 5. Notes

- `ccd/ccrc` is held by claim 7531 for #3478. Its holder said yes (mail 39670) to this exact change of the file
  committed here beside that PR (the diff against `87f8aa1449`, sha256 `922349bb…829fc78`). A three-way merge with
  #3478's head `de407ecae1` has one conflict, in `cmd_expose`, where both add a comment line above the same `local`
  line; the agreed resolution keeps both comments and declares `local auth_said="" a_rp a_origin a_port`, and keeps
  #3478's guard that holds back the `auth off` hint when an artifact key is among those found. Whichever lands second
  resolves it that way, and mails the other first if it would resolve it any other way. #3478 landed first
  (`197665f6a0`); this branch's probe then answered a conflict, so it absorbed main once by `git merge`, resolving that
  hunk exactly so (the resolved file's sha256 equals the one the holder agreed, `d23cdfaf…`).
- The holder's test note: #3478's artifact-tier case that asks `ccrc auth` on a forced Darwin expected the old Mac
  refusal (`this verb does not act on a Mac yet`). Measured on the merge, the case now gets the reach refusal on a Mac
  too (`this box is reached from elsewhere`), because the verb asks the reach before it reads the job file or launchd;
  the planted file is never compared and `launchctl` is asked nothing. So the reach refusal there needs no job the
  proof accepts. This branch changes that case's Darwin expectation to the reach refusal (red on the merge before the
  change, as measured), under claim 7602, so the case now shows the Mac reach check is reached.
- Growth: `ccd/ccrc` grows by 140 code lines against the merge-base (+26 for the follow-ups, 9 fix round 1's key table,
  7 fix round 3's, 2 fix round 4's), past the per-PR limit of 40, under D-9158's waiver
  (`server/test/growth-waivers/D-9158-ccd-ccrc.json`, its limit the measured 140, by the growth check's own counter:
  15126 code lines at the merge base, 15266 at this round's tree). The nine are the cost of the coordinator's ruling on the fourth key (mail 40092), not growth of this
  wave's own: the table's function, `_auth_job_env_ok`, eight lines, and the one line of the environment loop that calls
  it. The table's comment counts no line. The coordinator accepted 131 as the waiver's figure in mail 40130, and
  ruled that fix round 3 sets it to the figure measured on the final tip. Fix round 2 changes no line of `ccd/ccrc`.
  Fix round 3's seven are the print reader's new arms (the outside-a-block line, the key's grammar, the other
  environment line, the open block at the end, and the not-measured refusal's two lines) and the held copy name. Fix
  round 4's two are the repeated-key check in the environment arm and the held copy's description (the `||` line);
  its `seen` local joins an existing `local` line.

- One shell call of this wave was refused by the session hook: a Python heredoc rewriting two blocks of this wave's own
  test file, whose text named fixture passphrase file names; no file that guard protects was its target. It was
  reported word for word (mail 39527) and the edit made with the file edit tool, the coordinator's ruling (mail 39535).
- In fix round 1 the session hook refused a second shell call, a read-only check of this round's own diff whose
  pattern named the launchd reader's section word for the environment block as a bare word, as "printing the whole
  environment"; nothing was printed, it was reported word for word (mail 40034), and the act was stopped and not made
  another way.
- `ccrc-install-landing`'s "ends with doctor, and a fresh box ends green" is red on this box on main's code too
  (measured): its doctor reads this box's own processes, and a browser MCP server here makes it WARN. On the fleet test
  box, where `ccrc test` ran it for section 4.4, it is green.

## 6. Wave 201: the proof reads, the carried findings (desktop polish run 4284)

The reviews of waves 181 and 193 (4154 and 4195) carried findings on the reads that make the verb's proof. This wave
closes four tickets of them. Nothing changes for a box in order: every item makes a read refuse where it could be
fooled, or gives a refusal a row. Every run is a fixture home with stubbed service tools; nobody ran `ccrc auth`,
`ccrc passwd`, `ccrc expose`, a restart or the Mac job tool against this box or a live home, and no passphrase file was
read.

### 6.1 What changed, item by item

1. **The block-close arm (review 4195 F2).** The arm that closed a block of the job print matched any line ending in
   the closing shape, so a key line whose value ended that way closed the environment block and skipped the key
   grammar, the repeat check and the key table. It now names the states it closes (`args`, `env`, `other`, and item
   5's `inh`), so only a line that is the closing line closes a block. Row: a key line whose value ends in the closing
   shape, then a block opened after it, refuses with "not a key, => and a value".
2. **A key printed twice (4195 F1, F3).** F3: a row repeats a key outside the table (`NODE_OPTIONS` twice), refusing
   with the repeat words; the reviewer's mutant that applies the repeat check to the table's keys only is now red. F1,
   the passed-over block: **the refusing direction, by name.** A top-level block whose name is not one of the seven a
   real print held (`arguments`, `inherited environment`, `default environment`, `environment`, `resource coalition`,
   `jetsam coalition`, `resource limits`; section 2.2's measurement) refuses as not measured, and so does a second
   block of any one name (the two "second arguments/environment block" refusals were that rule for two names). Why
   this and not reading every block: the other blocks' lines were never printed (the measurement printed headings and
   arrow lines only, and none of theirs held an arrow), so reading them would need a grammar nobody has measured; a
   rule on names needs only the measured headings. Why both halves: once each alone lets a value open a block of a
   new name, and the name list alone lets it open a measured name before the print's own. The coordinator ruled it in
   (mail 42213) with three conditions, all built: the refusal names the block it did not know, only in a closed form
   (lowercase letters and spaces, 48 at most; any other name is "a block whose name this verb does not print"), and
   gives a way on of its own, "this verb cannot prove the job on this box until a print holding that block is
   measured: set the keys by hand (the README's 'The session gate'), and report the block's name (never the print,
   which holds values) in a ccrc issue, so it can be measured", printing no value beyond a block name in that
   alphabet (review 4332 A3: such a name can be text from inside a held value, as the row whose name comes from the
   `HOME` value shows, so the alphabet is what is guaranteed, not that no held text is printed); a row for it, and rows that each of
   the seven names, alone beside the recorded print and all together, still passes; and the stated cost below.
   **The stated cost:** a launchd that prints a block not among these seven refuses as not measured. The seven were
   measured on one system only, GitHub's hosted runner image `macos-26-arm64` (macOS 26), on its builds
   `20261123.0526.1` and `20261117.0516.1` (wave 193's four full runs, section 2.2). A print from another system that
   holds another block is added as a fixture beside the recorded print and its name to the list, not argued about.
   What is left: on a print that leaves out one of the seven, that name is still a block a held value could open once;
   it needs a newline in a value (#3654 limit 3). Rows: a block a newer launchd might add (`event triggers`), a block of
   another name opened through a value and hiding a second `PATH`, a name outside the closed form, a second
   `inherited environment` block and a `jetsam coalition` block opened before the print's own (each of the last two
   through a value and hiding a second `PATH`), each accepted before this wave, each on and off; and the seven names
   pass, each alone and all together (the three the fixture's print leaves
   out stand empty there, as the measurement allows: it printed their headings and no arrow line of theirs).
   The six wording nits: N1, the reader's comment, rewritten with the two cures; N2, the held copy is "a file beside
   ccrc.env whose name this verb does not print", so the sentence says "copy" once; N3 is a sentence of the plan's
   D-9158 entry ("PATH is printable ASCII only and holds none", where "none" has nothing to refer to), which a worker
   does not edit: for the ledger pull request, "PATH is printable ASCII only and holds no `<`, `>`, `&`, quote or
   backslash"; N4, the README's three long lines rewrapped at 120 columns; N5, section 5's growth line now names the
   26 lines as the waiver does, "+26 for the follow-ups"; N6, a row pins that a copy with an empty suffix is described,
   not named.
3. **Three older lines (review 4154; ticket auth-verb-review-4154-older-lines).**
   - The fits-here helper (R5) now answers no where `on` refuses for these four reasons: a `CCRC_PORT` outside 1 to
     65535, a `CCRC_COOKIE_INSECURE` other than what `on` writes, a `ccrc.env` that is a symlink, a copy a run left
     beside it (a file, or a link naming nothing: fix round 1's row, review 4332 A5). Every caller of the helper offers
     `on` (doctor's two lines, install's gate line), so `on`'s refusals are the rule. Not yet for the host (review 4332
     A1): the helper asks `_box_reach`, which accepts `::1` (bare or bracketed) and 127.0.0.1 to 127.255.255.254
     (a dotted quad with no leading zero; review 4348 A6), while `on` accepts only none,
     127.0.0.1 or localhost, so a box bound to `::1` or `127.0.0.2` with the gate off is still offered `on`, which then
     refuses. Closing that gap is the next auth wave's (ticket auth-verb-remedy-dead-ends). Rows: one per reason, and
     controls at ports 1 and 65535 and a cookie line holding `on`.
   - The sentence after a failed restart (R6): the restart-and-prove helper answers 2 when the restart command itself
     failed, and the restore's sentence then says "ccrc.service could NOT be restarted again: the restart command
     failed (…)", never "was restarted again". Row: both restart commands fail; the file is back all the same.
   - The Mac active check (R7): `_svc_is_active`'s Mac arm reads `active` only from the job's own `state` field, the
     line of one tab `state = running`, never those words elsewhere in the print. Every launchctl stub of the ccrc
     suites prints that line with its tab (searched). Rows: function level, the field running (active), and the words
     inside a block's value and on a line of two tabs while the job is not running (not active). The function sits in the
     platform block, which `ccd/ccd` carries byte for byte, so its copy there reads the same field (section 6.4).
4. **The Linux unit's type.** `_auth_unit_cmp` holds the type before the compare: a link, or anything that is not a
   regular file, refuses with words of its own ("is a symlink" or "is not a regular file", "and ccrc installs the unit
   there as a file of its own"); the way on for each is "take it away, then" the install (fix round 2, review 4348 N1:
   the install does not replace a link, section 6.6). So the helper no longer offers the verb for a link to an equal
   file either. The verb's first check ("is not installed") now asks for the file in any form, and on Linux a unit that
   is a link or not a regular file refuses right there with the compare's words, before the readings that would read
   through it. Two Mac answers move with that first check, both still refusals: a job file that is a dangling link
   now gets the job compare's "is a symlink" (review 4154 A5 noted it got "not installed"), and one that is a directory
   gets "cannot be read, so … not measured". The second had lost its way on (review 4332 F1): the job compare's
   unreadable arm set none, and "not installed" had named the hand route. Fix round 1 gives that arm one: "take it
   away, then ccrc install --role <role> writes the shipped job in its place and loads it into launchd (…); or set the
   keys by hand (the README's 'The session gate')" for a directory or anything else that is not a regular file, and the
   same without "take it away, then" for a file it cannot read (chmod 000), since the install's rename replaces that
   file. Rows: on Linux, a link to an equal file (accepted before this wave), a link to a different file, a directory,
   on and off; on the Mac, a job file that is a directory (on and off) and one it cannot read, each asserting its way on.
   Fix round 2 (section 6.6) makes every link's way on "take it away, then" the install, on both platforms, and gives a
   Linux unit file it cannot read the install as its way on.
5. **The inherited section (issue #3654 limit 2).** The recorded prints settle its grammar: the hosted Mac's print
   held `inherited environment` at one tab with arrow lines (`SSH_AUTH_SOCK`), in the job's own block's shape, and the
   suite's fixture print records it so; the real launchd case passed with it read as a block. The reader now reads
   that section to refuse only: each line `KEY => value` whose key is one of the verb's (`AUTH_SOURCE_KEYS` and
   `BASH_ENV`, the domain read's set) is kept, and after every other check each kept value must be the one the verb
   proves: `BASH_ENV` none (the domain read's rule), any other key what ccrc.env and the exposure file give
   ccrc.service (`_box_unit_env`). The job's `set -a` sourcing puts a file's value over an inherited one, and an
   inherited one stands where no file sets the key, so that is the value the server would start with. An empty value
   is no value, as the server reads it, and agrees with a key no file sets; a key the reader cannot decide agrees with
   nothing. It refuses naming the key, never a value, with the way on "remove KEY from the environment launchd gives
   its jobs (launchctl unsetenv, or the profile that sets it)". Every other line of the section is passed over, and
   the section absent or empty changes nothing. No print shape was invented. Rows: a job that inherits `CCRC_HOST`
   (ccrc.env sets another), `CCRC_ORIGIN` (ccrc.env sets none), `BASH_ENV`, and `CCRC_AUTH` twice, the second other
   than the proved value, each on and off; and acts with no section, an empty one, `CCRC_PORT` and `CCRC_HOST` holding
   the proved values, `CCRC_ORIGIN` empty, and lines of the section that are not key lines. What stays unmeasured is
   whether a real print's inherited section shows a value set in the desktop's domain from another login session
   (limit 1): the read refuses on what the print shows, and nobody has measured what it shows there.

### 6.2 Red first, mutants, growth

- On main's code (`8deddacefe`), with this wave's rows (the test file at `a94fa6881b`), the verb's suite reads 27
  failed, 329 passed, 15 skipped (371), measured again in fix round 1 with `ccd/ccrc` and `ccd/ccd` at `8deddacefe`, as
  review 4332 measured it (A4). This line first said 25 failed, 326 passed, 15 skipped (366) plus the ruling's three
  block rows failing apart; it was not the whole file's run on this file, and the re-measure is the figure. The failing rows are every new
  row that changes a result (items 1, 2's F1 and its block rows, 3, 4 and 5, N2's two rows on both platforms). The rows
  that pin what main already does pass there: `NODE_OPTIONS` twice (F3), the seven names, and the five prints item 5
  acts on. With the cures: 356 passed, 15 skipped (371); before this wave 317 passed, 15 skipped (332).
- Twenty-two mutants, each one edit taken back alone on a scratch clone (each mutated file checked with `bash -n`
  first), each run against its own rows through `ccrc test --local`, every one killed: the close arm back to the suffix
  match; the name list open; the block's name printed raw; the block's own way on dropped; the repeat of a
  block dropped (four rows: the new two and the old second arguments and environment blocks); the repeat check on the
  table's keys only (L3); the inherited compare skipped; `BASH_ENV` out of its set; the first inherited line only; any
  inherited value refusing; the proved value ignored; the helper's port range, cookie, symlink and leftover arms each
  dropped; the restart helper answering 1 for a failed command; the active check matching anywhere; the type check
  out of the compare; the verb's early type refusal dropped; its first check back to a regular file only; N2's words
  back.
- Growth: `ccd/ccrc` grows by +25 net code lines against the merge-base (the growth check's own counter, armed:
  15306 at the merge base, 15331 at this tree), under the per-PR limit of 40, so no waiver.
- Lint: shellcheck finds 59 warnings in `ccd/ccrc` with main's codes, the ratchet's pin (two new ones, an unquoted
  section word and a local assigned from a command, were cured). Measured outside the test slice: the ratchet's own run
  of shellcheck on this 31k-line file was killed by the slice's memory cap, as review 4154 found too.
- Each suite through `ccrc test --local`: the verb's suite (356 passed, 15 skipped); the settings census (22, with its
  two new rows); the doctor and install suites that read the verb and the expose suites (`ccrc-doctor-core-auth`,
  `ccrc-install-landing`, `ccrc-expose`, `ccrc-expose-artifacts`, `ccd-harness-integrity`, `ccrc-darwin-job-helpers`,
  `ccrc-doctor-codex-fix`: all green but install-landing's "ends with doctor, and a fresh box ends green", whose doctor
  WARNs `browser-mcp` for a browser MCP server on this box, section 5's note); every file under `single-definition`
  (52 files, 1691 passed); the 59 other server tests that read `ccd/ccrc` as text (all green but `ccrc-test-wrapper`,
  which fails the same 16 cases on main's code inside the test slice, so it is the slice and not this change;
  `update-converge`, which timed out twice under load in its batch, passed alone, 85 of 85); the docs and
  tree guards (`deviation-refs`, `anchors`, `citations`, `ccd-line-citations`, `ci-ledger-guard`, `ownership`,
  `coord-policy-rings`, `oss-metadata`, `growth-caps`, `box-token-census`, `consolidation-census`, `install-census`,
  the armed growth check), and the public-repo guard `topology-clean` alone with one worker (62 passed). The
  private-name scan of the tree is clean. The tests' typecheck of the whole test project exceeds the slice's memory
  cap, so the two changed test files were typechecked through a project that extends it: clean.
- The Mac rows ran on Linux as a simulated darwin against the recorded prints (section 2.6): the item 1, 2 and 5 rows
  and the Mac active check's function rows, and every `[darwin, simulated]` twin; the macOS legs of CI run only in a
  full run, and are advisory.

### 6.3 Notes

- `ccd/ccrc` is held by another run's claim and `README.md` by a third's; each holder was sent the exact diff against
  main before this branch touched the file, and said yes to it as sent.
- The settings census (`ccrc-settings-census.test.ts`, C8) holds every body that hands the unit reader a key in a
  variable to its table, so two rows join it: the fits-here helper's loop over the three keys `on` writes for an
  address, and the inherited-section compare over the verb's own keys.
- The session's search gate refused one read-only search in the scratch clone until one graph query answered; the
  query it named was run and the same search repeated unchanged.
- Issue #3654's text still lists limit 2 and the two additions to limit 3 as open; after this lands, limit 2 is built
  as far as the print shows (limit 1 remains), 3b is cured, and 3a is narrowed to a print that leaves out a measured
  block.

### 6.4 The first push's fast run, and the platform block's second copy

- The first push (`a4c0c17686`) went red in its fast run on one test: `macos-platform`'s "is byte-identical in ccd and
  ccrc". Item 3's Mac active check changed `_svc_is_active`, which sits in the platform block, and `ccd/ccd` carries
  that block byte for byte. Only the `ccd/ccrc` copy had changed. The second push puts the same three lines in
  `ccd/ccd`'s copy, on the coordinator's ruling and with the yes of the run holding `ccd/ccd`. Growth on `ccd/ccd`: +0
  net code lines (the armed growth check: 23961 at the merge base and at this tree).
- Every caller gets one word, and the function's only print is its own `launchctl print` of the job, so no caller reads
  another kind of print. `ccd/ccd`'s callers (`cmd_ws_archive`'s no-pane check, `_ws_reclaim_tail`,
  `_ws_expire_presence`, and a fourth that the first list missed, review 4332 A6: `_ws_shed_asleep_why` in
  `ccd/lib/disk-retention.sh`, which `ws-shed-deps` reaches) act only on `inactive` or `failed`, or read launchd
  themselves after a `failed` stamp, outside the block. The fourth sheds only a session whose pane is gone and whose
  unit answers `inactive` or `failed`, and keeps it on any other answer, an empty one included. On a Mac the narrower read can only turn `active` into an empty answer for a loaded job, never into
  `inactive`, so each still refuses toward keeping. The two test stubs that print the words without a tab
  (`ccd-child-reclaim-verb`, `ccd-ws-expire-ladder`) both answer through the stamp, before this read.
- How section 6.2's list missed the file: it matched only a `readFileSync` of a named `ccd/ccrc` path, and
  `macos-platform` builds that path from the directory of the shared `CCD` constant. The list was rebuilt two ways:
  a search for each file's path string under `server/test` and `agent/test` (236 files for `ccd/ccd`, 269 for
  `ccd/ccrc`), and a search for readers of the platform block by its banner line (4 files): 432 files merged.
- Of those 432, 179 test files ran alone, one at a time, on a scratch clone of this tree, before the coordinator cut
  the sweep (the slice was loaded). The rest are left to the full run on this head. Also run alone: the four banner
  readers (`macos-platform`, `hook-helpers-generated`, `ccrc-models-advance`, `raw-spawn-census`), the verb's suite,
  the settings census, and the suites of the three callers (`ccd-ws-archive-if-no-pane`, `ccd-child-reclaim-verb`,
  `ccd-child-reclaim-verb-tail`, `ccd-ws-expire-ladder`). All green, except seven files that went red. Each was
  re-run alone, and none of the seven is this change:
  - `ccd-docs-helper-redactor`, `ccrc-doctor-fleet-box` and `ccrc-doctor-exposure`: red while the slice's memory cap
    killed processes (two of them only while two loops ran at once); each passed alone (61, 69, and 195 with 4 skipped).
  - `coord-db`: two timeouts in the delegation tables (20 s and 120 s), the same alone, while the slice's cap killed
    processes 60 times in that run. It names `ccd/ccd` only as a claim path in a fixture and never reads the file.
  - `ccrc-containment`: one case expects curl to refuse a `--url=` argument with exit 2; this box's curl (8.18)
    accepts it and exits 7. It fails the same alone.
  - `ccrc-install-codex` (two cases) and `ccrc-install-landing` ("a fresh box ends green"): doctor's `browser-mcp`
    WARN for a browser MCP server running on this box (section 5's note). They fail the same alone.

### 6.5 Fix round 1 (review 4332 of `a94fa6881b`)

The coordinator's ruling fixes F1 in this PR and takes seven advisories as words, a header and a row. Each item, its
row and its mutant:

- **F1, a refusal's way on.** On a Mac, a job file that is a directory had come to end in "cannot be read … not
  measured" with no "To go on" (item 4, section 6.1). `_auth_job_cmp`'s arm for a job file that is not a regular file
  or cannot be read now sets one. For a directory or anything else that is not a regular file it is "take it away,
  then ccrc install --role <role> writes the shipped job in its place and loads it into launchd (an update does not, on
  a box already on its version); or set the keys by hand (the README's 'The session gate')". For a regular file it
  cannot read (chmod 000) it is the same without "take it away, then". The install lands the job through
  `_inst_atomic`, whose `cmp` fails on a file it cannot read and whose `mv -f` then replaces that file; over a directory
  its rename puts its file inside the directory and reports success, so the directory is taken away first (review 4348
  A2). The refusal stays the same refusal, rc 2 (not measured), with the same first
  words. Rows (the Mac describe): a job file that is a directory, on and off, and the unreadable row, each asserting its
  way on. On the previous code (`a94fa6881b`) both rows fail. Mutants: the remedy cleared (both rows red); "take it
  away" dropped (the directory row red).
- **A7, the restart helper's header**, now names rc 2, the restart command itself failing.
- **A5, a row.** The fits-here helper's leftover loop gains a row for a link a run left beside `ccrc.env` that names
  nothing, which `-e` alone does not see. It passes on the previous code too (A5 found a missing row, not a missing
  check). Mutant: the loop reduced to `[ ! -e "$f" ] || return 1` (the row red).
- **A1, words.** The helper's comment and section 6.1 item 3 now say the helper answers no for the four reasons it
  names, and not yet for the host: `_box_reach` accepts `::1` (bare or bracketed) and 127.0.0.1 to 127.255.255.254
  (review 4348 A6), `on` only none, 127.0.0.1 or
  localhost. Closing the gap is the next auth wave's (ticket auth-verb-remedy-dead-ends).
- **A2, words.** Sections 2.2 and 3 each say where wave 201 changed them: a block of a name no measured print held,
  and a second block of one name, now refuse, the inherited section is read to refuse, and the default section is still
  not read.
- **A3, words.** Section 6.1 item 2 says "printing no value beyond a block name in that alphabet": such a name can be
  text from inside a held value. The README makes no claim that a refusal prints no value, so it is unchanged.
- **A4, the count.** Section 6.2's red-first figure, measured again: 27 failed, 329 passed, 15 skipped (371), as the
  review measured it.
- **A6, the caller.** Section 6.4 names the active check's fourth `ccd/ccd` caller, `_ws_shed_asleep_why`
  (`ccd/lib/disk-retention.sh`, reached by `ws-shed-deps`). It sheds only on a gone pane and an `inactive` or
  `failed` unit, so the conclusion holds.

Measured on this tree, each alone through `ccrc test --local`: the verb's suite 358 passed, 15 skipped (373); the
settings census 22; `macos-platform` 134 passed, 11 skipped; `ccrc-doctor-core-auth` 77 passed, 10 skipped; the armed
growth check 100 passed (`ccd/ccrc` +27 net code lines against the merge base, 15306 to 15333, under the limit of 40;
`ccd/ccd` +0); `growth-caps` 12; the docs guards `deviation-refs` 35, `anchors` 9, `citations` 4,
`ccd-line-citations` 2 and `ci-ledger-guard` 32; and the public-repo guard `topology-clean` 62. Shellcheck finds 59
warnings in `ccd/ccrc`, the pin, with the first push's codes. The README is unchanged in this round, so its holder was
not asked again; `ccd/ccrc`'s earlier holder had released it, and this run claims it now.

The PR's fast run on `2b69a70445` (run 46216410825) was red on its first attempt on one shard only, `server 7/12`: two
land-probe cases of `ccrc-doctor-core-state` timed out at 20 s, in a file this PR does not change, which passed alone on
this tree (74 passed). The coordinator re-ran the failed jobs once, and the second attempt was green throughout (review
4348 A7).

### 6.6 Fix round 2 (review 4348 of `2b69a70445`)

The coordinator's ruling fixes N1 and A1 in this PR, with A2 to A7. The rule: a refusal whose way on cannot clear it
breaks the wave's rule as much as one with no way on. The install itself does not change; its link behaviour goes to
the next auth wave (ticket auth-verb-remedy-dead-ends).

- **N1 and A1, the link shapes.** The install lands the unit or job file through `_inst_atomic`. That helper does not
  replace a link. For a link to an equal file, its `cmp` compares through the link, finds the bytes equal and leaves the
  link. For a link to a directory, its rename puts the file inside that directory. For a link to a fifo, the compare
  blocks. So "the install writes the shipped file in its place" was false for every link. On both platforms the link
  arm's way on now reads "take it away, then ccrc install …", as the directory arm already did, and the Linux arm's
  `fix` variable is gone. Rows: on Linux, a link to an equal file, to a different file and to a directory, on and off;
  on a Mac, the same three, on and off, each asserting the way on and that launchd was not asked for a print. A new
  describe runs `_inst_atomic` itself in a fixture home, so the words are pinned to the mechanism. A link to an equal
  file stays a link. A link to a directory stays a link, with the file put inside the directory. A directory gets the
  file inside it, and the helper reports success. A file it cannot read is replaced with the shipped one. Mutants: the
  Linux link arm without "take it away" (four rows red: its three link rows and the directory row, since the Linux type
  arm gives one way on for every shape; review 4366 F5 measured four where this line said three); the Mac link arm
  without it (its three link rows red).
- **A2, words.** The comments on both arms, and section 6.5, now say that over a directory the rename puts its file
  inside and reports success, so the directory is taken away first.
- **A3, rows for three surviving mutants.** On a Mac, a job file that is a directory on a box recording `CCRC_ROLE=server`
  asserts `--role server` and no bare-install clause; the same on a box recording no role asserts "this box records no
  role, and a bare install takes role both"; and a job file that is a fifo asserts "take it away, then" (a fifo is not
  a regular file and not a directory). Mutants, each now killed: `$AIR_NONE` dropped from the way on (the no-role row
  red); `--role $AIR_ROLE` replaced by the literal `--role <role>` (the role row red); the test `[ -e ] && [ ! -f ]`
  narrowed to `[ -d ]` (the fifo row red).
- **A4, the hand route.** On a Mac, the arm "the job ccrc installs could not be printed here" now names a way on: this
  verb cannot prove the job on this box without that print, so set the keys by hand (the README's 'The session gate').
  Row (function level): `_inst_plist_server` stubbed to fail, the job compare answering 2 with that way on. Mutant: the
  way on cleared (the row red).
- **A5, a Linux unit file it cannot read.** Such a unit used to refuse first at the other-sources read, which names no
  way on. It now refuses at the verb's first check, as the type arm does: the check also asks whether the unit is
  readable, and the compare's unreadable arm names the install as the way on, without "take it away". The landing
  helper's row above shows that the install replaces such a file. The first check's message prints "To go on" only
  when there is a way on. Row: a unit file at mode 000, on and off. Mutants: the way on cleared (the row red); the
  readable test dropped from the first check (the row red, because the other-sources read refuses first again).
- **A6, words.** Section 6.5 now counts seven advisories. Wherever it is named (the helper's comment, section 6.1
  item 3 and section 6.5), `_box_reach`'s range is stated from its code: `::1` bare or bracketed, and 127.0.0.1 to
  127.255.255.254 as a dotted quad with no leading zero.
- **A7, words.** Section 6.5 records CI's red first attempt and the re-run.

Red first: on `2b69a70445` with this round's rows, the verb's suite reads 8 failed, 362 passed, 15 skipped (385). The
eight are the three Linux link rows, the Linux unreadable unit, the A4 row and the three Mac link rows. The A3 rows and
the landing helper's rows pass on that code, because they pin behaviour that already held. Every accepted box is as
before, and only refusals' ways on, and where one refusal is reached, change.

Measured on this tree, each alone through `ccrc test --local`: the verb's suite 370 passed, 15 skipped (385); the
settings census 22; `macos-platform` 134 passed, 11 skipped; `ccrc-doctor-core-auth` 77 passed, 10 skipped; the armed
growth check (`ccd/ccrc` +29 net code lines against the merge base, under the limit of 40; this round +2; `ccd/ccd`
+0); and the docs guards. Shellcheck finds 59 warnings in `ccd/ccrc`, the pin.

The round's first push (`c247e65c9c`) went red on the fast run's `server 11/12`. The spawn census
(`spawn-group-pin`) counted the landing helper's bash spawn as a new timed spawn outside `spawnSyncGroup`. As the
coordinator ruled, a second commit runs it through `spawnSyncGroup` and keeps its timeout: a link to a fifo blocks the
helper's compare, and the group lets a timeout end the whole child. The census passes alone (12), as does the verb's
suite (370 passed, 15 skipped).

## 7. Wave 204: the ways on that led nowhere, and the readers (desktop polish run 4370)

Wave 201's reviews (4332, 4348, 4366) and wave 181's (3971) left refusals whose way on did not work, and three readers
that disagreed with the verb's. The coordinator ruled each remedy before it was built (mail 43769), and the rule held
throughout: a box the verb accepts today, in order, prints byte for byte what main printed. What changes is refusals,
their ways on, and the readers' answers listed one by one in section 7.1 item 4, both ways: most of them are a new
refusal or WARN, and three key shapes main's plain reader called relative are now accepted as systemd reads them
(corrected in fix round 1, review 4377 A1: an earlier version of this paragraph said only refusals changed). Every run was a fixture home with stubbed service tools; nobody ran `ccrc auth`, `ccrc passwd`,
`ccrc expose`, `ccrc install`, a restart or the Mac job tool against this box or a live home, and no passphrase file was
read.

### 7.1 What changed, item by item

1. **Links and the install (review 4348 N1 and A1; review 4366 F1 and F7; ruling A).** The landing helper
   (`_inst_atomic`) follows a link at its destination: through one to an equal file it compares, chmods the target and
   keeps the link; it renames into a linked directory; it blocks on a linked fifo; over a directory it puts its file
   inside and reports success. One of its about 80 destinations relies on the first of those: the README links the API
   client into `~/.local/bin`, and D-5313 pins that a linked box keeps its link. So the helper is unchanged, and a guard,
   `_inst_own_file`, runs before it at the two call sites that land the console's unit (`_inst_units`) and job file
   (`_inst_units_darwin`). A link at the path is removed, the link itself and never what it names, so the shipped file
   lands there; anything else there that is not a regular file refuses with words of its own and replaces nothing. The
   verb's way on for a link is now the install alone; for a directory, fifo or socket it is still "take it away, then"
   the install. Rows: the guard and the helper over a link to an equal file, a different file, a directory, a fifo (F7)
   and nothing, each followed by the verb's compare, which then passes; a link naming a file outside the fixture home,
   whose bytes and mode survive (and an equal file named through a link keeps its mode, which the helper's chmod used to
   reach); a directory and a fifo at the path, refused without blocking; and the two call sites read from the source,
   with no third. The landing helper's own four rows of section 6.6 stand unchanged.
   Fix round 1 (review 4377): the two call sites land the role's own unit or job, so on a fleet box the guard covers the
   agent's (`ccrc-agent.service`, and its Mac job) as well as the console's; the guard's comment says so (M2 and A2).
   Fix round 2 (review 4382 F2): round 1's fleet row linked the job to a different file, which the landing helper's
   rename replaces with no guard at all, so the row could not fail. Two rows now link the agent's job (simulated Mac)
   and the agent's unit (Linux, through the real unit step with the repository as its tree) to an EQUAL file outside
   the home at mode 0600, and assert the link gone, a file landed, and the target's bytes and mode untouched; deleting
   either guard call turns its row red (measured). A landing that fails after the guard took a link away (the
   shipped unit unreadable on Linux, a job that fails its plist check on a Mac) now says "the link that stood at <path>
   was taken away before this, so nothing is at that path now; re-run the install", in place of "nothing at that path
   was replaced" or "nothing was placed", which were false there; every other path keeps main's words (M1; a Linux row
   with a control, and a simulated-Mac row, which has its own control since fix round 2, review 4382 M-c: no link
   there keeps "nothing was placed"). A residual, recorded and not closed: the check and the landing are two
   steps, so a link made at the path between them, by the same user, is followed by the landing helper as on main.
   There is no privilege boundary between the two, and main has no guard at all, so it is no worse than main; on a Mac
   the window is wider, since the job is generated and checked between them (M2).
2. **Ways on that led nowhere (ticket auth-verb-remedy-dead-ends).**
   - (a) A port moved after `on`: wave 193 C6's refusal already names a way on that works, and its row already follows
     it (the port back, then `off`, which acts and proves). No change; `off` accepts nothing new.
   - (b) Expose's hint (review 3971 A4) said "run ccrc auth off first" on the marker line and the localhost values alone,
     so on a box with a Caddyfile, a ddns unit, an exposure file, a bind off loopback or no console unit it sent the
     operator to an `off` that refuses. The fits-here helper is split: `_auth_box_fits` is the half `on` and `off` share
     (no fleet role, the unit present and the tree's file, `ccrc.env` no link, no copy a run left, the reach proof empty
     and measured, a port of 1 to 65535), and `_auth_fits_here` adds `on`'s own half (the host rule and the three keys).
     Expose's hint asks the shared half; where it answers no, the refusal's hand removal is the way on, and it is true,
     since expose only needs the shadow keys gone. Rows: the marker box with each of a Caddyfile, a ddns unit, a bind off
     loopback and no unit installed says no "ccrc auth off" and keeps the hand removal. The hint's existing rows (and
     the artifacts suite's) now plant the console's unit (`plantConsoleUnit`, `authFixtures.ts`), since the hint is said
     only where `off` would act.
   - (c) F2: the compare's three Linux arms that named no way on now name one: the tree's unit file unreadable and the
     compare failing name the hand route (the README's 'The session gate'), as the Mac twin does; cmp missing names "put
     cmp on PATH (it ships with diffutils) and re-run" before it. Rows: the unit and the tree's file at mode 000 (the
     first check), the tree's file alone at mode 000 (the later check), a PATH with no cmp, which then runs the way on
     (cmp back, `on` acts), and a cmp that exits 2.
   - (d) F9: with (c), every arm the first check and the later `_auth_unit_own` die reach names a way on (read arm by
     arm: the compare's, `_auth_unit_own`'s, the Mac job compare's and `_auth_job_loaded`'s), so both dies print "To go
     on:" unconditionally and the `${AUO_FIX:+…}` guard is gone from both. Its mutant (the guard back) is then equivalent;
     the per-arm mutants below kill a cleared way on instead.
   - (e) F8: a row with a link to an equal unit and `~/.ccrc/update.lock` held refuses with the link's words and never
     the lock's, so the first check's link clause is pinned.
   - (f) F3: one exit code for one cause on both platforms. A link, or anything at the path that is not a regular file,
     is not ccrc's (rc 1); a regular file the compare cannot read is not measured (rc 2). The Mac's directory and fifo
     arm moves from "cannot be read … not measured" (rc 2) to "is not a regular file, and ccrc installs the job there as
     a file of its own" (rc 1), with the same way on. Every caller reads only nonzero (read before the change: the
     fits-here helper's `|| return 1`, `_auth_unit_own`'s `|| return $?`, the verb's first check `! _auth_unit_cmp`, and
     its later die on `orc -eq 0`), so doctor and install print the same. Rows: the compare at function level answers a
     directory and a fifo with rc 1 and an unreadable file with rc 2, on each platform. Fix round 1 (review 4377 A4):
     two more rows pin rc 2 on the Linux compare's arms where the compare itself could not run (no cmp on PATH, and a
     cmp that exits 2), as on main; the reviewer's mutants of each (rc 1 there) were green before and are red now.
3. **One host rule (review 4332 A1).** `_auth_on_host` (unset, 127.0.0.1 or localhost) is defined once, beside
   `_auth_want`; `on`'s host refusal and the fits-here helper's on half both ask it. Doctor and install no longer offer
   `ccrc auth on` on a box bound to `::1`, `[::1]` or another 127 address, where `on` refuses; they print their existing
   hand or expose arming line there. `_box_reach`'s wider loopback set is the reach proof's and is unchanged. Rows: the
   rule itself (six hosts), the helper for `::1`, `[::1]`, `127.0.0.2` and `127.255.255.254` (rc 1) with 127.0.0.1,
   localhost and unset as controls, and doctor's auth line for `::1` and `127.0.0.2` (not offered) and 127.0.0.1
   (offered).
4. **One reader for the passphrase path (ticket auth-readers-one-reader).** `_box_path_for` has one reading, the key as
   `ccrc.service` receives it (`_box_unit_env`: both env files, the later winning, whitespace around a value trimmed as
   systemd trims it); the plain branch is deleted. `ccrc passwd`, doctor's `auth` check (both path keys) and install's
   gate line now ask it as the verb does, outside `$(…)`, so the file that decided reaches their words. A line the
   reader does not decide, or an exposure file that is there and cannot be read, is rc 4: passwd refuses before any
   prompt, doctor prints one WARN ("which passphrase file the server reads was not measured"), install's gate line says
   the same, and doctor's session-file remedy names no file. The cases whose meaning changed, each a row with its new
   words: D4 and D4b (an unreadable exposure file, with and without a passphrase: still one WARN naming the file, now
   the path's); D5 (the same with a garbled default passphrase file: the path's WARN, never a FAIL about a file the
   server may not read); D6 (the same with the hasher missing: the path's WARN first); E15, E16 and E18 (an env file
   systemd splits or skips whole: the path's WARN words, through their shared helper); G2g (install, an unreadable
   exposure file: the path's "not measured" line); and one beyond the nine, E6b (`export CCRC_AUTH_SECRET_PATH=…` on
   Linux, a shape the unit reader does not decide: the path is not measured, never a PASS about the default file; its
   Mac twin E6bd keeps the old answer, since bash reads `export` as a plain assignment). Kept as rows of their own:
   D6's point with a readable exposure file (the hasher FAIL, no path WARN), and a garbled passphrase file that is the
   server's, at the default path and at an absolute override, still a FAIL. New rows in each of the three suites: a
   trailing space and a trailing tab after an absolute path (the tool uses the path without them, and no file whose
   name ends in a blank is made), and the key set only in the exposure file (followed, and the file named); passwd's
   rc 4 refusal before any prompt; doctor's undecided `CCRC_SESSIONS_PATH`.
   Fix round 1 (review 4377 M3, A1 and M4) completes the list, both ways:
   - **Now refused or not measured, on a Mac.** On the darwin arm the reader holds both env files to plain assignments,
     so a line that is not one for bash (an inner blank, an inline `#`, a CRLF ending, a UTF-8 value) makes the path not
     measured. Doctor's auth line and install's gate line then print "which passphrase file the server reads was not
     measured" in place of the flag's words (`NOT_PLAIN` and `NOT_PLAIN_GATE` in their suites), and `ccrc passwd` on a
     Mac refuses before any prompt (a new passwd row, Mac only). Stricter, never wider. On Linux, passwd now also refuses
     a `ccrc.env` that this reader does not decide, such as one with a UTF-8 byte in an unrelated value, which the
     verb and doctor already refused on main (worded in fix round 2, review 4382 M-e: systemd takes valid UTF-8; the
     refusal is this reader's). On a Mac the three shapes below answer as bash reads them: `KEY= /abs` runs `/abs` as a
     command, so the path is not measured; `KEY=` with blanks only is the default file; `KEY='/abs'` with blanks after
     the quote is `/abs` (read from the darwin arm on scratch files; the rows are Linux rows).
   - **Now accepted, as systemd reads them.** Three shapes main's plain reader answered RELATIVE (passwd refused,
     doctor FAILed) are now read as `ccrc.service` receives them: `CCRC_AUTH_SECRET_PATH= /abs` (the blank after `=` is
     trimmed: the absolute path), `CCRC_AUTH_SECRET_PATH=` followed by blanks only (an empty value: the default file),
     and `CCRC_AUTH_SECRET_PATH='/abs'` followed by blanks (one whole quote pair: the absolute path). Passwd writes that
     file, doctor's line and install's gate line name it. These widen what is accepted, and they follow from the ruled
     one reader: passwd now writes the file the server reads. One row for each shape in each of the three suites.
   - **Words made true (M4).** With the key set in the exposure file, the relative-path refusal's "remove it" clause
     said the box would then use the default file, which is false when `ccrc.env` names the key too. It now says what
     then decides: `ccrc.env`'s line with its value, the default when `ccrc.env` has none, or that what `ccrc.env` gives
     is not decided here (`_box_auth_path_else`, asked only for a line in the exposure file, so a `ccrc.env` line keeps
     main's words byte for byte). A row in passwd and in doctor: a relative path in the exposure file and an absolute
     one in `ccrc.env`. Fix round 2 (review 4382 F1): the third answer could not print, since the helper asked the
     two-file reader with the exposure path emptied, and that reader's undecided test compares the deciding file with
     the exposure path, so an undecided `ccrc.env` line read as no line and the words said the default. The helper now
     reads `ccrc.env` alone, in the platform's mode, and decides from that read's own exit: a value, the default when
     the key is not named or empty, or "not decided here" when the read is undecided or the file cannot be read. Rows
     in passwd and doctor for the undecided line (a space before `=`: the third answer, never the default) and for no
     line (the default); a mutant that prints the default for the third answer turns both undecided rows red.
5. **Going dark (ticket go-dark-clears-proxy).** Only `_exp_caddyfile` writes `~/.ccrc/Caddyfile`; the reach proof,
   doctor's caddy, caddyfile and artifacts checks, and the artifacts arm only read it. A header in the generated file
   would change every exposed box's bytes, so its next `ccrc expose` would keep a backup and print "the Caddyfile
   already here differed … re-apply anything of yours", a false alarm on every box. So the one way is the README's:
   its going-dark sentence is now one route that clears both files (stop Caddy; delete `exposure.env` and `Caddyfile`;
   on the DuckDNS arm disable and delete the `ccrc-ddns` units, or boot out the Mac job; restart `ccrc.service`) and
   says what deleting `exposure.env` alone leaves. The README's holder (claim 8151) said yes to the exact hunk first.
   Fix round 1 (review 4377 R1): a Caddy that is only stopped starts again at the next boot, and the system copy the
   expose verb's printed root steps install (`/etc/caddy/Caddyfile`, `CCRC_CADDY_SYSTEM_FILE`'s default) stayed in
   place, so the route left the box public after a reboot. It now disables Caddy as well (`sudo systemctl disable --now
   caddy`), deletes the system copy, and says that neither doctor nor the verb's reach check reads the system copy of
   the Caddyfile or asks whether Caddy is enabled, so those two steps are the operator's to check. The holder said yes
   to that hunk first as well. Fix round 2 (review 4382 M-a and M-b) worded it so: the route clears "everything that
   serves the box" (the caddy package, its trust step and its data stay, and none of them serves the box), and the
   sentence on what the checks do not read replaced "no longer see … they read only the files under `~/.ccrc`" (the
   reach check also reads the ddns units, and doctor never asked whether Caddy is enabled). The holder's session had
   ended with its PR merged, so this run claimed README.md (claim 8219) before that edit. Whether doctor should flag a
   Caddy left enabled is the coordinator's follow-up.
6. **Review 4366 F5**: section 6.6's mutant line now counts four rows, as the review measured.

### 7.2 A box in order, against main's output

The coordinator's condition: a box in order prints byte for byte what main printed, shown against main's output and
not only against literals. Each suite runs its in-order fixtures and compares the transcript, the fixture home (and
the verb's port) normalised, with a file recorded from main's code at `e81212c826` over the same fixture
(`server/test/fixtures/auth-in-order/`, helper `server/test/authGolden.ts`; recorded in a scratch clone at that commit
with `CCRC_AUTH_GOLDEN_RECORD=1`, then written into the tree and compared byte for byte with the recording). The
verb: on, on again, off, off again (one transcript serves Linux and the simulated darwin, which printed the same
bytes). Doctor's auth lines and install's gate line: no passphrase and gate off, a passphrase and gate off, armed, and
an absolute override in `ccrc.env`. Passwd: a default run and an absolute override, note included, with no passphrase
or hash in either. The helper drops a line's trailing blanks before it compares, because passwd's prompts end in one
and the file tools trim them.

### 7.3 Red first, mutants, growth, evidence

- **Red first.** This wave's test files run against main's `ccd/ccrc` and `ccd/ccrc-doctor-checks` (a scratch clone at
  `e81212c826`): the verb's suite 36 failed, 369 passed, 15 skipped (every new or changed row that changes a result: the
  link, F2 and host rows, the guard's rows, the Mac type rows and F3's two Mac rows); doctor's 16 failed, 75 passed;
  install's 7 failed, 44 passed (one of the seven is the `browser-mcp` row, which fails the same on main, and two are the
  simulated-Mac gate rows, whose harness cuts its code block by the gate's declaration line, which this wave changed,
  and whose answer changed too: a Mac line that is not plain now makes the path not measured, section 7.1 item 4);
  passwd's 4 failed, 43 passed; expose's 1 failed, 67 passed; expose artifacts 44 passed (its row pins the hint where
  `off` acts, which main also says). The in-order rows pass there, as they must, and so does F8's row (it pins an order
  main already has; review 4366's mutant of it is what it kills).
- **Mutants.** Twenty-four, each one edit on the scratch clone, each run against its own rows through `ccrc test
  --local`, the file restored and its sha256 checked after each; every one killed: the guard keeping a link, letting a
  directory or fifo through, following the link; each call site dropped; each platform's link way on back to "take it
  away"; the Mac not-a-file arm back to rc 2, and removed; the compare's default way on cleared; cmp's way on cleared;
  the first check's link clause dropped (F8); the host rule taking `::1`; the fits-here helper and `on` each without
  the host rule; expose's hint without `off`'s checks; the path read back to `ccrc.env` alone (in the resolver, and in
  install's gate line); passwd's, install's and doctor's rc 4 arms dropped; doctor's session-path rc 4 arm dropped;
  passwd's note and doctor's redirect naming `ccrc.env` again. The F9 guard put back is equivalent (section 7.1, 2d).
- **Growth**, by the growth guard's own counter against the merge base: `ccd/ccrc` +16 net code lines,
  `ccd/ccrc-doctor-checks` +8, `ccd/ccd` +0, under the per-PR limit of 40; the armed growth check passes (100).
- **Each alone through `ccrc test --local`:** the verb's suite 405 passed, 15 skipped (420); doctor's auth suite 91
  passed, 11 skipped; install landing 50 passed, 1 failed, 1 skipped (the failure is "ends with doctor, and a fresh box
  ends green", whose doctor WARNs `browser-mcp` for a browser MCP server on this box, as section 5 notes; it fails the
  same on main); passwd 47; expose 68 passed, 3 skipped; expose artifacts 44; the settings census 22; `macos-platform`
  134 passed, 11 skipped; the spawn census (`spawn-group-pin`) 12 and `raw-spawn-census` 7; `ccrc-doctor-exposure`
  195 passed, 4 skipped; the install suites (`ccrc-install-units`, `-role`, `-tree`, `-versioned`, `-graphify`,
  `install-census`, `darwin-role-plist`); the 22 other server tests that read the changed functions as text; every
  file under `single-definition` (54 files, 1765 passed, 1 skipped); the docs guards (`deviation-refs`, `anchors`,
  `citations`, `ccd-line-citations`, `ci-ledger-guard`, `growth-caps`); the tree guards (`ownership`,
  `coord-policy-rings`, `oss-metadata`, `box-token-census`, `consolidation-census`) and the public-repo guard
  `topology-clean` alone with one worker (62). The changed test files typecheck clean through a project that extends
  the tests' own.
- **The Mac rows** ran on Linux as a simulated darwin against the recorded prints (section 2.6); the macOS legs of CI
  run only in a full run, and are advisory. `ccd/ccd` is unchanged: the platform block did not move.

### 7.4 Notes

- One edit of `ccd/ccrc` (the unit compare's tidy-up, four exact replacements) was made with an interpreter rather than
  the file tools, against the brief's rule; every other edit went through the file tools.
- `server/test/authFixtures.ts` was edited in the first push without a claim on it (no other session held it). A claim
  on it was taken before the second edit.
- The second edit closes code scanning's alert 338 (a shell command built from paths) on the console unit helper's Mac
  arm. The shipped job writer stays the one writer of the job's format, so bash still runs it, but the script is a
  constant: the file it sources rides the environment, it prints the label and the job, and node writes the job file.
  It starts through the test tree's group-spawn helper. On a scratch home, as a simulated darwin, the old form's file and
  the new form's bytes are equal.
- Item 4's rows in the doctor, install and passwd suites, and their in-order transcripts, were written by a Sonnet
  implementer under this run; a Sonnet reviewer then read the whole diff and found no defect. Its two low notes, kept as
  stated: the transcript compare drops a line's trailing blanks (section 7.2 says why), so a change only in trailing
  blanks would pass it; and an install that dies after the guard took a link away (the Mac's plist check failing, or a
  missing source on Linux) leaves the path empty, so the verb then says "not installed", which a re-run of the install
  cures. Taking the link away after the plist check instead would leave the generated temp file behind on the guard's
  own refusal.

### 7.5 Fix round 1 (review 4377)

Review 4377 read the branch at `32b532064d` and found nothing that must stay out of main; the coordinator ruled six
items into this round (R1, M1, M4, M3 with A1, A4, M2 with A2). Section 7.1 now carries each, under its item. A3, A5,
A6 and a doctor check for a Caddy left enabled are the coordinator's follow-ups.

- **Code.** The guard records the path whose link it took away, and the sentence for it, in two variables; the landing
  helper's die and the Mac job's plist-check die read them inline, so the helper stays whole on its own: doctor's
  `--fix` loads it by name, and a test cuts it out of the file (a first version that called a new function from inside
  it broke that test, `ccrc-doctor-codex-fix`'s contained install step, and was replaced before any commit).
  `_box_auth_path_else` gives the "remove it" clause's words; it takes the key by name, as the settings census requires
  of a box-env reader outside its listed bodies (a first version took the key as an argument and the census caught it).
  The guard's comment covers the fleet role and the residual window. README's going-dark paragraph got the holder's yes
  to the exact hunk before it was applied, and equals it byte for byte.
- **Red first.** The new rows, against this round's starting code (`32b532064d`, in the scratch clone): the two M1 rows
  (Linux and the simulated Mac) and the two M4 rows (passwd and doctor) fail on the old words; the two A4 rows, the
  fleet row and the M4 controls pass there, as pins of what already held. The nine A1 rows (three shapes in three
  suites) fail against main's code at `e81212c826`, where the plain reader answered RELATIVE, and pass at
  `32b532064d`, where wave 204's reader already took them. The M3 passwd row runs only on a real Mac.
- **Mutants.** The reviewer's M9 and M11 (the compare-failing and cmp-missing arms answering 1 in place of 2), green
  before this round, are each red against the two A4 rows; the clone's file was restored and checked equal to
  `32b532064d` after.
- **Growth**, by the guard's counter against the merge base: `ccd/ccrc` +28, `ccd/ccrc-doctor-checks` +8, `ccd/ccd` +0.
  Shellcheck of the two changed files finds as many lines as at `32b532064d` (145 and 68).
- **Each alone through `ccrc test`:** the verb's suite 410 passed, 15 skipped; doctor's auth suite 96 passed, 11
  skipped; passwd 52 passed, 1 skipped (the Mac row); install landing 53 passed, 1 failed, 1 skipped (the `browser-mcp`
  row, as before); the install suites (`-units`, `-role`, `-tree`, `-graphify`, `install-census`, `darwin-role-plist`,
  `slice-limits-config`, `ccrc-uninstall`); `ccrc-doctor-exposure`, `ccrc-doctor-codex-direct` and `-fix`; the settings
  census 22; fourteen other suites that source the landing helper, in one run; `raw-spawn-census` 7, `spawn-group-pin`
  12; every file under `single-definition` (55 files, 1767 passed, 1 skipped); `deviation-refs`, `anchors`,
  `citations`, `ccd-line-citations`, `ci-ledger-guard`, `growth-caps`, `growth-check`; `topology-clean` with one worker
  (62). The four changed test files typecheck clean. `macos-platform` was not re-run: the platform block did not move.
- **Not run, by a hook.** The session hook refused one call that named the account-auth test file among the text
  readers, as an account-management act; per the rule, it was reported and not run another way. That file and the
  roster account suite beside it were left to CI.

### 7.6 Fix round 2 (review 4382)

Review 4382 read the round 1 delta at `11ee9b7073`: nothing must stay out of main on safety grounds. The coordinator
ruled F1, F2, M-c and the words M-a, M-b, M-d and M-e into this round, and runs the macOS legs on the next head for the
Mac passwd row (M-f). Section 7.1 carries each under its item; the README path the route deletes stays as it is.
It is the default value of `CCRC_CADDY_SYSTEM_FILE`, the path the expose verb's root steps print (`ccd/ccrc`), which
section 7.1 item 5 names; the README calls it only "the system copy the root steps made" (corrected in wave 207,
review 4386 A5: this sentence used to say the README names it the default).

- **Mutants**, each one edit on the scratch clone holding this round's files, restored from the tree and checked equal
  after each: the Mac guard call deleted (the simulated-Mac fleet row red); the Linux guard call deleted (the Linux
  fleet row red); the else-helper's third answer printing the default (the undecided rows in passwd and doctor red,
  the default rows green); the Mac plist-check die always printing the link sentence (its new no-link control red).
- **Growth**, by the guard's counter against the merge base: `ccd/ccrc` +36, `ccd/ccrc-doctor-checks` +8, `ccd/ccd` +0.
- **Each alone through `ccrc test`:** the verb's suite 412 passed, 15 skipped; doctor's auth suite 98 passed, 11
  skipped; passwd 54 passed, 1 skipped (the Mac row); install landing 53 passed, 1 failed, 1 skipped (the
  `browser-mcp` row, as before); the settings census 22; `raw-spawn-census` 7; `spawn-group-pin` 12; every file under
  `single-definition` (55 files, 1767 passed, 1 skipped); the docs guards; the changed test files typecheck clean.

## 8. Wave 207: the carries after wave 204 (desktop polish run 4390)

Wave 204 merged as #3831. A full run with the macOS legs on its last head was red in rows main does not fail, and
reviews 4386 and 4377 left carries. The rule held: what changed is refused or warned only, and a box in order prints
byte for byte what main printed, in the verb, doctor and install (the golden rows under
`server/test/fixtures/auth-in-order/` are unchanged and green). Every run was a fixture home with stubbed service
tools; nobody ran `ccrc auth`, `ccrc passwd`, `ccrc expose`, `ccrc install`, a restart or the Mac job tool against this
box or a live home, and no passphrase file was read.

### 8.1 What changed, item by item

1. **The Mac legs (ticket auth-guard-rows-on-a-mac).** The macOS jobs' logs named eight rows, in three files.
   - Six install-guard rows in the verb's suite (the five "takes away a link to …" rows and "never follows the link")
     land the Linux unit and then ask `_auth_unit_cmp`, which on a Mac is the job compare: no job at that path, rc 2
     (`cmp=2` in the logs). They are Linux rows now (`itLinux`), and six Mac twins keep the subject on both platforms:
     the console's job lands through the Mac call site (`_inst_units_darwin`, which asks the guard first) and the
     verb's job compare, the Mac's own, must then pass, for a link to an equal file, a different file, a directory, a
     fifo and nothing, and a link to a file outside the home whose bytes and mode survive (and an equal job named
     through a link, whose mode the landing helper's chmod never reaches). They set `CCD_OS` after sourcing, so they
     run everywhere: a simulated darwin on Linux, the real one on a Mac.
   - The passwd and doctor rows of wave 204 fix round 2 (review 4386 F1): the undecided line (`KEY = /abs`, a space
     before `=`) is a Linux row; the no-line row stays on both. On a Mac that line is not a plain NAME=value line, so
     the outer read answers rc 4 first and the helper is never asked: each suite has the Mac's own row (`itDarwin`),
     passwd refusing before any prompt and doctor's one WARN, both "not measured", never the RELATIVE words.
2. **Review 4386's carries.**
   - A1: rows ask `_box_auth_path_else` directly, in both read modes (`CCD_OS` set after sourcing): a `ccrc.env` that is
     unreadable (mode 000), a directory or a fifo gives the third answer ("what … gives is not decided here"); a plain
     absolute line decides, and no file is the default. Passwd rows run the same three shapes through the verb, on both
     platforms (8.4, F2: a Mac's shell reader does not refuse such a file either; it reads it as unreadable and the
     helper's darwin arm prints the same words). The reviewer's mutant (`else rc=2` to `rc=1`) now reds nine rows.
   - A2: the value the helper prints goes through `_box_said`, as this file's other values from a file do; a row with
     an escape byte in the path prints the held words and no escape.
   - A3: on a Mac the helper holds `ccrc.env` to plain lines itself (`_box_env_shell_plain`) before its shell-mode read,
     rather than relying on its caller's read; a row calls it directly with `KEY= /abs` (on a Mac a command: the third
     answer; on Linux the trimmed path). Unreachable through either caller today.
   - A4: the README's going-dark route now says to set a non-loopback `CCRC_HOST` in `ccrc.env` back to `127.0.0.1`
     before the restart, which the reach reader counts.
   - A5: section 7.6's sentence corrected above.
3. **Review 4377's carries.**
   - A3: the unreadable exposure file's way on (`_box_path_for`'s default, shared by passwd, `auth on` and doctor) names
     the three arms again and, after them, the passphrase verb, as wave 181's D4b did: "look at what is really there
     (ls -ld …), then re-run the arm this box was exposed with (ccrc expose duckdns, ccrc expose byo or ccrc expose ip),
     which rewrites it 0600; if the gate is meant to be armed and has no passphrase yet, run ccrc passwd after that".
     The passwd verb is named after the arms because it refuses while the file cannot be read. A passwd row follows it
     in a fixture (the file made 0600 again, the arm's effect), and the verb then writes. D4b's row pins the words.
   - A5: "(ccrc expose rewrites the exposure file)" closes a reader's way on only where the cause is the exposure file
     (`_box_unit_env` and `_box_unit_env_shell`, eight remedies); a `ccrc.env` cause no longer names a verb that never
     writes that file. Rows: every cause of both readers, in each file. The generated settings library
     (`ccd/lib/ccrc-settings.sh`) carries the same reader: it was regenerated (the generator wrote to scratch, and its
     diff was applied with the file tools; `--check` passes). Doctor's settings row W24-S9 now asserts the clause's
     absence for its `ccrc.env` cause.
   - A6: the guard's refusal prints its path quoted for a shell (`printf %q`); a row with a blank in the home runs the
     printed `ls -ld`. The fixture helper `plantConsoleUnit` throws its own words when its spawn never ran (no row: it
     is a test helper's message). D6's title says the check stops at the WARN before it looks for the helper.
   - R1, code side (the coordinator's ruling, mail 44121, option (a)): doctor's `caddy` check, where the exposure file is
     gone, no longer always SKIPs. On a Linux box whose console unit is installed and whose gate is dark as
     `ccrc.service` receives it, it asks `systemctl is-enabled caddy` (system scope) and stats `CCRC_CADDY_SYSTEM_FILE`
     (a file or a link), and WARNs naming only what it measured, with the going-dark route's steps for those as the way
     on, or the expose arms if the box should serve; its words say doctor does not read the system copy, and that if
     that Caddy serves only other sites, nothing there is ccrc's. A box serving on purpose is silent: exposed by the
     verb, the arm never runs; armed by hand, `CCRC_AUTH` is on; a gate line the reader does not decide is not dark.
     A fleet box, a Mac and a box without systemctl keep main's SKIP. The caddyfile check keeps its SKIP, so one cause
     gives one line. The README's going-dark sentence now says doctor asks these on Linux. Rows (doctor's exposure
     suite, the fixture's systemctl answering system-scope `is-enabled` from a fixture file): enabled alone, the copy
     alone, both, a link at the path; the remedy run until main's SKIP; disabled, masked, static and no answer; armed by
     hand; an undecided gate line; a fleet box; the exposure file present; and a Mac row. The four golden doctor states
     assert main's caddy SKIP and no caddy WARN. Three suites changed with it: the fleet suite's "SKIPs without
     exposure" row now plants a box that never ran the verb (no Caddyfile and no system copy, as its title says), and
     the install-units and install-role call lists drop `is-enabled` with the other reads, since an install ends with
     doctor.

### 8.2 Red first, mutants, the Mac rows, growth, evidence

- **Red first.** This wave's test files against main's code at `5efc405234` (a scratch clone): passwd 11 failed (A2, A3,
  the eight A5 rows, the way-on row), doctor's auth suite 1 (D4b), doctor's exposure suite 5 (the four WARN rows and
  the remedy row), the verb's suite 1 (A6), doctor's codex-direct suite 2 (W24-S9); the fleet, install-units and
  install-role suites pass there. The A1 rows and the Mac twins pass on main, as pins of what already held; the
  mutants below are what they kill.
- **Mutants**, thirteen, each one edit on the scratch clone holding this wave's files, its rows run through `ccrc test
  --local`, the file restored from the tree and compared equal after each; every one killed: the helper printing the
  raw value (A2); its Mac plain check dropped (A3); the reviewer's `else rc=1` (A1, nine rows); the unit reader's
  clause always, and the shell reader's never (A5, four rows each); the guard's path unquoted (A6); D4b's way on back
  to no arms and no passwd; the Mac guard call deleted (four Mac twins red: equal file, directory, fifo, outside; the
  different-file and dangling twins pass without it, as on Linux, since the landing helper's rename replaces such a
  link itself); and R1's gate condition, `is-enabled` question, system-copy look, console-unit condition and link
  clause, each dropped.
- **The Mac rows.** The two `itDarwin` rows (passwd's refusal, doctor's WARN) run only on a real Mac; in the scratch
  clone they also ran green as a simulated darwin through the real verb and doctor (`OSTYPE=darwin` in the
  environment). Doctor's caddy Mac row was only reasoned about on Linux at this section's first head (the arm returns at
  `CCD_OS`); fix round 1's A7 (8.4) gave it a simulated-darwin twin that runs on Linux. The macOS legs on this head are
  the coordinator's run.
- **Growth**, by the guard's counter against the merge base `5efc405234`: `ccd/ccrc` +4, `ccd/ccrc-doctor-checks` +14,
  `ccd/lib/ccrc-settings.sh` +2, `ccd/ccd` +0 (the platform block did not move). Shellcheck finds as many lines as at
  the base in each changed script (145, 68 and 12).
- **Each alone through `ccrc test --local`:** the verb's suite 419 passed, 15 skipped; passwd 76 passed, 2 skipped;
  doctor's auth suite 98 passed, 12 skipped; doctor's exposure suite 208 passed, 5 skipped; the fleet suite 115; install
  landing 54 passed, 1 skipped; install units 48 passed, 17 skipped; expose 68 passed, 3 skipped; expose artifacts
  44; the settings census 22 and the settings library 38; `macos-platform` 134 passed, 11 skipped;
  `raw-spawn-census` 7; `spawn-group-pin` 12; the install suites (`-role`, `-tree`, `-versioned`, `-graphify`,
  `install-census`, `darwin-role-plist`, `slice-limits-config`, `ccrc-uninstall`); doctor's codex-direct, codex-fix
  and codex-host suites; every file under `single-definition` (55 files, 1776 passed, 1 skipped); the server tests
  that read a changed function or the README as text (thirteen function readers, fourteen README readers); the docs
  guards (`deviation-refs`, `anchors`, `citations`, `ccd-line-citations`, `ci-ledger-guard`, `growth-caps`,
  `growth-check`); `oss-metadata`; `topology-clean` alone with one worker (62). The changed test files typecheck clean
  through a project that extends the tests' own (the whole tests project runs past the test slice's 6G memory cap).

### 8.3 Notes

- Every tree edit went through the file tools; the generated library's diff came from its own generator, written to
  scratch.
- The claim widened five times as knock-on suites turned up (the doctor fixture, the fleet, install-units, install-role
  and codex-direct suites, the generated library); each was taken before its edit. `ccd/ccd` was held by another
  session and was not touched.
- Code scanning read one open alert on the first head (`js/incomplete-sanitization`: A6's row escaped blanks only in
  its expected path). With the coordinator's leave, a second push made the row ask bash's own `printf %q`, through
  `spawnSyncGroup`; the alert closed on that head.

### 8.4 Fix round 1 (review 4394, the coordinator's call 2368)

Where this section and 8.1 or 8.2 disagree, this section wins.

- **F1, option (a). Superseded by section 9** (wave 209, review 4403 A1): an unreadable `ccrc.env` now WARNs. What
  this bullet ruled, kept as the record: doctor's caddy WARN is silent where `ccrc.env` is there and cannot be read (`BUE_ENV`
  unreadable), as it is for an undecided gate line: a gate not measured is not dark. Main's SKIP there. Row: a dark
  fixture with `ccrc.env` at mode 000, Caddy enabled and the system copy standing, reads SKIP and no WARN (skipped
  under root).
- **F2.** Passwd's three `ccrc.env` rows (mode 000, a directory, a fifo) run on both platforms: Linux as before, and a
  Mac leg that runs as itself on a Mac and as a simulated darwin (`OSTYPE=darwin`) on Linux, asserting the Mac's own
  words, which are the same third answer. The reason the rows were Linux-only was false (8.1 corrected).
- **A2.** For an `is-enabled` answer of `enabled-runtime` the way on is `sudo systemctl disable --now --runtime caddy`
  (a plain disable removes only the persistent link); `enabled` keeps `sudo systemctl disable --now caddy`. The
  fixture's systemctl now answers system-scope `disable [--now] [--runtime]` as systemd does, and a row runs the
  printed steps: the plain disable leaves the WARN, the runtime one gives main's SKIP.
- **A4.** Passwd's own refusal for an unreadable exposure file ends "which rewrites it 0600, then re-run", unconditional
  as its other refusals are; the conditional passphrase clause stays in the default way on, where it is true
  (`BPF_PASSWD`, one spelling). Doctor's auth WARN is the one caller that prints it: `auth on` refuses an unreadable
  exposure file at its reach check, before the path readers run, and doctor's sessions path is asked only after the
  auth path measured (wave 209, review 4403 A3).
- **A5.** The mode-000 rows (passwd's verb rows and the helper's A1 rows) are `it.skipIf` under root, as the suite's
  others are, not an early return.
- **A6.** A row pins that a box with no systemctl keeps main's SKIP, the copy standing.
- **A7.** The caddy Mac row has a simulated-darwin twin on Linux, with the console's job planted where a Mac keeps it.
- **A8.** The remedy's `rm` path is printed with `printf %q`, as the guard's `ls -ld` path is; a row with a blank in
  `CCRC_CADDY_SYSTEM_FILE` pins the quoting.
- **Three install-landing rows, the Mac legs** (the coordinator's 44229, after the macOS legs on the first head; red on
  main too): where a line is not plain (`CCRC_HOST ="…"`, and I1's and I2's `CCRC_AUTH = on`), a Mac's gate line is the
  path's not-measured line, naming that line, never "NO PWA passphrase" or the flag's own words. The `CCRC_HOST` row
  keeps Linux's expectation and asserts the Mac's on a Mac; I1 and I2 are Linux rows, and the Mac's answer for each is a
  row in the simulated-darwin describe (the gate block cut out and run with `CCD_OS=darwin`), worded as the Mac legs
  printed it, so it runs on Linux too.
- **Not in this round** (ticket auth-guard-review-4394-carries): A1, an unmeasured `is-enabled` answer or copy stat
  folding into SKIP; A3, a dark box that runs Caddy for other sites.
- **Mutants**, seven, on the scratch clone, each restored equal: F1's check dropped (its row red), the runtime way back
  to the plain disable (two rows), the systemctl presence dropped (A6's row), the darwin guard dropped (A7's twin), the
  `rm` path unquoted (A8's row), passwd printing the conditional clause again (the way-on row), and the else-helper's
  `rc=2` to `rc=1` (the three darwin verb rows). Every one killed.
- **Growth** against `5efc405234`: `ccd/ccrc` +5, `ccd/ccrc-doctor-checks` +15, the settings library +2, `ccd/ccd` +0.
  Shellcheck counts as at the base.

## 9. Wave 209: doctor's caddy WARN after wave 207 (desktop polish run 4412)

Wave 207 merged as #3854. Reviews 4394 and 4403 left carries (tickets auth-guard-review-4394-carries and
auth-guard-review-4403-carries), all on doctor's `caddy` arm for a box gone dark and on words. The rule held: only what
is warned widened, and a box in order prints byte for byte what main printed, in the verb, doctor and install (the
golden rows under `server/test/fixtures/auth-in-order/` are unchanged and green, and no new WARN fires on their
states). Every run was a fixture home with stubbed service tools; nobody ran `ccrc auth`, `ccrc passwd`, `ccrc expose`,
`ccrc install`, a restart or the Mac job tool against this box or a live home, and no passphrase file was read.

Where this section and section 8 disagree, this section wins: above all 8.4's F1 bullet, whose silence is reversed.

### 9.1 What changed, item by item

1. **An unreadable `ccrc.env` (review 4403 A1, which corrects the coordinator's F1 ruling of fix round 1 on new
   evidence).** `deploy/ccrc.service` reads `ccrc.env` through `EnvironmentFile=-%h/.ccrc/ccrc.env`: the `-` makes it
   optional, and the unit runs as the same user, so a `ccrc.env` that is a directory, a link to one, a fifo or
   unreadable is skipped, the service receives no `CCRC_AUTH`, and the gate IS dark. On that shape (`BUE_ENV`
   `unreadable`), with Caddy enabled or the system copy standing, the caddy arm now WARNs too. Its words say what it
   read: "the console's gate is dark: `<ccrc.env>` could not be read, so ccrc.service receives no CCRC_AUTH". Its way on
   names the file first ("first make `<ccrc.env>` a readable file, or remove it (`ls -ld <ccrc.env>` shows what is
   there); then, ") and then the going-dark route as before. An undecided gate line (a line the reader cannot decide)
   stays silent, as on main. Fix round 1 changed the way on's words and gave a fifo words of its own (9.4).
2. **An unmeasured probe (review 4394 A1, the coordinator's yes in mail 44363).** The arm runs `systemctl is-enabled
   caddy` once, under `LC_ALL=C`, stdout and stderr together, and reads the whole answer with its exit. Absent is one of
   two answers: the one line `not-found` with exit 4 (systemd's own word, its `is-enabled` table), or older systemd's
   one line `Failed to get unit file state for caddy.service: No such file or directory` with exit 1. One line naming
   one of the table's other words is measured: `enabled` and `enabled-runtime` are enabled, as before; `disabled`,
   `masked`, `masked-runtime`, `linked`, `linked-runtime`, `static`, `indirect`, `alias`, `generated` and `transient`
   are clear. Anything else is unmeasured: no output, a bus or permission failure, any other error line, more than one
   line, `bad` (which the man page says `is-enabled` never prints) or an unknown word, whatever the exit. The copy: a
   path that is not there (neither `-e` nor `-L`) is absent only when the nearest ancestor of the path that exists is a
   searchable directory, or is not a directory at all (nothing can stand below it); an existing ancestor directory
   doctor cannot search is unmeasured. One WARN line names every leftover it measured and every probe it could not,
   each with its own way on: "whether the caddy system unit is enabled was not measured (systemctl is-enabled caddy
   gave no state doctor reads, exit N)", way on "run systemctl is-enabled caddy yourself to see why it gave no state (a
   bus or permission failure names itself), and fix that"; "whether `<copy>` stands was not measured (`<dir>` cannot be
   searched)", way on "look at `<dir>` (ls -ld `<dir>`): doctor needs to search it"; then "re-run ccrc doctor", or the
   going-dark route when a leftover was measured beside it. Never a PASS, and never main's SKIP. A box whose two probes
   answer absent or clear keeps main's SKIP byte for byte. As first pushed, the walk up the copy's path did not ask
   `-L`, so a link ancestor doctor could not follow read as absent; fix round 1 reads it as unmeasured (9.4, F1).
3. **Caddy serving other sites (review 4394 A3).** The WARN stays. Its way on ends with a line for that case: "if that
   Caddy serves only other sites, nothing here is ccrc's, and this WARN may be left as it is". The cause's own clause
   saying the same moved there, so it is said once. No switch, no new file.
4. **Words and dead code (review 4403 A2-A5).**
   - A2: the comment on passwd's refusal in `ccd/ccrc` now says what the substitution does: the default way on's
     passphrase clause becomes ", then re-run", and a reader's own remedy passes through. The file is held by kit wave
     4 (claim 8261); its holder said yes to the exact hunk by peer packet (mail 44362) before the edit.
   - A3: 8.4's A4 bullet names doctor's auth WARN as the one caller that prints the conditional passphrase clause.
   - A4: install-landing's local `expectUndecided` loses its unreachable darwin branch (its two callers are Linux rows),
     and its comment no longer describes a Mac arm.
   - A5: 8.2's caddy Mac row sentence says fix round 1's A7 gave it a simulated-darwin twin, and 8.4's precedence line
     names 8.1 and 8.2.
5. **Fixtures.** The doctor fixture's systemctl answers each `is-enabled` word with the exit systemd's table gives it
   (0 for the enabled kinds, 4 for `not-found`, 1 otherwise), and plants any other answer from
   `fixture-system-enabled-raw-<unit>` (its first line the exit, the rest the text, on stderr); its header now names
   the system-scope `disable` that fix round 1 added. The install fixture's systemctl answers system-scope
   `is-enabled <unit>` as a fresh box with no Caddy does (`not-found`, exit 4), where it had answered its "unexpected
   argv" exit 90, which the arm now rightly reads as unmeasured. That file is held by kit wave 4 too; its holder said
   yes to the exact two lines first (mail 44368).

### 9.2 Red first, mutants, the Mac rows, growth, evidence

- **Red first.** This wave's test files against main's code at `97b4f20882` (a scratch clone): doctor's exposure suite
  22 failed. They are the seventeen new rows that WARN (item 1's six, item 2's ten, item 3's one) and five WARN rows of
  wave 207, which now expect item 3's way-on line. The rows that pin a SKIP (`not-found` with exit 4, older systemd's
  answer, the two measured-absent copy paths, the ten clear words) pass there, as pins of what held; the mutants below
  are what they kill. Install landing passes on main with the new install fixture.
- **Mutants**, twelve, each one edit on the scratch clone holding this wave's `ccd/ccrc-doctor-checks`, the exposure
  suite's caddy rows run through `ccrc test --local`, the file restored and compared equal after each; every one
  killed: the unreadable gate words dropped (six rows); the file not named first (six); an unmeasured probe folded into
  clear (eight); `not-found` exit 4 no longer absent (one); older systemd's line no longer absent (seven); the
  `not-found` word taken on any exit (one); the walk stopped at the immediate parent (one, the row with an unsearchable
  directory two levels up); an unsearchable directory read as absent (two); the unmeasured-only WARN never raised
  (nine); the unmeasured way on dropped (eight); the other-sites line dropped (thirteen); the unmeasured items left out
  beside a leftover (one). A thirteenth, the walk's `-L` dropped, survived as an equivalent: the clause was removed
  (9.1, item 2). The install fixture's new line is pinned by the fresh-box row, which was red without it.
- **The Mac rows.** The arm returns at `CCD_OS` on a Mac, before any of this wave's code, so every new row is a Linux
  row (`itLinux`, or `it.skipIf` on a Mac and under root for the mode-000 and unsearchable-directory rows). Fix round 1's
  simulated-darwin twin and the `itDarwin` row still pin main's SKIP there. Nothing of this wave was run as a simulated
  darwin, and nothing needed it; the macOS legs on this head are the coordinator's run.
- **Growth**, by the guard's counter against `97b4f20882`: `ccd/ccrc` +0, `ccd/ccrc-doctor-checks` +20. Shellcheck
  finds as many lines in the doctor checks as at the base (68).
- **Each alone through `ccrc test --local`:** doctor's exposure suite 239 passed, 5 skipped; doctor's core-auth suite 98
  passed, 12 skipped; the fleet suite 115; passwd 79 passed, 2 skipped; install landing 56 passed, 1 skipped; install
  units 48 passed, 17 skipped; the sign-in verb's suite 419 passed, 15 skipped; `macos-platform` 134 passed, 11
  skipped; the settings census 22; `raw-spawn-census` 7; `spawn-group-pin` 12; every file under `single-definition` (54
  files, 1774 passed, 1 skipped; first written here as 55 and 1776, a miscount review 4413 caught); `growth-check` and `growth-caps` (75 passed, 3 skipped); every other doctor suite (24
  files, all green); the install, update and uninstall suites (`-role`, `-tree`, `-versioned`, `-graphify`, `-codex`,
  `ccrc-uninstall`, and six `ccrc-update-*` files); the server tests that read the doctor checks or import the install
  fixture as text (`runbook-holds`, `doctor-box-token`, `docs-parity`, `source-bytes`, `log-line-redact-corpus`,
  `approvals-doctor`, `routing-env-census`, `tmux-socket-census`, `hook-helpers-generated`, `build-release`,
  `ccrc-codex-lifecycle`, `slice-limits-config`); and the docs guards for this note (`deviation-refs`, `anchors`,
  `citations`, `ccd-line-citations`, `ci-ledger-guard`, `docs-grammar`, `public-text`, `topology-clean` alone with
  one worker). The changed test files typecheck clean through a project that extends the tests' own.

### 9.3 Notes

- **The first full run was red** in one row: install landing's "ends with doctor, and a fresh box ends green". The
  install fixture's systemctl answered `is-enabled caddy` with exit 90, which main's arm folded into SKIP and this
  wave's arm reads as unmeasured. The fixture's two lines (9.1, item 5) fixed it; doctor's reads were not changed.
- **`ccrc-containment`'s loopback curl row** ("a listed loopback port reaches the REAL curl") fails on this box at
  main's `97b4f20882` too (its `--url=` case exits 7, expected 2): the host's own curl, not this wave. It was run because
  that suite imports the install fixture; its other 126 rows pass.
- **The README** is unchanged: its going-dark sentence ("WARNs while either is left and the gate is dark") stays true,
  since an unreadable `ccrc.env` leaves the gate dark and the unmeasured WARN is an addition the sentence does not deny.
- Every tree edit went through the file tools. Both held files were edited only after their holder's yes to the exact
  hunk, each sent before the edit and copied to the coordinator.

### 9.4 Fix round 1 (review 4413 of `2e06356a86`)

The review found nothing that must not reach main and nothing important. The coordinator ruled one narrow round: three
of the new reads had no row that reds when they break, plus a link shape and words. Where this section and 9.1 to 9.3
disagree, this section wins. The install fixture was not touched.

- **F1, a link on the copy's path (the coordinator's ruling).** The walk up the copy's path now stops at a link as well
  as at anything that exists. `test` follows a link to the real directory, so a link that resolves is read as its target
  is: absent behind a searchable directory, unmeasured behind one doctor cannot search. A link `test` cannot follow (into
  a directory doctor cannot search, dangling, or a loop) is unmeasured, never absent: "whether `<copy>` stands was not
  measured (`<link>` is a link doctor cannot follow)", way on "look at `<link>` (ls -ld `<link>` shows where it leads):
  doctor needs to follow it to a directory it can search". The ruling named `cd -P` in a subshell as the portable way
  to follow a link. It was not added: `test -e` already follows the link, as `cd -P` would, and answers false exactly
  where the link cannot be followed. A `cd -P` beside it would ask the same question a second time; by that reasoning it
  would change no read (not measured: no `cd -P` form was built). Rows: a link into a directory at mode 000 with the copy standing behind it, which reads
  unmeasured and, once the directory is searchable again, "still stands"; a dangling link; a link loop; and a link into
  a searchable directory with no copy, which keeps main's SKIP.
- **F2.** A row crosses an unreadable `ccrc.env` (a directory) with a bus failure, no copy. It asserts the whole WARN
  with the file's gate words, and the way on with the file first, then the probe's, then "re-run ccrc doctor".
- **F3.** Both WARN helpers of the caddy rows now assert that the runner printed no line saying the check's exit
  disagrees with its verdict (`noRunnerBugLine`), so every WARN row pins exit 2 on its return.
- **F4.** Under any `LC_ALL` but `C`, the doctor fixture's systemctl answers older systemd's absent sentence with its
  error text translated. A row runs doctor with `LC_ALL=de_DE.UTF-8` and no unit file: the probe asks in C, so the box
  keeps main's SKIP.
- **F5, words.** (1) The unreadable `ccrc.env` way on no longer says to remove it: "first make `<ccrc.env>` a readable
  file, or move it aside after checking what it holds (it records this box's role and, on a remote fleet's server box,
  the agent's address; ls -ld `<ccrc.env>` shows what is there); then, ". (2) A fifo stays in the WARN (my call): with
  no writer, reading it blocks, so the unit may never start; the WARN is still owed, because the file is broken and a
  left Caddy is still the going-dark route half done. Its words say what was read: "ccrc.service may not start at
  all, because `<ccrc.env>` is a fifo; if it starts, it receives no CCRC_AUTH, and the console's gate is dark". Doctor
  tells a fifo by `-p`. Its way on is the same as for any unreadable `ccrc.env`. (3) As ruled, an unmeasured probe has
  no "may be left" line. (4) 8.4's F1 bullet now opens by saying section 9 supersedes it.
- **Red first.** The round's test files against the first push's code (`2e06356a86`'s `ccd/ccrc-doctor-checks`, on
  the scratch clone): ten caddy rows failed. These were F1's three unmeasured rows, F2's row, and the six rows whose
  words changed: the four `ccrc.env` shapes and the two way-on rows. F4's row and F1's searchable-link row pass there,
  as pins; their mutants below kill them.
- **Mutants**, eight, each one edit on the scratch clone, the caddy rows run through `ccrc test --local`, the file
  restored and compared equal; every one killed: the unfollowable-link branch dropped (F1's three); the walk no longer
  stopping at a link (F1's three); every link read as unfollowable (the searchable-link row); the probe's way on put
  before the file-first clause (F2's row); `return 2` to `return 0` in the unmeasured-only branch (eleven rows) and in
  the leftover branch (thirteen); `LC_ALL=C` dropped from the probe (F4's row); the fifo words dropped (the fifo row).
- **Growth**, by the guard's counter against `97b4f20882`: `ccd/ccrc` +0, `ccd/ccrc-doctor-checks` +23. Shellcheck
  finds as many lines in the doctor checks as at the base (68).
- **Each alone through `ccrc test --local`:** doctor's exposure suite 245 passed, 5 skipped; core-auth 98 passed, 12
  skipped; the fleet suite 115; install landing 56 passed, 1 skipped; `macos-platform` 134 passed, 11 skipped; every
  file under `single-definition` (54 files, 1774 passed, 1 skipped); `growth-check` 63 passed, 3 skipped, and
  `growth-caps` 12; the docs guards for this note (`deviation-refs` after a fetch, `anchors`, `citations`,
  `ccd-line-citations`, `ci-ledger-guard`, `docs-grammar`, `public-text`, and `topology-clean` with one worker). The
  changed test files typecheck clean. The fixture's new line is reached only by system-scope `is-enabled` under a
  locale other than C, and the caddy probe is the tree's one system-scope `is-enabled` caller.
