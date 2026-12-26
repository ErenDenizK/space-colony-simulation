import { BufferAttribute, BufferGeometry } from 'three';

/** Colors of ice full of small bubbles, and of ice that one looks deep into. */
const MILKY = [0.3, 0.55, 0.65] as const;
const CLEAR = [0.07, 0.27, 0.37] as const;

export type Point3 = readonly [x: number, y: number, z: number];

/** Where on its wall each corner was laid, so that a wall can be wound once more. In `userData.laid`. */
export interface Laid {
  /** Names of the walls. */
  walls: string[];
  /** For each corner: number of its wall, or -1, its course, and its distance along the line. */
  wall: number[];
  course: number[];
  along: number[];
}

/** Collects vertices, tones, and triangles; the parts written in one strip share smooth normals. */
export class MeshWriter {
  private readonly positions: number[] = [];
  private readonly tones: number[] = [];
  /** Extra color factor for what is written next, for example a cooler underside. */
  tint: Point3 = [1, 1, 1];
  /** What the printer lays now, and how far along its line the columns of the next strip stand. */
  laying?: { wall: string; course: number; along: readonly number[] };
  private readonly laid: Laid = { walls: [], wall: [], course: [], along: [] };
  private readonly indices: number[] = [];
  private readonly glows: number[] = [];
  /** Corners on the rims of strips, by the name of the joint that they belong to. */
  private readonly rims = new Map<string, number[][]>();
  /** Ice lets lamp light through, soil does not. Then `glow` lies in the texture coordinates. */
  constructor(private readonly glowing = false) {}

  /**
   * `tone` multiplies the material color. Darker layers hold more raw ground and lean to red. Ice is
   * milky in the middle of a coil, where it froze last and kept its air, and clear at its rim.
   */
  vertex(point: Point3, tone = 1, glow = 0, clear = 0.4): number {
    this.positions.push(point[0], point[1], point[2]);
    this.glows.push(glow, 0.5);
    const [red, green, blue] = this.tint;
    if (this.glowing) {
      const mixed = (i: 0 | 1 | 2): number => MILKY[i] + (CLEAR[i] - MILKY[i]) * clear;
      this.tones.push(tone ** 1.4 * mixed(0), tone * mixed(1), tone ** 0.7 * mixed(2));
    } else this.tones.push(tone ** 0.65 * red, tone * green, tone ** 1.3 * blue);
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
    /** How clear the ice of each row is, and so its share of `glows`. */
    clear?: readonly number[],
    /** Names of the joints below the first row and above the last. See `closeJoints`. */
    joints?: readonly [string, string],
  ): void {
    const columns = rows[0]?.length ?? 0;
    const first = this.positions.length / 3;
    rows.forEach((row, r) => {
      row.forEach((point, c) => {
        this.vertex(
          point,
          typeof tone === 'number' ? tone : tone[r],
          (glows?.[c] ?? 0) * (clear ? 0.35 + 0.65 * clear[r]! : 1),
          clear?.[r],
        );
        this.note(c);
      });
    });
    joints?.forEach((name, i) => {
      const start = first + (i === 0 ? 0 : (rows.length - 1) * columns);
      const rim = Array.from({ length: columns }, (_, c) => start + c);
      this.rims.set(name, [...(this.rims.get(name) ?? []), rim]);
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

  private note(column: number): void {
    if (!this.laying) return;
    const { wall, course, along } = this.laying;
    const { walls } = this.laid;
    if (walls.at(-1) !== wall) walls.push(wall);
    this.laid.wall.push(walls.length - 1);
    this.laid.course.push(course);
    this.laid.along.push(along[column] ?? 0);
  }

  /**
   * Lets strips that meet at a joint share their corners exactly. Else each of them would be made
   * plainer on its own from afar, and the wall would tear open between them.
   */
  closeJoints(withinMeters: number): void {
    const { positions } = this;
    const at = (corner: number, axis: number): number => positions[corner * 3 + axis]!;
    for (const strips of this.rims.values())
      strips.forEach((rim, i) => {
        const others = strips.slice(i + 1).flat();
        for (const corner of rim) {
          let nearest = -1;
          let least = withinMeters;
          for (const other of others) {
            const away = Math.hypot(
              at(other, 0) - at(corner, 0),
              at(other, 1) - at(corner, 1),
              at(other, 2) - at(corner, 2),
            );
            if (away < least) [nearest, least] = [other, away];
          }
          if (nearest < 0) continue;
          for (let axis = 0; axis < 3; axis += 1) {
            const middle = (at(corner, axis) + at(nearest, axis)) / 2;
            positions[corner * 3 + axis] = middle;
            positions[nearest * 3 + axis] = middle;
          }
        }
      });
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.tones), 3));
    if (this.glowing)
      geometry.setAttribute('uv', new BufferAttribute(new Float32Array(this.glows), 2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    if (this.laid.walls.length > 0) geometry.userData.laid = this.laid;
    return geometry;
  }
}
