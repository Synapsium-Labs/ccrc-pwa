// THE PACKAGE BOUNDARY AROUND @overlord/ui, AS TWO MECHANISMS.
//
// `design-system-boundary.test.ts` guards the boundary in one direction: the
// app may not hand-write a class the design system owns. These two guard the
// other direction — what the design system may reach DOWN into, and what the
// app may reach back IN to.
//
// Both rules already existed as prose. `ui/README.md` says of the two value
// imports below: "cheap to reverse now … expensive once more components follow
// the precedent. Do not treat these two as licence." That sentence is enforced
// by nothing, and a comment is a request where a red suite is a mechanism —
// which is this repo's own doctrine, and the reason the wave-2 button drift
// survived long enough to ship ten unstyled buttons.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { rulesOf, selectorList, subjectCompound, PWA_ROOT } from '../design/audit.mjs';
import { OWNED } from './design-system-boundary.test';

const UI_SRC = path.join(import.meta.dirname, '..', '..', 'ui', 'src');

/* ========================================================================== */
/* GUARD A — what @overlord/ui may take from shared/                              */
/* ========================================================================== */

/** The two files allowed to import a shared/ VALUE, and nothing else ever.
 *
 *  A `import type` from shared/ is fine and ubiquitous: seven ui components
 *  carry ccrc wire types, `tsconfig.build.json`'s `rootDir: ".."` exists for
 *  exactly that, and a type import vanishes at build so it can create no
 *  runtime dependency. A bare import does not vanish. `dist/shared/*.js` then
 *  lands beside `dist/ui/`, and the /design-sync converter — the one consumer
 *  of that tree — drags update-management logic along with the button.
 *
 *  These two are recorded as reversible debt in `ui/README.md`. The list is
 *  asserted in BOTH directions, so it can neither grow (a third component
 *  following the precedent) nor go stale (one of them reversed and the entry
 *  left behind, which would quietly re-open the door for its replacement). */
const SHARED_VALUE_IMPORT_ALLOWED = ['components/build-line.tsx', 'components/mail-strip.tsx'];

/** The module specifiers in `source` that import a shared/ VALUE.
 *
 *  Three shapes count as type-only and are skipped: `import type { X } from`,
 *  a named list where EVERY specifier carries an inline `type` prefix, and a
 *  side-effect import (no `from`, so nothing is bound). Anything else binds a
 *  runtime name. The match is non-greedy across newlines because the real
 *  offender — `mail-strip.tsx` — spreads its clause over five lines. */
export function sharedValueImports(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(/\bimport\s+([\s\S]*?)\s*from\s*'([^']+)'/g)) {
    const clause = (m[1] ?? '').trim();
    const spec = m[2] ?? '';
    if (!/(^|\/)\.\.\/shared\//.test(spec) && !spec.startsWith('shared/')) continue;
    if (clause.startsWith('type ')) continue;
    const named = clause.match(/^\{([\s\S]*)\}$/);
    if (named !== null) {
      const parts = (named[1] ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');
      if (parts.every((p) => p.startsWith('type '))) continue;
    }
    out.push(spec);
  }
  return out;
}

/** Every file tsc actually EMITS for `ui`, which is the set this rule governs.
 *
 *  `tsconfig.build.json` excludes `src/**\/*.stories.tsx`, so a story may
 *  value-import freely and several do — `mail-strip.stories.tsx` needs
 *  `MAIL_GATE_HELD_COUNT` to build a fixture the server would actually send.
 *  Nothing a story imports reaches `dist/`, so nothing a story imports reaches
 *  the converter, which is the whole of what this guard protects. */
function builtUiFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...builtUiFiles(p));
    else if (/\.tsx?$/.test(e.name) && !e.name.endsWith('.stories.tsx')) out.push(p);
  }
  return out;
}

describe('what @overlord/ui may take from shared/', () => {
  it('only the two recorded files import a shared/ value', () => {
    const holders = builtUiFiles(UI_SRC)
      .filter((f) => sharedValueImports(readFileSync(f, 'utf8')).length > 0)
      .map((f) => path.relative(UI_SRC, f).split(path.sep).join('/'))
      .sort();
    expect(
      holders,
      'import type from shared/, or move the value down into shared/ and let both sides read it',
    ).toEqual(SHARED_VALUE_IMPORT_ALLOWED);
  });

  // Guards the guard. A matcher that silently matches nothing passes this
  // suite vacuously, which is precisely how the button vocabulary drifted.
  it('reds on a value import, in every shape one is written', () => {
    expect(sharedValueImports("import { pendingTag } from '../../../shared/update-arrow';"))
      .toEqual(['../../../shared/update-arrow']);
    expect(sharedValueImports("import {\n  MAIL_GATE_HELD_MS,\n} from '../../../shared/api';"))
      .toEqual(['../../../shared/api']);
    expect(sharedValueImports("import { type MailGate, heldGate } from '../../../shared/api';"))
      .toEqual(['../../../shared/api']);
    expect(sharedValueImports("import api from '../../../shared/api';"))
      .toEqual(['../../../shared/api']);
    expect(sharedValueImports("import * as api from '../../../shared/api';"))
      .toEqual(['../../../shared/api']);
  });

  it('leaves type-only imports alone, which are the sanctioned shape', () => {
    expect(sharedValueImports("import type { MailSummary } from '../../../shared/api';"))
      .toEqual([]);
    expect(sharedValueImports("import { type MailGate, type MailSummary } from '../../../shared/api';"))
      .toEqual([]);
    expect(sharedValueImports("import type {\n  FleetHealth,\n  NodeWire,\n} from '../../../shared/api';"))
      .toEqual([]);
  });

  it('does not fire on this package’s own imports', () => {
    expect(sharedValueImports("import { cn } from '../lib/cn';")).toEqual([]);
    expect(sharedValueImports("import { motion } from 'framer-motion';")).toEqual([]);
    expect(sharedValueImports("import './mail-strip.css';")).toEqual([]);
    // a path that merely CONTAINS the word, which is not the same package
    expect(sharedValueImports("import { x } from '../lib/shared-helpers';")).toEqual([]);
  });
});

/* ========================================================================== */
/* GUARD B — what the app may reach back into                                 */
/* ========================================================================== */

/** Properties an app sheet may set on a class @overlord/ui owns.
 *
 *  The split is between PLACING a component and REDRESSING one. An app sheet
 *  is the only place that knows a ghost button sits in a two-up action row, or
 *  that a dot is 6px inside a chat meta line — so size, spacing, flow and
 *  position are the call site's business and always were. Appearance is the
 *  component's: a colour, a border, a face or a shadow set from outside is a
 *  second definition of what the thing looks like, living in a sheet the
 *  component's own story never loads. That is how a palette drifts in one
 *  theme only, and the contrast gate cannot see it either, because it reads
 *  the rule it finds and has no opinion about which package should own it.
 *
 *  The remedy for a refused rule is the shape `ui/README.md` already
 *  sanctions: pass a modifier through `className` and let the component
 *  define what the modifier looks like.
 *
 *  Motion is allowed (`transition`, `animation`): `chat.css`'s
 *  `prefers-reduced-motion` block names `.opt` among a dozen app classes to
 *  stop them all at once, and splitting that rule by package would mean two
 *  places to look for "does this honour reduced motion".
 *
 *  Fail-CLOSED by construction: an unlisted property is refused, so a new
 *  appearance property cannot arrive unnoticed. A new LAYOUT property reds
 *  once and is added here, which is the cheap direction to be wrong in. */
const LAYOUT_PROPS = new Set([
  'display', 'position', 'inset', 'top', 'right', 'bottom', 'left', 'z-index',
  'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'margin-block', 'margin-inline',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'padding-block', 'padding-inline',
  'flex', 'flex-grow', 'flex-shrink', 'flex-basis', 'flex-direction', 'flex-wrap',
  'grid-column', 'grid-row', 'grid-area', 'grid-template-columns', 'grid-template-rows',
  'gap', 'row-gap', 'column-gap', 'order', 'box-sizing', 'aspect-ratio',
  'align-items', 'align-self', 'align-content',
  'justify-content', 'justify-self', 'justify-items', 'place-self', 'place-items',
  'overflow', 'overflow-x', 'overflow-y', 'white-space', 'overflow-wrap', 'word-break',
  'transform', 'transform-origin', 'transition', 'animation', 'will-change',
]);

/** The appearance reach-ins that predate this guard, each with its reason.
 *
 *  Asserted in both directions like the import allowlist above: a second
 *  cannot be added silently, and one that is fixed must be removed here or the
 *  census reds as stale.
 *
 *  It was EMPTY for a wave — every entry had named its own fix and each had
 *  been taken — and the seven below are not a regression of that. The six
 *  keycap entries (three since the header's action family, desktop polish
 *  wave 219) are a decision with a measurement behind it, recorded where
 *  the stale half can red on it if the decision is ever reversed; the seventh
 *  sets a length, not an appearance, and is recorded because the census keys
 *  on a selector (its own comment says why).
 *
 *    - the two chat-banner entries called themselves an UNDO of the banner's
 *      own `color` and were measured to be undoing nothing — Button's ghost
 *      declares `text-ink-primary` ON the button, and an element that declares
 *      its own colour never inherits one;
 *    - the limit-fill entry said “the honest fix is a disabled variant on
 *      LimitBar, which has three bands and no fourth”. It has a fourth now.
 *
 *  An empty census is not a weaker guard: the first assertion below still reds
 *  on any new appearance reach-in, and the unit tests under it keep the
 *  matcher honest while there is nothing live for it to find. */
const APPEARANCE_CENSUS: Record<string, string> = {
  // THE TWO KEYCAP GROUNDS, and they are here on purpose rather than as debt.
  // `Keycap` owns the shape; both of its grounds stay in chat.css because the
  // terminal's is `color-mix(in srgb, var(--ink-on-well) 9%, transparent)` and
  // `utility-pairs.test.ts` resolves a utility back to a token through
  // theme.css's `@theme` block — an arbitrary `bg-[color-mix(…)]` has no stem
  // there. Moved into a variant, that pair would be measured by NEITHER half
  // of the gate: not by audit.mjs, which reads stylesheets, and not by the
  // derivation, which reads stems. So the rules stay where the gate can see
  // them, and the reach-in is recorded instead of hidden.
  //
  // The header's ground travels with the terminal's for one reason: a keycap
  // is skinned by WHERE IT SITS, through a descendant selector, and splitting
  // the pair would mean one ground in a variant and one in a sheet for the
  // same component.
  'chat.css .chat-head .keycap':
    "the header keycap's ground — chrome fill, strong hairline, its resting secondary ink, in "
    + "@layer components so Keycap's hover lift outranks it (D-5462). "
    + 'Self-grounded so audit.mjs measures the pair; see the paragraph above.',
  'chat.css .chat-head .keycap:disabled':
    'its stand-down, measured as its own pair: surface fill under disabled ink.',
  // THE HEADER'S ACTION FAMILY (desktop polish wave 219, the console visual polish's session pilot): the same header
  // ground for the doors inside `.chat-head-actions`, skinned by where they sit for the reason above, in the same
  // `@layer components` block, each ink beside its ground so audit.mjs measures the painted pair.
  'chat.css .chat-head-actions .keycap':
    "a family door's resting ground: the header's surface, no hairline of its own, the secondary ink.",
  'chat.css .chat-head-actions .keycap:enabled:hover':
    'its hover lift where a pointer hovers: the raised ground under the primary ink.',
  'chat.css .chat-head-actions .keycap:focus-visible':
    'its keyboard-focus lift: the raised ground under the primary ink, beside the primitive’s focus ring.',
  'chat.css .term-keys .keycap':
    "the terminal keycap's ground, every colour a color-mix over --ink-on-well "
    + '— the one the gate could not follow into a variant.',
  // A LENGTH, NOT A LOOK (D-8059, fix round 1 F3). The rule sets one custom
  // property and no appearance: `--chat-prose-cap`, a registered <length>,
  // resolved from `--measure-chat-prose` on the chat's own `.msg-assist` so its
  // prose children (headings included) inherit one px measure instead of each
  // resolving `ch` in its own font. It cannot live in prose.css: that sheet is
  // shared with the Docs reader, whose `--measure-prose` must not change. The
  // census keys on the selector, so this entry exempts the whole rule; that the
  // rule sets no colour is enforced by `contrast.test.ts` ("the uncovered
  // census"), which reds on a colour added to it, and border and type are kept
  // out of it by review (review 1589 F2; desktop-polish Task C14, D-8110).
  'chat.css .chat-item .msg-assist':
    "the chat's prose measure, resolved once into a registered length; no colour, "
    + 'border or type, and the Docs reader keeps prose.css as it is.',
};

/** Every declared property name in a rule body, custom properties included. */
export function propsOf(body: string): string[] {
  return [...new Set(
    [...body.matchAll(/(?:^|;|\{)\s*(--[a-z-]+|[a-z-]+)\s*:/g)].map((m) => m[1] ?? ''),
  )];
}

/** True when the rule's SUBJECT — its rightmost compound — is a ui-owned class.
 *
 *  The subject is what the rule restyles. `.sheet-panel .proj-ready` has an
 *  owned ANCESTOR and an app subject: that is the app scoping its own class
 *  inside a design-system container, which is ordinary and not this rule's
 *  business. `.chat-meta .dot` is the reverse and is. */
export function reachesIntoUi(selector: string): boolean {
  const subject = subjectCompound(selector);
  return OWNED.some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(subject));
}

const APP_SHEETS = [
  'src/fleet/fleet.css',
  'src/session/chat.css',
  'src/styles/shell.css',
  'src/styles/base.css',
];

/** Every `<sheet> <selector>` in the app that redresses a ui-owned class. */
function appearanceReachIns(): string[] {
  const out: string[] = [];
  for (const rel of APP_SHEETS) {
    for (const r of rulesOf(PWA_ROOT, rel)) {
      for (const one of selectorList(r.selector)) {
        if (!reachesIntoUi(one)) continue;
        const bad = propsOf(r.body).filter((p) => !LAYOUT_PROPS.has(p));
        if (bad.length > 0) out.push(`${r.file} ${one.trim()}`);
      }
    }
  }
  return [...new Set(out)].sort();
}

describe('what the app may reach back into', () => {
  it('no app sheet redresses a ui-owned class outside the recorded census', () => {
    expect(
      appearanceReachIns(),
      'pass a modifier through className and let the component define what it looks like',
    ).toEqual(Object.keys(APPEARANCE_CENSUS).sort());
  });

  it('the census carries no stale entry', () => {
    const live = new Set(appearanceReachIns());
    expect(Object.keys(APPEARANCE_CENSUS).filter((k) => !live.has(k))).toEqual([]);
  });

  // Guards the guard, on both halves: the subject test and the property split.
  it('reads the subject, not the ancestor', () => {
    expect(reachesIntoUi('.chat-meta .dot')).toBe(true);
    expect(reachesIntoUi('.sess-line--active .sess-lamp > .dot')).toBe(true);
    expect(reachesIntoUi('.btn-ghost.settings-move')).toBe(true);
    // an owned ANCESTOR scoping an app class is the app's own business
    expect(reachesIntoUi('.sheet-panel .proj-ready')).toBe(false);
    expect(reachesIntoUi('.opts .opt-inert')).toBe(false);
    // and a substring is not the class
    expect(reachesIntoUi('.chat-dot')).toBe(false);
    expect(reachesIntoUi('.dot-rail')).toBe(false);
  });

  it('refuses appearance and permits placement', () => {
    expect(propsOf('color: red; width: 2px').filter((p) => !LAYOUT_PROPS.has(p)))
      .toEqual(['color']);
    expect(propsOf('background: var(--x)').filter((p) => !LAYOUT_PROPS.has(p)))
      .toEqual(['background']);
    expect(propsOf('border: 1px solid red').filter((p) => !LAYOUT_PROPS.has(p)))
      .toEqual(['border']);
    expect(propsOf('font: 600 12px/1 var(--f)').filter((p) => !LAYOUT_PROPS.has(p)))
      .toEqual(['font']);
    expect(propsOf('flex: none; padding: 0 var(--sp-3); min-height: 44px')
      .filter((p) => !LAYOUT_PROPS.has(p))).toEqual([]);
    expect(propsOf('transition: none').filter((p) => !LAYOUT_PROPS.has(p))).toEqual([]);
  });

  it('sees a custom property, which is how a token override would hide', () => {
    expect(propsOf('--ink-primary: red').filter((p) => !LAYOUT_PROPS.has(p)))
      .toEqual(['--ink-primary']);
  });
});
