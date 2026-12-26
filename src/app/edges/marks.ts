/**
 * What the page draws into the world: four fine corners around the chosen thing, as a finder does,
 * and a small light over everything that the tool in the hand can be used on.
 */

import { make } from '../dom.ts';
import { Spring } from '../frost/spring.ts';
import type { Target } from '../play/play.ts';
import type { Box } from './outline.ts';

/** Room between a thing and its corners, in pixels, once they have closed in and before. */
const CLOSE = 5;
const WIDE = 17;
/** Height of a light over its thing, in pixels. */
const OVER = 7;

const CLOSING_IN = { seconds: 0.34, damping: 0.78 };
const FADING = { seconds: 0.2, damping: 1 };

export class Marks {
  private readonly finder = make(
    'div',
    { class: 'finder' },
    ...['a', 'b', 'c', 'd'].map((name) => make('i', { class: name })),
  );
  private readonly lights: HTMLElement[] = [];
  private readonly layer = make(
    'div',
    { class: 'marks-layer', attributes: { 'aria-hidden': 'true' } },
    this.finder,
  );
  private readonly room = new Spring(WIDE, CLOSING_IN);
  private readonly shown = new Spring(0, FADING);
  private box: Box | null = null;
  private around: object | null = null;
  private written = '';

  constructor() {
    document.body.append(this.layer);
  }

  /** Closes in on a thing, or lets go of it. `thing` tells one thing from the next. */
  find(thing: object | null, box: Box | null): void {
    if (thing !== this.around) {
      this.around = thing;
      if (thing) {
        this.room.jump(WIDE);
        this.room.aim(CLOSE);
        this.shown.jump(0);
      }
    }
    const isShown = thing !== null && box !== null;
    if (box) this.box = box;
    if (this.shown.goal !== Number(isShown)) this.shown.aim(Number(isShown));
  }

  /** Puts a light over everything that the tool can be used on. */
  light(targets: readonly Target[]): void {
    const { lights, layer } = this;
    while (lights.length < targets.length) {
      const light = make('i', { class: 'light-over' });
      lights.push(light);
      layer.append(light);
    }
    lights.forEach((light, i) => {
      const target = targets[i];
      const place = target
        ? `translate(${target.x.toFixed(1)}px, ${(target.y - OVER).toFixed(1)}px)`
        : '';
      if (light.dataset['place'] === place) return;
      light.dataset['place'] = place;
      light.classList.toggle('on', target !== undefined);
      if (target) light.style.transform = place;
    });
  }

  advance(seconds: number): void {
    const { box, room, shown, finder } = this;
    room.advance(seconds, 0.05);
    shown.advance(seconds, 0.01);
    if (!box) return;
    const away = room.value;
    const written = [
      (box.left - away).toFixed(1),
      (box.top - away).toFixed(1),
      (box.right - box.left + 2 * away).toFixed(1),
      (box.bottom - box.top + 2 * away).toFixed(1),
      Math.max(0, Math.min(1, shown.value)).toFixed(2),
    ];
    if (written.join() === this.written) return;
    this.written = written.join();
    const [left, top, width, height, opacity] = written;
    finder.style.transform = `translate(${left}px, ${top}px)`;
    finder.style.width = `${width}px`;
    finder.style.height = `${height}px`;
    finder.style.opacity = opacity!;
  }
}
