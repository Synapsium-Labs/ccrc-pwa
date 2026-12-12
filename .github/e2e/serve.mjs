// serve.mjs <root> <port> <log-dir> — the local release server of the install proof (effortless install wave 11).
//
// What it does: serves the files under <root> over HTTP (GET and HEAD only) so the e2e legs' one command can fetch
// install.sh, the release's SHA256SUMS and tarballs, and the stub installer from `http://<host>:<port>/…` instead of
// from GitHub. It binds 0.0.0.0 on purpose (the coordinator's ruling, kept from design.md): a container reaches it at
// the bridge gateway, which loopback cannot serve. The runner is ephemeral and every byte served is public (a release
// tarball, the install script, a stub), so the open bind exposes nothing. Port 0 asks for a free port; the line
// `serve.mjs: listening on <port>` on stdout names the one it got.
//
// Who calls it: `serve-release.sh serve` starts it in the background; install-e2e.yml's legs read what it logs.
//
// What it keeps (a leg's times need the bytes, call 5008 / D-9450):
//   - `<log-dir>/requests.log`: one line a request, `<iso> <method> <path> <status> <bytes>`;
//   - `<log-dir>/served-bytes`: the running total of body bytes sent, rewritten after each response (the macOS legs
//     add it to the interface counters to project the transfer at 50 Mbit/s).
//
// What it refuses: any path that leaves <root> (a `..` segment, an encoded one, a symlink out) answers 404 and reads
// nothing outside the root; any method but GET and HEAD answers 405; a directory or a missing file answers 404.
// No dependencies: node's own modules only.
import { appendFileSync, closeSync, createReadStream, fstatSync, mkdirSync, openSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MIME = { '.sh': 'text/x-shellscript', '.json': 'application/json', '.gz': 'application/gzip', '.sha256': 'text/plain' };

export function startServer(rootArg, port, logDir) {
  const root = realpathSync(rootArg);
  mkdirSync(logDir, { recursive: true });
  const requestsLog = path.join(logDir, 'requests.log');
  const servedBytes = path.join(logDir, 'served-bytes');
  let total = 0;
  writeFileSync(servedBytes, `${total}\n`);

  /** The file a request path names under the root, or null: any escape, a NUL, a bad escape sequence, a non-file. */
  const resolveFile = (rawPath) => {
    let decoded;
    try { decoded = decodeURIComponent(rawPath); } catch { return null; }
    if (decoded.includes('\0') || decoded.includes('\\')) return null;
    const candidate = path.resolve(root, `.${decoded.startsWith('/') ? decoded : `/${decoded}`}`);
    if (candidate !== root && !candidate.startsWith(root + path.sep)) return null;
    let real;
    try { real = realpathSync(candidate); } catch { return null; }
    if (real !== root && !real.startsWith(root + path.sep)) return null;
    try { return statSync(real).isFile() ? real : null; } catch { return null; }
  };

  const server = createServer((req, res) => {
    const method = req.method ?? '';
    const shownPath = (req.url ?? '').split('?')[0];
    let status = 200;
    let sent = 0;
    const finish = () => {
      total += sent;
      try {
        appendFileSync(requestsLog, `${new Date().toISOString()} ${method} ${shownPath} ${status} ${sent}\n`);
        writeFileSync(servedBytes, `${total}\n`);
      } catch (error) {
        console.warn(`serve.mjs: could not write the log: ${error.message}`);
      }
    };
    res.on('close', finish);
    const answer = (code, text, headers = {}) => {
      status = code;
      const body = Buffer.from(text);
      res.writeHead(code, { 'Content-Type': 'text/plain', 'Content-Length': body.length, ...headers });
      if (method === 'HEAD') { res.end(); return; }
      sent = body.length;
      res.end(body);
    };
    if (method !== 'GET' && method !== 'HEAD') { answer(405, 'method not allowed\n', { Allow: 'GET, HEAD' }); return; }
    const file = resolveFile(shownPath);
    if (file === null) { answer(404, 'not found\n'); return; }
    // Opened and measured through one descriptor, before a header goes out: a file that vanished or cannot be opened
    // after the path resolved answers 404, and no failure here reaches the process.
    let fd;
    let size;
    try {
      fd = openSync(file, 'r');
      size = fstatSync(fd).size;
    } catch {
      if (fd !== undefined) { try { closeSync(fd); } catch { /* nothing to keep */ } }
      answer(404, 'not found\n');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Content-Length': size });
    if (method === 'HEAD') { closeSync(fd); res.end(); return; }
    const stream = createReadStream(file, { fd });
    stream.on('data', (chunk) => { sent += chunk.length; });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => resolve(server));
  });
}

const [rootArg, portArg, logDirArg] = process.argv.slice(2);
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (!rootArg || !portArg || !logDirArg || !/^\d+$/.test(portArg)) {
    console.error('usage: node serve.mjs <root> <port> <log-dir>');
    process.exit(2);
  }
  try {
    const server = await startServer(rootArg, Number(portArg), logDirArg);
    console.log(`serve.mjs: listening on ${server.address().port}`);
  } catch (error) {
    console.error(`serve.mjs: cannot serve ${rootArg} on ${portArg}: ${error.message}`);
    process.exit(1);
  }
}
