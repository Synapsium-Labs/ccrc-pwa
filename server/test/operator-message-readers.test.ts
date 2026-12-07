// Overlord W1, inbox piece, Task 3 (plan `docs/superpowers/plans/2026-11-14-overlord-w1/w1-inbox.md`, question 20, Review Focus 1; spec
// §3.8, H7, H10): the words of the operator's messages are read in ONE place. Outside `server/src/operatorModel/`:
//   1. a reader that returns text (`messageById`, `unsettledMessages`, `settledRows`, `unnudged`) is called only inside a route
//      handler whose registration names an `OVERLORD_DOORS` row of group `overlord` with `others: 'refuse'` (a door only the
//      designated session holding the live key passes), or whose `METHOD path` is in the hand-kept `OPERATOR_MESSAGE_DOORS`
//      (the operator's own doors, behind the account gate: the chat's thread since W1 chat; the label cards' read since W2);
//   2. BOTH WAYS: every handler found that reads text is listed in `TEXT_READING_DOORS` (`['messages']` in W1), and every listed
//      door reads;
//   3. no string or template literal names the private store's tables (`operator_messages`, `read_ledger`), so no SQL on them
//      is written outside the store;
//   4. the opener (`openOperatorModelDb(`) is called nowhere outside `server/src/operatorModel/`, and the store's opener
//      (`openOperatorModelStore(`) only in `server/src/index.ts`. (The plan said `openOperatorModelDb(` only in `index.ts`: on
//      this tree `index.ts` opens the store through `openOperatorModelStore`, which calls the opener inside `operatorModel/`.)
//   5. ONE LANE READER (Overlord W2 state reads, the coordinator's ruling in call 2073). A lane is not a handler, so the rules above
//      would not let a lane read a message's words; one is allowed, bounded. Inside `server/src/operatorModel/` the by-id read
//      (`messageById`) is called only by the files in the hand-kept `LANE_READERS`, exactly one: the decision model's state reads
//      for a message and a mail (`decisionStateReads.ts`), which the anchor-set lane never asks for a private-state row on a hosted
//      host. BOTH WAYS: every store-directory file found calling it is listed, and every listed file calls it. A listed lane reader
//      also names no `console` anywhere in its code, so the words it reads cannot be printed (review 4252 F1). Rules 1 to 4 are
//      unchanged for every other file, and the store's other files may still call its other readers (the boot pass does).
//
// WHAT THIS SCAN CANNOT SEE: a reader reached through an alias (`const f = store.messageById; f(1)`), a `.call` or `.apply` form,
// a caller of a lane reader's answer (its `fieldsOf`) rather than of the by-id read itself, a destructured method, a
// computed member name, a call through `any`, a table name built from pieces (`'operator_' + 'messages'`), a registration made
// through a helper, a loop or another registrar (`app.route({…})`), and a text reader called from a function that a handler
// calls (the call is judged where it is written, so a helper outside a handler is a violation, never followed). A handler that
// passes the registration test and then hands the store to code elsewhere is not followed either. It reads literal
// `app.get|post|put|delete('<path>', …)` calls with the repo's one parser wrapper (`scan/parse.ts`).
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ts } from './scan/parse.js';
import { OVERLORD_DOORS } from '../src/coord/overlordDoors.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(REPO, 'server', 'src');
const STORE_DIR = 'server/src/operatorModel/';
// The chat's PR B adds the Overlord's replies: `repliesPage` and `repliesSince` return a reply's words (the Overlord's words about the
// operator's affairs, under the same rule), and `overlord_replies` is a private table.
const TEXT_READERS = new Set(['messageById', 'unsettledMessages', 'settledRows', 'unnudged', 'messagesPage', 'repliesPage', 'repliesSince', 'quotedMessage']);
// W2r PR 3 adds the research lane's four tables (migration 5): a question's masked parts, its pages and records, and the egress
// count are the operator's affairs too, written and read only in the store's directory.
const PRIVATE_TABLES = /\b(?:operator_messages|read_ledger|overlord_replies|research_questions|research_pages|research_records|egress_refusals)\b/;
const VERBS = new Set(['get', 'post', 'put', 'delete']);

/** The hand-kept operator doors (`METHOD path`, each with the file that registers it and its reason) that may read text: the
 *  operator's own, behind the account gate: the chat's thread (W1 chat), which reads `messagesPage`, and the label cards' read (W2
 *  label queue), which reads `messageById` for a card's cited message. The chat's door is an operator door, not a refusing Overlord door, so it is here and not in `TEXT_READING_DOORS`. */
const OPERATOR_MESSAGE_DOORS: Readonly<Record<string, { readonly file: string; readonly why: string }>> = {
  'GET /api/overlord/chat': { file: 'server/src/coord/overlordRoutes.ts', why: 'the chat\'s thread (Overlord W1 chat): the operator\'s own words, read back to the operator behind the account gate' },
  'GET /api/labels': { file: 'server/src/coord/labelCardRoutes.ts', why: 'the label cards (Overlord W2 label queue): a card\'s cited message, the operator\'s own words, shown to the operator behind the account gate (LQ10)' },
  'GET /api/mail/:id': { file: 'server/src/coord/routes.ts', why: 'the mail fetch (Overlord W2 request ids B, RI12): the Overlord\'s quote, read at fetch for its recipient\'s pane or a signed-in console only, never text off the record' },
  'GET /api/mail/inbox': { file: 'server/src/coord/routes.ts', why: 'the inbox read (Overlord W2 request ids B, RI13): the same quote, for the attributed recipient of the Overlord\'s mail only, never text off the record' },
};
/** The doors (OVERLORD_DOORS keys) that read a message's text, and no others (both ways). */
const TEXT_READING_DOORS = ['messages'];
/** Existing callers outside the store that the rule would red, each with its file and reason. None on this tree (measured: every
 *  call of the four readers outside `operatorModel/` is the `messages` handler's). */
const TEXT_READER_ALLOWLIST: Readonly<Record<string, string>> = {};
/** The store's by-id read (rule 5). */
const BY_ID_READER = 'messageById';
/** The hand-kept lane readers (rule 5): the files inside the store's directory that call the by-id read, each with its reason. */
const LANE_READERS: Readonly<Record<string, { readonly why: string }>> = {
  'server/src/operatorModel/decisionStateReads.ts': { why: 'the decision model\'s state reads for a message and a mail (Overlord W2): the anchor-set lane rebuilds a labelled case, never a private-state row\'s on a hosted host, never an off-the-record message; the text lives only in the answer and the ask (calls 2073 and 2098)' },
};

const rel = (abs: string): string => path.relative(REPO, abs).split(path.sep).join('/');
function srcFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith('.ts'))
    .map((e) => path.join(e.parentPath, e.name));
}
const parse = (text: string, file: string): ts.SourceFile => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
function walk(node: ts.Node, visit: (n: ts.Node) => void): void { visit(node); ts.forEachChild(node, (c) => walk(c, visit)); }

/** The `METHOD path` of the `app.<verb>('<path>', …)` registration whose HANDLER (its last argument) holds `node`, or null. */
function registrationOf(node: ts.Node): string | null {
  for (let p: ts.Node | undefined = node.parent; p !== undefined; p = p.parent) {
    if (!ts.isCallExpression(p) || !ts.isPropertyAccessExpression(p.expression)) continue;
    const callee = p.expression;
    if (!ts.isIdentifier(callee.expression) || callee.expression.text !== 'app' || !VERBS.has(callee.name.text)) continue;
    const first = p.arguments[0];
    const handler = p.arguments[p.arguments.length - 1];
    if (first === undefined || !ts.isStringLiteralLike(first) || handler === undefined || p.arguments.length < 2) continue;
    if (node.pos >= handler.pos && node.end <= handler.end) return `${callee.name.text.toUpperCase()} ${first.text}`;
  }
  return null;
}

/** The OVERLORD_DOORS key a registration in `file` names, when its row is an Overlord door that refuses every other caller. */
function refusingDoorOf(file: string, reg: string): string | null {
  for (const [key, row] of Object.entries(OVERLORD_DOORS)) {
    if (row.group === 'overlord' && row.others === 'refuse' && row.file === file && `${row.method} ${row.path}` === reg) return key;
  }
  return null;
}

interface Scan { readonly violations: string[]; readonly textDoors: Set<string>; readonly laneReaders: Set<string> }

/** One file's findings. `file` is repo-relative. */
export function scanFile(text: string, file: string): Scan {
  const out: Scan = { violations: [], textDoors: new Set(), laneReaders: new Set() };
  const inStore = file.startsWith(STORE_DIR);
  const laneReader = Object.prototype.hasOwnProperty.call(LANE_READERS, file);
  walk(parse(text, file), (n) => {
    if (laneReader && ts.isIdentifier(n) && n.text === 'console') out.violations.push(`${file}: a lane reader names the console`);
    if (ts.isCallExpression(n)) {
      const e = n.expression;
      const name = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : null;
      if (inStore && name === BY_ID_READER) {
        if (Object.prototype.hasOwnProperty.call(LANE_READERS, file)) out.laneReaders.add(file);
        else out.violations.push(`${file}: ${BY_ID_READER}( is called inside ${STORE_DIR} by a file that is no listed lane reader`);
      } else if (name === null || inStore) { /* the store's own files are the readers' home */ } else if (TEXT_READERS.has(name)) {
        const reg = registrationOf(n);
        const key = reg === null ? null : refusingDoorOf(file, reg);
        if (key !== null) out.textDoors.add(key);
        else if (reg !== null && Object.prototype.hasOwnProperty.call(OPERATOR_MESSAGE_DOORS, reg) && OPERATOR_MESSAGE_DOORS[reg]!.file === file) { /* an operator door */ }
        else if (!Object.prototype.hasOwnProperty.call(TEXT_READER_ALLOWLIST, `${file}#${name}`)) {
          out.violations.push(`${file}: ${name}( is called ${reg === null ? 'outside a route handler' : `in ${reg}, which is no Overlord door that refuses every other caller`}`);
        }
      } else if (name === 'openOperatorModelDb') out.violations.push(`${file}: openOperatorModelDb( is called outside ${STORE_DIR}`);
      else if (name === 'openOperatorModelStore' && file !== 'server/src/index.ts') out.violations.push(`${file}: openOperatorModelStore( is called outside server/src/index.ts`);
    }
    if (!inStore && (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) && PRIVATE_TABLES.test(n.text)) {
      out.violations.push(`${file}: a string names the private store's tables`);
    }
  });
  return out;
}

const FILES = srcFiles(SRC).map((f) => ({ file: rel(f), text: readFileSync(f, 'utf8') }));
const SCANS = FILES.map((f) => ({ ...f, scan: scanFile(f.text, f.file) }));
const INBOX = 'server/src/coord/overlordInboxRoutes.ts';
const textOf = (file: string): string => FILES.find((f) => f.file === file)!.text;

describe('the operator\'s words are read in one place', () => {
  it('scans the whole of server/src (a zero would make every other case vacuous)', () => {
    expect(FILES.length).toBeGreaterThan(300);
    expect(FILES.some((f) => f.file.startsWith(STORE_DIR))).toBe(true);
  });

  it('no file outside the store calls a text reader anywhere but a refusing Overlord door\'s handler, or touches the private tables or the opener', () => {
    expect(SCANS.flatMap((s) => s.scan.violations)).toEqual([]);
  });

  it('BOTH WAYS: the doors found reading text are exactly TEXT_READING_DOORS', () => {
    const found = new Set(SCANS.flatMap((s) => [...s.scan.textDoors]));
    expect([...found].sort()).toEqual([...TEXT_READING_DOORS].sort());
    for (const key of TEXT_READING_DOORS) {
      const row = OVERLORD_DOORS[key];
      expect(row?.group, key).toBe('overlord');
      expect(row && row.group === 'overlord' ? row.others : null, key).toBe('refuse');
      expect(SCANS.find((s) => s.scan.textDoors.has(key))?.file, key).toBe(INBOX);
    }
  });

  it('the operator door list names the chat\'s thread (W1 chat), the label cards\' read (W2 label queue) and the two mail reads (W2 request ids B), the allowlist is empty, and each names a registered door', () => {
    for (const [reg, e] of Object.entries(OPERATOR_MESSAGE_DOORS)) {
      expect(textOf(e.file), reg).toContain(`'${reg.split(' ')[1]!}'`);
      expect(e.why.length, reg).toBeGreaterThan(10);
    }
    expect(Object.keys(OPERATOR_MESSAGE_DOORS)).toEqual(['GET /api/overlord/chat', 'GET /api/labels', 'GET /api/mail/:id', 'GET /api/mail/inbox']);
    expect(Object.keys(TEXT_READER_ALLOWLIST)).toEqual([]);
  });

  it('BOTH WAYS: the store-directory files found calling the by-id read are exactly LANE_READERS, one file, each with its reason (rule 5)', () => {
    const found = new Set(SCANS.flatMap((s) => [...s.scan.laneReaders]));
    expect([...found].sort()).toEqual(Object.keys(LANE_READERS).sort());
    expect(Object.keys(LANE_READERS)).toEqual(['server/src/operatorModel/decisionStateReads.ts']);
    for (const [file, e] of Object.entries(LANE_READERS)) {
      expect(file.startsWith(STORE_DIR), file).toBe(true);
      expect(e.why.length, file).toBeGreaterThan(10);
    }
  });

  it('the store itself writes SQL on both tables (the scan reads them where they live)', () => {
    const store = FILES.filter((f) => f.file.startsWith(STORE_DIR)).map((f) => f.text).join('\n');
    expect(store).toContain('operator_messages');
    expect(store).toContain('read_ledger');
    expect(textOf('server/src/index.ts')).toContain('openOperatorModelStore(');
  });
});

describe('CONTROL: each way to break the rule is found, edited in memory and re-scanned', () => {
  it('a text reader called in a lane function (outside any handler)', () => {
    const planted = `${textOf('server/src/coord/overlordInboxRoutes.ts')}\nexport function laneRead(deps: { inboxStore: { messageById(i: number): unknown } }): unknown { return deps.inboxStore.messageById(1); }\n`;
    const v = scanFile(planted, INBOX).violations;
    expect(v.join('\n')).toMatch(/messageById\( is called outside a route handler/);
  });

  it('a text reader called in the handler of a hook row (the card door), and in a handler no row names', () => {
    const card = 'server/src/continuity/routes.ts';
    const marker = "app.get('/api/sessions/:id/card', ";
    expect(textOf(card)).toContain(marker);
    const planted = textOf(card).replace(marker, "app.get('/api/sessions/:id/card', ");
    // Plant inside the card handler: the first statement after its async arrow's opening.
    const at = planted.indexOf('async (req, reply) => {', planted.indexOf(marker));
    expect(at).toBeGreaterThan(0);
    const edited = `${planted.slice(0, at)}async (req, reply) => { deps.inboxStore.unsettledMessages();${planted.slice(at + 'async (req, reply) => {'.length)}`;
    expect(scanFile(edited, card).violations.join('\n')).toMatch(/unsettledMessages\( is called in GET \/api\/sessions\/:id\/card, which is no Overlord door that refuses every other caller/);
    const extra = `${textOf(INBOX)}\napp.get('/api/overlord/other', async () => deps.inboxStore.settledRows());\n`;
    expect(scanFile(extra, INBOX).violations.join('\n')).toMatch(/settledRows\( is called in GET \/api\/overlord\/other/);
  });

  it('the messages handler\'s own call passes, and the same call moved out of it does not', () => {
    expect([...scanFile(textOf(INBOX), INBOX).textDoors]).toEqual(['messages']);
    expect(scanFile(textOf(INBOX), INBOX).violations).toEqual([]);
    const moved = textOf(INBOX).replace('deps.inboxStore.messageById(id.id)', 'deps.inboxStore.messageFactsById(id.id)');
    expect(moved).not.toBe(textOf(INBOX));
    expect([...scanFile(moved, INBOX).textDoors]).toEqual([]);
  });

  it('SQL naming the private tables in a coord file', () => {
    const planted = `${textOf('server/src/coord/overlordRead.ts')}\nconst q = 'SELECT text FROM operator_messages';\nconst t = \`SELECT count(*) FROM \${'x'} read_ledger\`;\n`;
    const v = scanFile(planted, 'server/src/coord/overlordRead.ts').violations;
    expect(v.filter((x) => /names the private store's tables/.test(x))).toHaveLength(2);
  });

  it('SQL naming a research table in a coord file (W2r PR 3)', () => {
    for (const table of ['research_questions', 'research_pages', 'research_records', 'egress_refusals']) {
      const planted = `${textOf('server/src/coord/overlordRead.ts')}\nconst q = 'DELETE FROM ${table}';\n`;
      const v = scanFile(planted, 'server/src/coord/overlordRead.ts').violations;
      expect(v.filter((x) => /names the private store's tables/.test(x)), table).toHaveLength(1);
    }
  });

  it('rule 5: a second lane reader in the store\'s directory reds; the listed one passes, and is lost when its call goes', () => {
    const LANE = 'server/src/operatorModel/decisionStateReads.ts';
    expect([...scanFile(textOf(LANE), LANE).laneReaders]).toEqual([LANE]);
    expect(scanFile(textOf(LANE), LANE).violations).toEqual([]);
    const second = 'server/src/operatorModel/secondLane.ts';
    const planted = 'export function laneRead(m: { messageById(i: number): unknown }): unknown { return m.messageById(1); }\n';
    expect(scanFile(planted, second).violations.join('\n')).toMatch(/secondLane\.ts: messageById\( is called inside server\/src\/operatorModel\/ by a file that is no listed lane reader/);
    const gone = textOf(LANE).replace(/messages\.messageById\(id\)/g, 'messages.messageFactsById(id)');
    expect(gone).not.toBe(textOf(LANE));
    expect([...scanFile(gone, LANE).laneReaders]).toEqual([]);
  });

  it('rule 5: a lane reader that names the console reds, by a call, a destructuring or a bare reference; a comment naming it does not', () => {
    const LANE = 'server/src/operatorModel/decisionStateReads.ts';
    const found = (extra: string): string[] => scanFile(`${textOf(LANE)}\n${extra}\n`, LANE).violations.filter((v) => /names the console/.test(v));
    expect(found('')).toEqual([]);
    expect(found("export function leak(t: string): void { console.debug(t); }")).toEqual([`${LANE}: a lane reader names the console`]);
    expect(found('const { log } = console;')).toHaveLength(1);
    expect(found('const c = globalThis.console;')).toHaveLength(1);
    expect(found('// console.log is never called here')).toEqual([]);
    // The rule is the lane reader's: another file of the store's directory may print (the boot pass's lines go to its caller).
    expect(scanFile("console.warn('x');\n", 'server/src/operatorModel/other.ts').violations).toEqual([]);
  });

  it('rule 5 binds the by-id read alone: the boot pass\'s other readers in the store\'s directory still pass', () => {
    const BOOT = 'server/src/operatorModel/bootPass.ts';
    expect(textOf(BOOT)).toContain('store.settledRows()');
    expect(scanFile(textOf(BOOT), BOOT).violations).toEqual([]);
  });

  it('a second opener call, and the store opener outside the composition root', () => {
    const planted = `${textOf('server/src/coord/overlordRead.ts')}\nconst db = openOperatorModelDb('x');\nconst s = openOperatorModelStore('x', 'y', 0);\n`;
    const v = scanFile(planted, 'server/src/coord/overlordRead.ts').violations.join('\n');
    expect(v).toMatch(/openOperatorModelDb\( is called outside server\/src\/operatorModel\//);
    expect(v).toMatch(/openOperatorModelStore\( is called outside server\/src\/index\.ts/);
    expect(scanFile(`const s = openOperatorModelStore('x', 'y', 0);`, 'server/src/index.ts').violations).toEqual([]);
  });
});
