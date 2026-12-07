// BYPASS FIXTURE — MUST NOT COMPILE.
//
// W88 B3, g28's shape for the verb that asks which branches carry one docs path:
// `['docs-where', '--project']` -> `['docs-where']`, i.e. the grant narrowed to
// the bare verb.
//
// `isExecAllowed` is PREFIX-matching, so `['docs-where']` admits the argv the
// server's builder emits exactly as the two-token grant does. What refuses is
// the ENROLMENT in `REQUIRED_VERB_FLAG`: it makes this edit a TS2322 on the
// proof line below and a boot refusal at module load. The agent's row is prefix
// data only (E11), so a bare `docs-where` would admit every positional form
// the verb might grow.
import type { ExecWhitelist, LawfulGrants } from '../../../src/whitelist.js';

const table = {
  tmux: [['has-session']],
  ccd: [['start'], ['docs-where']],
} as const satisfies ExecWhitelist;

export const proven: LawfulGrants<typeof table> = table;
