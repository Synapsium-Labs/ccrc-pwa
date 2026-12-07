// A claim's lease words (desktop polish wave 235). Ring L1: pure. `expiresIn` was local to `HotFilesStrip.tsx`; it moved here
// unchanged so the strip and the programme screen's Claims panel read one writer.

/** 'expires in 12m' | 'expires in <1m' | 'expires in 2h'. */
export function expiresIn(at: number, now: number): string {
  const m = Math.floor((at - now) / 60_000);
  if (m < 1) return 'expires in <1m';
  return m < 60 ? `expires in ${m}m` : `expires in ${Math.floor(m / 60)}h`;
}
