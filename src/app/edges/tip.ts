/**
 * The name of whatever the pointer rests on, with its letter on the keyboard. There is only one of
 * it. It waits before it speaks for the first time, and then it glides from key to key.
 */

import { make } from '../dom.ts';
import type { Pane, Place } from '../frost/pane.ts';
import type { Box } from './outline.ts';
import { EDGE, type Room } from './room.ts';

/** Milliseconds that somebody rests on a key before its name comes, and before it goes. */
const PATIENCE = 420;
const LEAVING = 90;
/** Distance to the key, in pixels. */
const AWAY = 7;

/** Something with a name: a key, or a thing in the land. */
interface Named {
  readonly words: string;
  readonly letter: string;
  /** What it belongs to, so that the same name is not said anew. */
  readonly of: object;
  readonly place: () => Place;
}

export class Tip {
  private readonly pane: Pane;
  private wanted: Named | null = null;
  private said: Named | null = null;
  private since = 0;
  /** Nothing is said about a key that has just been pressed. */
  private silenced: HTMLElement | null = null;

  constructor(room: Room) {
    this.pane = room.pane('tip');
    this.pane.node.setAttribute('aria-hidden', 'true');
    const find = (event: Event): HTMLElement | null =>
      event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null;
    document.addEventListener('pointerover', (event) => {
      if (event.pointerType !== 'touch') this.nameKey(find(event));
    });
    document.addEventListener('pointerdown', (event) => {
      this.silenced = find(event);
      this.want(null);
    });
    document.addEventListener('focusin', (event) => {
      const key = find(event);
      if (key?.matches(':focus-visible')) this.nameKey(key);
    });
    document.addEventListener('focusout', () => this.want(null));
    document.documentElement.addEventListener('pointerleave', () => this.want(null));
  }

  private nameKey(key: HTMLElement | null): void {
    if (key !== this.silenced) this.silenced = null;
    if (!key || key === this.silenced) this.want(null);
    else {
      const { tip = '', letter = '' } = key.dataset;
      this.want({ words: tip, letter, of: key, place: () => beside(key) });
    }
  }

  /** Says what the mouse rests on in the land, over the box around it. */
  nameThing(words: string | null, box: Box | null): void {
    if (words === null || !box) {
      this.want(null);
      return;
    }
    const middle = Math.round((box.left + box.right) / 2);
    const left = Math.max(EDGE + 50, Math.min(innerWidth - EDGE - 50, middle));
    const place = { left, top: Math.round(box.top) - AWAY - 5, x: 0.5, y: 1 };
    this.want({ words, letter: '', of: box, place: () => place });
  }

  private want(next: Named | null): void {
    if (next?.of === this.wanted?.of) return;
    this.wanted = next;
    this.since = performance.now();
  }

  /** Runs for every picture. Writes only when it says something else. */
  advance(now: number): void {
    const { pane, wanted, said } = this;
    const waits = now - this.since;
    if (!wanted?.words) {
      if (pane.isOpen && waits > LEAVING) {
        pane.vanish();
        this.said = null;
      }
      return;
    }
    if (wanted === said || (!pane.isOpen && waits < PATIENCE)) return;
    this.said = wanted;
    const { words, letter } = wanted;
    pane.fill(make('div', { class: 'tip-words' }, words, letter && make('kbd', { text: letter })));
    if (pane.isOpen) pane.glide(wanted.place());
    else pane.stand(wanted.place());
  }
}

/** On the side of a key that looks into the picture, and never outside of the window. */
function beside(key: HTMLElement): Place {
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
