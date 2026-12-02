// Temp root cleanup PR 5 (spec 2026-12-02 §5, "a temp root per incarnation"): every READER accepts the incarnation
// spelling `<id>+<inc>` before anything writes it. `<inc>` is 4 base36 characters, and `+` is outside the id grammar
// (`ccd/ccd#_reg_id_ok`), so the last `+` splits a name without doubt. The rule ccd answers (spec §5.2): a root
// `<id>+<inc>` is the row's only while that row stands AND its `$REG/<id>.tmpinc` reads `<inc>`; a flat legacy root
// `<id>` is the row's only while the row has NO `.tmpinc`. Anything else beside a standing row is SUPERSEDED, which the
// collector may take under every other rung. An unreadable `.tmpinc` is unmeasured, never superseded.
//
// This file pins those answers on the SOURCED functions, so it runs on every platform: the collector's audit and verb
// answer unmeasured `platform` on Darwin, and their end-to-end cases live in `ccd-collect-incarnation.test.ts`.
// FIXTURE HOMES ONLY (`makePrHarness`): every path derives from `h.home`; nothing here runs a verb.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';

let h: PrHarness;
beforeEach(() => {
  h = makePrHarness('ccrc-tmproot-incarnation-');
  fs.mkdirSync(path.join(reg(), 'tmproots'), { recursive: true });
});
afterEach(() => { h.cleanup(); });

const ID = 'demo-quiet-mesa';
const INC = 'a1b2';
const NAME = `${ID}+${INC}`;
const reg = (): string => path.join(h.home, '.cc-sessions');
const ccTmp = (): string => path.join(h.home, '.cc-tmp');
/** A snippet's stdout, or its exit code and stderr when it fails. */
const sh = (snippet: string): string => {
  const r = h.run(snippet);
  return r.code === 0 ? r.stdout : `[exit ${r.code}] ${r.stderr.trim()}`;
};
/** The row of `id`: its `.child` marker (run 7) and, when `inc` is given, its `.tmpinc`. */
const row = (id: string = ID, inc?: string): void => {
  fs.writeFileSync(path.join(reg(), `${id}.child`), '7\n');
  if (inc !== undefined) fs.writeFileSync(path.join(reg(), `${id}.tmpinc`), `${inc}\n`);
};
/** A `.tmpinc` that cannot be read as ccd writes one: a directory stands at its name. */
const unreadableInc = (id: string = ID): void => { fs.mkdirSync(path.join(reg(), `${id}.tmpinc`)); };
/** `_ws_collect_registered`'s answer. Its caller holds the reap lock, and the rung's listing control looks for that
 *  lock file in a wildcard listing of `$REG`: both spellings stand, so the pin does not depend on which one the rung
 *  names. */
const registered = (name: string): string => {
  fs.writeFileSync(path.join(reg(), `.reap-${ID}.lock`), '');
  if (name !== ID) fs.writeFileSync(path.join(reg(), `.reap-${name}.lock`), '');
  return sh(`_ws_collect_registered '${name}'; printf 'rc=%s' "$?"`);
};

describe('the name a witness, a record and a collection may be for', () => {
  const idOk = (name: string): string => sh(`_ws_tmproot_id_ok '${name}'; printf 'rc=%s' "$?"`);

  it('an id stays one, as before', () => {
    expect(idOk(ID)).toBe('rc=0');
  });

  it('an incarnation spelling, `<id>+<4 base36>`, is one', () => {
    expect(idOk(NAME)).toBe('rc=0');
  });

  it.each([
    ['no inc', `${ID}+`],
    ['three characters', `${ID}+a1b`],
    ['five characters', `${ID}+a1b2c`],
    ['an upper-case inc', `${ID}+A1B2`],
    ['two incarnations', `${ID}+a1b2+c3d4`],
    ['no id', '+a1b2'],
    ['a dash-leading id', `-x+${INC}`],
    ['a dot-leading id', `.x+${INC}`],
  ])('%s (%s) is none', (_label, name) => {
    expect(idOk(name)).toBe('rc=1');
  });
});

describe('the witness of an incarnation root, `v=2 … inc=`', () => {
  const plant = (name: string, body: string): void => {
    fs.writeFileSync(path.join(reg(), 'tmproots', name), body);
  };
  const read = (name: string): string =>
    sh(`_ws_tmproot_witness_read '${name}'; printf 'rc=%s %s|%s|%s|%s|%s|%s' "$?" "$_WS_WIT_RUN" "$_WS_WIT_DEV"`
      + ` "$_WS_WIT_INO" "$_WS_WIT_BTIME" "$_WS_WIT_UID" "$_WS_WIT_AT"`);
  const V1 = `v=1 id=${ID} run=7 dev=64 ino=99 btime=1790000000 uid=1000 at=1790000000000\n`;
  const V2 = `v=2 id=${ID} inc=${INC} run=7 dev=64 ino=99 btime=1790000000 uid=1000 at=1790000000000\n`;

  it('a v=1 witness at the id reads, as before', () => {
    plant(ID, V1);
    expect(read(ID)).toBe('rc=0 7|64|99|1790000000|1000|1790000000000');
  });

  it('a v=2 witness at `<id>+<inc>` reads, its fields as v=1 carries them', () => {
    plant(NAME, V2);
    expect(read(NAME)).toBe('rc=0 7|64|99|1790000000|1000|1790000000000');
  });

  it('a v=1 body at an incarnation name, and a v=2 body at a flat name, are no witness of either', () => {
    plant(NAME, V1);
    plant(ID, V2);
    expect(read(NAME)).toBe('rc=2 |||||');
    expect(read(ID)).toBe('rc=2 |||||');
  });

  it('a v=2 body whose inc is not the name\'s is no witness', () => {
    plant(NAME, V2.replace(`inc=${INC}`, 'inc=zzzz'));
    expect(read(NAME)).toBe('rc=2 |||||');
  });
});

describe('`_ws_tmproot_of`: the row\'s own root, the one reader of `.tmpinc`', () => {
  const of = (id: string = ID): string => sh(`_ws_tmproot_of '${id}'; printf ' rc=%s' "$?"`);

  it('no `.tmpinc`: the flat root, the id itself', () => {
    expect(of()).toBe(`${ID} rc=0`);
  });

  it('a `.tmpinc` that reads 4 base36 characters: `<id>+<inc>`', () => {
    row(ID, INC);
    expect(of()).toBe(`${NAME} rc=0`);
  });

  it.each([
    ['a directory', (): void => { unreadableInc(); }],
    ['a link, even to a file that reads one', (): void => {
      fs.writeFileSync(path.join(h.home, 'inc-file'), `${INC}\n`);
      fs.symlinkSync(path.join(h.home, 'inc-file'), path.join(reg(), `${ID}.tmpinc`));
    }],
    ['five characters', (): void => { fs.writeFileSync(path.join(reg(), `${ID}.tmpinc`), 'a1b2c\n'); }],
    ['upper case', (): void => { fs.writeFileSync(path.join(reg(), `${ID}.tmpinc`), 'A1B2\n'); }],
    ['empty', (): void => { fs.writeFileSync(path.join(reg(), `${ID}.tmpinc`), ''); }],
  ])('a `.tmpinc` that is %s: unmeasured, and no name', (_label, plant) => {
    plant();
    expect(of()).toBe('rc=2');
  });
});

describe('whose root is it: `_ws_collect_registered` (spec §5.2)', () => {
  it('no row of the id: an incarnation root is no one\'s, as a flat one is', () => {
    expect(registered(NAME)).toBe('rc=0');
    expect(registered(ID)).toBe('rc=0');
  });

  it('a row with no `.tmpinc` (created before incarnations): its flat root is the row\'s', () => {
    row();
    expect(registered(ID)).toBe('rc=1');
  });

  it('a row with no `.tmpinc`: an incarnation root of its id is superseded', () => {
    row();
    expect(registered(NAME)).toBe('rc=0');
  });

  it('a row whose `.tmpinc` reads the inc: that incarnation root is the row\'s', () => {
    row(ID, INC);
    expect(registered(NAME)).toBe('rc=1');
  });

  it('a row whose `.tmpinc` reads another inc: this incarnation root is superseded', () => {
    row(ID, 'zzzz');
    expect(registered(NAME)).toBe('rc=0');
  });

  it('a row with a `.tmpinc`: the flat legacy root of its id is superseded', () => {
    row(ID, INC);
    expect(registered(ID)).toBe('rc=0');
  });

  it('an unreadable `.tmpinc` is unmeasured, never superseded, for either spelling', () => {
    row();
    unreadableInc();
    expect(registered(ID)).toBe('rc=2');
    expect(registered(NAME)).toBe('rc=2');
  });
});

describe('the loose census never takes an incarnation root of a standing row', () => {
  const classOf = (name: string): string =>
    sh(`_ws_loose_class '${name}'; printf 'rc=%s %s' "$?" "$_WS_LOOSE_CLASS"`);

  it('an unwitnessed `<id>+<inc>` leaf beside a standing row of the id is the row\'s, never loose', () => {
    fs.mkdirSync(path.join(ccTmp(), NAME), { recursive: true });
    row(ID, INC);
    expect(classOf(NAME)).toBe('rc=0 registered');
  });

  it('an id with no dash (no slug to ask): its `.child` alone makes the incarnation leaf its row\'s', () => {
    fs.mkdirSync(path.join(ccTmp(), `nodash+${INC}`), { recursive: true });
    row('nodash');
    expect(classOf(`nodash+${INC}`)).toBe('rc=0 registered');
  });

  it('a row that is only residue (no `.child`, no `.uuid`): the slug check reads the id, so the leaf is its row\'s', () => {
    fs.mkdirSync(path.join(ccTmp(), NAME), { recursive: true });
    fs.writeFileSync(path.join(reg(), `${ID}.workdir`), '/nowhere\n');
    expect(classOf(NAME)).toBe('rc=0 registered');
  });

  it('the loose verb\'s re-proof (`_ws_loose_registered`) reads the id\'s row too', () => {
    row('nodash');
    expect(sh(`_ws_loose_registered 'nodash+${INC}'; printf 'rc=%s' "$?"`)).toBe('rc=1');
    expect(sh(`_ws_loose_registered 'other-id+${INC}'; printf 'rc=%s' "$?"`), 'CONTROL: no row of that id').toBe('rc=0');
  });

  it('CONTROL: with no row of the id it is loose', () => {
    fs.mkdirSync(path.join(ccTmp(), NAME), { recursive: true });
    expect(classOf(NAME)).toBe('rc=0 loose');
  });
});

describe('the verbs that bind a registry ROW refuse an incarnation name: a row is never named `<id>+<inc>`', () => {
  const TOKEN = 'a'.repeat(64);
  it.each([
    ['ws-reclaim', `cmd_ws_reclaim --expect ${TOKEN} --child-of 7 --session '${NAME}'`],
    ['ws-expire', `cmd_ws_expire --expect ${TOKEN} --session '${NAME}'`],
    ['ws-audit --expire', `cmd_ws_audit --session '${NAME}' --expire`],
  ])('%s dies `bad session id` before it reads anything', (_verb, snippet) => {
    const r = h.run(snippet);
    expect(r.code, r.stdout).not.toBe(0);
    expect(r.stderr).toContain('bad session id');
  });
});

describe('`_ws_tmp_leftovers`: the one reader of an id\'s temp leftovers (D-9256)', () => {
  const leftovers = (id: string): string => sh(`_ws_tmp_leftovers '${id}'; printf 'rc=%s' "$?"`);
  const at = (n: string): string => path.join(ccTmp(), n);

  it('no `~/.cc-tmp` at all: none, measured', () => {
    expect(leftovers(ID)).toBe('rc=0');
  });

  it('the flat root and every incarnation root of the id, and nothing of another id', () => {
    for (const n of [ID, NAME, `${ID}+zzzz`, `${ID}-2`, `${ID}x+a1b2`, 'other-id']) fs.mkdirSync(at(n), { recursive: true });
    fs.writeFileSync(at(`${ID}+c3d4`), 'a file is a leftover too\n');
    fs.symlinkSync('/nonexistent', at(`${ID}+e5f6`));
    expect(leftovers(ID)).toBe([ID, NAME, `${ID}+c3d4`, `${ID}+e5f6`, `${ID}+zzzz`].map(at).join('\n') + '\nrc=0');
    expect(leftovers('other-id')).toBe(`${at('other-id')}\nrc=0`);
    expect(leftovers('none-here')).toBe('rc=0');
  });

  it('an id that is no id (an incarnation name, a flag, a dot name) is unmeasured, never "none"', () => {
    for (const id of [NAME, '--x', '.x', '']) expect(leftovers(id), id).toBe('rc=2');
  });

  it('a `~/.cc-tmp` that is no directory, or cannot be listed, is unmeasured', () => {
    fs.writeFileSync(ccTmp(), 'not a directory\n');
    expect(leftovers(ID)).toBe('rc=2');
  });

  it.skipIf(process.getuid?.() === 0)('a `~/.cc-tmp` this uid cannot read is unmeasured, never "none"', () => {
    fs.mkdirSync(at(NAME), { recursive: true });
    fs.chmodSync(ccTmp(), 0o300);
    try { expect(leftovers(ID)).toBe('rc=2'); } finally { fs.chmodSync(ccTmp(), 0o700); }
  });
});
