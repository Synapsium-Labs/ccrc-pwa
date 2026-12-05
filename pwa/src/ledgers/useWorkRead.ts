// The programme page's read of its plan and the work map beside it (programme work map WM4, D-8823; plan Task WM4). Ring L4: a
// hook that asks the server and holds the last result; every decision about an answer is `workRead.ts`'s (L1).
//
// It reads on arrival and again whenever `key` moves (`planKey`: this programme's runs as `id:state:stuck`, its items as
// `id:state`, from the frames the store already holds). An answer that comes back after the key has moved again, or the slug has
// changed, is dropped. The page alone keeps the last view (review 2268 F15): the tab keeps none. Since desktop polish wave 234 it
// keeps the plan part beside it (the Work map tree joins the two) and tells an older server from nothing read yet.
//
// ONE VALUE PER ANSWER (desktop polish wave 235, review 5053 F2). The value it hands out is the same object until an answer lands
// or the slug moves, so what is derived from it downstream (the Runs table's tickets) keeps its identity across the screen's other
// renders, a clock tick or a fleet frame, and a memoised row is not drawn again for nothing.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { apiErrorText } from '../lib/refusalWords';
import { workMapReadOf, workReadNext, type WorkMapRead, type WorkRead } from './workRead';

/** What the Work map tab draws: reading, absent (an older server), or the map's answer, its read time and its plan part. */
export function useWorkRead(slug: string, key: string): WorkMapRead {
  const [read, setRead] = useState<WorkRead | null>(null);
  useEffect(() => {
    let live = true;
    api.plan(slug).then(
      (answer) => { if (live) setRead((prev) => workReadNext(prev, slug, { answer }, Date.now())); },
      (err: unknown) => { if (live) setRead((prev) => workReadNext(prev, slug, { failed: apiErrorText(err) }, Date.now())); },
    );
    return () => { live = false; };
  }, [slug, key]);
  return useMemo(() => workMapReadOf(read, slug), [read, slug]);
}
