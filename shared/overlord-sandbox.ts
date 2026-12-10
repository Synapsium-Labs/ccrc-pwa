/** The Overlord's sandbox check: its vocabulary and the loads report's wire shape (Overlord spec §3.6 H4; plan
 *  `docs/superpowers/plans/2026-11-14-overlord-w1/w1-sandbox.md`, Task 2). Ring L0, context K: pure vocabulary, no import
 *  at all, because the PWA bundles this directory.
 *
 *  The hook reads what a running session loaded from its transcript's start attachments (slug
 *  `loaded-sets-read-from-the-transcript`) and sends it to `POST /api/sessions/:id/start/loads`, once per `startup` or
 *  `resume` start of a session that carries `CCRC_LAUNCH_PROFILE`. The server keeps the report (`continuity_start_loads`)
 *  and computes the verdict on read (PR B), so nothing here decides.
 *
 *  Derived-enumeration discipline: each list is `as const` and its type derives from it, so a reader never restates one. */

/** The properties the check rules on for the Overlord (spec §3.6 H4), in the order the board shows them. */
export const SANDBOX_PROPERTIES = [
  'profile', 'tools', 'tool-servers', 'instructions', 'skills', 'agents', 'hooks', 'remote-control', 'permission-mode',
  'workspace',
] as const;
/** The research body's (spec §3.9 C89; W2r PR 2, Task 10): the Overlord's, then `start-context`, held only when the start
 *  carried no hook-printed context at all (plan question 4), so its context holds no fleet name. */
export const RESEARCHER_SANDBOX_PROPERTIES = [...SANDBOX_PROPERTIES, 'start-context'] as const;
export type SandboxProperty = (typeof RESEARCHER_SANDBOX_PROPERTIES)[number];
/** Each surfaced role's property list: the one place a role's list is written, read through `sandboxPropertiesOf`. */
export const SANDBOX_PROPERTIES_BY_ROLE = {
  overlord: SANDBOX_PROPERTIES,
  researcher: RESEARCHER_SANDBOX_PROPERTIES,
} as const satisfies Readonly<Record<string, readonly SandboxProperty[]>>;
/** A role the sandbox check rules on: one whose launch profile carries a surface. */
export type SandboxRole = keyof typeof SANDBOX_PROPERTIES_BY_ROLE;
export const isSandboxRole = (role: string): role is SandboxRole => Object.hasOwn(SANDBOX_PROPERTIES_BY_ROLE, role);
export const sandboxPropertiesOf = (role: SandboxRole): readonly SandboxProperty[] => SANDBOX_PROPERTIES_BY_ROLE[role];

/** The kinds a loads report carries (Task 1, M4 and M7). Each is the sorted list the hook measured, or the word
 *  `unmeasured`: a kind the transcript window did not hold, could not be read, or held in a shape this build does not know.
 *  `tools` is the offered tool list of the first tool-bearing `prompt_snapshot` after the start's first request, and
 *  `toolServers` the servers its tools name (ruled 2026-11-15, slug `tools-read-from-the-prompt-snapshot`: the door's tools
 *  are offered directly, so no deferred-tools kind is read). `startContext` (W2r PR 2, plan question 4) is the sha256 of
 *  each entry the start's SessionStart hooks printed as context (`hook_additional_context`, written before the first
 *  request, so an empty list is a measurement once the window holds the marker); the text never leaves the box. An older
 *  hook sends no `startContext`, and the door reads it `unmeasured`. */
export const START_LOAD_KINDS = ['instructions', 'hooks', 'skills', 'agents', 'tools', 'toolServers', 'startContext'] as const;
export type StartLoadKind = (typeof START_LOAD_KINDS)[number];

/** The word a kind carries when it was not measured. Never read as an empty list (Review Focus 3). A second spelling
 *  beside `server/src/unmeasured.ts#UNMEASURED`, legitimately: this file is L0 and imports nothing, and the hook and the
 *  wire read the word from here, so it cannot import the server's (review 2135 nit). `continuity-start-loads-route.test.ts`
 *  pins the two equal. */
export const UNMEASURED = 'unmeasured' as const;

/** One instruction file the session loaded (`instructions` attachment): its type as Claude Code names it (`Project`,
 *  `User`, ...), its file name, whether it lies in the session's workspace, and the sha256 of its content. The content
 *  itself never leaves the box. */
export interface LoadedInstruction {
  readonly type: string;
  readonly name: string;
  readonly inWorkspace: boolean;
  readonly sha256: string;
}

/** One entry of a kind's list: an instruction file for `instructions`; a name (a skill, an agent type, a tool server, a
 *  deferred tool), a hook command's sha256, or a printed context entry's sha256 for every other kind. */
export type LoadedEntry = LoadedInstruction | string;

/** A kind's measurement. */
export type LoadedKind = readonly LoadedEntry[] | typeof UNMEASURED;

/** The longest list the door accepts for one kind. */
export const START_LOADS_MAX_LIST = 200;

/** The loads report the hook sends (`ccrc-api sessions loads <id>`). `reportId` is the start report's own, so the door
 *  joins the report to the start it completes; `reportedAt` is the hook's clock and is left out of the body's hash, so a
 *  resent body is never a second one. A newer hook's kind this build does not know is dropped at the door, never refused. */
export interface StartLoadsBody {
  readonly fromId: string;
  readonly fromUuid: string;
  readonly reportId: string;
  /** From `CCRC_LAUNCH_PROFILE` (`<role>:<digest>`), or null when the session had none. */
  readonly profileRole: string | null;
  readonly profileDigest: string | null;
  /** `CCRC_LAUNCH_RC`, ccd's record of the flags it spliced, or null. */
  readonly launchRc: 'on' | 'off' | null;
  /** The Claude Code build, from `CLAUDE_CODE_EXECPATH`, or null. */
  readonly claudeVersion: string | null;
  /** The hook payload's `permission_mode`, or null. */
  readonly permissionMode: string | null;
  /** Whether the payload's `cwd` lies in the registry row's `workdir`, or null when unmeasured. */
  readonly cwdInWorkspace: boolean | null;
  readonly loaded: Readonly<Record<StartLoadKind, LoadedKind>>;
  /** At a resume, the `reportId` of the newest reported `startup` of the same transcript whose digest and build equal this
   *  report's, when `instructions` or `hooks` was carried from it (ruled 2026-11-15, slug `resume-carries-its-own-start`);
   *  absent otherwise. */
  readonly carriedFrom?: string;
  readonly reportedAt: number;
}

/** Claude Code's own agent types and skills by build: the shape of `CLAUDE_CODE_OWN_LISTS` and of a test's isolated fixture. */
export type ClaudeCodeOwnLists = Readonly<Record<string, { readonly agents: readonly string[]; readonly skills: readonly string[] }>>;

/** Claude Code's own agent types and skills, which a session lists whatever its setting sources, keyed by the build they
 *  were measured on (question 4, slug `claude-code-own-lists-are-keyed-by-build`). The check allows exactly the profile's
 *  names plus the report build's lists; a build with no entry reads `skills` and `agents` `unmeasured`, naming the build.
 *
 *  NO BUILD IS LISTED (review 3325 F4, ruled in fix round 1 of W1 sandbox PR B). An entry needs built-in provenance, and the
 *  names an account's sessions list are account inventory, not that: an account's own configuration can supply a name. The
 *  capture inventory, queued, supplies the provenance; until it lands every build, 2.1.330 included, reads `unmeasured`, so
 *  no designation goes live on real skills or agents. The rig's 2.1.323 and 2.1.325 lists were lower bounds (load-path.md,
 *  M5) and are gone too. A test passes its own isolated lists to `expectedSurfaceOf`, never through this table. */
export const CLAUDE_CODE_OWN_LISTS: ClaudeCodeOwnLists = {};
