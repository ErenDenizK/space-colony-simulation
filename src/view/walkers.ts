/**
 * Gives the people nearest to the eye a body of their own.
 *
 * Everybody outside can play the one walk that was written down with the figure. Whoever comes near
 * walks as they would here: by the weight, the air, and the wind of this world, and by their age and
 * their years here. That takes the processor some time, so only so many people get it at once.
 */

import { Matrix4, Vector3 } from 'three';
import { FLESH } from '../../objects/src/body/bones.ts';
import { habitsOf } from '../../objects/src/body/gait.ts';
import { windOn } from '../../objects/src/body/gusts.ts';
import {
  girthOf,
  GROWN,
  heightOf,
  outlineOf,
  statureAt,
  STATURES,
} from '../../objects/src/body/stature.ts';
import { tiredness, type BodySelf, type BodyWorld } from '../../objects/src/body/traits.ts';
import { lot, type Triple } from '../../objects/src/body/skeleton.ts';
import { treadOf } from '../../objects/src/body/walk.ts';
import { BONES, type Frames, type Pose, solvePose } from '../../objects/src/objects/person/rig.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import { clamp, smoothstep } from '../core/math.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import {
  bearingOf,
  circlesAmong,
  HANDS_MEET,
  handsOf,
  newHabit,
  pairsAmong,
  withBearing,
  type Bearing,
  type Habit,
} from './bearing.ts';
import { buildOf, figureAt, isNewLook } from './figures.ts';
import type { Sole } from './foot-shade.ts';
import { freeHands, withHands, type Handling, type Hold, type Side } from './holding.ts';
import { objectModel } from './objects/catalog.ts';
import type { ModelJoints } from './objects/model.ts';
import { BONE_VALUES, MOTIONS, type Movement } from './objects/motions.ts';
import type { HeightProbe } from './places.ts';
import { strideOf, Walker, type Stride } from './steps.ts';
import type { Outsider } from './traffic.ts';

/** Most people who get a body of their own, and how far away they may be, in meters. */
const MOST = 24;
export const WALKERS_REACH = 110;
/** From this share of the way on, the body fades into the walk that everybody has. */
const FADES_FROM = 0.75;
/** Seconds in which somebody goes over to a body of their own. */
const COMES_IN = 0.5;
/** Mass of a suit with its pack. An estimate, below the 90 kg of a suit for the Moon. */
const SUIT_KILOGRAMS = 40;
/** Nobody hands a child more than a third of its weight. That is an estimate too. */
const suitOf = (ageYears: number): number =>
  SUIT_KILOGRAMS * clamp(0.2 + 0.8 * ((ageYears - 5) / 13), 0.2, 1);
/** From the ankle to the middle of the sole: down, and toward the toes, in meters. */
const [SOLE_BELOW, SOLE_AHEAD] = [0.085, 0.045];
/** Whoever is this far from the open ground stands on something else, in meters. */
const ON_FLOOR = 0.06;
/** How deep the soles of the figure stand in soil, in meters. */
const SINK = 0.014;
/** Years after which a stride is looked at again. */
const STRIDE_YEARS = 3;
/** Most strides that are kept. */
const MOST_STRIDES = 400;
/** Seconds for which somebody walks before a tool looks at them. */
const REHEARSED = 6;
/** Hours of work, as shares of a day. See `atWork`. */
const SHIFT = [0.3, 0.76] as const;

interface Body {
  walker: Walker;
  place: number;
  /** Person whose stride it has, and when it began. */
  stride: Stride;
  since: number;
  hold: Hold;
  habit: Habit;
}

/** Somebody whom a tool wants to see walk by. They arrive at their place at a chosen moment. */
export interface Rehearsal {
  self: Partial<BodySelf>;
  /** Seconds that they have walked for longer, to see another part of the step. */
  later?: number;
  /** What their body says, in a new look of `figures.ts`. Whoever is `still` does not walk. */
  does?: Partial<Bearing>;
  /** Whose hand they hold: how far to the left from where they look, as an angle, and how far away. */
  joins?: { aside: number; meters: number };
  /** Their skin, as a place in the list from pale to deep. */
  skin?: number;
  /** Strength of a storm that only they walk through, as `Storm.force`. */
  storm?: number;
}

/** The people of one colony, seen from close by. */
export class Walkers {
  private state: ColonyState;
  private readonly world: BodyWorld;
  private readonly strides = new Map<string, Stride>();
  private readonly bodies = new Map<number, Body>();
  private places: number[] | null = null;
  /** Places for people whom a tool looks at: free ones, and those in use. */
  private readonly rehearsing: number[] = [];
  private readonly rehearsed: number[] = [];
  /** From the object into the space of each bone, by joint, for each version of the figure. */
  private readonly binds = new Map<number, Matrix4[]>();
  private readonly matrices = new Float32Array(BONES.length * BONE_VALUES);
  /** Where everybody has put their feet in this picture, in a new look of `figures.ts`. */
  readonly soles: Sole[] = [];
  /** Who held hands in the last picture. */
  private readonly joined = new Set<string>();
  /** How many people may still learn to walk in this picture. */
  private lessons = 0;
  private day = 0;
  /** How the colony was on that day, if somebody wrote it down. */
  private sample: ColonyState['history'][number] | undefined;
  private hour: number | null = null;
  /** Milliseconds that the last call took, for tools. */
  tookMs = 0;

  constructor(
    state: ColonyState,
    { gravity, site, water }: PlanetFacts,
    /** Direction toward which the wind blows, as an angle around y. */
    windHeading: number,
  ) {
    this.state = state;
    this.world = {
      gravity,
      airDensity: site.airDensity,
      windSpeed: site.windMetersPerSecond,
      windHeading,
      storm: 0,
      footing: site.kind === 'floating' ? 'deck' : water === 'ice' ? 'ice' : 'soil',
    };
  }

  /** Goes on with a later state of the same colony. */
  take(state: ColonyState): void {
    this.state = state;
  }

  /** Fits everybody to a day and an hour. The hour is null where no star sets the rhythm. */
  live(day: number, hour: number | null): void {
    this.day = day;
    this.hour = hour;
    this.sample = this.state.history.findLast((line) => line.day <= day);
    const { storms } = this.state.environment;
    this.world.storm = storms.reduce(
      (most, { startDay, endDay, force }) =>
        startDay <= day && day <= endDay ? Math.max(most, force) : most,
      0,
    );
  }

  /** The same world for somebody in a house that faces this way. */
  worldIndoors(heading: number): BodyWorld {
    const { world } = this;
    return { ...world, windHeading: world.windHeading - heading, footing: 'deck' };
  }

  /** What a body is told about somebody on this day, in the suit that they wear outside. */
  selfOf(id: number): BodySelf {
    const { state, day, hour, sample } = this;
    const person = state.people[id]!;
    const done = hour === null ? 0.5 : smoothstep(SHIFT[0], SHIFT[1], hour);
    const ageYears = (day - person.bornDay) / DAYS_PER_YEAR;
    return {
      key: id,
      female: person.female,
      ageYears,
      bornHere: person.bornHere,
      yearsHere: Math.max(0, day - person.arrivedDay) / DAYS_PER_YEAR,
      // The record keeps the health of a person for its last day only.
      health: 1,
      morale: sample?.morale ?? 0.7,
      tired: tiredness(1, sample?.foodDays ?? Infinity, 1, done),
      suitKilograms: suitOf(ageYears),
    };
  }

  /** How tall somebody is on this day, compared with the 1.75 m of the grown figure. */
  heightOf(person: number): number {
    return heightOf(this.selfOf(person), this.world.gravity);
  }

  /** Meters per second at which somebody walks here. */
  speedOf(person: number): number {
    const { speed, scale } = habitsOf(this.selfOf(person), this.world);
    return speed * scale;
  }

  /** The stride of somebody, if it is known or somebody may still learn in this picture. */
  private strideOf(person: number): Stride | null {
    const self = this.selfOf(person);
    const age = Math.floor(self.ageYears / STRIDE_YEARS);
    const key = `${person} ${age} ${Math.round(self.tired * 5)}`;
    let stride = this.strides.get(key);
    if (!stride && this.lessons > 0) {
      this.lessons -= 1;
      if (this.strides.size > MOST_STRIDES) this.strides.clear();
      // The wind changes with the way that somebody goes, so it comes later.
      stride = strideOf(treadOf(self, { ...this.world, windSpeed: 0, storm: 0 }));
      this.strides.set(key, stride);
    }
    return stride ?? null;
  }

  /**
   * Poses whoever is near the eye. Returns what each of them does, by their place in `outside`.
   * One person learns to walk in each picture, because that takes several milliseconds. Whoever
   * waits plays the common walk. With `atOnce`, nobody waits, as for a single picture of a tool.
   */
  pose(
    outside: readonly Outsider[],
    eye: Vector3,
    seconds: number,
    height: HeightProbe,
    {
      atOnce = false,
      reach: widest = WALKERS_REACH,
      hands = new Map(),
    }: { atOnce?: boolean; reach?: number; hands?: ReadonlyMap<number, Handling> } = {},
  ): Map<number, Movement> {
    const began = performance.now();
    this.soles.length = 0;
    const moves = new Map<number, Movement>();
    const near = outside
      .map((one, row) => ({
        one,
        row,
        away: Math.hypot(one.x - eye.x, one.y - eye.y, one.z - eye.z),
      }))
      .filter(({ one, away }) => one.kind === 'walker' && one.person >= 0 && away < widest)
      .sort((a, b) => a.away - b.away);
    if (near.length === 0 || !jointsOf(0)) {
      this.letGo(new Set());
      return moves;
    }
    this.places ??= MOTIONS.claim(MOST);
    // Whoever is next in line has a share of zero, so nobody notices when they come in.
    const reach = Math.min(widest, near[MOST]?.away ?? widest);
    const chosen = near.slice(0, MOST);
    this.letGo(new Set(chosen.map(({ one }) => one.figure)));
    this.lessons = atOnce ? Infinity : 1;
    const joined = isNewLook()
      ? handsOf(outside, pairsAmong(outside, this.state.people, this.day), this.joined)
      : null;
    const circles = joined && circlesAmong(outside, seconds);
    for (const { one, row, away } of chosen) {
      // The meshes of a child may come a little later.
      if (!jointsOf(one.variant)) continue;
      // Until somebody has learned how they walk three years later, they walk as before.
      const stride = this.strideOf(one.person) ?? this.bodies.get(one.figure)?.stride;
      if (!stride) continue;
      const body = this.bodyOf(one, stride, atOnce ? -Infinity : seconds);
      if (!body) continue;
      const self = this.selfOf(one.person);
      const { kilograms, scale } = habitsOf(self, this.world);
      const pace = 1 - (one.motion?.from?.kept ?? 0);
      const pose = body.walker.at({
        ...{
          seconds,
          x: one.x,
          y: one.y,
          z: one.z,
          heading: one.heading,
          scale: one.scale * (STATURES[one.variant] ?? GROWN).joints,
          height,
          pace,
        },
        wind: windOn(this.world, scale, kilograms, one.person),
      });
      const { x, y, z, heading } = one;
      const size = one.scale * (STATURES[one.variant] ?? GROWN).joints;
      const standing = { x, y, z, heading, scale: size };
      const bearing =
        joined &&
        bearingOf(
          outside,
          row,
          { ageYears: self.ageYears, lot: lot(one.person, 91), seconds },
          circles!,
        );
      const held = withHands(
        body.hold,
        hands.get(one.person) ?? joined?.get(row) ?? null,
        bearing ? withBearing(pose, bearing, body.habit) : pose,
        standing,
        seconds,
      );
      this.write(body.place, one.variant, held, this.stoutness(self), standing, height);
      const kept = Math.max(
        smoothstep(reach * FADES_FROM, reach, away),
        1 - smoothstep(0, COMES_IN, seconds - body.since),
      );
      const plain = one.motion;
      const isStanding = (plain?.from?.kept ?? 0) > 0.5;
      const from = isStanding ? plain!.from : plain && 'share' in plain ? plain : undefined;
      moves.set(row, {
        live: body.place,
        ...(kept > 0 &&
          from &&
          'share' in from && {
            from: { name: from.name, share: from.share, kept },
          }),
      });
    }
    this.tookMs = performance.now() - began;
    return moves;
  }

  /**
   * For tools: poses somebody who has walked straight on for a few seconds and is at a place now.
   * Returns null as long as the figure has no meshes.
   */
  rehearse(
    { x, z, heading }: { x: number; z: number; heading: number },
    { self: wanted, later = 0, storm = this.world.storm, does, joins }: Rehearsal,
    seconds: number,
    height: HeightProbe,
  ): { motion: Movement; scale: number; variant: number } | null {
    const self: BodySelf = {
      ...{ key: 7, female: true, ageYears: 34, bornHere: false, yearsHere: 5 },
      ...{
        health: 1,
        morale: 0.7,
        tired: 0.2,
        suitKilograms: suitOf(wanted.ageYears ?? 34),
        ...wanted,
      },
    };
    const { stature, size, girth } = outlineOf(self, this.world.gravity);
    const variant = figureAt(stature.version, self.ageYears);
    if (!jointsOf(variant)) return null;
    const [place] = this.rehearsing.length > 0 ? [this.rehearsing.pop()!] : MOTIONS.claim(1);
    if (place === undefined) return null;
    this.rehearsed.push(place);
    const world = { ...this.world, storm };
    const stride = strideOf(treadOf(self, { ...world, windSpeed: 0, storm: 0 }));
    const { kilograms, scale, speed } = habitsOf(self, world);
    const wind = windOn(world, scale, kilograms, self.key);
    const walker = new Walker(stride);
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    let pose = null;
    const isStill = isNewLook() && (does?.still ?? 0) > 0.5;
    // Whoever has walked for longer is in a later part of the step.
    for (let before = Math.round((REHEARSED + later) * 60); before >= 0; before -= 1) {
      const back = isStill ? 0 : (before / 60) * speed * scale;
      const [ax, az] = [x - sin * back, z - cos * back];
      pose = walker.at({
        ...{ seconds: seconds - before / 60, x: ax, y: height(ax, az), z: az },
        ...{ heading, scale, height, wind, pace: 1 - (isNewLook() ? (does?.still ?? 0) : 0) },
      });
    }
    const own = lot(self.key, 91);
    const bearing: Bearing = {
      ...{ manner: 'walks', still: 0, looks: [0, 0], lot: own, seconds },
      ...{ bent: smoothstep(60, 82, self.ageYears), ...does },
    };
    const standing = { x, y: height(x, z), z, heading, scale };
    const handling = joins && {
      grips: { L: null, R: null, ...handToward(standing, joins) },
      stoop: 0,
      isBeside: true,
    };
    const shown = isNewLook()
      ? withHands(
          freeHands(-Infinity),
          handling ?? null,
          withBearing(pose!, bearing),
          standing,
          seconds,
        )
      : pose!;
    this.write(place, variant, shown, girth * buildOf(lot(self.key, 92)), standing, height);
    return { motion: { live: place }, scale: size, variant };
  }

  /** The mesh that `rehearse` needs for somebody. It comes once something of it is drawn. */
  versionFor({ self: { ageYears = 34 } }: Rehearsal): number {
    return figureAt(statureAt(ageYears).version, ageYears);
  }

  /** Before the next rehearsal: all places can be taken again. */
  rehearseAnew(): void {
    this.rehearsing.push(...this.rehearsed.splice(0));
  }

  private bodyOf({ figure, motion }: Outsider, stride: Stride, seconds: number): Body | null {
    const known = this.bodies.get(figure);
    if (known) {
      if (known.stride !== stride) known.walker.take(stride);
      known.stride = stride;
      return known;
    }
    const place = this.places!.pop();
    if (place === undefined) return null;
    const share = motion && 'share' in motion ? motion.share : 0;
    const body = {
      ...{ walker: new Walker(stride, share), place, stride, since: seconds },
      hold: freeHands(Number.isFinite(seconds) ? seconds : 0),
      habit: newHabit(),
    };
    this.bodies.set(figure, body);
    return body;
  }

  /** Takes the bodies of all others back. */
  private letGo(kept: ReadonlySet<number>): void {
    for (const [figure, { place }] of this.bodies)
      if (!kept.has(figure)) {
        this.places!.push(place);
        this.bodies.delete(figure);
      }
  }

  /** How stout somebody is, by how they grew up, and in a new look by who they are. */
  private stoutness(self: BodySelf): number {
    return girthOf(self, this.world.gravity) * buildOf(lot(self.key, 92));
  }

  /** `girth` is how stout somebody is, compared with whoever grew up on Earth. */
  private write(
    place: number,
    variant: number,
    pose: Pose,
    girth: number,
    standing: { x: number; y: number; z: number; heading: number; scale: number },
    height: HeightProbe,
  ): void {
    const { matrices } = this;
    const joints = jointsOf(variant)!;
    const stature = STATURES[variant] ?? GROWN;
    const frames = solvePose(pose, stature);
    if (isNewLook()) this.tread(frames, standing, standing.scale / stature.joints, height);
    const binds = this.bindsOf(variant, joints);
    joints.bones!.forEach((bone, j) => {
      const frame = frames[BONES[bone]!];
      if (FLESH.has(bone)) frame.scale(STOUT.set(girth, 1, girth));
      const { elements } = PLACED.multiplyMatrices(frame, binds[j]!);
      for (let row = 0; row < 3; row += 1)
        for (let column = 0; column < 4; column += 1)
          matrices[bone * BONE_VALUES + row * 4 + column] = elements[column * 4 + row]!;
      matrices[bone * BONE_VALUES + 7]! -= SINK * stature.joints;
    });
    MOTIONS.pose(place, joints, matrices);
  }

  /** Writes down where the soles are. `size` is that of the copy. */
  private tread(
    frames: Frames,
    { x, y, z, heading }: { x: number; y: number; z: number; heading: number },
    size: number,
    height: HeightProbe,
  ): void {
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const isOnFloor = Math.abs(height(x, z) - y) > ON_FLOOR;
    for (const bone of ['footL', 'footR'] as const) {
      // The middle of the sole, as seen from the ankle.
      const at = new Vector3(0, -SOLE_BELOW, SOLE_AHEAD).applyMatrix4(frames[bone]);
      const toe = new Vector3(0, 0, 1).transformDirection(frames[bone]);
      const soleX = x + (cos * at.x + sin * at.z) * size;
      const soleZ = z + (cos * at.z - sin * at.x) * size;
      // On a step or a ramp, what they stand on is higher than the open ground. As in `steps.ts`.
      const ground = isOnFloor ? y : height(soleX, soleZ);
      this.soles.push({
        ...{ x: soleX, ground, z: soleZ, heading: heading + Math.atan2(toe.x, toe.z) },
        ...{ lift: Math.max(0, y + at.y * size - ground), size, body: { x, z } },
      });
    }
  }

  private bindsOf(variant: number, { bones, binds }: ModelJoints): Matrix4[] {
    let own = this.binds.get(variant);
    if (!own) {
      own = bones!.map((_, j) => {
        const rows = binds!.slice(j * BONE_VALUES, (j + 1) * BONE_VALUES);
        return new Matrix4().set(...(rows as unknown as Rows), 0, 0, 0, 1);
      });
      this.binds.set(variant, own);
    }
    return own;
  }

  /** Gives back its places in the store of motions. */
  dispose(): void {
    if (this.places)
      MOTIONS.release([...this.places, ...[...this.bodies.values()].map((b) => b.place)]);
    MOTIONS.release([...this.rehearsing.splice(0), ...this.rehearsed.splice(0)]);
    this.places = null;
    this.bodies.clear();
  }
}

/** The place of a hand that holds that of somebody at the other end, by its side. */
function handToward(
  { x, y, z, heading }: { x: number; y: number; z: number; heading: number },
  { aside, meters }: NonNullable<Rehearsal['joins']>,
): Partial<Record<Side, Triple>> {
  const [sin, cos] = [Math.sin(heading + aside), Math.cos(heading + aside)];
  const at: Triple = [x + (sin * meters) / 2, y + HANDS_MEET, z + (cos * meters) / 2];
  return { [Math.sin(aside) > 0 ? 'L' : 'R']: at };
}

type Rows = [
  ...[number, number, number, number],
  ...[number, number, number, number],
  ...[number, number, number, number],
];
const PLACED = new Matrix4();
const STOUT = new Vector3();

/** The joints of a version of the figure, once they are there. */
function jointsOf(variant: number): ModelJoints | null {
  const { joints } = objectModel('walker', variant);
  return joints?.binds && joints.address !== null ? joints : null;
}
