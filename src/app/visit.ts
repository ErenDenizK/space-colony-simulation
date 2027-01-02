/**
 * One visit: which planet and colony are shown, on which day, from where, and what can be done
 * next. It knows nothing about how the page looks. That is what a `Face` is for.
 */

import { Vector3 } from 'three';
import {
  questionsAt,
  readQuestion,
  writeQuestion,
  type Question,
} from '../core/colony/questions.ts';
import { spokenDays } from '../core/colony/colony.ts';
import type { Report } from '../core/colony/report.ts';
import {
  DAYS_PER_YEAR,
  type ColonyParameters,
  type ColonyState,
  type Experiment,
} from '../core/colony/types.ts';
import { changesUnder, readChanges, writeChanges, type Choices } from '../core/changes.ts';
import { editedPlanet, homeOf, landedAt } from '../core/land/point.ts';
import type { Prospect } from '../core/land/prospects.ts';
import { RULES_VERSION } from '../core/colony/engine.ts';
import { createExperiment, defaultColony } from '../core/experiment.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { checkPlanet, type PlanetIssue } from '../core/planet/check.ts';
import { describePlanet, generatePlanet } from '../core/planet/generate.ts';
import type { Planet, PlanetParameters } from '../core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../core/planet/physics.ts';
import { FIRST_WORLD, PRESETS, findPreset } from '../core/planet/presets.ts';
import { DUST_KINDS } from '../view/dust-front.ts';
import { blackSkyOf } from '../view/black-sky.ts';
import type { Asked, Pointer } from '../view/asking.ts';
import { chooseFigures } from '../view/figures.ts';
import { Pace, SCALES } from '../view/pace.ts';
import { arrivalClock, eclipseClock, starDirection, trueDirection } from '../view/sky.ts';
import type { Progress } from '../view/first-draws.ts';
import type { Occasion, Quality } from '../view/stage.ts';
import type { Survey } from '../view/survey/survey.ts';
import { FILM_FROM } from '../view/camera/camera.ts';
import { MOST_TURNING } from '../view/camera/turning.ts';
import { LINGERS } from '../view/room-ahead.ts';
import { ColonyView } from '../view/view.ts';
import type { WorldData } from '../view/world.ts';
import { answerTo, awayWords, type Reply } from './answers.ts';
import { answerOfSky, deedsFor, type Deed, type Sky } from './deeds.ts';
import { Telling, chooseBeats, tellBoth } from './beats.ts';
import { chooseQuality, wantsWhole, wearsLand } from './device.ts';
import { make } from './dom.ts';
import type { Face } from './face.ts';
import { nextShip } from './far.ts';
import { isHeld } from './fingers.ts';
import { foundingLine } from './founding.ts';
import { Jobs, startSecondLives } from './jobs.ts';
import { GoingOn, SKY_SECONDS, type Course } from './going-on.ts';
import { hostOn, known, knownLine } from './known.ts';
import { noteVisit } from './leaving.ts';
import { remember, remembered } from './memory.ts';
import { MOMENT, type Place, writeAddress } from './place.ts';
import { lifeOf, type Life } from './lives.ts';
import type { Arrival } from './arrival/arrival.ts';
import { TakingTurns } from './arrival/taking-turns.ts';
import {
  FIRST_PICTURE,
  LANDS_BY_ITSELF,
  ONLY_ONCE,
  standsSince,
  wordsForCard,
  wordsForFirstDraws,
  wordsForStep,
} from './arrival/words.ts';
import { takePatterns } from '../view/patterns.ts';
import { Opening } from './opening.ts';
import { farewell, portrait, type Portrait } from './people.ts';
import { lightOver, RECALLED } from './recap.ts';
import { Search } from './search.ts';
import { foundOwn, keptOwn, openOwn, OWN } from './own.ts';
import { openShared, type Means, type SharedColony } from './shared.ts';
import { endOf, lastDayOf } from './timeline.ts';
import { isNow, nextStep, type Watching } from './watching.ts';
import { Answer, LUCKS } from './whatif.ts';

export const YEARS = 100;
/** On the way down, the eye waits here until all that lies below can be drawn. See `descent.ts`. */
const WAITS_AT = 0.5;
/** From here on down, the town decides how long a picture takes. */
const IN_TOWN = 0.5;
/** Milliseconds after the last change of the window until the picture takes on its size. */
const SETTLES = 200;
/** For so long, a window of a new size waits for the last picture of the old one, in milliseconds. */
const LONGEST_PICTURE = 1000;
/** From this place down, it turns its look by no more than `MOST_TURNING`. */
const TURNS_FROM = 0.5;
/** Seconds for the way down, or back up. */
const DESCENT_SECONDS = 19;
/** The same way after a landing, while the years wait for the eye. */
const ARRIVAL_SECONDS = 14;
/** Seconds for a first look at the place before the years hurry on. */
const FIRST_LOOK_SECONDS = 3;
/** Rest of a way, as a share of all of it, at which the eye counts as arrived. It ends slowly. */
const NEARLY_THERE = 0.02;
/** Seconds in which one window for ships passes, or one year where nobody comes, seen from outside. */
const WINDOW_SECONDS = 10;
/** Days after a landing among which the page looks for a clear one. */
const CLEAR_WITHIN_DAYS = 6;
/** Seconds in which the first evening falls, for an eye on its way down, and for one in place. */
const EVENING_ON_THE_WAY = 9;
const EVENING_SECONDS = 4;
/** Seconds for the way through a night to the hour at which a giant covers the star. */
const ECLIPSE_SECONDS = 8;
/** Seconds of one whole day, for somebody who looks at a place before the landing. */
const ONE_DAY_SECONDS = 20;
/** The fall out of orbit onto a place, and the share of it at which the eye waits for the card. */
const FALL = { seconds: 15, waitsAt: 0.3 };
/** Milliseconds after which shadows, lamps, and people follow a light that goes on. The light itself never waits. */
const LIGHT_MILLISECONDS = 1000;
/** A star that stands so little past the hour of its world, as a share of a day, stays where it is. */
const STAYS_WITHIN = 0.005;
/** Below this place of its way, the eye sees the light of the town and not that of the planet. */
const SEES_LIGHT = 0.3;
/** How fast weather goes on over a world whose star stands still: a week in an hour, as over a living colony. */
const WEATHER_DAYS_PER_SECOND = 7 / 3600;
/** Days that the window of someone who has died is still watched. */
const AFTER_LIFE_DAYS = 60;
/** Days between two moments of the shared colony, 4 s apart there. Its sun moves by a fifth of a degree. */
const MOMENT_DAYS = 1 / 720;
const SLIDE_MILLISECONDS = 900;
/** Time in which the border between two futures comes in from the side. */
const BORDER_MILLISECONDS = 1600;
/** Height above the horizon, as a sine, from which on nobody means the land any more. */
const SKY_SINE = 0.12;

/** Milliseconds that the still picture waits at most for a slow card to finish the first live one. */
const MOST_FOR_CARD = 60_000;
/**
 * Milliseconds for which a still picture may stay longer, so that nothing has to be made ready after it: on a card
 * that has been here before, and on one that has not. There, all of it takes an M1 Pro about 20 s, once. See
 * decision 0082.
 */
const WARMING_MILLISECONDS = { least: 3000, most: 30_000 };
/** Nobody has touched anything for so many milliseconds, so a short stop of a still picture stops nobody. */
const LEFT_ALONE = 3000;
/** Under this name, the page remembers what it has learned about this device. */
const MACHINE = 'machine';
/** A face may say more than the usual two sides. */
const NOTHING_COVERED = { left: 0, right: 0, top: 0, bottom: 0 };

/** Words of the address that say which colony is shown, and at which moment. One's own needs none. */
const OF_A_PLANET: readonly string[] = [
  ...['planet', 'seed', 'rules', 'change', 'settle', 'did', 'if', 'life'],
  ...MOMENT,
];

/** What a planet says to somebody new, as long as there is nothing else to say. */
export const INVITATION = `Settle this planet and watch ${YEARS} years pass. Every person has a name, and nobody knows how it ends.`;
const ENDED =
  'Last time, this page ended by itself, perhaps for want of memory. So the pictures are coarser today.';
const LOST = 'The graphics card has dropped the picture. It is being drawn anew.';
const OLD_LINK =
  'This link was made with older rules, so its story, or even its planet, may have changed.';

/** A colony that has lived, with everything that it takes to bring it back. */
export interface Lived {
  planet: Planet;
  colony: ColonyParameters;
  seed: number;
  state: ColonyState;
  report: Report;
  telling: Telling;
  /** What the visitor has done to it, the first one first. */
  deeds: readonly Question[];
  /** The same colony without the last of these deeds. */
  before: Lived | null;
}

/** Another future of the same colony, in which one thing is different from some day on. */
export interface Other {
  question: Question;
  state: ColonyState;
  report: Report;
  telling: Telling;
  /** The colony in this future, for whoever wants to live on in it. */
  changed: Lived;
}

/** A single life that is told instead of the whole story, with the eye at its window. */
export interface Followed {
  life: Life;
  telling: Telling;
}

/** One sentence, or one for each of two futures. */
export type Said = string | readonly { future: string; text: string }[];

export type OfferName =
  | 'space'
  | 'another window'
  | 'follow'
  | 'let go'
  | 'new planet'
  | 'what if'
  | 'live on'
  | 'see without'
  | 'take back'
  | 'other luck'
  | 'undo';

/** Something that can be done beside the one main action. */
export interface Offer {
  readonly name: OfferName;
  readonly text: string;
  readonly act: () => void;
  readonly disabled?: boolean;
}

/** A planet by its name in the address, or null where there is none. */
function planetNamed(name: string): Planet | null {
  const number = /^(?:r|random-)(\d{1,9})$/.exec(name);
  if (number) return generatePlanet(Number(number[1]));
  return PRESETS.find((preset) => preset.id === name) ?? null;
}

function isImpossible(issue: PlanetIssue): boolean {
  return issue.severity === 'impossible';
}

export class Visit {
  readonly canvas: HTMLCanvasElement;
  readonly options: URLSearchParams;
  readonly view: ColonyView;
  readonly quality: Quality;
  /** Whether the last visit ended by itself, so that this one takes less. */
  private readonly hasEnded: boolean;
  /** Whether the graphics card has to draw everything anew after it had dropped it. */
  private isReturning = false;
  private readonly jobs = new Jobs();
  /** What covers for the picture until the first one is there, on pages that have it. */
  private readonly curtain: Arrival | null;
  /** What the face has drawn behind the first still picture, or null as long as there was none. */
  private rehearsed: Promise<void> | null = null;
  /** The noise and the waves that all worlds share. They are only made once. */
  private readonly patterns = this.jobs.patterns().then(takePatterns, (error: unknown) => {
    // They are made on the page then, which takes longer.
    console.error(error);
  });
  /** Resolves when the world that is on its way is in the picture, or has failed. */
  private landRaised: Promise<void> = Promise.resolve();
  /** Resolves before that, when a town can be laid out on it. */
  private landPlaced: Promise<void> = Promise.resolve();
  /** The colony that lives by the real calendar, if the address asks for it or somebody founds one. */
  shared: SharedColony | null;
  private readonly face: Face;

  base: Planet = findPreset(FIRST_WORLD);
  planet: Planet = this.base;
  facts: PlanetFacts = derivePlanet(this.planet.parameters);
  /** The planet as somebody looks at it from a place where nobody has landed. Any other one is no longer wild. */
  private wild: Planet | null = null;
  /** Where the eye stands once that place has been built. */
  private goesTo: ColonyView['stands'] = null;
  seed = 1;
  colony: ColonyParameters = defaultColony(this.planet, this.seed);
  run: Lived | null = null;
  other: Other | null = null;
  followed: Followed | null = null;
  /** The colony that lived before something was changed, to compare the next one with. */
  earlier: Lived | null = null;
  /** Whether the two futures are the life that is lived, and the same without the last deed. */
  isLookingBack = false;
  /** The day on which somebody left it. */
  private leftOn = 0;
  /** Whether the page of the story shows the questions that can be asked. */
  asking = false;
  /** What the picture answers when somebody points at it. */
  answer: Reply | null = null;
  /** Where they pointed, in pixels, or null if it was not at the picture. */
  answerPlace: { x: number; y: number } | null = null;
  /** What can be done to the thing that the answer is about. */
  deeds: readonly Deed[] = [];
  /** Place of the border between two futures, as a share of the free width of the picture. */
  border = 0.5;
  /** When the border began to move in from the side, or null once someone can move it. */
  private borderStart: number | null = null;
  /** A question from the address, until it has been asked. */
  private sharedQuestion: string | null;
  /** Someone whose life the address asks for, until it is told. */
  private sharedLife: number | null;
  /** What was done to the colony of the address, until it has been done again. */
  private sharedDeeds: string[];

  day = 0;
  clock = 0.8;
  playing = false;
  /** The last days of the colony, while they pass once more within some seconds. */
  private recap: {
    from: number;
    to: number;
    seconds: number;
    passed: number;
    /** The hour of the picture by the share of the film that has passed. */
    hourAt: (share: number) => number;
  } | null = null;
  /** How many times faster than the telling the years pass. */
  speed = 1;
  /** Whether the years begin by themselves as soon as the eye has come to where it is going. */
  awaited = false;
  private readonly opening = new Opening();
  /** Whom the window at the end of the way down belongs to, as long as they live here. */
  private host: number | null = null;
  /** Whether the way down bends to each new house of theirs. */
  private keepsUp = false;
  /** What the page has last said about where the resident is. */
  private toldWhere = '';
  /** Seconds of the telling that have passed, where time follows the story. */
  private toldSeconds = 0;
  running = false;
  worldReady = false;
  /** The planet on which the colony of the address has still to land. */
  private landsOn: Planet | null = null;
  /**
   * Where the eye is going: 1 is the window, 0 is orbit, -1 is far outside, 'rest' is the lookout,
   * null stays put.
   */
  private heading: number | 'rest' | null = null;
  /** Speed of the eye along the way, in ways per second. */
  private drift = 0;
  /** How far the page has changed from the world to whoever lives at the window, from 0 to 1. */
  nearness = 0;
  /** Where a hand has brought the eye, as far as the page has said it. */
  private noticed = '';
  /** Whether the eye passes through orbit without stopping there. */
  private passing = false;
  /** The way of the star to another hour: the first evening after the landing, or an eclipse. */
  private evening: { from: number; to: number; passed: number; seconds: number } | null = null;
  /** The light as it goes on while nobody chooses an hour, and when shadows and lamps last followed it. */
  private goingOn: GoingOn | null = null;
  private litAt = 0;
  /** Where the star stands still, the weather goes on: days that it has come past the calendar, which waits. */
  private weatherAhead = { from: 0, days: 0 };
  /** Whether somebody has chosen the hour that is shown. It then stays. */
  private holdsHour = false;
  private dirty = true;
  /** How far a day that a hand has pulled to has come. The town still has to follow. */
  private pulled: 'said' | 'shown' | null = null;
  private movingUntil = 0;
  /** Counts the runs, so that a stopped one cannot speak for the next. */
  private runTicket = 0;
  /** Counts the landings. All lives of one landing share the ground that they stand on. */
  private landed = 0;
  /** The planet whose land is in the picture, or on its way there. */
  private standing: Planet | null = null;
  /** Whether all that the address asks for has been shown once. */
  private hasArrived = false;
  private town: { state: ColonyState; landed: number } | null = null;

  private worldShown = false;
  /** Whether the next planet follows another one, and does not open the page. */
  private slidesIn = false;
  private gone: Promise<void> = Promise.resolve();
  private slideFrom = 0;
  private slideEnd = 0;
  private slideStart = 0;
  private slideDone: (() => void) | null = null;
  private readonly still = make('canvas', {
    class: 'still',
    attributes: { 'aria-hidden': 'true' },
  });
  /**
   * How fine the pictures are while things move. See `wantsWhole` for who always gets whole ones.
   */
  private readonly pace: Pace | null;
  /** Whether the last step of the clock drew a picture in which something moved. */
  private hasMoved = false;
  /** Where the eye was when the pace began to learn what the card can do there. */
  private pacedAt = 0;
  /** The size of the pictures that the card has held in the town, if it had to be a smaller one. */
  private townScale = 1;
  /** The size of the window as the picture has it, and when it takes on that of today. */
  private shape = { width: innerWidth, height: innerHeight };
  private reshapeAt = Infinity;
  /** The density of the screen as the picture has it. */
  private density = devicePixelRatio;
  /** Not null while no picture is drawn, so that the card gets done before the canvas changes its size. */
  private clearing: { isDone: boolean } | null = null;
  /**
   * Whether the card finishes the pictures behind the still one. They are never shown, so the browser does not wait
   * for them: the page would ask for one after another, and the first live one would stand behind all of them.
   */
  private catchesUp = false;
  private last = performance.now();
  private lastMoment = 0;
  private lastAttended = -Infinity;
  /** When everything in the shared colony has moved on, and not only its light. */
  private lastWhole = -Infinity;

  constructor(
    canvas: HTMLCanvasElement,
    options: URLSearchParams,
    makeFace: (visit: Visit) => Face,
    curtain: Arrival | null = null,
  ) {
    this.canvas = canvas;
    this.curtain = curtain;
    this.options = options;
    // Only what is held in a hand ends a page for want of memory.
    this.hasEnded = noteVisit() && isHeld();
    this.quality = chooseQuality(options, this.hasEnded);
    this.shared = openOwn(options, this.live) ?? openShared(options, this.live);
    this.sharedQuestion = options.get('if');
    this.sharedDeeds = options.get('did')?.split('*') ?? [];
    this.sharedLife = options.has('life') ? Number(options.get('life')) : null;
    chooseFigures(options.get('people'));
    // An object has arrived in more detail.
    this.view = new ColonyView(canvas, this.quality, () => this.redraw());
    this.view.stage.keepLand(options.get('land') !== 'pixels');
    // A trial with three directions. Without the word in the address, every storm is as before.
    this.view.dustFront = DUST_KINDS.find((kind) => kind === options.get('front')) ?? null;
    // Ways to look at a world without air, and at ground by night, from which the owner has yet to choose.
    this.view.stage.blackSky = blackSkyOf(options.get('sky'));
    this.view.stage.hasNearNight = options.get('night') === 'near';
    this.view.stage.isSlowCard = remembered(MACHINE).has('slow-card');
    this.view.stage.foresee(this.view.work);
    this.view.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    canvas.after(this.still);
    this.face = makeFace(this);
    // The small window draws fewer pictures than a screen shows, so their times say nothing.
    const isEven = wantsWhole(options) || this.face.picturesPerSecond !== undefined;
    this.pace = isEven ? null : new Pace();
    canvas.addEventListener('webglcontextlost', () => this.face.fail(LOST));
    this.view.stage.onRefusal = (reason) => {
      console.error('The graphics card refuses a program.', reason);
      this.face.fail('Your graphics card cannot draw a part of this picture.');
    };
  }

  /** Opens what the address asks for, and begins to draw. */
  open(): void {
    const { options, shared } = this;
    // While somebody pulls at the window or turns the tablet, the last picture fills it, cut to its
    // shape. A new size makes all images of the card anew, which is worth doing once.
    addEventListener('resize', () => {
      this.reshapeAt = performance.now() + SETTLES;
      // A hand that goes on pulling after a short rest gets its moving picture back.
      this.clearing = null;
    });
    // What may only be needed later waits for a moment in which no hand does anything.
    for (const kind of ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const)
      addEventListener(kind, () => this.view.work.touch(), { capture: true, passive: true });
    this.resize();
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.isReturning = true;
      this.redraw();
    });
    this.seed = options.has('seed')
      ? clamp(Math.round(Number(options.get('seed'))) || 1, 1, 1000)
      : 1 + Math.floor(Math.random() * 1000);
    const oldLink = options.has('rules') && Number(options.get('rules')) !== RULES_VERSION;
    if (shared) {
      const { experiment } = shared;
      void this.showPlanet(experiment.planet, '', '');
      ({ colony: this.colony, seed: this.seed } = experiment);
    } else {
      const planet = this.planetFromAddress();
      const rules = oldLink ? Number(options.get('rules')) : RULES_VERSION;
      // A landing would hide the words that an old link may tell another story now.
      const lands = options.has('settle') && !(oldLink && this.face.canStepIn);
      if (lands) this.landsOn = planet;
      void this.showPlanet(
        planet,
        changesUnder(rules, planet.id, options.get('change') ?? ''),
        oldLink ? OLD_LINK : this.hasEnded ? ENDED : INVITATION,
      );
      if (lands) void this.landAsAsked();
    }
    requestAnimationFrame((now) => this.frame(now));
  }

  /** Lands the colony of the address, which keeps all words about it until that has ended. */
  private async landAsAsked(): Promise<void> {
    try {
      await this.settle();
    } finally {
      this.landsOn = null;
      this.rememberInAddress();
    }
  }

  /** Lets the next frame draw the picture again. */
  redraw(): void {
    this.dirty = true;
  }

  /** Keeps drawing for a while, because something on the page moves over the picture. */
  keepDrawing(milliseconds: number): void {
    this.movingUntil = Math.max(this.movingUntil, performance.now() + milliseconds);
  }

  // -------------------------------------------------------------------------
  // Where the eye is

  /** Where on its way the eye comes to the lookout. */
  get restOn(): number {
    return this.view.restOn(innerWidth / innerHeight);
  }

  /** Whether the eye is at the window, or on the way there. */
  get isDown(): boolean {
    // The opening only passes by the window, on its way to the hill.
    if (this.opening.isOn) return false;
    const { position, isAtWindow } = this.view;
    return this.heading === null ? position > 0.7 && isAtWindow : this.heading === 1;
  }

  /** Whether the eye is on its way out into the system, or already there. */
  get isOutside(): boolean {
    return this.heading === null ? this.view.position < -0.02 : this.heading === -1;
  }

  /** Whether the eye is in orbit, or on its way there. */
  get isInOrbit(): boolean {
    return this.heading === null ? Math.abs(this.view.position) <= 0.02 : this.heading === 0;
  }

  /** Whether the eye is on its way without a hand. */
  get isTravelling(): boolean {
    return this.heading !== null;
  }

  /**
   * Two futures share one sky, but not their ships, and whoever follows a life stays at its window.
   * So the way out is only there for one whole colony, or for a planet without one.
   */
  get mayGoOut(): boolean {
    return this.worldReady && !this.other && !this.followed;
  }

  // -------------------------------------------------------------------------
  // What there is to say

  /** Whether a colony has landed, and its years wait for the eye. */
  get isWaiting(): boolean {
    return this.awaited && !this.followed && !this.other;
  }

  /** Whether nobody could live here for a day. */
  get isHopeless(): boolean {
    return !this.run && checkPlanet(this.planet.parameters, this.facts).some(isImpossible);
  }

  /** Last day that can be looked at in any of the futures that are shown. */
  get lastDay(): number {
    const { run, followed, shared, other } = this;
    if (run && followed)
      return Math.min(lastDayOf(run.state), followed.life.until + AFTER_LIFE_DAYS);
    if (run && shared) return shared.lastDay;
    return Math.max(run ? lastDayOf(run.state) : 0, other ? lastDayOf(other.state) : 0);
  }

  /** Day from which on nothing new is told: everyone is gone, or the last year has passed. */
  get overDay(): number {
    const { run, followed, shared, other } = this;
    if (followed) return this.lastDay - 1;
    if (run && shared) return endOf(run.state) ?? Infinity;
    const ends = [run, other].map((future) => (future ? (endOf(future.state) ?? Infinity) : 0));
    return Math.min(Math.max(...ends), this.lastDay - 1);
  }

  /** The ruins can be watched for years after the end, but the story is over then. */
  get isOver(): boolean {
    return this.run !== null && this.day >= this.overDay;
  }

  /** What is told now: one life, two futures, or the whole colony. */
  get telling(): Telling {
    return (this.followed ?? this.other ?? this.run)!.telling;
  }

  get watching(): Watching {
    const apart = this.followed !== null || this.other !== null;
    const { playing, day, lastDay } = this;
    return { shared: this.shared !== null, playing, apart, day, lastDay };
  }

  /** The one main action, in words. */
  get mainWords(): string {
    if (this.running && this.run) return 'Living it once more';
    if (this.running)
      return this.stillYear === null
        ? `Living through ${YEARS} years`
        : `On the way to year ${Math.floor(this.stillYear)}`;
    if (!this.run) {
      if (this.isHopeless) return 'Nobody can settle here';
      return this.earlier ? 'Settle again with this change' : 'Settle here';
    }
    if (this.isWaiting) return 'Let the years begin';
    if (this.isDown) return 'Back to space';
    const host = this.hostToday();
    return `Go down to ${host === null ? 'a' : `${this.firstName(host)}’s`} window`;
  }

  get isMainReady(): boolean {
    // Whoever settles before the land is there does not have to click again.
    return !this.running && (this.worldReady || !this.run) && !this.isHopeless;
  }

  /** What else can be done now, in the order in which it is offered. */
  get offers(): Offer[] {
    const { run, other, followed, running, shared } = this;
    const down = this.isDown;
    const orbiting = this.isInOrbit;
    const there = this.whoIsMeant();
    const offers: Offer[] = [];
    const add = (
      name: OfferName,
      isOffered: boolean,
      text: string,
      act: () => void,
      disabled = false,
    ): void => {
      if (isOffered) offers.push({ name, text, act, disabled });
    };
    const ship = down || this.isOutside ? null : this.arrival();
    add(
      'space',
      !down && (!orbiting || this.mayGoOut),
      this.isOutside
        ? 'Back to the planet'
        : (ship ?? (orbiting ? 'See the system' : 'Back to space')),
      () => this.goToSpace(),
    );
    add('another window', down && this.view.litHomes >= 2, 'Another window', () =>
      this.goToAnotherWindow(),
    );
    add('follow', there !== null, there === null ? '' : `Follow ${this.firstName(there)}`, () => {
      const person = this.whoIsMeant();
      if (this.run && person !== null)
        this.follow(lifeOf(this.run.state, this.run.state.people[person]!));
    });
    if (followed)
      add('let go', true, `Leave ${this.firstName(followed.life.person)}`, () => this.letGo());
    if (shared) return offers;
    // The end is where someone looks for the next planet.
    const isWhole = other === null && followed === null;
    add('new planet', this.isOver && !down && isWhole, 'New planet', () => this.imagine());
    add(
      'what if',
      run !== null && !this.asking && !followed,
      other ? 'What if something else' : 'What if…',
      () => this.openQuestions(),
      running,
    );
    add('live on', other !== null, 'Live on with this', () => this.liveOnWithThis());
    const deed = run?.deeds.at(-1);
    const isChanged = deed !== undefined && isWhole && !down;
    add('see without', isChanged, 'See it without this', () => this.seeWithout(), running);
    add('take back', isChanged, 'Take it back', () => this.takeBack(), running);
    // Beside another future, there is one thing to do next, and that is to ask again. Whoever has
    // just asked about somebody can follow them, and four actions do not fit on a phone.
    const mayTryAgain = run !== null && isWhole && there === null && !down;
    add('other luck', mayTryAgain, 'Try other luck', () => this.tryOtherLuck(), running);
    add('undo', run === null && this.earlier !== null, 'Undo the change', () => void this.undo());
    return offers;
  }

  /**
   * Says when the ship lands that is under way on this day. It is the way out for those who would
   * not look for one. While years pass, it would change all the time, so it waits for a pause.
   */
  private arrival(): string | null {
    if (!this.run || this.playing || this.awaited || !this.mayGoOut) return null;
    const next = nextShip(this.run.state, this.facts, this.day);
    if (next.kind !== 'flying') return null;
    return next.landsIn < 1 ? 'Ship lands today' : `Ship in ${spokenDays(next.landsIn)}`;
  }

  /** What the two futures are called while both are shown. */
  get futures(): readonly [string, string] {
    if (!this.other) return ['', ''];
    // Whoever looks back at what they did reads which life is the one without it.
    return [this.isLookingBack ? 'Without it' : 'As it was', this.other.question.label];
  }

  /** The questions that can be asked on the shown day. */
  get questions(): Question[] {
    if (!this.run) return [];
    return questionsAt(this.run.state, this.experimentWith(this.run.deeds), this.day);
  }

  /** Everything that it takes to live the colony that is shown again. */
  get experiment(): Experiment {
    return this.experimentWith(this.run?.deeds ?? []);
  }

  /** Begins to find out what decided the end of the colony that is shown. */
  readonly doubt = (): Search => {
    const { experiment, facts } = this;
    const { state } = this.run!;
    return new Search({ experiment, facts, state }, startSecondLives);
  };

  /** Everything that it takes to live this colony again, with what the visitor has done to it. */
  private experimentWith(deeds: readonly Question[]): Experiment {
    const { planet, seed, colony } = this;
    const interventions = deeds.map(({ intervention }) => intervention);
    return { ...createExperiment(planet, seed, colony, YEARS), interventions };
  }

  /** The planet and the colony as they are offered before anyone changes something. */
  get untouched(): Choices {
    return {
      parameters: this.base.parameters,
      colony: defaultColony(this.base, this.seed),
    };
  }

  /**
   * What the place is like, in one sentence. The one that somebody wrote for it holds until a dial
   * has made another kind of world out of it. From then on, the numbers speak.
   */
  get worldLine(): string {
    const { base, planet } = this;
    if (this.described?.planet !== planet || this.described.base !== base) {
      const now = describePlanet(planet.parameters, this.facts);
      const isOfItsKind = now === describePlanet(base.parameters, derivePlanet(base.parameters));
      this.described = { planet, base, line: isOfItsKind ? base.summary : now };
    }
    return this.described.line;
  }

  /** The last answer, because the page asks in every picture. */
  private described: { planet: Planet; base: Planet; line: string } | null = null;

  /**
   * The line under the name of the planet: what the place is like, and once people live there, what
   * became of the one whom the visitor got to know. While the years pass, it changes only together
   * with a new moment, so that nothing has to be read twice.
   */
  get summary(): Said {
    const { run, other, day } = this;
    const person = run && known(run.state);
    if (!run || !person) return this.worldLine;
    const told = (other ?? run).telling.beats.map((beat) => beat.day).filter((one) => one <= day);
    const at = this.playing ? (told.at(-1) ?? 0) : day;
    const before = told.findLast((one) => one < at) ?? 0;
    const line = knownLine(run.state, person, at, before);
    // The same person, as the other future knows them: their children may be others there, or none.
    const twin = other?.state.people[person.id];
    const now = other && twin ? knownLine(other.state, twin, at, before) : line;
    return now === line ? line : this.bothFutures(line, now);
  }

  /** Who is behind the window that the way down ends at, or null where nobody lives. */
  get resident(): { name: string; text: Said } | null {
    const { run, other, followed, day } = this;
    if (!run) return null;
    const who = followed
      ? portrait(run.state, followed.life.person, day)
      : this.atWindow(run.state, 0);
    const twin = other && this.atWindow(other.state, 1);
    if (!twin || twin.lines.join() === who.lines.join())
      return { name: who.name, text: [...who.lines, ...this.whereNow()].join(' ') };
    const name = twin.name === who.name ? who.name : 'One window, two lives';
    const said = (one: Portrait): string =>
      `${one.name === name ? '' : `${one.name}. `}${one.lines.join(' ')}`;
    return { name, text: this.bothFutures(said(who), said(twin)) };
  }

  /** Says so while whoever the page tells of is not in the room that the eye looks into. */
  private whereNow(): string[] {
    const { other, view } = this;
    const person = this.followed?.life.person ?? view.residents[0]?.resident ?? null;
    const gone = other || person === null ? null : view.goneOut(person);
    return gone ? [awayWords(gone.homeward)] : [];
  }

  /**
   * Whether the eye is just leaving a window. Its words stay then, so that nothing changes while
   * they move away.
   */
  get isLeavingWindow(): boolean {
    return (
      this.heading === 'rest' && this.view.position > this.restOn && !this.followed && !this.other
    );
  }

  /** Two sentences about one thing, each with the future that it belongs to. */
  private bothFutures(was: string, now: string): Said {
    return [
      { future: 'As it was', text: was },
      { future: this.other!.question.label, text: now },
    ];
  }

  private atWindow(state: ColonyState, index: number): Portrait {
    const { resident = null, last = null } = this.view.residents[index] ?? {};
    if (resident !== null) return portrait(state, resident, this.day);
    if (last !== null) return farewell(state, last, this.day);
    return { name: 'An empty room', lines: ['Nobody has lived here yet.'] };
  }

  firstName(person: number): string {
    return this.run?.state.people[person]?.name.split(' ')[0] ?? '';
  }

  /**
   * The one whom the visitor got to know, while they live here and only one future is shown. While
   * people work on their home, the eye goes to another window.
   */
  private hostToday(): number | null {
    const { run, other, followed } = this;
    if (!run || other || followed) return null;
    const host = hostOn(run.state, this.shared?.person ?? null, this.day);
    return host !== null && this.view.isHidden(host) ? null : host;
  }

  /** Who lives behind the window that the way down ends at, or lived there last. */
  private whoIsThere(): number | null {
    const [there] = this.view.residents;
    return there?.resident ?? there?.last ?? null;
  }

  /** Whoever can be followed from here on: somebody whom the visitor asked about, or the resident. */
  private whoIsMeant(): number | null {
    if (this.followed || this.other) return null;
    return this.answer?.person ?? (this.isDown ? this.whoIsThere() : null);
  }

  // -------------------------------------------------------------------------
  // What the visitor does

  /** The one main action. */
  act(): void {
    if (!this.run) {
      void this.settle();
      return;
    }
    this.say(null);
    if (this.isWaiting) this.beginYears();
    else if (this.isDown) {
      // A life that still waits for the eye would begin in orbit, where nobody sees it.
      if (this.awaited) this.stopYears();
      this.heading = 0;
    } else {
      this.stopYears();
      this.passing = this.view.position < 0;
      this.view.furnished = true;
      this.chooseWindow();
      this.view.giveBack();
      this.heading = 1;
    }
    this.face.showActions();
  }

  togglePlay(): void {
    if (!this.run || this.endRecall()) return;
    this.say(null);
    this.asking = false;
    const step = nextStep(this.watching);
    if (step === 'back to now') {
      this.moveTo(this.lastDay);
      return;
    }
    // With two futures, the story starts where they part, and a life starts with its first day.
    if (step === 'begin') this.moveTo(this.followed?.life.from ?? this.other?.question.day ?? 0);
    this.letYearsPass(step !== 'pause');
  }

  /**
   * Lets the years go on from the shown day. In a living colony, `togglePlay` leads back to today
   * from there, because a face with one key has no other way back.
   */
  goOn(): void {
    if (!this.run || this.playing) return;
    if (nextStep(this.watching) !== 'back to now') {
      this.togglePlay();
      return;
    }
    this.say(null);
    this.asking = false;
    this.letYearsPass(true);
  }

  private letYearsPass(pass: boolean): void {
    // Whoever asks for the years does not have to wait for the eye.
    this.awaited = false;
    // Whoever stops them on the way down means it, and the end of the way may not begin them again.
    if (!pass) this.opening.end();
    this.playing = pass;
    // The years would pass in the shadow of the giant.
    const covered = eclipseClock(this.planet.parameters, this.facts);
    const isCovered = covered !== null && Math.abs(this.clock - covered) < 0.03;
    if (!this.shared && this.playing && (this.holdsHour || this.view.calm) && isCovered)
      this.startEvening(false);
    this.toldSeconds = this.telling.secondsAt(this.day);
    this.face.showActions();
  }

  /** Goes to a day by hand. The years stop there. */
  jumpTo(day: number): void {
    this.stopYears();
    this.moveTo(day);
  }

  /**
   * Goes to a day under a hand that may go on. The next picture shows the day, and the town follows
   * with the one after it, because that takes longer. Of several days in between, it gets the last.
   */
  pullTo(day: number): void {
    if (!this.run) return;
    this.stopYears();
    this.day = clamp(day, 0, this.lastDay);
    this.pulled ??= 'said';
    this.face.move(this.day);
    this.redraw();
  }

  /** Chooses the hour of the day, as a share of it, or the day in the sky where no star moves. */
  chooseHour(share: number): void {
    this.say(null);
    this.holdsHour = true;
    const { view } = this;
    if (view.skyLength > 0) view.skyDays = share * view.skyLength;
    else {
      this.clock = share;
      this.evening = null;
      view.setMoment(this.day, this.clock);
    }
    this.face.showHour();
    this.redraw();
  }

  /**
   * Lets the star go on to a later hour while the eye is on its way, or chooses that hour at once.
   * The light then stays there, unless it `goesOn`, as after a page was loaded anew.
   */
  passTo(share: number, goesOn = false): void {
    const { clock } = this;
    if (this.view.skyLength > 0 || share < clock || share > clock + 0.2) {
      this.chooseHour(share);
    } else this.evening = { from: clock, to: share, passed: 0, seconds: EVENING_ON_THE_WAY };
    this.holdsHour = !goesOn;
  }

  /** Where somebody is now, for a page that is loaded anew, or null without a colony of one's own. */
  get place(): Place | null {
    const { view, clock } = this;
    if (this.shared || !this.run || this.running) return null;
    const isLow = view.camera.isFree ? view.camera.at.size < 3000 : view.position > 0.3;
    const at = this.isDown ? 'window' : isLow || this.heading === 'rest' ? 'town' : 'space';
    return { day: this.day, clock: this.evening?.to ?? clock, at };
  }

  /** The year at which the address wants its town to be shown, or null. */
  private get stillYear(): number | null {
    return this.options.has('still') ? Number(this.options.get('still')) || 0 : null;
  }

  /** The moment in the address belongs to its first landing. Later ones begin at their beginning. */
  private forgetMoment(): void {
    for (const name of MOMENT) this.options.delete(name);
  }

  /** Whether an hour can be chosen: somewhere outside, no hour of the day can be seen. */
  get hasHours(): boolean {
    return (
      !this.shared &&
      this.facts.star !== null &&
      (this.view.skyLength > 0 || !this.planet.parameters.tidallyLocked) &&
      !this.isOutside
    );
  }

  /**
   * The hour at which a giant covers the star, or null. It passes within a minute of a day
   * there, so few would meet one. Whoever pauses is told its hour.
   */
  get eclipseHour(): number | null {
    // While the years wait for the eye, it would push them aside when it leaves.
    if (!this.hasHours || this.playing || this.awaited) return null;
    return eclipseClock(this.planet.parameters, this.facts);
  }

  watchEclipse(): void {
    const { clock } = this;
    const goal = eclipseClock(this.planet.parameters, this.facts);
    if (goal === null) return;
    this.say(null);
    // Forward through the night: the star rises, and the giant takes it away.
    const to = goal > clock ? goal : goal + 1;
    const seconds = this.view.calm ? 0.01 : ECLIPSE_SECONDS;
    this.evening = { from: clock, to, passed: 0, seconds };
    this.holdsHour = true;
    // The heap is the place from which people see it.
    if (this.awaited) this.stopYears();
    if (this.run && !this.followed) this.heading = 'rest';
    this.redraw();
  }

  /** Sends the eye to one of the places of its way. Years that have begun go on. */
  goTo(place: 'window' | 'town' | 'planet' | 'system'): void {
    const { view } = this;
    this.say(null);
    if (this.isLooking) {
      // The eye leaves the ground first. Else the way out would move a picture that somebody stands in.
      void this.lookAt(null);
      if (place !== 'system') return;
      view.stands = null;
    }
    if (this.awaited || place === 'system' || this.isOutside) this.stopYears();
    this.passing = place === 'system' ? view.position > 0 : view.position < 0;
    if (place === 'window') {
      this.stopYears();
      view.furnished = true;
      this.chooseWindow();
      view.giveBack();
      this.heading = 1;
    } else this.heading = place === 'town' ? 'rest' : place === 'planet' ? 0 : -1;
    this.face.showActions();
  }

  private goToSpace(): void {
    const { view } = this;
    const out = this.mayGoOut && !this.isOutside && (this.isInOrbit || this.arrival() !== null);
    this.say(null);
    // Years that have begun go on in orbit. Those that wait for the eye do not begin there.
    if (this.awaited || out || this.isOutside) this.stopYears();
    this.passing = out && view.position > 0;
    this.heading = out ? -1 : 0;
    this.face.showActions();
  }

  private goToAnotherWindow(): void {
    this.say(null);
    if (this.followed) this.letGo();
    this.leaveHost();
    this.view.retarget(true);
    this.stopYears();
    this.heading = 1;
    this.face.showResident();
    this.face.showActions();
  }

  private tryOtherLuck(): void {
    this.seed = 1 + (this.seed % 1000);
    this.earlier = null;
    this.colony = { ...this.colony, name: defaultColony(this.planet, this.seed).name };
    this.face.showColonyControls();
    void this.settle();
  }

  /** Draws a new planet by lot. */
  imagine(): void {
    void this.showPlanet(generatePlanet(1 + Math.floor(Math.random() * 99_999)));
  }

  /** Changes the crew, its cargo, or its luck. */
  changeColony(next: ColonyParameters, luck: number): void {
    const name = luck === this.seed ? next.name : defaultColony(this.planet, luck).name;
    this.colony = { ...next, name };
    this.seed = luck;
    this.forget();
    this.rememberInAddress();
  }

  changeParameters(parameters: PlanetParameters, resting: boolean): void {
    const { standing } = this;
    if (resting && standing && JSON.stringify(parameters) === JSON.stringify(standing.parameters)) {
      // A hand has come back to where it was, so the land and the town on it can stay.
      this.planet = standing;
      this.facts = derivePlanet(parameters);
      this.face.showFacts();
      if (!this.worldReady) void this.loadWorld(false);
      return;
    }
    this.planet = editedPlanet(this.planet, parameters);
    this.facts = derivePlanet(this.planet.parameters);
    this.face.showFacts();
    if (!resting) return;
    this.forget();
    this.rememberInAddress();
    void this.loadWorld(false);
  }

  /** The places that the program proposes on the shown planet. */
  findPlaces(): Promise<Prospect[]> {
    return this.jobs.places(homeOf(this.planet));
  }

  /** Whether somebody looks at a place on natural ground, where nobody has landed yet. */
  get isLooking(): boolean {
    return this.wild !== null && this.wild === this.planet;
  }

  /**
   * Goes to a place before anybody lands there, or back into orbit. From orbit the eye falls down to it.
   * From one place to the next it stays at the same hour, and the one melts over the other.
   */
  async lookAt(place: Prospect | null): Promise<void> {
    if (this.running || this.run || this.shared || (!place && !this.planet.landing)) return;
    const { view } = this;
    const stood = view.stands !== null;
    this.planet = place?.planet ?? homeOf(this.planet);
    this.facts = derivePlanet(this.planet.parameters);
    this.wild = place && this.planet;
    this.heading = null;
    view.position = 0;
    if (place) {
      const { heading, down, clock } = place.proposal;
      this.goesTo = { gaze: { heading, down }, share: stood || view.calm ? 1 : 0 };
      if (!stood) {
        this.evening = null;
        this.clock = clock;
      }
    }
    this.face.showFacts();
    this.rememberInAddress();
    await this.loadWorld(false);
  }

  /** Lets one day pass within seconds. Where no star moves, nothing happens. */
  passDay(): void {
    if (!this.hasHours || this.view.skyLength > 0) return;
    const { clock } = this;
    this.evening = { from: clock, to: clock + 1, passed: 0, seconds: ONE_DAY_SECONDS };
    this.redraw();
  }

  /** Falls on toward the place. High in the air, the eye waits until the card can draw the ground. */
  private passFall(seconds: number): boolean {
    const { stands, stage } = this.view;
    if (!stands || stands.share >= 1) return false;
    const waits = stands.share > FALL.waitsAt && !(stage.isComplete && stage.isWarm);
    if (!waits) stands.share = Math.min(1, stands.share + seconds / FALL.seconds);
    return true;
  }

  /** Stops the years, or keeps them from beginning by themselves. */
  stopYears(): void {
    this.playing = false;
    this.endRecap();
    this.awaited = false;
    if (this.opening.end()) this.heading = 'rest';
  }

  /**
   * Begins the years, wherever the eye is. The first moment could be read on the way, so whoever
   * has waited for the eye, or no longer wants to, gives it only a first look.
   */
  private beginYears(look = FIRST_LOOK_SECONDS): void {
    this.stopYears();
    this.togglePlay();
    this.toldSeconds = Math.max(this.toldSeconds, this.telling.afterReading(this.day) - look);
  }

  /** Points the way down at the window of somebody known, or at the best one if they are gone. */
  private chooseWindow(): void {
    // Whoever follows a life comes back to its window.
    if (this.followed) {
      this.view.retarget();
      return;
    }
    this.host = this.hostToday();
    this.keepsUp = this.host !== null;
    this.view.follow(this.host);
    if (this.host === null) this.view.retarget();
  }

  /** Gives the window at the end of the way down back to whoever lives there. See `View.follow`. */
  private leaveHost(isMoving = false): void {
    if (this.host !== null) this.view.follow(null, isMoving);
    this.host = null;
    this.keepsUp = false;
  }

  /** Sends the eye somewhere, and lets the years begin once it is there. */
  private playFrom(goal: 1 | 'rest'): void {
    const { view } = this;
    // Only the moment that the address asks for stands still, and nothing that somebody asks later.
    const still = this.options.has('still') && !this.hasArrived;
    const place = goal === 'rest' ? this.restOn : goal;
    const { isFree } = view.camera;
    const isAbove = isFree || view.position < place;
    if (view.position < 0 || goal === 1 || (!still && isAbove)) this.heading = goal;
    this.passing = view.position < 0;
    const isFar = isFree || Math.abs(place - view.position) > NEARLY_THERE;
    this.awaited = !still && isFar && this.heading === goal;
    this.playing = !still && !this.awaited;
  }

  /** What the address wants done belongs to its own colony, whether that one has landed or not. */
  private forgetWishes(): void {
    this.sharedDeeds = [];
    this.sharedQuestion = null;
    this.sharedLife = null;
  }

  /** Stops a run that nobody waits for any more. */
  private stopRunning(): void {
    if (this.running) this.landsOn = null;
    this.runTicket += 1;
    this.running = false;
    this.curtain?.promise(null);
    this.jobs.stopRun();
  }

  /**
   * Answers whoever pointed at something, or ends the answer. Every move through time or space has
   * to clear it, because it holds for one moment.
   */
  say(next: Reply | null, place: Visit['answerPlace'] = null, deeds: readonly Deed[] = []): void {
    if (!next && !this.answer) return;
    this.answer = next;
    this.answerPlace = place;
    this.deeds = next ? deeds : [];
    this.face.showAnswer();
    this.face.showResident();
    this.face.showActions();
  }

  /** Tells the life of one person, and keeps the eye at their window through all their homes. */
  follow(life: Life): void {
    if (!this.run) return;
    this.dropOther();
    this.host = null;
    const { state } = this.run;
    this.followed = { life, telling: new Telling([state], life.moments) };
    const today = this.shared?.lastDay;
    this.face.showYears({ state, years: YEARS, marks: life.moments, today });
    this.face.tellLife(life);
    this.rememberInAddress();
    this.face.openPage('story', true);
    this.moveTo(life.from);
    this.view.follow(life.person);
    this.view.furnished = true;
    this.playFrom(1);
    this.toldSeconds = this.followed.telling.secondsAt(life.from);
    this.face.showResident();
    this.face.showActions();
  }

  /** Says who somebody is on the shown day, if one colony or its past is shown. */
  introduce(person: number, future: number, place: Visit['answerPlace']): void {
    const state = future === 1 ? this.other?.state : this.run?.state;
    if (!state?.people[person]) return;
    const { name, lines } = portrait(state, person, this.day);
    this.say({ text: [`${name}.`, ...lines].join(' '), person }, place);
  }

  /** Follows somebody by their number in the record. */
  followPerson(person: number): void {
    const { run } = this;
    if (run?.state.people[person]) this.follow(lifeOf(run.state, run.state.people[person]));
  }

  /** Goes back from one life to the story of the whole town. */
  letGo(): void {
    if (this.run) this.showAlone(this.run, this.day);
  }

  /** Shows one colony by itself again. Years that are passing go on from the same day. */
  private showAlone(lived: Lived, at: number): void {
    this.dropOther();
    this.show(lived);
    this.moveTo(at);
    this.toldSeconds = lived.telling.secondsAt(this.day);
  }

  /** Lets go of the other future, or of the one life. The run that was lived stays. */
  private dropOther(): void {
    if (this.followed) this.view.follow(null);
    this.followed = null;
    this.other = null;
    this.asking = false;
    this.jobs.stopLucks();
  }

  /** Shows what could have been different on the day that is shown. */
  openQuestions(): void {
    if (!this.run) return;
    const { state } = this.run;
    this.stopYears();
    this.asking = true;
    this.face.openPage('story', true);
    // Once all is over, the time to ask about is some years before the end.
    const end = endOf(state);
    if (this.day >= (end ?? lastDayOf(state)) - 1)
      this.moveTo(end === null ? this.day * 0.5 : Math.max(end * 0.6, end - 15 * DAYS_PER_YEAR));
    else this.face.showQuestions();
    this.face.showActions();
  }

  closeQuestions(): void {
    this.asking = false;
    this.face.showActions();
  }

  /** Lives the colony again with one thing changed, and shows both futures from `start` on. */
  async ask(question: Question, start = question.day): Promise<void> {
    const lived = this.run;
    const changed = await this.liveWith(question, true);
    if (lived && changed) this.showBoth(lived, changed, question, start);
  }

  /**
   * Does something to the colony that is shown. From this day on it lives another life, and that is
   * now its only one. What was done on later days no longer happens.
   */
  async stepIn(question: Question): Promise<void> {
    const { playing } = this;
    const changed = await this.liveWith(question, false);
    if (changed) this.adopt(changed, question.day, playing);
  }

  /**
   * Lives the colony that is shown again with one thing changed, to be shown in its place or
   * `isBeside` it. Null if nothing came of it.
   */
  private async liveWith(question: Question, isBeside: boolean): Promise<Lived | null> {
    const lived = this.run;
    // Nothing can change what happens to the shared colony.
    if (!lived || this.running || this.shared) return null;
    // The picture must not show a future that nobody can ask about any more.
    if (this.other) this.showAlone(lived, this.day);
    this.dropOther();
    this.leaveHost();
    this.running = true;
    this.stopYears();
    this.face.showActions();
    // Whoever steps in lives on from that day. Two futures side by side differ in one thing only, so what
    // was done later happens in both, as it does under the other lucks.
    const deeds = lived.deeds.filter(
      ({ intervention }) => isBeside || intervention.day <= question.day,
    );
    this.runTicket += 1;
    const ticket = this.runTicket;
    let result: Awaited<ReturnType<Jobs['fork']>> = null;
    try {
      result = await this.jobs.fork(this.experimentWith(deeds), question);
    } catch (error) {
      if (ticket === this.runTicket) this.fail('This run broke off. Try something else.', error);
    }
    if (ticket !== this.runTicket) return null;
    if (!result) {
      this.running = false;
      this.face.showActions();
      return null;
    }
    // The picture goes on while the town of that other life is laid out.
    if (isBeside || !this.face.canStepIn) await this.view.begin(result.state);
    else await this.view.prepare(result.state);
    if (ticket !== this.runTicket) return null;
    this.running = false;
    const { planet, colony, seed } = lived;
    const founding = foundingLine(result.state, planet.parameters, this.facts);
    const telling = new Telling([result.state], chooseBeats(result.state, founding));
    const changed = [...deeds, question];
    return { planet, colony, seed, ...result, telling, deeds: changed, before: lived };
  }

  /** Shows a colony and what becomes of it with one thing changed, side by side. */
  private showBoth(
    lived: Lived,
    changed: Lived,
    question: Question,
    start: number,
    isLookingBack = false,
  ): void {
    // Somebody may have been followed meanwhile, whose life belongs to what was shown before.
    this.dropOther();
    const founding = foundingLine(lived.state, this.planet.parameters, this.facts);
    const beats = tellBoth(lived.state, changed.state, question, founding);
    const telling = new Telling([lived.state, changed.state], beats);
    this.run = lived;
    this.other = { question, state: changed.state, report: changed.report, telling, changed };
    this.isLookingBack = isLookingBack;
    this.view.setRun(lived.state, changed.state);
    this.face.showYears({
      state: lived.state,
      years: YEARS,
      marks: telling.beats,
      other: { state: changed.state, day: question.day },
    });
    const answer = new Answer(lived, changed, question, YEARS, () =>
      this.showAlone(lived, this.day),
    );
    this.face.tellBoth(answer.node);
    const both = [lived, changed].map(({ deeds }) => this.experimentWith(deeds)) as [
      Experiment,
      Experiment,
    ];
    this.jobs.tryLucks(
      both,
      question,
      LUCKS,
      (trial) => {
        if (this.other?.question === question) answer.add(trial);
      },
      () => answer.fail(),
    );
    this.borderStart = performance.now();
    this.rememberInAddress();
    this.face.openPage('story', true);
    this.moveTo(start);
    this.playFrom('rest');
    this.toldSeconds = telling.secondsAt(start);
    this.face.showActions();
  }

  /** Lets the colony live on in the future that is shown beside it. */
  private liveOnWithThis(): void {
    const { other, day, playing } = this;
    if (other) this.adopt(other.changed, Math.max(day, other.question.day), playing);
  }

  /** Makes another life of the colony the one that is shown, from a day on. */
  private adopt(lived: Lived, day: number, playing: boolean): void {
    // The picture keeps a town that it shows already where it is, beside the other one.
    if (this.other && this.run) this.view.setRun(this.run.state);
    this.showAlone(lived, day);
    if (playing) this.togglePlay();
    this.face.showActions();
  }

  /** Shows what would have become of the colony without the last thing that was done to it. */
  private seeWithout(): void {
    const { run, day } = this;
    const deed = run?.deeds.at(-1);
    if (run?.before && deed) this.showBoth(run.before, run, deed, Math.max(day, deed.day), true);
  }

  /** Lets the last thing that was done never have happened. */
  private takeBack(): void {
    const { run } = this;
    const deed = run?.deeds.at(-1);
    if (run?.before && deed) this.adopt(run.before, Math.min(this.day, deed.day), false);
  }

  moveBorder(share: number): void {
    this.borderStart = null;
    this.border = clamp(share, 0, 1);
    this.redraw();
  }

  /** Forgets the run, because its conditions no longer hold. */
  private forget(): void {
    this.forgetWishes();
    if (this.running) {
      this.stopRunning();
      this.face.showActions();
    }
    if (!this.run) return;
    this.dropOther();
    this.earlier = this.run;
    this.leftOn = this.day;
    this.run = null;
    this.face.showEarlierYears(this.earlier.state);
    this.keepLastFrame();
    this.view.clearRun();
    this.town = null;
    this.stopYears();
    this.host = null;
    this.say(null);
    this.day = 0;
    this.face.showSummary();
    // Whoever changes a planet from far outside wants to see the orbits change.
    if ((this.heading !== null && this.heading !== -1) || this.view.position > 0) this.heading = 0;
    this.face.showActions();
  }

  private loadWorld(chosen: boolean): Promise<void> {
    this.standing = this.planet;
    let placed!: () => void;
    this.landPlaced = new Promise((done) => (placed = done));
    this.landRaised = this.raiseLand(chosen, placed).finally(placed);
    return this.landRaised;
  }

  private async raiseLand(chosen: boolean, placed: () => void): Promise<void> {
    const { view, shared, curtain } = this;
    // An edit of a planet that is still on its way has to bring it into the picture as well.
    const arriving = chosen || this.slideEnd === 1;
    this.worldReady = false;
    this.face.showActions();
    const wanted = this.planet;
    // Nobody may see one world under the name of another.
    if (curtain?.isUp && !this.hasStill) curtain.cover(null);
    if (curtain?.isUp && this.hasStill)
      this.rehearsed ??= this.face.rehearse?.(curtain.picture) ?? null;
    let world: WorldData | null;
    let survey: Survey | null;
    let doing = wordsForStep('place', wanted.name);
    const turns = new TakingTurns(doing, (words) => {
      if (wanted === this.planet) curtain?.say(words);
    });
    const say = (words: string): void => {
      doing = words;
      turns.step(words);
    };
    // The card has nothing to do yet, and much before it that is the same for every world.
    let warming = curtain?.isUp ? this.warmUp(curtain, wanted, turns) : null;
    try {
      survey = (await shared?.survey()) ?? null;
      const { name } = wanted;
      const raised = this.jobs.world(
        wanted,
        { segments: this.quality.terrainSegments, wears: wearsLand(this.options) },
        (step) => say(wordsForStep(step, name)),
        this.isLooking,
      );
      // It is only waited for below, and may fail before that.
      raised.catch(() => {});
      if (arriving) await this.gone;
      if (arriving && wanted === this.planet && this.slidesIn) {
        this.coverFor(true);
        curtain?.say(doing);
        // The new land goes to the card in one piece, so what covers for it has to be on the screen before.
        await this.nextPicture();
      }
      world = await raised;
      await this.patterns;
    } catch (error) {
      warming?.stop();
      this.fail(
        shared
          ? 'The land of this colony could not be built just now. Nothing of it is lost. Open the page again.'
          : 'This planet could not be built. Change a value or choose another one.',
        error,
      );
      return;
    }
    // Someone has chosen another planet in the meantime.
    if (!world || wanted !== this.planet) {
      warming?.stop();
      return;
    }
    if (!arriving) this.keepLastFrame();
    view.setWorld(wanted, world, survey);
    view.stands = this.isLooking ? this.goesTo : null;
    this.town = null;
    if (arriving) this.clock = shared?.clock ?? arrivalClock(wanted.parameters, this.facts);
    view.setMoment(0, this.clock);
    placed();
    // The graphics card first has to learn how to draw it. Meanwhile, the page goes on.
    const tell = (): void => say(wordsForCard(view.stage.readiness));
    tell();
    const telling = setInterval(tell, 400);
    await view.prepared();
    clearInterval(telling);
    if (wanted !== this.planet) return;
    this.worldReady = true;
    if (curtain?.isUp) {
      warming ??= this.warmUp(curtain, wanted, turns);
      await warming.finish();
      if (view.stage.isSlowCard) remember(MACHINE, new Set(['slow-card']));
      if (wanted !== this.planet) return;
      view.slide = 0;
      this.slideEnd = 0;
      this.redraw();
      await this.nextPicture();
      this.catchesUp = true;
      await view.stage.drawn(MOST_FOR_CARD).finally(() => (this.catchesUp = false));
      if (wanted !== this.planet) return;
      await curtain.leave();
      if (wanted !== this.planet) return;
    } else if (arriving) this.slideTo(-1, 0);
    // Nobody has to wait for bad weather.
    void this.jobs.stormAir(world.look).then((storms) => {
      if (storms && view.setStormAir(wanted, storms)) this.redraw();
    }, console.error);
    this.face.showHour();
    this.face.showActions();
    this.redraw();
  }

  /**
   * Lets the card draw once with each program behind the still picture. The first picture needs many of them,
   * and would stop the page for seconds without a sign. Begun before the world is there, it takes what all
   * worlds share, and with `finish` the rest. What it counts takes turns with what else the page does.
   */
  private warmUp(
    curtain: Arrival,
    wanted: Planet,
    turns: TakingTurns,
  ): { stop: () => void; finish: () => Promise<void> } {
    let [isWhole, isOver] = [false, false];
    const isWanted = (): boolean => wanted === this.planet && !isOver;
    const count = (progress: Progress): void => {
      if (!isWanted()) return;
      turns.count(isWhole);
      curtain.count(wordsForFirstDraws(progress), progress, ONLY_ONCE);
    };
    const begin = (): Promise<void> =>
      this.view.stage
        .warmUpBehind(
          {
            ...{ ...WARMING_MILLISECONDS, isWanted, isWhole: () => isWhole },
            // What the glass draws meanwhile would be taken for the time that a first draw needs.
            free: Promise.all([this.patterns, this.rehearsed]),
            onIdle: () => turns.pause(),
            onBegin: () => curtain.say(FIRST_PICTURE),
          },
          count,
        )
        // Without it, the page only stops more often. Nobody may be left behind the still picture for that.
        .catch(console.error);
    const done = begin();
    return {
      stop: () => {
        isOver = true;
        turns.stop();
      },
      finish: () => {
        isWhole = true;
        return done;
      },
    };
  }

  /** Brings a planet into the picture. `changes` holds what someone changed about it before. */
  async showPlanet(next: Planet, changes = '', words = INVITATION): Promise<void> {
    this.base = next;
    const chosen = readChanges(changes, this.untouched);
    this.planet = { ...next, parameters: chosen.parameters };
    if (chosen.at) this.planet = landedAt(this.planet, chosen.at);
    this.colony = chosen.colony;
    this.facts = derivePlanet(this.planet.parameters);
    this.stopRunning();
    this.dropOther();
    this.run = null;
    this.earlier = null;
    this.stopYears();
    this.host = null;
    this.say(null);
    this.evening = null;
    this.day = 0;
    this.heading = null;
    this.view.resting = false;
    this.drift = 0;
    this.rememberInAddress();
    this.face.showPlanet(words);
    if (this.worldShown) {
      this.forgetMoment();
      this.forgetWishes();
    }
    this.slidesIn = this.worldShown;
    this.gone = this.worldShown ? this.leave() : Promise.resolve();
    this.worldShown = true;
    this.face.showActions();
    await this.loadWorld(true);
  }

  private planetFromAddress(): Planet {
    return planetNamed(this.options.get('planet') ?? FIRST_WORLD) ?? findPreset(FIRST_WORLD);
  }

  /** Keeps the address in step, so that a planet worth keeping can be opened and shared again. */
  private rememberInAddress(): void {
    // The shared colony has one address, whatever somebody looks at there.
    if (this.shared) return;
    const address = new URL(location.href);
    const set = (name: string, value: string | null): void => {
      if (value) address.searchParams.set(name, value);
      else address.searchParams.delete(name);
    };
    // Whoever has left a living colony, or has none of their own, looks at the worlds.
    set('shared', null);
    set('planet', this.base.id.replace('random-', 'r'));
    // Until the colony that somebody asked for has landed, the address says it best. A page that is loaded anew
    // during the opening would otherwise begin with an empty planet and other luck.
    if (this.landsOn !== this.base) {
      // The luck belongs to the address only once someone has lived with it.
      set('seed', this.run && String(this.seed));
      set('rules', this.run && String(RULES_VERSION));
      // Whoever steps in has made a colony of their own. Loading the page anew may not take it away.
      if (this.face.canStepIn) set('settle', this.run && 'yes');
      // Done again in the order of their days, or an earlier one would take back what was done after it.
      const inOrder = this.run?.deeds.toSorted((a, b) => a.intervention.day - b.intervention.day);
      set('did', inOrder ? inOrder.map(writeQuestion).join('*') : null);
      set('if', this.other && writeQuestion(this.other.question));
      set('life', this.followed && String(this.followed.life.person));
    }
    for (const name of MOMENT) if (!this.options.has(name)) set(name, null);
    const { parameters } = homeOf(this.planet);
    const at = this.planet.landing?.point;
    set('change', writeChanges(this.untouched, { parameters, colony: this.colony, at }));
    writeAddress(address);
  }

  /**
   * The first day after the landing on which the sky before the hill is open, or day 0 if none is near. The
   * eye comes to rest there, and a gray deck would be the first that somebody sees of a world.
   */
  private clearDay(): number {
    const [, next] = this.telling.beats;
    // Nothing that the story tells may be passed over.
    const within = Math.min(CLEAR_WITHIN_DAYS, this.lastDay, (next?.day ?? Infinity) - 1);
    return this.view.clearDayFrom(0, within);
  }

  /** Lets the star go to the hour at which its world opens. Where it never moves, nothing happens. */
  private startEvening(withEclipse = !this.view.calm): void {
    const { clock, view } = this;
    this.holdsHour = false;
    const goal = view.openingClock(withEclipse);
    if (goal === null) return;
    // A star goes only forward. Where it stands low enough already, it stays.
    const isPast = goal < clock;
    if (isPast && clock - goal < STAYS_WITHIN) return;
    const to = isPast ? goal + 1 : goal;
    const usual = this.awaited ? EVENING_ON_THE_WAY : EVENING_SECONDS;
    const seconds = to - clock > 0.5 ? Math.max(usual, ECLIPSE_SECONDS) : usual;
    this.evening = { from: clock, to, passed: 0, seconds };
  }

  private fail(words: string, error: unknown): void {
    console.error(error);
    this.curtain?.give();
    this.face.fail(words);
    this.face.openPage('planet');
    this.face.showActions();
  }

  async settle(): Promise<void> {
    if (checkPlanet(this.planet.parameters, this.facts).some(isImpossible)) return;
    // The world of this landing, whatever somebody changes while it is being lived.
    const { planet, facts, colony, seed, options } = this;
    this.dropOther();
    this.running = true;
    this.stopYears();
    if (this.isLooking) {
      // Whoever builds here levels the ground.
      this.wild = null;
      void this.loadWorld(false);
    }
    this.face.showActions();
    if (this.landed > 0) this.forgetMoment();
    const { stillYear } = this;
    if (!this.worldReady)
      this.curtain?.promise(stillYear === null ? LANDS_BY_ITSELF : standsSince(stillYear));
    const experiment = createExperiment(planet, seed, colony, YEARS);
    this.runTicket += 1;
    const ticket = this.runTicket;
    let result: Awaited<ReturnType<Jobs['run']>> = null;
    try {
      result = await this.jobs.run(experiment);
    } catch (error) {
      if (ticket === this.runTicket)
        this.fail('This run broke off. Try other luck or another value.', error);
    }
    if (ticket !== this.runTicket) return;
    if (result) {
      // Whoever has settled early waits for the land. The town is laid out while it still appears.
      await this.landPlaced;
      if (ticket !== this.runTicket) return;
      await this.view.begin(result.state, this.face.canStepIn);
      await this.landRaised;
    }
    if (ticket !== this.runTicket) return;
    this.curtain?.promise(null);
    this.running = false;
    if (!result || !this.worldReady) {
      this.face.showActions();
      return;
    }
    // Somebody may have been followed meanwhile, whose life belongs to what was shown before.
    this.dropOther();
    const { state } = result;
    const founding = foundingLine(state, planet.parameters, facts);
    const telling = new Telling([state], chooseBeats(state, founding));
    this.landed += 1;
    this.show({ planet, colony, seed, ...result, telling, deeds: [], before: null });
    this.face.openPage('story');
    await this.repeatDeeds();
    if (!this.run) return;
    const { state: now } = this.run;
    // Whoever follows a link to two futures sees both, from the landing on.
    const question = this.sharedQuestion && readQuestion(now, this.sharedQuestion);
    this.sharedQuestion = null;
    const person = now.people[this.sharedLife ?? -1];
    this.sharedLife = null;
    const asked = options.has('still') || Boolean(question) || person !== undefined;
    const arrival = { world: this.base.id, asked, calm: this.view.calm };
    const isFree = !this.shared && this.opening.choosesDay(arrival);
    this.opening.begin(arrival);
    this.moveTo(isFree ? this.clearDay() : (this.stillYear ?? 0) * DAYS_PER_YEAR);
    if (this.opening.isOn) this.chooseWindow();
    this.playFrom(this.opening.isOn ? 1 : 'rest');
    if (options.has('hour')) this.holdsHour = true;
    else this.startEvening();
    this.toldSeconds = 0;
    this.face.showActions();
    if (question) await this.ask(question, this.day);
    if (person && !question) {
      const { day } = this;
      this.follow(lifeOf(now, person));
      // A page that is loaded anew goes on with that life where somebody was in it.
      if (options.has('still') && day > this.day) this.moveTo(day);
    }
    this.hasArrived = true;
  }

  /** Does everything again that was done to the colony of the address. */
  private async repeatDeeds(): Promise<void> {
    const deeds = this.sharedDeeds;
    this.sharedDeeds = [];
    for (const text of deeds) {
      const question = this.run && readQuestion(this.run.state, text);
      if (question) await this.stepIn(question);
    }
  }

  /**
   * Builds the town of a colony. Whoever can step in never knows how it goes on, and neither does
   * its plan. So it keeps room for what may come, and no house moves when somebody steps in.
   */
  private build(state: ColonyState): void {
    const isHere = this.town?.state === state;
    if (!this.face.canStepIn || isHere) this.view.setRun(state);
    else {
      // The same place with another past is another town.
      if (this.town?.landed !== this.landed) this.view.clearRun();
      this.view.grow(state);
    }
    this.town = { state, landed: this.landed };
  }

  /** Puts a colony on the planet, on the line of years, and into the story. */
  private show(lived: Lived): void {
    this.leaveHost();
    this.run = lived;
    const { state, telling } = lived;
    const marks = telling.beats;
    if (this.shared) {
      const today = this.shared.lastDay;
      this.view.grow(state);
      this.face.showYears({ state, years: 0, marks, today, seen: today });
      this.face.tell();
      return;
    }
    this.build(state);
    this.face.showYears({ state, years: YEARS, marks, earlier: this.earlier?.state });
    this.face.tell(this.earlier?.report);
    this.rememberInAddress();
  }

  /** Brings back the planet and the colony from before the last change. */
  private async undo(): Promise<void> {
    if (!this.earlier) return;
    const old = this.earlier;
    // It may have landed at the very place where somebody stands now. Its ground is leveled.
    this.wild = null;
    this.earlier = null;
    this.stopRunning();
    this.run = null;
    this.stopYears();
    ({ planet: this.planet, colony: this.colony, seed: this.seed } = old);
    this.facts = derivePlanet(this.planet.parameters);
    this.face.showFacts();
    this.face.showControls();
    await this.loadWorld(false);
    const isStill = (): boolean => this.planet === old.planet && this.worldReady;
    if (!isStill()) return;
    await this.view.begin(old.state, this.face.canStepIn);
    if (!isStill() || this.run || this.running) return;
    this.show(old);
    this.face.openPage('story');
    // Whoever lives with a colony does not know its end yet, and goes on where they left it.
    this.moveTo(this.face.canStepIn ? this.leftOn : lastDayOf(old.state));
  }

  moveTo(target: number): void {
    this.pulled = null;
    if (!this.run) return;
    const last = this.lastDay;
    this.say(null);
    this.day = clamp(target, 0, last);
    // Whoever is gone leaves the room to others.
    if (this.host !== null && this.host !== this.hostToday()) this.leaveHost(true);
    this.view.setMoment(this.dayInView, this.clock);
    this.face.move(this.day);
    this.face.showSummary();
    this.face.showResident();
    this.face.showQuestions();
    if (this.day >= last) this.playing = false;
    this.face.showActions();
    this.redraw();
  }

  // -------------------------------------------------------------------------
  // The shared colony

  /** Lets a living colony go on up to a day. */
  private readonly live: Means['live'] = async (source, today) => {
    const lived = await this.jobs.shared(source, today);
    // The picture goes on while the next state is read.
    if (lived && lived !== 'stuck' && 'state' in lived) await this.view.prepare(lived.state);
    return lived;
  };

  /**
   * Founds a colony of one's own on the planet that is shown. It lands now and lives by the real
   * calendar from here on. Returns whether the browser can keep it.
   */
  foundOwn(): boolean {
    if (this.run || this.shared || this.isHopeless) return false;
    const { planet, colony } = this;
    const own = foundOwn({ planet, colony }, this.live);
    if (!own) return false;
    this.stopRunning();
    this.earlier = null;
    // The hour there is another one from now on, and the light would jump.
    if (this.worldReady) this.keepLastFrame();
    this.shared = own;
    ({ colony: this.colony, seed: this.seed } = own.experiment);
    this.ownInAddress();
    this.lastAttended = this.lastWhole = -Infinity;
    this.face.showPlanet('');
    this.face.showActions();
    return true;
  }

  /** Goes back to the colony of one's own that lives already. */
  goToOwn(): void {
    const own = this.shared ? null : keptOwn(this.live);
    if (!own) return;
    this.forget();
    this.shared = own;
    this.ownInAddress();
    this.lastAttended = this.lastWhole = -Infinity;
    void this.showPlanet(own.experiment.planet, '', '');
    ({ colony: this.colony, seed: this.seed } = own.experiment);
  }

  /** Loading the page again, or keeping its address, leads back to one's own colony. */
  private ownInAddress(): void {
    const address = new URL(location.href);
    address.search = '';
    for (const [name, value] of this.options)
      if (!OF_A_PLANET.includes(name)) address.searchParams.set(name, value);
    address.searchParams.set('shared', OWN);
    writeAddress(address);
  }

  /** Goes from a living colony back to the worlds. It lives on without anybody who looks. */
  leaveLiving(): void {
    if (!this.shared) return;
    const isOwn = this.shared.ownPlan !== null;
    this.stopRunning();
    this.shared = null;
    this.forget();
    // Its years are not a century that somebody could go back to.
    this.earlier = null;
    this.base = planetNamed(this.base.id) ?? this.base;
    this.seed = 1 + Math.floor(Math.random() * 1000);
    // Whoever settles here next is another colony, and the old one may still live.
    const usual = defaultColony(this.base, this.seed);
    // What others chose for the colony of everybody is not the choice of this visitor.
    this.colony = isOwn ? { ...this.colony, name: usual.name } : usual;
    this.face.showPlanet(INVITATION);
    this.rememberInAddress();
    this.face.showActions();
  }

  /** Whether the shared colony is shown as it is at this moment, or is still on its way. */
  private get isToday(): boolean {
    return isNow(this.watching);
  }

  /** The day that the picture shows. Today goes on between two steps of the colony. */
  private readonly dayNow = (): number => this.dayInView;
  private get dayInView(): number {
    return this.shared && this.isToday ? this.shared.day : this.day;
  }

  /** Shows the shared colony as it is now: at first, and after each step that it has taken since. */
  private async liveOn(): Promise<void> {
    const { shared, planet, colony, seed } = this;
    if (!shared) return;
    const isFirst = this.run === null;
    this.running = isFirst;
    shared.onWay = () => {
      this.face.showSummary();
      this.redraw();
    };
    const lived = await shared.catchUp(() => this.isToday);
    // Somebody may have gone back to the worlds meanwhile.
    if (shared !== this.shared) return;
    this.running = false;
    if (lived) {
      const { state } = lived;
      const founding = foundingLine(state, planet.parameters, this.facts);
      const telling = new Telling([state], chooseBeats(state, founding));
      const isKnown = isFirst || this.host !== null;
      this.show({ planet, colony, seed, ...lived, telling, deeds: [], before: null });
      this.moveTo(this.lastDay);
      if (isKnown) this.chooseWindow();
      if (isFirst) {
        this.face.openPage('story');
        this.heading = 'rest';
      }
    }
    this.face.showSummary();
    this.face.showActions();
  }

  /**
   * Lets the real clock move the sun, and the colony when its next step is over. Whoever looks at
   * the past or at one life is not disturbed, and finds the news on the way back to today.
   */
  private attend(now: number): void {
    const { shared, view } = this;
    if (!shared || !this.worldReady || this.recap) return;
    // Where the picture moves all the time, the light moves with it. In steps, the shade of a cloud
    // would jump under a low star.
    const isDue = now - this.lastAttended >= (MOMENT_DAYS * 86_400_000) / shared.daysPerDay;
    if (!isDue && !(this.face.secondsPerMoment && this.hasMoved)) return;
    this.lastAttended = now;
    this.clock = shared.clock;
    const isLive = this.isToday;
    if (now - this.lastWhole < (this.face.secondsPerMoment ?? 0) * 1000) {
      view.setLight(this.clock);
      this.redraw();
      return;
    }
    this.lastWhole = now;
    if (isLive && shared.hasNews) void this.liveOn();
    if (isLive) shared.remember(view.position > 0.95 && view.isAtWindow ? this.whoIsThere() : null);
    view.setMoment(this.dayInView, this.clock);
    this.redraw();
  }

  // -------------------------------------------------------------------------
  // The picture

  private slideTo(from: number, to: number): void {
    this.slideFrom = from;
    this.slideEnd = to;
    this.slideStart = performance.now();
    this.view.slide = from;
  }

  /** Whether there is a still picture of this planet as it is now. */
  private get hasStill(): boolean {
    const { curtain, planet, base } = this;
    const isAsItWas = JSON.stringify(planet.parameters) === JSON.stringify(base.parameters);
    return isAsItWas && !this.shared && curtain?.hasStill(base.id) === true;
  }

  /**
   * Covers for the next world while it is on its way, with a still picture if there is one. Without a cover, the
   * card would try out all that is new to it while somebody watches.
   */
  private coverFor(slides: boolean): void {
    this.curtain?.cover(this.hasStill ? this.base.id : null, slides);
  }

  /** Resolves when the next picture has been drawn. */
  private nextPicture(): Promise<void> {
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  }

  private leave(): Promise<void> {
    // Whoever chooses twice in a row finds the picture leaving or already gone.
    if (this.slideDone) return this.gone;
    if (this.view.slide === 1) return Promise.resolve();
    // The way back to space and the way out of the picture happen as one move.
    this.slideTo(this.view.slide, 1);
    return new Promise((resolve) => {
      this.slideDone = resolve;
    });
  }

  /** Lays the last picture over the new one and lets it fade, so that an edit changes gently. */
  private keepLastFrame(): void {
    const { still, canvas } = this;
    this.view.render(canvas.width / canvas.height);
    still.width = canvas.width;
    still.height = canvas.height;
    still.getContext('2d')!.drawImage(canvas, 0, 0);
    still.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease-in-out' });
  }

  /** A hand has taken the eye, or has given it back. Whoever moves the eye by hand ends the film. */
  changeHands(): void {
    const { camera } = this.view;
    if (camera.isFree && !camera.isReturning) {
      // This may end the opening, which would send the eye to the hill, so it comes first.
      if (this.awaited || this.opening.isOn) this.stopYears();
      this.heading = null;
      this.passing = false;
      this.view.resting = false;
      this.drift = 0;
      this.say(null);
    }
    this.face.showActions();
    this.redraw();
  }

  /** Lets the page say what can be done where a hand has brought the eye. */
  private noticePlace(): void {
    const place = [this.isDown, this.isOutside, this.isInOrbit, this.whoIsThere()].join();
    if (place === this.noticed) return;
    this.noticed = place;
    this.face.showResident();
    this.face.showActions();
  }

  /** Whether somebody points at the sky, and not at a mountain. */
  private isSky({ x, y, width, height }: Pointer): boolean {
    const { camera } = this.view.stage;
    const far = new Vector3((x / width) * 2 - 1, 1 - (y / height) * 2, 0.5).unproject(camera);
    return far.sub(camera.position).normalize().y > SKY_SINE;
  }

  /** What lies under a pointer: a thing in the picture, or the sky where something can be done. */
  meantBy(pointer: Pointer, settled: boolean): { asked: Asked | Sky; future: number } | null {
    const { view } = this;
    const found = view.ask(pointer, settled);
    if (found || !this.face.canStepIn || this.other || this.shared) return found;
    const isLow = view.position >= this.restOn - 0.05;
    return isLow && this.isSky(pointer) ? { asked: { kind: 'sky' }, future: 0 } : null;
  }

  /** Whether something under a pointer would answer. */
  isAnswering(pointer: Pointer): boolean {
    return this.run !== null && this.meantBy(pointer, false) !== null;
  }

  /** Answers whoever points at something in the picture. The years wait meanwhile. */
  answerAt(pointer: Pointer): void {
    const { run, view, day } = this;
    if (!run || !this.worldReady || !this.isAnswering(pointer)) return;
    this.stopYears();
    view.playing = false;
    const found = this.meantBy(pointer, true);
    const state = found?.future === 1 ? this.other!.state : run.state;
    const reply =
      found?.asked.kind === 'sky'
        ? answerOfSky(state, this.facts, day)
        : found && answerTo(state, found.asked, day);
    const mayAct = this.face.canStepIn && !this.other && !this.followed && !this.shared;
    const deeds =
      found && reply && mayAct
        ? deedsFor(found.asked, state, this.experimentWith(run.deeds), day)
        : [];
    this.say(reply, pointer, deeds);
    this.face.showActions();
    this.redraw();
  }

  /** Width of the picture for its height. For a moment, the window may have another one. */
  private get aspect(): number {
    return this.shape.width / this.shape.height;
  }

  /**
   * Whether the card is done with all pictures, so that the canvas can take another size. Asked too early, the
   * page would stand still until it is, for a quarter of a second in a town.
   */
  private hasRoom(): boolean {
    if (!this.clearing) {
      const mine = { isDone: false };
      this.clearing = mine;
      void this.view.stage.drawn(LONGEST_PICTURE).finally(() => (mine.isDone = true));
    }
    return this.clearing.isDone;
  }

  private resize(): void {
    const { stage } = this.view;
    this.clearing = null;
    this.reshapeAt = Infinity;
    this.shape = { width: innerWidth, height: innerHeight };
    this.density = devicePixelRatio;
    stage.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, this.quality.pixelRatio));
    // A picture that moves keeps at least one pixel for each point, but a coarse screen shows each.
    if (this.pace) this.pace.least = Math.min(0.83, 1 / stage.sharpness);
    this.setScale();
    this.redraw();
  }

  /** Says how large the pictures are. Smaller ones add up to a fine one once nothing moves. */
  private setScale(): void {
    const { pace, options } = this;
    const asked = Number(options.get('scale')) || 1;
    const scale = pace?.scale ?? clamp(asked, SCALES.at(-1)!, 1);
    this.view.stage.setScale(scale, pace !== null || options.has('scale'));
  }

  /** Learns from the time since the last picture how fine the next ones can be. */
  private keepPace(elapsed: number): void {
    const { pace } = this;
    if (!pace) return;
    const { position } = this.view;
    const isInTown = position > IN_TOWN;
    let isOther = false;
    if (Math.abs(position - this.pacedAt) > 0.15) {
      // Whoever comes down again begins with what was found out the first time.
      const comes = isInTown && this.pacedAt <= IN_TOWN;
      this.pacedAt = position;
      if (comes) isOther = pace.comeTo(this.townScale);
      else pace.forget();
    }
    if (!this.hasMoved) pace.pause();
    else if (pace.take(elapsed)) isOther = true;
    if (isInTown) this.townScale = pace.scale;
    if (isOther) this.setScale();
  }

  /** Lets the pictures become finer while the eye rests. Those that add up hide the change. */
  private refine(): void {
    if (!this.pace || this.view.stage.eyeMoves || !this.pace.refine()) return;
    if (this.view.position > IN_TOWN) this.townScale = this.pace.scale;
    this.setScale();
  }

  private frame(now: number): void {
    // Asked for first, so that a fault in one picture cannot end all that come after it.
    requestAnimationFrame((next) => this.frame(next));
    const elapsed = now - this.last;
    // Half a picture early is on time, or a screen with 60 of them would give 20 instead of 30.
    if (elapsed < 1000 / (this.face.picturesPerSecond ?? Infinity) - 8) return;
    const seconds = Math.min(0.1, elapsed / 1000);
    this.last = now;
    // Here and not when it is said, because a canvas of a new size is empty until something is drawn.
    // A window that comes to a screen of another density and keeps its size says nothing about it.
    if (devicePixelRatio !== this.density) this.reshapeAt = Math.min(this.reshapeAt, now);
    if (now >= this.reshapeAt && this.hasRoom()) this.resize();
    this.attend(now);
    if (this.pulled === 'shown') {
      // Both together would be one long stop, so the next picture draws the town.
      this.moveTo(this.day);
      return;
    }
    if (this.pulled) this.pulled = 'shown';
    // Each of them says whether something moves in the picture. All have to run.
    const moves = [
      now < this.movingUntil,
      this.passYears(now, seconds),
      this.passEvening(seconds),
      this.passLight(now, seconds),
      this.passWay(seconds),
      this.passFall(seconds),
      this.passRooms(seconds),
      this.passSlide(now),
      this.passBorder(now, seconds),
      this.passHeads(seconds),
    ];
    this.passResident();
    const moving = moves.includes(true);
    if (moving && this.view.camera.isFree) this.noticePlace();
    this.face.follow(now);
    if (this.curtain?.isUp) this.curtain.fit({ ...NOTHING_COVERED, ...this.face.covered() });
    this.dirty ||= moving;
    const { stage } = this.view;
    // Nobody sees a picture behind the still one, and each of them would hold up the card. The very first would
    // also stop it for seconds, before anything has been tried out.
    const isHidden =
      stage.warmsBehind ||
      this.clearing !== null ||
      this.catchesUp ||
      (!this.worldReady && this.curtain?.isUp === true);
    if (this.dirty && !isHidden) {
      Object.assign(this.view.covered, this.face.covered());
      if (this.other) {
        const { left } = this.view.covered;
        this.view.split = left + this.border * (1 - left);
      }
      // A picture that is not complete asks for the next one.
      this.dirty = false;
      this.view.render(this.aspect);
      this.face.drawOver();
      if (this.isReturning && this.view.stage.isComplete) {
        this.isReturning = false;
        this.face.fail(this.run ? '' : INVITATION);
      }
      if (moving) this.keepPace(elapsed);
      this.refine();
    } else if (stage.isUnfinished && !isHidden) {
      this.view.render(this.aspect, undefined, true);
      this.refine();
    }
    this.hasMoved = moving;
    this.face.placeOver(now);
    this.view.work.isCovered = this.curtain?.isUp ?? false;
    this.view.work.spend(elapsed);
    if (this.worldReady && !this.curtain?.isUp) stage.warmUp(this.occasion);
  }

  /** What a first draw would come into the middle of now. */
  private get occasion(): Occasion {
    const { view, heading, slideEnd } = this;
    if (this.wayIsFree() < 1) return 'awaited';
    const stands = !this.playing && !this.recap && view.slide === slideEnd && heading === null;
    if (stands && !view.stage.eyeMoves && view.work.isUntouched(LEFT_ALONE)) return 'quiet';
    return view.work.isCalm() ? 'calm' : 'busy';
  }

  /** Lets the last days of the colony pass once more, and comes back to now. */
  recall(days: number, seconds: number): void {
    if (!this.run) return;
    const { lastDay: to, planet, facts, shared } = this;
    if (to <= 0) return;
    // The clock there goes on during the film, and its last picture has to be that of now.
    const hourAt = lightOver(
      shared?.clockIn(seconds) ?? this.clock,
      (clock) => starDirection(planet.parameters, facts, clock).y,
    );
    // An eclipse of every morning would be a flash of night, unless the film ends in one.
    const [covered, { giant }] = [eclipseClock(planet.parameters, facts), facts];
    const isDark =
      covered !== null && Math.abs(hourAt(1) - covered) < giant!.eclipseHours / giant!.dayHours / 2;
    this.view.setEclipses(isDark);
    this.recap = { from: Math.max(0, to - days), to, seconds, passed: 0, hourAt };
    this.playing = true;
    this.moveTo(this.recap.from);
  }

  /** Lets the last real days of a living colony pass once more. */
  recallToday(): void {
    const { shared } = this;
    if (shared) this.recall(RECALLED.days * shared.daysPerDay, RECALLED.seconds);
  }

  /** Whether the last days pass once more. */
  get isRecalling(): boolean {
    return this.recap !== null;
  }

  /** Comes back from the last days to now. Returns whether there was something to come back from. */
  endRecall(): boolean {
    if (!this.recap) return false;
    this.endRecap();
    this.moveTo(this.lastDay);
    return true;
  }

  private endRecap(): void {
    this.recap = null;
    this.view.setEclipses(true);
  }

  private passRecap(now: number, elapsed: number): boolean {
    const { recap } = this;
    if (!recap) return false;
    recap.passed += elapsed;
    const share = Math.min(1, recap.passed / recap.seconds);
    this.clock = recap.hourAt(share);
    if (share >= 1) this.endRecall();
    else if (now - this.lastMoment > 90) {
      this.lastMoment = now;
      this.moveTo(recap.from + (recap.to - recap.from) * share);
    } else this.view.setMoment(this.day, this.clock);
    return true;
  }

  private passYears(now: number, seconds: number): boolean {
    if (!this.playing || !this.run) return false;
    if (this.recap) return this.passRecap(now, seconds);
    const { view, lastDay } = this;
    const isOut = view.position < 0;
    if (isOut) {
      // Out here, a year takes long enough to follow the planets and to see a ship arrive.
      const { supply, yearDays } = this.facts;
      const pace = (supply?.windowDays ?? yearDays ?? 365) / WINDOW_SECONDS;
      this.day = Math.min(this.day + seconds * this.speed * pace, lastDay);
      view.setSky(this.day);
    } else {
      this.toldSeconds += seconds * this.speed;
      // The telling is smoothed, so right after a told day it may lie a little before it.
      const told = this.telling.dayAt(this.toldSeconds);
      // A living colony that ended long ago is told only for some years after its end, and today is later.
      const isToldOut = !!this.shared && this.toldSeconds >= this.telling.seconds;
      this.day = isToldOut ? lastDay : Math.max(this.day, told);
    }
    if (now - this.lastMoment > 90 || this.day >= lastDay) {
      this.lastMoment = now;
      if (isOut) this.toldSeconds = this.telling.secondsAt(this.day);
      this.moveTo(this.day);
    }
    return isOut;
  }

  private passEvening(seconds: number): boolean {
    const { evening } = this;
    if (!evening) return false;
    // Nobody sees an evening from outside, so it waits until the eye is back.
    if (this.view.position < 0) return false;
    // In pictures and not by the clock, or the first picture after a stop would show another hour.
    evening.passed += seconds;
    const passed = Math.min(1, evening.passed / evening.seconds);
    this.clock = (evening.from + (evening.to - evening.from) * smoothstep(0, 1, passed)) % 1;
    if (passed >= 1) this.evening = null;
    this.face.showHour();
    this.view.setMoment(this.day, this.clock);
    return true;
  }

  /** What the light of this world goes on by. */
  private get course(): Course {
    const { view, facts, planet } = this;
    const { dayHours } = facts.site;
    const opens = view.openingClock() ?? this.clock;
    const isCovered = opens === eclipseClock(planet.parameters, facts);
    return {
      dayHours,
      sineAt: (clock) => trueDirection(planet.parameters, facts, clock).y,
      opens,
      covered: isCovered ? (facts.giant?.eclipseHours ?? 0) / dayHours / 2 : 0,
    };
  }

  /**
   * Lets the light go on while a colony of the page is only looked at. One that lives by the real clock has
   * its hour from there, and whoever wishes for less movement keeps the hour that they have.
   */
  private passLight(now: number, seconds: number): boolean {
    const { view, facts, planet } = this;
    const isOwn = this.run && !this.shared && !this.recap && !this.evening && !this.holdsHour;
    // The light waits for the eye, or nobody would see the hour at which a world opens.
    const isOnTheWay = this.heading !== null || this.awaited || this.opening.isOn;
    if (!isOwn || isOnTheWay || view.calm || view.position < SEES_LIGHT || !facts.star)
      return false;
    if (planet.parameters.tidallyLocked) {
      // While years pass, the weather goes with them, and the neighbors wait where they are.
      if (this.playing) return false;
      const { weatherAhead: ahead, day } = this;
      if (ahead.from !== day) this.weatherAhead = { from: day, days: 0 };
      else ahead.days += seconds * WEATHER_DAYS_PER_SECOND;
      view.cloudsAhead = ahead.days;
      if (view.skyLength <= 0) return view.hasWeather;
      view.skyDays = (view.skyDays + (seconds * view.skyLength) / SKY_SECONDS) % view.skyLength;
      return true;
    }
    if (this.goingOn?.clock !== this.clock) this.goingOn = new GoingOn(this.clock, this.course);
    this.clock = this.goingOn.advance(seconds);
    if (now - this.litAt < LIGHT_MILLISECONDS) view.setLight(this.clock);
    else {
      this.litAt = now;
      view.setMoment(this.day, this.clock);
      this.face.showHour();
    }
    return true;
  }

  /**
   * How fast the eye may go down, from 0 to 1. While the graphics card still learns to draw the
   * ground, it waits high in the air.
   */
  private wayIsFree(): number {
    const { position, stage, camera, isRoomReady, isTurning } = this.view;
    // Low between the houses, it first turns to the right one.
    if (isTurning && position > LINGERS.from) return 0;
    // The film waits for an eye that still flies back to it, and sets off as that arrives.
    if (camera.isReturning) return smoothstep(FILM_FROM, 1, camera.returned);
    if (this.heading === 1 && position > LINGERS.from && !isRoomReady)
      return lerp(1, LINGERS.pace, smoothstep(LINGERS.from, LINGERS.to, position));
    if (position > WAITS_AT || (stage.isComplete && stage.isWarm)) return 1;
    return clamp((WAITS_AT - position) / 0.12, 0, 1);
  }

  private passWay(seconds: number): boolean {
    const { view, opening } = this;
    if (this.heading !== null) {
      view.resting = false;
      const goal = this.heading === 'rest' ? this.restOn : this.heading;
      const way = goal - view.position;
      // From a window back to the hill, as at the end of the opening.
      const isWithdrawing = this.heading === 'rest' && way < 0;
      const wholeWay =
        view.position < 0 || goal < 0
          ? view.outwardSeconds(innerWidth / innerHeight)
          : this.awaited || isWithdrawing
            ? ARRIVAL_SECONDS
            : DESCENT_SECONDS;
      const { isReturning } = view.camera;
      const isClose = Math.abs(way) < NEARLY_THERE && !isReturning;
      if (this.awaited && !opening.isOn && isClose) this.beginYears();
      // Both ways are slow where they meet, in orbit. Whoever only passes there does not wait.
      const hurry = this.passing ? 1 + 2 * Math.max(0, 1 - Math.abs(view.position) / 0.14) : 1;
      // The way itself is slow at both ends. Anywhere else, the eye slows down before it stops.
      const isDescending = way > 0 && view.position > TURNS_FROM;
      const turning = isDescending ? view.turningAt(view.position, innerWidth / innerHeight) : 0;
      const calmly = Math.min(1, (MOST_TURNING * wholeWay) / Math.max(turning, 1e-6));
      const free = way > 0 ? this.wayIsFree() * calmly : 1;
      const wanted =
        (free * (this.heading === 'rest' ? Math.min(hurry, Math.abs(way) * 9 + 0.03) : hurry)) /
        wholeWay;
      this.drift += (Math.sign(way) * wanted - this.drift) * Math.min(1, seconds * 3);
      const next = clamp(view.position + this.drift * seconds, -1, 1);
      const there =
        way === 0 || (this.drift * way > 0 && Math.abs(next - view.position) >= Math.abs(way));
      view.position = there ? goal : next;
      // A hand that has let go may still be on its way to the film, and a turn may take longer.
      const isStillTurning = this.heading === 'rest' && view.isTurning;
      if (there && !view.camera.isReturning && !isStillTurning) {
        view.resting = this.heading === 'rest';
        this.heading = null;
        this.passing = false;
        this.drift = 0;
      }
      this.face.showResident();
      this.face.showActions();
      return true;
    }
    if (opening.stay(seconds)) {
      this.heading = 'rest';
      // The first days pass while the eye withdraws, and the years when it has come to the hill.
      this.beginYears(Infinity);
      return false;
    }
    if (this.drift === 0) return false;
    this.drift *= Math.exp(-seconds * 5);
    if (Math.abs(this.drift) < 0.002) this.drift = 0;
    view.position = clamp(view.position + this.drift * seconds, view.position < 0 ? -1 : 0, 1);
    return true;
  }

  private passRooms(seconds: number): boolean {
    const { view } = this;
    // From the lookout nobody sees into the rooms, and years pass more smoothly without them.
    // A hand that wavers there may not send them in and out.
    const isFree = view.camera.isFree;
    const seesRooms = view.position > this.restOn + (isFree && view.furnished ? 0.02 : 0.05);
    view.furnished = this.heading === 1 || seesRooms;
    // On its last steps to the hill, the eye would rise over the town if the host moved house.
    const keepsUp = seesRooms || this.heading !== 'rest';
    if (this.host !== null && !isFree && this.keepsUp !== keepsUp) {
      this.keepsUp = !this.keepsUp;
      view.follow(this.keepsUp ? this.host : null);
    }
    view.expect(this.host);
    view.playing = this.playing;
    view.seed = this.experiment.seed;
    view.skims = this.recap !== null;
    view.livesAt = this.shared && this.isToday && !this.recap ? this.dayNow : null;
    const { from, days } = this.weatherAhead;
    view.cloudsAhead = this.shared || this.playing || from !== this.day ? 0 : days;
    return view.advance(seconds);
  }

  private passSlide(now: number): boolean {
    const { view, slideFrom, slideEnd } = this;
    // Rounding can bring it there a moment early, and somebody still waits for the end.
    if (view.slide === slideEnd && !this.slideDone) return false;
    const slid = Math.min(1, (now - this.slideStart) / SLIDE_MILLISECONDS);
    const share = this.face.slideShare?.(slid, slideEnd === 1) ?? smoothstep(0, 1, slid);
    view.slide = slideFrom + (slideEnd - slideFrom) * share;
    if (slid >= 1 && this.slideDone) {
      this.slideDone();
      this.slideDone = null;
      view.position = 0;
    }
    return true;
  }

  /** People leave and come home while a still page waits, and its words go with them. */
  private passResident(): void {
    const where = this.nearness > 0 ? this.whereNow().join() : '';
    if (where === this.toldWhere) return;
    this.toldWhere = where;
    this.face.showResident();
  }

  /** Tells about whoever lives behind the window, but only at that window. */
  private passHeads(seconds: number): boolean {
    const { view } = this;
    const wanted = view.isAtWindow ? smoothstep(0.66, 0.88, view.position) : 0;
    if (wanted === this.nearness) return false;
    // A hand comes to a window from anywhere, so the words need a moment to change places.
    const step = view.camera.isFree ? seconds * 3 : 1;
    this.nearness += clamp(wanted - this.nearness, -step, step);
    return true;
  }

  private passBorder(now: number, seconds: number): boolean {
    const { view } = this;
    if (this.borderStart !== null) {
      const passed = Math.min(1, (now - this.borderStart) / BORDER_MILLISECONDS);
      this.border = 1 - 0.5 * smoothstep(0, 1, passed);
      view.centered = Math.max(view.centered, smoothstep(0, 1, passed));
      if (passed >= 1) this.borderStart = null;
      return true;
    }
    if (this.other || view.centered <= 0) return false;
    view.centered = Math.max(0, view.centered - seconds);
    return true;
  }
}
