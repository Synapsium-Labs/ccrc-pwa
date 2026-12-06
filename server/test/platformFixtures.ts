// Which platform this run is measuring, and the two vocabularies that follow
// from it.
//
// ccd and ccrc drive a service manager, and the two managers do not share a
// vocabulary: systemd has `enable --now`, `reset-failed`, `daemon-reload` and
// a unit file per name; launchd has `bootstrap`, `bootout`, `kickstart` and a
// plist per label. A test that asserts one manager's argv is asserting a
// PLATFORM PROPERTY, and the honest thing is to run it on that platform
// rather than to weaken it into something both can satisfy.
//
// SO THE RULE HERE: a describe whose subject is one manager's own behaviour
// is marked with `describeLinux` or `describeDarwin`, and the OTHER platform
// gets its own describe asserting the same OUTCOME in its own words. What is
// never done is deleting the assertion or loosening it to a regex that
// matches both — that would leave both platforms less covered than either was
// before macOS arrived.
import { describe, it, type TestFunction } from 'vitest';

export const IS_DARWIN = process.platform === 'darwin';
export const IS_LINUX = process.platform === 'linux';

/** The keys the Mac's runtime adds to a child's environment by itself, after exec: CoreFoundation sets
 *  `__CF_USER_TEXT_ENCODING` as a process starts when it is absent, so a child handed an environment built by name still
 *  records it (measured on the macOS legs, issues #3607 and #3738). This is the shared list: a test that pins the exact
 *  key set of an environment the product builds reads it through `withoutMacRuntimeEnv`, which drops these keys on a
 *  Mac only, so any other extra key is still red there; Linux adds none and is pinned exactly. A new key the Mac is
 *  measured adding is a row here, never a new filter. (Three older server tests still keep a local copy of the key:
 *  testbox-wrapper, history-replay and ccd-child-reclaim-entry.) */
export const MAC_RUNTIME_ENV_KEYS: readonly string[] = ['__CF_USER_TEXT_ENCODING'];
/** `keys` less the keys the Mac's runtime adds (on a Mac only; on Linux, `keys` unchanged). */
export const withoutMacRuntimeEnv = (keys: readonly string[]): string[] =>
  keys.filter((k) => !(IS_DARWIN && MAC_RUNTIME_ENV_KEYS.includes(k)));

/** A describe whose subject is systemd's own behaviour. */
export const describeLinux = describe.skipIf(IS_DARWIN);
/** A describe whose subject is launchd's own behaviour. */
export const describeDarwin = describe.skipIf(!IS_DARWIN);

export const itLinux = it.skipIf(IS_DARWIN);
export const itDarwin = it.skipIf(!IS_DARWIN);

/** The acts that run only on a Linux box BY DESIGN, each with the design sentence it rests on (issue #3607). A case
 *  of one of them that cannot run on a Mac skips there through `itLinuxOnly(reason)`, which puts `title` in the case's
 *  own title, never through a silent pass, a loosened assertion or a deleted case. Each row has ONE census that counts
 *  its skips, so a new one changes a count and is seen: `history-store` is the history spec's O24 rule, counted in
 *  history-sweep.test.ts; `test-box` is counted in testbox-linux-only-skips.test.ts. A Mac session host's OWN acts
 *  are never one of these: they are made portable instead. */
export const LINUX_ONLY_BY_DESIGN = {
  'history-store': {
    title: 'no history store on macOS, history spec 8.3, O24',
    design: 'the history store exists only on a Linux session host: "macOS installs no sweep ... the CLI answers exit 9" '
      + '(history spec 2026-10-05 section 9.5, ruling Q10), and "CLI tests skip on darwin except the Darwin row" (O24)',
  },
  'test-box': {
    title: 'the test box programs are Linux, connect spec 2.4',
    design: 'the test box admin verb runs only on Linux ("LINUX ONLY. On macOS every sub but status answers '
      + 'unsupported-os", ccd/ccrc-testbox-admin), and the programs it sends run on the test box, whose preflight needs '
      + 'systemd, nftables and XFS (connect spec 2026-11-07 section 2.4); these cases run those programs on this host',
  },
} as const;
export type LinuxOnlyReason = keyof typeof LINUX_ONLY_BY_DESIGN;

type CaseFn = TestFunction;
interface LinuxOnlyIt {
  (name: string, fn?: CaseFn, timeout?: number): void;
  each: typeof itLinux.each;
}
/** One case whose subject runs only on Linux by design: `itLinux`, with `[Linux only by design: <title>]` after its name
 *  (and after an `.each` case's name), so a skipped case says why in the report. */
export function itLinuxOnly(reason: LinuxOnlyReason): LinuxOnlyIt {
  const tag = ` [Linux only by design: ${LINUX_ONLY_BY_DESIGN[reason].title}]`;
  const one = ((name: string, fn?: CaseFn, timeout?: number): void => itLinux(name + tag, fn, timeout)) as LinuxOnlyIt;
  const each = (itLinux.each as unknown as (...cases: unknown[]) => (name: string, ...rest: unknown[]) => void).bind(itLinux);
  one.each = ((...cases: unknown[]) => (name: string, ...rest: unknown[]): void => each(...cases)(name + tag, ...rest)) as unknown as typeof itLinux.each;
  return one;
}
/** A describe block whose every case runs only on Linux by design, the same tag after its name; `alsoSkip` keeps a skip
 *  condition the block already had (a tool this host lacks). */
export function describeLinuxOnly(reason: LinuxOnlyReason, alsoSkip = false): (name: string, fn: () => void) => void {
  const tag = ` [Linux only by design: ${LINUX_ONLY_BY_DESIGN[reason].title}]`;
  return (name, fn) => describe.skipIf(IS_DARWIN || alsoSkip)(name + tag, fn);
}

/** The two `python3 -c` programs `ccrc install` runs on macOS (W6 Task 2),
 *  in the bytes `ccd/ccrc` spells them: the Darwin arm of `_plat_ln_swap` —
 *  the `~/ccrc` flip, one `os.replace` — and `cmd_install`'s preflight
 *  probe, which proves an interpreter RUNS (macOS's `/usr/bin/python3` is an
 *  `xcode-select` stub until the Command Line Tools are installed). The
 *  `python3` stubs of `ccrc-installFixture.ts` and `ccrc-updateFixture.ts` hand
 *  exactly these to the real interpreter and refuse every other `-c`, so a
 *  new `python3 -c` on the install path is seen, not silently run.
 *  `macos-platform.test.ts` pins the first against `_plat_ln_swap`'s argv
 *  with its own `PY` (W6 Task 1). */
export const DARWIN_PYTHON3_PROGRAMS = [
  'import os, sys; os.replace(sys.argv[1], sys.argv[2])',
  'import os',
] as const;

/** The one `python3 -IS -c` program the install path runs on EVERY platform
 *  (D-3696): the interpreter names its own canonical path, which
 *  `_inst_entry_python` (`ccd/ccrc`) and `install_ccd_pair` (`deploy/deploy.sh`)
 *  render into ccd's launcher shebang. Every later call goes to THAT path
 *  directly, never through a PATH stub. Spelled byte-for-byte as both files
 *  spell it; `ccd-child-reclaim-entry.test.ts` pins the agreement. */
export const ENTRY_PYTHON3_PROGRAM = 'import os,sys;sys.stdout.write(os.path.realpath(sys.executable))';

/** The stubs' `-c` arm: sh lines, empty when `real` (a resolved python3) is
 *  empty. The Darwin programs pass through on `-c`; the entry program on
 *  `-IS -c`, exactly — so the interpreter it reports is the real one. */
export function python3ProgramArm(real: string): string[] {
  if (real === '') return [];
  const pats = DARWIN_PYTHON3_PROGRAMS.map((prog) => `'${prog}'`).join('|');
  return [
    `if [ "$1" = "-c" ]; then case "$2" in ${pats}) exec '${real}' "$@" ;; esac; fi`,
    `if [ "$1" = "-IS" ] && [ "$2" = "-c" ] && [ "$3" = '${ENTRY_PYTHON3_PROGRAM}' ] && [ "$#" = 3 ]; then exec '${real}' "$@"; fi`,
  ];
}

/** The service manager binary a fixture must stub on this platform. */
export const MANAGER_BIN = IS_DARWIN ? 'launchctl' : 'systemctl';

/** The directory this platform's manager reads job files from, relative to a
 *  fixture `$HOME`. Spelled here so a fixture that plants one does not have
 *  to know which platform it is on. */
export const UNIT_DIR_REL = IS_DARWIN ? 'Library/LaunchAgents' : '.config/systemd/user';

/** The on-disk file name for a unit, in this platform's spelling.
 *  `ccrc.service` -> `ccrc.service` on Linux, `app.ccrc.ccrc.plist` on macOS.
 *  Mirrors `_dr_unit_file` in ccd/ccrc-doctor-checks; `macos-platform.test.ts`
 *  pins the two against each other. */
export function unitFileName(unit: string): string {
  if (!IS_DARWIN) return unit;
  const base = unit.replace(/\.service$/, '');
  const label = base.startsWith('claude-session@')
    ? `app.ccrc.session.${base.slice('claude-session@'.length)}`
    : `app.ccrc.${base}`;
  return `${label}.plist`;
}

/** One manager call, in systemd's vocabulary, whatever this platform issued.
 *
 *  ONLY THE UNAMBIGUOUS VERBS ARE TRANSLATED, and that limit is the point.
 *  `disable --now` is `bootout` + `disable`, `enable --now` is `enable` +
 *  `bootstrap` + `kickstart`, and both map cleanly. `reset-failed` does NOT:
 *  on launchd it removes a stamp and issues no call at all, so a sequence
 *  containing it cannot be reconstructed from an argv log. A test asserting
 *  THAT sequence is asserting a systemd property and belongs behind
 *  `itLinux`, with a Darwin sibling of its own — normalising it here would
 *  have to invent an event that does not happen.
 *
 *  Lines that are not manager calls pass through untouched, so a harness that
 *  records tmux and stamps alongside them keeps them. */
export function asManagerCalls(lines: string[]): string[] {
  if (!IS_DARWIN) return lines;

  /** `<verb, label>` for a launchctl line, or null when it is not one. */
  const parse = (l: string): { verb: string; label: string } | null => {
    const m = /^launchctl (\S+)\s+(.*)$/.exec(l);
    if (!m) return null;
    const verb = m[1] ?? '';
    // `bootstrap` takes `<domain> <plist-path>`; every other verb takes
    // `<domain>/<label>`. The label is the last word either way, once its
    // directory and `.plist` are stripped.
    const target = (m[2] ?? '').trim().split(/\s+/).pop() ?? '';
    return { verb, label: target.replace(/\.plist$/, '').replace(/^.*\//, '') };
  };

  const unitOf = (label: string): string => (label.startsWith('app.ccrc.session.')
    ? `claude-session@${label.slice('app.ccrc.session.'.length)}`
    : `${label.replace(/^app\.ccrc\./, '')}.service`);

  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const cur = parse(lines[i] ?? '');
    if (cur === null) { out.push(lines[i] ?? ''); continue; }
    const next = parse(lines[i + 1] ?? '');
    const sameLabel = next !== null && next.label === cur.label;
    const unit = unitOf(cur.label);

    // ONE INTENT PER LINE, and which intent a launchctl verb carries depends
    // on the verb BESIDE it — `_svc_stop` boots a job out and stops there,
    // while `_svc_disable_now` boots it out and then disables it. Reading each
    // line alone cannot tell `stop` from `disable --now`, which is why this
    // looks at its neighbour.
    if (cur.verb === 'bootout') {
      if (sameLabel && next.verb === 'disable') { out.push(`systemctl --user disable --now ${unit}`); i += 1; }
      else out.push(`systemctl --user stop ${unit}`);
      continue;
    }
    if (cur.verb === 'enable' && sameLabel && next.verb === 'bootstrap') {
      out.push(`systemctl --user enable --now ${unit}`);
      i += 1;                                     // the bootstrap
      if (parse(lines[i + 1] ?? '')?.verb === 'kickstart') i += 1;
      continue;
    }
    if (cur.verb === 'bootstrap') {
      out.push(`systemctl --user start ${unit}`);
      if (parse(lines[i + 1] ?? '')?.verb === 'kickstart') i += 1;
      continue;
    }
    if (cur.verb === 'kickstart') { out.push(`systemctl --user restart ${unit}`); continue; }
    // `enable`/`disable` on their own are boot-persistence only, and `print`
    // is a probe: neither is an intent a systemd argv assertion names.
  }
  return out;
}

/** A claim that the two userlands behave DIFFERENTLY — and the way to make one.
 *
 *  D-2765. A case written as `itDarwin('BSD: it still ends a child that IGNORES
 *  SIGTERM')` red on macOS and was reported as a BSD fact. It was UNIVERSAL:
 *  Linux behaved identically, and the control that would have said so was never
 *  written. Note what could NOT have caught it — the file already had `itLinux`
 *  cases, and so did the same `describe`. A scan for "this file tests both
 *  platforms" would have passed it. Only requiring the two arms of ONE CLAIM
 *  together can, which is what this does: TypeScript refuses a missing key.
 *
 *  Use it whenever the point is that one platform differs from the other. Where
 *  a platform genuinely has no counterpart — an input only it can produce, a
 *  binary only it ships — say so with a `PLATFORM-ONLY:` comment above the bare
 *  `itDarwin`/`itLinux`, which `macos-platform.test.ts` requires and reads. The
 *  two escapes are deliberate: the mechanism is meant to force a DECISION about
 *  the other platform, not to manufacture a symmetry that is not there. */
export function platformContrast(
  subject: string,
  arms: {
    darwin: [says: string, test: () => void | Promise<void>],
    linux: [says: string, test: () => void | Promise<void>],
  },
): void {
  itDarwin(`${subject} — ${arms.darwin[0]}`, arms.darwin[1]);
  itLinux(`${subject} — ${arms.linux[0]}`, arms.linux[1]);
}
