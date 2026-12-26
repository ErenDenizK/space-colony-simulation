/**
 * The few readings that count now, beside the planet. Hardly ever one takes the place of another.
 * Then the old one fades, the others move together, and the new one comes up on a light that goes
 * out by itself. So nobody misses it, and nobody has to look.
 */

import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import { OPENING, Spring } from '../frost/spring.ts';
import type { MeasureName } from '../play/measures.ts';
import { ReadingKey, type Shown } from './reading.ts';
import type { Room } from './room.ts';

/** A new key waits until the others have made room for it, so that no words lie on others. */
const AFTER_THE_OTHERS = 0.86;

export class Glance {
  readonly node = make('div', { class: 'reading-keys' });
  private readonly room: Room;
  private readonly act: (one: ReadingKey) => void;
  private readonly keys = new Map<MeasureName, { one: ReadingKey; fade: Fade }>();
  /** Whatever stands behind the readings, and moves with them. */
  private readonly behind: HTMLElement;
  /** Where each key stands, and how far from there it is still seen. */
  private readonly places = new Map<HTMLElement, { left: number; away: Spring }>();

  constructor(room: Room, behind: HTMLElement, act: (one: ReadingKey) => void) {
    this.room = room;
    this.behind = behind;
    this.act = act;
  }

  keyOf(name: MeasureName): ReadingKey | null {
    return this.keys.get(name)?.one ?? null;
  }

  write(glance: readonly Shown[]): void {
    const names = new Set(glance.map(({ now }) => now.name));
    const wasEmpty = this.keys.size === 0;
    for (const [name, { one, fade }] of this.keys) {
      if (names.has(name)) continue;
      one.node.style.left = `${this.places.get(one.node)?.left ?? 0}px`;
      this.keys.delete(name);
      this.places.delete(one.node);
      one.node.classList.add('leaving');
      one.node.inert = true;
      this.room.dismiss(one.node, fade);
    }
    glance.forEach((shown, i) => {
      const known = this.keys.get(shown.now.name);
      const one = known?.one ?? new ReadingKey(shown, this.act);
      if (known) one.write(shown);
      else {
        const fade = this.room.fade(one.node, wasEmpty ? undefined : AFTER_THE_OTHERS);
        fade.come();
        one.node.classList.toggle('arrives', !wasEmpty);
        this.keys.set(shown.now.name, { one, fade });
      }
      const there = this.node.children[i];
      if (there !== one.node) this.node.insertBefore(one.node, there ?? null);
    });
    this.node.hidden = glance.length === 0;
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
    for (const [node, { away }] of this.places) if (away.advance(seconds, 0.05)) draw(node, away);
  }
}

function draw(node: HTMLElement, away: Spring): void {
  node.style.translate = away.rests ? '' : `${away.value.toFixed(1)}px`;
}
