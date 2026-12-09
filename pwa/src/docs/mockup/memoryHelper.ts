// The frame's helper (design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3.3 "Budget", §4.1 what a page
// is given, §4.2 "Rate", §4.3 the `localStorage` face, §7.2 the crossing, §8 row T5; plan
// `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Task M2a.3). Ring L1: one constant, one pure builder and two
// terms derived from it, no DOM, no I/O, no clock. The build (`load.ts`) writes its text as the first script of the page's
// head, after the click guard and before the fetch shim and every script of the page's own, for every scripted opening that is
// given a `MemoryOpening`. It is built as `shim.ts` builds the fetch shim: its code, the data written by `scriptJson`, a tail.
//
// What the text does in the frame, and where each decision is the console's and not its own:
//   * `window.pageMemory` (`read`, `save`), a frozen object defined unwritable and unconfigurable. `read` parses the visit's
//     JSON text on every call, so the page always holds a fresh copy. `save` answers a promise: at once for `none`
//     (`no-memory-here`), for `read-only` (`not-kept-here`) and for the three limits the helper can measure itself
//     (`value-too-large`, `page-full`, and `not-accepted` for a value JSON cannot carry); otherwise the visit takes the change
//     at once and the promise waits for the console's answer. The helper keeps NO key rule: a key the console's rule refuses is
//     posted, and the console answers it (`memoryWire.ts#saveVerdict`).
//   * The flush: one timer of `PAGE_MEMORY_FLUSH_MS`, and per changed key one `save` message with the latest state (a removal
//     has no `value`). Nothing is posted before the console's one `hello` has handed the helper its port.
//   * `localStorage` and `sessionStorage`, replaced by faces over the visit, so a page written for the web reads back its own
//     writes. Only `keep` posts what the `localStorage` face changes; `read-only` and `none` hold the visit's writes over the
//     seed (or nothing) and post nothing. `setItem` throws `QuotaExceededError` for a value or a page over its size limit and
//     for nothing else, however often it is called.
// The message grammar is `memoryWire.ts#parseFrameMessage`'s: a `ready` of exactly `t`, `v` and `nonce`, a `save` of exactly
// `t`, `v`, `n` and `key` (and `value` for a set). Every number, the version and every refusal word is read from its one home
// (`shared/pageMemory.ts`, `shared/refusal.ts`, `memoryWire.ts`) and written into the text by a template, never typed in it.
//
// The text holds none of `</script`, `<!--`, `<script`, `<iframe`, `srcdoc` or `default-src` and no two characters `</`
// (`docs-memory-helper.test.ts` says so), and every byte a page controls (the seed) is written by `scriptJson`, which no byte can
// end.
import {
  PAGE_MEMORY_FLUSH_MS, PAGE_MEMORY_MAX_KEYS, PAGE_MEMORY_MAX_PAGE_BYTES, PAGE_MEMORY_MAX_VALUE_BYTES,
  type PageMemorySeed, type PageMemoryWhy,
} from '../../../../shared/pageMemory';
import { PAGE_MEMORY_NOT_HELD } from '../../../../shared/refusal';
import { MEMORY_WIRE_VERSION, type KeepOpening, type MemoryOpening } from './memoryWire';
import { scriptJson } from './modules';

/** The helper's first characters, by which a test finds it. It differs from the fetch shim's mark. */
export const MEMORY_HELPER_MARK = "(function(c){'use strict';";

/** A refusal word as it is written into the text: checked against the closed set at compile time. */
const word = (w: PageMemoryWhy): PageMemoryWhy => w;

/** The helper's code around its data: `c.m` is the opening's mode, `c.s` the seed (`{nonce, epoch, revision, values}`, each value
 *  `[key, valueJson, rev]`) or null. Plain ES2017; the only global it defines is `pageMemory`. */
const HELPER_HEAD = [
  MEMORY_HELPER_MARK,
  `var W=window,M=c.m,S=c.s,K=M==='keep',V=${MEMORY_WIRE_VERSION},E=new TextEncoder();`,
  `var MAXV=${PAGE_MEMORY_MAX_VALUE_BYTES},MAXP=${PAGE_MEMORY_MAX_PAGE_BYTES},MAXK=${PAGE_MEMORY_MAX_KEYS},FLUSH=${PAGE_MEMORY_FLUSH_MS};`,
  `var NA='${word('not-accepted')}',BIG='${word('value-too-large')}',FULL='${word('page-full')}';`,
  'var conf=new Map(),vis=new Map(),dirty=new Map(),sent=new Map(),out=new Map(),used=0,seq=0,timer=0,port=null;',
  'function B(s){return E.encode(s).length;}',
  'if(S){for(var i=0;i<S.values.length;i++){var e=S.values[i];conf.set(e[0],e[1]);vis.set(e[0],e[1]);used+=B(e[0])+B(e[1]);}}',
  // The visit's own state: a change to `vis` and its byte total, and what a change would leave of the limits.
  'function put(k,t){var o=vis.get(k);if(o!==undefined)used-=B(k)+B(o);if(t===undefined)vis.delete(k);else{vis.set(k,t);used+=B(k)+B(t);}}',
  "function room(k,t){if(t===undefined)return '';if(B(t)>MAXV)return BIG;var o=vis.get(k),n=used+B(k)+B(t)-(o===undefined?0:B(k)+B(o));return (vis.size+(o===undefined?1:0)>MAXK||n>MAXP)?FULL:'';}",
  // The flush: the latest state of each changed key, one message each, once the port has come. A key's EXPECTED state is the value of
  // its highest-numbered send still out (posted, not answered), else the value the console confirmed (`conf`): what the console
  // holds once everything posted has landed. A dirty removal of a key whose expected state is already absent is not posted and
  // its waiting promises answer ok at once, which is what the console answers a removal of a key it does not hold. Why the figure
  // of design §4.2 "Rate" then holds (carried finding 1 of wave M2b): a flush carries one message for each changed key, so at
  // most 1 000 sets (`page-full` bounds the page's keys at `MAXK`), and a removal only of a key whose expected state is present;
  // the expected state is what the page's visible state was as of the last flush, which `page-full` bounds at 1 000 keys, so a
  // flush carries at most 1 000 removals and at most 2 000 messages, whatever the page removed and set between two flushes.
  'function arm(){if(port!==null&&timer===0)timer=setTimeout(flush,FLUSH);}',
  'function queue(k,t,r){var d=dirty.get(k);if(d===undefined){d={t:t,r:[]};dirty.set(k,d);}d.t=t;if(r!==null)d.r.push(r);arm();}',
  'function ex(k){var a=out.get(k);return a!==undefined?a[a.length-1].t:conf.get(k);}',
  // A removal not posted because a removal of its key is still out waits for that send's answer, so the page is never told a
  // removal landed that the console refused; with nothing out it answers ok at once.
  'function flush(){timer=0;if(port===null)return;dirty.forEach(function(d,k){if(d.t===undefined&&ex(k)===undefined){var a=out.get(k);'
  + 'if(a!==undefined){var q=sent.get(a[a.length-1].n).r;d.r.forEach(function(r){q.push(r);});}else d.r.forEach(function(r){r({ok:true});});return;}'
  + "var n=seq;seq+=1;var m={t:'save',v:V,n:n,key:k};if(d.t!==undefined)m.value=d.t;sent.set(n,{k:k,t:d.t,r:d.r});"
  + 'var a=out.get(k);if(a===undefined){a=[];out.set(k,a);}a.push({n:n,t:d.t});port.postMessage(m);});dirty.clear();}',
  // A change the visit takes: refused by a limit it can measure, else taken at once and, when the opening keeps, queued.
  "function take(k,t){var w=room(k,t);if(w!=='')return w;put(k,t);if(K)queue(k,t,null);return '';}",
  // The console's answers on the port: settle the waiting promises, confirm or fall back.
  "function answer(e){var d=e&&e.data;if(!d||typeof d!=='object'||d.v!==V||typeof d.n!=='number')return;var s=sent.get(d.n);if(s===undefined)return;var ok=d.t==='saved';if(!ok&&d.t!=='refused')return;"
  // An answered send leaves its key's record of what is out; a key with none out is not kept.
  + 'sent.delete(d.n);var o=out.get(s.k);o.splice(o.findIndex(function(x){return x.n===d.n;}),1);if(o.length===0)out.delete(s.k);if(ok){if(s.t===undefined)conf.delete(s.k);else conf.set(s.k,s.t);}'
  // After EVERY answer for a key the page has not changed since its last flush, the visible value is the key's expected state: an
  // earlier number landing after a later one was refused leaves the earlier value (carried finding 2 of wave M2b; the console's
  // hold can refuse the later number at once, D-9466), and with nothing out it is the confirmed value.
  + 'if(!dirty.has(s.k))put(s.k,ex(s.k));'
  + "var a=ok?{ok:true}:{ok:false,why:typeof d.why==='string'?d.why:NA};s.r.forEach(function(r){r(a);});}",
  // The one hello: exactly `{t:'hello',v:1}` with a port. The helper keeps the port and takes the listener off.
  "function hello(e){var d=e.data,p=e.ports&&e.ports[0];if(!p||!d||typeof d!=='object'||Object.keys(d).length!==2||d.t!=='hello'||d.v!==V)return;"
  + "port=p;W.removeEventListener('message',hello);p.onmessage=answer;p.postMessage({t:'ready',v:V,nonce:S.nonce});if(dirty.size>0)arm();}",
  "if(K)W.addEventListener('message',hello);",
  // window.pageMemory.
  'function no(w){return Promise.resolve({ok:false,why:w});}',
  "var api=Object.freeze({read:function(k){var t=(K?vis:conf).get(String(k));return t===undefined?undefined:JSON.parse(t);},"
  + `save:function(k,v){if(M==='none')return no('${PAGE_MEMORY_NOT_HELD}');if(!K)return no('${word('not-kept-here')}');k=String(k);var t;`
  + 'try{t=v===undefined?undefined:JSON.stringify(v);}catch(x){return no(NA);}'
  + "if(v!==undefined&&typeof t!=='string')return no(NA);var w=room(k,t);if(w!=='')return no(w);put(k,t);"
  + 'return new Promise(function(r){queue(k,t,r);});}});',
  "Object.defineProperty(W,'pageMemory',{value:api,enumerable:true});",
  // The storage faces: strings over a store's own reads and writes. `s` answers a refusal word or ''.
  'function face(g,s,d,ks){var o={getItem:function(k){return g(String(k));},'
  + "setItem:function(k,v){var w=s(String(k),String(v));if(w===BIG||w===FULL)throw new DOMException('The quota has been exceeded.','QuotaExceededError');},"
  + 'removeItem:function(k){d(String(k));},clear:function(){ks().forEach(function(k){d(k);});},'
  + 'key:function(i){var v=ks()[Number(i)];return v===undefined?null:v;}};'
  + "Object.defineProperty(o,'length',{enumerable:true,get:function(){return ks().length;}});return o;}",
  "function lget(k){var t=vis.get(k);if(t===undefined)return null;var v;try{v=JSON.parse(t);}catch(x){return t;}return typeof v==='string'?v:t;}",
  'function lset(k,s){return take(k,JSON.stringify(s));}',
  'function ldel(k){if(vis.has(k))take(k,undefined);}',
  'function lkeys(){return Array.from(vis.keys());}',
  'var ses=new Map();',
  'function sget(k){return ses.has(k)?ses.get(k):null;}',
  "function sset(k,s){ses.set(k,s);return '';}",
  'function sdel(k){ses.delete(k);}',
  'function skeys(){return Array.from(ses.keys());}',
  'function def(n,f){try{Object.defineProperty(W,n,{configurable:true,enumerable:true,get:function(){return f;}});}catch(x){}}',
  "def('localStorage',face(lget,lset,ldel,lkeys));",
  "def('sessionStorage',face(sget,sset,sdel,skeys));",
  '})(',
].join('\n');
const HELPER_TAIL = ');';

/** The helper's text for an opening: its code with the mode and the seed written by `scriptJson`, so no key or value a page
 *  stored can end the script element it sits in. The ONE writer of the helper and its seed (design T5). Whether saves may be
 *  posted is read from `opening.mode` (`keep` only), never from the seed. */
export function memoryHelperScript(opening: MemoryOpening): string {
  const seed = opening.mode === 'none' ? null : {
    nonce: opening.seed.nonce,
    epoch: opening.seed.epoch,
    revision: opening.seed.revision,
    values: opening.seed.values.map(([key, valueJson, rev]) => [key, valueJson, rev]),
  };
  return HELPER_HEAD + scriptJson({ m: opening.mode, s: seed }) + HELPER_TAIL;
}

// ===== The terms the build and the cap read (design §3.3 "Budget") =====

const MAX = Number.MAX_SAFE_INTEGER;
/** The largest numbers a seed's frame holds: a 32-character nonce and the largest safe integers, no values. */
const FLOOR_SEED: PageMemorySeed = { nonce: 'f'.repeat(32), epoch: MAX, revision: MAX, values: [] };
/** A keep opening over a seed. Its target and place do not reach the text. */
const keepWith = (seed: PageMemorySeed): KeepOpening => ({
  mode: 'keep', target: { kind: 'folder', label: '', section: '', path: '' }, place: { kind: 'folder' }, seed,
});

/** The seedless helper's own exact length: the longest of the writer's texts for a `none` opening and for `keep` and
 *  `read-only` openings with an empty seed at the largest numbers. Derived from the writer itself, never a literal; the case
 *  "the helper's ceiling" pins it under a stated figure, so the helper's growth is a reviewed change. */
export const MEMORY_HELPER_CHARS = Math.max(
  memoryHelperScript({ mode: 'none' }).length,
  memoryHelperScript(keepWith(FLOOR_SEED)).length,
  memoryHelperScript({ mode: 'read-only', seed: FLOOR_SEED }).length,
);

/** One seed entry's own characters at the largest revision, its comma included: the text with two empty entries less its text
 *  with one. */
const ENTRY_CHARS = memoryHelperScript(keepWith({ ...FLOOR_SEED, values: [['', '', MAX], ['', '', MAX]] })).length
  - memoryHelperScript(keepWith({ ...FLOOR_SEED, values: [['', '', MAX]] })).length;

/** The most characters a seed adds beyond `MEMORY_HELPER_CHARS`: the key limit times one entry's own characters, plus six
 *  characters for each byte of the page limit (`scriptJson` grows a byte to at most six; a value's JSON text written as a string
 *  grows `"` and `\` to two, which six covers). */
export const MEMORY_SEED_MAX_CHARS = PAGE_MEMORY_MAX_KEYS * ENTRY_CHARS + 6 * PAGE_MEMORY_MAX_PAGE_BYTES;
