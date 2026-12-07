// The research fetcher's child process (Overlord spec §3.9 C93, "the bytes are parsed apart from the authority"; plan
// docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md, Task 7). Ring L3, context C5 (Coordination), run as a process of its
// own by `researchFetcher.ts#processFetchChild`, with an empty environment, so no proxy setting and no `NODE_OPTIONS` reaches
// it, and no handle on `coord.db` or the private store: it imports `node:http`, `node:https`, `node:zlib` and `node:crypto` and
// nothing else (`single-definition/research-callers.test.ts`), so it also runs from its source under type stripping.
//
// ONE LINE IN, ONE LINE OUT, per hop. The parent writes a request: the address it checked, the name (the TLS server name and the
// `Host` header), the URL, the user agent and the two caps. The child connects to that address and never resolves a name (its
// `lookup` fails any call), sends `GET` with no cookie and no `Authorization`, verifies TLS against the name, and answers:
//   - a redirect: its status and `Location`, nothing read, and it never follows one: the parent checks it again from the top;
//   - a 2xx: the body decoded (gzip, deflate or br) under the read cap, counted AFTER decoding, so a compressed bomb stops at the
//     cap and is marked `cut`; HTML made text by `htmlText`; the text kept to the kept cap, and its sha256;
//   - any other status: its status alone;
//   - a failure: `connect-failed`, `tls-failed`, `content-type` (an encoding it does not read) or `child-failed`.
// The parent kills it at the fetch's deadline. It decides nothing about what may be fetched: that is the parent's rule.
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';

/** The flag the parent starts this file with; without it the file only defines, so a test can import `htmlText`. */
export const FETCH_CHILD_FLAG = '--research-fetch-child';

export interface ChildHopRequest {
  readonly connect: string; readonly servername: string; readonly url: string; readonly userAgent: string;
  readonly readBytes: number; readonly keptBytes: number;
}

type ChildFail = 'connect-failed' | 'tls-failed' | 'content-type' | 'child-failed';
type ChildAnswer =
  | {
    readonly kind: 'response'; readonly status: number; readonly contentType: string | null; readonly location: string | null;
    readonly text: string | null; readonly sha256: string | null; readonly cut: boolean;
  }
  | { readonly kind: 'failed'; readonly reason: ChildFail };

const failed = (reason: ChildFail): ChildAnswer => ({ kind: 'failed', reason });

const NAMED_ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const entity = (whole: string, name: string): string => {
  if (name[0] !== '#') return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
  const code = name[1] === 'x' || name[1] === 'X' ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
  return Number.isInteger(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : '�';
};

/** An HTML page's text: comments, scripts, styles and tags removed, entities decoded, white space collapsed. Bounded: every
 *  pattern stops at the next `<` or at the end, so a page of unclosed tags is read once, never once per tag. */
export function htmlText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?(?:-->|$)/gu, ' ')
    .replace(/<(script|style|noscript|template)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/giu, ' ')
    .replace(/<[^<>]*>/gu, ' ')
    .replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});/gu, entity)
    .replace(/\s+/gu, ' ')
    .trim();
}

/** `text` cut to at most `bytes` of UTF-8 at a character boundary, and whether it was cut. */
export function keptText(text: string, bytes: number): { readonly text: string; readonly cut: boolean } {
  if (Buffer.byteLength(text, 'utf8') <= bytes) return { text, cut: false };
  let end = Math.min(text.length, bytes);
  while (end > 0 && Buffer.byteLength(text.slice(0, end), 'utf8') > bytes) end -= 1;
  if (end > 0 && /[\ud800-\udbff]/u.test(text[end - 1]!)) end -= 1;
  return { text: text.slice(0, end), cut: true };
}

const decoderOf = (encoding: string): zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null | 'unread' => {
  switch (encoding) {
    case '': case 'identity': return null;
    case 'gzip': case 'x-gzip': return zlib.createGunzip();
    case 'deflate': return zlib.createInflate();
    case 'br': return zlib.createBrotliDecompress();
    default: return 'unread';
  }
};

const charsetOf = (contentType: string | null): string => /;\s*charset\s*=\s*"?([^";\s]+)/iu.exec(contentType ?? '')?.[1] ?? 'utf-8';

const textOf = (body: Buffer, contentType: string | null): string => {
  let decoded: string;
  try { decoded = new TextDecoder(charsetOf(contentType)).decode(body); } catch { decoded = new TextDecoder('utf-8').decode(body); }
  return /^\s*text\/html\b/iu.test(contentType ?? '') ? htmlText(decoded) : decoded;
};

const header = (v: string | string[] | undefined): string | null => (Array.isArray(v) ? v.join(', ') : v ?? null);

/** A test's own certificate authority: `ca` replaces Node's default list for that one hop, and nothing else changes. Only
 *  the in-process cases pass it (to prove the name check, which a chain nobody trusts never reaches); `main` never does, and the
 *  request line has no field for it, so the real child always verifies against Node's default list. */
export interface ChildTestTrust { readonly ca: Buffer }

/** One hop: connect to the address given, `GET` the URL, answer as the header says. Never rejects. */
export function hop(req: ChildHopRequest, testTrust?: ChildTestTrust): Promise<ChildAnswer> {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (a: ChildAnswer): void => { if (!settled) { settled = true; resolve(a); } };
    let url: URL;
    try { url = new URL(req.url); } catch { settle(failed('child-failed')); return; }
    const secure = url.protocol === 'https:';
    if (!secure && url.protocol !== 'http:') { settle(failed('child-failed')); return; }
    let connected = false;
    const options: https.RequestOptions = {
      host: req.connect, port: url.port === '' ? (secure ? 443 : 80) : Number(url.port), method: 'GET',
      path: `${url.pathname}${url.search}`, agent: false,
      headers: {
        host: url.host, 'user-agent': req.userAgent, 'accept-encoding': 'gzip, deflate, br',
        accept: 'text/html, text/plain, text/markdown, application/json;q=0.9, */*;q=0.1',
      },
      // The parent resolved the name once and checked the address; this process never asks a resolver.
      lookup: (_host, _opts, cb) => { (cb as (e: Error) => void)(new Error('the fetch child resolves no name')); },
      ...(secure ? { servername: req.servername, rejectUnauthorized: true } : {}),
      ...(secure && testTrust !== undefined ? { ca: testTrust.ca } : {}),
    };
    const out = (secure ? https : http).request(options, (res) => {
      const status = res.statusCode ?? 0;
      const contentType = header(res.headers['content-type']);
      const location = header(res.headers.location);
      if (status < 200 || status > 299) {
        res.destroy();
        settle({ kind: 'response', status, contentType, location, text: null, sha256: null, cut: false });
        return;
      }
      const decoder = decoderOf((header(res.headers['content-encoding']) ?? '').trim().toLowerCase());
      if (decoder === 'unread') { res.destroy(); settle(failed('content-type')); return; }
      const stream = decoder === null ? res : res.pipe(decoder);
      const chunks: Buffer[] = [];
      let size = 0;
      let cut = false;
      const finish = (): void => {
        const kept = keptText(textOf(Buffer.concat(chunks), contentType), req.keptBytes);
        const sha256 = createHash('sha256').update(kept.text, 'utf8').digest('hex');
        settle({ kind: 'response', status, contentType, location, text: kept.text, sha256, cut: cut || kept.cut });
      };
      // The cap is counted on the DECODED bytes: a small compressed body that inflates past it stops here.
      stream.on('data', (chunk: Buffer) => {
        if (settled) return;
        const room = req.readBytes - size;
        if (chunk.length > room) {
          chunks.push(chunk.subarray(0, room));
          size += room;
          cut = true;
          res.destroy();
          if (decoder !== null) decoder.destroy();
          finish();
          return;
        }
        chunks.push(chunk);
        size += chunk.length;
      });
      stream.on('end', finish);
      stream.on('error', () => settle(failed('child-failed')));
      res.on('error', () => settle(failed('child-failed')));
    });
    out.on('socket', (s) => { s.on('connect', () => { connected = true; }); });
    out.on('error', () => settle(failed(secure && connected ? 'tls-failed' : 'connect-failed')));
    out.end();
  });
}

const REQUEST_LINE_MAX = 64 * 1024;

const requestOf = (line: string): ChildHopRequest | null => {
  let r: unknown;
  try { r = JSON.parse(line); } catch { return null; }
  if (r === null || typeof r !== 'object') return null;
  const x = r as Record<string, unknown>;
  const str = (k: string): boolean => typeof x[k] === 'string' && x[k] !== '';
  const cap = (k: string): boolean => Number.isSafeInteger(x[k]) && (x[k] as number) > 0;
  return ['connect', 'servername', 'url', 'userAgent'].every(str) && ['readBytes', 'keptBytes'].every(cap) ? x as unknown as ChildHopRequest : null;
};

function main(): void {
  let buffered = '';
  let queue = Promise.resolve();
  // A pipe write that does not fit is finished later, so each answer settles only once its line is flushed: the exit below waits
  // for every answer, and an answer longer than the pipe's buffer (up to about 393 KB escaped) reaches the parent whole.
  const answer = (a: ChildAnswer): Promise<void> =>
    new Promise((resolve) => { process.stdout.write(`${JSON.stringify(a)}\n`, () => resolve()); });
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (data: string) => {
    buffered += data;
    for (let i = buffered.indexOf('\n'); i !== -1; i = buffered.indexOf('\n')) {
      const req = requestOf(buffered.slice(0, i));
      buffered = buffered.slice(i + 1);
      queue = queue.then(async () => answer(req === null ? failed('child-failed') : await hop(req)));
    }
    if (buffered.length > REQUEST_LINE_MAX) process.exit(2);
  });
  process.stdin.on('end', () => { void queue.then(() => process.exit(0)); });
}

if (process.argv.includes(FETCH_CHILD_FLAG)) main();
