import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { FIGURE_COUNT, sitterOf } from '../../objects/src/objects/living/figures.ts';
import { FIGURES, type Guest, type Home, Indoors } from '../../src/view/indoors.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { allArrived, setReader } from '../../src/view/objects/library.ts';
import { LIVE_PLACES, MOTIONS } from '../../src/view/objects/motions.ts';
import { RESIDENTS } from '../../src/view/objects/people.ts';
import { makeObjects } from '../../tools/objects/make.ts';

const SHORT = (_: string, value: unknown): unknown =>
  typeof value === 'number' ? Number(value.toFixed(5)) : value;

/** Two people who talk, in a house that faces somewhere. */
function home(house: number, away: number, tired = 0.1): Home {
  const building = { kind: 'house', variant: 0, x: 10 * house, y: 0, z: 0 } as const;
  const guests = [4, 10].map((variant, i): Guest => ({
    row: house * 2 + i,
    person: house * 2 + i,
    placement: {
      ...{ kind: 'person', variant, structure: null, x: building.x + i, y: 0, z: 0 },
      ...{ heading: 1, scale: 1 },
    },
    self: {
      ...{ key: house * 2 + i, female: i === 0, ageYears: 34, bornHere: false, yearsHere: 4 },
      ...{ health: 1, morale: 0.8, tired, suitKilograms: 0 },
    },
  }));
  return {
    ...{ house, away, guests },
    building: { ...building, structure: house, heading: 1, scale: 1 },
    room: {
      seed: house,
      world: {
        ...{ gravity: 9.8, airDensity: 1.2, windSpeed: 0, windHeading: 0, storm: 0 },
        footing: 'deck',
      },
      ...{ celsius: 21, eye: [0, 1.6, 6] },
    },
  };
}

const freePlaces = (): number => {
  const places = MOTIONS.claim(LIVE_PLACES);
  MOTIONS.release(places);
  return places.length;
};

async function ready(): Promise<void> {
  const { files } = await makeObjects();
  setReader(async (file) => Uint8Array.from(await readFile(files.get(file)!)).buffer);
  for (const variant of [4, 10]) objectModel('person', variant).joints!.request();
  await allArrived();
}

describe('people in their rooms', () => {
  it('knows every figure as it was sculpted', async () => {
    const all = Array.from({ length: FIGURE_COUNT }, (_, version) => sitterOf(version).life);
    await expect(`${JSON.stringify(all, SHORT)}\n`).toMatchFileSnapshot(
      '../../src/view/sitters.json',
    );
    expect(FIGURES.map(({ build, doing, seated }) => ({ build, pose: doing, seated }))).toEqual(
      RESIDENTS.map(({ build, pose, seated }) => ({ build, pose, seated })),
    );
  });

  it('moves everybody by themselves, and nobody twice the same', async () => {
    await ready();
    const indoors = new Indoors();
    indoors.settle([home(1, 5), home(2, 9)], 0, true);
    const moves = indoors.at(3);
    expect([...moves.keys()]).toEqual([2, 3, 4, 5]);
    expect(new Set([...moves.values()].map((move) => 'live' in move && move.live)).size).toBe(4);
    for (const move of moves.values()) expect(move.from).toBeUndefined();
    indoors.dispose();
  });

  it('gives its places to the nearest rooms, and lets others come to rest', async () => {
    await ready();
    const free = freePlaces();
    const indoors = new Indoors();
    const street = (from: number): Home[] =>
      Array.from({ length: 40 }, (_, house) => home(house, Math.abs(house - from)));
    indoors.settle(street(0), 0, true);
    indoors.at(0);
    expect(indoors.count).toBe(36);
    indoors.settle(street(1), 1, false);
    const first = indoors.at(1);
    // All who moved still do.
    for (let row = 0; row < 36; row += 1) expect(first.has(row)).toBe(true);
    indoors.settle(street(39), 2, false);
    for (let now = 1.1; now < 1.45; now += 0.1) indoors.at(now);
    expect(indoors.at(1.4).get(0)!.from!.kept).toBeCloseTo(0.5, 1);
    for (let now = 1.5; now < 6; now += 0.1) indoors.at(now);
    expect(indoors.at(6).has(0)).toBe(false);
    expect(indoors.at(6).has(79)).toBe(true);
    expect(indoors.count).toBe(36);
    indoors.dispose();
    expect(freePlaces()).toBe(free);
  });

  it('goes over to another mood without a jerk', async () => {
    await ready();
    const indoors = new Indoors();
    indoors.settle([home(1, 5)], 0, true);
    const place = (indoors.at(4).get(2) as { live: number }).live;
    const shown = (): number[] => {
      const data = MOTIONS.uniform.value.image.data as Float32Array;
      return [...data.slice(place * 512, place * 512 + 200)];
    };
    const before = shown();
    indoors.settle([home(1, 5, 0.9)], 4, false);
    indoors.at(4);
    shown().forEach((value, i) => expect(value).toBeCloseTo(before[i]!, 5));
    indoors.at(5);
    expect(Math.max(...shown().map((value, i) => Math.abs(value - before[i]!)))).toBeGreaterThan(
      0.01,
    );
    indoors.dispose();
  });
});
