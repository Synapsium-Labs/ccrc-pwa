#!/usr/bin/env node
// research-door-stub.mjs — a stand-in for the research body's door process (spec 2026-11-09 §3.6, C89), for the
// rig's ov-researcher-* scenarios (Overlord W2r PR 2, Task 14): a stdio MCP server speaking newline-delimited
// JSON-RPC 2.0 with the body's three tools, `question` (its one question, as text), `fetch` (one URL; the stub fetches
// nothing and answers a fixed page) and `submit` (`ok`). Each request is logged to $DOOR_LOG as
// {"t":<ms>,"method":…,"tool":…}. Nothing here opens a socket: the scenarios trace the binary's connects, and the stub
// must add none of its own.
import readline from 'node:readline';
import { logLine } from './log.mjs';

const OBJ = { type: 'object', properties: {} };
const TOOLS = [
  { name: 'question', description: 'Read this body\'s one research question.', inputSchema: OBJ },
  { name: 'fetch', description: 'Fetch one URL through the server.', inputSchema: { type: 'object', properties: { url: { type: 'string' } } } },
  { name: 'submit', description: 'Submit the research record.', inputSchema: OBJ },
];
const TEXT = {
  question: '{"id":"q-1","text":"RIG-QUESTION-CANARY: what does the example page say?"}',
  fetch: 'RIG-FETCH-CANARY: a fixed page; the stub fetched nothing.',
  submit: 'ok',
};

function reply(id, result, error) {
  process.stdout.write(`${JSON.stringify(error ? { jsonrpc: '2.0', id, error } : { jsonrpc: '2.0', id, result })}\n`);
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  const tool = m.method === 'tools/call' ? (m.params?.name ?? null) : null;
  logLine('DOOR_LOG', { t: Date.now(), method: m.method ?? null, tool });
  if (m.id === undefined || m.id === null) return; // a notification: no reply
  switch (m.method) {
    case 'initialize':
      reply(m.id, { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'rig-research-door', version: '0.0.1' } });
      break;
    case 'tools/list':
      reply(m.id, { tools: TOOLS });
      break;
    case 'tools/call':
      if (tool in TEXT) reply(m.id, { content: [{ type: 'text', text: TEXT[tool] }] });
      else reply(m.id, undefined, { code: -32602, message: `unknown tool ${tool}` });
      break;
    case 'ping':
      reply(m.id, {});
      break;
    default:
      reply(m.id, undefined, { code: -32601, message: `method not found: ${m.method}` });
  }
});
