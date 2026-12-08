# One settings file: every setting you can change, as one JSON document

**Spec** · 2026-12-08 · Status: Draft, for the operator's approval · Owner: the coordinator · Linear: none · Related:
`docs/superpowers/specs/2026-11-22-settings-audit.md`, `docs/superpowers/specs/2026-10-25-box-settings-view-design.md`,
`docs/superpowers/specs/2026-11-09-overlord-design.md` (§7), `docs/superpowers/specs/2026-12-05-effortless-install-design.md`

## In short

Overlord's settings live in at least seven places today. This design gives you one JSON document that holds every setting
you can change, and a console page where you copy the whole document out or paste a whole document in. It works the same
way as a policy editor in a networking console: Copy all, Paste, Check, Apply.

- **What it holds.** The settings the settings audit keeps (about 60), plus everything Overlord needs to run, such as the
  boxes' roles, addresses and ports, the accounts, the projects and the Overlord itself. The 311 settings the audit removed
  stay removed.
- **It is a view, not a store.** Each setting keeps its one owner. Apply writes each changed value through that owner's
  existing door and rules, so the file never becomes a second copy the system runs from.
- **Secrets never go in it.** The file says only whether each secret is set. A pasted secret is refused in the browser
  before anything is sent.
- **The Overlord changes settings through the same planner, never by writing the file.** Ordinary and narrowing changes
  are its acts at its rung. A change that widens anything waits on your list behind the step-up.

Check sections 2, 4 and 5, and the decisions in section 7.

## 1. Context

This section says why the document is needed and what it builds on.

The operator asked on 2026-12-08 for "a single JSON that contains all overlord settings in one place that a user can edit",
with a console page to copy it from and paste it into, and asked that the Overlord be able to change any available setting
the same way. The operator then ruled:

| # | Question | Ruling (2026-12-08) |
|---|---|---|
| R1 | Every setting, or the audit's kept ones? | Agreed: the kept ones, and every setting required for operation must be reachable |
| R2 | The Overlord edits the file, or proposes through the server? | Agreed: it proposes; widenings wait for the operator behind the step-up |
| R3 | How the file is edited | Agreed: a console page to copy the whole document out and paste a whole document in |

*Table 1. The operator's rulings that shape this design.*

Where settings live today (sourced from `main` at `470d585bd1`):

| Store | What it holds | Its writer today |
|---|---|---|
| `~/.ccrc/ccrc.env` on each box | Box settings (`CCRC_SETTINGS`, about 110 keys) | The operator by hand; `ccrc auth`, `ccrc expose`, `ccrc setup` |
| `~/.ccrc/sized.env` | Derived sizes | `ccrc sizing apply`, operator only |
| The exposure file | Sign-in, the public name and origin | `ccrc expose` |
| `~/.ccrc/accounts.json` | The account roster | The Accounts screen and `ccrc account` |
| `coord.db` settings rows | The console's switches (stall watch, roll idle, the Overlord's rung, model and pools, lanes) | Each switch's own session-gated door |
| `$REG` marker files | Stops and brakes | Hand, or the stop doors |
| `~/.ccrc/deploy.env` | Rollout coordinates | The operator by hand |

*Table 2. The stores a setting can live in today.*

Two things exist already and are kept. `ccrc settings` prints what each box setting resolves to and where it came from, and
the console's Box settings card shows that read-only (box settings view, waves 1 and 2). This design adds writing, and adds
every store above the box file.

## 2. The document

This section gives the shape of the file and its rules.

### 2.1 Shape

One JSON object, version 1, for the whole fleet. Keys are short words grouped by what they are about, never `CCRC_*` names.

```json
{
  "version": 1,
  "revision": "c41f9a07",
  "fleet": {
    "updateChannel": "stable",
    "releaseMirror": null,
    "workersCap": "auto",
    "approvalsOnSingleBox": true,
    "publishToVendorApp": false
  },
  "boxes": {
    "server": { "role": "server", "serverPort": 7788, "agentPort": 7789, "proxyBind": "*", "publicName": "console.example.org" },
    "fleet":  { "role": "fleet", "address": "fleet-box.example", "sessionSliceMemoryMax": "auto" }
  },
  "privacy": { "historyCapture": true },
  "overlord": { "running": true, "modelClass": "standard", "accountPools": ["pool-a"], "rung": "advise" },
  "decisionModel": { "gates": { "routing": "shadow" } },
  "accounts": {
    "lane-a": { "enabled": true, "pool": "pool-a", "costliestClassIncluded": false, "fastTier": false }
  },
  "projects": {
    "project-a": { "pool": null, "treatAsPublic": false }
  },
  "integrations": { "testBox": { "address": null, "sshPort": 22, "loginUser": "root" } },
  "secrets": {
    "consolePassphrase": { "set": true },
    "dnsSecret": { "set": true },
    "linear:workspace-a": { "set": false },
    "decisionModelKey": { "set": false },
    "cloudApiToken": { "set": false }
  },
  "stops": { "coordinationPaused": false, "mailStopped": false, "cleanupPaused": false },
  "measured": { "workersCap": 3, "sessionSliceMemoryMax": "12G" }
}
```

*Example 1. A whole document, as Export writes it. Names and addresses are stand-ins.*

### 2.2 Rules

| Rule | What it means | Why |
|---|---|---|
| A patch, never a replacement | Apply changes only the keys present in the document whose value differs from the live one. A missing key is left as it is | A partial paste cannot wipe what it leaves out |
| `null` means the default | A key set to `null` goes back to its default or derived value | One spelling for "undo my override" |
| `"auto"` means derived | A setting the system measures shows `"auto"`; any other value is an override | The audit's "a machine fact is measured" |
| `revision` guards against a stale paste | Apply refuses a document whose `revision` is not the live one, and lists what moved since | A copy taken yesterday never overwrites a change made since, by you or the Overlord |
| `secrets` is status only | Each entry is `{ "set": true }` or `{ "set": false }`. Any other value is refused, in the browser, before anything is sent | A secret never reaches a log, a request body or the clipboard history |
| `stops` and `measured` are read only | Export writes them; Apply ignores them | A stale file never lifts a stop; a measured value is not a choice |
| Nothing is deleted | An account or project missing from the document is left alone. A new one is listed as "add it in Accounts" or "Add project" | Adding an account needs a sign-in, and removing one is not undoable |
| Unknown keys are refused | The whole document is refused, naming each unknown key | A typo never silently does nothing |

*Table 3. The document's rules.*

### 2.3 One catalogue

Every key the file may hold comes from one L0 catalogue, `shared/settingsCatalogue.ts`. Each entry gives:
- its path in the file;
- its owner and the door that writes it;
- its type and check;
- its default and whether it can be `"auto"`;
- its class (section 5) and a direction rule that says whether a given change widens or narrows.

The file's schema, the editor's checks, the planner and the Overlord's classifier all read this one catalogue. The box keys
are tied to `CCRC_SETTINGS` and the wave 2 display classes in `ccd/ccrc`: a census test fails when a box key in the catalogue
is not in `CCRC_SETTINGS`, or a kept setting in the audit has no entry and no named exclusion.

## 3. What is in it, and what is not

This section lists the settings that must be reachable for the fleet to run (R1), and what stays out.

| Needed to run | Where in the file | Footing |
|---|---|---|
| Each box's role, and the other box's address | `boxes.*.role`, `boxes.fleet.address` | Audit, set-up |
| Public access: the public name; the DNS secret | `boxes.server.publicName`; `secrets.dnsSecret` | Audit, set-up |
| The console passphrase | `secrets.consolePassphrase` | Audit, set-up |
| Server and agent ports, the proxy bind address | `boxes.server.*` | Audit, kept with a default |
| Accounts: on or off, pool, plan flag, fast tier | `accounts.<id>` | Audit, set-up and kept |
| Projects: pool tag, treat as public | `projects.<name>` | Audit, kept |
| Approvals on a single box | `fleet.approvalsOnSingleBox` | Audit ruling 4 |
| Update channel, release mirror | `fleet.updateChannel`, `fleet.releaseMirror` | Audit rulings 2 and 3, kept |
| Workers cap, session slice memory | `fleet.workersCap`, `boxes.fleet.sessionSliceMemoryMax` | Audit, derived with an override |
| The Overlord: running, model class, account pools, rung | `overlord.*` | Audit, kept; Overlord R18, R23 |
| Decision model gates | `decisionModel.gates` | Audit, kept |
| Privacy: history capture, publish to the vendor's app | `privacy.*`, `fleet.publishToVendorApp` | Audit, kept |
| Test box address, ssh port and login user | `integrations.testBox` | Audit, optional set-up |
| Linear keys, the cloud token, the decision model key | `secrets.*` (status only) | Audit, optional set-up |

*Table 4. Every setting Overlord needs to run, and where it sits.*

Left out, each for a stated reason:

| Left out | Why |
|---|---|
| The 311 settings the audit removed | Ruled on 2026-11-22. They are fixed in the code |
| Theme, push for this browser, view state | They belong to one browser, not to the fleet |
| One session's model, one workspace's hold, the portfolio's ranks | Live state of one object, changed where that object is shown |
| Stops | Shown read only. Lifting one stays a deliberate act on the Stop panel |
| Rollout coordinates (`deploy.env`) | They live on the operator's own machine, not on a box |

*Table 5. What the file leaves out.*

## 4. The console page

This section describes the editor, which R3 asked for.

Settings gains one page, **Edit as JSON**. It shows the whole document in a code editor with JSON checking (CodeMirror 6 with
its JSON language and lint, judgement: it is small enough for the PWA's budget). Its controls:

| Control | What it does |
|---|---|
| Copy all | Copies the whole live document to the clipboard |
| Download | Saves it as `overlord-settings.json` |
| Paste | Replaces the editor's text with the clipboard's, then runs Check |
| Format | Re-indents the text |
| Check | Sends the document for a dry run and shows the plan (below). Changes nothing |
| Apply | Applies the plan's changes. Asks for the step-up when any change needs it |
| Reset | Puts the live document back in the editor |

*Table 6. The editor's controls.*

The plan lists one line per changed key, with its old value, its new value and one verdict:

| Verdict | Meaning |
|---|---|
| Applies | Applied on Apply |
| Needs your confirmation | A widening; Apply asks for the step-up once for all of them |
| Restart needed | Applied, and takes effect when the named service next restarts |
| Do it there | Cannot be set from a file (adding an account, adding a project, setting a secret); the line links to the place that does it |
| Refused | Fails its check, with the reason in words |

*Table 7. The plan's verdicts.*

```mermaid
flowchart LR
  A["Paste or edit"] --> B["Browser checks:<br/>JSON, known keys,<br/>no secret values"]
  B -- "fails" --> A
  B -- "passes" --> C["Check: the server<br/>plans each change"]
  C --> D["The plan:<br/>applies, confirm,<br/>restart, do it there, refused"]
  D --> E{"Apply"}
  E -- "a widening in the plan" --> F["Step-up"]
  F --> G["Each change through<br/>its owner's door"]
  E -- "no widening" --> G
  G --> H["New revision;<br/>the editor reloads"]
```

*Figure 1. From a paste to an applied change. The browser refuses a secret value before anything is sent.*

Apply is all or nothing for the changes it can make: if any owner refuses at apply time, the changes made so far in that
apply are put back and the plan is shown again with the refusal. Changes to a box file are the exception, because they
happen on another box: their lines report each box's own answer.

The page is session-gated like every console write, and refuses while sign-in is dark, since it can widen.

## 5. Who may change what

This section gives each setting a class, which decides what the Overlord may do with it (R2) and when the operator's
step-up is needed.

| Class | Examples | From the editor | From the Overlord |
|---|---|---|---|
| Ordinary | Proxy bind, test box ssh port, a project's pool tag, history capture off | Applies | An act at `full`; a one-tap proposal at `advise` |
| Narrowing | The Overlord's rung down, a gate to shadow, an account off | Applies | An act at `advise` and above |
| Widening | Sign-in off, approvals off, the Overlord's rung, model or pools up, a gate armed, an account on, update channel to dev | Needs your confirmation | Never: a Waiting on you item you confirm with the step-up |
| Spend | Workers cap up, the costliest class marked included, the fast tier on | Needs your confirmation | A one-tap proposal at every rung (Overlord R22) |
| Secret | Every entry under `secrets` | Do it there | Never; a `secret` item when one is needed |

*Table 8. The five classes. Each catalogue entry names one, and its direction rule picks between ordinary, narrowing and widening for a given change.*

The direction of a change is decided in L1 by extending `authorityDirection` (`server/src/coord/overlordAuthority.ts`) with
a case per catalogue entry, not by a second decider. Anything on the Overlord's critical list (Overlord design §7.3, §7.5.1)
is widening or secret here at every rung, `autonomous` included.

### 5.1 How the Overlord proposes

The Overlord never writes the file and never edits a store. It sends the changes it wants to one box-token door,
`POST /api/overlord/settings/propose`, with the same patch shape. The server plans them with the same planner, then:

```mermaid
flowchart TD
  P["The Overlord proposes<br/>a patch"] --> Q["Same planner,<br/>same catalogue"]
  Q --> R{"Class of each change"}
  R -- "narrowing" --> S["Act at advise and above"]
  R -- "ordinary" --> T{"Rung"}
  T -- "full or autonomous" --> S
  T -- "advise" --> U["One-tap proposal"]
  R -- "spend" --> U
  R -- "widening or secret" --> V["Waiting on you item,<br/>confirm with step-up"]
  S --> W["Act journal row;<br/>change through its owner"]
```

*Figure 2. An Overlord proposal. Each change becomes an act, a proposal or an item; none skips the act journal.*

So "ask the Overlord to change a setting" works for every setting in the file, and the ones that widen what anyone may do
still end with your tap. A new act kind, `change-setting`, joins the act catalogue (Overlord design §7.1) with its class
taken from the catalogue entry.

## 6. How a change reaches its store

This section names the writer for each store. No store gains a second writer.

| Store | How Apply writes it |
|---|---|
| `coord.db` settings rows | Calls the existing door's own decision in-process, on the coordination serialiser, as that door would |
| Account roster | The Accounts screen's existing writer, for fields of accounts that exist |
| A box's `ccrc.env` | A new agent op, `settings-write`, that runs `ccrc settings set` on that box for keys on a closed list (Table 4's box keys only), with a token the server mints and the box re-proves |
| Exposure and sign-in | `ccrc expose` and `ccrc auth`'s own writer on the server box, through the same op |
| `sized.env` | Untouched: an override goes in `ccrc.env`, which already wins over it |

*Table 9. The writer for each store.*

`ccrc settings set` is a new operator-only verb: it refuses inside a Claude Code session, without a terminal and inside a
`cc-*` pane, as `sizing apply` does, and joins the classifier's forbidden row, the child deny file and the SAFETY list under
both names. The agent op reaches it through the installed direct entry, the way the server's other box acts do. A value is
written with ccrc's atomic idiom, and the line keeps any comment the operator wrote above it.

The command line gets two verbs:
- `overlord settings export`, a read, prints the whole document. Open to everyone.
- `overlord settings apply <file> --box-only`, operator only, applies the box-file keys for the box it runs on and prints
  the rest of the plan with "apply this in the console". A terminal holds no console session, so it cannot confirm a widening.

## 7. Decisions

This section lists the calls this design makes. Each is the coordinator's call, which the operator may overturn.

| # | Decision | Status |
|---|---|---|
| D1 | The file is a view over the owners, never a store the system reads | Proposed |
| D2 | Apply is a patch with a revision guard, never a whole replacement | Proposed |
| D3 | Secrets are status only, refused in the browser | Proposed |
| D4 | Stops are read only in the file | Proposed |
| D5 | Box-file settings are writable from the console through a new agent op with a closed key list | Proposed |
| D6 | The Overlord proposes through one box-token door and the same planner; widenings and secrets always reach the operator | Agreed |
| D7 | A programme of its own, not a wave of effortless-install | Proposed |

*Table 10. The design's decisions.*

D5 is the one that adds a new way to write a box's file. The alternative is to leave box-file keys read only in the console
and apply them only with `overlord settings apply --box-only` in the box's terminal. That is safer and smaller, but a paste
in the console would then not change everything it shows, which is what R3 asked for.

## 8. How it would ship

This section gives the rough order. A plan would carry the tasks.

1. **The catalogue and Export.** `shared/settingsCatalogue.ts`, its census against `CCRC_SETTINGS` and the audit,
   `overlord settings export`, and the Edit as JSON page with Copy all and Download only.
2. **Check and Apply for the console's own settings.** The planner, `POST /api/settings/plan` and `POST /api/settings/apply`,
   Paste, Check and Apply for every `coord.db` row and the account roster.
3. **Box files.** `ccrc settings set`, the `settings-write` agent op, and the box keys in the editor.
4. **The Overlord.** The `change-setting` act kind and `POST /api/overlord/settings/propose`.
5. **The installer reads the file.** Effortless install's bootstrap takes `--settings <file>` and asks only what the file
   leaves out.

Five waves, likely four to six.

## Where things stand

### Agreed

- The kept settings plus everything needed to run (R1, 2026-12-08).
- The Overlord proposes through the server; widenings wait for the operator behind the step-up (R2, 2026-12-08).
- A console page to copy the whole document out and paste one in (R3, 2026-12-08).

### Waiting on you

- Approve this design, or say what to change.
- D5: box-file settings writable from the console (recommended), or read only there and applied from the box's terminal.
- D7: start this as a programme of its own (recommended). Starting a programme is your act in the console.

### Later

- Rebasing a stale paste onto the live document, instead of refusing it.
- A history of applied documents, with "put this one back".

```promise-delta
none - a design spec that ships no behaviour; its build pull requests carry any Promise change
```
