import { BufferAttribute, BufferGeometry } from 'three';

export type Point3 = readonly [x: number, y: number, z: number];

/** Collects vertices, tones, and triangles; the parts written in one strip share smooth normals. */
export class MeshWriter {
  private readonly positions: number[] = [];
  private readonly tones: number[] = [];
  /** Extra color factor for what is written next, for example a cooler underside. */
  tint: Point3 = [1, 1, 1];
  private readonly indices: number[] = [];

  /** `tone` multiplies the material color. Darker layers hold more raw ground and lean to red. */
  vertex(point: Point3, tone = 1): number {
    this.positions.push(point[0], point[1], point[2]);
    const [red, green, blue] = this.tint;
    this.tones.push(tone ** 0.65 * red, tone * green, tone ** 1.3 * blue);
    return this.positions.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  /** Two triangles for corners given counterclockwise as seen from outside. */
  quad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  /**
   * A grid of rows of equal length. Seen from outside, rows run upward and points run to the right;
   * pass `flip` when they run to the left.
   */
  strip(rows: readonly (readonly Point3[])[], tone: number | number[] = 1, flip = false): void {
    const columns = rows[0]?.length ?? 0;
    const first = this.positions.length / 3;
    rows.forEach((row, r) => {
      for (const point of row) this.vertex(point, typeof tone === 'number' ? tone : tone[r]);
    });
    for (let r = 0; r + 1 < rows.length; r += 1) {
      for (let c = 0; c + 1 < columns; c += 1) {
        const a = first + r * columns + c;
        const d = a + columns;
        if (flip) this.quad(a + 1, a, d, d + 1);
        else this.quad(a, a + 1, d + 1, d);
      }
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.tones), 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}
