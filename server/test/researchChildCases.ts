// Overlord W2r PR 4, Task 7 (plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md; spec §3.9 C93): the fetch child's
// cases, its `hop` run in this process against servers on the loopback address, given to it directly, and its text helpers.
// `research-fetch-child.test.ts` runs them against the real module, and `sim/researchSets.ts` against each mutant. No case
// resolves a name or reaches any other host: the child is only ever told the loopback address.
//
// No address is written out as a literal: each is built from its octets (`researchCases.ts#ip`).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import zlib from 'node:zlib';
import { expect } from 'vitest';
import type * as ResearchFetchChild from '../src/coord/researchFetchChild.js';
import { RESEARCH_BOUNDS, RESEARCH_FETCH_USER_AGENT } from '../../shared/research.js';
import { ip } from './researchCases.js';
import { mkTmp } from './tmpHelpers.js';

export type ChildModule = Pick<typeof ResearchFetchChild, 'hop' | 'htmlText' | 'keptText'>;

export const LOOPBACK = ip(127, 0, 0, 1);
const NAME = 'docs.example.org';

interface Seen { readonly method: string | undefined; readonly url: string | undefined; readonly headers: http.IncomingHttpHeaders }

/** A server on the loopback address that records each request and answers with `handler`. */
export async function serve(handler: (req: http.IncomingMessage, res: http.ServerResponse) => void, make: (h: http.RequestListener) => http.Server = http.createServer) {
  const seen: Seen[] = [];
  const server = make((req, res) => {
    seen.push({ method: req.method, url: req.url, headers: req.headers });
    res.on('error', () => {});
    handler(req, res);
  });
  server.on('clientError', () => {});
  await new Promise<void>((resolve) => server.listen(0, LOOPBACK, resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    port, seen,
    close: () => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

export const request = (port: number, o: Partial<Parameters<ChildModule['hop']>[0]> & { path?: string; scheme?: 'http' | 'https' } = {}) => ({
  connect: LOOPBACK, servername: NAME, url: `${o.scheme ?? 'http'}://${NAME}:${port}${o.path ?? '/page?q=1'}`, userAgent: RESEARCH_FETCH_USER_AGENT,
  readBytes: RESEARCH_BOUNDS.pageReadBytes, keptBytes: RESEARCH_BOUNDS.pageKeptBytes, ...o,
});

const sha = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

/** A self-signed certificate for the fixture name, made once a run in its own temporary directory. */
let pair: { key: Buffer; cert: Buffer } | null = null;
const selfSigned = (): { key: Buffer; cert: Buffer } => {
  if (pair !== null) return pair;
  const dir = mkTmp('ccrc-research-tls-');
  const [key, cert] = [path.join(dir, 'key.pem'), path.join(dir, 'cert.pem')];
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', key, '-out', cert,
    '-days', '1', '-subj', `/CN=${NAME}`, '-addext', `subjectAltName=DNS:${NAME}`], { stdio: 'ignore' });
  pair = { key: readFileSync(key), cert: readFileSync(cert) };
  return pair;
};

const PAGE_HTML = '<!doctype html><html><head><title>Release&nbsp;notes</title><style>p{color:red}</style>'
  + '<script>var secret = "never kept";</script></head><body><!-- a comment --><h1>zlib&#32;1.3</h1>'
  + '<p>Published &amp; signed, &#x41;&#65; &lt;b&gt; &unknown; </p>\n\n<p>  done </p></body></html>';
const PAGE_TEXT = 'Release notes zlib 1.3 Published & signed, AA <b> &unknown; done';

const ENCODERS = {
  gzip: (b: Buffer) => zlib.gzipSync(b), deflate: (b: Buffer) => zlib.deflateSync(b), br: (b: Buffer) => zlib.brotliCompressSync(b),
} as const;

export const CHILD_CASES: { name: string; run: (m: ChildModule) => Promise<void> }[] = [
  { name: 'hop: a GET to the address given, the name as Host, the fixed user agent, no cookie, no Authorization, every encoding accepted', run: async (m) => {
    const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE_HTML); });
    try {
      const a = await m.hop(request(s.port));
      expect(a).toEqual({ kind: 'response', status: 200, contentType: 'text/html; charset=utf-8', location: null, text: PAGE_TEXT, sha256: sha(PAGE_TEXT), cut: false });
      expect(s.seen.length).toBe(1);
      const [r] = s.seen;
      expect([r!.method, r!.url, r!.headers.host, r!.headers['user-agent']]).toEqual(['GET', '/page?q=1', `${NAME}:${s.port}`, RESEARCH_FETCH_USER_AGENT]);
      expect(r!.headers.cookie).toBeUndefined();
      expect(r!.headers.authorization).toBeUndefined();
      expect(String(r!.headers['accept-encoding']).split(/,\s*/u).sort()).toEqual(['br', 'deflate', 'gzip']);
    } finally { await s.close(); }
  } },
  { name: 'hop: it resolves no name: told a name to connect to, it fails connect-failed and nothing is asked', run: async (m) => {
    const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('reached'); });
    try {
      expect(await m.hop(request(s.port, { connect: 'localhost' }))).toEqual({ kind: 'failed', reason: 'connect-failed' });
      expect(s.seen.length).toBe(0);
    } finally { await s.close(); }
  } },
  { name: 'hop: a port nobody listens on fails connect-failed', run: async (m) => {
    const s = await serve(() => {});
    const port = s.port;
    await s.close();
    expect(await m.hop(request(port))).toEqual({ kind: 'failed', reason: 'connect-failed' });
  } },
  { name: 'hop: a redirect answers its status and Location only, and is never followed', run: async (m) => {
    const s = await serve((req, res) => {
      if (req.url === '/next') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('followed'); return; }
      res.writeHead(302, { location: '/next', 'content-type': 'text/plain' }); res.end('a body the child never reads');
    });
    try {
      expect(await m.hop(request(s.port))).toEqual({ kind: 'response', status: 302, contentType: 'text/plain', location: '/next', text: null, sha256: null, cut: false });
      expect(s.seen.map((r) => r.url)).toEqual(['/page?q=1']);
    } finally { await s.close(); }
  } },
  { name: 'hop: any other status answers its status alone', run: async (m) => {
    const s = await serve((_req, res) => { res.writeHead(404, { 'content-type': 'text/html' }); res.end('<p>missing</p>'); });
    try {
      expect(await m.hop(request(s.port))).toEqual({ kind: 'response', status: 404, contentType: 'text/html', location: null, text: null, sha256: null, cut: false });
    } finally { await s.close(); }
  } },
  { name: 'hop: over TLS the certificate is checked against the name, sent as the server name: a self-signed one fails tls-failed', run: async (m) => {
    const { key, cert } = selfSigned();
    const names: string[] = [];
    const context = tls.createSecureContext({ key, cert });
    const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('trusted?'); },
      (h) => https.createServer({ key, cert, SNICallback: (name, cb) => { names.push(name); cb(null, context); } }, h));
    try {
      expect(await m.hop(request(s.port, { scheme: 'https' }))).toEqual({ kind: 'failed', reason: 'tls-failed' });
      expect(names).toEqual([NAME]);
      expect(s.seen.length).toBe(0);
    } finally { await s.close(); }
  } },
  { name: 'hop: each encoding is decoded, and the read cap counts decoded bytes, marking cut', run: async (m) => {
    const body = Buffer.alloc(50_000, 'a');
    for (const [encoding, encode] of Object.entries(ENCODERS)) {
      const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': encoding }); res.end(encode(body)); });
      try {
        const whole = await m.hop(request(s.port));
        expect(whole, encoding).toMatchObject({ kind: 'response', status: 200, text: body.toString(), cut: false });
        const capped = await m.hop(request(s.port, { readBytes: 10_000 }));
        expect(capped, encoding).toMatchObject({ kind: 'response', status: 200, text: 'a'.repeat(10_000), sha256: sha('a'.repeat(10_000)), cut: true });
      } finally { await s.close(); }
    }
  } },
  { name: 'hop: a compressed body past 2 MiB decoded (a gzip and a brotli bomb) stops at the cap and keeps 64 KiB', run: async (m) => {
    const bomb = Buffer.alloc(RESEARCH_BOUNDS.pageReadBytes + 1024 * 1024, 'b');
    for (const encoding of ['gzip', 'br'] as const) {
      const packed = ENCODERS[encoding](bomb);
      expect(packed.length).toBeLessThan(64 * 1024);
      const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': encoding }); res.end(packed); });
      try {
        const a = await m.hop(request(s.port));
        expect(a, encoding).toMatchObject({ kind: 'response', status: 200, cut: true });
        expect((a as { text: string }).text, encoding).toBe('b'.repeat(RESEARCH_BOUNDS.pageKeptBytes));
      } finally { await s.close(); }
    }
  } },
  { name: 'hop: an encoding it does not read fails content-type', run: async (m) => {
    const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'compress' }); res.end('x'); });
    try { expect(await m.hop(request(s.port))).toEqual({ kind: 'failed', reason: 'content-type' }); } finally { await s.close(); }
  } },
  { name: 'hop: a declared charset is decoded, an unknown one read as UTF-8', run: async (m) => {
    for (const [type, body, text] of [
      ['text/plain; charset=iso-8859-1', Buffer.from([0x63, 0x61, 0x66, 0xe9]), 'café'],
      ['text/plain; charset=not-a-charset', Buffer.from('café', 'utf8'), 'café'],
    ] as const) {
      const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': type }); res.end(body); });
      try { expect(await m.hop(request(s.port)), type).toMatchObject({ text, cut: false }); } finally { await s.close(); }
    }
  } },
  { name: 'htmlText: comments, scripts, styles and tags removed, entities decoded, white space collapsed', run: async (m) => {
    expect(m.htmlText(PAGE_HTML)).toBe(PAGE_TEXT);
    expect(m.htmlText('a<SCRIPT type="x">b</SCRIPT >c<noscript>d</noscript>e<template>f</template>g')).toBe('a c e g');
    expect(m.htmlText('kept <script>never closed, never kept')).toBe('kept');
    expect(m.htmlText('kept <!-- never closed')).toBe('kept');
    expect(m.htmlText('&#0; &#xD800; &#x110000; &QUOT; &Amp;')).toBe('� � � " &');
    expect(m.htmlText('one\t\ttwo\n\nthree')).toBe('one two three');
  } },
  { name: 'htmlText: bounded on a page of unclosed tags and comments', run: async (m) => {
    const started = Date.now();
    m.htmlText(`${'<a '.repeat(100_000)}${'<!--'.repeat(50_000)}${'<script>'.repeat(20_000)}`);
    expect(Date.now() - started).toBeLessThan(2_000);
  } },
  { name: 'keptText: cut at the byte cap on a character boundary, never splitting a pair', run: async (m) => {
    expect(m.keptText('abc', 3)).toEqual({ text: 'abc', cut: false });
    expect(m.keptText('abcd', 3)).toEqual({ text: 'abc', cut: true });
    expect(m.keptText('ééé', 5)).toEqual({ text: 'éé', cut: true });
    expect(m.keptText('a\u{1F600}b', 4)).toEqual({ text: 'a', cut: true });
    expect(m.keptText('a\u{1F600}b', 5)).toEqual({ text: 'a\u{1F600}', cut: true });
  } },
];
