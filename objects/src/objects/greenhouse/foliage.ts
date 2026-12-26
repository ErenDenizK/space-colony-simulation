import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import { blend, shade } from '../../kit/palette';
import { lerp, type PartBin } from '../../kit/shapes';

const UP = new Vector3(0, 1, 0);

export interface Leaf {
  root: Vector3;
  /** Direction seen from above, in radians, and the climb at the root and at the tip. */
  heading: number;
  rise: number;
  tipRise: number;
  length: number;
  width: number;
  /** How the outline opens at the root and closes at the tip: 0.4 is round, 1 runs to a point. */
  opens?: number;
  closes?: number;
  /** Height of the edges above the midrib, as a share of the width. Negative hangs. */
  fold?: number;
  segments?: number;
  color: Color;
  /** Color at the root and along the midrib. */
  heart?: Color;
  /** Middle of the whole plant. Its leaves then shade like one round head, not like loose cards. */
  middle?: Vector3;
}

/**
 * The tool that makes plainer meshes drops loose parts whose corners all lie within 5 cm of their
 * middle as soon as the eye is about 60 meters away. Leaves shorter than this vanish all at once
 * then, and leave the body of the plant, which has the same colors.
 */
export const LEAFLET_METERS = 0.095;

/**
 * Width of the cracks between the pieces of a leaf or a stem. Nobody can see them. The tool that
 * looks for ropes would take a stem with finer ones for a rope.
 */
const CRACK_METERS = { leaf: 0.00015, stem: 0.0004 } as const;

/** A place on a leaf: the share of its length, and of its width from the midrib. */
type Place = readonly [along: number, out: number];

/**
 * One half of the outline of a leaf, between its stalk and its tip. A leaf longer than
 * `LEAFLET_METERS` is cut across at the second place, which is its widest.
 */
export type Outline = readonly [Place, Place, ...Place[]];

export interface Blade {
  root: Vector3;
  /** The way it grows, and the way its upper side looks. */
  along: Vector3;
  face: Vector3;
  /** Light falls on it as if it faced this way, so that a bush shades as one body. */
  facing: Vector3;
  length: number;
  width: number;
  outline: Outline;
  /** How far its edges hang below the midrib, and its tip below its root, as shares of its size. */
  fold?: number;
  bend?: number;
  /** The side on which another leaf lies over its foot, so that its outline is plain there. */
  covered?: 1 | -1;
  color: Color;
  /** Color of the midrib near the stalk. */
  rib?: Color;
}

/**
 * Collects all plants in one buffer. Each bed has a soft body, which carries its color as far as one
 * can see it, and small leaves on it for whoever stands near.
 */
export class Foliage {
  private readonly positions: number[] = [];
  private readonly colors: Color[] = [];
  private readonly indices: number[] = [];
  /** Directions that some vertices lean their normals toward. */
  private readonly leaning = new Map<number, Vector3>();
  /** Directions that replace those of the faces. */
  private readonly facing = new Map<number, Vector3>();

  private put(point: Vector3, color: Color): number {
    point.toArray(this.positions, this.positions.length);
    this.colors.push(color);
    return this.colors.length - 1;
  }

  /** A soft body from rows of points. All rows are equally long, and faces look to its outside. */
  mass(rows: readonly (readonly Vector3[])[], paint: (row: number, column: number) => Color): void {
    const first = this.colors.length;
    const columns = rows[0]!.length;
    rows.forEach((row, r) => row.forEach((point, c) => this.put(point, paint(r, c))));
    for (let r = 0; r + 1 < rows.length; r += 1)
      for (let c = 0; c + 1 < columns; c += 1) {
        const a = first + r * columns + c;
        this.indices.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns);
      }
  }

  /** A small round leaf, folded along its midrib. */
  leaflet(leaf: {
    root: Vector3;
    /** The way it grows, and the way its upper side looks. */
    along: Vector3;
    face: Vector3;
    length: number;
    width: number;
    color: Color;
    /** Light falls on it as if it faced this way, so that a bush shades as one body. */
    facing: Vector3;
  }): void {
    const { root, along, face, length, width, color, facing } = leaf;
    const side = along.clone().cross(face).normalize();
    const first = this.colors.length;
    const corner = (t: number, out: number): void => {
      const at = root
        .clone()
        .addScaledVector(along, t * length)
        .addScaledVector(side, out * width)
        // Its edges hang, and its tip bends away from the light.
        .addScaledVector(face, -Math.abs(out) * width * 0.3 - t * t * length * 0.14);
      // It comes out dark from under other leaves, and its tip is young and light. All of it changes
      // evenly, so that two triangles are enough for whoever stands farther away.
      const i = this.put(at, shade(color, lerp(0.62, 1.2, t)));
      const turned = facing.clone().addScaledVector(side, out * 0.3);
      this.facing.set(i, turned.addScaledVector(along, (0.5 - t) * -0.2).normalize());
    };
    corner(0, 0);
    corner(0.3, 0.5);
    corner(0.3, -0.5);
    corner(0.7, 0.42);
    corner(0.7, -0.42);
    corner(1, 0);
    for (const [a, b, c] of [
      [0, 1, 3],
      [0, 3, 5],
      [0, 5, 4],
      [0, 4, 2],
    ] as const)
      this.indices.push(first + a, first + b, first + c);
  }

  /** A corner of a leaf, bent and folded, with the light that falls on it there. */
  private corner(blade: Blade, side: Vector3, [t, out]: Place, tone: number): number {
    const { root, along, face, facing, length, width, fold = 0.2, bend = 0.22, rib } = blade;
    const away = Math.abs(out);
    const point = root
      .clone()
      .addScaledVector(along, t * length)
      .addScaledVector(side, out * width)
      .addScaledVector(face, -away * width * fold * 2 - t * t * length * bend);
    const paint = rib ? blend(blade.color, rib, 0.4 * (1 - t) * (1 - 2 * away)) : blade.color;
    const index = this.put(point, shade(paint, tone));
    // Light changes evenly over the blade, so that its corners do not show.
    this.facing.set(
      index,
      facing
        .clone()
        .normalize()
        .addScaledVector(side, out * 0.7)
        .addScaledVector(along, (t - 0.4) * 0.45)
        .normalize(),
    );
    return index;
  }

  /**
   * A leaf that is folded softly along its midrib and bends over to its tip. A long one lies there
   * in four pieces with a crack that nobody can see between them, because only pieces shorter than
   * `LEAFLET_METERS` give way to the plain body of the plant, all at once, when the eye is far away.
   */
  blade(blade: Blade): void {
    const { along, face, length, outline } = blade;
    const side = along.clone().cross(face).normalize();
    const isLong = length > LEAFLET_METERS;
    const start: Place = [0, 0];
    const tip: Place = [1, 0];
    const [low, wide, ...high] = outline;
    const middle: Place = [wide[0], 0];
    for (const hand of [1, -1]) {
      const piece = (places: readonly Place[]): void => {
        const corners = places.map(([t, out]) =>
          // It comes out from under other leaves, and its tip is young and light.
          this.corner(blade, side, [t, hand * out], lerp(0.74, 1.12, t)),
        );
        if (isLong) this.apart(corners, CRACK_METERS.leaf);
        for (let i = 2; i < corners.length; i += 1) {
          const [a, b, c] = [corners[0]!, corners[i - 1]!, corners[i]!];
          if (hand > 0) this.indices.push(a, b, c);
          else this.indices.push(a, c, b);
        }
      };
      if (isLong) {
        piece([middle, start, ...(hand === blade.covered ? [] : [low]), wide]);
        piece([middle, wide, ...high, tip]);
      } else piece([start, ...outline, tip]);
    }
  }

  /** Draws the corners of one piece a hair closer together, so that it hangs on no other piece. */
  private apart(corners: readonly number[], crack: number): void {
    const middle = new Vector3();
    const points = corners.map((index) => new Vector3().fromArray(this.positions, index * 3));
    points.forEach((point) => middle.addScaledVector(point, 1 / points.length));
    points.forEach((point, i) => {
      const away = point.distanceTo(middle);
      if (away > 0) point.lerp(middle, crack / 2 / away);
      point.toArray(this.positions, corners[i]! * 3);
    });
  }

  /**
   * A leaf in the shade: leaflets around one point, and its stalk back to where it comes from, if
   * one can see that. All of it hangs together. From afar it therefore becomes one plain leaf, as
   * large as the whole, and its light tips are what is left of its color.
   */
  spray(leaflets: readonly [middle: Blade, right: Blade, left: Blade], from: Vector3 | null): void {
    leaflets.forEach((blade, i) => {
      const { along, face } = blade;
      const side = along.clone().cross(face).normalize();
      const [low, high] = blade.outline;
      const tone = (t: number): number => lerp(0.5, 1.45, t);
      const at = ([t, out]: Place): number => this.corner(blade, side, [t, out], tone(t));
      const [root, tip] = [at([0, 0]), at([1, 0])];
      for (const hand of [1, -1]) {
        const belly = at([high[0], hand * high[1]]);
        const push = (a: number, b: number, c: number): void =>
          void (hand > 0 ? this.indices.push(a, b, c) : this.indices.push(a, c, b));
        push(root, belly, tip);
        // The side toward the leaflet in the middle lies under it, so it may be plain.
        if (i > 0 && hand > 0 === (i === 1)) continue;
        push(root, at([low[0], hand * low[1]]), belly);
      }
    });
    if (!from) return;
    const { root, along, face, color } = leaflets[0];
    const side = along.clone().cross(face).normalize().multiplyScalar(0.004);
    const first = this.colors.length;
    this.put(root.clone(), shade(color, 0.55));
    this.put(from.clone().add(side), shade(color, 0.5));
    this.put(from.clone().sub(side), shade(color, 0.5));
    this.indices.push(first, first + 1, first + 2);
  }

  /**
   * The stalk of a leaf, thinner than a pencil: one bent strip from the stem to where the leaf
   * begins. It lies in pieces like the leaves, but their ends meet.
   */
  stalk(path: readonly Vector3[], radius: number, paint: (share: number) => Color): void {
    this.tube(path, radius, paint, 0.75, 2);
  }

  /** A stem or a pod with three sides, in pieces that are gone from afar like the leaves. */
  cane(path: readonly Vector3[], radius: number, paint: (share: number) => Color, tip = 0.6): void {
    this.tube(path, radius, paint, tip, 3);
  }

  /** With two sides it is a flat strip that stands on its edge. */
  private tube(
    path: readonly Vector3[],
    radius: number,
    paint: (share: number) => Color,
    tip: number,
    sides: 2 | 3,
  ): void {
    const last = path.length - 1;
    const steep = Math.abs(path[last]!.y - path[0]!.y) > 0.8 * path[last]!.distanceTo(path[0]!);
    // Pieces share the cross-section where they meet, so that no step shows between them.
    const rings = path.map((point, i) => {
      const along = path[Math.min(last, i + 1)]!.clone()
        .sub(path[Math.max(0, i - 1)]!)
        .normalize();
      const across = steep ? new Vector3(1, 0, 0) : UP.clone();
      across.addScaledVector(along, -across.dot(along)).normalize();
      const other = along.clone().cross(across);
      const r = radius * lerp(1, tip, i / last);
      return Array.from({ length: sides }, (_, k) => {
        const angle = (k / sides) * Math.PI * 2;
        return point
          .clone()
          .addScaledVector(across, Math.cos(angle) * r)
          .addScaledVector(other, Math.sin(angle) * r);
      });
    });
    for (let i = 0; i < last; i += 1) {
      const corners = [i, i + 1].flatMap((ring) =>
        rings[ring]!.map((point) => this.put(point.clone(), paint(ring / last))),
      );
      this.apart(corners, CRACK_METERS.stem);
      for (let k = 0; k < (sides === 2 ? 1 : 3); k += 1) {
        const next = (k + 1) % sides;
        const [a, b, c, d] = [k, next, k + sides, next + sides].map((n) => corners[n]!) as [
          number,
          number,
          number,
          number,
        ];
        this.indices.push(a, b, c, b, d, c);
      }
    }
  }

  /** A broad leaf of a salad head. Its rim is longer than its middle, so it stands in waves. */
  frill(leaf: {
    root: Vector3;
    along: Vector3;
    face: Vector3;
    length: number;
    width: number;
    color: Color;
    /** Color of its foot. */
    heart: Color;
    /** Height of the waves, as a share of the length. */
    ruffle: number;
  }): void {
    const { root, along, face, length, width, color, heart, ruffle } = leaf;
    const side = along.clone().cross(face).normalize();
    const first = this.colors.length;
    for (const [t, out, up, tone] of [
      [0, -0.3, 0, 0],
      [0, 0.3, 0, 0],
      [0.76, -0.5, -0.5, 0.94],
      [0.96, -0.2, 1, 1.04],
      [1, 0.16, -0.7, 1.02],
      [0.78, 0.5, 0.8, 0.98],
    ] as const) {
      const at = root
        .clone()
        .addScaledVector(along, t * length)
        .addScaledVector(side, out * width)
        .addScaledVector(face, up * ruffle * length);
      this.put(at, tone === 0 ? heart : shade(color, tone));
    }
    for (const [a, b, c] of [
      [0, 3, 2],
      [0, 4, 3],
      [0, 1, 4],
      [1, 5, 4],
    ] as const)
      this.indices.push(first + a, first + b, first + c);
  }

  leaf(leaf: Leaf): Vector3 {
    const { opens = 0.7, closes = 0.7, fold = 0.25, color, segments = 5 } = leaf;
    const heart = leaf.heart ?? shade(color, 0.72);
    const ahead = new Vector3(Math.cos(leaf.heading), 0, Math.sin(leaf.heading));
    const side = new Vector3(-ahead.z, 0, ahead.x);
    const at = leaf.root.clone();
    const first = this.colors.length;
    const belly = opens / (opens + closes);
    const widest = belly ** opens * (1 - belly) ** closes;
    // Even steps around the outline, not along the leaf, so that no corner shows where it turns.
    const shares = Array.from(
      { length: segments + 1 },
      (_, i) => (1 - Math.cos((i / segments) * Math.PI)) / 2,
    );
    const toward = leaf.root
      .clone()
      .addScaledVector(ahead, leaf.length / 2)
      .sub(leaf.middle ?? leaf.root)
      .normalize();
    /** Above 0 where the upper face of the leaf looks away from its plant. */
    let outside = leaf.middle ? 0 : 1;
    shares.forEach((u, i) => {
      const rise = lerp(leaf.rise, leaf.tipRise, u);
      const along = ahead
        .clone()
        .multiplyScalar(Math.cos(rise))
        .addScaledVector(UP, Math.sin(rise));
      const over = ahead
        .clone()
        .multiplyScalar(-Math.sin(rise))
        .addScaledVector(UP, Math.cos(rise));
      if (i > 0) at.addScaledVector(along, leaf.length * (u - shares[i - 1]!));
      const half = (leaf.width / 2) * (i === 0 ? 0.12 : (u ** opens * (1 - u) ** closes) / widest);
      for (const hand of [-1, 0, 1]) {
        const out = Math.abs(hand);
        const point = at
          .clone()
          .addScaledVector(side, hand * half)
          .addScaledVector(over, half * 2 * fold * out);
        // The midrib is paler than the blade.
        const paint = blend(heart, color, Math.min(1, u * 1.6 + out * 0.5));
        const corner = this.put(point, paint);
        if (!leaf.middle) continue;
        this.leaning.set(corner, toward);
        outside += toward.dot(over);
      }
    });
    for (let i = 0; i < segments; i += 1)
      for (let column = 0; column < 2; column += 1) {
        const a = first + i * 3 + column;
        // The tip is one point, so its last strip needs one triangle. The face that looks away from
        // the plant is the front, because the shade of a corner is worked out on its front.
        const corners =
          i + 1 < segments ? [a, a + 1, a + 3, a + 1, a + 4, a + 3] : [a, a + 1, a + 3];
        this.indices.push(...(outside > 0 ? corners : corners.reverse()));
      }
    return at;
  }

  /** A round fruit; `tall` above 1 makes a pod or an ear. */
  fruit(center: Vector3, radius: number, color: Color, tall = 1, sides = 7, rings = 4): void {
    const first = this.colors.length;
    for (let ring = 0; ring <= rings; ring += 1) {
      const tilt = (ring / rings) * Math.PI;
      for (let i = 0; i < sides; i += 1) {
        const angle = (i / sides) * Math.PI * 2;
        this.put(
          new Vector3(
            center.x + Math.sin(tilt) * Math.cos(angle) * radius,
            center.y + Math.cos(tilt) * radius * tall,
            center.z + Math.sin(tilt) * Math.sin(angle) * radius,
          ),
          shade(color, lerp(1.08, 0.82, ring / rings)),
        );
      }
    }
    for (let ring = 0; ring < rings; ring += 1)
      for (let i = 0; i < sides; i += 1) {
        const [a, b] = [first + ring * sides + i, first + ring * sides + ((i + 1) % sides)];
        if (ring > 0) this.indices.push(a, b, a + sides);
        if (ring + 1 < rings) this.indices.push(b, b + sides, a + sides);
      }
  }

  addTo(parts: PartBin, group: string): void {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute('normal');
    const normal = new Vector3();
    for (const [corner, toward] of this.leaning) {
      normal.fromBufferAttribute(normals, corner).addScaledVector(toward, 0.9).normalize();
      normals.setXYZ(corner, normal.x, normal.y, normal.z);
    }
    for (const [corner, { x, y, z }] of this.facing) normals.setXYZ(corner, x, y, z);
    parts.add(group, geometry, (_p, _n, index) => this.colors[index]!);
  }
}
