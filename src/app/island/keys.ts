/** Everything that can be pressed, and the small words that name it when the pointer rests there. */

import { make } from '../dom.ts';
import { icon, type IconName } from '../frost/icons.ts';
import { givesWay } from '../frost/press.ts';
import { mark, say } from './write.ts';

interface KeyOptions {
  /** What it does, for the pointer that rests on it and for somebody who does not see it. */
  readonly name: string;
  /** The key of the keyboard that does the same. */
  readonly letter?: string;
  readonly sign?: IconName;
  /** Words that stand on it. */
  readonly words?: string;
  readonly act: () => void;
  /** More classes for its look. */
  readonly look?: string;
  /** What it opens, for the tools that drive the page. */
  readonly open?: string;
  readonly tool?: string;
}

/** Size of a sign on a key, in pixels. */
const SIGN = 17;

export function key(options: KeyOptions): HTMLButtonElement {
  const { name, letter, sign, words, act, look, open, tool } = options;
  const node = make('button', {
    class: `key${look ? ` ${look}` : ''}`,
    attributes: { type: 'button' },
    on: { click: act },
  });
  if (sign) node.append(icon(sign, SIGN));
  if (words) node.append(make('span', { text: words }));
  if (name !== words) mark(node, 'aria-label', name);
  if (letter) mark(node, 'aria-keyshortcuts', letter);
  if (open) node.dataset['open'] = open;
  if (tool) node.dataset['tool'] = tool;
  if (!words || letter) naming(node, name, letter);
  givesWay(node);
  return node;
}

/** Lets an element say its name, and its letter, when the pointer rests on it. */
export function naming(node: HTMLElement, name: string, letter = ''): void {
  mark(node, 'data-name', name);
  mark(node, 'data-letter', letter);
}

/** Milliseconds that a pointer has to rest before the first name comes. */
const REST = 380;
/** Room between a key and its name, in pixels. */
const ABOVE = 7;

/** The one small name that comes over whatever the pointer rests on. */
export class Names {
  readonly node = make('div', { class: 'name', attributes: { 'aria-hidden': 'true' } });
  private readonly words = make('span');
  private readonly letter = make('kbd');
  private waiting = 0;

  /** `top` says where the glass ends, so that a name never lies on it. */
  constructor(root: HTMLElement, top: () => number) {
    this.node.append(this.words, this.letter);
    root.addEventListener('pointerover', (event) => {
      if (event.pointerType === 'touch') return;
      this.rest((event.target as Element).closest<HTMLElement>('[data-name]'), top);
    });
    root.addEventListener('focusin', (event) => {
      const node = (event.target as Element).closest<HTMLElement>('[data-name]');
      if (node?.matches(':focus-visible')) this.rest(node, top);
    });
    for (const end of ['pointerleave', 'pointerdown', 'focusout'] as const)
      root.addEventListener(end, () => this.rest(null, top));
  }

  private rest(node: HTMLElement | null, top: () => number): void {
    clearTimeout(this.waiting);
    if (!node) {
      if (this.isShown) this.node.classList.remove('shown');
      return;
    }
    if (this.isShown) this.show(node, top());
    else this.waiting = window.setTimeout(() => this.show(node, top()), REST);
  }

  private get isShown(): boolean {
    return this.node.classList.contains('shown');
  }

  private show(node: HTMLElement, top: number): void {
    const box = node.getBoundingClientRect();
    if (box.width === 0) return;
    say(this.words, node.dataset['name']!);
    say(this.letter, node.dataset['letter']!);
    const half = this.node.offsetWidth / 2;
    const middle = Math.max(half + 8, Math.min(innerWidth - half - 8, box.left + box.width / 2));
    // Over the row, the name stands above the glass. Further up, it stands above its key.
    const isInRow = box.bottom > innerHeight - 60;
    const bottom = (isInRow ? top : innerHeight - box.top) + ABOVE;
    this.node.style.transform = `translate(${Math.round(middle - half)}px, ${-Math.round(bottom)}px)`;
    this.node.classList.add('shown');
  }
}
