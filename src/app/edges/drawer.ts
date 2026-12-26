/**
 * Keys that never move, and words beside them that come and go. The glass grows over the words and
 * draws back from them, while the keys stay under the hand.
 */

import { make } from '../dom.ts';
import { swap } from './parts.ts';

export class Drawer {
  readonly node: HTMLElement;
  private readonly keys: HTMLElement;
  private readonly words: HTMLElement;
  /** The side of the drawer from which the place of the words is measured. */
  private readonly side: 'left' | 'right';
  isOpen = false;
  private size = '';

  /** `side` is where the words are, seen from the keys. */
  constructor(className: string, side: 'left' | 'right', keys: HTMLElement) {
    this.keys = keys;
    this.side = side === 'left' ? 'right' : 'left';
    this.words = make('div', { class: 'drawer-words' });
    this.words.inert = true;
    this.node = make('div', { class: `drawer ${side} ${className}` }, keys, this.words);
  }

  /** Shows something beside the keys, or draws back from it. What it held stays until it is gone. */
  hold(content: HTMLElement | null): void {
    if (content && content.parentElement !== this.words) swap(this.words, content);
    this.isOpen = content !== null;
    this.words.inert = !this.isOpen;
    this.node.classList.toggle('open', this.isOpen);
    this.fit();
  }

  /** Shows again what it held last. */
  reopen(): void {
    this.hold(this.words.querySelector<HTMLElement>(':scope > :not(.leaving)'));
  }

  /** Takes the size of what it shows. Has to run whenever a key or a word has changed. */
  fit(): void {
    const { keys, words, isOpen, node } = this;
    const width = keys.offsetWidth + (isOpen ? words.offsetWidth : 0);
    const height = Math.max(keys.offsetHeight, isOpen ? words.offsetHeight : 0);
    const size = `${width}px ${height}px`;
    if (this.size === size) return;
    this.size = size;
    // The words begin where the keys end, and stay there while the glass grows.
    words.style[this.side] = `${keys.offsetWidth}px`;
    node.style.width = `${width}px`;
    node.style.height = `${height}px`;
  }
}
