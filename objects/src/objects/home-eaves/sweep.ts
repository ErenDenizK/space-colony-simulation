import { Vector2, Vector3 } from 'three';
import { clamp01, lerp } from '../../kit/shapes';

const SAMPLES = 60;

/**
 * The surface of a roof: a section in z and y that changes along x. `s` runs from 0 at the front
 * eave to 1 at the back, in equal lengths. Everything on, in, and under a roof is placed with it.
 */
export class Sweep {
  private readonly tables = new Map<number, Vector2[]>();

  constructor(
    private readonly sectionAt: (x: number) => readonly (readonly [z: number, y: number])[],
    /** The roof ends this far to both sides. */
    readonly reach: number,
  ) {}

  private table(x: number): Vector2[] {
    const key = Math.round(x * 2000);
    const known = this.tables.get(key);
    if (known) return known;
    const points = this.sectionAt(x).map(([z, y]) => new Vector2(z, y));
    const first = points[0]!.clone().multiplyScalar(2).sub(points[1]!);
    const last = points.at(-1)!.clone().multiplyScalar(2).sub(points.at(-2)!);
    const all = [first, ...points, last];
    const dense: Vector2[] = [];
    // Catmull-Rom: the curve passes through every point of the section.
    for (let i = 1; i + 2 < all.length; i += 1)
      for (let k = 0; k < 12; k += 1) {
        const t = k / 12;
        const [a, b, c, d] = [all[i - 1]!, all[i]!, all[i + 1]!, all[i + 2]!];
        const mix = (p: number, q: number, r: number, w: number): number =>
          0.5 *
          (2 * q +
            (r - p) * t +
            (2 * p - 5 * q + 4 * r - w) * t * t +
            (3 * q - p - 3 * r + w) * t ** 3);
        dense.push(new Vector2(mix(a.x, b.x, c.x, d.x), mix(a.y, b.y, c.y, d.y)));
      }
    dense.push(points.at(-1)!.clone());
    const lengths = [0];
    for (let i = 1; i < dense.length; i += 1)
      lengths.push(lengths[i - 1]! + dense[i]!.distanceTo(dense[i - 1]!));
    const total = lengths.at(-1)!;
    let k = 0;
    const even = Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const want = (total * i) / SAMPLES;
      while (k + 2 < lengths.length && lengths[k + 1]! < want) k += 1;
      const share = (want - lengths[k]!) / (lengths[k + 1]! - lengths[k]!);
      return dense[k]!.clone().lerp(dense[k + 1]!, clamp01(share));
    });
    this.tables.set(key, even);
    return even;
  }

  lengthAt(x: number): number {
    const table = this.table(x);
    return table.reduce((sum, p, i) => (i ? sum + p.distanceTo(table[i - 1]!) : 0), 0);
  }

  /** A point on the surface. Beyond its edges it goes straight on. */
  on(x: number, s: number): Vector3 {
    const table = this.table(x);
    const i = Math.min(SAMPLES - 1, Math.max(0, Math.floor(s * SAMPLES)));
    const share = s * SAMPLES - i;
    const [a, b] = [table[i]!, table[i + 1]!];
    return new Vector3(x, lerp(a.y, b.y, share), lerp(a.x, b.x, share));
  }

  normal(x: number, s: number): Vector3 {
    const along = this.on(x + 0.05, s).sub(this.on(x - 0.05, s));
    const [low, high] = [Math.max(0, s - 0.012), Math.min(1, s + 0.012)];
    return along.cross(this.on(x, high).sub(this.on(x, low))).normalize();
  }

  /** A point this far outside the surface, or inside if negative. */
  at(x: number, s: number, lift = 0): Vector3 {
    return this.on(x, s).addScaledVector(this.normal(x, s), lift);
  }

  /** The share at which the section passes a given depth. */
  shareAtZ(x: number, z: number): number {
    const table = this.table(x);
    let i = 0;
    while (i + 2 < table.length && table[i + 1]!.x > z) i += 1;
    const [a, b] = [table[i]!, table[i + 1]!];
    return (i + clamp01((a.x - z) / Math.max(1e-6, a.x - b.x))) / SAMPLES;
  }

  /** Height of a surface that lies `lift` outside, above a place on the ground. */
  heightAt(x: number, z: number, lift = 0): number {
    let s = this.shareAtZ(x, z);
    // The lifted point moves along z as well, so a few steps find the right foot.
    for (let step = 0; step < 3; step += 1)
      s = clamp01(this.shareAtZ(x, z - (this.at(x, s, lift).z - this.on(x, s).z)));
    return this.at(x, s, lift).y;
  }

  /** Share of the ridge or crest. */
  crestAt(x: number): number {
    const table = this.table(x);
    return table.reduce((best, p, i) => (p.y > table[best]!.y ? i : best), 0) / SAMPLES;
  }

  /** Depth at which the back of the roof, `lift` outside, comes down to a height. */
  depthAt(x: number, y: number, lift = 0): number {
    let s = this.crestAt(x);
    while (s < 1 && this.at(x, s, lift).y > y) s += 1 / (SAMPLES * 2);
    return this.at(x, s, lift).z;
  }
}
