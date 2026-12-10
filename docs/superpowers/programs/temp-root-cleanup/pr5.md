# Temp root cleanup PR 5: incarnation roots, readers first

The plan's PR 5 (`docs/superpowers/plans/2026-12-02-temp-root-cleanup.md`, spec §5). Every reader accepts
`<id>+<inc>`; nothing writes it yet (PR 6 is the writer). The plan is not edited; the coordinator folds these lines
into its ledger.

## Decisions inside the plan's latitude

- **The witness `v=2` line** is `v=2 id=<id> inc=<inc> run=… dev=… ino=… btime=… uid=… at=…`, read at the name
  `<id>+<inc>` and nowhere else. `id=` stays the registry id; the parser checks `id` plus `+inc` against the name, so a
  `v=1` body under an incarnation name, or a `v=2` body under a flat name, is no witness.
- **`superseded` is an answer of `_ws_collect_registered`, not a new word.** It answers 0 (no row's), so the fresh rungs
  continue: the witness, the in-use probe, the idle floor, the rows rule, the token. No new refusal or verdict word
  crosses the wire.
- **The census's `current`** is a witnessed root beside a `.child` or `.uuid` of its id that ccd did not prove
  superseded, an unreadable `.tmpinc` included: kept. Only `superseded` lifts the lane's pre-filter.
- **The lane decodes the census hex** to compare it with listed names; a byte past ASCII reads as no temp-root name.

## Departures (numbers for the coordinator to issue)

- **D-TBD-temp-cleanup-row-verbs** — `_ws_tmproot_id_ok` is also the id gate of `ws-reclaim`, `ws-expire` and
  `ws-audit --expire`, which bind a registry row. Widened to accept `<id>+<inc>`, it would have let those verbs take a
  name no row can have, so each refuses a `+` before it asks.
- **D-TBD-temp-cleanup-reap-lock** — The spec does not say which reap lock an incarnation root's collection takes. It
  takes its id's, `$REG/.reap-<id>.lock`, never one named for `<id>+<inc>`: the row's reclaim and expiry tails act on the
  row's own root under that lock (PR 6), so the two stay serialised, and no new lock name is ever made.
- **D-TBD-temp-cleanup-attention-hide** — `collectAttentionViews` hid every remembered id whose row stands unless a
  record named it. A superseded root's row always stands, so its items would have been hidden while it was a
  candidate. The hide now reads the population's candidates.

- **The one reader of an id's temp leftovers (D-9256) is `_ws_slug_leftover`.** The generated-names change (#4038)
  landed first with that reader, which lists `~/.cc-tmp/<id>` and `~/.cc-tmp/<id>+*` beside the tombstone and Claude
  Code's per-directory temp dir, and name minting is its only caller. The plan's `_ws_tmp_leftovers` would have been a
  second reader of the same fact with no caller, so this PR does not add it.

## Not done here

- The server's kept-leaf item (`childReclaimLeafKept`) and the approval guard's child roots (`rootsForChild`) compose
  `~/.cc-tmp/<id>` from the row id. They stay right until PR 6 mints incarnations; PR 6 says what follows.
