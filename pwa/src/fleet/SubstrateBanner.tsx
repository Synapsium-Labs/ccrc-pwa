// One fault, one banner (spec §4): when EVERY watched row reports a substrate
// fault inside one snapshot, that is one event, not seventeen — this banner
// states it once and names the remedy; the per-row `sess-substrate` chips keep
// the partial case (and the reasons the majority text below does not carry).
//
// DERIVED from the rows the fleet frame already ships, never its own wire
// fact — hence the CoordBanner store-injection shape, NOT FleetHostBanner's
// health poll: §2's one-writer-per-marker design is exactly what makes a
// reader's "all of them" derivation sound, and a second wire fact would be a
// second writer for the same statement.
//
// No button. Recovery is a human at a terminal (spec §1's no-escalation rule:
// the supervisors keep refusing to guess, and nothing here may restart tmux on
// their behalf), so unlike FleetHostBanner this banner only points at the
// remedy. That is also why it wears the attention amber and not the dead red:
// the sessions are still RUNNING, unattached — the one thing this fault does
// not mean is that work was lost.
import type { ReactNode } from 'react';
import { substrateFault, type FleetSession } from '../../../shared/api';
import { Banner } from '@overlord/ui';
import { useFleetStore, type FleetStore } from '../stores/fleet';

/** The fault every watched row reports, one per row, or null when the banner does not show: no watched row, or one
 *  that does not report a substrate fault. The render below and {@link substrateBannerShows} both read it. */
function watchedFaults(sessions: readonly FleetSession[]): { watched: number; faults: { at: number; text: string }[] } | null {
  // `?? null`: the live frame is cast, not revived (`asFleetMsg`), so an older
  // server's row can lack the key at runtime — the same tolerance
  // `substrateFault` itself applies to its own field.
  //
  // The population is the rows a supervisor is WATCHING (fresh heartbeat):
  // `running` OR `restarting`. During the very fault this banner exists for,
  // the SERVER's own tmux probe reads unknown too, so `alive` arrives false
  // and every faulted row's lifecycle classifies 'restarting' — never
  // 'running'. A running-only filter therefore could not fire in exactly the
  // fleet-wide event (branch review, confirmed blocking). A benignly
  // restarting row without a marker still suppresses the fleet-wide sentence
  // below, correctly: it is a watched row not reporting the fault.
  const watched = sessions.filter((s) => {
    const l = s.lifecycle ?? null;
    return l === 'running' || l === 'restarting';
  });
  if (watched.length === 0) return null;

  // EVERY watched row, not some: the partial case is real (one wrapper's
  // supervisor wedged, the rest fine) and belongs to the per-row chips — a
  // fleet-wide sentence over it would name a fault most of the fleet does not
  // have. Read through `substrateFault`, never `session.substrate` directly.
  const faults: { at: number; text: string }[] = [];
  for (const row of watched) {
    const f = substrateFault(row);
    if (f === null) return null;
    faults.push(f);
  }
  return { watched: watched.length, faults };
}

/** Does the substrate banner show? Every watched row reports the fault. The banner stack asks it (W2 Task S2c,
 *  BannerStack.tsx). */
export function substrateBannerShows(sessions: readonly FleetSession[]): boolean {
  return watchedFaults(sessions) !== null;
}

export function SubstrateBanner({
  store = useFleetStore,
}: {
  store?: FleetStore; // injectable for tests — the CoordBanner idiom
}): ReactNode {
  const sessions = store((s) => s.sessions);

  const found = watchedFaults(sessions);
  if (found === null) return null;
  const { faults } = found;

  // The most-common reason, shown once — seventeen supervisors probing one
  // wedged server overwhelmingly agree on the text, and the odd one out
  // (an unreadable marker's synthesized reason, say) still has its own chip.
  // Insertion-ordered Map + strict `>`: a tie goes to the first-seen text,
  // deterministically.
  const counts = new Map<string, number>();
  for (const f of faults) counts.set(f.text, (counts.get(f.text) ?? 0) + 1);
  let commonest = '';
  let best = 0;
  for (const [text, n] of counts) {
    if (n > best) { best = n; commonest = text; }
  }

  const n = found.watched;
  return (
    // `tone="attention"` and not sticky, which is what the old rule set: the
    // sessions are still RUNNING, unattached, and recovery is a human at a
    // terminal (spec §1), so there is no action here to keep in reach while
    // scrolling. The <code> drops to mono from Banner's base — the
    // `substrate-banner-reason` class said the same two declarations.
    // `substrate-banner` carries NO styling — it is a hook class, the same
    // device `btn-primary` and `sheet-panel` are: a stable selector that says
    // WHICH banner this is. `Banner`'s own base class cannot, since the host
    // banner wears it too, and substrate-banner.test.tsx exists to tell the
    // two apart on a screen that renders both.
    <Banner tone="attention" className="substrate-banner">
      tmux unreachable on the fleet host — {n} {n === 1 ? 'session reports' : 'sessions report'} it
      {' '}(<code>{commonest}</code>);
      sessions are still running unattached. Remedy: restart tmux or reboot.
    </Banner>
  );
}
