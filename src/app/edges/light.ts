/**
 * The light behind whatever is chosen among several keys. It flows from one to the next: the side
 * that goes ahead is quick, and the other one follows.
 */

import { make } from '../dom.ts';
import { Spring, type Feel } from '../frost/spring.ts';

const AHEAD: Feel = { seconds: 0.26, damping: 0.95 };
const BEHIND: Feel = { seconds: 0.4, damping: 0.95 };

/** Two opposite sides of the light, along one axis. */
class Sides {
  readonly near = new Spring(0);
  readonly far = new Spring(0);

  to(near: number, far: number, flows: boolean): void {
    if (!flows) {
      this.near.jump(near);
      this.far.jump(far);
    } else if (near !== this.near.goal || far !== this.far.goal) {
      const goesOn = near > this.near.goal;
      this.near.aim(near, goesOn ? BEHIND : AHEAD);
      this.far.aim(far, goesOn ? AHEAD : BEHIND);
    }
  }

  advance(seconds: number): boolean {
    const near = this.near.advance(seconds, 0.05);
    return this.far.advance(seconds, 0.05) || near;
  }
}

export class Light {
  readonly node = make('i', { class: 'key-light' });
  private readonly x = new Sides();
  private readonly y = new Sides();
  private isLit = false;

  /** Goes behind a key that stands beside it, or is there at once if nobody sees the way. */
  to(key: HTMLElement | null, flows: boolean): void {
    this.node.hidden = key === null;
    if (!key) {
      this.isLit = false;
      return;
    }
    const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = key;
    const isOnItsWay = flows && this.isLit;
    this.x.to(left, left + width, isOnItsWay);
    this.y.to(top, top + height, isOnItsWay);
    this.isLit = true;
    if (!isOnItsWay) this.draw();
  }

  advance(seconds: number): void {
    const moved = this.x.advance(seconds);
    if (this.y.advance(seconds) || moved) this.draw();
  }

  private draw(): void {
    const { x, y } = this;
    const { style } = this.node;
    style.transform = `translate(${x.near.value.toFixed(1)}px, ${y.near.value.toFixed(1)}px)`;
    style.width = `${Math.max(8, x.far.value - x.near.value).toFixed(1)}px`;
    style.height = `${Math.max(8, y.far.value - y.near.value).toFixed(1)}px`;
  }
}
