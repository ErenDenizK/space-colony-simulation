/**
 * What a pane of glass holds. The words stand still where they will be read, and the glass
 * uncovers them as it grows. Each of them comes up once the glass reaches past its end, and is gone
 * before an edge of the glass gets to it. A whole sentence would wait too long for that, so it
 * dissolves toward the edge. The glass is never empty for long, and no edge ever cuts a letter.
 */

import { clamp, smoothstep } from '../../core/math.ts';
import { Spring, type Feel } from './spring.ts';

/** The edges of something in the window, in pixels. */
export interface Edges {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The corner or side of a pane that stays in its place while its size changes. */
export interface Hold {
  /** 0 is its left edge, 0.5 its middle, 1 its right edge. */
  readonly x: number;
  /** 0 is its upper edge, 1 its lower one. */
  readonly y: number;
}

/** How new words come up while the old ones fade. For a moment, both are faint. */
const ARRIVING: Feel = { seconds: 0.24, damping: 1 };
const LEAVING: Feel = { seconds: 0.16, damping: 1 };
/** Room that a word needs around it before it is seen whole, in pixels. */
const ROOM = 8;
/** The last part of that room, over which it comes up. */
const LAST_PART = 6;
/** Seconds that a word takes at least, however fast the glass goes over it. */
const LEAST = 0.09;
/** From this width on, words are a sentence and not one word, in pixels. */
const SENTENCE = 76;
/** Height up to which it stands on one line, which is never seen by half. */
const LINE = 30;
/** Way over which a sentence dissolves toward an edge that goes over it, in pixels. */
const SOFT = 28;

/** One word, number, sign, or key, with its edges inside of all the words. */
interface Item extends Edges {
  readonly node: HTMLElement | SVGElement;
  /** Room that it has around it once the glass is there. */
  readonly room: number;
  /** What its style asks for. */
  readonly opacity: number;
  /** Whether it comes and goes by itself as well, so that its opacity belongs to somebody else. */
  readonly isTaken: boolean;
  seen: number;
  /** What stands in its style now: how much of it is seen, and toward where it dissolves. */
  written: string;
  dissolves: string;
}

export class Words {
  readonly node: HTMLElement;
  size = { width: 0, height: 0 };
  /** Where the side stands in the window that they are held by. */
  private readonly x = new Spring(0);
  private readonly y = new Spring(0);
  private hold: Hold = { x: 0.5, y: 0.5 };
  private readonly arrived: Spring;
  private items: Item[] = [];
  /** Their size when the items were found. */
  private whole = { width: 0, height: 0 };
  private written = '';
  /** Whether nobody has seen them yet. Then they need no way to where they stand. */
  private isFresh = true;

  /** Finds words that are written anew while the glass still goes over them. */
  private readonly watch: MutationObserver;

  /**
   * `isAlone` if they replace nothing. Then only the glass has to uncover them. `changed` runs when
   * some of them have been written anew meanwhile, and have to be drawn before anybody sees them.
   */
  constructor(node: HTMLElement, isAlone: boolean, changed: () => void) {
    this.node = node;
    this.watch = new MutationObserver((changes) => {
      if (!changes.some(({ addedNodes }) => [...addedNodes].some((one) => one instanceof Element)))
        return;
      this.find(1);
      changed();
    });
    this.arrived = new Spring(isAlone ? 1 : 0);
    this.come();
  }

  come(): void {
    this.arrived.aim(1, ARRIVING);
  }

  leave(): void {
    this.arrived.aim(0, LEAVING);
  }

  get isGone(): boolean {
    return this.arrived.goal === 0 && this.arrived.rests;
  }

  /** Takes their size. Returns whether it has changed. */
  measure(): boolean {
    const { offsetWidth: width, offsetHeight: height } = this.node;
    if (width === this.size.width && height === this.size.height) return false;
    this.size = { width, height };
    return true;
  }

  /**
   * The browser keeps them at one side of the glass, so words that grow never jump before their new
   * size is known.
   */
  holdBy(hold: Hold): void {
    const { size, node } = this;
    this.x.shift((hold.x - this.hold.x) * size.width);
    this.y.shift((hold.y - this.hold.y) * size.height);
    this.hold = hold;
    const { style } = node;
    const { x, y } = hold;
    const share = (value: number): string => `${value * 100}%`;
    style.left = x === 1 ? 'auto' : share(x);
    style.right = x === 1 ? '0' : 'auto';
    style.top = y === 1 ? 'auto' : share(y);
    style.bottom = y === 1 ? '0' : 'auto';
    style.translate = `${x === 1 ? 0 : share(-x)} ${y === 1 ? 0 : share(-y)}`;
  }

  /** Finds out where each word is. `seen` is how much of those is seen that were not known yet. */
  find(seen: number): void {
    this.watch.observe(this.node, { childList: true, subtree: true });
    const known = new Map(this.items.map((item) => [item.node, item]));
    const own = this.node.getBoundingClientRect();
    this.whole = { width: own.width, height: own.height };
    this.items = [...itemsIn(this.node)].map(([node, edges]) => {
      const old = known.get(node);
      known.delete(node);
      const { left, top, right, bottom } = edges;
      const inside = Math.min(
        left - own.left,
        top - own.top,
        own.right - right,
        own.bottom - bottom,
      );
      return {
        node,
        left: left - own.left,
        top: top - own.top,
        right: right - own.left,
        bottom: bottom - own.top,
        // Words that the glass draws back from lie outside of it and need as much as any other.
        room: inside < -1 ? ROOM : clamp(inside, 0, ROOM),
        opacity: old?.opacity ?? Number(getComputedStyle(node).opacity),
        isTaken: old?.isTaken ?? node.style.opacity !== '',
        seen: old?.seen ?? seen,
        written: old?.written ?? '',
        dissolves: old?.dissolves ?? '',
      };
    });
    for (const item of known.values()) release(item);
  }

  /** All of them stand there, and none has to be looked after. */
  settle(): void {
    this.watch.disconnect();
    this.items.forEach(release);
    this.items = [];
  }

  /** Sends them somewhere, by the side that they are held by. */
  aim(left: number, top: number, wide?: Feel, high?: Feel): void {
    this.x.aim(left, wide);
    this.y.aim(top, high);
    if (this.isFresh) this.follow(left, top);
  }

  /** Is there at once. */
  follow(left: number, top: number): void {
    this.x.jump(left);
    this.y.jump(top);
  }

  /** Nobody sees them any more. */
  hide(): void {
    this.settle();
    this.isFresh = true;
  }

  /** Lets time pass. Returns whether they still move. */
  advance(seconds: number): boolean {
    return [
      this.x.advance(seconds, 0.2),
      this.y.advance(seconds, 0.2),
      this.arrived.advance(seconds, 0.01),
    ].includes(true);
  }

  /**
   * Draws them under a glass with these edges, `seconds` after the last time. Returns whether all
   * of them are seen.
   */
  draw(glass: Edges, seconds: number): boolean {
    const { hold, size, whole, node, arrived } = this;
    this.isFresh = false;
    const left = snap(this.x.value - hold.x * size.width);
    const top = snap(this.y.value - hold.y * size.height);
    // The browser has put them there already, seen from the glass.
    const byItself = {
      left: glass.left + hold.x * (glass.right - glass.left - size.width),
      top: glass.top + hold.y * (glass.bottom - glass.top - size.height),
    };
    const [x, y] = [round(left - byItself.left), round(top - byItself.top)];
    let own = smoothstep(0.1, 1, arrived.value);
    let isWhole = true;
    const from = {
      x: snap(this.x.value - hold.x * whole.width),
      y: snap(this.y.value - hold.y * whole.height),
    };
    for (const item of this.items) {
      const inside = {
        left: from.x + item.left - glass.left,
        top: from.y + item.top - glass.top,
        right: glass.right - from.x - item.right,
        bottom: glass.bottom - from.y - item.bottom,
      };
      const across = Math.min(inside.left, inside.right);
      const down = Math.min(inside.top, inside.bottom);
      const least = Math.min(across, down);
      // A pixel is lost where edges are rounded.
      const enough = item.room - 1.5;
      let missing = least;
      if (item.node !== node && item.right - item.left > SENTENCE) {
        const isLine = item.bottom - item.top <= LINE;
        dissolve(item, least < enough ? toward(inside, item.room, isLine) : '');
        missing = isLine ? down : enough;
      }
      const covered = smoothstep(enough - LAST_PART, enough, missing);
      item.seen = Math.min(covered, item.seen + seconds / LEAST);
      if (item.seen < 1 || least < enough) isWhole = false;
      if (item.node === node) own *= item.seen;
      else reveal(item);
    }
    const written = `${x} ${y} ${own.toFixed(3)}`;
    if (written !== this.written) {
      this.written = written;
      node.style.opacity = own.toFixed(3);
      node.style.transform = x === 0 && y === 0 ? '' : `translate(${x}px, ${y}px)`;
    }
    return isWhole;
  }
}

/** Shows as much of a word as is seen of it. */
function reveal(item: Item): void {
  const { node, seen, opacity, isTaken } = item;
  const written = seen === 1 ? '' : (isTaken ? seen : seen * opacity).toFixed(3);
  if (written === item.written) return;
  item.written = written;
  if (isTaken) node.style.filter = written && `opacity(${written})`;
  else node.style.opacity = written;
}

function dissolve(item: Item, mask: string): void {
  if (mask === item.dissolves) return;
  item.dissolves = mask;
  item.node.style.mask = mask;
}

/** Gives a word back to its own style. */
function release(item: Item): void {
  item.seen = 1;
  reveal(item);
  dissolve(item, '');
}

/** A mask that ends at the edges of the glass that have not passed a sentence yet. */
function toward({ left, top, right, bottom }: Edges, room: number, isLine: boolean): string {
  const along = (way: string, start: number, end: number): string => {
    // Close to its place, the edge of the glass is as near as the room around the words.
    const over = (inside: number): number => Math.min(SOFT, 2 * room - inside);
    const [from, to] = [-start, end].map(Math.round) as [number, number];
    const [first, last] = [from + Math.max(1, over(start)), Math.max(1, over(end)) - to];
    return `linear-gradient(${way}, #0000 ${from}px, #000 ${first}px calc(100% - ${last}px), #0000 calc(100% + ${to}px))`;
  };
  const across = along('to right', left, right);
  return isLine ? across : `${across} intersect, ${along('to bottom', top, bottom)}`;
}

/**
 * Whole pixels, on which words are sharp. Half of one would do on a fine screen, but there the
 * browser rounds the glass and its words apart, and the words tremble.
 */
export const snap = Math.round;

const round = (value: number): number => Math.round(value * 100) / 100;

/** Drawings, fields, and small ornaments count as a whole, like a word. */
const isDrawn = (node: Element): boolean =>
  node instanceof SVGElement ||
  node.childElementCount === 0 ||
  (node.matches('[aria-hidden=true]') && node.clientWidth < SENTENCE);

const hasText = (node: Element): boolean =>
  [...node.childNodes].some((one) => one instanceof Text && one.data.trim() !== '');

/** Every word, number, sign, and key inside of something, with its edges in the window. */
function* itemsIn(
  node: HTMLElement | SVGElement,
  clip: Edges | null = null,
): Generator<[HTMLElement | SVGElement, Edges]> {
  const box = node.getBoundingClientRect();
  // What is folded away takes no room.
  if (box.width === 0 || box.height === 0) return;
  const edges = clip ? within(box, clip) : box;
  if (edges.right <= edges.left || edges.bottom <= edges.top) return;
  if (isDrawn(node) || hasText(node) || isSmallKey(node)) {
    yield [node, edges];
    return;
  }
  const inner = node.classList.contains('scroll') ? edges : clip;
  for (const child of node.children) yield* itemsIn(child as HTMLElement | SVGElement, inner);
}

/** A key with its ground is one thing. A line that is a key from end to end is made of words. */
const isSmallKey = (node: Element): boolean =>
  node.matches('button:not(.line)') && node.clientWidth < 0.8 * node.parentElement!.clientWidth;

const within = (box: Edges, clip: Edges): Edges => ({
  left: Math.max(box.left, clip.left),
  top: Math.max(box.top, clip.top),
  right: Math.min(box.right, clip.right),
  bottom: Math.min(box.bottom, clip.bottom),
});
