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
- **Measured by reading `main` at 1881624caf, before the ruling.** With the strip gone and nothing added, nothing a
  sighted person sees at a desk with a fine pointer named Esc as the stop key: the header's `esc` keycap is drawn only
  where the pointer is not fine (`sessionHeaderView.ts`, `stop.shown` is `!finePointer`), the sheet listed no Enter,
  Shift+Enter or Esc row, no command is bound to those keys, and the composer's Stop buttons carry no key. I reported it
  to the coordinator before adding anything; the ruling chose the sheet rows above, and no title on the Stop button.

## Docs that still describe the strip (review A3)

- **Sourced.** These still give Refined "key hints under the composer": the two-skins design
  (`docs/superpowers/specs/2026-10-15-ccrc-two-skins-design.md`, its laptop row and its "Key hints" decision row), the
  skins W2 shells plan (`docs/superpowers/plans/2026-10-18-ccrc-skins-w2-shells.md`, Task S7c and its file table), and
  the session helpers notes `hf2.md` and `h3.md` in this folder (their measured records of the key-hint row). The
  operator's word of 2026-11-29 supersedes them for the strip. They are not edited in this pull request: specs, plans
  and ledger files are not a wave's to edit, and the notes were true when written.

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
