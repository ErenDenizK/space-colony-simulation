import { BufferAttribute, BufferGeometry } from 'three';

export type Point3 = readonly [x: number, y: number, z: number];

/** Collects vertices, tones, and triangles; the parts written in one strip share smooth normals. */
export class MeshWriter {
  private readonly positions: number[] = [];
  private readonly tones: number[] = [];
  /** Extra color factor for what is written next, for example a cooler underside. */
  tint: Point3 = [1, 1, 1];
  private readonly indices: number[] = [];
  private readonly glows: number[] = [];
  /** Ice lets lamp light through, soil does not. Then `glow` lies in the texture coordinates. */
  constructor(private readonly glowing = false) {}

  /** `tone` multiplies the material color. Darker layers hold more raw ground and lean to red. */
  vertex(point: Point3, tone = 1, glow = 0): number {
    this.positions.push(point[0], point[1], point[2]);
    this.glows.push(glow, 0.5);
    const [red, green, blue] = this.tint;
    // Darker ice is deeper ice, and leans to blue.
    const [warm, cold] = this.glowing ? [1.45, 0.7] : [0.65, 1.3];
    this.tones.push(tone ** warm * red, tone * green, tone ** cold * blue);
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
  strip(
    rows: readonly (readonly Point3[])[],
    tone: number | number[] = 1,
    flip = false,
    glows?: readonly number[],
    /** Share of `glows` that each row has. */
    clear?: readonly number[],
  ): void {
    const columns = rows[0]?.length ?? 0;
    const first = this.positions.length / 3;
    rows.forEach((row, r) => {
      row.forEach((point, c) =>
        this.vertex(
          point,
          typeof tone === 'number' ? tone : tone[r],
          (glows?.[c] ?? 0) * (clear?.[r] ?? 1),
        ),
      );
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
    if (this.glowing)
      geometry.setAttribute('uv', new BufferAttribute(new Float32Array(this.glows), 2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}
