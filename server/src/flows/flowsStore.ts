// Flows (spec 2026-11-19 §7): the operator's flows and their published versions. Ring: L3 adapter over the coord.db handle, context Coordination (C5).
// SQL only: every function is synchronous over the store's own database handle, and `CoordStore` keeps a one-line
// delegate for each. No repository and no async wrapper.
//
// ONE WRITER: these functions are the only writers of `flows`, `flow_versions` and (wave 3b) `flow_outcomes`. A published
// version is INSERTED once and never updated; `publishFlow` takes the next number inside its own transaction. An outcome
// row is inserted once and never updated either: `recordFlowOutcome` is its one INSERT, and Kit wave 15's
// `recordFlowEntry` writes it through that function, in the same transaction as the step's mail.
//
// THE READ checks shape only (`parseFlowDoc`): a stored document it cannot read is `unreadable` with its
// reason, never folded into absent or into an empty flow. A throw is `{ ok: false, detail }`.
import type { DatabaseSync } from 'node:sqlite';
import { canonicalFlowJson, parseFlowDoc, type FlowDoc, type FlowParse, type FlowSource, type FlowSummary, type FlowVersionRow } from '../../../shared/flows.js';
import type { WatcherCoordPort } from '../coord/ports.js';
import { insertSystemMailTx } from '../coord/rundefsTx.js';
import { tx } from '../coord/tx.js';
import { enteredSent, shadowVerdictHolds, type FlowEntryFacts, type FlowEntrySendMail } from './entry.js';
import type { FlowRunFacts } from './position.js';

export type { FlowEntryFacts };

export type { FlowSource, FlowSummary, FlowVersionRow };
export interface FlowRecord extends FlowSummary { draft: FlowParse; versions: FlowVersionRow[] }

export type FlowsRead<T> = { ok: true; value: T } | { ok: false; detail: string };

interface FlowRowSql { id: number; title: string; sourceTemplate: string | null; sourceVersion: number | null; updatedAt: number; latest: number | null; pinnedBy: number }

const summary = (r: FlowRowSql): FlowSummary => ({
  id: r.id, title: r.title, updatedAt: r.updatedAt, latestVersion: r.latest, pinnedBy: r.pinnedBy,
  source: r.sourceTemplate !== null && r.sourceVersion !== null ? { template: r.sourceTemplate, version: r.sourceVersion } : null,
});

function readDoc(json: string): FlowParse {
  try { return parseFlowDoc(JSON.parse(json)); } catch { return { ok: false, reason: 'the stored document is not JSON' }; }
}

function guard<T>(fn: () => T): FlowsRead<T> {
  try { return { ok: true, value: fn() }; } catch (err) { return { ok: false, detail: err instanceof Error ? err.message : String(err) }; }
}

const SELECT = `SELECT f.id, f.title, f.sourceTemplate, f.sourceVersion, f.updatedAt,
  (SELECT MAX(version) FROM flow_versions v WHERE v.flowId = f.id) AS latest,
  (SELECT COUNT(*) FROM programs p WHERE p.flowId = f.id) AS pinnedBy FROM flows f`;

export function listFlows(db: DatabaseSync): FlowsRead<FlowSummary[]> {
  return guard(() => (db.prepare(`${SELECT} ORDER BY f.updatedAt DESC, f.id DESC`).all() as unknown as FlowRowSql[]).map(summary));
}

export function readFlow(db: DatabaseSync, id: number): FlowsRead<FlowRecord | null> {
  return guard(() => {
    const row = db.prepare(`${SELECT} WHERE f.id = ?`).get(id) as unknown as FlowRowSql | undefined;
    if (!row) return null;
    const { draft } = db.prepare('SELECT draft FROM flows WHERE id = ?').get(id) as { draft: string };
    const versions = db.prepare('SELECT version, publishedAt FROM flow_versions WHERE flowId = ? ORDER BY version')
      .all(id) as unknown as FlowVersionRow[];
    return { ...summary(row), draft: readDoc(draft), versions };
  });
}

export function readFlowVersion(db: DatabaseSync, id: number, version: number): FlowsRead<{ doc: FlowParse; publishedAt: number } | null> {
  return guard(() => {
    const row = db.prepare('SELECT doc, publishedAt FROM flow_versions WHERE flowId = ? AND version = ?').get(id, version) as
      { doc: string; publishedAt: number } | undefined;
    return row ? { doc: readDoc(row.doc), publishedAt: row.publishedAt } : null;
  });
}

export function createFlow(db: DatabaseSync, doc: FlowDoc, source: FlowSource | null, now: number): number {
  const r = db.prepare('INSERT INTO flows (title, sourceTemplate, sourceVersion, draft, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
    .run(doc.title, source?.template ?? null, source?.version ?? null, canonicalFlowJson(doc), now, now);
  return Number(r.lastInsertRowid);
}

/** `changed: false` when no flow has that id. */
export function saveFlowDraft(db: DatabaseSync, id: number, doc: FlowDoc, now: number): { changed: boolean } {
  const r = db.prepare('UPDATE flows SET draft = ?, title = ?, updatedAt = ? WHERE id = ?').run(canonicalFlowJson(doc), doc.title, now, id);
  return { changed: Number(r.changes) > 0 };
}

/** Publishes `doc` as the next version, but only while it is still the stored draft: the caller validated
 *  exactly this document, so a draft saved in between is refused `stale`, never published unchecked. */
export function publishFlow(db: DatabaseSync, id: number, doc: FlowDoc, now: number):
  { ok: true; version: number } | { ok: false; reason: 'absent' | 'stale' } {
  return tx(db, () => {
    const row = db.prepare('SELECT draft FROM flows WHERE id = ?').get(id) as { draft: string } | undefined;
    if (!row) return { ok: false, reason: 'absent' } as const;
    const json = canonicalFlowJson(doc);
    if (row.draft !== json) return { ok: false, reason: 'stale' } as const;
    const { next } = db.prepare('SELECT COALESCE(MAX(version), 0) + 1 AS next FROM flow_versions WHERE flowId = ?').get(id) as { next: number };
    db.prepare('INSERT INTO flow_versions (flowId, version, doc, publishedAt) VALUES (?, ?, ?, ?)').run(id, next, json, now);
    db.prepare('UPDATE flows SET updatedAt = ? WHERE id = ?').run(now, id);
    return { ok: true, version: next } as const;
  });
}

/** Removes a flow and its versions, refused while any programme pins it (spec §7). Deleting the default clears it. */
export function deleteFlow(db: DatabaseSync, id: number): { changed: boolean } | { refused: 'pinned'; by: number } {
  return tx(db, () => {
    const by = flowPinnedBy(db, id);
    if (by > 0) return { refused: 'pinned', by } as const;
    db.prepare('UPDATE flow_settings SET defaultFlowId = NULL WHERE defaultFlowId = ?').run(id);
    db.prepare('DELETE FROM flow_versions WHERE flowId = ?').run(id);
    return { changed: Number(db.prepare('DELETE FROM flows WHERE id = ?').run(id).changes) > 0 };
  });
}

// ── Wave 2: the default flow and the programme's flow pin ────────────────────

export type FlowPin = { flowId: number; version: number };

/** The flow new programmes pin, or null for none. */
export function readDefaultFlow(db: DatabaseSync): number | null {
  const row = db.prepare('SELECT defaultFlowId FROM flow_settings WHERE id = 1').get() as { defaultFlowId: number | null } | undefined;
  return row?.defaultFlowId ?? null;
}

/** Names the default (null clears it). Only a flow with a published version can be one: a programme pins a version. */
export function setDefaultFlow(db: DatabaseSync, id: number | null): { ok: true } | { ok: false; refused: 'not-found' | 'unpublished' } {
  return tx(db, () => {
    if (id !== null) {
      const row = db.prepare('SELECT (SELECT MAX(version) FROM flow_versions WHERE flowId = f.id) AS latest FROM flows f WHERE f.id = ?')
        .get(id) as { latest: number | null } | undefined;
      if (!row) return { ok: false, refused: 'not-found' } as const;
      if (row.latest === null) return { ok: false, refused: 'unpublished' } as const;
    }
    db.prepare('UPDATE flow_settings SET defaultFlowId = ? WHERE id = 1').run(id);
    return { ok: true } as const;
  });
}

/** How many programmes pin the flow. */
export function flowPinnedBy(db: DatabaseSync, id: number): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM programs WHERE flowId = ?').get(id) as { n: number }).n;
}

/** The flow a programme pinned, or null for none (or no such programme). */
export function readProgrammeFlowPin(db: DatabaseSync, slug: string): FlowPin | null {
  const row = db.prepare('SELECT flowId, flowVersion FROM programs WHERE slug = ?').get(slug) as
    { flowId: number | null; flowVersion: number | null } | undefined;
  return row && row.flowId !== null && row.flowVersion !== null ? { flowId: row.flowId, version: row.flowVersion } : null;
}

// ── Wave 3a: the programmes on a flow, with the run facts a position is derived from ─────────────────────────────

/** One programme that pins the flow, and the facts `position.ts#flowPositionOf` reads. */
export interface FlowProgrammeFacts { slug: string; title: string; version: number; facts: FlowRunFacts }

/** Every programme pinning the flow, newest first, with every work run of each as the column holds it (which one stands
 *  for the current wave, and whether its state is readable, is `position.ts`'s to decide). `terminalSql` is the store's one
 *  spelling of the terminal run states (`store.ts#TERMINAL_RUN_STATES_SQL`), passed in as `portfolio.ts` takes it. Reads only. */
export function flowProgrammes(db: DatabaseSync, flowId: number, terminalSql: string): FlowsRead<FlowProgrammeFacts[]> {
  return guard(() => {
    const rows = db.prepare('SELECT slug, title, state, flowVersion FROM programs WHERE flowId = ? ORDER BY createdAt DESC, slug')
      .all(flowId) as unknown as { slug: string; title: string; state: string; flowVersion: number }[];
    const works = db.prepare(
      `SELECT id, state, wave, waveOf, (state NOT IN ${terminalSql}) AS open FROM runs WHERE program = ? AND kind = 'work'`);
    const review = db.prepare(`SELECT 1 FROM runs WHERE program = ? AND kind = 'review' AND state NOT IN ${terminalSql} LIMIT 1`);
    return rows.map((r) => {
      const ws = (works.all(r.slug) as unknown as { id: number; state: string; wave: number; waveOf: number | null; open: number }[])
        .map((w) => ({ id: w.id, state: w.state, wave: w.wave, waveOf: w.waveOf, open: w.open === 1 }));
      return { slug: r.slug, title: r.title, version: r.flowVersion,
        facts: { programmeState: r.state, works: ws, reviewOpen: review.get(r.slug) !== undefined } };
    });
  });
}

// ── Wave 3b: the outcomes coordinators report, recorded in shadow ─────────────────────────────────────────────────

export interface FlowOutcomeRow {
  id: number; program: string; flowId: number; version: number; blockId: string; outcome: string; nextBlock: string;
  wouldSend: string; byId: string; at: number;
  /** Wave 4a: an attested gate's evidence; null for an instruction or skill block. */
  evidence: string | null;
  /** Kit wave 15 (Decision 3): the entry the engine decided at report time, word for word the door's `entered`: `shadow`,
   *  `observe <step>`, `measure <gate>`, `held <why>` or `sent <role> <session> mail <id>`. A row written before reads
   *  `shadow` (the column's default). */
  entry: string;
  /** Kit wave 15 (D-9304): the report's key, unique per programme where set; null for a report that carried none. */
  clientKey: string | null;
}

/** Records one reported outcome and what the engine would do next. Inserted once, never updated. */
export function recordFlowOutcome(db: DatabaseSync, r: Omit<FlowOutcomeRow, 'id'>): number {
  const res = db.prepare(`INSERT INTO flow_outcomes (program, flowId, version, blockId, outcome, nextBlock, wouldSend, byId, at, evidence,
    entry, clientKey) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(r.program, r.flowId, r.version, r.blockId, r.outcome, r.nextBlock,
    r.wouldSend, r.byId, r.at, r.evidence, r.entry, r.clientKey);
  return Number(res.lastInsertRowid);
}

/** The newest outcome, with the `nextBlock` of the outcome reported before it (Kit wave 15, B6: the step the flow led to
 *  then); null when it is the first. */
export interface FlowLastOutcome extends FlowOutcomeRow { priorNextBlock: string | null }

/** A programme's newest outcome reported against this flow, with its prior's `nextBlock`, or null for none. Scoped to the
 *  flow, so a programme that moved to another flow never shows the old flow's outcome on the new one's page. A throw is
 *  `{ ok: false, detail }`. */
export function lastFlowOutcome(db: DatabaseSync, program: string, flowId: number): FlowsRead<FlowLastOutcome | null> {
  return guard(() => {
    const rows = db.prepare('SELECT * FROM flow_outcomes WHERE program = ? AND flowId = ? ORDER BY at DESC, id DESC LIMIT 2')
      .all(program, flowId) as unknown as FlowOutcomeRow[];
    const [last, prior] = rows;
    return last === undefined ? null : { ...last, priorNextBlock: prior?.nextBlock ?? null };
  });
}

/** The outcome a programme reported under `key`, or null for none. A throw reaches the caller. */
export function flowOutcomeByKey(db: DatabaseSync, program: string, key: string): FlowOutcomeRow | null {
  return (db.prepare('SELECT * FROM flow_outcomes WHERE program = ? AND clientKey = ?').get(program, key) as unknown as
    FlowOutcomeRow | undefined) ?? null;
}

// ── Kit wave 15: the engine's entry, one transaction (plan `2026-12-03-kit-flows-engine-live.md` B2, Decision 3) ─────

/** What the entry's write may touch besides its own SQL (review 4899 F3): the three mail members the system-mail writer's
 *  body uses (`rundefsTx.ts#insertSystemMailTx`), and nothing else. Declared by its consumer, this file; `CoordStore`
 *  satisfies it. No run writer of the watcher's port (`closeRun`, `recordRunEvent`, …) is reachable through it, by the
 *  compiler; the SQL of this directory is held by `flows-engine-boundary.test.ts`. */
export type FlowEntryMailPort = Pick<WatcherCoordPort, 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope'>;

/** The outcome row an entry records; its `entry` words are made here, from the decision and, for a send, the mail id. */
export type FlowEntryRow = Omit<FlowOutcomeRow, 'id' | 'entry'>;
/** What the entry does besides the row: record the decided words, or send the step's mail (`entry.ts#decideEntry`). */
export type FlowEntryWriteInput = { kind: 'record'; entered: string } | ({ kind: 'send' } & FlowEntrySendMail);
/** `written`: the row (and, for a send, its mail) was written now. `repeat`: the key names a report already recorded with the
 *  same block, outcome and evidence; the STORED row's words answer and nothing is written or sent. `conflict`: the key names a
 *  different report; nothing is written. */
export type FlowEntryWrite =
  | { kind: 'written'; id: number; entered: string; mailId: number | null }
  | { kind: 'repeat'; id: number; entered: string; next: string; wouldSend: string }
  | { kind: 'conflict'; detail: string };

/**
 * One report's entry, in ONE `BEGIN IMMEDIATE` transaction (Decision 3): the key's row first (a repeat or a conflict writes
 * nothing), then, for a send, the mail and its delivery through the system-mail writer's body (`insertSystemMailTx`, which
 * opens no transaction of its own, with `FlowEntryMailPort` as its port: review 4868 N2, review 4899 F3), then the outcome
 * row through `recordFlowOutcome`, its entry naming that mail id (N1). After a crash both are there or neither is; a racing
 * repeat meets the first row inside the transaction. A throw anywhere rolls the whole of it back and reaches the caller.
 */
export function recordFlowEntry(db: DatabaseSync, mail: FlowEntryMailPort, row: FlowEntryRow, entry: FlowEntryWriteInput): FlowEntryWrite {
  return tx(db, (): FlowEntryWrite => {
    if (row.clientKey !== null) {
      const first = flowOutcomeByKey(db, row.program, row.clientKey);
      if (first !== null) {
        const same = first.blockId === row.blockId && first.outcome === row.outcome && first.evidence === row.evidence;
        return same ? { kind: 'repeat', id: first.id, entered: first.entry, next: first.nextBlock, wouldSend: first.wouldSend }
          : { kind: 'conflict', detail: 'the key names another report' };
      }
    }
    let entered: string;
    let mailId: number | null = null;
    if (entry.kind === 'send') {
      const run = entry.run === null ? null
        : { program: entry.run.program, waveOf: entry.run.waveOf, ...(entry.run.wave === null ? {} : { wave: entry.run.wave }) };
      mailId = insertSystemMailTx(mail, run, { fromId: 'coordinator', toId: entry.toId, runId: entry.runId, kind: 'status',
        subject: entry.subject, body: entry.body }).mailId;
      entered = enteredSent(entry.role, entry.toId, mailId);
    } else {
      entered = entry.entered;
    }
    const id = recordFlowOutcome(db, { ...row, entry: entered });
    return { kind: 'written', id, entered, mailId };
  });
}

/** The one programme's run facts the entry reads (`entry.ts#FlowEntryFacts`): every work run, as `flowProgrammes` reads them,
 *  with its session, and the review runs outside the terminal states with theirs. Null: no such programme. Reads only. */
export function flowEntryFacts(db: DatabaseSync, slug: string, terminalSql: string): FlowsRead<FlowEntryFacts | null> {
  return guard(() => {
    if (db.prepare('SELECT 1 FROM programs WHERE slug = ?').get(slug) === undefined) return null;
    const works = (db.prepare(
      `SELECT id, state, wave, waveOf, (state NOT IN ${terminalSql}) AS open, sessionId FROM runs WHERE program = ? AND kind = 'work'`)
      .all(slug) as unknown as { id: number; state: string; wave: number; waveOf: number | null; open: number; sessionId: string | null }[])
      .map((w) => ({ id: w.id, state: w.state, wave: w.wave, waveOf: w.waveOf, open: w.open === 1, sessionId: w.sessionId }));
    const reviews = (db.prepare(
      `SELECT id, sessionId FROM runs WHERE program = ? AND kind = 'review' AND state NOT IN ${terminalSql} ORDER BY id`)
      .all(slug) as unknown as { id: number; sessionId: string | null }[]).map((r) => ({ id: r.id, sessionId: r.sessionId }));
    return { works, reviews };
  });
}

/** What the `flows-engine` row's floor counts (Decision 4, review 4899 F2): the DISTINCT reports (programme, block, outcome)
 *  recorded in shadow whose verdict would send (`wouldSend` begins `send `), leaving out a verdict Live would hold for a value
 *  it lacks (`entry.ts#shadowVerdictHolds`). A report repeated counts once, so the floor stands for distinct send verdicts the
 *  operator has seen. A throw is `{ ok: false, detail }`, never zero. */
export function countShadowSends(db: DatabaseSync): FlowsRead<number> {
  return guard(() => {
    const rows = db.prepare(
      "SELECT DISTINCT program, blockId, outcome, wouldSend FROM flow_outcomes WHERE entry = 'shadow' AND substr(wouldSend, 1, 5) = 'send '")
      .all() as unknown as { program: string; blockId: string; outcome: string; wouldSend: string }[];
    return new Set(rows.filter((r) => !shadowVerdictHolds(r.wouldSend))
      .map((r) => JSON.stringify([r.program, r.blockId, r.outcome]))).size;
  });
}
