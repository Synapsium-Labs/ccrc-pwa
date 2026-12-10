// The README's "Workspace holds & programs" section is the operator-facing
// statement of what a hold DOES, and it drifted the moment the second consumer
// shipped: it read "the one thing a hold changes: archiveMerged's gate …
// everything else is unchanged" while ccd already refused `ws-rm` and
// `ws-reap` on a held workspace (the spec's Mechanism 1 lists BOTH consumers).
// An operator who believed that paragraph archived a held workspace, tapped
// "Clean up workspace…" in the same sheet, and met a refusal the README said
// could not exist.
//
// This pins the prose to the SHIPPED rungs rather than to a fixed sentence: it
// greps ccd itself, so if a rung is ever deleted the test fails here too and
// the paragraph gets re-decided instead of quietly becoming false again.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// The path to the ccd script is spelled in exactly ONE file in this tree and
// `single-definition.test.ts` enforces it — import the constant, never re-spell
// it here (this file's first draft did, and that guard caught it).
import { ccdSource } from './ccdWsHelpers.js';
import { MANUAL_PATH } from './manualText.js';
import { CAPS_REFRESH_MS } from '../src/laneSchedule.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readme = readFileSync(path.join(root, MANUAL_PATH), 'utf8');
const ccd = ccdSource();

/** The lifecycle list alone. The ordering assertion below is deliberately
 * scoped here: the README also discusses historical close/open mistakes, and
 * those words must not satisfy the operator instruction. */
const lifecycleSection = (): string => {
  const start = readme.indexOf('**Run lifecycle**');
  expect(start).toBeGreaterThan(-1);
  const end = readme.indexOf('**The mail bus and its token.**', start);
  expect(end).toBeGreaterThan(start);
  return readme.slice(start, end);
};

/** The holds subsection alone — from its own `###` heading to the next
 *  top-level heading — so a match anywhere else in a 500-line README cannot
 *  satisfy an assertion about this paragraph. */
const holdsSection = (): string => {
  const start = readme.indexOf('### Workspace holds & programs');
  expect(start).toBeGreaterThan(-1);
  const end = readme.indexOf('\n## ', start);
  return readme.slice(start, end === -1 ? undefined : end);
};

// D-2745: this passage (the run-lifecycle list, steps 1-6) is pinned TWICE,
// by two suites in two files with different slicers, and neither is
// discoverable from the other. This file's own `lifecycleSection()` above
// ('**Run lifecycle**' → '**The mail bus and its token.**', then this
// describe's own '\n6. ' sub-slice on the crossing) pins the
// operator-visible SENTENCES as literals. `server/test/crossrepo-prose.test.ts`'s
// `lifecyclePassage()` ('**Run lifecycle**' → '\n**The mail bus') pins the
// MECHANISM names (response fields, refusal codes, evidence tokens) over the
// same region. An edit to this passage must be run against BOTH files.
describe('README: run lifecycle ordering (D-2680)', () => {
  it('opens wave N+1 before it closes wave N, so the programme never retires between calls', () => {
    const section = lifecycleSection();
    const open = section.indexOf('open wave N+1');
    const close = section.indexOf('close wave N');

    expect(open, 'the lifecycle never instructs the coordinator to open wave N+1').toBeGreaterThan(-1);
    expect(close, 'the lifecycle never instructs the coordinator to close wave N').toBeGreaterThan(-1);
    expect(open, 'the lifecycle puts close before open and can permanently retire the programme')
      .toBeLessThan(close);
    expect(section).toMatch(/zero open runs/i);
    expect(section).toMatch(/retires (?:the program|permanently)/i);

    const crossingAt = section.indexOf('A cross-project successor opens first');
    const crossing = section.slice(crossingAt, section.indexOf('\n6. ', crossingAt));
    const opened = crossing.indexOf('opens first');
    const closed = crossing.indexOf('close the producer with `final:true`');
    const released = crossing.indexOf('require `released:true`');
    const merged = crossing.indexOf('prove its PR merged at the named producer SHA');
    const dispatched = crossing.indexOf('before dispatching the consumer');

    expect(crossingAt, 'the cross-project lifecycle instruction is missing').toBeGreaterThan(-1);
    expect(closed, 'the crossing does not close its producer with final:true').toBeGreaterThan(opened);
    expect(released, 'the crossing does not require the producer workspace release').toBeGreaterThan(closed);
    expect(merged, 'the crossing does not prove the producer merge at its named SHA').toBeGreaterThan(released);
    expect(dispatched, 'the crossing dispatches before proving the producer merge').toBeGreaterThan(merged);
    expect(crossing).toMatch(/Using `final:false` on that crossing would\s+strand a synthetic/);
  });
});

describe('README: workspace holds', () => {
  it('names every consumer of the hold that ccd actually ships', () => {
    // Both rungs exist, right now, in ccd — `cmd_ws_rm` refuses FATALLY,
    // `cmd_ws_reap` answers a named token on stdout (a die there would put a
    // shell string on a phone screen). That asymmetry is the whole point of
    // this assertion, and it is what the two patterns below pin.
    //
    // BUILD 9a WAVE 3 (task 24): the ws-rm rung used to read
    // `die "held: …"`, and this line matched that spelling. It is now
    // `_lc_refuse destroy "$id" held …`, which emits the refusal to the
    // journal and THEN dies — same fatality, same message, new spelling. The
    // pattern moved with it rather than being deleted, and it is now stricter
    // than what it replaced: `die "held: ` matched a message PREFIX, whereas
    // this names the act and the token, so a rung that keeps the sentence but
    // loses the token no longer passes.
    expect(ccd).toMatch(/_lc_refuse destroy "\$id" held/);
    expect(ccd).toMatch(/"refused":"held"/);
    const section = holdsSection();
    expect(section).toMatch(/ws-rm/);
    expect(section).toMatch(/ws-reap/);
  });

  it('does not claim the archive gate is the only thing a hold changes', () => {
    expect(holdsSection()).not.toMatch(/one thing a hold changes/i);
  });

  it('states the gate with the polarity the code actually has', () => {
    // FIX-WAVE FINDING 8. The paragraph said the gate "gains `held !== null`
    // as an extra conjunct". The code is `if (r.held !== null) continue` — a
    // SKIP — so the conjunct is `held === null`, and as written the README
    // described a gate that auto-archives exactly the workspaces a hold exists
    // to protect and never archives released ones. The two tests above pinned
    // which consumers are named and one forbidden sentence; neither pinned the
    // conjunct, so the inversion was invisible to the very file that exists to
    // stop this paragraph drifting.
    const section = holdsSection();
    expect(section).not.toMatch(/gains\s+`held !== null`/);
    expect(section).toMatch(/`held === null`/);
    // And the spec's own words for it, so a future rewrite that drops the
    // code-shaped spelling still has to say which way round it is.
    expect(section).toMatch(/merged \*\*and unheld\*\*/);
  });

  it('does not claim the server sends the same empty-reason sentence the client does', () => {
    // Same finding's other half: the paragraph said an empty reason refuses
    // "on both the client and ccd itself, with the identical sentence", which
    // omitted the route — the ONLY enforcement for any non-PWA client, and one
    // that answers a bare 400 `bad-request` with no sentence at all.
    const section = holdsSection();
    expect(section).not.toMatch(/on both the client and ccd itself, with the identical sentence/);
    expect(section).toMatch(/bad-request/);
    // The refusal is about whitespace too, in all three layers (ccd's guard
    // strips it, the route and the composer trim) — and ccd is the layer the
    // orchestrator path actually goes through.
    expect(section).toMatch(/whitespace-only/i);
    expect(ccd).toMatch(/\$\{reason\/\/\[\[:space:\]\]\/\}/);
  });

  it('does not undercount the consumers — ccd alone has four rungs', () => {
    const section = holdsSection();
    expect(section).not.toMatch(/exactly two consumers/);
    // All four ccd rungs are real, right now, and each is `-e` (an unreadable
    // hold refuses too).
    expect((ccd.match(/\[\[ -e "\$REG\/\$id\.hold" \]\]/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(section).toMatch(/forget/);
  });

  it('states the archive gate as it now is: an absent hold is NOT sufficient', () => {
    const section = holdsSection();
    // Wave 2 — `archiveMerged` used to ask coord.db too; its announce-only
    // successor `sweepMerged` still does (to pick the reason, not to gate an
    // act), and the by-hand route refuses `run-open`. A section that still
    // says a release re-arms the sweep is describing a build that no longer
    // exists.
    expect(section).toMatch(/open run/i);
    expect(section).toMatch(/run-open/);
    expect(section).toMatch(/force/i);
    // Grounded in the code, not merely asserted in prose.
    const watchTs = readFileSync(path.join(root, 'server', 'src', 'watch.ts'), 'utf8');
    expect(watchTs).toMatch(/openRunsForSession/);
    // Workspace lifecycle wave 2: the code is L0's `ARCHIVE_REFUSALS.runOpen`, declared once and read by the door.
    expect(readFileSync(path.join(root, 'shared', 'api.ts'), 'utf8')).toMatch(/runOpen: 'run-open'/);
    const serverSrc = (readdirSync(path.join(root, 'server', 'src'), { recursive: true }) as string[])
      .filter((f) => f.endsWith('.ts'))
      .map((f) => readFileSync(path.join(root, 'server', 'src', f), 'utf8'));
    expect(serverSrc.some((t) => t.includes('ARCHIVE_REFUSALS.runOpen'))).toBe(true);
  });
});

/**
 * Fix round 2 (task 14 follow-up, Minor #2): the plan owner's own count —
 * this branch has now caught prose overclaiming FOUR times, twice in text
 * an implementer wrote. This section is what makes the fifth one a red
 * suite instead of a reviewer's patience: the `--surface` bullet in "Agent
 * security model" > Exec whitelist, pinned the same way the holds section
 * above is — sliced by its own markers, checked against the code, not
 * against a fixed sentence a future edit could silently falsify again.
 */
const execWhitelistBullet = (): string => {
  const start = readme.indexOf('- **Exec whitelist**:');
  expect(start).toBeGreaterThan(-1);
  const end = readme.indexOf('- **Path whitelist**:', start);
  expect(end).toBeGreaterThan(start);
  return readme.slice(start, end);
};

/** Sentence-split, not the whole bullet — an absolute word ("every"/"all")
 *  used correctly three paragraphs away from `pwa`/`cli` must not trip a
 *  check aimed at one specific false pairing. Split on `.`/`:` followed by
 *  whitespace, which is coarse but keeps each claim in its own window. */
const sentencesOf = (text: string): string[] => text.split(/(?<=[.:])\s+/);

describe('README: the --surface bullet', () => {
  // Fix round 3 (task 14 follow-up, Minor #4): round 2's two negative pins
  // matched the exact WRONG SENTENCE, not the underlying claim — a
  // reworded re-overclaim ("all API stops record pwa", "cli is exclusive
  // to a self-stop") would have sailed past both while still being false.
  // Widened to catch a WIDER set of phrasings of the same two claims.
  //
  // STATED HONESTLY (fix round 4, task 14, Minor #5 — round 3's own comment
  // here claimed these checks "do not depend on round 2's specific phrasing
  // surviving verbatim", i.e. implied they were reword-proof; the reviewer
  // then wrote a DIFFERENT overclaim — "always stamps … without exception",
  // "belongs to … and to nothing else" — that used none of the words either
  // regex looked for, and all 11 tests in this file stayed green against
  // it). These are TEXT scans over a finite word list, exactly the class
  // `single-definition.test.ts` names its own limit for: "these scan TEXT,
  // deliberately… A determined author can evade [one]… The bar is 'a
  // reasonable person adding a copy in the ordinary way is stopped before
  // review', not 'unforgeable'." Same bar here, not a stronger one — the
  // word lists below were widened once, with the specific words the
  // reviewer's own bypass used, and will need widening again the next time
  // someone finds a synonym neither list has yet.
  it('does not claim every/all/always API-reached stops record/stamp pwa, in a wide set of phrasings', () => {
    const bullet = execWhitelistBullet();
    for (const s of sentencesOf(bullet)) {
      if (/\b(every|all|any|always)\b/i.test(s) && /\bpwa\b/i.test(s)
          && (/\brecord/i.test(s) || /\bstamp/i.test(s))) {
        expect(s, `unqualified absolute claim: "${s.trim()}"`).toMatch(/ws-rm/);
      }
      // "without exception" carries the same claim with neither trigger
      // word above present.
      if (/\bwithout exception\b/i.test(s) && /\bpwa\b/i.test(s)) {
        expect(s, `unqualified absolute claim: "${s.trim()}"`).toMatch(/ws-rm/);
      }
    }
    // And the exception is still actually named somewhere — a corrected
    // sentence that goes silent on it is still an overclaim by omission.
    expect(bullet).toMatch(/ws-rm/);
    expect(bullet.toLowerCase()).toMatch(/reap/);
    expect(bullet).toMatch(/forget/);
    // NOT `/archiveMerged/` any more. That assertion bound this bullet's
    // honesty to a FUNCTION NAME, and the function is gone (operator ruling,
    // 2026-09-10 — the merged lane announces and unsupervises nothing). It
    // stayed green only because the corrected README kept the word as history,
    // so the next person to tidy a dead symbol out of the prose would have red
    // this suite for a reason that has nothing to do with what it guards.
    // What must not go silent is the CLAIM: this bullet is about which callers
    // record `_ws_unsupervise`'s own `ccd` default, and the fact worth stating
    // is that none of them now runs unasked.
    expect(bullet.toLowerCase()).toMatch(/unattended/);
    // Grounded in the real default `_ws_unsupervise` falls back to.
    expect(ccd).toMatch(/surface="\$\{2-ccd\}"/);
  });

  it('does not claim cli is reserved/exclusive/only/nothing-else for a session stopping itself', () => {
    for (const s of sentencesOf(execWhitelistBullet())) {
      if (/\bcli\b/i.test(s)) {
        expect(s, `possible exclusivity claim: "${s.trim()}"`)
          .not.toMatch(/\b(reserved|exclusive(ly)?|only|nothing else|belongs to)\b/i);
      }
    }
  });

  it('states the check is CONDITIONAL on the deployed ccd advertising the capability', () => {
    // The hazard this whole round exists to close: an unconditional
    // `--surface` sent to an old ccd parses as a two-argument stop of a
    // session named `<id>---surface` and exits 0 having touched nothing.
    // The bullet must say the send is gated, name the mechanism, and the
    // mechanism must actually exist in the source it claims.
    const bullet = execWhitelistBullet();
    expect(bullet).toMatch(/conditional/i);
    expect(bullet).toMatch(/stop-surface/);
    expect(bullet).toMatch(/stopSurfaceSupported/);
    expect(ccd).toMatch(/echo stop-surface/);
    const ccdargv = readFileSync(path.join(root, 'server', 'src', 'ccdargv.ts'), 'utf8');
    expect(ccdargv).toMatch(/export function stopSurfaceSupported/);
  });

  // Fix round 3, Important #2/#3 — the two corrections that made "never a
  // call that silently does nothing" (kept, deliberately, from round 2's
  // text) actually true. Grounded in the real inverted default and the
  // real local-mode probe, not merely asserted in prose.
  it('states the no-evidence default is INVERTED for this capability, and says why', () => {
    const bullet = execWhitelistBullet();
    expect(bullet).toMatch(/opposite/i);
    expect(bullet).toMatch(/silent success/i);
    const ccdargv = readFileSync(path.join(root, 'server', 'src', 'ccdargv.ts'), 'utf8');
    // WAVE 6: the refusing branch moved into `capSupported`, which
    // `stopSurfaceSupported` now delegates to. BOTH halves are pinned, because
    // either one alone goes green on a real regression: slicing only
    // `capSupported` misses a `stopSurfaceSupported` that quietly stops
    // delegating and re-implements the check with the permitting default.
    const cap = ccdargv.slice(ccdargv.indexOf('export function capSupported'));
    expect(cap, 'the no-evidence branch must refuse, not permit').toMatch(/if \(verbs === null\) return false;/);
    expect(ccdargv, 'stopSurfaceSupported must delegate, not re-implement')
      .toMatch(/return capSupported\(state, 'stop-surface'\);/);
  });

  it('states local mode measures its OWN ccd, not merely the remote one', () => {
    const bullet = execWhitelistBullet();
    expect(bullet).toMatch(/local/i);
    expect(bullet).toMatch(/boot/i);
    const indexTs = readFileSync(path.join(root, 'server', 'src', 'index.ts'), 'utf8');
    expect(indexTs).toMatch(/readLocalCcdCaps/);
    const localcaps = readFileSync(path.join(root, 'server', 'src', 'localcaps.ts'), 'utf8');
    expect(localcaps).toMatch(/export async function readLocalCcdCaps/);
  });

  // Fix round 5 (task 14 follow-up, Important #1 — rated Minor but named
  // as the round's most important item): the round-4 pin above only
  // asserted `index.ts` MENTIONS `readLocalCcdCaps` — true whether the
  // call is awaited or not, so it caught nothing. Measured: re-adding
  // `await` in front of the call left all three suites, including this
  // one, green. This is the branch's recurring failure shape in
  // miniature — the property everyone agrees is the point, guarded by
  // nothing — so it gets both a fast, precise TEXT pin here (the literal
  // regression the reviewer constructed) and a slow, real BEHAVIOURAL one
  // in `server/test/boot.test.ts` (an actual subprocess boot of this
  // exact file, timed, against a genuinely hung ccd — a text pin alone
  // proves the SOURCE was not reverted, not that the PROPERTY holds).
  it('does not await the local-caps read on the boot path — the literal round-4 regression', () => {
    const indexTs = readFileSync(path.join(root, 'server', 'src', 'index.ts'), 'utf8');
    expect(indexTs).not.toMatch(/await\s+readLocalCcdCaps/);
    // And the call is still actually reachable, so this cannot pass by
    // having deleted the call entirely.
    const calls = indexTs.match(/readLocalCcdCaps\s*\(/g) ?? [];
    expect(calls.length).toBeGreaterThan(0);
  });

  it('names the rollback window honestly — bounded, not zero', () => {
    // The one edge the inversion narrows but cannot close: an old ccd
    // exits 0 on the bad argv, so there is no failure to trigger an early
    // re-probe. The bullet must say "60" (CAPS_REFRESH_MS) and must NOT
    // claim the window is instant or the gate is total.
    const bullet = execWhitelistBullet();
    expect(bullet).toMatch(/rollback/i);
    expect(bullet).toMatch(/60/);
    expect(bullet).not.toMatch(/\binstant(ly)?\b/i);
    expect(CAPS_REFRESH_MS, 'the caps lane looks once a minute').toBe(60_000);
  });

  // Fix round 5 (task 14 follow-up, Important #1): round 4's local-mode
  // rollback correction (Important #2 that round) was the one README
  // addition in this whole sequence that shipped with no pin at all —
  // unlike every other correction in this describe block. The claim is
  // sharp and easy to blur back into the bounded fleet-host figure above,
  // which is exactly the failure this bullet exists to prevent a second
  // time.
  it('states local mode\'s rollback exposure has NO bound at all — not the fleet-host 60s figure', () => {
    const bullet = execWhitelistBullet();
    // The two phrases that must survive verbatim-in-substance: "no such
    // timer" (there IS one on the fleet-host side, named two sentences
    // earlier — this one must say the local side lacks it) and an
    // explicit "no bound at all" / "unbounded" statement, plus "restart"
    // as the ONLY stated trigger.
    expect(bullet).toMatch(/no such timer/i);
    expect(bullet).toMatch(/no bound at all/i);
    expect(bullet).toMatch(/restart/i);
    // And it must not accidentally inherit the 60s figure for the LOCAL
    // sentence specifically — the fleet-host sentence above already
    // contains "60"; this checks the LOCAL-mode sentence, split out on its
    // own, does not also claim a numeric bound.
    const localSentence = sentencesOf(bullet).find((s) => /no such timer/i.test(s) || /no bound at all/i.test(s));
    expect(localSentence, 'the local-mode sentence must exist').toBeTruthy();
    for (const s of sentencesOf(bullet)) {
      if (/reopens the exact silent-success/i.test(s)) {
        expect(s, 'the local-mode reopening sentence must not claim a numeric bound').not.toMatch(/\d+\s*seconds?/);
      }
    }
    // Grounded in the real mechanism: one probe, at boot, no timer.
    const localcaps = readFileSync(path.join(root, 'server', 'src', 'localcaps.ts'), 'utf8');
    expect(localcaps).toMatch(/ONE exec, at startup|one probe/i);
    expect(localcaps).not.toMatch(/setInterval/);
  });

  it('the grant it describes (a bare one-token `stop` prefix) is the grant that actually ships', () => {
    const whitelist = readFileSync(path.join(root, 'agent', 'src', 'whitelist.ts'), 'utf8');
    // Loose but load-bearing: `['stop']` appears as its own grant entry, not
    // widened to require a flag the way ws-reap/ws-rename do.
    expect(whitelist).toMatch(/\[\s*'stop'\s*\]/);
    const bullet = execWhitelistBullet();
    expect(bullet).toMatch(/bare one-token/);
  });
});

describe('README: the coordinator-ball push (stall watch wave 5)', () => {
  // `coord-ball-restarts-on-reactivation` (D-3789): the 30 h runs from the later of the last mail on the run and the
  // run's return to work. The sentence that announces the push says so, not only the paragraph after it.
  it('the sentence that names the `⚠ waiting` push says its 30 h restarts on a send-back', () => {
    const sentence = readme.replace(/\s+/g, ' ').split(/(?<=\.)\s+/).find((s) => s.includes('pushes `⚠ waiting`'));
    expect(sentence, 'no README sentence names the push').toBeDefined();
    expect(sentence).toMatch(/30 h/);
    expect(sentence).toMatch(/send-back/);
  });
});
