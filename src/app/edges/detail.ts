/**
 * One reading in full: how much it is, when that holds, its past, and why it is so. Whoever points
 * at the past reads the number of that year in the same place, and a click goes there.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import type { Words } from '../play/measures.ts';
import type { Thing } from '../play/things.ts';
import { key, mark, say, show } from './parts.ts';
import { after, type Past } from './past-line.ts';
import { PastPlot } from './past-plot.ts';
import { leastOf, Value, type Shown } from './reading.ts';
import type { Room } from './room.ts';

/** What a reading can reach beside itself. */
export interface Reach {
  goTo(day: number): void;
  /** The things that a reading speaks of, such as the machines that are broken. */
  thingsOf(shown: Shown): readonly Thing[];
  choose(thing: Thing): void;
}

const PLOT_HEIGHT = 44;
/** Room between the words and the edge of the glass, in pixels. */
const ROOM = 12;
/** Days after which a reading looks anew for the things that it speaks of. */
const LOOKS_EVERY = 30;

/** Words that fade into others in the same place. */
class Page {
  readonly node: HTMLElement;
  readonly label = make('h2');
  readonly value = new Value(false);
  readonly when = make('p', { class: 'when quiet' });
  readonly fade: Fade;

  constructor(room: Room) {
    this.node = make('header', {}, this.label, this.value.node, this.when);
    this.fade = room.fade(this.node);
    this.fade.come();
  }
}

export class Detail {
  readonly node: HTMLElement;
  private readonly room: Room;
  private readonly reach: Reach;
  private readonly plot: PastPlot;
  private readonly head = make('div', { class: 'detail-head' });
  private readonly foot = make('div', { class: 'detail-foot' });
  private readonly lead: HTMLButtonElement;
  private page: Page | null = null;
  private why: { node: HTMLElement; fade: Fade } | null = null;
  private things: readonly Thing[] = [];
  private lookedOn = 0;
  /** Which of its things was shown last. */
  private turn = 0;
  private shown: Shown | null = null;
  private width = 0;
  private meant: number | null = null;

  /** `width` is that of its glass. */
  constructor(room: Room, width: number, reach: Reach) {
    this.room = room;
    this.reach = reach;
    this.plot = new PastPlot({
      height: PLOT_HEIGHT,
      mean: (day) => {
        this.meant = day;
        this.writeNumbers();
      },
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
    this.node = make(
      'section',
      { class: 'sheet detail' },
      this.head,
      this.lead,
      this.plot.node,
      this.foot,
    );
    this.fit(width);
  }

  /** Takes another width, before it writes again. */
  fit(width: number): void {
    if (width === this.width) return;
    this.width = width;
    this.node.style.width = `${width}px`;
    this.plot.fit(width - 2 * ROOM);
  }

  /** Writes a reading. `flows` lets it take the place of another one before the eyes of somebody. */
  write(shown: Shown, day: number, flows: boolean): void {
    const { room, plot } = this;
    const { now, seen, otherSeen } = shown;
    const isOther = now.name !== this.shown?.now.name;
    this.shown = shown;
    if (isOther) {
      this.meant = null;
      this.turn = 0;
      if (this.page) {
        this.page.node.classList.add('leaving');
        room.dismiss(this.page.node, this.page.fade);
      }
      this.page = new Page(room);
      this.head.append(this.page.node);
    }
    say(this.page!.label, now.label);
    show(plot.node, seen.length > 1);
    plot.show(seen, otherSeen, day, leastOf(now), isOther && flows);
    this.writeNumbers();
    this.writeWhy(now.why);
    if (!isOther && Math.abs(day - this.lookedOn) < LOOKS_EVERY) return;
    this.lookedOn = day;
    this.things = this.reach.thingsOf(shown);
    show(this.lead, this.things.length > 0);
    mark(this.lead, 'data-tip', this.things.length > 1 ? 'Show one after another' : 'Show it');
    mark(this.lead, 'aria-label', this.lead.dataset['tip']!);
  }

  /** The numbers of the shown day, or of the day that somebody points at. */
  private writeNumbers(): void {
    const { page, shown, meant } = this;
    if (!page || !shown) return;
    const { now, other, seen, otherSeen } = shown;
    if (meant === null) {
      page.value.write(now, other);
      say(page.when, now.when === 'now' ? '' : sentence(now.when));
      return;
    }
    const then = (past: Past): Words => {
      const words = now.says(past[Math.max(0, after(past, meant) - 1)]!.value);
      // The same unit in full, so that only the number changes under the pointer.
      return words.unit && now.unit.startsWith(words.unit) ? { ...words, unit: now.unit } : words;
    };
    page.value.write(then(seen), otherSeen.length > 0 ? then(otherSeen) : null);
    say(page.when, `Year ${Math.floor(meant / DAYS_PER_YEAR)}`);
  }

  /** Another reason fades in, and the glass takes its size. */
  private writeWhy(words: string): void {
    const { room, foot, why } = this;
    if ((why?.node.textContent ?? '') === words) return;
    if (why) {
      why.node.classList.add('leaving');
      room.dismiss(why.node, why.fade);
    }
    this.why = null;
    if (!words) return;
    const node = make('p', { text: words });
    const fade = room.fade(node);
    fade.come();
    this.why = { node, fade };
    foot.append(node);
  }

  advance(seconds: number): void {
    this.plot.advance(seconds);
  }
}

const sentence = (words: string): string => `${words[0]!.toUpperCase()}${words.slice(1)}`;
