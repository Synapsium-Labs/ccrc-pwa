# Overview card goals (desktop polish wave 233)

Task note for the plan `docs/superpowers/plans/2026-12-05-overview-card-goals.md`. Spec:
`2026-11-29-session-overview-card-design.md`, section 2.8, "Programme lists its goals".

## State

- Built and proved the row decisions, the link address, the read and the rows, each red first. Main was absorbed once after
  Browser tools and the Overview acts landed; the rows, rounding and links passed all 63 checks on the merged tree.
- In the real Programme section the placement tests first found the old Goals button and no rows. After placement all
  220 checks passed with no type errors, including the coordination line before the rows and the read bound by the fold.
- After both card claims read released, the placement took `pwa/src/session/{sessionHeaderView.ts,SessionDetails.tsx,chat.css}`,
  `pwa/src/inspector/{ProgrammeSection.tsx,overviewWords.ts,overview.css}`, `pwa/test/{header.test.tsx,session-header-view.test.ts,
  overview-sections.test.tsx,skin-switch.test.tsx,coordinator-badge.test.tsx,control-census.test.ts,tap-targets.test.tsx}` and
  `pwa/browser/{one-waiting-page.browser.test.ts,overview-card.browser.test.ts}`. The held switch, account and shared test
  host paths did not change.
- Scratch mutation pass before placement: 29 of 29 mutants killed across the row and section rules, the goal link and
  the rounding.
- Red first for the row layout, touch target and hover text. The focused control and layout checks passed 157 checks;
  the contrast gate passed all 388. The shape, skin-axis and browser build guards passed all 33.
- The full Overview card, phone Overview, Waiting on you, session header, session polish and session panel wording browser
  files passed all 338 checks. The card cases measured the 44 px touch floor at 390, no sideways scroll at 390 or 1280,
  both skins in Light and Phosphor, and anchored and unanchored Docs drawer arrivals. Before and after images were captured
  for all eight combinations.
- Six browser regression files were still unverified at push. Both attempts to start the next production browser run
  stopped before any cases ran, with an out-of-memory kill reported by the shared test runner each time. The draft push
  was approved without that local proof. A skipped CI test step does not count as a pass.
- All four Chrome test steps passed on the first full CI run. That run was red because the new Work map link repeated
  the existing fold button's exact class list. The link now has a distinct class and keeps the shared alignment and tap
  styling. The local markup and control censuses passed all 25 checks with a diagnostic timeout after their default
  five-second limits expired. Goal rows and tap targets passed at the default limit. A repeat of the contrast gate
  did not finish in the local runner's command window; the proposed fix changes no contrast declarations.
- The case-only module clash guard caught `GoalRows.tsx` and `goalRows.ts`. Renaming the pure module to `goalRowsWords.ts`
  removed the clash without changing the policy. The guard and four focused files then passed all 240 checks; the PWA
  typecheck, PWA scope guards and delegation and hibernation censuses also passed.

## For the ledger

- **The card's one new read.** The session screen now asks the programme's plan read (`GET /api/programmes/:slug/plan`, the
  same read and hook as the programme screen's Work map), and this is the only new read the card makes. It is asked only
  while the card's Programme section is open and the session has a programme: once on arrival or unfold, and once more each
  time the plan key moves (the programme's runs or items). A folded section asks nothing. No new route or client call.
- The Goals door leaves the card and the code; the goal rows replace it. Past four rows, "See all" links the programme
  screen, which opens on its Work map tab.
- The Work map's bars read 29 of 100 as 28% (a floor of `n / m × 100`). The peer packet to wave 235 landed `percentDown`
  in `workTreeWords.ts`, rounding on `n × 100 / m`. The goal rows use that same function; the temporary copy was removed.
