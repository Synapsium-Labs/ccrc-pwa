// Context C12 Kit, L0 vocabulary (Kit W1, Task A1). A kit is the set of packages (plugins) ccrc composes for one session
// at launch: a role layer and a project layer, only ever added together (K2), plus the built-in `ccrc` package (K12).
// This file is pure vocabulary: types and literals, and one type-only import (the read-failure words, declared once in
// `agent-protocol.ts`). The PWA bundles it, and the deciders, the store, the census reader and the doors of the
// following tasks all declare their shapes here, once.

import type { ReadFailure } from './agent-protocol.js';

// ─── Packages and sources ──────────────────────────────────────────────────────────────────────────────────────────

/** What a package is. One kind today: a Claude Code plugin. */
export type KitPackageKind = 'claude-code-plugin';
/** The runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom): a member added with no key here fails to compile. */
const KIT_PACKAGE_KIND_MAP: Record<KitPackageKind, true> = { 'claude-code-plugin': true };
export const KIT_PACKAGE_KINDS: readonly KitPackageKind[] = Object.keys(KIT_PACKAGE_KIND_MAP) as KitPackageKind[];

/** What a package carries, by name only: never a command, an argument, an environment or a URL. */
export interface KitPackageParts {
  skills: readonly string[];
  agents: readonly string[];
  mcpServers: readonly string[];
  hookEvents: readonly string[];
}

/** One package in the store. */
export interface KitPackage {
  name: string;
  version: string;
  /** The name of the `KitSource` it comes from. */
  source: string;
  kind: KitPackageKind;
  /** `'unmeasured'`: the census could not read what the package carries (every sighting's parts were `unreadable`). It is never
   *  empty parts: a package whose hooks were never measured may carry one (spec §10 fails closed, `mayCarryHook`). */
  parts: KitPackageParts | 'unmeasured';
}

/** Where a source's packages come from. */
export type KitSourceKind = 'github' | 'git' | 'url' | 'directory' | 'other';
const KIT_SOURCE_KIND_MAP: Record<KitSourceKind, true> = { github: true, git: true, url: true, directory: true, other: true };
export const KIT_SOURCE_KINDS: readonly KitSourceKind[] = Object.keys(KIT_SOURCE_KIND_MAP) as KitSourceKind[];

/** One marketplace the operator has registered. */
export interface KitSource {
  name: string;
  kind: KitSourceKind;
  location: string;
  trusted: boolean;
}

// ─── Layers and the kit ────────────────────────────────────────────────────────────────────────────────────────────

/** The two layers a kit is the union of. A deny is a policy applied after the union, never a layer (K2). */
export type KitLayerScope = 'role' | 'project';
const KIT_LAYER_SCOPE_MAP: Record<KitLayerScope, true> = { role: true, project: true };
export const KIT_LAYER_SCOPES: readonly KitLayerScope[] = Object.keys(KIT_LAYER_SCOPE_MAP) as KitLayerScope[];

/** One layer: the package NAMES a role or a project adds, sorted and unique. */
export interface KitLayer {
  scope: KitLayerScope;
  key: string;
  packages: readonly string[];
}

/** The built-in every kit holds (K12); wave 3 makes it a store package. */
export const KIT_CCRC_PACKAGE = 'ccrc';

export interface KitEntry {
  name: string;
  version: string;
  builtin: boolean;
}

/** A composed kit: entries sorted by name, and the digest over them. */
export interface Kit {
  entries: readonly KitEntry[];
  digest: string;
}

/** Why a kit is not composed: each word has its own remedy, and none folds into another. */
export type KitRefusal = 'unknown-package' | 'untrusted-source' | 'overlord-hook' | 'role-unmeasured' | 'store-unreadable';
const KIT_REFUSAL_MAP: Record<KitRefusal, true> = {
  'unknown-package': true, 'untrusted-source': true, 'overlord-hook': true, 'role-unmeasured': true, 'store-unreadable': true,
};
export const KIT_REFUSALS: readonly KitRefusal[] = Object.keys(KIT_REFUSAL_MAP) as KitRefusal[];

export type KitDecision =
  | { kind: 'kit'; kit: Kit }
  | { kind: 'refused'; refusal: KitRefusal; packages: readonly string[] };

// ─── The census wire (Task A6 prints it; Task A7 parses it) ────────────────────────────────────────────────────────

/** How one part of a home was measured. Unmeasured is never empty: `unreadable` and `malformed` are answers. */
export type CensusPartState = 'read' | 'malformed' | ReadFailure;

/** One hook of a home: its event and the first 12 hex of the sha256 of its command string. The census never decides
 *  whether a hook is ccrc's own (`OWN_HOOK_FINGERPRINT`, `server/src/kit/driftOf.ts`, is the one comparison). */
export interface CensusHook {
  event: string;
  fingerprint: string;
}

export interface CensusPlugin {
  key: string;
  version: string;
  parts: KitPackageParts | 'unreadable';
}

export type CensusPart = 'settings' | 'settingsLocal' | 'installedPlugins' | 'marketplaces' | 'skills' | 'agents' | 'userConfig';
const CENSUS_PART_MAP: Record<CensusPart, true> = {
  settings: true, settingsLocal: true, installedPlugins: true, marketplaces: true, skills: true, agents: true, userConfig: true,
};
export const CENSUS_PARTS: readonly CensusPart[] = Object.keys(CENSUS_PART_MAP) as CensusPart[];

export interface CensusHome {
  account: string;
  state: 'read' | 'unreadable';
  detail: string | null;
  parts: Readonly<Record<CensusPart, CensusPartState>>;
  enabledPlugins: Readonly<Record<string, boolean>>;
  installedPlugins: readonly CensusPlugin[];
  marketplaces: readonly { name: string; kind: KitSourceKind; location: string }[];
  skills: readonly string[];
  agents: readonly string[];
  mcpServers: readonly string[];
  hooks: readonly CensusHook[];
}

export interface CensusLine {
  v: 1;
  verb: 'kit-homes';
  ok: true;
  homes: readonly CensusHome[];
}

// ─── The drift wire (Task A5 decides it; Task A8 serves it) ────────────────────────────────────────────────────────

export type DriftUnmeasured =
  | 'role-unmeasured' | 'account-unmeasured' | 'home-unread' | 'account-not-in-census' | 'not-seeded' | `kit-refused:${KitRefusal}`;

export interface DriftRow {
  sessionId: string;
  /** null when the registry could not read the session's wrapper (`why: 'account-unmeasured'`): never `''`, never a guessed account. */
  account: string | null;
  project: string;
  role: string;
  state: 'same' | 'differs' | 'unmeasured';
  why: DriftUnmeasured | null;
  kit: readonly KitEntry[];
  loadsNow: readonly string[];
  missing: readonly string[];
  extra: readonly string[];
  homeOnly: { skills: readonly string[]; agents: readonly string[]; mcpServers: readonly string[]; foreignHooks: number };
  userSourceLoads: boolean;
}
