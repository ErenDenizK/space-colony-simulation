/** What lies under the tool in the hand, and so what it would be used on. */

import { typeOf } from '../../core/colony/colony.ts';
import type { Pointer } from '../../view/asking.ts';
import type { Target } from '../play/play.ts';
import { isSame, thingOf, type Thing } from '../play/things.ts';
import type { Visit } from '../visit.ts';

/** Milliseconds between two looks at what lies there. A look costs more than a move. */
const PAUSE = 60;

export class Aim {
  private readonly visit: Visit;
  /** Where the pointer has moved to, until somebody has looked what lies there. */
  private pointer: Pointer | null = null;
  private lookedOn = 0;
  private thing: Thing | null = null;

  constructor(visit: Visit) {
    this.visit = visit;
  }

  move({ clientX: x, clientY: y, pointerType }: PointerEvent): void {
    const isFinger = pointerType === 'touch';
    this.pointer = { x, y, width: innerWidth, height: innerHeight, isFinger };
  }

  letGo(): void {
    this.pointer = null;
    this.thing = null;
  }

  /** The one of all targets that the pointer is on, or null. */
  at(targets: readonly Target[], now: number): Target | null {
    const { pointer } = this;
    if (pointer && now - this.lookedOn > PAUSE) {
      this.lookedOn = now;
      this.pointer = null;
      const found = this.visit.meantBy(pointer, false);
      this.thing = found && thingOf(found.asked);
    }
    return targets.find(({ thing }) => isSame(thing, this.thing)) ?? null;
  }

  /** The name of a target, such as "Greenhouse 1". */
  nameOf(target: Target | null): string | null {
    const { run } = this.visit;
    if (!run || target?.thing.kind !== 'structure') return null;
    const structure = run.state.structures[target.thing.structure]!;
    return `${typeOf(structure).label} ${structure.number}`;
  }
}
