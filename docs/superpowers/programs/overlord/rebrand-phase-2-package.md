# The rebrand to Overlord, phase 2, step B1: the ui package's new name

Run 4510 built step B1 of phase 2 of `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`: the `@ccrc/ui` row of
section 4.1 and the package half of section 6's phase 2 row. The design system is now `@overlord/ui`, and pwa keeps its
former name as a second link to the same folder until B2. The prose half of phase 2 is run 4512's, in its own pull request,
and this branch touches no prose. The coordinator ruled the shape (call 2503): the new name beside the old, then B2
removes the old one.

No deviation number was allocated, so each departure has a slug, and the coordinator mints its number when it folds this
note into the ledger.

This piece adds no dependence on the coding harness: it changes one package name the product owns, its two lockfiles,
and the tests and configs that read that name.

## What the build made

| Ruling | Where it lives now |
|---|---|
| ui's package name becomes the design's new name | `ui/package.json` and `ui/package-lock.json`: `@overlord/ui` |
| pwa keeps the former name as a second link to the same folder | `pwa/package.json` holds `"@ccrc/ui": "file:../ui"` and `"@overlord/ui": "file:../ui"`; `pwa/package-lock.json` holds both links and names the folder `@overlord/ui`. `npm ci` installs both lockfiles unchanged |
| One module instance, measured in a test | `pwa/test/ui-package-names.test.ts`: every name is a pwa dependency on `file:../ui` and no other dependency is; each installed name is a link to ui's folder; and every name, imported through vitest's resolver, gives back the same module object (`toBe`), its `THEMES` the same array |
| The guards read the names from one list derived from `ui/package.json` | `pwa/ui-package.ts`: `UI_PACKAGE` is `ui/package.json`'s name; `UI_PACKAGE_NAMES` is that name first, then every other pwa dependency key whose value is `file:../ui`; `isUiPackage(spec)` asks the list. It throws if pwa does not link the folder under the name of record. It is node-only: configs and tests import it, `pwa/src` never does |
| Every other fixed spelling of the name is found and moved to that list | The six readers below |
| The sweep: only files no open PR touches and no live claim holds | 513 files swept, 134 left for B2 (the list is below), and one swept line plus one file put back for a pin (below) |

The readers that keyed on the name as a literal, each now on the list:

| Reader | What a stale literal did | Its new case |
|---|---|---|
| `pwa/test/hook-class-collision.test.ts#wearers` | Failed open: no import read as the design system's, so every wearer was `app:` and no collision could show | A case per name, and one under the name of record |
| `pwa/test/reader-policy.test.ts` (`ringBreaks`) | Failed open: a runtime import of the design system from `policy.ts`'s reach passed | The same, per name and for the name of record |
| `pwa/test/design-system-boundary.test.ts#uiImports` | Failed open: the matcher matched nothing, so a skin constant without its primitive passed | Per name, and a relative import is not one |
| `pwa/test/reader-appearance-source.test.ts` (`DESIGN_SYSTEM`) | Failed open for a blanket `export *` of the package, which reaches both catalogues | Per name |
| `server/test/rings/resolveVite.ts#resolveVite` | Failed closed: an edge under an unknown name landed nowhere, so no ring rule saw it | `server/test/rings/pwa-rings.test.ts`, per name and for the name of record |
| `pwa/vite.react-singleton.ts` (`inline`) | One name not inlined could load a second React through ui's tree | `pwa/test/react-singleton-pin.test.ts`: the inline list's names equal the list, the name of record among them |

## The mutation rows

One mutation, the one the ruling names: `pwa/ui-package.ts`'s list drops the name of record
(`[UI_PACKAGE, ...rest]` became `[...rest]`), so every reader knows only the former name. It was applied by a temporary
edit and reverted. The coordinator's mutation helper runs Python modules only (see `mutation-by-hand` below). The baseline
was green.

| Test file | Under the mutation |
|---|---|
| `pwa/test/hook-class-collision.test.ts` | 4 red of 12 |
| `pwa/test/reader-policy.test.ts` | 1 red of 79 |
| `pwa/test/design-system-boundary.test.ts` | 1 red of 16 |
| `pwa/test/reader-appearance-source.test.ts` | 1 red of 2009 |
| `pwa/test/react-singleton-pin.test.ts` | 1 red of 5 |
| `pwa/test/ui-package-names.test.ts` | 2 red of 4 |
| `server/test/rings/pwa-rings.test.ts` | 1 red of 12 |

## The sweep and its check

The sets were read at the start of the sweep. They came from the landing line (#3935 and #3936 pinned, #3931 ejected),
the 26 open pull requests' file lists and the 42 live claims on this project. A file that any open pull request touches or
any other session's claim holds was left out. Every swept file was claimed first (claims 8419 to 8435, 32 paths each, the
route's cap), and none was refused. Four Sonnet subagents at high effort, split by directory (`pwa/src` 254, `pwa/test`
155, `pwa/browser` 73, the rest 32), each did one Read and one Edit (`replace_all`, `@ccrc/ui` to `@overlord/ui`) per
file, with no sed and no script.

The check compares the working tree with the core commit. For each hunk it requires as many lines removed as added; that
each removed line names the old package; and that each added line, with the new name put back to the old one, equals its
removed line byte for byte. Its output on the first sweep:

```
files listed 514, changed 514, hunks 618, changed lines 630
lines changed beyond the package name: 0
changed files not on the list: 0 []
listed files still naming the old package: 0 []
listed files unchanged: 0 []
```

The pull request's first CI run found two pins the sweep had split (`pinned-pairs-split`, below). Each was put back, and
the check over the 513 files that remain swept now reads:

```
files listed 513, changed 513, hunks 616, changed lines 628
lines changed beyond the package name: 0
changed files not on the list: 0 []
listed files still naming the old package: 1 ['pwa/test/browser-dist.test.ts']
listed files unchanged: 0 []
```

The one file still naming the old package is deliberate: its line 226 pins the refusal text that `pwa/browser/app.ts`
writes, and `app.ts` is on B2's list, so the two move together in B2.

After B1, outside history, 122 import specifiers still name the old package and 469 name the new one.

## Departures, each by slug

- **`ui-package-two-names`**: for one transition, two names link one folder.
  - **The state:** pwa depends on ui under `@ccrc/ui` and under `@overlord/ui`, and every reader of the name holds both.
  - **Why it is legitimately different and not a parallel mechanism:** it is a transition with a fixed end. Each name is one
    link to the same folder, and `pwa/ui-package.ts` is the one list of names. B2 removes the former key from
    `pwa/package.json` and its lockfile once `git grep` counts zero old-name imports at main and in the open pull requests;
    the list then shrinks to one name, and no reader changes.
- **`core-files-in-open-prs`**: B1 edits five files that open pull requests also touch, because B1 cannot exist without
  them:
  - `ui/package.json` and `ui/package-lock.json` (#3933, a dependency bump);
  - `pwa/package.json` and `pwa/package-lock.json` (#3934, a dependency bump, and #2658 and #1610);
  - `pwa/test/hook-class-collision.test.ts` (#2658 and #1610), a guard the ruling names.

  The sweep's skip rule was kept for every other file.
- **`guards-beyond-the-two`**: the ruling named two guards. The search for every other fixed spelling found three more
  guards and one config, listed in the readers table above. All four are on the list now.
- **`mutation-by-hand`**: the coordinator's mutation helper loads Python modules only, so the mutation was a temporary Edit
  of `pwa/ui-package.ts`, then a revert by the same tool, with each reader run alone under it.
- **`pinned-pairs-split`**: the first CI run on the pull request was red in two pwa files. In each, the sweep had changed
  one side of a pin and left the other:
  - `pwa/test/browser-dist.test.ts` line 226 pins the refusal message `pwa/browser/app.ts` writes, and `app.ts` was left out
    (open PR #3113). The line is back to the old name, and it moves with `app.ts` in B2.
  - `pwa/test/older-server-render.test.tsx` pins the SHA-256 of `pwa/test/olderServerWorld.tsx`, the world its baseline was
    captured from, so the world's import line cannot change without a recapture. The file is back to its old bytes and is
    kept, like the capture beside it.

  The search for more pins of the same kinds found none in the swept set: no other test hashes a swept file's bytes, and
  Export strips the comments the sweep changed in `export.css`, so the Export golden is unmoved.
- **`note-path-package`**: the brief named `rebrand-phase-2.md` for this note before phase 2 split into two runs. It is
  `rebrand-phase-2-package.md` so that it cannot collide with run 4512's note.

## Fixed spellings that cannot read the list, and what keeps the old name

| Place | Why it is not on the list | When it moves |
|---|---|---|
| `.design-sync/config.json` `pkg` | It is JSON read by the design-sync converter. The sweep set it to the new name, which is ui's real name now. Its `globalName: CcrcUi` is an identifier and stays | Done |
| `.github/workflows/ci.yml` step names `Install @ccrc/ui` and `Typecheck @ccrc/ui`, and `server/test/ci-pipeline.test.ts`, which finds those steps by name | They are labels, and both files are in open pull requests (#2907, #2658) | B2, together |
| `server/test/build-release.test.ts` fixture `ui/package.json` names | Fixture data the builder does not key on, and the file is in open pull requests (#2907, #1611) | B2 |
| `pwa/generated/reviewLabFixture.ts` header and its pin in `pwa/test/review-lab-fixture.test.tsx` | A generated file whose header is pinned; they move together, by regenerating | B2 |
| `pwa/test/fixtures/older-server/render-3ce530dad.json` | A recorded capture's description: history | Never |
| `pwa/test/olderServerWorld.tsx` | Its bytes are hashed into that capture's record by `older-server-render.test.tsx`, so it changes only with a recapture | With a recapture, if ever |
| `pwa/test/browser-dist.test.ts` line 226 | It pins the refusal text `pwa/browser/app.ts` writes | B2, with `app.ts` |
| `docs/superpowers/**` (96 files) | History stays as written | Never |

## B2's list: the files left out, and why

134 files. Each still names the old package and works through the second link. "Open PR" names every open pull request
that touched the file when the sets were read; "claim" names the claim and its holder.

| File | Left out because |
|---|---|
| `.github/dependabot.yml` | open PR #2658 |
| `.github/workflows/ci.yml` | open PR #2907 |
| `CLAUDE.md` | open PR #3936,#3913,#3270,#3269,#3114,#3113 |
| `CONTRIBUTING.md` | open PR #3270,#3269 |
| `README.md` | open PR #3270,#3269,#3114,#3113,#1611 |
| `deploy/deploy.sh` | open PR #2658,#1611 |
| `install.sh` | open PR #1611 |
| `pwa/browser/account-knob.browser.test.ts` | open PR #3113 |
| `pwa/browser/account-pool-unavailable.browser.test.ts` | open PR #3113 |
| `pwa/browser/accounts-cards.browser.test.ts` | open PR #3113 |
| `pwa/browser/accounts-open.browser.test.ts` | open PR #3113 |
| `pwa/browser/accounts-openrouter-card.browser.test.ts` | open PR #3113 |
| `pwa/browser/add-project-sheet.browser.test.ts` | open PR #3113 |
| `pwa/browser/app.ts` | open PR #3113 |
| `pwa/browser/archive-unowned.browser.test.ts` | open PR #3113 |
| `pwa/browser/ask-inline.browser.test.ts` | open PR #3113 |
| `pwa/browser/auth-resume.browser.test.ts` | open PR #3935,#3113 |
| `pwa/browser/backup-banner.browser.test.ts` | open PR #3113 |
| `pwa/browser/build-behind.browser.test.ts` | open PR #3113 |
| `pwa/browser/chat-width.browser.test.ts` | open PR #3935 |
| `pwa/browser/chatgpt-sheet.browser.test.ts` | open PR #3113 |
| `pwa/browser/confirm-focus.browser.test.ts` | open PR #3931 |
| `pwa/browser/connect-sheet.browser.test.ts` | open PR #3113 |
| `pwa/browser/content-focus-ring.browser.test.tsx` | open PR #3113 |
| `pwa/browser/delegation-rows.browser.test.ts` | open PR #3113 |
| `pwa/browser/disk-banner.browser.test.ts` | open PR #3113 |
| `pwa/browser/fleet-reconnecting.browser.test.ts` | open PR #3113 |
| `pwa/browser/fleet-toggle-row.browser.test.ts` | open PR #3113 |
| `pwa/browser/frame-cost.browser.test.ts` | open PR #3113 |
| `pwa/browser/goals-door-height.browser.test.ts` | open PR #3935 |
| `pwa/browser/helpers-rail.browser.test.ts` | open PR #3935 |
| `pwa/browser/home-root.browser.test.ts` | open PR #3113 |
| `pwa/browser/inspector-hide.browser.test.ts` | open PR #3935 |
| `pwa/browser/instrument-bar.browser.test.ts` | open PR #3113 |
| `pwa/browser/instrument-desk.browser.test.ts` | open PR #3935,#3113 |
| `pwa/browser/instrument-fab.browser.test.ts` | open PR #3113 |
| `pwa/browser/instrument-group-seen.browser.test.ts` | open PR #3113 |
| `pwa/browser/lanes-row.browser.test.ts` | open PR #3935,#3113 |
| `pwa/browser/lazy-screens.browser.test.tsx` | open PR #3113 |
| `pwa/browser/models-sheet.browser.test.ts` | open PR #3113 |
| `pwa/browser/move-sessions.browser.test.ts` | open PR #3113 |
| `pwa/browser/name-field.browser.test.tsx` | open PR #3113 |
| `pwa/browser/one-waiting-page.browser.test.ts` | open PR #3113 |
| `pwa/browser/overrides-in-force.browser.test.ts` | open PR #3113 |
| `pwa/browser/palette-search.browser.test.ts` | open PR #3113 |
| `pwa/browser/paste-chips.browser.test.ts` | open PR #3113 |
| `pwa/browser/phone-bar.browser.test.ts` | open PR #3113 |
| `pwa/browser/programme-box.browser.test.ts` | open PR #3113 |
| `pwa/browser/reauth-sheet.browser.test.ts` | open PR #3113 |
| `pwa/browser/refined-bar.browser.test.ts` | open PR #3113 |
| `pwa/browser/refined-phone.browser.test.ts` | open PR #3113 |
| `pwa/browser/remove-sheet.browser.test.ts` | open PR #3113 |
| `pwa/browser/role-fact.browser.test.ts` | open PR #3113 |
| `pwa/browser/row-fit.browser.test.ts` | open PR #3113 |
| `pwa/browser/session-header.browser.test.ts` | open PR #3935 |
| `pwa/browser/session-panel-words.browser.test.ts` | open PR #3935 |
| `pwa/browser/settings-diagnostics.browser.test.ts` | open PR #3931 |
| `pwa/browser/shadow-lanes-card.browser.test.ts` | open PR #3931 |
| `pwa/browser/sheet-desktop-arm.browser.test.tsx` | open PR #3113 |
| `pwa/browser/sheet-focus-ring.browser.test.tsx` | open PR #3113 |
| `pwa/browser/sheet-stack-hide.browser.test.ts` | open PR #3113 |
| `pwa/browser/sign-in-sheet.browser.test.ts` | open PR #3113 |
| `pwa/browser/single-readers.browser.test.ts` | open PR #3113 |
| `pwa/browser/testbox-builds.browser.test.ts` | open PR #3931 |
| `pwa/browser/testbox-card.browser.test.ts` | open PR #3931 |
| `pwa/browser/testbox-connect.browser.test.ts` | open PR #3931 |
| `pwa/browser/testbox-manage.browser.test.ts` | open PR #3931 |
| `pwa/browser/tool-activity.browser.test.ts` | open PR #3113 |
| `pwa/browser/tool-group-fit.browser.test.ts` | open PR #3113 |
| `pwa/browser/tool-well-colour.browser.test.ts` | open PR #3113 |
| `pwa/browser/transcript-work-card.browser.test.ts` | open PR #3931 |
| `pwa/src/app.tsx` | open PR #3112 |
| `pwa/src/command/CommandLayer.tsx` | open PR #3935 |
| `pwa/src/command/commands.ts` | open PR #3935 |
| `pwa/src/docs/MockupView.tsx` | open PR #3940 |
| `pwa/src/docs/ReaderFrame.tsx` | open PR #3940 |
| `pwa/src/fleet/ProjectCard.tsx` | open PR #3281 |
| `pwa/src/fleet/ShadowLanesSection.tsx` | open PR #3913 |
| `pwa/src/fleet/fleet.css` | open PR #3935 |
| `pwa/src/fleet/runWords.ts` | open PR #3281 |
| `pwa/src/fleet/settingsText.ts` | open PR #3931 |
| `pwa/src/flows/FlowsScreen.tsx` | open PR #3936,#3116,#3114,#3112 |
| `pwa/src/inspector/HelpersSection.tsx` | open PR #3935 |
| `pwa/src/inspector/InspectorToggle.tsx` | open PR #3935 |
| `pwa/src/inspector/LaneSection.tsx` | claim 8359, another session's |
| `pwa/src/inspector/MailSection.tsx` | open PR #3935 |
| `pwa/src/inspector/TasksSection.tsx` | claim 8359, another session's |
| `pwa/src/kit/KitScreen.tsx` | open PR #3913 |
| `pwa/src/ledgers/ItemActs.tsx` | claim 8411, another session's |
| `pwa/src/ledgers/LinearItemControls.tsx` | claim 8411, another session's |
| `pwa/src/lib/places.ts` | open PR #3112 |
| `pwa/src/screens/DocsScreen.tsx` | open PR #3940 |
| `pwa/src/screens/SessionScreen.tsx` | open PR #3935 |
| `pwa/src/screens/settings/AutomationSection.tsx` | open PR #3931 |
| `pwa/src/screens/settings/ProjectLinkingCard.tsx` | claim 8411, another session's |
| `pwa/src/screens/settings/SecuritySection.tsx` | open PR #3931 |
| `pwa/src/screens/settings/SettingsFrame.tsx` | open PR #3931 |
| `pwa/src/screens/settings/SettingsIndex.tsx` | open PR #3931 |
| `pwa/src/screens/settings/UpdatesSection.tsx` | open PR #3931 |
| `pwa/src/session/SessionHeader.tsx` | open PR #3935 |
| `pwa/src/session/chat.css` | open PR #3935 |
| `pwa/src/session/helpersWords.ts` | open PR #3935 |
| `pwa/src/skins/PhoneBar.tsx` | open PR #3112 |
| `pwa/src/skins/instrument/FleetTable.tsx` | open PR #3281 |
| `pwa/src/skins/refined/parts.tsx` | open PR #3935 |
| `pwa/src/skins/types.ts` | claim 8359, another session's |
| `pwa/test/accounts-one-poll.test.tsx` | open PR #2658 |
| `pwa/test/app.test.tsx` | open PR #3931,#3112 |
| `pwa/test/button-line-height.test.ts` | open PR #2658,#1610 |
| `pwa/test/command-layer.test.tsx` | open PR #3931 |
| `pwa/test/contrast.test.ts` | open PR #3935,#3112 |
| `pwa/test/control-census.test.ts` | open PR #3935,#3112,#2658,#1610 |
| `pwa/test/fleet-css.test.ts` | open PR #2658 |
| `pwa/test/icon.test.tsx` | open PR #2658,#1610 |
| `pwa/test/inspector-hide.test.tsx` | open PR #3935 |
| `pwa/test/instrument-shell.test.tsx` | open PR #3112 |
| `pwa/test/literal-census.test.ts` | open PR #2658,#1610 |
| `pwa/test/markup-census.test.ts` | open PR #3112,#2658,#1610 |
| `pwa/test/phone-bar.test.tsx` | open PR #3112 |
| `pwa/test/programme-box-card.test.tsx` | open PR #3281 |
| `pwa/test/project-linking-card.test.tsx` | claim 8412, another session's |
| `pwa/test/refined-shell.test.tsx` | open PR #3112 |
| `pwa/test/session-panel-sheds.test.tsx` | open PR #3935 |
| `pwa/test/session-screen-refusals.test.tsx` | claim 8360, another session's |
| `pwa/test/settings-screen.test.tsx` | open PR #3931 |
| `pwa/test/sheet-desktop-arm.test.tsx` | open PR #1610 |
| `pwa/test/sheet-handle-only.test.tsx` | open PR #1610 |
| `pwa/test/skin-switch.test.tsx` | open PR #3935 |
| `pwa/test/start-program.test.tsx` | open PR #3269 |
| `pwa/test/tap-targets.test.tsx` | open PR #3931 |
| `server/test/build-release.test.ts` | open PR #2907,#1611 |
| `server/test/ccrc-install-role.test.ts` | open PR #1611 |
| `server/test/ci-pipeline.test.ts` | open PR #2658 |
| `ui/README.md` | claim 8415 (run 4512, the prose worker) |

B2 also removes the former key from `pwa/package.json` and its lockfile, once nothing names it.

## What ran

Each through the fleet test wrapper, one file at a time, on the branch's final tree:

| What | Result |
|---|---|
| `npm ci` in `ui` and in `pwa` | Both lockfiles install unchanged, and both names link `ui/` |
| pwa type check (`tsc --noEmit`) | Clean |
| ui type check (`tsc --noEmit`, its `.storybook` and stories included) | Clean |
| server tests' type check (`test/tsconfig.tests.json`) | Clean outside `agent/`, whose own packages are not installed in this worktree; this branch does not touch `agent/` |
| The guards and the name-list tests: `hook-class-collision` (13), `reader-policy` (80), `design-system-boundary` (17), `reader-appearance-source` (2010), `react-singleton-pin` (5), `ui-package-names` (5), `ui-package-boundary` (26) | All green |
| The tests that mock the design system by name: `archive-all-guard`, `chat-item-boundary`, `chat-memo`, `render-fanout`, `worktree-confirm-close` | All green |
| Other swept tests that name the package in their checks: `audit-refusals`, `browser-theme-ids`, `focus-ring` | All green |
| `server/test/single-definition/*` | 54 of 54 files green |
| `server/test/rings/*` | 12 of 12 files green |
| The swept server tests: `child-reclaim-chip-source`, `release-main`, `w7-compaction-parity` | Green. `w7-compaction-parity` was red on the remote test box, whose checkout has no pwa packages installed (`Cannot find package 'react'`), and 6 of 6 green when run locally |
| The pwa build (`npm run build`, the `build-pwa` check) | Clean |
| Storybook's build (`npm run build-storybook`, output to the temp root) | Clean |

The browser shards run only in the merge queue, so the 73 swept `pwa/browser` files are first run there. On this pull
request, the change to `package.json` made CI run the full suite, browser shards included.

The pull request's first CI run, on `535086cec7`:
- **Red:** two pwa shards, in `browser-dist.test.ts` and `older-server-render.test.tsx` (`pinned-pairs-split`). Both are
  fixed, and green alone through the wrapper.
- **Green:** every other leg, the four browser shards and `build-pwa` included.
- **CodeQL:** red on one alert, `js/incomplete-sanitization` at `server/test/child-reclaim-chip-source.test.ts` line 95.
  It is already open on `main` as alert #7. This branch changes only a comment on line 245 of that file, and CodeQL's
  summary says alerts this pull request did not introduce may show when a change is large.
