// The Throne Room's report panel fold (Overlord wave 299, the operator's steer of 2026-12-02): whether this device shows the report
// parts ("Since you were last here", the portfolio strip, the capacity line) open above the chat on a narrow place, or folded to
// their toggle. L3 (context C5): it names the browser's storage, through the PWA's one storage port (`lib/storage.ts`), and it is
// the ONE reader and writer of its key. On a wide place the parts sit in a rail beside the chat and the fold has no effect.
//
// FOLDED IS THE DEFAULT (review 4713 D, taken in wave 299's fix round): the session is the chat, so a phone opens on the chat and
// its composer. A device that never chose, or whose storage is absent, throws, or holds a word this build does not know, reads
// folded. Only `open` opens. A write that fails changes nothing and answers `false`; the place then keeps the choice for the visit
// in its own state.
import { readKey, writeKey, type StorageSource } from '../lib/storage';

export const REPORTS_FOLD_KEY = 'ccrc:overlord-reports:v1';

/** Whether the report panel is open on this device: `true` only when the store holds `open`. */
export function readReportsOpen(from?: StorageSource): boolean {
  return readKey(REPORTS_FOLD_KEY, from) === 'open';
}

/** Keep the choice. `true` when the store took it; `false` when it threw or there is none (nothing changed). */
export function rememberReportsOpen(open: boolean, from?: StorageSource): boolean {
  return writeKey(REPORTS_FOLD_KEY, open ? 'open' : 'folded', from);
}
