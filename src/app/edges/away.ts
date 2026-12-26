/**
 * What is left of a card while its thing is not in the picture: its name and an arrow at the edge
 * of the window that points to it. A click brings the eye back.
 */

import { icon } from '../frost/icons.ts';
import type { Place } from '../frost/pane.ts';
import { key } from './parts.ts';
import { BAR, EDGE, GAP, INSET } from './room.ts';

export class Away {
  readonly node: HTMLButtonElement;
  private readonly arrow = icon('onward', 14);
  private turned = '';

  constructor(title: string, goThere: () => void) {
    this.node = key({
      class: 'away',
      sign: this.arrow,
      words: title,
      name: 'Go there',
      act: goThere,
    });
  }

  /** Points along a direction on the screen. Returns where at the edge of the window it stands. */
  point({ x, y }: { x: number; y: number }): Place {
    const { node, arrow } = this;
    const turned = `${Math.round((Math.atan2(y, x) * 180) / Math.PI)}deg`;
    if (turned !== this.turned) {
      this.turned = turned;
      arrow.style.rotate = turned;
      node.classList.toggle('to-the-right', x > 0);
    }
    // The distance of the eye stands at the right edge, so the arrow stays beside it.
    const [left, right] = [EDGE, innerWidth - EDGE - BAR - GAP];
    const [top, bottom] = [INSET, innerHeight - INSET];
    const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
    const across = (right - left - node.offsetWidth) / 2;
    const down = (bottom - top - node.offsetHeight) / 2;
    const share = Math.min(
      across / Math.max(1e-3, Math.abs(x)),
      down / Math.max(1e-3, Math.abs(y)),
    );
    return {
      left: Math.round(middle.x + x * share),
      top: Math.round(middle.y + y * share),
      x: 0.5,
      y: 0.5,
    };
  }
}
