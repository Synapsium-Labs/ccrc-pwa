// The overview card's goal rows, read (desktop polish wave 233; spec 2026-11-29 §2.8; plan 2026-12-05-overview-card-goals.md).
// Ring L4: a hook that reads and decides nothing.
//
// THE CARD'S ONE NEW READ. The rows come from the plan read the programme screen's Work map draws from (`GET
// /api/programmes/:slug/plan`, held by `useWorkRead`), asked again when the programme's runs or items move (`planKey`, over the
// frames the store already holds). The hook is called only by `GoalRows`, which the Programme section draws in its body, and a
// folded section renders no body (`InspectorSection`): so the read is asked only while the section is open and the session has
// a programme, once on arrival or unfold and once per move of the key. The spec's address is the one the left panel's programme
// box links (`programmeSpecHref` over the waiting frame and the heard runs).
import type { RunSummary } from '../../../shared/api';
import { heardRuns } from '../fleet/useHeard';
import { programmeSpecHref } from '../ledgers/ledgerLinks';
import { useWorkRead } from '../ledgers/useWorkRead';
import { planKey } from '../ledgers/workRead';
import { useFleetStore } from '../stores/fleet';
import { goalSectionOf, type GoalSection } from './goalRowsWords';

const NO_RUNS: readonly RunSummary[] = [];

/** What the goal rows draw (`goalSectionOf`) and the pinned spec's address, or null when there is none to link. */
export function useProgrammeGoals(slug: string): { section: GoalSection; specAddress: string | null } {
  const key = useFleetStore((s) => planKey(slug, heardRuns(s) ?? NO_RUNS, s.waiting));
  const read = useWorkRead(slug, key);
  const specAddress = useFleetStore((s) => (s.waiting === null ? null : programmeSpecHref(slug, s.waiting.goals, heardRuns(s) ?? NO_RUNS)));
  return { section: goalSectionOf(read), specAddress };
}
