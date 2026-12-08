# Kit: install anything, edit the kit as JSON, and let the Overlord tune it

**Spec** · 2026-12-08 · Status: Draft · Owner: the kit programme's coordinator · Linear: none ·
Related: `2026-11-27-kit-design.md` (amended by this spec), `2026-12-02-overlord-delegated-rulings-design.md`,
`2026-11-19-flows-design.md`

## In short

The operator asked for four things on 2026-12-08: to install any skill or plugin into the kit and give it to any kind
of session on every project; to manage the whole kit as one JSON that can be copied, edited and pasted back, instead of
button by button; to let the Overlord change and tune kits per kind of session and work; and to have this programme's
coordinator bound to its programme again. Today none of the four is possible (§1, measured).

This spec decides:
- **First, the binding (§2).** When the operator accepts a degraded renewal, or hands a programme to a session, the
  binding takes that session's current conversation. This ships first, as its own pull request, because `kit` cannot
  open a run until it lands.
- **Installing (§3).** The console gets **Install a package**: a GitHub repository, a marketplace plugin or a
  marketplace, pinned to a commit. It rides the test box capture the Kit design already chose (K14).
- **The kit as JSON (§4).** One document holds the sources, the packages and the role and project layers. The operator
  edits it in the console's **Edit as JSON** box or applies a file with `overlord kit apply`, sees what changes, and
  confirms once.
- **The Overlord (§5).** Tuning a layer becomes a kind of act the operator can entrust to the Overlord, through the
  delegated-rulings mechanism that already gates its acts. Installing, trusting a new source, a package that carries a
  hook, and the Overlord's own layer are done from the Overlord's chat too, but only on the operator's command: the
  server shows the exact act, and the operator confirms it with their passkey.

Check §5's boundary, §6's answer to "kinds of work", and the new done-conditions in §9.

## 1. Context

The Kit design (`2026-11-27-kit-design.md`) already says that installing is the operator's act and that anything may be
added (§10 and K15). The waves built so far did not build it. This section records what stands, measured on `main` on
2026-12-08 by reading the source.

| What the operator wants | What stands today | Footing |
|---|---|---|
| Install a new skill or plugin | The store holds only what the account homes held at the seed. Its doors are the seed, a layer edit (it picks stored packages only) and a source's trust switch. Nothing adds a package | Measured: `server/src/kit/routes.ts` |
| Give it to sessions on every project | Kit launches are held on Shadow until wave 24 (the package store) lands, so the homes' own set still loads | Measured: the ledger, item 979 |
| Edit the whole kit at once | The Kit screen edits one layer or one source at a time | Measured: `pwa/src/kit/KitScreen.tsx` |
| The Overlord tunes kits | The Kit design's §9 forbids any session to widen a kit, install or trust; the Overlord is a session | Sourced: kit design §9 and §10 |
| This session coordinates `kit` | The programme's binding holds the conversation from before the renewal of 2026-12-07, so every coordinator call answers `not-your-programme` | Measured: 403 on 2026-12-08 |

*Table 1. The gap between what the operator asked for and what `main` does.*

## 2. First: a renewed coordinator keeps its programme

A programme is bound to its coordinator's session id and that session's conversation id. A renewal starts a new
conversation under the same session id. When the renewal of generation 20 was marked degraded (item 963), nothing moved
the binding to the new conversation. The console offers nothing that moves it either:

- the programme header's Resume only un-pauses a paused programme;
- the runs' Resume shows only when the coordinator reads gone, and this one reads live;
- the hand-over door (`POST /api/programmes/:slug/coordinator`) has no button in the console;
- handed to the same session id, it keeps the old conversation on purpose (`reclaimProgrammeInTx` in
  `server/src/coord/store.ts`: re-naming the current coordinator never changes its incarnation).

```mermaid
flowchart LR
  A["Renewal of a coordinator<br/>new conversation, same session id"] --> B{"Did it pass<br/>its probes?"}
  B -- "yes" --> C["Binding moves<br/>to the new conversation"]
  B -- "no: degraded item" --> D{"Operator ticks<br/>the item"}
  D -- "today" --> E["Binding stays on the old one<br/>every call: not-your-programme"]
  D -- "this spec" --> C
```
*Figure 1. Where the binding goes after a renewal, today and with this spec.*

The fix:

| # | Change | Why |
|---|---|---|
| B1 | Ticking a degraded-renewal item rebinds the session's programmes to the conversation the registry reads for that session now, in the tick's own transaction, with a `coordinator` event naming the item | The tick is the operator saying "this is the session"; it is the one act they already have |
| B2 | A hand-over to the same session id takes the heir's current conversation when the bound one is no longer that session's live conversation | Repairs the door the console will call |
| B3 | The programme header gets **Hand over**, behind the step-up the door already asks, listing live sessions; the default is the current coordinator's own id | The operator needs a button, not a request to a session |

*Table 2. The binding fix. It ships as its own pull request, ahead of every wave below.*

A conversation the registry no longer names for the session is never bound: B1 and B2 read the registry fresh and refuse
when it is unreadable.

## 3. Installing any package

The operator installs a package from the console. The test box fetches and checks it, as K14 already decided, and the
existing capture delivery copies it to the fleet box: there is still no download path on the fleet box.

```mermaid
flowchart LR
  O["Operator: Install a package<br/>repo, marketplace or plugin"] --> T["Test box fetches<br/>and pins a commit"]
  T --> C["Check: manifest, what it brings,<br/>hooks, scripts, size"]
  C --> S["Confirm screen<br/>hook warning, new source notice"]
  S --> St["Store holds it<br/>name@version"]
  St --> L["A layer names it<br/>role or project"]
  L --> N["Sessions get it<br/>at their next launch"]
```
*Figure 2. Installing a package, from the operator's request to a session's next launch.*

- **Where from.** A GitHub repository (with an optional path to a skill folder inside it), a plugin in a marketplace, or
  a whole marketplace. A plain skill folder becomes a package with one skill, so a repository that is only a skill
  needs no repackaging.
- **Pinned.** Every package is stored at a commit, never a branch. An update is a new version, captured and checked the
  same way, and rolled at each session's next launch (K10).
- **Trust.** A package from a source not yet trusted shows the notice K15 describes, with an offer to trust it; that is
  the step-up.
- **What it brings.** The confirm screen lists skills, agents, hooks, MCP servers and scripts. A hook gets a warning
  line, because a hook runs in every session that has the package.
- **Who.** The operator, from the console or `overlord kit apply` (§4), or the Overlord on the operator's command (§5):
  the operator asks in the Overlord's chat, and confirms the exact install with their passkey. No other session installs.

## 4. The kit as one JSON

The kit's whole setup reads and writes as one document. It is a view over the one store, not a second store: applying
it runs the same deciders as the buttons, so a widening still takes the step-up and the Overlord's hook refusal still
fires.

```json
{
  "version": 1,
  "sources": [
    { "name": "claude-plugins-official", "trusted": true },
    { "name": "github:owner/repo", "trusted": true }
  ],
  "packages": [
    { "name": "ui-design", "from": "github:owner/repo", "path": ".claude/skills/ui-design", "commit": "3f2a…" }
  ],
  "layers": {
    "role": { "worker": ["ccrc", "ui-design"], "reviewer": ["ccrc", "ui-design"], "coordinator": ["ccrc"] },
    "project": { "project-a": ["project-a-tools"] }
  }
}
```
*Example 1. The kit as JSON. A package line that is not in the store yet is an install, as in §3.*

- **In the console:** **Edit as JSON** shows the current document. The operator edits it or pastes a new one, presses
  **Preview**, sees each change in plain words (added, removed, newly trusted, a hook), and confirms once.
- **From a terminal:** `overlord kit show` prints it; `overlord kit apply <file>` previews, asks, then applies. Like
  `overlord auth on`, it is the operator's: it refuses inside a Claude Code session.
- **One writer.** The document's apply is one door, `PUT /api/kit/document`, session-gated, with the step-up when the
  change widens. It joins the Kit door census.
- **Stale edits are refused.** The document carries the store's digest; an apply against a store that moved since it was
  read is refused with the current one, so two edits never silently overwrite each other.
- **No file sessions can write.** The document lives in the store, never in a repository or under the ccrc home where a
  session could edit it, because a session must never widen its own kit.

## 5. The Overlord tunes kits

Tuning a layer becomes an act the operator can entrust to the Overlord, through the delegated-rulings mechanism the
Overlord already acts under: each act is journalled, shown on its card, and can be overturned. What it may not do on
its own, it still does from its chat, on the operator's command (below), so the operator never has to redo it by hand.

| Act | The Overlord | Why |
|---|---|---|
| Add a stored package, from a trusted source and with no hook, to a role or project layer | Entrustable | Undone by setting it back; nothing new enters the fleet |
| Remove a package from a role or project layer | Entrustable | Narrows; `ccrc` itself cannot be removed (K12) |
| Install a new package | On your command | New code enters the fleet |
| Trust a source | On your command | Widens what can ever be installed |
| Add a package that carries, or may carry, a hook | On your command | A hook can approve what a guard denies |
| Change the Overlord's own layer | On your command | The Overlord never equips itself unasked |

*Table 3. What the Overlord may do to a kit. Agreed by the operator on 2026-12-08: the entrustable rows need no passkey
each time, and the rest are on the operator's command.*

**On your command** is the Overlord design's command (its H8), applied to kit acts:
- **The Overlord prepares the act in its chat** (for example, "install this plugin and give it to workers") and files it
  as a proposal. It cannot carry the act out yet.
- **The server renders exactly what will happen** on a card in the Overlord's chat and on Waiting on you: the package, the
  pinned commit, what it brings (skills, agents, hooks, MCP servers, scripts), the source and whether it is new, and the
  layers it joins. A hook gets the same warning line as §3. The Overlord's own words on the card are drawn inert.
- **The operator confirms it with their passkey** (the account gate's step-up). The confirmation binds a hash of what
  the card showed, so the act cannot differ from what was confirmed. It lasts 15 minutes and is spent once.
- **Then the Overlord carries it out** through the same door the console uses (§3, §4), journalled as the operator's
  commanded act, and undone like any other change.

The command mechanism is designed for the Overlord's wave W3 and is not on `main` yet (measured 2026-12-08: no
`/api/overlord/commands` route). Wave 27 builds the command's kit rows itself (the operator, 2026-12-08), to the Overlord
design's H8 so W3 can take them over unchanged; §9.

A change reaches a session at its next launch, or when the operator presses Apply now: the pin (K8) is unchanged, so a
running session's tools never change under it.

## 6. Kinds of work

The operator asked for kits per kind of session and per kind of work. A kind of session is already a role layer. A kind
of work has no layer of its own, and the Kit design's layers (K2, agreed) are role, project and flow.

| Option | What it means | Verdict |
|---|---|---|
| A flow's `requires` | A flow already describes a kind of work, and wave 6 joins its `requires` into the kit | Proposed: no new layer |
| A fourth layer, the work kind | A new key on every launch, chosen per run | Rejected unless you want it: it reopens K2 |
| The project layer | Per project, not per kind of work | Kept for what it is |

*Table 4. How a kind of work gets its own packages.*

## 7. Changes to the Kit design

This spec amends `2026-11-27-kit-design.md`:

- **§9, anti-goals.** "A session can widen its own kit, install a package, trust a source or read a stored credential"
  becomes: "a session can widen its own kit, install a package, trust a source or read a stored credential, except the
  Overlord's acts in this spec's table 3: the entrusted layer acts, and the rest only on the operator's passkey-confirmed
  command."
- **§10, who acts.** Adds the JSON document's door and `overlord kit apply` to the operator's acts, and the Overlord's
  entrusted layer acts and its commanded acts.
- **§3, decisions.** Adds K18 to K21 (§8 below).

## 8. Decisions

| Id | Decision | Options | Choice | Status |
|---|---|---|---|---|
| K18 | Rebinding after a degraded renewal | operator hand-over only; the tick rebinds; both | Both (B1 to B3) | Proposed |
| K19 | How a package is installed | a fleet box download; the test box capture | The test box capture, pinned to a commit (K14) | Proposed |
| K20 | The kit as text | a file sessions can edit; one store with a JSON view | One store, one JSON door, the operator's only | Proposed |
| K21 | The Overlord and kits | none; propose only; entrusted layer acts; acts on command | Entrusted layer acts, and every other kit act on the operator's passkey-confirmed command (table 3) | Agreed 2026-12-08 |

*Table 5. This spec's decisions.*

## 9. Waves

Numbers follow the Kit ledger's waves table.

| Wave | What | Waits on |
|---|---|---|
| B | The binding fix (§2), its own pull request | Nothing |
| 25 | Install a package: the door, the test box fetch and check, the confirm screen | Wave 24, the package store |
| 26 | The kit as JSON: the document door, Edit as JSON, `overlord kit show` and `apply` | Wave 25 |
| 27 | The Overlord's kit acts: the entrust table rows, the command's kit rows (built here, to H8), the journal, Overturn | Wave 26 |

*Table 6. The new waves. Wave 16 onwards (Flows) runs beside them as before.*

The first package to go through wave 25 is the third-party UI design skill the operator named on 2026-12-08, given to
the worker and reviewer roles. Coordinators do not do UI work, so it stays out of their layer.

New done-conditions, for the operator to ratify:
1. The operator can install any skill or plugin from a GitHub repository or a marketplace and give it to any role or
   project, and it reaches those sessions on every project.
2. The operator can read and replace the whole kit as one JSON, by pasting it in the console or applying a file.
3. The Overlord changes role and project layers within what the operator entrusts, and installs, trusts or adds a
   hook-bearing package from its chat once the operator confirms the exact act with their passkey; every change is
   journalled and can be overturned.

## 10. Where things stand

**Agreed**
- The operator's steer of 2026-12-08: install any skill or plugin, kits as copy-and-paste JSON, the Overlord tunes kits,
  and this programme's coordinator bound again.
- The operator's steer of 2026-12-08, on §5: installing, trusting a source, a hook-bearing package and the Overlord's own
  layer are done inside the Overlord's session, each confirmed by the operator's passkey on the exact act, never by hand.
- Table 3 (2026-12-08): the two entrustable rows need no passkey each time. K21 agreed.
- Wave 27 builds the command's kit rows in this programme (2026-12-08).
- Fix B is built now, as its own pull request (2026-12-08).

**Waiting on you**
- Table 4: a kind of work through a flow's `requires`, or a fourth layer.
- K18 to K20.
- The three new done-conditions (§9).

**Later**
- Signed packages shown as verified (K15's second half).
- Another harness's package parts.
