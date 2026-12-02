// L1 policy, context C12 (Kit): the credential gateway's one verdict (Kit W4, Task 2; spec 2026-11-27 §5). Every gateway call is
// decided here, from facts the doors (L4) measured: the service and the tool, the launch's attribution, the credential it
// presented, the launch record ccd wrote, the kit, the lane and the budget. Pure: no `fs`, no fastify, no clock; the digest and
// the comparison are injected, so `node:crypto` (and `timingSafeEqual` over equal-length buffers) stays with the caller.
//
// A launch credential is attribution and an accident guard on one Unix user, not a wall: any process of that user can read
// another's files and environment. It makes a cross-session use impossible by accident and ties every call to one launch.
//
// The order, each refusal answering at once: service, tool; attribution (a fleet launch's word is the attribution's own, in
// either lane: identity is the box-token lanes' check, not the gateway's to shadow); no credential presented; the record absent
// or unmeasured; the digest not the record's; the kit (a fleet launch's pin, a hand launch's record); a hand launch asking a write
// tool (`hand-write-refused`: a hand run may only read, the Linear programme's ruling); then the lane, where shadow
// answers what live would have; last, live only, the budget. An unmeasured read never passes and never reads as "no".
import { GATEWAY_SERVICES, GATEWAY_TOOLS, type GatewayService, type GatewayTool, type GatewayWord, type LaunchRecord } from '../../../shared/gateway.js';
import type { KitEntry, KitPin } from '../../../shared/kit.js';
import type { AttributionRead } from '../coord/openRun.js';
import type { BudgetVerdict } from './gatewayBudget.js';

/** A read as the gateway's reads answer it (`gatewayReads.ts`): the value, a proven absence, or why it could not be measured. */
export type Measured<T> = { kind: 'read'; value: T } | { kind: 'absent' } | { kind: 'unmeasured'; detail: string };

export interface GatewayFacts {
  service: string;
  tool: string;
  launch: { kind: 'fleet'; id: string; attribution: AttributionRead } | { kind: 'hand'; id: string };
  /** The credential the call presented, or null when it presented none. */
  presented: string | null;
  record: Measured<LaunchRecord>;
  /** The fleet launch's pin; null for a hand launch, whose entries ride its record. */
  pin: Measured<KitPin> | null;
  lane: 'live' | 'shadow';
  budget: BudgetVerdict;
}

export type GatewayVerdict =
  | { kind: 'pass'; tool: GatewayTool }
  | { kind: 'shadow'; would: 'pass' | GatewayWord }
  | { kind: 'refused'; word: GatewayWord | string; retryAfterS?: number };

const isService = (s: string): s is GatewayService => Object.hasOwn(GATEWAY_SERVICES, s);
const names = (entries: readonly KitEntry[], pkg: string): boolean => entries.some((e) => e.name === pkg);

/** The kit check: the word, or null when the kit names the service's package. A fleet launch's kit is its pin (absent: no kit
 *  names it; unmeasured, or no pin handed over at all: not measured); a hand launch's is its record's entries (none: no kit). */
function kitWord(f: GatewayFacts, record: LaunchRecord, pkg: string): GatewayWord | null {
  if (f.launch.kind === 'hand') return record.entries !== null && names(record.entries, pkg) ? null : 'kit-lacks-service';
  if (f.pin === null || f.pin.kind === 'unmeasured') return 'kit-unmeasured';
  if (f.pin.kind === 'absent') return 'kit-lacks-service';
  return names(f.pin.value.entries, pkg) ? null : 'kit-lacks-service';
}

/** Every check before the lane, in order: the first gateway word, the attribution's own word, or the tool when all hold. */
type Checked = { kind: 'word'; word: GatewayWord } | { kind: 'identity'; word: string } | { kind: 'tool'; tool: GatewayTool };

function checked(f: GatewayFacts, digestOf: (s: string) => string, same: (a: string, b: string) => boolean): Checked {
  const word = (w: GatewayWord): Checked => ({ kind: 'word', word: w });
  if (!isService(f.service)) return word('unknown-service');
  const tool = GATEWAY_TOOLS.find((t) => t.service === f.service && t.name === f.tool);
  if (tool === undefined) return word('unknown-tool');
  // The attribution reaches the caller as the proxy reads it (`linear/proxyRoutes.ts`, `attributed.error`): its word is the
  // refusal, unchanged. That mapping has no exported owner beyond `AttributionRead` itself, so it is read the same way here.
  if (f.launch.kind === 'fleet' && !f.launch.attribution.ok) return { kind: 'identity', word: f.launch.attribution.error };
  if (f.presented === null) return word('launch-credential-missing');
  if (f.record.kind === 'absent') return word('launch-credential-absent');
  if (f.record.kind === 'unmeasured') return word('launch-credential-unmeasured');
  if (!same(digestOf(f.presented), f.record.value.digest)) return word('launch-credential-mismatch');
  const kit = kitWord(f, f.record.value, GATEWAY_SERVICES[f.service].package);
  if (kit !== null) return word(kit);
  // A hand launch (`ccrc run`) may only read: its write tools are refused before any Linear call (the Linear programme's ruling).
  if (f.launch.kind === 'hand' && tool.write) return word('hand-write-refused');
  return { kind: 'tool', tool };
}

export function gatewayVerdict(f: GatewayFacts, digestOf: (s: string) => string, same: (a: string, b: string) => boolean): GatewayVerdict {
  const c = checked(f, digestOf, same);
  // Identity is never shadowed: a launch the registry does not vouch for is refused in either lane.
  if (c.kind === 'identity') return { kind: 'refused', word: c.word };
  if (f.lane === 'shadow') return { kind: 'shadow', would: c.kind === 'word' ? c.word : 'pass' };
  if (c.kind === 'word') return { kind: 'refused', word: c.word };
  return f.budget.ok ? { kind: 'pass', tool: c.tool } : { kind: 'refused', word: 'gateway-budget', retryAfterS: f.budget.retryAfterS };
}
