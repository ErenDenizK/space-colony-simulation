import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { StructureKind } from '../../src/core/colony/types.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { FOUNDING_TRIAL, sharedExperiment } from '../../src/core/shared.ts';
import { probeOf } from '../../src/view/ground-probe.ts';
import { CATALOG, type ObjectKind } from '../../src/view/objects/catalog.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import {
  loadingOf,
  shipFor,
  shipPieces,
  SHIP_SIZES,
  type ShipSize,
} from '../../src/view/objects/home-ship.ts';
import { footprint, unitsOf } from '../../src/view/settlement.ts';
import { doorOf } from '../../src/view/settling.ts';
import {
  frontOf,
  pileOf,
  pilesOf,
  SCAFFOLD_METERS,
  WAY_FROM_WALLS,
  wayFrom,
} from '../../src/view/survey/approach.ts';
import { fromCompass } from '../../src/view/survey/land.ts';
import {
  addLots,
  besideShip,
  heapBox,
  isBeforeEye,
  laySurvey,
  shownOf,
  soilAt,
  type Site,
} from '../../src/view/survey/lay.ts';
import {
  apart,
  awayFromBox,
  beside,
  gapBetween,
  lineFromBox,
  spotsIn,
  type Box,
  type Spot,
} from '../../src/view/survey/plane.ts';
import { quietFor, reliefFor, ROOM, SIZES, type Sized } from '../../src/view/survey/sizes.ts';
import { SHIP_GROUND, type SurveyedShip } from '../../src/view/survey/outline.ts';
import { lotsOf, stonesOf, type Lot, type Survey } from '../../src/view/survey/survey.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';

const text = readFileSync('shared/founding-trial.json', 'utf8');
const survey = JSON.parse(text) as Survey;
const lots = lotsOf(survey);
const experiment = sharedExperiment(FOUNDING_TRIAL);
const { crew } = experiment.colony;
function siteOn(planet: Planet): Site {
  const world = buildWorld(planet, 24);
  return { probe: probeOf(world, terrainOf(world)), front: world.front };
}
let site: Site;
/** Drawing a whole sheet takes 10 s, and a minute on a computer that others use as well. */
const SLOW = 240_000;

beforeAll(() => {
  site = siteOn(experiment.planet);
}, SLOW);

const nameOf = ({ kind, number }: Lot): string => `${kind} ${number}`;
/** Places all over a box, no more than two meters from each other. */
function overBox({ x, z, heading, width, depth }: Box, room: number): Spot[] {
  const steps = (size: number): number[] => {
    const count = Math.ceil((size + 2 * room) / 2);
    return Array.from({ length: count + 1 }, (_, i) => (i / count - 0.5) * (size + 2 * room));
  };
  return steps(width).flatMap((right) =>
    steps(depth).map((ahead) => beside([x, z], heading, right, ahead)),
  );
}

/** Everything that has to hold on any sheet. Says what is wrong, by name. */
function faultsOf(drawn: Survey, { probe }: Site = site): string[] {
  const faults: string[] = [];
  const all = lotsOf(drawn);
  const { ship, square, pad, yard, shelves, streets, ways, eye } = drawn;
  const field = stonesOf(drawn);
  const lines = [
    ...all.map((lot) => ({ name: `the way to ${nameOf(lot)}`, line: spotsIn(lot.way) })),
    ...ways.map(({ from, line }) => ({ name: `the way to the ${from}`, line: spotsIn(line) })),
  ];
  const solid = [
    ...all.map((lot) => ({ name: nameOf(lot), box: lot as Box })),
    { name: 'the yard', box: yard },
    { name: 'the shelves', box: shelves },
  ];
  solid.forEach(({ name, box }, i) => {
    for (const other of solid.slice(i + 1))
      if (gapBetween(box, other.box) < 2 * SCAFFOLD_METERS)
        faults.push(`${name} stands in the scaffold of ${other.name}`);
    for (const one of lines)
      if (lineFromBox(one.line, box) < WAY_FROM_WALLS)
        faults.push(`${one.name} passes ${name} too closely`);
    for (const { name: street, half, line } of streets)
      if (lineFromBox(spotsIn(line), box) < half + SCAFFOLD_METERS)
        faults.push(`${name} stands in ${street}`);
    for (const [round, { x, z, radius }] of Object.entries({ ship, square, pad }))
      if (awayFromBox(box, [x, z]) < radius) faults.push(`${name} stands in the ${round}`);
    if (gapBetween(box, heapBox(drawn)) < 0) faults.push(`the heap will bury ${name}`);
    if (field.some((stone) => awayFromBox(box, stone) < 10))
      faults.push(`${name} is among the dead`);
    if (overBox(box, 0).some((spot) => isBeforeEye(drawn, spot)))
      faults.push(`${name} stands before the eye`);
    const ground = overBox(box, SCAFFOLD_METERS).map((spot) => probe(...spot));
    if (ground.some(({ flooded, wet }) => flooded || wet)) faults.push(`${name} gets wet`);
    if (ground.some(({ steep }) => steep)) faults.push(`${name} stands on steep ground`);
  });
  for (const lot of all) {
    const heights = overBox(lot, 0).map((spot) => probe(...spot).y);
    const relief = Math.max(...heights) - Math.min(...heights);
    if (relief > reliefFor(lot.kind) + 0.4)
      faults.push(`${nameOf(lot)} stands on ground that differs by ${relief.toFixed(1)} m`);
    const own = lines.find(({ name }) => name === `the way to ${nameOf(lot)}`)!;
    if (apart(own.line.at(-1)!, [square.x, square.z]) > 0.1)
      faults.push(`${nameOf(lot)} has no way to the square`);
    if (field.some((stone) => awayFromBox(lot, stone) < quietFor(lot.kind)))
      faults.push(`the dead would hear ${nameOf(lot)}`);
    for (const { name: street, line } of streets)
      if (lineFromBox(spotsIn(line), lot) < ROVER_METERS)
        faults.push(`a rover in ${street} scrapes along ${nameOf(lot)}`);
    for (const pile of pilesOf(lot)) {
      for (const one of lines)
        if (lineFromBox(one.line, pile) < 0.3)
          faults.push(`${one.name} leads over a pile of ${nameOf(lot)}`);
      for (const { name, box } of solid)
        if (gapBetween(pile, box) < SCAFFOLD_METERS)
          faults.push(`a pile of ${nameOf(lot)} lies in the scaffold of ${name}`);
      for (const other of all)
        if (other !== lot && pilesOf(other).some((one) => gapBetween(pile, one) < 0.3))
          faults.push(`the piles of ${nameOf(lot)} and ${nameOf(other)} are one`);
    }
  }
  for (const { name, line } of lines) {
    if (
      name !== 'the way to the stones' &&
      field.some((stone) => lineFromBox(line, dot(stone)) < 1)
    )
      faults.push(`${name} leads over the dead`);
    // Only whoever brings soil climbs the heap, from behind.
    const onHeap = name === 'the way to the heap' ? line.slice(8) : line;
    if (onHeap.some((spot) => soilAt(drawn, spot) > 0.2)) faults.push(`${name} ends up under soil`);
    if (line.some((spot) => probe(...spot).wet)) faults.push(`${name} leads through water`);
  }
  if (apart([ship.x, ship.z], [eye.x, eye.z]) < 60) faults.push('the ship fills the picture');
  return faults;
}
/** Half of a rover, how far it drives beside the middle of a street, and room to pass a wall. */
const ROVER_METERS = 3.4;
const dot = ([x, z]: Spot): Box => ({ x, z, heading: 0, width: 0.4, depth: 0.4 });

const countOf = (drawn: Survey): Partial<Record<StructureKind, number>> => {
  const counts: Partial<Record<StructureKind, number>> = {};
  for (const { kind } of lotsOf(drawn)) counts[kind] = (counts[kind] ?? 0) + 1;
  return counts;
};

describe('the survey of the founding trial', () => {
  it('has a lot for everything that may come in 40 years', () => {
    expect(countOf(survey)).toEqual(ROOM);
    for (const [kind, room] of Object.entries(ROOM))
      expect(lots.filter((lot) => lot.kind === kind).map(({ number }) => number)).toEqual(
        Array.from({ length: room }, (_, i) => i + 1),
      );
  });

  it('has room for the largest version of each building, with all that people ever add', () => {
    for (const [kind, [width, depth]] of Object.entries(SIZES) as [Sized, [number, number]][]) {
      const kinds: ObjectKind[] = kind === 'house' ? ['house', 'grown'] : [kind];
      for (const one of kinds)
        for (let variant = 0; variant < CATALOG[one].variants; variant += 1) {
          const least = footprint(one, variant);
          // Objects keep their sizes with less precision than numbers here.
          expect(width - least.width, `${one} ${variant}`).toBeGreaterThan(-1e-4);
          expect(depth - least.depth, `${one} ${variant}`).toBeGreaterThan(-1e-4);
        }
    }
  });

  it('has a field for the dead that the heap never reaches', () => {
    const field = stonesOf(survey);
    expect(field).toHaveLength(300);
    expect(Math.max(...field.map((stone) => soilAt(survey, stone)))).toBeLessThan(0.05);
  });

  it('puts the ship, the square, and the pad on ground that people can level', () => {
    const uneven = ({ x, z }: { x: number; z: number }, radius: number): number => {
      const heights = Array.from({ length: 64 }, (_, i) => {
        const away = radius * (1 - Math.floor(i / 16) / 4);
        return site.probe(...beside([x, z], (i * Math.PI) / 8, 0, away)).y;
      });
      return Math.max(...heights) - Math.min(...heights);
    };
    expect(uneven(survey.ship, 8)).toBeLessThan(0.3);
    expect(uneven(survey.square, survey.square.radius)).toBeLessThan(0.3);
    // A pad is 32 m long. No free place for one is more level by much.
    expect(uneven(survey.pad, 16)).toBeLessThan(1);
  });

  it('knows the ground and the stair of each ship that it can plan for', () => {
    for (const size of SHIP_SIZES.filter((one): one is SurveyedShip => one in SHIP_GROUND)) {
      const { radius, stair } = SHIP_GROUND[size];
      const at = { x: 0, y: 0, z: 0, heading: 0, scale: 1, structure: null };
      const [hull] = shipPieces(size);
      const { width, depth } = objectModel('home-ship', hull!.variant);
      // Nothing of it but its ramp reaches farther out, also at the corners of its box.
      expect(radius, `${size}`).toBeGreaterThan(Math.min(width, depth) / 2);
      const door = doorOf({ ...at, kind: 'home-ship', variant: hull!.variant })!;
      expect(apart(stair, [door.x, door.z]), `${size}`).toBeLessThan(2.6);
      expect(stair[1]).toBeGreaterThan(door.z);
      const { to, crates } = loadingOf(size);
      for (const [x, , z] of [to, ...crates]) expect(Math.hypot(x, z)).toBeLessThan(radius);
    }
  });

  it('refuses a ship that is too wide for its streets, instead of drawing one through them', () => {
    const largest: ShipSize = 200;
    expect(() => laySurvey(site, { key: 'any', crew: 200, ship: largest })).toThrow(
      'needs streets',
    );
  });

  it('leads from the door of every version around its own panels', () => {
    for (const lot of [...new Map(lots.map((one) => [one.kind, one])).values()]) {
      const front = frontOf(lot);
      for (let version = 0; version < CATALOG[lot.kind].variants; version += 1) {
        const [unit] = unitsOf({ id: null, kind: lot.kind }, version, lot, () => 0);
        const door = doorOf(unit!);
        if (!door?.isStep) continue;
        const pile = pileOf(lot, door);
        const way = wayFrom(door, lot);
        const name = `${lot.kind} ${version}`;
        // Past the pile, nobody's shoulder touches a panel, and from then on it is the drawn way.
        expect(lineFromBox(way.slice(1), pile), name).toBeGreaterThan(0.3);
        expect(gapBetween(pile, front), name).toBeGreaterThan(SCAFFOLD_METERS);
        expect(way.at(-1), name).toEqual(spotsIn(lot.way).at(-1));
        expect(lineFromBox(way.slice(1), front), name).toBeGreaterThan(WAY_FROM_WALLS - 0.01);
      }
    }
  });

  it('lets the ship stand alone in the quiet window during the first weeks', () => {
    expect(besideShip(survey, site, 59)).toEqual([]);
    // What people build there later stays beside it at a distance, or is much lower and far behind.
    expect(besideShip(survey, site, 700)).toEqual(['greenhouse 2', 'foundry 2']);
  });

  it('shows the first houses in the quiet window, and not one behind the other', () => {
    // The first one stands free. The next two stand beside the green, one shoulder behind another.
    const [one, ...next] = shownOf(survey, site, 3);
    expect(one).toBe(1);
    expect(Math.min(...next)).toBeGreaterThan(1 / 3);
    // After fourteen houses, a third of all walls still shows.
    const seen = shownOf(survey, site, 14);
    expect(seen).toHaveLength(14);
    expect(seen.reduce((sum, one) => sum + one, 0) / 14).toBeGreaterThan(0.3);
    expect(seen.filter((one) => one > 0).length).toBeGreaterThan(6);
  });

  it(
    'lets whoever stands among the dead see the water, and nothing that people built',
    () => {
      const solid = lots.map((lot) => lot as Box);
      for (const stone of stonesOf(survey)) {
        // Somewhere between southwest and west, where the sun goes down in the summer.
        const open = [215, 225, 235, 245, 255].filter((degrees) => {
          const line = [stone, beside(stone, fromCompass(degrees), 0, 260)];
          return solid.every((box) => lineFromBox(line, box) > 1);
        });
        const wet = open.filter((degrees) =>
          Array.from({ length: 65 }, (_, i) => beside(stone, fromCompass(degrees), 0, 4 * i)).some(
            (spot) => site.probe(...spot).wet,
          ),
        );
        expect(wet.length, stone.join(' ')).toBeGreaterThan(2);
      }
    },
    SLOW,
  );

  it(
    'keeps every lot, way, and pile clear of all others, on dry and level ground',
    () => {
      expect(faultsOf(survey)).toEqual([]);
    },
    SLOW,
  );

  it(
    'is, to the byte, what the tool draws again',
    () => {
      const drawn = laySurvey(site, { key: survey.key, crew, ship: shipFor(crew) });
      expect(JSON.stringify(drawn)).toBe(JSON.stringify(survey));
    },
    SLOW,
  );

  it(
    'takes a second sheet without a change to the first',
    () => {
      const before = JSON.stringify(survey);
      const wanted = { reactor: 2, 'battery-bank': 2, house: 6, 'oxygen-plant': 1 } as const;
      const more = addLots(survey, site, wanted);
      expect(JSON.stringify(survey)).toBe(before);
      expect(JSON.stringify({ ...more, sheets: more.sheets.slice(0, 1) })).toBe(before);
      expect(more.sheets).toHaveLength(2);
      expect(countOf({ ...more, sheets: more.sheets.slice(1) })).toEqual(wanted);
      expect(more.sheets[1]!.filter(({ kind }) => kind === 'house')[0]!.number).toBe(49);
      expect(faultsOf(more)).toEqual([]);
    },
    SLOW,
  );

  // The outline was drawn for the cape of the trial. On other land, every building still finds good
  // ground. What was placed by hand does not, so a person has to look at each new place.
  it.each([
    ['mars', ['the yard stands in Strand']],
    ['trappist-1e', ['the way to the heap leads through water']],
  ])(
    'has good ground for every building on %s as well',
    (id, faultsByHand) => {
      const other = siteOn(findPreset(id));
      const drawn = laySurvey(other, { key: `${id} 0`, crew, ship: shipFor(crew) });
      expect(countOf(drawn)).toEqual(ROOM);
      expect(faultsOf(drawn, other)).toEqual(faultsByHand);
    },
    SLOW,
  );
});
