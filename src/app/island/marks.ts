/**
 * What is drawn on the world itself, and it is little: four corners around the chosen thing, a dot
 * over everything that the held tool can be used on, and the tool beside the pointer.
 */

import { make, svg } from '../dom.ts';
import { icon, type IconName } from '../frost/icons.ts';
import { Spring, type Feel } from '../frost/spring.ts';
import type { Box } from './outline.ts';
import type { Target } from '../play/play.ts';
import { mark } from './write.ts';

/** Room between a thing and its corners, and how much wider they are when they come. */
const AROUND = 5;
const AWAY = 16;
/** Least size of what the corners stand around, so that a person far away can be seen. */
const LEAST = 12;
const CLOSES_IN: Feel = { seconds: 0.36, damping: 0.8 };
const LETS_GO: Feel = { seconds: 0.2, damping: 1 };

/** The path of four rounded corners. */
function corners({ left, right, top, bottom }: Box, away: number): string {
  const wide = Math.max(0, (LEAST - (right - left)) / 2) + AROUND + away;
  const high = Math.max(0, (LEAST - (bottom - top)) / 2) + AROUND + away;
  const [l, r, t, b] = [left - wide, right + wide, top - high, bottom + high];
  const arm = Math.min(9, (r - l) * 0.3, (b - t) * 0.3);
  const turn = Math.min(4, arm);
  const at = (value: number): string => value.toFixed(1);
  const corner = (x: number, y: number, sx: number, sy: number): string =>
    `M${at(x)} ${at(y + sy * arm)}V${at(y + sy * turn)}Q${at(x)} ${at(y)} ${at(x + sx * turn)} ${at(y)}H${at(x + sx * arm)}`;
  return corner(l, t, 1, 1) + corner(r, t, -1, 1) + corner(l, b, 1, -1) + corner(r, b, -1, -1);
}

export class Marks {
  readonly node = svg('svg', { class: 'marks', 'aria-hidden': 'true' });
  /** The tool in the hand, beside the pointer. */
  readonly held = make('div', { class: 'held', attributes: { 'aria-hidden': 'true' } });
  private readonly shade = svg('path', { class: 'shade' });
  private readonly line = svg('path', { class: 'line' });
  private readonly dotShade = svg('path', { class: 'shade' });
  private readonly dots = svg('path', { class: 'dots' });
  private readonly away = new Spring(AWAY, CLOSES_IN);
  private readonly shown = new Spring(0, CLOSES_IN);
  private readonly x = new Spring(0, { seconds: 0.12, damping: 1 });
  private readonly y = new Spring(0, { seconds: 0.12, damping: 1 });
  private box: Box | null = null;
  private about = '';
  private sign: IconName | null = null;

  constructor() {
    this.node.append(this.dotShade, this.dots, this.shade, this.line);
  }

  /** Closes in on a thing. `about` tells one thing from another. Null lets go. */
  around(box: Box | null, about: string): void {
    if (box) this.box = box;
    if (box && about !== this.about) {
      this.away.jump(AWAY);
      this.shown.jump(0);
      this.away.aim(0, CLOSES_IN);
      this.shown.aim(1, CLOSES_IN);
    }
    if (!box && this.about !== '') {
      this.away.aim(AWAY / 2, LETS_GO);
      this.shown.aim(0, LETS_GO);
    }
    this.about = box ? about : '';
  }

  /** Puts a dot over everything that the tool can be used on. */
  over(targets: readonly Target[]): void {
    const path = targets.map(({ x, y }) => `M${x.toFixed(1)} ${(y - 9).toFixed(1)}h.01`).join('');
    mark(this.dots, 'd', path);
    mark(this.dotShade, 'd', path);
  }

  /** Puts a tool beside the pointer, or takes it away. */
  carry(sign: IconName | null): void {
    if (sign === this.sign) return;
    this.sign = sign;
    this.held.classList.toggle('shown', sign !== null);
    if (sign) this.held.replaceChildren(icon(sign, 15));
  }

  pointAt(x: number, y: number): void {
    if (!this.held.classList.contains('shown')) {
      this.x.jump(x);
      this.y.jump(y);
      this.putHeld();
    }
    this.x.aim(x);
    this.y.aim(y);
  }

  private putHeld(): void {
    this.held.style.transform = `translate(${(this.x.value + 12).toFixed(1)}px, ${(this.y.value + 12).toFixed(1)}px)`;
  }

  advance(seconds: number): void {
    this.away.advance(seconds, 0.1);
    this.shown.advance(seconds, 0.004);
    const sideways = this.x.advance(seconds, 0.2);
    if (this.y.advance(seconds, 0.2) || sideways) this.putHeld();
    const shown = Math.min(1, Math.max(0, this.shown.value));
    mark(this.line, 'opacity', shown.toFixed(2));
    mark(this.shade, 'opacity', shown.toFixed(2));
    const path = this.box && shown > 0 ? corners(this.box, this.away.value) : '';
    mark(this.line, 'd', path);
    mark(this.shade, 'd', path);
  }
}
