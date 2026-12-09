# One settings file: every setting you can change, as one JSON document

**Spec** · 2026-12-08 · Status: Approved 2026-12-09 (D5 writable, D7 a programme of its own) · Owner: the coordinator · Linear: none · Related:
`docs/superpowers/specs/2026-11-22-settings-audit.md`, `docs/superpowers/specs/2026-10-25-box-settings-view-design.md`,
`docs/superpowers/specs/2026-11-09-overlord-design.md` (§7), `docs/superpowers/specs/2026-12-05-effortless-install-design.md`

## In short

Overlord's settings live in at least seven places today. This design gives you one JSON document that holds every setting
you can change, and a console page where you copy the whole document out or paste a whole document in. It works the same
way as a policy editor in a networking console: Copy all, Paste, Check, Apply.

- **What it holds.** The settings the settings audit keeps (about 60), plus everything Overlord needs to run, such as the
  boxes' roles and addresses, the accounts, the projects and the Overlord itself. The audit is ruled but not yet built:
  until each of its steps ships, the settings it will remove stay reachable in a `retiring` section, which shrinks to
  nothing as the audit lands.
- **It is a view, not a store.** Each setting keeps its one owner. Apply checks every change first, then writes each one
  through its owner's existing door and rules and reports each line's result. The file never becomes a second copy the
  system runs from.
- **Secrets never go in it.** The file says only whether each secret is set. A pasted secret is refused in the browser
  before anything is sent.
- **The Overlord changes settings through the same planner, never by writing the file.** In version 1 it may make a
  narrowing change itself. Every other change it asks for becomes a one-tap proposal, or a Waiting on you item behind the
  step-up when it widens anything or its writer is yours alone.

The operator approved this design on 2026-12-09, with box-file settings writable from the console (D5) and a
programme of its own to build it (D7).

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
| `~/.ccrc/ccrc.env` on each box | Box settings (`CCRC_SETTINGS`, about 110 keys) | The operator by hand; the sign-in switch in the box's terminal; the installer |
| `~/.ccrc/sized.env` | Derived sizes | The sizing apply verb, operator only |
| The exposure file | Sign-in, the public name and origin | The expose verb |
| `~/.ccrc/accounts.json` | The account roster | The Accounts screen and the account verbs, operator only |
| `coord.db` settings rows | The console's switches (stall watch, roll idle, the Overlord's rung, model and pools, lanes) | Each switch's own session-gated door |
| `$REG` marker files | Stops and brakes | Hand, or the stop doors |
| `~/.ccrc/deploy.env` | Rollout coordinates | The operator by hand |

*Table 2. The stores a setting can live in today.*

The settings audit (2026-11-22) is ruled but not built. Measured on `main` at `470d585bd1`: none of its "How to ship it" steps
has merged, and `CCRC_SETTINGS` still lists about 110 keys. So a box still reads many settings the audit will remove, and some
of them matter now, such as the test runs' memory cap.

Two things exist already and are kept. `ccrc settings` prints what each box setting resolves to and where it came from, and
the console's Box settings card shows that read only (box settings view, waves 1 and 2). This design adds writing, and adds
every store above the box file.

## 2. The document

This section gives the shape of the file and its rules.

### 2.1 Shape

One JSON object, version 1, for the whole fleet. Keys are short words grouped by what they are about, never `CCRC_*` names,
except under `retiring`, where each setting keeps the name it has today.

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
    "node-1": { "role": "server", "serverPort": 7788, "agentPort": 7789, "proxyBind": "*", "publicName": "console.example.org" },
    "node-2": { "role": "fleet", "address": "fleet-box.example", "sessionSliceMemoryMax": "auto" }
  },
  "security": { "signIn": true },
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
  "retiring": {
    "node-2": { "CCRC_TEST_SLICE_MEMORY_MAX": "20G", "CCRC_GRAPH_BUDGET": null },
    "automation": { "stallWatch": "alert" }
  },
  "stops": { "coordinationPaused": false, "mailStopped": false, "cleanupPaused": false },
  "measured": { "workersCap": 3, "sessionSliceMemoryMax": "12G" }
}
```

*Example 1. A whole document, as Export writes it. Boxes are keyed by node id, so a single-box install has one entry. Names and addresses are stand-ins.*

### 2.2 Rules

| Rule | What it means | Why |
|---|---|---|
| A patch, never a replacement | Apply changes only the keys present in the document whose value differs from the live one. A missing key is left as it is | A partial paste cannot wipe what it leaves out |
| `null` means the default | A key set to `null` goes back to its default or derived value | One spelling for "undo my override" |
| `"auto"` means derived | A setting the system measures shows `"auto"`; any other value is an override | The audit's "a machine fact is measured" |
| `revision` guards against a stale paste | Apply refuses a document whose `revision` is not the live one, and lists what moved since | A copy taken yesterday never overwrites a change made since, by you or the Overlord |
| The revision covers changeable keys only | A stop or a measured value moving never makes a paste stale. Check reads box values fresh from the box, not from the five-minute snapshot, and reads them again after each write | A false "stale" teaches people to ignore it |
| `secrets` is status only | Each entry is `{ "set": true }` or `{ "set": false }`. Any other value is refused, in the browser, before anything is sent | A secret never reaches a log, a request body or the clipboard history |
| `retiring` holds what the audit will remove | Every setting still read today that the audit removes, by its own name, changeable as today. An entry leaves the catalogue in the pull request that ships its audit step | Everything needed today stays reachable (R1), and nothing removed becomes permanent |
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
- its class (section 5);
- for a `retiring` entry, the audit step that removes it.

The file's schema, the editor's checks, the planner and the Overlord's proposals all read this one catalogue. The box keys
are tied to `CCRC_SETTINGS` and the wave 2 display classes in `ccd/ccrc`. A census test fails when:
- a box key in the catalogue is not in `CCRC_SETTINGS`;
- a key in `CCRC_SETTINGS` is in neither a section nor `retiring`;
- a setting the audit keeps has no entry and no named exclusion.

A path, key file or free-text key keeps its wave 2 class: the file shows only whether it is set, and it is changed on the box.

## 3. What is in it, and what is not

This section lists the settings that must be reachable for the fleet to run (R1), and what stays out.

| Needed to run | Where in the file | Footing |
|---|---|---|
| Each box's role, and the other box's address | `boxes.<node>.role`, `boxes.<node>.address`, shown; changed by the installer | Audit, set-up |
| Public access: the public name, the DNS secret, sign-in | `boxes.<node>.publicName` and `security.signIn`, shown and changed on the box; `secrets.dnsSecret` | Audit, set-up |
| The console passphrase | `secrets.consolePassphrase` | Audit, set-up |
| Server and agent ports, the proxy bind address | `boxes.<node>.*`; the ports shown and changed by the installer | Audit, kept with a default |
| Accounts: on or off, pool, plan flag, fast tier | `accounts.<id>` | Audit, set-up and kept |
| Projects: pool tag, treat as public | `projects.<name>` | Audit, kept |
| Approvals on a single box | `fleet.approvalsOnSingleBox` | Audit ruling 4 |
| Update channel, release mirror | `fleet.updateChannel`, `fleet.releaseMirror` | Audit rulings 2 and 3, kept |
| Workers cap, session slice memory | `fleet.workersCap`, `boxes.<node>.sessionSliceMemoryMax` | Audit, derived with an override |
| The Overlord: running, model class, account pools, rung | `overlord.*` | Audit, kept; Overlord R18, R23 |
| Decision model gates | `decisionModel.gates` | Audit, kept |
| Privacy: history capture, publish to the vendor's app | `privacy.*`, `fleet.publishToVendorApp` | Audit, kept |
| Test box address, ssh port and login user | `integrations.testBox` | Audit, optional set-up |
| Linear keys, the cloud token, the decision model key | `secrets.*`, status only | Audit, optional set-up |
| Every setting still read today that the audit removes | `retiring` | Audit, until each step ships |

*Table 4. Every setting Overlord needs to run, and where it sits.*

Left out, each for a stated reason:

| Left out | Why |
|---|---|
| A setting once its audit step ships | Ruled on 2026-11-22. From then on it is fixed in the code |
| Theme, push for this browser, view state | They belong to one browser, not to the fleet |
| One session's model, one workspace's hold, the portfolio's ranks | Live state of one object, changed where that object is shown |
| Stops | Shown read only. Lifting one stays a deliberate act on the Stop panel |
| Rollout coordinates (`deploy.env`) | They live on the operator's own machine, not on a box |

*Table 5. What the file leaves out.*

## 4. The console page

This section describes the editor, which R3 asked for.

Settings gains one page, **Edit as JSON**. It shows the whole document in a code editor with JSON checking. CodeMirror 6 with
its JSON language and lint is the likely choice (judgement: small enough for the PWA's budget; the plan measures it). Its
controls:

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
| Do it there | Cannot be set from the file: adding an account or project, setting a secret, or a change that would cut the link carrying it. The line names or links the place that does it |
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
  F --> G["Each change through<br/>its owner's door,<br/>narrowing first"]
  E -- "no widening" --> G
  G --> H["A result per line;<br/>the editor reloads<br/>the live document"]
```

*Figure 1. From a paste to an applied change. The browser refuses a secret value before anything is sent.*

Apply never half-applies by surprise, and never promises to undo:
- Check runs every owner's own checks first, and Apply will not start while any line is refused.
- Apply writes narrowing changes first and the rest after, and reports each line's own answer.
- A line that fails at write time does not undo the lines before it. Putting back a narrowing is itself a widening, and some
  owners write journals outside `coord.db`. The page shows the failed line beside the new live document.

A change that would cut the link or the console carrying it is "Do it there" in version 1: a box's role, the server or agent
port, the other box's address, the public name and sign-in. The installer and the box's own terminal verbs change those.

The page is session-gated like every console write, and refuses while sign-in is dark, since it can widen.

## 5. Who may change what

This section gives each setting a class, which decides what the Overlord may do with it (R2) and when the operator's
step-up is needed. It follows the Overlord's act catalogue (Overlord design §7.1, Table 7.1a) and what never relaxes (§7.3).

| Class | Examples | From the editor | From the Overlord, in version 1 |
|---|---|---|---|
| Narrowing | The Overlord's rung down, its account pools fewer, a decision gate back to shadow, history capture off, a project marked public | Applies | An act at `advise` and above, journalled |
| Ordinary | The test box's ssh port, a project's pool tag, a `retiring` timing number | Applies | A one-tap proposal at every rung |
| Spend | Workers cap up, the costliest class marked included, the fast tier on | Needs your confirmation | A one-tap proposal at every rung (as `propose-dispatch-cap`, R22) |
| Widening | The Overlord's rung, model or pools up, a gate armed, approvals on a single box, update channel to dev | Needs your confirmation | A Waiting on you item you confirm with the step-up |
| Yours alone | Anything whose writer no session may run: accounts (on, off, pool), the box files, sign-in, sizing, updates | Applies, or needs your confirmation when it widens | A Waiting on you item, in both directions |
| Secret | Every entry under `secrets` | Do it there | Never; a `secret` item when one is needed |

*Table 8. The six classes. Each catalogue entry names one; for a setting that can move either way, its direction rule picks narrowing or widening for the given change.*

"Yours alone" follows the SAFETY rules: account management, the box's `ccrc.env`, sign-in, sizing and updates are never a
session's, and the Overlord is a session (§7.3). So the Overlord never changes them, not even to narrow them. It prepares the
change, and the item carries it to you as one tap.

The direction of a change is decided in L1, in one decider beside the catalogue. For the Overlord's own authority settings
(rung, account pools, model class, decision gates) it calls `authorityDirection` (`server/src/coord/overlordAuthority.ts`),
which already decides those moves for the authority journal; it never writes a second rule for them. Anything on the
Overlord's critical list (§7.5.1) is widening, yours alone or secret here at every rung, `autonomous` included.

### 5.1 How the Overlord proposes

The Overlord never writes the file and never edits a store. It sends the changes it wants, in the same patch shape, to one
door, `POST /api/overlord/settings/propose`. The door checks the box token, then the Overlord gate with a fenced row of its
own, the way the Overlord's other write doors do, so another session holding the token is refused. The server plans the
changes with the same planner, then:

```mermaid
flowchart TD
  P["The Overlord proposes<br/>a patch"] --> Q["Same planner,<br/>same catalogue"]
  Q --> R{"Class of each change"}
  R -- "narrowing" --> S["Act at advise and above:<br/>through its owner,<br/>journalled"]
  R -- "ordinary or spend" --> U["One-tap proposal"]
  R -- "widening or yours alone" --> V["Waiting on you item,<br/>step-up when it widens"]
  R -- "secret" --> X["A secret item"]
```

*Figure 2. An Overlord proposal. Each change becomes an act, a proposal or an item, and every one is journalled.*

So "ask the Overlord to change a setting" works for every setting in the file. The Overlord does the narrowing ones itself,
and the rest end with your tap. A new act kind, `change-setting`, joins `OVERLORD_ACT_KINDS` with class none, narrowing only,
compensable by the change back, and allowed at `advise` and `full`. The act catalogue's test against D-8126 then holds
unchanged. Letting it apply ordinary changes at `full` is a later step that takes its own ruling (section 8, Later).

## 6. How a change reaches its store

This section names the writer for each store. No store gains a second writer.

| Store | How Apply writes it |
|---|---|
| `coord.db` settings rows | Calls the existing door's own decision in-process, on the coordination serialiser, as that door would |
| Account roster | The Accounts screen's existing writer, for fields of accounts that exist |
| A box's `ccrc.env` | A new agent op, `settings-write`, that runs a new `ccrc settings set` on that box for keys on a closed list, with a token the server mints and the box re-proves |
| Exposure and sign-in | Not written from the file in version 1: "Do it there" |
| `sized.env` | Untouched: an override goes in `ccrc.env`, which already wins over it |

*Table 9. The writer for each store.*

`ccrc settings set` is a new operator-only verb. Like the sizing apply verb, it refuses inside a Claude Code session,
without a terminal and inside a `cc-*` pane, and it joins the classifier's forbidden row, the child deny file and the SAFETY
list under both names. The agent op reaches it through the installed direct entry, the way the server's other box acts do. Its
closed list is the catalogue's box keys of a checked number or choice class; a path, key file, address or free text is never on
it. It writes with ccrc's atomic idiom and keeps any comment the operator wrote above the line.

The command line gets two verbs:
- `overlord settings export` prints the whole document. It only reads, so it is open to everyone.
- `overlord settings apply <file> --box-only` is operator only. It applies the box-file keys for the box it runs on and
  prints the rest of the plan with "apply this in the console". A terminal holds no console session, so it cannot confirm a
  widening anywhere else.

## 7. Decisions

This section lists the calls this design makes. The operator approved them all on 2026-12-09.

| # | Decision | Status |
|---|---|---|
| D1 | The file is a view over the owners, never a store the system reads | Agreed |
| D2 | Apply is a patch with a revision guard, checked whole first, then a result per line | Agreed |
| D3 | Secrets are status only, refused in the browser | Agreed |
| D4 | Stops are read only in the file | Agreed |
| D5 | Box-file settings are writable from the console through a new agent op with a closed key list | Agreed |
| D6 | The Overlord proposes through one gated door and the same planner; in version 1 it acts only on narrowing changes | Agreed |
| D7 | Who builds it: a programme of its own, or the `overlord` programme | Agreed |
| D8 | Settings the audit will remove stay reachable under `retiring` until their step ships | Agreed |

*Table 10. The design's decisions.*

D5 adds a new way to write a box's file. The alternative is to keep box-file keys read only in the console and apply them
only with the box-only apply in the box's terminal. That is safer and smaller, but then a paste in the console would not
change everything it shows, which is what R3 asked for.

D7: the `overlord` programme owns the act catalogue that section 5 extends, and its task notes already hold the settings
work of 2026-11-22. A programme of its own runs in parallel with it and coordinates only the act-kind wave; folding it into
`overlord` keeps one owner for every Overlord door but queues behind that programme's waves.

## 8. How it would ship

This section gives the rough order. A plan would carry the tasks.

1. **The catalogue and Export.** `shared/settingsCatalogue.ts`, its census against `CCRC_SETTINGS` and the audit,
   `overlord settings export`, and the Edit as JSON page with Copy all and Download only.
2. **Check and Apply for the console's own settings.** The planner, `POST /api/settings/plan` and `POST /api/settings/apply`,
   and Paste, Check and Apply for every `coord.db` row and the account roster.
3. **Box files.** `ccrc settings set`, the `settings-write` agent op, and the box keys in the editor.
4. **The Overlord.** The `change-setting` act kind and the propose door.
5. **The installer reads the file.** Effortless install's bootstrap takes `--settings <file>` and asks only what the file
   leaves out.

Five waves; likely four to six.

## Where things stand

### Agreed

- The kept settings plus everything needed to run (R1, 2026-12-08).
- The Overlord proposes through the server; widenings wait for the operator behind the step-up (R2, 2026-12-08).
- A console page to copy the whole document out and paste one in (R3, 2026-12-08).
- The design is approved, with every decision in section 7 (R4, 2026-12-09).
- D5: box-file settings are writable from the console, through a fixed list of keys (R4).
- D7: a programme of its own builds it (R4). Its fourth wave touches the Overlord's act list, so it coordinates with the
  `overlord` programme; its fifth touches effortless install's bootstrap, so it coordinates with that programme.

### Waiting on you

- Start the programme that builds this design. Starting a programme is your act in the console.

### Later

- The Overlord applying ordinary changes itself at `full`, by its own ruling.
- Rebasing a stale paste onto the live document, instead of refusing it.
- A history of applied documents, with "put this one back".

```promise-delta
none - a design spec that ships no behaviour; its build pull requests carry any Promise change
```
