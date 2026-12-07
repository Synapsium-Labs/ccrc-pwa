/** The session hook's deny arms (collaboration design 2026-12-01 §6.3, §8; plan
 *  `docs/superpowers/plans/2026-12-04-overlord-collab-g-hook-groundwork.md`, Tasks 2 and 4). Ring L0, context K: pure
 *  vocabulary, no import.
 *
 *  Every deny the hook itself decides in `ccd/session-hook.sh` names one of these ids (`deny_arm=<id>` beside its
 *  `_hook_deny_json` call, and the approval park's own print), and the hook's `deny` report carries it, with the tool and the
 *  arm's rule word where it holds one, never the command. The approval wait's ruled deny is deliberately unreported and has no
 *  id: it relays a ruling a coordinator, the operator or the Overlord made. `session-hook-collab-g.test.ts` holds this list
 *  equal to the hook's sites in both directions. */
const HOOK_DENY_ARM_MAP = {
  'mail-hold': 'a mail call the mail hold refuses while the session is held (mail-hold.jq)',
  'graph-gate': 'a search before the session has asked its knowledge graph',
  'merge-bypass': 'an admin merge, or a merge mutation through the api, that skips the merge queue',
  'workspace-add': "a dispatched child's own workspace add",
  'kit-run': "a dispatched child's hand run with the plain kit",
  'worker-ready': "a wave's session marking its own pull request ready, or opening one that is not a draft",
  'role-skill': "a subagent loading a role skill (the worker's, the coordinator's or the reviewer's)",
  'launch-profile': "a tool, agent type or skill the session's launch profile does not list",
  'forbidden-call': 'a call the forbidden-call classifier refuses; its rule is the classifier category',
  'fable-model': 'an Agent, Task or Workflow call that names a Fable model',
  'test-slice': 'a test or typecheck run outside the fleet test slice',
  'reader-guard': "a reader's write door, a fourth reader, or a subagent off the pinned model",
  'fan-out-model': 'an Agent or Workflow call that names no model (or no effort)',
  'approval-park': 'a call parked for an approval, denied with the park message',
} as const;
export type HookDenyArm = keyof typeof HOOK_DENY_ARM_MAP;
export const HOOK_DENY_ARMS = Object.keys(HOOK_DENY_ARM_MAP) as HookDenyArm[];
export function isHookDenyArm(v: unknown): v is HookDenyArm {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(HOOK_DENY_ARM_MAP, v);
}
