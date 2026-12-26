/**
 * Light marks on the ground of the world: around the feet of the chosen thing, of the thing under
 * the pointer, and of everything that the tool in the hand can be used on. They lie on the ground
 * as it is seen, so they belong to the picture and not to the page.
 */

import { make, svg } from '../dom.ts';
import type { Thing } from '../play/things.ts';
import type { Point, Standing } from './standing.ts';

/** A thing that the tool can be used on, and what a screen reader says for it. */
export interface Aim {
  readonly thing: Thing;
  readonly name: string;
  readonly standing: Standing;
}

const path = (line: readonly Point[]): string =>
  line.length === 0
    ? ''
    : `M${line.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;

/** A small circle for a place that has no feet to stand on. */
const circle = ({ box }: Standing, radius: number): string => {
  const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  return `M${(x - radius).toFixed(1)} ${y.toFixed(1)}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0Z`;
};

/** Depth in pixels below which a line on the ground is only a stroke. A dot stands there instead. */
const FLAT = 8;

/** One line on the ground that comes and goes with the class `on`. */
class Mark {
  readonly node: SVGPathElement;
  private shown = '';

  constructor(className: string) {
    this.node = svg('path', { class: className });
  }

  show(standing: Standing | null): void {
    const isSeen = standing?.isSeen === true;
    this.node.classList.toggle('on', isSeen);
    if (!isSeen) return;
    const line = standing.line.length > 0 ? path(standing.line) : circle(standing, 5);
    if (line === this.shown) return;
    this.shown = line;
    this.node.setAttribute('d', line);
  }
}

export class Marks {
  private readonly picture = svg('svg', { class: 'ground-marks', 'aria-hidden': 'true' });
  private readonly chosen = new Mark('chosen');
  private readonly under = new Mark('under');
  private readonly aims = svg('path', { class: 'aims' });
  private readonly dots = svg('path', { class: 'aims dots' });
  private readonly keys = make('div', { class: 'aim-keys' });
  private aimed = '';
  private named = '';
  private readonly use: (thing: Thing) => void;

  constructor(use: (thing: Thing) => void) {
    this.use = use;
    this.picture.append(this.aims, this.dots, this.under.node, this.chosen.node);
    document.body.append(this.picture, this.keys);
  }

  show(chosen: Standing | null, under: Standing | null): void {
    this.chosen.show(chosen);
    this.under.show(under);
  }

  /** Marks what the tool can be used on. The keys on them are there for the keyboard. */
  aim(aims: readonly Aim[]): void {
    const isFlat = ({ standing: { line } }: Aim): boolean => {
      const down = line.map(({ y }) => y);
      return Math.max(...down) - Math.min(...down) < FLAT;
    };
    const line = aims
      .filter((aim) => !isFlat(aim))
      .map(({ standing }) => path(standing.line))
      .join('');
    const dots = aims
      .filter(isFlat)
      .map(({ standing: { box } }) => {
        const x = (box.left + box.right) / 2;
        return `M${x.toFixed(1)} ${(box.top - 5).toFixed(1)}h0`;
      })
      .join('');
    if (line + dots !== this.aimed) {
      this.aimed = line + dots;
      for (const [node, now] of [
        [this.aims, line],
        [this.dots, dots],
      ] as const) {
        node.classList.toggle('on', now !== '');
        if (now) node.setAttribute('d', now);
      }
    }
    const names = aims.map(({ name }) => name).join();
    if (names !== this.named) {
      this.named = names;
      this.keys.replaceChildren(
        ...aims.map(({ name, thing }) =>
          make('button', {
            attributes: { type: 'button', 'aria-label': name },
            on: { click: () => this.use(thing) },
          }),
        ),
      );
    }
    aims.forEach(({ standing: { box } }, i) => {
      const { style } = this.keys.children[i] as HTMLElement;
      const at = `translate(${Math.round((box.left + box.right) / 2)}px, ${Math.round((box.top + box.bottom) / 2)}px)`;
      if (style.transform !== at) style.transform = at;
    });
  }
}
