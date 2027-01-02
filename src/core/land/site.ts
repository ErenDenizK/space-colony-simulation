/**
 * Where the settlement stands, and which way it looks.
 *
 * The latitude comes from the planet's parameters. The simulation leaves the
 * longitude open, so the picture chooses it: a place where the strongest
 * feature of the planet, a coast or a wall of rock, can be seen from the town.
 * The town, the way homes face, and the approach of the eye all follow from it.
 */

import {
  directionFromSite,
  frameAt,
  type SiteFrame,
  type Terrain,
  type Vector,
} from './terrain.ts';
import { PI, asin, atan2, cos, sin, smoothstep } from '../math.ts';
import type { PlanetParameters } from '../planet/parameters.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import { safeHeight } from './shape.ts';

export interface Site {
  up: Vector;
  /** Direction that the settlement looks toward, as an angle around y. */
  front: number;
  /** What the settlement lies against. */
  against: 'shore' | 'wall' | 'nothing';
}

/** Radii, in meters, at which the water's edge is looked for, and at which walls are measured. */
const NEAR = [80, 130, 180, 240, 310, 400, 620, 950];
const FAR = [520, 800, 1200, 1750, 2500, 3300];

interface Around {
  /** Distance to the water in each direction, or infinity. */
  shore: number[];
  /** How far the water goes on beyond its edge, from 0 to 1. */
  open: number[];
  /** Highest rise of the land in each direction, as a slope seen from the settlement. */
  rise: number[];
  /** The same with the rims of craters, which `rise` leaves out. */
  rims: number[];
  rough: number;
  /** Share of the ground for homes that the sea could reach, from 0 to 1. */
  low: number;
}

function lookAround(
  terrain: Terrain,
  up: Vector,
  parts: number,
  height: number,
  safe: number,
): Around {
  const frame = frameAt(up, terrain.look.radius);
  const around: Around = { shore: [], open: [], rise: [], rims: [], rough: 0, low: 0 };
  const holes = terrain.craters.share > 0;
  const own = holes ? terrain.craters.heightAt(up, 120) : 0;
  const wet = terrain.look.sea.kind !== 'none';
  for (let i = 0; i < parts; i += 1) {
    const angle = (i / parts) * PI * 2;
    const toward = (r: number): Vector =>
      directionFromSite(frame, sin(angle) * r, 0, cos(angle) * r);
    const at = (r: number, spacing: number) =>
      // The rough shape widens the walls, and by the sea it would show land where there is water.
      terrain.sample(toward(r), spacing, !wet || r > 400);
    let shore = Infinity;
    let open = 0;
    let beyond = 0;
    for (const r of NEAR) {
      if (!wet && r > 400) break;
      const s = at(r, 40);
      // Craters lie on top of whatever `sample` knows.
      const aboveSea = wet ? s.aboveSea + terrain.craters.heightAt(toward(r), 40) : Infinity;
      if (aboveSea < 0) {
        if (r < shore) shore = r;
        open += 1;
      }
      // The beach itself may be low. Where the first homes stand, the ground should not be.
      if (r <= 130 && aboveSea < 0.6 * safe) around.low += 1 / (2 * parts);
      if (shore < Infinity) beyond += 1;
      else if (r <= 400) around.rough += (Math.abs(s.height - height) + s.rock * 30) / parts;
    }
    around.shore.push(shore);
    around.open.push(beyond > 0 ? open / beyond : 0);
    let highest = 0;
    let rim = 0;
    for (const r of FAR) {
      // The planet curves away, so distant walls have to be taller.
      const seen = (at(r, 120).height - height - (r * r) / (2 * terrain.look.radius)) / r;
      highest = Math.max(highest, seen);
      if (holes) {
        const added = terrain.craters.heightAt(nearby(terrain, up, angle, r), 120) - own;
        rim = Math.max(rim, seen + added / r);
      }
    }
    around.rise.push(highest);
    around.rims.push(rim);
  }
  return around;
}

/**
 * How far the ground falls from one side of a town to the other because of craters, in meters.
 * People level bumps and fill small holes, but nobody builds on the wall of a large crater.
 */
export function craterFall(terrain: Terrain, up: Vector): number {
  const heights = [[0, 0], ...ring(8, 170)].map(([angle, r]) =>
    terrain.craters.heightAt(nearby(terrain, up, angle!, r!), 30),
  );
  return Math.max(...heights) - Math.min(...heights);
}
/** What a town puts up with, in meters. */
const LEVEL_ENOUGH = 14;

/** Walls frame a view best when they stay low enough to leave room for the sky. */
function framing(rise: number): number {
  return rise < 0.17 ? rise / 0.17 : Math.max(0, 1 - (rise - 0.17) * 9);
}

/** Smallest turn from one direction to another, in radians. */
function turnBetween(from: number, to: number): number {
  return atan2(sin(to - from), cos(to - from));
}

interface Rated {
  score: number;
  front: number;
  against: Site['against'];
}

/**
 * `fixedStar` is the height of a star that never moves, in radians. `giant` is the direction in
 * which a giant stands over the horizon, as an angle around y.
 */
function rate(
  terrain: Terrain,
  up: Vector,
  parts: number,
  fixedStar: number | null,
  giant: number | null,
): Rated {
  const center = terrain.sample(up, 60);
  const above = center.aboveSea + terrain.craters.heightAt(up, 60);
  if (above < 3) return { score: -Infinity, front: 0, against: 'nothing' };
  // Whoever knows the storms of a sea builds above their reach.
  const safe = safeHeight(terrain.look, up[1]);
  const { shore, open, rise, rims, rough, low } = lookAround(
    terrain,
    up,
    parts,
    center.height,
    safe,
  );
  let best: Rated = { score: -Infinity, front: 0, against: 'nothing' };
  const wide = Math.round(parts / 8);
  for (let i = 0; i < parts; i += 1) {
    const angle = (i / parts) * PI * 2;
    let water = 0;
    let behind = 0;
    let ahead = 0;
    let near = 0;
    let circled = 0;
    for (let k = -wide; k <= wide; k += 1) {
      const front = (i + k + parts) % parts;
      const back = (front + Math.round(parts / 2)) % parts;
      const far = shore[front]!;
      water += (far >= 130 && far <= 240 ? 1 : far >= 80 && far <= 310 ? 0.45 : 0) * open[front]!;
      if (shore[back]! < 420) near += 1;
      behind += framing(rise[back]!);
      // Where there is no air, craters are the strongest feature. On the slope up to a large rim,
      // the others lie open to the eye. On a level plain they would be thin lines.
      circled += framing(rims[back]!) * terrain.craters.share;
      ahead += rise[front]!;
    }
    const count = 2 * wide + 1;
    water /= count;
    behind /= count;
    let score =
      34 * water +
      (45 * circled) / count +
      24 * behind -
      (70 * ahead) / count -
      (30 * near) / count;
    // Whoever looks at the town from in front sees a giant above its roofs.
    if (giant !== null) score += 14 * cos(turnBetween(angle + PI, giant));
    // Without one, there is the star. If it never moves, it stands in the north. Homes turn their
    // windows to the shade, and the star's glow stays in the picture, to one side.
    else if (fixedStar !== null) score += 9 * cos(angle - 0.6);
    // Elsewhere it sets in the west. Its glow then stands behind the town, a little to one side,
    // and the windows are in front of it.
    else score += 9 * cos(Math.abs(turnBetween(angle, PI / 2)) - 0.7);
    if (score > best.score)
      best = {
        score,
        front: angle,
        against: water > 0.5 ? 'shore' : behind > 0.35 ? 'wall' : 'nothing',
      };
  }
  if (fixedStar !== null) {
    // Land in front of a star that never moves would leave the settlement in the dark for good.
    const north = Math.round(parts / 2);
    const high = Math.max(...[-1, 0, 1].map((k) => rise[north + k]!));
    best.score -= 260 * Math.max(0, high - sin(fixedStar) * 0.6);
  }
  best.score -= 1.5 * Math.max(0, craterFall(terrain, up) - LEVEL_ENOUGH);
  best.score -= 16 * low + Math.min(1.6 * Math.max(0, safe - above), 12);
  best.score -= rough * 0.42 + center.rock * 40 + Math.max(0, above - 45) * 0.1;
  return best;
}

function nearby(terrain: Terrain, up: Vector, angle: number, r: number): Vector {
  const frame: SiteFrame = frameAt(up, terrain.look.radius);
  return directionFromSite(frame, sin(angle) * r, 0, cos(angle) * r);
}

/** Radii, in degrees around the planet, and directions in which the map of a coast is read. */
const MAP_RINGS = [3.5, 7, 11, 15.5, 20.5];
const MAP_TURNS = 20;
/** Weight of that map against everything that a settler sees on the ground. */
const MAP_WEIGHT = 26;

/**
 * How much shape a coast has on the map, from 0 to 1. People who choose from orbit look for bays,
 * capes, and islands: land and water in balance, with a long line between them. There are harbors on
 * such a coast, shelter from the waves, and land to live on.
 */
export function coastShape(terrain: Terrain, up: Vector): number {
  const { radius, sea } = terrain.look;
  if (sea.kind === 'none') return 0;
  const frame = frameAt(up, radius);
  const rings = MAP_RINGS.map((degrees) => {
    const r = (sin((degrees * PI) / 180) / cos((degrees * PI) / 180)) * radius;
    return Array.from({ length: MAP_TURNS }, (_, i) => {
      const angle = (i / MAP_TURNS) * PI * 2;
      const d = directionFromSite(frame, sin(angle) * r, 0, cos(angle) * r);
      return terrain.sample(d, radius * 0.03).aboveSea > 0;
    });
  });
  let land = 0;
  let all = 0;
  let edges = 0;
  rings.forEach((ring, k) =>
    ring.forEach((dry, i) => {
      const wide = MAP_RINGS[k]!;
      all += wide;
      if (dry) land += wide;
      if (dry !== ring[(i + 1) % MAP_TURNS]) edges += 1;
      if (k > 0 && dry !== rings[k - 1]![i]) edges += 1;
    }),
  );
  const share = land / all;
  const length = edges / (MAP_TURNS * (2 * MAP_RINGS.length - 1));
  return 4 * share * (1 - share) * smoothstep(0.06, 0.26, length);
}

/** From how many places a shore is looked for, how far, in meters, and in how many directions. */
const WALK = { from: 140, step: 260, steps: 12, turns: 8 };
/** Distance from the water at which a town looks out over it, in meters. */
const OUTLOOK = 175;

/** Walks from a place toward the water, or out of it, and stops where a town would stand. */
function shoresNear(terrain: Terrain, up: Vector): Vector[] {
  const found: Vector[] = [];
  const isDry = (d: Vector): boolean => terrain.sample(d, 40).aboveSea > 0;
  const dry = isDry(up);
  for (let i = 0; i < WALK.turns; i += 1) {
    const angle = ((i + 0.5) / WALK.turns) * PI * 2;
    let near = 0;
    let far = 0;
    for (let k = 1; k <= WALK.steps && far === 0; k += 1) {
      if (isDry(nearby(terrain, up, angle, k * WALK.step)) !== dry) far = k * WALK.step;
      else near = k * WALK.step;
    }
    if (far === 0) continue;
    while (far - near > 20) {
      const middle = (near + far) / 2;
      if (isDry(nearby(terrain, up, angle, middle)) === dry) near = middle;
      else far = middle;
    }
    found.push(nearby(terrain, up, angle, near + (dry ? -OUTLOOK : OUTLOOK)));
  }
  return found;
}

/** Places all over a planet of islands that are looked at, and of those the nearest that are rated. */
const ISLES = { looked: 4000, rated: 60 };

/** Looks at places all around the planet, and then more closely around the best ones. */
export function chooseSite(
  terrain: Terrain,
  angleDegrees: number,
  tidallyLocked: boolean,
  giant: number | null = null,
): Site {
  const latitude = ((tidallyLocked ? 90 - angleDegrees : angleDegrees) * PI) / 180;
  /** Height of a star that never moves, in radians. */
  const fixedStar = tidallyLocked ? latitude : null;
  const at = (longitude: number, lat: number): Vector => [
    cos(lat) * cos(longitude),
    sin(lat),
    cos(lat) * sin(longitude),
  ];
  // Whoever floats has no ground to choose. `afloat.ts` turns such a town.
  if (terrain.look.cloudWorld || terrain.look.landless)
    return { up: at(0, latitude - 0.05), front: 0.6, against: 'nothing' };
  const seen: { up: Vector; rated: Rated; map: number }[] = [];
  const look = (up: Vector, map: number): void => {
    const rated = rate(terrain, up, 12, fixedStar, giant);
    rated.score += map;
    seen.push({ up, rated, map });
  };
  for (let i = 0; i < 280; i += 1) {
    const longitude = (i * 2.399963229728653) % (PI * 2);
    const up = at(longitude, latitude + (((i % 7) - 3) / 3) * 0.05);
    look(up, MAP_WEIGHT * coastShape(terrain, up));
  }
  // Where the sea leaves no land at that latitude, people land on the nearest that there is. Anywhere
  // else, their town would stand on the sea floor.
  const isLand = (up: Vector): boolean => terrain.sample(up, 60).aboveSea > 1;
  if (terrain.look.sea.kind !== 'none' && !seen.some(({ up }) => isLand(up))) {
    const isles = Array.from({ length: ISLES.looked }, (_, i) =>
      at((i * 2.399963229728653) % (PI * 2), asin(1 - (2 * (i + 0.5)) / ISLES.looked)),
    )
      .filter(isLand)
      .map((up) => ({ up, far: Math.abs(asin(up[1]) - latitude) }))
      .sort((a, b) => a.far - b.far)
      .slice(0, ISLES.rated);
    if (isles.length > 0) seen.length = 0;
    for (const { up } of isles) look(up, MAP_WEIGHT * coastShape(terrain, up));
  }
  // Few places lie beside the water by chance. Where the map is best, somebody walks to the shore.
  const promising = seen
    .filter(({ map }) => map > 0)
    .sort((a, b) => b.map - a.map)
    .slice(0, WALK.from);
  for (const { up, map } of promising)
    for (const shore of shoresNear(terrain, up))
      if (Math.abs(asin(shore[1]) - latitude) < 0.06) look(shore, map);
  seen.sort((a, b) => b.rated.score - a.rated.score);
  let best: Site & { score: number } = {
    up: seen[0]!.up,
    front: 0,
    against: 'nothing',
    score: -Infinity,
  };
  for (const { up, map } of seen.slice(0, 7))
    for (const [angle, r] of [[0, 0], ...ring(8, 130), ...ring(8, 270)] as const) {
      const place = nearby(terrain, up, angle, r);
      const rated = rate(terrain, place, 24, fixedStar, giant);
      rated.score += map;
      if (rated.score > best.score) best = { up: place, ...rated };
    }
  return { up: best.up, front: best.front, against: best.against };
}

function ring(count: number, r: number): [number, number][] {
  return Array.from({ length: count }, (_, i) => [((i + 0.5) / count) * PI * 2, r]);
}

/** Direction in which a giant stands over the horizon, as an angle around y. Null if none does. */
export function giantBearing(parameters: PlanetParameters, facts: PlanetFacts): number | null {
  // Lower than this, hills hide most of it.
  if (!facts.giant || facts.giant.heightDegrees < 4) return null;
  const latitude = (parameters.siteAngleDegrees * PI) / 180;
  const turn = (parameters.siteTurnDegrees * PI) / 180;
  return atan2(-sin(turn), sin(latitude) * cos(turn));
}

/** How a town would lie at a place that somebody else has chosen. */
export function siteAt(
  terrain: Terrain,
  up: Vector,
  { siteAngleDegrees, tidallyLocked }: PlanetParameters,
  giant: number | null,
): Site {
  const star = tidallyLocked ? ((90 - siteAngleDegrees) * PI) / 180 : null;
  const { front, against } = rate(terrain, up, 24, star, giant);
  return { up, front, against };
}
