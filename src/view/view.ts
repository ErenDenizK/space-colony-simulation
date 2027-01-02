/** Shows a colony on its planet at one moment: the only door between the app and the picture. */

import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { ColonyState } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../core/planet/physics.ts';
import type { Moment } from '../sound/moment.ts';
import { askAt, type Answering, type Asked, type Pointer } from './asking.ts';
import { Surroundings, type Landmark, type Note } from './company.ts';
import {
  FILM_FROM,
  mixed,
  ViewCamera,
  type CameraTarget,
  type Surroundings as CameraWorld,
  type Wall,
  type Whereabouts,
} from './camera/camera.ts';
import { riseAt, riseOver, STEPS } from './camera/over-roofs.ts';
import {
  apartNow,
  apartOver,
  flowingLook,
  flowOver,
  paceOver,
  turnedLook,
  type Flow,
} from './camera/turning.ts';
import type { EyeKind } from './eyes/eyes.ts';
import {
  beforeStar,
  clearOf,
  descentPose,
  ease,
  restOn,
  uneased,
  type DescentPath,
  type Obstacle,
} from './descent.ts';
import { Hearing } from './heard.ts';
import { gloomAfter } from './lid.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { HOUSES } from './objects/homes.ts';
import type { ErrandKind } from './errands.ts';
import { freeAspect, onCanvas } from './orbit-view.ts';
import { CLOSER_SECONDS, closerPose } from './closer.ts';
import { outwardPose, outwardSeconds, type OutwardPath } from './outward.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import type { Place, Reading } from './reading.ts';
import { LINGERS, RoomAhead } from './room-ahead.ts';
import { atOnce, Work, type Job, type Rank } from './work.ts';
import { ShownColony, type Staged } from './shown.ts';
import { starDirection, trueDirection } from './sky.ts';
import { Stage, type EyePose, type Quality } from './stage.ts';
import type { Survey } from './survey/survey.ts';
import type { Vector } from './terrain.ts';
import type { Town } from './town.ts';
import type { Gone, Outsider } from './traffic.ts';
import { standingPose, type Gaze } from './standing.ts';
import { lookedAt, poseOn, type Tripod } from './tripod.ts';
import { WALKERS_REACH } from './walkers.ts';
import { FlyingStar } from './flying-star.ts';
import { clearDayFrom } from './clear-day.ts';
import { openingClock } from './own-hour.ts';
import { Rains } from './rains.ts';
import { frontOn, noseOf, type DustKind, type FrontMoment } from './dust-front.ts';
import { knownStorms, stormDepthOn, type StormAir, type StormRecord } from './weather.ts';
import type { SiteFrame } from './terrain.ts';
import { groundAt, terrainOf, type WorldData } from './world.ts';

/** Seconds in which the eye turns from one window to another, low between both or from higher up. */
const TURN_SECONDS = { low: 8, high: 5 } as const;
/** Rows of the map in which each look for sound seeks the shore. All of it takes about a second. */
const SHORE_ROWS = 12;
/** Steps of the way down in which the eye looks out for a sharp turn. */
const LOOKS_AHEAD = { step: 0.008, count: 5 } as const;
/** Seconds between two steps of what comes to its end after the years stand still. */
const UNFOLDING_STEP = 0.09;
/** The same where only a little soil still comes to the heap, which nobody may notice. */
const QUIET_STEP = 1;
/** Things that the eye may come close to on its way down. */
const NEVER_IN_THE_WAY: ReadonlySet<Placement['kind']> = new Set([
  'boulder',
  // It belongs to its house, which stands in the way already unless the eye goes there.
  ...(['grown', 'beside', 'remains'] as const),
  ...(['stone', 'spoil-heap', 'mast', 'wind-turbine'] as const),
  ...(['raft', 'raft-link', 'raft-edge', 'watch-spar', 'spar-walk', 'name-plate'] as const),
  'flotsam',
]);
/** Seconds in which the air takes on a storm, or lets go of it. Years pass faster than that. */
const WEATHER_SECONDS = 0.9;
/** Share by which people hurry when it pours on them. */
const HURRIES = 0.4;
/** Luck by which the weather goes where no colony has landed. `tools/stills.ts` draws with the same one. */
const LUCK_OF_NOBODY = 1;
/** How many times faster than in truth the wind carries dust and fog, so that it is seen. */
const WIND_HASTE = 9;
/** How far back up the way the eye goes at least before it turns from one window to another. */
const TURN_BACK = 0.24;
/** Shares of such a turn: when the eye is back up there, when it leaves, and when it is above. */
const TURN = { back: 0.4, from: 0.18, above: 0.5 } as const;
/** Once the eye goes on so far up or down in the middle of a turn, its look has another way. */
const KNOWS_WAY = 0.04;
/** The heap may grow under an eye that turns above it. Least room between both, in meters. */
const OVER_GROUND = 0.3;
/** Place on the way down from which the sea moves. Higher up, waves are smaller than a pixel. */
const SEA_MOVES_FROM = 0.34;
/** Where the eye rests if there is nowhere to stand: near enough to see the town grow. */
const HOVER = 0.46;
/** How far from its middle the camera asks the town what it stands on, in meters. */
const TOWN_REACH = 900;
/** Whoever asks more coarsely than this gets the land without what people did to it, in meters. */
const NEAR_SPACING = 4;
/** Position of the eye from which on people and stones can be told apart. */
const ASKS_FROM = 0.4;

/** The same, but once they are drawn. A wavering hand would else send everybody out anew. */
const LOSES_WALKERS = 0.37;
/** Place up to which rotors turn. They are far larger than people. */
const ROTORS_FROM = 0.2;
/** Height of the picture below which a free eye looks at one home, in meters. */
const SEES_HOMES = 90;
/** How far it moves on before other homes and other people count, in meters. */
const MOVES_ON = 25;
/** A window has to be closer than the one before by this much to take its place, in meters. */
const CLEARLY_CLOSER = 4;
/** Least seconds between two looks at which home is meant. */
const LOOKS_AGAIN = 0.6;
/** How near the middle of the picture a window is that one stands at, in meters. */
const AT_WINDOW = 14;
/**
 * Place on the way about forty meters before the window. Whoever comes back to the film from
 * somewhere else gets there first, and then comes down as everybody does.
 */
const COMES_BACK_AT = 0.7;
/** From here on, the film has come to its window. */
const AT_REST_FROM = 0.99;
/** How far from its place in the film an eye before the window may be to go straight there. */
const STEPS_BACK = 22;

/** What an eye keeps to while it turns from one window to another. Each has a value for every step. */
interface TurnPlan {
  /** How far both looks are apart around the vertical. See `apartOver`. */
  apart: Float32Array | null;
  /** By how much more they are apart now, because the eye has left the way that this was found for. */
  strays: number;
  /** Whether it sets off from the lookout, and how much further on its own way the last one rests. */
  rested: boolean;
  shift: number;
  /** How far it goes up over the roofs between both. */
  rise: Float32Array | null;
  /** Where it looks, without sharp turns, and the place on the way that this was found for. */
  flow: Flow | null;
  way: number;
  /** How fast it goes, from 0 to 1, if it would take so many seconds. */
  pace: Float32Array;
  seconds: number;
}

/** A point on the canvas, as shares of its width and height from the top left corner. */
export interface OnCanvas {
  x: number;
  y: number;
}

/** Something in the town that a tool looks for. */
export interface Wanted {
  /** Without a kind, it is the house that the descent ends at. */
  kind?: ObjectKind;
  /** Which one of that kind, from 0. Negative numbers count from the last one. */
  nth?: number;
  /** Counts only houses whose version has this in its name. */
  like?: string;
  /** The number of its structure in the record, instead of `nth`. */
  id?: number;
  /** Counts only this version. */
  variant?: number;
  /** Counts only what is there on this day. */
  day?: number;
}

/** What is written and drawn over the picture outside, already placed on the canvas. */
export interface SystemChart {
  /** How far out the eye is, from 0 in orbit to 1 at the end. */
  way: number;
  /** Lines that belong together. A line breaks where it passes behind the eye. */
  orbits: OnCanvas[][];
  moonOrbit: OnCanvas[][];
  flown: OnCanvas[][];
  /** Places that words can stand at. */
  notes: (OnCanvas & { id: Note['id'] })[];
  /** Here, a radius is a share of the height. */
  marks: (Omit<Landmark, 'position'> & OnCanvas)[];
}

export class ColonyView {
  readonly stage: Stage;
  /**
   * Days by which the sky is ahead of the town. Where the star never moves, only the neighbors
   * tell one day from the next, so they have a slider of their own.
   */
  skyDays = 0;
  private place: Place | null = null;
  private hearing: { place: Place; ear: Hearing } | null = null;
  /** The star, the giant, home, and the neighbors of this world. */
  private around: Surroundings | null = null;
  /** The colony, and beside it another future of the same one, if two are compared. */
  private colonies: ShownColony[] = [];
  private otherTown: Town | null = null;
  /** A later state of the colony that is read already. */
  private ready: Reading | null = null;
  /** A colony that is read already, and that nobody has seen yet. */
  private begun: { state: ColonyState; growing: boolean; in: (town: Town) => ShownColony } | null =
    null;
  /** Long work between two pictures. Whoever draws them says when, with `work.spend`. */
  readonly work = new Work();
  /** Reads what comes next into the picture. */
  private thinking: Job<unknown> | null = null;
  /** Where the other future begins, as a share of the width of the canvas. */
  split = 0.5;
  /** How far the picture has moved to put the town into its middle, from 0 to 1. */
  centered = 0;
  /** Seconds that the people outside have been walking. */
  private walked = 0;
  private path: DescentPath | null = null;
  /**
   * What the eye turns away from, until it has come to the new window: the way to the one before, or
   * a place where it was when another turn was not over yet.
   */
  private turningFrom: DescentPath | EyePose | null = null;
  private turned = 1;
  /** How fast that goes, which changes softly where the room is not ready. */
  private haste = 1;
  /** The last picture of a turn. */
  private lastOfTurn: EyePose | null = null;
  /** All that is looked for once a turn begins. */
  private turnPlan: TurnPlan | null = null;
  /** Houses that the eye has already been to. */
  private readonly visited = new Set<number>();
  private closeUp = true;
  /** Depth of the storm over each of the futures, as it is shown. */
  private storms: number[] = [];
  /** The showers of those storms. */
  private readonly rains = new Rains();
  /** Storms over a town whose colony has ended, as the longer future tells them. */
  private readonly goesOn = new WeakMap<ColonyState, { after: ColonyState; record: StormRecord }>();
  /**
   * The day of this very moment, for a colony that lives on while somebody looks at it. `setMoment`
   * comes only now and then, and a shower goes on in between. Null for a moment that stands still.
   */
  livesAt: (() => number) | null = null;
  /** Days that the clouds have gone on past the calendar, which waits. Storms and rain wait with it. */
  cloudsAhead = 0;
  /** Seed of the experiment, from which the showers of its storms are drawn. */
  seed = 0;
  /** Whether days pass so fast that nobody could follow a shower. */
  skims = false;
  /** Seconds that the sea has been moving. */
  seaSeconds = 0;
  /**
   * Seconds that somebody has watched the sky. A flash belongs to them, so they go on where the sea is
   * too far away to move and where the day stands still. Else one flash would stay alight for good.
   */
  skySeconds = 0;
  /** Way that the wind has carried the air, in meters. */
  private readonly drift = new Vector3();
  private sinceDrawn = 0;
  private day = 0;
  private clock = 0.8;
  /** Whether the visitor asked for less movement. Then people outside stand still. */
  calm = false;
  /** The eye that a visitor moves by hand. It takes over from the film with any gesture. */
  readonly camera = new ViewCamera();
  /** An eye at one place, and where the free camera was put for it. See `standOn`. */
  private tripod: { eye: Tripod; camera: string } | null = null;
  /** Where the film is on its way. See `position`. */
  private way = 0;
  /** The place on that way from which one sees as much as through the free eye. */
  private handWay = 0;
  private handSize = 0;
  private sinceLooked = 0;
  private walls: readonly Wall[] | null = null;
  /** Whether years pass. The planets in the sky then wait, unless the eye is outside. */
  playing = false;
  private readonly flying = new FlyingStar();
  private readonly room = new RoomAhead();
  private asking: Job<void> | null = null;
  /** Seconds for which somebody has been looking, and how many had passed at the last moment shown. */
  private passed = 0;
  private unfoldedTo = 0;
  /** What stood in the way to the last window. */
  private known: {
    plans: readonly SettlementPlan[];
    home: Placement | null;
    window: Vector3;
    obstacles: readonly Obstacle[];
  } | null = null;
  /** Whether years passed when the people outside were last drawn, and whether they were seen. */
  private shownPlaying = false;
  private shownWalkers = false;
  /** Whether a tool has asked for this moment. It may look at the people outside from anywhere. */
  private isForTool = false;
  /** Whether the eye stands at the lookout. There it rises with the heap below it. */
  resting = false;
  /** Whether that is down among the stones, and not on the heap. */
  private among = false;
  /** Part of the canvas that something else covers, as shares of its width and height. */
  readonly covered = { left: 0, right: 0, top: 0, bottom: 0 };
  /** Moves the planet sideways out of the picture. 1 is far enough to hide it. */
  slide = 0;
  /**
   * Somebody who looks at the place before anybody has landed: where to, and how much of the fall out of orbit
   * is over, from 0 to 1. Null while the film or a hand moves the eye.
   */
  stands: { gaze: Gaze; share: number } | null = null;

  /** `onChange` is called when something new can be drawn although nothing was asked for. */
  constructor(canvas: HTMLCanvasElement, quality: Quality, onChange: () => void = () => {}) {
    this.stage = new Stage(canvas, quality);
    this.stage.onChange = onChange;
    this.camera.spotIn = (x, y) => {
      const { left, right, top, bottom } = this.covered;
      return { x: (x - left) / (1 - left - right), y: (y - top) / (1 - top - bottom) };
    };
  }

  /**
   * 0 in orbit, 1 at the window, -1 where the whole system is in view. While the camera is free, it
   * says from where on the way one would see as much. Setting it gives the eye back to the film.
   */
  get position(): number {
    const { isFree, isReturning } = this.camera;
    return isFree && !isReturning ? this.handWay : this.way;
  }
  set position(place: number) {
    if (this.camera.isFree && !this.camera.isReturning && place !== this.position)
      this.giveBack(place);
    else this.way = place;
  }

  /** Gives a free eye back to the film, at a place of its way or a little before that. */
  giveBack(place = this.position): void {
    if (!this.camera.isFree || this.camera.isReturning) return;
    // The eye flies to where the film is, so the film has to be there first.
    this.way = this.isBeside(place) ? place : Math.min(place, COMES_BACK_AT);
    // A free eye has left the last window, however far the film had come from there.
    this.turnFrom(null);
    this.camera.release();
  }

  /** Whether the free eye is in front of the window already, close to a place of the film. */
  private isBeside(place: number): boolean {
    const { path } = this;
    const eye = this.camera.standsAt;
    if (!path || !eye || place < COMES_BACK_AT) return false;
    const { window, heading } = path;
    const ahead = Math.sin(heading) * (eye.x - window.x) + Math.cos(heading) * (eye.z - window.z);
    return ahead > 1 && eye.distanceTo(descentPose(path, place, 1.6).position) < STEPS_BACK;
  }

  /** Whether the room at the end of the way is there, so that the eye may come close. */
  get isRoomReady(): boolean {
    return this.room.isReady;
  }

  /** Whether the eye is so close before the window that it waits for a room that is not there. */
  private get isComing(): boolean {
    return this.way > LINGERS.from && !this.camera.isFree && !this.isTurningAway;
  }

  /** Asks for whatever the window will show, once the eye may come to it. */
  private askAhead(): void {
    // Two futures share the house, but not who lives there.
    const models = new Set(
      this.colonies.flatMap(({ target, town }) =>
        this.closeUp && target ? town.modelsAt(target.placement) : [],
      ),
    );
    this.asking?.stop();
    this.room.set(models.size > 0 ? this.lead!.house : null, [...models]);
    this.asking = this.work.add({ name: 'room', rank: 'soon', does: this.room.ask() });
  }

  /** With a `survey`, people who build their town themselves build it there. */
  setWorld(planet: Planet, world: WorldData, survey: Survey | null = null): void {
    const facts = derivePlanet(planet.parameters);
    this.place = { planet, facts, world, terrain: terrainOf(world), survey };
    const before = this.position < 0 ? this.around : null;
    this.around = new Surroundings(planet, facts, world.look);
    if (before) this.around.goOnFrom(before);
    this.begun = null;
    this.thinking?.stop();
    this.skyDays = 0;
    this.around.setMoment(this.day, this.clock);
    this.stage.setWorld(world, survey !== null);
    this.stage.setPlanet(planet, facts);
    this.stage.setStar(starDirection(planet.parameters, facts, this.clock));
    this.clearRun();
    this.camera.setWorld(this.cameraWorld());
  }

  /** Hands over the air that storms bring to this planet. It may come some time after the world. */
  setStormAir(planet: Planet, storms: StormAir): boolean {
    if (this.place?.planet !== planet) return false;
    this.stage.setStormAir(storms);
    this.storms = [];
    return true;
  }

  /** The axes of the place around which this world is drawn, or null before there is one. */
  get frame(): SiteFrame | null {
    return this.place?.world.frame ?? null;
  }

  /** Takes the settlement away, because nobody has settled under these conditions. */
  clearRun(): void {
    for (const colony of this.colonies) colony.dispose();
    this.colonies = [];
    this.ready = null;
    this.among = false;
    this.around?.setColony(null);
    this.storms = [];
    this.stage.setStorm(this.stage.town, 0);
    this.turnFrom(null);
    this.visited.clear();
    for (const town of [this.stage.town, this.otherTown]) {
      town?.clear();
      if (!town) continue;
      this.stage.setRain(town, null);
      this.calmFront(town);
    }
    this.updatePath();
  }

  /** Shows the settlement of a finished run, and beside it another future of it, if there is one. */
  setRun(state: ColonyState, other: ColonyState | null = null): void {
    const { place } = this;
    if (!place) throw new Error('Set a world first.');
    // The colony that is already there keeps its place, its window, and the way down to it.
    const known = this.colonies.find((colony) => colony.state === state);
    if (!known) {
      this.thinking?.stop();
      this.visited.clear();
      this.among = false;
    }
    for (const colony of this.colonies) if (colony !== known) colony.dispose();
    this.colonies = [known ?? this.newColony(place, this.stage.town, state, false)];
    if (other) {
      this.otherTown ??= this.stage.addTown();
      this.colonies.push(this.newColony(place, this.otherTown, other, false));
    } else this.leaveOther();
    this.around?.setColony(state);
    this.storms.length = Math.min(this.storms.length, known ? 1 : 0);
  }

  /** Empties the place where another future stood, and takes its weather away. */
  private leaveOther(): void {
    if (!this.otherTown) return;
    this.otherTown.clear();
    this.stage.setRain(this.otherTown, null);
    this.calmFront(this.otherTown);
  }

  /**
   * Reads a later state of the colony in the picture, so that `grow` has nothing left to do. Where
   * something was built, that takes several times as long as a picture, so it comes in pieces.
   */
  async prepare(state: ColonyState): Promise<void> {
    const [colony] = this.colonies;
    if (!colony) return this.begin(state, true);
    this.ready = await this.think('later state', 'soon', colony.read(state));
  }

  /**
   * Reads a colony that has nothing to do with the one in the picture, so that `setRun` has nothing
   * left to do, or `grow` with `growing`. Until these are called, nothing in the picture changes.
   */
  async begin(state: ColonyState, growing = false): Promise<void> {
    const { place } = this;
    if (!place) return;
    const put = await this.think('layout', 'now', ShownColony.begin(place, state, growing));
    if (put) this.begun = { state, growing, in: put };
  }

  /** Lets some work go on between pictures. Null if the scene that it is for has gone meanwhile. */
  private think<T>(name: string, rank: Rank, does: Generator<void, T>): Promise<T | null> {
    // Only the last thing that somebody has asked for will be shown.
    this.thinking?.stop();
    const job = this.work.add({ name, rank, does });
    this.thinking = job;
    // Whoever keeps what is done keeps the world that it was about, and that is up to 50 MB.
    const forget = (): void => {
      if (this.thinking === job) this.thinking = null;
    };
    job.done.then(forget, forget);
    return job.done;
  }

  /** The colony that was read before, or one that is read at once. */
  private newColony(place: Place, town: Town, state: ColonyState, growing: boolean): ShownColony {
    const { begun } = this;
    this.begun = null;
    return begun?.state === state && begun.growing === growing
      ? begun.in(town)
      : new ShownColony(place, town, state, growing);
  }

  /**
   * Shows a colony that still lives, as far as it has come. Called again with a later state of it,
   * the eye stays where it is, and everything goes on from where it was. Follows with the next
   * `setMoment`.
   */
  grow(state: ColonyState): void {
    const { place, ready } = this;
    if (!place) throw new Error('Set a world first.');
    const [known, ...others] = this.colonies;
    this.ready = null;
    if (known) {
      for (const other of others) other.dispose();
      if (others.length > 0) this.leaveOther();
      known.grow(ready?.state === state ? ready : atOnce(known.read(state)));
      this.colonies = [known];
    } else {
      this.visited.clear();
      this.storms.length = 0;
      this.colonies = [this.newColony(place, this.stage.town, state, true)];
    }
    this.around?.setColony(state);
  }

  /**
   * Opens another way of seeing the same scene, or goes back to the ordinary one with null. The
   * picture changes over while `advance` lets seconds pass, or at once with `now`.
   */
  setEye(kind: EyeKind | null, now = false): void {
    this.stage.eyes.set(kind, now);
  }

  /** Whether the eye that somebody has opened still waits for its programs. Until then, the picture stays. */
  get isEyePreparing(): boolean {
    return this.stage.eyes.isPreparing;
  }

  /**
   * Resolves when the first picture of this planet can be drawn. The stage draws the weather for it by
   * itself, and has to be told which, because no picture is drawn while a still one covers the page.
   */
  prepared(): Promise<void> {
    this.blowClouds(0);
    return this.stage.ready();
  }

  /** Moves to a day of the run and an hour of the day, from 0 at midnight to 1. */
  setMoment(day: number, clock: number): void {
    this.day = day;
    this.clock = clock;
    if (!this.place) return;
    this.stage.setStar(starDirection(this.place.planet.parameters, this.place.facts, clock));
    this.refresh();
  }

  /**
   * Moves only the light on, for an eye that is far away. Shadows, lamps, and people follow with the
   * next `setMoment`, because drawing them anew costs far more than turning the light.
   */
  setLight(clock: number): void {
    if (!this.place) return;
    this.clock = clock;
    this.stage.setStar(starDirection(this.place.planet.parameters, this.place.facts, clock), false);
  }

  /** Whether it gets dark when a giant stands before the star. */
  setEclipses(hasEclipses: boolean): void {
    if (this.around) this.around.hasEclipses = hasEclipses;
  }

  /** The town as one sees it from its lookout, or null without one. See `ShownColony.outlook`. */
  get outlook(): ReturnType<ShownColony['outlook']> {
    return this.colonies[0]?.outlook() ?? null;
  }

  /**
   * For tools: puts things beside the town to look at them, and tells everything that moves how
   * many seconds have gone by. Follows with the next `setMoment`.
   */
  showBeside(things: readonly Staged[], seconds = this.walked): void {
    this.walked = seconds;
    this.isForTool = true;
    for (const colony of this.colonies) Object.assign(colony, { beside: things, isExact: true });
  }

  /** Moves only the planets to a day. It costs so little that every picture can have its own. */
  setSky(day: number): void {
    this.day = day;
  }

  /** Whether clouds pass over this world, so that its light changes even under a star that stands still. */
  get hasWeather(): boolean {
    return !!this.place?.world.clouds;
  }

  /** Days in which every neighbor in this sky comes by, or 0 where the star moves. */
  get skyLength(): number {
    const { place, around } = this;
    if (!place?.planet.parameters.tidallyLocked || !around) return 0;
    return around.passingDays;
  }

  /** Distance to home at this moment, or null where nobody comes from. */
  get homeAu(): number | null {
    return this.around?.homeAu ?? null;
  }

  /** The future in which more windows are lit. The eye goes to one of its homes. */
  private get lead(): ShownColony | null {
    return this.colonies.reduce<ShownColony | null>(
      (best, one) => (best && best.litHomes > one.litHomes ? best : one),
      null,
    );
  }

  /**
   * For tools, before a picture: the lamps of its moment burn at once, whatever burned in the one before. Time
   * may have passed since `showBeside`, and after that the lamps would follow the day as on the page.
   */
  settleLamps(): void {
    this.followGloom(true);
  }

  /**
   * Lets people switch on their lamps where the day has become dark, and off again. They stay as they are until
   * that has clearly changed, unless it is `atOnce`.
   */
  private followGloom(atOnce = this.isForTool): void {
    const [first] = this.colonies;
    if (!first) return;
    const gloom = gloomAfter(atOnce ? null : first.gloom, this.stage.gloom);
    if (this.colonies.every((colony) => colony.gloom === gloom)) return;
    for (const colony of this.colonies) colony.gloom = gloom;
    this.refresh();
  }

  private refresh(): void {
    const { colonies } = this;
    this.walls = null;
    this.shownPlaying = this.playing;
    this.shownWalkers = this.areWalkersSeen;
    if (colonies.length === 0) return;
    this.unfoldedTo = this.passed;
    for (const colony of colonies) colony.moveTo(this.day, this.clock, this.passed, this.playing);
    this.keepUp();
    this.leaveFloor();
    if (colonies.some(({ target }) => target === null)) this.aim();
    const { walked, playing, calm, isForTool: exact } = this;
    const watch = { walked, seen: this.areWalkersSeen, exact, playing, calm };
    for (const colony of colonies) colony.appear(this.closeUp, watch);
    this.askAhead();
    this.updatePath();
  }

  /** When whoever is followed moves to another house, the eye turns there. */
  private keepUp(): void {
    const [colony, other] = this.colonies;
    const house = colony?.followedHouse ?? null;
    if (!colony || other || house === null || house === colony.house) return;
    const row = colony.rowOf(house);
    if (row === null) return;
    const before = colony.target ? this.leftBehind : null;
    this.leaveWindows(before !== null);
    colony.target = { placement: row, slot: 0 };
    if (before) this.turnFrom(before);
  }

  /** What the film turns away from when its window changes. A free eye is on no way of it. */
  private get leftBehind(): DescentPath | EyePose | null {
    const { isFree, isReturning } = this.camera;
    if ((isFree && !isReturning) || this.position <= 0.02) return null;
    return (this.turningFrom && this.lastOfTurn) ?? this.path;
  }

  /** Whether the eye still goes over from one window to another. */
  get isTurning(): boolean {
    return this.turned < 1;
  }

  /** Whether the eye is still nearer to the last window than to the new one. */
  get isTurningAway(): boolean {
    return this.turned < TURN.above;
  }

  /** Keeps the rooms as they are that the eye turns away from, while it is close to them. */
  private leaveWindows(isTurning: boolean): void {
    const isClose = isTurning && this.way > COMES_BACK_AT;
    // Whoever changes their mind on the way is still before the first window.
    if (isClose && this.isTurningAway && this.colonies.some(({ isLeaving }) => isLeaving)) return;
    for (const colony of this.colonies) colony.leave(isClose ? colony.target : null);
  }

  private turnFrom(before: DescentPath | EyePose | null): void {
    this.turningFrom = before;
    this.turned = before ? 0 : 1;
    this.haste = 1;
    this.turnPlan = null;
    this.lastOfTurn = null;
    if (!before) for (const colony of this.colonies) colony.arrive();
    // At the end of a turn, the last window is behind the eye already.
    if (!before && this.colonies.some(({ isLeaving }) => isLeaving)) this.leaveWindows(false);
  }

  /** From high above, people outside are too small to be seen. */
  private get areWalkersSeen(): boolean {
    return this.position > (this.shownWalkers ? LOSES_WALKERS : ASKS_FROM);
  }

  /** Whether the eye is at the window that the page tells about, or could go straight down to it. */
  get isAtWindow(): boolean {
    const { focus } = this.camera;
    const window = this.lead?.window;
    return !focus || (!!window && focus.distanceTo(window) < AT_WINDOW);
  }

  /** Whether the eye has come to rest at a window, by itself or by hand, and could see its door. */
  private get restsAtWindow(): boolean {
    const { camera } = this;
    if (!this.closeUp || this.playing || this.isTurning) return false;
    if (!camera.isFree) return this.position >= AT_REST_FROM;
    return camera.isAtRest && this.isAtWindow && camera.at.size <= SEES_HOMES;
  }

  /** Whether somebody has left home, or null. See `ShownColony.goneOut`. */
  goneOut(person: number): Pick<Gone, 'homeward'> | null {
    return this.colonies[0]?.goneOut(person) ?? null;
  }

  /**
   * Lets the home that a visitor has come to be the one that the page tells about, and draws people
   * around it. Returns whether that has changed.
   */
  private lookAround(seconds: number): boolean {
    this.sinceLooked += seconds;
    const { focus: held, at, returned } = this.camera;
    // From here on, the people at the window count again, and not those around the last place.
    const focus = returned < FILM_FROM ? held : null;
    const wasNear = this.colonies.some(({ near }) => near !== null);
    if (!focus) {
      for (const colony of this.colonies) colony.near = null;
      return wasNear;
    }
    // While the hand moves, nobody can look at anybody, and this costs a moment.
    if (this.sinceLooked < LOOKS_AGAIN || !(at.followed || this.camera.isAtRest)) return false;
    this.sinceLooked = 0;
    let isElsewhere = false;
    for (const colony of this.colonies) {
      const { near } = colony;
      if (near && Math.hypot(near.x - focus.x, near.z - focus.z) < MOVES_ON) continue;
      colony.near = { x: focus.x, z: focus.z };
      isElsewhere = true;
    }
    const [colony, other] = this.colonies;
    if (!colony || other || colony.isFollowing || at.size > SEES_HOMES) return isElsewhere;
    const found = colony.windowNear(focus);
    if (!found || found.placement === colony.target?.placement) return isElsewhere;
    const away = (window: Vector3 | null): number => window?.distanceTo(focus) ?? Infinity;
    if (away(colony.town.windowPosition(found)) > away(colony.window) - CLEARLY_CLOSER)
      return isElsewhere;
    colony.target = found;
    return true;
  }

  /** Where people have taken a house apart, there is no window any more. The eye turns to another. */
  private leaveFloor(): void {
    if (!this.colonies.some((colony) => colony.hasLostTarget)) return;
    const before = this.leftBehind;
    for (const colony of this.colonies) colony.target = null;
    if (!before) return;
    this.turnFrom(before);
  }

  /**
   * Stays at the window of one person through all homes and years, or lets go of them. `isMoving` if
   * `setMoment` comes at once, because bringing a large town up to date twice takes twice as long.
   */
  follow(person: number | null, isMoving = false): void {
    this.colonies[0]?.follow(person, this.closeUp && this.way > COMES_BACK_AT);
    if (!isMoving) this.refresh();
  }

  /** Keeps in to whose window the way down leads, or nobody. See `ShownColony.host`. */
  expect(host: number | null): void {
    const [colony] = this.colonies;
    if (colony) colony.host = host;
  }

  /** Whether nobody can look into the home of this person now, because cloth hangs around it. */
  isHidden(person: number): boolean {
    return this.colonies[0]?.isHidden(person) ?? false;
  }

  /** Whether a house stands in every future that is shown. */
  private readonly inAll = (house: number): boolean =>
    this.colonies.every((colony) => colony.rowOf(house) !== null);

  /** Points the way down at one window, which has to stand in every future that is shown. */
  private aim(): void {
    const { inAll } = this;
    // A window that the eye already goes to stays the one, even if another future joins it.
    let from = this.colonies.find((colony) => colony.house !== null && inAll(colony.house));
    let chosen = from?.target ?? null;
    if (!chosen) {
      from = this.lead!;
      chosen = from.chooseTarget(this.visited, inAll);
    }
    const house = chosen && from!.plan.placements[chosen.placement]!.structure;
    for (const colony of this.colonies) {
      const row = house === null ? null : colony.rowOf(house);
      colony.target = chosen && row !== null ? { placement: row, slot: chosen.slot } : null;
    }
  }

  /** Radius of the planet in the picture, in meters. */
  get radius(): number {
    return this.place?.world.look.radius ?? 1;
  }

  /**
   * Which side of a planet the picture shows: the direction from its middle to the settlement, along
   * the planet's own axes, and how far the clouds have turned around it, in radians. Undefined as long
   * as another planet is in the picture.
   */
  sideOf(planet: Planet): { site: Vector; cloudTurn: number } | undefined {
    if (this.place?.planet !== planet) return undefined;
    const { frame } = this.place.world;
    return { site: frame.up, cloudTurn: 0 };
  }

  /** Homes with a lit front window at this moment. */
  get litHomes(): number {
    return this.lead?.litHomes ?? 0;
  }

  /** Where something stands, for tools. */
  placeOf({ kind, nth = 0, like = '', id, variant, day }: Wanted): Placement | undefined {
    const { lead } = this;
    if (kind)
      return lead?.plan.placements
        .filter((p) => p.kind === kind && (HOUSES[p.variant] ?? '').includes(like))
        .filter(({ structure }) => id === undefined || structure === id)
        .filter((p) => variant === undefined || p.variant === variant)
        .filter(
          ({ from = 0, until = Infinity }) => day === undefined || (from <= day && day < until),
        )
        .at(id === undefined ? nth : 0);
    return lead?.target ? lead.plan.placements[lead.target.placement] : undefined;
  }

  /** The land, and everything that stands on it now, for tools that look for places. */
  get site(): { place: Place; standing: Answering[] } | null {
    const { place, lead } = this;
    return place && lead && { place, standing: lead.answering() };
  }

  /** Somebody who is outside for this just now, as they were last drawn. */
  outsideFor(kind: ErrandKind): Outsider | undefined {
    return this.lead?.outside.find(({ errand }) => errand?.kind === kind);
  }

  /**
   * Who lives behind the window that the descent ends at, or lived there last, in each of the
   * futures that are shown.
   */
  get residents(): { resident: number | null; last: number | null }[] {
    return this.colonies.map(({ resident, lastResident }) => ({ resident, last: lastResident }));
  }

  /** What stands in the way to a window. It is looked for again only where something else stands. */
  private obstaclesTo(window: Vector3, home: Placement | null): readonly Obstacle[] {
    const { known, colonies } = this;
    if (this.place!.world.look.cloudWorld) return [];
    const plans = colonies.map(({ plan }) => plan);
    if (
      known?.home === home &&
      known.window.equals(window) &&
      known.plans.length === plans.length &&
      known.plans.every((plan, i) => plan === plans[i])
    )
      return known.obstacles;
    const obstacles = plans
      .flatMap(({ placements }) => placements)
      .filter(
        (p) =>
          !NEVER_IN_THE_WAY.has(p.kind) &&
          !(p.structure === home?.structure && p.kind === 'house') &&
          Math.hypot(p.x - window.x, p.z - window.z) <= 900,
      )
      .map((p): Obstacle => {
        const { width, depth, height } = objectModel(p.kind, p.variant);
        // The ship comes and goes, so the eye always leaves it room.
        return { x: p.x, z: p.z, radius: Math.max(width, depth) * 0.5, top: p.y + height };
      });
    this.known = { plans, home, window: window.clone(), obstacles };
    return obstacles;
  }

  private updatePath(): void {
    const { place, lead } = this;
    if (!place) {
      this.path = null;
      return;
    }
    const { world, terrain, facts, planet } = place;
    const placement = lead?.target ? lead.plan.placements[lead.target.placement]! : null;
    const window = lead?.window ?? new Vector3(0, 2, 0);
    const heading = placement ? placement.heading : world.front;
    const star = starDirection(planet.parameters, facts, this.clock);
    let orbitHeading = heading + 0.5;
    if (facts.star) {
      // Keep the lit side at the left or right edge, whichever is closer to the window's side.
      const toStar = Math.atan2(star.x, star.z);
      const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
      const left = wrap(toStar - 1.75 - heading);
      const right = wrap(toStar + 1.75 - heading);
      orbitHeading = heading + (Math.abs(left) < Math.abs(right) ? left : right);
    }
    const obstacles = this.obstaclesTo(window, placement);
    const [first] = this.colonies;
    // Beside another future, both heaps lie at one place, and the eye stands on the higher one.
    const heap = Math.max(...this.colonies.map((colony) => colony.heap));
    // Once nobody is left, there is nobody on the bench either. The eye goes down to the stones, and
    // a floating town has none.
    const among = this.colonies.length === 1 && first!.deserted && !first!.plan.watch;
    const stand = first?.lookout(heap, among);
    const bend = lead?.target ? lead.bendTo(lead.target.placement) : null;
    const ring =
      world.look.cloudWorld && facts.star && stand ? beforeStar(star, stand, window) : null;
    const before = among === this.among ? null : this.leftBehind;
    if (before) this.turnFrom(before);
    this.among = among;
    // Among the stones, one looks at them and not at the sky.
    const sky = among ? null : this.around?.sky;
    this.path = clearOf(obstacles, {
      ...(stand ? { stand: { ...stand, ...(sky ? { sky } : {}) } } : {}),
      window,
      heading,
      orbitHeading,
      radius: world.look.radius,
      airTop: world.look.airTop,
      floating: world.look.cloudWorld,
      ...(bend ? { bend } : {}),
      ...(ring ? { ring } : {}),
      ...(this.around?.rise ? { rise: this.around.rise } : {}),
      ground: (x, z) => groundAt(world, terrain, x, z),
    });
  }

  /**
   * Lets the descent end at whichever window suits this moment best. The eye turns
   * there within a few seconds, wherever it is. With `another`, it leaves the window it knows.
   */
  retarget(another = false): void {
    const { lead } = this;
    if (lead?.target) {
      if (another) this.visited.add(lead.house!);
      // Whoever has seen every home starts over.
      if (!lead.hasNew(this.visited, this.inAll)) {
        this.visited.clear();
        if (another) this.visited.add(lead.house!);
      }
    }
    const before = this.leftBehind;
    const house = lead?.house ?? null;
    this.leaveWindows(before !== null);
    for (const colony of this.colonies) colony.target = null;
    this.refresh();
    if (house === null || this.lead?.house !== house) this.turnFrom(before);
    // The best window may be the one that the eye is at already, or on its way to.
    else if (!this.isTurningAway) this.leaveWindows(false);
  }

  /** Whether people stand in the rooms. Set it before the eye goes down, because it takes a moment. */
  set furnished(wanted: boolean) {
    if (wanted === this.closeUp) return;
    this.closeUp = wanted;
    this.refresh();
  }
  get furnished(): boolean {
    return this.closeUp;
  }

  /** Lets seconds pass for the eye and for the people outside. Returns whether anything moved. */
  advance(seconds: number): boolean {
    this.sinceDrawn += seconds;
    this.passed += seconds;
    // Once the years stand still, whatever has begun comes to its end.
    const unfolding = !this.playing && this.colonies.some(({ isUnfolding }) => isUnfolding);
    const step = this.colonies.some(({ isQuiet }) => !isQuiet) ? UNFOLDING_STEP : QUIET_STEP;
    if (unfolding && this.passed - this.unfoldedTo >= step) this.refresh();
    this.isForTool = false;
    const { playing: wait, calm } = this;
    this.keepSky();
    const circling = this.around?.advance(seconds, { wait, follow: this.position < 0, calm });
    if (this.isCloser && !calm) this.stage.causes.advance(seconds);
    const opening = this.stage.eyes.advance(seconds);
    this.camera.calm = calm;
    this.camera.carry(circling ? (this.around?.turnedBy ?? 0) : 0);
    const steered = this.camera.advance(seconds);
    if (this.camera.isFree) this.findPlace();
    const elsewhere = this.lookAround(seconds);
    for (const colony of this.colonies) colony.isWatched = this.restsAtWindow;
    this.room.look(seconds, (model) => this.stage.canShow(model), this.isComing);
    const isFlying = this.flying.advance(this.clock, seconds);
    if (isFlying) this.stage.setShadeBlurred(this.flying.blurred);
    const changing =
      this.weather(1 - Math.exp(-seconds / WEATHER_SECONDS)) ||
      isFlying ||
      circling === true ||
      opening ||
      elsewhere ||
      steered;
    let walking = false;
    if (elsewhere) {
      this.refresh();
      walking = true;
    } else if (
      calm &&
      (wait !== this.shownPlaying || (this.areWalkersSeen && !this.shownWalkers))
    ) {
      // People stand outside again once the years stand still, and leave when they go on. Nobody
      // has kept them up to date while the eye was too high to see them.
      this.refresh();
      walking = true;
    } else if (this.areWalkersSeen && !calm) {
      // Nobody sees a shadow lag by a step, and redrawing all of them takes time.
      const step = Math.floor(this.walked * 7);
      const walked = this.walked + seconds * this.hurry();
      const stepped = Math.floor(walked * 7) > step;
      for (const colony of this.colonies) if (colony.walk(walked, stepped)) walking = true;
      if (walking) this.walked = walked;
    } else if (this.position > ROTORS_FROM && !calm) {
      const walked = this.walked + seconds;
      for (const colony of this.colonies) if (colony.spin(walked)) walking = true;
      if (walking) this.walked = walked;
    }
    // The eye has to be low to see waves move, and ice lies still.
    const raining = this.letRain(seconds);
    // From afar, the next moment of the page is soon enough for them.
    if (!calm) this.skySeconds += Math.min(seconds, 1);
    const flashing = !calm && this.stage.isFlashing(this.livesAt?.() ?? null, this.skySeconds);
    const drifting = !this.calm && this.position > SEA_MOVES_FROM && this.stage.cloudSpeed > 0;
    const heaving =
      !this.calm && this.position > SEA_MOVES_FROM && (this.stage.heaves || this.rains.isMoving);
    if (heaving) this.seaSeconds += Math.min(seconds, 0.1);
    if (this.turned >= 1)
      return walking || changing || heaving || raining || drifting || unfolding || flashing;
    // It comes to a window as slowly as the way down does while the room there is not ready.
    const wanted = this.isComing && !this.room.isReady ? LINGERS.pace : 1;
    this.haste += (wanted - this.haste) * Math.min(1, seconds * 3);
    const pace = this.haste * (this.turnPlan?.pace[Math.floor(this.turned * STEPS)] ?? 1);
    this.turned = Math.min(
      1,
      this.turned + (pace * seconds) / (this.turnPlan?.seconds ?? TURN_SECONDS.low),
    );
    if (!this.isTurningAway)
      for (const colony of this.colonies) if (colony.isLeaving) colony.passMiddle();
    if (this.turned >= 1) this.turnFrom(null);
    return true;
  }

  /**
   * Brings the air a share of the way toward the weather of the shown day. With 1, it is there at
   * once. Returns whether anything changed.
   */
  weather(share: number): boolean {
    let changed = false;
    this.colonies.forEach((colony, i) => {
      const { town } = colony;
      const wanted = stormDepthOn(this.recordOver(colony), this.day);
      const before = this.storms[i] ?? 0;
      let depth = lerp(before, wanted, share);
      if (Math.abs(wanted - depth) < 0.01) depth = wanted;
      if (depth === before && this.storms[i] !== undefined) return;
      this.storms[i] = depth;
      this.stage.setStorm(town, depth);
      changed = true;
    });
    return this.blowFront(share) || changed;
  }

  /**
   * In which of its three directions the front of a storm of dust comes, or null for a storm without one. A
   * trial: Eren has not chosen yet, see `docs/decisions/0096-a-wall-of-dust.md`.
   */
  dustFront: DustKind | null = null;
  /** The front that each town has in the picture. */
  private readonly fronts = new Map<Town, FrontMoment>();
  /** How far fronts are shown, from 0 to 1. */
  private frontShows = 0;

  /**
   * Brings the front of each storm to where it is on the shown day. Returns whether any has moved so far that
   * somebody could see it. While years race by, it would flash over the town like a lamp, so it fades then
   * where it stood last.
   */
  private blowFront(share: number): boolean {
    const { dustFront: kind, stage, place, fronts } = this;
    if ((!kind && fronts.size === 0) || !place) return false;
    const wanted = kind && !this.playing && !this.skims ? 1 : 0;
    const before = this.frontShows;
    let shown = lerp(before, wanted, share);
    if (Math.abs(wanted - shown) < 0.01) shown = wanted;
    this.frontShows = shown;
    const law = kind && wanted ? stage.frontLaw(kind) : null;
    const day = this.livesAt?.() ?? this.day;
    const usual = place.facts.stormOpticalDepth;
    let changed = false;
    for (const colony of this.colonies) {
      const { town } = colony;
      const last = fronts.get(town) ?? null;
      const now = wanted ? law && frontOn(law, this.recordOver(colony), day, usual) : last;
      const next = now && shown > 0 ? { ...now, shown } : null;
      if (!next && !last) continue;
      // A hundredth of its height is less than anybody sees of it in a moment, and the page may rest till then.
      const step = next ? Math.max(0.01 * next.law.height, 2) : 0;
      if (next && last && shown === before && Math.abs(noseOf(next) - noseOf(last)) < step)
        continue;
      if (next) fronts.set(town, next);
      else fronts.delete(town);
      stage.setDustFront(town, next);
      changed = true;
    }
    return changed;
  }

  /** Takes the front away from a town that is no longer shown, or else it would stand there for ever. */
  private calmFront(town: Town): void {
    this.fronts.delete(town);
    this.stage.setDustFront(town, null);
  }

  /** Lets the clouds of the planet go on to the moment of the next picture. */
  private blowClouds(seconds: number): void {
    const { place, playing, skims, calm } = this;
    // Two futures share one sky. It never changes to that of the other one, however they grow.
    const [first] = this.colonies;
    if (!place) return;
    const { look } = place.world;
    const ahead = this.cloudsAhead > 0 ? this.day + this.cloudsAhead : undefined;
    const lives = calm ? undefined : (this.livesAt?.() ?? ahead);
    this.stage.isStill = calm;
    this.stage.setWeather({
      day: lives ?? this.day,
      seconds,
      runs: calm ? 'stands' : lives !== undefined ? 'lives' : playing || skims ? 'races' : 'stands',
      // The still picture of the opening shows a planet without a colony, and gives way to this one.
      seed: first ? this.seed : LUCK_OF_NOBODY,
      // Clouds that go on by themselves tell nothing about storms that the calendar has not reached.
      stormsOn: (day) =>
        first
          ? knownStorms(look, this.recordOver(first), ahead === undefined ? day : this.day)
          : [],
    });
  }

  /**
   * The record of the storms over one of the futures. It ends with its colony, but the weather goes on.
   * So where the other one has lived longer, the later storms come from there.
   */
  private recordOver({ state }: ShownColony): StormRecord {
    const end = state.clock.day;
    const longer = this.colonies.find((other) => other.state.clock.day > end);
    if (!state.outcome || !longer) return state;
    const known = this.goesOn.get(state);
    if (known?.after === longer.state) return known.record;
    const later = longer.state.environment.storms.filter(({ startDay }) => startDay > end);
    const { environment } = state;
    const record = { environment: { ...environment, storms: [...environment.storms, ...later] } };
    this.goesOn.set(state, { after: longer.state, record });
    return record;
  }

  /**
   * The first day from one on with an open sky before the eye on the hill, or that day itself if none is so
   * near. See `clearDayFrom`.
   */
  clearDayFrom(day: number, within: number): number {
    const { place, seed, outlook } = this;
    const [first] = this.colonies;
    if (!place || !first || !outlook) return day;
    const { world, facts } = place;
    const record = this.recordOver(first);
    return clearDayFrom({ world, facts, seed, record, heading: outlook.heading }, day, within);
  }

  /** The hour at which this world opens, or null where no hour differs from another. With `withEclipse` false, it is
   * always an evening. See `own-hour.ts`. */
  openingClock(withEclipse = true): number | null {
    const { place } = this;
    if (!place) return null;
    const { world, facts, planet, terrain } = place;
    const stand = this.colonies[0]?.lookout();
    const watcher = stand && {
      x: stand.eye.x,
      y: stand.eye.y,
      z: stand.eye.z,
      heading: Math.atan2(stand.target.x - stand.eye.x, stand.target.z - stand.eye.z),
      // Over a sea or above the clouds there is no land that could take the light.
      ground: (x: number, z: number, spacing: number) =>
        world.look.landless || world.look.cloudWorld ? 0 : groundAt(world, terrain, x, z, spacing),
    };
    return openingClock({
      parameters: planet.parameters,
      facts,
      world,
      watcher: watcher ?? null,
      seesGiant: withEclipse && this.around?.sky != null,
    });
  }

  /** Lets the storms of the shown day rain. Returns whether the picture has to be drawn again. */
  letRain(seconds: number): boolean {
    this.rains.isMoving = false;
    if (!this.place || !this.stage.mayRain) return false;
    let changed = false;
    this.colonies.forEach((colony, i) => {
      const shower = this.rains.pass(colony, this.place!, {
        record: this.recordOver(colony),
        day: this.livesAt?.() ?? this.day,
        seed: this.seed,
        storm: this.storms[i] ?? 0,
        seconds,
        // Whoever wants a picture that rests sees what the rain leaves, and no drops.
        skims: this.skims || this.playing || this.calm,
      });
      if (shower === undefined) return;
      this.stage.setRain(colony.town, shower);
      changed = true;
    });
    // From far above, nobody sees it fall, and the next moment of the page is soon enough.
    return changed && this.position > SEA_MOVES_FROM;
  }

  /** How much faster than usual everybody outside goes about it, because it rains on them. */
  private hurry(): number {
    const { stage } = this;
    return 1 + HURRIES * smoothstep(0.5, 8, stage.rainOver(this.lead?.town ?? stage.town));
  }

  /** Proportions of the part of the canvas that nothing covers. */
  private freeAspect(aspect: number): number {
    return freeAspect(aspect, this.covered);
  }

  /** Where on its way the eye rests while the years pass: on foot, looking at the whole town. */
  restOn(aspect: number): number {
    return (this.path && restOn(this.path, this.freeAspect(aspect))) ?? HOVER;
  }

  /**
   * How fast the look turns at a place of the way down and just after it, in radians for the whole
   * way. Behind a roof that it has to clear, the eye raises its look within a few steps.
   */
  turningAt(place: number, aspect: number): number {
    const { path } = this;
    if (!path) return 0;
    const free = this.freeAspect(aspect);
    const looks = Array.from({ length: LOOKS_AHEAD.count + 1 }, (_, i) => {
      const at = Math.min(1, place + i * LOOKS_AHEAD.step);
      const { position, target } = descentPose(path, at, free);
      return target.clone().sub(position);
    });
    const angles = looks.slice(1).map((look, i) => look.angleTo(looks[i]!));
    return Math.max(...angles) / LOOKS_AHEAD.step;
  }

  /** Seconds that the way from orbit to the end outside should take. */
  outwardSeconds(aspect: number): number {
    if (this.around?.isCloser) return CLOSER_SECONDS;
    const free = this.freeAspect(aspect);
    return this.path ? outwardSeconds(this.ways(), descentPose(this.path, 0, free), free) : 1;
  }

  /** The eye on its way from orbit to where the whole system is in view. */
  private outsidePose(path: DescentPath, free: number): EyePose {
    const start = descentPose(path, 0, free);
    const { around } = this;
    return around?.isCloser
      ? closerPose(around.closerWay(this.ways().center), start, -this.way, free)
      : outwardPose(this.ways(), start, -this.way, free);
  }

  /** Whether the eye has left the planet, and the system is drawn together around it. */
  get isCloser(): boolean {
    return this.position < 0 && this.around?.isCloser === true;
  }

  /** Leaves every distance as it is, as the way out did before. To compare pictures. */
  showTrueDistances(): void {
    this.around?.drawTrue();
  }

  /** Turns the eye around the world, for a hand that drags the system. Angles are in radians. */
  turnOutside(round: number, over: number): void {
    const turned = this.around?.turned;
    if (!turned) return;
    turned.round = Math.atan2(Math.sin(turned.round + round), Math.cos(turned.round + round));
    turned.over = clamp(turned.over + over, -1.8, 1.05);
  }

  /** Moves the planet before its land is made anew, so that a hand sees at once what it does. Returns whether anything has changed. */
  moveTo(planet: Planet, facts: PlanetFacts): boolean {
    const { place, around } = this;
    if (!place || !around || place.planet.id !== planet.id) return false;
    if (around.facts === facts) return false;
    this.around = new Surroundings(planet, facts, place.world.look);
    this.around.isCloser = around.isCloser;
    this.around.goOnFrom(around);
    return true;
  }

  /** Whether only the film knows the way to the system, and no free eye flies there. */
  get filmsSystem(): boolean {
    return this.around?.isCloser === true;
  }

  /** Whether a free eye is as far from the planet as it can go. */
  get isFarOut(): boolean {
    const { isFree, at } = this.camera;
    return isFree && this.place !== null && at.size > 2.3 * this.place.world.look.radius;
  }

  private ways(): OutwardPath {
    return this.around!.outward(new Vector3(0, -this.place!.world.frame.distance, 0));
  }

  /** The eye of the film on the part of the canvas that nothing covers. */
  private filmPose(free: number): EyePose | null {
    if (!this.path) return null;
    // Whoever stands at the lookout stays there, whichever window comes next.
    if (this.resting && !this.camera.isFree) this.way = restOn(this.path, free) ?? HOVER;
    if (this.turningFrom) return this.turnPose(this.path, this.turningFrom, free);
    return this.way < 0
      ? this.outsidePose(this.path, free)
      : descentPose(this.path, this.way, free);
  }

  /** Where on the way down the eye is while it goes back from one window, and then to the next. */
  private wayBack(far: number, turned: number): number {
    if (turned > 0.5) return lerp(this.way, far, smoothstep(1, 1 - TURN.back, turned));
    // The way itself begins softly at the glass. Twice as soft, and nothing would seem to answer
    // the key for half a second.
    const s = clamp(turned / TURN.back, 0, 1);
    const gone = s * s * s * (s * (6 * s - 15) + 10);
    return uneased(lerp(ease(this.way), ease(far), gone));
  }

  /** The eye while it turns from one window to another. */
  private turnPose(path: DescentPath, before: DescentPath | EyePose, free: number): EyePose {
    // First it goes back from the one, then over to a place before the other, and then down there.
    const far = Math.min(COMES_BACK_AT, this.way * (1 - TURN_BACK));
    // It may leave the lookout in the middle of a turn, and goes on from where it is.
    const rested = this.turnPlan?.rested ?? this.resting;
    const rest = rested && 'window' in before ? restOn(before, free) : null;
    const shift = this.turnPlan?.shift ?? (rest === null ? 0 : rest - this.way);
    const sights = (turned: number): { pose: EyePose; old: EyePose } => {
      const back = rested || this.way < 0 ? 0 : this.way - this.wayBack(far, turned);
      const pose =
        this.way < 0 ? this.outsidePose(path, free) : descentPose(path, this.way - back, free);
      if (!('window' in before)) return { pose, old: before };
      return { pose, old: descentPose(before, this.way + shift - back, free) };
    };
    const lookOf = ({ position, target }: EyePose): Vector3 =>
      target.clone().sub(position).normalize();
    const along = (
      turned: number,
      plan: Pick<TurnPlan, 'apart' | 'strays' | 'rise' | 'flow' | 'way'>,
      both = sights(turned),
    ): EyePose => {
      const { pose, old } = both;
      // Whoever hangs over the roofs already goes on at once.
      const share = smoothstep('window' in before ? TURN.from : 0, 1 - TURN.from, turned);
      const between = mixed(old, pose, share);
      const position = between.position.clone();
      const length = between.target.distanceTo(position);
      const apart = plan.apart && plan.apart[Math.round(turned * STEPS)]! + plan.strays;
      const look = turnedLook(lookOf(old), lookOf(pose), share, apart);
      const target = look.multiplyScalar(length).add(position);
      // It goes on looking at the same place, only from higher up.
      position.y += riseAt(plan.rise, turned);
      const seen = target.sub(position);
      const isKnown = smoothstep(KNOWS_WAY, 0, Math.abs(plan.way - this.way));
      const shown = plan.flow ? flowingLook(seen, plan.flow, turned, isKnown) : seen;
      return { ...between, position, target: shown.add(position) };
    };
    if (!this.turnPlan) {
      const { way } = this;
      const seen = Array.from({ length: STEPS + 1 }, (_, k) => sights(k / STEPS));
      const apart = apartOver(seen.map(({ old, pose }) => [lookOf(old), lookOf(pose)]));
      const all = (rise: Float32Array | null, flow: Flow | null = null): EyePose[] =>
        seen.map((both, k) => along(k / STEPS, { apart, strays: 0, rise, flow, way }, both));
      const isLow = way >= COMES_BACK_AT;
      const seconds = isLow ? TURN_SECONDS.low : TURN_SECONDS.high;
      const places = isLow ? all(null).map(({ position }) => position) : [];
      const rise = isLow
        ? riseOver(places, this.wallsNow(), {
            ...(path.floating ? { isOverAll: true } : { floorAt: (x, z) => this.floorAt(x, z) }),
            isUpAlready: !('window' in before),
          })
        : null;
      const flow = apart && flowOver(all(rise).map(lookOf));
      const pace = paceOver(all(rise, flow).map(lookOf), seconds);
      this.turnPlan = { rested, shift, apart, strays: 0, rise, flow, way, pace, seconds };
    }
    const { turnPlan: plan } = this;
    const both = sights(this.turned);
    if (plan.apart) {
      const planned = plan.apart[Math.round(this.turned * STEPS)]!;
      const [from, to] = [lookOf(both.old), lookOf(both.pose)];
      plan.strays = apartNow(from, to, planned + plan.strays) - planned;
    }
    const pose = along(this.turned, plan, both);
    const { x, y, z } = pose.position;
    if (!path.floating && Math.hypot(x, z) < TOWN_REACH)
      pose.position.y = Math.max(y, this.floorAt(x, z) + OVER_GROUND);
    this.lastOfTurn = pose;
    return pose;
  }

  /** Height of whatever stands highest at a place in any of the futures, also of a heap of soil. */
  private floorAt(x: number, z: number): number {
    return Math.max(...this.colonies.map((colony) => colony.floorAt(x, z)));
  }

  private wallsNow(): readonly Wall[] {
    return (this.walls ??= this.colonies.flatMap((colony) => colony.walls()));
  }

  pose(aspect: number): EyePose | null {
    const free = this.freeAspect(aspect);
    const orbit = this.camera.isFree ? this.freePose(free) : this.filmPose(free);
    if (!orbit) return null;
    const { stands, place } = this;
    const pose =
      stands && place
        ? standingPose(orbit, stands.gaze, stands.share, free, (x, z) =>
            groundAt(place.world, place.terrain, x, z),
          )
        : orbit;
    const [aside, lowered] = pose.shift;
    const { fieldOfView, shift } = onCanvas(
      {
        fieldOfView: pose.fieldOfView,
        shift: [lerp(aside, this.asideOf(pose, free), this.centered), lowered],
      },
      this.covered,
    );
    return { ...pose, fieldOfView, shift: [shift[0] + this.slide * 1.5, shift[1]] };
  }

  /** What the camera has to know about this world and its town. */
  private cameraWorld(): CameraWorld {
    const { world, terrain } = this.place!;
    const { look, frame, seaRadius } = world;
    const center = new Vector3(0, -frame.distance, 0);
    const [east, south] = [new Vector3(...frame.east), new Vector3(...frame.south)];
    const above = new Vector3(...frame.up);
    const isBare = look.cloudWorld || look.landless;
    return {
      center,
      radius: look.radius,
      airTop: look.airTop,
      ground: (up, spacing) => {
        const x = up.x * frame.distance;
        const z = up.z * frame.distance;
        const [colony] = this.colonies;
        if (colony && spacing <= NEAR_SPACING && up.y > 0 && Math.hypot(x, z) < TOWN_REACH)
          return Math.hypot(x, colony.floorAt(x, z) + frame.distance, z);
        if (isBare) return frame.distance;
        const way = east
          .clone()
          .multiplyScalar(up.x)
          .addScaledVector(above, up.y)
          .addScaledVector(south, up.z);
        const height = terrain.sample([way.x, way.y, way.z], spacing).height;
        return Math.max(look.radius + height, world.sea ? seaRadius : 0);
      },
      // The triangles of the ground grow with the distance from the town.
      finest: (up) => 0.06 * Math.max(0, Math.hypot(up.x, up.y - 1, up.z) * look.radius - 700),
      walls: () => this.wallsNow(),
      beyond: () =>
        this.around && !this.around.isCloser && this.colonies.length < 2 ? this.ways() : null,
      whereIs: (target) => this.whereIs(target),
      // From the watch of a town in the air, the film looks past the town and into the clouds.
      meant: () => {
        const rest = this.path && look.cloudWorld ? restOn(this.path, 1.6) : null;
        const isResting = rest !== null && (this.resting || Math.abs(this.way - rest) < 0.02);
        return isResting ? (this.lead?.middle ?? null) : null;
      },
      film: (aspect) => this.filmPose(aspect),
    };
  }

  /** For tools: puts the free eye somewhere at once. See `ViewCamera.place`. */
  placeFree(x: number, z: number, size: number, heading: number, lean?: number): void {
    this.camera.place(x, z, size, heading, lean);
    this.findPlace();
    this.refresh();
  }

  /** The eye that somebody chose when they drew this town, or null where nobody did. */
  get surveyed(): Tripod | null {
    return (this.lead?.state.ship && this.place?.survey?.eye) || null;
  }

  /**
   * Puts the eye onto a tripod at once. It stays there until a visitor moves it. The free camera
   * looks at the same place meanwhile, so whoever asks how near the eye is gets an answer.
   */
  standOn(eye: Tripod, aspect: number): void {
    const { x, z, size } = lookedAt(eye, aspect);
    this.tripod = null;
    this.placeFree(x, z, size, eye.heading);
    this.tripod = { eye, camera: this.cameraKey };
  }

  /** Changes whenever the free camera goes anywhere. */
  private get cameraKey(): string {
    const { focus, size, heading } = this.camera.at;
    return [focus?.x ?? 0, focus?.z ?? 0, size, heading].map((one) => one.toFixed(1)).join(' ');
  }

  /** The free camera, or the tripod for as long as nobody has moved the camera away from it. */
  private freePose(aspect: number): EyePose | null {
    const { tripod, place } = this;
    if (tripod && place && this.cameraKey === tripod.camera)
      return poseOn(tripod.eye, aspect, (x, z) => groundAt(place.world, place.terrain, x, z));
    this.tripod = null;
    return this.camera.pose(aspect);
  }

  /** The window at which the camera shows somebody, or null while they are outside or not here. */
  windowOf(person: number): Vector3 | null {
    const { lead } = this;
    const window = lead?.whereIs(person)?.window;
    return lead && window ? lead.town.windowPosition(window) : null;
  }

  /** Where something is that the camera goes to, or null if it is not here now. */
  private whereIs(target: CameraTarget): Whereabouts | null {
    const { lead } = this;
    if (!lead) return target === 'town' ? { position: new Vector3(), size: 400 } : null;
    if (target === 'town') {
      const among = lead.livedIn();
      return { position: lead.middle, size: among.length > 0 ? 60 : 260, among };
    }
    if (typeof target !== 'object') return null;
    if ('person' in target) {
      const there = lead.whereIs(target.person);
      if (!there) return null;
      const { x, y, z, window } = there;
      if (!window) return { position: new Vector3(x, y + 1.1, z), size: 9 };
      const { heading } = lead.plan.placements[window.placement]!;
      return { position: lead.town.windowPosition(window), size: 3, facing: heading };
    }
    if (!('structure' in target)) return null;
    const things = lead.plan.placements.filter(({ structure }) => structure === target.structure);
    const [first] = things;
    if (!first) return null;
    const middle = new Vector3();
    for (const { x, y, z } of things) middle.add(new Vector3(x, y, z));
    middle.divideScalar(things.length);
    const { width, height, depth } = objectModel(first.kind, first.variant);
    const reach = Math.max(...things.map(({ x, z }) => Math.hypot(x - middle.x, z - middle.z)));
    middle.y += height * 0.4;
    return {
      position: middle,
      size: Math.max(9, 1.5 * height, 0.9 * Math.max(width, depth) + 1.6 * reach),
    };
  }

  /** Finds the place on the way of the film from which one sees as much as through the free eye. */
  private findPlace(): void {
    const { size } = this.camera.at;
    if (!this.path || Math.abs(size / this.handSize - 1) < 1e-4) return;
    this.handSize = size;
    const seen = ({ fieldOfView, position }: EyePose, from: Vector3): number =>
      2 * Math.tan((fieldOfView * Math.PI) / 360) * position.distanceTo(from);
    const orbit = descentPose(this.path, 0, 1.6);
    const ways = this.around && !this.around.isCloser ? this.ways() : null;
    const isOut = size > seen(orbit, this.path.window) * 1.02 && ways !== null;
    let [low, high] = [0, 1];
    for (let i = 0; i < 14; i += 1) {
      const middle = (low + high) / 2;
      const there = isOut
        ? seen(outwardPose(ways, orbit, middle, 1.6), ways.center)
        : seen(descentPose(this.path, middle, 1.6), this.path.window);
      if (there > size === isOut) high = middle;
      else low = middle;
    }
    this.handWay = isOut ? -low : low;
  }

  /** The orbits and names around this world, or null in orbit and below. */
  chart(aspect: number): SystemChart | null {
    const eye = this.position < 0 ? this.pose(aspect) : null;
    if (!eye || !this.around || !this.place) return null;
    const center = new Vector3(0, -this.place.world.frame.distance, 0);
    const ahead = eye.target.clone().sub(eye.position).normalize();
    const right = ahead.clone().cross(eye.up).normalize();
    const up = right.clone().cross(ahead);
    const high = Math.tan((eye.fieldOfView * Math.PI) / 360);
    const from = center.clone().sub(eye.position);
    const project = (point: Vector3): OnCanvas | null => {
      const to = point.clone().add(from);
      const deep = to.dot(ahead);
      // Beside the eye, a point would land far away from the picture or on the wrong side of it.
      if (deep < to.length() * 0.05) return null;
      return {
        x: 0.5 + to.dot(right) / deep / high / aspect / 2 - eye.shift[0],
        y: 0.5 - to.dot(up) / deep / high / 2 + eye.shift[1],
      };
    };
    const lines = (all: readonly Vector3[][]): OnCanvas[][] =>
      all.flatMap((line) => {
        const parts: OnCanvas[][] = [[]];
        for (const point of line) {
          const at = project(point);
          if (at) parts.at(-1)!.push(at);
          else if (parts.at(-1)!.length > 0) parts.push([]);
        }
        return parts.filter((part) => part.length > 1);
      });
    const { orbits, moonOrbit, flown, marks, notes } = this.around.chart();
    return {
      way: -this.position,
      orbits: lines(orbits),
      moonOrbit: lines([moonOrbit]),
      flown: lines(flown),
      notes: notes.flatMap(({ id, position }) => {
        const at = project(position);
        return at ? [{ id, ...at }] : [];
      }),
      marks: marks.flatMap(({ position, radius, ...mark }) => {
        const at = project(position);
        const deep = position.clone().add(from).dot(ahead);
        return at ? [{ ...mark, ...at, radius: radius / deep / high / 2 }] : [];
      }),
    };
  }

  /** How far the town stands beside the middle, as a share of the free width. 0 at a window. */
  private asideOf(pose: EyePose, free: number): number {
    const [colony] = this.colonies;
    if (!colony || this.centered === 0) return 0;
    const ahead = pose.target.clone().sub(pose.position).normalize();
    const right = ahead.clone().cross(pose.up).normalize();
    const to = colony.middle.sub(pose.position);
    const half = Math.tan((pose.fieldOfView * Math.PI) / 360) * free;
    const aside = to.dot(right) / Math.max(to.dot(ahead), 1) / half / 2;
    return clamp(aside, -0.35, 0.35) * (1 - smoothstep(0.6, 0.85, this.position));
  }

  /** Gives the sky its day and hour. From outside, it is the day of the town. */
  private keepSky(): void {
    const ahead = this.position < 0 ? 0 : this.skyDays;
    this.around?.setMoment(this.day + ahead, this.clock);
  }

  /** Puts the star and everything else into the sky, as this height of the eye sees it. */
  private lightSky(): void {
    const { place, around } = this;
    if (!place || !around) return;
    around.way = Math.max(0, -this.position);
    this.keepSky();
    const clock = around.hour;
    const { parameters } = place.planet;
    // Seen from outside, a star that has set may not hang lower than its light comes from.
    const lowered = starDirection(parameters, place.facts, clock);
    const share = smoothstep(0, 0.35, -this.position);
    const seen =
      share > 0 ? lowered.lerp(trueDirection(parameters, place.facts, clock), share) : lowered;
    seen.normalize();
    if (place.facts.star) this.stage.setStar(seen, seen.y >= 0 && this.position > -0.1);
    this.stage.setCompany(around.company(seen));
  }

  /**
   * What a visitor points at, and in which of the futures that are shown. From high above, nothing
   * can be told apart. With `settled`, everybody outside first gets the errand of this very day.
   */
  ask(pointer: Pointer, settled = true): { asked: Asked; future: number } | null {
    if (this.position < ASKS_FROM) return null;
    const future = this.colonies.length > 1 && pointer.x / pointer.width > this.split ? 1 : 0;
    const colony = this.colonies[future];
    if (settled) colony?.settle();
    // Nothing hides anybody between decks in the air but the decks themselves.
    const isAloft = this.place?.world.look.cloudWorld;
    const hills = colony && !isAloft ? (x: number, z: number) => colony.floorAt(x, z) : undefined;
    const asked = colony && askAt(this.stage.camera, pointer, colony.answering(), hills);
    return asked ? { asked, future } : null;
  }

  /** What there is to hear where the eye was in the last picture, or null without a world. */
  heard(): Moment | null {
    const { place, lead, calm } = this;
    const { position } = this.stage.camera;
    // Before the first picture, the eye is nowhere.
    if (!place || position.lengthSq() === 0) return null;
    if (this.hearing?.place !== place)
      this.hearing = {
        place,
        ear: new Hearing(place.facts, place.world, place.terrain, SHORE_ROWS),
      };
    const ahead = this.stage.camera.getWorldDirection(new Vector3());
    const town = lead?.heard(this.walked) ?? null;
    // Whoever wants a picture that rests still hears waves arrive and blades pass.
    const seconds = calm ? performance.now() / 1000 : null;
    return this.hearing.ear.at({
      town: town && { ...town, walked: seconds ?? this.walked },
      eye: { x: position.x, y: position.y, z: position.z },
      facing: Math.atan2(ahead.x, ahead.z),
      storm: this.storms[lead ? this.colonies.indexOf(lead) : 0] ?? 0,
      // Rain is heard also by those for whom no drops are drawn. While days race by, nobody could follow.
      rains: lead && !this.playing && !this.skims ? this.rains.rateOver(lead) : 0,
      seaSeconds: seconds ?? this.seaSeconds,
      playing: this.playing,
    });
  }

  /** Everything in one of the futures that can be asked about, with its place in the world. */
  thingsOf(future = 0): readonly Answering[] {
    return this.colonies[future]?.answering() ?? [];
  }

  /**
   * Draws the picture. `rests` says that nothing has changed since the last one, so that this one
   * only makes it finer. It is worth it as long as `stage.isUnfinished`.
   */
  render(aspect: number, override?: EyePose, rests = false): void {
    // No wind blows between two pictures of one moment.
    if (rests) this.sinceDrawn = 0;
    this.lightSky();
    this.blowClouds(this.sinceDrawn);
    this.followGloom();
    for (const colony of this.colonies) colony.refine();
    const pose = override ?? this.pose(aspect);
    if (pose)
      for (const colony of this.colonies) {
        if (pose.hand)
          colony.seenFrom(pose.hand.focus, clamp(pose.hand.size * 1.6, 20, WALKERS_REACH));
        else colony.seenFrom(pose.position);
        colony.strew(pose.position);
      }
    const [, other] = this.colonies;
    // The wind blows only while pictures follow each other, so nothing jumps after a pause.
    if (this.place) {
      const { wind, windMetersPerSecond } = this.place.world.surface;
      const meters = Math.min(0.1, this.sinceDrawn) * Math.max(1, windMetersPerSecond) * WIND_HASTE;
      // Fog is read this far upwind of where it is drawn. Clouds go by the days, see `blowClouds`.
      this.drift.x -= Math.sin(wind) * meters;
      this.drift.z -= Math.cos(wind) * meters;
    }
    this.sinceDrawn = 0;
    if (!this.calm) this.stage.setDrift(this.drift);
    this.stage.setSeaTime(this.seaSeconds);
    this.stage.skySeconds = this.skySeconds;
    if (this.place)
      this.stage.eyes.follow(this.colonies, {
        place: this.place,
        day: this.day,
        clock: this.clock,
      });
    if (!pose) return;
    this.stage.setPeople(
      this.colonies.flatMap(({ outside }) => outside.filter(({ kind }) => kind === 'walker')),
    );
    this.stage.render(pose, other ? { other: this.otherTown!, at: this.split } : null, rests);
  }
}
