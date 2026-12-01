import { withoutCcdRefusal } from '../../shared/ccd-refusal.js';
import { reviveWsAudit, type ReapResult, type WsAudit } from '../../shared/api.js';

/**
 * Refusal token → the sentence a person reads. ccd's tokens are stable
 * identifiers, not copy; rendering the raw shell string would put a bash
 * variable name on a phone screen. Anything unmapped falls back to the token
 * itself with a neutral frame, so a NEW ccd refusal degrades to something
 * readable rather than to blank.
 *
 * Exported (Task 13, beyond the plan's own interface list) so
 * `wsaudit.test.ts`'s refusal-token linkage test can enumerate this SAME map
 * against every token `ccd`'s own source can emit, in both directions —
 * rather than maintaining a second, hand-copied token list that could itself
 * drift from either side the way `branch-drift` -> `registry-branch-drift`
 * once did with nothing noticing.
 */
export const SENTENCES: Record<string, string> = {
  'no-such-session': 'Overlord has no record of this session.',
  'not-a-workspace': 'This is a project’s main checkout, not a workspace — there is nothing to remove.',
  'not-archived': 'This workspace has not been archived. Archiving is the staging step; it stops the session and destroys nothing.',
  'incomplete-registry': 'This session’s registry entry is missing its branch or workdir, so Overlord cannot tell what removing it would delete.',
  'worktree-missing': 'The worktree is already gone; the branch and the registry entry are still here. `ccd ws-attic` lists the commits Overlord pinned.',
  // The three rungs of `_ws_wt_branch` (ccd:3671-3681), which is where every
  // branch name in ccd comes from. These three sentences and ccd's three
  // refusals move together: renaming a token without moving its copy leaves the
  // fallback below printing a bash identifier on a phone screen, which is the
  // one failure mode this map exists to prevent.
  'no-worktree-record': 'git has no record of this directory as a worktree of this project, so nothing here is Overlord’s to remove.',
  'detached-head': 'git has this worktree on a detached HEAD, so Overlord cannot tell which branch it belongs to.',
  // ONE PRODUCER LEFT, and the sentence follows it. `ws-reap` stopped emitting
  // this token: drift is the normal end state of a workspace that was archived
  // and reused, `ccd ws-rm` has always resolved it (git's record decides, the
  // registry witnesses), and refusing it made the sheet disagree with the CLI
  // about identical evidence — three archived workspaces, ~3.6 G, removed by
  // hand instead. Reap now carries the disagreement as `WsAudit.drift` and
  // removes the branch git actually has. `ws-rename` still refuses, because a
  // rename ACTS ON the name itself: renaming git's branch off a stale registry
  // entry is how the two records drift further apart rather than closer.
  'registry-branch-drift': 'git has this worktree on a different branch than Overlord recorded. Nothing is renamed while the two disagree — run `ccd ws-rename` once by hand to reconcile them.',
  'foreign-worktree': 'This worktree belongs to a different repository than the project it is registered under.',
  // The parent's copy of `child-branch-elsewhere`, and it exists because
  // `ws-reap` stopped refusing branch drift: the branch it removes is now
  // whatever git has checked out here, and one `git switch
  // --ignore-other-worktrees` is enough to make that a branch the project's own
  // checkout is standing on. `update-ref -d` — the CAS this verb deletes with,
  // because `git branch -d` refuses a squash merge — does not make the check
  // `branch -d` makes, so ccd makes it.
  'branch-elsewhere': 'Overlord deletes a branch only when it is proven to belong to this workspace alone — checked out nowhere else (and, for a reclaim, not the project’s main line) — and here that could not be proven. Nothing is removed.',
  'dirty-tree': 'There are uncommitted or untracked changes here. Commit or move them first.',
  // A read that FAILED, not a tree that was clean. It gets its own sentence
  // rather than borrowing dirty-tree's, because "commit or move them first" is
  // advice about files, and this is a worktree ccrc could not open at all.
  'tree-unreadable': 'Overlord could not read this worktree, so it cannot prove nothing here would be lost. Nothing was removed.',
  'sensitive-ignored': 'There are secret-shaped files here that are in no commit and cannot be recovered. Move them out, then try again — there is no override.',
  'nested-checkouts-present':
    'Checkouts of their own live under this workspace — they are not build output. Remove or finish them first; ccd deletes no repository it did not create.',
  // D2: the four rungs of the per-child ladder in `_ws_reap_eval`, which
  // narrows `nested-checkouts-present` above to STRAY checkouts only — a
  // checkout `ccd` itself registered as a worktree of this project gets one of
  // these four instead.
  // `child-dirty` has three causes: changed tracked files, untracked files, and
  // files the child ignores (its own worktree config can ignore anything). So
  // the sentence names all three and a read that shows all three. A plain `git
  // status` never lists an ignored file, and it hides untracked AND ignored
  // files under the child's own `status.showUntrackedFiles=no`; `--ignored
  // --untracked-files=all` shows both, whatever that config says (git 2.43).
  'child-dirty': 'A checkout nested under this workspace has work in no commit — changed tracked files, untracked files or ignored files — and removing it would lose that work. `git -C <child path> status --ignored --untracked-files=all` lists all three; commit, move or delete them in that checkout, then reap again.',
  'child-busy': 'A checkout nested under this workspace is mid-operation — finish or abort it there first.',
  // Whole-branch review, finding I3: the old sentence ("carries commits that
  // exist nowhere else") is false for the case this rung exists to catch —
  // the workspace's own squash-merge, where the child's commits are very
  // much reachable from origin, just not from `$cbase..HEAD` inside the
  // child itself. The remedy is IN THE SENTENCE, the same rule every other
  // permanent refusal on this map states for itself: `ReapSheet` renders
  // `audit.sentence` and never `audit.detail`.
  'child-unpushed': 'A checkout nested under this workspace carries commits not reachable from origin — often the workspace’s own squash-merged history. Push or finish the child, or remove it: `git -C <project main> worktree remove <child path>`.',
  'child-branch-elsewhere': 'A nested checkout’s branch is also checked out somewhere else — removing it here would strand that other checkout.',
  // Whole-branch review, finding I4: distinct from the four rungs above.
  // `_ws_reap_eval`'s ownership pair (`_ws_common_dir` + `--show-toplevel`)
  // cannot even run when the child's directory is simply gone — `git
  // worktree list` still names the path, nothing has told git otherwise, so
  // this is a stale REGISTRATION rather than a live checkout ccd does not
  // own. `nested-checkouts-present`'s sentence ("Checkouts of their own
  // live…") would be actively wrong here: there is no checkout to move or
  // finish, only a record to remove. The remedy names the scoped removal of
  // that one record, never a repository-wide prune, which deletes the record
  // of every gone worktree at once and holds ccd's cleanup (cleanup un-wedge,
  // Task R3; the session hook refuses it).
  'child-record-stale': 'git still records a nested worktree whose directory is gone. Remove that one record with `git -C <main> worktree remove <path>`, then re-check.',
  'stashes-present': 'This branch has stashed changes, which are in no commit.',
  // A stash read that FAILED, and it gets its own sentence for the same reason
  // `tree-unreadable` does: `git stash list` answers rc 0 with empty output for
  // an unreadable reflog (deviation 17), so "no stashes" and "we could not
  // count them" were the same answer until ccd started corroborating against
  // `refs/stash`.
  // The remedy is IN THE SENTENCE, not only in ccd's `detail`: `ReapSheet`
  // renders `audit.sentence` for a refusal and never `audit.detail`, and this
  // refusal is permanent and has no override, so advice that stayed in `detail`
  // would reach nobody who could act on it. `git reflog expire --all` leaves
  // `refs/stash` resolving over an empty reflog (deviation 21), which is a
  // healthy repository ccrc cannot distinguish from a broken one.
  'stash-unreadable': 'Overlord could not read this repository’s stash list, so it cannot prove nothing is stashed here. Nothing was removed. If this repository has no stashes, `git stash clear` in it clears the stale ref.',
  'no-upstream': 'This branch was never pushed, so nothing on the remote holds its commits.',
  'unpushed-commits': 'This branch has commits that are not on the remote.',
  'branch-missing': 'The branch this workspace names does not resolve.',
  'no-remote': 'This project has no `origin` remote, so Overlord cannot check its pull requests.',
  'gh-unreadable': 'Overlord could not reach GitHub, so it cannot prove this work was merged. Nothing was removed.',
  'no-bound-pr': 'No merged pull request belongs to this branch.',
  'pr-head-not-ours': 'The pull request that matches this branch name was opened from a different commit — it is not this workspace’s.',
  'not-merged': 'The pull request for this branch is not merged.',
  'pr-fields-malformed': 'GitHub’s answer for this pull request did not contain usable commit ids, so Overlord will not put any of it in a git command.',
  'fetch-failed': 'Overlord could not fetch from origin, so it cannot prove this work was merged. Nothing is claimed about your commits.',
  'merge-commit-missing': 'GitHub named a merge commit that is not in this repository even after fetching.',
  'base-missing': 'The base branch this workspace was cut from no longer resolves, so Overlord cannot describe what removing it would leave behind.',
  'tree-differs': 'GitHub reports this pull request merged, but Overlord cannot prove this branch’s work is in the merge (checked: ancestor, tree, patch-id, cherry). Not removing anything.',
  'session-busy': 'This session is in the middle of a turn.',
  'status-unknown': 'Overlord cannot read this session’s status, so it will not act on a guess.',
  // NOT a refusal — the one verdict that is neither `reapable` nor a refusal
  // (deviation 19). The proof holds and the worktree is already gone, so there
  // is nothing to confirm and no token to confirm it with; `parseAudit` gives
  // every non-`reapable` verdict a sentence, and this is that sentence.
  'reap-interrupted': 'A previous cleanup of this workspace stopped part-way and its worktree is already gone. Finish it from ccd — there is nothing left here to confirm.',
  'state-changed': 'This workspace changed since the list you were shown — nothing was removed.',
  'in-progress': 'Another cleanup of this workspace is already running.',
  'worktree-remove-failed': 'Overlord stopped: git refused to remove a worktree, or Overlord could not prove that the tree at this workspace’s path — or a checkout inside it — is its own, or a process still works inside it. The session is stopped and nothing further was deleted.',
  // Whole-branch review, finding I6: the teardown loop's merge-base
  // pre-probe (`git -C $main merge-base --is-ancestor`) never calls
  // `worktree remove` at all — it is checking, ahead of time, whether
  // `branch -d` would even succeed, because a child's `cahead==0` at CONSENT
  // time (proved against `origin/HEAD`) is not the predicate `branch -d`
  // itself applies (`$main`'s current LOCAL HEAD). Reusing
  // `worktree-remove-failed`'s sentence here claimed git refused a command
  // it was never asked to run. The usual cause is the workspace's own
  // squash-merge landing at origin before `$main`'s local checkout fetched
  // it, so the remedy is a pull, not a retry.
  'child-branch-unmerged-locally': 'A nested checkout’s branch is merged at origin but not in the local project checkout — run `git pull` in the project checkout, then re-check.',
  'branch-moved': 'The branch moved while cleaning up, or the cleanup record names no commit to delete it at, so it was kept — nothing further was deleted.',
  // Added by Task 7, executing the Task 6 gate's required hardening: a resume
  // whose `reaping` breadcrumb holds a phase ccd never wrote (not one of
  // `worktree|branch|clips`) now refuses here rather than silently skipping
  // the worktree-removal step and deleting the branch, clips and registry
  // anyway. Deviation 35.
  'reaping-phase-unknown': 'A previous cleanup left a marker Overlord does not recognise. Nothing was removed — this needs a human to look at it directly.',
  // Pre-merge fix round, finding E: a resume now re-reads the clips
  // directory and rewrites the tombstone's `clips` field before finishing —
  // the record has to cover what THIS run destroys, not only what the
  // original run saw. If that rewrite itself fails (a hand-edited or
  // corrupted tombstone), the resume refuses rather than destroy clips a
  // document could not be made to name truthfully.
  'tombstone-unwritable': 'Overlord could not write, update or read this workspace’s cleanup record, so it stopped rather than delete anything it could not accurately describe. This needs a human to look at the tombstone file directly.',
  // Final-round confirmation-surface review, the sixteenth instance of the
  // measurement-forgery class. The clips directory EXISTS and ccd could not
  // list what is in it, so the sheet cannot name what the delete would
  // destroy — and an unlisted deletion is one nobody consented to. It gets its
  // own sentence rather than `tree-unreadable`'s: that one is about a
  // worktree, and this is about the pasted images, which are the one thing on
  // this sheet that exists nowhere else at all. The remedy is IN THE SENTENCE
  // for the reason `stash-unreadable` states — `ReapSheet` renders
  // `audit.sentence` and never `audit.detail`.
  'clips-unreadable': 'Overlord could not list this session’s pasted images (`~/.cc-clips/<session>`), so it cannot say what removing them would destroy. Nothing was removed. Check that directory’s permissions.',
  // Build 2.5's hold rung in `cmd_ws_reap` — the one token on this map that
  // reports a DECLARATION rather than a measurement: a program said it is
  // mid-flight in this workspace, and nothing archives or reaps it until
  // someone releases it. It is here because `parseReap` classifies any answer
  // without a `refused` token as `refused:'error'` and renders the raw shell
  // string, so a rung that `die`d would put a bash command on a phone screen —
  // the exact failure this map exists to prevent. The reason string itself
  // travels in `detail`; the remedy is IN THE SENTENCE for the reason
  // `stash-unreadable` states (`ReapSheet` renders `sentence`, never `detail`).
  'held': 'A program has this workspace held — it is mid-flight, so nothing was removed. Release it first (Release in the session’s actions sheet, or `ccd ws-release --session <id>`), then clean up.',
  // ── ws-rename. Nine tokens whose copy no sheet renders TODAY: automatic
  // naming logs its refusals server-side and surfaces nothing in the PWA, and
  // this branch builds no manual rename control. They are here because
  // `wsaudit.test.ts` enumerates ccd's source and requires the two sets to be
  // EQUAL — the mechanism that caught `branch-drift` -> `registry-branch-drift`
  // — and because if a rename control is ever added the copy is already right
  // rather than a bash identifier on a phone screen. Six more of ws-rename's
  // fifteen tokens (`no-such-session`, `not-a-workspace`, `incomplete-registry`,
  // `worktree-missing`, `registry-branch-drift`, `held`) are shared with ws-reap
  // and are already above — `registry-branch-drift` for the exact reason its
  // name says: `cmd_ws_rename` now refuses when git's worktree record disagrees
  // with the registry's `branch` field, the same corroboration `ws-reap`
  // already required, so it reuses `ws-reap`'s own token rather than minting a
  // second name for one fact. `held` joined that shared list in Wave 3 §3.1
  // (`ws-rename` refuses a held workspace) on the same reasoning — one fact,
  // one word, and `rename-held` would have split it in two.
  //
  // VOCABULARY DEFERRAL, recorded rather than fixed (spec:371-376): the reap
  // side says `detached-head`, `foreign-worktree` and `no-worktree-record`
  // where these say `detached`, `worktree-foreign` and `worktree-unregistered`.
  // That is a real inconsistency, left as specified because nothing renders
  // these strings — aligning them later is cheap, and churning a written plan
  // and an approved table for a cosmetic gain is not worth it now.
  // Rename-specific wording would be a lie the day any other verb reuses this
  // token: the key is a bare string in a flat map shared across every ccd
  // verb the linkage scan covers, not namespaced per-verb, so the copy stays
  // neutral even though `ws-rename` is the only emitter today.
  'bad-args': 'Overlord built a request ccd could not read. This is an Overlord bug, not something about this workspace.',
  'bad-branch': 'The name this would rename the branch to is not a valid git branch name.',
  'worktree-unregistered': 'git has no record of this directory as a worktree of this project, so there is no branch name to rename.',
  'detached': 'git has this worktree on a detached HEAD, so there is no branch to rename.',
  'worktree-foreign': 'This directory belongs to a different repository than the project it is registered under. Nothing was renamed.',
  'unchanged': 'The branch already has this name.',
  'has-upstream': 'This branch has already been pushed. Renaming it now would leave the old name on the remote and open a second branch there on the next push.',
  'name-taken-local': 'A branch with that name already exists in this project.',
  'name-taken-origin': 'A branch with that name already exists on the remote.',
  // ── ws-reclaim (child-workspace reclamation, spec 2026-09-22 §5.5). The
  // ladder's new words. A CHILD has no human to act on a sentence (rule 4), so
  // none of these tells anyone to do anything: the retryable ones say the lane
  // tries again, the terminal ones say what was not proven. The reused tokens
  // (`no-such-session`, `not-a-workspace`, `held`, `tree-unreadable`,
  // `no-worktree-record`, `state-changed`, `in-progress`) keep their sentences
  // UNEDITED: the server only ever shows a TERMINAL token's sentence for a
  // child — `no-worktree-record`'s ("nothing here is ccrc's to remove") is
  // true of one and asks nothing of anyone — and
  // `held`/`state-changed`/`in-progress` — the three whose copy names a human
  // remedy — are retryable, carried as a deferral's `detail`, never rendered.
  // `containment-unproven` has several causes in ccd (a nested checkout that is
  // not a worktree root of this project, or one of another repository that is
  // dirty, unpushed or holds a hidden-flag edit ccd will not delete unkept; a
  // workdir that belongs to another repository, that is a symbolic link, that
  // is not one plain absolute path, or that is not git's own record of that
  // tree; or that another registry row names, is rooted inside, or is spelled
  // through it), so its sentence gives them as EXAMPLES rather than an
  // exhaustive reading — general enough that one more cause need not reopen
  // it — and claims only what every one of them proves: the tree at that path
  // is not proven to be the child's own. A read that FAILED is not among
  // them — ccd answers that unmeasured, and the lane retries it.
  // `branch-elsewhere` IS reused from ws-reap, but its sentence is WIDENED here
  // rather than merely kept: ws-reap's own two emitters mean only "another
  // checkout holds it", while reclaim's ladder also refuses it when the branch
  // IS the project's main line, or when whether it is could not be told at all
  // (an unset origin/HEAD) — so the sentence states the general rule, true of
  // all three, rather than listing them. `tree-busy` is NOT reused: it is new
  // in wave 3 (reclaim's rung 6 alone; ws-reap has no emitter of this token at
  // all), and its sentence covers a held `index.lock` FILE standing in the
  // child's own tree (possibly left by a crash — no command need be holding
  // it), never only an in-progress git operation. `branch-gone-checked-out`
  // (D-5944) is the ladder's and the pin's one predicate: the sentence says what
  // was proven, and no retry changes it.
  'not-a-child': 'Overlord did not create this workspace for a run, or its record of which run did is missing or disagrees — so it is never reclaimed automatically. Nothing was removed.',
  'branch-gone-checked-out': 'This worktree is still on a branch that no longer exists, so its HEAD names no commit and its work cannot be kept. Nothing was removed.',
  'paused': 'Reclamation is paused fleet-wide. Nothing was removed; it resumes when the pause is lifted.',
  'attached': 'A terminal is attached to this session, so nothing was removed. Reclamation tries again later.',
  'tree-busy': 'A git operation — a rebase, merge, cherry-pick or revert — is in progress in this worktree, or its index is locked (an `index.lock` file is present, possibly left by a crash), so nothing was removed. Reclamation tries again later.',
  'containment-unproven': 'Overlord cannot prove that the tree at this workspace’s path is its own, so nothing was removed — for example when the path is a symbolic link, is not one plain absolute path, or is not git’s own record of that tree; when the directory belongs to another repository; when a checkout nested inside it is not itself this project’s own worktree, or is one of another repository not proven clean, fully pushed and free of any edit ccd cannot pin elsewhere; or when another session’s record names, sits inside, or is spelled through this same path.',
  // The flavour pair (spec §5.6): neither verb finishes the other's interrupted
  // work. `reap-in-progress` is ws-reclaim's refusal of a ws-reap breadcrumb;
  // `reclaim-in-progress` is ws-reap's refusal of a `reclaim:` one.
  'reap-in-progress': 'An interrupted clean-up of this workspace belongs to ws-reap, and reclamation never finishes another verb’s work. Nothing was removed.',
  'reclaim-in-progress': 'An interrupted reclamation of this workspace is waiting to finish, and ws-reap never finishes another verb’s work. Nothing was removed.',
  // ── ws-expire (workspace lifecycle, spec 2026-09-24 §5.3): an ARCHIVED workspace cleaned up seven days after its
  // archive. Its new words only; every other word it can answer is reused, sentence unedited. The retryable ones say
  // the cleanup tries again; none asks the reader to act, because the lane that will read them (wave 3b) is the
  // server's. `not-archived` is ws-reap's word and keeps its sentence.
  'not-expired': 'This workspace was archived less than seven days ago, so nothing was removed. It is cleaned up seven days after its archive.',
  'child': 'This workspace was created for a run, so it is cleaned up when that run closes, never by the seven-day expiry. Nothing was removed.',
  'live': 'This archived workspace has a session running — a pane, or a service that would start one — so nothing was removed. The cleanup tries again later.',
  'in-use': 'A process on this box has its working directory inside this archived workspace — a shell someone opened there, say — so nothing was removed. The cleanup tries again later.',
  // ── nested-rescue-v1 (disk retention §2.7.1, D-6633). ccd's pin prints these two on a `failed` document, after a rescuable
  // nested repository was found and the rescue was tried: the first is terminal (the repository's objects the main store
  // lacks are over the bound; it is reported, never retried), the second retries (a fetch or a re-prove failed).
  'nested-rescue-too-large': 'A repository nested in this workspace holds more history than the rescue will carry into the attic, so nothing was removed. It is reported, and not tried again.',
  'nested-rescue-failed': 'Rescuing a repository nested in this workspace into the attic did not complete, so nothing was removed. The cleanup tries again later.',
  'not-idle': 'This child worked within the last seven days (its transcript, its session records or its pane), so a stale reclaim left it alone. It is asked again once it has been idle for seven days.',
  'expire-in-progress': 'An interrupted seven-day cleanup of this workspace is waiting to finish, and ws-reap never finishes another verb’s work. Nothing was removed.',
};

/** An OWN key only: `SENTENCES` is a plain object literal, so a bare
 *  `SENTENCES[token]` answers `Object.prototype`'s members for a token such
 *  as `constructor` or `toString` — and the reclaim attention list, which
 *  hands this a journal token as ccd wrote it, would then render a
 *  function's source text as the sentence. */
export function refusalSentence(token: string): string {
  return Object.prototype.hasOwnProperty.call(SENTENCES, token) ? SENTENCES[token]! : `Overlord declined: ${token}.`;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** `ccd ws-audit` stdout → WsAudit, or null when it was not one object — or
 *  when it WAS one object but `reviveWsAudit` could not make a `WsAudit` out
 *  of it (a missing required field, a wrong type, an out-of-vocabulary
 *  `merge.proof`). Either way the route's existing 502 path is what runs;
 *  `reviveWsAudit` itself throws rather than returning null so it can share
 *  `reviveFleetSession`'s literal-return discipline without a second
 *  null-collapsing convention living inside `shared/api.ts` too. */
export function parseAudit(stdout: string): WsAudit | null {
  try {
    const v: unknown = JSON.parse(stdout.trim());
    if (!isRecord(v) || typeof v.verdict !== 'string') return null;
    const sentence = v.verdict === 'reapable' ? '' : refusalSentence(v.verdict);
    try {
      return reviveWsAudit(v, sentence);
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

/**
 * `ccd ws-reap` stdout/code/stderr → ReapResult.
 *
 * **Empty stderr plus a non-zero exit is `indeterminate`, never "failed".**
 * `execFile` yields exactly that when the process was killed at the outer
 * timeout, when the agent disconnected mid-call, and when the server
 * restarted — and in all three cases the filesystem may be in any state
 * between untouched and fully reaped. Saying "failed" would be a claim about
 * disk that ccrc is not entitled to make; the next `ws-audit` reports the
 * breadcrumb and the reap resumes from it.
 */
export function parseReap(stdout: string, code: number, rawStderr: string): ReapResult {
  const stderr = withoutCcdRefusal(rawStderr);
  const text = stdout.trim();
  if (text !== '') {
    try {
      const v: unknown = JSON.parse(text);
      if (isRecord(v)) {
        if (typeof v.refused === 'string') {
          return { ...(v as unknown as ReapResult), sentence: refusalSentence(v.refused) };
        }
        if (typeof v.reaped === 'string') return { ...(v as unknown as ReapResult), sentence: '' };
      }
    } catch { /* fall through to the indeterminate/failed split below */ }
  }
  if (code !== 0 && stderr.trim() === '') {
    return { indeterminate: true, sentence: 'Overlord lost contact while cleaning up. Re-open the workspace to see its state.' };
  }
  return { refused: 'error', detail: stderr.trim(), sentence: stderr.trim() || 'Overlord could not clean up this workspace.' };
}
