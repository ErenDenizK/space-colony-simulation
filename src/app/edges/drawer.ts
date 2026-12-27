/**
 * Keys that never move, and words beside them that come and go. The glass grows over the words and
 * draws back from them, while the keys stay under the hand.
 */

import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import { CLOSING } from '../frost/spring.ts';
import type { Room } from './room.ts';

export class Drawer {
  readonly node: HTMLElement;
  private readonly room: Room;
  private readonly keys: HTMLElement;
  private readonly words: HTMLElement;
  /** The side of the drawer from which the place of the words is measured. */
  private readonly side: 'left' | 'right';
  private content: HTMLElement | null = null;
  private fade: Fade | null = null;
  private size = '';
  isOpen = false;

  /** `side` is where the words are, seen from the keys. */
  constructor(room: Room, className: string, side: 'left' | 'right', keys: HTMLElement) {
    this.room = room;
    this.keys = keys;
    this.side = side === 'left' ? 'right' : 'left';
    this.words = make('div', { class: 'drawer-words' });
    this.words.inert = true;
    this.node = make('div', { class: `drawer ${side} ${className}` }, keys, this.words);
  }

  /** Shows something beside the keys, or draws back from it. What it held stays until it is gone. */
  hold(content: HTMLElement | null): void {
    const { room, words } = this;
    if (content && content !== this.content) {
      if (this.content && this.fade) {
        this.content.classList.add('leaving');
        room.dismiss(this.content, this.fade);
      }
      this.content = content;
      this.fade = room.fade(content);
      words.append(content);
    }
    this.isOpen = content !== null;
    words.inert = !this.isOpen;
    if (this.isOpen) this.fade?.come();
    // They go with the glass that draws back over them.
    else this.fade?.go(null, CLOSING);
    this.fit();
  }

  /** Forgets what it held, because nobody sees it. */
  empty(): void {
    this.words.replaceChildren();
    this.content = null;
  }

  /** Shows again what it held last. */
  reopen(): void {
    if (this.content) this.hold(this.content);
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
