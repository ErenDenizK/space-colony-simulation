/**
 * What stands beside the three keys: the tool in the hand, another way of seeing, two futures, or
 * what has just been done. Each says what it is, and how to let go of it. What stands in the card
 * beside a thing already is not said here again, and whom the eye goes along with stands beside the
 * keys of the eye.
 */

import type { Question } from '../../core/colony/questions.ts';
import { make } from '../dom.ts';
import type { Play } from '../play/play.ts';
import { DEED_TOOLS, SIGHTS } from '../play/tools.ts';
import type { OfferName, Visit } from '../visit.ts';
import { key } from './parts.ts';
import { waysBack } from './ways-back.ts';

/** Something to stand beside the keys. `name` tells one from the next. */
export interface InHand {
  readonly name: string;
  readonly make: () => HTMLElement;
}

export function inHand(visit: Visit, play: Play, justDone: Question | undefined): InHand | null {
  const act = (name: OfferName) => (): void =>
    visit.offers.find((offer) => offer.name === name)?.act();
  const held = (words: string, hint: string, back: string, letGo: () => void): HTMLElement =>
    make(
      'p',
      { class: 'held' },
      make('b', { text: words }),
      hint,
      key({ class: 'small', sign: 'close', name: back, letter: 'Esc', act: letGo }),
    );
  // What is being done to a thing, and what came of it, is told beside the thing.
  if (play.thing && (play.doing || play.done)) return null;
  if (visit.running)
    return { name: 'running', make: () => make('p', { class: 'running', text: visit.mainWords }) };
  if (visit.other) {
    const { label } = visit.other.question;
    // Beside a life without the last deed, both keys are about that deed.
    const [stay, leave] = visit.isLookingBack
      ? ['Keep what you did', 'Take it back']
      : ['Live on with this', 'Leave it as it was'];
    return {
      name: `other ${label}`,
      make: () =>
        make(
          'div',
          { class: 'futures' },
          key({
            class: 'main',
            words: stay,
            name: label,
            act: act('live on'),
          }),
          key({ class: 'quiet', words: leave, act: () => visit.letGo() }),
        ),
    };
  }
  const tool = DEED_TOOLS.find(({ name }) => name === play.tool);
  const place = tool?.name === 'break' || tool?.name === 'renew' ? 'machine' : 'building';
  if (tool)
    return {
      name: tool.name,
      make: () => held(tool.words, `Choose a ${place}`, 'Put it back', () => play.hold(null)),
    };
  const sight = SIGHTS.find(({ eye }) => eye !== null && eye === play.sight);
  if (sight) {
    const hint = visit.view.isEyePreparing ? 'is being prepared' : '';
    return {
      name: `${sight.name} ${hint}`,
      make: () => held(sight.name, hint, 'Back to daylight', () => play.see(null)),
    };
  }
  if (!justDone) return null;
  return {
    name: `done ${visit.run?.deeds.length} ${justDone.label}`,
    make: () =>
      make('div', { class: 'done' }, make('span', { text: justDone.label }), ...waysBack(visit)),
  };
}
