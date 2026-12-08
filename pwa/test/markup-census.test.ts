// Two markup blocks that render the same tree are a component that has not
// been written yet — and this is the census that will not let a third appear.
//
// WHY A SECOND CENSUS. `shape-census.test.ts` measures STYLESHEET RULES: two
// rules declaring the same thing. It is blind, by construction, to the other
// half of the duplication, and `.pool-row` is the case that proved it. One
// rule in `fleet.css`, correctly shared — and the twenty lines of markup
// around it written out twice, in `PoolSheet.tsx` and `AccountPoolSheet.tsx`.
// The CSS census sees one rule and says nothing. A reader asked why that one
// was skipped, and the honest answer was that no mechanism could see it.
//
// WHAT THIS ONE DOES, in two halves:
//
//  1. BLOCKS. Every JSX element in BOTH packages is reduced to a STRUCTURAL
//     signature — tag name, its static `className` if it has one, and the
//     same of each child element, recursively. Props, text and expressions
//     are dropped: what is left is the SHAPE of the tree. Two elements with
//     the same signature are the same block written twice.
//
//  2. LITERALS. Every static `className` of two words or more, with its words
//     sorted. Two call sites spelling the same utility string are the same
//     decision written twice — which is how `qc-consequence text-base
//     leading-normal text-ink-secondary mb-5` reached SEVEN call sites, one
//     of them inside `@ccrc/ui`'s own `QuickConfirm`, the component the other
//     six were copying.
//
//  3. LEAVES. Every element with NO element children, a hook class, and two
//     or more attributes besides `className` — keyed on tag, class and the
//     sorted attribute NAMES. This half exists because the other two have
//     floors (three elements, two words) and a one-word leaf is under both:
//     `span.acct-pool[aria-label,title]` was written out twice with the same
//     `pool · <name>` used as both accessible name and tooltip, and the spawn
//     and unreadable chips were each written twice across two files, title
//     template included. Three real copies, invisible to this file until it
//     grew this half.
//
// THREE ELEMENTS IS THE FLOOR, MEASURED. At four the census loses
// `div.pool-list(button.pool-row, button.pool-row)`, the trio of `qc-actions`
// confirm rows and the session menu's item — every duplicate a reader would
// actually want named. At two it starts naming a wrapper and its only child:
// `div.auth-block-head(h2.auth-block-title)` is a heading in its box, not a
// shape anybody would extract. Three is the window where a signature means
// "one block, written twice".
//
// STORIES ARE OUT OF SCOPE. A story exists to render the same layout several
// times with different props; its repetition is the point.
//
// WHAT IT IS NOT. Like the shape census, it has no opinion about whether a
// block SHOULD become a component. Several below should not. The registry is
// where that argument is made once, in both directions, instead of being
// rediscovered every wave.
//
// MEASURED, not asserted. Five mutations, each run against the whole file:
//
//   | mutation                                            | result     |
//   |-----------------------------------------------------|------------|
//   | a new 3-element block copied into two app files      | 1 red      |
//   | the `.pool-list` entry deleted from the registry     | 1 red      |
//   | an entry registered for a block that does not exist  | 1 red      |
//   | a two-word className literal copied into two files   | 3 red      |
//   | the file walk returns an empty list                  | 3 red      |
//   | a 3-element block copied twice INSIDE @ccrc/ui       | 1 red      |
//   | one block copied ACROSS the two packages             | 1 red      |
//
// Baseline: 5 passed.
//
// The leaf half was measured the same way, after the three copies it found
// were extracted (`PoolTag`, `LastSpawnChip`, `UnmeasuredChip`):
//
//   | mutation                                            | result     |
//   |-----------------------------------------------------|------------|
//   | PoolTag's span hand-drawn into a second app file    | 1 red      |
//   | the `span.sess-held` entry deleted                  | 1 red      |
//   | an entry for a leaf that does not exist             | 1 red      |
//   | the leaf walk returns an empty map                  | 2 red      |
//   | `LastSpawnChip` hand-drawn back into RunRow         | 1 red      |
//
// Baseline: 7 passed. The last row is why "reads markup at all" exists: a
// census that silently finds nothing reports a serene zero duplicates.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ts } from '../../server/test/scan/parse';
import { ALL_CHIP_TONES, chipTone, metaChipTone } from '../src/session/chipTones';

const PKG = path.join(import.meta.dirname, '..', '..');

/** The app's own markup, plus `@ccrc/ui`'s. Unlike the shape census — which
 *  deliberately leaves the package out, because a duplicate inside one package
 *  is that package's own review to catch — the LITERAL half has to read both:
 *  the `qc-consequence` string's seventh copy is in `confirm.tsx`, and a
 *  census that could not see it would have reported six copies of a string
 *  with no owner. */
function tsxFiles(tag: string, root: string): [string, string][] {
  const out: [string, string][] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir).sort()) {
      const p = path.join(dir, entry);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.tsx') && !p.endsWith('.stories.tsx')) {
        out.push([`${tag}/${path.relative(root, p)}`, p]);
      }
    }
  };
  walk(root);
  return out;
}

const APP = tsxFiles('pwa', path.join(PKG, 'pwa', 'src'));
const UI = tsxFiles('ui', path.join(PKG, 'ui', 'src'));

const parse = (file: string): ts.SourceFile =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

type Jsx = ts.JsxElement | ts.JsxSelfClosingElement;

const opening = (n: Jsx): ts.JsxOpeningLikeElement => (ts.isJsxElement(n) ? n.openingElement : n);

/** The static `className`, `{NAME}` for a bare constant, `'*'` for anything
 *  else computed, `''` for none.
 *
 *  THE CONSTANT CASE IS NOT COSMETIC. Naming a copied class string — which is
 *  what the literal half of this census asks for — turns `className="qc-actions
 *  grid gap-2"` into `className={QC_ACTIONS}`. Read as `'*'` that block would
 *  have no literal class anywhere in it, `hooked` would drop it, and the
 *  duplication it still carries would vanish from the census the moment
 *  somebody did the right thing about the string. Measured: the four confirm
 *  rows disappeared on exactly that edit. A bare identifier is as static as a
 *  literal, so it is read as one.
 *
 *  A `cn(...)` call or a template still answers `'*'`: it marks the element
 *  HOOKED — two blocks that both compute one are the same shape as far as the
 *  tree goes — but it can never match a literal, which keeps a call site from
 *  being read as a copy of a string it may not produce. */
function classOf(n: Jsx): string {
  for (const a of opening(n).attributes.properties) {
    if (!ts.isJsxAttribute(a) || a.name.getText() !== 'className') continue;
    const init = a.initializer;
    if (init !== undefined && ts.isStringLiteral(init)) return init.text;
    if (init !== undefined && ts.isJsxExpression(init) && init.expression !== undefined
      && ts.isIdentifier(init.expression)) return `{${init.expression.text}}`;
    return '*';
  }
  return '';
}

/** Child ELEMENTS, however deeply an expression buries them. A `.map()` body,
 *  a ternary's arms and a `&&`'s right side all render children here, and a
 *  census that only read `node.children` would see an empty list wherever the
 *  app renders a list — which is most of the places worth measuring. */
function kids(n: Jsx): Jsx[] {
  if (!ts.isJsxElement(n)) return [];
  const out: Jsx[] = [];
  const visit = (x: ts.Node): void => {
    if (ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x)) { out.push(x); return; }
    x.forEachChild(visit);
  };
  for (const c of n.children) visit(c);
  return out;
}

const sig = (n: Jsx): string => {
  const cls = classOf(n);
  const head = cls === '' ? opening(n).tagName.getText() : `${opening(n).tagName.getText()}.${cls}`;
  const cs = kids(n).map(sig);
  return cs.length === 0 ? head : `${head}(${cs.join(',')})`;
};

const size = (n: Jsx): number => 1 + kids(n).reduce((a, k) => a + size(k), 0);

/** A block with no literal class anywhere in it is structure the stylesheet
 *  never names — a `<div><span/><span/></div>` of pure layout. Two of those
 *  agreeing says nothing: there is no shared decision under them to extract. */
const hooked = (n: Jsx): boolean => (classOf(n) !== '' && classOf(n) !== '*') || kids(n).some(hooked);

const MIN_ELEMENTS = 3;

/** BOTH packages. The block half read `pwa/src` alone until this wave, on the
 *  argument the shape census still makes for stylesheets: a duplicate inside
 *  one package is that package's own review to catch. THIS BRANCH FALSIFIED
 *  THAT. `BareRow` was extracted from eight rules in three stylesheets, two of
 *  them inside `@ccrc/ui` itself, and nobody had seen either until a census
 *  looked — so the package's reviews demonstrably do not catch it.
 *
 *  It finds nothing today (31 component files, 37 blocks of three elements or
 *  more, zero duplicated), and that is the point of a census rather than an
 *  argument against one: it refuses the FIRST duplicate, including one that
 *  spans the two packages. Measured by injecting one. */
function blocks(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const [name, file] of [...APP, ...UI]) {
    const src = parse(file);
    const visit = (n: ts.Node): void => {
      if (ts.isJsxElement(n) && size(n) >= MIN_ELEMENTS && hooked(n)) {
        const line = src.getLineAndCharacterOfPosition(n.getStart()).line + 1;
        const at = `${name}:${line}`;
        const s = sig(n);
        const prev = found.get(s);
        if (prev === undefined) found.set(s, [at]); else prev.push(at);
      }
      n.forEachChild(visit);
    };
    visit(src);
  }
  return found;
}

function literals(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const [name, file] of [...APP, ...UI]) {
    const src = parse(file);
    const visit = (n: ts.Node): void => {
      if (ts.isJsxAttribute(n) && n.name.getText() === 'className') {
        const init = n.initializer;
        let lit: string | null = null;
        if (init !== undefined && ts.isStringLiteral(init)) lit = init.text;
        else if (init !== undefined && ts.isJsxExpression(init) && init.expression !== undefined
          && ts.isNoSubstitutionTemplateLiteral(init.expression)) lit = init.expression.text;
        if (lit !== null) {
          const words = lit.trim().split(/\s+/).filter((w) => w !== '');
          // One word is a hook class, not a decision: `className="pool-row"`
          // at two call sites is the stylesheet being USED, which is the point
          // of a hook class. Two words is the smallest copied composition.
          if (words.length >= 2) {
            const line = src.getLineAndCharacterOfPosition(n.getStart()).line + 1;
            const key = words.slice().sort().join(' ');
            const at = `${name}:${line}`;
            const prev = found.get(key);
            if (prev === undefined) found.set(key, [at]); else prev.push(at);
          }
        }
      }
      n.forEachChild(visit);
    };
    visit(src);
  }
  return found;
}

/** THE THIRD HALF, and the measured reason it exists. The two above have
 *  floors that are right for what they measure and blind in the same place:
 *  the block half starts at THREE elements, the literal half at TWO words. A
 *  LEAF with a one-word hook class is under both — and three real copies lived
 *  there. `span.acct-pool[aria-label,title]` was written out in `AccountRow`
 *  and in `NewSessionSheet`'s project row, same class, same attributes, same
 *  `pool · <name>` text used as both the accessible name and the tooltip.
 *  `span.sess-spawn[data-spawn,title]` and
 *  `span.sess-unmeasured[data-unmeasured,title]` were each written twice
 *  across two files, title template included. None of them was visible to
 *  this file until it grew this half.
 *
 *  A leaf is counted when it has NO element children, a literal or named
 *  class (the block half's `hooked` rule, for its reason), and TWO OR MORE
 *  attributes besides `className`. The attribute floor is what keeps the
 *  stylesheet being USED out of the census: `<span className="pool-row">` at
 *  two call sites is a hook class doing its job, and `.pool-row` is the case
 *  the file header opens with. Two attributes on top of it is a composition —
 *  a title AND a data attribute, an aria-label AND a tooltip — and that is
 *  what drifts when it is written twice.
 *
 *  ATTRIBUTE NAMES, NEVER VALUES: two leaves that differ only in what they
 *  pass are the same decision about what to render, which is the whole
 *  question. Registered entries below say which of those are genuinely two
 *  things. */
function leaves(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const [name, file] of [...APP, ...UI]) {
    const src = parse(file);
    const visit = (n: ts.Node): void => {
      if ((ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) && kids(n).length === 0) {
        const cls = classOf(n);
        if (cls !== '' && cls !== '*') {
          const attrs = opening(n).attributes.properties
            .filter((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() !== 'className')
            .map((a) => a.name.getText())
            .sort();
          if (attrs.length >= 2) {
            const key = `${opening(n).tagName.getText()}.${cls}[${attrs.join(',')}]`;
            const line = src.getLineAndCharacterOfPosition(n.getStart()).line + 1;
            const at = `${name}:${line}`;
            const prev = found.get(key);
            if (prev === undefined) found.set(key, [at]); else prev.push(at);
          }
        }
      }
      n.forEachChild(visit);
    };
    visit(src);
  }
  return found;
}

const duplicated = (m: Map<string, string[]>): string[] =>
  [...m.entries()].filter(([, v]) => v.length >= 2).map(([k]) => k).sort();

/** EVERY duplicated block in the app, with the reason it is still two blocks.
 *
 *  An entry is a decision, not an exemption: either these blocks mean
 *  different things, or this is the next extraction and the reason says what
 *  it is waiting on. Checked in both directions — an entry whose block is gone
 *  is stale and reds, because a list of excuses nobody can delete is how a
 *  census rots. */
const REGISTERED_BLOCKS: Record<string, string> = {
  // No NEXT. Every block below is argued, not deferred.
  'div.ovs-actions(Button,Button)':
    'DIFFERENT THINGS. Settings › Overlord (home C) draws two action rows of two buttons: the Overlord card\'s link to the '
    + 'place and its Retire, and the account set\'s Save and Save again. They share the row class that lays a card\'s acts out '
    + 'and nothing else: each pair is a different door with its own answer. The account facts\' repeated pair is extracted '
    + '(`AccountFactsCard.tsx`\'s `Fact`).',
  'div.acct-list(AccountRow,p.acct-none)':
    'DIFFERENT THINGS. Both sheets list accounts and both say something when '
    + 'the list is empty, but they are answering different questions — '
    + '`NewSessionSheet` offers every lane an operator left on, `SwapSheet` '
    + 'offers the ones a RUNNING session may move to, and each passes '
    + '`AccountRow` a different set of facts. The shared part is `AccountRow`, '
    + 'which they already share.',
  'div.{ACTIONS}(Button,Button)':
    'DIFFERENT THINGS, in the BUTTONS (flows design 2026-11-19 §9, §14.1). Both are `FlowsScreen.tsx`\'s, one named '
    + 'container: the import review\'s "Import as a draft" and "Cancel", and a step\'s "Add a step after" and "Remove this '
    + 'step", each conditional on the step. A component would take two unrelated button pairs as props and draw a div.',
  'div.{QC_ACTIONS}(Button,Button)':
    'DIFFERENT THINGS, in the BUTTONS. The container is a copied string and '
    + 'the literal half of this census has it. What sits inside is not one '
    + 'shape: `ArchiveSheet` renders two primaries (archive, and stop-only), '
    + '`UpdateMoveSheet` renders its primary only when there is something to '
    + 'move, and `QuickConfirm` — the component all of them are copying — '
    + 'renders exactly two with no busy state. A component for the pair would '
    + 'take one prop per difference and win nothing.',
  'fieldset.{RADIO_FIELDSET}(legend.{RADIO_LEGEND},Radio)':
    'DIFFERENT THINGS, in one attribute. Stall watch\'s level set and the Temp '
    + 'root collector\'s choice set both hand-build the fieldset rather than take '
    + '`RadioFieldset`. The collector does because its held Off option carries '
    + 'ITS OWN description, `aria-describedby` on that radio alone and on no '
    + 'other (`collect-lane-section.test.tsx` pins both halves), while '
    + '`RadioFieldset` can describe only the whole set. Folding it would move '
    + 'the note from the option it explains to every option in the group. '
    + 'Stall watch\'s half is the other kind: its level set describes no single '
    + 'option and could take `RadioFieldset` as it stands. It stays as #419 '
    + 'wrote it, outside the collector\'s work; when it moves, this entry goes '
    + 'stale and reds.',
  // Native Docs reader W5 part 1 (docs/), which landed after this census; each is argued, not deferred.
  'ul.docs-fail-list(li(code))':
    'DIFFERENT THINGS, never both on one page: DocsFailureView renders the '
    + 'refs an `unresolved-ref` answer TRIED (each `<code>` followed by what '
    + 'that lookup found) or the worktrees an `ambiguous-worktree` answer '
    + 'names as candidates (a bare `<code>`). The answers are two failure '
    + 'words, so a list component would take the row\'s content as a prop, '
    + 'which is the `<li>` with one more name.',
  // Test box connect (D-8166), which landed after this census; argued, not deferred.
  'div.testbox-connect-row(Button,Button)':
    'DIFFERENT THINGS, in the BUTTONS. The row is a layout class (two actions '
    + 'side by side off the phone band, stacked on it); what sits in it is not '
    + 'one shape. Step 2\'s pair answers the key line — copy it, then say it was '
    + 'added — a ghost and a primary that move the card on. The recovery pair '
    + 'takes a recorded connection back — show the line again (absent on step 2, '
    + 'which already shows it) and start over — two ghosts with their own busy '
    + 'words. A component for the row would take its children as a prop, which '
    + 'is the `<div>` with one more name.',
};

/** The same, for copied className literals. */
const REGISTERED_LITERALS: Record<string, string> = {
  // ── NEXT ────────────────────────────────────────────────────────────────
  // The pair this registered — `settings-legend settings-theme-group`, twice
  // in the theme picker — is no longer a literal: `.settings-legend` is
  // `RADIO_LEGEND` (@ccrc/ui) and the two `<p>`s interpolate it. Nothing was
  // folded and nothing drifted; the string simply stopped being a string.
  // Native Docs reader W5 part 1 (docs/), which landed after this census.
  'docs-row docs-row-off':
    'DIFFERENT ROWS, one look: a Docs row that cannot be opened. DocsTreeView '
    + 'renders a SECTION that is absent or not a directory (`data-section`, '
    + 'its path and why); DocsIndexView renders a PROJECT the index cannot '
    + 'open as its own (part of another checkout, or another state it names: '
    + '`data-state`, the state and any duplicate note). The pair '
    + 'is `.docs-row` plus its disabled modifier, which docs.css styles once; '
    + 'a constant would name a modifier, not a component.',
};

/** The same, for copied LEAVES. Five today, and the argument for each is
 *  about the difference the signature cannot see. */
const REGISTERED_LEAVES: Record<string, string> = {
  // No NEXT. Every leaf below is argued, not deferred.
  'Button.settings-check[disabled,onClick,variant]':
    'DIFFERENT THINGS, and this one arrived on a MERGE. Two sections\' primary '
    + 'action — *Check now* on Updates and *Rotate now* on the box-token card — '
    + 'each a ghost Button wearing `.settings-check`, the one app class that '
    + 'stops it filling the section. The duplication IS the design system '
    + 'working rather than drift to fold: both reach for the primitive and for '
    + 'the same single-declaration override, and what differs is the whole of '
    + 'what either does. A component taking a label and a handler as props '
    + 'would be `Button` with two more names. '
    + 'The Temp root collector adds two more in a third section, *Confirm Live '
    + 'again* and *Pause all cleanup*, each a ghost Button wearing '
    + '`.settings-check` for the same reason, so the key now counts four '
    + 'Buttons in three sections. '
    + 'WORTH SAYING HOW IT GOT HERE: the box-token card landed on main writing '
    + '`className="btn-ghost settings-check"` on a raw <button>, six lines from '
    + 'its own sibling that uses the component — and this branch\'s two new '
    + 'guards both named it the moment main was merged in. Fixing it to the '
    + 'primitive is what created this leaf, which is the better problem.',
  'Button.sess-sheet-remove[disabled,onClick,title,variant]':
    'DIFFERENT THINGS, and the sheet only ever renders ONE of them: `Clean up '
    + 'workspace…` on an archived workspace, `Forget session…` on a dead '
    + 'non-workspace row — mutually exclusive by construction. What they share '
    + 'is the substrate-fault gate (`disabled`/`title`), which is one '
    + 'expression used twice, and a component taking it as a prop would be the '
    + 'same gate with one more name.',
  'Button.{PROGRAM_GO}[disabled,onClick,variant]':
    'THE SHARED DECISION IS ALREADY NAMED. `PROGRAM_GO` is the quiet '
    + 'control\'s eleven declarations plus this family\'s own three, one '
    + 'constant both buttons wear. What differs is everything else: the main '
    + 'Start button is gated on the kickoff verdict, the placement and a '
    + 'collision, and the recovery\'s Retry only on its own in-flight flag — '
    + 'and they are never on screen together. '
    + 'REKEYED when `KickoffRecovery` was split out of `StartProgramSheet`: '
    + 'the constant moved to the new file and was renamed to have one home '
    + '(the literal census red on the two copies within the minute), and this '
    + 'key is the class literal, so the move rekeyed the entry.',
  'TextInput.{TEXT_INPUT_STACKED}[aria-describedby,aria-invalid,aria-label,onChange,placeholder,value]':
    'TWO FIELDS OF ONE FORM — the program\'s slug and its title. Same '
    + 'attribute set because both are labelled, validated text inputs, which '
    + 'is what a form field is; the values, the labels and the error each one '
    + 'points at are all different, and the shared styling is '
    + '`TEXT_INPUT_STACKED`, a named constant in `@ccrc/ui`.',
  'span.proj-ready[data-verdict,title]':
    'DIFFERENT CLAIMS, in the two arms of one ternary. The first says a '
    + 'readiness measurement is IN FLIGHT (`data-verdict="pending"`, a fixed '
    + 'title and the pending glyph); the second states the verdict it came '
    + 'back with. Folding them would mean a component whose job is to decide '
    + 'which of two sentences to render — which is the ternary.',
  'span.sess-held[data-held,title]':
    'DIFFERENT CONTENT, same chip. The session line renders the hold REASON as '
    + 'the chip\'s text; the archive row renders ` · held` after the slug, '
    + 'with the reason in the title only, because that cell is already the '
    + 'workspace\'s name. One is a word, the other a suffix.',
  // Native Docs reader W5 part 1 (docs/), which landed after this census; each is argued, not deferred.
  'Button.docs-fail-action[onClick,variant]':
    'DIFFERENT ACTIONS on one failure look: the failure view\'s Retry (when '
    + 'the answer\'s retry plan allows one) and Fetch from origin (an '
    + '`unresolved-ref` answer only), and '
    + 'a leaf\'s Retry while its file is changing. Each is the ghost Button '
    + 'wearing `.docs-fail-action`, the one class that gives the width back '
    + 'inside a failure; what differs is the whole of what each does.',
  'button.doc-gate-btn[onClick,type]':
    'THE TWO HALVES OF ONE CHOICE: the large-document gate offers Format '
    + 'anyway and Show as text side by side. They are the gate\'s answer '
    + 'buttons, each setting a different choice; a component would be a '
    + 'button taking its label and its choice.',
  'Button.rd-control[onClick,variant]':
    'DIFFERENT ACTIONS, each a ghost Button wearing `.rd-control` in the run '
    + 'page control row: Lift cap and Abandon run. The class is the one shared '
    + 'override that sizes them alongside the anchors; what differs is the '
    + 'whole of what either does, so a wrapper would be `Button` with two more '
    + 'names.',
  'button.doc-img-action[onClick,type]':
    'DIFFERENT ACTIONS, mutually exclusive by construction: a refused image '
    + 'offers Open externally (a new tab, `openExternal`) when its plan is '
    + '`external`, or Open in the viewer (an in-app `navigate`) when it is '
    + '`viewer`. The plan has one kind, so one is ever rendered.',
  'button.docs-leaf-action[aria-pressed,onClick,type]':
    'DIFFERENT FILES, ONE TOGGLE: `DocsLeaf`\'s `SourceButton` (the Source toggle of the svg leaf and of the html leaf with no Docs '
    + 'screen around it) and `MockupView`\'s `Action` (the mockup viewer\'s toolbar button, which takes `pressed` for its own Source '
    + 'toggle and none for the others). Both are the leaf\'s bordered `.docs-leaf-action`; `SourceButton` is private to DocsLeaf, '
    + 'which imports the viewer, so the viewer cannot import it back.',
  'button.doc-plain-action[onClick,type]':
    'DIFFERENT ACTIONS, mutually exclusive by outcome: plain text that timed '
    + 'out under the normal budget offers Format anyway; a failed worker '
    + 'offers Retry. DocMarkdown assigns one `action` from the outcome, so '
    + 'only one is ever rendered.',
  'img.msg-img[alt,src,title]':
    'ONE IMAGE, TWO PLACEMENTS: DocImage renders a loaded image bare inside a '
    + 'document link (the link is the control, so the image adds none) or '
    + 'inside its own `.doc-img-link` button that opens the image\'s leaf. '
    + 'The `<img>` is the same; what wraps it is the decision, and the '
    + 'wrapper is the part that differs.',
  'input.docs-filter[aria-label,onChange,placeholder,type,value]':
    'DIFFERENT LISTS, one control: the Docs index filters projects and a '
    + 'directory view filters its entries, each a search input with its own '
    + 'label (DOCS_VIEW_TEXT.filterProjects, filterEntries) and its own '
    + 'state. A component taking the label, the value and the setter would '
    + 'be the `<input>` with one more name.',
  'input.caps-input[disabled,id,inputMode,onChange,type,value]':
    'DIFFERENT FORMS, one numeric field: the fleet caps sheet (CapsControl) '
    + 'sets the fleet\'s run caps beside each cap\'s usage, and a programme\'s '
    + 'Limits sheet (ProgrammeLimitsPanel, programme limits spec 2026-12-07 '
    + '§2.1) sets its five limits. Both are a labelled whole-number input in '
    + 'the caps look; a shared component would be the `<input>` with the '
    + 'label, value and setter passed through.',
};

describe('markup census', () => {
  it('registers every duplicated block', () => {
    const dups = duplicated(blocks());
    const missing = dups.filter((d) => REGISTERED_BLOCKS[d] === undefined);
    expect(missing, 'a block rendered twice is a component nobody wrote — register it or extract it').toEqual([]);
  });

  it('keeps no stale block entry', () => {
    const dups = new Set(duplicated(blocks()));
    const stale = Object.keys(REGISTERED_BLOCKS).filter((k) => !dups.has(k));
    expect(stale, 'this block is no longer duplicated — drop the entry').toEqual([]);
  });

  it('registers every copied className literal', () => {
    const dups = duplicated(literals());
    const missing = dups.filter((d) => REGISTERED_LITERALS[d] === undefined);
    expect(missing, 'a class string spelled twice is a constant nobody named').toEqual([]);
  });

  it('keeps no stale literal entry', () => {
    const dups = new Set(duplicated(literals()));
    const stale = Object.keys(REGISTERED_LITERALS).filter((k) => !dups.has(k));
    expect(stale, 'this literal is no longer copied — drop the entry').toEqual([]);
  });

  it('registers every duplicated leaf', () => {
    const dups = duplicated(leaves());
    const missing = dups.filter((d) => REGISTERED_LEAVES[d] === undefined);
    expect(missing, 'a leaf written twice is a chip nobody wrote — register it or extract it').toEqual([]);
  });

  it('keeps no stale leaf entry', () => {
    const dups = new Set(duplicated(leaves()));
    const stale = Object.keys(REGISTERED_LEAVES).filter((k) => !dups.has(k));
    expect(stale, 'this leaf is no longer duplicated — drop the entry').toEqual([]);
  });

  it('reads markup at all', () => {
    // The whole census is a parse away from reporting a serene zero. If the
    // file walk or the TSX parse ever silently finds nothing, every test above
    // passes and the guard is gone.
    //
    // THESE ARE VACUITY FLOORS, NOT TARGETS, and the literal one proves why it
    // matters to say so: it stood at 31 and read `> 30`, so the first wave that
    // actually turned literals into named things — seven class strings in
    // `SessionHeader` becoming `chipTone`/`metaChipTone` calls — made the
    // census red for doing the work the census exists to prompt. A count that
    // only ever goes up is not a count of this codebase; a class string leaving
    // a call site is the good direction. The floor is set well under today's
    // numbers for that reason, and what actually guards the content is the
    // both-directions registry checks above, which cannot pass vacuously.
    expect(APP.length).toBeGreaterThan(40);
    expect(UI.length).toBeGreaterThan(20);
    expect(blocks().size).toBeGreaterThan(80);
    expect(literals().size).toBeGreaterThan(20);
    expect(leaves().size).toBeGreaterThan(30);
  });
});

// ── the named tones, and the one place they may be typed ────────────────────
describe('a chip tone is a name, not a string a call site remembers', () => {
  // A design-system audit asked for a typed `tone` axis on `Chip` and `Well`.
  // The axis was REFUSED and the refusal is measured in those components' own
  // headers: `.chip--active` is an account alias, `.chip--archived` is one
  // surface's contrast decision (its rule carries the 3.17:1 it was chosen
  // against) and `.chip--repo` sets a font family — one word cannot mean all
  // three, and the design system would be holding ccrc's vocabulary.
  //
  // What the refusal left unfixed is the half the audit actually complained
  // about: `className="chip--activ"` compiles, renders an unskinned pill, and
  // nothing says a word. The modifier is an APP decision, so the type that
  // catches the typo lives in the app — `src/session/chipTones.ts` — and this
  // is what keeps that file honest in both directions.
  const SHEETS = ['src/session/chat.css', 'src/fleet/fleet.css']
    .map((rel) => readFileSync(path.join(PKG, 'pwa', rel), 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  it('every tone it can produce is a rule some stylesheet declares', () => {
    // The negative is the point: a renamed or deleted rule leaves the map
    // producing a class nothing skins, which is the same silent nothing a typo
    // produced before the map existed.
    const orphans = ALL_CHIP_TONES
      .flatMap((v) => v.split(/\s+/))
      .filter((cls, i, all) => all.indexOf(cls) === i)
      .filter((cls) => !new RegExp(`\\.${cls}(?![\\w-])`).test(SHEETS));
    expect(orphans, 'this tone names no rule — the class is a silent no-op').toEqual([]);
  });

  it('is the only place those strings are typed', () => {
    // `.chip--repo` written at a second call site is the drift this whole
    // census exists for, and the tones are small enough that a literal reads
    // as harmless. It is not: the second copy is the one that outlives a
    // rename.
    const typed: string[] = [];
    for (const [tag, file] of APP) {
      if (file.endsWith('chipTones.ts')) continue;
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/'((?:meta)?chip--[a-z-]+[^']*)'/g)) {
        typed.push(`${tag}:${path.basename(file)} '${m[1]}'`);
      }
    }
    expect(typed, 'a tone literal outside chipTones.ts — call `chipTone`/`metaChipTone`').toEqual([]);
  });

  it('answers each name with the class the stylesheet skins', () => {
    // The map read forwards, so a reshuffled Record cannot pass the two checks
    // above by accident.
    expect(chipTone('active')).toBe('chip--active');
    expect(chipTone('repo')).toBe('chip--repo');
    expect(chipTone('archived')).toBe('chip--archived');
    expect(metaChipTone('model')).toBe('metachip metachip--model');
    expect(metaChipTone('ultra')).toBe('metachip metachip--ultra');
    expect(metaChipTone('branch')).toBe('metachip metachip--branch');
    expect(metaChipTone('plain')).toBe('metachip');
  });
});

// ── settings Task R1b's row, landed with R2b2 (D-5507, spec §6.3, §11.4) ─────
// In a `.settings-move` group the danger control comes after the safe one: a
// `danger-ghost` (Roll back, Ack) never precedes a `ghost` (Install, Update).
// The group is one element's children, however a fragment, a ternary or a `&&`
// buries them (`kids`). A move control is `MoveButton` (its `tone`: absent or
// "move" is the ghost, "danger" the danger-ghost) or a `Button` wearing
// `settings-move` (its `variant`). A computed tone answers neither and is
// skipped: the row reads only what the source states.
describe('a .settings-move group puts its danger control last (R1b)', () => {
  type Tone = 'ghost' | 'danger' | null;
  const attr = (n: Jsx, name: string): ts.JsxAttribute | undefined =>
    opening(n).attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === name);
  const literal = (a: ts.JsxAttribute | undefined): string | null | undefined => {
    if (a === undefined) return undefined;
    return a.initializer !== undefined && ts.isStringLiteral(a.initializer) ? a.initializer.text : null;
  };
  /** A move control's tone; `undefined` when the element is not one. */
  const toneOf = (n: Jsx): Tone | undefined => {
    const tag = opening(n).tagName.getText();
    if (tag === 'MoveButton') {
      const tone = literal(attr(n, 'tone'));
      return tone === undefined || tone === 'move' ? 'ghost' : tone === 'danger' ? 'danger' : null;
    }
    if (tag === 'Button' && classOf(n).split(' ').includes('settings-move')) {
      const v = literal(attr(n, 'variant'));
      return v === 'ghost' ? 'ghost' : v === 'danger-ghost' ? 'danger' : null;
    }
    return undefined;
  };
  const groups = (): { where: string; tones: Tone[] }[] => {
    const out: { where: string; tones: Tone[] }[] = [];
    for (const [tag, file] of APP) {
      const src = parse(file);
      const visit = (n: ts.Node): void => {
        if (ts.isJsxElement(n)) {
          const tones = kids(n).map(toneOf).filter((t): t is Tone => t !== undefined);
          if (tones.length >= 2) {
            const line = src.getLineAndCharacterOfPosition(n.getStart()).line + 1;
            out.push({ where: `${tag}:${line}`, tones });
          }
        }
        n.forEachChild(visit);
      };
      visit(src);
    }
    return out;
  };

  it('no danger-ghost precedes a ghost in any .settings-move group', () => {
    const found = groups();
    // Vacuity: the node row's Update, Roll back and Ack are one such group today.
    expect(found.some((g) => g.tones.includes('ghost') && g.tones.includes('danger'))).toBe(true);
    const wrong = found.filter((g) => {
      const firstDanger = g.tones.indexOf('danger');
      return firstDanger !== -1 && g.tones.slice(firstDanger).includes('ghost');
    }).map((g) => `${g.where} ${g.tones.join(',')}`);
    expect(wrong).toEqual([]);
  });
});
