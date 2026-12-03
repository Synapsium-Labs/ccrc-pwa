/**
 * The Docs L3 adapter's where read (W88 B3, spec 2026-12-02 section 2.1): the `docs-where` arm behind
 * `ccdCan`'s `docsWhere` row (`docs-where-v1`), its belief (the echo and the shape), the failure words it relays, and
 * the argv builder's pin (no seventh token, no value outside the grammar). Also B1's L0 shape cases.
 *
 * A recording `CcdRunner` double keeps every argv it was handed; no case runs `ccd`.
 */
import { describe, it, expect } from 'vitest';
import { CCD_ARGV, DOCS_CAP, DOCS_SECTIONS_CAP, DOCS_WHERE_CAP, type CcdArgv } from '../src/ccdargv.js';
import type { CcdResult, CcdRunner } from '../src/lifecycle.js';
import { ccdDocsReader } from '../src/docs/ccdsource.js';
import { docsAnswerShape } from '../src/docs/policy.js';
import { DOCS_REF_MAX_CHARS, DOCS_WHERE_MAX_LISTED, DOCS_CCD_FAILURES, type DocsWhereCarrier } from '../../shared/docs.js';

function recorder(answer: CcdResult): { run: CcdRunner; calls: string[][] } {
  const calls: string[][] = [];
  return { calls, run: async (argv: CcdArgv) => { calls.push([...argv]); return answer; } };
}
const res = (over: Partial<Pick<CcdResult, 'ok' | 'stdout' | 'stderr' | 'killed' | 'signal'>>): CcdResult =>
  ({ ran: true, ok: true, stdout: '', stderr: '', killed: false, signal: null, ...over });
const state = (ccdVerbs: string[] | null): { ccdVerbs: string[] | null } => ({ ccdVerbs });
const line = (o: Record<string, unknown>): string => `${JSON.stringify(o)}\n`;

const SHA = 'a'.repeat(40);
const SRC = { node: 'n', project: 'project-a' } as never;
const GATED = state(['caps', DOCS_WHERE_CAP]);

const carrier = (over: Partial<DocsWhereCarrier> = {}): DocsWhereCarrier =>
  ({ name: 'branch-a', served: 'refs/heads/branch-a', commit: SHA, tip: 1700000000, touched: 1700000000, ...over });
const okAnswer = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: 1, verb: 'docs-where', ok: true, elapsedMs: 4, project: 'project-a', section: 'specs', path: 'a.md',
  default: { served: 'refs/remotes/origin/main', commit: SHA, carries: false },
  carriers: [carrier()], skipped: null,
  counts: { refs: 3, checked: 3, unaddressable: 0, sides: 0, touched: 1 }, bounded: false, ...over,
});
const whereLine = (over: Record<string, unknown> = {}): string => line(okAnswer(over));
const ask = async (fleetState: { ccdVerbs: string[] | null } | undefined, stdout: string, section: 'specs' | 'vision' = 'specs') => {
  const rec = recorder(res({ stdout }));
  const out = await ccdDocsReader({ runCcd: rec.run, fleetState }).where(SRC, section, 'a.md');
  return { out, rec };
};
const MALFORMED = { ok: false, failure: 'malformed-answer' };

describe('the where read (W88 B3)', () => {
  it('a list without docs-where-v1 is unsupported, with zero execs (M4)', async () => {
    const { out, rec } = await ask(state(['caps', DOCS_CAP]), whereLine());
    expect(out).toEqual({ ok: false, failure: 'unsupported' });
    expect(rec.calls).toEqual([]);
  });

  it('no list at all is caps-unknown, with zero execs', async () => {
    for (const fs of [undefined, state(null), state([])]) {
      const { out, rec } = await ask(fs, whereLine());
      expect(out).toEqual({ ok: false, failure: 'caps-unknown' });
      expect(rec.calls).toEqual([]);
    }
  });

  it("with the token the argv is exactly the builder's seven tokens, and the answer is believed", async () => {
    const { out, rec } = await ask(GATED, whereLine());
    expect(rec.calls).toEqual([['docs-where', '--project', 'project-a', '--section', 'specs', '--path', 'a.md']]);
    expect(out).toEqual({ ok: true, answer: JSON.parse(whereLine()) });
  });

  it('a vision path without docs-sections-v2 is unsupported, with zero execs', async () => {
    const { out, rec } = await ask(GATED, whereLine({ section: 'vision' }), 'vision');
    expect(out).toEqual({ ok: false, failure: 'unsupported' });
    expect(rec.calls).toEqual([]);
  });

  it('a skipped answer carries null carriers; the default carrying is believed', async () => {
    const { out } = await ask(GATED, whereLine({
      carriers: null, skipped: 'default-carries', default: { served: 'refs/remotes/origin/main', commit: SHA, carries: true },
    }));
    expect(out.ok).toBe(true);
  });

  it('a null default and a null touch are believed', async () => {
    const { out } = await ask(GATED, whereLine({ default: null, carriers: [carrier({ touched: null })] }));
    expect(out.ok).toBe(true);
  });

  it.each([
    ['the project echo is missing', { project: undefined }],
    ['the project echo differs', { project: 'project-b' }],
    ['the section echo differs', { section: 'plans' }],
    ['the path echo is missing', { path: undefined }],
    ['the path echo differs', { path: 'b.md' }],
  ])('refuses an answer where %s', async (_what, over) => {
    const { out } = await ask(GATED, whereLine(over));
    expect(out).toMatchObject(MALFORMED);
  });

  it.each([
    ['carriers with skipped set', { carriers: [carrier()], skipped: 'default-carries' }],
    ['null carriers with no skip', { carriers: null, skipped: null }],
    ['an unknown skip word', { carriers: null, skipped: 'other' }],
    ['a carrier name outside the bare grammar (M5)', { carriers: [carrier({ name: 'refs/heads/x' })] }],
    ['a carrier name with a dotdot', { carriers: [carrier({ name: 'a..b' })] }],
    ['a carrier name of HEAD', { carriers: [carrier({ name: 'HEAD' })] }],
    ['a served outside the qualified grammar', { carriers: [carrier({ served: 'branch-a' })] }],
    ['a served of a tag', { carriers: [carrier({ served: 'refs/tags/v1' })] }],
    ['a carrier commit that is no sha', { carriers: [carrier({ commit: 'zz' })] }],
    ['too many carriers', { carriers: Array.from({ length: DOCS_WHERE_MAX_LISTED + 1 }, () => carrier()) }],
    ['a negative count', { counts: { refs: -1, checked: 0, unaddressable: 0, sides: 0, touched: 0 } }],
    ['a fractional count', { counts: { refs: 1.5, checked: 0, unaddressable: 0, sides: 0, touched: 0 } }],
    ['a missing count', { counts: { refs: 1, checked: 0, unaddressable: 0, sides: 0 } }],
    ['a non-boolean bounded', { bounded: 'no' }],
    ['a default that is no object', { default: 'main' }],
    ['a default carries that is no boolean', { default: { served: 'refs/remotes/origin/main', commit: SHA, carries: 1 } }],
    ['a carrier tip that is no number', { carriers: [carrier({ tip: 'x' as never })] }],
    ['a negative carrier tip', { carriers: [carrier({ tip: -1 })] }],
    ['a fractional carrier tip', { carriers: [carrier({ tip: 1.5 })] }],
    ['a carrier touched that is no number', { carriers: [carrier({ touched: 'x' as never })] }],
    ['a fractional carrier touched', { carriers: [carrier({ touched: 1.5 })] }],
    ['a default served outside the qualified grammar', { default: { served: 'main', commit: SHA, carries: false } }],
    ['a default commit that is no sha', { default: { served: 'refs/remotes/origin/main', commit: 'zz', carries: false } }],
  ])('refuses an answer with %s as a schema fault', async (_what, over) => {
    const { out } = await ask(GATED, whereLine(over));
    expect(out).toEqual({ ok: false, failure: 'malformed-answer', why: 'schema' });
  });

  it('carries the full cap of carriers', async () => {
    const carriers = Array.from({ length: DOCS_WHERE_MAX_LISTED }, (_v, i) => carrier({ name: `b${i}`, served: `refs/heads/b${i}` }));
    expect((await ask(GATED, whereLine({ carriers }))).out.ok).toBe(true);
  });

  it('relays every ccd failure word verbatim', async () => {
    for (const word of ['bad-project', 'bad-section', 'bad-path', 'unknown-project', 'git-failed', 'git-timeout']) {
      expect(DOCS_CCD_FAILURES).toContain(word);
      const { out } = await ask(GATED, line({ v: 1, verb: 'docs-where', ok: false, elapsedMs: 1, failure: word, detail: '' }));
      expect(out, word).toMatchObject({ ok: false, failure: word });
    }
  });
});

describe('docsAnswerShape for docs-where (B1 L0 shape case)', () => {
  it('passes the lawful answer', () => {
    expect(docsAnswerShape('docs-where', okAnswer())).toEqual({ ok: true });
  });
  it('refuses a non-object, and a name outside the bare grammar', () => {
    expect(docsAnswerShape('docs-where', [])).toMatchObject(MALFORMED);
    expect(docsAnswerShape('docs-where', okAnswer({ carriers: [carrier({ name: '-x' })] }))).toMatchObject(MALFORMED);
  });
  it('refuses a served that is not one of the name\'s own refs', () => {
    expect(docsAnswerShape('docs-where', okAnswer({ carriers: [carrier({ name: 'branch-a', served: 'refs/heads/branch-b' })] })))
      .toMatchObject(MALFORMED);
    expect(docsAnswerShape('docs-where', okAnswer({
      carriers: [carrier({ name: 'branch-a', served: 'refs/remotes/origin/branch-a' })],
    }))).toEqual({ ok: true });
  });
  it('F2: counts.unmeasured and shallow are additive: absent passes, a whole count and a boolean pass, anything else is refused', () => {
    const counts = (more: Record<string, unknown>) => ({ refs: 3, checked: 3, unaddressable: 0, sides: 0, touched: 1, ...more });
    expect(docsAnswerShape('docs-where', okAnswer({ counts: counts({ unmeasured: 2 }), shallow: true, bounded: true })))
      .toEqual({ ok: true });
    expect(docsAnswerShape('docs-where', okAnswer({ counts: counts({ unmeasured: 0 }), shallow: false }))).toEqual({ ok: true });
    for (const bad of [-1, 1.5, '1', null, true]) {
      expect(docsAnswerShape('docs-where', okAnswer({ counts: counts({ unmeasured: bad }) })), String(bad)).toMatchObject(MALFORMED);
      // With `bounded` true the F5 rule (an unmeasured count on an answer that is not bounded) cannot refuse it, so the
      // whole-count check alone must (W88-M28).
      expect(docsAnswerShape('docs-where', okAnswer({ counts: counts({ unmeasured: bad }), bounded: true })), `${String(bad)}, bounded`)
        .toMatchObject(MALFORMED);
    }
    for (const bad of [0, 1, 'true', null]) {
      expect(docsAnswerShape('docs-where', okAnswer({ shallow: bad })), String(bad)).toMatchObject(MALFORMED);
    }
  });
  it('accepts an origin/<rest> name served from refs/remotes/origin/<rest> (resolve_bare\'s origin/ arm), and only that', () => {
    const ok = (name: string, served: string) =>
      docsAnswerShape('docs-where', okAnswer({ carriers: [carrier({ name, served })] }));
    expect(ok('origin/branch-a', 'refs/remotes/origin/branch-a')).toEqual({ ok: true });
    // The two arms every name has still hold for such a name.
    expect(ok('origin/branch-a', 'refs/heads/origin/branch-a')).toEqual({ ok: true });
    expect(ok('origin/branch-a', 'refs/remotes/origin/origin/branch-a')).toEqual({ ok: true });
    // A served ref that matches neither arm is refused: another rest, the local side of the rest, a name without the prefix.
    expect(ok('origin/branch-a', 'refs/remotes/origin/branch-b')).toMatchObject(MALFORMED);
    expect(ok('origin/branch-a', 'refs/heads/branch-a')).toMatchObject(MALFORMED);
    expect(ok('branch-a', 'refs/remotes/origin/branch-b')).toMatchObject(MALFORMED);
    expect(ok('xorigin/branch-a', 'refs/remotes/origin/branch-a')).toMatchObject(MALFORMED);
    // Fix round 2 F4: a prefix of exactly seven characters that is not `origin/` never takes the arm, so a guard that
    // tests no prefix, or `origin` without its slash, is told apart from the real one.
    expect(ok('originxbranch-a', 'refs/remotes/origin/branch-a')).toMatchObject(MALFORMED);
    expect(ok('abcdefgbranch-a', 'refs/remotes/origin/branch-a')).toMatchObject(MALFORMED);
  });
  it('F3: an origin/<rest> name past the bare grammar\'s length is refused by the name check alone (M5)', () => {
    const rest = 'b'.repeat(195);   // the served ref's branch part (195) is inside the grammar; the name (202) is not
    expect(rest.length + 'origin/'.length).toBeGreaterThan(DOCS_REF_MAX_CHARS);
    expect(docsAnswerShape('docs-where', okAnswer({ carriers: [carrier({ name: `origin/${rest}`, served: `refs/remotes/origin/${rest}` })] })))
      .toMatchObject(MALFORMED);
    // CONTROL: the same arm with a rest the name check admits is believed.
    const short = 'b'.repeat(190);
    expect(docsAnswerShape('docs-where', okAnswer({ carriers: [carrier({ name: `origin/${short}`, served: `refs/remotes/origin/${short}` })] })))
      .toEqual({ ok: true });
  });
  it('F5: an answer that counts an unmeasured check is bounded; one that says otherwise is refused', () => {
    const counts = (unmeasured: number) => ({ refs: 3, checked: 3, unaddressable: 0, sides: 1, touched: 1, unmeasured });
    expect(docsAnswerShape('docs-where', okAnswer({ counts: counts(1), bounded: false }))).toMatchObject(MALFORMED);
    expect(docsAnswerShape('docs-where', okAnswer({ counts: counts(3), bounded: false }))).toMatchObject(MALFORMED);
    expect(docsAnswerShape('docs-where', okAnswer({ counts: counts(1), bounded: true }))).toEqual({ ok: true });
    expect(docsAnswerShape('docs-where', okAnswer({ counts: counts(0), bounded: false }))).toEqual({ ok: true });
  });
});

describe('CCD_ARGV.docsWhere cannot emit a seventh token or a value outside the grammar (coordinator pin)', () => {
  it('builds exactly verb plus six tokens', () => {
    const a = CCD_ARGV.docsWhere('project-a', 'specs', 'a.md');
    expect([...a]).toEqual(['docs-where', '--project', 'project-a', '--section', 'specs', '--path', 'a.md']);
    expect(a).toHaveLength(7);
  });

  it('keeps a path with slashes and a dash that is not first as one token', () => {
    expect(CCD_ARGV.docsWhere('project-a', 'specs', 'dir/-x y.md')).toHaveLength(7);
  });

  it.each([
    ['a path beginning with a dash', ['project-a', 'specs', '-x.md']],
    ['a path of --ref', ['project-a', 'specs', '--ref']],
    ['an empty path', ['project-a', 'specs', '']],
    ['an empty project', ['', 'specs', 'a.md']],
    ['an empty section', ['project-a', '', 'a.md']],
    ['a newline in the path', ['project-a', 'specs', 'a\nb.md']],
    ['a project beginning with a dash', ['-project-a', 'specs', 'a.md']],
    ['a section beginning with a dash', ['project-a', '--section', 'a.md']],
    ['a section outside the set', ['project-a', 'notes', 'a.md']],
    ['a path with a nul', ['project-a', 'specs', 'a\u0000b']],
  ])('refuses %s', (_what, [p, s, x]) => {
    expect(() => CCD_ARGV.docsWhere(p!, s as never, x!)).toThrow(/docs-where/);
  });
});
