// L3, context C3 (continuity): the size-once-per-distinct-text log of a shadow slot (collaboration section 3; plan
// `docs/superpowers/plans/2026-12-05-overlord-collab-work-state.md`, Task 4). While a slot's Shadow lanes row is shadow, its
// door renders what it would serve and logs the size, once per key and per distinct text hash, so the shadow week measures it
// without a line per session start. The anchor door kept this inline; the work-state door shares it from here.
//
// Bookkeeping, never a decision's durable state: bounded (the oldest key dropped first), and a restart logs again.
import { utf8Bytes } from '../../../shared/utf8.js';

/** At most this many keys are remembered, unless the caller gives its own bound. */
export const SHADOW_SIZE_LOG_MAX = 512;

/** `N characters, M bytes`: the one spelling of a size in a shadow line. */
export const sizeWords = (text: string): string => `${[...text].length} characters, ${utf8Bytes(text)} bytes`;

/** A logger for one slot: `log(key, hash, line)` writes `ccrc-server: <label> shadow: <line>` unless the last line logged
 *  under `key` carried the same `hash`. */
export function shadowSizeLogger(label: string, max: number = SHADOW_SIZE_LOG_MAX): (key: string, hash: string, line: string) => void {
  const logged = new Map<string, string>();
  return (key, hash, line) => {
    if (logged.get(key) === hash) return;
    logged.delete(key);
    logged.set(key, hash);
    if (logged.size > max) logged.delete(logged.keys().next().value!);
    console.warn(`ccrc-server: ${label} shadow: ${line}`);
  };
}
