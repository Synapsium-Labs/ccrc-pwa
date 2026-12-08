// Route-parity's ground truth (build 9 D17). `coordinator-skill.test.ts` scans only
// the coordinator corpus files, matching app.(get|post)(. A route registered
// elsewhere or under another verb could be invisible to the corpus linkage.
// This suite closes both holes, with a coverage floor. Release is
// POST /api/claims/:id/release; there is NO DELETE on this surface, ever.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COORD_SKILL_ROUTE_FILES } from './routeRegistrations.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '..', 'src');
const COORD_ROUTES = path.join('coord', 'routes.ts');
const corpusFiles = new Set(COORD_SKILL_ROUTE_FILES.map((f) => path.normalize(f)));

/** The coordination surface by path prefix. `/api/fleet` is NOT here — it is
 *  server.ts's own read and always was; `/api/feed` and `/api/lifecycle` are
 *  coord.db reads and are. */
const COORD_PREFIXES = ['/api/mail', '/api/runs', '/api/coord', '/api/feed',
  '/api/lifecycle', '/api/peers', '/api/claims', '/api/ledger', '/api/landing'];

/** Every Fastify shorthand, all five verbs — a DELETE added tomorrow must be
 *  swept, not silently skipped (auth-gate.test.ts:72's own rule). */
const REG_RE = /app\.(get|post|put|patch|delete)\(\s*'([^']+)'/g;

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);

interface Reg { file: string; verb: string; routePath: string }
const registrations = (): Reg[] => {
  const out: Reg[] = [];
  for (const f of walk(SRC).filter((f) => f.endsWith('.ts'))) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(REG_RE)) {
      out.push({ file: path.relative(SRC, f), verb: m[1]!, routePath: m[2]! });
    }
  }
  return out;
};

/** Coordination routes whose handlers live in a lane file of their own (growth-checked `coord/routes.ts` cannot take them),
 *  registered from `registerCoordRoutes` with its own gate and sender check. Named, so a stray is still a stray. */
const OWN_FILE_ROUTES = new Set(['coord/coordCallsRoute.ts POST /api/coord/programmes/:slug/calls',
  // Overlord W1a, the renewal hand-offs: the Setting "when soft renewals happen", an operator dial registered beside Renew now
  // in the continuity routes (slug renewal-mode-door-in-continuity-routes). It is the roll-idle door's shape, which the skill
  // test's EXEMPT list leaves unnamed (a coordinator told about it would be told how to time its own renewal), so no corpus
  // names it either way; `box-token-census.test.ts`'s `CONTINUITY_SESSION_DOORS` pins it in both directions.
  'continuity/routes.ts GET /api/coord/renewal-mode', 'continuity/routes.ts POST /api/coord/renewal-mode',
  'coord/programmeRemainingRoute.ts POST /api/coord/programmes/:slug/remaining',
  // Session helpers S2 (D-8874, slug route-trigger-own-file): the one-time pass's door, the dry run and the pass (or its
  // undo), an operator door in a routes file of its own because `coord/routes.ts` is held. Like the adoption switch's door,
  // which the skill test's EXEMPT list leaves unnamed, no skill names it (a coordinator never runs the pass), and
  // `box-token-census.test.ts`'s `DELEGATION_BACKFILL_DOORS` pins both routes in both directions.
  'coord/delegationBackfillRoutes.ts GET /api/coord/delegation-backfill',
  'coord/delegationBackfillRoutes.ts POST /api/coord/delegation-backfill',
  // Programme limits (spec 2026-12-07): the operator's read and write of the limits mode, in a routes file of their own
  // because `coord/routes.ts` is held, registered from `registerCoordRoutes`. A coordinator reads the limits through
  // `ccrc-api limits show`, the programme-scoped read, and never through these; no skill names them.
  'coord/programmeLimitsRoutes.ts GET /api/coord/programme-limits',
  'coord/programmeLimitsRoutes.ts POST /api/coord/programme-limits']);

const isCoord = (p: string): boolean => COORD_PREFIXES.some((pre) => p.startsWith(pre));

describe('all coordination routes live in coord/routes.ts (D17)', () => {
  it('a coordination route either belongs to the skill corpus or has a named exemption', () => {
    const strays = registrations()
      .filter((r) => isCoord(r.routePath) && !corpusFiles.has(r.file)
        && !OWN_FILE_ROUTES.has(`${r.file} ${r.verb.toUpperCase()} ${r.routePath}`))
      .map((r) => `${r.file}: app.${r.verb}('${r.routePath}')`);
    expect(strays, 'a coordination route here is outside the skill corpus and not exempt').toEqual([]);
  });

  it('coord/routes.ts registers with get and post ONLY — release is a POST, not a DELETE', () => {
    const verbs = registrations().filter((r) => r.file === COORD_ROUTES).map((r) => r.verb);
    expect(verbs.every((v) => v === 'get' || v === 'post'),
      `the parity scanner's regex knows only get/post; found: ${verbs.join(',')}`).toBe(true);
    // Belt and braces: neither the longhand app.route nor a DELETE on a
    // coordination path anywhere in server/src.
    const src = readFileSync(path.join(SRC, COORD_ROUTES), 'utf8');
    expect(src.includes('app.route(')).toBe(false);
    expect(src.includes("'DELETE'")).toBe(false);
    const deletes = registrations().filter((r) => r.verb === 'delete' && isCoord(r.routePath));
    expect(deletes).toEqual([]);
  });

  it('the scanner-coverage floor: it found the file, and at least the wave-7 route count', () => {
    const coord = registrations().filter((r) => r.file === COORD_ROUTES);
    // 21 = the 14 pre-build-9b registrations + wave 7's seven. A floor, not an
    // exact pin — auth-gate.test.ts:194 owns the exact number — so this suite
    // does not double-edit on every future route, but a scanner that quietly
    // stopped matching SOME registrations still reds here.
    expect(coord.length).toBeGreaterThanOrEqual(21);
    // ...and the specific seven this build added, so the floor cannot be met
    // by the old routes alone:
    const paths = coord.map((r) => `${r.verb.toUpperCase()} ${r.routePath}`);
    for (const r of ['GET /api/peers', 'POST /api/claims', 'POST /api/claims/:id/release',
      'POST /api/claims/:id/break', 'GET /api/claims', 'POST /api/ledger/deviations',
      'GET /api/ledger']) {
      expect(paths, `${r} was not found by the scanner`).toContain(r);
    }
  });
});
