import { describe, expect, it } from 'vitest';
import { SIDES, type Crater } from '../../../src/core/land/craters.ts';
import { allAround, lookAround, metersBetween, walkFrom } from '../../../src/core/land/outlook.ts';
import { directionOf, enterable, landedAt } from '../../../src/core/land/point.ts';
import {
  APART,
  CLIFF_LEAST,
  DUG_SHARE,
  LEVEL_ENOUGH,
  LIP_LEAST,
  proposePlaces,
  ROOM,
  search,
  starAt,
  TOWN,
  WALL_LEAST,
  WALL_NEAR,
  WATER_NEAR,
  type Proposal,
  type Reason,
} from '../../../src/core/land/proposals.ts';
import { climateAt, landShape, safeHeight, type LandShape } from '../../../src/core/land/shape.ts';
import { Terrain, type Vector } from '../../../src/core/land/terrain.ts';
import { whyWords } from '../../../src/core/land/why.ts';
import { generatePlanet } from '../../../src/core/planet/generate.ts';
import type { Planet } from '../../../src/core/planet/parameters.ts';
import { derivePlanet, groundKelvinAt } from '../../../src/core/planet/physics.ts';
import { PRESETS } from '../../../src/core/planet/presets.ts';

const PLANETS = [
  ...PRESETS.filter(({ id }) => ['mars', 'maren', 'trappist-1e'].includes(id)),
  // The last one has no star.
  ...[1, 3, 4, 6, 9, 12, 108].map(generatePlanet),
];

/** The ground made anew, and measured without anything that the search has kept. */
class Witness {
  readonly look: LandShape;
  readonly terrain: Terrain<LandShape>;
  readonly planet: Planet;

  constructor(planet: Planet) {
    this.planet = planet;
    this.look = landShape(planet, derivePlanet(planet.parameters));
    this.terrain = new Terrain(this.look).leaveWild();
  }

  at(up: Vector, heading = 0, meters = 0) {
    return this.terrain.sample(walkFrom(up, this.look.radius, heading, meters), 6);
  }

  around(up: Vector, meters: number, step = 20) {
    return allAround(36).flatMap((heading) =>
      Array.from({ length: Math.ceil(meters / step) }, (_, i) => ({
        meters: (i + 1) * step,
        ...this.at(up, heading, (i + 1) * step),
      })),
    );
  }

  craters(): Crater[] {
    return SIDES.slice(0, 6).flatMap((side, layer) =>
      Array.from({ length: 6 * side * side }, (_, i) =>
        this.terrain.craters.at(
          layer,
          Math.floor(i / side / side),
          i % side,
          Math.floor(i / side) % side,
        ),
      ).filter((one) => one !== null),
    );
  }

  /** Whether a place lies on the rim of a crater of this size. */
  isOnRim(up: Vector, radius: number): boolean {
    return this.craters().some(
      (one) =>
        Math.abs(one.radius - radius) < 1 &&
        Math.abs(metersBetween(one.direction, up, this.look.radius) / radius - 1) < 0.2,
    );
  }
}

type Check<W extends Reason['what']> = (
  because: Reason & { what: W },
  up: Vector,
  witness: Witness,
  proposal: Proposal,
) => void;

/** What has to be true of the ground for each reason. */
const TRUE: { [W in Reason['what']]: Check<W> } = {
  home: ({ water, shelter, noon }, up, witness, { point }) => {
    const { look, planet } = witness;
    const own = witness.at(up);
    const town = witness.around(up, TOWN).map(({ height }) => height);
    // Every place of a town is looked at here, and not only a few, so there are some more bumps.
    expect(Math.max(...town) - Math.min(...town)).toBeLessThan(1.6 * LEVEL_ENOUGH);
    const steep = witness.around(up, ROOM, 86).filter(({ rock }) => rock > 0.5);
    // Few rays are looked at by the search, so a spur of a wall may reach in.
    expect(steep.length).toBeLessThan(8);
    if (look.sea.kind !== 'none') expect(own.aboveSea).toBeGreaterThan(safeHeight(look, up[1]) - 2);
    if (water.from === 'coast') {
      expect(water.meters).toBeLessThanOrEqual(WATER_NEAR);
      const wet = witness.around(up, water.meters + 20).filter(({ aboveSea }) => aboveSea < 0);
      expect(wet.length).toBeGreaterThan(0);
      expect(water.isFrozen).toBe(climateAt(look.climate.ice, up[1]) > 0.5);
    } else if (water.from === 'frost')
      expect(climateAt(look.climate.snow, up[1])).toBeGreaterThan(0.4);
    else expect(planet.parameters.groundIceShare).toBeGreaterThanOrEqual(0.05);
    if (shelter > 0) {
      const highest = Math.max(...witness.around(up, 920, 40).map(({ height }) => height));
      expect(highest - own.height).toBeGreaterThan(0.8 * shelter);
    }
    const angle = Math.abs(landedAt(planet, point).parameters.siteAngleDegrees);
    if (planet.parameters.starMassSolar === 0) expect(noon).toBeNull();
    else expect(noon).toBeCloseTo(90 - angle, 6);
  },
  wall: ({ height, away }, up, witness) => {
    expect(height).toBeGreaterThanOrEqual(WALL_LEAST);
    expect(away).toBeLessThanOrEqual(WALL_NEAR);
    const near = witness.around(up, away + 20);
    expect(near.some(({ rock }) => rock > 0.5)).toBe(true);
    const own = witness.at(up).height;
    const highest = Math.max(...witness.around(up, 420).map((one) => one.height));
    expect(highest - own).toBeGreaterThan(0.8 * height);
  },
  dug: ({ radius, depth }, up, witness) => {
    expect(depth).toBeCloseTo(2 * radius * DUG_SHARE, 6);
    expect(witness.isOnRim(up, radius)).toBe(true);
  },
  lip: ({ radius, depth }, up, witness) => {
    expect(depth).toBeGreaterThanOrEqual(LIP_LEAST);
    expect(witness.isOnRim(up, radius)).toBe(true);
    const own = witness.at(up).height;
    const lowest = Math.min(...witness.around(up, radius, 100).map(({ height }) => height));
    expect(own - lowest).toBeGreaterThan(0.8 * depth);
  },
  cliff: ({ fall, away, isFrozen, isSafe }, up, witness) => {
    expect(fall).toBeGreaterThanOrEqual(CLIFF_LEAST);
    expect(Math.abs(witness.at(up).aboveSea - fall)).toBeLessThan(3);
    expect(witness.around(up, away + 20).some(({ aboveSea }) => aboveSea < 0)).toBe(true);
    expect(isFrozen).toBe(climateAt(witness.look.climate.ice, up[1]) > 0.5);
    if (isSafe) expect(fall).toBeGreaterThan(safeHeight(witness.look, up[1]));
  },
  'ice edge': ({ frozenNorth }, up, witness) => {
    const { ice } = witness.look.climate;
    const [north, south] = [5, -5].map((by) =>
      climateAt(ice, Math.sin(Math.asin(up[1]) + (by * Math.PI) / 180)),
    );
    expect(frozenNorth ? north! - south! : south! - north!).toBeGreaterThan(0.2);
    expect(witness.around(up, 280).some(({ aboveSea }) => aboveSea < 0)).toBe(true);
  },
  twilight: ({ star, kelvin, hottest }, up, { planet }) => {
    expect(planet.parameters.tidallyLocked).toBe(true);
    expect(star).toBeGreaterThan(0);
    expect(star).toBeLessThan(10);
    const facts = derivePlanet(planet.parameters);
    expect(kelvin).toBeCloseTo(groundKelvinAt(planet.parameters, facts, up[1]), 6);
    expect(hottest).toBeCloseTo(groundKelvinAt(planet.parameters, facts, 1), 6);
  },
  volcano: ({ away }, up, { terrain, look }) => {
    const ways = terrain.vents.map(({ direction }) => metersBetween(direction, up, look.radius));
    expect(Math.min(...ways)).toBeCloseTo(away, 3);
  },
  'polar night': ({ days }, _up, { planet }, { point }) => {
    const { site, yearDays } = derivePlanet(landedAt(planet, point).parameters);
    const { from, to } = site.seasons.polarNight!;
    expect((to - from) * yearDays!).toBeCloseTo(days, 6);
    expect(days).toBeGreaterThan(9);
  },
  summit: ({ height }, up, witness) => {
    const own = witness.at(up).height;
    let higher = 0;
    for (let latitude = -88; latitude <= 88; latitude += 3)
      for (let longitude = -180; longitude < 180; longitude += 4) {
        const point = enterable({ latitude, longitude }, witness.planet.parameters);
        if (witness.at(directionOf(point)).height > own + 5) higher += 1;
      }
    expect(higher).toBe(0);
    expect(height).toBeGreaterThan(150);
  },
  view: ({ outlook, star, giant }, up, { terrain, planet }, { clock, point }) => {
    const headings = Array.from(
      { length: 41 },
      (_, i) => (outlook.heading - 32 + i * 1.6 + 360) % 360,
    );
    const rays = lookAround(terrain, up, { headings, step: 1.08, highest: 3000, sight: 1e5 });
    const most = (of: (ray: (typeof rays)[number]) => number): number => Math.max(...rays.map(of));
    expect(most((ray) => ray.fall)).toBeGreaterThan(0.8 * outlook.fall - 3);
    expect(most((ray) => ray.rise)).toBeGreaterThan(0.8 * outlook.rise - 3);
    expect(most((ray) => ray.farthest)).toBeGreaterThan(0.7 * outlook.farthest);
    // Somewhere in the picture, so many lines of land do stand behind each other.
    expect(most((ray) => ray.layers)).toBeGreaterThanOrEqual(Math.round(outlook.layers));
    if (outlook.water >= 0.8) expect(most((ray) => ray.water)).toBeGreaterThan(0.5);
    if (outlook.wall >= 3) expect(most((ray) => ray.wall)).toBeGreaterThan(2);
    if (star === 'morning' || star === 'evening') {
      const { height } = starAt(point.latitude, clock);
      expect(height).toBeGreaterThan(0);
      expect(height).toBeLessThan(12);
      expect(clock > 0.5).toBe(star === 'evening');
    }
    if (star === 'still') expect(planet.parameters.tidallyLocked).toBe(true);
    if (giant) {
      const facts = derivePlanet(landedAt(planet, point).parameters);
      expect(facts.giant!.heightDegrees).toBeCloseTo(giant.height, 3);
      expect(facts.giant!.widthDegrees).toBeCloseTo(giant.width, 3);
    }
  },
};

describe.each(PLANETS.map((planet) => [planet.id, planet] as const))(
  'Places proposed on %s',
  (_, planet) => {
    const places = proposePlaces(planet);

    it('are the same each time', () => {
      expect(proposePlaces(planet)).toEqual(places);
    });

    it('are true to the ground', () => {
      const witness = new Witness(planet);
      for (const place of places) {
        const { because, point } = place;
        const check = TRUE[because.what] as Check<Reason['what']>;
        check(because, directionOf(point), witness, place);
        expect(enterable(point, planet.parameters)).toEqual(point);
        expect(whyWords(place)).toMatch(/^[A-Z][^.]*(\.\d[^.]*)*\.$/);
        expect(whyWords(place)).not.toMatch(/NaN|undefined|Infinity/);
        if (planet.parameters.starMassSolar === 0)
          expect(whyWords(place).replace('no star ever rises', '')).not.toMatch(/\bstar\b/);
      }
    });

    it('are few, and lie apart', () => {
      expect(places.length).toBeLessThanOrEqual(6);
      places.forEach((a, i) =>
        places.slice(i + 1).forEach((b) => {
          const [p, q] = [directionOf(a.point), directionOf(b.point)];
          expect((metersBetween(p, q, 1) * 180) / Math.PI).toBeGreaterThan(APART - 0.1);
        }),
      );
    });
  },
);

describe('The search', () => {
  it('proposes nothing where there is no ground', () => {
    const floating = PLANETS.find(
      ({ parameters }) => derivePlanet(parameters).site.kind === 'floating',
    )!;
    expect(proposePlaces(floating)).toEqual([]);
  });

  it('does not depend on where somebody has landed', () => {
    const [mars] = PLANETS;
    const landed = landedAt(mars!, { latitude: -50, longitude: 20 });
    expect(proposePlaces(landed)).toEqual(proposePlaces(mars!));
  });

  it('comes in steps, and keeps what it has said', () => {
    const steps = [...search(PLANETS[0]!)];
    expect(steps.length).toBeGreaterThan(2);
    for (const [i, step] of steps.slice(1).entries())
      expect(step.slice(0, steps[i]!.length)).toEqual(steps[i]);
  });
});
