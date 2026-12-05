// The one percentage rounding of a progress figure (desktop polish wave 233; spec 2026-11-29 §2.8). Ring L1: pure.
//
// The overview card's goal rows read it. The Work map's bars (`workTreeWords.ts#barWords`) still floor `n / m × 100` there,
// which reads 29 of 100 as 28%. That file was held by another wave when this one was built: moving this rule into it, with
// `barWords` calling it, went to its holder as a peer packet, and otherwise `barWords` moves onto this module once the file is
// free (plan 2026-12-05-overview-card-goals.md, section 7). Not a second rule kept on purpose.

/** A share in whole percent, rounded down so it never reads 100 short of done, and computed on `n × 100 / m` so a whole share
 *  stays whole (29 of 100 is 29); a figure out of range is held to 0 and 100. Null with nothing to count (`m <= 0`), which a
 *  caller draws as "none yet", never as 0%. */
export function percentDown(n: number, m: number): number | null {
  if (m <= 0) return null;
  return Math.floor((Math.min(m, Math.max(0, n)) * 100) / m);
}
