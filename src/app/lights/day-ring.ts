/**
 * The hours of a day as a ring of lights, noon on top. Those of the night are dim, and the one of
 * the shown hour burns. Where the star never moves, the ring holds the days of the sky instead.
 */

import { clamp } from '../../core/math.ts';
import { make } from '../dom.ts';

const LIGHTS = 24;

export interface RingContent {
  /** The shown hour, as a share of the ring. */
  readonly share: number;
  readonly words: string;
  readonly label: string;
  /** Whether the star is up at an hour. */
  readonly isDay: (share: number) => boolean;
  /** An hour with a name of its own, such as that of an eclipse. */
  readonly special: number | null;
}

export class DayRing {
  readonly node: HTMLElement;
  private readonly lights = Array.from({ length: LIGHTS }, (_, i) => {
    const light = make('i');
    light.style.setProperty('--turn', `${(i / LIGHTS) * 360 + 180}deg`);
    return light;
  });
  private readonly hand = make('b');
  private readonly words = make('span');
  private share = 0;

  constructor(choose: (share: number) => void) {
    const at = (event: PointerEvent): number => {
      const box = this.node.getBoundingClientRect();
      const x = event.clientX - box.left - box.width / 2;
      const y = event.clientY - box.top - box.height / 2;
      return (Math.atan2(x, -y) / (Math.PI * 2) + 1.5) % 1;
    };
    this.node = make(
      'div',
      {
        class: 'ring',
        attributes: { role: 'slider', tabindex: '0', 'aria-valuemin': '0', 'aria-valuemax': '100' },
        on: {
          pointerdown: (event) => {
            this.node.setPointerCapture(event.pointerId);
            choose(at(event));
          },
          pointermove: (event) => {
            if (this.node.hasPointerCapture(event.pointerId)) choose(at(event));
          },
          keydown: (event) => {
            const back = event.key === 'ArrowLeft' || event.key === 'ArrowDown';
            const on = event.key === 'ArrowRight' || event.key === 'ArrowUp';
            if (!back && !on) return;
            event.preventDefault();
            choose((this.share + (on ? 1 : LIGHTS * 2 - 1) / (LIGHTS * 2)) % 1);
          },
        },
      },
      ...this.lights,
      this.hand,
      this.words,
    );
  }

  /** Finds out anew which hours are light. It has to be asked only when the planet changes. */
  showDay({ isDay, special }: RingContent): void {
    this.lights.forEach((light, i) => {
      const share = i / LIGHTS;
      light.className = isDay(share) ? 'day' : '';
      const away = special === null ? 1 : Math.abs(((share - special + 1.5) % 1) - 0.5);
      if (away <= 0.5 / LIGHTS) light.className = 'special';
    });
  }

  show({ share, words, label }: RingContent): void {
    this.share = clamp(share, 0, 1);
    this.hand.style.setProperty('--turn', `${this.share * 360 + 180}deg`);
    this.words.textContent = words;
    this.node.setAttribute('aria-label', label);
    this.node.setAttribute('aria-valuenow', String(Math.round(this.share * 100)));
    this.node.setAttribute('aria-valuetext', words);
  }
}
