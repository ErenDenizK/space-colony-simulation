/**
 * What somebody reads who comes back to a living colony: the outcome in one line, under it what led
 * to it, then what became of three people whom one meets again, then the rest, and a key that shows the last days once more. Every line that has a moment
 * is a key that leads there. It stands in the glass of the news and never beside them.
 */

import { besidePeople, type Account } from '../account.ts';
import { make } from '../dom.ts';
import type { ThreeNews } from '../three-words.ts';
import type { Line, Moment } from '../visit-words.ts';
import { yearOf } from './meaning.ts';
import { key } from './parts.ts';

export interface Ways {
  readonly goTo: (moment: Moment) => void;
  /** Shows the last days, or null where there are none to see. */
  readonly recall: (() => void) | null;
  readonly close: () => void;
}

/** The news of three people. A name leads to where they are on the day that is told of. */
function peopleAgain({ paragraphs, day }: ThreeNews, goTo: Ways['goTo']): HTMLElement {
  const words = paragraphs.map((parts) =>
    make(
      'p',
      {},
      ...parts.map((part) =>
        typeof part === 'string'
          ? part
          : make('button', {
              class: 'link',
              text: part.name,
              attributes: { type: 'button', 'data-tip': 'Go there' },
              on: { click: () => goTo({ day, event: null, person: part.person }) },
            }),
      ),
    ),
  );
  return make('div', { class: 'people-again' }, ...words);
}

export function whileAway(
  account: Account,
  { goTo, recall, close }: Ways,
  three: ThreeNews | null = null,
): HTMLElement {
  const isBeside = three !== null && three.paragraphs.length > 0;
  const { opening, outcome, chain, also, note } = isBeside ? besidePeople(account) : account;
  let year: number | null = null;
  const line = ({ text, moment }: Line, className = ''): HTMLElement => {
    if (!moment) return make('li', { class: className }, make('span', { text }));
    const own = yearOf(moment.day);
    const isSameYear = own === year;
    year = own;
    return make(
      'li',
      { class: `${className}${isSameYear ? ' same-year' : ''}`.trim() },
      make(
        'button',
        {
          class: 'link',
          attributes: { type: 'button' },
          on: { click: () => goTo(moment) },
        },
        make(
          'span',
          { class: 'when' },
          make('span', { class: 'aside', text: 'Year ' }),
          make('span', { class: 'number', text: String(own) }),
          make('span', { class: 'aside', text: '. ' }),
        ),
        text,
      ),
    );
  };
  return make(
    'section',
    { class: 'story-page while-away', attributes: { 'aria-label': 'While you were away' } },
    make(
      'div',
      { class: 'scroll' },
      make(
        'div',
        { class: 'story' },
        opening !== '' && make('p', { class: 'since', text: opening }),
        outcome &&
          make(
            'ol',
            { class: chain.length > 0 ? 'chain' : 'chain alone' },
            line(outcome, 'outcome'),
            ...chain.map((step) => line(step)),
          ),
        three && three.paragraphs.length > 0 && peopleAgain(three, goTo),
        also.length > 0 && make('ul', { class: 'chain also' }, ...also.map((one) => line(one))),
        note !== null && make('p', { class: 'note', text: note }),
      ),
      make(
        'div',
        { class: 'deeds' },
        recall && key({ sign: 'play', words: 'Watch the last two days', act: recall }),
        key({ words: 'Close', letter: 'Esc', act: close }),
      ),
    ),
  );
}
