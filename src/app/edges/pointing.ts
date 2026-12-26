/**
 * What the mouse rests on in the land: its name, how it is, and a hint of the corners that a click
 * would close around it. So everybody finds out that the land can be touched, and what is there.
 */

import type { Pointer } from '../../view/asking.ts';
import type { Play } from '../play/play.ts';
import { isSame, nameOf, thingOf, type Thing } from '../play/things.ts';
import { DEED_TOOLS, deedOf } from '../play/tools.ts';
import type { Visit } from '../visit.ts';
import type { Marks } from './marks.ts';
import { Outline } from './outline.ts';
import type { Tip } from './tip.ts';

/** Milliseconds between two looks at what lies under the mouse. */
const PAUSE = 40;
/** So many looks in a row have to find the same before it is shown, and before it goes. */
const SURE = 2;
const SURE_OF_NOTHING = 4;

interface Found {
  readonly thing: Thing;
  readonly future: number;
}

export class Pointing {
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly marks: Marks;
  private readonly tip: Tip;
  private readonly outline: Outline;
  private pointer: Pointer | null = null;
  private looked = -Infinity;
  /** What the last looks have found, and how many of them in a row. */
  private seen: Found | null = null;
  private times = 0;
  private shown: Found | null = null;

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
      this.times = 0;
    });
    // Whoever presses, turns the wheel, or goes to a key does not ask any more.
    for (const end of ['pointerleave', 'pointerdown', 'wheel'] as const)
      canvas.addEventListener(end, () => this.letGo(), { passive: true });
  }

  private letGo(): void {
    this.pointer = null;
    this.seen = null;
    this.times = SURE_OF_NOTHING;
    this.shown = null;
  }

  /** Runs for every picture. It looks only until it is sure, and then stays with what it found. */
  advance(now: number): void {
    const { visit } = this;
    const isSure = this.times >= (this.seen ? SURE : SURE_OF_NOTHING);
    if (!isSure && now - this.looked >= PAUSE) {
      this.looked = now;
      this.look();
    }
    if (!visit.run || !visit.worldReady || visit.isTravelling) this.shown = null;
    this.draw();
  }

  private look(): void {
    const { visit, pointer, seen } = this;
    const found = pointer && visit.run && visit.worldReady ? visit.meantBy(pointer, false) : null;
    // The sky is everywhere, so it needs no name.
    const now =
      found && found.asked.kind !== 'sky'
        ? { thing: thingOf(found.asked), future: found.future }
        : null;
    const isSameAsBefore = now ? isSame(now.thing, seen?.thing ?? null) : seen === null;
    this.times = isSameAsBefore ? this.times + 1 : 1;
    this.seen = now;
    if (this.times >= (now ? SURE : SURE_OF_NOTHING)) this.shown = now;
  }

  private draw(): void {
    const { visit, play, marks, tip, shown, pointer } = this;
    const state = shown?.future === 1 ? visit.other?.state : visit.run?.state;
    const isChosen = shown !== null && isSame(shown.thing, play.thing);
    const name = shown && state && !isChosen ? nameOf(shown.thing, state, visit.day) : null;
    const box = name && pointer ? this.outline.near(shown!.thing, shown!.future, pointer) : null;
    const tool = box && this.toolFor(shown!.thing);
    marks.hint(shown?.thing ?? null, box, Boolean(tool));
    tip.nameThing(
      name && box ? { words: tool ? `${tool} ${name.title}` : name.title, more: name.state } : null,
      box,
    );
  }

  /** What the tool in the hand would do to a thing, or null. */
  private toolFor(thing: Thing): string | null {
    const { visit, play } = this;
    const { run, experiment, day } = visit;
    const tool = DEED_TOOLS.find(({ name }) => name === play.tool);
    return tool && run && deedOf(tool.name, thing, run.state, experiment, day) ? tool.words : null;
  }
}
