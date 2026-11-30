// The deciders of a pull request's automatic ticket (plan docs/superpowers/plans/2026-11-30-linear-automation-w9-auto-ticket.md,
// D-9205, D-9206, D-9208): ring L1 (pure: no fs, no db, no fastify, no clock), context Coordination. It decides; the lane
// gathers the facts and acts.
import type { AutoTicketChoice, AutoTicketOverride } from '../../../shared/plan.js';

/** Whether a project files a ticket for its pull requests: never without a team key, whatever the setting; else the
 *  project's override when it is not `default`, else the global choice (D-9205). */
export function autoTicketFor(
  project: { teamKey: string | null; autoTickets: AutoTicketOverride }, global: AutoTicketChoice,
): boolean {
  if (project.teamKey === null) return false;
  return autoTicketResolved(project.autoTickets, global) === 'on';
}

/** What a project's override resolves to (what `Default` shows in the console). */
export function autoTicketResolved(override: AutoTicketOverride, global: AutoTicketChoice): AutoTicketChoice {
  return override === 'default' ? global : override;
}
