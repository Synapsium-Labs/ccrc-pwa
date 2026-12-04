// The programme header's counters and picker rows (desktop polish wave 234; spec 2026-12-03 §2). Ring L1: pure, no store, no
// component. Nothing here derives a fact a second time: each counter reads the owner that already decides it.
//   Active  — this programme's runs whose state is in `ACTIVE_RUN_STATES` (the rule `runsLineLabel` and the dispatch cap use),
//             over the fleet's cap in force (`capInForce`, read by the screen). The cap is fleet-wide; the hover says so.
//   Open    — `openRunsOf`, the one open-run measurement.
//   Stalled — the open runs the stuck band's own predicate calls stuck (`isStuckRun`, handed in by the screen: it lives in a
//             component file, which an L1 module does not import).
//   Waiting — the chip's own number (`programmeWaitingCount`, handed in); danger when an open item of this programme blocks.
// A counter whose frame has not landed reads "—", never 0 (`NO_FRAME`): "not heard yet" is not zero.
import { ACTIVE_RUN_STATES, type ProgrammeRow, type RunSummary } from '../../../shared/api';
import type { ItemView } from '../../../shared/ledgers';
import { runState } from '../fleet/runWords';
import { lifecycleOf, lifecycleWord } from '../screens/programmeLifecycleWords';
import { openRunsOf } from './ledgerWords';

export const NO_FRAME = '—';

export type CounterKey = 'active' | 'open' | 'stalled' | 'waiting';
export type CounterTone = 'neutral' | 'warning' | 'danger';
/** The tab a counter opens: the runs (Runs & claims) or the operator's list (Waiting on you). */
export type CounterTab = 'runs' | 'waiting';

export interface Counter {
  readonly key: CounterKey;
  readonly label: string;
  readonly value: string;
  readonly tone: CounterTone;
  readonly tab: CounterTab;
  /** The hover's sentence, for the pills that need one (Active's cap); null otherwise. */
  readonly title: string | null;
}

export interface CounterFacts {
  readonly slug: string;
  /** Every run the runs frame holds, or null before it lands. */
  readonly runs: readonly RunSummary[] | null;
  /** The fleet's cap in force, or null before the caps read answers (or when it failed). */
  readonly cap: number | null;
  /** `programmeWaitingCount` for this programme, or null before the waiting and fleet frames. */
  readonly waiting: number | null;
  /** The waiting frame's open items (any programme's), for the blocking tone. */
  readonly items: readonly ItemView[];
  readonly isStuck: (run: RunSummary) => boolean;
}

const isActive = (r: RunSummary): boolean => (ACTIVE_RUN_STATES as readonly string[]).includes(runState(r));

/** Whether an open item of this programme blocks: the waiting counter's danger tone and the Waiting tab's. */
export const programmeBlocks = (slug: string, items: readonly ItemView[]): boolean =>
  items.some((i) => i.program === slug && i.state === 'open' && i.neededBy === 'blocking');

function activeTitle(mine: number, cap: number | null, fleet: number): string {
  const head = `${mine} of this programme's runs ${mine === 1 ? 'is' : 'are'} active`;
  return cap === null ? `${head}; the fleet's cap is not known yet` : `${head}; the fleet's cap is ${cap}, with ${fleet} active across the fleet`;
}

/** The four counters, in the header's order. */
export function programmeCounters(f: CounterFacts): Counter[] {
  const waitingTone: CounterTone = f.waiting === null || f.waiting === 0 ? 'neutral' : programmeBlocks(f.slug, f.items) ? 'danger' : 'warning';
  const waiting: Counter = { key: 'waiting', label: 'Waiting', value: f.waiting === null ? NO_FRAME : String(f.waiting), tone: waitingTone, tab: 'waiting', title: null };
  if (f.runs === null) {
    const dash = (key: CounterKey, label: string, title: string | null): Counter => ({ key, label, value: NO_FRAME, tone: 'neutral', tab: 'runs', title });
    return [dash('active', 'Active', 'The runs have not been heard yet'), dash('open', 'Open', null), dash('stalled', 'Stalled', null), waiting];
  }
  const open = openRunsOf(f.slug, f.runs);
  const active = open.filter(isActive).length;
  const stalled = open.filter(f.isStuck).length;
  return [
    { key: 'active', label: 'Active', value: f.cap === null ? String(active) : `${active} / ${f.cap}`, tone: 'neutral', tab: 'runs',
      title: activeTitle(active, f.cap, f.runs.filter(isActive).length) },
    { key: 'open', label: 'Open', value: String(open.length), tone: 'neutral', tab: 'runs', title: null },
    { key: 'stalled', label: 'Stalled', value: String(stalled), tone: stalled > 0 ? 'danger' : 'neutral', tab: 'runs', title: null },
    waiting,
  ];
}

export interface PickerRow {
  readonly slug: string;
  readonly title: string;
  /** The lifecycle's word, or null for a row that carries none (an older server). */
  readonly state: string | null;
  readonly current: boolean;
}

/** The picker's rows: every programme the programmes read lists, by title, the open one first; the open one is listed even
 *  before that read answers, so the picker always names where the operator is. */
export function programmePickerRows(rows: readonly ProgrammeRow[] | null, current: string): PickerRow[] {
  const out = (rows ?? []).map((r): PickerRow => {
    const l = lifecycleOf(r);
    return { slug: r.slug, title: r.title === '' ? r.slug : r.title, state: l === null ? null : lifecycleWord(l), current: r.slug === current };
  });
  if (!out.some((r) => r.current)) out.push({ slug: current, title: current, state: null, current: true });
  return out.sort((a, b) => (a.current === b.current ? a.title.localeCompare(b.title) : a.current ? -1 : 1));
}
