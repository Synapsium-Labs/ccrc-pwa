// KillMode=process for the Windows supervisor (ccrc-supervisor.mjs#Unit.stop): when a unit's process exits, its
// descendants are ended too, except the tmux server and its subtree. Here a test can drive it apart from the manager.
//
// The walk runs while the manager keeps serving (it is asynchronous), and Windows reuses pids, so every row carries its
// creation time and nothing is ended on a pid alone. These are the guards the Go manager has
// (core/internal/domain/sessionhost TreeKill, core/internal/adapter/proc Kill):
//   - a row is a parent's child only when it was created no earlier than that parent (Windows keeps a dead parent's
//     pid in its children's rows, and the pid may belong to another process since); a row of unknown creation time is
//     no one's child;
//   - the root has exited, so a live row with its pid took that pid since: the root's children then predate it;
//   - a pid is visited once;
//   - each kill opens the process, holds that handle, reads the creation time through it and ends it only when it
//     matches the snapshot. A held handle keeps the pid from being reused between the check and the kill.
import { execFile } from 'node:child_process';

const FILETIME_EPOCH_MS = 11644473600000n;
/** Epoch ms as the listing's creation time: a FILETIME (100 ns ticks since 1601), floored to the microsecond. */
export const filetimeOf = (ms) => (BigInt(Math.floor(ms)) + FILETIME_EPOCH_MS) * 10000n;

// CIM reports a creation time to the microsecond, and Process.StartTime to the 100 ns tick: both are floored to the
// microsecond, the precision they share (measured equal on every process of a box that both could read).
const FLOOR_US = '$t = $t - ($t % 10)';
const LIST_PS = 'Get-CimInstance Win32_Process | ForEach-Object { $t = 0; if ($_.CreationDate) { '
  + `$t = $_.CreationDate.ToFileTimeUtc(); ${FLOOR_US} }; "$($_.ProcessId) $($_.ParentProcessId) $t $($_.Name)" }`;

const SUBSTRATE = /^tmux(\.exe)?$/i;

/** The kill order under root, which has exited and was created no earlier than rootStart (a FILETIME, as `filetimeOf`
 *  gives): breadth first, a tmux kept and its subtree not visited. Rows are `<pid> <ppid> <created> <name>`.
 *  Returns `{ pid, name, created, keep }`, created as the listing's digits. */
export function treeSteps(root, rootStart, rows) {
  const kids = new Map();
  const name = new Map();
  const created = new Map();
  let rootReused = null;
  for (const line of rows.split(/\r?\n/)) {
    const m = /^(\d+) (\d+) (\d+) (.+)$/.exec(line.trim());
    if (!m) continue;
    const [pid, ppid, t] = [Number(m[1]), Number(m[2]), BigInt(m[3])];
    name.set(pid, m[4]);
    created.set(pid, t);
    if (!kids.has(ppid)) kids.set(ppid, []);
    kids.get(ppid).push(pid);
    if (pid === root) rootReused = t;
  }
  created.set(root, rootStart);
  const childrenOf = (p) => (kids.get(p) ?? []).filter((k) => {
    const t = created.get(k);
    return t !== 0n && t >= created.get(p) && (p !== root || rootReused === null || t < rootReused);
  });
  const seen = new Set([root]);
  const queue = childrenOf(root);
  const steps = [];
  while (queue.length) {
    const pid = queue.shift();
    if (seen.has(pid)) continue;
    seen.add(pid);
    const keep = SUBSTRATE.test(name.get(pid) ?? '');
    if (!keep) queue.push(...childrenOf(pid));
    steps.push({ pid, name: name.get(pid), created: String(created.get(pid)), keep });
  }
  return steps;
}

/** Ends each `{ pid, created }` only when the process that pid names now was created then. Resolves a Map of pid to
 *  `killed`, `reused` (another process holds the pid: left alone) or `gone`; an empty Map when PowerShell fails. */
export function killChecked(targets) {
  const list = targets.filter((s) => Number.isSafeInteger(s.pid) && /^\d+$/.test(String(s.created)))
    .map((s) => `'${s.pid}:${s.created}'`);
  if (list.length === 0) return Promise.resolve(new Map());
  // $p.Handle opens the process and the Process object keeps that handle: StartTime and Kill go through it.
  const ps = `foreach ($q in @(${list.join(',')})) { $id, $want = $q.Split(':'); `
    + 'try { $p = [Diagnostics.Process]::GetProcessById([int]$id); $null = $p.Handle; $t = $p.StartTime.ToFileTimeUtc(); '
    + `${FLOOR_US}; if ("$t" -ne $want) { "reused $id" } else { $p.Kill(); "killed $id" } } catch { "gone $id" } }`;
  return new Promise((done) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
    { encoding: 'utf8', timeout: 15000 }, (err, out) => {
      const words = new Map();
      for (const l of String(out ?? '').split(/\r?\n/)) {
        const m = /^(killed|reused|gone) (\d+)$/.exec(l.trim());
        if (m) words.set(Number(m[2]), m[1]);
      }
      done(err && words.size === 0 ? new Map() : words);
    }));
}

/** The whole act, logged through `log` as `tree-kill root=<pid>: keep|kill|skip <pid> <name>`. Resolves when done;
 *  a listing that cannot be read kills nothing. Windows only. */
export function killDescendantsExceptTmux(rootPid, rootStartMs, log) {
  if (process.platform !== 'win32' || !rootPid) return Promise.resolve();
  return new Promise((done) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', LIST_PS],
    { encoding: 'utf8', timeout: 15000 }, (err, rows) => {
      if (err) { done(); return; }
      // A root of unknown start time bounds nothing from below; the other guards still hold.
      const steps = treeSteps(rootPid, Number.isFinite(rootStartMs) ? filetimeOf(rootStartMs) : 0n, rows);
      for (const s of steps) if (s.keep) log(`tree-kill root=${rootPid}: keep ${s.pid} ${s.name} (substrate)`);
      const kill = steps.filter((s) => !s.keep);
      killChecked(kill).then((words) => {
        for (const s of kill) {
          const w = words.get(s.pid) ?? 'unknown';
          if (w === 'killed') log(`tree-kill root=${rootPid}: kill ${s.pid} ${s.name}`);
          else if (w === 'reused') log(`tree-kill root=${rootPid}: skip ${s.pid} ${s.name} (its pid now names another process)`);
        }
        done();
      });
    }));
}
