// The build capture's drive against Claude Code builds from 2.1.330 on (overlord wave 281, note
// docs/superpowers/programs/overlord/capture-new-builds.md). Two changes in the build stalled every capture, measured on 2.1.330,
// 2.1.331 and 2.1.332 against the stand-in in a scratch home:
// 1. Each request's `messages` ends with a message whose role is `system` (the environment block), after the user's prompt or
//    tool result. The stand-in read only the very last message as the user's turn, so it never saw step one's mark and the
//    turn ended with no tool call (the drive stalled at step 3).
// 2. With no permission mode in its settings the build starts in `auto`, which runs the drive's write with no prompt, so no
//    PermissionRequest is raised. The seeded settings now pin `default`.
// The fixtures below are the request log's shapes, reduced: the role sequence and the blocks the rule reads, nothing else.
import { describe, expect, it } from 'vitest';
import { CAPTURE_WRITE_COMMAND } from '../../shared/claudeBuildCapture.js';
import { CAPTURE_CD_COMMAND, CAPTURE_MARK, captureSettings, standInReply } from '../src/testbox/capture.js';

const TOOLS = [{ name: 'Agent' }, { name: 'Bash' }, { name: 'Read' }];
/** The trailing system-role message, as the build sends it (its text cut to its heading). */
const SYSTEM = { role: 'system', content: [{ type: 'text', text: '# Environment\nYou have been invoked in the following environment:' }] };
/** The user's prompt as the build sends it: reminder blocks first, the typed prompt last. */
const prompt = (text: string): Record<string, unknown> => ({
  role: 'user',
  content: [{ type: 'text', text: '<system-reminder>\ncontext\n</system-reminder>' }, { type: 'text', text }],
});
const turn = (text: string): Record<string, unknown> => ({ model: 'm-1', stream: true, tools: TOOLS, messages: [prompt(text), SYSTEM] });
/** A tool call's round trip, the build's shape from 2.1.330: user, system, assistant (the call), user (its result), system. */
const afterCall = (command: string): Record<string, unknown> => ({
  model: 'm-1', stream: true, tools: TOOLS,
  messages: [
    prompt(CAPTURE_MARK.one), SYSTEM,
    { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_x', name: 'Bash', input: { command, description: 'd' } }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_x', content: '(Bash completed with no output)' }] },
    SYSTEM,
  ],
});

describe('the stand-in reads the turn behind a trailing system message (builds from 2.1.330)', () => {
  it('step one: the cd, not a text reply', () => {
    expect(standInReply(turn(CAPTURE_MARK.one))).toEqual({ kind: 'tool', name: 'Bash', input: { command: CAPTURE_CD_COMMAND, description: 'ccrc capture: move into sub' } });
  });
  it('after the cd: the write; after the write: the closing text', () => {
    expect(standInReply(afterCall(CAPTURE_CD_COMMAND))).toMatchObject({ kind: 'tool', name: 'Bash', input: { command: CAPTURE_WRITE_COMMAND } });
    expect(standInReply(afterCall(CAPTURE_WRITE_COMMAND))).toEqual({ kind: 'text', text: 'ccrc capture: done' });
  });
  it('step two: the subagent; step three: the refusal', () => {
    expect(standInReply(turn(CAPTURE_MARK.two))).toMatchObject({ kind: 'tool', name: 'Agent', input: { prompt: CAPTURE_MARK.subagent } });
    expect(standInReply(turn(CAPTURE_MARK.three))).toMatchObject({ kind: 'error', status: 400 });
  });
  it('the subagent\'s own request, with a trailing system message, gets its short answer', () => {
    expect(standInReply(turn(CAPTURE_MARK.subagent))).toEqual({ kind: 'text', text: 'ok' });
  });
  it('a message of any other role is skipped too, wherever it stands; a user message is never skipped', () => {
    const body = { tools: TOOLS, messages: [{ role: 'developer', content: 'x' }, prompt(CAPTURE_MARK.one), { role: 'tool', content: 'y' }, SYSTEM] };
    expect(standInReply(body)).toMatchObject({ kind: 'tool', input: { command: CAPTURE_CD_COMMAND } });
  });
  it('a conversation that ends with the assistant still reads as no user turn: a short text', () => {
    const body = { tools: TOOLS, messages: [prompt(CAPTURE_MARK.one), { role: 'assistant', content: 'a' }, SYSTEM] };
    expect(standInReply(body)).toEqual({ kind: 'text', text: 'ccrc capture summary' });
  });
});

describe('the seeded settings pin the default permission mode (builds from 2.1.330 start in auto otherwise)', () => {
  it('permissions.defaultMode is default, beside the hooks and the statusline', () => {
    const s = captureSettings(['node', '/r/captureRecord.js']);
    expect(s['permissions']).toEqual({ defaultMode: 'default' });
    expect(Object.keys(s).sort()).toEqual(['hooks', 'permissions', 'statusLine']);
  });
});
