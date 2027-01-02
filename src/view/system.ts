/**
 * Where everything else in the system stands, seen from the settlement.
 *
 * Lengths are radii of the settled world, measured from its center, in the frame of the
 * settlement: x to the east, y up, z to the south. They are the real distances, so a drawing
 * multiplies them only with the radius that the world has in the picture.
 *
 * Orbits are circles in one plane, passed at an even pace.
 */

import { Vector3 } from 'three';
import { clamp } from '../core/math.ts';

export const TAU = Math.PI * 2;
const AU_KILOMETERS = 149_597_870.7;
const EARTH_RADIUS_KM = 6371;
const DAYS_PER_YEAR = 365.25;
/** A flight that has to turn by more than this beside half a circle has no orbit that works. */
const WORST_TURN = 0.7;
/** Shortest height, as an angle, at which orbits climb away from a star that never moves. */
const LOCKED_LEAN = 0.5;

/** What has to be known about a system. All of it follows from a planet and its facts. */
export interface SystemInputs {
  radiusKilometers: number;
  starMassSolar: number;
  /** Zero without a star. */
  starRadiusSolar: number;
  orbitAu: number;
  tiltDegrees: number;
  /** Zero when nobody comes. */
  homeOrbitAu: number;
  neighbors: readonly Neighbor[];
  giant: { distanceKilometers: number; radiusKilometers: number; turnDegrees: number } | null;
}

/** Another planet of the same star. `phase` is how far it is ahead on day 0, in turns. */
export interface Neighbor {
  name: string;
  radiusEarth: number;
  orbitAu: number;
  phase: number;
}

/** A planet that circles the same star. Angles are in radians. */
export interface Circling {
  readonly name: string;
  /** Radii of the settled world, as all lengths here. */
  readonly radius: number;
  readonly orbit: number;
  /** How far it is ahead of the settled world on day 0, and how fast that grows. */
  readonly ahead: number;
  readonly aheadPerDay: number;
}

export interface Home extends Circling {
  /** Days between two windows, and days that a ship needs. */
  readonly windowDays: number;
  readonly flightDays: number;
}

export interface System {
  readonly star: { readonly distance: number; readonly radius: number } | null;
  /** Radians that the settled world moves around the star in a day. */
  readonly perDay: number;
  readonly home: Home | null;
  readonly neighbors: readonly Circling[];
  readonly giant: {
    readonly distance: number;
    readonly radius: number;
    /** Direction from the settlement. It never changes. */
    readonly direction: Vector3;
  } | null;
  /** Radius of the settled world in kilometers, to tell real distances. */
  readonly radiusKilometers: number;
  readonly tilt: number;
  /** Pole of the sky: everything there turns around it. */
  readonly pole: Vector3;
}

/** Years for one way around a star, from Kepler's third law. */
function yearsAround(orbitAu: number, starMassSolar: number): number {
  return Math.sqrt((orbitAu * orbitAu * orbitAu) / starMassSolar);
}

/** `latitude` is an angle in radians. On a world that never turns, the star stands at its pole. */
export function createSystem(inputs: SystemInputs, latitude: number): System {
  const { starMassSolar, orbitAu, homeOrbitAu, radiusKilometers } = inputs;
  const lit = inputs.starRadiusSolar > 0;
  const radii = (kilometers: number): number => kilometers / radiusKilometers;
  const own = lit ? yearsAround(orbitAu, starMassSolar) * DAYS_PER_YEAR : 0;
  const circling = (
    { name, radiusEarth, orbitAu: orbit }: Omit<Neighbor, 'phase'>,
    ahead: number,
  ): Circling => ({
    name,
    radius: radii(radiusEarth * EARTH_RADIUS_KM),
    orbit: radii(orbit * AU_KILOMETERS),
    ahead,
    aheadPerDay: TAU / (yearsAround(orbit, starMassSolar) * DAYS_PER_YEAR) - TAU / own,
  });
  // Home can be one of the neighbors that a planet lists. It is there only once.
  const isHome = ({ orbitAu: orbit }: Neighbor): boolean =>
    homeOrbitAu > 0 && Math.abs(orbit / homeOrbitAu - 1) < 0.02;
  let home: Home | null = null;
  if (lit && homeOrbitAu > 0 && homeOrbitAu !== orbitAu) {
    const known = inputs.neighbors.find(isHome);
    const flight = yearsAround((orbitAu + homeOrbitAu) / 2, starMassSolar) / 2;
    const year = yearsAround(homeOrbitAu, starMassSolar);
    // A ship that lands on day 0 left home half a turn behind the place where it lands.
    const at = circling(
      { name: known?.name ?? 'Home', radiusEarth: known?.radiusEarth ?? 1, orbitAu: homeOrbitAu },
      -Math.PI + (TAU * flight) / year,
    );
    home = {
      ...at,
      windowDays: TAU / Math.abs(at.aheadPerDay),
      flightDays: flight * DAYS_PER_YEAR,
    };
  }
  const { giant } = inputs;
  const turn = ((giant?.turnDegrees ?? 0) * Math.PI) / 180;
  return {
    star: lit
      ? {
          distance: radii(orbitAu * AU_KILOMETERS),
          radius: radii(inputs.starRadiusSolar * 695_700),
        }
      : null,
    perDay: lit ? TAU / own : 0,
    home,
    neighbors: lit
      ? inputs.neighbors.filter((one) => !isHome(one)).map((one) => circling(one, one.phase * TAU))
      : [],
    giant: giant && {
      distance: radii(giant.distanceKilometers),
      radius: radii(giant.radiusKilometers),
      direction: new Vector3(
        -Math.sin(turn),
        Math.cos(latitude) * Math.cos(turn),
        Math.sin(latitude) * Math.cos(turn),
      ),
    },
    radiusKilometers,
    tilt: (inputs.tiltDegrees * Math.PI) / 180,
    pole: new Vector3(0, Math.sin(latitude), -Math.cos(latitude)),
  };
}

/** Where all planets stand on their ways: angles that can be moved between two days. */
export interface Angles {
  /** How far the settled world has come around its star. */
  readonly own: number;
  /** How far home and the neighbors are ahead of it. */
  readonly home: number;
  readonly neighbors: readonly number[];
}

export function anglesOn(system: System, day: number): Angles {
  const ahead = (one: Circling | null): number => (one ? one.ahead + one.aheadPerDay * day : 0);
  return {
    own: system.perDay * day,
    home: ahead(system.home),
    neighbors: system.neighbors.map(ahead),
  };
}

/** The shortest way from one angle to another. */
export function shortWay(from: number, to: number): number {
  const turn = (to - from) % TAU;
  return turn > Math.PI ? turn - TAU : turn < -Math.PI ? turn + TAU : turn;
}

/** Moves every planet a share of the shortest way to its place on another day. */
export function glide(from: Angles, to: Angles, share: number): Angles {
  const move = (a: number, b: number): number => (share >= 1 ? b : a + shortWay(a, b) * share);
  return {
    own: move(from.own, to.own),
    home: move(from.home, to.home),
    neighbors: to.neighbors.map((b, i) => move(from.neighbors[i] ?? b, b)),
  };
}

/**
 * The plane in which the planets circle, as the direction that it faces.
 *
 * It is square to the direction of the star. The tilt of the axis fixes the rest. Where a world
 * keeps one face to its star, the orbit stands at 60 degrees to the horizon, so that neighbors
 * climb away from the star.
 */
export function planeOf(system: System, toStar: Vector3, locked: boolean): Vector3 {
  if (locked) {
    const level = Math.hypot(toStar.x, toStar.z);
    const lean = clamp(LOCKED_LEAN / Math.max(level, 1e-6), 0, 1);
    const east = new Vector3(-toStar.z, 0, toStar.x).divideScalar(Math.max(level, 1e-6));
    const climbing = east.clone().cross(toStar);
    return climbing
      .multiplyScalar(lean)
      .addScaledVector(east, -Math.sqrt(1 - lean * lean))
      .normalize();
  }
  const { pole, tilt } = system;
  const across = toStar.clone().cross(pole);
  const plane = pole.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(across, Math.sin(tilt));
  return plane.addScaledVector(toStar, -plane.dot(toStar)).normalize();
}

/** The directions that places in the system are built from, at one hour of the day. */
export interface Bearings {
  readonly toStar: Vector3;
  /** The plane of the orbits. Planets circle around it counterclockwise. */
  readonly plane: Vector3;
}

/** A place on a circle around the star, `ahead` of the settled world. */
export function onOrbit(
  system: System,
  { toStar, plane }: Bearings,
  orbit: number,
  ahead: number,
): Vector3 {
  const outward = toStar.clone().negate();
  return toStar
    .clone()
    .multiplyScalar(system.star?.distance ?? 0)
    .addScaledVector(outward, orbit * Math.cos(ahead))
    .addScaledVector(plane.clone().cross(outward), orbit * Math.sin(ahead));
}

/** A ship on its way, at a share of its flight: how far it is from the star, and how far around. */
interface ShipPlace {
  distance: number;
  /** Angle that it has come since it left, as a share of the whole way. */
  swept: number;
}

function onFlight(home: number, own: number, share: number): ShipPlace {
  const outbound = home < own;
  const eccentricity = Math.abs(own - home) / (own + home);
  // Going out, the ship starts at the point of its ellipse next to the star; going in, at the other.
  const mean = Math.PI * clamp(share, 0, 1) + (outbound ? 0 : Math.PI);
  // Newton's method solves Kepler's equation well within five steps for these flat ellipses.
  let anomaly = mean + eccentricity * Math.sin(mean);
  for (let i = 0; i < 8; i += 1)
    anomaly -=
      (anomaly - eccentricity * Math.sin(anomaly) - mean) / (1 - eccentricity * Math.cos(anomaly));
  const half = Math.atan2(
    Math.sqrt(1 + eccentricity) * Math.sin(anomaly / 2),
    Math.sqrt(1 - eccentricity) * Math.cos(anomaly / 2),
  );
  const angle = (half * 2 + TAU) % TAU;
  return {
    distance: ((own + home) / 2) * (1 - eccentricity * Math.cos(anomaly)),
    swept: share >= 1 ? 1 : (outbound ? angle : angle - Math.PI) / Math.PI,
  };
}

/** The way that a ship has flown until a day, from home on. Empty if no ship flies then. */
export function flownBy(
  system: System,
  bearings: Bearings,
  landing: number,
  day: number,
  points = 48,
): Vector3[] {
  const { home, star } = system;
  if (!home || !star) return [];
  const share = 1 - (landing - day) / home.flightDays;
  if (share < 0 || share > 1) return [];
  const now = anglesOn(system, day).own;
  const left = anglesOn(system, landing - home.flightDays);
  const start = left.own + left.home - now;
  const end = anglesOn(system, landing).own - now;
  // Half a turn, and a little more or less when the ship is late for its window.
  const late = shortWay(start + Math.PI, end);
  if (Math.abs(late) > WORST_TURN) return [];
  const count = Math.max(2, Math.ceil(points * share) + 1);
  return Array.from({ length: count }, (_, i) => {
    const { distance, swept } = onFlight(home.orbit, star.distance, (share * i) / (count - 1));
    return onOrbit(system, bearings, distance, start + swept * (Math.PI + late));
  });
}

/** Share of a star that stays in sight beside something in front of it. Angles are in radians. */
export function visibleShare(apart: number, star: number, cover: number): number {
  if (apart >= star + cover) return 1;
  if (apart <= Math.abs(cover - star))
    return cover >= star ? 0 : 1 - (cover * cover) / (star * star);
  const [a, b] = [star * star, cover * cover];
  const x = (apart * apart + a - b) / (2 * apart);
  const y = Math.sqrt(Math.max(0, a - x * x));
  const shared =
    a * Math.acos(clamp(x / star, -1, 1)) +
    b * Math.acos(clamp((apart - x) / cover, -1, 1)) -
    apart * y;
  return clamp(1 - shared / (Math.PI * a), 0, 1);
}

/** Light that a lit ball sends back, relative to the full one. `lit` is the angle star, ball, eye. */
export function phaseLight(lit: number): number {
  return Math.max(0, (Math.sin(lit) + (Math.PI - lit) * Math.cos(lit)) / Math.PI);
}

/**
 * The system as the eye sees it from outside: drawn together, or it would be a few points in the dark.
 *
 * Nobody can see a star, a planet, and the way between them at their true sizes in one picture. So
 * what is far comes nearer, and what is small grows, by rules that hold for every system: farther
 * stays farther, larger stays larger, and every direction stays true. A planet that is close to its
 * star has a large star in this picture as well. Lengths are radii of the settled world.
 */
export interface Closer {
  /** 0 where everything stands at its true distance, 1 where all of it is drawn together. */
  readonly share: number;
  readonly star: { readonly distance: number; readonly radius: number } | null;
  readonly giant: { readonly distance: number; readonly radius: number } | null;
}

/** Shortest distance to a star in the picture, and how it grows as the star looks smaller from there. */
const STAR_NEAR = { least: 8, more: 0.93, power: 0.4 };
/** How large the star then looks, against the root of its true width in the sky. */
const STAR_LOOKS = 1.3;
/** Distance between a moon and its giant in the picture, and the width of the giant from there. */
const GIANT_NEAR = { distance: 8, looks: 1.05, least: 0.16, most: 0.4 };
/** Distances from the star keep their order and lose some of their difference, as this power. */
const ORBITS_NEAR = 0.6;
/** Other planets there, against the settled one. */
const NEIGHBOR_LOOKS = { radius: 0.3, power: 0.4, least: 0.16, most: 0.85 };

const between = (far: number, near: number, share: number): number =>
  Math.pow(far, 1 - share) * Math.pow(near, share);

export function drawnTogether(system: System, share: number): Closer {
  const { star, giant } = system;
  const nearStar = (): { distance: number; radius: number } => {
    const wide = star!.radius / star!.distance;
    const distance = STAR_NEAR.least + STAR_NEAR.more * Math.pow(wide, -STAR_NEAR.power);
    return { distance, radius: distance * clamp(STAR_LOOKS * Math.sqrt(wide), 0.02, 0.22) };
  };
  const near = star && nearStar();
  const looks =
    giant &&
    clamp(
      GIANT_NEAR.looks * Math.sqrt(giant.radius / giant.distance),
      GIANT_NEAR.least,
      GIANT_NEAR.most,
    );
  return {
    share,
    star: star && {
      distance: between(star.distance, near!.distance, share),
      radius: between(star.radius, near!.radius, share),
    },
    giant: giant && {
      distance: between(giant.distance, GIANT_NEAR.distance, share),
      radius: between(giant.radius, GIANT_NEAR.distance * looks!, share),
    },
  };
}

/** Radius of another planet in such a picture. */
export function nearRadius(radius: number, share: number): number {
  const { radius: usual, power, least, most } = NEIGHBOR_LOOKS;
  return between(radius, clamp(usual * Math.pow(radius, power), least, most), share);
}

/** Radius of an orbit in such a picture, where the orbit of the settled world keeps its star's distance. */
export function nearOrbit(system: System, closer: Closer, orbit: number): number {
  const own = system.star?.distance ?? 1;
  return (closer.star?.distance ?? 0) * Math.pow(orbit / own, 1 - (1 - ORBITS_NEAR) * closer.share);
}

/** What the orbits turn around. A moon lets its giant circle the star, and stays beside it. */
export function starPlace(system: System, closer: Closer, toStar: Vector3): Vector3 {
  const place = toStar.clone().multiplyScalar(closer.star?.distance ?? 0);
  if (system.giant && closer.giant)
    place.addScaledVector(system.giant.direction, closer.giant.distance * closer.share);
  return place;
}

/** Where something that circles the star or flies there is drawn. `at` is its true place. */
export function nearPlace(
  system: System,
  closer: Closer,
  toStar: Vector3,
  at: Vector3,
): Vector3 {
  const fromStar = at.clone().addScaledVector(toStar, -(system.star?.distance ?? 0));
  const orbit = fromStar.length();
  return starPlace(system, closer, toStar).addScaledVector(
    fromStar,
    nearOrbit(system, closer, orbit) / Math.max(orbit, 1e-9),
  );
}
