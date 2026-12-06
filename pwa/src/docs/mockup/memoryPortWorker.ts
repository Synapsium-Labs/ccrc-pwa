// The memory port's worker (design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §10 item 2, §7.2's "The
// worker" row; plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Task M2a.2). Ring L4 delivery, by
// declaration: it holds no scheduler, so nothing else makes it outer. It stands on the far side of the page's one message
// port, so a page that floods the port spends the worker's time and never the console's. It decides nothing: every verdict
// (the grammar, the rate, the key and value rules, the drop count, whether a refusal is new) is a call into
// `memoryWire.ts`, and the worker only applies it. A save that passes goes to the main thread (`memoryPort.ts`), which
// batches it; a save it refuses is answered on the port at once, and a refusal word is told to the main thread once.
//
// The PWA's tsconfig has no WebWorker lib, so the worker's global is typed here by what is used of it (`PortWorkerScope`), as
// `lib/markdownWorker.ts` does. The entry at the bottom starts the worker only in a worker realm, so a test that imports
// this module starts nothing. Nothing a page sent reaches a log line: this file calls no `console` method.
import type { PageMemoryWhy } from '../../../../shared/pageMemory';
import {
  dropVerdict, firstNote, parseFrameMessage, rateVerdict, saveVerdict,
  type AnswerRow, type ConsoleOp, type RateWindow, type SaveAnswer,
} from './memoryWire';

/** The worker global, by what is used of it. */
export interface PortWorkerScope {
  onmessage: ((e: { readonly data: unknown }) => void) | null;
  postMessage(msg: WorkerToMain): void;
}

/** What the worker tells the main thread. */
export type WorkerToMain =
  | { readonly t: 'save'; readonly n: number; readonly key: string; readonly value: string | undefined }
  | { readonly t: 'note'; readonly why: PageMemoryWhy }
  | { readonly t: 'closed' };

/** What the main thread tells the worker: the port and the nonce, then the answers of one settle in ONE message (the rows of a
 *  part, or the one row of a save the hold refused), so the main thread never sends a message a number and the worker tells
 *  each number on its own thread. */
export type MainToWorker =
  | { readonly t: 'start'; readonly nonce: string; readonly port: MessagePort }
  | { readonly t: 'answers'; readonly rows: readonly AnswerRow[] };

/** The frame's answer to one save, as the port carries it. */
function consoleOp(n: number, answer: SaveAnswer): ConsoleOp {
  return answer.ok ? { t: 'saved', v: 1, n, revision: answer.revision } : { t: 'refused', v: 1, n, why: answer.why };
}

/** Start the worker on `scope`, reading time from `now`. The first main message `start` hands over the port and the nonce;
 *  later ones are ignored. */
export function startPortWorker(scope: PortWorkerScope, now: () => number): void {
  let port: MessagePort | undefined;
  let nonce = '';
  let ready = false;
  let drops = 0;
  let span: RateWindow = { arrivals: [] };
  let closed = false;
  const noted = new Set<PageMemoryWhy>();

  const note = (why: PageMemoryWhy): void => {
    if (!firstNote(noted, why)) return;
    noted.add(why);
    scope.postMessage({ t: 'note', why });
  };
  const refuse = (n: number, why: PageMemoryWhy): void => {
    port?.postMessage(consoleOp(n, { ok: false, why }));
    note(why);
  };
  const drop = (): void => {
    drops += 1;
    if (dropVerdict(drops) !== 'close') return;
    closed = true;
    port?.close();
    scope.postMessage({ t: 'closed' });
  };

  const onPortMessage = (e: { readonly data: unknown; readonly ports?: readonly unknown[] }): void => {
    if (closed) return;
    const op = parseFrameMessage(e.data, nonce, ready, e.ports?.length ?? 0);
    if (op === null) return drop();
    if (op.t === 'ready') {
      ready = true;
      return;
    }
    const rate = rateVerdict(span, now());
    span = rate.window;
    if (rate.verdict === 'too-fast') return refuse(op.n, 'too-fast');
    const verdict = saveVerdict(op);
    if (!verdict.ok) return refuse(op.n, verdict.why);
    scope.postMessage({ t: 'save', n: op.n, key: verdict.change.key, value: verdict.change.value });
  };

  scope.onmessage = (e) => {
    const msg = e.data as MainToWorker;
    if (msg.t === 'start') {
      if (port !== undefined) return;
      port = msg.port;
      nonce = msg.nonce;
      port.onmessage = onPortMessage;
      // A message the port could not deserialize is one drop (design §7.2).
      port.onmessageerror = () => {
        if (!closed) drop();
      };
      return;
    }
    if (msg.t !== 'answers' || port === undefined || closed) return;
    for (const row of msg.rows) for (const n of row.ns) port.postMessage(consoleOp(n, row.answer));
  };
}

if (typeof document === 'undefined') startPortWorker(self as unknown as PortWorkerScope, () => performance.now());
