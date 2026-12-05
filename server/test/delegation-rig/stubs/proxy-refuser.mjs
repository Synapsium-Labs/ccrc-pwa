#!/usr/bin/env node
// proxy-refuser.mjs — a loopback HTTP proxy that refuses every request, for the rig's ov-researcher-* scenarios
// (Overlord W2r PR 2, Task 14; call 3256). The scenarios point HTTPS_PROXY and HTTP_PROXY at it, with NO_PROXY naming
// loopback only, so an outbound request the binary makes through its proxy settings lands here and goes no further.
// Each CONNECT target and each plain request's host is logged to $PROXY_LOG as {"t":<ms>,"method":…,"target":…}, then
// answered 403 and closed. It never opens a connection of its own.
//
//   PROXY_PORT=<port> PROXY_LOG=<file> node proxy-refuser.mjs    binds 127.0.0.1:<port> (0: an ephemeral one) and prints
//                                                                 exactly one line, `proxy listening 127.0.0.1:<port>`
import http from 'node:http';
import { logLine } from './log.mjs';

const server = http.createServer((req, res) => {
  let target = req.headers.host ?? null;
  try { target = new URL(req.url).host; } catch { /* a relative url: the Host header stands */ }
  logLine('PROXY_LOG', { t: Date.now(), method: req.method, target });
  res.writeHead(403, { connection: 'close' });
  res.end('refused by the rig\n');
});
server.on('connect', (req, socket) => {
  logLine('PROXY_LOG', { t: Date.now(), method: 'CONNECT', target: req.url });
  socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
});
server.listen(Number(process.env.PROXY_PORT || 0), '127.0.0.1', () => {
  process.stdout.write(`proxy listening 127.0.0.1:${server.address().port}\n`);
});
