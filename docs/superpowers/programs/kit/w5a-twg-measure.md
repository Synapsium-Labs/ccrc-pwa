# Kit wave 22 (5a.0): measuring Atlassian's `twg` CLI for the gateway's CLI arm

**Task note** · 2026-12-04 · Run 4913 · Spec: `docs/superpowers/specs/2026-11-27-kit-design.md` as amended on the
`ledger/kit-7` branch (#4246): spec §5, §5.1, §9, §10, K14, K17 · Earlier notes: `docs/superpowers/programs/kit/w5-oauth.md`,
`docs/superpowers/programs/kit/w5-oauth-pr-b.md`

In this note, "spec §N" is a section of the Kit spec, and "section N" is a section of this note.

## In short

This wave measured whether spec §5.1's shape can work: `twg` on the server behind the gateway, and a session's kit carrying
Atlassian's skills plus a `twg` command that forwards to the gateway. It built nothing that ships. Every run of `twg` used a
fresh scratch HOME under the session's temp root, with every XDG directory and `TMPDIR` pointed inside it, under a cleared
environment, and most runs were traced with `strace`. No real home, no service and no Atlassian site was touched, and no
sign-in was completed.

**The shape holds, under six conditions** (section 5). The CDN and the npm registry publish the same release 1.5.0 digest.
The credential directory can be pointed at a slot. Sign-in starts under a pty and shows an address and a code that can be
approved on another device; completion was not observed. The help metadata describes each command, which informs review
but grants nothing. The six conditions:

1. Every run gets a cleared, server-owned environment with telemetry off. `twg` reports usage to Atlassian by default,
   even unsigned-in, and `DO_NOT_TRACK=1` stops it.
2. A remote update policy can stop a pinned binary. The server reads it, and it keeps "needs a newer release" apart from
   "sign in again" through masking.
3. Sign-in needs a pseudo-terminal, and it does not poll for approval until a prompt is answered.
4. The command policy denies by default. Only deliberately selected, named operations are allowed, with argv built by the
   server, and no control function ever reaches a session.
5. File-bearing calls are refused by default. Agent mode writes payload files, and many commands take local paths.
6. The skills are captured on the test box and the binary is delivered to the server by its own path. One skill tells an
   agent to run the `curl | bash` installer, and the skills also call `jq` and `node`.

Section 4 lists what is left to wave 23's server-side staging acceptance (call 3337 ruled out any sign-in on the fleet).

## 1. How it was measured

- **The release.** `twg` 1.5.0 for Linux x64, the installer's pinned default on 2026-12-04, published 2026-12-02. It is a
  126 MB Bun-compiled ELF binary.
- **The rig.** A wrapper ran the binary as `env -i` with only these variables: `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`,
  `XDG_CACHE_HOME`, `XDG_STATE_HOME` and `TMPDIR` (all inside one scratch directory per phase), plus `PATH`, `LANG` and
  `SHELL`, and the variable under test where a row names one. Most runs ran under `strace -f` over file, network and process
  calls; after each, the rig listed every file under the scratch root and every write, spawn or connection outside it. TLS
  server names were read from the handshakes in the trace. The sign-in start ran under `script(1)` for a pty, with stdin held
  open and nothing typed (one run typed `n`, see 4d). The help-metadata recount in the fix round (5a, 5b) ran help commands
  only, untraced, with `DO_NOT_TRACK=1` and the manifest address pointed at a dead local port.
- **Afterwards.** The real home had no `.config/twg`, no `.agents`, no `.claude/skills/twg*` and no `twg*` systemd user unit.
  The work tree was clean.
- **Secrets.** No address, user code or token appears in this note. The rig printed sign-in output through a filter that
  replaced each address and code with its shape.

## 2. The measurements

| # | What | Command (in the scratch HOME) | Answer | For spec §5.1 |
|---|---|---|---|---|
| 1a | The install script | fetched `…/cli/install` to scratch and read it; never run | 817 lines of bash. It pins `DEFAULT_VERSION="1.5.0"` and downloads `…/cli/twg-linux-x64-v<version>` plus `…/cli/SHA256SUMS-v<version>`, and refuses on a mismatch. When the install directory is not on `PATH`, the script appends a `PATH` line to `~/.bashrc`, `~/.bash_profile` or `~/.zshrc` (the docs say only that it prints one). It runs `twg setup finalize --detect-agents`, which installs the skills, signs in and enables upkeep. It posts install events to `as.atlassian.com` unless `DO_NOT_TRACK=1`, with an anonymous machine id | Confirms spec §5.1: no box runs this script. It edits a shell profile, which R7 forbids in a home |
| 1b | The binary and a pin | `curl` of the versioned address | Every release has its own address (`twg-<os>-<arch>-v<version>`), so a pin is a URL. 1.5.0, 1.0.0 and 0.9.1 answered; 1.4.0 did not (not every number is published). `…/cli/manifest.json` names the current stable release, its assets, the checksum address and an `updatePolicy` | K14's capture can pin one version by its address |
| 1c | A checksum | `sha256sum` against `SHA256SUMS-v1.5.0` | Matched: `e3e2c8df73cc8f94c6a30f640acc668e7e0a201e5ad75ce4b9150985fe1173be`. The sums file comes from the same CDN, so it proves integrity, not origin | Not enough alone (1e) |
| 1d | A signature on the CDN | `.sig`, `.asc`, `.minisig`, `.pem`, `.sigstore`, `.sigstore.json` and `.bundle` beside the binary and the sums file | All 404. The manifest's `attestation` block is a capability statement (build, commit, features), not a cryptographic signature. The docs call only the macOS package and the Windows MSI signed | No signature on the Linux CDN release |
| 1e | A second channel | `registry.npmjs.org/@atlassian/twg-cli-linux-x64` | Published, 1.5.0 current. Its `dist` carries two signatures, both made with the npm registry's key, over name, version and integrity, and no provenance attestation. The tarball's sha512 integrity equals the one in Atlassian's `npm-distribution-v1.5.0.json`. Its `bin/twg` has the same SHA-256 as 1c. `package.json` has no install scripts | **A release can be cross-checked:** the test box verifies the registry signature over the tarball (as `npm audit signatures` does), extracts `bin/twg` without running npm, and compares it with the CDN's sums file. These are two channels of one publisher, so agreement catches a tampered CDN or registry copy, not a compromised publisher |
| 2a | First touch | `twg --version`, `twg --help` | No file written, no connection, no read of `/etc/machine-id` | — |
| 2b | A first real command, defaults | `twg -o json help-map --all` | Wrote `.cache/twg/help-index/*.jsonl` (about 560 KB), `.config/twg/install.json` (install method and the cached update policy) and `$TMPDIR/twg-command-telemetry/` (0700). Connected to `teamwork-graph.atlassian.com` (the manifest) and `as.atlassian.com` (analytics), the second through a detached child, `twg __twg-command-telemetry-worker`. Nothing was written outside the scratch root | **It reports usage by default, signed in or not** |
| 2c | Telemetry off | same, with `DO_NOT_TRACK=1` | No `as.atlassian.com` connection, no telemetry worker, no telemetry directory. The manifest was still fetched | The server sets `DO_NOT_TRACK=1` on every run |
| 2d | The update check | `TWG_BACKGROUND_UPDATE_CHECK=0` | Did not stop the manifest fetch (the variable governs the upgrade notifier only) | — |
| 2e | The manifest fetch | `TWG_UPDATE_MANIFEST_URL` set to a dead local address; then a second run with a cached policy | No connection at all in either run. The policy is fetched at most once a day (cache 86 400 s, 1.5 s timeout) and a failed fetch falls back to the cached one | A run can make no call but its own work |
| 2f | The update policy is a remote switch | source of the policy resolver, read from the binary's bundle | Below the manifest's `minimumVersion`, `mode: "warn"` prints a warning, and any other mode except `none` makes every command fail at once with "Upgrade required", except `login`, `help`, `version`, `consent`, `doctor`, `upgrade`, `upkeep` and `uninstall`. Nothing guarantees a `warn` period first. Today the mode is `warn` with a minimum of 1.4.4 (a TLS hardening release) | Atlassian can stop a pinned server binary on the day it changes the manifest, and `twg`'s own daily fetch can see it before the server's read does (section 5, condition 2) |
| 2g | Auto-update | `twg upgrade --help`; the docs | No automatic replacement. `twg upgrade` replaces the binary and re-copies the skills when someone runs it. `upkeep` checks for upgrades and notifies | Never run on the server, and never reachable by a session (condition 4) |
| 2h | Background helper and service | `twg upkeep enable --help`; bundle source; `twg -o json doctor` | `upkeep enable` writes a systemd **user** service and timer (`twg-upkeep.timer`) and runs `systemctl --user enable --now`. `setup` turns it on. `doctor` runs `systemctl --user is-enabled twg-upkeep.timer`. The user manager belongs to the Unix user, not to HOME, so a scratch HOME does **not** contain it. Not run here | `twg`'s upkeep is never enabled. Whether a server-side refresh timer is needed, and works, is a staging question (section 4) |
| 2i | Other reads | the trace | `/etc/machine-id` was read once by `help-map`, `help describe`, `whoami`, `doctor` and an unsigned resource command, and not at all by `--version`, `--help` or `auth refresh`. The bundle salts it (`twg-cli/anonymous-machine-id/v1`) and, per review 4917's reading, falls back to a second machine-id path and a seed file. Also read: the CA bundle, the resolver configuration, its own cgroup limits, and `getcwd`. No read of the real home, no read or write in the working directory | — |
| 3a | Pointing the credential directory | `TWG_CONFIG_DIR=<slot>` and `TWG_CACHE_DIR=<slot-cache>`, then `twg login` (start only) | Everything went into the slot; the scratch HOME stayed empty. The bundle also documents `TWG_SKILLS_DIR` (the skills root) | **The credential directory can be a server-owned slot**, by variable |
| 3b | Files and modes before a sign-in | listing of the slot | The slot directory is created 0700. `auth-profiles.json` is 0600 and holds a version, a revision, the active environment, defaults and an empty profile list. `install.json` is 0664. For after a sign-in, the docs name `auth.conf` or, opted in, `auth-storage/auth.db` encrypted with `TWG_AUTH_STORAGE_KEY` on Linux; the bundle also names per-profile `auth_<profile>.conf` files. Whether `auth.conf` is plaintext is an inference, not documented. The OS vault arm needs libsecret, which the measuring box lacks | The names, modes and contents after a sign-in are open (section 4) |
| 3c | Refresh under concurrency | bundle source | A refresh takes an exclusive-create lock, `.oauth-refresh.lock`, in the config directory, with a wait and a stale timeout. `twg auth refresh` refreshes only when due and needs no terminal (its unsigned answer is in 5d) | Parallel calls against one slot appear to be serialised by `twg` itself on a local file system; unproven signed in |
| 4a | Sign-in with no terminal | `twg login`, stdin closed | Exit 1: "twg login requires an interactive terminal …", with advice naming a pty and a token pair. It still created `auth-profiles.json` | The server must run the sign-in under a pty |
| 4b | Sign-in start under a pty | `script -qefc 'twg login'` | An OAuth device grant (RFC 8628). One request to `auth.atlassian.com`, then it prints "Visit:" with an address on `auth.atlassian.com`, path `/oauth/activate`, carrying the user code as its `user_code` query parameter, and "Code:" with an eight-character code in two groups of four. No terms consent was asked first (`twg consent --status` read "not recorded"). The bundle sends an empty scope string with the device request | The console can show the address and code it reads from the pty |
| 4c | Does it wait? | same, nothing typed for 40 s | It stops at "Open in browser? [Y/n]" and **does not poll** for approval until that prompt is answered: one request in 40 s | The server answers `n` on the pty (no browser is opened) |
| 4d | After the answer | same, `n` typed after 6 s, clean (non-agent) environment | "Skipped — copy the URL above to authenticate", then it polls about every 5 s, with a countdown from 300 s. Nobody approved, so completion was not observed | **Polling starts and approval is possible from the address and code alone.** The window measured here is 300 s with agent mode off. Review 4917 read in the bundle that the window is the smaller of the code's lifetime and 2 minutes in agent mode; that was not measured here |
| 4e | When nobody approves | same, `n` typed, then left to run out | At 0 s: "Login timed out after 5 minutes …" with the word `[login_timeout]`, code `TWG_COMMAND_FAILED`, HTTP status 400, exit **1**. The slot kept only `auth-profiles.json` | `login_timeout` means the device grant lapsed before approval ("start again"). That is not an expired credential, which is a different answer (5d) |
| 5a | A command's contract | `twg help describe "jira workitem get"`; in the fix round, `twg -o json help describe --detail full` over all 744 leaves, ten per call (the command's limit) | JSON on stdout (`describe_batch`): arguments, options, required inputs, the example and the output fields. `--detail full` adds `access`, `accessSource` and `kind`. The answer also carries an `agent_guidance` string addressed to coding agents. No connection | Confirms spec §5.1's "an exact command's help answers a JSON contract". It is advisory metadata for review, not a grant |
| 5b | The catalogue | `twg -o json help-map <name>` for 40 top-level names (the first pass); the help index that `help-map --all` writes; `help describe --detail full` over every leaf (the recount) | **744 leaves in 61 top-level names: 388 `read`, 356 `mutation`.** The first pass counted 719 (368 / 351): 38 of the 40 names answered (`memory` and `session-transcript` are not in the map), and the 25 leaves it missed sit under the 23 names it did not ask, such as `login`, `logout`, `upgrade`, `uninstall`, `submit-feedback`, `doctor`, `whoami`, `help` and `completion`. `help-map` records carry only `path`, `access` and `summary`. `kind` and `group` come from the help index and `help describe --detail full`: 33 leaves are `resource-delete`, 38 sit in the "Control-Plane Commands" group, and `env` sits alone in "Advanced Commands". There is no administration or access-management kind: `admin user invite`, `admin user suspend`, `admin group access grant` and `revoke`, `bitbucket pull-requests merge` and `bitbucket pipeline run` are plain `mutation` resources. `accessSource` over all 744: `verb` 637, `override` 37, `parent-verb` 32, `namespace` 20, `verb-prefix` 18 | The labels are partly inferred from verb names and partly declared, and they cannot see what an operation does to an organisation. **They inform review and grant nothing** (condition 4) |
| 5c | Commands the map omits | `twg session-transcript upload --help`; `twg memory …`; the bundle's strings | `session-transcript upload` is present, hidden from `help-map`, and sends a Claude Code session transcript to Atlassian (gated by an organisation setting). `help-map` refuses `memory` as an unknown namespace, but the bundle also registers other hidden commands, among them a code-review helper that reads a local JSON file, a `memory-session` hook handler and setup and upkeep internals. Which of them a public build runs was not measured | **The command policy denies by default** (condition 4). A transcript leaving the box is outside what the gateway is for (spec §10); no recipe for these commands is recorded here |
| 5d | Unsigned-in answers | `twg -o json jira workitem get ABC-1`; `twg whoami`; `twg auth refresh`; `twg -o json doctor` | Exit **77** (sysexits' "no permission") with `{"ok":false,"error":{"code":"AUTH_REQUIRED","statusCode":401,…,"remediation":{…}}}` on stdout and prose on stderr. The remediation tells the reader to run `login` again. `auth refresh` answers 77 with `AUTH_INVALID`. `doctor` exits 1 with a full JSON report. A usage error (unknown option or command) exits **1** with plain text on stderr, even under `-o json` | The console keys on `error.code`, not on the exit status: 77 was measured unsigned-in only, and a 403 or a dead refresh token is a staging question. The answer a session gets keeps the code and replaces the remediation with "the operator signs in from the console" (condition 2) |
| 5e | A second way in | the variable registry in the bundle | `TWG_TOKEN` with `TWG_USER` (an Atlassian API token, Basic auth) works for every command except login. `TWG_OAUTH_ACCESS_TOKEN` is an internal "delegated OAuth" mode for an embedding host. The docs call OAuth 2.1 the only supported sign-in | Declined (big call 3335): sign-in is the OAuth device grant only. Both variables are among those the server never passes (condition 1) |
| 5f | A native restriction | the variable registry; the help index | `TWG_COMMAND_SURFACE_RESTRICTION` selects `basic-v1` or `full-v1`; the index tiers its leaves 700 `basic`, 44 `enriched`. Per review 4917, the basic surface still includes `env`, `setup`, `upgrade`, `login` and `submit-feedback` | Defence in depth at most; not a substitute for the server's own deny-by-default policy |
| 6a | The skills | `twg skills install --yes` | No connection. The content goes under the config directory, `.config/twg/skills/{twg,twg-jira,twg-confluence,twg-setup}`: 33 files (`SKILL.md`, `LICENSE.txt`, `.twg-install.json` and `references/*.md`), about 250 KB, plus `skills-lifecycle.json` and `.remote-catalog.json` (0600). Then each skill is **symlinked** into both `.agents/skills/` and `.claude/skills/`. No `settings.json` was written and no hook was installed | The package carries a copy of the kept directories, not the links (condition 6) |
| 6b | What the skills call | grep over the 33 files | `twg` heads 104 of the commands written in backticks. Also `jq` (piping and file projections), one `node` recipe in `twg/references/USER-IDENTIFIERS.md`, and `twg-setup/SKILL.md`, which tells an agent to run `curl … /cli/install \| bash` (and the PowerShell installer) when `twg` is missing. The only other address is a library's GitHub page | `twg-setup` is left out of the package. `jq` and `node` run in the session on output it already has |
| 6c | Files in and out | the skills' `OUTPUT.md`; option and argument names over all 744 leaves | In agent mode (`TWG_AGENT_DEFAULTS=1`, which the skills ask for) large reads are **written to a file** and stdout carries a YAML summary naming its path, unless `--output-summary none`. Path-taking options include `--variables-file` (33 leaves), `--input-file` (28), `--body-file` (9), `--description-file`, `--answers-file`, `--attributes-file`, `--text-file`, `--edits-file`, `--file`, `--file-map`, `--transcript`, `--path`, `--output-path`, `--out`, `--sqlite-file` and `--filename`, and the hidden global `--output-file`. `artifacts file create` and `update` and `loom video upload` take a local path as a positional argument | Any of these would name a path on the server. File-bearing calls are refused by default (condition 5) |
| 6d | Skills after a sign-in | `twg skills --help` | `skills refresh` adds "authenticated saved-profile skills" from a remote catalog | Open (section 4) |

## 3. The measure-first list in spec §5.1, answered

| Spec §5.1 asked | Answer |
|---|---|
| Sign-in completes with no browser on the box, from the address and code alone | **It starts, with a pty**: a device grant whose address and code can be approved on another device, polled within 300 s once one prompt is answered `n` (4a to 4d). Completion was not observed; it is a staging question (section 4) |
| The credential directory can be pointed at a server-owned slot | **Yes**: `TWG_CONFIG_DIR` (3a); `TWG_CACHE_DIR` for the cache |
| The token refreshes in a process with no terminal | Not measurable without a sign-in. `auth refresh` runs with no terminal and, per the bundle, refreshes only when due, behind a file lock (3c, 5d) |
| What output and exit codes the commands give | JSON on stdout under `-o json`, prose on stderr. Measured: 0; 1 for a usage error, a sign-in with no terminal and a device grant that lapsed before approval; 77 with `AUTH_REQUIRED` or `AUTH_INVALID` unsigned-in. Signed-in errors are open (5d) |
| Whether the skills call anything but `twg` | **Yes**: `jq`, `node`, and the installer in `twg-setup` (6b) |
| Whether `twg` reports usage or updates itself | It **reports usage by default**; `DO_NOT_TRACK=1` stops it (2b, 2c). It does not replace itself, but a remote policy can stop it (2f, 2g) |
| Whether a release carries a checksum or signature | A same-origin checksum on the CDN, no signature there; the npm registry copy carries the registry's signature and the same binary (1c to 1e) |

## 4. What is left open

Call 3337 stands: no authenticated testing on the fleet box, under any user's mode bits. What needs a sign-in is answered
by **wave 23's server-side staging acceptance**, under these terms:

- on the server side, isolated from the fleet box and from every production slot;
- with a test-only identity that cannot open any real site, on a scratch site;
- with sign-out, token revocation and removal of the slot afterwards, recorded as done.

The API-token fallback is declined (big call 3335), so the staging run covers the device grant only.

**Staging questions (wave 23).** Each needs the sign-in above.

1. **Scope and sites.** Which OAuth scopes the grant carries (the device request sends an empty scope string) and which
   sites it yields. How an identity with more than one site is handled, and whether `setup default-site` or a site option
   is then needed.
2. **The credential files.** Which files `login` writes in the slot (`auth.conf`, `auth_<profile>.conf` or
   `auth-storage/auth.db`), their modes, and whether any holds more than the tokens, the site and the account. Key names
   only, never values.
3. **Refresh and revocation.** After the access token expires, whether `twg auth refresh` with no terminal rotates the
   refresh token, whether a command with no terminal refreshes on its own, and whether a copied slot then fails. Whether a
   server timer is needed at all. What a command answers after revocation and with a dead refresh token (code and exit
   status), and what `logout` does: revoke at Atlassian, delete local files, or both.
4. **Real output.** One read of each kind under `-o json --output-summary none` with agent mode off: whether a large result
   comes back on stdout, its size and shape, and the codes and exit statuses of a permission refusal (403) and a missing
   object.
5. **Signed-in egress and files.** A traced signed-in run with `DO_NOT_TRACK=1`: whether telemetry stays off, every host a
   command contacts (for spec §10's egress list), and every file written outside the slot.
6. **Consent.** Whether a signed-in command needs a recorded terms consent first, given that the server never runs
   `consent`.
7. **The authenticated skills.** What `skills refresh` adds after a sign-in, and whether any new skill calls anything but
   `twg`.
8. **Organisation permissions.** With the organisation's `twg` permissions limited to read, whether a write command refuses
   before or at Atlassian, and with what code. **Needs extra operator permission:** an organisation-admin change between two
   runs on a scratch site the operator creates. Not made here.

**Questions that need no sign-in.** Neither is answered here, and neither changes the policy.

- **The transcript-upload setting.** Whether the organisation setting that gates `session-transcript upload` is on. It is an
  admin-page read. **Needs the operator's organisation-admin access.** The policy refuses the command either way.
- **The agent-mode sign-in window.** Whether the window is 2 minutes in agent mode (4d) can be confirmed from the bundle or
  the documentation. Condition 3 runs sign-in with agent mode off, so it does not block.

## 5. Recommendation

**Spec §5.1's shape holds.** `twg` can run on the server, with its credential in a slot of the server's own, a sign-in
started from the console by a device code, and its release cross-checked over two channels before capture. None of the
findings needs `twg` on the fleet box or in a home. This note states the requirements; the wave 23 plan owns the exact
pinned command and argument manifest, the per-role grants and their tests (call 3340). Six conditions:

1. **A cleared, server-owned environment.** Every run starts from an empty environment (`env -i`) and gets only what the
   server sets: `DO_NOT_TRACK=1`, `TWG_CONFIG_DIR` and `TWG_CACHE_DIR` on the server's slot, a `TMPDIR` of its own, a HOME
   that is not a real home, and a fixed `PATH` and locale. Nothing a caller sends reaches it. The bundle reads, among others,
   `TWG_CUSTOM_HEADERS`, `TWG_SECRET_STORE`, `TWG_DEBUG`, `TWG_TOKEN`, `TWG_USER`, `TWG_OAUTH_ACCESS_TOKEN` and the
   agent-mode variables. None of them is passed unless the wave 23 plan names it with a reason. The server never runs
   `setup`, `upkeep`, `upgrade`, `uninstall`, `skills`, `consent` or `submit-feedback`.
2. **The update policy is read, and every refusal keeps its meaning.** The server reads the manifest's `updatePolicy` on its
   own schedule. Any mode other than `warn` or `none` refuses at once, so a `minimumVersion` above the pinned release raises
   "capture a newer `twg`" as soon as the server sees it. An "Upgrade required" answer reaches the console as "needs a newer
   release", never as "sign in again". Pointing `TWG_UPDATE_MANIFEST_URL` away would hide a security notice, so it is not
   proposed. The console keys on `error.code` (`AUTH_REQUIRED`, `AUTH_INVALID`, a lapsed device grant, an upgrade refusal,
   a usage error), not on the exit status alone. The outbound masker keeps those codes and statuses intact. A session never
   receives login instructions: the remediation that names `login` is replaced by "the operator signs in from the console".
3. **Sign-in through a pty, started by the console.** The console's Sign in starts `twg login` under a pseudo-terminal on
   the server, with agent mode off. It reads the address and code from it, answers the browser prompt with `n`, and shows
   the countdown `twg` prints. `login_timeout` reads "start again". Completion, refresh and revocation are carried as
   staging questions (section 4), not as proven.
4. **Deny by default.** Help output and its labels (`access`, `kind`, `group`, `accessSource`) inform the operator's review
   and grant nothing. Only deliberately selected, named resource operations are allowed. The server parses a call against
   the pinned contract and builds the argv it runs from typed, validated inputs. It refuses everything else: aliases and
   synonyms it did not select, options it did not list (hidden ones included), extra separators, and unknown leaves. A
   gateway session never gets a credential, process, transcript, environment, auth, update or other control function.
   That excludes the whole control-plane group, `env` (it can run another program with the credential, and print the
   credential), `admin auth`, `completion`, `cache`, `submit-feedback`, `session-transcript` and every hidden command. The
   initial allow-list holds no organisation administration, access management, merge, pipeline or delete. Any later
   widening is explicit and approved by the operator.
5. **Files refused by default.** A call that takes a local path, as an option or a positional argument, or that would write
   one (agent mode's payload files included), is refused. If the build needs files, every option and positional of an
   allowed leaf is classified, implicit outputs included. Bounded file bytes then travel with the call into a scratch file
   the server creates for that run. A caller's path never reaches the server, and a server path is never returned as a
   result. A skill that needs an unsupported operation is adapted or left out.
6. **Capture on the test box, two delivery paths.** The skills are captured from a scratch install of the pinned release on
   the test box, under condition 1's environment. `ccrc-twg` carries `twg`, `twg-jira` and `twg-confluence`, adapted where
   condition 4 or 5 removes what they call. It leaves out `twg-setup`, which tells an agent to run the installer, and it
   lists `jq` and `node` as what the skills expect beside `twg`. The package reaches the fleet through K14. The binary needs
   its own delivery path to the server, verified as in 1e. It never rides `ccrc-twg` or any fleet kit.

**For the spec's text** (the coordinator's to fold). Spec §5.1 says three things that need changing:

- the credentials live under `~/.config/twg/` (measured: the directory follows `TWG_CONFIG_DIR`);
- the installer writes the skills into `~/.agents/skills` and `~/.claude/skills` (measured: they are symlinks into the
  config directory, and the installer also edits a shell profile and enables a systemd user timer);
- help answers JSON (measured: it does, but the labels are advisory).

Its text should also carry:

- that `twg` reports usage unless told not to, and that a remote policy can stop it;
- that sign-in needs a pty;
- that the forwarding shim carries argv and stdin only, against the server's allow-list, with files refused by default;
- that "keeps the token fresh on its own timer" is a staging question, not a measured fact.

## Where things stand

**Agreed**
- Call 3337: no sign-in on the fleet box; the signed-in questions go to wave 23's server-side staging acceptance.
- Call 3335: no API-token fallback.
- Call 3340: the wave 23 plan owns the command and argument manifest, the grants and their tests.

**Waiting on you**
- The two organisation-admin reads and changes in section 4 (the transcript-upload setting, and question 8's permission
  change), when wave 23 needs them.

**Later**
- Wave 23 plans the arm with the six conditions in section 5 and runs the staging acceptance in section 4.
