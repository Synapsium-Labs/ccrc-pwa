// L1, pure: every word the first-run panel shows, and the one small decision it needs (effortless install, wave 10;
// spec 2026-12-05 §2.7). No React, no store.
import type { FirstRunStep, FirstRunWire } from '../../../shared/firstRun';

export const FIRST_RUN_TEXT = {
  heading: 'Overlord is installed.',
  pageTitle: 'Set up this box',
  claudeTitle: 'Sign in to Claude',
  projectTitle: 'Add a project',
  sessionTitle: 'Start your first session',
  darkLine: 'Run in a terminal on this box:',
  armedLink: 'Sign in on the Accounts page',
  // Step 2's button is the Add project door, named by `PROJECT_ADD_TEXT.open` wherever it is drawn (fix round 2).
  startSession: 'Start your first session',
  unavailable: 'This server does not answer the first-run steps.',
  loading: 'Loading…',
} as const;

export const FIRST_RUN_STATE_LABEL: Readonly<Record<FirstRunStep, string>> = {
  done: 'Done',
  open: 'Not done yet',
  unmeasured: 'Could not be checked',
};

export type FirstRunStepId = 'claude' | 'project' | 'session';

export const FIRST_RUN_STEP_IDS: readonly FirstRunStepId[] = ['claude', 'project', 'session'];

/** The current step: the first that is not `done`; null when all three are done. */
export function currentFirstRunStep(wire: Pick<FirstRunWire, 'claude' | 'project' | 'session'>): FirstRunStepId | null {
  for (const id of FIRST_RUN_STEP_IDS) if (wire[id] !== 'done') return id;
  return null;
}
