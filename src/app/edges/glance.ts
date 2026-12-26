/**
 * The few readings that count now, beside the planet. Hardly ever one takes the place of another.
 * Then one thing happens after another: the old one fades where it stands, the others move
 * together, and once they are there, the new one comes up. Its number stands on a light that goes
 * out by itself. So nobody misses it, and nobody has to look.
 */

import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import { OPENING, Spring } from '../frost/spring.ts';
import type { MeasureName } from '../play/measures.ts';
import { ReadingKey, type Shown } from './reading.ts';
import type { Room } from './room.ts';
import { Turn } from './one-line.ts';

/** How near the others have to be to their places before a new reading comes up, in pixels. */
const NEAR = 3;

interface Held {
  readonly one: ReadingKey;
  readonly fade: Fade;
  readonly turn: Turn;
  isLeaving: boolean;
  /** Whether it stands in its place already, but waits to be seen. */
  isWaiting: boolean;
}

export class Glance {
  readonly node = make('div', { class: 'reading-keys' });
  private readonly room: Room;
  private readonly act: (one: ReadingKey) => void;
  private readonly keys = new Map<MeasureName, Held>();
  /** What it should show, whatever it still shows. */
  private wanted: readonly Shown[] = [];
  /** Whatever stands behind the readings, and moves with them. */
  private readonly behind: HTMLElement;
  /** Runs when it needs another width. */
  private readonly changed: () => void;
  /** Where each key stands, and how far from there it is still seen. */
  private readonly places = new Map<HTMLElement, { left: number; away: Spring }>();

  constructor(
    room: Room,
    behind: HTMLElement,
    act: (one: ReadingKey) => void,
    changed: () => void,
  ) {
    this.room = room;
    this.behind = behind;
    this.act = act;
    this.changed = changed;
  }

  keyOf(name: MeasureName): ReadingKey | null {
    const held = this.keys.get(name);
    return held && !held.isLeaving ? held.one : null;
  }

  write(glance: readonly Shown[]): void {
    this.wanted = glance;
    const names = new Set(glance.map(({ now }) => now.name));
    for (const [name, held] of this.keys) {
      if (held.isLeaving === !names.has(name)) continue;
      held.isLeaving = !names.has(name);
      held.one.node.inert = held.isLeaving;
      if (held.isLeaving) held.turn.after(held.fade, () => this.remove(name));
      // It is needed again before it was gone.
      else held.turn.stay(held.fade);
    }
    for (const shown of glance) this.keys.get(shown.now.name)?.one.write(shown);
    this.fill();
  }

  private remove(name: MeasureName): void {
    const { one, fade } = this.keys.get(name)!;
    this.keys.delete(name);
    this.places.delete(one.node);
    this.room.dismiss(one.node, fade);
    one.node.remove();
    this.fill();
    this.changed();
  }

  /** Puts in what is missing, as soon as nothing is on its way out. */
  private fill(): void {
    const { keys, node, wanted } = this;
    if ([...keys.values()].some(({ isLeaving }) => isLeaving)) return;
    const wasEmpty = keys.size === 0;
    wanted.forEach((shown, i) => {
      const { name } = shown.now;
      let held = keys.get(name);
      if (!held) {
        const one = new ReadingKey(shown, this.act);
        const fade = this.room.fade(one.node, 0);
        held = { one, fade, turn: new Turn(), isLeaving: false, isWaiting: true };
        one.node.classList.toggle('arrives', !wasEmpty);
        keys.set(name, held);
      }
      const there = node.children[i];
      if (there !== held.one.node) node.insertBefore(held.one.node, there ?? null);
    });
    node.hidden = keys.size === 0;
  }

  /** Lets every key that has found another place move there from where it was. */
  settle(): void {
    for (const node of [...[...this.keys.values()].map(({ one }) => one.node), this.behind]) {
      const left = node.offsetLeft;
      const known = this.places.get(node);
      if (!known) this.places.set(node, { left, away: new Spring(0, OPENING) });
      else if (known.left !== left) {
        known.away.jump(known.away.value + known.left - left);
        known.away.aim(0, OPENING);
        known.left = left;
        draw(node, known.away);
      }
    }
  }

  advance(seconds: number): void {
    for (const { turn, fade } of [...this.keys.values()]) turn.look(fade);
    let isNear = true;
    for (const [node, { away }] of this.places) {
      if (away.advance(seconds, 0.05)) draw(node, away);
      isNear &&= Math.abs(away.value) < NEAR;
    }
    if (!isNear) return;
    for (const held of this.keys.values()) {
      if (!held.isWaiting) continue;
      held.isWaiting = false;
      held.one.node.classList.add('seen');
      if (!held.isLeaving) held.fade.come();
    }
  }
}

function draw(node: HTMLElement, away: Spring): void {
  node.style.translate = away.rests ? '' : `${away.value.toFixed(1)}px`;
}
