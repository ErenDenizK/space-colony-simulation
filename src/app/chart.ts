/**
 * Thin orbits, names, and a few sentences over the picture, once the eye is on its way out.
 *
 * They are ordinary elements of the page, so they stay sharp on every screen and cost the
 * graphics card nothing. The picture says where everything is.
 */

import { clamp, smoothstep } from '../core/math.ts';
import type { OnCanvas, SystemChart } from '../view/view.ts';
import { make, svg } from './dom.ts';
import type { Remark } from './far.ts';

/** The part of the canvas that nothing covers, in pixels. */
export interface Room {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

type Mark = SystemChart['marks'][number];

/** Room between a point and its name, and between the edge of a disc and its name. */
const GAP = 12;
const BESIDE = 10;
const LINE = 22;
const LETTER = 7.4;
/** While a body is larger than this share of the picture's height, nothing needs a name. */
const LARGE = 0.13;
/** Least distance between two points of which both get a name. */
const APART = 26;
const SIDES = ['right', 'left', 'below', 'above'] as const;

const RANK: Record<Mark['kind'], number> = {
  colony: 0,
  home: 1,
  ship: 2,
  giant: 3,
  neighbor: 4,
  star: 5,
};

function overlap(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function boxOf(side: (typeof SIDES)[number], { x, y, radius }: Mark, wide: number): Box {
  const gap = Math.max(GAP, radius * 1.08 + BESIDE);
  const left = side === 'right' ? x + gap : side === 'left' ? x - gap - wide : x - wide / 2;
  const top = side === 'below' ? y + gap : side === 'above' ? y - gap - LINE : y - LINE / 2;
  return { left, top, right: left + wide, bottom: top + LINE };
}

/** A name that has found a place. */
export interface Placed {
  id: string;
  name: string;
  kind: Mark['kind'];
  side: (typeof SIDES)[number];
  left: number;
  top: number;
}

/**
 * Finds a place for each name beside its point, the most important first. A name without room is
 * left out. `before` holds the sides from the last picture, so that names do not hop around.
 */
export function placeNames(
  marks: readonly (Mark & { x: number; y: number })[],
  room: Room,
  most: number,
  before: ReadonlyMap<string, Placed> = new Map(),
): Placed[] {
  const placed: Placed[] = [];
  const taken: Box[] = [];
  const points: OnCanvas[] = [];
  // The star is there first. No name crosses it, and what stands before or behind it gets none.
  const star = marks.find(({ kind }) => kind === 'star');
  if (star) {
    const own = Math.max(14, star.radius * 1.3);
    const { x, y } = star;
    taken.push({ left: x - own, right: x + own, top: y - own, bottom: y + own });
  }
  const hidden = ({ x, y }: OnCanvas): boolean =>
    star !== undefined && Math.hypot(star.x - x, star.y - y) < star.radius;
  for (const mark of [...marks].sort((a, b) => RANK[a.kind] - RANK[b.kind])) {
    if (placed.length >= most) break;
    const { x, y, radius } = mark;
    if (x < room.left || x > room.right || y < room.top || y > room.bottom) continue;
    if (mark === star || (mark.kind !== 'colony' && hidden(mark))) continue;
    if (points.some((point) => Math.hypot(point.x - x, point.y - y) < APART)) continue;
    const wide = mark.name.length * LETTER;
    const last = before.get(mark.id)?.side;
    const side = [...(last ? [last] : []), ...SIDES].find((one) => {
      const box = boxOf(one, mark, wide);
      const inside =
        box.left >= room.left &&
        box.right <= room.right &&
        box.top >= room.top &&
        box.bottom <= room.bottom;
      return inside && !taken.some((other) => overlap(other, box));
    });
    if (!side) continue;
    const box = boxOf(side, mark, wide);
    const own = Math.max(8, radius);
    taken.push(box, { left: x - own, right: x + own, top: y - own, bottom: y + own });
    points.push(mark);
    placed.push({
      id: mark.id,
      name: mark.name,
      kind: mark.kind,
      side,
      left: box.left,
      top: box.top,
    });
  }
  return placed;
}

/** Leaves the names of a moon and its giant to one of them, once both are nearly one point. */
function joined(marks: readonly (Mark & OnCanvas)[]): (Mark & OnCanvas)[] {
  const colony = marks.find(({ kind }) => kind === 'colony');
  const giant = marks.find(({ kind }) => kind === 'giant');
  if (!colony || !giant || Math.hypot(colony.x - giant.x, colony.y - giant.y) >= APART)
    return [...marks];
  return marks
    .filter((mark) => mark !== giant)
    .map((mark) => (mark === colony ? { ...mark, name: 'The colony, beside its giant' } : mark));
}

export class Chart {
  readonly node: HTMLElement;
  private readonly picture = svg('svg', { 'aria-hidden': 'true' });
  private readonly orbits = svg('path', { class: 'orbit' });
  private readonly moonOrbit = svg('path', { class: 'orbit' });
  private readonly flown = svg('path', { class: 'flown' });
  private readonly names = make('div');
  private readonly words = make('div', { class: 'far-words', attributes: { role: 'status' } });
  private readonly shown = new Map<string, HTMLElement>();
  private placed = new Map<string, Placed>();
  private said = '';

  constructor() {
    this.picture.append(this.orbits, this.moonOrbit, this.flown);
    this.node = make(
      'div',
      { class: 'far' },
      this.picture as unknown as HTMLElement,
      this.names,
      this.words,
    );
    this.node.hidden = true;
  }

  /** While years pass, the remarks change every second. A screen reader reads them once time stands. */
  hush(isHushed: boolean): void {
    const live = isHushed ? 'off' : 'polite';
    if (this.words.ariaLive !== live) this.words.ariaLive = live;
  }

  /** Shows a picture of the system, or nothing in orbit and below. Sizes are in pixels. */
  show(
    chart: SystemChart | null,
    remarks: readonly Remark[],
    width: number,
    height: number,
    room: Room,
  ): void {
    // A page at rest stays untouched, although the picture goes on.
    if (this.node.hidden !== (chart === null)) this.node.hidden = chart === null;
    if (!chart) return;
    const { way } = chart;
    const path = (lines: readonly OnCanvas[][]): string =>
      lines
        .map(
          (line) =>
            `M${line.map(({ x, y }) => `${(x * width).toFixed(1)} ${(y * height).toFixed(1)}`).join('L')}`,
        )
        .join('');
    this.orbits.setAttribute('d', path(chart.orbits));
    this.orbits.style.opacity = String(smoothstep(0.66, 0.92, way));
    this.moonOrbit.setAttribute('d', path(chart.moonOrbit));
    const across = chart.moonOrbit.flat().map(({ x }) => x * width);
    const wide = across.length > 0 ? Math.max(...across) - Math.min(...across) : 0;
    this.moonOrbit.style.opacity = String(
      smoothstep(24, 90, wide) *
        (1 - smoothstep(0.9, 1.8, wide / width)) *
        smoothstep(0.2, 0.4, way),
    );
    this.flown.setAttribute('d', path(chart.flown));
    this.flown.style.opacity = String(smoothstep(0.74, 0.94, way));
    this.name(chart, width, height, room);
    this.say(remarks, way);
    this.words.style.left = `${room.left}px`;
    this.words.style.bottom = `${height - room.bottom}px`;
    this.words.style.maxWidth = `${room.right - room.left}px`;
  }

  private name({ marks: all, way }: SystemChart, width: number, height: number, room: Room): void {
    // At the end of the way, the world itself is large, and its name stands beside it.
    const marks = way < 0.9 && all.some(({ radius }) => radius > LARGE) ? [] : all;
    // Without a giant, the neighbors are in the picture as soon as the star is.
    const row = marks.some(({ kind }) => kind === 'giant') ? 0.76 : 0.3;
    const there = joined(
      marks
        .filter(({ kind }) => way > (kind === 'colony' ? 0.3 : kind === 'giant' ? 0.36 : row))
        .map((mark) => ({
          ...mark,
          x: mark.x * width,
          y: mark.y * height,
          radius: mark.radius * height,
        })),
    );
    const free = { ...room, bottom: room.bottom - this.words.offsetHeight };
    const placed = placeNames(there, free, width < 600 ? 4 : 8, this.placed);
    this.placed = new Map(placed.map((one) => [one.id, one]));
    for (const one of placed) {
      let node = this.shown.get(one.id);
      if (!node) {
        node = make('span', { class: `far-name ${one.kind}` });
        this.shown.set(one.id, node);
        this.names.append(node);
      }
      if (node.textContent !== one.name) node.textContent = one.name;
      node.style.transform = `translate(${one.left.toFixed(1)}px, ${one.top.toFixed(1)}px)`;
    }
    for (const [id, node] of this.shown) node.classList.toggle('open', this.placed.has(id));
  }

  /** Sentences come and go with the way itself, so whoever goes back reads them again. */
  private say(remarks: readonly Remark[], way: number): void {
    const text = JSON.stringify(remarks.map(({ lines }) => lines));
    if (text !== this.said) {
      this.said = text;
      this.words.replaceChildren(
        ...remarks.map(({ lines, small }) =>
          make(
            'div',
            small ? { class: 'fine' } : {},
            ...lines.map((line) => make('p', { text: line })),
          ),
        ),
      );
    }
    remarks.forEach(({ from, to }, i) => {
      const node = this.words.children[i] as HTMLElement;
      const open = smoothstep(from, from + 0.05, way) * (1 - smoothstep(to - 0.05, to, way));
      node.style.opacity = String(clamp(open, 0, 1));
      node.classList.toggle('gone', open <= 0);
    });
  }
}
