/**
 * The course of the large weather of a planet: where the air has come from by a day, which lows wind it
 * up, and how a storm of the record comes, stands, and leaves.
 *
 * Everything here follows from the planet, the luck of the colony, and the day alone, so any day can be
 * asked for, in any order. Nothing is added up from day to day, because then a page that was opened late
 * would show another sky than one that has been open all the time.
 *
 * All weather goes around the axis of the map with one wind. Whoever goes along with it sees it change
 * slowly: lows are born, wind up, and fade, and belts slide past each other. Longitudes that go along
 * are called drifting here. See `docs/decisions/0084-one-weather.md`.
 */

import { atan, clamp, cos, exp, PI, sin, smoothstep, TAU } from '../math.ts';
import { RandomStream, type KeyPart } from '../random.ts';
import type { PlanetParameters } from './parameters.ts';
import type { PlanetFacts } from './physics.ts';
import { frontOf, spinOf, type Front } from './weather-systems.ts';

/** Days after which the weather has been renewed. Air that is wound up for longer looks like a spring. */
export const LAYER_DAYS = 5;

/** Weather that the wind has carried on since a day. Two of them overlap at any time. */
export interface Layer {
  /** Tells it from all others. */
  number: number;
  /** Days since it began. */
  age: number;
  /** How much of it there is. The squares of both add up to 1, so together they keep their spread. */
  weight: number;
}

/** The two layers of a day. Each comes and goes while the other one is whole. */
export function layersOn(day: number): readonly [Layer, Layer] {
  const layer = (half: 0 | 1): Layer => {
    const turn = day / LAYER_DAYS + half / 2;
    const age = turn - Math.floor(turn);
    return {
      number: 2 * Math.floor(turn) + half,
      age: age * LAYER_DAYS,
      weight: sin(PI * age),
    };
  };
  return [layer(0), layer(1)];
}

/** How the weather goes around a planet. */
export interface Winds {
  /** Radians of longitude in a day. */
  drift: number;
  /** By how much belts go faster and slower than that, in the same unit. */
  belts: number;
  /** Latitude at which the weather goes with the drift and no belt helps: that of the town. */
  home: number;
}

/** Speed at which weather travels, against that of the wind near the ground (from lows on Earth). */
const STEERS = 1.6;
/** Radians in a day. Slower weather would seem to stand, and faster one would not have time to change. */
const DRIFTS = { least: 0.05, most: 0.35 };
/** How much faster belts go than the air between them, against the drift (estimate). */
const BELTS = 0.45;

/** Share of its belts that a planet has. One that hardly turns has none. */
export const beltsOf = (parameters: PlanetParameters): number =>
  parameters.tidallyLocked ? 0 : smoothstep(0.1, 1, spinOf(parameters));

/**
 * `latitude` is that of the town on the map, and `way` the direction toward which the wind blows there,
 * as an angle around y. Weather goes around the axis, on the side toward which that wind blows.
 */
export function windsOf(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  latitude: number,
  way: number,
): Winds {
  const speed = STEERS * facts.site.windMetersPerSecond * 86_400;
  const drift = clamp(speed / (facts.radiusKilometers * 1000), DRIFTS.least, DRIFTS.most);
  // Longitude on the map counts against the east of the town.
  const side = sin(way) > 0 ? -1 : 1;
  return { drift: side * drift, belts: side * drift * BELTS * beltsOf(parameters), home: latitude };
}

/** Direction toward which the weather goes over the town, as an angle around y. */
export const wayOf = ({ drift }: Pick<Winds, 'drift'>): number => (drift > 0 ? -PI / 2 : PI / 2);

/** Radians in a day by which the air of a latitude goes ahead of the drift. */
export const beltAt = ({ belts, home }: Winds, latitude: number): number =>
  belts * (cos(6 * latitude) - cos(6 * home));

/** A low on a day. */
export interface Low {
  /** In radians. The longitude goes along with the drift. */
  latitude: number;
  longitude: number;
  /** In radii of the planet. */
  radius: number;
  /** How far its middle has turned the air of each layer, in radians. */
  twists: readonly [number, number];
  /** How much of its cloud there is, from 0 to 1. */
  strength: number;
}

/** Days for which a low lives, in which it grows, and in which it fades. */
const LIVES = { least: 5, most: 8, grows: 1.6, fades: 1.8 };
/** Radians by which the middle of a low turns the air in a day, and how far it winds up at most. */
const TURNS = { least: 0.95, most: 1.5, wound: 3.7 };

/** Integral of a smoothstep that rises over `span`, up to `x`. */
function risen(x: number, span: number): number {
  if (x <= 0) return 0;
  const u = x / span;
  return u < 1 ? span * u * u * u * (1 - 0.5 * u) : x - 0.5 * span;
}

/** Days for which a low of some age has turned with all its might, if it grows and fades. */
const turnedFor = (age: number, life: number): number =>
  risen(age, LIVES.grows) - risen(age - (life - LIVES.fades), LIVES.fades);

/** How strong it is at an age. */
export const strengthAt = (age: number, life: number): number =>
  smoothstep(0, LIVES.grows, age) * (1 - smoothstep(life - LIVES.fades, life, age));

/** Friction holds it back, so it winds ever more slowly. */
const wound = (angle: number): number => TURNS.wound * (1 - exp(-angle / TURNS.wound));

/**
 * The lows of a planet that are under way on a day, and those that have faded and still show in the air
 * that they have turned. As many of them live at any time as a planet with such a rotation has.
 */
export function lowsOn(
  key: readonly KeyPart[],
  parameters: PlanetParameters,
  winds: Winds,
  day: number,
): Low[] {
  const count = Math.round(4 + 9 * smoothstep(0.1, 1.6, spinOf(parameters)));
  const layers = layersOn(day);
  const lows: Low[] = [];
  for (let place = 0; place < count; place += 1) {
    const rhythm = new RandomStream(...key, 'lows', place);
    // Each place in the list has lows one after the other.
    const every = rhythm.between(LIVES.least, LIVES.most);
    const turn = day / every + rhythm.uniform();
    for (let number = Math.floor(turn - LAYER_DAYS / every); number <= turn; number += 1) {
      const age = (turn - number) * every;
      const luck = new RandomStream(...key, 'low', place, number);
      const north = place % 2 === 0 ? 1 : -1;
      const latitude = north * luck.between(0.3, 1.05);
      const radius = luck.between(0.17, 0.42);
      const speed = luck.between(TURNS.least, TURNS.most);
      // Lows go toward the pole while they live.
      const now = latitude + north * 0.02 * age;
      const angles = layers.map((layer) =>
        wound(speed * (turnedFor(age, every) - turnedFor(age - layer.age, every))),
      );
      lows.push({
        latitude: now,
        longitude: luck.between(0, TAU) + beltAt(winds, latitude) * age,
        radius: radius * (0.55 + 0.45 * smoothstep(0, 0.6 * every, age)),
        twists: [-north * angles[0]!, -north * angles[1]!],
        strength: strengthAt(age, every),
      });
    }
  }
  return lows;
}

/** What is known of a storm on a day. Nobody is told its end before that day has passed. */
export interface KnownStorm {
  /** Tells it from the other storms of the colony, and everything about it follows from that. */
  begins: number;
  /** Day on which half of its strength has come to the town. */
  comes: number;
  /** Day on which its last cloud leaves the town, and the one on which it ended, or null before that. */
  leaves: { ends: number; day: number } | null;
}

/** A low of a storm. It travels on the far side of the cloud that stands over the town. */
export interface StormLow {
  /** Way past the town, in reaches of the front. Below 0, it is still on its way. */
  ahead: number;
  twists: readonly [number, number];
  strength: number;
}

/** A storm on a day. Lengths are reaches of its front, and count from the town. */
export interface Course {
  front: Front;
  /** Direction toward which it travels, as an angle around y. */
  way: number;
  /** Where its cloud ends behind the town and ahead of it. The town lies between them while it stands. */
  behind: number;
  ahead: number;
  /** How much of it there is at all. It grows on its first day. */
  strength: number;
  lows: readonly StormLow[];
  /** Reaches in a day that its lows travel. */
  speed: number;
}

/** How far upwind lows are born and downwind they are gone, in reaches. */
const TRACK = { from: -2.5, to: 2.7 };
/** Where the first one is born, and how many reaches lie between one and the next. */
const FIRST = -1.1;
const APART = { least: 2, most: 2.7 };
/** Days in which the lows of a storm grow, and in which they turn the air by so much. */
const GROWS_DAYS = 1.2;
const STORM_TURNS = 1.35;
/** Reaches in a day by which the edges of the cloud move at least, where the wind is slower. */
const LEAST_EDGE = 0.6;

/** The storm of a day as weather that comes, stands, and leaves. Null where nothing is left of it. */
export function courseOn(
  key: readonly KeyPart[],
  parameters: PlanetParameters,
  facts: PlanetFacts,
  winds: Winds,
  storm: KnownStorm,
  day: number,
): Course | null {
  if (day < storm.begins) return null;
  const front = frontOf(parameters, facts);
  const { begins, comes, leaves } = storm;
  // On a slow planet, a storm of its size would need weeks. There, it grows and fades where it is.
  const speed = Math.max(Math.abs(winds.drift) / front.reach, 0.12);
  const ahead = Math.min((day - comes) * Math.max(speed, LEAST_EDGE), TRACK.to);
  let behind = TRACK.from;
  if (leaves && day > leaves.ends) {
    // Its cloud leaves with the wind, or dissolves from behind if it has less time than that.
    const days = Math.max(leaves.day - leaves.ends, 0.5);
    const pace = Math.max(speed, -TRACK.from / days);
    behind = Math.max(TRACK.from, (day - leaves.day) * pace);
  }
  const layers = layersOn(day);
  const lows: StormLow[] = [];
  const luck = new RandomStream(...key, 'storm', begins);
  // Days on which one low after the other passes the town.
  let passes = begins - FIRST / speed;
  for (let number = 0; ; number += 1) {
    const born = Math.max(begins, passes + TRACK.from / speed);
    if (born > day || (leaves && born > leaves.ends)) break;
    const at = (day - passes) * speed;
    const age = day - born;
    // What it has turned shows for as long as the air has not been renewed.
    if (at < TRACK.to + LAYER_DAYS * speed) {
      const gone = (TRACK.to - 1) / speed + passes;
      const turned = (from: number): number =>
        risen(from - born, GROWS_DAYS) - risen(from - gone, 1 / speed);
      const twist = (layer: Layer): number =>
        -front.turns *
        front.wound *
        wound(STORM_TURNS * (turned(day) - turned(Math.max(day - layer.age, born))));
      lows.push({
        ahead: at,
        twists: [twist(layers[0]), twist(layers[1])],
        strength:
          smoothstep(0, GROWS_DAYS, age) *
          (1 - smoothstep(TRACK.to - 1, TRACK.to, at)) *
          smoothstep(-0.9, 0.1, at - behind),
      });
    }
    passes += luck.between(APART.least, APART.most) / speed;
  }
  // Its cloud has gone before the air has been renewed that its last lows have turned.
  if (behind > TRACK.to + 0.6 && lows.length === 0) return null;
  return {
    front,
    way: wayOf(winds),
    behind,
    ahead,
    strength: smoothstep(0, Math.max(comes - begins, 0.3), day - begins),
    lows,
    speed,
  };
}

/**
 * The front around the low that a shower turns around, as the town sees it: that which was next to the
 * town when the first drop fell. The low travels, so its way and its reach change slowly while the
 * shower passes, and the part that is over the town stays what `showers.ts` says.
 */
export function bandFront(
  courses: readonly Pick<Course, 'lows' | 'speed'>[],
  front: Front,
  way: number,
  days: number,
): { front: Front; way: number } {
  // Where the nearest one was when the first drop fell, `days` ago.
  let from = Infinity;
  let speed = 0;
  for (const course of courses)
    for (const low of course.lows) {
      const then = low.ahead - course.speed * days;
      if (Math.abs(then) < Math.abs(from)) [from, speed] = [then, course.speed];
    }
  const ahead = Number.isFinite(from) ? clamp(from, -1.2, 1.2) + speed * days : 0;
  return {
    front: { ...front, reach: front.reach * Math.sqrt(1 + ahead * ahead) },
    way: way - front.turns * atan(ahead),
  };
}
