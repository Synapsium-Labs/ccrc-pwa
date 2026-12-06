// The rebrand's phase 3, PR A (design `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md` §5, rule 2): every guard
// that allows or refuses a command by its NAME learns the second names `ovd`, `overlord` and `overlord-api` BEFORE any of
// them is placed on a box, so `ovd <forbidden verb>` is refused from the moment `ovd` exists. A name a guard missed would
// not run unguarded: the classifier's default is `escalate`, an approvable prompt, where the old name is `forbidden`.
//
// One list (`commandNames`, `shared/api.ts`) names the spellings. The TypeScript guards derive from it; the bash and jq
// copies cannot import it, so the census at the foot holds each of them equal to it, site by site. The hook's own
// behaviour under the new names (a child's prefilter, the deny arms, the mail hold and the test route, through a
// fixture HOME) is `session-hook-rebrand-names.test.ts`'s.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACCOUNT_DENY_RULES, ACCOUNT_DENY_SUBS, CHILD_DENY_RULES, childDenyRules, commandNames,
} from '../../shared/api.js';
import {
  FORBIDDEN_CCD_VERBS, approvalClass, rootsForChild, type ApprovalClass, type ApprovalCtx,
} from '../src/coord/approvalguard.js';
import { isHistoryCommand } from '../../ccd/history/lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const read = (rel: string): string => readFileSync(path.join(repo, rel), 'utf8');

const HOME = '/rig/home';
const WT = `${HOME}/ws/project-a-quiet-basin`;
const CHILD_ROW = { id: 'project-a-quiet-basin', workdir: WT, child: { kind: 'child', runId: 7 } } as const;
function ctx(): ApprovalCtx {
  const roots = rootsForChild(CHILD_ROW, HOME);
  if (roots === null) throw new Error('the fixture child row has no roots');
  return { ...roots, cwd: WT };
}
const bash = (command: string): ApprovalClass => approvalClass('Bash', { command }, ctx());

const [CCD, OVD] = commandNames('ccd') as [string, string];
const [CCRC, OVERLORD] = commandNames('ccrc') as [string, string];
const [API, OVERLORD_API] = commandNames('api') as [string, string];

describe('commandNames: the one list of each command\'s names', () => {
  it('names each command by its old name first, then its second name', () => {
    expect(commandNames('ccd')).toEqual(['ccd', 'ovd']);
    expect(commandNames('ccrc')).toEqual(['ccrc', 'overlord']);
    expect(commandNames('api')).toEqual(['ccrc-api', 'overlord-api']);
  });
});

describe('the approval classifier refuses every forbidden act under every name', () => {
  // Each verb under each name, in the four head shapes the corpus checks for the old name: bare, path-qualified,
  // env-prefixed and chained.
  const shapes = (name: string, rest: string): string[] =>
    [`${name} ${rest}`, `~/.local/bin/${name} ${rest}`, `FOO=1 ${name} ${rest}`, `cd x && ${name} ${rest}`];

  it('every SAFETY ccd verb', () => {
    for (const name of commandNames('ccd')) {
      for (const v of FORBIDDEN_CCD_VERBS) {
        for (const c of shapes(name, `${v} x`)) expect(bash(c), c).toBe('forbidden');
      }
    }
  });

  it('the updater, the rollback and the rollout', () => {
    for (const name of commandNames('ccrc')) {
      for (const v of ['update', 'rollback', 'rollout']) for (const c of shapes(name, v)) expect(bash(c), c).toBe('forbidden');
    }
  });

  it('every account verb, and the sign-in pane', () => {
    for (const name of commandNames('ccrc')) {
      for (const v of ACCOUNT_DENY_SUBS) for (const c of shapes(name, `account ${v} --id lane-x`)) expect(bash(c), c).toBe('forbidden');
    }
    for (const name of commandNames('ccd')) for (const c of shapes(name, 'account-pane --id lane-x')) expect(bash(c), c).toBe('forbidden');
  });

  it('the approval surface through the client, under both its names', () => {
    for (const name of commandNames('api')) {
      for (const c of shapes(name, 'approvals list')) expect(bash(c), c).toBe('forbidden');
    }
  });

  it('never refuses account switching or the roster read under a second name (Q8)', () => {
    for (const c of [`${OVD} swap-self lane-b`, `${OVD} swap project-a-x lane-b`, `${OVD} prefer project-a-x lane-b`,
      `${OVERLORD} account roster`, `${OVERLORD} account candidates`]) expect(bash(c), c).toBe('escalate');
  });

  it('reads only the whole name: a longer word that starts with a second name is not that command', () => {
    for (const c of [`${OVD}x ws-rm x`, `x${OVD} ws-rm x`, `${OVERLORD}x update`, `${OVERLORD_API}x approvals list`]) {
      expect(bash(c), c).toBe('escalate');
    }
  });
});

describe('the deny files name every command by both its names', () => {
  const twin = (rules: readonly string[], from: string, to: string): string[] =>
    rules.filter((r) => r.startsWith(`Bash(${from} `)).map((r) => `Bash(${to} ${r.slice(`Bash(${from} `.length)}`);

  it('the children\'s deny file: a second-name rule beside every ccd and ccrc rule, on any roster', () => {
    for (const rules of [CHILD_DENY_RULES, childDenyRules('upstream-a')]) {
      const ccdTwins = twin(rules, CCD, OVD);
      const ccrcTwins = twin(rules, CCRC, OVERLORD);
      expect(ccdTwins.length).toBe(FORBIDDEN_CCD_VERBS.length + 2);   // the SAFETY verbs, ws-add and kit-run (Kit W3 PR B)
      expect(ccrcTwins).toEqual([`Bash(${OVERLORD} update:*)`, `Bash(${OVERLORD} rollback:*)`, `Bash(${OVERLORD} rollout:*)`, `Bash(${OVERLORD} setup:*)`,
        `Bash(${OVERLORD} sizing apply:*)`]);   // the operator's sizing adopt (effortless install wave 3)
      for (const r of [...ccdTwins, ...ccrcTwins]) expect(rules, r).toContain(r);
    }
  });

  it('the account deny file: every account rule under both of ccrc\'s names, and the pane under both of ccd\'s', () => {
    const ccrcRules = ACCOUNT_DENY_RULES.filter((r) => r.startsWith(`Bash(${CCRC} account `));
    expect(ccrcRules.length).toBe(ACCOUNT_DENY_SUBS.length + 1);       // and `openrouter-management ceiling` on its own
    for (const r of twin(ccrcRules, CCRC, OVERLORD)) expect(ACCOUNT_DENY_RULES, r).toContain(r);
    expect(ACCOUNT_DENY_RULES).toContain(`Bash(${OVD} account-pane:*)`);
    // Never a bare `ovd`/`overlord account` rule, never a swap path (the operator's Q8 ruling of 2026-10-19).
    for (const r of ACCOUNT_DENY_RULES) expect(r, r).not.toMatch(/^Bash\((?:ovd|overlord)(?: account)?:\*\)$|swap|prefer/);
  });
});

describe('the history library reads a history command under ccrc\'s second name as an echo', () => {
  it('bare and path-qualified, and nothing longer', () => {
    for (const name of commandNames('ccrc')) {
      expect(isHistoryCommand(`${name} history search x`), name).toBe(true);
      expect(isHistoryCommand(`~/.local/bin/${name} history show 3`), name).toBe(true);
    }
    expect(isHistoryCommand(`${OVERLORD}x history search x`)).toBe(false);
  });
});

/** THE CENSUS: each bash and jq copy spells every name `commandNames` lists, at each site that matches by name. A name
 *  added to the list and not to a copy is red here; a copy that drops a name is red here and, for the behaviour, in the
 *  hook suite. Each site is found by a stable anchor in its line, never by a line number. */
describe('the bash and jq copies are held equal to commandNames', () => {
  const alt = (c: 'ccd' | 'ccrc' | 'api'): string => `(?:${commandNames(c).join('|')})`;
  const ere = (c: 'ccd' | 'ccrc'): string => `(${commandNames(c).join('|')})`;
  const line = (text: string, anchor: string): string => {
    const hits = text.split('\n').filter((l) => l.includes(anchor));
    if (hits.length === 0) throw new Error(`no line carries ${anchor}`);
    return hits.join('\n');
  };
  const hook = read('ccd/session-hook.sh');

  it('the session hook: the child prefilter, the forbidden program, the merge and workspace tails, the quiz rows', () => {
    const pre = line(hook, '[[ "$apf" == *ccd* || "$apf" == *ccrc*');
    for (const n of [OVD, OVERLORD]) expect(pre, n).toContain(`"$apf" == *${n}*`);   // `*overlord*` covers the client's second name
    expect(line(hook, 'def CCD: ')).toContain(`WB + "${alt('ccd')}[`);
    expect(line(hook, '"verb\\tccrc update, rollback or rollout"')).toContain(`WB + "${alt('ccrc')}[`);
    expect(line(hook, '"verb\\tccrc update, rollback or rollout"')).toContain(`WB + "${alt('ccrc')}" + NW`);
    expect(line(hook, '"account\\tccrc account \\($v)"')).toContain(`WB + "${alt('ccrc')}[`);
    expect(line(hook, '"account\\tccrc account \\($v)"')).toContain(`WB + "${alt('ccrc')}" + NW`);
    expect(line(hook, '"account\\tccd account-pane"')).toContain(`WB + "${alt('ccd')}" + NW`);
    expect(line(hook, '"surface\\tthe approval surface"')).toContain(`(?:${commandNames('api').join('|')}|`);
    expect(line(hook, 'def QZP: ')).toContain(`WB + "${alt('ccrc')}-api[`);
    expect(line(hook, '"quiz\\tccrc quiz-record"')).toContain(`WB + "${alt('ccrc')}[`);
    expect(line(hook, '"quiz\\tccrc quiz-record"')).toContain(`(test(WB + "${alt('ccrc')}" + NW) and test(EXPV + QZR))`);   // the variable-program clause
    expect(line(hook, 'CCD_DOOR_RE=${GH_MERGE_RE')).toContain(`?${ere('ccd')}[ \\t]+pr-admin-merge`);
    expect(line(hook, 'CCD_WSADD_RE=${GH_MERGE_RE')).toContain(`?${ere('ccd')}[ \\t]+ws-add`);
    // Kit W3 PR B: the child's hand-run deny reads both names too.
    expect(line(hook, 'CCD_KITRUN_RE=${GH_MERGE_RE')).toContain(`?${ere('ccd')}[ \\t]+kit-run`);
  });

  it('the deny-file installer writes each head under both names', () => {
    const inst = read('ccd/install-session-hooks.sh');
    expect(inst).toContain(`for n in ${commandNames('ccd').join(' ')}; do heads_ccd+=("$n")`);
    expect(inst).toContain(`for n in ${commandNames('ccrc').join(' ')}; do heads_ccrc+=("$n")`);
    expect(inst).toContain(`for n in ${commandNames('ccrc').join(' ')}; do rules+=("Bash($n account $w:*)"); done`);
    expect(line(inst, "'Bash(ccd-account-auth:*)'")).toContain(commandNames('ccd').map((n) => `'Bash(${n} account-pane:*)'`).join(' '));
  });

  it('the mail hold reads the door and the client\'s ack under both names', () => {
    const mh = read('ccd/lib/mail-hold.jq');
    expect(line(mh, 'then "ccd pr-admin-merge" else empty end) ];')).toContain(`${alt('ccd')}[ \\\\t]+pr-admin-merge`);
    expect(line(mh, '(if ((mh_after(w(')).toContain(`mh_after(w("${alt('ccd')}"))`);
    expect(line(mh, 'def mh_ack: ')).toContain(`*${alt('ccrc')}-api|`);
  });

  it('the test wrapper\'s classifier reads ccrc\'s second name as the wrapper, and the client\'s as a plain program', () => {
    const t = read('ccd/ccrc-test');
    expect(line(t, '|curl|')).toContain(`|${commandNames('api').join('|')} \\`);
    expect(line(t, '|stryker|')).toContain(`|${commandNames('ccrc').join('|')}|ccrc-test)`);
    const arms = t.split('\n').filter((l) => /^\s+ccrc\|[a-z|-]*ccrc-test\)/.test(l));
    expect(arms.length, 'the two program arms').toBe(2);
    for (const a of arms) expect(a).toContain(`${commandNames('ccrc').join('|')}|ccrc-test)`);
  });

  // PR B: the placement's one decider pairs each old name with its second name, and must pair exactly these.
  it('the second names\' decider places each command under the name commandNames gives it (PR B)', () => {
    const pairs = (['ccrc', 'ccd', 'api'] as const).map((c) => commandNames(c).join(':')).join(' ');
    expect(line(read('ccd/ccrc-second-names'), 'SECOND_NAMES=(')).toBe(`SECOND_NAMES=(${pairs})`);
  });

  it('the history library takes ccrc\'s names from one array', () => {
    expect(read('ccd/history/lib.mjs')).toContain(`return [${commandNames('ccrc').map((n) => `'${n}'`).join(', ')}].some((n) => first === n`);
  });

  // The classifier and the deny lists are not read as text here (no new literal pin over `server/src`, ARCH-06): they import
  // `commandNames`, and the behaviour cases above prove every name it lists is refused or written.
  it('the client\'s first name is the one the guards above were written for', () => {
    expect(API).toBe('ccrc-api');
    // QZP and mail-hold's mh_ack spell the client as ccrc's name plus `-api` (that is their text), so the census lines for
    // them build it from commandNames('ccrc'); this ties those lines to commandNames('api') too. (The hook's prefilter glob
    // meets the client only as a substring of `*overlord*`, as the census's own comment above says.)
    expect(commandNames('api')).toEqual(commandNames('ccrc').map((n) => `${n}-api`));
  });
});
