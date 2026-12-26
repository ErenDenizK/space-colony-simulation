import { RawShaderMaterial, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { smoothstep } from '../../src/core/math.ts';
import { NEAR_STEP } from '../../src/view/ground-map.ts';
import { NearGround, triangleAt } from '../../src/view/near-ground.ts';
import { SETTLED_VERTEX } from '../../src/view/shaders/settled.ts';
import { QUALITIES } from '../../src/view/stage.ts';
import type { TerrainMeshData } from '../../src/view/terrain-mesh.ts';

/** Half the width of the finer mesh, about as in `stage.ts`, in meters. */
const HALF = 32;

/** The margin inside of the border where corners do not sink yet, as the shader has it. */
const [, least, steps] =
  /nearMargin\(vec2 at\) \{ return max\(([\d.]+), ([\d.]+) \* length\(at\) \* uGroundStep\)/.exec(
    SETTLED_VERTEX,
  )!;
/** How far inside that margin the ways of the finer mesh end, and in what width, in meters. */
const [, early] = /ends = uNearGround\.z - nearMargin\(at\) - ([\d.]+);/.exec(SETTLED_VERTEX)!;
const [, fade] = /smoothstep\(ends - ([\d.]+), ends, edge\)/.exec(SETTLED_VERTEX)!;

const marginAt = (x: number, z: number, ratio: number): number =>
  Math.max(Number(least), Number(steps) * Math.hypot(x, z) * ratio);

/** Rings and the turn of each corner, as `buildTerrainMesh` lays them. */
function meshOf(segments: number) {
  const ratio = (2 * Math.PI) / segments;
  const list = [2];
  while (list.at(-1)! < 1100) list.push(list.at(-1)! + Math.max(list.at(-1)! * ratio, 2));
  const rings = Float64Array.from(list);
  const sinks = (corner: number, x: number, z: number): boolean => {
    const ring = Math.floor((corner - 1) / segments);
    // Every other ring is turned by half a step.
    const turn = ((((corner - 1) % segments) + (ring % 2) / 2) / segments) * 2 * Math.PI;
    const [cx, cz] = [Math.cos(turn) * rings[ring]!, Math.sin(turn) * rings[ring]!];
    return Math.max(Math.abs(cx - x), Math.abs(cz - z)) < HALF - marginAt(cx, cz, ratio);
  };
  return { ratio, rings, sinks };
}

/** Hills around a town, with all that each corner knows. */
function hills(segments: number): TerrainMeshData {
  const { rings } = meshOf(segments);
  const count = 1 + rings.length * segments;
  const positions = new Float32Array(count * 3);
  for (let corner = 1; corner < count; corner += 1) {
    const ring = Math.floor((corner - 1) / segments);
    const turn = ((((corner - 1) % segments) + (ring % 2) / 2) / segments) * 2 * Math.PI;
    const [x, z] = [Math.cos(turn) * rings[ring]!, Math.sin(turn) * rings[ring]!];
    positions.set([x, 9 * Math.sin(x / 21) * Math.cos(z / 17), z], corner * 3);
  }
  const mixed = (size: number, most: number): number[] =>
    Array.from({ length: count * size }, (_, i) => (i * 7919) % most);
  return {
    segments,
    positions,
    normals: Int16Array.from(mixed(3, 32_767)),
    ground: Uint8Array.from(mixed(4, 255)),
    cover: Uint8Array.from(mixed(4, 251)),
    sea: Float32Array.from(mixed(1, 97)),
    holes: Float32Array.from(mixed(1, 13)),
    indices: new Uint32Array(),
    patches: [],
    blocks: [],
  };
}

describe('the finer mesh around the eye', () => {
  it('is the same after a walk as if it had been laid there', () => {
    const land = hills(180);
    const material = new RawShaderMaterial();
    const laid = (places: readonly [number, number][]): NearGround => {
      const patch = new NearGround(HALF, 1 / 3);
      patch.setGround(land, material);
      for (const [x, z] of places) patch.show(x, z);
      return patch;
    };
    const walk: [number, number][] = [
      [40, 80],
      [44, 80],
      [48, 76],
      [40, 88],
      [40, 60],
      [140, 60],
      [128, 64],
    ];
    for (const steps of [2, 3, 4, 5, 6, 7]) {
      const [walked, fresh] = [laid(walk.slice(0, steps)), laid([walk[steps - 1]!])].map(
        ({ mesh: { geometry } }) => geometry,
      );
      for (const name of Object.keys(fresh!.attributes))
        expect((walked!.getAttribute(name) as BufferAttribute).array).toEqual(
          (fresh!.getAttribute(name) as BufferAttribute).array,
        );
      expect(walked!.boundingSphere).toEqual(fresh!.boundingSphere);
    }
  });

  it.each(Object.values(QUALITIES))('stays on its grid at $name quality', ({ nearStep }) => {
    // The diagonals alternate, so an odd number would turn each of them.
    expect((NEAR_STEP / nearStep) % 2).toBeCloseTo(0, 9);
  });
});

describe('the mesh of the planet below the finer one', () => {
  // As many corners per ring as `QUALITIES` has.
  const segmentsOf = [360, 560, 768];

  it.each(segmentsOf)('opens no trench beside it with %i corners in a ring', (segments) => {
    const { rings, sinks } = meshOf(segments);
    let sunken = 0;
    let trenches = 0;
    for (const far of [100, 250, 400, 850])
      for (let k = 0; k < 6; k += 1) {
        const [x, z] = [Math.cos(k) * far, Math.sin(k) * far];
        const corners = (dx: number, dz: number): number =>
          triangleAt(x + dx, z + dz, segments, rings)
            .slice(0, 3)
            .filter((corner) => sinks(corner, x, z)).length;
        for (let s = -HALF; s <= HALF; s += 0.5)
          for (const out of [-HALF - 0.01, HALF + 0.01])
            trenches += corners(s, out) + corners(out, s);
        sunken += corners(0, 0);
      }
    expect(trenches).toBe(0);
    // It still goes out of the way.
    expect(sunken).toBe(4 * 6 * 3);
  });

  it.each(segmentsOf)('never lies over a way with %i corners in a ring', (segments) => {
    const { ratio, rings, sinks } = meshOf(segments);
    // Deeper than any way that feet wear into the ground.
    const deep = 0.5;
    let above = 0;
    for (const far of [100, 170, 250, 400])
      for (let k = 0; k < 6; k += 1) {
        const [x, z] = [Math.cos(k) * far, Math.sin(k) * far];
        for (let dx = -HALF; dx <= HALF; dx += 0.7)
          for (let dz = -HALF; dz <= HALF; dz += 0.7) {
            const [a, b, c, u, v, w] = triangleAt(x + dx, z + dz, segments, rings);
            const sunk = (corner: number): number => (sinks(corner, x, z) ? 3 : 0);
            const coarse = -(sunk(a) * u + sunk(b) * v + sunk(c) * w);
            const ends = HALF - marginAt(x + dx, z + dz, ratio) - Number(early);
            const edge = Math.max(Math.abs(dx), Math.abs(dz));
            const way = -deep * (1 - smoothstep(ends - Number(fade), ends, edge));
            above = Math.max(above, coarse - way);
          }
      }
    expect(above).toBeLessThan(0.02);
  });
});
