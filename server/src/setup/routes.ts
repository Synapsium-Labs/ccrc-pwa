// L4: `GET /api/setup`, the first-run panel's read (effortless install, wave 10). It decides nothing: the reader gathers
// the facts and `firstRunOf` decides. It consults no box token and has no row in `auth/gate.ts`'s EXEMPT table:
// `installGate` fronts every route, so armed it is behind the session and dark it is open, as every route is.
import type { FastifyInstance } from 'fastify';
import { firstRunOf } from './firstRun.js';
import { readFirstRunFacts, type FirstRunPorts } from './firstRunRead.js';

export function registerSetupRoutes(app: FastifyInstance, ports: () => FirstRunPorts): void {
  app.get('/api/setup', async () => firstRunOf(await readFirstRunFacts(ports())));
}
