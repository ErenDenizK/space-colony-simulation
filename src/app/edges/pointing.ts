/**
 * What the mouse rests on in the land: its name, and a hint of the corners that a click would close
 * around it. So everybody finds out that the land can be touched, and what is there.
 */

import type { Pointer } from '../../view/asking.ts';
import type { Play } from '../play/play.ts';
import { cardOf, isSame, thingOf, type Thing } from '../play/things.ts';
import { DEED_TOOLS, deedOf } from '../play/tools.ts';
import type { Visit } from '../visit.ts';
import type { Marks } from './marks.ts';
import { Outline, type Box } from './outline.ts';
import type { Tip } from './tip.ts';

/** Milliseconds between two looks at what lies under the mouse. */
const PAUSE = 90;

export class Pointing {
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly marks: Marks;
  private readonly tip: Tip;
  private readonly outline: Outline;
  private pointer: Pointer | null = null;
  private hasMoved = false;
  private looked = -Infinity;
  private thing: Thing | null = null;

  constructor(visit: Visit, play: Play, marks: Marks, tip: Tip) {
    this.visit = visit;
    this.play = play;
    this.marks = marks;
    this.tip = tip;
    this.outline = new Outline(visit);
    const { canvas } = visit;
    canvas.addEventListener('pointermove', ({ clientX: x, clientY: y, pointerType, buttons }) => {
      const isLooking = pointerType === 'mouse' && buttons === 0;
      this.pointer = isLooking
        ? { x, y, width: innerWidth, height: innerHeight, isFinger: false }
        : null;
      this.hasMoved = true;
    });
    for (const end of ['pointerleave', 'pointerdown', 'wheel'] as const)
      canvas.addEventListener(
        end,
        () => {
          this.pointer = null;
          this.hasMoved = true;
        },
        { passive: true },
      );
  }

  /** Runs for every picture, and looks only after the mouse has moved. */
  advance(now: number): void {
    if (!this.hasMoved || now - this.looked < PAUSE) return;
    this.hasMoved = false;
    this.looked = now;
    const { visit, pointer } = this;
    const found =
      pointer && visit.run && visit.worldReady && !visit.isTravelling
        ? visit.meantBy(pointer, false)
        : null;
    const thing = found && found.asked.kind !== 'sky' ? thingOf(found.asked) : null;
    if (thing ? isSame(thing, this.thing) : !this.thing) return;
    this.thing = thing;
    const box = thing && pointer && this.outline.near(thing, found!.future, pointer);
    this.show(thing, found?.future ?? 0, box);
  }

  private show(thing: Thing | null, future: number, box: Box | null): void {
    const { visit, play, marks, tip } = this;
    const isChosen = isSame(thing, play.thing);
    const state = future === 1 ? visit.other?.state : visit.run?.state;
    const card = thing && state && !isChosen ? cardOf(thing, state, visit.facts, visit.day) : null;
    const tool = thing && this.toolFor(thing);
    marks.hint(card && box, tool !== null);
    tip.nameThing(card && box ? `${tool ? `${tool} ` : ''}${card.title}` : null, box);
  }

  /** What the tool in the hand would do to a thing, or null. */
  private toolFor(thing: Thing): string | null {
    const { visit, play } = this;
    const { run, experiment, day } = visit;
    const tool = DEED_TOOLS.find(({ name }) => name === play.tool);
    return tool && run && deedOf(tool.name, thing, run.state, experiment, day) ? tool.words : null;
  }
}
