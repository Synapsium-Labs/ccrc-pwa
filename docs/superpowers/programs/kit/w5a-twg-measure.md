# Kit wave 22 (5a.0): measuring Atlassian's `twg` CLI for the gateway's CLI arm

**Task note** · 2026-12-04 · Run 4913 · Spec: `docs/superpowers/specs/2026-11-27-kit-design.md` as amended on the
`ledger/kit-7` branch (#4246): §5, §5.1, §9, §10, K14, K17 · Earlier notes: `docs/superpowers/programs/kit/w5-oauth.md`,
`docs/superpowers/programs/kit/w5-oauth-pr-b.md`

## In short

This wave measured whether §5.1's shape can work: `twg` on the server behind the gateway, and a session's kit carrying
Atlassian's skills plus a `twg` command that forwards to the gateway. It built nothing that ships. Every run of `twg` used a
fresh scratch HOME under the session's temp root, with every XDG directory and `TMPDIR` pointed inside it, and ran under
`strace`. No real home, no service and no Atlassian site was touched, and no sign-in was completed.

**The shape holds, with six conditions** (§5). Release 1.5.0 can be checked against two independent origins. The credential
directory can be pointed at a slot. Sign-in completes from the address and code alone, on any device. Each command's help
states its access class, so the command policy can be derived. Six findings change what the server must do around the
binary:

1. `twg` reports usage to Atlassian by default, even unsigned-in. `DO_NOT_TRACK=1` stops it.
2. A remote update policy can stop a pinned binary from running commands.
3. Sign-in needs a pseudo-terminal, and it does not poll for approval until a prompt is answered.
4. Agent mode writes payload files, and the skills pass file paths. Under §5.1 those paths would be on the server.
5. A hidden `session-transcript upload` command exists, so the command policy must be an allow-list.
6. The skills also call `jq` and `node`, and one skill tells an agent to run the `curl | bash` installer.

What still needs a sign-in is listed in §4.

## 1. How it was measured

- **The release.** `twg` 1.5.0 for Linux x64, the installer's pinned default on 2026-12-04, published 2026-12-02. It is a
  126 MB Bun-compiled ELF binary.
- **The rig.** A wrapper ran the binary as `env -i` with only these variables: `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`,
  `XDG_CACHE_HOME`, `XDG_STATE_HOME` and `TMPDIR` (all inside one scratch directory per phase), plus `PATH`, `LANG` and
  `SHELL`. It ran under `strace -f` over file, network and process calls. After each run it listed every file under the
  scratch root and every write, spawn or connection outside it. TLS server names were read from the handshakes in the trace.
  A sign-in ran under `script(1)` for a pty, with stdin held open and nothing typed (one run typed `n`, see 4d).
- **Afterwards.** The real home had no `.config/twg`, no `.agents`, no `.claude/skills/twg*` and no `twg*` systemd user unit.
  The work tree was clean.
- **Secrets.** No address, user code or token appears in this note. The rig printed sign-in output through a filter that
  replaced each address and code with its shape.

## 2. The measurements

| # | What | Command (in the scratch HOME) | Answer | For §5.1 |
|---|---|---|---|---|
| 1a | The install script | fetched `…/cli/install` to scratch and read it; never run | 817 lines of bash. It pins `DEFAULT_VERSION="1.5.0"` and downloads `…/cli/twg-linux-x64-v<version>` plus `…/cli/SHA256SUMS-v<version>`, and refuses on a mismatch. It appends a `PATH` line to `~/.bashrc`, `~/.bash_profile` or `~/.zshrc` when the install directory is not on `PATH`. It runs `twg setup finalize --detect-agents`, which installs the skills, signs in and enables upkeep. It posts install events to `as.atlassian.com` unless `DO_NOT_TRACK=1`, with a SHA-256 of `/etc/machine-id` as an anonymous machine id | Confirms §5.1: no box runs this script. It edits a shell profile, which R7 forbids in a home |
| 1b | The binary and a pin | `curl` of the versioned address | Every release has its own address (`twg-<os>-<arch>-v<version>`), so a pin is a URL. 1.5.0, 1.0.0 and 0.9.1 answered; 1.4.0 did not (not every number is published). `…/cli/manifest.json` names the current stable release, its assets, the checksum address and an `updatePolicy` | K14's capture can pin one version by its address |
| 1c | A checksum | `sha256sum` against `SHA256SUMS-v1.5.0` | Matched: `e3e2c8df73cc8f94c6a30f640acc668e7e0a201e5ad75ce4b9150985fe1173be`. The sums file comes from the same CDN, so it proves integrity, not origin | Not enough alone (1e) |
| 1d | A signature on the CDN | `.sig`, `.asc`, `.minisig`, `.pem`, `.sigstore`, `.sigstore.json` and `.bundle` beside the binary and the sums file | All 404. The manifest's `attestation` block is a capability statement (build, commit, features), not a cryptographic signature. The docs call only the macOS package and the Windows MSI signed | No signature on the Linux CDN release |
| 1e | A second origin | `registry.npmjs.org/@atlassian/twg-cli-linux-x64` | Published, 1.5.0 current. Its `dist` carries two npm registry signatures and no provenance attestation. The tarball's sha512 integrity equals the one in Atlassian's `npm-distribution-v1.5.0.json`. Its `bin/twg` has the same SHA-256 as 1c. `package.json` has no install scripts | **A release can be checked:** the test box verifies the npm registry signature over the tarball (as `npm audit signatures` does), extracts `bin/twg` without running npm, and compares it with the CDN's sums file. Two independent origins agree on one digest |
| 2a | First touch | `twg --version`, `twg --help` | No file written, no connection | — |
| 2b | A first real command, defaults | `twg -o json help-map --all` | Wrote `.cache/twg/help-index/*.jsonl` (about 560 KB), `.config/twg/install.json` (install method and the cached update policy) and `$TMPDIR/twg-command-telemetry/` (0700). Connected to `teamwork-graph.atlassian.com` (the manifest) and `as.atlassian.com` (analytics), the second through a detached child, `twg __twg-command-telemetry-worker`. Nothing was written outside the scratch root | **It reports usage by default, signed in or not** |
| 2c | Telemetry off | same, with `DO_NOT_TRACK=1` | No `as.atlassian.com` connection, no telemetry worker, no telemetry directory. The manifest was still fetched | The server sets `DO_NOT_TRACK=1` on every run |
| 2d | The update check | `TWG_BACKGROUND_UPDATE_CHECK=0` | Did not stop the manifest fetch (the variable governs the upgrade notifier only) | — |
| 2e | The manifest fetch | `TWG_UPDATE_MANIFEST_URL` set to a dead local address; then a second run with a cached policy | No connection at all in either run. The policy is fetched at most once a day (cache 86 400 s, 1.5 s timeout) and a failed fetch falls back to the cached one | A run can make no call but its own work |
| 2f | The update policy is a remote switch | source of the policy resolver, read from the binary's bundle | Below the manifest's `minimumVersion`, `mode: "warn"` prints a warning, and any other mode except `none` throws "Upgrade required" for every command except `login`, `help`, `version`, `consent`, `doctor`, `upgrade`, `upkeep` and `uninstall`. Today the mode is `warn` with a minimum of 1.4.4 (a TLS hardening release) | Atlassian can stop a pinned server binary. The server reads the policy word and raises "capture a newer release" rather than suppressing it (§5, condition 2) |
| 2g | Auto-update | `twg upgrade --help`; the docs | No automatic replacement. `twg upgrade` replaces the binary and re-copies the skills when someone runs it. `upkeep` checks for upgrades and notifies | `upgrade`, `upkeep`, `setup` and `uninstall` are never run on the server; the command policy refuses them |
| 2h | Background helper and service | `twg upkeep enable --help`; bundle source; `twg -o json doctor` | `upkeep enable` writes a systemd **user** service and timer (`twg-upkeep.timer`) and runs `systemctl --user enable --now`. `setup` turns it on. `doctor` runs `systemctl --user is-enabled twg-upkeep.timer`. The user manager belongs to the Unix user, not to HOME, so a scratch HOME does **not** contain it. Not run here | The server's own timer refreshes the token (3c), and `twg`'s upkeep is never enabled |
| 2i | Other reads | the trace | Read `/etc/machine-id` on every run (the anonymous id), the CA bundle, the resolver configuration, its own cgroup limits, and `getcwd`. No read of the real home, no read or write in the working directory | — |
| 3a | Pointing the credential directory | `TWG_CONFIG_DIR=<slot>` and `TWG_CACHE_DIR=<slot-cache>`, then `twg login` | Everything went into the slot; the scratch HOME stayed empty. The bundle also documents `TWG_SKILLS_DIR` (the skills root) | **The credential directory can be a server-owned slot**, by variable |
| 3b | Files and modes before a sign-in | listing of the slot | The slot directory is created 0700. `auth-profiles.json` is 0600 and holds a version, a revision, the active environment, defaults and an empty profile list. `install.json` is 0664. After a sign-in the docs name `auth.conf` (plaintext) or, opted in, `auth-storage/auth.db` encrypted with `TWG_AUTH_STORAGE_KEY` on Linux | The names and modes after a sign-in are open (§4) |
| 3c | Refresh under concurrency | bundle source | A refresh takes an exclusive-create lock, `.oauth-refresh.lock`, in the config directory, with a wait and a stale timeout. `twg auth refresh` refreshes only when due and needs no terminal (its unsigned answer is below) | Parallel calls against one slot are serialised by `twg` itself, on a local file system |
| 4a | Sign-in with no terminal | `twg login`, stdin closed | Exit 1: "twg login requires an interactive terminal …", with advice to use a pty or set `TWG_TOKEN` and `TWG_USER`. It still created `auth-profiles.json` | The server must run the sign-in under a pty |
| 4b | Sign-in under a pty | `script -qefc 'twg login'` | An OAuth device grant (RFC 8628). One request to `auth.atlassian.com`, then it prints "Visit:" with an address on `auth.atlassian.com`, path `/oauth/activate`, carrying the user code as its `user_code` query parameter, and "Code:" with an eight-character code in two groups of four. No terms consent was asked first (`twg consent --status` read "not recorded") | The console can show the address and code it reads from the pty |
| 4c | Does it wait? | same, nothing typed for 40 s | It stops at "Open in browser? [Y/n]" and **does not poll** for approval until that prompt is answered: one request in 40 s | The server answers `n` on the pty (non-destructive: no browser is opened) |
| 4d | After the answer | same, `n` typed after 6 s | "Skipped — copy the URL above to authenticate", then it polls about every 5 s, with a countdown from 300 s | **The flow can finish from the address and code alone**, on any device, within 5 minutes |
| 4e | When nobody approves | same, `n` typed, then left to run out | At 0 s: "Login timed out after 5 minutes …" with the word `[login_timeout]`, code `TWG_COMMAND_FAILED`, HTTP status 400, exit **1**. The slot kept only `auth-profiles.json` | The console reads `login_timeout` as "expired, start again" |
| 5a | A command's contract | `twg help describe "jira workitem get"` | JSON on stdout (`describe_batch`): arguments, options, required inputs, the example and the output fields. `--detail full` adds `access`, `accessSource` and `kind`. No connection | Confirms §5.1's "an exact command's help answers a JSON contract" |
| 5b | Read versus write | `twg -o json help-map <namespace>` for each of 38 namespaces | 719 leaves: 368 `read`, 351 `mutation`. Each record has a `kind` (`resource-create`, `resource-delete`, …), so deleting is told apart from writing; that matches Atlassian's three permission classes. `accessSource` is `verb`: the class is inferred from the verb's name, not declared | The policy can be derived in L1 from the map. It is also a heuristic, so a mutation that reads like a verb of reading is possible; the policy refuses an unknown class |
| 5c | Commands the map omits | `twg session-transcript upload --help`; `twg memory …`; `twg hook` | `session-transcript upload` is present and hidden from `help-map`. It reads a Claude Code `SessionEnd` payload from stdin or `--input-file` and uploads the transcript that payload names to Atlassian (gated by an organisation setting). `memory` and the internal `hook` handler are not compiled into this public build | **The command policy is an allow-list** of mapped leaves. A transcript upload is §9's anti-goal |
| 5d | Unsigned-in answers | `twg -o json jira workitem get ABC-1`; `twg whoami`; `twg auth refresh`; `twg -o json doctor` | Exit **77** (sysexits' "no permission") with `{"ok":false,"error":{"code":"AUTH_REQUIRED","statusCode":401,…,"remediation":{…}}}` on stdout and prose on stderr. `auth refresh` answers 77 with `AUTH_INVALID`. `doctor` exits 1 with a full JSON report. A usage error (unknown option or command) exits **1** with plain text on stderr, even under `-o json` | The forwarding command returns the exit code and both streams unchanged; the console reads 77 as "sign in again" |
| 5e | A second way in | the variable registry in the bundle | `TWG_TOKEN` with `TWG_USER` (an Atlassian API token, Basic auth) works for every command except login. `TWG_OAUTH_ACCESS_TOKEN` is an internal "delegated OAuth" mode for an embedding host. The docs call OAuth 2.1 the only supported sign-in | Recorded only; §5.1 keeps OAuth (§4, question 6) |
| 6a | The skills | `twg skills install --yes` | No connection. The content goes under the config directory, `.config/twg/skills/{twg,twg-jira,twg-confluence,twg-setup}`: 33 files (`SKILL.md`, `LICENSE.txt`, `.twg-install.json` and `references/*.md`), about 250 KB, plus `skills-lifecycle.json` and `.remote-catalog.json` (0600). Then each skill is **symlinked** into both `.agents/skills/` and `.claude/skills/`. No `settings.json` was written and no hook was installed | The package carries a copy of the four directories, not the links |
| 6b | What the skills call | grep over the 33 files | `twg` heads 104 of the commands written in backticks. Also `jq` (piping and file projections), one `node` recipe in `twg/references/USER-IDENTIFIERS.md`, and `twg-setup/SKILL.md`, which tells an agent to run `curl … /cli/install \| bash` (and the PowerShell installer) when `twg` is missing. The only other address is a library's GitHub page | `twg-setup` is left out of the package. `jq` and `node` run in the session on output it already has |
| 6c | Files in and out | the skills' `OUTPUT.md` and the flags they use | In agent mode (`TWG_AGENT_DEFAULTS=1`, which the skills ask for) large reads are **written to a file** and stdout carries a YAML summary naming its path, unless `--output-summary none`. The skills also use `--output-file`, `--edits-file`, `--out` and `--filename`, and download and upload attachments | Under §5.1 those paths would be on the server. The forwarding command has to handle files (§5, condition 4) |
| 6d | Skills after a sign-in | `twg skills --help` | `skills refresh` adds "authenticated saved-profile skills" from a remote catalog | Open (§4) |

## 3. The measure-first list in §5.1, answered

| §5.1 asked | Answer |
|---|---|
| Sign-in completes with no browser on the box, from the address and code alone | **Yes, with a pty**: a device grant, approved on any device within 300 s. The server must drive a pty and answer one prompt (4a to 4d). Completion itself is unmeasured (§4) |
| The credential directory can be pointed at a server-owned slot | **Yes**: `TWG_CONFIG_DIR` (3a); `TWG_CACHE_DIR` for the cache |
| The token refreshes in a process with no terminal | Not measurable without a sign-in. `auth refresh` runs with no terminal and refreshes only when due, behind a file lock (3c, 5d) |
| What output and exit codes the commands give | JSON on stdout under `-o json`, prose on stderr; 0, 1 (usage, no terminal, an expired sign-in) and 77 (authentication) measured; signed-in errors open (5d) |
| Whether the skills call anything but `twg` | **Yes**: `jq`, `node`, and the installer in `twg-setup` (6b) |
| Whether `twg` reports usage or updates itself | It **reports usage by default**; `DO_NOT_TRACK=1` stops it (2b, 2c). It does not replace itself, but a remote policy can stop it (2f, 2g) |
| Whether a release carries a checksum or signature | A same-origin checksum on the CDN, no signature there; the npm registry copy is signed and identical (1c to 1e) |

## 4. Open questions that need a sign-in

These need the operator to approve one device sign-in on a scratch Atlassian site, with the slot under a scratch root.

1. **The credential files.** Which files `login` writes in the slot (`auth.conf` or `auth-storage/auth.db`), their modes, and
   whether either holds anything but the tokens, the site and the account.
2. **Refresh in practice.** After 8 hours, `twg auth refresh` with no terminal: does it rotate the refresh token, and does a
   second slot copy then fail? Does a command run with no terminal refresh on its own?
3. **Real output.** One reading command of each kind under `-o json --output-summary none`: size, shape, the error codes of a
   permission refusal (403) and of a missing object, and their exit codes.
4. **Organisation permissions.** With the organisation's TWG permissions limited to read, does a write command refuse
   before or at Atlassian, and with what code?
5. **The authenticated skills.** What `skills refresh` adds after a sign-in, and whether any new skill calls anything but
   `twg`.
6. **The API-token path.** Whether the operator wants `TWG_TOKEN` (a scoped API token, no refresh, no device flow) as a
   fallback. This is the operator's to decide; §5.1 as written keeps OAuth.
7. **Session-transcript upload.** Whether the organisation setting that gates it is on for the operator's site. The policy
   refuses the command either way.

## 5. Recommendation

**§5.1's shape holds.** `twg` can run on the server, with its credential in a slot of the server's own, signed in from the
console by a device code, and checked before release by two origins. None of the findings needs `twg` on the fleet box or in
a home. Six conditions belong in the arm's plan (wave 5a.1):

1. **Quiet by environment.** Every run gets `DO_NOT_TRACK=1`, `TWG_CONFIG_DIR` and `TWG_CACHE_DIR` set to the server's slot,
   a `TMPDIR` of its own, and a HOME that is not a real home. The server never runs `setup`, `upkeep`, `upgrade`, `skills`,
   `uninstall`, `consent` or `submit-feedback`.
2. **The update policy is read, not suppressed.** The server reads the manifest's `updatePolicy` on its own schedule. A
   `minimumVersion` above the pinned release raises "capture a newer `twg`" before it starts refusing. Pointing
   `TWG_UPDATE_MANIFEST_URL` away would hide a security notice, so it is not proposed.
3. **Sign-in through a pty.** The console's Sign in starts `twg login` under a pseudo-terminal on the server, reads the
   address and code from it, answers the browser prompt with `n`, and shows a 5-minute countdown. Exit 77 at any later call
   reads "sign in again".
4. **The forwarding command handles files.** It sets `--output-summary none` (or the equivalent) so results come back on
   stdout. It reads any input file the session names (`--edits-file`, an attachment to upload) and sends its bytes with the
   call, and writes any output file (`--output-file`, a download) on the session's side. The server never opens a path a
   session typed.
5. **An allow-list policy.** The policy is built from `help-map` and `help describe --detail full` of the pinned release, at
   capture: a leaf that is mapped, `read` and not `kind: resource-delete` for reviewers and hand runs; `mutation` where a
   layer allows it; `resource-delete` only where the operator allowed it. Anything unmapped (such as `session-transcript
   upload`), any control-plane command and any `?` class is refused. Because the class is inferred from verb names, the
   capture shows the operator the list of mutations, deletions and unknowns of a new release.
6. **The skills package.** `ccrc-twg` carries `twg`, `twg-jira` and `twg-confluence`, copied from a scratch install of the
   pinned release, and leaves out `twg-setup`, which tells an agent to run the installer. The package lists `jq` and `node`
   as what the skills expect beside `twg`.

**For the spec's text** (the coordinator's to fold): §5.1's bullets say the credentials live under `~/.config/twg/`, that the
installer writes the skills into `~/.agents/skills` and `~/.claude/skills`, and that help answers JSON. Measured: the
directory follows `TWG_CONFIG_DIR`; the installer also edits a shell profile and enables a systemd user timer; the skills are
symlinks into the config directory; `twg` reports usage unless told not to; and a remote policy can stop it.

## Where things stand

**Agreed**
- The brief's six measurements are done and recorded above, apart from what needs a sign-in.

**Waiting on you**
- One device sign-in on a scratch Atlassian site, to answer §4 (the coordinator raises the item).
- Question 6 in §4: whether an API token is wanted as a fallback.

**Later**
- Wave 5a.1 plans the arm with the six conditions in §5.
