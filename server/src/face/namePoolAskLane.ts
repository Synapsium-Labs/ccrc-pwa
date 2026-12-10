// The name pool's ask lane (delegated rulings design 2026-12-02 sections 4.2 and 6.3; plan `2026-12-04-dr-name-pool.md`
// Task 6). Ring L4, context C6: the server's own lane, run in the inbox wake's tick before the wake (Q7, ruled by call 3233),
// so an ask it opens is a row of the same tick's wake. For each character it reads the facts, asks the L1 decider
// (`namePool.ts#namePoolAskVerdict`) and acts on the answer: it decides nothing.
//
// The facts, each through its one reader, read once a pass: the designation (`CoordStore.designationRead`), the effective rung
// (the follow-up lane's port, `followUpLane.ts#followUpLanePortOf`'s `rung`), the open asks (`CoordStore.namePoolOpenAsks`),
// and per character the last answered batch (`CoordStore.namePoolLastAnswer`) and the unused names the die can roll
// (`CoordStore.namePoolUnused` under `namePool.ts#namePoolServed` over the private-name list, `readPrivateNameList`). A read
// that fails is unmeasured, and the decider holds on it. The writes are `CoordStore.writeNamePool`'s `open-ask` and
// `expire-ask`, the tables' one writer.
//
// It holds one thing in memory, the word it last logged for each character (a hold, or a write that failed or was refused), so
// one `ccrc-server:` line is written when the word changes and never one a pass (the wake's manner). The mark is cleared only
// by a write that succeeds, so a write that keeps failing is logged once (review 4890 F6). Its lines carry the character
// word, ask ids and server words, never a name.
import { CHARACTERS, type Character } from '../../../shared/face.js';
import type { Rung } from '../../../shared/overlord-ladder.js';
import type { WatcherCoordPort } from '../coord/ports.js';
import { namePoolAskVerdict, namePoolServed, type NamePoolAskFacts, type NamePoolHold, type PoolListRead } from './namePool.js';

export interface NamePoolAskPorts {
  readonly coord: Pick<WatcherCoordPort, 'designationRead' | 'namePoolOpenAsks' | 'namePoolLastAnswer' | 'namePoolUnused' | 'writeNamePool'>;
  /** The effective rung, or the reason it could not be read. */
  readonly rung: () => { readonly kind: 'measured'; readonly value: Rung } | { readonly kind: 'unmeasured'; readonly why: string };
  /** The private-name list as `readPrivateNameList` answers it. */
  readonly list: () => PoolListRead;
  readonly log: (line: string) => void;
}

const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function createNamePoolAskLane(ports: NamePoolAskPorts): { pass(now: number): void } {
  const lastWord = new Map<Character, string>();
  /** Log `line` only when `word` is not the one last logged for `character`, and keep it as that word. */
  const once = (character: Character, word: string, line: () => string): void => {
    if (lastWord.get(character) !== word) ports.log(line());
    lastWord.set(character, word);
  };
  const holdWith = (character: Character, why: NamePoolHold): void =>
    once(character, `hold ${why}`, () => `ccrc-server: the name pool ask holds for ${character}: ${why}`);
  return {
    pass(now) {
      const designated = ((): NamePoolAskFacts['designated'] => {
        try {
          const d = ports.coord.designationRead();
          return d.kind === 'designated' ? 'yes' : d.kind === 'not-designated' ? 'no' : 'unmeasured';
        } catch { return 'unmeasured'; }
      })();
      const rung = ((): NamePoolAskFacts['rung'] => {
        try { const r = ports.rung(); return r.kind === 'measured' ? r.value : 'unmeasured'; } catch { return 'unmeasured'; }
      })();
      const open = ((): readonly { askId: number; character: Character; askedAt: number }[] | 'unmeasured' => {
        try { return ports.coord.namePoolOpenAsks(); } catch { return 'unmeasured'; }
      })();
      const list = ((): PoolListRead => { try { return ports.list(); } catch { return { state: 'unreadable' }; } })();
      for (const character of CHARACTERS) {
        const openAsk: NamePoolAskFacts['openAsk'] = open === 'unmeasured' ? 'unmeasured'
          : ((a) => (a === undefined ? null : { askId: a.askId, askedAt: a.askedAt }))(open.find((a) => a.character === character));
        const lastAnsweredAt = ((): NamePoolAskFacts['lastAnsweredAt'] => {
          try { return ports.coord.namePoolLastAnswer(character); } catch { return 'unmeasured'; }
        })();
        const unused = ((): NamePoolAskFacts['unused'] => {
          if (list.state === 'unreadable') return 'unmeasured';
          try {
            const served = namePoolServed(ports.coord.namePoolUnused(character), list);
            return served === 'list-unreadable' ? 'unmeasured' : served.length;
          } catch { return 'unmeasured'; }
        })();
        const verdict = namePoolAskVerdict({ designated, rung, unused, openAsk, lastAnsweredAt, now });
        if (verdict.kind === 'hold') { holdWith(character, verdict.why); continue; }
        const what = verdict.kind === 'open' ? 'open' : `expire ask ${verdict.askId}`;
        try {
          const w = verdict.kind === 'open'
            ? ports.coord.writeNamePool({ op: 'open-ask', character, at: now })
            : ports.coord.writeNamePool({ op: 'expire-ask', askId: verdict.askId, at: now });
          if (!w.ok) {
            once(character, `refused ${what} ${w.error}`, () => `ccrc-server: the name pool ask for ${character} could not ${what}: ${w.error}`);
            continue;
          }
          lastWord.delete(character);
          if (verdict.kind === 'expire') ports.log(`ccrc-server: the name pool ask ${verdict.askId} for ${character} ended unanswered`);
        } catch (err) {
          once(character, `threw ${what}`, () => `ccrc-server: the name pool ask lane's write for ${character} failed: ${errText(err)}`);
        }
      }
    },
  };
}
