# Overlord W2, label queue: the console piece (task note)

The console half of the label queue (plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-label-queue.md`, Task 6, with its
section 5 and Review Focus), over the two doors the server half shipped in #3641. Run 4239, wave 267. No deviation number was
allocated: departures are recorded by slug below.

**Design rule.** This piece is console code over the server's own two doors (`GET /api/labels`, `POST /api/labels/:id`). It
adds no dependence on the coding harness.

## Step 0: measured on main `1ca7c235e1`

Main against the plan's Task 6 and the server note's section "What the console piece reads":

- **The read answers more than the plan's Table 4.** `LabelCardsAnswer` (`shared/labelQueue.ts`) also carries `heldBack` (the
  shown cards past the ten drawn), `skipped` (`absent`, `unmeasured`, `noReader`) and each card's `week`. The console reads them
  from there, not from Table 4.
- **The doors send one word more than the plan lists.** Both doors answer `unavailable` (503) when the label store is not
  wired, a route word in neither shared list (`ACCOUNT_GATE_REFUSALS`, `LABEL_DOOR_REFUSALS`). The words module adds it to both
  of its lists by name.
- **The account gate's list is wider than the doors use.** `ACCOUNT_GATE_REFUSALS` also holds `unsupported` and
  `step-up-required`, which a `{ cap: null }` gate never sends. The words module derives its lists from the shared one, so it
  says a text for both anyway, and a word the gate gains is a compile error there.
- **The door's answers already end in `not-sure`.** A yes-or-no row answers `['yes', 'no', 'not-sure']`, a choice row each
  `{ option }`, then `'none'`, then `'not-sure'`. The section draws the door's answers in its order with `not-sure` left out, then
  "Not sure", so "Not sure" is last whatever the door sends.
- **Two of the files Task 6 modifies are held.** `pwa/src/lib/api.ts` and `pwa/src/ledgers/WaitingScreen.tsx` are claimed by
  other runs; each edit there went to its holder as a diff packet first (below).
- **The architecture spec's path table** names `coord/labelCard*.ts` in C6's server column and nothing for the console. This
  piece adds `labels/**` to C6's console column, the row Task 5's file list asked for.
- **The server half's two known limits from review** (the route case counting one of each skip word; the draw rule's mutant
  set missing a middle count) are this piece's two test carries.
