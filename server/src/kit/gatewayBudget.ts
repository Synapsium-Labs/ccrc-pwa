// L1 policy, context C12 (Kit): the credential gateway's own budget (Kit W4, Task 2; open choice 8). Pure token buckets: 60 calls
// a minute per launch and 600 per service, each refilling evenly over the minute. A protection of the server and of later
// passthrough services that have no rate service of their own; the Linear proxy's own buckets still apply behind it.
//
// Pure: the state is passed in and a new one returned (the input is never changed), and the time is an argument, never read here.
// The caller (the gateway door, L4) holds the one state between calls. A refused take charges neither bucket.
import type { GatewayService } from '../../../shared/gateway.js';

/** Calls a minute per launch, and per service (open choice 8). */
export const GATEWAY_BUDGET_PER_LAUNCH = 60;
export const GATEWAY_BUDGET_PER_SERVICE = 600;
const WINDOW_MS = 60_000;

/** One bucket: the tokens it held at `at` (epoch milliseconds). A key with no bucket is full. */
interface Bucket { readonly tokens: number; readonly at: number }

/** The buckets, keyed by launch id and by service. Only a bucket short of full is kept: a refilled one is dropped at the next
 *  take, so the state holds the launches of about the last minute, not every launch ever seen. */
export interface BudgetState {
  readonly launches: Readonly<Record<string, Bucket>>;
  readonly services: Readonly<Record<string, Bucket>>;
}

export type BudgetVerdict = { ok: true } | { ok: false; retryAfterS: number };

export const emptyBudgetState = (): BudgetState => ({ launches: {}, services: {} });

/** A bucket's tokens at `now`: what it held plus the even refill since, capped at the capacity. A clock that went back refills
 *  nothing. */
const level = (b: Bucket | undefined, cap: number, now: number): number =>
  b === undefined ? cap : Math.min(cap, b.tokens + (Math.max(0, now - b.at) * cap) / WINDOW_MS);

const own = (r: Readonly<Record<string, Bucket>>, k: string): Bucket | undefined => (Object.hasOwn(r, k) ? r[k] : undefined);

/** Whole seconds until a bucket at `tokens` holds one token: at least one. */
const waitS = (tokens: number, cap: number): number => Math.max(1, Math.ceil(((1 - tokens) * WINDOW_MS) / cap / 1000));

/** The buckets still short of full at `now`, each re-stated at `now`, with the taken key's bucket `mine` in place of its own (none
 *  when it is full). Built by `Object.fromEntries`, which defines each key as an own property, so no id can reach a prototype. */
function settled(r: Readonly<Record<string, Bucket>>, cap: number, now: number, key: string, mine: Bucket): Record<string, Bucket> {
  const out: [string, Bucket][] = [];
  for (const [k, b] of Object.entries(r)) {
    if (k === key) continue;
    const t = level(b, cap, now);
    if (t < cap) out.push([k, { tokens: t, at: Math.max(now, b.at) }]);
  }
  if (mine.tokens < cap) out.push([key, mine]);
  return Object.fromEntries(out);
}

/** The state to keep after a call: the take's `next` only when the call passed, so a refused call, and a call in shadow, spend
 *  nothing (the take is computed before the verdict, which reads its answer, so it is kept or dropped here, after it). */
export const budgetAfter = (verdict: { readonly kind: string }, state: BudgetState, next: BudgetState): BudgetState =>
  (verdict.kind === 'pass' ? next : state);

/** One call's take: both buckets must hold a token, or the call is refused with the longer of the two waits and nothing taken. */
export function gatewayBudgetTake(state: BudgetState, key: { launch: string; service: GatewayService }, now: number): { verdict: BudgetVerdict; next: BudgetState } {
  const launchBucket = own(state.launches, key.launch);
  const serviceBucket = own(state.services, key.service);
  const l = level(launchBucket, GATEWAY_BUDGET_PER_LAUNCH, now);
  const s = level(serviceBucket, GATEWAY_BUDGET_PER_SERVICE, now);
  const ok = l >= 1 && s >= 1;
  const verdict: BudgetVerdict = ok ? { ok: true }
    : { ok: false, retryAfterS: Math.max(l >= 1 ? 1 : waitS(l, GATEWAY_BUDGET_PER_LAUNCH), s >= 1 ? 1 : waitS(s, GATEWAY_BUDGET_PER_SERVICE)) };
  // A bucket's `at` never moves back, so a clock that went back cannot be used to refill it twice.
  const launches = settled(state.launches, GATEWAY_BUDGET_PER_LAUNCH, now, key.launch,
    { tokens: ok ? l - 1 : l, at: Math.max(now, launchBucket?.at ?? now) });
  const services = settled(state.services, GATEWAY_BUDGET_PER_SERVICE, now, key.service,
    { tokens: ok ? s - 1 : s, at: Math.max(now, serviceBucket?.at ?? now) });
  return { verdict, next: { launches, services } };
}
