/**
 * Review 4587's F1 and F3, and review 4619's F1 to F4 and F6, against the session hook's account arm (Kit W3 PR B), for
 * four callers: a top-level session, its subagent, a dispatched child and the child's subagent (review 4619 F6):
 *
 * - 4587 F1: the prefilter now drops a `$` before a quote, as the program's `norm` does, in both strips (the bash strip under
 *   APF_ACCT_STRIP_MAX and the linear `sed` over it), so a find whose `-name` spells the pin suffix with an ANSI-C or locale
 *   quoted letter reaches the program. Each short row goes red with the bash strip's two `$` removals reverted; each long
 *   row (over the cap) goes red for a top-level session and a subagent with the `sed` strip's two reverted (a child always
 *   runs the bash strip).
 * - 4619 F4: the same strip is why a top-level `git worktree pr$'u'ne` is now refused (the prune row): each prune row goes
 *   red with the bash strip's two `$` removals reverted.
 * - 4587 F3: a recursive copy, a move or an rsync whose destination is `~/.ccrc` itself, and a recursive removal of it, are refused
 *   (`hseg`): each goes red with `hseg` taken out of the destination row, except the `cp -rt` row, which the private-store
 *   copy row (`PMCPT`) refused before and still does. A single file copied in without `-r`, a file copied out and the reads
 *   stay open (they are also rows of `fixtures/account-deny/must-allow.json`).
 * - 4619 F3: GNU's abbreviations of `--recursive` and `--archive` (`RCP`), and an `&>` or `&>>` after the destination
 *   (`DIRL`), are read as the full spellings: each abbreviation row goes red with `RCP` back to the two full words, each `&>`
 *   row with `DIRL`'s `&` taken out.
 * - 4619 F1: a `find` rooted at `~/.ccrc` itself with `-delete`, a writing `-exec` or a piped `xargs` writer is refused
 *   (`FABS` names the home): each row goes red with `FABS` back to the registry and the store only. A reading find, a find
 *   rooted below the home and the removal of one file under it stay open.
 * - 4619 F1 and F2, after a `cd` or `pushd` into `~/.ccrc`: a recursive copy, a move, an rsync or a recursive `rm` whose
 *   operand is `.`, and a `find` of `.` or `kit` with a writer, are refused (`hseg(DOT)` and `FDOT`, the `.cc-sessions`
 *   arm's shape): each row goes red with that row taken out of `dmatch`.
 * - 4641 F1 to F6, the same row's near forms: a `find` with no path (F1, `FDOT`); an `xargs` writer behind a find of `.`, or a
 *   recursive removal or a move it runs (F2, `xargsw(FDOT)`, `xrw`); `tar -x` and `unzip` into `.` or with no target (F3, the
 *   registry row's two lines, `xseg`); `cd --` and a `/.` after the directory, for both homes (F4, `CDH`, `CDT`); an option
 *   word after the destination (F5, `DIRL`); and the registry's `&>` row (F6, pinned). Each group goes red with its piece
 *   reverted.
 *
 * Runs `ccd/session-hook.sh` for real in a fixture HOME (`session-hook-account-deny.test.ts`'s harness). Never the live HOME.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const TOP = 'project-a-calm-mesa';
const CHILD = 'project-b-quiet-basin';
/** A neutral `cwd`, so the payload's own text decides whether the prefilter wakes. */
const CWD = '/srv/work/project-a';
const ACCOUNT = /account-management act no fleet session runs/;
const PRUNE = /`git worktree prune`/;

let home: string;
beforeAll(() => {
  home = mkTmp('ccrc-kit-store-parent-');
  const reg = path.join(home, '.cc-sessions');
  fs.mkdirSync(reg, { recursive: true });
  for (const id of [TOP, CHILD]) fs.writeFileSync(path.join(reg, `${id}.generation`), GENERATION);
  fs.writeFileSync(path.join(reg, `${CHILD}.child`), '7');
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'tmux'), '#!/bin/sh\nprintf "cc-%s\\n" "${TMUX_PANE#%}"\n', { mode: 0o755 });
});
afterAll(() => { fs.rmSync(home, { recursive: true, force: true }); });

const SUB = { agent_id: 'a0000000000000001', agent_type: 'general-purpose' };
const CALLERS: ReadonlyArray<[string, string, Record<string, unknown>]> = [
  ['a top-level session', TOP, {}],
  ['a child', CHILD, {}],
  ['a subagent', TOP, SUB],
  ["a child's subagent", CHILD, SUB],
];

/** The hook's PreToolUse answer for one Bash command: the deny reason, or null. */
const fire = (id: string, command: string, extra: Record<string, unknown>): string | null => {
  const r = spawnSync('bash', [HOOK], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: CWD, ...extra }),
    encoding: 'utf8',
    env: { ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`, TMUX_PANE: `%${id}`,
      CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION },
  });
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  expect(r.stderr, 'the hook contract: silent on stderr').toBe('');
  const line = r.stdout.trim();
  if (line === '') return null;
  const j = JSON.parse(line) as { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string } };
  return j.hookSpecificOutput.permissionDecision === 'deny' ? String(j.hookSpecificOutput.permissionDecisionReason) : null;
};

/** Over APF_ACCT_STRIP_MAX (8192 bytes), so a session that is not a child strips with `sed`. */
const PAD = `; true ${'a'.repeat(9000)}`;
const F1: readonly string[] = ["find ~ -name *.k$'i'tpin -delete", 'find ~ -name *.k$"i"tpin -delete'];

describe('review 4587 F1: the prefilter drops a `$` before a quote, as `norm` does', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(F1)(`${caller}: \`%s\` is refused (the bash strip)`, (command) => {
      expect(fire(id, command, extra), command).toMatch(ACCOUNT);
    });
    it.each(F1)(`${caller}: \`%s\` over the size cap is refused (the sed strip; a child's is the bash strip)`, (command) => {
      expect(fire(id, `${command}${PAD}`, extra), command).toMatch(ACCOUNT);
    });
  }
});

describe("review 4619 F4: the same strip lets the prune row read `pr$'u'ne`", () => {
  for (const [caller, id, extra] of CALLERS) {
    it(`${caller}: \`git worktree pr$'u'ne\` is refused with the prune reason`, () => {
      expect(fire(id, "git worktree pr$'u'ne", extra)).toMatch(PRUNE);
    });
  }
});

/** Writes whose DESTINATION is the ccrc home itself, so they can create or replace the kit package store under it. */
const F3_DENY: readonly string[] = [
  'cp -r /srv/build/kit ~/.ccrc', 'cp -r /srv/build/kit ~/.ccrc/', 'cp -R /srv/build/kit $HOME/.ccrc', 'cp -a /srv/build/kit "${HOME}/.ccrc"',
  'cp --recursive /srv/build/kit "$HOME/.ccrc/"', 'cp -rt ~/.ccrc /srv/build/kit',
  'mv /srv/build/kit ~/.ccrc', 'mv /srv/build/kit "$HOME/.ccrc/"', 'mv -t ~/.ccrc /srv/build/kit',
  'rsync -a /srv/build/kit ~/.ccrc/', 'rsync -a /srv/build/kit ${HOME}/.ccrc',
  'rm -r ~/.ccrc', 'rm -rf ~/.ccrc', 'rm -fr $HOME/.ccrc/', 'rm -R "$HOME/.ccrc"',
];
/** The same home named as a single file's destination or source, and reads of it: open. */
const F3_OPEN: readonly string[] = [
  'cp notes.md ~/.ccrc/', 'cp "$HOME/.ccrc/notes.md" /srv/work/notes.md', 'ls -la ~/.ccrc', 'cat ~/.ccrc/notes.md', "find ~/.ccrc -name '*.md'",
];

describe('review 4587 F3: a recursive copy, a move or an rsync into ~/.ccrc, and a recursive removal of it, are refused', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(F3_DENY)(`${caller}: \`%s\` is refused`, (command) => {
      expect(fire(id, command, extra), command).toMatch(ACCOUNT);
    });
    it.each(F3_OPEN)(`${caller}: \`%s\` stays open`, (command) => {
      expect(fire(id, command, extra), command).toBeNull();
    });
  }
});

/** GNU's unique abbreviations of `--recursive` (`rm --r`, `--re`, `--rec…`) and `--archive` (`--ar…`). */
const ABBR_DENY: readonly string[] = [
  'cp --rec /srv/build/kit ~/.ccrc', 'cp --recur /srv/build/kit ~/.ccrc/', 'cp --arch /srv/build/kit ~/.ccrc', 'cp --ar /srv/build/kit "$HOME/.ccrc"',
  'rm --rec ~/.ccrc', 'rm --recur -f ~/.ccrc', 'rm --r ~/.ccrc', 'rm --re $HOME/.ccrc/',
];
/** An `&>` or `&>>` after the destination. */
const AMP_DENY: readonly string[] = [
  'cp -r /srv/build/kit ~/.ccrc &> /dev/null', 'cp -r /srv/build/kit ~/.ccrc &>> /srv/work/copy.log', 'cp -r /srv/build/kit ~/.ccrc&>/dev/null',
];
/** cp's other `--re…` options, which are not recursive: open. */
const ABBR_OPEN: readonly string[] = ['cp --reflink=auto notes.md ~/.ccrc/', 'cp --remove-destination notes.md ~/.ccrc'];

describe('review 4619 F3: a long-option abbreviation and an `&>` redirection read as their full spellings', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(ABBR_DENY)(`${caller}: \`%s\` is refused (RCP)`, (command) => {
      expect(fire(id, command, extra), command).toMatch(ACCOUNT);
    });
    it.each(AMP_DENY)(`${caller}: \`%s\` is refused (DIRL)`, (command) => {
      expect(fire(id, command, extra), command).toMatch(ACCOUNT);
    });
    it.each(ABBR_OPEN)(`${caller}: \`%s\` stays open`, (command) => {
      expect(fire(id, command, extra), command).toBeNull();
    });
  }
});

/** A `find` rooted at the ccrc home itself with a writer: a recursive removal of it. */
const FIND_DENY: readonly string[] = [
  'find ~/.ccrc -delete', 'find ~/.ccrc -mindepth 1 -delete', 'find $HOME/.ccrc -mindepth 1 -delete', 'find "$HOME/.ccrc/" -delete',
  'find /srv/home/user-a/.ccrc -delete', 'find ~/.ccrc -mindepth 1 -exec rm -f {} +', 'find ~/.ccrc -type f -exec shred -u {} \\;',
  'find ~/.ccrc -mindepth 1 | xargs rm -f',
];
/** Reading finds, a find rooted below the home, and the removal of one file under it: open. */
const FIND_OPEN: readonly string[] = [
  'find ~/.ccrc -print', 'find ~/.ccrc -type f', "find ~/.ccrc -name '*.log' -exec cat {} \\;", "find ~/.ccrc/logs -name '*.old' -delete",
  'rm -f ~/.ccrc/x.log',
];

describe('review 4619 F1: a find rooted at ~/.ccrc with a writer is refused', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(FIND_DENY)(`${caller}: \`%s\` is refused`, (command) => {
      expect(fire(id, command, extra), command).toMatch(ACCOUNT);
    });
    it.each(FIND_OPEN)(`${caller}: \`%s\` stays open`, (command) => {
      expect(fire(id, command, extra), command).toBeNull();
    });
  }
});

/** After a `cd` or `pushd` into the ccrc home: the same acts with `.` as the operand, and a find of `.` or `kit`. */
const CD_DENY: readonly string[] = [
  'cd ~/.ccrc && rm -rf .', 'cd ~/.ccrc && rm -rf ./', 'cd $HOME/.ccrc; rm -r .', 'cd ~/.ccrc && rm --rec .',
  'cd ~/.ccrc && find . -delete', 'cd ~/.ccrc && find . -mindepth 1 -delete', 'cd ~/.ccrc\nfind ./ -mindepth 1 -exec rm -f {} +',
  'cd ~/.ccrc && find kit -delete',
  'cd ~/.ccrc && cp -r /srv/build/kit .', 'cd ~/.ccrc && cp -r /srv/build/kit ./', 'cd ~/.ccrc && cp -r ../build/kit .',
  'cd "$HOME/.ccrc" && cp -a /srv/build/kit ./', 'cd ~/.ccrc && cp -r /srv/build/kit . &> /dev/null',
  'cd ~/.ccrc && mv /srv/build/kit .', 'cd ~/.ccrc && rsync -a /srv/build/kit .',
  'pushd ~/.ccrc && cp -r /srv/build/kit . && popd',
];
/** After the same `cd`: a single file copied in, a rename, reads, a removal below it: open. */
const CD_OPEN: readonly string[] = [
  'cd ~/.ccrc && cp notes.md .', 'cd ~/.ccrc && mv a.log b.log', 'cd ~/.ccrc && ls -la .', "cd ~/.ccrc && find . -name '*.md'",
  'cd ~/.ccrc && rm -f x.log', 'cd ~/.ccrc && rm -rf ./logs',
];

describe('review 4619 F1 and F2: after a cd into ~/.ccrc, a recursive copy, a move or a removal into or of `.` is refused', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(CD_DENY)(`${caller}: \`%s\` is refused`, (command) => {
      expect(fire(id, command, extra), command).toMatch(ACCOUNT);
    });
    it.each(CD_OPEN)(`${caller}: \`%s\` stays open`, (command) => {
      expect(fire(id, command, extra), command).toBeNull();
    });
  }
});

/** Review 4641 F1: after the cd, a `find` with no path (GNU roots it at `.`), straight into a predicate (`FDOT`). */
const R4641_F1: readonly string[] = ['cd ~/.ccrc && find -delete', 'cd ~/.ccrc && find -mindepth 1 -delete', 'cd ~/.ccrc && find -L -delete'];
/** F2: an `xargs` writer after the cd: behind a find of `.` (`xargsw(FDOT)`), or a recursive removal or a move of the names it reads (`xrw`). */
const R4641_F2: readonly string[] = [
  'cd ~/.ccrc && find . | xargs rm -rf', 'cd ~/.ccrc && find . -print0 | xargs -0 rm -rf', 'cd ~/.ccrc && find . -type f | xargs rm -f',
  'cd ~/.ccrc && xargs -a /srv/list rm -rf', 'cd ~/.ccrc && ls | xargs mv -t /srv/old',
];
/** F3: an extraction into `.`, or with no target, after the cd (`xseg(DOT; true)`, the registry row's two lines). */
const R4641_F3: readonly string[] = [
  'cd ~/.ccrc && tar -xf /srv/x.tar -C .', 'cd ~/.ccrc && unzip /srv/x.zip -d .', 'cd ~/.ccrc && tar -xf /srv/x.tar', 'cd ~/.ccrc && unzip /srv/x.zip',
];
/** F4: `cd --` and a `/.` after the directory, for both homes (`CDH`, `CDT`). */
const R4641_F4: readonly string[] = [
  'cd -- ~/.ccrc && rm -rf .', 'cd ~/.ccrc/. && rm -rf .', 'cd -P -- ~/.ccrc && rm -rf .', 'cd ~/.ccrc/./ && rm -rf .',
  'cd -- ~/.cc-sessions && rm -rf .', 'cd ~/.cc-sessions/. && rm -rf .',
];
/** F5: an option word after the destination (`DIRL`). */
const R4641_F5: readonly string[] = ['cd ~/.ccrc && cp /srv/pkg . -r', 'cd ~/.ccrc && rsync /srv/empty/ . -a --delete', 'cp -r /srv/pkg ~/.ccrc -v'];
/** F6: the registry's own `&>` row, refused since review 4619 F3 and pinned here. */
const R4641_F6: readonly string[] = ['cp x ~/.cc-sessions &> log'];
/** Their neighbours: a find with no path that only reads, a non-recursive xargs removal, an extraction elsewhere, a cd that leaves the home, a harmless `&>`: open. */
const R4641_OPEN: readonly string[] = [
  "cd ~/.ccrc && find -name '*.md'", 'cd ~/.ccrc && ls *.log | xargs rm -f', 'cd ~/.ccrc && tar -czf /tmp/x.tgz .', 'cd ~/.ccrc && tar -xf /srv/x.tar -C /srv/out',
  'cd ~/.ccrc/.claude && rm -rf .', 'cd ~/.ccrc/.. && ls', 'cd ~/.ccrc && cp notes.md . -v', 'ls ~/.cc-sessions &> out',
  'rsync -a ~/.cc-sessions/ /srv/backup/ --exclude x', 'cd ~/.ccrc && rm -rf logs',
];

describe('review 4641 F1 to F6: the ccrc home after a cd, and the registry\'s `&>` row', () => {
  for (const [caller, id, extra] of CALLERS) {
    for (const [name, rows] of [['F1 (FDOT)', R4641_F1], ['F2 (xargs)', R4641_F2], ['F3 (xseg)', R4641_F3], ['F4 (CDH, CDT)', R4641_F4],
      ['F5 (DIRL)', R4641_F5], ['F6 (DIRL, registry)', R4641_F6]] as const) {
      it.each(rows)(`${caller}: ${name}: \`%s\` is refused`, (command) => {
        expect(fire(id, command, extra), command).toMatch(ACCOUNT);
      });
    }
    it.each(R4641_OPEN)(`${caller}: \`%s\` stays open`, (command) => {
      expect(fire(id, command, extra), command).toBeNull();
    });
  }
});
