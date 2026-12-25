/** Nothing may come up over a sill or through a floor, whatever the world and the house. */

import { readFile } from 'node:fs/promises';
import { CustomBlending, MinEquation, Vector4, type Mesh, type RawShaderMaterial } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { CONTACT_SIZE, contactOf, type Touching } from '../../src/view/contact.ts';
import { GroundMap } from '../../src/view/ground-map.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { dugDepth, HOUSES } from '../../src/view/objects/homes.ts';
import { allArrived, setReader } from '../../src/view/objects/library.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { settlingOf, type Settling } from '../../src/view/settling.ts';
import {
  FREE,
  MESH_FILLS,
  mostAt,
  openingsOf,
  WALL_INSIDE,
  WALL_RISE,
  type OpenGround,
} from '../../src/view/sills.ts';
import { makeObjects } from '../../tools/objects/make.ts';

const planets = [...PRESETS, ...Array.from({ length: 200 }, (_, i) => generatePlanet(i + 1))].map(
  ({ id, parameters }) => {
    const facts = derivePlanet(parameters);
    return { id, gravity: facts.gravity, footing: deriveFooting(parameters, facts) };
  },
);
type World = (typeof planets)[number];
const most = (of: (world: World) => number): World =>
  planets.reduce((best, world) => (of(world) > of(best) ? world : best));
/** Where the most ground gathers, and where a house weighs the most and the least. */
const worlds = [
  ...[most(({ footing }) => footing.windReach), most(({ footing }) => footing.snow)],
  ...[most(({ footing }) => footing.sinkMillimeters), most(({ footing }) => footing.loose)],
  ...[most(({ gravity }) => gravity), most(({ gravity }) => -gravity)],
];

/** Open ground that is level, that rises, and that has humps as wide as a house. */
const grounds: OpenGround[] = [
  () => 0,
  (x, z) => 0.12 * x - 0.07 * z,
  (x, z) => 0.05 * x + 0.12 * Math.sin(x / 4 + 1) * Math.cos(z / 5),
];

const homes = HOUSES.map((name, variant) => ({ name, variant }));

function homeOn(variant: number, ground: OpenGround, dug: number, heading: number): Placement {
  const [x, z] = [30, -20];
  const y = ground(x, z) - dug;
  return { kind: 'house', variant, structure: 0, x, y, z, heading, scale: 1 };
}

/** Meters from a place to the outline of a home, below 0 inside. */
function outlineAt({ x, z, heading, scale, contact }: Touching, atX: number, atZ: number): number {
  const [dx, dz] = [atX - x, atZ - z];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const own = [(cos * dx - sin * dz) / scale, (sin * dx + cos * dz) / scale];
  const [u, v] = own.map((value, side) => {
    const { middle, half } = contact;
    return Math.floor(((value - middle[side]!) / half[side]! / 2 + 0.5) * CONTACT_SIZE);
  }) as [number, number];
  if (Math.min(u, v) < 0 || Math.max(u, v) >= CONTACT_SIZE) return 9;
  return contact.awayInside[v * CONTACT_SIZE + u]! * scale;
}

/** What the map would hold if the wind had buried the whole town 30 m deep. */
function buried({ sills, touching }: Settling, x: number, z: number): number {
  let lift = 30;
  for (const sill of sills) lift = Math.min(lift, mostAt(sill, x, z));
  for (const thing of touching) {
    if (!thing.indoors) continue;
    const { most: base, slope } = thing.indoors;
    const limit = base + (x - thing.x) * slope[0] + (z - thing.z) * slope[1];
    const away = outlineAt(thing, x, z);
    lift = Math.min(lift, limit + WALL_RISE * Math.max(away + WALL_INSIDE, 0));
  }
  return lift;
}

/** The same after the coarsest mesh around the eye has rounded it off, as `settledHeight` does. */
function drawn(settling: Settling, ground: OpenGround, x: number, z: number): number {
  const step = 1.15 * 0.5;
  let sum = 0;
  for (let i = -1; i <= 1; i += 1)
    for (let k = -1; k <= 1; k += 1)
      sum +=
        (((2 - Math.abs(i)) * (2 - Math.abs(k))) / 16) *
        buried(settling, x + step * i, z + step * k);
  return ground(x, z) + Math.min(sum, buried(settling, x, z) + MESH_FILLS);
}

describe('the ground at a window', () => {
  beforeAll(async () => {
    const { files } = await makeObjects();
    setReader(async (file) => Uint8Array.from(await readFile(files.get(file)!)).buffer);
    for (const { variant } of homes)
      for (const level of objectModel('house', variant).levels) level.request();
    await allArrived();
  }, 400_000);

  const each = (
    look: (at: { where: string; p: Placement; settling: Settling; ground: OpenGround }) => void,
    neglect = 0,
  ): void => {
    for (const { name, variant } of homes)
      for (const [i, { id, footing }] of worlds.entries()) {
        const ground = grounds[(variant + i) % grounds.length]!;
        // As deep as it is dug, and as if nobody had dug.
        for (const dug of new Set([0, dugDepth(variant)])) {
          const p = homeOn(variant, ground, dug, 0.7 * (variant + i));
          const slope = [
            (ground(p.x + 3, p.z) - ground(p.x - 3, p.z)) / 6,
            (ground(p.x, p.z + 3) - ground(p.x, p.z - 3)) / 6,
          ] as const;
          const settling = settlingOf(
            [p],
            () => ({ risen: 1, years: 90, neglect, slope }),
            footing,
            [],
            ground,
          );
          look({ where: `${name} on ${id}, dug ${dug}`, p, settling, ground });
        }
      }
  };

  /** Places around an opening: so far to its side, and so far out in front of it. */
  const placeAt = (
    p: Placement,
    at: readonly [number, number, number],
    heading: number,
    aside: number,
    out: number,
  ): [number, number] => {
    const [s, c] = [Math.sin(heading), Math.cos(heading)];
    const [right, ahead] = [at[0] + c * aside + s * out, at[2] - s * aside + c * out];
    const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
    return [p.x + cos * right + sin * ahead, p.z + cos * ahead - sin * right];
  };

  it('stays 0.4 m below every sill, however much lies there', () => {
    let windows = 0;
    each(({ where, p, settling, ground }) => {
      for (const { at, heading, half, isDoor } of openingsOf(p, objectModel('house', p.variant))) {
        const sill = p.y + at[1];
        // Nobody digs a pit. Below a low sill and before a door, the ground only stays outside.
        const isHigh = sill - FREE > ground(p.x, p.z) + 0.35;
        const least = isHigh ? sill - FREE : sill - 0.1;
        if (!isDoor && isHigh) windows += 1;
        for (const share of [-1, -0.5, 0, 0.5, 1])
          for (const out of [-0.4, 0, 0.3, 0.6]) {
            const [x, z] = placeAt(p, at, heading, share * half, out);
            expect(drawn(settling, ground, x, z), where).toBeLessThan(least + 0.08);
          }
      }
    });
    expect(windows).toBeGreaterThan(200);
  }, 400_000);

  it('never rises above the floor inside, not even in a house that stands empty', () => {
    for (const neglect of [0, 1])
      each(({ where, p, settling, ground }) => {
        const [home] = settling.touching;
        const floor = p.y + openingsOf(p, { windows: [] })[0]!.at[1];
        const reach = Math.max(...home!.contact.half) + 1;
        const texel = (2 * reach) / CONTACT_SIZE;
        let places = 0;
        for (let x = p.x - reach; x < p.x + reach; x += 0.45)
          for (let z = p.z - reach; z < p.z + reach; z += 0.45) {
            // Closer to the outline, the place lies in the wall.
            if (outlineAt(home!, x, z) > -0.45 - texel) continue;
            places += 1;
            expect(drawn(settling, ground, x, z), where).toBeLessThan(floor);
          }
        expect(places, where).toBeGreaterThan(20);
      }, neglect);
  }, 400_000);

  it('knows the inside of every home', () => {
    for (const { name, variant } of homes) {
      const { awayInside } = contactOf(objectModel('house', variant))!;
      expect(awayInside.filter((away) => away < 0).length, name).toBeGreaterThan(600);
    }
  });

  it('is held down after all that raises it', () => {
    const shared = { uNoise: { value: null }, uWind: { value: null } };
    const map = new GroundMap({} as never, shared, 64);
    const layers = (map as unknown as { scene: { children: Mesh[] } }).scene.children;
    const isLimit = ({ material }: Mesh): boolean =>
      (material as RawShaderMaterial).blendEquation === MinEquation;
    const limits = layers.filter(isLimit);
    expect(limits).toHaveLength(2);
    for (const { material } of limits)
      expect((material as RawShaderMaterial).blending).toBe(CustomBlending);
    const last = Math.max(...layers.filter((one) => !isLimit(one)).map((one) => one.renderOrder));
    for (const { renderOrder } of limits) expect(renderOrder).toBeGreaterThan(last);
    expect(map.uniforms.uTread).toBeInstanceOf(Vector4);
  });
});
