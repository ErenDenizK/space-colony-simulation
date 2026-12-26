/**
 * A piece of frosted glass that grows out of the place that somebody touched, takes the size of
 * what it holds, and goes back the same way.
 *
 * Its box is moved by springs. So it can be sent elsewhere, filled with something else, or closed at
 * any moment, and it goes on from where it is. Its content never stretches with it: the old words
 * fade while the new ones come up, and both keep their size.
 *
 * It can be fastened to a point that moves, such as a house while the eye turns. The springs then
 * work beside that point, so it follows without a delay even while it is still opening.
 */

import { make } from '../dom.ts';
import { CLOSING, OPENING, Spring, type Feel } from '../frost/spring.ts';

/** Where a pane grows from and goes back to, in pixels from the point that it is fastened to. */
export interface Origin {
  readonly x: number;
  readonly y: number;
  /** Size of what it grows from: a point, or the key that opened it. */
  readonly width?: number;
  readonly height?: number;
}

/** The corner or side of a pane that stays in its place while its size changes. */
export interface Hold {
  /** 0 is its left edge, 0.5 its middle, 1 its right edge. */
  readonly x: number;
  /** 0 is its upper edge, 1 its lower one. */
  readonly y: number;
}

export interface Place extends Hold {
  /** Where that part of the pane stands, from the point that it is fastened to. */
  readonly left: number;
  readonly top: number;
}

/** Milliseconds in which old words fade, and after which the new ones come up. */
const FADE = 100;
const NEXT = 70;

export class Pane {
  readonly node: HTMLElement;
  private readonly x = new Spring(0);
  private readonly y = new Spring(0);
  private readonly width = new Spring(0);
  private readonly height = new Spring(0);
  private readonly shown = new Spring(0);
  private content: HTMLElement | null = null;
  private place: Place = { left: 0, top: 0, x: 0.5, y: 0.5 };
  private origin: Origin = { x: 0, y: 0 };
  /** The point of the window that everything else is measured from. */
  private readonly point = { x: 0, y: 0 };
  /** Whether that point has moved since the last picture. */
  private isCarried = false;
  private readonly watch: ResizeObserver;
  /** What it will measure once it rests. */
  size = { width: 0, height: 0 };
  isOpen = false;
  /** Seconds that it still waits before it opens, so that several can follow each other. */
  private wait = 0;
  /** With less motion, it is where it should be at once, and only fades. */
  private readonly calm: boolean;

  constructor(className: string, calm: boolean) {
    this.calm = calm;
    this.node = make('div', { class: `glass pane ${className}` });
    this.node.inert = true;
    this.watch = new ResizeObserver(() => this.measure());
    this.draw();
  }

  /** Puts something else into it. A pane that is open changes its size on the way. */
  fill(content: HTMLElement): void {
    if (content === this.content) return;
    const old = this.content;
    if (old) {
      this.watch.unobserve(old);
      old.inert = true;
      const fading = this.fade(old);
      fading.onfinish = () => {
        old.remove();
        // Or it would still be faded when somebody asks for it again.
        fading.cancel();
      };
    }
    // Somebody who changes their mind quickly gets back what is still on its way out.
    for (const fading of content.getAnimations()) fading.cancel();
    this.content = content;
    content.classList.add('pane-content');
    content.inert = false;
    this.node.append(content);
    if (this.isOpen && old)
      content.animate(
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 200, delay: NEXT, fill: 'backwards', easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      );
    this.watch.observe(content);
    this.measure();
  }

  private fade(content: HTMLElement): Animation {
    return content.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, fill: 'forwards' });
  }

  private measure(): void {
    if (!this.content) return;
    const { offsetWidth: width, offsetHeight: height } = this.content;
    if (width === this.size.width && height === this.size.height) return;
    this.size = { width, height };
    if (this.isOpen) this.aim(OPENING);
  }

  /** Grows out of an origin to its place, after `delay` seconds. */
  open(origin: Origin, place: Place, delay = 0): void {
    this.origin = origin;
    this.place = place;
    if (!this.isOpen) for (const fading of this.content?.getAnimations() ?? []) fading.cancel();
    if (!this.isOpen && this.shown.value < 0.02) {
      const { width = 0, height = 0 } = origin;
      this.x.jump(origin.x);
      this.y.jump(origin.y);
      this.width.jump(width);
      this.height.jump(height);
      this.wait = this.calm ? 0 : delay;
      // The glass comes first, and then the words on it, so that none is seen cut in half.
      this.content?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 180,
        delay: delay * 1000 + NEXT,
        fill: 'backwards',
      });
    }
    this.isOpen = true;
    this.node.inert = false;
    this.node.classList.add('open');
    this.measure();
    this.aim(OPENING);
    this.shown.aim(1, { seconds: 0.2, damping: 1 });
  }

  /** Goes back to where it came from, or to where that is now. */
  close(origin: Origin = this.origin): void {
    if (!this.isOpen) return;
    this.origin = origin;
    this.isOpen = false;
    this.wait = 0;
    this.node.inert = true;
    this.node.classList.remove('open');
    // The words leave first, so that the glass does not cut them while it shrinks.
    if (this.content) this.fade(this.content);
    const { x, y, width = 0, height = 0 } = origin;
    this.x.aim(x, CLOSING);
    this.y.aim(y, CLOSING);
    this.width.aim(width, CLOSING);
    this.height.aim(height, CLOSING);
    this.shown.aim(0, { seconds: 0.24, damping: 1 });
  }

  /** Whether nothing of it can be seen any more. */
  get isGone(): boolean {
    return !this.isOpen && this.shown.rests;
  }

  /** How much of its width it has, from 0 to 1. */
  get openness(): number {
    return this.size.width > 0 ? Math.min(1, this.width.value / this.size.width) : 0;
  }

  /** Goes somewhere else beside the point that it is fastened to. Runs as often as one likes. */
  moveTo(place: Place): void {
    const { left, top, x, y } = this.place;
    if (left === place.left && top === place.top && x === place.x && y === place.y) return;
    this.place = place;
    if (this.isOpen) this.aim(OPENING);
  }

  /** Is somewhere else at once, because a hand pulls it there. */
  pullTo(place: Place): void {
    this.place = place;
    const [x, y] = this.middle();
    this.x.jump(x);
    this.y.jump(y);
    this.draw();
  }

  /** Moves the point that it is fastened to. The pane comes along at once. */
  carry(x: number, y: number): void {
    const { point } = this;
    if (point.x === x && point.y === y) return;
    point.x = x;
    point.y = y;
    this.isCarried = true;
    this.draw();
  }

  /** Whole pixels at the end of every way, so that no letter and no edge comes to rest blurred. */
  private middle(): [number, number] {
    const { left, top, x, y } = this.place;
    const { width, height } = this.size;
    return [Math.round(left - x * width) + width / 2, Math.round(top - y * height) + height / 2];
  }

  private aim(feel: Feel): void {
    const [x, y] = this.middle();
    if (this.content) {
      // What stays in its place while the pane grows keeps the words beside it in theirs.
      const { style } = this.content;
      style.left = `calc((100% - ${this.size.width}px) * ${this.place.x})`;
      style.top = `calc((100% - ${this.size.height}px) * ${this.place.y})`;
    }
    this.x.aim(x, feel);
    this.y.aim(y, feel);
    this.width.aim(this.size.width, feel);
    this.height.aim(this.size.height, feel);
    if (!this.calm) return;
    for (const spring of [this.x, this.y, this.width, this.height]) spring.jump(spring.goal);
  }

  /** Lets time pass. Returns whether it still moves. */
  advance(seconds: number): boolean {
    if (this.wait > 0) {
      this.wait -= seconds;
      return true;
    }
    const moved = [this.x, this.y, this.width, this.height]
      .map((spring) => spring.advance(seconds, 0.2))
      .includes(true);
    const faded = this.shown.advance(seconds, 0.004);
    // The first picture after the point has come to rest puts everything on whole pixels.
    const settles = this.isCarried;
    this.isCarried = false;
    if (moved || faded || settles) this.draw();
    return moved || faded;
  }

  private draw(): void {
    const { style } = this.node;
    const shown = Math.min(1, Math.max(0, this.shown.value));
    const width = Math.max(0, this.width.value);
    const height = Math.max(0, this.height.value);
    style.visibility = shown <= 0.004 ? 'hidden' : 'visible';
    style.opacity = String(shown);
    style.width = `${width.toFixed(1)}px`;
    style.height = `${height.toFixed(1)}px`;
    const rests = !this.isCarried && this.x.rests && this.y.rests;
    const exact = (value: number): number => (rests ? Math.round(value) : Number(value.toFixed(2)));
    const left = exact(this.point.x + this.x.value - width / 2);
    const top = exact(this.point.y + this.y.value - height / 2);
    style.transform = `translate(${left}px, ${top}px)`;
  }
}
