// Linear-hierarchy wave 8 (the one attached-issues capture, #3123; review 5751's F10): the capture is reached from its door
// only. Its entry (`captureAttached`), the once-only record's two writers (`reserveCapture`, `completeCapture`) and the asks that
// hand a body and a status back (`keepBody` on `runCcrcOp`'s ask, `keepStatus` on `callLinear`'s) may be named only by the
// files that define or carry them and by the door's own handler, so a timer, a sweep or a builder that calls the capture goes
// red here. Read as text over `server/src`, as the off guard (`linking-attached-off.test.ts`) reads it for the attached-issues
// read; the door's calls are read from its parsed handler (`scan/symbols.ts`), as `linking-door-refusals.test.ts` reads them.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOTS, ccrcRoot, sources } from './single-definition/helpers.js';
import { callsIn, parsedFile, symbolOf } from './scan/symbols.js';

const SERVER_SRC = ROOTS.find((r) => r.endsWith(path.join('server', 'src')))!;
const rel = (f: string): string => path.relative(ccrcRoot, f).split(path.sep).join('/');
const FILES = sources(SERVER_SRC).map((f) => ({ file: rel(f), text: readFileSync(f, 'utf8') }));
const holders = (re: RegExp): string[] => FILES.filter((f) => re.test(f.text)).map((f) => f.file).sort();
const ROUTES = 'server/src/linking/routes.ts';
const WHY = 'the one capture is the operator\'s, taken through its door only (#3123); a second caller is a new decision, '
  + 'which updates this test deliberately';

describe('the one attached-issues capture is reached from its door only', () => {
  it('captureAttached is named by its own file and the routes file only', () => {
    expect(holders(/\bcaptureAttached\b/), WHY).toEqual(['server/src/linking/attachedCapture.ts', ROUTES]);
  });

  it('the record\'s writers are named by the store and the routes file only', () => {
    expect(holders(/\b(?:reserveCapture|completeCapture)\b/), WHY).toEqual(['server/src/linking/attachedCaptureStore.ts', ROUTES]);
  });

  // Review 5767's A1: the capture never counts. The attached-issues tally and its answer belong to the read and the team link;
  // a capture file that named either could turn the one capture into evidence while every other pin stayed green.
  it('the capture never counts: no capture file names the attached-issues tally or its answer', () => {
    const capture = FILES.filter((f) => /^server\/src\/linking\/attachedCapture(?:Policy|Store)?\.ts$/.test(f.file));
    expect(capture.map((f) => f.file).sort()).toEqual(['server/src/linking/attachedCapture.ts', 'server/src/linking/attachedCapturePolicy.ts',
      'server/src/linking/attachedCaptureStore.ts']);
    for (const f of capture) expect(f.text, `${f.file}: ${WHY}`).not.toMatch(/\b(?:tallyAttached|attachedAnswer)\b/);
    // CONTROL: the names are the team link's own, so the pattern sees them where they are defined.
    expect(holders(/\btallyAttached\b/)).toContain('server/src/linking/teamLink.ts');
    expect(holders(/\battachedAnswer\b/)).toContain('server/src/linking/teamLink.ts');
  });

  it('the body and status asks are named by the call layer and the capture only', () => {
    expect(holders(/\bkeepBody\b/), WHY).toEqual(['server/src/linear/ccrcCall.ts', 'server/src/linking/attachedCapture.ts']);
    expect(holders(/\bkeepStatus\b/), WHY).toEqual(['server/src/linear/ccrcCall.ts', 'server/src/linear/client.ts']);
  });

  it('in the routes file, every call of the capture and of the record\'s writers is inside the capture door\'s handler', () => {
    const calls = callsIn(symbolOf(ROUTES, 'registerLinkingRoutes'));
    const door = calls.filter((c) => c.callee === 'app.post' && c.args[0]?.kind === 'string' && c.args[0].text === '/api/linking/attached-capture');
    expect(door).toHaveLength(1);
    // Every call in the whole file, not only inside `registerLinkingRoutes`: a helper of the file calling it is caught too.
    const reach = parsedFile(ROUTES).calls.filter((c) => c.name === 'captureAttached' || c.name === 'reserveCapture' || c.name === 'completeCapture');
    expect(reach.map((c) => c.name).sort()).toEqual(['captureAttached', 'completeCapture', 'reserveCapture']);
    for (const c of reach) expect(c.start > door[0]!.start && c.end <= door[0]!.end, `${c.name} outside the door`).toBe(true);
  });

  it('the guard sees the wiring sites: server/src/watch.ts and server/src/server.ts are among the files scanned', () => {
    expect(FILES.map((f) => f.file)).toEqual(expect.arrayContaining(['server/src/watch.ts', 'server/src/server.ts']));
  });
});
