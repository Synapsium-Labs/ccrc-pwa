// L3 adapter, context C12 (Kit): the credential gateway's two reads (Kit W4, Task 4; open choice 1). ccd writes, the server
// re-measures (K13's shape): the launch record and the pin are read through FleetIO's measured read at EVERY gateway call and never
// cached, so a relaunch's new record stops the old credential at once, and the agent link down reads as unmeasured, never as a
// cached pass.
//
// Each read keeps the distinctions it receives: a proven ENOENT is `absent`; every other failure, and a line that is not of its
// grammar, is `unmeasured` with a detail of its own. An id outside its grammar is refused (as `unmeasured`, the fail-closed answer
// the gateway's verdict reads as never a pass) BEFORE any path is built, so no caller's text reaches a path join.
import path from 'node:path';
import { isRegistryId } from '../../../shared/api.js';
import { parseLaunchRecordLine, type LaunchRecord } from '../../../shared/gateway.js';
import type { KitPin } from '../../../shared/kit.js';
import type { FleetIO } from '../io.js';
import { kitPinOf } from '../registry.js';
import type { Measured } from './gatewayVerdict.js';

/** A hand run's launch id, as `ccd kit-run` mints it: `hand-` and 12 lowercase hex. */
const HAND_ID = /^hand-[0-9a-f]{12}$/;

const badId = (what: string): Measured<never> => ({ kind: 'unmeasured', detail: `the ${what} id is not of its grammar` });

/** A launch's record: `$REG/<id>.launchcred` for a fleet launch (a registry id), `$REG/kit/run/<id>.launchcred` for a hand run
 *  (`hand-<12 hex>`). A fleet record carries no entries (its kit is its pin), so one that does is not of its grammar. */
export async function readLaunchRecord(io: Pick<FleetIO, 'readFileMeasured'>, reg: string, launch: { kind: 'fleet' | 'hand'; id: string }): Promise<Measured<LaunchRecord>> {
  if (launch.kind === 'hand' ? !HAND_ID.test(launch.id) : !isRegistryId(launch.id)) return badId(launch.kind === 'hand' ? 'hand launch' : 'session');
  const file = launch.kind === 'hand' ? path.join(reg, 'kit', 'run', `${launch.id}.launchcred`) : path.join(reg, `${launch.id}.launchcred`);
  const r = await io.readFileMeasured(file);
  if (!r.ok) return r.reason === 'absent' ? { kind: 'absent' } : { kind: 'unmeasured', detail: 'the launch record on the fleet box could not be read' };
  const record = parseLaunchRecordLine(r.content);
  if (record === null) return { kind: 'unmeasured', detail: 'the launch record on the fleet box is not of its grammar' };
  if (launch.kind === 'fleet' && record.entries !== null) {
    return { kind: 'unmeasured', detail: 'the launch record of a fleet session carries entries, which only a hand run records' };
  }
  return { kind: 'read', value: record };
}

/** A fleet session's pin, `$REG/<id>.kitpin`, read fresh through the registry's one pin reader (`registry.ts#kitPinOf`). */
export async function readPinFresh(io: Pick<FleetIO, 'readFileMeasured'>, reg: string, id: string): Promise<Measured<KitPin>> {
  if (!isRegistryId(id)) return badId('session');
  const pin = kitPinOf(await io.readFileMeasured(path.join(reg, `${id}.kitpin`)));
  if (pin === null) return { kind: 'absent' };
  if (pin === 'unreadable') return { kind: 'unmeasured', detail: 'the pin on the fleet box could not be read' };
  if (pin === 'malformed') return { kind: 'unmeasured', detail: 'the pin on the fleet box is not of its grammar' };
  return { kind: 'read', value: pin };
}
