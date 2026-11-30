# Desktop polish wave 205: the composer's key-hint strip goes, and the shortcut sheet names its keys

Wave 205 of Desktop polish. The operator, 2026-11-29: "this bottom area for just keyboard shortcut reminders is waste of
space, and I think we can safely remove it". Each claim below is labelled **measured** (a command was run and its result
seen), **sourced** (read from the code) or **inferred**. The coordinator's rulings are cited as such, never by number.

## What changed

- **Sourced.** `pwa/src/session/Composer.tsx`: the visible strip under the message box is gone, in both skins and at
  every width. `KEY_HINTS` (the four key-and-word pairs) and the `composer-hints` paragraph are deleted, and so are the
  imports only they used (`KeyHint` from the design system, `PALETTE_KEYS` from the command layer). The screen-reader
  sentence stays, as a lone `sr-only` paragraph, under the same query as before (renamed `KEYS_SPOKEN_QUERY`, since it
  now gates only the sentence: a desk-width pane and a fine pointer), so a screen reader still hears the keys. It takes
  no space.
- **Sourced, fix round 1 (review F1 and A2).** The sentence is built by `keysSpokenSentence`: "Keys: Enter sends, Shift
  Enter adds a newline, Escape outside the message box stops the turn, Command K opens commands." The Escape interrupt
  (`useEscapeInterrupt`) stands down when the key's target is a text field, and the composer has no Escape handler of its
  own, so Escape stops a busy turn only from outside the message box; the words now say so, and the interrupt is
  unchanged. The Escape clause is said only where the page binds the interrupt: the composer learns that from one prop,
  `escapeInterrupt`, which the session screen passes. The Overlord chat's composer passes nothing, and its sentence is
  "Keys: Enter sends, Shift Enter adds a newline, Command K opens commands."
- **Sourced.** `pwa/src/session/chat.css`: the `.composer-hints` and `.composer-hint` rules are deleted. Two comments that
  named them now say what they say without them: the section head of W2 Task S7c, and `.composer-refusal`'s note on
  restating the page ground for the contrast gate. The HF2 comment above `.chat-strips` keeps its measured history of the
  key-hint row, tagged "gone since desktop polish wave 205".
- **Sourced.** `KeyHint` stays in the design system: the palette, the shortcut sheet and Instrument's command field use
  it.
- **Sourced.** `pwa/src/command/CommandLayer.tsx` (the coordinator's ruling): the shortcut sheet (the `?` key) lists three
  rows of its own, `Send` (Enter), `New line` (Shift+Enter) and, since fix round 1, `Stop the turn, outside the message
  box` (Esc), drawn as its other rows are, with `KeyHint`. They are keys, not commands, so the palette offers none of
  them. Their gate is a session screen under a fine pointer, at any width, which is where Enter sends (`Composer`; on glass
  Enter is a newline) and where the Escape interrupt is bound (`useEscapeInterrupt` binds it only under a fine pointer).
  The gate reads the screen and the pointer only, not the session's state: a dead, asleep or idle session, or one with an
  inline ask up, lists them too (review A4; the comments say so). `PALETTE_KEYS` is no longer exported: the layer is its
  one reader now.
- **Sourced, fix round 1 (review A1).** Beside the three rows, the sheet's footnote opens "Send and New line act in the
  message box." and speaks of "every other single key" working outside text fields, so it is true of each row; without
  the three rows it reads as before ("The single keys work outside text fields ...").

## Where a person now learns each key

- **Sourced.** Enter, Shift+Enter and Esc: the shortcut sheet (`?`), on a session screen under a fine pointer, as the
  three rows above, with the footnote saying where each acts. A screen reader hears them in the composer's spoken
  sentence on the session screen.
- **Sourced.** Command K: the sheet's first row (`Open the command palette`), Instrument's command field, and the
  palette itself, which shows each command's keys on its row.
- **Sourced (read at `main` 1881624caf, before the ruling).** With the strip gone and nothing added, nothing a
  sighted person sees at a desk with a fine pointer named Esc as the stop key: the header's `esc` keycap is drawn only
  where the pointer is not fine (`sessionHeaderView.ts`, `stop.shown` is `!finePointer`), the sheet listed no Enter,
  Shift+Enter or Esc row, no command is bound to those keys, and the composer's Stop buttons carry no key. I reported it
  to the coordinator before adding anything; the ruling chose the sheet rows above, and no title on the Stop button.

## Docs that still describe the strip (review A3)

- **Sourced.** These still give Refined "key hints under the composer": the two-skins design
  (`docs/superpowers/specs/2026-10-15-ccrc-two-skins-design.md`, its laptop row and its "Key hints" decision row), the
  skins W2 shells plan (`docs/superpowers/plans/2026-10-18-ccrc-skins-w2-shells.md`, Task S7c and its file table, and
  more lines around them; wave 210 below names them), and the desktop polish task notes `hf2.md` and `h3.md` in this
  folder (their measured records of the key-hint row). The operator's word of 2026-11-29 supersedes them for the strip.
  They are not edited in this pull request: specs, plans and ledger files are not a wave's to edit, and the notes were
  true when written. Wave 210 below completes the list.

## The tests that read the strip, and what each guards now

- **Sourced.** `pwa/test/refined-session.test.tsx`: the strip's case ("the hints line renders at ≥900 under a fine
  pointer only") becomes "no key-hint strip at any width or pointer; the spoken sentence at ≥900 under a fine pointer
  only". Its subjects stay: where the keys are offered (the query, both arms), that no key cap is drawn as a control in
  the composer, and that a screen reader hears one sentence in words; the visible line's own assertions go with the line.
  Fix round 1 adds "the spoken sentence names Escape only where the page binds it, and says it acts outside the message
  box".
- **Sourced.** `pwa/browser/session-panel-words.browser.test.ts`: a new case per skin and theme at 1600 under a fine
  pointer holds the wave: no strip, no key cap, the field's bar as the composer's last in-flow row with no height under
  it, and the spoken sentence present. Fix round 1 (review A10) also pins the composer's bottom padding to `--sp-3` and
  the whole height under the field to that padding and the bar's border, so a strip's height kept as padding goes red
  (measured: a mutant adding 28px to the padding went red in all four views, "the composer's bottom padding (40px) is
  --sp-3 (12px), no more", and was reverted).
- **Sourced, with the lost coverage accepted (review F2, the coordinator's ruling).** HF2's `composerIn` check measured the
  composer's box and the strip's box together against the pane and the window; the strip was a child of the composer, so
  the check now measures the composer's own box. The desk overflow it was written for came from the strip itself: the
  chat cut the key-hint row by 22 and 24px at 1280 and 1600 in Instrument (the HF2 comment in `chat.css`), and by 1px at
  1920 (`hf2.md`'s table), six desk cells of the 14 views that were red before HF2's strips rule. With the strip gone, a
  revert of that rule would probably leave those desk cells green (**inferred**, not run), so the check no longer guards
  the desk. The phone views still do: there the composer fell 48 to 83px below the window at 360 and 390 before the rule.
  No new guard is added for the desk.
- **Sourced.** `pwa/test/command-layer.test.tsx`: a new case holds the sheet's three rows on a session under a fine
  pointer at a desk width and at a narrow one (review A5: the gate is the pointer, at any width), their absence under a
  coarse pointer and off a session, the footnote's two readings, and that no command in the list (`baseCommands`) is
  bound to Enter, Escape (the key's own name, which `useShortcuts` matches), Esc or Shift, whether or not the palette
  offers it (review A6), nor offered under the three titles.
- **Measured.** `pwa/browser/ask-inline.browser.test.ts`: no test read the strip as text, but two premises leaned on its
  height. With the row's height given back to the pane, six cases went red: at 1920x1080 Refined's 560px surface no
  longer scrolled (it overflowed by about 7px before), and at 1280x425 the forty-line question ended 24.1px (Refined)
  and 21.6px (Instrument) inside the card, so the clip case no longer bound. The 1080 row now reads `scrolls: false` in
  both skins. The clip case's window is `CLIP_BINDS`, 1280x390 since fix round 1 (review A8): measured there in each skin
  and palette, the question ends 10.9px (Refined) and 13.4px (Instrument) past the card's inner edge and the header 19.6px
  and 15.6px inside it, margins like 425's before the wave; at 398, the first choice, it passed by only 2.9px and 5.4px.
  The short-window rule's "about 4px of the first option" figure is marked as measured before the wave (review A9). The
  grid comment's "a coarse pointer drops the key hints" is restated too.
- **Sourced.** Other readers of `composer-hints`, `KEY_HINTS` or the spoken sentence as text, across the tree: none in
  `server/`, `ui/`, `shared/` or `.github/`.

## Evidence

- **Measured, red first.** Round 1, on `main`'s code: `refined-session` (the strip found at ≥900 under a fine pointer),
  the new browser case (red in all four views: `no key-hint strip: expected 1 to be +0`) and the new sheet case (red:
  `fine true, on a session true: Send: Enter: expected false to be true`). Fix round 1, on round 1's code: the sentence
  case (the old sentence), the sheet case (`Stop the turn, outside the message box: Esc: expected false to be true`) and
  the browser case (the old sentence), each red before the change.
- **Measured, round 1, green, each alone through the supported runner with the local flag:** `refined-session`,
  `command-layer`, `contrast` (378), `theme-catalogue` (20), the pwa type check, `session-panel-words` (26) and
  `ask-inline` (500, 12 skipped as before) in a real Chrome. The whole pwa unit suite: 21202 passed on the first full
  run, with 26 files that could not load because this worktree had no `server/node_modules` (`Failed to resolve import
  "typescript-api"`, from a server test helper); with those installed, the 26 files passed alone (2878). The other 40
  browser files that open a session pane or read the composer, in batches: all green; `lanes-row` and `tool-activity`
  failed once in a loaded batch and passed alone. A per-task reviewer (a separate agent) found no important issue; its
  six nits were taken before the first push.
- **Measured, fix round 1, green, each alone through the supported runner with the local flag:** the pwa type check; the
  whole pwa unit suite (717 files, 24082 passed, 2 skipped), which holds `refined-session` and `command-layer`;
  `contrast` (378); in a real Chrome, `session-panel-words` (26), `ask-inline` (500, 12 skipped) and `overlord-chat` (55);
  on the server, `single-definition` (1773), `anchors` (9), `citations` (4), `deviation-refs` (35), `public-text` (20),
  `topology-clean` (62) and `dtbd` (1); and the ledger guard. The merge probe against `main` at 9654ea9375 was clean.
- **Measured.** Screenshots of the composer's foot at 1600 in each skin and theme, from the browser tests' own fixture app
  (`CCRC_SHOTS`), before (the new case run over `main`'s code) and after, are kept under the worker's temp root and named
  in the wave-done mail; they are not committed.

## Desktop polish wave 210: the carries of review 4385

Wave 210 of Desktop polish takes the findings review 4385 left on wave 205 (ticket composer-hints-review-4385-carries):
F4 as the coordinator ruled it, F5, A1, and the words of F2, F3, F6 and A2. It changes no key's behaviour, the session
header or the left panel. The labels are the ones above.

### What changed

- **Sourced (F4, the coordinator's ruling).** The sheet lists Send (Enter) and New line (Shift+Enter) wherever a composer
  is mounted under a fine pointer, so the Overlord chat's route lists them too: its composer is the same `Composer`, and
  Enter sends there as on a session. "Stop the turn, outside the message box" (Esc) stays where Escape is bound, the session
  screen. One source decides both: the mounted composer publishes its keys in the shared target slot
  (`pwa/src/session/composerKeys.ts`, new; `command/targetSlot.ts`'s third slot), the way `SessionFlows` publishes the
  session, and `CommandLayer` reads it in place of the session target. What it publishes is `escapeInterrupt`, the prop the
  session screen already passes beside its `useEscapeInterrupt` call, so one prop now says "this page binds Escape" to the
  spoken sentence and to the sheet. The rows are `COMPOSER_KEYS` (was `SESSION_KEYS`), each marked whether it needs that
  prop. The gate stays the composer and the pointer, not the state: the Overlord chat before it is designated (its box
  disabled) lists Send and New line, as a dead or asleep session already did (round 1's A4).
- **Sourced (A2).** Beside the rows the footnote says "Send and New line act in the message box, and Esc outside it."
  (the Esc clause only where the Esc row is listed), so its "with no Ctrl, Alt or ⌘ held" speaks of the other single keys
  only; `useEscapeInterrupt` checks no modifier. Fix round 1 changes the clause to "and Esc outside text fields" (below).
- **Sourced (A1, the sheet's rule).** The spoken sentence is said under a fine pointer at any width, the rule the sheet
  uses, which is where Enter sends and the interrupt is bound. It takes no room, so it needs no width: `KEYS_SPOKEN_QUERY`
  (the desk width and a fine pointer) is deleted, and the sentence reads the composer's own `finePointer`. I found no
  reason the sentence needs the width.
- **Sourced (F6).** The sentence says "Command K or Control K opens commands.", as `useShortcuts` takes either.
- **Sourced (F2).** `chat.css`'s two pre-wave figures are tagged: the clip's "about 435px or less" is "measured before
  desktop polish wave 205", with the new bound, about 401px (Refined) and 403px (Instrument) at 1280 wide, **inferred** by
  extrapolating the margins `ask-inline`'s clip case measured at 390 and 398 (10.9 and 13.4px at 390, 2.9 and 5.4px at 398);
  the short-window rule's "about 208px" card at 1280x600 is tagged the same way, with no new figure (not measured).
- **Sourced (F3).** The note above: the read of `main` at 1881624caf is labelled sourced; `hf2.md` and `h3.md` are called
  desktop polish task notes; the list of docs that still describe the strip is completed below.

### Docs that still describe the strip, completed (F3)

- **Sourced.** The desktop polish plan (`docs/superpowers/plans/2026-10-22-desktop-polish.md`): its `strips-give-way`
  entry ("so the composer and its key-hint row stay inside the pane and the window", and the key-hint row cut under
  Instrument's status bar), the parent record of `hf2.md`'s findings; and its review 1284 rulings, whose F7 accepts "the
  hint line cut at the surface's edge" as the scroll cue at Refined 1920x1080, which may be the same strip (not settled by
  reading: the inline ask has hint words of its own).
- **Sourced.** The skins W2 shells plan (`docs/superpowers/plans/2026-10-18-ccrc-skins-w2-shells.md`), beyond Task S7c's
  bullet and its file table: the task table's S7c row ("key hints under the composer") and S12 row ("key hints"), Task S7c's
  heading, and its steps (the red case "the hints line renders at ≥900 under a fine pointer only", Step 2's "the hints", the
  mutation table's "the hints line without the pointer query", and Step 4's "the hints line under the composer").
- None of them is edited here, for the reason above. The list is what a search for the strip's words found in the specs and
  plans; it may not be exhaustive.

### The tests, and what each guards now

- **Sourced.** `pwa/test/command-layer.test.tsx`: the sheet case keeps its subject (where Send, New line and Stop the turn
  are listed, and the footnote under them); its session arm now mounts the screen's composer beside the header host, as
  `SessionScreen` does, since the sheet learns the rows from the composer, and its footnote reads the Esc clause. A new
  case renders the Overlord chat as its route does: under a fine pointer at a desk width and under it, the sheet lists Send
  and New line and no Stop the turn, and the footnote says nothing of Esc; under a coarse pointer, none.
- **Sourced.** `pwa/test/refined-session.test.tsx`: the sentence case keeps its subject (no strip, no key cap, the one
  sentence where a keyboard exists) with its gate now a fine pointer at any width; the Escape case reads the new words. Two
  new cases (F5): the Overlord chat, rendered as its route renders it, speaks the sentence with no Escape clause at a desk
  width and under it, so `escapeInterrupt` passed at the chat's call site goes red; and a source census (no render reaches
  the session screen's hook beside its composer) holds that every file rendering a `Composer` passes `escapeInterrupt` if
  and only if it calls `useEscapeInterrupt`, so the session screen keeping the prop with its hook gone goes red.
- **Sourced.** `pwa/browser/session-panel-words.browser.test.ts`: the spoken sentence it reads has the new words.

### Evidence

- **Measured, red first, on `main`'s code with the new tests:** five cases red by name: `command-layer` "on the Overlord
  chat under a fine pointer the sheet lists Send and New line, never Stop the turn" (`fine true, wide true: Send: expected
  false to be true`) and the sheet case (its footnote); `refined-session`'s sentence case, Escape case and Overlord chat case
  (the old words). The census case was green on `main`, which is right there; it is proved by its mutants. The sentence
  case's red on `main` came from the new words; its A1 arm is proved by mutant 4 below.
- **Measured, a mutant per changed decision**, each applied to a scratch copy under the worker's temp root, run, and put
  back; every one red on its own case (fix round 1, review 4419 A8: each named by the code it changed): (1) the sheet's
  gate read from the session again, `CommandLayer.tsx`'s `composer === null || !finePointer` made `session === null ||
  !finePointer`: the Overlord chat case red (`Send: expected false to be true`); (2) `escapeInterrupt` passed at the
  Overlord chat's call site, `OverlordChat.tsx`'s `<Composer … leading={toggle} />` given `escapeInterrupt`: the Overlord
  chat's sentence case, the census and the Overlord chat sheet case red, while `overlord-chat` and `overlord-chat-part`
  stayed green, as the review found; (3) the session screen's hook removed with the prop kept, `SessionScreen.tsx`'s
  `useEscapeInterrupt({` made `void ({`: the census red; (4) the sentence gated by a desk width again, `Composer.tsx`'s
  `{finePointer && <p className="sr-only">` made `{finePointer && window.matchMedia('(min-width: 900px)').matches && …`:
  the sentence case red at `wide false, fine true`, and the Overlord chat's sentence case; (5) the footnote without its Esc
  clause, `CommandLayer.tsx`'s `', and Esc outside it'` emptied: the sheet case red; (6) the Stop row listed whatever the
  prop says, `COMPOSER_KEYS.filter((k) => !k.escape || composer.escapeInterrupt)` made `… || true)`: the Overlord chat
  sheet case red; (7) the composer not publishing, `Composer.tsx`'s `usePublishComposerKeys(escapeInterrupt);` made `void
  usePublishComposerKeys;`: both sheet cases red.
- **Measured, green, through the supported runner with the local flag.** Each alone: `command-layer` (65),
  `overlord-chat` (54), `overlord-chat-part` (2), `refined-session` (10), `ask-inline` (135) and `target-slot` (3). The
  pwa type check, clean. The whole pwa unit suite on its first full run after the build: 720 files, 24230 passed, 2
  skipped; that run exited 1 because the test slice's memory cap killed vitest's own type-check process, which the type
  check run alone covers (the same `tsconfig.json`). On the server: `single-definition`, `growth-check`, `growth-caps`,
  `anchors`, `citations`, `deviation-refs`, `public-text`, `topology-clean` and `dtbd`, 63 files, 1983 passed. In a real
  Chrome (the box's cached build, named by `CCRC_CHROME`; nothing installed), each alone: `session-panel-words` (26),
  `ask-inline` (500, 12 skipped; its first try never started, a startup error while the slice's memory cap was killing
  processes, and it passed alone on the re-run), `overlord-chat` (55), `vaul-motion` (80), `sheet-desktop-arm` (40),
  `sheet-stack-hide` (10) and `sheet-focus-ring` (32); and the other 20 browser files that read the composer or open the
  sheet, in four batches of five, all green (839 passed, 1 expected fail, 5 skipped), named here since fix round 1 (review
  4419 A8): `auth-resume`, `helpers-rail`, `long-paste-attach`, `row-fit` and `console-spacing` (283 passed);
  `chat-width`, `reader-mode-lab`, `role-fact`, `inspector-hide` and `instrument-desk` (157); `wheel-chain`,
  `paste-chips`, `lanes-row`, `phone-bar` and `reader-mode` (244, 1 expected fail, 5 skipped); `lazy-screens`,
  `build-behind`, `refined-bar`, `update-indicator` and `reader-frame` (155). No colour pairing changed, so `contrast`
  was not run.
- **A hook refusal, reported to the coordinator and ruled.** One shell line was refused before it ran. It held six unit
  files run alone and a search of the ledger guard's header whose pattern held the short word for the process
  environment. The refusal, word for word: "PreToolUse:Bash hook error: ccrc: this call is printing the whole
  environment: an account-management act no fleet session runs, in any form (CLAUDE.md's SAFETY section; spec 2026-10-18
  §3.1; D-6202). Adding, signing in, checking, enabling, disabling or removing a fleet account, and reading its secrets,
  are the operator's, from the PWA's Accounts screen or their own shell. Switching accounts is never refused: `ccd
  swap-self <lane>`, `ccd prefer` and `ccd swap` stay open." Nothing was re-run until the coordinator's ruling, which allowed
  the six files each alone and the guard's header read with the file tool; the six are above.
- **Measured.** The ledger guard, run as a script on the commit: passed by its `Ledger-Edit` trailer (this note), and its
  layout arm ok.

### Fix round 1 (review 4419)

Review 4419 found nothing that must not reach main and nothing important. The coordinator asked for one narrow round,
because the new slot module and the real screen's prop stood with no jsdom case that went red when they broke. A6 (an
AST read for the census) is a follow-up, not this round's.

- **Sourced (A4).** `pwa/test/composer-keys.test.tsx` (new) holds the slot through the sheet a person opens: two composers
  mounted, and the earlier one's unmount leaves the later one's keys; the open sheet follows a composer mounting and
  unmounting under it; and a composer re-rendered with another `escapeInterrupt` replaces its keys, and its unmount after
  the changes empties the slot.
- **Sourced (A2, the coordinator's ruling).** A jsdom render reaches the real screen, so the census was not tightened: the
  same file renders `SessionScreen` under the command layer, as `session-screen-refusals.test.tsx` does, opens the sheet and
  expects Send, New line and Stop the turn, and the sentence's Escape clause.
- **Sourced (A3).** `pwa/test/target-slot.test.ts`'s census names `session/composerKeys.ts` beside `SessionFlows` and
  `inspectorShown`.
- **Sourced (A1, the coordinator's ruling).** The footnote says "Send and New line act in the message box, and Esc outside
  text fields.", the interrupt's true rule: it stands down in any input, textarea or editable element, and while a dialog
  is open. The row title keeps "Stop the turn, outside the message box" (round 1's ruling: the message box is where an
  operator types).
- **Sourced (A5).** The command-layer sheet case's title says "… and none where no composer is mounted", which is what its
  last arm checks; the Overlord chat's two rows are the next case's.
- **Sourced (A7).** `Composer.tsx`'s header says what `onKeyDown` does: under a fine pointer a bare Enter sends and Enter
  with any modifier held is a newline; under a coarse pointer Enter is a newline and Cmd/Ctrl+Enter sends.
- **Sourced (A8).** The Evidence list above names the 20 batched browser files and each mutant by the code it changed.
- **Measured, the round's mutants**, each applied to the scratch copy and put back, every one red on its own case: (R1)
  `composerKeys.ts`'s unmount clear made unconditional, `slot.clear(latest.current)` made `slot.publish(null)`: "a
  composer's unmount leaves the keys another composer published" red (`expected [] to deeply equal [ 'Send: Enter', …`);
  (R2) no subscription, `slot.useValue()` made `slot.current()`: "the open sheet follows …" and the re-render case red;
  (R3) the memo's dependencies emptied, `[escapeInterrupt]` made `[]`: the re-render case red ("no longer bound: no Stop
  the turn"); (R4) `latest.current = mine;` deleted: the re-render case red ("unmounted after the changes: the slot is
  empty"); (R5) `SessionScreen.tsx`'s bare `escapeInterrupt` made `escapeInterrupt={false}`, and (R6) the prop dropped:
  the session screen case red each time; (R7) a slot of its own in `composerKeys.ts` in place of `createTargetSlot`:
  `target-slot`'s census red; (R8) the footnote's old words, `', and Esc outside text fields'` made `', and Esc outside
  it'`: the command-layer sheet case red. The four new cases were green on the round's code before any mutant.
- **Measured, green, through the supported runner with the local flag, each alone:** `command-layer` (65), `target-slot`
  (3), `refined-session` (10), `overlord-chat` (54), `ask-inline` (135) and `composer-keys` (4); the pwa type check, clean;
  on the server, `single-definition`, `growth-check`, `growth-caps`, `anchors`, `citations`, `deviation-refs`,
  `public-text`, `topology-clean` and `dtbd` (63 files, 1983 passed); in a real Chrome, `session-panel-words` (26) and
  `sheet-desktop-arm` (40). The ledger guard passed by this round's `Ledger-Edit` trailer, its layout arm ok.
- **Two hook refusals in this round, reported.** The graph gate refused two shell lines before they ran: a read-only
  search of `SessionScreen.tsx` chained to the scratch mutant script, then the private-name scan my mail sends are gated on.
  The refusal, word for word (the second differs only in "Denial 2 of 3"): "PreToolUse:Bash hook error: graphify gate:
  this tree has a knowledge graph (104486 nodes, not an ancestor of HEAD) and this session has no answer from it yet.
  Search tools open after one graph query that answers — run: `PATH="$HOME/.local/bin:$PATH" graphify query "<your
  question in plain words>"` (`PATH="$HOME/.local/bin:$PATH" graphify path "<A>" "<B>"` for a relationship,
  `PATH="$HOME/.local/bin:$PATH" graphify explain "<concept>"` for one concept). Denial 1 of 3; after 3 the gate opens
  anyway." I asked how to proceed through a structured ask, whose answer was to run one graph query. I ran one, then the
  scan, the report mail and the refused line as written.
