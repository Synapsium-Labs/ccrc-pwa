# Kit wave 7: Flows waves 1 and 1b landed on main

**Task note** · 2026-11-30 · Run 4434 · Plan: `docs/superpowers/plans/2026-11-19-flows-w1.md` ·
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§1 wave 1, §7, §8, §9, §14.1)

## In short

The built Flows waves 1 and 1b (draft #3082, branch `flows-w1`, 13 commits) are merged onto main's tip of 2026-11-30 on
this workspace's branch, with every conflict resolved as source. coord.db's Flows tables take migration **145**. The branch
is brought up to today's rules: the auth gate's counts, the box-token census with CLAUDE.md's sentence checked in both
directions (Kit's precedent), the writers map, and the context map. A browser test of the Flows screen is added. Nothing
executes a flow: wave 1 is definitions, the store, the doors, the editor and sharing only. This PR supersedes #3082 and
carries its commits; #3082 and the PRs stacked on it (#3112 to #3116) are untouched.

## 1. What was merged

`origin/flows-w1` at `ce195b411c` (13 commits, from `ce376bb68d` "flow definitions, their store, doors and editor" to the
ledger commit numbering D-8885 to D-8898) into this branch, which sat at main `1d089beb23`. Main had moved 218 commits
since the stack's last rebase (2026-11-24). Main had not moved again before the push, so the second merge the brief names
(`origin/main` after `flows-w1`) was empty.

## 2. Conflicts and how each was resolved

| File | Main's side | Flows' side | Resolution |
|---|---|---|---|
| `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` | C5 gained the provider-retry files and the landing-line files; C6 gained `coord/labelCard*.ts` and `labels/**`; C12 is now Kit | `flows/**` in C5, server and pwa columns (D-8885) | Main's C5 and C6 rows, with `flows/**` added to both C5 columns. Flows stays in C5: C12 is Kit's id now, and D-8885 placed Flows in C5 anyway. |
| `pwa/src/skins/refined/AppBar.tsx` | imports `PlaceDoor` (Docs tab rule, desktop polish wave 174) | imports `refinedDeskPlaces` | Both imports. |
| `pwa/test/app-lazy.test.tsx` | `./kit/KitScreen` lazy | `./flows/FlowsScreen` lazy | Both entries. |
| `pwa/test/instrument-shell.test.tsx` | `'Docs, opens in a new tab'` in the desk doors | `'Flows'` added, `'Docs'` | Flows added after Runs; main's Docs name kept. |
| `server/src/auth/gate.ts` | 358 routes | 308 | **365** (358 + the seven Flows doors). |
| `server/test/auth-gate.test.ts` | the counts to 361, Kit's six routes | the counts to 311, the Flows seven | Main's history kept, one new paragraph: 368 scanned, HTTP half 358 -> 365, gated 233 -> 240, exempt-HTTP stays 125; the two derived comment counts 365. |
| `server/src/coord/schema.ts` | entries 124 to 144 (144: Kit W2's `kit-launch` row) | its `flows` entry at 124 | Main's entries kept; the Flows entry moved to the end as **145**, its header and re-measure note rewritten (it must print 144 before the entry counts). |
| `server/test/coord-db.test.ts` | 144, entries 123 to 143 described | 124, its entry | 145, and `MIGRATIONS[144]` (flows and flow_versions) after main's list, in both count blocks. |
| `server/test/run-close-switch.test.ts` | reopen replays 54 through 143, the drops to 143 | "seventy-one (54 through 124)" | Main's drops kept, the Flows drop line kept; the comment names 144 (the `kit-launch` row, gone with `lane_arm_settings`) and 145 (the Flows tables). |
| `server/test/single-definition/writers-map.test.ts` | the Overlord tables to `overlord_act_heads`, the lifecycle writers | `flows`, `flow_versions` and their writers | Both: main's list then the two Flows tables; both writer maps. |
| `server/test/box-token-census.test.ts` | the frames read describe and Kit's census describe | the Flows census describe | Both describes, Kit's closed with its own tail; the Flows one brought up to Kit's (§4). |

Auto-merged with no conflict and checked by the suites below: `pwa/src/app.tsx`, `pwa/src/lib/places.ts`,
`pwa/src/lib/routes.ts`, `pwa/src/lib/api.ts`, `server/src/server.ts`, `server/src/coord/store.ts`, the rings data
(`fastify-l4.data.ts`), `secret-mask.test.ts`, and the pwa shell and census tests.

## 3. The migration number

**145.** Measured on `origin/main` (`1d089beb23`) before the push: `grep -c '^  // ── [0-9]*: user_version'` on main's
`server/src/coord/schema.ts` prints 144, so the Flows entry is the 145th. No other Kit wave adds a migration now (the
brief). Linear hierarchy wave 9 (run 4388) asked to append its own entry after this one, as 146, re-measured before its
own push; answered yes.

## 4. Rules the branch was brought up to

- **The auth gate's table.** The seven Flows doors are session-gated and NOT EXEMPT, so `gate.ts`'s EXEMPT table owes
  them no row; the route counts in `gate.ts` and `auth-gate.test.ts` are re-derived over main's 358 HTTP routes.
- **The box-token census and CLAUDE.md, both directions.** #3082's census said CLAUDE.md "owes them no sentence". Kit's
  doors have since set the standard for session-only doors outside the coordination-write counts: CLAUDE.md's box-token
  bullet names each door by method and path, and the census checks it. CLAUDE.md now carries the Flows sentence after
  Kit's, and the Flows describe gains the CLAUDE.md case (every `/api/flows` door in the bullet equals what
  `flows/routes.ts` registers), an anti-vacuity count, and a directory listing of `server/src/flows/` so every file there
  is checked for a box-token call (it read `routes.ts` alone before).
- **Single definition and the writers map.** `flows` and `flow_versions` are in `TABLES`, one writer file
  (`server/src/flows/flowsStore.ts`) each.
- **Rings, contexts, anchors, growth.** The context map row above; `flows/routes.ts` was already in the L4 Fastify table.
  `rings/*`, `anchors`, `growth-check`, `growth-caps`, `ownership`, `topology-clean`, `citations`, `dtbd` and
  `deviation-refs` are green with no further change.
- **A guard that goes red when deleted.** The new CLAUDE.md case reds when the sentence is deleted (the bullet then names
  no `/api/flows` door, which is not the registered set) and when a door is added to `routes.ts` without it.
- **The console in a real browser.** `pwa/browser/flows-screen.browser.test.ts` (new): at 390 and 1440, the list and the
  editor load from fixtures, every outline step is inside the page, a step opens in the inspector, Publish sends one POST
  and shows the version, and nothing scrolls sideways. At 1440 the Refined bar draws Flows as the current tab.

## 5. Known limits

- **The Flows writes do not ask the account gate.** Create, Save draft, Publish and Delete are session-gated when armed
  and work while sign-in is dark; newer operator doors (Kit's writes among them) ask the account gate, with a step-up for a
  widening. Nothing executes a flow in this wave, so a published version changes nothing yet. Follow-up
  `flows-doors-account-gate` in this programme's `flows-built` epic: the writes ask the account gate, and Publish a
  step-up, before a published version governs a programme.
- **The server tests' typecheck did not run here.** `tsc -p test/tsconfig.tests.json` was killed by the test slice's
  6 GB memory cap three times (once alone in the slice). The server source typecheck, the pwa typecheck and build, and
  every suite named below passed; CI's typecheck job is the arbiter.
- **The instrument shell's Docs door name.** Run 4416 (Docs wave 73) changes `'Docs, opens in a new tab'` to `'Docs'` in
  the same list; whichever PR lands second takes the other's form there.
- **The diagram scrolls inside its own box at a desk.** A flow wider than the editor's column scrolls within the diagram's
  frame, by design until the canvas wave (D-8888).

## 6. Proof run on this branch

Every run through `ccrc test`. Server: `flows-model`, `flows-routes`, `auth-gate`, `box-token-census`, `coord-db`,
`run-close-switch`, `single-definition/writers-map`, `secret-mask` (948 passed); `rings/*`, `anchors`, `growth-check`,
`growth-caps`, `deviation-refs`, `dtbd`, `ownership`, `topology-clean`, `citations`, `single-definition/*` (2094 passed;
three 20 s timeouts under load, `topology-clean`, `advance-switches` and `docs-ring`, each green alone: load flakes);
`tsc --noEmit` on the server source. pwa: the Flows, shell, places, census and palette tests (13 files, 631 passed),
`npm run build` (typecheck and bundle). Browser: `flows-screen`, `refined-bar`, `instrument-bar` (all green).

## 7. The first fast run, and its fix round

The first pull request run on `5cf595e5d0` failed three tests my local runs had not covered, each a list that main added
after the stack's last rebase and that the Flows tab or migration now extends:

- `server/test/limit-samples-store.test.ts`: its rewind to the version before limit samples now also drops `flows` and
  `flow_versions` (migration 145) and counts twenty entries back.
- `server/test/sim/homeSets.ts` (read by `sim/mutation-floors.test.ts`, the `deskPlacesFor` floor): the desk cases read
  a `DESK` list with Flows after Runs; the phone's `TODAY` list is unchanged, since Flows is never on the phone bar.
- `pwa/test/fleet-characterization.test.tsx` (claimed by run 4395, whose holder agreed to the two lines first): the desk
  header and doors gain the Flows tab after Runs. Run 4395's branch changes the same header line (the mark); the second to
  land takes the union of both.

The `horkos` check (not required) blocks on two structural reasons this PR cannot fix by itself: `pr1-files-invalid` (a
PR that adds a spec may hold nothing else; #3082 carried the spec with its code) and `rules-mixed` (CLAUDE.md changes
beside code; the census sentence is checked by the census in the same PR). Both would need the PR split, which is the
coordinator's call. Its `proof-not-built` reasons are the usual ones.

## 8. Peers

Packets went to the three holders of claimed files before the push, with the full diff against main: run 4395
(rebrand phase 1: the app bar, places, five pwa tests, the coordination store), run 4416 (Docs wave 73: `app.tsx`,
`control-census.test.ts`) and run 4428 (Kit wave 5: CLAUDE.md). Each answered: carry the hunks as sent.
