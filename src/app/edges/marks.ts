/**
 * What the page draws into the world: four fine corners around the chosen thing, as a finder does,
 * and a small light over everything that the tool in the hand can be used on.
 */

import { clamp } from '../../core/math.ts';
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
  private readonly finder = corners('finder');
  /** The same corners, faint, around what the mouse rests on. */
  private readonly faint = corners('finder faint');
  private readonly lights: HTMLElement[] = [];
  private readonly layer = make(
    'div',
    { class: 'marks-layer', attributes: { 'aria-hidden': 'true' } },
    this.faint,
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
        this.hint(null);
      }
    }
    const isShown = thing !== null && box !== null;
    if (box) this.box = box;
    if (this.shown.goal !== Number(isShown)) this.shown.aim(Number(isShown));
  }

  /** Shows what a click would choose, or what the tool in the hand would work on, or nothing. */
  hint(box: Box | null, isForTool = false): void {
    const { faint } = this;
    faint.classList.toggle('on', box !== null);
    faint.classList.toggle('for-tool', isForTool);
    if (box) put(faint, box, CLOSE);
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
      // Far away, the lights are smaller, so that they never hide what they belong to.
      const place = target
        ? `translate(${target.x.toFixed(1)}px, ${(target.y - OVER).toFixed(1)}px) scale(${clamp(target.height / 40, 0.6, 1).toFixed(2)})`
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
    const opacity = Math.max(0, Math.min(1, shown.value)).toFixed(2);
    const written = [box.left, box.top, box.right, box.bottom, away, opacity].join();
    if (written === this.written) return;
    this.written = written;
    put(finder, box, away);
    finder.style.opacity = opacity;
  }
}

function corners(className: string): HTMLElement {
  return make(
    'div',
    { class: className },
    ...['a', 'b', 'c', 'd'].map((name) => make('i', { class: name })),
  );
}

/** Lays corners around a box, at a distance from it. */
function put({ style }: HTMLElement, { left, top, right, bottom }: Box, away: number): void {
  style.transform = `translate(${(left - away).toFixed(1)}px, ${(top - away).toFixed(1)}px)`;
  style.width = `${(right - left + 2 * away).toFixed(1)}px`;
  style.height = `${(bottom - top + 2 * away).toFixed(1)}px`;
}
