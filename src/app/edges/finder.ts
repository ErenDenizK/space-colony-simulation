/**
 * Four fine corners around a thing, as in the finder of a camera. They stay with it while it walks
 * or the eye turns. When they go to another thing they do not vanish and come back: they fly there,
 * and so they show the way from a house to the person who has just left it.
 */

import { make } from '../dom.ts';
import { Spring } from '../frost/spring.ts';
import type { Box } from './outline.ts';

const FLYING = { seconds: 0.36, damping: 0.88 };
const FADING = { seconds: 0.18, damping: 1 };
const SIDES = ['left', 'top', 'right', 'bottom'] as const;

export interface FinderLook {
  readonly name: string;
  /** Room between the thing and the corners, in pixels: at rest, and before they close in. */
  readonly close: number;
  readonly wide: number;
}

export class Finder {
  readonly node: HTMLElement;
  private look: FinderLook;
  /** How far each side still is from where it belongs. */
  private readonly ways = SIDES.map(() => new Spring(0, FLYING));
  private readonly room: Spring;
  private readonly shown = new Spring(0, FADING);
  private box: Box | null = null;
  private written = '';

  constructor(look: FinderLook) {
    this.node = make(
      'div',
      { class: `finder ${look.name}` },
      ...['a', 'b', 'c', 'd'].map((corner) => make('i', { class: corner })),
    );
    this.look = look;
    this.room = new Spring(look.wide, FLYING);
  }

  /** The same corners mean something else from now on, and tighten or loosen on the way. */
  become(look: FinderLook): void {
    this.node.classList.replace(this.look.name, look.name);
    this.look = look;
    this.room.aim(look.close);
  }

  /** The place that is drawn now, or null while nothing is to be seen. */
  get place(): Box | null {
    const { box, ways, shown, room } = this;
    if (!box || shown.value < 0.1) return null;
    const [left, top, right, bottom] = ways.map(({ value }) => value) as [
      number,
      number,
      number,
      number,
    ];
    const away = room.value - this.look.close;
    return {
      left: box.left + left - away,
      top: box.top + top - away,
      right: box.right + right + away,
      bottom: box.bottom + bottom + away,
    };
  }

  /** Goes around another thing, from where it is, or from a place where something else was. */
  goTo(box: Box, from: Box | null = this.place): void {
    this.ways.forEach((way, i) => {
      const side = SIDES[i]!;
      way.jump(from ? from[side] - box[side] : 0);
      way.aim(0);
    });
    if (from) this.room.jump(this.look.close);
    else this.grip();
    this.box = box;
    this.shown.aim(1);
  }

  /** Opens and closes in again, as an answer to what has been done to the thing. */
  grip(): void {
    this.room.jump(this.look.wide);
    this.room.aim(this.look.close);
  }

  /** The same thing is somewhere else in this picture, or not in it any more. */
  stay(box: Box | null): void {
    if (box) this.box = box;
    this.shown.aim(box ? 1 : 0);
  }

  /** Lets go of it, and opens a little on the way out. */
  leave(): void {
    if (this.shown.goal === 0) return;
    this.shown.aim(0);
    this.room.aim(this.look.close + 5);
  }

  advance(seconds: number): void {
    const { box, room, shown, ways, node } = this;
    room.advance(seconds, 0.05);
    shown.advance(seconds, 0.01);
    for (const way of ways) way.advance(seconds, 0.05);
    if (!box) return;
    const sides = SIDES.map((side, i) => {
      const away = i < 2 ? -room.value : room.value;
      return box[side] + ways[i]!.value + away;
    });
    const [left, top, right, bottom] = sides.map((side) => side.toFixed(1));
    const opacity = Math.max(0, Math.min(1, shown.value)).toFixed(2);
    const written = [left, top, right, bottom, opacity].join();
    if (written === this.written) return;
    this.written = written;
    const { style } = node;
    style.transform = `translate(${left}px, ${top}px)`;
    style.width = `${Math.max(0, Number(right) - Number(left)).toFixed(1)}px`;
    style.height = `${Math.max(0, Number(bottom) - Number(top)).toFixed(1)}px`;
    style.opacity = opacity;
  }
}
