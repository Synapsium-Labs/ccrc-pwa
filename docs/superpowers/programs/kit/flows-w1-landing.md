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
- **Deleting a flow deletes its published versions.** `DELETE /api/flows/:id` removes the flow with every version, because
  nothing pins a flow in wave 1. The Versions section says so ("a published version never changes, and deleting the flow
  deletes its versions with it"), and so does spec §7. Wave 2 adds the refusal: a flow a programme pins cannot be deleted.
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

## 8. Fix round 1 (review 4445, the coordinator's rulings)

Review run 4445 read `268832c813` in full and found nothing critical. The rulings and what was done for each:

1. **F1, F2, F3 and F6, a case per check.** `server/test/flows-model.test.ts` gains "validateFlow: each check alone": every
   case trips one check and asserts the whole answer is that one problem, by rule and by message. Covered: the id format and
   the duplicate id (rule 1), the mid-wave start with every block still reachable (rule 1), the outcome-name format and an
   outcome named twice (rule 2), the step order (rule 3, both a step and the end's arm), a step named off a protocol block
   (rule 4), a check named off a gate block (rule 5), the 60-block cap and the flow's title (rule 7), and the three checks
   below. **Measured:** fourteen mutants of `shared/flows.ts`, each deleting one check (its condition made `false`), built in a
   scratch copy outside the tree and run against the file: each is killed by its own named case and by no other, except the
   order check, which both rule 3 cases kill; the unmutated copy passes. The tree's `shared/flows.ts` was never mutated.
2. **F4, typing during a save.** `save` sets only `saved`, through a functional update, so text typed while the request is in
   flight stays and stays marked unsaved; after a publish the screen reads the flow again and keeps the document being edited.
   `flows-screen.test.tsx` holds it for Save draft and for Publish (a held request, typing, then its answer). **Measured:** both
   cases red with the old `setState({ ...state, saved })` put back, green restored.
3. **F5, D-9209.** Refined's desk bar leaves Flows off below 1200 px in both arms (`refinedDeskPlaces`); the default bar at
   900 to 1199 keeps main's five uncrowded tabs, and Flows is a tab from 1200. The refined-shell case moved to 1280 is back at
   900; `phone-bar.test.tsx`'s no-Overlord row is back to five uncrowded tabs at 1100, and it pins Flows on the bar from 1200
   only, in both arms (red against the old `refinedDeskPlaces`, measured); `refined-shell.test.tsx` adds a case measuring
   Flows off at 900 and 1199 and on at 1280; `places.test.ts` and the browser bar file count five tabs below 1200 and six
   from 1200. D-9209 is defined in the plan; spec §9 has its sentence. Run 4395 agreed to the hunks in its claimed files
   (`places.ts`, AppBar's comment, `places.test.ts`, `refined-shell.test.tsx`) first.
4. **F9 and F12, to the spec.** `validateFlow` refuses the operator's role on anything but an approval gate, and a prompt on a
   gate (rule 5, spec §4 now says so); `setBlock` gives a block that stops being an approval gate the coordinator's role, and
   drops a prompt when a block becomes a gate. ccrc@1 and the skeleton still validate.
5. **F13, D-9210.** Rule 7 bounds a block's `at.x` and `at.y` to 0 through 10000 (`FLOW_LIMITS.canvas`). An import outside it
   is refused with the rule's message (`flows-routes.test.ts`, a new case). D-9210 is defined in the plan; spec §4 rule 7
   has the bound.
6. **F7 and F8, tests that can fail.** The diagram case compares the two arrows' parsed points, one against the other
   reversed (red with the lane offset set to 0, measured); the screen case selects the dispatch row by the title its name
   starts with and checks the new step sits between the dispatch and the wave-done.
7. **F10, F11 and F14, the documents follow the code.** Spec §7 names the migration's columns and the store file, §6 names
   `server/src/flows/templates.ts`; the plan's Outcome lists `box-token-census` and `dtbd` under server.
8. **Delete.** Known limit above; the Versions section's words say it.
9. **The account gate.** Stands as a known limit with its follow-up. CLAUDE.md's Flows sentence now says the four writes
   also work while sign-in is dark; the seven door names are unchanged and the census is green both ways. Run 4428 agreed
   to the hunk first.

After the round's push, main took #3877 (`ee1c6ce644`, the Docs reader's in-tab links), and the coordinator's conflict-sync
named one conflict, `pwa/test/instrument-shell.test.tsx`: merged that commit, taking #3877's Docs door name (`Docs`, its
word alone) and keeping the Flows entry after Runs; the fleet characterization and the control census merged clean, and
main still ends at 144 migrations, so 145 stands.

Not this PR's: horkos's structural reasons (the coordinator ruled to land as one PR) and the carried commits' author
metadata (the queue squashes).

## 9. Peers

Packets went to the three holders of claimed files before the push, with the full diff against main: run 4395
(rebrand phase 1: the app bar, places, five pwa tests, the coordination store), run 4416 (Docs wave 73: `app.tsx`,
`control-census.test.ts`) and run 4428 (Kit wave 5: CLAUDE.md). Each answered: carry the hunks as sent.
