/** The session hook's reports, on the wire (Overlord design spec §3.6 H1, §3.3.10 C55, §3.3.11 H12, §3.8, §7.4, Table 11.1e
 *  "The hook's reports"; plan `docs/superpowers/plans/2026-11-14-overlord-w1/w1-door-process.md`, Task 7). Ring L0, context K:
 *  pure vocabulary; its one import is the deny arms' type (`hook-deny-arms.ts`, collaboration G).
 *
 *  The hook reports what the session really did through ONE door, `POST /api/sessions/:id/report`, one kind a body (slug
 *  `hook-reports-share-one-door`): the witness of a door tool call (gates B's step 7a looks it up), a reader's start and stop,
 *  a quiet turn's end clearing the readers, a model switch (door process B2 sends it), and "picked up", the id of an operator
 *  message whose nudge line the prompt carried. Each report fails open on the hook's side: one it cannot send is lost, never
 *  retried, so nothing graded from the hook's side alone may claim more than the reports prove (closed-book reads the
 *  server's read ledger instead, ruled F10). The witness key's header is `continuity-door.ts#WITNESS_KEY_HEADER`. The one
 *  exception (Overlord W1 chat, PR B) is `reply`, the Overlord's reply at a main-turn Stop: nothing later heals a lost reply,
 *  so the hook spools it and resends it at the next Stop, and the private store's key makes a resend a replay. */
import type { HookDenyArm } from './hook-deny-arms.js';

/** The report kinds, each with what it says. Every body names one. */
const HOOK_REPORT_KIND_MAP = {
  witness: 'a door tool call the hook let through, keyed by the call digest (plan question 6)',
  'reader-start': 'a subagent started, with its agent id and type',
  'reader-stop': 'a subagent stopped, with its agent id',
  'readers-clear': 'a main-thread turn ended with no background work: no reader runs',
  'model-switch': "the session's model changed inside a generation (door process B2's events)",
  'picked-up': "the prompt carried an operator message's nudge line: that message was picked up",
  reply: "a main-thread turn of the designated session ended with text: the Overlord's reply, recorded in the private store",
  // Collaboration G (design 2026-12-01 §2.2, §6.2, §6.3, §8): stored for later pieces, read by nothing in G.
  deny: "the hook denied a call: the arm's id, the tool and the arm's rule word, never the command",
  loop: 'the same deny repeated a third time in a row on the main thread: its fingerprint and count',
  'turn-end': "a dispatched child's main-thread turn ended: its word, text and tool counts; the door runs the turn report's verdict and answers its word; the report itself is never stored (only the mail holds its text)",
} as const;
export type HookReportKind = keyof typeof HOOK_REPORT_KIND_MAP;
export const HOOK_REPORT_KINDS = Object.keys(HOOK_REPORT_KIND_MAP) as HookReportKind[];
export function isHookReportKind(v: unknown): v is HookReportKind {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(HOOK_REPORT_KIND_MAP, v);
}

/** How a reported model switch came about (door process B2): `switched` is a change Claude Code reported, `typed-refused` a
 *  typed `/model` the prompt arm refused, which changed nothing and is never drift. */
const MODEL_SWITCH_HOW_MAP = {
  switched: 'the model changed (PostModelSwitch)',
  'typed-refused': 'a typed /model the prompt arm refused; nothing changed',
} as const;
export type ModelSwitchHow = keyof typeof MODEL_SWITCH_HOW_MAP;
export const MODEL_SWITCH_HOWS = Object.keys(MODEL_SWITCH_HOW_MAP) as ModelSwitchHow[];
export function isModelSwitchHow(v: unknown): v is ModelSwitchHow {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(MODEL_SWITCH_HOW_MAP, v);
}

/** One report as the door takes it, after `hookReportOf` (`server/src/continuity/hookReports.ts`) narrowed the body. `at` is
 *  the hook's clock; every window the server reads uses its own `receivedAt` instead. */
export type HookReport =
  | { readonly kind: 'witness'; readonly key: string; readonly tool: string; readonly agentId: string | null; readonly at: number }
  | { readonly kind: 'reader-start'; readonly agentId: string; readonly agentType: string | null; readonly at: number }
  | { readonly kind: 'reader-stop'; readonly agentId: string; readonly at: number }
  | { readonly kind: 'readers-clear'; readonly at: number }
  | { readonly kind: 'model-switch'; readonly how: ModelSwitchHow; readonly from: string | null; readonly to: string | null; readonly at: number }
  | { readonly kind: 'picked-up'; readonly messageId: number; readonly at: number }
  /** The one report that spools on the hook's side (slug `reply-report-spools`): `droppedBefore` counts the spooled bodies the
   *  hook dropped before this one, or null for none. `text` names nothing of the harness that wrote it: everything behind the door
   *  reads the body alone, so another harness's adapter can send the same report. */
  | { readonly kind: 'reply'; readonly entryUuid: string; readonly turnAt: number; readonly text: string; readonly truncated: boolean;
      readonly droppedBefore: number | null;
      /** The message ids the turn's own prompt rows name (call 1953), required and possibly empty; `answersCut` when the hook named
       *  more than it may send and sent the newest (an absent flag reads false). They say what the reply answered; the server
       *  verifies each, and its own window only widens off the record (`replyLinks`). */
      readonly answers: readonly number[]; readonly answersCut: boolean;
      /** What opened the turn (chat B carries, rule 1), and the keys of the replies of the turns that launched the background tasks
       *  whose notices the turn holds (shape B). An older hook sends neither: `other` and none (`hookReportOf`). */
      readonly opener: ReplyOpener; readonly carries: readonly string[];
      readonly at: number }
  /** A deny (collaboration G, §6.3): which arm, the tool, and the arm's rule word where it has one. Never the command. */
  | { readonly kind: 'deny'; readonly arm: HookDenyArm; readonly tool: string; readonly rule: string | null; readonly at: number }
  /** The third repeat of one deny fingerprint on the main thread (§6.2). `tool` is the marker's own field (D-9328). */
  | { readonly kind: 'loop'; readonly fp: string; readonly n: number; readonly source: LoopSource; readonly tool: string;
      readonly firstAt: number; readonly lastAt: number; readonly at: number }
  /** A child's main-thread turn end (§2.2). Never stored: the door runs the turn report's verdict over it (section 2) and answers the verdict's word. `text` only with the word
   *  `text`; the counts are null (unmeasured, never 0) on `start-not-in-tail`. `stopAt` is the marker's own time. `toolsCut`:
   *  the hook stopped reading commands at its per-turn budget, so the counts are cut, never complete (review 4958 F1).
   *  `sinceAt`: the previous Stop's `stopAt` from the hook's marker, the span the verdict reads (X5c, D-9413); `null` when the hook
   *  sent none (a G hook, or no previous Stop), never 0; a sent value never exceeds `stopAt`. */
  | { readonly kind: 'turn-end'; readonly word: TurnEndWord; readonly text: string | null; readonly truncated: boolean;
      readonly stopAt: number; readonly tools: number | null; readonly plumb: number | null; readonly toolsCut: boolean;
      readonly sinceAt: number | null; readonly at: number };

/** The turn-end arm of the hook's report, named once here so a reader names the arm, never its kind's word. */
export type TurnEndReport = Extract<HookReport, { readonly kind: 'turn-end' }>;

/** The turn-end report's three words (§2.2): the turn's text was found, the turn was found with no text, or the turn's start
 *  was not in the tail the hook read (then nothing about the turn is measured). */
const TURN_END_WORD_MAP = {
  text: 'the turn was found and ended with text',
  'no-text': 'the turn was found and had no text',
  'start-not-in-tail': "the turn's start was not in the tail the hook read: unmeasured",
} as const;
export type TurnEndWord = keyof typeof TURN_END_WORD_MAP;
export const TURN_END_WORDS = Object.keys(TURN_END_WORD_MAP) as TurnEndWord[];
export function isTurnEndWord(v: unknown): v is TurnEndWord {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(TURN_END_WORD_MAP, v);
}

/** What a loop counts (§6.2): repeated denies, and (section 6.2's own piece) repeated failures. G folds denies only (D-9329). */
const LOOP_SOURCE_MAP = {
  deny: 'the same deny, repeated',
  failure: 'the same failed tool, repeated (section 6.2)',
} as const;
export type LoopSource = keyof typeof LOOP_SOURCE_MAP;
export const LOOP_SOURCES = Object.keys(LOOP_SOURCE_MAP) as LoopSource[];
export function isLoopSource(v: unknown): v is LoopSource {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(LOOP_SOURCE_MAP, v);
}

/** The turn-end text's cut, in UTF-8 bytes, made by the hook (§2.2). */
export const TURN_END_TEXT_MAX_BYTES = 16384;
/** A loop fingerprint: the first 16 hex of the SHA-256 of its text cut to 120 characters (§6.2; the hook's `LOOP_FP_JQ`, D-9339). */
export const LOOP_FP_RE = /^[0-9a-f]{16}$/;
/** A deny arm's rule word (the classifier's category, the test slice's verdict, the fan-out case `agent` or `workflow`): short
 *  kebab case. The reader guard sends none,
 *  so its cases share one fingerprint. */
export const DENY_RULE_RE = /^[a-z0-9-]{1,40}$/;
/** The repeat that reports a loop (§6.2: the third). The door takes any n from 2 (D-9331). */
export const LOOP_THIRD = 3;
/** A tool name in a deny or loop report: printable, at most this many characters. */
export const TOOL_NAME_MAX = 128;

/** What OPENED a reply's turn, as the hook's reader reports it (chat B carries, rule 1): `prompt` when a real prompt row did, `other`
 *  for anything else (a task notice, a typed command, a scheduled wake, a resume at idle, a message absorbed alone, or a turn the
 *  reader bounded by no reported key). `hookReportOf` is its one reader: an absent field (an older hook) or any other word reads
 *  `other`, so a mistake there falls off the record (`replyLinks`). */
export type ReplyOpener = 'prompt' | 'other';
/** Whether a value is one of the two words (the store's input check; the parser reads any other value as `other` itself). */
export const isReplyOpener = (v: unknown): v is ReplyOpener => v === 'prompt' || v === 'other';

/** The witness key (plan question 6, slug `witness-key-is-the-call-digest`): the sha256, as 64 lowercase hex, of the tool's full
 *  name (`mcp__door__<name>`), one newline, and the tool input printed by `jq -cS` with its trailing newline removed (`{}` for
 *  an absent input). The hook computes it from the `PreToolUse` payload and the door process from the MCP call, both through
 *  `jq -cS`. It is not W2's dedupe key (slug `witness-key-is-not-the-dedupe-key`). */
export const WITNESS_KEY_SHAPE = /^[0-9a-f]{64}$/;
/** A door tool's full name as the hook sees it: Claude Code's prefix for the `door` tool server, then the tool's own name. */
export const DOOR_TOOL_PREFIX = 'mcp__door__';
/** A door tool name's grammar after the prefix: the door names, each space as `_` (`door-tools.test.ts` holds the table to it). */
export const DOOR_TOOL_NAME_RE = /^[a-z][a-z0-9_]{0,63}$/;
/** An agent id, as the hook's roster keeps it (D-5232): wholly `[A-Za-z0-9_-]`, 1 to 64 characters. */
export const AGENT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Whether `v` is such an agent id: the one guard over `AGENT_ID_RE` (desktop polish H1b, D-8862; review 2961 F6 and review
 *  2978 F5). The hook state reader, the continuity hook reports and the helpers' `isHelperId` all read it. */
export const isAgentId = (v: unknown): v is string => typeof v === 'string' && AGENT_ID_RE.test(v);
/** An agent type, a model name: printable text up to these many characters. */
export const AGENT_TYPE_MAX = 128;
export const REPORT_MODEL_MAX = 128;

/** STARTING VALUES (plan question 12; the spec-fixes run adds them to Table 11.5b). */
/** A witness counts for a write received at most this long after it, by the server's clock. */
export const WITNESS_WINDOW_MS = 120_000;
/** Witness rows are kept this long. */
export const WITNESS_KEEP_MS = 24 * 3_600_000;
/** Reader and model-switch rows, and the witness checks, are kept this long. */
export const REPORT_KEEP_MS = 7 * 24 * 3_600_000;
/** A reader start with no stop and no turn-end clear this old makes `readersRunning` unmeasured. */
export const READER_STALE_MS = 30 * 60_000;
/** The hook's bound on one report's send, in seconds (`_hook_timeout`). ccd/session-hook.sh carries a copy, held equal by its test. */
export const REPORT_TIMEOUT_S = 3;
