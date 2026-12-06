// Generated workspace names are not reused (plan 2026-12-02-unique-session-names.md).
//
// `_ws_slug_new` used to draw `<adjective>-<noun>` from 144 names per project and
// hand a purged session's name to the next workspace while that session's temp
// root, Claude Code's temp dir and its tombstone still stood, so a later disk
// cleanup by name could take a live session's files. Two changes, each pinned
// here: a random four-character base36 tail on every generated name, and a
// leftover check (`_ws_slug_leftover`) the random loop asks beside the registry
// and git. A name someone chose keeps today's rule.
//
// DETERMINISTIC WITHOUT A PRODUCTION KNOB, as in `ccd-ws-slug-git.test.ts`: the
// word lists are ordinary arrays and the tail an ordinary function in the
// sourced copy, so a case narrows them in its own shell.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import { makeCcdHarness, WS_ADD, type CcdHarness } from './ccdWsHelpers.js';
import { WORKSPACE_SLUG_RE } from '../../shared/api.js';

let h: CcdHarness;
let home: string;
let REG: string;
let boxTmp: string;
beforeEach(() => {
  h = makeCcdHarness('ccrc-ccd-ws-slug-unique-');
  home = h.home; REG = path.join(home, '.cc-sessions');
  boxTmp = path.join(home, 'boxtmp'); fs.mkdirSync(boxTmp);
});
afterEach(() => { h.cleanup(); });

/** Every case runs with the box's TMPDIR inside the fixture HOME, and no harness override of the Claude temp root. */
const sh = (snippet: string, env: NodeJS.ProcessEnv = {}): string =>
  h.sh(snippet, { TMPDIR: boxTmp, CCD_RECLAIM_RESIDUE_ROOT: '', ...env });

/** One candidate, `quiet-delta-ab12` (or two, with `mesa`): the draw pinned in the test's own shell. */
const PIN = '_ws_slug_tail() { _WS_TAIL=ab12; }; WS_ADJ=(quiet); WS_NOUN=(delta);';
const PIN2 = '_ws_slug_tail() { _WS_TAIL=ab12; }; WS_ADJ=(quiet); WS_NOUN=(delta mesa);';
const ID = 'demo-quiet-delta-ab12';

/** Claude Code's per-directory temp dir for a worktree path: its `/` turned into `-`, under `claude-<uid>`. */
const claudeTmp = (wt: string): string =>
  path.join(boxTmp, `claude-${process.getuid!()}`, wt.replaceAll('/', '-'));

describe('a generated name is <adjective>-<noun>-<tail>', () => {
  it('draws a word from each list and a four-character base36 tail, and the result is a valid slug', () => {
    h.makeRepo('demo');
    const adj = sh('printf "%s\\n" "${WS_ADJ[@]}"').split('\n');
    const noun = sh('printf "%s\\n" "${WS_NOUN[@]}"').split('\n');
    for (let i = 0; i < 5; i++) {
      const slug = sh('_ws_slug_new demo');
      const m = /^([a-z]+)-([a-z]+)-([a-z0-9]{4})$/.exec(slug);
      expect(m, slug).not.toBeNull();
      expect(adj).toContain(m![1]);
      expect(noun).toContain(m![2]);
      expect(sh(`_ws_slug_valid '${slug}' && echo yes`)).toBe('yes');
    }
  });

  it('the tail is four base36 characters, drawn afresh each time in one shell', () => {
    const tails = sh('for ((k = 0; k < 300; k++)); do _ws_slug_tail; echo "$_WS_TAIL"; done').split('\n');
    expect(tails).toHaveLength(300);
    for (const t of tails) expect(t).toMatch(/^[0-9a-z]{4}$/);
    // 300 draws from 36^4: an expected 0.03 collisions, so three would be a broken source.
    expect(new Set(tails).size).toBeGreaterThanOrEqual(297);
    expect(tails.join('')).toMatch(/[a-z]/);
    expect(tails.join('')).toMatch(/[0-9]/);
  });

  it('a tail is still drawn, from $RANDOM, when od cannot read /dev/urandom', () => {
    const bin = path.join(home, 'brokenod'); fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'od'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const tails = sh(`PATH="${bin}:$PATH"; for ((k = 0; k < 50; k++)); do _ws_slug_tail; echo "$_WS_TAIL"; done`).split('\n');
    expect(tails).toHaveLength(50);
    for (const t of tails) expect(t).toMatch(/^[0-9a-z]{4}$/);
    expect(new Set(tails).size).toBeGreaterThanOrEqual(45);
  });

  it('every adjective and noun with the widest tail fits ccd\'s slug grammar and the shared one', () => {
    const names = sh('for a in "${WS_ADJ[@]}"; do for n in "${WS_NOUN[@]}"; do echo "$a-$n-zzzz"; done; done').split('\n');
    expect(names).toHaveLength(144);
    const bad = sh(`for s in ${names.join(' ')}; do _ws_slug_valid "$s" || echo "$s"; done`);
    expect(bad).toBe('');
    for (const n of names) expect(n).toMatch(WORKSPACE_SLUG_RE);
  });

  it('ws-add with no name mints a workspace under a tailed name', () => {
    h.makeRepo('demo');
    const out = sh(`${WS_ADD} ( cmd_ws_add demo ) 2>&1 || echo REFUSED`);
    expect(out).not.toContain('REFUSED');
    expect(out).toMatch(/workspace demo-[a-z]+-[a-z]+-[0-9a-z]{4}\b/);
  });
});

describe('a generated name is not one an earlier session of the id left anything behind under', () => {
  const NONE = `${PIN} _ws_slug_new demo 2>/dev/null && echo PICKED || echo NONE`;

  it('CONTROL: with nothing left behind, the one candidate is drawn', () => {
    h.makeRepo('demo');
    expect(sh(`${PIN} _ws_slug_new demo`)).toBe('quiet-delta-ab12');
    expect(sh(`_ws_slug_leftover demo quiet-delta-ab12; echo "rc=$?"`)).toBe('rc=1');
  });

  it('its tombstone, $REG/.reaped/<id>.json', () => {
    h.makeRepo('demo');
    const tomb = path.join(REG, '.reaped', `${ID}.json`);
    fs.mkdirSync(path.dirname(tomb), { recursive: true }); fs.writeFileSync(tomb, '{}');
    expect(sh(NONE)).toBe('NONE');
    expect(sh('_ws_slug_leftover demo quiet-delta-ab12; echo " rc=$?"')).toBe(`${tomb} rc=0`);
  });

  it('its temp root ~/.cc-tmp/<id>, a directory or a dangling link', () => {
    h.makeRepo('demo');
    const leaf = path.join(home, '.cc-tmp', ID);
    fs.mkdirSync(leaf, { recursive: true });
    expect(sh(NONE)).toBe('NONE');
    expect(sh('_ws_slug_leftover demo quiet-delta-ab12')).toBe(leaf);
    fs.rmdirSync(leaf); fs.symlinkSync(path.join(home, 'gone'), leaf);
    expect(sh(NONE)).toBe('NONE');
  });

  it('an incarnation of its temp root, ~/.cc-tmp/<id>+<inc> (the temp-cleanup design\'s naming)', () => {
    h.makeRepo('demo');
    const inc = path.join(home, '.cc-tmp', `${ID}+k3x9`);
    fs.mkdirSync(inc, { recursive: true });
    expect(sh(NONE)).toBe('NONE');
    expect(sh('_ws_slug_leftover demo quiet-delta-ab12')).toBe(inc);
    // A NESTED id is not this one: `demo-quiet-delta-ab12-x+k3x9` belongs to slug `quiet-delta-ab12-x`.
    fs.rmdirSync(inc); fs.mkdirSync(path.join(home, '.cc-tmp', `${ID}-x+k3x9`));
    expect(sh(`${PIN} _ws_slug_new demo`)).toBe('quiet-delta-ab12');
  });

  it('Claude Code\'s temp dir for the worktree path, under the box TMPDIR', () => {
    h.makeRepo('demo');
    const d = claudeTmp(path.join(home, 'worktrees', 'demo', 'quiet-delta-ab12'));
    fs.mkdirSync(d, { recursive: true });
    expect(sh(NONE)).toBe('NONE');
    expect(sh('_ws_slug_leftover demo quiet-delta-ab12')).toBe(d);
  });

  it('Claude Code\'s temp dir under the worktree path\'s RESOLVED spelling (a linked worktrees root)', () => {
    h.makeRepo('demo');
    const real = path.join(home, 'data-worktrees'); fs.mkdirSync(path.join(real, 'demo'), { recursive: true });
    fs.symlinkSync(real, path.join(home, 'worktrees'));
    const d = claudeTmp(path.join(fs.realpathSync(real), 'demo', 'quiet-delta-ab12'));
    fs.mkdirSync(d, { recursive: true });
    expect(sh(NONE)).toBe('NONE');
  });

  it('CONTROL: a directory at the worktree path still stops the draw (git\'s judgement owns it)', () => {
    h.makeRepo('demo');
    fs.mkdirSync(path.join(home, 'worktrees', 'demo', 'quiet-delta-ab12'), { recursive: true });
    expect(sh(NONE)).toBe('NONE');
    expect(sh('_ws_slug_leftover demo quiet-delta-ab12; echo "rc=$?"')).toBe('rc=1');
  });

  it('names every leftover it finds', () => {
    h.makeRepo('demo');
    const tomb = path.join(REG, '.reaped', `${ID}.json`);
    fs.mkdirSync(path.dirname(tomb), { recursive: true }); fs.writeFileSync(tomb, '{}');
    const leaf = path.join(home, '.cc-tmp', ID); fs.mkdirSync(leaf, { recursive: true });
    expect(sh('_ws_slug_leftover demo quiet-delta-ab12')).toBe(`${tomb}, ${leaf}`);
  });

  it('with two candidates and one left behind, the clean one is drawn', () => {
    h.makeRepo('demo');
    fs.mkdirSync(path.join(home, '.cc-tmp', ID), { recursive: true });
    expect(sh(`${PIN2} _ws_slug_new demo`)).toBe('quiet-mesa-ab12');
  });
});

describe('what stays as it was', () => {
  it('a chosen name is not refused for a leftover (CCD_WS_SLUG and a named ws-add)', () => {
    h.makeRepo('demo');
    const tomb = path.join(REG, '.reaped', `${ID}.json`);
    fs.mkdirSync(path.dirname(tomb), { recursive: true }); fs.writeFileSync(tomb, '{}');
    fs.mkdirSync(path.join(home, '.cc-tmp', ID), { recursive: true });
    expect(sh('_ws_slug_new demo', { CCD_WS_SLUG: 'quiet-delta-ab12' })).toBe('quiet-delta-ab12');
    const out = sh(`${WS_ADD} ( cmd_ws_add demo quiet-delta-ab12 ) 2>&1 || echo REFUSED`);
    expect(out).not.toContain('REFUSED');
    expect(out).toContain(`workspace ${ID}`);
  });

  it('_ws_slug_free still reads the registry alone: a temp root or a tombstone does not hold it', () => {
    fs.mkdirSync(path.join(home, '.cc-tmp', ID), { recursive: true });
    fs.mkdirSync(path.join(REG, '.reaped'), { recursive: true }); fs.writeFileSync(path.join(REG, '.reaped', `${ID}.json`), '{}');
    expect(sh('_ws_slug_free demo quiet-delta-ab12; echo "rc=$?"')).toBe('rc=0');
  });
});
