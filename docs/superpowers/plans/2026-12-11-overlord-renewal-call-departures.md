# Overlord wave 360: the renewal's call off the coordination serialiser, its one departure

Wave 360 of the Overlord programme (run 5726, ticket `renewal-call-off-serialiser`) shipped in #4738, merged
2026-12-11 at 18:59:43 UTC as `1727b1c546`, at the reviewed head `9900d7c801`. Its task note is
`docs/superpowers/programs/overlord/renewal-call-off-serialiser.md`. The wave had no plan of its own: it was built
from its ticket's brief and from wave 359's note (option D, the coordinator's call 4897).

The wave's one departure takes D-9560, the first number of a four-number block issued to this programme at wave 359
and left unspent there (call 4908). The coordinator defines it here (call 4910): the wave could not write an issued
number above the plans' defined high-water, which `deviation-refs.test.ts` refuses, nor a placeholder, which
`dtbd.test.ts` refuses. The block's other three numbers stay undefined.

## Deviations found

- **D-9560 (2026-12-11)** — `overlord-call-keeps-serialiser` (wave 360, T1; the coordinator's call 4909): the brief
  said the renewal's `ccd hibernate --roll --fresh` call runs on the session's queue only, off the coordination
  serialiser. T1 found that safe for coordinators but not for the Overlord. The designation's doors (Retire, Rebind,
  Restart) act on the Overlord's body under the serialiser alone. With the Overlord's call off the serialiser, a Retire
  that lands mid-call ends the generation and stops the body while ccd rolls it, the roll's wake can start a fresh
  conversation on that retired body, and no owed stop undoes it; Rebind's stop of the old body and Restart's `ensure`
  race the same way. The call ruled the split by role: a coordinator's call holds the session's queue only, and the
  Overlord's keeps the serialiser as well (`server/src/continuity/renewalPreCall.ts#renewCallHoldsSerialiser`, pinned by
  the Overlord control and the per-role table in `server/test/continuity-renewal-call-off-serialiser.test.ts`). The
  known limit: the Overlord's renewal still stalls the mutex doors for its call, up to the runner's 300 s (305 s at
  worst), so a coordinator's runs or landing write queued behind it can still time out at its 30 s client cap. The
  follow-up, ticket `overlord-renew-off-serialiser`, has the designation's acts on a body take that body's session
  queue inside the serialiser, so that the queue, not the serialiser, keeps them out of the body's renew call; the
  Overlord's call can then come off the serialiser too.
