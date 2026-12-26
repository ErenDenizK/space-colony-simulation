/**
 * The name of whatever the pointer rests on, with its letter on the keyboard. There is only one of
 * it. It waits before it speaks for the first time, and then it glides from key to key.
 */

import { make } from '../dom.ts';
import type { Pane, Place } from '../frost/pane.ts';
import type { Room } from './room.ts';

/** Milliseconds that somebody rests on a key before its name comes, and before it goes. */
const PATIENCE = 420;
const LEAVING = 90;
/** Distance to the key, in pixels. */
const AWAY = 7;

export class Tip {
  private readonly pane: Pane;
  private key: HTMLElement | null = null;
  private wanted: HTMLElement | null = null;
  private since = 0;
  private words = '';
  /** Nothing is said about a key that has just been pressed. */
  private silenced: HTMLElement | null = null;

  constructor(room: Room) {
    this.pane = room.pane('tip');
    this.pane.node.setAttribute('aria-hidden', 'true');
    const find = (event: Event): HTMLElement | null =>
      event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null;
    document.addEventListener('pointerover', (event) => {
      if (event.pointerType !== 'touch') this.want(find(event));
    });
    document.addEventListener('pointerdown', (event) => {
      this.silenced = find(event);
      this.want(null);
    });
    document.addEventListener('focusin', (event) => {
      const key = find(event);
      if (key?.matches(':focus-visible')) this.want(key);
    });
    document.addEventListener('focusout', () => this.want(null));
    document.documentElement.addEventListener('pointerleave', () => this.want(null));
  }

  private want(key: HTMLElement | null): void {
    if (key !== this.silenced) this.silenced = null;
    const next = key === this.silenced ? null : key;
    if (next === this.wanted) return;
    this.wanted = next;
    this.since = performance.now();
  }

  /** Runs for every picture. Writes only when it says something else. */
  advance(now: number): void {
    const { pane, wanted } = this;
    const waits = now - this.since;
    if (!wanted?.isConnected || !wanted.dataset['tip']) {
      if (pane.isOpen && waits > LEAVING) {
        pane.vanish();
        this.key = null;
      }
      return;
    }
    if (!pane.isOpen && waits < PATIENCE) return;
    const { tip = '', letter = '' } = wanted.dataset;
    const isOther = wanted !== this.key;
    if (!isOther && this.words === tip + letter) return;
    this.key = wanted;
    if (this.words !== tip + letter || !pane.isOpen) {
      this.words = tip + letter;
      pane.fill(
        make('div', { class: 'tip-words' }, tip, letter ? make('kbd', { text: letter }) : null),
      );
    }
    if (pane.isOpen) pane.glide(this.beside(wanted));
    else pane.stand(this.beside(wanted));
  }

  /** On the side of the key that looks into the picture, and never outside of the window. */
  private beside(key: HTMLElement): Place {
    const { left, right, top, bottom, width, height } = key.getBoundingClientRect();
    if (left > innerWidth - 60 && top > 60 && bottom < innerHeight - 60)
      return { left: left - AWAY, top: top + height / 2, x: 1, y: 0.5 };
    if (key.classList.contains('line')) {
      // A line of a list has others above and below it, which must not be covered.
      const hasRoom = right + 210 < innerWidth;
      return {
        left: hasRoom ? right + AWAY + 4 : left - AWAY - 4,
        top: Math.round(top + height / 2),
        x: hasRoom ? 0 : 1,
        y: 0.5,
      };
    }
    const isHigh = top < innerHeight / 3;
    const middle = left + width / 2;
    // Near a side of the window, it keeps to the edge of the key instead of its middle.
    const hold = middle < 90 ? 0 : middle > innerWidth - 90 ? 1 : 0.5;
    return {
      left: hold === 0 ? left : hold === 1 ? right : middle,
      top: isHigh ? bottom + AWAY : top - AWAY,
      x: hold,
      y: isHigh ? 0 : 1,
    };
  }
}
