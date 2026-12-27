/** Every rope and rail has to be known as a bar, or it breaks into dashes from afar. */

import { Group, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { thinTube } from '../../../buildings/power-kit/plain.ts';
import { rod } from '../../../objects/src/kit/shapes.ts';
import { drawBars, takeBars } from './bars.ts';
import { readObject, type RawMesh } from './raw.ts';

function read(geometry: BufferGeometry): RawMesh {
  const root = new Group();
  root.add(new Mesh(geometry, new MeshStandardMaterial()));
  return readObject(root, { ground: new MeshStandardMaterial(), rooms: {}, lamps: {} });
}

const from = new Vector3(0.04, 2.14, 0);
const to = new Vector3(0.95, 0.085, 0.2);

describe('a thin tube', () => {
  it.each([3, 4, 5, 6, 8, 12])('is a bar with %i sides', (sides) => {
    for (const geometry of [thinTube([from, to], 0.0048, sides), rod(from, to, 0.0048, sides)]) {
      const { bars, rest } = takeBars(read(geometry));
      expect(bars).toHaveLength(1);
      expect(rest.indices).toHaveLength(0);
      const [{ radius, points }] = bars as [(typeof bars)[0]];
      expect(radius).toBeGreaterThan(0.0048 * 0.85);
      expect(radius).toBeLessThan(0.0048 * 1.02);
      const ends = [points[0]!, points.at(-1)!];
      for (const end of [from, to])
        expect(Math.min(...ends.map((p) => p.distanceTo(end)))).toBeLessThan(0.0048);
    }
  });

  it('is still one after it has been drawn anew', () => {
    const { bars } = takeBars(read(thinTube([from, to], 0.0048, 5)));
    expect(takeBars(drawBars(bars, 8, 0.001)).bars).toHaveLength(1);
  });
});
