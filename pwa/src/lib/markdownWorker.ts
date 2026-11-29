// The parse worker's entry (native Docs reader, W4 Task 5; design 2026-10-01 section 4.10's "Worker and runner").
// `markdownRunner.ts` spawns it as a module worker; Vite emits it as its own ES module chunk (the `worker` key of
// `vite.config.ts` sets that format and the worker-only plugin), which the service worker precaches with the rest of
// the shell. It is only the wiring: each message goes to
// `answerMarkdownJob` (`markdownParse.ts`), whose answer is posted back to the runner. Messages are received by
// assigning `onmessage`, never by adding a listener (the W4 plan's refinement (w)). One kind of message goes
// elsewhere: a `kind: 'render'` job (the reader's, W8a Task 4) is answered by `readerRenderJob.ts`, loaded on the first
// such message through ONE literal `import()` and held in a module-level promise, so the parse chunk carries none of
// the renderer (`markdown-purity.test.ts` and `markdown-worker-built.test.ts` pin it). A `kind: 'tracker-links'` job (X2 P5.2)
// goes to the same chunk promise, so the tracker job rides the render job's chunk and its acknowledgement is posted only once
// that chunk has loaded: the runner starts the job's budget at the acknowledgement, so a cold worker's load is not charged to it.
//
// Its first-party import closure is the parse's own (`markdown-purity.test.ts`), and the built chunk loads with no
// DOM (`markdown-worker-built.test.ts`, with `vite.config.ts`'s worker-only resolution). The PWA's tsconfig has no
// WebWorker lib (it conflicts with DOM), so the worker global is typed here by what is used of it.
import { answerMarkdownJob, type MarkdownReply } from './markdownParse';

const worker = self as unknown as {
  onmessage: ((e: { data: unknown }) => void) | null;
  postMessage(reply: MarkdownReply | import('./readerRenderJob').ReaderRenderReply | import('./trackerLinkJob').TrackerWorkerMessage): void;
};

/** The render job's chunk, imported once on the first render or tracker message. A rejected import posts nothing: the runner's
 *  budget (a tracker job's acknowledgement deadline) answers that job `timeout`. */
let renderJob: Promise<typeof import('./readerRenderJob')> | undefined;

/** The render job's chunk, for the render and the tracker messages alike: the ONE literal `import()` of it. */
const loadRenderJob = (): Promise<typeof import('./readerRenderJob')> => (renderJob ??= import('./readerRenderJob'));

worker.onmessage = (e) => {
  const d = e.data as { kind?: unknown } | null;
  if (typeof d === 'object' && d !== null && d.kind === 'render') {
    loadRenderJob().then(
      ({ answerRenderJob }) => answerRenderJob(e.data, (r) => worker.postMessage(r)),
      () => undefined,
    );
    return;
  }
  if (typeof d === 'object' && d !== null && d.kind === 'tracker-links') {
    loadRenderJob().then(
      ({ answerTrackerMessage }) => answerTrackerMessage(e.data, (r) => worker.postMessage(r)),
      () => undefined,
    );
    return;
  }
  answerMarkdownJob(e.data, (reply) => worker.postMessage(reply));
};
