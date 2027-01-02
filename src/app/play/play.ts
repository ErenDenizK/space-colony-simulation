/**
 * What a visitor holds in their hands while they play: the thing that they have chosen, the tool
 * that they have picked up, and the way of seeing. It says where all of that is on the screen, for
 * every picture anew, so that a page can stand beside a thing while the eye moves.
 */

import { Vector3 } from 'three';
import type { Question } from '../../core/colony/questions.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import type { Answering, Asked, Pointer } from '../../view/asking.ts';
import type { Visit } from '../visit.ts';
import { cameOf } from './came-of.ts';
import { commandsFor, type Command } from './commands.ts';
import { Eye } from './eye.ts';
import {
  DEED_TOOLS,
  deedOf,
  toolsOn,
  toolsOnto,
  type DeedName,
  type DeedTool,
  type SightKind,
} from './tools.ts';
import { cardOf, isSame, thingOf, type Card, type Thing } from './things.ts';

/** A place on the screen, in pixels. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  /** Height of the thing on the screen, so that nothing has to lie on it. */
  readonly height: number;
  /** Whether it is in the picture, and not beside it or behind the eye. */
  readonly isSeen: boolean;
}

/** Something that the picked up tool can be used on. */
export interface Target extends Spot {
  readonly thing: Thing;
}

/** How many things are marked at once for a tool. More would hide the town. */
const MOST_TARGETS = 40;
/** Days for which a deed is told at the thing that it was done to, with the ways to undo it. */
export const FRESH_DAYS = 3 * DAYS_PER_YEAR;
/** Height of the picture around a stone that the eye goes to, in meters. */
const STONE_VIEW = 14;
/** Distance to a point of the sky, in meters. Any will do that no head can walk around. */
const SKY_AWAY = 20_000;
/** Height of a window of a home, in meters. */
const WINDOW_HEIGHT = 1.2;

export class Play {
  readonly visit: Visit;
  readonly eye: Eye;
  /** What the visitor has chosen, or null. */
  thing: Thing | null = null;
  /** In which of two futures it stands. */
  future = 0;
  /** What there is to say about it on the shown day. */
  card: Card | null = null;
  /** Whether it is somebody on the bench, with whom the eye cannot go along. */
  isSitting = false;
  /** What can be done to it. */
  commands: readonly Command[] = [];
  /** The things through which somebody has come to this one, the first one first. */
  private trail: { thing: Thing; future: number }[] = [];
  /** What is being done at this moment, while the years after it are worked out. */
  doing: Question | null = null;
  /** What was done last, and to what. */
  private last: { question: Question; thing: Thing | null; did: string } | null = null;
  tool: DeedName | null = null;
  sight: SightKind | null = null;
  /** Whether the years stand still only because somebody looks at a thing. */
  private holds = false;
  /** Where the chosen thing stands in the world: its foot, and its height. */
  private place: { foot: Vector3; height: number } | null = null;
  private targets: { thing: Thing; foot: Vector3; height: number }[] = [];
  private targetsOn = '';
  /** Runs when anything but a place on the screen has changed. */
  private readonly changed: () => void;

  constructor(visit: Visit, changed: () => void) {
    this.visit = visit;
    this.eye = new Eye(visit);
    this.changed = changed;
  }

  // -------------------------------------------------------------------------
  // Choosing

  /** Whether something under a pointer can be chosen, or used with the tool. */
  isOver(pointer: Pointer): boolean {
    return this.visit.meantBy(pointer, false) !== null;
  }

  /** Chooses what lies under a pointer, uses the tool on it, or lets go where nothing is. */
  pick(pointer: Pointer): void {
    const { visit } = this;
    if (!visit.run || !visit.worldReady) return;
    const found = visit.meantBy(pointer, false);
    if (!found) {
      if (this.tool) this.hold(null);
      else this.letGo();
      return;
    }
    if (this.tool && this.use(this.tool, thingOf(found.asked))) return;
    this.wait();
    // Whoever stands outside gets the errand of this very day, which may be somebody else's.
    const now = visit.meantBy(pointer, true) ?? found;
    this.choose(thingOf(now.asked), now.future, pointer);
  }

  /** Chooses a thing, wherever it is. `near` tells several pieces of one thing apart. */
  choose(thing: Thing, future = 0, near: Pointer | null = null): void {
    this.trail = [];
    this.turnTo(thing, future, near);
  }

  /** Goes on from the chosen thing to one that belongs to it, and remembers the way back. */
  goOn(thing: Thing): void {
    if (this.thing) this.trail.push({ thing: this.thing, future: this.future });
    this.turnTo(thing, this.future, null);
  }

  /** Where `goBack` leads to, or null for whoever has come from nowhere. */
  get before(): Thing | null {
    return this.trail.at(-1)?.thing ?? null;
  }

  goBack(): void {
    const last = this.trail.pop();
    if (last) this.turnTo(last.thing, last.future, null);
  }

  private turnTo(thing: Thing, future: number, near: Pointer | null): void {
    this.wait();
    this.thing = thing;
    this.future = future;
    this.place = this.find(thing, near);
    this.refresh();
  }

  /** Chooses nothing. Years that waited only for the reader go on. */
  letGo(): void {
    if (!this.thing) return;
    this.thing = null;
    this.place = null;
    this.trail = [];
    this.refresh();
    const { visit, holds } = this;
    this.holds = false;
    if (holds && !visit.playing && visit.run) visit.togglePlay();
  }

  private wait(): void {
    const { visit } = this;
    if (visit.playing) {
      this.holds = true;
      visit.stopYears();
      visit.view.playing = false;
    }
  }

  /** Has to run whenever the day, the colony, or the future has changed. */
  refresh(): void {
    const { visit, thing } = this;
    const { run, other, day } = visit;
    if (visit.playing) this.holds = false;
    const state = this.future === 1 ? other?.state : run?.state;
    // While the days pass, nobody could read what somebody is out for at one hour of one of them.
    const asked = thing?.kind === 'person' ? this.askedOf(thing) : null;
    this.isSitting = asked?.kind === 'sitters';
    this.card =
      thing && state ? cardOf(thing, state, visit.facts, day, visit.playing ? null : asked) : null;
    if (thing && !this.card) {
      this.thing = null;
      this.place = null;
    }
    // While a deed is worked out, its key stays where it was pressed.
    if (!this.doing) this.commands = this.commandsNow();
    if (this.tool && !this.isUsable(this.tool)) this.tool = null;
    this.changed();
  }

  private commandsNow(): readonly Command[] {
    const { visit, thing } = this;
    const { run, other, day } = visit;
    const mayAct = run && !other && !visit.followed && !visit.shared && !visit.running;
    return mayAct && thing ? commandsFor(thing, run.state, visit.experiment, day) : [];
  }

  /** What a person does in the picture at this hour, or null while they are not outside. */
  private askedOf(thing: Thing): Asked | null {
    const things = this.visit.view.thingsOf(this.future);
    return things.find((one) => this.isPieceOf(one, thing))?.asked ?? null;
  }

  // -------------------------------------------------------------------------
  // Tools

  /** The tools that could do something on the shown day. */
  get tools(): DeedTool[] {
    const { run, other, followed, shared, day, experiment } = this.visit;
    return !run || other || followed || shared ? [] : toolsOn(run.state, experiment, day);
  }

  private isUsable(tool: DeedName): boolean {
    return this.tools.some(({ name }) => name === tool);
  }

  /** Picks up a tool, or puts it back. One that needs no aim is used by `use`. */
  hold(name: DeedName | null): void {
    this.tool = name;
    this.targetsOn = '';
    if (name) {
      this.wait();
      this.thing = null;
      this.place = null;
    }
    this.refresh();
    this.visit.redraw();
  }

  /** Does something to the colony, on a thing if the tool needs one. Returns whether it could. */
  use(name: DeedName, thing: Thing | null = this.thing): boolean {
    const { run, experiment, day } = this.visit;
    const tool = DEED_TOOLS.find((one) => one.name === name)!;
    const question = run && deedOf(name, thing, run.state, experiment, day);
    if (!question) return false;
    this.tool = null;
    // What was done to one thing is told beside it. What happens to all of them has no place.
    if (tool.aims && thing) this.choose(thing);
    void this.do({ question, did: tool.did }, tool.aims ? thing : null);
    return true;
  }

  /**
   * Steps in, on this day. Once the years after it are worked out, the day on which it happens is
   * shown, and time goes on from there, so that what comes of it can be seen.
   */
  async do(
    { question, did }: Pick<Command, 'question' | 'did'>,
    thing = this.thing,
  ): Promise<void> {
    const { visit } = this;
    if (this.doing || visit.running) return;
    this.doing = question;
    try {
      await visit.stepIn(question);
    } finally {
      this.doing = null;
    }
    if (visit.run?.deeds.at(-1) === question) {
      this.last = { question, thing, did };
      visit.jumpTo(Math.max(visit.day, question.intervention.day));
      visit.togglePlay();
    }
    this.refresh();
  }

  /** What was done to the chosen thing a short time ago, and what came of it, or null. */
  get done(): { readonly question: Question; readonly text: string } | null {
    const { last, thing, visit } = this;
    const { run, other, followed, day } = visit;
    if (!last?.thing || !isSame(last.thing, thing) || other || followed) return null;
    const { question, did } = last;
    const isLast = run?.deeds.at(-1) === question;
    if (!run || !isLast || day < question.day || day >= question.day + FRESH_DAYS) return null;
    return { question, text: `${did} ${cameOf(run.state, question, day)}`.trim() };
  }

  see(eye: SightKind | null): void {
    this.sight = eye;
    this.visit.view.setEye(eye);
    this.visit.redraw();
    this.changed();
  }

  // -------------------------------------------------------------------------
  // Where things are on the screen

  /** Where the chosen thing stands on the screen now, or null if it has no place in the picture. */
  spot(): Spot | null {
    if (this.thing?.kind === 'person') this.place = this.find(this.thing, null) ?? this.place;
    return this.place && this.project(this.place.foot, this.place.height);
  }

  /**
   * The direction in which the chosen thing lies, seen from the middle of the picture: right and
   * down, as a vector of length 1. It holds as well for what is behind the eye. Null if the thing
   * has no place here.
   */
  wayTo(): { x: number; y: number } | null {
    if (!this.place) return null;
    const { camera } = this.visit.view.stage;
    const { x, y } = this.place.foot.clone().applyMatrix4(camera.matrixWorldInverse);
    const length = Math.hypot(x, y) || 1;
    return { x: x / length, y: -y / length };
  }

  /** Brings the eye back to the chosen thing. */
  goThere(): void {
    const { thing, place, visit } = this;
    if (!thing || !place) return;
    const { x, z } = place.foot;
    if (thing.kind === 'stone' || thing.kind === 'remain')
      visit.view.camera.goTo({ x, z, size: STONE_VIEW });
    else this.eye.goToThing(thing);
    visit.redraw();
  }

  /** Everything that the tool in the hand can be used on, and that is in the picture. */
  marks(): Target[] {
    const { tool, visit } = this;
    const { run, day, experiment } = visit;
    if (!tool || !run) return [];
    const key = `${tool} ${day}`;
    if (key !== this.targetsOn) {
      this.targetsOn = key;
      const seen = new Set<number>();
      this.targets = [];
      for (const one of visit.view.thingsOf()) {
        if (one.asked.kind !== 'structure' || seen.has(one.asked.structure)) continue;
        seen.add(one.asked.structure);
        const thing = thingOf(one.asked);
        const structure = run.state.structures[one.asked.structure]!;
        if (toolsOnto(structure, run.state, experiment, day).has(tool))
          this.targets.push({ thing, foot: new Vector3(one.x, one.y, one.z), height: one.size[1] });
      }
    }
    return this.targets
      .map(({ thing, foot, height }) => ({ thing, ...this.project(foot, height) }))
      .filter(({ isSeen }) => isSeen)
      .sort((a, b) => b.height - a.height)
      .slice(0, MOST_TARGETS);
  }

  private find(thing: Thing, near: Pointer | null): { foot: Vector3; height: number } | null {
    const { view } = this.visit;
    const { camera } = view.stage;
    if (thing.kind === 'sky') {
      const [x, y] = near
        ? [(near.x / near.width) * 2 - 1, 1 - (near.y / near.height) * 2]
        : [0, 0.6];
      const ahead = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
      return { foot: ahead.multiplyScalar(SKY_AWAY).add(camera.position), height: 0 };
    }
    let best: { foot: Vector3; height: number } | null = null;
    let least = Infinity;
    for (const one of view.thingsOf(this.future)) {
      if (!this.isPieceOf(one, thing)) continue;
      const foot = new Vector3(one.x, one.y, one.z);
      const { x, y } = this.project(foot, one.size[1]);
      const away = near ? Math.hypot(x - near.x, y - near.y) : foot.distanceTo(camera.position);
      if (away >= least) continue;
      least = away;
      best = { foot, height: one.size[1] };
    }
    // Somebody who is not outside is at home. The eye goes to their window, and so near to it, the
    // middle of a row of houses may lie far outside of the picture.
    if (!best && thing.kind === 'person') {
      const window = view.windowOf(thing.person);
      if (window) {
        window.y -= WINDOW_HEIGHT / 2;
        return { foot: window, height: WINDOW_HEIGHT };
      }
      const { run, other, day } = this.visit;
      const state = this.future === 1 ? other?.state : run?.state;
      const house = state?.people[thing.person]?.homes.findLast((home) => home.day <= day)?.house;
      if (house != null) return this.find({ kind: 'structure', structure: house }, near);
    }
    return best;
  }

  private isPieceOf({ asked }: Answering, thing: Thing): boolean {
    if (asked.kind === 'sitters')
      return thing.kind === 'person' && asked.people.includes(thing.person);
    return isSame(thingOf(asked), thing);
  }

  /** The top of a thing on the screen, and how tall it looks. */
  private project(foot: Vector3, height: number): Spot {
    const { camera } = this.visit.view.stage;
    const at = (point: Vector3): Vector3 => point.clone().project(camera);
    const bottom = at(foot);
    const top = at(new Vector3(foot.x, foot.y + height, foot.z));
    const isAhead =
      foot.clone().sub(camera.position).dot(camera.getWorldDirection(new Vector3())) > 0;
    const x = ((top.x + 1) / 2) * innerWidth;
    const y = ((1 - top.y) / 2) * innerHeight;
    return {
      x,
      y,
      height: Math.abs(((top.y - bottom.y) / 2) * innerHeight),
      isSeen: isAhead && x >= 0 && x <= innerWidth && y >= -20 && y <= innerHeight,
    };
  }
}
