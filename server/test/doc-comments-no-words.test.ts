// No words leak (spec 2026-11-30-docs-section-comments-design.md §9's visibility, §11 T7; plan SC2.4 and Global Constraints): the
// words of a comment, its label and its path never reach a log line, a refusal body, a notice or a push. Two halves:
//   * THE SCAN, over the comment files' source: every log, refusal, mail and push call names no `text`, `label` or `path`. A
//     planted call that does goes red (the CONTROL rows).
//   * THE RUN, not argued: over the real `buildServer`, a comment whose text, heading and path carry a marker is accepted, and a
//     second one with the same marker is refused; the marker is then found in `doc_comments` alone, across every table of
//     coord.db, every file of the fixture HOME other than the database itself, every console line and every HTTP answer.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocPin } from '../../shared/docs.js';
import { commentsServer, exitOk, signIn } from './docCommentsServerRig.js';
import { PWA_HEADERS, showLine } from './docsRouteHelpers.js';
import { ccrcRoot } from './single-definition/helpers.js';

// ── the scan ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const FILES = [
  'server/src/coord/docCommentsRoutes.ts', 'server/src/coord/docCommentsStore.ts', 'server/src/coord/docCommentsEraseLane.ts',
  'server/src/coord/docCommentsPolicy.ts', 'server/src/coord/docCommentsPorts.ts', 'shared/docComments.ts',
];
/** The calls whose arguments leave the server as a log line, a refusal, a mail or a push. */
const SINKS = /\b(console\.(?:warn|log|error|info)|refuseRoute|log|warn|insertSystemMailTx|notify|pushOne|docCommentNoticeBody|docCommentSubject)\s*\(/g;
const WORDS = /(?<![\w'-])(text|label|path)\b/;
// Only skip keys at the start of an object member, not the value before a ternary colon.
const WORD_KEYS = /([,{]\s*)(?:text|label|path)\s*:/g;

/** Each sink call in `src` with its argument text (balanced parentheses), and whether the arguments name a word. */
export function leakingCalls(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(SINKS)) {
    let depth = 1;
    let i = m.index! + m[0].length;
    const start = i;
    for (; i < src.length && depth > 0; i++) {
      if (src[i] === '(') depth++;
      else if (src[i] === ')') depth--;
    }
    const args = src.slice(start, i - 1).replace(/'[^'\n]*'|`[^`$]*`/g, "''");
    if (WORDS.test(args.replace(WORD_KEYS, '$1:'))) out.push(`${m[1]}(${args.trim().slice(0, 80)})`);
  }
  return out;
}

/** The body of `docCommentNoticeBody`, the one notice text. */
const noticeBodySource = (src: string): string => {
  const at = src.indexOf('export function docCommentNoticeBody(');
  return src.slice(at, src.indexOf('\n}\n', at));
};

describe('the scan: no log, refusal, mail or push call of the comment files names text, label or path', () => {
  it('CONTROL: a planted call naming the text, the label or the path is caught, and the same call naming an id is not', () => {
    expect(leakingCalls("console.warn(`ccrc-server: doc comments: ${ask.text}`);")).toHaveLength(1);
    expect(leakingCalls('refuseRoute(reply, \'section-not-found\', { label: heading.label });')).toHaveLength(1);
    expect(leakingCalls('deps.log(`erased ${row.path}`);')).toHaveLength(1);
    expect(leakingCalls('insertSystemMailTx(mail, null, { subject: s, body: a.text });')).toHaveLength(1);
    expect(leakingCalls("console.warn(`ccrc-server: doc comments: comment ${id}`);")).toEqual([]);
    expect(leakingCalls("refuseRoute(reply, 'version-unreadable');")).toEqual([]);
  });

  it('CONTROL: a word before a ternary colon is caught, but a word used only as an object key is not', () => {
    expect(leakingCalls("console.warn(`ccrc-server: ${ok ? ask.text : ''}`);")).toHaveLength(1);
    expect(leakingCalls("deps.log(`${ok ? label : ''}`);")).toHaveLength(1);
    expect(leakingCalls('refuseRoute(reply, word, { label: id, path: kind });')).toEqual([]);
  });

  // SC2's last review (F6): four shapes the scan missed, each planted, and beside each the same shape naming an id, which passes.
  it('CONTROL: single quotes around an interpolation inside a template are caught', () => {
    expect(leakingCalls("console.warn(`ccrc-server: refused '${ask.label}'`);")).toHaveLength(1);
    expect(leakingCalls('deps.log(`erased "${row.path}" now`);')).toHaveLength(1);
    expect(leakingCalls("console.warn(`ccrc-server: refused '${id}'`);")).toEqual([]);
  });

  it('CONTROL: a whole object serialised into a sink is caught', () => {
    expect(leakingCalls("console.warn('ccrc-server: doc comments: ' + JSON.stringify(ask));")).toHaveLength(1);
    expect(leakingCalls('deps.log(`row ${JSON.stringify(row)}`);')).toHaveLength(1);
    expect(leakingCalls("console.warn('ccrc-server: doc comments: ' + ask);")).toHaveLength(1);
    expect(leakingCalls("console.warn('ccrc-server: doc comments: ' + String(id));")).toEqual([]);
  });

  it('CONTROL: bracket access to a word is caught', () => {
    expect(leakingCalls("console.warn(`ccrc-server: ${ask['text']}`);")).toHaveLength(1);
    expect(leakingCalls('refuseRoute(reply, word, { detail: row["label"] });')).toHaveLength(1);
    expect(leakingCalls("console.warn(`ccrc-server: ${ask['requestId']}`);")).toEqual([]);
  });

  it('CONTROL: a word renamed by a destructure or an alias is caught where the new name reaches a sink', () => {
    expect(leakingCalls('const { text: t } = ask;\nconsole.warn(`ccrc-server: ${t}`);')).toHaveLength(1);
    expect(leakingCalls('const { id, label: heading } = row;\ndeps.log(`${id} ${heading}`);')).toHaveLength(1);
    expect(leakingCalls('const p = ask.pin.path;\nrefuseRoute(reply, word, { detail: p });')).toHaveLength(1);
    expect(leakingCalls('const { id: n } = ask;\nconsole.warn(`ccrc-server: ${n}`);')).toEqual([]);
  });

  it('CONTROL: a planted word in the notice body is caught', () => {
    const planted = 'export function docCommentNoticeBody(id: number, programme: string, text: string): string {\n  return `${id} ${text}`;\n}\n';
    expect(WORDS.test(noticeBodySource(planted))).toBe(true);
  });

  for (const f of FILES) {
    it(`${f}: every sink call is free of the words`, () => {
      expect(leakingCalls(readFileSync(path.join(ccrcRoot, f), 'utf8'))).toEqual([]);
    });
  }

  it('the notice body names the id and the programme only', () => {
    const src = noticeBodySource(readFileSync(path.join(ccrcRoot, 'shared/docComments.ts'), 'utf8'));
    expect(src).toContain('docCommentNoticeBody(id: number, programme: string)');
    expect(WORDS.test(src.replace(/^.*\n/, ''))).toBe(false);
  });
});

// ── the run ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const MARKER = 'QX7MARKERZQ';
const PATH = `2026-11-30-${MARKER.toLowerCase()}-design.md`;
const DOC = `intro\n\n## Heading ${MARKER}\n\ntext\n`;
// A branch view, so the owner is the run tie (an open dispatched run on `ws/x`) and no fixture row holds the path.
const pin: DocPin = { kind: 'committed', commit: 'c'.repeat(40), servedRef: 'refs/heads/ws/x', section: 'specs', path: PATH };

afterEach(() => { vi.restoreAllMocks(); });

/** Every file under `dir`, recursively. */
const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = path.join(dir, n);
  return statSync(p).isDirectory() ? filesUnder(p) : [p];
});

describe('the run: a marker planted as a comment, a heading and a path is found in doc_comments alone', () => {
  it('accepted once, refused once, and nowhere else: not in another table, a file, a console line or an answer', async () => {
    const lines: string[] = [];
    for (const k of ['warn', 'log', 'error', 'info'] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
    const bytes = new TextEncoder().encode(DOC);
    const rig = await commentsServer((args) => (args[0] === 'docs-show' ? exitOk(showLine(pin, bytes)) : undefined));
    try {
      rig.coord.db.exec(`INSERT INTO programs (slug, title, createdAt, state, homeProject, coordinator, coordinatorUuid)
        VALUES ('programme-a', 'programme-a', 1, 'active', 'project-a', 'lane-a-one', 'u-1');
        INSERT INTO runs (program, wave, project, branch, state, openedAt) VALUES ('programme-a', 1, 'project-a', 'ws/x', 'working', 1);`);
      const reg = path.join(rig.home, '.cc-sessions');
      mkdirSync(reg, { recursive: true });
      writeFileSync(path.join(reg, 'lane-a-one.uuid'), 'u-1\n');
      writeFileSync(path.join(reg, 'lane-a-one.wrapper'), 'lane-a\n');
      writeFileSync(path.join(reg, 'lane-a-one.workdir'), '/work/lane-a-one\n');
      const cookie = await signIn(rig.app);
      const headers = { ...PWA_HEADERS, cookie, origin: rig.origin, 'content-type': 'application/json' };
      const ask = (requestId: string, coordinator: string) => JSON.stringify({ requestId, project: 'project-a', pin,
        section: { line: 3, lineEnd: 3, level: 2 }, expect: { programme: 'programme-a', coordinator }, text: `Please look at ${MARKER}.` });
      const answers: string[] = [];
      const accepted = await rig.app.inject({ method: 'POST', url: '/api/doc-comments', headers, payload: ask('req-marker-000000001', 'lane-a-one') });
      expect(accepted.statusCode, accepted.body).toBe(200);
      answers.push(accepted.body);
      const refused = await rig.app.inject({ method: 'POST', url: '/api/doc-comments', headers, payload: ask('req-marker-000000002', 'lane-a-two') });
      expect(refused.json()).toEqual({ ok: false, error: 'owner-changed' });
      answers.push(refused.body);
      const conflict = await rig.app.inject({ method: 'POST', url: '/api/doc-comments', headers,
        payload: ask('req-marker-000000001', 'lane-a-one').replace(`${MARKER}.`, `${MARKER}!`) });
      expect(conflict.json()).toEqual({ ok: false, error: 'key-conflict' });
      answers.push(conflict.body);

      // Every table, every row, every column of coord.db.
      const tables = (rig.coord.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
      const holders: string[] = [];
      for (const t of tables) {
        const rows = rig.coord.db.prepare(`SELECT * FROM "${t}"`).all();
        for (const r of rows) for (const [col, v] of Object.entries(r as Record<string, unknown>)) {
          if (typeof v === 'string' && v.toUpperCase().includes(MARKER)) holders.push(`${t}.${col}`);
        }
      }
      expect([...new Set(holders)].sort(), 'the marker reached a table other than doc_comments')
        .toEqual(['doc_comments.label', 'doc_comments.path', 'doc_comments.text']);
      expect(rig.coord.db.prepare('SELECT COUNT(*) AS n FROM doc_comments').get()).toEqual({ n: 1 });

      // Every other file of the fixture HOME (the notify log, the feed's files, the registry), and every console line and answer.
      const dbFiles = new Set(['coord.db', 'coord.db-wal', 'coord.db-shm']);
      const leaking = filesUnder(rig.home).filter((f) => !dbFiles.has(path.basename(f)) && existsSync(f)
        && readFileSync(f).toString('latin1').toUpperCase().includes(MARKER));
      expect(leaking, 'the marker reached a file of the fixture HOME').toEqual([]);
      expect(lines.filter((l) => l.toUpperCase().includes(MARKER)), 'the marker reached a console line').toEqual([]);
      expect(answers.filter((a) => a.toUpperCase().includes(MARKER)), 'the marker reached an answer').toEqual([]);
    } finally {
      await rig.app.close();
    }
  });
});
