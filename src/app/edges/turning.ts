/**
 * Lets the words of a card change part by part. What is the same before and after stays as it is,
 * and only moves on if something above it needs more room. What is new comes up while the old goes,
 * so the card is never empty. The name that somebody has touched travels to the place of the title,
 * and on the way back it travels home.
 *
 * Nothing is ever seen half: a part shows itself only as far as the glass reaches around it. So the
 * words come once there is room for them, and they are gone before the glass gets smaller.
 */

import { clamp } from '../../core/math.ts';
import { Spring } from '../frost/spring.ts';

const COMING = { seconds: 0.24, damping: 1 };
const GOING = { seconds: 0.14, damping: 1 };
const TRAVELING = { seconds: 0.36, damping: 0.94 };
/** From this many pixels over the edge of the glass to `CLEAR` inside of it, a part comes up. */
const OVER = 4;
const CLEAR = 3;
/** Height over which a long list fades towards what is in its way, in pixels. */
const SOFT = 12;
/** So near to its place, the title makes room for what it has crossed, in pixels. */
const ARRIVED = 12;

interface Spot {
  readonly left: number;
  readonly top: number;
}

interface Area extends Spot {
  readonly width: number;
  readonly height: number;
}

const areaOf = ({ offsetLeft, offsetTop, offsetWidth, offsetHeight }: HTMLElement): Area => ({
  left: offsetLeft,
  top: offsetTop,
  width: offsetWidth,
  height: offsetHeight,
});

/** One part of a card, and how far it still is from where and from what it is to be. */
class Part {
  readonly node: HTMLElement;
  /** Where it belongs. Kept, so that no picture has to ask the browser. */
  area: Area = { left: 0, top: 0, width: 0, height: 0 };
  readonly shown: Spring;
  readonly x = new Spring(0, TRAVELING);
  readonly y = new Spring(0, TRAVELING);
  /** Whether it belongs to what the card is now. */
  isWanted = false;
  /** Whether the title has not passed it yet. */
  waits = false;
  private written = '';

  constructor(node: HTMLElement, shown: number) {
    this.node = node;
    this.shown = new Spring(shown, COMING);
  }

  /** Starts where something else was, and goes to its own place. */
  startAt({ left, top }: Spot): void {
    this.x.jump(left - this.area.left);
    this.y.jump(top - this.area.top);
    this.x.aim(0);
    this.y.aim(0);
  }

  /** Where it is drawn now. */
  get top(): number {
    return this.area.top + this.y.value;
  }

  /** `floor` is where a long list ends, because the glass ends there, or because keys pass by. */
  advance(seconds: number, width: number, height: number, floor?: number): void {
    const { area, node, shown, x, y } = this;
    shown.advance(seconds, 0.01);
    x.advance(seconds, 0.05);
    y.advance(seconds, 0.05);
    const right = area.left + x.value + area.width;
    const down = floor === undefined ? height - this.top - area.height : Infinity;
    const spare = Math.min(width - right, down);
    const opacity = clamp(shown.value, 0, 1) * clamp((spare + OVER) / (OVER + CLEAR), 0, 1);
    const way =
      x.rests && y.rests && x.value === 0 && y.value === 0
        ? ''
        : `${x.value.toFixed(1)}px ${y.value.toFixed(1)}px`;
    const end = floor === undefined ? Infinity : floor - this.top;
    const mask =
      end >= area.height
        ? ''
        : `linear-gradient(#000 ${(end - SOFT).toFixed(1)}px, transparent ${end.toFixed(1)}px)`;
    const written = `${opacity.toFixed(2)} ${way} ${mask}`;
    if (written === this.written) return;
    this.written = written;
    node.style.opacity = opacity.toFixed(2);
    node.style.translate = way;
    node.style.maskImage = mask;
  }
}

/** Where a name travels when somebody goes from one thing to the next. */
export interface Way {
  /** The name that was touched. It becomes the title. */
  readonly from?: HTMLElement | undefined;
  /** Finds the name that the title becomes again. */
  readonly to?: (() => HTMLElement | null) | undefined;
}

/** Parts that do something of their own. */
export interface Roles {
  /** The name of the thing, which travels. */
  readonly title: HTMLElement;
  /** A long list, which comes up line by line. */
  readonly list: HTMLElement;
  /** What stands under the list, and moves with its end. */
  readonly foot: HTMLElement;
}

export class Turning {
  private readonly parts: readonly Part[];
  private readonly title: Part;
  private readonly list: Part;
  private readonly foot: Part;
  /** Copies of what is not there any more, as long as they fade. */
  private ghosts: Part[] = [];
  private readonly calm: boolean;
  /** Size of the glass in the last picture. */
  private glass = { width: 0, height: 0 };

  /** The roles belong to some of the parts. With `calm`, everything only fades. */
  constructor(parts: readonly HTMLElement[], roles: Roles, calm: boolean) {
    this.parts = parts.map((node) => new Part(node, 0));
    const partOf = (role: HTMLElement): Part => this.parts.find(({ node }) => node === role)!;
    this.title = partOf(roles.title);
    this.list = partOf(roles.list);
    this.foot = partOf(roles.foot);
    this.calm = calm;
  }

  /** Lets some of the parts come, and the others go. */
  show(isShown: (node: HTMLElement) => boolean): void {
    for (const part of this.parts) {
      const { node, shown } = part;
      const isWanted = isShown(node);
      if (isWanted === part.isWanted) continue;
      part.isWanted = isWanted;
      part.waits = false;
      shown.aim(isWanted ? 1 : 0, isWanted ? COMING : GOING);
    }
  }

  /**
   * Finds out where everything belongs. Has to run when the words or the width have changed. What
   * is folded away keeps its last place, so that it fades where it stood.
   */
  measure(): void {
    const { offsetParent: card } = this.title.node;
    for (const part of this.parts)
      if (part.node.offsetParent === card) part.area = areaOf(part.node);
  }

  /** What fades is dropped, because the card it stood on is folded. */
  drop(): void {
    for (const { node } of this.ghosts) node.remove();
    this.ghosts = [];
  }

  /** Runs `write`, and leads every part from what it was to what it is now. */
  turn(write: () => void, { from, to }: Way = {}): void {
    const { parts, title, calm } = this;
    const before = parts.map(({ node, area, x, y, shown, isWanted }) => ({
      area: { ...area, left: area.left + x.value, top: area.top + y.value },
      isSeen: !node.hidden && isWanted && shown.value > 0.05,
      words: wordsIn(node),
      copy: node.cloneNode(true) as HTMLElement,
    }));
    const start = from && wordsOf(from);
    // The name that was touched goes on as the title, so it is not left behind as well.
    parts.forEach(({ node }, i) => {
      const at = from
        ? [...node.querySelectorAll('button')].indexOf(from as HTMLButtonElement)
        : -1;
      if (at >= 0) before[i]!.copy.querySelectorAll('button')[at]!.style.visibility = 'hidden';
    });
    write();
    this.measure();
    parts.forEach((part, i) => {
      const { node, shown, x, y } = part;
      const { area, words, copy, isSeen } = before[i]!;
      if (isSeen && !node.hidden && wordsIn(node) === words) {
        if (!calm) part.startAt(area);
        return;
      }
      if (isSeen) this.ghosts.push(this.leave(part, copy, area));
      if (part.isWanted) {
        shown.jump(0);
        // What the name crosses on its way would be read together with it.
        part.waits = start !== undefined && !calm && part.area.top > title.area.top + ARRIVED;
        if (!part.waits) shown.aim(1, COMING);
      }
      x.jump(0);
      y.jump(0);
    });
    if (start && !calm) {
      title.startAt(start);
      title.shown.jump(1);
    }
    const home = calm ? null : to?.();
    const old = home && this.ghosts.find(({ node }) => node.matches('h2'));
    if (home && old) {
      const { left, top } = wordsOf(home);
      old.x.aim(left - old.area.left);
      old.y.aim(top - old.area.top);
    }
    // The next picture may be drawn before time passes here again.
    this.advance(0, this.glass.width, this.glass.height);
  }

  private leave({ node }: Part, copy: HTMLElement, area: Area): Part {
    const { style } = copy;
    copy.inert = true;
    copy.classList.add('ghost');
    // A rounded width could break its last word into another line.
    Object.assign(style, {
      left: `${area.left}px`,
      top: `${area.top}px`,
      width: `${area.width + 1}px`,
      margin: '0',
      translate: '',
    });
    node.parentElement!.append(copy);
    const ghost = new Part(copy, 1);
    ghost.area = area;
    ghost.shown.aim(0, GOING);
    return ghost;
  }

  /** Lets time pass. The glass is so large in this picture. */
  advance(seconds: number, width: number, height: number): void {
    const { parts, title, list, foot } = this;
    this.glass = { width, height };
    const hasFoot = foot.isWanted && !foot.node.hidden && foot.shown.value > 0.1;
    const floor = hasFoot ? Math.min(height, foot.top) : height;
    for (const part of parts) {
      if (part.waits && title.y.value < ARRIVED) {
        part.waits = false;
        part.shown.aim(1, COMING);
      }
      part.advance(seconds, width, height, part === list ? floor : undefined);
    }
    this.ghosts = this.ghosts.filter((ghost) => {
      const isList = ghost.node.classList.contains(list.node.classList[0]!);
      ghost.advance(seconds, width, height, isList ? floor : undefined);
      if (ghost.shown.rests) ghost.node.remove();
      return !ghost.shown.rests;
    });
  }
}

/** What somebody reads in a part. A picture has no words, so all of it counts. */
const wordsIn = (node: HTMLElement): string =>
  node.querySelector('[role="img"]') ? node.innerHTML : (node.textContent ?? '');

/** Where the words of a name begin, inside of its key. It has to be on the page. */
function wordsOf(name: HTMLElement): Spot {
  const { paddingLeft, lineHeight } = getComputedStyle(name);
  return {
    left: name.offsetLeft + parseFloat(paddingLeft),
    top: name.offsetTop + (name.offsetHeight - parseFloat(lineHeight)) / 2,
  };
}
