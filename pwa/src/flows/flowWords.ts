// The Flows screen's words for assistive tech (flows design 2026-11-19 §9, wave 5a). Ring L1: pure, no store, no DOM.
import type { FlowBlock } from '../../../shared/flows';
import { KIND_WORD } from './flowEdits';

/** A movable step's accessible name: the step's own text (its kind, whether it is ccrc's locked one, its title and its role),
 *  then how to move it. The button's name replaces its children's text, so everything the step shows is said here. */
export function stepButtonName(b: Pick<FlowBlock, 'kind' | 'title' | 'role'>): string {
  const locked = b.kind === 'protocol' ? ', locked' : '';
  return `${b.title}, ${KIND_WORD[b.kind].toLowerCase()}${locked}, ${b.role}: arrow keys move it`;
}
