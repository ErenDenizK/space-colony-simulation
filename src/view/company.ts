/**
 * The company of a planet: what stands in its sky at one moment, how it looks, what it does to
 * the light, and what the way out into the system passes on.
 */

import { Matrix4, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { isYours } from '../core/colony/events.ts';
import type { ColonyState } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { steadyCompanions } from '../core/planet/neighbors.ts';
import { findThaw, type Thaw } from '../core/planet/thaw.ts';
import type { ShownBody } from './bodies.ts';
import type { CausesShown } from './causes.ts';
import { MOON_AT, TOWN_AT, eyeSide, type CloserPath } from './closer.ts';
import { riseOver, skyFor, type Rise, type SkyGiant } from './descent.ts';
import type { Look, Rgb } from './look.ts';
import type { OutwardPath } from './outward.ts';
import { trueDirection } from './sky.ts';
import type { Company } from './stage.ts';
import {
  TAU,
  anglesOn,
  createSystem,
  drawnTogether,
  flownBy,
  glide,
  nearOrbit,
  nearPlace,
  nearRadius,
  onOrbit,
  phaseLight,
  planeOf,
  shortWay,
  starPlace,
  visibleShare,
  type Angles,
  type Bearings,
  type Closer,
  type System,
} from './system.ts';

/** Seconds in which planets find their places again after time has jumped. */
const GLIDE_SECONDS = 0.35;
/** A neighbor farther out than this many times the own orbit does not have to be in the picture. */
const FAR_NEIGHBOR = 2.2;
/** Hours in which the clouds of a giant go around it once, as Jupiter's do (from memory). */
const GIANT_DAY_HOURS = 9.9;
/** Share of the light that a full giant sends back (from memory, Jupiter). */
const GIANT_BRIGHTNESS = 0.54;
/** Angle between the star and the eye, seen from a giant that the eye passes. More than half is lit. */
const SIDE_LIGHT = (66 * Math.PI) / 180;
/** Planets larger than this, in Earths, are giants themselves. */
const GIANT_RADIUS_EARTH = 3.5;

/** Seconds of the picture for an hour there, while the eye hangs outside and the world turns. */
const SECONDS_PER_HOUR = 0.8;
/** Shortest and longest time that one day may take in this picture, in seconds. */
const DAY_SECONDS = [7, 150] as const;
/** Seconds in which the eye follows a star whose distance somebody has changed. */
const FOLLOWS_SECONDS = 1.1;
/** The bright middle of the galaxy, along the axes of the sky. Matches `GALAXY_FRAGMENT`. */
const GALAXY_CORE = new Vector3(-0.628, 0.05, -0.777);
/** Places in the belt of water at which its name can stand. */
const BELT_PLACES = 24;
/** Angle between it and a town that can just be seen on the edge of a dark world. */
const LAMP_AT = (120 * Math.PI) / 180;
/** Smaller pictures of a world that never turns against what it circles, on one way around it. */
const TWINS = 8;
/** How much of them shows: of the one where the world has just been, and of that where it was long ago. */
const TWIN_SHOWS = { just: 0.8, long: 0.16 };

/** Where people come from has seas and clouds, or nobody would have left from there. */
const HOME_COLOR: Rgb = [0.3, 0.38, 0.5];
const ROCK_COLOR: Rgb = [0.3, 0.265, 0.23];
const ICE_COLOR: Rgb = [0.56, 0.58, 0.6];
/** The ship is the one small light out there that people have lit. */
const SHIP_COLOR: Rgb = [1, 0.66, 0.34];

/** Light and dark bands of a giant by the temperature of its cloud tops, in kelvin. */
const GIANT_COLORS: readonly { kelvin: number; bright: Rgb; dark: Rgb }[] = [
  // Ammonia clouds over brown ones, as on Jupiter and Saturn.
  { kelvin: 120, bright: [0.78, 0.69, 0.55], dark: [0.42, 0.275, 0.17] },
  // Clouds of water, white over gray-blue depths.
  { kelvin: 240, bright: [0.84, 0.79, 0.7], dark: [0.29, 0.36, 0.46] },
  // Too warm for any cloud. Only the deep, clear gas scatters light, and it scatters blue.
  { kelvin: 360, bright: [0.2, 0.33, 0.52], dark: [0.08, 0.15, 0.31] },
];

function mixed(a: Rgb, b: Rgb, share: number): Rgb {
  return [lerp(a[0], b[0], share), lerp(a[1], b[1], share), lerp(a[2], b[2], share)];
}

/** Colors of a giant. They change evenly with its temperature. */
export function giantColors(kelvin: number): { bright: Rgb; dark: Rgb } {
  const [far, middle, near] = GIANT_COLORS as [
    (typeof GIANT_COLORS)[0],
    (typeof GIANT_COLORS)[0],
    (typeof GIANT_COLORS)[0],
  ];
  const [a, b] = kelvin < middle.kelvin ? [far, middle] : [middle, near];
  const share = smoothstep(a.kelvin, b.kelvin, kelvin);
  return { bright: mixed(a.bright, b.bright, share), dark: mixed(a.dark, b.dark, share) };
}

/** The settled world as a point: the color of most of what the star shines on. */
function ownColor({ cloudWorld, ground, sea, cloud }: Look): Rgb {
  const land = mixed(ground.plain, ground.frostColor, ground.frost * 0.8);
  if (cloudWorld) return ground.plain;
  const surface = sea.kind === 'none' ? land : mixed(land, sea.color, sea.coverage * 0.7);
  return mixed(surface, [0.72, 0.73, 0.75], cloud.coverage * 0.8);
}

/** The days on which ships from home land, or are lost on the way down, with the one to come. */
export function landingsOf(state: ColonyState, flightDays: number): number[] {
  const landed = state.log
    .filter(({ kind }) => kind === 'ship-arrived' || kind === 'ship-lost')
    // What a visitor sends is there at once, and what they take away is gone at once.
    .filter((event) => !isYours(event))
    .filter(({ causes }) => !causes.some((one) => 'fact' in one && one.fact.startsWith('You sent')))
    .map(({ day }) => day);
  // A record may stop, because its years are over or nobody is left, while a ship is on its way.
  const { nextShipDay } = state.supply;
  if (nextShipDay === null || nextShipDay <= (landed.at(-1) ?? -1)) return landed;
  // Nobody starts a ship to a town that is gone.
  const { outcome } = state;
  if (outcome && outcome.kind !== 'alive' && nextShipDay - flightDays > outcome.day) return landed;
  return [...landed, nextShipDay];
}

/** A named place in the system, for the lines and words over the picture. */
export interface Landmark {
  id: string;
  kind: 'colony' | 'home' | 'ship' | 'giant' | 'neighbor' | 'star';
  name: string;
  /** From the center of the settled world, in meters of the picture. */
  position: Vector3;
  /** Its true radius. */
  radius: number;
}

/** A place that words can stand at. */
export interface Note {
  /** A twin is one of the smaller pictures of the world. No words stand on it. */
  id: 'belt' | 'shadow' | 'twin';
  position: Vector3;
}

/** Everything that circles, flies, and shines around one planet. */
export class Surroundings {
  readonly system: System;
  private readonly look: Look;
  private readonly planet: Planet;
  readonly facts: PlanetFacts;
  private readonly color: Rgb;
  private readonly names: { home: string };
  private angles: Angles;
  private day = 0;
  private clock = 0.8;
  private settled = true;
  private passingHour: number | null;
  /** Where the giant stands over the town, if a view of the town can take it in. */
  readonly sky: SkyGiant | null;
  /** Where the eye begins, so that the giant is in the first picture. Null without one. */
  readonly rise: Rise | null;
  /**
   * Whether it gets dark when something stands before the star. In a film of many days, one daily
   * eclipse would be a flash of night.
   */
  hasEclipses = true;
  /** How far the eye is on its way out, from 0 to 1. */
  way = 0;
  private landings: readonly number[] = [];
  /** Whether the system is drawn together for an eye outside. Without it, all distances stay true. */
  isCloser = true;
  /** Hours of the day, as a share of it, by which the world has turned on while the eye was outside. */
  private lingered = 0;
  /** Distance of the star in the picture that the eye has got used to. Null before the first look. */
  private usedTo: number | null = null;
  /** How far a hand has turned the eye outside. */
  readonly turned = { round: 0, over: 0 };
  private isSettled = false;
  /** Where water flows around this star. Nobody asks for it before the eye leaves the planet. */
  private thawing: { world: string; belt: Thaw | null } | null = null;
  /** How far this world has gone around its star while the eye was outside. */
  private spun = 0;
  /** Angle by which the last step has turned the eye with the fixed stars. */
  turnedBy = 0;

  constructor(planet: Planet, facts: PlanetFacts, look: Look) {
    const { parameters } = planet;
    this.planet = planet;
    this.facts = facts;
    this.look = look;
    this.color = ownColor(look);
    const sunlike = parameters.starMassSolar === 1 && Math.abs(parameters.homeOrbitAu - 1) < 0.02;
    this.names = { home: sunlike ? 'Earth' : 'Home' };
    const latitude = (parameters.siteAngleDegrees * Math.PI) / 180;
    this.system = createSystem(
      {
        radiusKilometers: facts.radiusKilometers,
        starMassSolar: parameters.starMassSolar,
        starRadiusSolar: facts.star?.radiusSolar ?? 0,
        orbitAu: parameters.orbitAu,
        tiltDegrees: parameters.axialTiltDegrees,
        homeOrbitAu: facts.supply ? parameters.homeOrbitAu : 0,
        neighbors: steadyCompanions(parameters, planet.companions),
        giant: facts.giant && {
          distanceKilometers: parameters.giantDistanceKm,
          radiusKilometers: facts.giant.radiusKilometers,
          turnDegrees: parameters.siteTurnDegrees,
        },
      },
      latitude,
    );
    this.angles = anglesOn(this.system, 0);
    this.passingHour = this.findPassingHour();
    const { giant, star } = this.system;
    const half = giant ? Math.asin(clamp(giant.radius / giant.distance, 0, 1)) : 0;
    this.sky = giant && star ? skyFor(giant.direction, half) : null;
    // Without a star, a giant is only a dark place among the stars.
    this.rise = giant && star && !look.cloudWorld ? riseOver(giant.direction, half) : null;
  }

  /** Leaves every distance as it is. The moon then has another hour beside its giant. */
  drawTrue(): void {
    this.isCloser = false;
    this.passingHour = this.findPassingHour();
  }

  /** The colony whose ships fly, or null while nobody has settled. */
  setColony(state: ColonyState | null): void {
    this.isSettled = state !== null;
    this.landings = state ? landingsOf(state, this.system.home?.flightDays ?? 0) : [];
  }

  setMoment(day: number, clock: number): void {
    this.settled &&= day === this.day;
    this.day = day;
    this.clock = clock;
  }

  /**
   * Lets seconds pass. A real sky would whirl while years go by, so planets wait where they are
   * and find their new places when time stands still. From outside, with `follow`, they go along
   * with every day. Returns whether anything moved.
   */
  advance(
    seconds: number,
    { wait, follow, calm }: Record<'wait' | 'follow' | 'calm', boolean>,
  ): boolean {
    // Whoever comes back later finds the picture as it was made, and not as a hand has left it.
    if (!follow) Object.assign(this.turned, { round: 0, over: 0 });
    const turns = follow && !calm && this.linger(seconds);
    return this.moveOn(seconds, { wait, follow, calm }) || turns;
  }

  /** Goes on where another picture of the same system was, after somebody has changed its values. */
  goOnFrom(before: Surroundings): void {
    if (before.planet.id !== this.planet.id) return;
    this.thawing = before.thawing;
    this.lingered = before.lingered;
    this.usedTo = before.usedTo;
    this.way = before.way;
    this.spun = before.spun;
    Object.assign(this.turned, before.turned);
    this.landings = before.landings;
    this.isSettled = before.isSettled;
    this.hasEclipses = before.hasEclipses;
    // Another orbit has other neighbors, and another place from which ships leave. So none is copied.
    this.angles = anglesOn(this.system, before.day);
    this.settled = true;
    this.day = before.day;
    this.clock = before.clock;
  }

  /** It does not depend on where the world is now, so a hand that moves the orbit does not wait for it. */
  private get thaw(): Thaw | null {
    const { parameters } = this.planet;
    const world = JSON.stringify({ ...parameters, orbitAu: 0 });
    if (this.thawing?.world !== world) this.thawing = { world, belt: findThaw(parameters) };
    return this.thawing.belt;
  }

  /** Lets the world turn, and the eye follow its star. Returns whether anything moved. */
  private linger(seconds: number): boolean {
    if (!this.isCloser || !this.system.star) return false;
    const { star } = drawnTogether(this.system, 1);
    const missing = star!.distance - (this.usedTo ?? star!.distance);
    this.usedTo = star!.distance - missing * Math.exp(-seconds / FOLLOWS_SECONDS);
    const { dayHours } = this.facts.site;
    if (dayHours > 0 && this.way > 0.9)
      this.lingered =
        (this.lingered + seconds / clamp(dayHours * SECONDS_PER_HOUR, ...DAY_SECONDS)) % 1;
    return dayHours > 0 || Math.abs(missing) > 1e-3;
  }

  private moveOn(
    seconds: number,
    { wait, follow, calm }: Record<'wait' | 'follow' | 'calm', boolean>,
  ): boolean {
    if (this.settled || (wait && !follow)) return false;
    const goal = anglesOn(this.system, this.day);
    const before = this.angles;
    let share = follow && wait ? 1 : 1 - Math.exp(-seconds / GLIDE_SECONDS);
    const left = Math.max(
      Math.abs(shortWay(before.own, goal.own)),
      Math.abs(shortWay(before.home, goal.home)),
      ...goal.neighbors.map((angle, i) => Math.abs(shortWay(before.neighbors[i]!, angle))),
    );
    if (calm || left < 0.002) share = 1;
    this.angles = glide(before, goal, share);
    this.turnedBy = follow ? shortWay(before.own, this.angles.own) : 0;
    this.spun = shortWay(0, this.spun + this.turnedBy);
    this.settled = share === 1;
    return true;
  }

  /**
   * The hour that the sky shows. On the way out, some hours pass: the town goes into its night, and
   * the light falls on the giant and its moon from the side, so that both look round.
   */
  get hour(): number {
    if (!this.isCloser) return this.clock + this.laterHours * smoothstep(0.02, 0.27, this.way);
    const later = this.laterHours + this.lingered;
    return this.clock + (later - Math.round(later)) * smoothstep(0.05, 0.9, this.way);
  }

  /** Part of a day between the hour below and the one at which the eye passes the giant. */
  private get laterHours(): number {
    if (this.passingHour === null) return 0;
    const later = this.passingHour - this.clock;
    return later - Math.round(later);
  }

  /** Without a star, the hour at which the town lies on the edge of its world, before the galaxy. */
  private findLampHour(): number {
    const { plane } = this.bearingsAt(0);
    let [best, least] = [0, Infinity];
    for (let i = 0; i < 240; i += 1) {
      const galaxy = GALAXY_CORE.clone().applyMatrix4(this.skyTurn(plane, i / 240));
      const miss = Math.abs(Math.acos(clamp(galaxy.y, -1, 1)) - LAMP_AT);
      if (miss < least) [best, least] = [i / 240, miss];
    }
    return best;
  }

  private findPassingHour(): number | null {
    const { giant, star } = this.system;
    if (!star) return this.isCloser ? this.findLampHour() : null;
    if (!giant && (!this.isCloser || this.facts.site.dayHours <= 0)) return null;
    let best = 0;
    let least = Infinity;
    for (let i = 0; i < 480; i += 1) {
      const toStar = trueDirection(this.planet.parameters, this.facts, i / 480);
      if (this.isCloser) {
        // A moon is on its way toward the shadow of its giant then, and a town toward its evening.
        const place = giant ? giant.direction.clone().negate() : new Vector3(0, 1, 0);
        const { pole } = this.system;
        const around = giant ? pole : planeOf(this.system, toStar, false);
        // A world that spins backward carries its town to the evening on the other side.
        if (around.dot(pole) < 0) around.negate();
        const aside = around.clone().cross(toStar).normalize();
        const at = Math.atan2(place.dot(aside), place.dot(toStar));
        const miss = Math.abs(shortWay(giant ? MOON_AT : TOWN_AT, at));
        if (miss < least) [best, least] = [i / 480, miss];
        continue;
      }
      const lit = Math.acos(clamp(-toStar.dot(giant!.direction), -1, 1));
      const miss = Math.abs(lit - SIDE_LIGHT) + 4 * Math.max(0, toStar.y + 0.2);
      if (miss < least) [best, least] = [i / 480, miss];
    }
    return best;
  }

  private get bearings(): Bearings {
    return this.bearingsAt(this.hour);
  }

  private bearingsAt(hour: number): Bearings {
    const { planet, facts } = this;
    const toStar = trueDirection(planet.parameters, facts, hour);
    return { toStar, plane: planeOf(this.system, toStar, planet.parameters.tidallyLocked) };
  }

  /** Days for two passes of the slowest neighbor, but not more than one can tell apart. */
  get passingDays(): number {
    if (this.look.cloudWorld) return 0;
    const passes = this.system.neighbors.map(({ aheadPerDay }) => TAU / Math.abs(aheadPerDay));
    return Math.min(60, Math.round(2 * Math.max(0, ...passes)));
  }

  /** Distance to home at this moment, or null where nobody comes from. */
  get homeAu(): number | null {
    const { home, radiusKilometers } = this.system;
    if (!home) return null;
    const away = onOrbit(this.system, this.bearings, home.orbit, this.angles.home).length();
    return (away * radiusKilometers) / 149_597_870.7;
  }

  /** Everything in the sky. `lowered` is where the picture has its star, seen from the ground. */
  company(lowered: Vector3): Company {
    const { system, angles, look, facts, planet } = this;
    const { radius } = look;
    const bearings = this.bearings;
    const { toStar, plane } = bearings;
    const bodies: ShownBody[] = [];
    const place = (vector: Vector3): Vector3 => vector.multiplyScalar(radius);
    const plain = { pole: system.pole, turn: 0, rings: 0 };
    let starShare = 1;
    let giantLight: Company['giant'] = null;
    if (look.star && system.star) {
      const { star } = look;
      const size = Math.tan(star.angularRadius) * system.star.distance;
      const cover = (body: Vector3, wide: number, starWide: number): void => {
        const away = body.length();
        if (away >= system.star!.distance || !this.hasEclipses) return;
        const apart = Math.acos(clamp(body.dot(toStar) / away, -1, 1));
        starShare *= visibleShare(apart, starWide, Math.asin(clamp(wide / away, 0, 1)));
      };
      bodies.push({
        ...plain,
        kind: 'star',
        position: place(lowered.clone().multiplyScalar(system.star.distance)),
        radius: size * radius,
        bright: star.color,
        dark: star.color,
        light: star.irradiance * 90,
      });
      const lightAt = (orbit: number): number =>
        star.irradiance * (system.star!.distance / orbit) ** 2;
      const colored = (color: Rgb): Rgb => [
        color[0] * star.color[0],
        color[1] * star.color[1],
        color[2] * star.color[2],
      ];
      const add = (
        orbit: number,
        ahead: number,
        size: number,
        bright: Rgb,
        dark = bright,
        kind: ShownBody['kind'] = 'planet',
      ): void => {
        const position = onOrbit(system, bearings, orbit, ahead);
        cover(position, size, system.star!.radius);
        bodies.push({
          ...plain,
          kind,
          pole: plane,
          position: place(position),
          radius: size * radius,
          bright: colored(bright),
          dark: colored(dark),
          light: lightAt(orbit),
        });
      };
      if (system.home) add(system.home.orbit, angles.home, system.home.radius, HOME_COLOR);
      const large = (GIANT_RADIUS_EARTH * 6371) / system.radiusKilometers;
      system.neighbors.forEach((one, i) => {
        // Warmth from the star alone: bright ice far out, bare rock closer in.
        const kelvin = 278 * lightAt(one.orbit) ** 0.25;
        const giant = one.radius > large ? giantColors(kelvin * 0.93) : null;
        if (giant)
          add(one.orbit, angles.neighbors[i]!, one.radius, giant.bright, giant.dark, 'giant');
        else {
          const color = mixed(ICE_COLOR, ROCK_COLOR, smoothstep(150, 260, kelvin));
          add(one.orbit, angles.neighbors[i]!, one.radius, color);
        }
      });
      for (const path of this.flights(bearings))
        bodies.push({
          ...plain,
          kind: 'planet',
          position: path.at(-1)!.clone(),
          radius: 1e-3 * radius,
          bright: SHIP_COLOR,
          dark: SHIP_COLOR,
          light: star.irradiance,
        });

      if (system.giant) {
        const { direction, distance } = system.giant;
        cover(direction.clone().multiplyScalar(distance), system.giant.radius, star.angularRadius);
        // Seen from its moon, the giant is full when the star stands on the other side.
        const lit = Math.PI - Math.acos(clamp(direction.dot(toStar), -1, 1));
        const size = system.giant.radius / distance;
        giantLight = {
          light: star.irradiance * GIANT_BRIGHTNESS * size * size * phaseLight(lit),
          direction,
        };
      }
    }
    if (system.giant) {
      const { direction, distance, radius: size } = system.giant;
      const { bright, dark } = giantColors(facts.giant!.temperatureKelvin);
      const tint: Rgb = look.star?.color ?? [1, 1, 1];
      const under = (color: Rgb): Rgb => [
        color[0] * tint[0],
        color[1] * tint[1],
        color[2] * tint[2],
      ];
      bodies.push({
        kind: 'giant',
        position: place(direction.clone().multiplyScalar(distance)),
        radius: size * radius,
        bright: under(bright),
        dark: under(dark),
        light: look.star?.irradiance ?? 0,
        pole: system.pole,
        turn: (TAU * this.hour * planet.parameters.rotationHours) / GIANT_DAY_HOURS,
        rings: planet.parameters.ringShare,
      });
    }
    const closer = this.closer;
    const nearStar = system.star && starPlace(system, closer, toStar);
    if (closer.share > 0)
      bodies.forEach((body, i) => {
        bodies[i] = this.drawnNear(body, closer, toStar, nearStar);
      });
    // Fixed stars turn around the pole with the hour, and around the orbit with the year.
    const turn = this.skyTurn(plane, this.hour);
    return {
      bodies,
      own: {
        ...plain,
        kind: 'planet',
        position: new Vector3(),
        radius,
        bright: this.color,
        dark: this.color,
        light: look.star?.irradiance ?? 0.02,
      },
      star: nearStar && place(nearStar),
      causes: this.causes(bearings, closer),
      starShare,
      giant: giantLight,
      turn,
      plane,
    };
  }

  private skyTurn(plane: Vector3, hour: number): Matrix4 {
    const turn = new Matrix4().makeRotationAxis(plane, -this.spun);
    if (!this.planet.parameters.tidallyLocked)
      turn.multiply(new Matrix4().makeRotationAxis(this.system.pole, -TAU * hour));
    return turn;
  }

  /** How far the system is drawn together at this place of the eye. */
  private get closer(): Closer {
    return drawnTogether(this.system, this.isCloser ? smoothstep(0.04, 0.96, this.way) : 0);
  }

  /** One of the bodies as it stands in the picture that is drawn together. */
  private drawnNear(
    body: ShownBody,
    closer: Closer,
    toStar: Vector3,
    nearStar: Vector3 | null,
  ): ShownBody {
    const { radius } = this.look;
    const { giant } = closer;
    if (body.kind === 'star')
      return {
        ...body,
        position: nearStar!.clone().multiplyScalar(radius),
        // Its face is drawn over it, and the plain disc would shine out around that.
        radius: closer.star!.radius * radius * (1 - 0.05 * closer.share),
      };
    const at = body.position.clone().divideScalar(radius);
    const isOwnGiant = giant !== null && at.distanceTo(this.ownGiant!) < 1e-3 * at.length();
    return {
      ...body,
      position: (isOwnGiant
        ? this.system.giant!.direction.clone().multiplyScalar(giant.distance)
        : this.neighborPlace(closer, toStar, at, body.radius / radius)
      ).multiplyScalar(radius),
      radius: (isOwnGiant ? giant.radius : nearRadius(body.radius / radius, closer.share)) * radius,
    };
  }

  /**
   * Where another planet is drawn. Two orbits that nearly touch would put one inside of the other here,
   * because planets are drawn so large. So it keeps off, in the direction in which it is.
   */
  private neighborPlace(closer: Closer, toStar: Vector3, at: Vector3, radius: number): Vector3 {
    const { system } = this;
    const place = nearPlace(system, closer, toStar, at);
    const own = nearRadius(radius, closer.share);
    const keepOff = (from: Vector3, wide: number): void => {
      const away = place.clone().sub(from);
      const least = closer.share * (wide + own + 0.5);
      const far = away.length();
      if (far < least) place.addScaledVector(away, (least - far) / Math.max(far, 1e-6));
    };
    if (closer.giant)
      keepOff(
        system.giant!.direction.clone().multiplyScalar(closer.giant.distance),
        closer.giant.radius,
      );
    keepOff(new Vector3(), 1);
    return place;
  }

  private get ownGiant(): Vector3 | null {
    const { giant } = this.system;
    return giant && giant.direction.clone().multiplyScalar(giant.distance);
  }

  /** The side from which the disc of the galaxy shines, which is all that lights a world without a star. */
  private get galaxySide(): Vector3 {
    return GALAXY_CORE.clone().applyMatrix4(this.skyTurn(this.bearings.plane, this.hour));
  }

  /** What explains the day, the cold, and the eclipses, once the eye is outside. */
  private causes(bearings: Bearings, closer: Closer): CausesShown | null {
    const shown = smoothstep(0.35, 1, closer.share);
    if (shown <= 0) return null;
    const { system, look, facts, angles } = this;
    const { toStar, plane } = bearings;
    const { tidallyLocked } = this.planet.parameters;
    const town = new Vector3(0, 1, 0);
    const star = system.star && starPlace(system, closer, toStar);
    const giant = closer.giant && {
      at: system.giant!.direction.clone().multiplyScalar(closer.giant.distance),
      radius: closer.giant.radius,
      way: closer.giant.distance,
    };
    // The same two directions in the plane as in the shader.
    const first = plane
      .clone()
      .cross(Math.abs(plane.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0))
      .normalize();
    const second = plane.clone().cross(first);
    const own = star ? (giant ? giant.at : new Vector3()).clone().sub(star) : new Vector3(1, 0, 0);
    const start = Math.atan2(own.dot(second), own.dot(first));
    const others = [
      ...(system.home ? [{ one: system.home, ahead: angles.home }] : []),
      ...system.neighbors.map((one, i) => ({ one, ahead: angles.neighbors[i]! })),
    ].map(({ one, ahead }) => {
      const at = this.neighborPlace(
        closer,
        toStar,
        onOrbit(system, bearings, one.orbit, ahead),
        one.radius,
      );
      return {
        orbit: {
          radius: nearOrbit(system, closer, one.orbit),
          at: start + ahead,
          strength: 0.4,
          way: 1,
        },
        ball: [at, nearRadius(one.radius, closer.share)] as const,
      };
    });
    const { light, tint } = look.star
      ? { light: star && ([star, closer.star!.radius] as const), tint: look.star.color }
      : { light: null, tint: [1, 1, 1] as Rgb };
    // A moon and a world that never turns get their day, or none, from the way that they go.
    const axis = giant ? system.pole : plane;
    const middle = giant ? giant.at : (star ?? new Vector3());
    const twins =
      star && (tidallyLocked || giant)
        ? Array.from({ length: TWINS - 1 }, (_, i) => {
            const angle = ((i + 1) / TWINS) * TAU;
            return {
              at: middle.clone().negate().applyAxisAngle(axis, angle).add(middle),
              radius: giant ? 0.5 : 0.46,
              town: town.clone().applyAxisAngle(axis, angle),
              // They fade like the trail behind it, so that one reads one world at other times, and not eight.
              share: shown * lerp(TWIN_SHOWS.long, TWIN_SHOWS.just, (angle / TAU) ** 1.6),
            };
          })
        : [];
    const { thaw } = this;
    const perAu = (orbitAu: number): number =>
      nearOrbit(system, closer, (orbitAu / this.planet.parameters.orbitAu) * system.star!.distance);
    return {
      share: shown,
      light,
      tint,
      lit: star ? toStar : this.galaxySide,
      plane,
      pole: system.pole,
      dayHours: tidallyLocked || !star ? 0 : facts.site.dayHours,
      town,
      hasDay: true,
      belt: thaw && star && { inner: perAu(thaw.innerAu), outer: perAu(thaw.outerAu) },
      likeEarth: star
        ? perAu(this.planet.parameters.orbitAu * Math.sqrt(facts.insolationEarth))
        : 1,
      orbits: star
        ? [
            { radius: closer.star!.distance, at: start, strength: 1, way: 1 },
            ...others.map(({ orbit }) => orbit),
          ]
        : [],
      balls: [
        [new Vector3(), 1],
        ...(star ? [[star, closer.star!.radius] as const] : []),
        ...(giant ? [[giant.at, giant.radius] as const] : []),
        ...others.map(({ ball }) => ball),
      ],
      twins,
      ground: this.color,
      giant,
    };
  }

  /** What the eye needs to know for its way to the picture that is drawn together. */
  closerWay(center: Vector3): CloserPath {
    const { system, look } = this;
    const { toStar, plane } = this.bearings;
    const whole = drawnTogether(system, 1);
    const star = system.star && starPlace(system, whole, toStar);
    return {
      center,
      radius: look.radius,
      toStar: star && toStar,
      star,
      giant: whole.giant && {
        at: system.giant!.direction.clone().multiplyScalar(whole.giant.distance),
        radius: whole.giant.radius,
      },
      plane,
      pole: system.pole,
      locked: this.planet.parameters.tidallyLocked,
      galaxy: this.galaxySide,
      skyTurned: this.planet.parameters.tidallyLocked ? 0 : -TAU * (this.hour - this.clock),
      moved: whole.star ? whole.star.distance - (this.usedTo ?? whole.star.distance) : 0,
      turned: this.turned,
    };
  }

  /** Ways of the ships that are under way on this day, from home to where they are. */
  private flights(bearings: Bearings): Vector3[][] {
    const { home } = this.system;
    // While planets glide to their places, there is no moment at which a ship could be somewhere.
    if (!home || !this.settled) return [];
    return this.landings
      .filter((day) => day >= this.day && day - home.flightDays <= this.day)
      .slice(0, 4)
      .map((day) =>
        flownBy(this.system, bearings, day, this.day).map((at) =>
          at.multiplyScalar(this.look.radius),
        ),
      )
      .filter((path) => path.length > 0);
  }

  /** What the eye needs to know for its way out. `center` is the center of this world. */
  outward(center: Vector3): OutwardPath {
    const { system, look } = this;
    const { toStar, plane } = this.bearingsAt(this.clock + this.laterHours);
    const { star, home, giant, neighbors } = system;
    const own = star?.distance ?? 0;
    const orbits = neighbors
      .map(({ orbit }) => orbit)
      .filter((orbit) => orbit < FAR_NEIGHBOR * own);
    return {
      center,
      radius: look.radius,
      star: star && toStar.clone().multiplyScalar(own * look.radius),
      giant: giant && giant.direction.clone().multiplyScalar(giant.distance * look.radius),
      rising: this.rise !== null,
      giantRadius: (giant?.radius ?? 0) * look.radius,
      plane,
      reach: Math.max(own, home?.orbit ?? 0, ...orbits) * look.radius,
      spun: this.spun,
    };
  }

  /** Two places that only mean something in this picture: where water flows, and where a giant hides the star. */
  private notesIn(bearings: Bearings, closer: Closer): Note[] {
    const { system, thaw } = this;
    if (!system.star || closer.share < 1) return [];
    const { toStar, plane } = bearings;
    const star = starPlace(system, closer, toStar);
    const notes: Note[] = [];
    if (thaw) {
      const { orbitAu } = this.planet.parameters;
      const orbit = (Math.sqrt(thaw.innerAu * thaw.outerAu) / orbitAu) * system.star.distance;
      const side = eyeSide(this.closerWay(new Vector3()));
      const radius = nearOrbit(system, closer, orbit);
      // Places all around, those between the star and the eye first. Whoever writes takes one that is free.
      for (let i = 0; i < BELT_PLACES; i += 1) {
        const turn = (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * (TAU / BELT_PLACES);
        const way = side.clone().applyAxisAngle(plane, turn).multiplyScalar(radius);
        notes.push({ id: 'belt', position: star.clone().add(way) });
      }
    }
    if (closer.giant && this.facts.giant!.eclipseHours > 0) {
      const giant = system.giant!.direction.clone().multiplyScalar(closer.giant.distance);
      const behind = toStar.clone().negate();
      behind.addScaledVector(system.pole, -behind.dot(system.pole)).normalize();
      notes.push({
        id: 'shadow',
        position: giant.addScaledVector(behind, 0.62 * closer.giant.distance),
      });
    }
    for (const { at } of this.causes(bearings, closer)?.twins ?? [])
      notes.push({ id: 'twin', position: at.clone() });
    return notes.map(({ id, position }) => ({
      id,
      position: position.multiplyScalar(this.look.radius),
    }));
  }

  /** Orbits, flown ways, and names, from the center of this world in meters of the picture. */
  chart(): {
    orbits: Vector3[][];
    moonOrbit: Vector3[];
    flown: Vector3[][];
    marks: Landmark[];
    notes: Note[];
  } {
    const { system, look, angles } = this;
    const bearings = this.bearings;
    const scaled = (at: Vector3): Vector3 => at.multiplyScalar(look.radius);
    const circle = (point: (angle: number) => Vector3): Vector3[] =>
      Array.from({ length: 129 }, (_, i) => scaled(point((i / 128) * TAU)));
    const { star, home, giant, neighbors } = system;
    const closer = this.closer;
    const marks: Landmark[] = [
      {
        id: 'colony',
        kind: 'colony',
        name: this.isSettled || !this.isCloser ? 'The colony' : this.planet.name,
        position: new Vector3(),
        radius: look.radius,
      },
    ];
    const orbits: Vector3[][] = [];
    const flown = this.flights(bearings);
    if (star) {
      orbits.push(circle((angle) => onOrbit(system, bearings, star.distance, angle)));
      // Nobody has to read which one is the star. Names only keep away from it.
      marks.push({
        id: 'star',
        kind: 'star',
        name: '',
        position: scaled(bearings.toStar.clone().multiplyScalar(star.distance)),
        radius: star.radius * look.radius,
      });
    }
    if (home) {
      orbits.push(circle((angle) => onOrbit(system, bearings, home.orbit, angle)));
      marks.push({
        id: 'home',
        kind: 'home',
        name: this.names.home,
        position: scaled(onOrbit(system, bearings, home.orbit, angles.home)),
        radius: home.radius * look.radius,
      });
    }
    flown.forEach((path, i) =>
      marks.push({
        id: `ship-${i}`,
        kind: 'ship',
        name: 'The next ship',
        position: path.at(-1)!,
        radius: 0,
      }),
    );
    let moonOrbit: Vector3[] = [];
    if (giant) {
      const middle = giant.direction.clone().multiplyScalar(giant.distance);
      const from = giant.direction.clone().multiplyScalar(-giant.distance);
      moonOrbit = circle((angle) =>
        middle.clone().add(from.clone().applyAxisAngle(system.pole, angle)),
      );
      marks.push({
        id: 'giant',
        kind: 'giant',
        name: 'The giant',
        position: scaled(middle.clone()),
        radius: giant.radius * look.radius,
      });
    }
    neighbors.forEach((one, i) => {
      if (one.orbit > FAR_NEIGHBOR * (star?.distance ?? 0)) return;
      orbits.push(circle((angle) => onOrbit(system, bearings, one.orbit, angle)));
      marks.push({
        id: `neighbor-${i}`,
        kind: 'neighbor',
        name: one.name,
        position: scaled(onOrbit(system, bearings, one.orbit, angles.neighbors[i]!)),
        radius: one.radius * look.radius,
      });
    });
    if (closer.share === 0) return { orbits, moonOrbit, flown, marks, notes: [] };
    const { radius } = look;
    const near = (at: Vector3): Vector3 =>
      nearPlace(system, closer, bearings.toStar, at.clone().divideScalar(radius)).multiplyScalar(
        radius,
      );
    // The orbits are part of the picture then, and light falls on them.
    return {
      orbits: [],
      moonOrbit: [],
      flown: flown.map((path) => path.map(near)),
      notes: this.notesIn(bearings, closer),
      marks: marks.map((mark) => {
        if (mark.kind === 'colony') return mark;
        if (mark.kind === 'star')
          return {
            ...mark,
            position: scaled(starPlace(system, closer, bearings.toStar)),
            radius: closer.star!.radius * radius,
          };
        if (mark.kind === 'giant')
          return {
            ...mark,
            position: scaled(giant!.direction.clone().multiplyScalar(closer.giant!.distance)),
            radius: closer.giant!.radius * radius,
          };
        return {
          ...mark,
          position:
            mark.kind === 'ship'
              ? near(mark.position)
              : this.neighborPlace(
                  closer,
                  bearings.toStar,
                  mark.position.clone().divideScalar(radius),
                  mark.radius / radius,
                ).multiplyScalar(radius),
          radius: nearRadius(mark.radius / radius, closer.share) * radius,
        };
      }),
    };
  }
}
