import { describe, expect, it } from 'vitest';
import { triangleAt } from '../../src/view/near-ground.ts';
import { SETTLED_VERTEX } from '../../src/view/shaders/settled.ts';

/** Half the width of the finer mesh, about as in `stage.ts`, in meters. */
const HALF = 32;

/** The margin inside of the border where corners do not sink yet, as the shader has it. */
const [, least, steps] = /margin = max\(([\d.]+), ([\d.]+) \* length\(at\) \* uGroundStep\)/.exec(
  SETTLED_VERTEX,
)!;

describe('the mesh of the planet below the finer one', () => {
  // As many corners per ring as `QUALITIES` has.
  it.each([360, 560, 768])('opens no trench beside it with %i corners in a ring', (segments) => {
    const ratio = (2 * Math.PI) / segments;
    const list = [2];
    while (list.at(-1)! < 1100) list.push(list.at(-1)! + Math.max(list.at(-1)! * ratio, 2));
    const rings = Float64Array.from(list);
    const sinks = (corner: number, x: number, z: number): boolean => {
      const ring = Math.floor((corner - 1) / segments);
      // Every other ring is turned by half a step.
      const turn = ((((corner - 1) % segments) + (ring % 2) / 2) / segments) * 2 * Math.PI;
      const [cx, cz] = [Math.cos(turn) * rings[ring]!, Math.sin(turn) * rings[ring]!];
      const margin = Math.max(Number(least), Number(steps) * Math.hypot(cx, cz) * ratio);
      return Math.max(Math.abs(cx - x), Math.abs(cz - z)) < HALF - margin;
    };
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
});
