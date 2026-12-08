// The research rows' retention cutoffs (Overlord spec §9.4 rule 10, Table 3.9c; plan
// docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md, Task 3; ruling 2). Ring L1, context C5 (Coordination): pure,
// total, no I/O, no clock.
//
// Questions and records are kept under the response rows' one retention setting, on the response lane's pass: one setting, one
// sweep. Pages hold web text and go at seven days whatever the setting. An unreadable setting deletes no question or record
// (slug `retention-unreadable-deletes-nothing`, for the rows the setting governs), and still the old pages. The egress count's
// rows are kept a day, the throttle's window with a margin.
import { EGRESS_REFUSAL_KEEP_MS, RESEARCH_BOUNDS } from '../../../shared/research.js';

const DAY_MS = 86_400_000;

/** The retention setting as the response lane reads it: days, or unreadable. */
export type RetentionSetting = { readonly ok: true; readonly days: number } | { readonly ok: false; readonly detail: string };

export interface ResearchCutoffs {
  /** Questions (with their pages and records) at or before this time go; null deletes none. */
  readonly questionsBefore: number | null;
  /** Pages at or before this time go, whatever the setting. */
  readonly pagesBefore: number;
  /** Egress count rows at or before this time go. */
  readonly refusalsBefore: number;
}

export function researchRetentionCutoffs(now: number, setting: RetentionSetting): ResearchCutoffs {
  return {
    questionsBefore: setting.ok ? now - setting.days * DAY_MS : null,
    pagesBefore: now - RESEARCH_BOUNDS.pageRetentionDays * DAY_MS,
    refusalsBefore: now - EGRESS_REFUSAL_KEEP_MS,
  };
}
