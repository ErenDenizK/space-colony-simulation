/**
 * One reading that opens in its own place. Closed, it is a row: a name, its past as a tiny line,
 * and a number. Open, the same number and the same line have grown, and below them stands why it is
 * so and what else belongs to it. Whoever points at the past reads the number and the reason of
 * that year, and a click goes there.
 *
 * It has two springs, how far it is open and how high it is. Everything in it follows from them,
 * and no word is seen before there is room for all of it.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { lerp, smoothstep } from '../../core/math.ts';
import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import { OPENING, Spring, type Feel } from '../frost/spring.ts';
import type { Measure, MeasureName, Words } from '../play/measures.ts';
import type { Thing } from '../play/things.ts';
import { key, mark, say, show } from './parts.ts';
import { after, type Past } from './past.ts';
import { PastPlot } from './past-plot.ts';
import { aboutOf, Value, type Shown } from './reading.ts';
import type { Room } from './room.ts';
import { OneLine } from './one-line.ts';

/** What a reading can reach beside itself. */
export interface Reach {
  goTo(day: number): void;
  /** The same reading on another day, in one of the futures. */
  on(name: MeasureName, day: number, future: 0 | 1): Measure | null;
  /** The things that a reading speaks of, such as the machines that are broken. */
  thingsOf(shown: Shown): readonly Thing[];
  choose(thing: Thing): void;
}

export interface Size {
  readonly width: number;
  /** Height of the row, and of each reading that belongs to it. */
  readonly row: number;
  readonly small: number;
  /** Room at the right side for the number while it is small. */
  readonly number: number;
}

const PLOT_HEIGHT = 44;
/** The past while it is tiny. */
const TINY = { width: 56, height: 12 };
/** Room between the words and the edge of the glass, in pixels. */
const ROOM = 12;
/** The line below the number, and the distances between the parts that follow it. */
const ABOUT = 16;
const GAP = 8;
/** Way over which words come up at an edge that makes room for them. */
const MARGIN = 6;
/** Seconds without another day after which a reading gives back the room that it does not need. */
const STILL = 0.6;
/** Days after which a reading looks anew for the things that it speaks of. */
const LOOKS_EVERY = 30;

/** How much is seen of words that have some room around them, or lack it. */
export const seenWith = (room: number): number => smoothstep(0, MARGIN, room);

/** The name, the number, and when it holds. They fade when another reading takes their place. */
class Page {
  readonly node: HTMLElement;
  readonly label = make('span', { class: 'label' });
  readonly value = new Value();
  readonly about = make('span', { class: 'about-number quiet' });
  readonly fade: Fade;

  constructor(room: Room) {
    this.node = make('span', { class: 'detail-page' }, this.label, this.value.node, this.about);
    this.fade = room.fade(this.node, 0.3);
    this.fade.come();
  }
}

/** A reading that belongs to another one. */
class Member {
  readonly node: HTMLButtonElement;
  private readonly label = make('span', { class: 'label' });
  private readonly value = new Value();

  constructor(act: () => void) {
    this.node = key({ class: 'member', act });
    this.node.append(this.label, this.value.node);
  }

  write({ now, other, seen }: Shown, { now: lead }: Shown, isTold: boolean): void {
    mark(this.node, 'data-cell', now.name);
    // "Power for homes" stands below "Power" already.
    const isPart = now.name.startsWith(`${lead.name}-`) && now.label.startsWith(`${lead.label} `);
    const label = isPart ? now.label.slice(lead.label.length + 1) : now.label;
    say(this.label, `${label[0]!.toUpperCase()}${label.slice(1)}`);
    // Without a past there is nothing to open, so it says all of it here.
    const hasPast = seen.length > 1;
    this.value.write(now, other, { now, other }, hasPast);
    this.node.disabled = !hasPast;
    mark(this.node, 'aria-pressed', String(isTold));
  }
}

export class Detail {
  readonly node: HTMLElement;
  readonly head: HTMLElement;
  private readonly room: Room;
  private readonly reach: Reach;
  private readonly tell: (name: MeasureName) => void;
  private readonly lead: HTMLButtonElement;
  private readonly plot: PastPlot;
  private readonly why: OneLine;
  private readonly whyRoom: HTMLElement;
  private readonly family = make('div', { class: 'family' });
  private readonly members: Member[] = [];

  private readonly open: Spring;
  private readonly height: Spring;
  /** Height with everything that it holds now. */
  private full = 0;
  /** Whatever stands below the head, and where each of it ends. */
  private blocks: { readonly node: HTMLElement; readonly bottom: number }[] = [];
  private plotTop = 0;
  private size: Size = { width: 0, row: 0, small: 0, number: 0 };
  /** Runs when it needs another height by itself. */
  private readonly resized: () => void;

  private page: Page | null = null;
  private shown: Shown | null = null;
  private meant: number | null = null;
  /** Room for the reason. Nothing takes it back while years pass, so nothing moves with them. */
  private whyHeight = 0;
  private whyNeeds = 0;
  /** Whether another reading has come whose reason does not stand here yet. */
  private isTurning = false;
  private day = 0;
  private stillFor = 0;
  private things: readonly Thing[] = [];
  private lookedOn = 0;
  /** Which of its things was shown last. */
  private turn = 0;
  private drawn = '';

  /** With something to do on a touch, its head is a key. `tell` is asked for one of its family. */
  constructor(
    room: Room,
    reach: Reach,
    resized: () => void,
    act: (() => void) | null = null,
    tell: (name: MeasureName) => void = () => undefined,
  ) {
    this.room = room;
    this.reach = reach;
    this.resized = resized;
    this.tell = tell;
    // One that nobody can close is open from the start.
    this.open = new Spring(act ? 0 : 1);
    this.height = new Spring(0);
    this.head = act ? key({ class: 'detail-head', act }) : make('div', { class: 'detail-head' });
    this.plot = new PastPlot({
      height: PLOT_HEIGHT,
      mean: (day) => this.mean(day),
      goTo: (day) => reach.goTo(day),
    });
    this.lead = key({
      class: 'small lead',
      sign: 'follow',
      act: () => {
        const thing = this.things[this.turn % this.things.length];
        this.turn += 1;
        if (thing) reach.choose(thing);
      },
    });
    this.why = new OneLine(room, () => {
      // The reason of another reading needs its own room, and not that of the one before it.
      if (this.isTurning) this.whyHeight = 0;
      this.isTurning = false;
      this.measure();
    });
    this.whyRoom = make('div', { class: 'why' }, this.why.node);
    this.node = make(
      'section',
      { class: 'detail' },
      this.head,
      this.lead,
      this.plot.node,
      this.whyRoom,
      this.family,
    );
  }

  /** Takes another size, before it writes again. */
  fit(size: Size): void {
    const { width, row, number } = size;
    if (this.size.width === width && this.size.row === row && this.size.number === number) return;
    this.size = size;
    const { style } = this.node;
    style.width = `${width}px`;
    style.setProperty('--row', `${row}px`);
    style.setProperty('--small', `${size.small}px`);
    this.plotTop = row + ABOUT + 2;
    this.lead.style.top = `${row - 4}px`;
    this.plot.node.style.top = `${this.plotTop}px`;
    this.plot.fit(width - 2 * ROOM, {
      ...TINY,
      x: width - number - TINY.width - 2 * ROOM,
      y: (row - TINY.height) / 2 - this.plotTop,
    });
    this.drawn = '';
    this.settleDown();
    this.renew();
  }

  /** Writes a reading and what belongs to it. `flows` lets somebody see how it changes. */
  write(shown: Shown, day: number, flows: boolean, family: readonly Shown[] = []): void {
    const { room, plot } = this;
    const { now, seen, otherSeen } = shown;
    const isOther = now.name !== this.shown?.now.name;
    this.shown = shown;
    if (day !== this.day) this.stillFor = 0;
    this.day = day;
    if (isOther) {
      this.meant = null;
      this.whyHeight = 0;
      this.isTurning = true;
      this.turn = 0;
      if (this.page) {
        this.page.node.classList.add('leaving');
        room.dismiss(this.page.node, this.page.fade);
      }
      this.page = new Page(room);
      this.head.append(this.page.node);
      this.drawn = '';
    }
    mark(this.node, 'data-tells', now.name);
    say(this.page!.label, now.label);
    show(plot.node, seen.length > 1);
    plot.show(seen, otherSeen, day, leastOf(now), isOther && flows);
    this.writeFamily(family, now.name);
    this.writeNumbers(!flows ? 'at once' : isOther ? 'next' : 'calm');
    if (isOther || Math.abs(day - this.lookedOn) >= LOOKS_EVERY) {
      this.lookedOn = day;
      this.things = this.reach.thingsOf(shown);
      show(this.lead, this.things.length > 0);
      mark(this.lead, 'data-tip', this.things.length > 1 ? 'Show one after another' : 'Show it');
      mark(this.lead, 'aria-label', this.lead.dataset['tip']!);
    }
    if (isOther) this.measure();
  }

  private writeFamily([lead, ...others]: readonly Shown[], told: MeasureName): void {
    const { members, family } = this;
    if (members.length !== others.length) {
      while (members.length > others.length) members.pop()!.node.remove();
      while (members.length < others.length) {
        const i = members.length;
        members.push(new Member(() => this.tell(this.names[i]!)));
        family.append(members[i]!.node);
      }
      this.measure();
    }
    this.names = others.map(({ now }) => now.name);
    others.forEach((one, i) => members[i]!.write(one, lead!, one.now.name === told));
  }

  private names: readonly MeasureName[] = [];

  private mean(day: number | null): void {
    this.meant = day;
    this.stillFor = 0;
    this.writeNumbers('calm');
  }

  /** The number and its reason on the shown day, or on the day that somebody points at. */
  private writeNumbers(when: 'at once' | 'next' | 'calm'): void {
    const { page, shown, meant, reach } = this;
    if (!page || !shown) return;
    const { now, other, seen, otherSeen } = shown;
    if (meant === null) {
      page.value.write(now, other, { now, other });
      say(page.about, aboutOf(now));
      this.why.say(now.why, when);
      return;
    }
    const then = (past: Past): Words => now.says(past[Math.max(0, after(past, meant) - 1)]!.value);
    const read = (future: 0 | 1): Measure | null => reach.on(now.name, meant, future);
    const hasOther = otherSeen.length > 0;
    const before = read(0);
    page.value.write(then(seen), hasOther ? then(otherSeen) : null, {
      now: before,
      other: hasOther ? read(1) : null,
    });
    say(page.about, `Year ${Math.floor(meant / DAYS_PER_YEAR)}`);
    this.why.say(before?.why ?? '', when);
  }

  // -------------------------------------------------------------------------
  // Its height

  /** Opens anew, so it takes no more room than it needs now. */
  renew(): void {
    this.whyHeight = 0;
    this.measure();
  }

  /** Finds out how much room it needs. Its words have to be on the page by then. */
  private measure(): void {
    const { size, plot, plotTop, whyRoom, why, members, family } = this;
    let bottom = plot.node.hidden ? size.row + ABOUT : plotTop + PLOT_HEIGHT;
    this.blocks = [];
    this.whyNeeds = why.node.offsetHeight;
    this.whyHeight = Math.max(this.whyNeeds, this.whyHeight);
    if (this.whyHeight > 0) {
      whyRoom.style.top = `${bottom + GAP}px`;
      this.blocks.push({ node: whyRoom, bottom: bottom + GAP + this.whyNeeds });
      bottom += GAP + this.whyHeight;
    }
    if (members.length > 0) {
      family.style.top = `${bottom + GAP - 2}px`;
      members.forEach(({ node }, i) =>
        this.blocks.push({ node, bottom: bottom + GAP - 2 + (i + 1) * size.small }),
      );
      bottom += GAP - 2 + members.length * size.small;
    }
    const full = bottom + GAP + 2;
    this.drawn = '';
    if (full === this.full) return;
    this.full = full;
    this.resized();
  }

  /** Height that it has once it has come to rest. */
  heightWhen(isOpen: boolean): number {
    return isOpen ? this.full : this.size.row;
  }

  /** Opens or closes. Everything of one window has to move alike, so the window says how. */
  aim(isOpen: boolean, isThere: boolean, feel: Feel = OPENING): void {
    this.open.aim(isOpen ? 1 : 0, feel);
    this.height.aim(isThere ? this.heightWhen(isOpen) : 0, feel);
    this.node.classList.toggle('opened', isOpen);
    for (const part of [this.plot.node, this.lead, this.family]) part.inert = !isOpen;
    if (this.head instanceof HTMLButtonElement) mark(this.head, 'aria-expanded', String(isOpen));
  }

  /** Is where it should be, without a way. */
  settleDown(): void {
    this.open.jump(this.open.goal);
    this.height.jump(this.height.goal);
    this.node.style.height = `${this.height.value}px`;
  }

  /** Lets time pass. Returns how high it is now. */
  advance(seconds: number): number {
    this.plot.advance(seconds);
    this.why.advance(seconds);
    this.stillFor += seconds;
    const isAtRest = this.stillFor > STILL && this.meant === null;
    if (isAtRest && this.whyNeeds < this.whyHeight) this.renew();
    this.open.advance(seconds, 0.001);
    this.height.advance(seconds, 0.05);
    return this.height.value;
  }

  /** Puts it at a height of its window. `room` is how far the glass goes on from there. */
  draw(top: number, room: number): void {
    const { node, size, plot, plotTop, lead } = this;
    const open = this.open.value;
    const height = Math.min(this.height.value, room);
    const drawn = `${top.toFixed(1)} ${open.toFixed(3)} ${Math.min(height, this.full).toFixed(1)}`;
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    node.style.transform = `translateY(${top.toFixed(1)}px)`;
    node.style.height = `${this.height.value.toFixed(1)}px`;
    node.style.setProperty('--open', open.toFixed(3));
    this.head.style.opacity = seenWith(height - size.row + MARGIN).toFixed(3);
    for (const { node: words, bottom } of this.blocks)
      words.style.opacity = seenWith(height - bottom).toFixed(3);
    // The line of the past goes through their place while it grows.
    const beside = seenWith(height - size.row - ABOUT) * smoothstep(0.75, 0.97, open);
    if (this.page) this.page.about.style.opacity = beside.toFixed(3);
    lead.style.opacity = beside.toFixed(3);
    plot.grow(open);
    const end = lerp(size.row, plotTop + PLOT_HEIGHT, open);
    plot.node.style.opacity = seenWith(room - end + MARGIN).toFixed(3);
  }
}

/** A share is seen against the whole, and anything else against the most that it has been. */
const leastOf = ({ unit }: Measure): number => (unit.startsWith('%') ? 1 : 0);
