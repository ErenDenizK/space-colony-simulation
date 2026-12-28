/**
 * Where a ship may come down on one planet, and the land around each place.
 *
 * All places lie on the latitude that the planet's parameters name, so the star, the seasons, and
 * the air are the same for all of them. What differs is the ground alone. Each one is found by a
 * rule about the land, and by nothing that is known of the lives there.
 */

import { asin, cos, PI, sin } from '../math.ts';
import type { Planet } from '../planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../planet/physics.ts';
import { surveyLand, type Land } from './around.ts';
import { landShape, type LandShape } from './shape.ts';
import { chooseSite, giantBearing, siteAt, type Site } from './site.ts';
import { directionFromSite, frameAt, Terrain, type Vector } from './terrain.ts';

/**
 * `view` is the place with the best view, where every town has stood so far. `low` lies by the
 * water, or in a hollow where there is none. `wall` lies at the foot of the steepest rise. `high`
 * lies on open ground above the land around it.
 */
export type Landing = 'view' | 'low' | 'wall' | 'high';
export const LANDINGS: readonly Landing[] = ['view', 'low', 'wall', 'high'];

interface Spot {
  up: Vector;
  /** How far the ground nearby is from level, as a slope. */
  uneven: number;
  /** Share of the ground within 170 m on which a house can stand. */
  room: number;
  /** Steepest rise within 260 m. */
  rise: number;
  /** Meters above the land around. */
  above: number;
  aboveSea: number;
  /** Meters to the water, or infinity. */
  shore: number;
}

/** From one place that is looked at to the next. */
const GOLDEN = 2.399963229728653;
const LOOKS = 420;
/** More of them within about 3 km of the best view. */
const NEARBY = 180;
/** The best places of a kind that are looked at more closely, how far around, and in what steps. */
const CLOSER = { places: 6, steps: 3, meters: 70 };

function spotAt(terrain: Terrain<LandShape>, up: Vector): Spot {
  const frame = frameAt(up, terrain.look.radius);
  const holes = terrain.craters.share > 0;
  const ask = (turn: number, meters: number): { height: number; aboveSea: number } => {
    const angle = turn * 2 * PI;
    const d = directionFromSite(frame, sin(angle) * meters, 0, cos(angle) * meters);
    const { height, aboveSea } = terrain.sample(d, 20);
    const hole = holes && aboveSea > 0 ? terrain.craters.heightAt(d, 20) : 0;
    return { height: height + hole, aboveSea: aboveSea + hole };
  };
  const here = ask(0, 0);
  const spot: Spot = {
    up,
    uneven: 0,
    room: 0,
    rise: 0,
    above: 0,
    aboveSea: here.aboveSea,
    shore: Infinity,
  };
  for (const [meters, count] of [
    [50, 6],
    [110, 8],
    [170, 10],
    [260, 10],
    [420, 8],
    [800, 8],
  ] as const)
    for (let i = 0; i < count; i += 1) {
      const there = ask((i + 0.5) / count, meters);
      const slope = (there.height - here.height) / meters;
      if (meters === 50) spot.uneven = Math.max(spot.uneven, Math.abs(slope));
      if (meters <= 170 && Math.abs(slope) < 0.18 && there.aboveSea > 0.5) spot.room += 1 / 24;
      if (meters <= 260) spot.rise = Math.max(spot.rise, slope);
      if (meters >= 420) spot.above += (here.height - there.height) / 16;
      if (there.aboveSea < 0 && meters < spot.shore) spot.shore = meters;
    }
  return spot;
}

/** Whether a ship and the first houses find room at all. */
const isFit = ({ uneven, room, aboveSea }: Spot): boolean =>
  uneven < 0.14 && room > 0.5 && aboveSea > 1;

const RULES: Record<Exclude<Landing, 'view'>, (spot: Spot, wet: boolean) => number> = {
  low: ({ aboveSea, shore, above, uneven }, wet) =>
    wet ? (shore > 260 ? -1000 : 0) - aboveSea - 40 * uneven : -above - 60 * uneven,
  wall: ({ rise, uneven }) => Math.min(rise, 1.2) - uneven,
  high: ({ above, rise, uneven }) => above - 80 * Math.max(rise, 0) - 60 * uneven,
};

function searchFor(
  terrain: Terrain<LandShape>,
  spots: readonly Spot[],
  latitude: number,
  rule: (spot: Spot, wet: boolean) => number,
): Vector {
  const wet = terrain.look.sea.kind !== 'none';
  const rated = (spot: Spot): number => rule(spot, wet) - (isFit(spot) ? 0 : 1e4);
  const best = [...spots].sort((a, b) => rated(b) - rated(a)).slice(0, CLOSER.places);
  let winner = best[0]!;
  for (const { up } of best) {
    const frame = frameAt(up, terrain.look.radius);
    for (let i = -CLOSER.steps; i <= CLOSER.steps; i += 1)
      for (let k = -CLOSER.steps; k <= CLOSER.steps; k += 1) {
        const near = directionFromSite(frame, i * CLOSER.meters, 0, k * CLOSER.meters);
        if (Math.abs(asin(near[1]) - latitude) > 0.07) continue;
        const spot = spotAt(terrain, near);
        if (rated(spot) > rated(winner)) winner = spot;
      }
  }
  return winner.up;
}

/** Every place of a planet, found once for each. Null where there is no ground. */
class Ground {
  private readonly planet: Planet;
  private readonly facts: PlanetFacts;
  private readonly terrain: Terrain<LandShape>;
  private spots: Spot[] | null = null;
  private readonly lands = new Map<Landing, Land>();

  constructor(planet: Planet, facts: PlanetFacts) {
    this.planet = planet;
    this.facts = facts;
    this.terrain = new Terrain(landShape(planet, facts));
  }

  private place(landing: Landing): Site {
    const { terrain, facts } = this;
    const { parameters } = this.planet;
    const giant = giantBearing(parameters, facts);
    const { siteAngleDegrees, tidallyLocked } = parameters;
    if (landing === 'view') return chooseSite(terrain, siteAngleDegrees, tidallyLocked, giant);
    const latitude = ((tidallyLocked ? 90 - siteAngleDegrees : siteAngleDegrees) * PI) / 180;
    this.spots ??= this.lookAround(latitude);
    const up = searchFor(terrain, this.spots, latitude, RULES[landing]);
    return siteAt(terrain, up, parameters, giant);
  }

  /** Places all around the planet, and more of them around the best view, where there is dry land. */
  private lookAround(latitude: number): Spot[] {
    const { terrain } = this;
    const { up } = this.land('view').site;
    const frame = frameAt(up, terrain.look.radius);
    return Array.from({ length: LOOKS + NEARBY }, (_, i) => {
      if (i >= LOOKS) {
        const meters = 220 * Math.sqrt(i - LOOKS);
        return spotAt(
          terrain,
          directionFromSite(frame, sin(i * GOLDEN) * meters, 0, cos(i * GOLDEN) * meters),
        );
      }
      const longitude = (i * GOLDEN) % (2 * PI);
      const lat = latitude + (((i % 7) - 3) / 3) * 0.05;
      return spotAt(terrain, [cos(lat) * cos(longitude), sin(lat), cos(lat) * sin(longitude)]);
    });
  }

  land(landing: Landing): Land {
    let land = this.lands.get(landing);
    if (!land) {
      land = surveyLand(this.terrain, this.planet, this.facts, this.place(landing));
      this.lands.set(landing, land);
    }
    return land;
  }
}

/** The last planets that anybody asked about. A page shows one or two at a time. */
const KEPT = 4;
const known = new Map<string, Ground>();

/** The land around a landing place, or null in the air and on a sea without a shore. */
export function landAt(planet: Planet, landing: Landing = 'view'): Land | null {
  const key = `${planet.id}/${JSON.stringify(planet.parameters)}`;
  let ground = known.get(key);
  if (!ground) {
    const facts = derivePlanet(planet.parameters);
    if (facts.site.kind !== 'ground') return null;
    ground = new Ground(planet, facts);
    if (known.size >= KEPT) known.delete(known.keys().next().value!);
    known.set(key, ground);
  }
  return ground.land(landing);
}
