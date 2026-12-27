import { Box3, Color, DoubleSide, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { BuildContext, ParameterValues } from '../src/contract';
import { createRandom } from '../src/kit/random';
import { PartBin } from '../src/kit/shapes';
import { SurfaceKit } from '../src/kit/surfaces';
import { placeIn } from '../src/objects/home-ship/cabin';
import { outward, Shape } from '../src/objects/home-ship/cloak';
import { definition, describeShip, PIECES } from '../src/objects/home-ship/index';
import {
  airIn,
  AIR_PER_PERSON,
  bedsOf,
  BUNKS,
  cabinWalls,
  cloakHeight,
  CLOAKS,
  COMMONS,
  HOLD,
  loadingOf,
  peopleIn,
  SHIP_SIZES,
  shipFor,
  shipParts,
  SHIPS,
  type ShipPlan,
  type ShipSize,
  TENT,
  WINDOWS,
  windowsByCabin,
  windowUp,
} from '../src/objects/home-ship/plan';
import { addPlate, addPort, portAt } from '../src/objects/home-ship/port';
import { rod } from '../src/objects/home-ship/shapes';
import { Veils } from '../src/objects/home-ship/veils';

const SLOW_MILLISECONDS = 120_000;

function build(values: ParameterValues) {
  const world = { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } };
  const context: BuildContext = {
    surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
    random: createRandom(7),
    nightness: 1,
    footing: 'soil',
  };
  const initial = Object.entries(definition.parameters ?? {}).map(
    ([name, { initial }]) => [name, initial] as const,
  );
  return definition.build(context, { ...Object.fromEntries(initial), ...values });
}

describe('sizes of the ship', () => {
  it.each(SHIP_SIZES)('has a bed and air to breathe for a crew of %s', (size) => {
    expect(bedsOf(size)).toBeGreaterThanOrEqual(size);
    expect(airIn(size) / size).toBeGreaterThan(AIR_PER_PERSON * 0.95);
  });

  it('gives each crew the smallest one with a bed for everybody', () => {
    expect([5, 12, 13, 40, 41, 80, 81, 500].map(shipFor)).toEqual([
      12, 12, 36, 36, 80, 80, 200, 200,
    ]);
  });

  it('has cloth that goes on where the piece below it ends', () => {
    const [large, small] = [COMMONS.large, COMMONS.small];
    expect(large.to).toBeCloseTo(CLOAKS.wide.from);
    expect(small.to).toBeCloseTo(CLOAKS.narrow.from);
    expect(CLOAKS.wide.to).toBeCloseTo(CLOAKS.narrow.from);
  });

  it('keeps its hull and its cabins in place while the load goes and the cloth gets old', () => {
    const placesOf = (unloaded: number, worn: boolean): string[] =>
      shipParts(80, { unloaded, worn }).map(({ at }) => at.join());
    expect(placesOf(1, true)).toEqual(placesOf(0, false));
  });

  it('is mended piece by piece, from the ground up', () => {
    const wornOf = (worn: number): string[] =>
      shipParts(80, { worn }).flatMap(({ id }) => (id.endsWith('-worn') ? [id] : []));
    const [hull, wide, narrow] = ['home-ship-80', 'home-ship-wide', 'home-ship-narrow'].map(
      (id) => `${id}-worn`,
    );
    expect([0, 1 / 3, 2 / 3, 1].map(wornOf)).toEqual([
      [],
      [hull],
      [hull, wide],
      [hull, wide, narrow],
    ]);
  });

  it('puts the load down clear of the ramp and of its own feet', () => {
    for (const size of SHIP_SIZES) {
      const { from, to, crates } = loadingOf(size);
      expect(from[1]).toBe(size === 12 ? 0 : HOLD.floor);
      expect(to[1]).toBe(0);
      for (const [x, , z] of crates) expect(Math.hypot(x - to[0], z - to[2])).toBeGreaterThan(1.4);
    }
  });
});

/** Smallest distance of a line to the cloth of any cloak of a ship. */
function clearance(size: ShipSize, from: Vector3, to: Vector3): number {
  const { towers }: ShipPlan = SHIPS[size];
  const distances = towers.flatMap(({ x, z, ring, common, cloaks }) => {
    const shape =
      size === 12
        ? new Shape(TENT.from, TENT.to, TENT.lobes)
        : new Shape(COMMONS[common].from, CLOAKS[cloaks.at(-1)!].to, 20);
    return Array.from({ length: 201 }, (_, i) => {
      const at = from.clone().lerp(to, i / 200);
      const y = at.y - ring;
      if (y < 0 || y > shape.height) return Infinity;
      const middle = shape.middle(y);
      return Math.hypot(at.x - x - middle.x, at.z - z - middle.z) - shape.radius(y);
    });
  });
  return Math.min(...distances);
}

describe('the windows of the cabins', () => {
  const NAMES = ['wide', 'narrow', 'slim', 'tent'] as const;

  it.each(NAMES)('give each cabin a view, also behind a plate: %s', (name) => {
    for (const isWorn of [false, true])
      for (const cabin of windowsByCabin(name, isWorn)) expect(cabin.length).toBeGreaterThan(0);
  });

  it.each(NAMES)('stand in uneven rows that climb with the cloth: %s', (name) => {
    const { lobes } = name === 'tent' ? TENT : CLOAKS[name];
    for (const row of WINDOWS[name].filter(({ length }) => length > 0)) {
      const ups = row.map((window) => windowUp(lobes, window));
      expect(Math.max(...ups) - Math.min(...ups)).toBeGreaterThan(0.4);
      // Somewhere on each deck, a wide piece of the cloth has none.
      const gaps = row.map(({ lobe }, i) => (row[(i + 1) % row.length]!.lobe - lobe + lobes) % lobes);
      expect(Math.max(...gaps) / Math.min(...gaps)).toBeGreaterThanOrEqual(5 / 3);
    }
  });
});

describe('the frame of a window', () => {
  it('turns its front, its lid, and its reveal to whoever looks at it, or it turns black', () => {
    const { from, to, lobes } = CLOAKS.wide;
    const port = portAt(new Shape(from, to, lobes), { lobe: 0, y: 1.4, width: 0.8, height: 1 });
    const parts = new PartBin();
    addPort(parts, new Veils(), port, { room: 'cabin', veil: 'veil', lid: 0.9 });
    const mesh = parts.mesh('hard', new MeshStandardMaterial({ side: DoubleSide }));
    mesh.updateMatrixWorld(true);
    const normals = mesh.geometry.getAttribute('normal');
    const eye = port.space(0, 0, 5);
    const facing = Array.from({ length: 400 }, (_, i) => {
      const [x, y] = [((i % 20) / 19 - 0.5) * 1.5, (Math.floor(i / 20) / 19 - 0.5) * 1.8];
      const way = port.space(x, y, 0).sub(eye).normalize();
      const [hit] = new Raycaster(eye, way).intersectObject(mesh);
      return hit ? new Vector3().fromBufferAttribute(normals, hit.face!.a).dot(way) : null;
    }).filter((value) => value !== null);
    expect(facing.length).toBeGreaterThan(100);
    expect(Math.max(...facing)).toBeLessThan(0.05);
  });

  it('closes its sleeve all around where a plate stands in for the pane', () => {
    const { from, to, lobes } = CLOAKS.wide;
    const port = portAt(new Shape(from, to, lobes), { lobe: 0, y: 1.4, width: 0.56, height: 0.88 });
    const parts = new PartBin();
    addPlate(parts, port);
    const mesh = parts.mesh('hard', new MeshStandardMaterial({ side: DoubleSide }));
    mesh.updateMatrixWorld(true);
    // Whoever looks from the side sees below the plate, down to where the cloth has its hole.
    for (const eye of [port.space(-3, 0, 1.5), port.space(3, 1, 1.5), port.space(0, -3, 1)])
      for (const x of [-0.25, 0, 0.25])
        for (const y of [-0.4, 0, 0.4]) {
          const way = port.space(x, y, -0.25).sub(eye).normalize();
          expect(new Raycaster(eye, way).intersectObject(mesh)).not.toEqual([]);
        }
  });
});

describe('what the ship tells the page', () => {
  it.each([0, 1, 2, 3])(
    'has windows for its rooms, and a way in that ends on the ground: ship %s',
    async (crew) => {
      const { root, motions } = await build({ crew, piece: PIECES.indexOf('hull') });
      const { rooms, beams, entry, ropes } = describeShip(root);
      const outside = beams.filter(({ isLamp }) => isLamp);
      expect(rooms.flatMap(({ lamps }) => lamps).length + outside.length).toBeLessThanOrEqual(8);
      for (const { mesh, lamps, panes } of rooms) {
        expect(root.getObjectByName(mesh), mesh).toBeDefined();
        expect(lamps.length).toBeGreaterThan(0);
        if (mesh !== 'lock') expect(panes.length).toBeGreaterThan(0);
      }
      // Frames and lids of windows reach half a meter out of the cloth.
      expect(ropes.length).toBeGreaterThan(0);
      for (const { from, to } of ropes)
        expect(clearance(SHIP_SIZES[crew]!, from, to), String(to.toArray())).toBeGreaterThan(0.55);
      expect(entry!.threshold.y).toBeCloseTo(HOLD.floor, 1);
      expect(motions).toHaveProperty('door');
      expect(new Box3().setFromObject(root).min.y).toBeLessThan(0.01);
    },
    SLOW_MILLISECONDS,
  );

  it.each(['wide', 'narrow', 'slim'] as const)(
    'draws a bed for everybody who sleeps there: %s',
    async (name) => {
      const { root } = await build({ piece: PIECES.indexOf(name) });
      root.updateMatrixWorld(true);
      const { from, to, lobes, decks } = CLOAKS[name];
      const shape = new Shape(from, to, lobes);
      let beds = 0;
      decks.forEach((deck, index) => {
        const walls = cabinWalls(lobes, deck, index);
        walls.slice(0, -1).forEach((wall, cabin) => {
          const sides = [wall / lobes, walls[cabin + 1]! / lobes] as const;
          const place = placeIn({
            ...{ shape, from: sides[0], to: sides[1], floor: deck.floor, height: deck.height },
            ...{ room: '', veil: '' },
          });
          // Down along both walls of the cabin: under every bunk is another one, or the floor.
          BUNKS[deck.bunks].forEach((heights, side) => {
            const along = outward(shape.angle(sides[side]!));
            const into = new Vector3(along.z, 0, -along.x).multiplyScalar(side === 0 ? 1 : -1);
            const foot = place(side, 1, 0).addScaledVector(along, -1.3).addScaledVector(into, 0.46);
            for (const height of heights) {
              const start = foot.clone().setY(deck.floor + height + 0.3);
              const down = new Raycaster(start, new Vector3(0, -1, 0), 0, 0.35);
              if (down.intersectObject(root).length > 0) beds += 1;
            }
          });
        });
      });
      expect(beds).toBe(8 * peopleIn('five'));
    },
    SLOW_MILLISECONDS,
  );

  it('ends no two rods in the same place, or the page takes them for one', () => {
    const [foot, head, tip] = [new Vector3(), new Vector3(0, 3, 1), new Vector3(2, 5, 0)];
    const placesOf = (from: Vector3, to: Vector3): string[] => {
      const { position } = rod(from, to, 0.02).attributes;
      return Array.from({ length: position!.count }, (_, i) =>
        new Vector3()
          .fromBufferAttribute(position!, i)
          .toArray()
          .map((x) => x.toFixed(4))
          .join(' '),
      );
    };
    const first = new Set(placesOf(foot, head));
    for (const place of [...placesOf(head, tip), ...placesOf(foot, tip)])
      expect(first.has(place)).toBe(false);
  });

  it.each([
    [36, -2.5],
    [80, 2.55],
  ] as const)(
    'has a wall around the doors of its hold: ship for %s',
    async (size, x) => {
      const { root } = await build({
        crew: SHIP_SIZES.indexOf(size),
        piece: PIECES.indexOf('hull'),
      });
      root.updateMatrixWorld(true);
      const start = new Vector3(SHIPS[size].hold.x + x, HOLD.top - 1, 12);
      const [hit] = new Raycaster(start, new Vector3(0, 0, -1)).intersectObject(root);
      expect(hit!.point.z).toBeCloseTo(HOLD.depth / 2 - HOLD.set, 1);
    },
    SLOW_MILLISECONDS,
  );

  it.each(['wide', 'narrow', 'slim'] as const)(
    'has a window, a lamp, and a place to look out for each cabin: %s',
    async (name) => {
      const { root } = await build({ piece: PIECES.indexOf(name) });
      const { rooms } = describeShip(root);
      expect(rooms).toHaveLength(CLOAKS[name].decks.reduce((sum, { cabins }) => sum + cabins, 0));
      rooms.forEach(({ mesh, lamps, panes, spots }, i) => {
        expect(mesh).toBe(`cabin${i}`);
        expect([lamps.length, spots.length]).toEqual([1, 1]);
        expect(panes.length).toBeGreaterThan(0);
      });
      // Its foot is its origin, and the next piece stands on its upper edge.
      const box = new Box3().setFromObject(root);
      expect(box.min.y).toBeGreaterThan(-0.3);
      expect(box.max.y).toBeGreaterThan(cloakHeight(CLOAKS[name]) - 0.1);
    },
    SLOW_MILLISECONDS,
  );
});
