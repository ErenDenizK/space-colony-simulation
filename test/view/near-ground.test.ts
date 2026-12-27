import { describe, expect, it } from 'vitest';
import { smoothstep } from '../../src/core/math.ts';
import { triangleAt } from '../../src/view/drawn-ground.ts';
import { SETTLED_VERTEX } from '../../src/view/shaders/settled.ts';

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
