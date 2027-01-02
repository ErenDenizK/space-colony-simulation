/**
 * The hand of a visitor: a mouse, or a finger. It only presses what can be seen and reached. Where
 * something else lies over a control, or the control is outside of the window, the hand says so and
 * does not press.
 */

import type { CDPSession, Locator, Page } from 'playwright';

export type Kind = 'mouse' | 'finger';
export interface Point {
  readonly x: number;
  readonly y: number;
}
/** Whatever a hand can press: a selector, or one with the words that stand on it. */
export type Control = string | { readonly at: string; readonly words: string | RegExp };

/** Least size of a key for a finger, and least distance between the middles of two, in pixels. */
export const LEAST = 24;
/** Milliseconds that a control may take to come and to rest. */
const PATIENCE = 5000;
const LOOK_EVERY = 120;
/** A page that stands still for seconds has not been looked at often enough to say that something is missing. */
const LOOKS = 12;
/** Milliseconds in which everything that was called has come to rest. */
const SETTLES = 450;

/** Why a visitor cannot do something. Anything else that is thrown is a fault of the walk. */
export class Hindrance extends Error {}

export const nameOf = (control: Control): string =>
  typeof control === 'string' ? control : `${control.at} "${String(control.words)}"`;

/** What lies at the middle of a control, after it was scrolled to as a visitor would do it. */
interface Reached extends Point {
  readonly state: 'free' | 'covered' | 'outside' | 'disabled' | 'hidden';
  readonly by: string;
}

/** Runs in the page. */
function reach(node: Element): Reached {
  // Only what scrolls for a visitor is scrolled.
  for (let up = node.parentElement; up; up = up.parentElement) {
    const { overflowY } = getComputedStyle(up);
    if (!/auto|scroll/.test(overflowY) || up.scrollHeight <= up.clientHeight) continue;
    const [inner, outer] = [node.getBoundingClientRect(), up.getBoundingClientRect()];
    if (inner.top < outer.top || inner.bottom > outer.bottom)
      up.scrollTop += (inner.top + inner.bottom - outer.top - outer.bottom) / 2;
  }
  const box = node.getBoundingClientRect();
  const named = (one: Element | null): string =>
    one ? `${one.tagName.toLowerCase()}.${[...one.classList].join('.')}` : 'nothing';
  const at = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  if (box.width === 0 || box.height === 0) return { ...at, state: 'hidden', by: '' };
  if (at.x < 0 || at.y < 0 || at.x >= innerWidth || at.y >= innerHeight)
    return { ...at, state: 'outside', by: `${Math.round(at.x)}, ${Math.round(at.y)}` };
  const isOwn = ({ x, y }: Point): boolean => {
    const hit = document.elementFromPoint(x, y);
    const label = node.closest('label');
    return hit !== null && (node.contains(hit) || label?.contains(hit) === true);
  };
  const isDisabled = (node as HTMLButtonElement).disabled;
  if (!isOwn(at)) {
    // Words that go over several lines may have a hole in their middle.
    const line = [...node.getClientRects()]
      .map((one) => ({ x: one.left + one.width / 2, y: one.top + one.height / 2 }))
      .find(isOwn);
    if (!line) return { ...at, state: 'covered', by: named(document.elementFromPoint(at.x, at.y)) };
    Object.assign(at, line);
  }
  return { ...at, state: isDisabled ? 'disabled' : 'free', by: '' };
}

/** Runs in the page. Lists every control that a finger would hardly hit, or not at all. */
function survey(least: number): string[] {
  const isShown = (node: Element): boolean => {
    if (node.closest('[inert]')) return false;
    for (let up: Element | null = node; up; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (style.visibility === 'hidden' || Number(style.opacity) < 0.5) return false;
    }
    return true;
  };
  const all = [...document.querySelectorAll('button, a[href], input, [role=slider]')]
    .filter((node) => isShown(node))
    .map((node) => ({ node, box: (node.closest('label') ?? node).getBoundingClientRect() }))
    .filter(({ box }) => box.width > 0 && box.height > 0);
  const named = (node: Element): string => {
    const words =
      node.getAttribute('aria-label') || node.textContent?.trim().replace(/\s+/g, ' ') || '';
    const classes = [...node.classList].filter((one) => !/^(key|worded)$/.test(one));
    const [about] = Object.entries((node as HTMLElement).dataset).filter(([name]) =>
      /^(open|do|tool|own|scale)$/.test(name),
    );
    const sign = about ? `[data-${about.join('=')}]` : classes.map((one) => `.${one}`).join('');
    return `${node.tagName.toLowerCase()}${sign} "${words.slice(0, 32)}"`;
  };
  const middle = ({ left, top, width, height }: DOMRect): Point => ({
    x: left + width / 2,
    y: top + height / 2,
  });
  const isScrolledAway = (node: Element, { x, y }: Point): boolean => {
    for (let up = node.parentElement; up; up = up.parentElement) {
      if (!/auto|scroll/.test(getComputedStyle(up).overflowY)) continue;
      const box = up.getBoundingClientRect();
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return true;
    }
    return false;
  };
  const found: string[] = [];
  for (const { node, box } of all) {
    const at = middle(box);
    if (isScrolledAway(node, at)) continue;
    if (at.x < 0 || at.y < 0 || at.x >= innerWidth || at.y >= innerHeight) {
      found.push(`outside: ${named(node)}`);
      continue;
    }
    const hit = document.elementFromPoint(at.x, at.y);
    const isOwn =
      hit && (node.contains(hit) || hit.contains(node) || node.closest('label') === hit);
    if (!isOwn && getComputedStyle(node).pointerEvents !== 'none')
      found.push(`covered: ${named(node)} by ${hit?.tagName.toLowerCase()}.${hit?.classList[0]}`);
    if (box.width < least || box.height < least)
      found.push(`small: ${named(node)} ${Math.round(box.width)}x${Math.round(box.height)}`);
    const near = all.find((other) => {
      if (other.node === node) return false;
      const { x, y } = middle(other.box);
      return Math.hypot(x - at.x, y - at.y) < least;
    });
    if (near) found.push(`close: ${named(node)} to ${named(near.node)}`);
  }
  return found;
}

/** Runs in the page. Whether somebody can read words there just now: not faint, covered, or outside. */
function canRead(wanted: string): boolean {
  const plain = (text: string | null): string => (text ?? '').replace(/\s+/g, ' ').trim();
  const words = plain(wanted);
  if (words === '') return false;
  const holds = (node: Element): boolean => plain(node.textContent).includes(words);
  const isSeen = (node: Element): boolean => {
    let share = 1;
    for (let up: Element | null = node; up; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (style.visibility === 'hidden' || style.display === 'none') return false;
      share *= Number(style.opacity);
    }
    if (share < 0.5) return false;
    // Words below the edge of something that scrolls can be read by whoever scrolls.
    for (let up = node.parentElement; up; up = up.parentElement) {
      if (!/auto|scroll/.test(getComputedStyle(up).overflowY)) continue;
      const [inner, outer] = [node.getBoundingClientRect(), up.getBoundingClientRect()];
      if (inner.top < outer.top || inner.bottom > outer.bottom)
        up.scrollTop += inner.top - outer.top - 8;
    }
    return [...node.getClientRects()].some((box) => {
      const [x, y] = [
        box.left + Math.min(box.width / 2, 40),
        box.top + Math.min(box.height / 2, 9),
      ];
      if (box.width === 0 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
      const hit = document.elementFromPoint(x, y);
      // What lets a hand through is not found at its place, and is seen all the same.
      if (getComputedStyle(node).pointerEvents === 'none') return true;
      return hit !== null && (node.contains(hit) || hit.contains(node));
    });
  };
  const deepest = [...document.body.querySelectorAll('*')].filter(
    (node) =>
      !/^(SCRIPT|STYLE|TITLE)$/.test(node.tagName) &&
      holds(node) &&
      ![...node.children].some(holds),
  );
  return deepest.some(isSeen);
}

export class Hand {
  readonly page: Page;
  readonly kind: Kind;
  private devtools: CDPSession | null = null;
  /** What a finger would hardly hit, with the ability at which it stood there first. */
  readonly warnings = new Map<string, string>();

  constructor(page: Page, kind: Kind) {
    this.page = page;
    this.kind = kind;
  }

  rest(milliseconds = SETTLES): Promise<void> {
    return this.page.waitForTimeout(milliseconds);
  }

  find(control: Control): Locator {
    const { page } = this;
    if (typeof control === 'string') return page.locator(`${control} >> visible=true`).first();
    return page.locator(control.at, { hasText: control.words }).locator('visible=true').first();
  }

  async isThere(control: Control): Promise<boolean> {
    return (await this.find(control).count()) > 0;
  }

  /** Waits until a control rests where a hand reaches it, and returns its middle. */
  async reach(control: Control, patience = PATIENCE): Promise<Point> {
    const until = Date.now() + patience;
    let last: Reached | null = null;
    for (let looks = 1; ; looks += 1) {
      const [node] = await this.find(control).elementHandles();
      const now = node ? await node.evaluate(reach).catch(() => null) : null;
      const isStill = now && last && Math.hypot(now.x - last.x, now.y - last.y) < 0.5;
      if (now?.state === 'free' && isStill) return now;
      last = now;
      if (Date.now() > until && looks >= LOOKS) break;
      await this.rest(LOOK_EVERY);
    }
    const name = nameOf(control);
    if (!last || last.state === 'hidden') throw new Hindrance(`there is no ${name}`);
    if (last.state === 'covered') throw new Hindrance(`${name} lies under ${last.by}`);
    if (last.state === 'outside') throw new Hindrance(`${name} is outside, at ${last.by}`);
    throw new Hindrance(last.state === 'disabled' ? `${name} is dark` : `${name} never rests`);
  }

  async press(control: Control, patience?: number): Promise<void> {
    await this.pressAt(await this.reach(control, patience));
  }

  async pressAt({ x, y }: Point): Promise<void> {
    if (this.kind === 'finger') await this.page.touchscreen.tap(x, y);
    else {
      await this.page.mouse.move(x, y);
      await this.page.mouse.click(x, y);
    }
    await this.rest();
  }

  async pressTwice({ x, y }: Point): Promise<void> {
    if (this.kind === 'mouse') await this.page.mouse.dblclick(x, y);
    else {
      await this.page.touchscreen.tap(x, y);
      await this.page.touchscreen.tap(x, y);
    }
    await this.rest();
  }

  /** Comes to a point without pressing. A finger cannot, so it touches. */
  async pointAt(point: Point): Promise<void> {
    if (this.kind === 'finger') return this.pressAt(point);
    // A hand comes from somewhere, and the page hears of the way.
    await this.page.mouse.move(point.x - 3, point.y);
    await this.page.mouse.move(point.x, point.y);
    await this.rest();
  }

  /** Takes hold at a point, and lets go at another. */
  async pull(from: Point, to: Point): Promise<void> {
    const STEPS = 8;
    const way = Array.from({ length: STEPS }, (_, i) => ({
      x: from.x + ((to.x - from.x) * (i + 1)) / STEPS,
      y: from.y + ((to.y - from.y) * (i + 1)) / STEPS,
    }));
    if (this.kind === 'mouse') {
      const { mouse } = this.page;
      await mouse.move(from.x, from.y);
      await mouse.down();
      for (const { x, y } of way) await mouse.move(x, y);
      await mouse.up();
    } else {
      await this.touch('touchStart', [from]);
      for (const point of way) await this.touch('touchMove', [point]);
      await this.touch('touchEnd', []);
    }
    await this.rest();
  }

  /** Comes closer to the land, or goes away: by the wheel, or with two fingers. */
  async zoom(at: Point, isCloser: boolean): Promise<void> {
    if (this.kind === 'mouse') {
      await this.page.mouse.move(at.x, at.y);
      for (let i = 0; i < 8; i += 1) await this.page.mouse.wheel(0, isCloser ? -240 : 240);
    } else {
      const apart = (share: number): Point[] => [
        { x: at.x - 20 - 100 * share, y: at.y },
        { x: at.x + 20 + 100 * share, y: at.y },
      ];
      const shares = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1];
      if (!isCloser) shares.reverse();
      await this.touch('touchStart', apart(shares[0]!));
      for (const share of shares) await this.touch('touchMove', apart(share));
      await this.touch('touchEnd', []);
    }
    await this.rest(900);
  }

  private async touch(type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) {
    this.devtools ??= await this.page.context().newCDPSession(this.page);
    const touchPoints = points.map(({ x, y }, id) => ({ x, y, id }));
    await this.devtools.send('Input.dispatchTouchEvent', { type, touchPoints });
    await this.rest(16);
  }

  /** Holds a control of the page as a row of values, and puts it at a share of its way. */
  async slideTo(control: Control, share: number): Promise<void> {
    await this.reach(control);
    const box = (await this.find(control).boundingBox())!;
    const at = (part: number): Point => ({
      x: box.x + box.width * part,
      y: box.y + box.height / 2,
    });
    await this.pull(at(0.5), at(share));
  }

  async canRead(words: string): Promise<boolean> {
    return this.page.evaluate(canRead, words);
  }

  /** Walks with the key Tab until a control has the keyboard, as somebody without a mouse. */
  async tabTo(selector: string, most = 90): Promise<void> {
    for (let i = 0; i < most; i += 1) {
      await this.page.keyboard.press('Tab');
      const isThere = await this.page.evaluate(
        (wanted) => document.activeElement?.matches(wanted) === true,
        selector,
      );
      if (isThere) return;
    }
    throw new Hindrance(`the key Tab never leads to ${selector}`);
  }

  /** Notes what a finger would hardly hit. What only moves past is not noted. */
  async look(ability: string): Promise<void> {
    if (this.kind !== 'finger') return;
    const first = await this.page.evaluate(survey, LEAST);
    await this.rest(350);
    const second = new Set(await this.page.evaluate(survey, LEAST));
    for (const one of first)
      if (second.has(one) && !this.warnings.has(one)) this.warnings.set(one, ability);
  }
}
