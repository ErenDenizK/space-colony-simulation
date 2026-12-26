/**
 * The name of whatever the pointer rests on, with its letter on the keyboard or a word on how it
 * is. There is only one of it. At a key it waits before it speaks for the first time, and then it
 * glides from key to key. A thing in the land says its name at once.
 */

import { make } from '../dom.ts';
import type { Origin, Pane, Place } from '../frost/pane.ts';
import type { Box } from './outline.ts';
import { originOf } from './parts.ts';
import { EDGE, INSET, type Room } from './room.ts';

/** Milliseconds that somebody rests on a key before its name comes, and before it goes. */
const PATIENCE = 420;
const LEAVING = 90;
/** Distance to the key, in pixels. */
const AWAY = 7;

/** Something with a name: a key, or a thing in the land. */
interface Named {
  readonly words: string;
  /** What stands after its name: a letter of the keyboard, or how it is. */
  readonly more: string;
  /** What it belongs to, so that the same name is not said anew. */
  readonly of: object | string;
  /** A thing in the land may walk, or the eye may turn, so the name has to stay with it. */
  readonly isInLand: boolean;
  readonly place: () => Place;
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
      // What has to be held says so while a finger is on it.
      if (key?.classList.contains('held-key')) {
        this.nameKey(key);
        return;
      }
      this.silenced = key;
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
    // The land may be asked for its names again as soon as the pointer is over it.
    if (!key && this.wanted?.isInLand) return;
    if (!key || key === this.silenced) this.want(null);
    else {
      const { tip = '', letter = '' } = key.dataset;
      this.want({
        words: tip,
        more: letter,
        of: key,
        isInLand: false,
        place: () => beside(key),
      });
    }
  }

  /** Says what the mouse rests on in the land, over the box around it. Runs for every picture. */
  nameThing(named: { words: string; more: string } | null, box: Box | null): void {
    if (!named || !box) {
      if (this.wanted?.isInLand) this.want(null);
      return;
    }
    const middle = Math.round((box.left + box.right) / 2);
    const left = Math.max(EDGE + 60, Math.min(innerWidth - EDGE - 60, middle));
    // Over a thing that reaches out of the picture, there is no room for its name.
    const top = Math.max(INSET + 20, Math.round(box.top) - AWAY - 8);
    const place = { left, top, x: 0.5, y: 1 };
    const { words, more } = named;
    const next = { words, more, of: `${words} ${more}`, isInLand: true, place: () => place };
    if (next.of !== this.wanted?.of) {
      this.want(next);
      return;
    }
    // The same name at another place. It follows there without being said anew.
    this.wanted = next;
    if (this.said?.of === next.of) this.said = next;
  }

  /** Where the name of a thing stands now. The card about the thing grows out of it. */
  handOver(): Origin | null {
    const { pane, said } = this;
    if (!pane.isOpen || !said?.isInLand) return null;
    const origin = originOf(pane.node);
    this.wanted = null;
    this.said = null;
    pane.vanish();
    return origin;
  }

  private want(next: Named | null): void {
    if (next?.of === this.wanted?.of) return;
    this.wanted = next;
    this.since = performance.now();
  }

  /** Runs for every picture. Writes only when it says something else. */
  advance(now: number): void {
    const { of } = this.wanted ?? {};
    // A key that has gone takes its name along.
    if (of instanceof Element && (!of.isConnected || of.closest('[inert]'))) this.want(null);
    const { pane, wanted, said } = this;
    const waits = now - this.since;
    if (!wanted?.words) {
      if (pane.isOpen && waits > LEAVING) {
        pane.vanish();
        this.said = null;
      }
      return;
    }
    const patience = wanted.isInLand ? 0 : PATIENCE;
    if (wanted === said) {
      // What it belongs to may still be growing, or may walk.
      pane.follow(wanted.place());
      return;
    }
    if (!pane.isOpen && waits < patience) return;
    this.said = wanted;
    const { words, more } = wanted;
    pane.fill(make('div', { class: 'tip-words' }, words, more && make('kbd', { text: more })));
    if (pane.isOpen) pane.glide(wanted.place());
    else pane.stand(wanted.place());
  }
}

/** On the side of a key that looks into the picture, and never outside of the window. */
function beside(key: HTMLElement): Place {
  const { left, right, top, bottom, width, height } = key.getBoundingClientRect();
  const card = key.closest('.beside')?.getBoundingClientRect();
  if (card) {
    // On the card it would hide what somebody is reading, so it stands under it, or over it.
    const isLow = card.bottom + INSET > innerHeight;
    return {
      left: Math.round(left + width / 2),
      top: Math.round(isLow ? card.top - AWAY : card.bottom + AWAY),
      x: 0.5,
      y: isLow ? 1 : 0,
    };
  }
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
