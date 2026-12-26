/**
 * What the page draws into the world: corners around the chosen thing, fainter ones around what a
 * click would choose, and a small light over everything that the tool in the hand can be used on.
 */

import { clamp } from '../../core/math.ts';
import { make } from '../dom.ts';
import type { Target } from '../play/play.ts';
import { isSame, type Thing } from '../play/things.ts';
import { Finder } from './finder.ts';
import type { Box } from './outline.ts';

/** Height of a light over its thing, in pixels. */
const OVER = 7;

export class Marks {
  private readonly finder = new Finder('chosen', 5, 16);
  /** Looser and fainter. The click closes it. */
  private readonly faint = new Finder('faint', 8, 13);
  private readonly lights: HTMLElement[] = [];
  private readonly layer = make(
    'div',
    { class: 'marks-layer', attributes: { 'aria-hidden': 'true' } },
    this.faint.node,
    this.finder.node,
  );
  private around: Thing | null = null;
  private hinted: Thing | null = null;

  constructor() {
    document.body.append(this.layer);
  }

  /** Goes around the chosen thing, stays with it, or lets go of it. */
  find(thing: Thing | null, box: Box | null): void {
    const { finder, faint } = this;
    if (thing && box && !isSame(thing, this.around)) {
      const wasHinted = isSame(thing, this.hinted) ? faint.place : null;
      finder.goTo(box, finder.place ?? wasHinted ?? null);
      this.around = thing;
      return;
    }
    if (thing && isSame(thing, this.around)) finder.stay(box);
    else {
      finder.leave();
      this.around = null;
    }
  }

  /** What has been done to the chosen thing has just happened. */
  answer(): void {
    this.finder.grip();
  }

  /** Shows what a click would choose, or what the tool in the hand would work on, or nothing. */
  hint(thing: Thing | null, box: Box | null, isForTool = false): void {
    const { faint } = this;
    if (!thing || !box) faint.leave();
    else if (isSame(thing, this.hinted)) faint.stay(box);
    else faint.goTo(box);
    this.hinted = box ? thing : null;
    faint.node.classList.toggle('for-tool', isForTool);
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
    this.finder.advance(seconds);
    this.faint.advance(seconds);
  }
}
