import { type BufferGeometry, Color, Matrix4, SphereGeometry, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  type Paint,
  type PartBin,
  place,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
} from '../../kit/shapes';

export const from = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Bamboo and reed from the beds of the greenhouses. */
export const BAMBOO = new Color(0xc9a86a);
export const REED = new Color(0xb79a62);
export const BIRCH = blend(PALETTE.wood, PALETTE.linen, 0.28);

type Triple = [number, number, number];

/**
 * Things in one room. Its space starts on the floor below the middle of the window: x to the right,
 * y up, z out of the window, so everything in the room has a negative z.
 */
export class Furnisher {
  constructor(
    private readonly parts: PartBin,
    readonly origin: Vector3,
    private readonly group = 'room',
    /** Stands in a wall that looks another way: its own right and out instead of x and z. */
    private readonly frame?: { origin: Vector3; right: Vector3; out: Vector3 },
  ) {}

  add(geometry: BufferGeometry, paint: Paint, group = this.group): this {
    const { x, y, z } = this.origin;
    geometry.translate(x, y, z);
    if (this.frame) {
      const { origin, right, out } = this.frame;
      geometry.applyMatrix4(
        new Matrix4().makeBasis(right, new Vector3(0, 1, 0), out).setPosition(origin),
      );
    }
    this.parts.add(group, geometry, paint);
    return this;
  }

  box(
    size: Triple,
    center: Triple,
    color: Color,
    radius = 0.012,
    rotation: Triple = [0, 0, 0],
    segments = 1,
  ): this {
    return this.add(softBox(size, center, radius, rotation, segments), color);
  }

  bar(a: Triple, b: Triple, radius: number, color: Color, sides = 8): this {
    return this.add(rod(from(...a), from(...b), radius, sides), color);
  }

  turned(
    outline: readonly (readonly [number, number])[],
    at: Triple,
    color: Color,
    sides = 18,
    group = this.group,
    rotation: Triple = [0, 0, 0],
  ): this {
    return this.add(place(turned(outline, [0, 0, 0], sides), at, rotation), color, group);
  }

  /** A bamboo pole with its knots. */
  pole(a: Triple, b: Triple, radius: number, color: Color = BAMBOO): this {
    const [start, end] = [from(...a), from(...b)];
    const length = start.distanceTo(end);
    const knots = Math.max(1, Math.round(length / 0.32));
    const path: Vector3[] = [];
    const sizes: number[] = [];
    for (let i = 0; i <= knots; i += 1)
      for (const [d, r] of [
        [-0.012, 1],
        [0, 1.16],
        [0.012, 1],
      ] as const) {
        const t = i / knots + (i === 0 || i === knots ? 0 : d / length);
        path.push(
          start
            .clone()
            .lerp(
              end,
              Math.min(
                1,
                Math.max(
                  0,
                  i === knots && d > 0
                    ? 1.0001
                    : t + (i === 0 ? (d + 0.012) / length : i === knots ? (d - 0.012) / length : 0),
                ),
              ),
            ),
        );
        sizes.push(radius * (i === 0 || i === knots ? 1 : r));
      }
    this.add(
      rope(path, (t) => sizes[Math.round(t * (path.length - 1))]!, 8),
      color,
    );
    // The ends are cut flat.
    for (const [p, q] of [
      [start, end],
      [end, start],
    ] as const) {
      const out = p.clone().sub(q).normalize();
      this.add(rod(p.clone(), p.clone().addScaledVector(out, 0.002), radius, 8), shade(color, 0.8));
    }
    return this;
  }

  pot(at: Triple, radius: number, height: number, color: Color): this {
    return this.turned(
      [
        [radius * 0.68, 0],
        [radius * 0.92, height * 0.8],
        [radius * 1.05, height * 0.8],
        [radius * 1.05, height],
        [radius * 0.9, height],
        [radius * 0.86, height * 0.86],
      ],
      at,
      color,
    );
  }

  /** A vessel of the wheel: a round belly, a narrow neck, and a lip. */
  jug(at: Triple, radius: number, height: number, color: Color, neck = 0.45): this {
    const outline = Array.from({ length: 11 }, (_, i): [number, number] => {
      const v = i / 10;
      const belly = Math.sin(Math.PI * Math.min(1, 0.16 + v * 0.8)) ** 0.8;
      return [
        radius * (v > 0.82 ? lerp(neck, neck * 1.25, (v - 0.82) / 0.18) : Math.max(neck, belly)),
        height * v,
      ];
    });
    return this.turned(
      [...outline, [radius * neck, height * 0.98], [radius * neck * 0.8, height * 0.8]],
      at,
      color,
      20,
    );
  }

  bowl(at: Triple, radius: number, height: number, color: Color): this {
    return this.turned(
      [
        [radius * 0.4, 0],
        [radius * 0.42, height * 0.12],
        [radius * 0.78, height * 0.45],
        [radius, height],
        [radius * 0.94, height],
        [radius * 0.7, height * 0.5],
        [radius * 0.2, height * 0.22],
      ],
      at,
      color,
      22,
    );
  }

  mug(at: Triple, color: Color, hasHandle = true): this {
    const [x, y, z] = at;
    this.turned(
      [
        [0.03, 0],
        [0.037, 0.008],
        [0.039, 0.082],
        [0.034, 0.082],
        [0.031, 0.02],
      ],
      at,
      color,
      14,
    );
    if (!hasHandle) return this;
    const handle = Array.from({ length: 7 }, (_, i) => {
      const angle = -Math.PI / 2 + (i / 6) * Math.PI;
      return from(x + 0.036 + Math.cos(angle) * 0.026, y + 0.045 + Math.sin(angle) * 0.026, z);
    });
    return this.add(rope(handle, 0.005, 5), color);
  }

  fruit(at: Triple, radius: number, color: Color): this {
    return this.add(new SphereGeometry(radius, 12, 9).translate(...at), color);
  }

  cushion(size: Triple, center: Triple, color: Color, rotation: Triple = [0, 0, 0]): this {
    const [width, height, depth] = size;
    const outline = roundedRectangle(width, depth, Math.min(width, depth) * 0.26, 4, 3);
    const rings = 5;
    const at = (ring: number, index: number, face: 1 | -1): Vector3 => {
      const v = ring / rings;
      const reach = Math.sin((v * Math.PI) / 2);
      const p = outline[index % outline.length]!;
      const [x, z] = [p.x * reach, p.y * reach];
      const dent =
        face === 1 ? 0.3 * Math.exp(-(((x / width) * 4) ** 2 + ((z / depth) * 3.4) ** 2)) : 0;
      return from(x, (face * height * Math.cos((v * Math.PI) / 2) ** 0.72 * (1 - dent)) / 2, z);
    };
    const row = (ring: number, face: 1 | -1): Vector3[] => outline.map((_, i) => at(ring, i, face));
    const rows = [
      ...Array.from({ length: rings + 1 }, (_, ring) => row(ring, 1)),
      ...Array.from({ length: rings }, (_, ring) => row(rings - 1 - ring, -1)),
    ];
    this.add(place(orientOutward(gridSurface(rows, { closed: true })), center, rotation), color);
    return this.add(
      place(rope(row(rings, 1), 0.006, 4, true), center, rotation),
      shade(color, 0.82),
    );
  }

  /** A woven mat with bands across it. */
  mat(size: [number, number], at: Triple, colors: readonly Color[], turn = 0): this {
    const [width, depth] = size;
    const count = colors.length;
    colors.forEach((color, i) => {
      const x = -width / 2 + (width * (i + 0.5)) / count;
      const c = from(x, 0.008, 0).applyAxisAngle(from(0, 1, 0), turn);
      this.box(
        [width / count + 0.001, 0.014, depth],
        [at[0] + c.x, at[1] + c.y, at[2] + c.z],
        color,
        0.004,
        [0, turn, 0],
      );
    });
    return this;
  }

  /** Cloth that hangs over an edge or from a rail, in folds that open toward the hem. */
  drape(a: Triple, b: Triple, drop: number, folds: number, depth: number, color: Color): this {
    const [start, end] = [from(...a), from(...b)];
    const along = end.clone().sub(start);
    const out = along
      .clone()
      .cross(from(0, 1, 0))
      .normalize();
    const columns = Math.max(14, folds * 7);
    const face = (behind: number): Vector3[][] =>
      Array.from({ length: 7 }, (_, r) =>
        Array.from({ length: columns + 1 }, (_c, c) => {
          const [u, v] = [c / columns, r / 6];
          const wave = Math.sin(u * folds * Math.PI * 2 + Math.sin(u * 7) * 0.8);
          return start
            .clone()
            .addScaledVector(along, u)
            .addScaledVector(out, wave * depth * (0.35 + 0.65 * v) - behind)
            .add(from(0, -drop * v - 0.012 * wave * v, 0));
        }),
      );
    this.add(gridSurface(face(0)), color);
    return this.add(gridSurface(face(0.004), { flip: true }), color);
  }

  book(at: Triple, size: Triple, color: Color, turn: Triple = [0, 0, 0]): this {
    return this.box(size, at, color, 0.004, turn);
  }

  /** Leaves are curved strips with a folded middle, on thin stems. */
  plant(
    at: Triple,
    options: {
      leaves: number;
      height: number;
      reach: number;
      width: number;
      droop: number;
      seed: number;
      color?: Color;
    },
  ): this {
    const { leaves, height, reach, width, droop, seed, color = PALETTE.leaf } = options;
    const root = from(...at);
    for (let leaf = 0; leaf < leaves; leaf += 1) {
      const share = leaf / leaves;
      const angle = leaf * 2.4 + seed;
      const rise = height * (0.45 + 0.6 * ((share * 7.3 + seed) % 1));
      const outward = from(Math.cos(angle), 0, Math.sin(angle) * 0.75);
      const across = from(-Math.sin(angle), 0, Math.cos(angle));
      const length = reach * (0.65 + 0.5 * ((share * 4.1 + seed * 2) % 1));
      const curve = (u: number): Vector3 =>
        root
          .clone()
          .addScaledVector(outward, length * (0.12 * u + 0.88 * u * u))
          .add(from(0, rise * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5) - droop * u ** 3, 0));
      const isLarge = width > 0.03;
      const joints = isLarge ? 6 : 4;
      const stem = Array.from({ length: joints + 1 }, (_, i) => curve((i / joints) * 0.5));
      const steps = isLarge ? 9 : 5;
      const lanes = isLarge ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
      const rows = (lift: number): Vector3[][] =>
        Array.from({ length: steps + 1 }, (_, i) => {
          const v = i / steps;
          const half = width * 3 * v ** 0.65 * (1 - v) + 0.0008;
          const middle = curve(0.46 + 0.54 * v);
          const ahead = curve(0.47 + 0.54 * v).sub(curve(0.45 + 0.54 * v));
          const up = across.clone().cross(ahead).normalize();
          if (up.y < 0) up.negate();
          return lanes.map((lane) =>
            middle
              .clone()
              .addScaledVector(across, half * lane * 0.96)
              .addScaledVector(
                up,
                half * (0.62 * Math.abs(lane) - 0.5 * Math.abs(lane) ** 3) + lift,
              ),
          );
        });
      const paint = blend(PALETTE.leafDark, color, 0.2 + 0.8 * ((share * 5.7) % 1));
      this.add(
        rope(stem, (u) => 0.0068 - 0.003 * u, isLarge ? 5 : 3),
        PALETTE.leafDark,
      );
      const ribbed = (_p: Vector3, _n: Vector3, i: number): Color =>
        shade(paint, i % lanes.length === (lanes.length - 1) / 2 ? 1.26 : 1);
      this.add(gridSurface(rows(0)), ribbed);
      this.add(gridSurface(rows(-0.0015), { flip: true }), shade(paint, 0.9));
    }
    return this;
  }

  /** A climber on a string: small leaves in pairs. */
  climber(path: Triple[], seed: number, size = 0.05): this {
    const points = path.map((p) => from(...p));
    this.add(rope(points, 0.004, 4), PALETTE.leafDark);
    let i = 0;
    points.slice(1).forEach((p, k) => {
      const q = points[k]!;
      const count = Math.max(1, Math.round(p.distanceTo(q) / 0.075));
      for (let n = 0; n < count; n += 1) {
        i += 1;
        const at = q.clone().lerp(p, n / count);
        const turn = i * 2.4 + seed;
        const out = from(Math.cos(turn), -0.35, Math.sin(turn)).normalize();
        const side = out
          .clone()
          .cross(from(0, 1, 0))
          .normalize();
        const long = size * (0.8 + 0.5 * Math.abs(Math.sin(i * 1.7 + seed)));
        const rim = [0, 0.3, 0.62, 1].map((v) => {
          const half = long * 0.42 * Math.sin(Math.PI * Math.min(0.99, v * 0.86 + 0.1));
          const m = at.clone().addScaledVector(out, long * (v + 0.15));
          return [
            m.clone().addScaledVector(side, -half),
            m.clone().add(from(0, -0.006, 0)),
            m.clone().addScaledVector(side, half),
          ];
        });
        const paint = blend(PALETTE.leafDark, PALETTE.leaf, Math.abs(Math.sin(i * 3.1)));
        this.add(gridSurface(rim), paint);
        this.add(
          gridSurface(
            rim.map((row) => [...row].map((v) => v.clone())),
            { flip: true },
          ),
          paint,
        );
      }
    });
    return this;
  }

  /** A lamp shade of reed hoops around a glowing globe. */
  lantern(at: Triple, radius: number, height: number, cord: number, hoops: number): this {
    const [x, y, z] = at;
    const radiusAt = (v: number): number => radius * (0.55 + 0.45 * Math.sin(Math.PI * v) ** 0.8);
    const rows = Array.from({ length: 15 }, (_, i) => {
      const v = i / 14;
      return Array.from({ length: 24 }, (_c, c) => {
        const turn = (c / 24) * Math.PI * 2;
        return from(
          x + Math.cos(turn) * radiusAt(v) * 0.95,
          y + height * (v - 0.5),
          z + Math.sin(turn) * radiusAt(v) * 0.95,
        );
      });
    });
    this.add(orientOutward(gridSurface(rows, { closed: true })), PALETTE.linen, 'lantern');
    for (let i = 0; i <= hoops; i += 1) {
      const v = i / hoops;
      const ring = Array.from({ length: 24 }, (_, c) => {
        const turn = (c / 24) * Math.PI * 2;
        return from(
          x + Math.cos(turn) * radiusAt(v),
          y + height * (v - 0.5),
          z + Math.sin(turn) * radiusAt(v),
        );
      });
      this.add(rope(ring, i === 0 || i === hoops ? 0.009 : 0.005, 4, true), REED);
    }
    return this.bar(
      [x, y + height / 2, z],
      [x, y + height / 2 + cord, z],
      0.004,
      PALETTE.webbing,
      5,
    );
  }
}
