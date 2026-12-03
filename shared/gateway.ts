// Context C12 Kit, L0 vocabulary (Kit W4, Task 1; spec 2026-11-27 §5): the credential gateway, the one ccrc MCP gateway a launch
// uses a service through. A gateway call is proven by its own LAUNCH CREDENTIAL, which is attribution and an accident guard on one
// Unix user: any process of that user can read another's files and environment, so it is no wall against a session that goes
// looking. It makes a cross-session use impossible by accident, ties every gateway call to one launch rather than to a name any
// session can type, and is the shape the enterprise edition's per-user isolation makes a real boundary.
//
// This file holds the services, the tools (one per Linear verb), the header the credential rides, the launch record's one line
// reader, the hand launch id and identity grammars, and the words a gateway call is refused with. Its one runtime import is its
// sibling `kit.ts`'s pin grammar (the entry list's one reader and the cap), and its words are `refusal.ts`'s: the PWA may bundle
// it, and the deciders, the reads and the doors all declare their shapes here, once.

import { KIT_ROUTE_MAX_BYTES, parseKitEntries, type KitEntry } from './kit.js';
import { KIT_GATEWAY_OAUTH_LANE } from './lane-arm.js';
import type { KitGatewayRefusal } from './refusal.js';

// ─── Services ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A service the gateway answers for: Linear, through the server's own proxy, and (Kit W5) Atlassian, a remote OAuth MCP service
 *  the gateway passes a call through to. */
export type GatewayService = 'linear' | 'atlassian';

/** The Shadow lanes row that arms the passthrough services' live answers (Kit W5): one lane for every OAuth service. Declared once,
 *  in `lane-arm.ts` beside the other rows, and re-exported here for the gateway's readers. */
export { KIT_GATEWAY_OAUTH_LANE };

/** How the gateway reaches a service: a `proxy` is the server's own proxy (the key stays on the server); a `passthrough` is a
 *  remote OAuth MCP service, reached at `mcpUrl` with the console's sign-in, its authorisation server `issuer` on the same origin. */
export type GatewayServiceRow =
  | { kind: 'proxy'; package: 'ccrc-linear' }
  | { kind: 'passthrough'; package: 'ccrc-atlassian'; mcpUrl: 'https://mcp.atlassian.com/v1/mcp'; issuer: 'https://mcp.atlassian.com'; lane: typeof KIT_GATEWAY_OAUTH_LANE };

/** A passthrough service's row: the sign-in's deciders (`server/src/kit/oauthPolicy.ts`) and doors read its issuer and MCP URL. */
export type PassthroughRow = Extract<GatewayServiceRow, { kind: 'passthrough' }>;

/** Each service and the package a kit names to reach it (open choice 4): a built-in service package, version `builtin`, that a
 *  role or project layer names like any package and that rides the pin. The kit check reads the pin's entries for this name. */
export const GATEWAY_SERVICES: Readonly<Record<GatewayService, GatewayServiceRow>> = {
  linear: { kind: 'proxy', package: 'ccrc-linear' },
  atlassian: {
    kind: 'passthrough', package: 'ccrc-atlassian', mcpUrl: 'https://mcp.atlassian.com/v1/mcp',
    issuer: 'https://mcp.atlassian.com', lane: KIT_GATEWAY_OAUTH_LANE,
  },
};

/** The guard over the table (wire totality): a string is a gateway service when the table holds it as its own key. */
export const isGatewayService = (v: unknown): v is GatewayService => typeof v === 'string' && Object.hasOwn(GATEWAY_SERVICES, v);

/** A service's passthrough row (Kit W5), or null when the name is no gateway service or the service is reached another way
 *  (Linear's proxy). The gateway's one reader of "is this a passthrough service", so the verdict, both doors and the record
 *  agree. A passthrough row's service is the one its tools carry (`PassthroughGatewayTool['service']`). */
export function passthroughRowOf(service: string): { service: PassthroughGatewayTool['service']; row: PassthroughRow } | null {
  if (!isGatewayService(service)) return null;
  const row = GATEWAY_SERVICES[service];
  return row.kind === 'passthrough' ? { service: service as PassthroughGatewayTool['service'], row } : null;
}

/** The remote MCP services the console can sign in to (Kit W5), keyed by the name a session's own MCP list shows: the host each
 *  is reached at, and the gateway service that answers for it, or null when no adapter exists yet (a host the Kit page lists as
 *  signed in or not, and nothing more). */
export const KIT_REMOTE_SERVICES: Readonly<Record<string, { host: string; adapter: GatewayService | null }>> = {
  atlassian: { host: 'mcp.atlassian.com', adapter: 'atlassian' },
  figma: { host: 'mcp.figma.com', adapter: null },
};

/** The service packages' names, derived from the table: what a layer may name beside the store's packages. */
export const GATEWAY_SERVICE_PACKAGES: readonly string[] = (Object.keys(GATEWAY_SERVICES) as GatewayService[]).map((s) => GATEWAY_SERVICES[s].package);
/** True when a name is a gateway service's package. The kit carries it as an ordinary entry at version `builtin` with `builtin:
 *  false` (that flag is the `ccrc` package's alone, and the kit digest hashes it on both sides); ccd composes no plugin directory for it. */
export const isGatewayServicePackage = (name: string): boolean => GATEWAY_SERVICE_PACKAGES.includes(name);
/** The version a service package's entry carries. */
export const GATEWAY_SERVICE_VERSION = 'builtin';

// ─── Tools ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The Linear verbs, as the gateway names them. L0 imports no server code, so the gateway declares the thirteen names itself;
 *  `server/test/gateway-vocab.test.ts` holds this set equal, both ways, to `linear/ops.ts#LinearVerb` (the one verb list) and
 *  to `LINEAR_OPS`' and `LINEAR_PROXY_ROUTES`' keys, so a verb added there with no tool here is a red suite. */
export type GatewayLinearVerb =
  | 'workspaces' | 'teams' | 'issue' | 'search' | 'comments' | 'statuses' | 'projects' | 'labels' | 'users'
  | 'create' | 'update' | 'comment' | 'link';

/** One Linear tool the gateway offers: `linear_<verb>`, the proxy verb it calls, whether it writes, and its input as a JSON schema. */
export interface LinearGatewayTool {
  service: 'linear';
  name: string;
  verb: GatewayLinearVerb;
  write: boolean;
  inputSchema: object;
}

/** One tool of a passthrough service (Kit W5): `<service>_<remoteName>`, the name the remote service knows it by, whether it
 *  writes (read from the remote's own annotation, never assumed), its description and input as the remote offered them. */
export interface PassthroughGatewayTool {
  service: 'atlassian';
  name: string;
  remoteName: string;
  write: boolean;
  description: string;
  inputSchema: object;
}

/** One tool the gateway offers. A Linear tool carries a `verb`; a passthrough tool carries a `remoteName`. */
export type GatewayTool = LinearGatewayTool | PassthroughGatewayTool;

/** The longest tool name Claude Code accepts, counted over the full name it forms for an MCP tool (the prefix below, then the name). */
export const CLAUDE_TOOL_NAME_MAX = 64;
/** The prefix Claude Code puts before every tool the ccrc plugin's one MCP server offers. */
export const CCRC_MCP_TOOL_PREFIX = 'mcp__plugin_ccrc_ccrc__';
const REMOTE_TOOL_NAME_RE = /^[A-Za-z0-9_-]+$/;

/** The name the gateway offers a remote tool under: `<service>_<remoteName>`, or null when the remote name is outside the
 *  grammar Claude Code takes (letters, digits, `_` and `-`) or the full name, with the plugin prefix, would pass 64 characters. */
export function passthroughToolName(service: PassthroughGatewayTool['service'], remoteName: string): string | null {
  if (!REMOTE_TOOL_NAME_RE.test(remoteName)) return null;
  const name = `${service}_${remoteName}`;
  return CCRC_MCP_TOOL_PREFIX.length + name.length > CLAUDE_TOOL_NAME_MAX ? null : name;
}

// The input fields, as the proxy reads them: `id` is the path's issue reference; `workspace`, `team`, `limit` and `after` are
// the declared query keys; the rest are body fields. Types only: the bounds and the grammars are the proxy's validator's
// (`linear/ops.ts#validateLinearCall`), the one validator, which refuses a field out of them with `bad-field`.
const str = (description: string): object => ({ type: 'string', description });
const int = (description: string): object => ({ type: 'integer', description });
const bool = (description: string): object => ({ type: 'boolean', description });
const names = (description: string): object => ({ type: 'array', items: { type: 'string' }, description });
const F = {
  id: str('The issue identifier, such as ABC-12.'),
  workspace: str("The workspace's URL key, when more than one is connected."),
  team: str('The team key.'),
  limit: int('The page size.'),
  after: str('The cursor a previous page answered as next.'),
  text: str('The words to search for.'),
  state: str('A workflow state, by name.'),
  assignee: str('A user, by name, or me.'),
  label: str('A label, by name.'),
  labels: names('Labels, by name.'),
  addLabels: names('Labels to add, by name.'),
  removeLabels: names('Labels to remove, by name.'),
  project: str('A project, by name.'),
  includeArchived: bool('Whether archived issues are searched too.'),
  title: str('The title.'),
  description: str('The description, in markdown.'),
  priority: int('The priority, 0 (none) to 4 (low).'),
  parent: str("The parent issue's identifier."),
  requestId: str('A v4 UUID the caller chooses, so a retry cannot create the issue twice.'),
  body: str('The comment, in markdown.'),
  url: str('A GitHub pull request or issue URL.'),
} as const;
type Field = keyof typeof F;

const schema = (description: string, fields: readonly Field[], required: readonly Field[] = [],
  over: Partial<Record<Field, object>> = {}): object => ({
  type: 'object', description,
  properties: Object.fromEntries(fields.map((f) => [f, over[f] ?? F[f]])),
  ...(required.length > 0 ? { required: [...required] } : {}),
  additionalProperties: false,
});
/** `update` alone takes a null assignee, which unassigns. */
const UNASSIGNABLE = { assignee: { type: ['string', 'null'], description: 'A user, by name, or me; null unassigns.' } };

/** Each Linear verb's tool facts, keyed by the verb (the derivation's source: a verb with no row here fails to compile). */
export const GATEWAY_LINEAR_VERBS: Readonly<Record<GatewayLinearVerb, { write: boolean; inputSchema: object }>> = {
  workspaces: { write: false, inputSchema: schema('List the connected Linear workspaces.', []) },
  teams: { write: false, inputSchema: schema("List a workspace's teams.", ['workspace']) },
  issue: { write: false, inputSchema: schema('Read one issue.', ['id', 'workspace'], ['id']) },
  search: { write: false, inputSchema: schema('Search issues.',
    ['workspace', 'team', 'text', 'state', 'assignee', 'label', 'project', 'includeArchived', 'limit', 'after']) },
  comments: { write: false, inputSchema: schema("List an issue's comments.", ['id', 'workspace', 'limit', 'after'], ['id']) },
  statuses: { write: false, inputSchema: schema("List a team's workflow states.", ['team', 'workspace']) },
  projects: { write: false, inputSchema: schema('List projects.', ['team', 'workspace', 'limit', 'after']) },
  labels: { write: false, inputSchema: schema('List labels.', ['team', 'workspace']) },
  users: { write: false, inputSchema: schema('List users.', ['workspace', 'limit', 'after']) },
  create: { write: true, inputSchema: schema('Create an issue.',
    ['workspace', 'team', 'title', 'description', 'state', 'priority', 'assignee', 'labels', 'project', 'parent', 'requestId'], ['team', 'title']) },
  update: { write: true, inputSchema: schema('Update an issue.',
    ['id', 'workspace', 'title', 'description', 'state', 'priority', 'assignee', 'labels', 'addLabels', 'removeLabels', 'project', 'parent'], ['id'], UNASSIGNABLE) },
  comment: { write: true, inputSchema: schema('Comment on an issue.', ['id', 'workspace', 'body'], ['id', 'body']) },
  link: { write: true, inputSchema: schema('Link a GitHub pull request or issue to an issue.', ['id', 'workspace', 'url', 'title'], ['id', 'url']) },
};

/** The guard over the table (wire totality, D-6048): a string is a gateway Linear verb when the table holds it as its own key. */
export const isGatewayLinearVerb = (v: unknown): v is GatewayLinearVerb =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(GATEWAY_LINEAR_VERBS, v);

/** The runtime list, derived from the table: one tool per verb, named `linear_<verb>`. */
export const GATEWAY_TOOLS: readonly LinearGatewayTool[] = (Object.keys(GATEWAY_LINEAR_VERBS) as GatewayLinearVerb[]).map((verb) => ({
  service: 'linear', name: `linear_${verb}`, verb, write: GATEWAY_LINEAR_VERBS[verb].write, inputSchema: GATEWAY_LINEAR_VERBS[verb].inputSchema,
}));

// ─── The credential and its record ────────────────────────────────────────────────────────────────────────────────

/** The header a gateway call presents its launch credential in. The value never rides a query or a body. */
export const LAUNCH_CREDENTIAL_HEADER = 'x-ccrc-launch-credential';

/** One launch's record, as ccd writes it: the sha256 of the credential (never the value), when, and, on a hand run's record only,
 *  the kit's entries (a hand run has no pin; a fleet launch's kit is its pin's). */
export interface LaunchRecord {
  v: 1;
  digest: string;
  at: number;
  entries: readonly KitEntry[] | null;
}

const LAUNCH_RECORD_LINE = /^v=1 digest=([0-9a-f]{64}) at=([0-9]{1,12})(?: entries=(\S+))?\n?$/;

/** The record line's one reader: `v=1 digest=<64 lowercase hex> at=<1-12 digits>[ entries=<entries>]`, the whole line, one
 *  trailing newline allowed; null for anything else (a torn line, a padded one, a second field, an empty line). The entries are
 *  read by the pin's own reader, `shared/kit.ts#parseKitEntries`, and the list is at most `KIT_ROUTE_MAX_BYTES`. */
export function parseLaunchRecordLine(line: string): LaunchRecord | null {
  const m = LAUNCH_RECORD_LINE.exec(line);
  if (m === null) return null;
  const digest = m[1]!;
  const at = Number(m[2]!);
  const list = m[3];
  if (list === undefined) return { v: 1, digest, at, entries: null };
  const entries = list.length > KIT_ROUTE_MAX_BYTES ? null : parseKitEntries(list);
  return entries === null ? null : { v: 1, digest, at, entries };
}

// ─── Who calls ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A hand run's launch id, as `ccd kit-run` mints it: `hand-` and 12 lowercase hex. The server's one copy (the verdict reads a
 *  body's `byId` by it, the reads build the record's path only for an id of it); ccd's mint holds the same class. */
export const HAND_LAUNCH_ID_RE = /^hand-[0-9a-f]{12}$/;
/** A gateway body's identity pair (`byId`, `byUuid`): the client's SAFE_RE, bounded as the Linear proxy bounds it. */
export const GATEWAY_IDENTITY_RE = /^[A-Za-z0-9_-]{1,128}$/;

// ─── Words ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Why a gateway call is refused, or only recorded: the words of `KIT_GATEWAY_REFUSALS` (`shared/refusal.ts`), each its status. */
export type GatewayWord = KitGatewayRefusal;
