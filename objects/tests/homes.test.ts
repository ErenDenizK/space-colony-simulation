import { Color, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FINISH } from '../../src/view/objects/model';
import { AT, readObject, STRIDE } from '../../tools/objects/thread/raw';
import type { Footing } from '../src/contract';
import type { HomeModule } from '../src/homes/description';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';

/**
 * Whether the picture can use a home. It builds every home the way the tool of the page does, in
 * plain Node without a browser, and reads it with the tool's own reader.
 */
const modules = import.meta.glob<HomeModule>(
  // The ship that people live in is no home of one family. It has tests of its own.
  ['../src/objects/home-*/index.ts', '!../src/objects/home-ship/index.ts'],
  { eager: true },
);
const MOST_TRIANGLES = 240_000;
/** The space that a settlement keeps free for a house. */
const MOST_WIDTH = 14.5;
const MOST_DEPTH = 11;

const footingOf = (values: Record<string, number>, id: string): Footing =>
  id === 'home-hull' ? 'deck' : values.matter === 1 ? 'ice' : 'soil';

const cases = Object.values(modules).flatMap((home) =>
  [0, 1].flatMap((hands) =>
    [0, 1, 2].map((weight) => ({ id: home.definition.id, home, hands, weight })),
  ),
);

describe.skipIf(cases.length === 0)('homes', () => {
  it.each(cases)('$id, hands $hands, weight $weight', async ({ home, id, hands, weight }) => {
    const { definition, describeHome } = home;
    const ground = new MeshStandardMaterial();
    const surfaces = new SurfaceKit(
      { worldDust: { value: new Color() }, worldDustiness: { value: 1 } },
      ground,
    );
    const initial = Object.fromEntries(
      Object.entries(definition.parameters ?? {}).map(([key, { initial: v }]) => [key, v]),
    );
    const values = { ...initial, hands, weight };
    const footing = footingOf(values, id);
    const context = { surfaces, random: createRandom(7), nightness: 1, footing };
    const built = await definition.build(context, values);
    const about = describeHome(built, values, footing);
    const { corners, indices } = readObject(built.root, {
      ground,
      rooms: about.rooms,
      lamps: about.shining,
      skip: about.skip,
    });

    expect(indices.length / 3).toBeLessThan(MOST_TRIANGLES);
    expect(corners.every(Number.isFinite)).toBe(true);
    const low = new Vector3(Infinity, Infinity, Infinity);
    const high = low.clone().negate();
    const place = new Vector3();
    for (let i = 0; i < corners.length; i += STRIDE) {
      // Heaped soil may run out farther than the house.
      if (corners[i + AT.finish] === FINISH.soil) continue;
      place.fromArray(corners, i);
      low.min(place);
      high.max(place);
    }
    expect(2 * Math.max(high.x, -low.x)).toBeLessThan(MOST_WIDTH);
    expect(2 * Math.max(high.z, -low.z)).toBeLessThan(MOST_DEPTH);

    expect(about.lamps.length).toBeGreaterThanOrEqual(6);
    expect(about.lamps.length).toBeLessThanOrEqual(8);
    const [window] = about.windows;
    expect(window!.heading).toBe(0);
    expect(window!.width).toBeGreaterThanOrEqual(1.6);
    expect(window!.height).toBeGreaterThanOrEqual(1.05);
    // At least one seat and one place for a child, all behind the window.
    expect(about.stands.length).toBeGreaterThanOrEqual(5);
    expect(about.stands.some(({ seated }) => seated)).toBe(true);
    expect(about.stands.some(({ low: small }) => small)).toBe(true);
    for (const { at } of about.stands) expect(at[2]).toBeLessThan(window!.center[2]);
  });
});
