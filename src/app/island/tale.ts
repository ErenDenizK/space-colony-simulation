/**
 * What happened, and the way to find anything in it. Both are one place: with nothing typed, it
 * tells the story, and with a few letters it leads to a person, a house, or a moment.
 */

import { make } from '../dom.ts';
import { icon } from '../frost/icons.ts';
import type { Found } from './find.ts';
import { mark } from './write.ts';

export class Tale {
  readonly node: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly results = make('ul', { class: 'found' });
  private readonly story: HTMLElement;
  private readonly find: (words: string) => Found[];
  private readonly lead: (found: Found) => void;
  private found: Found[] = [];
  private chosen = 0;

  constructor(story: HTMLElement, find: (words: string) => Found[], lead: (found: Found) => void) {
    this.story = story;
    this.find = find;
    this.lead = lead;
    this.input = make('input', {
      attributes: {
        type: 'text',
        placeholder: 'Find somebody, a house, a moment',
        'aria-label': 'Find somebody, a house, or a moment',
        autocomplete: 'off',
        spellcheck: 'false',
      },
      on: {
        input: () => this.look(),
        keydown: (event) => this.steer(event),
      },
    });
    this.node = make(
      'section',
      { class: 'tale' },
      make('div', { class: 'tale-body scrolls' }, story, this.results),
      make('label', { class: 'finder' }, icon('find', 15) as unknown as HTMLElement, this.input),
    );
    this.look();
  }

  /** Gets ready for letters. */
  focus(): void {
    this.input.focus({ preventScroll: true });
  }

  /** Empties the field. Returns whether there was something in it. */
  clear(): boolean {
    if (this.input.value === '') return false;
    this.input.value = '';
    this.look();
    return true;
  }

  private look(): void {
    const { value } = this.input;
    this.found = this.find(value);
    this.chosen = 0;
    this.story.hidden = value.trim() !== '';
    this.results.hidden = value.trim() === '';
    this.results.replaceChildren(
      ...(this.found.length > 0
        ? this.found.map((found) =>
            make(
              'li',
              {},
              make(
                'button',
                { attributes: { type: 'button' }, on: { click: () => this.lead(found) } },
                make('span', { class: 'who', text: found.title }),
                make('span', { class: 'note', text: found.note }),
              ),
            ),
          )
        : [make('li', { class: 'none', text: 'Nobody and nothing by that name.' })]),
    );
    this.showChosen();
  }

  private showChosen(): void {
    [...this.results.children].forEach((one, i) =>
      mark(one, 'data-chosen', this.found.length > 0 && i === this.chosen ? '' : null),
    );
  }

  private steer(event: KeyboardEvent): void {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    const { length } = this.found;
    if (step !== 0 && length > 0) {
      event.preventDefault();
      this.chosen = (this.chosen + step + length) % length;
      this.showChosen();
    }
    const found = this.found[this.chosen];
    if (event.key === 'Enter' && found) this.lead(found);
  }
}
