/** A few words that the island says, with what can be done about them: news, an end, a life. */

import { make } from '../dom.ts';
import type { IconName } from '../frost/icons.ts';
import { key } from './keys.ts';
import { say } from './write.ts';

export interface Act {
  readonly words: string;
  readonly sign?: IconName;
  readonly run: () => void;
  readonly isOff?: boolean;
}

export interface Words {
  /** Tells one thing that is said from another. The same thing only changes its words. */
  readonly about: string;
  readonly when?: string;
  readonly title?: string;
  readonly text: string;
  /** Leads to where it happened. */
  readonly go?: () => void;
  readonly acts?: readonly Act[];
  /** Puts it away. */
  readonly close?: () => void;
}

/** Words with their acts, as one thing that opens over the row. */
export class Told {
  node: HTMLElement | null = null;
  private about = '';
  private title = make('b');
  private text = make('span');

  /** Returns the element to show. It is a new one only if something else is said. */
  show(words: Words): HTMLElement {
    const { about, when, title = '', text, go, acts = [], close } = words;
    const kind = [about, ...acts.map((act) => act.words)].join('|');
    if (this.node && kind === this.about) {
      say(this.title, title);
      say(this.text, text);
      return this.node;
    }
    this.about = kind;
    // What was said before still fades with its own words, so these get elements of their own.
    this.title = make('b', { text: title });
    this.text = make('span', { text });
    const inner = [
      when !== undefined && make('span', { class: 'when', text: when }),
      title !== '' && this.title,
      this.text,
    ];
    this.node = make(
      'section',
      { class: `told${acts.length > 0 ? ' with-acts' : ''}` },
      go
        ? make(
            'button',
            { class: 'told-words', attributes: { type: 'button' }, on: { click: go } },
            ...inner,
          )
        : make('p', { class: 'told-words' }, ...inner),
      close && key({ name: 'Put it away', sign: 'close', act: close, look: 'small away' }),
      acts.length > 0 && actsOf(acts),
    );
    return this.node;
  }
}

export function actsOf(acts: readonly Act[]): HTMLElement {
  return make(
    'div',
    { class: 'acts' },
    ...acts.map(({ words, sign, run, isOff }) => {
      const node = key({ name: words, words, act: run, look: 'act', ...(sign ? { sign } : {}) });
      node.disabled = isOff ?? false;
      return node;
    }),
  );
}
