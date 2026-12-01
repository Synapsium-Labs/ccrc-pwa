// The real composition of the comment doors (spec 2026-11-30-docs-section-comments-design.md; SC1's last review, F3): the
// REAL `buildServer`, sign-in armed over a fixture passphrase file, a real coord.db in a fixture HOME, a handshaken fleet state
// carrying the docs caps, and a runner answering the docs verbs as the case scripts them. Every other comment test builds a
// bare Fastify with fakes, so a wrong binding in `server.ts` (the index read, the pinned read, the store's methods) would go
// red nowhere; these cases run the doors through the bindings the composition hands them. Fixtures: `project-a` only.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { expect } from 'vitest';
import type { DocsIndexOk } from '../../shared/docs.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { DOCS_CAP } from '../src/ccdargv.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { ExecResult, Runner } from '../src/exec.js';
import type { FleetState } from '../src/fleetstate.js';
import { buildServer, type Deps } from '../src/server.js';
import { indexOk, line } from './docsRouteHelpers.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const PASSPHRASE = 'correct horse battery staple';
const FAST_PARAMS: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };

export const exitOk = (stdout: string): ExecResult => ({ ran: true, code: 0, stdout, stderr: '', killed: false, signal: null });
export const exitFail = (): ExecResult => ({ ran: true, code: 1, stdout: '', stderr: 'boom', killed: false, signal: null });

/** The Docs index the rig's runner answers: `project-a`, ready, its default branch `main`. */
export function rigIndex(): DocsIndexOk {
  return indexOk({ projects: [{ project: 'project-a', state: 'ready', github: { state: 'none' },
    default: { name: 'main', via: 'origin-head', commit: 'a'.repeat(40) } }] });
}

export interface CommentsRig {
  app: FastifyInstance;
  coord: CoordStore;
  /** The fixture HOME (its `.cc-sessions` is the registry the coordinator reading reads). */
  home: string;
  /** Every ccd argv the runner was asked, in order. */
  calls: string[][];
  origin: string;
}

/** What a case may change in the composition (SC3): sign-in dark rather than armed, and the box token the server holds. */
export interface CommentsServerOptions {
  readonly dark?: boolean;
  readonly mailToken?: string;
}

/** The real server over a fresh fixture HOME. `answer` scripts the runner by argv (default: the index, then failures). */
export async function commentsServer(answer?: (args: string[]) => ExecResult | undefined, opts: CommentsServerOptions = {}): Promise<CommentsRig> {
  const calls: string[][] = [];
  const run: Runner = async (_cmd, args) => {
    calls.push([...args]);
    const scripted = answer?.(args);
    if (scripted !== undefined) return scripted;
    if (args[0] === 'docs-index') return exitOk(line(rigIndex()));
    return exitFail();
  };
  const home = mkTmp('ccrc-doc-comments-rig-');
  const base = testDeps(home, run);
  writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASSPHRASE, FAST_PARAMS, 1)}\n`, { mode: 0o600 });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const state: FleetState = { connected: true, downSince: null, ccdVerbs: ['caps', DOCS_CAP], rosterFp: null, build: null };
  const deps: Deps = { ...base, cfg: { ...base.cfg, authEnabled: opts.dark !== true, cookieSecure: false }, fleetState: state, coord,
    ...(opts.mailToken === undefined ? {} : { mailToken: opts.mailToken }) };
  const app = await buildServer(deps);
  await app.ready();
  return { app, coord, home, calls, origin: base.cfg.origin };
}

/** Sign in (204) and answer the session cookie pair. */
export async function signIn(app: FastifyInstance): Promise<string> {
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASSPHRASE } });
  expect(login.statusCode, login.body).toBe(204);
  const set = login.headers['set-cookie'];
  const first = Array.isArray(set) ? set[0]! : String(set);
  return first.slice(0, first.indexOf(';'));
}
