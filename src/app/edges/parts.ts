/** The smallest parts that every piece of this face is made of. */

import { make } from '../dom.ts';
import { icon, type IconName } from '../frost/icons.ts';
import type { Origin } from '../frost/pane.ts';
import { givesWay } from '../frost/press.ts';

/** Size of a sign inside a key, in pixels. */
const SIGN = 16;

export interface KeyLook {
  readonly class?: string;
  readonly sign?: IconName | Element;
  /** What stands on the key. Without words, the name is only told when somebody rests on it. */
  readonly words?: string;
  /** What the key is, for whoever rests on it and for a screen reader. */
  readonly name?: string;
  /** The letter of the keyboard that does the same. */
  readonly letter?: string;
  /** What the studio and the styles find it by. */
  readonly data?: Readonly<Record<string, string>>;
  readonly act: (key: HTMLButtonElement) => void;
}

/** A key that gives way under a finger. */
export function key(look: KeyLook): HTMLButtonElement {
  const { sign, words, name, letter } = look;
  const node = make(
    'button',
    {
      class: ['key', words ? 'worded' : '', look.class ?? ''].filter(Boolean).join(' '),
      attributes: { type: 'button' },
      on: {
        click: ({ detail }) => {
          // A hand on the mouse is on its way already, so nothing has to say where it was.
          if (detail > 0) node.blur();
          look.act(node);
        },
      },
    },
    typeof sign === 'string' ? icon(sign, SIGN) : sign,
    words !== undefined && make('span', { text: words }),
  );
  if (name) {
    node.dataset['tip'] = name;
    // What a worded key does is told after its words, and not instead of them.
    node.setAttribute(words ? 'aria-description' : 'aria-label', name);
  }
  if (letter) {
    node.dataset['letter'] = letter;
    node.setAttribute('aria-keyshortcuts', letter === 'Esc' ? 'Escape' : letter);
  }
  Object.assign(node.dataset, look.data);
  givesWay(node);
  return node;
}

/** Writes words only where they differ, so that nothing is written while nothing changes. */
export function say(node: Element, words: string): void {
  if (node.textContent !== words) node.textContent = words;
}

/** Shows or hides, but only if that is a change. */
export function show(node: HTMLElement, isShown: boolean): void {
  if (node.hidden === isShown) node.hidden = !isShown;
}

/** Sets an attribute, but only if that is a change. */
export function mark(node: Element, name: string, value: string): void {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

/** Where a key stands, for a pane that grows out of it. */
export function originOf(node: Element): Origin {
  const { left, top, width, height } = node.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2, width, height };
}

/** Puts something else into a place. What was there fades while the new one comes up. */
export function swap(place: HTMLElement, next: HTMLElement): void {
  for (const old of [...place.children] as HTMLElement[]) {
    if (old.classList.contains('leaving')) continue;
    old.classList.add('leaving');
    old.inert = true;
    const fade = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });
    fade.onfinish = () => old.remove();
  }
  const hasOthers = place.childElementCount > 0;
  place.append(next);
  if (hasOthers)
    next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 70, fill: 'backwards' });
}
