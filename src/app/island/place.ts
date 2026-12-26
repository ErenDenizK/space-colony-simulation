/** Which world this is, how near the eye is to it, and what can be done with the world itself. */

import { make } from '../dom.ts';
import { SCALES, SCALE_WORDS, type Scale } from '../play/eye.ts';
import { key } from './keys.ts';
import { actsOf, type Act } from './told.ts';
import { mark, say } from './write.ts';

export class Place {
  readonly node: HTMLElement;
  private readonly name = make('h2');
  private readonly note = make('span', { class: 'when' });
  private readonly words = make('p');
  private readonly steps: HTMLButtonElement[];
  private readonly acts = make('div');
  private written = '';

  constructor(go: (scale: Scale) => void) {
    this.steps = SCALES.map((scale) =>
      make(
        'button',
        { class: 'step', attributes: { type: 'button' }, on: { click: () => go(scale) } },
        make('i'),
        make('span', { text: SCALE_WORDS[scale] }),
      ),
    );
    this.node = make(
      'section',
      { class: 'place' },
      make('header', {}, this.name, this.note),
      this.words,
      make(
        'div',
        { class: 'steps', attributes: { role: 'group', 'aria-label': 'Where the eye is' } },
        ...this.steps,
      ),
      this.acts,
    );
  }

  show(
    said: { name: string; note: string; words: string },
    scale: Scale,
    canGoTo: (scale: Scale) => boolean,
    acts: readonly Act[],
  ): void {
    say(this.name, said.name);
    say(this.note, said.note);
    say(this.words, said.words);
    SCALES.forEach((one, i) => {
      const node = this.steps[i]!;
      mark(node, 'aria-current', one === scale ? 'true' : null);
      const isOff = one !== scale && !canGoTo(one);
      if (node.disabled !== isOff) node.disabled = isOff;
    });
    const text = acts.map(({ words, isOff }) => `${words}${isOff ?? ''}`).join('|');
    if (text === this.written) return;
    this.written = text;
    this.acts.replaceChildren(actsOf(acts));
  }
}

/** The values of a world and of its first crew. It comes when it is called, and goes when done. */
export class Values {
  readonly node: HTMLElement;

  constructor(
    parts: Record<'facts' | 'warnings' | 'world' | 'crew', HTMLElement>,
    done: () => void,
  ) {
    this.node = make(
      'section',
      { class: 'values' },
      make(
        'header',
        {},
        make('h2', { text: 'This world' }),
        key({ name: 'Done', words: 'Done', act: done, look: 'plain' }),
      ),
      parts.warnings,
      parts.facts,
      make(
        'div',
        { class: 'scrolls' },
        parts.world,
        make('h3', { text: 'The first ship' }),
        parts.crew,
      ),
    );
  }
}
