import type { SessionRole } from './api.js';
import type { CardRenderer } from './continuity-card.js';
import type { ProbeClass } from './continuity.js';

/** The fleet's role vocabulary and its one table (Overlord design spec §3.3.9, C49; the spec is
 *  `docs/superpowers/specs/2026-11-09-overlord-design.md`). Ring L0, context K: pure vocabulary, type-only
 *  imports of siblings, no runtime import. The L1 reader `roleOf` consumes this table.
 *
 *  Columns that ship with values now: `longLived` (Table 3.3.9a), `sessionRole`, today's two-word
 *  view, which becomes a column read with one definition, `cardRenderer` (the card door piece of W1a,
 *  spec §3.3.3, C38 and C51): the renderer each role's card is drawn by; `auditor` and `replay` take `plain`,
 *  `probeSet` (the probe piece of W1a, spec §3.3.5, C41 and C52): the classes a role's probe rounds draw from, empty for
 *  a role that is not long-lived, and `launchProfile` (the launch-profile piece of W1a, spec §3.6 H1, §3.3.7 H14, §3.3.4 C39): the switches a
 *  role's sessions launch with. ccd reads it from `ccd/lib/launch-profiles.json`, a projection of this column held
 *  equal by `server/test/launch-profiles-file.test.ts`; a route field `profile` names the row a spawn applies.
 *
 *  `compactInstructions` (the compaction piece of W1a, spec §3.3.9 C51, §3.3.10 C53): the role's compaction text, read
 *  through `server/src/continuity/compaction.ts#compactInstructionsFor`. `auditor` and `replay` take `plain`'s. It
 *  reaches ccd and the hook as `compactText` in `ccd/lib/launch-profiles.json` (the same projection), so ccd types
 *  `/compact <text>` and history's PreCompact print carries it as a section, both only when the route carries
 *  `compactwindow` (decision compaction-text-follows-continuity). Each text is one line of printable ASCII, at most
 *  600 characters, with no quote character, backslash, `$` or `;` (tmux drops a trailing one), so it is typed as one
 *  literal send (instructions-one-line).
 *
 *  `timerCap` (the timers piece of W1a, spec Table 11.1b, C65): how many pending timers one session of the role may hold;
 *  the Overlord's 50 is used from W1.
 *
 *  Mail pace and the renewal triggers are not columns: they are L1 records keyed by role (spec
 *  §3.3.9, §11.1), built by their own pieces.
 *
 *  Derived-enumeration discipline (`SESSION_ROLE_MAP`'s idiom, `shared/api.ts#SessionRole`): the union
 *  first, the `Record` typed against it, so a missing row is TS2741 and a stray one TS2353. */
export type FleetRole = 'overlord' | 'auditor' | 'replay' | 'researcher' | 'worker' | 'reviewer' | 'coordinator' | 'plain';

/** One role's launch switches (spec §3.6, H1). Literals only: nothing here is a secret, and ccd puts them on an argv. */
export interface LaunchProfile {
  /** Environment set on the spawn line. Keys are `CLAUDE_CODE_*`; values are literals. */
  readonly env: Readonly<Record<string, string>>;
  /** Claude Code settings merged into the one `--settings` value after the fleet pins, so a profile pin wins. */
  readonly settings: Readonly<Record<string, boolean | string | number>>;
  /** Auto memory: `off` sets CLAUDE_CODE_DISABLE_AUTO_MEMORY=1; `switch` lets the Settings row decide (plain only, H14). */
  readonly autoMemory: 'off' | 'switch';
  /** Long-lived roles' compaction columns (C39), applied by ccd only when the route carries `compactwindow`, which
   *  the lane writes only while `continuity` is live. `settings` here merges after `settings` above. */
  readonly compaction: {
    readonly settings: Readonly<Record<string, boolean>>;
    /** The auto-compact point sits this many points of the window above the hard cap. */
    readonly aboveHardCapPts: number;
  } | null;
  /** The role's tool surface (spec §3.6 H1; index question 12, slug `launch-profile-gains-typed-surface`): `null` on
   *  every row but `overlord` and `researcher` (spec §3.9 C89). ccd renders it, whole or not at all, only when the route
   *  carries `profiledigest`. */
  readonly surface: LaunchSurface | null;
}

/** A surfaced role's tools (spec §3.6 H1, index question 12; §3.9 C89). Literals only; ccd puts them on an argv. ccd maps the
 *  `stagedSkills` and `memory` kinds to Claude Code's paths; this file names no path in Claude Code's layout. */
export interface LaunchSurface {
  /** `--tools`: the main thread's built-in tools. */
  readonly tools: readonly string[];
  /** `permissions.deny`, merged into the one `--settings`. */
  readonly deny: readonly string[];
  /** `--agents`: the declared reader types, each with one tool and its model. Empty renders no `--agents` flag. */
  readonly readerTypes: Readonly<Record<string, { readonly description: string; readonly prompt: string;
    readonly model: 'sonnet'; readonly tools: readonly string[] }>>;
  /** The one tool server, under `--strict-mcp-config`. Its launch is the door process piece's. */
  readonly toolServer: 'door';
  /** `--setting-sources`. */
  readonly settingSources: readonly ('project' | 'local')[];
  /** The skills the session may list beside Claude Code's own. */
  readonly skills: readonly string[];
  /** Skills ccd links into the workspace: the skill's name, and its target under `~/.cc-sessions`. */
  readonly stagedSkills: Readonly<Record<string, string>>;
  /** The workspace memory file ccd links: its target under `~/.cc-sessions`. */
  readonly memory: string;
  /** sha256 of the `memory` file (`ccd/lib/overlord-constitution.md`, `ccd/lib/researcher-constitution.md`), held equal to
   *  the file by `overlord-constitution.test.ts` and `researcher-surface.test.ts`. */
  readonly constitutionSha256: string;
  /** The constitution's one predecessor, or null for none (rebrand phase 3, slug `constitution-one-predecessor`). The launch row
   *  carries the constitution's path, not its sha, so a new constitution leaves the launch digest as it was, and a designated
   *  Overlord that started before an update still holds the old file. A start that loaded this sha reads engaged and
   *  install-behind, never unengaged: the soft `new-install` renewal restarts it on the new file at its next break, and the gate
   *  never refuses it at step 6 meanwhile. Any other sha still reads unengaged. */
  readonly constitutionPredecessorSha256: string | null;
}

/** The long-lived roles' compaction columns (C39): idle compaction off, the auto-compact point 10 points above the cap. */
const LONG_LIVED_COMPACTION = { settings: { idleCompaction: false }, aboveHardCapPts: 10 } as const;
/** Every compaction text ends with this sentence (C51: the summary ends with the history node). */
const COMPACT_TEXT_END = 'End the summary with the history node of this conversation and the line: check what you recall against ccrc history or the server before you act on it.';
/** What every role drops and follows (C51: tool output dropped, the operator's standing instructions followed). */
const COMPACT_DROP = 'Drop tool output, and follow any standing compaction instructions the operator gave.';
/** What a coordinator's summary keeps (C51); the overlord keeps the same and more. */
const COORDINATOR_KEEPS = 'every run id and its wave, each plan path and the step it is at, every claim id and path, every operator or Overlord ruling with its date, every open ask and item id';
/** What a worker's or a reviewer's summary keeps (C51). */
const WORKER_KEEPS = 'the plan path, the task and step, the failing test or command and its last output line, every deviation slug or number, and the branch tip sha';
const compactText = (label: string, keeps: string): string => `Compaction instructions (${label}): keep, verbatim, ${keeps}. ${COMPACT_DROP} ${COMPACT_TEXT_END}`;
/** `plain`'s text, which `auditor` and `replay` reuse. */
const PLAIN_COMPACT = compactText('plain', 'every id, path and sha you were given, and every instruction the operator gave, in its words');
/** Every short-lived role's profile: auto memory off and nothing else (H14). */
const MEMORY_OFF: LaunchProfile = { env: {}, settings: {}, autoMemory: 'off', compaction: null, surface: null };
/** The Overlord's surface (spec §3.6 H1, W0-15 to W0-19, the W0 results' proposals 1, 3 and 5): its doors' tools only,
 *  every other tool denied (the cron tools included, proposal 3), one reader type on `sonnet` with one read tool (C55),
 *  the project source alone, and the staged `ccrc-overlord` skill and the constitution, linked by ccd. */
const OVERLORD_SURFACE: LaunchSurface = {
  tools: ['Agent', 'Skill'],
  deny: ['Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch', 'SendMessage', 'ListAgents', 'Workflow',
    'CronCreate', 'CronList', 'CronDelete'],
  readerTypes: { 'overlord-reader': { description: 'Reads one record through the door and reports what it found',
    prompt: 'You read records through the door read tool and report what they say. You change nothing.',
    model: 'sonnet', tools: ['mcp__door__read'] } },
  toolServer: 'door',
  settingSources: ['project'],
  skills: ['ccrc-overlord'],
  stagedSkills: { 'ccrc-overlord': 'overlord-skill' },
  memory: 'lib/overlord-constitution.md',
  constitutionSha256: '34b3082e41c247b9cf20c95142d182a87d8cdb9f6fe9a0b0d6789d3ace04ea18',
  // The constitution before the rebrand's phase 3 said ccrc where it now says Overlord. Drop this (null) once no start report
  // can carry it: once every designated Overlord has started again on the file above since the update that shipped it.
  constitutionPredecessorSha256: '18a4028e19ec73a4bfbe63917ad0288b093762c03f24a3aba0bee0187fea5ebb',
};
/** The Overlord's settings switches, which the research body shares (C89): workflows off, inbound peer messages refused,
 *  Remote Control off at start. */
const SURFACED_SETTINGS = { enableWorkflows: false, switchModelsOnFlag: true, skipDangerousModePermissionPrompt: true,
  crossSessionInbound: 'refuse', remoteControlAtStartup: false } as const;
/** The research body's surface (spec §3.9 C89; W2r PR 2, Task 10): the web search tool alone, and its three door tools
 *  (`question`, `fetch`, `submit`) through the one tool server; every other tool denied, the web fetch included, so a page
 *  is read only through the server's fetcher; no reader type, so no `--agents` flag; the project source alone; no skill;
 *  and the fixed researcher constitution as its workspace memory. It runs `sonnet`, never Fable: the profile has no model
 *  column, so the model is the lane's spawn route (PR 5). */
export const RESEARCHER_SURFACE: LaunchSurface = {
  tools: ['WebSearch'],
  deny: ['Bash', 'Read', 'Glob', 'Grep', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'Agent', 'Skill', 'ToolSearch', 'Monitor',
    'Workflow', 'CronCreate', 'CronList', 'CronDelete', 'SendMessage', 'ListAgents'],
  readerTypes: {},
  toolServer: 'door',
  settingSources: ['project'],
  skills: [],
  stagedSkills: {},
  memory: 'lib/researcher-constitution.md',
  constitutionSha256: '02f0207f3d201ed1675f75aea304973fd401f7f2f57ec15033f6c245a9744f13',
  constitutionPredecessorSha256: null,
};

export interface FleetRoleRow {
  readonly longLived: boolean;
  /** Today's two-word view (`SessionRole`). */
  readonly sessionRole: SessionRole;
  /** The role's launch switches (`LaunchProfile`). */
  readonly launchProfile: LaunchProfile;
  /** The card's renderer (`server/src/continuity/card.ts#renderCard`). */
  readonly cardRenderer: CardRenderer;
  /** The role's compaction text (C51), read through `compactInstructionsFor`. */
  readonly compactInstructions: string;
  /** The classes a probe round draws from (`server/src/continuity/probes.ts#probeRound`). */
  readonly probeSet: readonly ProbeClass[];
  /** How many pending timers one session of the role may hold (the timers piece of W1a, spec Table 11.1b; slug
   *  timer-cap-is-a-role-column). A role that reads `undecided` is held to the least cap, 5. */
  readonly timerCap: number;
}

/** Keys in Table 3.3.9a's order. */
export const FLEET_ROLES: Readonly<Record<FleetRole, FleetRoleRow>> = {
  overlord: {
    longLived: true,
    sessionRole: 'coordinator',
    launchProfile: {
      env: { CLAUDE_CODE_FORK_SUBAGENT: '0', CLAUDE_CODE_DISABLE_AGENT_VIEW: '1', CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet',
        CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '1' },
      // `skipDangerousModePermissionPrompt`: Task 1's M3 measured no bypass dialog with it in `--settings` (proposal 5).
      // `crossSessionInbound`: the fleet pin carries it too, and the row says it itself (§3.6 H1).
      settings: SURFACED_SETTINGS,
      autoMemory: 'off', compaction: LONG_LIVED_COMPACTION, surface: OVERLORD_SURFACE,
    },
    cardRenderer: 'overlord',
    compactInstructions: compactText('overlord', `${COORDINATOR_KEEPS}, every mail you have not answered, every request id, and every operator message id you answered or owe an answer`),
    // Every class, spelled out rather than `PROBE_CLASSES`: this file takes only type imports of its siblings (the header).
    // `fleet-roles.test.ts` holds it equal to `PROBE_CLASSES`, and the `ProbeClass` type refuses a stray word (review 1999, F10).
    probeSet: ['fact', 'update', 'temporal', 'abstention', 'continuation', 'decision', 'contradiction', 'application', 'thread'],
    timerCap: 50,
  },
  auditor: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: MEMORY_OFF,
    cardRenderer: 'plain',
    compactInstructions: PLAIN_COMPACT,
    probeSet: [],
    timerCap: 5,
  },
  replay: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: MEMORY_OFF,
    cardRenderer: 'plain',
    compactInstructions: PLAIN_COMPACT,
    probeSet: [],
    timerCap: 5,
  },
  // The research body (spec §3.9 C89; W2r PR 2, Task 10): a child of the research lane, short-lived, with the null card, no
  // probes and the least timer cap. Nothing spawns one at this tip: the lane is PR 5's, and it stays dark until then. The
  // marketplace switch: without it the harness's start reaches Anthropic's downloads host, then GitHub over https and ssh, to
  // install the official plugin marketplace (measured in Task 14 on the capture rig; call 3258).
  researcher: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: { env: { CLAUDE_CODE_FORK_SUBAGENT: '0', CLAUDE_CODE_DISABLE_AGENT_VIEW: '1',
      CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL: '1' }, settings: SURFACED_SETTINGS,
      autoMemory: 'off', compaction: null, surface: RESEARCHER_SURFACE },
    cardRenderer: 'none',
    compactInstructions: compactText('researcher', 'the question id, every declared field and its type, and every source URL and span you have quoted'),
    probeSet: [],
    timerCap: 5,
  },
  worker: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: MEMORY_OFF,
    cardRenderer: 'worker',
    compactInstructions: compactText('worker', WORKER_KEEPS),
    probeSet: [],
    timerCap: 5,
  },
  reviewer: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: MEMORY_OFF,
    cardRenderer: 'reviewer',
    compactInstructions: compactText('reviewer', WORKER_KEEPS),
    probeSet: [],
    timerCap: 5,
  },
  coordinator: {
    longLived: true,
    sessionRole: 'coordinator',
    launchProfile: { env: {}, settings: {}, autoMemory: 'off', compaction: LONG_LIVED_COMPACTION, surface: null },
    cardRenderer: 'coordinator',
    compactInstructions: compactText('coordinator', `${COORDINATOR_KEEPS}, and every mail you have not answered`),
    probeSet: ['fact', 'temporal', 'abstention', 'continuation'],
    timerCap: 20,
  },
  plain: {
    longLived: false,
    sessionRole: 'coordinator',
    launchProfile: { env: {}, settings: {}, autoMemory: 'switch', compaction: null, surface: null },
    cardRenderer: 'plain',
    compactInstructions: PLAIN_COMPACT,
    probeSet: [],
    timerCap: 5,
  },
};

export const FLEET_ROLE_NAMES: readonly FleetRole[] = Object.keys(FLEET_ROLES) as FleetRole[];

/** The only way to narrow an untrusted value to a `FleetRole`, for a future reader of a persisted or wire value (Overlord W1a plan, open question 5). Derived from the table, so a new row is accepted with no edit here. */
export function isFleetRole(v: unknown): v is FleetRole { return typeof v === 'string' && (FLEET_ROLE_NAMES as readonly string[]).includes(v); }

/** The least `timerCap` of any role: the cap a session whose role reads `undecided` is held to (the timers piece of W1a,
 *  slug undecided-role-gets-the-least-cap). Derived from the table, so it follows a row's change. */
export const LEAST_TIMER_CAP: number = Math.min(...FLEET_ROLE_NAMES.map((r) => FLEET_ROLES[r].timerCap));
/** How many pending timers a session of `role` may hold: its row's `timerCap`, or `LEAST_TIMER_CAP` for `undecided`. */
export const timerCapOf = (role: FleetRole | 'undecided'): number => (role === 'undecided' ? LEAST_TIMER_CAP : FLEET_ROLES[role].timerCap);
