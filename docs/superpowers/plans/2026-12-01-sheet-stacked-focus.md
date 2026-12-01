# A sheet opened over an open sheet takes the focus

**Goal:** a `Sheet` (`@ccrc/ui`) opened while another sheet is open holds the focus, and gives it back to its opener in
the sheet under it when it closes. Found and fixed in desktop polish wave 216 (run 4524), where the session overview
card's plan wave E3 opens the landing line in a sheet from the project card's marker, and the line's Withdraw opens its
own sheet over it. The wave's task note is `docs/superpowers/programs/desktop-polish/overview-card.md` (its wave E
section).

**Measured (2026-12-01).** `useSheetFocus` (`ui/src/primitives/sheet.tsx`) moved the focus from the new panel's callback
ref, during the commit, before the new dialog's focus scope was on Radix's stack. The open sheet's trap was still live,
saw the focus leave its container, and pulled it back to the control that opened the new sheet, which the new sheet then
hid from assistive tech. In jsdom, two bare sheets, the second drawn inside the first and beside it, both reproduce it;
in real Chrome, the landing browser file's first family did in all 20 runs (both skins and palettes, every width).

## Task 1: the focus hook

- [x] Red first, `pwa/test/sheet-stacked-focus.test.tsx`: "drawn inside it: the new sheet takes the focus", "drawn
  beside it: the new sheet takes the focus" and "the new sheet's own first focus (initialFocus) is honoured over an open
  sheet" failed before the fix; two give-back cases guard the return to the opener.
- [x] The fix keeps a single sheet's path as it was (the ref moves the focus). When another dialog is open under the new
  panel (`overAnOpenLayer`), the move waits for the panel's open autofocus event, which Radix fires once the new scope is
  on its stack; Radix's own focus there stays prevented. The open effect and its give-back are untouched. A first version
  that moved every sheet's focus to that event changed one single-sheet timing a delegation-adopt case pins, so the fix
  was narrowed.

## Deviations found

- **D-9224** — a Sheet opened over an open Sheet never took the focus: the shared focus hook ran before the open sheet's
  trap was paused. Measured in jsdom (two bare sheets, nested and beside) and in real Chrome (the landing browser file's
  first family, 20 of 20 runs); fixed at the hook, as above.
