/** What ropes, castings, and things at the edge of a raft must keep to, whatever they look like. */
import { type BufferGeometry, Color, Material, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DECK_HEIGHT, RAIL_HEIGHT, RAIL_INSET } from '../../src/view/objects/rafts';
import { createRandom } from '../src/kit/random';
import {
  atEdge,
  castBeam,
  chafeGuard,
  coil,
  fender,
  fenderGirth,
  heap,
  RAFT,
  seaworn,
  tube,
  wetUpTo,
} from '../src/kit/sea';
import { PartBin } from '../src/kit/shapes';
import { restsAt } from '../src/objects/raft-edge/fenders';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

const cornersOf = (geometry: BufferGeometry): { at: Vector3; normal: Vector3 }[] => {
  const { position, normal } = geometry.attributes;
  return Array.from({ length: position!.count }, (_, i) => ({
    at: new Vector3().fromBufferAttribute(position!, i),
    normal: new Vector3().fromBufferAttribute(normal!, i),
  }));
};

/** Cubic meters inside of a closed part. Less than nothing if it is inside out. */
function volumeOf(geometry: BufferGeometry): number {
  const position = geometry.attributes.position!;
  const { index } = geometry;
  const corner = (i: number): Vector3 =>
    new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i);
  const count = index?.count ?? position.count;
  let volume = 0;
  for (let i = 0; i < count; i += 3)
    volume += corner(i).dot(corner(i + 1).cross(corner(i + 2))) / 6;
  return volume;
}

const meshOf = (group: string, fill: (parts: PartBin) => void): BufferGeometry => {
  const parts = new PartBin();
  fill(parts);
  return parts.mesh(group, new Material()).geometry;
};

/** Least distance between two places of a rope that are not neighbors along it. */
function nearest(path: readonly Vector3[], radius: number): number {
  let least = Infinity;
  for (let i = 0; i < path.length; i += 1) {
    let along = 0;
    for (let j = i + 1; j < path.length; j += 1) {
      along += path[j]!.distanceTo(path[j - 1]!);
      if (along > 8 * radius) least = Math.min(least, path[i]!.distanceTo(path[j]!));
    }
  }
  return least;
}

describe('the raft of the kit', () => {
  it('has the sizes of the raft in the page', () => {
    expect(RAFT.deck).toBe(DECK_HEIGHT);
    expect(RAFT.rail.top).toBe(RAIL_HEIGHT);
    expect(RAFT.rail.z).toBe(-RAIL_INSET);
  });
});

describe('ropes on a deck', () => {
  const radius = 0.02;
  const lines = {
    coil: (seed: number) =>
      coil({ center: v3(0, 0, 0), reach: 0.3, radius, turns: 6.5 }, createRandom(seed)),
    heap: (seed: number) =>
      heap({ center: v3(0, 0, 0), reach: 0.36, radius, loops: 4 }, createRandom(seed)),
  };
  it.each(['coil', 'heap'] as const)('lie on each other and never cut through: %s', (kind) => {
    for (let seed = 1; seed < 6; seed += 1) {
      const line = lines[kind](seed);
      expect(Math.min(...line.map(({ y }) => y))).toBeCloseTo(radius, 5);
      expect(nearest(line, radius)).toBeGreaterThan(1.6 * radius);
    }
  });
});

describe('parts at sea', () => {
  it('face outward', () => {
    const path = [v3(0, 0, 0), v3(0.1, -0.3, 0.1), v3(0.5, -0.5, 0)];
    expect(volumeOf(tube(path, 0.03, 8))).toBeGreaterThan(0);
    const up = v3(0, 0, 1);
    for (const to of [v3(0, -1, 0), v3(1, 0, 0), v3(-0.4, 0.2, 0.3)])
      expect(volumeOf(castBeam(v3(0, 0, 0), to, { width: 0.05, height: 0.1, up }))).toBeGreaterThan(
        0,
      );
    const hung = { top: v3(0, 0, 0), length: 1, radius: 0.3 };
    const body = meshOf('rope', (parts) => fender(parts, hung, atEdge(), new Color(1, 1, 1)));
    expect(volumeOf(body)).toBeGreaterThan(0.1);
  });

  it('wind cloth around a rope with its right side out', () => {
    const line = Array.from({ length: 8 }, (_, i) => v3(0, 0, i * 0.04));
    const cloth = meshOf('cloth', (parts) => chafeGuard(parts, line, { radius: 0.02 }));
    const inward = cornersOf(cloth).filter(({ at, normal }) => at.setZ(0).dot(normal) < 0);
    expect(inward).toHaveLength(0);
  });

  it('are dark where they never dry and pale just above', () => {
    const place = atEdge(0.7);
    const paint = seaworn(new Color(0.4, 0.4, 0.4), place, { chalks: true });
    if (typeof paint !== 'function') throw new Error('It must depend on the place.');
    const at = (y: number): number => paint(v3(0, y, 0), v3(1, 0, 0), 0).g;
    const line = wetUpTo(place);
    expect(at(line - 0.8)).toBeLessThan(at(line + 1.8));
    expect(at(line + 0.1)).toBeGreaterThan(at(line + 1.8));
  });
});

describe('a fender', () => {
  it.each([
    [-0.32, 1.06, 0.29],
    [-0.17, 0.92, 0.25],
    [-1.2, 1, 0.3],
  ])('that hangs from %f m touches the raft and nothing more', (top, length, radius) => {
    const { beam, pipe } = RAFT;
    const z = restsAt(top, length, radius);
    let room = Infinity;
    for (let i = 0; i <= 400; i += 1) {
      const y = top - (i / 400) * length;
      const back = z - radius * fenderGirth(i / 400);
      if (y > beam.bottom) room = Math.min(room, back);
      const off = Math.abs(y - pipe.y);
      if (off < pipe.radius)
        room = Math.min(room, back - pipe.z - Math.sqrt(pipe.radius ** 2 - off ** 2));
    }
    expect(room).toBeGreaterThan(-0.004);
    expect(room).toBeLessThan(0.012);
  });
});
