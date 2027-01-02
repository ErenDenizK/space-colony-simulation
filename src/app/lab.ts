/** A bare page for tools: it draws exactly what a script asks for, with no interface around it. */

import sheet from '../../shared/founding-trial.json';
import { runColony } from '../core/colony/engine.ts';
import { directionOf, landedAt, readPoint } from '../core/land/point.ts';
import { createExperiment } from '../core/experiment.ts';
import { FOUNDING_REHEARSAL, lastStepDay, SharedLife, withWorkUnderWay } from '../core/shared.ts';
import { generatePlanet } from '../core/planet/generate.ts';
import type { Surface } from '../view/surface.ts';
import type { Planet, PlanetParameters } from '../core/planet/parameters.ts';
import { settle } from '../core/planet/neighbors.ts';
import { derivePlanet } from '../core/planet/physics.ts';
import { deriveUnseen } from '../core/planet/unseen.ts';
import { PRESETS } from '../core/planet/presets.ts';
import type { CameraTarget } from '../view/camera/camera.ts';
import type { BlackSky } from '../view/black-sky.ts';
import type { ErrandKind } from '../view/errands.ts';
import { chooseFigures } from '../view/figures.ts';
import type { Placement } from '../view/settlement.ts';
import type { Staged } from '../view/shown.ts';
import { allArrived, meshesOnTheWay } from '../view/objects/library.ts';
import { lensOver, type Reach } from '../view/orbit-view.ts';
import { arrivalClock, eveningClock, starDirection } from '../view/sky.ts';
import { OPENING_SECONDS, type EyeKind } from '../view/eyes/eyes.ts';
import { QUALITIES, type EyePose, type Quality } from '../view/stage.ts';
import { showerOf, type RainMoment } from '../view/rain.ts';
import { rainFactsOf } from '../view/rains.ts';
import type { Survey } from '../view/survey/survey.ts';
import type { Tripod } from '../view/tripod.ts';
import { ColonyView, type Wanted } from '../view/view.ts';
import type { DustKind } from '../view/dust-front.ts';
import { buildStormAir } from '../view/weather.ts';
import { buildWorld } from '../view/world.ts';
import { Vector3, type WebGLRenderer } from 'three';
import { FilmedPage, type PageRequest, type PageShot } from './lab-page.ts';
import { find, plainEye, type Found, type Look } from './lab-places.ts';

interface LabRequest {
  /** The look of people outside, as in `src/view/figures.ts`. Counts in the first call. */
  people?: string;
  /** Opens the page itself instead of one world, for a film of what a visitor sees. */
  page?: PageRequest;
  /** A preset's id, or `r` and a number for an imagined planet. */
  planet: string;
  /**
   * Shows the trial whose people build their town themselves, on this day of its life. The other
   * wishes about a planet and its colony then count for nothing.
   */
  founding?: number;
  /** Another sheet for that town than the one in `shared/`. */
  survey?: Survey;
  /** A planet that is neither a preset nor drawn at random. It takes the place of `planet`. */
  custom?: Planet;
  changes?: Partial<PlanetParameters>;
  /** Where to land, as in the address: degrees north and east, such as `-12.4_133.1`. */
  at?: string;
  /** Leaves the ground there as it is, without a town. */
  isWild?: boolean;
  /** Places that get a small light on the globe. */
  marks?: string[];
  seed?: number;
  years?: number;
  crew?: number;
  /** How far the tide has fallen, from 0 to 1. Left out, the sea has no bed. A trial. */
  fallen?: number;
  quality?: Quality['name'];
  /** Whether wind, water, and slides have worn the land away from the town. */
  worn?: boolean;
  /** Whether the skin of the land is kept in pages, which is usual, or worked out for each pixel. */
  land?: 'pages' | 'pixels';
  /**
   * Draws pictures of this share of the size and lets them add up, as the page does. Left out, each
   * picture is whole and complete by itself.
   */
  scale?: number;
  /** Makes programs ahead and leaves out what is not ready, as the page does. */
  foresees?: boolean;
  /** Samples for each pixel of the scene, instead of what the quality says. Counts in the first call. */
  samples?: number;
  /** Leaves the planet to itself, as whoever opens the page finds it. */
  empty?: boolean;
  /** The moment that decides which window the pictures are about. */
  aim?: Pick<LabShot, 'year' | 'clock' | 'sine'>;
  width: number;
  height: number;
  /** Tells where buildings stand, for a script that looks for a place. */
  tells?: boolean;
}

export interface LabShot {
  /** Draws the same picture so many times more and tells how long one of them takes, as the median. */
  loops?: number;
  /**
   * The first picture of this planet, as the page opens with it, but of this part of the view: how far it
   * reaches from the middle of the lens, as tangents. Needs `empty` in the call of `load`.
   */
  first?: Reach;
  /** One picture of a film of the page. Everything else here then counts for nothing. */
  page?: PageShot;
  /** 0 in orbit, 1 at the window. */
  s?: number;
  /** Stands where the eye rests on its way. */
  rest?: boolean;
  /**
   * On the day on which the page shows this world to somebody who comes for the first time, and at the hour
   * too unless `clock` or `sine` says another one.
   */
  opens?: boolean;
  year?: number;
  /**
   * Instead of a year, a moment in the life of the colony: its day with its fraction. The hour of that
   * day follows from it, and it rains if a shower of the record passes over the town then.
   */
  day?: number;
  /** The day goes on at the pace of the page, a week in an hour, so lightning goes by the day as there. */
  paced?: boolean;
  /** Hour as a share of the day, or the star's height as a sine in the evening. */
  clock?: number;
  sine?: number;
  /** Optical depth of a storm, whatever the weather of that day was. */
  storm?: number;
  /**
   * The front of a storm of dust, in one of its three directions, so many hours after its nose reached the
   * town, or before it with a number below 0.
   */
  front?: { kind: DustKind; hours: number; strength?: number };
  /** From here on, pictures have this share of the size, where the call of the planet had one too. */
  scale?: number;
  /** False takes away the lamps of dull days and the dark lid of a closed deck, to compare. */
  grayDay?: boolean;
  /** Clouds are bodies for an eye below them. Without it, the picture as before. A trial. */
  cloudBodies?: boolean;
  /** How one looks at the day of a world without air. Left out, as the page does today. */
  blackSky?: BlackSky;
  /** Lamps light the ground from their side by night. Left out, as the page does today. */
  nearNight?: boolean;
  /** Without it, the finest map of shadows lies where it did before it reached toward the eye. */
  nearShadows?: boolean;
  /** Rain that falls, or that has fallen. A trial. */
  rain?: RainMoment;
  /** Seconds that everything has been moving: the sea, people, doors, and rotors. */
  seconds?: number;
  /** Hours for which the wind has blown. Fog goes with it, and clouds go with `day`. */
  blown?: number;
  /** The dial of the photographer: how many times the light is doubled, or halved below zero. */
  stops?: number;
  /** Seconds that people walk on before the picture, from where the day has put them. */
  wait?: number;
  /**
   * Lets the founding go on as in front of the quiet window, for some seconds before the picture.
   * With `from`, it begins on that day, with its fraction. Without it, it goes on from the last
   * picture, so a row of such pictures is a film.
   */
  lives?: { from?: number; seconds: number };
  /** A free eye: position and target in meters around the settlement. */
  eye?: {
    from: [number, number, number];
    to: [number, number, number];
    height?: number;
    fov?: number;
    /** Rides on the water: heights then count from its surface below the eye. */
    afloat?: boolean;
    /** Distance to the nearest thing that must stay visible, in meters. */
    clearance?: number;
    /** What the lens is focused on, in meters. Left out, it is the middle of the town. */
    focus?: number;
  };
  /**
   * Things to look at that the town does not have there: x and z in meters, or beside what `near`
   * names, in its space. Each can hold a motion at any moment, and with `walks`, a `walker` walks as
   * that person would on this world, and arrives there at the moment of the picture. What is `fixed`
   * stands in the town as if it were built there, and the bits of `lit` say which lamps burn.
   */
  stand?: (Pick<Placement, 'kind'> &
    Partial<
      Pick<
        Staged,
        | 'variant'
        | 'heading'
        | 'scale'
        | 'motion'
        | 'walks'
        | 'up'
        | 'dark'
        | 'fixed'
        | 'lit'
        | 'shade'
      >
    > & {
      at: [x: number, z: number];
      /** What it is a part of. It stands as high as the ground is there, not below itself. */
      over?: [x: number, z: number];
    })[];
  /** An eye close to the first thing of a kind, or to the target house, in the space of that thing. */
  near?: Wanted & {
    /** Counts only what is there on the day of the picture. */
    now?: boolean;
    /** Instead of a thing, somebody who is outside for this. */
    errand?: ErrandKind;
    from: [number, number, number];
    to: [number, number, number];
    fov?: number;
    /** Moves the picture on the screen, as a share of its size. */
    shift?: [number, number];
    /** Turns that space with the star, whichever way the thing faces: z points to it, x to the left. */
    byStar?: boolean;
  };
  /** Shows the field and the rays that no eye can see, in the same scene. */
  unseen?: boolean;
  /**
   * The free camera: meters east and south of the town, height of the picture there in meters,
   * compass direction, and how much steeper than usual it looks, both in degrees.
   */
  free?: { x?: number; z?: number; size: number; heading?: number; lean?: number };
  /** The eye of the small window in a surveyed town, or one that differs from it in some way. */
  tripod?: Partial<Tripod>;
  /** A visitor takes hold of the eye where the film has it, some seconds ago. */
  taken?: number;
  /** Where a free eye goes before the picture, as with the key that brings it home to the town. */
  goes?: CameraTarget;
  /** Another way of seeing the scene, and how far it has opened, from 0 to 1. */
  sight?: EyeKind;
  opened?: number;
  /** Outside, every distance stays true, as before the system was drawn together. To compare. */
  apart?: boolean;
  /** Seconds that the world has turned on under an eye outside. */
  lingers?: number;
  /** A free eye drawn by lot. See `tools/lots.ts`. */
  look?: Look;
  /**
   * An eye over the very place of the landing: meters above the ground, where it looks as on a compass,
   * and how far below the horizon, both in degrees.
   */
  here?: { above: number; heading: number; down?: number; fov?: number };
  /** An eye in space, placed by the star, so that every planet shows the same phase of light. */
  space?: {
    /** Distance from the settlement, in radii of the planet. */
    radii: number;
    /** Height of the eye above the settlement's horizon, in degrees. */
    height: number;
    /** Angle around the settlement between the eye and the star, in degrees. */
    fromStar: number;
    /** Where the eye looks: 0 at the settlement, 1 at the middle of the planet. */
    toMiddle: number;
    fov: number;
    shift: [number, number];
  };
}

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
let view: ColonyView | null = null;
/** The page itself, if that is what the pictures show. */
let filmed: FilmedPage | null = null;
let planet: Planet | null = null;
/** The day on which the founding trial is shown, or null for any other colony. */
let founded: number | null = null;
/** How the quiet window lets time pass: days in an hour, and seconds between two moments. */
const QUIET_DAYS_PER_HOUR = 7;
const MOMENT_SECONDS = 4;
/** Seconds between two steps of whatever moves, and those that have passed since `LabShot.lives` began. */
const LIVING_STEP = 0.1;
let lived = 0;
/** The hour on a day there, if everybody landed at noon. */
function clockThere({ parameters }: Planet, day: number): number {
  const { dayHours } = derivePlanet(parameters).site;
  return dayHours > 0 ? (0.5 + (24 * day) / dayHours) % 1 : 0.5;
}
let size = { width: 960, height: 600 };
/** Where the last picture was taken from, unless that was a place on the way down. */
let pose: EyePose | undefined;
let moment = { day: 0, clock: 0 };
let wind: Surface;

export function planetByName(name: string): Planet {
  const preset = PRESETS.find((p) => p.id === name);
  return preset ?? generatePlanet(Number(name.replace(/\D/g, '')));
}

function clockOf(
  { clock, sine, first }: Pick<LabShot, 'clock' | 'sine' | 'first'>,
  { parameters }: Planet,
): number {
  if (clock !== undefined) return clock;
  if (first) return arrivalClock(parameters, derivePlanet(parameters));
  return sine === undefined ? 0.8 : eveningClock(parameters, derivePlanet(parameters), sine);
}

function poseInSpace(space: NonNullable<LabShot['space']>, star: Vector3): EyePose {
  const radius = view!.radius;
  const angle = Math.atan2(star.x, star.z) + (space.fromStar * Math.PI) / 180;
  const height = (space.height * Math.PI) / 180;
  const position = new Vector3(
    Math.sin(angle) * Math.cos(height),
    Math.sin(height),
    Math.cos(angle) * Math.cos(height),
  ).multiplyScalar(space.radii * radius);
  return {
    position,
    target: new Vector3(0, -radius * space.toMiddle, 0),
    up: new Vector3(0, 1, 0),
    fieldOfView: space.fov,
    shift: space.shift,
    clearance: position.length(),
    focus: position.length(),
    height: 1,
  };
}

function poseHere({ above, heading, down = 0, fov = 44 }: NonNullable<LabShot['here']>): EyePose {
  const [turn, fall] = [(heading * Math.PI) / 180, (down * Math.PI) / 180];
  const position = new Vector3(0, above, 0);
  const toward = new Vector3(
    Math.sin(turn) * Math.cos(fall),
    -Math.sin(fall),
    -Math.cos(turn) * Math.cos(fall),
  );
  return {
    position,
    target: position.clone().addScaledVector(toward, 100),
    up: new Vector3(0, 1, 0),
    fieldOfView: fov,
    shift: [0, 0],
    clearance: Math.max(1.4, 0.5 * above),
    focus: 400,
    height: 0,
  };
}

/** How many different colors a small copy of the picture has. Call it in the task that drew it. */
function shadesOf(picture: HTMLCanvasElement): number {
  const [width, height] = [64, 40];
  const pen = new OffscreenCanvas(width, height).getContext('2d')!;
  pen.drawImage(picture, 0, 0, width, height);
  return new Set(new Uint32Array(pen.getImageData(0, 0, width, height).data.buffer)).size;
}

/** Height of an eye above the ground of the town, over the round of the planet, in meters. */
function eyeAbove(eye: EyePose | null): number {
  const radius = view!.radius;
  return eye
    ? eye.position
        .clone()
        .add(new Vector3(0, radius, 0))
        .length() - radius
    : 0;
}

export const lab = {
  load(request: LabRequest): Record<string, unknown> | Promise<Record<string, unknown>> {
    if (request.page)
      return FilmedPage.open(request.page, canvas, request).then((opened) => {
        filmed = opened;
        return { page: request.page!.address };
      });
    if (!view) chooseFigures(request.people);
    const known = QUALITIES[request.quality ?? 'high'];
    const { samples = known.samples } = request;
    // For three.js, a single one is an image that is never mixed, which it calls 0.
    const quality: Quality = { ...known, samples: samples === 1 ? 0 : samples };
    founded = request.founding ?? null;
    const life = founded === null ? null : new SharedLife(FOUNDING_REHEARSAL).on(founded);
    const drawn = life && (request.survey ?? (sheet as unknown as Survey));
    const base = request.custom ?? planetByName(request.planet);
    planet = life
      ? life.experiment.planet
      : { ...base, parameters: settle({ ...base.parameters, ...request.changes }) };
    const t0 = performance.now();
    const point = readPoint(request.at ?? '');
    if (request.at !== undefined && !point) throw new Error(`"${request.at}" is no place.`);
    if (point) planet = landedAt(planet, point);
    const isWild = request.isWild ?? false;
    const world = buildWorld(planet, quality.terrainSegments, {
      isWild,
      ...(request.worn !== undefined && { wears: request.worn }),
      ...(request.fallen !== undefined && { tide: { fallen: request.fallen } }),
    });
    const t1 = performance.now();
    const changes = request.crew === undefined ? {} : { crew: request.crew };
    const state = isWild
      ? null
      : life
        ? withWorkUnderWay(life)
        : runColony(createExperiment(planet, request.seed ?? 1, changes, request.years ?? 40))
            .state;
    const t2 = performance.now();
    view ??= new ColonyView(canvas, quality);
    view.stage.onRefusal = (reason) =>
      console.error('The graphics card refuses a program.', reason);
    size = { width: request.width, height: request.height };
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    view.stage.resize(size.width, size.height, window.devicePixelRatio);
    view.stage.setScale(request.scale ?? 1, request.scale !== undefined);
    // A picture that is compared with another one waits for all of its pages.
    view.stage.keepLand(request.land !== 'pixels', true);
    if (request.foresees) view.stage.foresee();
    wind = world.surface;
    view.setWorld(planet, world, drawn);
    view.setStormAir(planet, buildStormAir(world.look));
    view.seed = life ? life.experiment.seed : (request.seed ?? 1);
    view.stage.setMarks(
      (request.marks ?? []).map((text) => directionOf(readPoint(text)!)),
      world.frame,
    );
    if (state && life) view.grow(state);
    else if (state && !request.empty) view.setRun(state);
    if (request.aim) view.setMoment((request.aim.year ?? 20) * 365, clockOf(request.aim, planet));
    return {
      name: planet.name,
      ...(world.bed && { tide: world.bed.tide, ebb: world.bed.ebb }),
      worldMs: Math.round(t1 - t0),
      runMs: Math.round(t2 - t1),
      ...(state && { outcome: state.outcome, structures: state.structures.length }),
      ...(request.tells && {
        stands: view.site?.standing.map((one) => JSON.stringify(one).slice(0, 220)),
      }),
    };
  },
  /**
   * Goes down from orbit to the window in so many steps, once the first picture can be drawn, and
   * tells which programs nobody had foreseen. Needs `foresees`.
   */
  async land(
    steps: number,
    shot: LabShot = {},
  ): Promise<{ made: number; unforeseen: string[]; seconds: number; shades: number }> {
    const { stage } = view!;
    const start = performance.now();
    await view!.prepared();
    const seconds = (performance.now() - start) / 1000;
    for (let i = 0; i <= steps; i += 1) {
      this.shoot({ ...shot, s: i / steps });
      await allArrived();
      while (stage.programs.isBusy) await new Promise((done) => setTimeout(done, 20));
      this.shoot({ ...shot, s: i / steps });
    }
    const made = stage.renderer.info.programs?.length ?? 0;
    return { made, unforeseen: stage.programs.unforeseen, seconds, shades: shadesOf(canvas) };
  },
  /** Loads all meshes that a picture needs. Call it before `shoot`. */
  async prepare(shot: LabShot): Promise<void> {
    do {
      await allArrived();
      this.shoot(shot);
    } while (meshesOnTheWay() > 0);
  },
  /** Draws a picture as soon as all of its meshes are there, and gives null while some are not. */
  async tryToShoot(shot: LabShot): Promise<Record<string, unknown> | null> {
    if (shot.page && filmed) return filmed.shoot(shot.page);
    await allArrived();
    if (shot.lives) await this.live(shot.lives);
    let info = this.shoot(shot);
    // Nobody can live the same seconds again, so only the picture is drawn anew.
    while (shot.lives && meshesOnTheWay() > 0) {
      await allArrived();
      info = this.shoot(shot);
    }
    return meshesOnTheWay() > 0 ? null : info;
  },
  /** Lets time pass at the pace of the quiet window. */
  async live({ from, seconds }: NonNullable<LabShot['lives']>): Promise<void> {
    if (!view || !planet) throw new Error('Load a planet first.');
    view.position = 1;
    view.playing = false;
    if (from !== undefined) {
      moment = { day: from, clock: clockThere(planet, from) };
      view.setMoment(moment.day, moment.clock);
      lived = 0;
    }
    for (let left = seconds; left > 1e-6; left -= LIVING_STEP) {
      const step = Math.min(left, LIVING_STEP);
      const before = Math.floor(lived / MOMENT_SECONDS);
      lived += step;
      moment.day += (step * QUIET_DAYS_PER_HOUR) / 3600;
      const today = lastStepDay(moment.day);
      if (founded !== null && today > founded) {
        founded = today;
        view.grow(withWorkUnderWay(new SharedLife(FOUNDING_REHEARSAL).on(today)));
      }
      if (Math.floor(lived / MOMENT_SECONDS) > before) {
        moment.clock = clockThere(planet, moment.day);
        view.setMoment(moment.day, moment.clock);
        await allArrived();
      }
      view.advance(step);
    }
  },
  shoot(shot: LabShot): Record<string, unknown> {
    if (!view || !planet) throw new Error('Load a planet first.');
    const facts = derivePlanet(planet.parameters);
    const opensOn = shot.opens ? view.clearDayFrom(0, 6) : undefined;
    const isAsked = shot.clock !== undefined || shot.sine !== undefined;
    const opening = shot.opens && !isAsked ? view.openingClock() : null;
    const clock = shot.lives
      ? moment.clock
      : shot.day !== undefined && shot.clock === undefined && shot.sine === undefined
        ? clockThere(planet, shot.day)
        : clockOf(opening === null ? shot : { clock: opening }, planet);
    const t0 = performance.now();
    if (view.camera.isFree) view.camera.leave();
    view.stage.blackSky = shot.blackSky ?? null;
    view.stage.hasNearNight = shot.nearNight ?? false;
    view.stage.hasGrayDays = shot.grayDay ?? true;
    view.livesAt = shot.paced && shot.day !== undefined ? () => shot.day! : null;
    // From orbit, the eye is at its next place at once instead of walking there.
    if (!shot.lives) view.position = 0;
    const day = founded ?? shot.day ?? opensOn ?? (shot.year ?? 20) * 365;
    const near = shot.near && { ...shot.near, ...(shot.near.now && { day }) };
    const host = near && view.placeOf(near);
    const { x = 0, z = 0, heading = 0 } = host ?? {};
    const beside = ([right, ahead]: [number, number]): { x: number; z: number } => ({
      x: x + Math.cos(heading) * right + Math.sin(heading) * ahead,
      z: z - Math.sin(heading) * right + Math.cos(heading) * ahead,
    });
    if (!shot.lives) {
      view.showBeside(
        (shot.stand ?? []).map(({ at, over, ...thing }) => ({
          structure: null,
          variant: 0,
          scale: 1,
          ...thing,
          ...beside(at),
          ...(over && { over: beside(over) }),
          heading: heading + (thing.heading ?? 0),
        })),
        shot.seconds,
      );
      moment = { day, clock };
      view.playing = false;
      view.setMoment(moment.day, clock);
    }
    view.camera.leave();
    view.position = shot.s ?? (shot.lives ? 1 : 0);
    if (shot.rest) view.position = view.restOn(size.width / size.height);
    if (shot.wait) {
      const place = view.position;
      view.position = 1;
      for (let passed = 0; passed < shot.wait; passed += 0.1) view.advance(0.1);
      view.position = place;
    }
    if (shot.free) {
      const { x = 0, z = 0, size: high, heading = 0, lean } = shot.free;
      view.placeFree(x, z, high, heading, lean);
    }
    if (shot.tripod) {
      if (!view.surveyed) throw new Error('Nobody has surveyed this town.');
      view.standOn({ ...view.surveyed, ...shot.tripod }, size.width / size.height);
    }
    if (shot.taken !== undefined) {
      view.pose(size.width / size.height);
      view.camera.take();
      for (let passed = 0; passed < shot.taken; passed += 0.1) view.camera.advance(0.1);
    }
    if (shot.goes) {
      view.pose(size.width / size.height);
      view.camera.goTo(shot.goes);
      for (let passed = 0; passed < 15; passed += 0.05) view.camera.advance(0.05);
    }
    if (shot.apart) view.showTrueDistances();
    for (let passed = 0; passed < (shot.lingers ?? 0); passed += 0.1) view.advance(0.1);
    view.weather(1);
    view.stage.unseen = shot.unseen ? deriveUnseen(planet.parameters, facts) : null;
    view.setEye(null, true);
    view.setEye(shot.sight ?? null, shot.opened === undefined);
    view.stage.eyes.advance((shot.opened ?? 0) * OPENING_SECONDS);
    view.seaSeconds = shot.seconds ?? 20;
    view.skySeconds = view.seaSeconds;
    view.stage.stops = shot.stops ?? 0;
    // Clouds are read this far upwind of where they are drawn.
    const gone = (shot.blown ?? 0) * 3600 * wind.windMetersPerSecond;
    const hand_ = view as unknown as { drift: Vector3 };
    hand_.drift.set(-Math.sin(wind.wind) * gone, 0, -Math.cos(wind.wind) * gone);
    view.stage.hasCloudBodies = shot.cloudBodies ?? false;
    view.stage.hasNearShadows = shot.nearShadows ?? true;
    if (shot.storm !== undefined) view.stage.setStorm(view.stage.town, shot.storm);
    const law = shot.front && view.stage.frontLaw(shot.front.kind);
    if (shot.front && !law) throw new Error('No storm carries dust here.');
    const { hours = 0, strength = 1 } = shot.front ?? {};
    view.stage.setDustFront(view.stage.town, law ? { law, hours, strength } : null);
    const { liquid } = wind.footing;
    // Long enough for the picture to have gone over from the weather of the one before.
    if (shot.day !== undefined && !shot.rain) view.letRain(10);
    else
      view.stage.setRain(
        view.stage.town,
        shot.rain && liquid ? showerOf(shot.rain, liquid, rainFactsOf({ facts })) : null,
      );
    if (!shot.lives) view.settleLamps();
    const aspect = size.width / size.height;
    pose = undefined;
    if (shot.eye) {
      const position = new Vector3(...shot.eye.from);
      const target = new Vector3(...shot.eye.to);
      if (shot.eye.afloat) {
        view.stage.setSeaTime(view.seaSeconds);
        const level = view.stage.waterLevel(position.x, position.z) ?? 0;
        position.y += level;
        target.y += level;
      }
      pose = {
        position,
        target,
        up: new Vector3(0, 1, 0),
        fieldOfView: shot.eye.fov ?? 36,
        shift: [0, 0],
        clearance:
          shot.eye.clearance ?? (shot.eye.afloat ? 4 : Math.max(3, position.length() * 0.2)),
        focus: shot.eye.focus ?? position.length(),
        height: shot.eye.height ?? 0,
      };
    }
    if (shot.near) {
      const { kind, errand, byStar } = shot.near;
      const place = errand ? view.outsideFor(errand) : view.placeOf(near!);
      if (!place) throw new Error(`Nothing of the kind "${errand ?? kind}" is here.`);
      const star = starDirection(planet.parameters, facts, clock);
      const turn = byStar ? Math.atan2(star.x, star.z) : place.heading;
      const at = ([x, y, z]: [number, number, number]): Vector3 =>
        new Vector3(x, y, z)
          .applyAxisAngle(new Vector3(0, 1, 0), turn)
          .add(new Vector3(place.x, place.y, place.z));
      const position = at(shot.near.from);
      const target = at(shot.near.to);
      pose = {
        position,
        target,
        up: new Vector3(0, 1, 0),
        fieldOfView: shot.near.fov ?? 36,
        shift: shot.near.shift ?? [0, 0],
        clearance: Math.max(1, position.distanceTo(target) * 0.3),
        focus: position.distanceTo(target),
        height: 0,
      };
    }
    let found: Found | null = null;
    if (shot.look && view.site) {
      found = find(view.site, shot.look);
      const { x, z, size: high } = found;
      const { heading, lean } = shot.look;
      // The free camera takes over as soon as this branch has it.
      const hand = view as { placeFree?: (...eye: number[]) => void };
      if (hand.placeFree) hand.placeFree(x, z, high, heading, lean);
      else pose = plainEye(view.site, found, shot.look, view.radius);
    }
    if (shot.first) {
      const own = view.pose(aspect)!;
      pose = { ...own, ...lensOver(shot.first) };
    }

    if (shot.here) pose = poseHere(shot.here);
    if (shot.space) pose = poseInSpace(shot.space, starDirection(planet.parameters, facts, clock));
    if (shot.scale) view.stage.setScale(shot.scale, true);
    view.render(aspect, pose);
    const gl = view.stage.renderer.getContext();
    gl.finish();
    const took: number[] = [];
    const dot = new Uint8Array(4);
    for (let i = 0; i < (shot.loops ?? 0); i += 1) {
      const from = performance.now();
      view.render(aspect, pose);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
      took.push(performance.now() - from);
    }
    took.sort((a, b) => a - b);
    const own = view.pose(aspect);
    const textures = view.stage.mostTextures();
    if (textures > 16) console.error(`A program reads ${textures} textures. Many cards allow 16.`);
    const broken = view.stage.brokenPixels();
    if (broken > 0) console.error(`${broken} pixels are darker than black or not a number.`);
    return {
      ms: Math.round(performance.now() - t0),
      each: took.length > 0 ? Number(took[took.length >> 1]!.toFixed(1)) : undefined,
      eye: own ? own.position.toArray().map(Math.round) : null,
      ...(shot.first && own && { lens: { fieldOfView: own.fieldOfView, shift: own.shift } }),
      ...(own?.hand && { hand: `${view.camera.at.scale}, ${own.hand.size.toFixed(1)} m` }),
      ...(found && { found, above: Math.round(eyeAbove(pose ?? own) * 10) / 10 }),
      star: Math.round(starDirection(planet.parameters, facts, clock).y * 100) / 100,
      ...(shot.grayDay !== false && { gray: view.stage.darkness }),
      ...(opensOn !== undefined && { day: opensOn }),
      ...((shot.day !== undefined || shot.opens) && {
        clock: Math.round(clock * 1000) / 1000,
        rain: Math.round(view.stage.rainOver(view.stage.town) * 10) / 10,
      }),
      ...(law && { front: { way: law.way, height: law.height, sight: law.sight } }),
      error: gl.getError(),
      triangles: view.stage.renderer.info.render.triangles,
      calls: view.stage.renderer.info.render.calls,
      textures,
      ...(view.stage.pageCount && { pages: view.stage.pageCount }),
    };
  },
  /**
   * Lets the last picture go on for some seconds, as the page does while somebody looks: people walk
   * and rotors turn, but nothing else is asked for. With `days`, years pass meanwhile.
   */
  goOn(seconds: number, days = 0): void {
    if (!view) throw new Error('Load a planet first.');
    // Beside a house, things move as they do at the end of the way down.
    if (pose && pose.height === 0) view.position = 1;
    if (days > 0) {
      moment.day += days;
      view.playing = true;
      view.setMoment(moment.day, moment.clock);
    }
    view.advance(seconds);
    view.render(size.width / size.height, pose);
  },
  /** Draws the last picture again while nothing changes, until it does not get finer any more. */
  rest(): void {
    while (view?.stage.isUnfinished) this.restOnce();
  },
  /** Draws the last picture once more while nothing changes. */
  restOnce(): void {
    if (!view) throw new Error('Load a planet first.');
    view.render(size.width / size.height, pose, true);
  },
  /** Moves a free eye by some meters, and turns it to its left, before the next picture. */
  moveEye(x: number, y: number, z: number, turnDegrees = 0): void {
    if (!pose) return;
    const { position, target } = pose;
    const turn = (turnDegrees * Math.PI) / 180;
    target.sub(position).applyAxisAngle(new Vector3(0, 1, 0), turn);
    position.add(new Vector3(x, y, z));
    target.add(position);
  },
  /** Lets the next picture draw everything anew that is drawn once and kept. */
  forget(): void {
    view?.stage.town.forget();
  },
  /** How many pages of the land there are, and how many have been drawn since the start. */
  get pages(): { kept: number; drawn: number } | null {
    return view?.stage.pageCount ?? null;
  },
  /** What draws the pictures, for tools that count. */
  get renderer(): WebGLRenderer | null {
    return view?.stage.renderer ?? null;
  },
};

declare global {
  interface Window {
    lab: typeof lab;
  }
}
window.lab = lab;
