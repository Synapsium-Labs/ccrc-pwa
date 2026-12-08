// No words leak (spec 2026-11-30-docs-section-comments-design.md §9's visibility, §11 T7; plan SC2.4 and Global Constraints): the
// words of a comment, its label and its path never reach a log line, a refusal body, a notice or a push. Two halves:
//   * THE SCAN, over the comment files' source: every log, refusal, mail and push call names no `text`, `label` or `path`, no
//     name the file binds to one, no serialised object and no whole request or row. A planted call that does goes red (the
//     CONTROL rows; SC2's last review added four shapes: a quote inside a template, a serialised object, bracket access and a
//     renamed destructure; SC3's review 4591 F5 added the coordinator door file's own carrier names and an alias through a
//     cast). LIMIT: a word reached through a member of a request or row (`req.body`, `f.id`) is not the scan's: members stay
//     out of the carriers, and the run is the guard for that shape.
//   * THE RUN, not argued: over the real `buildServer`, a comment whose text, heading and path carry a marker is accepted, and a
//     second one with the same marker is refused; the marker is then found in `doc_comments` alone, across every table of
//     coord.db, every file of the fixture HOME other than the database itself, every console line and every HTTP answer. The
//     SC3 run (review 4591 F4) adds a notify log and a push double to the composition, so the answer's notice is recorded in
//     the console's ring, archived in `feed_events` and pushed, and the run finds it once in each and the marker in none: a
//     notice made to carry the request's words turns this file red, not only the answer-notice test.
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
  // SC3: the coordinator's doors, whose notice is the answer's one push.
  'server/src/coord/docCommentsCoordRoutes.ts',
];
/** The calls whose arguments leave the server as a log line, a refusal, a mail, a notice or a push. */
const SINKS = /\b(console\.(?:warn|log|error|info)|refuseRoute|log|warn|insertSystemMailTx|notify|notice|pushOne|docCommentNoticeBody|docCommentSubject|docCommentAnsweredNotice)\s*\(/g;
const WORDS = /(?<![\w'-])(text|label|path)\b/;
// Only skip keys at the start of an object member, not the value before a ternary colon (a key is a name, not a value).
const WORD_KEYS = /([,{]\s*)[A-Za-z_$][\w$]*\s*:/g;
/** A whole object handed to a sink as text (SC2 review F6): its words go with it. */
const SERIALISERS = /\b(?:JSON\.stringify|inspect|format)\s*\(/;
/** The names that hold a whole request, comment, heading or row in these files, caught bare (concatenated or spread), never
 *  through a member (`ask.requestId` is a field, not the object). Review 4591 F5 added the coordinator door file's own: `raw`
 *  (a request value), `envelope` (the rendered comment), `f` and `before` (a comment's facts). */
const CARRIERS = /(?<![\w$'-])(?<!(?:^|[^.])\.)(?:ask|body|parsed|admitted|heading|row|comment|prior|answer|record|raw|envelope|f|before)(?![\w$])(?!\s*(?:\.|\?\.|\[))/;

/** The end (exclusive) of the `${…}` or `(…)` group whose opener sits just before `from`: brackets counted, strings skipped. */
function groupEnd(src: string, from: number, open: string, close: string): number {
  let depth = 1;
  let i = from;
  while (i < src.length && depth > 0) {
    const c = src[i]!;
    if (c === "'" || c === '"' || c === '`') { i = stringEnd(src, i); continue; }
    if (c === open) depth++;
    else if (c === close) depth--;
    i++;
  }
  return i;
}

/** The index just past the string literal that opens at `at` (a template's `${…}` groups skipped whole). */
function stringEnd(src: string, at: number): number {
  const q = src[at]!;
  let i = at + 1;
  while (i < src.length && src[i] !== q) {
    if (src[i] === '\\') { i += 2; continue; }
    if (q === '`' && src[i] === '$' && src[i + 1] === '{') { i = groupEnd(src, i + 2, '{', '}'); continue; }
    if (q !== '`' && src[i] === '\n') break;
    i++;
  }
  return i + 1;
}

/** A call's arguments as code: each string's literal text becomes `''`, a template's `${…}` expressions stay code (so a quote
 *  inside a template hides nothing, F6), and a quoted name in bracket access stays a name (`x['text']` reads `x[text]`). */
export function codeOf(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === "'" || c === '"') {
      const end = stringEnd(src, i);
      const lit = src.slice(i + 1, end - 1);
      out += /\[\s*$/.test(out) && /^[\w$]+$/.test(lit) ? lit : "''";
      i = end;
    } else if (c === '`') {
      out += "''";
      let j = i + 1;
      while (j < src.length && src[j] !== '`') {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '$' && src[j + 1] === '{') {
          const k = groupEnd(src, j + 2, '{', '}');
          out += ` + (${codeOf(src.slice(j + 2, k - 1))}) + ''`;
          j = k;
          continue;
        }
        j++;
      }
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** The names a file binds to a word (F6): a renamed destructure (`{ text: t }`), an alias of a member (`const p = x.path;`), and
 *  (review 4591 F5) an alias of a member through a cast (`const raw = (req.body as { text?: string })?.text;`). */
export function aliasesOf(src: string): string[] {
  const out = new Set<string>();
  for (const m of src.matchAll(/\b(?:const|let|var)\s*\{([^}]*)\}\s*=/g)) {
    for (const a of m[1]!.matchAll(/\b(?:text|label|path)\s*:\s*([A-Za-z_$][\w$]*)/g)) out.add(a[1]!);
  }
  for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)(?:\s*:[^=;\n]+)?\s*=\s*[\w$.?]*\??\.(?:text|label|path)\s*;/g)) {
    out.add(m[1]!);
  }
  for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)(?:\s*:[^=;\n]+)?\s*=\s*\(\s*[\w$.?]+\s+as\s+[^\n]*?\)\s*\??\.(?:text|label|path)\s*;/g)) {
    out.add(m[1]!);
  }
  return [...out];
}

/** Each sink call in `src` with its argument text (balanced parentheses), and whether the arguments name a word, a name the
 *  file binds to one, a serialised object or a whole carrier. */
export function leakingCalls(file: string): string[] {
  // A comment line is prose, not a call ("a comment's notice (…)" is no sink).
  const src = file.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
  const aliases = aliasesOf(src);
  const named = aliases.length === 0 ? null : new RegExp(`(?<![\\w$'-])(?<!(?:^|[^.])\\.)(?:${aliases.join('|')})(?![\\w$])`);
  const out: string[] = [];
  for (const m of src.matchAll(SINKS)) {
    const start = m.index! + m[0].length;
    const raw = src.slice(start, groupEnd(src, start, '(', ')') - 1);
    const args = codeOf(raw).replace(WORD_KEYS, '$1:');
    if (WORDS.test(args) || named?.test(args) || SERIALISERS.test(args) || CARRIERS.test(args)) {
      out.push(`${m[1]}(${raw.trim().slice(0, 80)})`);
    }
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

  // Review 4591 F5: the coordinator door file's own carrier names, and an alias through a cast, each beside a passing control.
  it('CONTROL: the coordinator door file\'s carriers are caught bare, and the same names through a member are not', () => {
    expect(leakingCalls("refuseRoute(reply, 'bad-request', { detail: raw });")).toHaveLength(1);
    expect(leakingCalls('console.warn(envelope);')).toHaveLength(1);
    expect(leakingCalls("console.warn('x', f);")).toHaveLength(1);
    expect(leakingCalls("console.warn('x ' + before);")).toHaveLength(1);
    expect(leakingCalls("console.warn('x', f.id);")).toEqual([]);
    expect(leakingCalls("refuseRoute(reply, 'bad-request', { detail: before.program });")).toEqual([]);
  });

  it('CONTROL: an alias of a word through a cast is caught where it reaches a sink, and the same cast to an id is not', () => {
    expect(leakingCalls('const raw = (req.body as { text?: string })?.text;\nrefuseRoute(reply, word, { detail: String(raw) });'))
      .toHaveLength(1);
    expect(leakingCalls('const t = (ask as Ask).label;\nconsole.warn(`x ${t}`);')).toHaveLength(1);
    expect(leakingCalls('const n = (req.body as { requestId?: string })?.requestId;\nconsole.warn(`x ${n}`);')).toEqual([]);
  });

  it('LIMIT, stated: a word reached through a member of the request (`req.body`) is not caught by the scan; the run is the guard', () => {
    // Member access stays out of the carriers: `ask.requestId` and `f.id` are fields, and catching every member would bury the
    // scan in false hits. The run below sends a marker through every door, so such a leak is a red run, not a red scan.
    expect(leakingCalls("console.warn('x ' + req.body);")).toEqual([]);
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

  // SC3 (spec §9's visibility; the brief's no-words proof for the new sinks): the marker rides the comment, its heading and the
  // coordinator's answer. The path is left plain here: the coordinator's list names documents by design (spec §7). The marker
  // must stand in `doc_comments` and in the read door's answer, and nowhere else: not in the list, the answer's receipt and its
  // replay, a refusal, the answer notice (its ring record, its `feed_events` row and its push, each searched), another table, a
  // file or a console line.
  it('read and answered by its coordinator: the marker stands in doc_comments and the read answer alone', async () => {
    const lines: string[] = [];
    for (const k of ['warn', 'log', 'error', 'info'] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
    const plainPath = '2026-11-30-plain-design.md';
    const p: DocPin = { ...pin, path: plainPath };
    // `notices`: a notify log and a push double, so the answer's notice is recorded in the ring, archived in `feed_events` and
    // pushed, and this run searches all three (review 4591 F4).
    const rig = await commentsServer((args) => (args[0] === 'docs-show' ? exitOk(showLine(p, new TextEncoder().encode(DOC))) : undefined),
      { mailToken: COORD_TOKEN, notices: true });
    try {
      rig.coord.db.exec(`INSERT INTO programs (slug, title, createdAt, state, homeProject, coordinator, coordinatorUuid)
        VALUES ('programme-a', 'programme-a', 1, 'active', 'project-a', 'lane-a-one', 'u-1');
        INSERT INTO runs (program, wave, project, branch, state, openedAt) VALUES ('programme-a', 1, 'project-a', 'ws/x', 'working', 1);`);
      const reg = path.join(rig.home, '.cc-sessions');
      mkdirSync(reg, { recursive: true });
      for (const [s, u] of [['lane-a-one', 'u-1'], ['lane-a-two', 'u-2']]) {
        writeFileSync(path.join(reg, `${s}.uuid`), `${u}\n`);
        writeFileSync(path.join(reg, `${s}.wrapper`), 'lane-a\n');
        writeFileSync(path.join(reg, `${s}.workdir`), `/work/${s}\n`);
      }
      const cookie = await signIn(rig.app);
      const headers = { ...PWA_HEADERS, cookie, origin: rig.origin, 'content-type': 'application/json' };
      const sent = await rig.app.inject({ method: 'POST', url: '/api/doc-comments', headers, payload: JSON.stringify({
        requestId: 'req-marker-000000003', project: 'project-a', pin: p, section: { line: 3, lineEnd: 3, level: 2 },
        expect: { programme: 'programme-a', coordinator: 'lane-a-one' }, text: `Please look at ${MARKER}.` }) });
      expect(sent.statusCode, sent.body).toBe(200);
      const id = (sent.json() as { id: number }).id;
      const tok = { 'x-ccrc-mail-token': COORD_TOKEN, 'content-type': 'application/json' };
      const me = { byId: 'lane-a-one', byUuid: 'u-1' };
      const other = { byId: 'lane-a-two', byUuid: 'u-2' };
      const answer = { ...me, text: `Done, see ${MARKER}.` };
      const quiet: string[] = [];
      quiet.push((await rig.app.inject({ method: 'GET', url: '/api/programmes/programme-a/doc-comments?byId=lane-a-one&byUuid=u-1', headers: tok })).body);
      const read = await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/read`, headers: tok, payload: me });
      expect(read.statusCode, read.body).toBe(200);
      expect(read.body.toUpperCase(), 'the read answer carries the comment').toContain(MARKER);
      const notYours = await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/read`, headers: tok, payload: other });
      expect(notYours.json()).toMatchObject({ ok: false, error: 'comment-not-yours' });
      quiet.push(notYours.body);
      const answered = await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/answer`, headers: tok, payload: answer });
      expect(answered.statusCode, answered.body).toBe(200);
      quiet.push(answered.body);
      quiet.push((await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/answer`, headers: tok, payload: answer })).body);
      const again = await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/answer`, headers: tok, payload: { ...me, text: `Other ${MARKER}.` } });
      expect(again.json()).toMatchObject({ ok: false, error: 'already-answered' });
      quiet.push(again.body);
      quiet.push((await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/answer`, headers: tok, payload: { ...other, text: `x ${MARKER}` } })).body);
      quiet.push((await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/renotify`, headers })).body);
      expect(quiet.filter((a) => a.toUpperCase().includes(MARKER)), 'the marker reached an answer other than the read').toEqual([]);

      const tables = (rig.coord.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
      const holders: string[] = [];
      for (const t of tables) {
        for (const r of rig.coord.db.prepare(`SELECT * FROM "${t}"`).all()) for (const [col, v] of Object.entries(r as Record<string, unknown>)) {
          if (typeof v === 'string' && v.toUpperCase().includes(MARKER)) holders.push(`${t}.${col}`);
        }
      }
      expect([...new Set(holders)].sort(), 'the marker reached a table other than doc_comments')
        .toEqual(['doc_comments.answer', 'doc_comments.label', 'doc_comments.text']);
      // The answer's notice, where it goes (review 4591 F4): the console's ring, its `feed_events` row (scanned with every table
      // above) and the push. Each holds the one notice, so the search reaches it, and none holds the marker.
      const title = `Comment ${id} answered`;
      const ring = rig.notifyLog!.catchUp(rig.notifyLog!.epoch, 0).events;
      expect(ring.filter((e) => e.title === title), 'the ring holds the answer notice once').toHaveLength(1);
      expect(JSON.stringify(ring).toUpperCase(), 'the marker reached the notify ring').not.toContain(MARKER);
      expect(rig.coord.db.prepare('SELECT COUNT(*) AS n FROM feed_events WHERE title = ?').get(title), 'the feed archives it once')
        .toEqual({ n: 1 });
      await vi.waitFor(() => expect(rig.pushed.filter((x) => x.title === title), 'the notice is pushed once').toHaveLength(1));
      expect(JSON.stringify(rig.pushed).toUpperCase(), 'the marker reached a push').not.toContain(MARKER);
      const dbFiles = new Set(['coord.db', 'coord.db-wal', 'coord.db-shm']);
      expect(filesUnder(rig.home).filter((f) => !dbFiles.has(path.basename(f)) && existsSync(f)
        && readFileSync(f).toString('latin1').toUpperCase().includes(MARKER)), 'the marker reached a file of the fixture HOME').toEqual([]);
      expect(lines.filter((l) => l.toUpperCase().includes(MARKER)), 'the marker reached a console line').toEqual([]);
    } finally {
      await rig.app.close();
    }
  });
});

const COORD_TOKEN = 'box-token-fixture-no-words-0123';
