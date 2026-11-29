# Desktop polish wave 205: the composer's key-hint strip goes, and the shortcut sheet names its keys

Wave 205 of Desktop polish, run 4375. The operator, 2026-11-29: "this bottom area for just keyboard shortcut reminders is
waste of space, and I think we can safely remove it". Each claim below is labelled **measured** (a command was run and
its result seen), **sourced** (read from the code) or **inferred**.

## What changed

- **Sourced.** `pwa/src/session/Composer.tsx`: the visible strip under the message box is gone, in both skins and at
  every width. `KEY_HINTS` (the four key-and-word pairs) and the `composer-hints` paragraph are deleted, and so are the
  imports only they used (`KeyHint` from the design system, `PALETTE_KEYS` from the command layer). The screen-reader
  sentence `KEY_HINTS_SPOKEN` stays, as a lone `sr-only` paragraph, under the same query as before
  (renamed `KEYS_SPOKEN_QUERY`, since it now gates only the sentence: a desk-width pane and a fine pointer), so a screen reader still hears Enter, Shift+Enter, Escape and
  Command K. It takes no space.
- **Sourced.** `pwa/src/session/chat.css`: the `.composer-hints` and `.composer-hint` rules are deleted. Two comments
  that named them now say what they say without them: the section head of W2 Task S7c, and `.composer-refusal`'s note on
  restating the page ground for the contrast gate. The HF2 comment above `.chat-strips` keeps its measured history of the
  key-hint row, which was true when it was measured.
- **Sourced.** `KeyHint` stays in the design system: the palette, the shortcut sheet and Instrument's command field use
  it.
- **Sourced.** `pwa/src/command/CommandLayer.tsx` (coordinator ruling, mail 43914): the shortcut sheet (the `?` key) lists
  three rows of its own, `Send` (Enter), `New line` (Shift+Enter) and `Stop the turn` (Esc), drawn as its other rows are,
  with `KeyHint`. They are keys, not commands, so the palette offers none of them. They follow the sheet's rule, "the
  keys that act here": they are listed on a session screen under a fine pointer only, because that is where Enter sends
  (`Composer`; on glass Enter is a newline) and where Escape stops a busy turn (`useEscapeInterrupt` binds it only under a
  fine pointer). `PALETTE_KEYS` is no longer exported: the layer is its one reader now.

## Where a person now learns each key

- **Sourced.** Enter, Shift+Enter and Esc: the shortcut sheet (`?`), on a session screen at a desk, as the three rows
  above. A screen reader also hears all four keys from the composer's spoken sentence.
- **Sourced.** Command K: the sheet's first row (`Open the command palette`), Instrument's command field, and the
  palette itself, which shows each command's keys on its row.
- **Measured by reading `main` at 1881624caf, before the ruling.** With the strip gone and nothing added, nothing a
  sighted person sees at a desk with a fine pointer named Esc as the stop key: the header's `esc` keycap is drawn only
  where the pointer is not fine (`sessionHeaderView.ts`, `stop.shown` is `!finePointer`), the sheet listed no Enter,
  Shift+Enter or Esc row, no command is bound to those keys, and the composer's Stop buttons carry no key. Reported to
  the coordinator (mail 43906); the ruling (43914) chose the sheet rows above, and no title on the Stop button.

## The tests that read the strip, and what each guards now

- **Sourced.** `pwa/test/refined-session.test.tsx`: the strip's case ("the hints line renders at ≥900 under a fine
  pointer only") becomes "no key-hint strip at any width or pointer; the spoken sentence at ≥900 under a fine pointer
  only". Its subjects stay: where the keys are offered (the query, both arms), that no key cap is drawn as a control in
  the composer, and that a screen reader hears one sentence in words; the visible line's own assertions go with the line.
- **Sourced.** `pwa/browser/session-panel-words.browser.test.ts`: HF2's `composerIn` check measured the composer's box and
  the strip's box together against the pane and the window. The strip was a child of the composer, so its box was
  already inside the composer's; the check now measures the composer's own box, under the same name less "and its key
  hints". The `CCRC_MEASURE` record drops its `hints` field. A new case per skin and theme at 1600 under a fine pointer
  holds the wave: no strip, no key cap, the field's bar as the composer's last in-flow row with no height under it, and
  the spoken sentence present.
- **Sourced.** `pwa/test/command-layer.test.tsx`: a new case holds the sheet's three rows on a session at a desk, their
  absence under a coarse pointer and off a session, and that the palette offers none of the three as a command.
- **Measured.** `pwa/browser/ask-inline.browser.test.ts`: no test read the strip as text, but two premises leaned on its
  height. With the row's height given back to the pane, six cases went red: at 1920x1080 Refined's 560px surface no
  longer scrolled (it overflowed by about 7px before), and at 1280x425 the forty-line question ended about 22 to 24px
  inside the card, so the clip case no longer bound. The 1080 row now reads `scrolls: false` in both skins, and the clip
  case's binding window moved to 1280x398 (`CLIP_BINDS`), where both its premises hold again in each skin and palette;
  the comments say why. The grid comment's "a coarse pointer drops the key hints" is restated too.
- **Sourced.** Other readers of `composer-hints`, `KEY_HINTS` or the spoken sentence as text, across the tree: none in
  `server/`, `ui/`, `shared/` or `.github/`. `docs/superpowers/programs/desktop-polish/hf2.md` names the key-hint row in
  its measured record and is left as it is (a ledger file, and true when written).

## Evidence

- **Measured, red first on `main`'s code.** `refined-session` (the new case red: the strip found at ≥900 under a fine
  pointer), the new browser case (red in all four views: `no key-hint strip: expected 1 to be +0`) and the new sheet
  case (red: `fine true, on a session true: Send: Enter: expected false to be true`).
- **Measured, green after, each alone through the supported runner with the local flag:** `refined-session` (7),
  `command-layer` (64), `contrast` (378), `theme-catalogue` (20), the pwa type check, `session-panel-words` in a real
  Chrome (26), `ask-inline` in a real Chrome (500, 12 skipped as before).
- **Measured.** The whole pwa unit suite: 21202 passed on the first full run, with 26 files that could not load because
  this worktree had no `server/node_modules` (`Failed to resolve import "typescript-api"`, from a server test helper);
  with those installed, the 26 files passed alone (2878). The other 40 browser files that open a session pane or read
  the composer, in batches: all green; `lanes-row` and `tool-activity` failed once in a loaded batch and passed alone,
  and the slice's memory cap killed processes during several runs.
- **Measured.** A per-task reviewer (a separate agent) read the commit against the brief and the ruling: no important
  finding; its six nits were taken (the query's rename, no fleet mail numbers in code comments, a misplaced comment, the
  palette check also refusing an option bound to Enter, Shift or Esc, a 0.5px tolerance on the gap, and a "gone since"
  tag on the HF2 history comment).
- **Measured.** Screenshots of the composer's foot at 1600 in each skin and theme, from the browser tests' own fixture app
  (`CCRC_SHOTS`), before (the new case run over `main`'s code) and after, are kept under the worker's temp root and named
  in the wave-done mail; they are not committed.
