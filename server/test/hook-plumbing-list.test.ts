// THE PLUMBING LIST'S PIN (collaboration G; design 2026-12-01 §6.1; plan 2026-12-04 Task 5). `plumbing_list` in ccd/lib/transcript.jq is
// the §6.1 list the turn's tool counts read: the client's names and the verbs a worker runs to keep its own mail, timers and
// bookkeeping. A jq cannot read a TypeScript table, so the list is a static copy (D-9339: a def beside its one reader, `turn_tools`),
// and this suite holds it to its two sources so neither can drift alone:
//   * the names equal `commandNames('api')`, in both directions;
//   * every verb is a row of the client's verb table (`ROUTES` in ccd/ccrc-api, `[mail.inbox]=` for `mail inbox`), or the client's
//     `whoami` builtin, but for the PENDING pair: `work-state set` and `work-state show` are §6.1's, and their rows arrive with the
//     work-state door (design section 3). Each must NOT be a row today, so this suite goes red on the day section 3 adds them,
//     and that change removes them from `PENDING` (D-9349).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { commandNames } from '../../shared/api.js';

const ROOT = path.resolve(__dirname, '../..');
// A mutation run points this at a mutated copy of the whole `ccd/` directory in its own temp root; nothing else sets it.
const LIB = process.env['COLLAB_G_CCD_UNDER_TEST'] ? path.join(process.env['COLLAB_G_CCD_UNDER_TEST'], 'lib') : path.join(ROOT, 'ccd/lib');
const CLIENT = readFileSync(path.join(ROOT, 'ccd/ccrc-api'), 'utf8');
const PENDING = ['work-state set', 'work-state show'];

function plumbingList(): { names: string[]; verbs: string[] } {
  const r = spawnSync('jq', ['-n', '-c', '-L', LIB, 'include "transcript"; plumbing_list'], { encoding: 'utf8', timeout: 30_000 });
  expect(r.status, r.stderr).toBe(0);
  return JSON.parse(r.stdout) as { names: string[]; verbs: string[] };
}

/** The client's verb table: every `[a.b]='…'` row of its `ROUTES` array, as `a b`. */
function clientRows(): Set<string> {
  const open = CLIENT.indexOf('declare -A ROUTES=(');
  expect(open, 'the client declares ROUTES').toBeGreaterThan(0);
  const close = CLIENT.indexOf('\n)', open);
  expect(close, 'ROUTES closes').toBeGreaterThan(open);
  const rows = [...CLIENT.slice(open, close).matchAll(/^\s*\[([a-z-]+)\.([a-z-]+)\]=/gm)].map((m) => `${m[1]} ${m[2]}`);
  expect(rows.length, 'the table is read').toBeGreaterThan(20);
  return new Set(rows);
}

describe('plumbing_list (ccd/lib/transcript.jq) against its two sources', () => {
  it('the names are commandNames(\'api\'), in both directions', () => {
    const { names } = plumbingList();
    expect([...names].sort()).toEqual([...commandNames('api')].sort());
    expect(new Set(names).size, 'no name twice').toBe(names.length);
  });

  it('every verb is a row of the client\'s verb table, or its whoami builtin, but the pending pair', () => {
    const { verbs } = plumbingList();
    const rows = clientRows();
    const missing = verbs.filter((v) => !PENDING.includes(v) && !rows.has(v) && !(v === 'whoami' && CLIENT.includes(`[[ "$1" == 'whoami' ]]`)));
    expect(missing).toEqual([]);
    expect(new Set(verbs).size, 'no verb twice').toBe(verbs.length);
  });

  it('the pending pair is in the list and not yet a row: this goes red when the work-state door adds them', () => {
    const { verbs } = plumbingList();
    const rows = clientRows();
    for (const v of PENDING) {
      expect(verbs, v).toContain(v);
      expect(rows.has(v), `${v} is a row now: remove it from PENDING`).toBe(false);
    }
  });

  it('the list is §6.1\'s, exactly', () => {
    expect(plumbingList().verbs).toEqual(['mail inbox', 'mail list', 'mail fetch', 'mail ack', 'mail send', 'whoami', 'timer set', 'timer list',
      'peers list', 'runs list', 'work-state set', 'work-state show', 'note add', 'note close', 'note list']);
  });
});
