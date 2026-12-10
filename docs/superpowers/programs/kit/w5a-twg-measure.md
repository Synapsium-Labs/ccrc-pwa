# Kit wave 22 (5a.0): measuring Atlassian's `twg` CLI for the gateway's CLI arm

**Task note** · 2026-12-04 · Run 4913 · Spec: `docs/superpowers/specs/2026-11-27-kit-design.md` as amended on the
`ledger/kit-7` branch (#4246): spec §5, §5.1, §9, §10, K14, K17 · Earlier notes: `docs/superpowers/programs/kit/w5-oauth.md`,
`docs/superpowers/programs/kit/w5-oauth-pr-b.md`

In this note, "spec §N" is a section of the Kit spec, and "section N" is a section of this note.

## In short

This wave measured whether spec §5.1's shape can work: `twg` on the server behind the gateway, and a session's kit carrying
Atlassian's skills plus a `twg` command that forwards to the gateway. It built nothing that ships, touched no real home, no
service and no Atlassian site, and completed no sign-in. **The shape holds, under six conditions** (section 5):

1. A cleared, server-owned environment with telemetry off; the declined token variables are never passed.
2. The remote update policy is read, refusals are classified by measured evidence, and both output streams are masked.
3. Sign-in runs under a pty started by the console, with agent mode off; its completion was not observed.
4. The command policy denies by default: named operations only, argv built by the server, no control function.
5. File-bearing calls are refused by default.
6. The skills are captured on the test box; the binary reaches the server by its own path, never in a fleet kit.

What needs a sign-in is left to wave 23's server-side staging acceptance (section 4; call 3337).

## 1. How it was measured

- **The release.** `twg` 1.5.0 for Linux x64, the installer's pinned default on 2026-12-04: a 126 MB Bun-compiled ELF.
- **The rig.** Each phase ran the binary under `env -i` with only `HOME`, the four XDG directories and `TMPDIR` (all inside
  one scratch directory), `PATH`, `LANG`, `SHELL` and the variable under test. Most runs ran under `strace -f`; afterwards
  the rig listed every file under the scratch root and every write, spawn or connection outside it, and read TLS server
  names from the handshakes. The sign-in start ran under `script(1)` for a pty. The fix-round recount (5a, 5b) ran help
  commands only, with `DO_NOT_TRACK=1` and the manifest address pointed at a dead local port.
- **Afterwards.** The real home had no `.config/twg`, `.agents`, `.claude/skills/twg*` or `twg*` systemd user unit, and the
  work tree was clean. No address, user code or token appears here: sign-in output went through a filter that kept shapes.

## 2. The measurements

| # | What | Command (in the scratch HOME) | Answer | For spec §5.1 |
|---|---|---|---|---|
| 1a | The install script | fetched `…/cli/install` to scratch and read it; never run | 817 lines of bash. It pins `DEFAULT_VERSION="1.5.0"`, downloads `…/cli/twg-linux-x64-v<version>` and `…/cli/SHA256SUMS-v<version>`, and refuses on a mismatch. When the install directory is not on `PATH` it appends a `PATH` line to `~/.bashrc`, `~/.bash_profile` or `~/.zshrc` (the docs say only that it prints one). It runs `twg setup finalize --detect-agents` (skills, sign-in, upkeep) and posts install events to `as.atlassian.com`, with an anonymous machine id, unless `DO_NOT_TRACK=1` | Confirms spec §5.1: no box runs it. It edits a shell profile, which R7 forbids in a home |
| 1b | The binary and a pin | `curl` of the versioned address | Every release has its own address (`twg-<os>-<arch>-v<version>`), so a pin is a URL. 1.5.0, 1.0.0 and 0.9.1 answered; 1.4.0 did not. `…/cli/manifest.json` names the current release, its assets, the checksum address and an `updatePolicy` | K14's capture can pin one version by its address |
| 1c | A checksum | `sha256sum` against `SHA256SUMS-v1.5.0` | Matched: `e3e2c8df73cc8f94c6a30f640acc668e7e0a201e5ad75ce4b9150985fe1173be`. The sums file comes from the same CDN, so it proves integrity, not origin | Not enough alone (1e) |
| 1d | A signature on the CDN | `.sig`, `.asc`, `.minisig`, `.pem`, `.sigstore`, `.sigstore.json`, `.bundle` beside the binary and the sums file | All 404. The manifest's `attestation` block is a capability statement, not a signature. The docs call only the macOS package and the Windows MSI signed | No signature on the Linux CDN release |
| 1e | A second channel | `registry.npmjs.org/@atlassian/twg-cli-linux-x64` | 1.5.0 current. Its `dist` carries two signatures made with the npm registry's key over name, version and integrity, and no provenance attestation. The tarball's sha512 equals the one in Atlassian's `npm-distribution-v1.5.0.json`; its `bin/twg` has 1c's SHA-256; no install scripts | **A release can be cross-checked:** the test box verifies the registry signature (as `npm audit signatures` does), extracts `bin/twg` without running npm and compares it with the CDN's sums. Two channels of one publisher: this catches a tampered copy, not a compromised publisher |
| 2a | First touch | `twg --version`, `twg --help` | No file written, no connection, no read of `/etc/machine-id` | — |
| 2b | A first real command, defaults | `twg -o json help-map --all` | Wrote `.cache/twg/help-index/*.jsonl` (about 560 KB), `.config/twg/install.json` (install method, cached update policy) and `$TMPDIR/twg-command-telemetry/` (0700). Connected to `teamwork-graph.atlassian.com` (the manifest) and `as.atlassian.com` (analytics, through a detached `twg __twg-command-telemetry-worker` child). Nothing written outside the scratch root | **It reports usage by default, signed in or not** |
| 2c | Telemetry off | same, with `DO_NOT_TRACK=1` | No `as.atlassian.com` connection, no worker, no telemetry directory. The manifest was still fetched | The server sets `DO_NOT_TRACK=1` on every run |
| 2d | The update check | `TWG_BACKGROUND_UPDATE_CHECK=0` | Did not stop the manifest fetch (it governs the upgrade notifier only) | — |
| 2e | The manifest fetch | `TWG_UPDATE_MANIFEST_URL` at a dead local address; then a run with a cached policy | No connection in either run. The policy is fetched at most once a day (cache 86 400 s, 1.5 s timeout); a failed fetch falls back to the cached one | A run can make no call but its own work |
| 2f | The update policy is a remote switch | the policy resolver, read from the binary's bundle | Below the manifest's `minimumVersion`, `mode: "warn"` warns, and any mode but `none` makes every command fail at once with "Upgrade required", except `login`, `help`, `version`, `consent`, `doctor`, `upgrade`, `upkeep` and `uninstall`. Nothing guarantees a `warn` period first. Today: `warn`, minimum 1.4.4 | Atlassian can stop a pinned server binary the day it changes the manifest, and `twg`'s own daily fetch can see it before the server does (condition 2) |
| 2g | Auto-update | `twg upgrade --help`; the docs | No automatic replacement. `twg upgrade` replaces the binary and re-copies the skills when someone runs it; `upkeep` checks and notifies | Never run on the server, never reachable by a session (condition 4) |
| 2h | Background helper | `twg upkeep enable --help`; bundle source; `twg -o json doctor` | `upkeep enable` writes a systemd **user** service and timer (`twg-upkeep.timer`) and runs `systemctl --user enable --now`; `setup` turns it on; `doctor` asks `systemctl --user is-enabled`. The user manager belongs to the Unix user, so a scratch HOME does **not** contain it. Not run | Never enabled. Whether a server refresh timer is needed is a staging question (section 4) |
| 2i | Other reads | the trace | `/etc/machine-id` was read once by `help-map`, `help describe`, `whoami`, `doctor` and an unsigned resource command, never by `--version`, `--help` or `auth refresh`. The bundle salts it (`twg-cli/anonymous-machine-id/v1`) and, per review 4917, falls back to a second machine-id path and a seed file. Also read: the CA bundle, the resolver configuration, its cgroup limits, `getcwd`. Nothing in the real home or the working directory | — |
| 3a | Pointing the credential directory | `TWG_CONFIG_DIR=<slot>`, `TWG_CACHE_DIR=<slot-cache>`, then `twg login` (start only) | Everything went into the slot; the scratch HOME stayed empty. The bundle also documents `TWG_SKILLS_DIR` | **The credential directory can be a server-owned slot** |
| 3b | Files before a sign-in | listing of the slot | The slot is created 0700. `auth-profiles.json` is 0600 (version, revision, active environment, defaults, an empty profile list); `install.json` 0664. After a sign-in the docs name `auth.conf` or, opted in, `auth-storage/auth.db` encrypted with `TWG_AUTH_STORAGE_KEY`; the bundle also names per-profile `auth_<profile>.conf`. That `auth.conf` is plaintext is an inference. The OS vault arm needs libsecret, which the measuring box lacks | Names, modes and contents after a sign-in are open (section 4) |
| 3c | Refresh under concurrency | bundle source | A refresh takes an exclusive-create lock, `.oauth-refresh.lock`, in the config directory, with a wait and a stale timeout. `twg auth refresh` refreshes only when due and needs no terminal | Parallel calls on one slot appear serialised by `twg` on a local file system; unproven signed in |
| 4a | Sign-in with no terminal | `twg login`, stdin closed | Exit 1: "twg login requires an interactive terminal …", advice naming a pty and a token pair. It still created `auth-profiles.json` | The server runs sign-in under a pty |
| 4b | Sign-in start under a pty | `script -qefc 'twg login'` | An OAuth device grant (RFC 8628): one request to `auth.atlassian.com`, then "Visit:" with an `auth.atlassian.com/oauth/activate` address carrying the code as `user_code`, and "Code:" with eight characters in two groups of four. No terms consent was asked (`twg consent --status`: "not recorded"). The device request carries an empty scope string | The console can show the address and code it reads from the pty |
| 4c | Does it wait? | same, nothing typed for 40 s | It stops at "Open in browser? [Y/n]" and **does not poll** until that is answered: one request in 40 s | The server answers `n` (no browser) |
| 4d | After the answer | same, `n` typed, agent mode off | "Skipped — copy the URL above to authenticate", then a poll about every 5 s and a countdown from 300 s. Nobody approved; completion was not observed | The window measured is 300 s with agent mode off. Review 4917 read a 2-minute window in agent mode in the bundle; not measured here |
| 4e | When nobody approves | same, left to run out | "Login timed out after 5 minutes …" with the word `[login_timeout]`, code `TWG_COMMAND_FAILED` (the catch-all), HTTP status 400, exit **1**. The slot kept only `auth-profiles.json` | A lapsed device grant ("start again") is told apart only by the `[login_timeout]` word, not by its code. It is not an expired credential (5d) |
| 5a | A command's contract | `twg help describe "jira workitem get"`; in the fix round `twg -o json help describe --detail full` over all 744 leaves, ten per call (its limit) | JSON on stdout (`describe_batch`): arguments, options, required inputs, an example and the output fields; `--detail full` adds `access`, `accessSource` and `kind`. It also carries an `agent_guidance` string addressed to coding agents. No connection | Confirms spec §5.1's JSON contract. Advisory metadata for review, not a grant |
| 5b | The catalogue | `twg -o json help-map` for 40 top-level names (first pass); the help index `help-map --all` writes; `help describe --detail full` over every leaf | **744 leaves in 61 names: 388 `read`, 356 `mutation`.** The first pass's 719 (368 / 351) came from 38 names (`memory` and `session-transcript` are not in the map); the other 25 leaves sit under the 23 names it did not ask, such as `login`, `logout`, `upgrade`, `uninstall`, `submit-feedback`, `doctor`, `whoami`, `help` and `completion`. `help-map` records carry only `path`, `access` and `summary`; `kind` and `group` come from the index and `--detail full`: 33 `resource-delete`, 38 in "Control-Plane Commands", `env` alone in "Advanced Commands". No administration or access-management kind exists: `admin user invite` and `suspend`, `admin group access grant` and `revoke`, `bitbucket pull-requests merge` and `bitbucket pipeline run` are plain `mutation`. `accessSource`: `verb` 637, `override` 37, `parent-verb` 32, `namespace` 20, `verb-prefix` 18 | The labels are partly inferred from verb names and cannot see what an operation does to an organisation. **They inform review and grant nothing** (condition 4) |
| 5c | Commands the map omits | `twg session-transcript upload --help`; `twg memory …`; the bundle's strings | `session-transcript upload` exists, hidden from `help-map`, and sends a Claude Code session transcript to Atlassian (gated by an organisation setting). `memory` is refused as unknown, but the bundle registers other hidden commands, among them a code-review helper reading a local JSON file, a `memory-session` hook handler and setup and upkeep internals. Which a public build runs was not measured | **Denied by default** (condition 4). A transcript leaving the box falls outside the egress requirements wave 23 establishes; no recipe is recorded |
| 5d | Unsigned-in answers | `twg -o json jira workitem get ABC-1`; `twg whoami`; `twg auth refresh`; `twg -o json doctor`; an unknown command | Exit **77** with `{"ok":false,"error":{"code":"AUTH_REQUIRED","statusCode":401,…,"remediation":{…}}}` on stdout; the remediation says to run `login`, and the stderr prose names the `login` command too. `auth refresh` answers 77 with `AUTH_INVALID`. `doctor` exits 1 with a JSON report. A usage error exits **1** with plain stderr and no JSON, even under `-o json`; that stderr names the binary's absolute path and a `doctor` hint | The two auth codes are classified by `error.code`; 77 was measured unsigned-in only, and a 403 or a dead refresh token is a staging question. Masking covers both streams (condition 2) |
| 5e | A second way in | the bundle's variable registry | `TWG_TOKEN` with `TWG_USER` (an API token, Basic auth) works for every command but login. `TWG_OAUTH_ACCESS_TOKEN` is an internal delegated mode for an embedding host. The docs call OAuth 2.1 the only supported sign-in | Declined (call 3335): device grant only. The three variables are never passed (condition 1) |
| 5f | A native restriction | the variable registry; the help index | `TWG_COMMAND_SURFACE_RESTRICTION` selects `basic-v1` or `full-v1`; the index tiers its leaves 700 `basic`, 44 `enriched`. Per review 4917, the basic surface still includes `env`, `setup`, `upgrade`, `login` and `submit-feedback` | Defence in depth at most, never a substitute for deny by default |
| 6a | The skills | `twg skills install --yes` | No connection. The content goes under `.config/twg/skills/{twg,twg-jira,twg-confluence,twg-setup}`: 33 files (`SKILL.md`, `LICENSE.txt`, `.twg-install.json`, `references/*.md`), about 250 KB, plus `skills-lifecycle.json` and `.remote-catalog.json` (0600). Each skill is then **symlinked** into `.agents/skills/` and `.claude/skills/`. No `settings.json`, no hook | The package carries a copy of the kept directories, not the links (condition 6) |
| 6b | What the skills call | grep over the 33 files | `twg` heads 104 of the commands in backticks. Also `jq`, one `node` recipe (`twg/references/USER-IDENTIFIERS.md`), and `twg-setup/SKILL.md`, which tells an agent to run `curl … /cli/install \| bash` (or the PowerShell installer) when `twg` is missing | `twg-setup` is left out. `jq` and `node` run in the session on output it already has |
| 6c | Files in and out | the skills' `OUTPUT.md`; option and argument names over all 744 leaves | In agent mode (`TWG_AGENT_DEFAULTS=1`, which the skills ask for) large reads are **written to a file** and stdout carries a YAML summary naming its path, unless `--output-summary none`. Path options include `--variables-file` (33 leaves), `--input-file` (28), `--body-file` (9), `--description-file`, `--answers-file`, `--attributes-file`, `--text-file`, `--edits-file`, `--file`, `--file-map`, `--transcript`, `--path`, `--output-path`, `--out`, `--sqlite-file`, `--filename` and the hidden global `--output-file`. `artifacts file create` and `update` and `loom video upload` take a path as a positional | Each would name a server path. Refused by default (condition 5) |
| 6d | Skills after a sign-in | `twg skills --help` | `skills refresh` adds "authenticated saved-profile skills" from a remote catalog | Open (section 4) |

## 3. The measure-first list in spec §5.1, answered

| Spec §5.1 asked | Answer |
|---|---|
| Sign-in completes with no browser, from the address and code alone | **It starts, with a pty**: a device grant approvable on another device, polled within 300 s once the prompt is answered `n` (4a to 4d). Completion is a staging question |
| The credential directory can be a server-owned slot | **Yes**: `TWG_CONFIG_DIR`, and `TWG_CACHE_DIR` for the cache (3a) |
| The token refreshes with no terminal | Not measurable unsigned. `auth refresh` needs no terminal and, per the bundle, refreshes when due behind a file lock (3c, 5d) |
| Output and exit codes | JSON on stdout under `-o json`, prose on stderr. 0; 1 for a usage error, a sign-in with no terminal and a lapsed device grant; 77 with `AUTH_REQUIRED` or `AUTH_INVALID` unsigned. Signed-in errors are open (5d) |
| Whether the skills call anything but `twg` | **Yes**: `jq`, `node`, and the installer in `twg-setup` (6b) |
| Whether `twg` reports usage or updates itself | **Reports usage by default**; `DO_NOT_TRACK=1` stops it (2b, 2c). It does not replace itself, but a remote policy can stop it (2f, 2g) |
| A checksum or signature | A same-origin checksum on the CDN, no signature there; the registry copy carries the registry's signature and the same binary (1c to 1e) |

## 4. What is left open

Call 3337 stands: no authenticated testing on the fleet box. What needs a sign-in goes to **wave 23's server-side staging
acceptance**: server-side, isolated from the fleet box and every production slot; a test-only identity that cannot open a
real site, on a scratch site; sign-out, token revocation and slot removal afterwards, recorded as done. The API-token
fallback is declined (call 3335), so staging covers the device grant only.

**Staging questions (wave 23)**, each after that sign-in:

1. **Scope and sites.** Which scopes the grant carries (the request sends an empty scope string), which sites it yields,
   and how an identity with more than one site is handled.
2. **The credential files.** Which files `login` writes (`auth.conf`, `auth_<profile>.conf` or `auth-storage/auth.db`),
   their modes, and whether any holds more than tokens, site and account. Key names only, never values.
3. **Refresh and revocation.** Whether `auth refresh` with no terminal rotates the refresh token, whether a command
   refreshes on its own, whether a copied slot then fails, and whether a server timer is needed. The code and exit status
   after revocation and with a dead refresh token, and whether `logout` revokes at Atlassian, deletes files, or both.
4. **Real output.** One read of each kind under `-o json --output-summary none`, agent mode off: whether a large result
   comes on stdout, its size and shape, and the codes and statuses of a 403 and a missing object.
5. **Signed-in egress and files.** A traced run with `DO_NOT_TRACK=1`: whether telemetry stays off, every host contacted
   (for the egress requirements wave 23 establishes), and every file written outside the slot.
6. **Consent.** Whether a signed-in command needs a recorded terms consent, given that the server never runs `consent`.
7. **The authenticated skills.** What `skills refresh` adds, and whether any new skill calls anything but `twg`.
8. **Organisation permissions.** With the organisation's `twg` permissions limited to read, whether a write refuses before
   or at Atlassian, and with what code. **Needs extra operator permission:** an organisation-admin change between two runs
   on a scratch site the operator creates. Not made here.

**Questions with no sign-in**, for wave 23; none changes the policy:

- **The upgrade refusal on the wire.** Its `error.code` and exit status were not measured (the bundle throws "Upgrade
  required" with the catch-all as its fallback code).
- **The transcript-upload setting.** Whether the organisation setting that gates `session-transcript upload` is on: an
  admin-page read that **needs the operator's organisation-admin access**. The command is refused either way.
- **The agent-mode sign-in window** (4d). Condition 3 keeps agent mode off, so it does not block.

## 5. Recommendation

**Spec §5.1's shape holds.** `twg` can run on the server with its credential in a server-owned slot, a sign-in started
from the console by a device code, and its release cross-checked over two channels before capture. Nothing needs `twg` on
the fleet box or in a home. This note states requirements; the wave 23 plan owns the pinned command and argument
manifest, the per-role grants and their tests (call 3340). Six conditions:

1. **A cleared, server-owned environment.** Every run starts from `env -i` with a fixed, explicit set: `DO_NOT_TRACK=1`,
   `TWG_CONFIG_DIR` and `TWG_CACHE_DIR` on the slot, a `TMPDIR` of its own, a HOME that is not a real home, a fixed `PATH`
   and locale. No session environment is forwarded. `TWG_TOKEN`, `TWG_USER` and `TWG_OAUTH_ACCESS_TOKEN` are never passed
   (call 3335). Any other variable, such as `TWG_CUSTOM_HEADERS`, `TWG_SECRET_STORE`, `TWG_DEBUG` or the agent-mode ones,
   or anything else that could change headers, credential storage, debug output or command behaviour, is a widening the
   operator approves explicitly; no plan adds one on its own. The server never runs `setup`, `upkeep`, `upgrade`,
   `uninstall`, `skills`, `consent` or `submit-feedback`.
2. **The update policy is read; refusals are classified, then masked.** The server reads the manifest's `updatePolicy` on
   its own schedule, and a `minimumVersion` above the pin raises "capture a newer `twg`" (any mode but `warn` or `none`
   refuses at once). The manifest address is never pointed away, which would hide a security notice. Classification uses
   the measured evidence: `AUTH_REQUIRED` and `AUTH_INVALID` by `error.code` (5d); a lapsed device grant by its
   `[login_timeout]` word under the catch-all code (4e); a usage error by its plain stderr and no JSON (5d). An upgrade
   refusal is not an auth failure: it reads "needs a newer release", never "sign in again", and its wire code and status
   are a wave 23 question. Masking is separate: it keeps the code and status and sanitises **both** output streams, so a
   session never receives login instructions (the remediation and the stderr prose) or a server path. The matcher, the
   projection and their tests are wave 23's.
3. **Sign-in through a pty, started by the console**, with agent mode off. The server reads the address and code, answers
   the browser prompt `n` and shows `twg`'s countdown; `login_timeout` reads "start again". Completion, refresh and
   revocation stay staging questions.
4. **Deny by default.** Help labels (`access`, `kind`, `group`, `accessSource`) inform the operator's review and grant
   nothing. Only deliberately selected, named resource operations run; the server parses a call against the pinned
   contract and builds argv from typed, validated inputs, refusing unselected aliases and synonyms, unlisted options
   (hidden ones included), extra separators and unknown leaves. A session never gets a credential, process, transcript,
   environment, auth, update or other control function: that excludes the whole control-plane group, `env` (it can run
   another program with the credential, and print it), `admin auth`, `completion`, `cache`, `submit-feedback`,
   `session-transcript` and every hidden command. The initial allow-list holds no organisation administration, access
   management, merge, pipeline or delete; any widening is explicit and operator-approved.
5. **Files refused by default.** A call that takes a local path (option or positional) or would write one (agent mode's
   payload files included) is refused. If the build needs files, every option and positional of an allowed leaf is
   classified, implicit outputs included, and bounded bytes travel with the call into a scratch file the server creates.
   A caller's path never reaches the server, and a server path is never returned.
6. **Capture on the test box, two delivery paths.** The skills are captured from a scratch install of the pinned release
   on the test box, under condition 1's environment. `ccrc-twg` carries `twg`, `twg-jira` and `twg-confluence`, adapted
   where conditions 4 or 5 remove what they call; it leaves out `twg-setup` and lists `jq` and `node` as expected beside
   `twg`. The package reaches the fleet through K14. The binary takes its own server delivery path, verified as in 1e,
   and never rides `ccrc-twg` or any fleet kit.

**For the spec's text** (the coordinator's to fold). Spec §5.1 is stale where it says:

- the credentials live under `~/.config/twg/` (they follow `TWG_CONFIG_DIR`);
- the installer writes the skills into `~/.agents/skills` and `~/.claude/skills` (they are symlinks into the config
  directory, and the installer also edits a shell profile and enables a systemd user timer);
- the policy is decided from help's access classes, a role whose layer allows it may write, and deleting is the
  operator's to allow (the labels are advisory; condition 4 denies by default);
- there are three classes, read, write and manage, delete (the index has no manage kind, 5b);
- the binary's bytes come through K14 like any package's (condition 6);
- the shim returns the output and exit code it gets back (no masking and no file refusal; conditions 2 and 5).

It should also say that `twg` reports usage unless told not to and that a remote policy can stop it, that sign-in needs a
pty, that the shim carries argv and stdin only against the server's allow-list, and that "keeps the token fresh on its own
timer" is a staging question.

## Where things stand

**Agreed**
- Call 3337: no sign-in on the fleet box; signed-in questions go to wave 23's server-side staging acceptance.
- Call 3335: no API-token fallback. Call 3340: the wave 23 plan owns the manifest, the grants and their tests.

**Waiting on you**
- The two organisation-admin items in section 4 (the transcript-upload setting, question 8), when wave 23 needs them.

**Later**
- Wave 23 plans the arm with section 5's six conditions and runs section 4's staging acceptance.
