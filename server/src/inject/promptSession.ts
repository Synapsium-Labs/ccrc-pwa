// The console prompt route's tail, in one function (Overlord W2 home requests A, plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-home-requests.md` Task 3, HQ7, fix round 1 F1; slugs
// `next-step-tap-shares-the-prompt-route-tail`, `prompt-session-under-inject`). Ring L4, context C3 (Session Conversation,
// by its `inject/**` row). Moved out of `server.ts`'s
// `POST /api/sessions/:id/prompt` unchanged, so the typed path and the next-step tap (stage 2) run the same checks on the session
// they send to: the known id, the renewal hand-offs' `renewing` refusal, `sendPrompt` with the caller's draft rule, the refusal
// log line, and W1a's `operator-at-programme` mark after a sent prompt. The mark keeps one writer: this call.
//
// It decides nothing: `promptRenewing` (L1) says whether the session is between conversations, and `markOperatorPrompt` reads
// what to mark. The route maps each answer to its status, as it did inline.
import { markOperatorPrompt, liveStateOf, type PromptHandoffsCoord } from '../continuity/promptHandoffs.js';
import { promptRenewing } from '../continuity/renewNow.js';
import { refusalShape, sendPrompt, type SendDeps, type SendResult } from './send.js';

/** The ports the tail uses, declared by this consumer. `coord` is absent on a server with no coordination store. */
export interface PromptSessionDeps {
  /** The registry's known-id check (`server.ts`'s `knownId`): a registry-id word with a `$REG/<id>.uuid` row. */
  readonly knownId: (id: string) => Promise<boolean>;
  readonly send: SendDeps;
  readonly coord: PromptHandoffsCoord | undefined;
  readonly wall: () => number;
  readonly warn: (line: string) => void;
}

export interface PromptSessionOpts {
  readonly onDraft: 'replace' | 'refuse';
  readonly attachments: readonly string[];
  readonly resumeIfOwn?: 'whole';
  /** Asked inside the session's queue slot before the first key; `stop` answers `target-moved` and types nothing. */
  readonly recheck?: () => 'go' | 'stop';
}

export type PromptSessionAnswer = SendResult | { readonly ok: false; readonly error: 'unknown-session' | 'renewing' };

/** The known id, `renewing`, the send, the refusal log line and the mark, in that order. `target-moved` returns before the log
 *  and the mark, so the route can record or refuse the words as a new prompt. */
export async function promptSession(
  deps: PromptSessionDeps, id: string, text: string, opts: PromptSessionOpts,
): Promise<PromptSessionAnswer> {
  if (!(await deps.knownId(id))) return { ok: false, error: 'unknown-session' };
  // The renewal hand-offs (Overlord W1a, Tasks 2 and 3): a session between conversations answers `renewing` and the console
  // keeps the draft; a prompt typed marks the programmes the session coordinates or serves (`operator-at-programme`).
  if (deps.coord !== undefined && promptRenewing(liveStateOf(deps.coord, id))) return { ok: false, error: 'renewing' };
  // `resumeIfOwn` and `recheck` are passed only when the caller passed them.
  const res = await sendPrompt(deps.send, id, text, {
    onDraft: opts.onDraft, attachments: opts.attachments,
    ...(opts.resumeIfOwn === undefined ? {} : { resumeIfOwn: opts.resumeIfOwn }),
    ...(opts.recheck === undefined ? {} : { recheck: opts.recheck }),
  });
  if (!res.ok && res.error === 'target-moved') return res;
  if (!res.ok) deps.warn(`ccrc-server: prompt ${id}: ${res.error} ${refusalShape(res)}`); // D-6366: countable, no text
  else if (deps.coord !== undefined) markOperatorPrompt(deps.coord, id, deps.wall(), deps.warn);
  return res;
}
