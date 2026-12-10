// Temp-root cleanup PR 7 (spec docs/superpowers/specs/2026-12-02-temp-root-cleanup-design.md §4.4): `ccd ws-audit
// --retired-uuids`, the one reader of the tombstones the temp sweep's dead pass asks. A uuid is RETIRED when a tombstone
// (`$REG/.reaped/<id>.json`, written by the reap, reclaim and expire tails) names it and no current row carries it, an
// archived row included (`ws-restore` resumes the same uuid). READ-ONLY; every case runs on a FIXTURE HOME.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-retired-uuids-'); });
afterEach(() => { h.cleanup(); });

const U = {
  a: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  b: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
  c: 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3',
  d: 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4',
};
const reg = (): string => path.join(h.home, '.cc-sessions');
const tombDir = (): string => path.join(reg(), '.reaped');
const tomb = (id: string, body: string): void => {
  fs.mkdirSync(tombDir(), { recursive: true });
  fs.writeFileSync(path.join(tombDir(), `${id}.json`), body);
};
const row = (id: string, uuid: string): void => { fs.writeFileSync(path.join(reg(), `${id}.uuid`), `${uuid}\n`); };
const ask = (): { rc: number; out: string[] } => {
  const lines = h.sh('cmd_ws_audit --retired-uuids 2>/dev/null; echo "rc=$?"').trim().split('\n');
  const rc = Number(lines.pop()!.slice(3));
  return { rc, out: lines.filter(Boolean) };
};

describe('ccd ws-audit --retired-uuids', () => {
  it('lists the uuids a tombstone names that no row carries; a standing or archived row keeps its uuid off the list', () => {
    tomb('child-a', JSON.stringify({ id: 'child-a', uuid: U.a }));
    tomb('child-b', JSON.stringify({ id: 'child-b', uuid: U.b }));
    tomb('child-c', JSON.stringify({ id: 'child-c', uuid: U.c }));
    row('child-b', U.b);                                                     // mid-retirement: the row still stands
    row('top-c', U.c); fs.writeFileSync(path.join(reg(), 'top-c.archived'), '');   // archived: ws-restore resumes it
    row('live-d', U.d);
    expect(ask()).toEqual({ rc: 0, out: [U.a] });
  });

  it('no tombstone folder is an empty list at rc 0', () => {
    row('live-d', U.d);
    expect(ask()).toEqual({ rc: 0, out: [] });
  });

  it('a tombstone that cannot be parsed, has no uuid, or is a link names nothing; the others still do', () => {
    tomb('bad', '{not json');
    tomb('none', JSON.stringify({ id: 'none' }));
    tomb('num', JSON.stringify({ id: 'num', uuid: 7 }));
    fs.mkdirSync(tombDir(), { recursive: true });
    fs.writeFileSync(path.join(h.home, 'elsewhere.json'), JSON.stringify({ uuid: U.b }));
    fs.symlinkSync(path.join(h.home, 'elsewhere.json'), path.join(tombDir(), 'link.json'));
    tomb('child-a', JSON.stringify({ id: 'child-a', uuid: U.a }));
    expect(ask()).toEqual({ rc: 0, out: [U.a] });
  });

  it('a row whose uuid cannot be read answers nothing, at rc 1: it may carry any of them', () => {
    tomb('child-a', JSON.stringify({ id: 'child-a', uuid: U.a }));
    fs.symlinkSync(path.join(h.home, 'nowhere'), path.join(reg(), 'odd-b.uuid'));
    expect(ask()).toEqual({ rc: 1, out: [] });
    fs.unlinkSync(path.join(reg(), 'odd-b.uuid'));
    fs.mkdirSync(path.join(reg(), 'odd-c.uuid'));
    expect(ask()).toEqual({ rc: 1, out: [] });
    fs.rmdirSync(path.join(reg(), 'odd-c.uuid'));
    expect(ask(), 'CONTROL: with every row readable it answers').toEqual({ rc: 0, out: [U.a] });
  });

  it('writes nothing', () => {
    tomb('child-a', JSON.stringify({ id: 'child-a', uuid: U.a }));
    const before = fs.readdirSync(reg()).sort();
    ask();
    expect(fs.readdirSync(reg()).sort()).toEqual(before);
  });
});
