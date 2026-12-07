# ccd-entry-install.py — renders, self-tests and publishes the direct-entry PAIR
# (reclaim-entry-safety, D-3696): the Bash body at ~/.local/libexec/ccrc/ccd
# and the Python launcher at ~/.local/bin/ccd rendered from ccd/ccd-entry.py.
#
# ONE program for both install lanes — `ccrc install`/`ccrc update`
# (`_inst_ccd_pair` in ccd/ccrc) and the fallback deploy (deploy/deploy.sh, on
# the destination box) — so neither lane can grow its own idea of what a
# complete pair is. It runs FROM THE SHIPPED TREE, never from PATH, and only
# under the box's own canonical python3 in isolated mode:
#
#     <canonical python3> -IS <tree>/ccd/ccd-entry-install.py check
#     <canonical python3> -IS <tree>/ccd/ccd-entry-install.py install <tree> <home>
#
# `check` is the preflight a lane runs BEFORE it mutates anything: this
# interpreter is Python 3, isolated, environment-free, user-site-free and
# site-free, and the path its shebang will name (`shebang_path`: the PATH
# python3 when it IS this interpreter, else its canonical path — D-3698) can be
# a shebang (absolute, no whitespace or line break, the whole line within
# SHEBANG_MAX bytes). It prints that path.
#
# `install` re-checks all of that, then: renders the launcher with that same
# shebang path — the PATH python3's spelling when it resolves to this
# interpreter, else the canonical path (D-3698) — and the body's SHA-256
# (placeholder census before and after, compiled in memory, no bytecode
# written); asks every refusal a destination or the layout can raise BEFORE it
# creates, repairs or stages anything; stages each changed half as a sibling
# temporary of its destination; runs the launcher-to-be through the kernel in a
# throwaway copy of the final layout and requires its isolated flags record —
# on every run, a converged one included; and only then repairs a half whose
# bytes are right and whose mode is not, and publishes the body FIRST and the
# launcher LAST, each by one rename whose destination entry is inspected
# without following it beforehand and re-measured afterwards. A half already
# carrying the exact bytes and mode is left alone, so a converged box rewrites
# nothing.
#
# EXIT STATUS: 0 the pair is in place (published or already converged); 1
# refused, and no active file moved — neither half was replaced. That is all
# exit 1 proves: by the self-test, `~/.local/bin` and `~/.local/libexec/ccrc`
# may already have been created and this installer's own leftovers swept, and
# a refusal after it can follow an in-place mode repair of either half; 2 a
# half moved and the run failed before it reported a verified pair, and stderr
# names what moved and the state it left. A half whose re-measurement after its
# rename failed is UNVERIFIED: what stands there may start ccd or refuse. When
# the body moved and the launcher did not, and the launcher is not proved to
# carry this run's bytes and mode, what stands at ~/.local/bin/ccd may refuse
# every start (by digest, when it is an earlier launcher) or run an entry this
# run never verified. When every half that moved re-measured and the launcher
# carries what this run self-tested, only the run's own report failed after
# that (a closed stdout) and the pair stands as staged. Every way, a re-run
# converges the pair. No rollback is attempted across the two directories.
#
# A FAILING RUN KEEPS ITS STATUS. Once its stderr is written, an exit-1 or
# exit-2 run points fd 1 at /dev/null (`quiet_stdout`), so a report still
# buffered for a stdout whose reader has gone cannot fail Python's shutdown
# flush a second time — which would replace the status with 120.
#
# THE LIBRARY (D-6913, GitHub #1279). The body loads one more file,
# `lib/disk-retention.sh`, from the `lib/` directory beside it, and pins that
# file's SHA-256 in its own text (`__CCD_LIB_SHA256`). Like the body's stamp,
# the pin is written HERE, at install time, never committed: the committed
# line is the fixed placeholder `__CCD_LIB_SHA256=stamp-at-install`, and
# `render_lib_pin` writes the digest of the library this run publishes into
# the body BEFORE `stamp_body` stamps it, so the stamp (and the launcher's
# digest of the stamped bytes) covers the pin. The body skips its check only
# when BOTH placeholders still stand (a source checkout), which no body
# installed here can be. `install` publishes the library FIRST, by the same
# stage-and-rename as the body, and refuses a tree whose rendered pin is not
# the library it publishes BEFORE anything moves: a body published
# ahead of a library it cannot verify would refuse every ccd start. A body that
# stands from before the library existed does not read it, so publishing it first
# changes nothing for a ccd start until the new body lands. A standing body that
# already loads a library pins ITS digest: once a different library is renamed in,
# that body refuses every start (lib-digest) until the new body lands, so a run
# that stops between the two leaves ccd refusing until a re-run converges the pair
# or the previous library is restored (ccrc update's backup carries it as
# ccd-lib-disk-retention.sh).
#
# THE SECOND LIBRARY (D-7463): `lib/train-proof.sh`, the train proof, beside
# the first and treated exactly as it is: pinned in the body's text
# (`__CCD_LIB_TRAIN_SHA256`, one placeholder line, rendered here by
# `render_lib_pin`), held to the same one-newline, no-NUL shape, staged beside
# the first in `lib/` and renamed right after it, before the body (ccrc
# update's backup carries it as ccd-lib-train-proof.sh).
#
# THE THIRD LIBRARY (wave 5): `lib/delegation-lease.sh`, the delegation lease, is the second's twin in every respect:
# pinned as `__CCD_LIB_LEASE_SHA256`, rendered by `render_lib_pin`, held to the same shape, staged in `lib/` and renamed right
# after the second, before the body (the updater's backup carries it as ccd-lib-delegation-lease.sh).
#
# THE FOURTH LIBRARY (the Overlord's pool set): `lib/pool-set.sh` is the third's twin in every respect: pinned as
# `__CCD_LIB_POOLSET_SHA256`, rendered by `render_lib_pin`, held to the same shape, staged in `lib/` and renamed right
# after the third, before the body (the updater's backup carries it as ccd-lib-pool-set.sh).
#
# THE FIFTH LIBRARY (the Overlord's ccd arms): `lib/long-lived.sh` is the fourth's twin in every respect: pinned as
# `__CCD_LIB_LONGLIVED_SHA256`, rendered by `render_lib_pin`, held to the same shape, staged in `lib/` and renamed right
# after the fourth, before the body (the updater's backup carries it as ccd-lib-long-lived.sh).
#
# THE SIXTH LIBRARY (the Overlord's door process): `lib/door.sh` is the fifth's twin in every respect: pinned as
# `__CCD_LIB_DOOR_SHA256`, rendered by `render_lib_pin`, held to the same shape, staged in `lib/` and renamed right
# after the fifth, before the body (the updater's backup carries it as ccd-lib-door.sh).
#
# THE SEVENTH LIBRARY (the model-class Anthropic arm): `lib/model-aliases.sh` is the sixth's twin in every respect: pinned as
# `__CCD_LIB_ALIASES_SHA256`, rendered by `render_lib_pin`, held to the same shape, staged in `lib/` and renamed right
# after the sixth, before the body (the updater's backup carries it as ccd-lib-model-aliases.sh).
#
# THE EIGHTH LIBRARY (the private Node): `lib/private-node.sh` is the seventh's twin in every respect: pinned as
# `__CCD_LIB_PRIVATENODE_SHA256`, rendered by `render_lib_pin`, held to the same shape, staged in `lib/` (slot .7) and renamed
# right after the seventh, before the body (the updater's backup carries it as ccd-lib-private-node.sh).
#
# The library HALF also holds the docs redactor (D-7077, OA-C11 (a)):
# `shared/redact.mjs` and `shared/redact-cli.mjs`, published into `shared/`
# beside the body and pinned by digest in its text like the library
# (`__CCD_REDACT_SHA256`, `__CCD_REDACT_CLI_SHA256`, each rendered from exactly
# one placeholder line, or the install refuses before anything moves). The
# half's three files are staged together and renamed in the order
# shared/redact.mjs, shared/redact-cli.mjs, door-process.mjs, ccrc-second-names, lib/disk-retention.sh,
# lib/train-proof.sh, lib/delegation-lease.sh, lib/pool-set.sh, lib/long-lived.sh, lib/door.sh, lib/model-aliases.sh, lib/private-node.sh, before the body; a failure after any of them moved is the
# library half's failure.
#
# THE DOOR PROGRAM (the Overlord's door process, plan question 2): `ccd/door-process.mjs`, a Node ESM program that is NOT a
# bash library and NOT a launcher, is the half's third redactor-style file: published at ~/.local/libexec/ccrc/door-process.mjs
# beside the body (mode 644, never on PATH), pinned by digest in the body (`__CCD_DOOR_SHA256`, rendered from exactly one
# placeholder line, or the install refuses before anything moves) from the very bytes this run installs. It is read as the
# redactor is (read_regular, no newline rule), staged in the libexec directory in its own slot, and renamed right after
# shared/redact-cli.mjs, before lib/disk-retention.sh and the body; the updater's backup carries it as ccd-door-process.mjs.
#
# THE NAME DECIDER (the rebrand to Overlord, phase 3, the text: install-decider-beside-body): `ccd/ccrc-second-names`, the
# one script that says whether `ovd` and `overlord` are this box's own links, is published beside the body at
# ~/.local/libexec/ccrc/ccrc-second-names (mode 644: the body runs it with `$BASH`, never by its own mode), so the installed
# body's `_ccd_names` finds it beside its own file, as a body run from a tree does, and names the proved command in its
# remedies. It rides the library half, staged in the libexec directory in its own slot and renamed right after the door
# program, before the body. It is NOT pinned, unlike every file above, and that is legitimately different: the body runs it
# only on a path that prints a remedy, bounded, and keeps only an answer that is one plain `[a-z-]` word, so the worst a
# changed or missing decider can do is print the old name; a pin would turn that into a refusal of every ccd start
# (lib-digest) for a file that decides nothing. `ccrc-settings.sh`, which the body sources from beside it after a file test
# alone, is the precedent (`_inst_bins` places it with one atomic copy). For the same reason it is OPTIONAL: a tree that
# does not carry it (one from before the second names, or a fixture) places none and leaves whatever stands, and a body
# with no decider beside it prints the old names. The updater's backup carries it as ccd-second-names.
#
# The library must end in exactly one newline and carry no NUL byte. The body
# hashes the file as bash reads it (`$(<file)` drops NULs and every trailing
# newline; the body adds one back), while this publisher hashes the raw bytes:
# only such a file reads as the same bytes to both, so any other file is
# refused here before anything moves.
#
# STANDARD LIBRARY ONLY. Nothing here trusts the environment: `-I` already
# ignores every PYTHON* variable, and the paths it writes come from argv.
import sys

sys.dont_write_bytecode = True

import hashlib  # noqa: E402
import os  # noqa: E402
import re  # noqa: E402
import shutil  # noqa: E402
import stat  # noqa: E402
import subprocess  # noqa: E402
import tempfile  # noqa: E402

# The whole first line, `#!<python> -IS`, without its newline. 127 is the bound
# Linux kernels before 5.1 enforced (BINPRM_BUF_SIZE 128, newline included),
# well under 5.1+'s 256 and Darwin's 512 — the conservative bound that holds on
# every supported kernel.
SHEBANG_MAX = 127
SHEBANG_FLAGS = ' -IS'

LIB_PIN = re.compile(rb'^__CCD_LIB_SHA256=([0-9a-f]{64})$', re.M)
LIB_PIN_PLACEHOLDER = re.compile(rb'^__CCD_LIB_SHA256=stamp-at-install$', re.M)
TRAIN_LIB_PIN = re.compile(rb'^__CCD_LIB_TRAIN_SHA256=([0-9a-f]{64})$', re.M)
TRAIN_LIB_PIN_PLACEHOLDER = re.compile(rb'^__CCD_LIB_TRAIN_SHA256=stamp-at-install$', re.M)
LEASE_LIB_PIN = re.compile(rb'^__CCD_LIB_LEASE_SHA256=([0-9a-f]{64})$', re.M)
LEASE_LIB_PIN_PLACEHOLDER = re.compile(rb'^__CCD_LIB_LEASE_SHA256=stamp-at-install$', re.M)
POOLSET_LIB_PIN = re.compile(rb'^__CCD_LIB_POOLSET_SHA256=([0-9a-f]{64})$', re.M)
POOLSET_LIB_PIN_PLACEHOLDER = re.compile(rb'^__CCD_LIB_POOLSET_SHA256=stamp-at-install$', re.M)
LONGLIVED_LIB_PIN = re.compile(rb'^__CCD_LIB_LONGLIVED_SHA256=([0-9a-f]{64})$', re.M)
LONGLIVED_LIB_PIN_PLACEHOLDER = re.compile(rb'^__CCD_LIB_LONGLIVED_SHA256=stamp-at-install$', re.M)
DOOR_LIB_PIN = re.compile(rb'^__CCD_LIB_DOOR_SHA256=([0-9a-f]{64})$', re.M)
DOOR_LIB_PIN_PLACEHOLDER = re.compile(rb'^__CCD_LIB_DOOR_SHA256=stamp-at-install$', re.M)
ALIASES_LIB_PIN = re.compile(rb'^__CCD_LIB_ALIASES_SHA256=([0-9a-f]{64})$', re.M)
ALIASES_LIB_PIN_PLACEHOLDER = re.compile(rb'^__CCD_LIB_ALIASES_SHA256=stamp-at-install$', re.M)
PRIVATENODE_LIB_PIN = re.compile(rb'^__CCD_LIB_PRIVATENODE_SHA256=([0-9a-f]{64})$', re.M)
PRIVATENODE_LIB_PIN_PLACEHOLDER = re.compile(rb'^__CCD_LIB_PRIVATENODE_SHA256=stamp-at-install$', re.M)
REDACT_PINS = ('__CCD_REDACT_SHA256', '__CCD_REDACT_CLI_SHA256', '__CCD_DOOR_SHA256')
PLACEHOLDER_PYTHON = '@CCRC_' + 'PYTHON3@'
PLACEHOLDER_DIGEST = '@CCRC_' + 'CCD_SHA256@'
RESIDUE = re.compile(r'@CCRC_[A-Z0-9_]+@')

STAGE_PREFIX = '.ccd.ccrc-stage.'
STAGE_RE = re.compile(r'^\.ccd\.ccrc-stage\.[0-9]+(?:\.[1234567])?$')
SELFTEST_PREFIX = '.ccd-selftest.'
SELFTEST_RE = re.compile(r'^\.ccd-selftest\.[A-Za-z0-9_]+$')

SELFTEST_ARGV = '--ccrc-entry-self-test'
SELFTEST_WANT = b'ccd-entry-self-test 3 1 1 1 1\n'
SELFTEST_TIMEOUT_S = 30

BODY_MODE = 0o644
ENTRY_MODE = 0o755

# THE PAIR'S PATHS, NAMED ONCE: the two sources relative to <tree>, the two
# destinations relative to <home>. `install` uses these four lines and nothing
# else, and server/test/install-census.test.ts reads exactly these four lines to
# derive what this program places — so a fifth spelling anywhere is a drift that
# census cannot see.
BODY_SOURCE = 'ccd/ccd'
TEMPLATE_SOURCE = 'ccd/ccd-entry.py'
ENTRY_DEST = '.local/bin/ccd'
BODY_DEST = '.local/libexec/ccrc/ccd'
LIB_SOURCE = 'ccd/lib/disk-retention.sh'
LIB_DEST = '.local/libexec/ccrc/lib/disk-retention.sh'
TRAIN_LIB_SOURCE = 'ccd/lib/train-proof.sh'
TRAIN_LIB_DEST = '.local/libexec/ccrc/lib/train-proof.sh'
LEASE_LIB_SOURCE = 'ccd/lib/delegation-lease.sh'
LEASE_LIB_DEST = '.local/libexec/ccrc/lib/delegation-lease.sh'
POOLSET_LIB_SOURCE = 'ccd/lib/pool-set.sh'
POOLSET_LIB_DEST = '.local/libexec/ccrc/lib/pool-set.sh'
LONGLIVED_LIB_SOURCE = 'ccd/lib/long-lived.sh'
LONGLIVED_LIB_DEST = '.local/libexec/ccrc/lib/long-lived.sh'
DOOR_LIB_SOURCE = 'ccd/lib/door.sh'
DOOR_LIB_DEST = '.local/libexec/ccrc/lib/door.sh'
ALIASES_LIB_SOURCE = 'ccd/lib/model-aliases.sh'
ALIASES_LIB_DEST = '.local/libexec/ccrc/lib/model-aliases.sh'
PRIVATENODE_LIB_SOURCE = 'ccd/lib/private-node.sh'
PRIVATENODE_LIB_DEST = '.local/libexec/ccrc/lib/private-node.sh'
REDACT_SOURCE = 'shared/redact.mjs'
REDACT_DEST = '.local/libexec/ccrc/shared/redact.mjs'
REDACT_CLI_SOURCE = 'shared/redact-cli.mjs'
REDACT_CLI_DEST = '.local/libexec/ccrc/shared/redact-cli.mjs'
DOOR_PROG_SOURCE = 'ccd/door-process.mjs'
DOOR_PROG_DEST = '.local/libexec/ccrc/door-process.mjs'
DECIDER_SOURCE = 'ccd/ccrc-second-names'
DECIDER_DEST = '.local/libexec/ccrc/ccrc-second-names'


# THE BODY'S PROVENANCE STAMP IS WRITTEN HERE, AT INSTALL TIME, NEVER COMMITTED.
# `shared/mark.mjs` defines the marker (`# ccrc:generated 1 sha256=<hex>`: line 2
# after a shebang, the sha256 of the text WITHOUT that line). ccd/ccd used to
# carry it committed, and since every edit to the file changes it, line 2
# conflicted in 85 of the 98 conflicted absorptions measured in 30 days. The
# committed file now holds one fixed placeholder line there; `stamp_body` swaps
# the marker in for it, in place, so the installed copy has the committed copy's
# line numbers. The launcher's digest is taken over the STAMPED bytes, so the
# integrity chain is the same one as before: the digest rendered into the
# launcher covers the marker too, and the marker covers the rest. A body with no
# placeholder (a fixture) or a legacy stamp is handled by the same rule:
# whatever sits at the marker position that is a placeholder or a marker is
# replaced, else the marker is inserted - byte for byte what markGenerated writes.
# server/test/ccd-install-stamp.test.ts pins this against shared/mark.mjs.
MARKER_PREFIX = b'# ccrc:generated 1 sha256='
MARKER_LINE = re.compile(rb'# ccrc:generated 1 sha256=[0-9a-f]{64}')
STAMP_PLACEHOLDER = '# ccrc:stamp-at-install \u2014 written into the installed copy by ccd/ccd-entry-install.py; never committed'.encode('utf-8')


def stamp_body(data):
    lines = data.split(b'\n')
    idx = 1 if lines[0].startswith(b'#!') else 0
    if idx < len(lines) and (lines[idx] == STAMP_PLACEHOLDER or MARKER_LINE.fullmatch(lines[idx])):
        del lines[idx]
    lines.insert(idx, MARKER_PREFIX + hashlib.sha256(b'\n'.join(lines)).hexdigest().encode('ascii'))
    return b'\n'.join(lines)


def render_lib_pin(data, lib_digest, placeholder=LIB_PIN_PLACEHOLDER, name=b'__CCD_LIB_SHA256'):
    """The body with every pin placeholder line replaced, in place, by the library's digest (THE LIBRARY, above).
    `install` then requires exactly one pin, naming the library it publishes; this only renders."""
    return placeholder.sub(name + b'=' + lib_digest.encode('ascii'), data)


def read_lib(tree, source):
    """A library's bytes from the tree, refused unless they end in exactly one newline and hold no NUL (THE LIBRARY)."""
    data = read_regular(os.path.join(tree, *source.split('/')))
    if b'\0' in data or not data.endswith(b'\n') or data.endswith(b'\n\n'):
        raise Refused('%s must end in exactly one newline and contain no NUL byte: the body hashes the file as bash reads it,'
                      ' which drops NULs and trailing newlines, so any other file is one the body would refuse; fix the file'
                      ' in the source tree' % source)
    return data


def render_redact_pins(data, digests):
    """The body with each redactor pin's ONE placeholder line replaced by its file's digest (THE LIBRARY, above). A body
    without exactly one placeholder line of a pin refuses, before anything moves."""
    for name, digest in zip(REDACT_PINS, digests):
        line = re.compile(rb'^' + name.encode('ascii') + rb'=stamp-at-install$', re.M)
        n = len(line.findall(data))
        if n != 1:
            raise Refused('%s carries %d `%s=stamp-at-install` line(s), not exactly one: the body pins the redactor it'
                          ' is installed with, and this install renders that one line' % (BODY_SOURCE, n, name))
        data = line.sub(name.encode('ascii') + b'=' + digest.encode('ascii'), data)
    return data


class Refused(Exception):
    pass


def say(msg):
    sys.stdout.write('install: ccd: %s\n' % msg)
    sys.stdout.flush()


def quiet_stdout():
    """Points fd 1 at /dev/null once a failing run has written its stderr.
    A report written to a stdout whose reader has gone (`ccrc install | head`)
    fails its flush and STAYS BUFFERED; the interpreter flushes stdout again at
    shutdown, fails again, and exits 120 in place of the status this run
    returned — which the lanes would read as a status they do not know. This is
    the Python documentation's own remedy for a BrokenPipeError (the `signal`
    module's note on SIGPIPE). Pending text is offered to a live stdout first.
    Failing to do any of it changes nothing: the run's status stands."""
    try:
        sys.stdout.flush()
    except Exception:
        pass
    try:
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
    except Exception:
        pass


def check_interpreter():
    """This interpreter's own canonical path, after proving it can be the
    launcher's shebang. Raises Refused naming the first property that fails."""
    f = sys.flags
    if sys.version_info[0] != 3:
        raise Refused('python3 reports Python %d, not 3' % sys.version_info[0])
    if not (f.isolated == 1 and f.ignore_environment == 1 and f.no_user_site == 1 and f.no_site == 1):
        raise Refused('this interpreter did not run isolated (-IS): isolated=%d ignore_environment=%d'
                      ' no_user_site=%d no_site=%d' % (f.isolated, f.ignore_environment, f.no_user_site, f.no_site))
    exe = sys.executable
    if not exe:
        raise Refused('this interpreter cannot name its own executable')
    chosen = shebang_path(os.path.realpath(exe))
    check_shebang_path(chosen)
    return chosen


def shebang_path(canon):
    """The interpreter path the launcher's shebang names (D-3698): the first
    `python3` on PATH, spelled as PATH spells it, when it resolves to THIS
    interpreter — the one that just proved -IS — so an upgrade that repoints
    that path (Homebrew's Cellar, an Ubuntu release's python3.N) moves the
    launcher with it rather than stranding every ccd start on a deleted file.
    A PATH python3 that is anything else (a shim script, another interpreter)
    is not what was probed, so the canonical path is named instead."""
    for d in os.environ.get('PATH', '').split(os.pathsep):
        if not d or not os.path.isabs(d):
            continue
        cand = os.path.join(d, 'python3')
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            if os.path.realpath(cand) != canon:
                return canon
            # Render the spelling that was COMPARED. `normpath` only tidies it,
            # and only when the tidy form still resolves to this interpreter:
            # it folds `<link>/..` lexically, which can name a different file
            # (review 216, F11).
            tidy = os.path.normpath(cand)
            return tidy if os.path.realpath(tidy) == canon else cand
    return canon


def check_shebang_path(canon):
    if not os.path.isabs(canon):
        raise Refused('the interpreter path %r is not absolute' % canon)
    if any(c.isspace() for c in canon):
        raise Refused('the interpreter path %r contains whitespace or a line break, which no shebang can carry'
                      % canon)
    try:
        line = ('#!' + canon + SHEBANG_FLAGS).encode('utf-8', 'strict')
    except UnicodeEncodeError:
        raise Refused('the interpreter path %r cannot be encoded into a shebang' % canon)
    if len(line) > SHEBANG_MAX:
        raise Refused('the shebang for %s is %d bytes, over the %d every supported kernel reads'
                      % (canon, len(line), SHEBANG_MAX))


def render(template, python, digest):
    for p in (PLACEHOLDER_PYTHON, PLACEHOLDER_DIGEST):
        n = template.count(p)
        if n != 1:
            raise Refused('the launcher template carries %d copies of %s, not exactly one' % (n, p))
    out = template.replace(PLACEHOLDER_PYTHON, python).replace(PLACEHOLDER_DIGEST, digest)
    if RESIDUE.search(out):
        raise Refused('the rendered launcher still carries a placeholder')
    if out.split('\n', 1)[0] != '#!' + python + SHEBANG_FLAGS:
        raise Refused('the rendered launcher does not open with #!%s%s' % (python, SHEBANG_FLAGS))
    try:
        compile(out, '<ccd direct entry>', 'exec', dont_inherit=True)
    except SyntaxError as e:
        raise Refused('the rendered launcher does not compile: %s' % e)
    return out.encode('utf-8')


def read_regular(path):
    """The bytes of a regular file reached WITHOUT following a final link."""
    fd = os.open(path, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_CLOEXEC', 0)
                 | getattr(os, 'O_NONBLOCK', 0))
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise Refused('%s is not a regular file' % path)
        chunks = []
        while True:
            c = os.read(fd, 1 << 16)
            if not c:
                break
            chunks.append(c)
        return b''.join(chunks)
    finally:
        os.close(fd)


def converged(dest, data, mode):
    """'same' when dest is already a regular file of these bytes and this mode;
    'mode' when only its mode differs; 'differ' otherwise. It only READS: a
    mode is repaired by `repair_mode`, after every refusal and the self-test."""
    try:
        st = os.lstat(dest)
    except FileNotFoundError:
        return 'differ'
    if not stat.S_ISREG(st.st_mode):
        return 'differ'
    try:
        if read_regular(dest) != data:
            return 'differ'
    except (OSError, Refused):
        return 'differ'
    return 'same' if stat.S_IMODE(st.st_mode) == mode else 'mode'


def repair_mode(dest, mode):
    """A half whose bytes are the shipped ones and whose mode is not: repaired
    IN PLACE through a non-following descriptor, never by rewriting the file."""
    fd = os.open(dest, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_CLOEXEC', 0) | getattr(os, 'O_NONBLOCK', 0))
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise Refused('%s stopped being a regular file before its mode could be repaired' % dest)
        os.fchmod(fd, mode)
    finally:
        os.close(fd)


def say_repaired(dest, mode):
    """The report of `repair_mode`, said by its caller AFTER it records the
    repair, so a report that fails is told apart from a repair that did."""
    say('%s: mode repaired to %o (its bytes were already the shipped ones)' % (dest, mode))


def destination_kind(dest):
    """What stands at dest, asked without following it: 'absent', 'file',
    'link-to-file', 'dangling-link' — each replaceable by one rename — or
    raises Refused for a directory, a link to one, or anything else."""
    try:
        st = os.lstat(dest)
    except FileNotFoundError:
        return 'absent'
    if stat.S_ISREG(st.st_mode):
        return 'file'
    if stat.S_ISDIR(st.st_mode):
        raise Refused('%s is a directory — refusing to move the new file into it' % dest)
    if stat.S_ISLNK(st.st_mode):
        try:
            target = os.stat(dest)
        except FileNotFoundError:
            return 'dangling-link'
        except OSError as e:
            raise Refused('%s is a link whose target cannot be examined: %s' % (dest, e.strerror))
        if stat.S_ISDIR(target.st_mode):
            raise Refused('%s is a link to a directory — refusing to move the new file into it' % dest)
        if stat.S_ISREG(target.st_mode):
            return 'link-to-file'
        raise Refused('%s is a link to something that is not a regular file' % dest)
    raise Refused('%s is neither a regular file nor a link (mode %o)' % (dest, st.st_mode))


def launcher_body_for(entry):
    """The body path ccd-entry.py's `body_path()` derives when started as
    `entry`: its canonical path when that carries the installed layout, else
    the path it was started by (a symlinked ~/.local or ~/.local/bin, D-3699);
    None when neither does."""
    entry_suffix = '/' + ENTRY_DEST
    body_suffix = '/' + BODY_DEST
    given = os.path.abspath(entry)
    for p in (os.path.realpath(given), given):
        if p.endswith(entry_suffix):
            return p[:-len(entry_suffix)] + body_suffix
    return None


def stage(directory, data, mode, slot=''):
    path = os.path.join(directory, STAGE_PREFIX + str(os.getpid()) + slot)
    try:
        os.unlink(path)
    except FileNotFoundError:
        pass
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0)
                 | getattr(os, 'O_CLOEXEC', 0), mode)
    try:
        view = memoryview(data)
        while view:
            n = os.write(fd, view)
            view = view[n:]
        os.fchmod(fd, mode)
        os.fsync(fd)
    finally:
        os.close(fd)
    return path


def postcondition(dest, data, mode, label):
    """The exact destination entry, re-measured after its rename: a regular
    file — not a link — of the staged mode and bytes."""
    st = os.lstat(dest)
    if not stat.S_ISREG(st.st_mode) or stat.S_IMODE(st.st_mode) != mode or read_regular(dest) != data:
        raise Refused('after publishing the %s, %s is not the regular file of mode %o just staged' % (label, dest, mode))


def self_test(home, launcher_src, body_src, live=()):
    """The launcher-to-be, executed by the KERNEL through its shebang, from a
    throwaway copy of the final layout (<tmp>/.local/bin/ccd beside
    <tmp>/.local/libexec/ccrc/ccd): it must derive that body, match its
    digest, and print its isolated-flags record — without starting Bash. A
    staged half is hard-linked (the very file that will be renamed); a LIVE
    half (`live` names it) is copied at the mode it will have once repaired,
    so the test never touches a live file and never fails on a mode the run
    is about to fix."""
    local = os.path.join(home, '.local')
    tmp = tempfile.mkdtemp(prefix=SELFTEST_PREFIX, dir=local)
    try:
        entry = os.path.join(tmp, '.local', 'bin', 'ccd')
        body = os.path.join(tmp, '.local', 'libexec', 'ccrc', 'ccd')
        os.makedirs(os.path.dirname(entry))
        os.makedirs(os.path.dirname(body))
        for src, dst, mode in ((launcher_src, entry, ENTRY_MODE), (body_src, body, BODY_MODE)):
            try:
                if src in live:
                    raise OSError('a live half is copied, never linked')
                os.link(src, dst)
            except OSError:
                shutil.copyfile(src, dst)
                os.chmod(dst, mode)
        env = {'PATH': '/usr/bin:/bin', 'HOME': tmp}
        try:
            r = subprocess.run([entry, SELFTEST_ARGV], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                               stderr=subprocess.PIPE, env=env, cwd=tmp, timeout=SELFTEST_TIMEOUT_S)
        except (OSError, subprocess.SubprocessError) as e:
            raise Refused('the staged launcher could not be executed through the kernel: %s' % e)
        if r.returncode != 0 or r.stdout != SELFTEST_WANT:
            raise Refused('the staged launcher\'s kernel self-test answered rc %d %r %r — nothing was published'
                          % (r.returncode, r.stdout[:200], r.stderr[:300]))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def sweep(directory, pattern, is_dir):
    """Removes this installer's OWN leftovers from an aborted run — names it
    alone mints — and nothing else."""
    try:
        names = os.listdir(directory)
    except OSError:
        return
    for n in names:
        if not pattern.match(n):
            continue
        p = os.path.join(directory, n)
        try:
            st = os.lstat(p)
        except OSError:
            continue
        if is_dir and stat.S_ISDIR(st.st_mode):
            shutil.rmtree(p, ignore_errors=True)
        elif not is_dir and stat.S_ISREG(st.st_mode):
            try:
                os.unlink(p)
            except OSError:
                pass


def install(tree, home):
    python = check_interpreter()
    lib_data = read_lib(tree, LIB_SOURCE)
    lib_digest = hashlib.sha256(lib_data).hexdigest()
    train_data = read_lib(tree, TRAIN_LIB_SOURCE)
    train_digest = hashlib.sha256(train_data).hexdigest()
    lease_data = read_lib(tree, LEASE_LIB_SOURCE)
    lease_digest = hashlib.sha256(lease_data).hexdigest()
    poolset_data = read_lib(tree, POOLSET_LIB_SOURCE)
    poolset_digest = hashlib.sha256(poolset_data).hexdigest()
    longlived_data = read_lib(tree, LONGLIVED_LIB_SOURCE)
    longlived_digest = hashlib.sha256(longlived_data).hexdigest()
    door_data = read_lib(tree, DOOR_LIB_SOURCE)
    door_digest = hashlib.sha256(door_data).hexdigest()
    aliases_data = read_lib(tree, ALIASES_LIB_SOURCE)
    aliases_digest = hashlib.sha256(aliases_data).hexdigest()
    privatenode_data = read_lib(tree, PRIVATENODE_LIB_SOURCE)
    privatenode_digest = hashlib.sha256(privatenode_data).hexdigest()
    redact_data = read_regular(os.path.join(tree, *REDACT_SOURCE.split('/')))
    cli_data = read_regular(os.path.join(tree, *REDACT_CLI_SOURCE.split('/')))
    prog_data = read_regular(os.path.join(tree, *DOOR_PROG_SOURCE.split('/')))
    # Not pinned, and optional (THE NAME DECIDER, above): a tree without it places none, and the body prints the old names.
    decider_src = os.path.join(tree, *DECIDER_SOURCE.split('/'))
    decider_data = read_regular(decider_src) if os.path.lexists(decider_src) else None
    # The pins first, then the stamp over them, then the launcher's digest over all (THE LIBRARY, above).
    pinned = render_redact_pins(read_regular(os.path.join(tree, *BODY_SOURCE.split('/'))),
                                (hashlib.sha256(redact_data).hexdigest(), hashlib.sha256(cli_data).hexdigest(),
                                 hashlib.sha256(prog_data).hexdigest()))
    pinned = render_lib_pin(pinned, lib_digest)
    pins = LIB_PIN.findall(pinned)
    if len(pins) != 1 or pins[0].decode('ascii') != lib_digest:
        raise Refused('%s is not the library %s pins once rendered (%d pin line(s)): a body published ahead of a library it'
                      ' cannot verify would refuse every ccd start; %s must carry exactly one `__CCD_LIB_SHA256=stamp-at-install`'
                      ' line, which this install renders' % (LIB_SOURCE, BODY_SOURCE, len(pins), BODY_SOURCE))
    pinned = render_lib_pin(pinned, train_digest, TRAIN_LIB_PIN_PLACEHOLDER, b'__CCD_LIB_TRAIN_SHA256')
    pins = TRAIN_LIB_PIN.findall(pinned)
    if len(pins) != 1 or pins[0].decode('ascii') != train_digest:
        raise Refused('%s is not the library %s pins once rendered (%d pin line(s)): a body published ahead of a library it'
                      ' cannot verify would refuse every ccd start; %s must carry exactly one'
                      ' `__CCD_LIB_TRAIN_SHA256=stamp-at-install` line, which this install renders'
                      % (TRAIN_LIB_SOURCE, BODY_SOURCE, len(pins), BODY_SOURCE))
    pinned = render_lib_pin(pinned, lease_digest, LEASE_LIB_PIN_PLACEHOLDER, b'__CCD_LIB_LEASE_SHA256')
    pins = LEASE_LIB_PIN.findall(pinned)
    if len(pins) != 1 or pins[0].decode('ascii') != lease_digest:
        raise Refused('%s is not the library %s pins once rendered (%d pin line(s)): a body published ahead of a library it'
                      ' cannot verify would refuse every ccd start; %s must carry exactly one'
                      ' `__CCD_LIB_LEASE_SHA256=stamp-at-install` line, which this install renders'
                      % (LEASE_LIB_SOURCE, BODY_SOURCE, len(pins), BODY_SOURCE))
    pinned = render_lib_pin(pinned, poolset_digest, POOLSET_LIB_PIN_PLACEHOLDER, b'__CCD_LIB_POOLSET_SHA256')
    pins = POOLSET_LIB_PIN.findall(pinned)
    if len(pins) != 1 or pins[0].decode('ascii') != poolset_digest:
        raise Refused('%s is not the library %s pins once rendered (%d pin line(s)): a body published ahead of a library it'
                      ' cannot verify would refuse every ccd start; %s must carry exactly one'
                      ' `__CCD_LIB_POOLSET_SHA256=stamp-at-install` line, which this install renders'
                      % (POOLSET_LIB_SOURCE, BODY_SOURCE, len(pins), BODY_SOURCE))
    pinned = render_lib_pin(pinned, longlived_digest, LONGLIVED_LIB_PIN_PLACEHOLDER, b'__CCD_LIB_LONGLIVED_SHA256')
    pins = LONGLIVED_LIB_PIN.findall(pinned)
    if len(pins) != 1 or pins[0].decode('ascii') != longlived_digest:
        raise Refused('%s is not the library %s pins once rendered (%d pin line(s)): a body published ahead of a library it'
                      ' cannot verify would refuse every ccd start; %s must carry exactly one'
                      ' `__CCD_LIB_LONGLIVED_SHA256=stamp-at-install` line, which this install renders'
                      % (LONGLIVED_LIB_SOURCE, BODY_SOURCE, len(pins), BODY_SOURCE))
    pinned = render_lib_pin(pinned, door_digest, DOOR_LIB_PIN_PLACEHOLDER, b'__CCD_LIB_DOOR_SHA256')
    pins = DOOR_LIB_PIN.findall(pinned)
    if len(pins) != 1 or pins[0].decode('ascii') != door_digest:
        raise Refused('%s is not the library %s pins once rendered (%d pin line(s)): a body published ahead of a library it'
                      ' cannot verify would refuse every ccd start; %s must carry exactly one'
                      ' `__CCD_LIB_DOOR_SHA256=stamp-at-install` line, which this install renders'
                      % (DOOR_LIB_SOURCE, BODY_SOURCE, len(pins), BODY_SOURCE))
    pinned = render_lib_pin(pinned, aliases_digest, ALIASES_LIB_PIN_PLACEHOLDER, b'__CCD_LIB_ALIASES_SHA256')
    pins = ALIASES_LIB_PIN.findall(pinned)
    if len(pins) != 1 or pins[0].decode('ascii') != aliases_digest:
        raise Refused('%s is not the library %s pins once rendered (%d pin line(s)): a body published ahead of a library it'
                      ' cannot verify would refuse every ccd start; %s must carry exactly one'
                      ' `__CCD_LIB_ALIASES_SHA256=stamp-at-install` line, which this install renders'
                      % (ALIASES_LIB_SOURCE, BODY_SOURCE, len(pins), BODY_SOURCE))
    pinned = render_lib_pin(pinned, privatenode_digest, PRIVATENODE_LIB_PIN_PLACEHOLDER, b'__CCD_LIB_PRIVATENODE_SHA256')
    pins = PRIVATENODE_LIB_PIN.findall(pinned)
    if len(pins) != 1 or pins[0].decode('ascii') != privatenode_digest:
        raise Refused('%s is not the library %s pins once rendered (%d pin line(s)): a body published ahead of a library it'
                      ' cannot verify would refuse every ccd start; %s must carry exactly one'
                      ' `__CCD_LIB_PRIVATENODE_SHA256=stamp-at-install` line, which this install renders'
                      % (PRIVATENODE_LIB_SOURCE, BODY_SOURCE, len(pins), BODY_SOURCE))
    body_data = stamp_body(pinned)
    template = read_regular(os.path.join(tree, *TEMPLATE_SOURCE.split('/'))).decode('utf-8')
    digest = hashlib.sha256(body_data).hexdigest()
    entry_data = render(template, python, digest)

    entry_dest = os.path.join(home, *ENTRY_DEST.split('/'))
    body_dest = os.path.join(home, *BODY_DEST.split('/'))
    lib_dest = os.path.join(home, *LIB_DEST.split('/'))
    train_dest = os.path.join(home, *TRAIN_LIB_DEST.split('/'))
    lease_dest = os.path.join(home, *LEASE_LIB_DEST.split('/'))
    poolset_dest = os.path.join(home, *POOLSET_LIB_DEST.split('/'))
    longlived_dest = os.path.join(home, *LONGLIVED_LIB_DEST.split('/'))
    door_dest = os.path.join(home, *DOOR_LIB_DEST.split('/'))
    aliases_dest = os.path.join(home, *ALIASES_LIB_DEST.split('/'))
    privatenode_dest = os.path.join(home, *PRIVATENODE_LIB_DEST.split('/'))
    redact_dest = os.path.join(home, *REDACT_DEST.split('/'))
    cli_dest = os.path.join(home, *REDACT_CLI_DEST.split('/'))
    prog_dest = os.path.join(home, *DOOR_PROG_DEST.split('/'))
    decider_dest = os.path.join(home, *DECIDER_DEST.split('/'))
    bindir = os.path.dirname(entry_dest)
    libexec = os.path.dirname(body_dest)
    libdir = os.path.dirname(lib_dest)
    shareddir = os.path.dirname(redact_dest)
    # EVERY REFUSAL FIRST, before anything is created, repaired, staged or
    # moved (review 216, F4). THE LAUNCHER MUST FIND THIS BODY (D-3699): asked
    # exactly as the launcher will ask it, started by its installed path —
    # never discovered only once every ccd start refuses `entry-layout` after a
    # "successful" install. Then what stands at each destination: a directory,
    # or a link to one.
    derived = launcher_body_for(entry_dest)
    if derived is None or os.path.realpath(derived) != os.path.realpath(body_dest):
        raise Refused('%s resolves to %s, whose launcher would look for its body at %s, not at %s — this'
                      ' ~/.local layout cannot host the direct entry' % (entry_dest, os.path.realpath(entry_dest), derived, body_dest))
    for dest in (redact_dest, cli_dest, prog_dest) + ((decider_dest,) if decider_data is not None else ()) + (lib_dest, train_dest, lease_dest, poolset_dest, longlived_dest, door_dest, aliases_dest, privatenode_dest, body_dest, entry_dest):
        destination_kind(dest)
    for d in (bindir, libexec, libdir, shareddir):
        os.makedirs(d, mode=0o755, exist_ok=True)
    sweep(bindir, STAGE_RE, False)
    sweep(libexec, STAGE_RE, False)
    sweep(libdir, STAGE_RE, False)
    sweep(shareddir, STAGE_RE, False)
    sweep(os.path.join(home, '.local'), SELFTEST_RE, True)

    # The library half, in its rename order: (name beside the body, destination, bytes, staging slot, state).
    beside = lambda d: d[len(os.path.dirname(BODY_DEST)) + 1:]  # noqa: E731 -- a name as the installed layout spells it
    half = [[beside(REDACT_DEST), redact_dest, redact_data, '.1', shareddir], [beside(REDACT_CLI_DEST), cli_dest, cli_data, '.2', shareddir],
            [beside(DOOR_PROG_DEST), prog_dest, prog_data, '.1', libexec]]
    if decider_data is not None:
        half.append([beside(DECIDER_DEST), decider_dest, decider_data, '.2', libexec])
    half = [h + [converged(h[1], h[2], BODY_MODE)] for h in half]  # (name, dest, bytes, slot, stage dir, state)
    lib_state = converged(lib_dest, lib_data, BODY_MODE)
    train_state = converged(train_dest, train_data, BODY_MODE)
    lease_state = converged(lease_dest, lease_data, BODY_MODE)
    poolset_state = converged(poolset_dest, poolset_data, BODY_MODE)
    longlived_state = converged(longlived_dest, longlived_data, BODY_MODE)
    door_state = converged(door_dest, door_data, BODY_MODE)
    aliases_state = converged(aliases_dest, aliases_data, BODY_MODE)
    privatenode_state = converged(privatenode_dest, privatenode_data, BODY_MODE)
    body_state = converged(body_dest, body_data, BODY_MODE)
    entry_state = converged(entry_dest, entry_data, ENTRY_MODE)

    staged_lib = staged_train = staged_lease = staged_poolset = staged_longlived = staged_door = staged_aliases = staged_privatenode = staged_body = staged_entry = None
    staged_half = [None] * len(half)
    moved = []
    lib_moved = []
    # What this run has PROVED stands at each destination, so a failure after
    # a half moved names the state it left. The body is proved once its rename
    # re-measured; the launcher when it already carried these bytes and mode,
    # once its mode is repaired, or once its rename re-measured. What fails
    # after both are proved is only a report (stdout), and the pair stands.
    body_proved = False
    entry_proved = entry_state == 'same'
    try:
        for i, (_name, _dest, data, slot, sdir, state) in enumerate(half):
            staged_half[i] = stage(sdir, data, BODY_MODE, slot) if state == 'differ' else None
        staged_lib = stage(libdir, lib_data, BODY_MODE) if lib_state == 'differ' else None
        staged_train = stage(libdir, train_data, BODY_MODE, '.1') if train_state == 'differ' else None
        staged_lease = stage(libdir, lease_data, BODY_MODE, '.2') if lease_state == 'differ' else None
        staged_poolset = stage(libdir, poolset_data, BODY_MODE, '.3') if poolset_state == 'differ' else None
        staged_longlived = stage(libdir, longlived_data, BODY_MODE, '.4') if longlived_state == 'differ' else None
        staged_door = stage(libdir, door_data, BODY_MODE, '.5') if door_state == 'differ' else None
        staged_aliases = stage(libdir, aliases_data, BODY_MODE, '.6') if aliases_state == 'differ' else None
        staged_privatenode = stage(libdir, privatenode_data, BODY_MODE, '.7') if privatenode_state == 'differ' else None
        staged_body = stage(libexec, body_data, BODY_MODE) if body_state == 'differ' else None
        staged_entry = stage(bindir, entry_data, ENTRY_MODE) if entry_state == 'differ' else None
        # The pair the self-test runs is the pair that will be live: each half
        # either its staged replacement or the file already there, at the mode
        # it will have. On EVERY run — a converged pair is not "in place" until
        # the kernel has started its launcher (review 216, F4).
        self_test(home, staged_entry or entry_dest, staged_body or body_dest,
                  live=tuple(d for d, s in ((entry_dest, staged_entry), (body_dest, staged_body)) if s is None))
        if (all(p is None for p in staged_half) and staged_lib is None and staged_train is None and staged_lease is None and staged_poolset is None and staged_longlived is None and staged_door is None and staged_aliases is None and staged_privatenode is None and staged_body is None
                and staged_entry is None and all(h[5] == 'same' for h in half)
                and lib_state == train_state == lease_state == poolset_state == longlived_state == door_state == aliases_state == privatenode_state == body_state == entry_state == 'same'):
            say('converged — the launcher, the body and the library already carry these bytes')
            return 0
        # The library goes FIRST: the body that lands next pins it. A standing body from before the library does not read it;
        # one that loads a library pins the old one and refuses starts until the new body lands (see THE LIBRARY above).
        # The redactor's two files go before the library, and all three before the body that pins them: one half,
        # `library` in `moved` once, at its first rename, and `lib_moved` naming each file of it that was renamed.
        for i, (name, dest, data, _slot, _sdir, state) in enumerate(half):
            if state == 'mode':
                repair_mode(dest, BODY_MODE)
                say_repaired(dest, BODY_MODE)
            if staged_half[i] is not None:
                kind = destination_kind(dest)
                os.replace(staged_half[i], dest)
                staged_half[i] = None
                if 'library' not in moved:
                    moved.append('library')
                lib_moved.append(name)
                postcondition(dest, data, BODY_MODE, 'library')
                say('library published at %s (replaced: %s)' % (dest, kind))
        if lib_state == 'mode':
            repair_mode(lib_dest, BODY_MODE)
            say_repaired(lib_dest, BODY_MODE)
        if staged_lib is not None:
            kind = destination_kind(lib_dest)
            os.replace(staged_lib, lib_dest)
            staged_lib = None
            if 'library' not in moved:
                moved.append('library')
            lib_moved.append(beside(LIB_DEST))
            postcondition(lib_dest, lib_data, BODY_MODE, 'library')
            say('library published at %s (replaced: %s)' % (lib_dest, kind))
        # The second library right after the first, and before the body that pins both (THE SECOND LIBRARY, above).
        if train_state == 'mode':
            repair_mode(train_dest, BODY_MODE)
            say_repaired(train_dest, BODY_MODE)
        if staged_train is not None:
            kind = destination_kind(train_dest)
            os.replace(staged_train, train_dest)
            staged_train = None
            if 'library' not in moved:
                moved.append('library')
            lib_moved.append(beside(TRAIN_LIB_DEST))
            postcondition(train_dest, train_data, BODY_MODE, 'library')
            say('library published at %s (replaced: %s)' % (train_dest, kind))
        # The third library right after the second (THE THIRD LIBRARY, above).
        if lease_state == 'mode':
            repair_mode(lease_dest, BODY_MODE)
            say_repaired(lease_dest, BODY_MODE)
        if staged_lease is not None:
            kind = destination_kind(lease_dest)
            os.replace(staged_lease, lease_dest)
            staged_lease = None
            if 'library' not in moved:
                moved.append('library')
            lib_moved.append(beside(LEASE_LIB_DEST))
            postcondition(lease_dest, lease_data, BODY_MODE, 'library')
            say('library published at %s (replaced: %s)' % (lease_dest, kind))
        # The fourth library right after the third (THE FOURTH LIBRARY, above).
        if poolset_state == 'mode':
            repair_mode(poolset_dest, BODY_MODE)
            say_repaired(poolset_dest, BODY_MODE)
        if staged_poolset is not None:
            kind = destination_kind(poolset_dest)
            os.replace(staged_poolset, poolset_dest)
            staged_poolset = None
            if 'library' not in moved:
                moved.append('library')
            lib_moved.append(beside(POOLSET_LIB_DEST))
            postcondition(poolset_dest, poolset_data, BODY_MODE, 'library')
            say('library published at %s (replaced: %s)' % (poolset_dest, kind))
        # The fifth library right after the fourth (THE FIFTH LIBRARY, above).
        if longlived_state == 'mode':
            repair_mode(longlived_dest, BODY_MODE)
            say_repaired(longlived_dest, BODY_MODE)
        if staged_longlived is not None:
            kind = destination_kind(longlived_dest)
            os.replace(staged_longlived, longlived_dest)
            staged_longlived = None
            if 'library' not in moved:
                moved.append('library')
            lib_moved.append(beside(LONGLIVED_LIB_DEST))
            postcondition(longlived_dest, longlived_data, BODY_MODE, 'library')
            say('library published at %s (replaced: %s)' % (longlived_dest, kind))
        # The sixth library right after the fifth (THE SIXTH LIBRARY, above).
        if door_state == 'mode':
            repair_mode(door_dest, BODY_MODE)
            say_repaired(door_dest, BODY_MODE)
        if staged_door is not None:
            kind = destination_kind(door_dest)
            os.replace(staged_door, door_dest)
            staged_door = None
            if 'library' not in moved:
                moved.append('library')
            lib_moved.append(beside(DOOR_LIB_DEST))
            postcondition(door_dest, door_data, BODY_MODE, 'library')
            say('library published at %s (replaced: %s)' % (door_dest, kind))
        # The seventh library right after the sixth (THE SEVENTH LIBRARY, above).
        if aliases_state == 'mode':
            repair_mode(aliases_dest, BODY_MODE)
            say_repaired(aliases_dest, BODY_MODE)
        if staged_aliases is not None:
            kind = destination_kind(aliases_dest)
            os.replace(staged_aliases, aliases_dest)
            staged_aliases = None
            if 'library' not in moved:
                moved.append('library')
            lib_moved.append(beside(ALIASES_LIB_DEST))
            postcondition(aliases_dest, aliases_data, BODY_MODE, 'library')
            say('library published at %s (replaced: %s)' % (aliases_dest, kind))
        # The eighth library right after the seventh (THE EIGHTH LIBRARY, above).
        if privatenode_state == 'mode':
            repair_mode(privatenode_dest, BODY_MODE)
            say_repaired(privatenode_dest, BODY_MODE)
        if staged_privatenode is not None:
            kind = destination_kind(privatenode_dest)
            os.replace(staged_privatenode, privatenode_dest)
            staged_privatenode = None
            if 'library' not in moved:
                moved.append('library')
            lib_moved.append(beside(PRIVATENODE_LIB_DEST))
            postcondition(privatenode_dest, privatenode_data, BODY_MODE, 'library')
            say('library published at %s (replaced: %s)' % (privatenode_dest, kind))
        if body_state == 'mode':
            repair_mode(body_dest, BODY_MODE)
            say_repaired(body_dest, BODY_MODE)
        if staged_body is not None:
            kind = destination_kind(body_dest)
            os.replace(staged_body, body_dest)
            staged_body = None
            moved.append('body')
            postcondition(body_dest, body_data, BODY_MODE, 'body')
            body_proved = True
            say('body published at %s (replaced: %s)' % (body_dest, kind))
        if entry_state == 'mode':
            repair_mode(entry_dest, ENTRY_MODE)
            entry_proved = True
            say_repaired(entry_dest, ENTRY_MODE)
        if staged_entry is not None:
            kind = destination_kind(entry_dest)
            os.replace(staged_entry, entry_dest)
            staged_entry = None
            moved.append('launcher')
            postcondition(entry_dest, entry_data, ENTRY_MODE, 'launcher')
            entry_proved = True
            say('launcher published at %s for %s (replaced: %s)' % (entry_dest, python, kind))
        return 0
    except (OSError, Refused) as e:
        if not moved:
            raise
        if moved == ['library']:
            state = ('the library was renamed into place (re-measured or not: a re-run says); the body and the launcher did not'
                     ' move. A body that stands from before the library does not read it, and one that pins this very library'
                     ' starts as it did; but a standing body that pins a DIFFERENT library now refuses every ccd start'
                     ' (lib-digest) until the new body lands. Re-run this install to converge the pair, or restore the'
                     ' previous library (ccrc update\'s backup carries it as ccd-lib-disk-retention.sh, and the second as'
                     ' ccd-lib-train-proof.sh, the third as ccd-lib-delegation-lease.sh, the fourth as ccd-lib-pool-set.sh, and the fifth as ccd-lib-long-lived.sh, and the sixth as ccd-lib-door.sh, and the seventh as ccd-lib-model-aliases.sh, and the eighth as ccd-lib-private-node.sh, and the door program as ccd-door-process.mjs, and the name decider as ccd-second-names)'
                     '; of the library half, these were renamed: %s' % ', '.join(lib_moved))
        elif 'launcher' in moved and entry_proved:
            state = ('the launcher was renamed into place and re-measured as the file just staged, so what stands'
                     ' at %s is the launcher this run self-tested and the pair stands as staged; only the run\'s'
                     ' report failed after that, and a re-run converges without moving anything' % entry_dest)
        elif 'launcher' in moved:
            state = ('the launcher was renamed into place and did not re-measure as the file just staged, so what'
                     ' stands at %s is unverified until a re-run converges the pair' % entry_dest)
        elif not body_proved:
            state = ('the body was renamed into place and did not re-measure as the file just staged, so what'
                     ' stands at %s is unverified until a re-run converges the pair; the launcher did not move'
                     % body_dest)
        elif entry_proved:
            state = ('the body was renamed into place and re-measured as the file just staged, and the launcher at'
                     ' %s carries the bytes and mode this run self-tested beside it, so the pair stands as staged;'
                     ' only the run\'s report failed after that, and a re-run converges without moving anything'
                     % entry_dest)
        else:
            state = ('the launcher did not move, so what stands at %s is not proved to be the launcher this run'
                     ' self-tested beside this body: until a re-run converges the pair, a ccd start through it may'
                     ' refuse (by digest, when it is an earlier launcher) or run an entry this run did not verify'
                     % entry_dest)
        sys.stderr.write('install: ccd: refused after the %s moved: %s — %s\n' % (' and the '.join(moved), e, state))
        quiet_stdout()
        return 2
    finally:
        for p in staged_half + [staged_lib, staged_train, staged_lease, staged_poolset, staged_longlived, staged_door, staged_aliases, staged_privatenode, staged_body, staged_entry]:
            if p is not None:
                try:
                    os.unlink(p)
                except OSError:
                    pass


def main(argv):
    try:
        if argv[:1] == ['check'] and len(argv) == 1:
            sys.stdout.write('%s\n' % check_interpreter())
            return 0
        if argv[:1] == ['install'] and len(argv) == 3:
            return install(argv[1], argv[2])
        sys.stderr.write('usage: ccd-entry-install.py check | install <tree> <home>\n')
        quiet_stdout()
        return 1
    except Refused as e:
        sys.stderr.write('install: ccd: refused: %s\n' % e)
        quiet_stdout()
        return 1
    except OSError as e:
        sys.stderr.write('install: ccd: refused: %s\n' % e)
        quiet_stdout()
        return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
