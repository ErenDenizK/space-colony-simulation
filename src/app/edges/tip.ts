/**
 * The name of the key that the pointer rests on, with its letter on the keyboard. There is only one
 * of it. It waits before it speaks for the first time, and then it glides from key to key. A mark on
 * a line has no sign of its own, so it says at once what it stands for.
 */

import { make } from '../dom.ts';
import type { Pane, Place } from '../frost/pane.ts';
import { edge, inset, KEY, type Room } from './room.ts';

/** Milliseconds that somebody rests on a key before its name comes, and before it goes. */
const PATIENCE = 420;
const LEAVING = 90;
/** Distance to the key, in pixels. */
const AWAY = 7;
/** Width of the longest words, in pixels. The style knows it as well. */
const WIDEST = 300;

/** What is said, and the key that it belongs to, so that the same name is not said anew. */
interface Named {
  readonly words: string;
  /** Its letter on the keyboard. */
  readonly letter: string;
  readonly of: HTMLElement;
}

export class Tip {
  private readonly pane: Pane;
  private wanted: Named | null = null;
  private said: Named | null = null;
  private since = 0;
  /** Nothing is said about a key that has just been pressed. */
  private silenced: HTMLElement | null = null;
  /** After a press, something else may come up under a mouse that rests. It says nothing yet. */
  private hasPressed = false;

  constructor(room: Room) {
    this.pane = room.pane('tip');
    this.pane.node.setAttribute('aria-hidden', 'true');
    const find = (event: Event): HTMLElement | null =>
      event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null;
    document.addEventListener('pointerover', (event) => {
      if (event.pointerType !== 'touch' && !this.hasPressed) this.nameKey(find(event));
    });
    document.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch' || !this.hasPressed || event.buttons !== 0) return;
      this.hasPressed = false;
      this.nameKey(find(event));
    });
    document.addEventListener('pointerdown', (event) => {
      const key = find(event);
      this.hasPressed = true;
      // What has to be held says so while it is. And a finger, which can rest on nothing, learns
      // the name of any key by staying on it.
      if (key?.classList.contains('held-key') || event.pointerType === 'touch') {
        this.silenced = null;
        this.nameKey(key);
        return;
      }
      this.silenced = key;
      this.want(null);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      document.addEventListener(end, (event) => {
        if (event.pointerType === 'touch') this.want(null);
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
      this.want({ words: tip, letter, of: key });
    }
  }

  private want(next: Named | null): void {
    if (next?.of === this.wanted?.of) return;
    this.wanted = next;
    this.since = performance.now();
  }

  /** Runs for every picture. Writes only when it says something else. */
  advance(now: number): void {
    if (this.wanted && isGone(this.wanted.of)) this.want(null);
    const { pane, wanted, said } = this;
    const waits = now - this.since;
    if (!wanted?.words) {
      // A key that has gone takes its name along at once.
      if (pane.isOpen && (waits > LEAVING || (said && isGone(said.of)))) {
        pane.vanish();
        this.said = null;
      }
      return;
    }
    const patience = wanted.of instanceof HTMLElement ? PATIENCE : 0;
    if (wanted === said) {
      // What it belongs to may still be growing.
      pane.follow(beside(wanted.of));
      return;
    }
    if (!pane.isOpen && waits < patience) return;
    this.said = wanted;
    const { words, letter } = wanted;
    pane.fill(make('div', { class: 'tip-words' }, words, letter && make('kbd', { text: letter })));
    if (pane.isOpen) pane.glide(beside(wanted.of));
    else pane.stand(beside(wanted.of));
  }
}

const isGone = (key: HTMLElement): boolean => !key.isConnected || key.closest('[inert]') !== null;

/** On the side of a key that looks into the picture, and never outside of the window. */
function beside(key: HTMLElement): Place {
  const { left, right, top, bottom, width, height } = key.getBoundingClientRect();
  const card = key.closest('.beside')?.getBoundingClientRect();
  if (card) {
    // On the card it would hide what somebody is reading. Under it, or over it, it keeps to one
    // edge, so that it does not wander from key to key.
    const isLow = card.bottom + inset.bottom() > innerHeight;
    const isRight = card.left + WIDEST > innerWidth;
    return {
      left: Math.round(isRight ? card.right : card.left),
      top: Math.round(isLow ? card.top - AWAY : card.bottom + AWAY),
      x: isRight ? 1 : 0,
      y: isLow ? 1 : 0,
    };
  }
  const reach = KEY + 18;
  if (
    left > innerWidth - edge.right - reach &&
    top > edge.top + reach &&
    bottom < innerHeight - edge.bottom - reach
  )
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
