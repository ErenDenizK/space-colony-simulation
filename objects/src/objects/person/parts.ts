import { type BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, shade } from '../../kit/palette';
import {
  button,
  gridSurface,
  loftLoops,
  type Paint,
  rod,
  smoothstep,
  webbing,
} from '../../kit/shapes';
import type { BoneName } from './rig';
import { type Field, slopeAt } from './sculpt';
import type { SkinBin, WeightsAt } from './skin-bin';

export const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Paint that hands and grit have thinned on every bevel, as on the frames of the house. */
export const enamel =
  (color: Color, wear: number) =>
  (_position: Vector3, normal: Vector3): Color => {
    const flat = Math.max(Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z));
    const level = Math.abs(normal.y);
    const bevel = flat < 0.93 && level > 0.3 && level < 0.93;
    return shade(color, bevel ? 1 + 0.75 * wear : 1);
  };

/** Evenly spaced points on a line, so that a band shows no uneven kinks. */
export function resample(path: readonly Vector3[], spacing: number, closed = false): Vector3[] {
  const points = closed ? [...path, path[0]!] : [...path];
  const lengths = [0];
  for (let i = 1; i < points.length; i += 1)
    lengths.push(lengths[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
  const total = lengths[lengths.length - 1]!;
  const steps = Math.max(2, Math.round(total / spacing));
  let segment = 0;
  return Array.from({ length: closed ? steps : steps + 1 }, (_, i) => {
    const target = (total * i) / steps;
    while (segment < points.length - 2 && lengths[segment + 1]! < target) segment += 1;
    const span = lengths[segment + 1]! - lengths[segment]!;
    const share = span < 1e-9 ? 0 : (target - lengths[segment]!) / span;
    return points[segment]!.clone().lerp(points[segment + 1]!, Math.min(1, share));
  });
}

export interface BandOptions {
  width: number;
  thickness: number;
  closed?: boolean;
  /** Clear height above the cloth; a slack strap stands off. */
  lift?: (share: number) => number;
  /** Which way the face of an open strap looks at its first and at its last point. */
  ends?: readonly [Vector3, Vector3];
}

/**
 * Webbing that follows the form under it across its whole width, with rounded edges. A flat ribbon
 * would cut into a round shoulder.
 */
export function band(
  path: readonly Vector3[],
  form: Field,
  options: BandOptions,
): { geometry: BufferGeometry; normals: Vector3[]; middle: Vector3[]; rows: Vector3[][] } {
  const { width, thickness, closed = false, lift } = options;
  const count = path.length;
  const normals = path.map((point) => slopeAt(form, point).normalize());
  // Across a gap the form is far away and its slope wanders, so neighbors agree on a direction.
  for (let pass = 0; pass < (width < 0.03 ? 2 : 7); pass += 1) {
    const before = normals.map((n) => n.clone());
    normals.forEach((n, i) => {
      const a = before[closed ? (i + count - 1) % count : Math.max(0, i - 1)]!;
      const b = before[closed ? (i + 1) % count : Math.min(count - 1, i + 1)]!;
      n.add(a).add(b).normalize();
    });
  }
  if (options.ends) {
    const [first, last] = options.ends;
    normals.forEach((n, i) => {
      n.lerp(first, smoothstep(7, 2, i)).normalize();
      n.lerp(last, smoothstep(7, 2, count - 1 - i)).normalize();
    });
  }
  const half = width / 2;
  const t = thickness;
  // Under side, round edge, and a slightly crowned face. Narrow webbing needs fewer points.
  const narrow = width < 0.03;
  const profile: readonly (readonly [number, number])[] = narrow
    ? [
        [half, 0],
        [half * 0.95, t * 0.85],
        [0, t * 1.12],
        [-half * 0.95, t * 0.85],
        [-half, 0],
      ]
    : [
        [half * 0.96, 0],
        [half, t * 0.55],
        [half * 0.9, t],
        [half * 0.45, t * 1.08],
        [0, t * 1.12],
        [-half * 0.45, t * 1.08],
        [-half * 0.9, t],
        [-half, t * 0.55],
        [-half * 0.96, 0],
      ];
  const rows = path.map((point, i) => {
    const a = path[closed ? (i + count - 1) % count : Math.max(0, i - 1)]!;
    const b = path[closed ? (i + 1) % count : Math.min(count - 1, i + 1)]!;
    const tangent = b.clone().sub(a).normalize();
    const normal = normals[i]!;
    normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
    const side = tangent.clone().cross(normal);
    const clear = lift?.(i / Math.max(1, count - 1)) ?? 0;
    const resting = 0.9 * smoothstep(0.04, 0.012, form(point.x, point.y, point.z));
    // Narrow webbing is pulled tight: flat across, and high enough to clear the cloth beside it.
    const taut = narrow
      ? 0.0015 +
        Math.max(
          0,
          ...[-1, 0, 1].map((share) => {
            const p = point.clone().addScaledVector(side, share * half);
            return -form(p.x, p.y, p.z);
          }),
        )
      : 0;
    const row = profile.map(([across, up]) => {
      const p = point.clone().addScaledVector(side, across);
      if (narrow) return p.addScaledVector(normal, taut + clear + up);
      const gap = form(p.x, p.y, p.z);
      // The edges bend toward the cloth where the webbing lies on it, and hang free elsewhere.
      const drape = gap > 0 ? -Math.min(gap, 0.018) * resting : 0.0004 - gap;
      return p.addScaledVector(normal, drape + clear + up);
    });
    return row;
  });
  // Heavy cloth does not follow every dent, so neighbors even each other out along the way.
  for (let pass = 0; pass < (narrow ? 0 : 5); pass += 1) {
    const before = rows.map((row) => row.map((p) => p.clone()));
    rows.forEach((row, i) => {
      const a = before[closed ? (i + count - 1) % count : Math.max(0, i - 1)]!;
      const b = before[closed ? (i + 1) % count : Math.min(count - 1, i + 1)]!;
      if (!closed && (i === 0 || i === count - 1)) return;
      row.forEach((p, k) => {
        p.multiplyScalar(2).add(a[k]!).add(b[k]!).multiplyScalar(0.25);
        const inside = 0.0004 + profile[k]![1] * 0.8 - form(p.x, p.y, p.z);
        if (inside > 0) p.addScaledVector(normals[i]!, Math.min(inside, 0.01));
      });
    });
  }
  if (closed) rows.push(rows[0]!.map((p) => p.clone()));
  const middle = rows.slice(0, count).map((row) => row[(profile.length - 1) / 2]!.clone());
  // The face of the webbing looks away from the cloth, whichever way the path runs.
  const geometry = gridSurface(rows);
  const facing = new Vector3().fromBufferAttribute(
    geometry.getAttribute('normal'),
    (profile.length - 1) / 2,
  );
  return {
    geometry: facing.dot(normals[0]!) < 0 ? gridSurface(rows, { flip: true }) : geometry,
    normals,
    middle,
    rows,
  };
}

/** Thread that shows: short raised stitches along the edges of webbing. */
export function stitches(
  path: readonly Vector3[],
  normals: readonly Vector3[],
  spacing = 0.011,
): BufferGeometry {
  const parts: BufferGeometry[] = [];
  let carried = spacing / 2;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const along = path[i + 1]!.clone().sub(path[i]!);
    const length = along.length();
    along.divideScalar(length);
    const across = along.clone().cross(normals[i]!).normalize();
    for (; carried < length; carried += spacing) {
      const middle = path[i]!.clone()
        .addScaledVector(along, carried)
        .addScaledVector(normals[i]!, 0.0002);
      const corner = (a: number, b: number, c = 0): Vector3 =>
        middle
          .clone()
          .addScaledVector(along, a * 0.0031)
          .addScaledVector(across, b * 0.0008)
          .addScaledVector(normals[i]!, c);
      parts.push(
        gridSurface([
          [corner(-1, -1, 0.0005), corner(-1, 1, 0.0005)],
          [corner(1, -1, 0.0005), corner(1, 1, 0.0005)],
        ]),
      );
    }
    carried -= length;
  }
  return mergeGeometries(parts);
}

/** A frame on a strap: x runs across it, y along it, z away from the body. */
export function strapFrame(origin: Vector3, along: Vector3, out: Vector3): Matrix4 {
  const y = along.clone().normalize();
  const z = out.clone().addScaledVector(y, -out.dot(y)).normalize();
  return new Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(origin);
}

/**
 * A cam buckle that lies flat on its strap: the webbing runs in under a bar, between two low cheeks,
 * and out under the lever. `frame` sits on the face of the webbing, and the lever opens along y.
 */
export function addBuckle(
  bin: SkinBin,
  frame: Matrix4,
  webbingWidth: number,
  carried: BoneName | WeightsAt,
  leverPaint: Color = PALETTE.accent,
): void {
  const w = webbingWidth;
  // A wide strap needs a wider buckle, not a longer one.
  const s = Math.min(1.2, Math.max(0.85, w / 0.03));
  const put = (geometry: BufferGeometry, paint: Color): void => {
    bin.add('fittings', geometry.applyMatrix4(frame), paint, carried);
  };
  const cheek = [
    [-0.0175, -0.004],
    [-0.0175, 0.0022],
    [-0.0155, 0.0042],
    [0.002, 0.0064],
    [0.0135, 0.0064],
    [0.0165, 0.0036],
    [0.0165, -0.004],
  ] as const;
  for (const x of [-1, 1]) {
    const side = (out: number, shrink: number): Vector3[] =>
      cheek.map(([y, z]) => at(x * (w / 2 + out), y * s * shrink, z * shrink));
    put(
      loftLoops([side(0.0004, 1), side(0.0026, 1), side(0.0036, 0.86)], {
        capStart: true,
        capEnd: true,
      }),
      PALETTE.steel,
    );
  }
  put(
    rod(at(-w / 2 - 0.002, -0.0135 * s, 0.0021), at(w / 2 + 0.002, -0.0135 * s, 0.0021), 0.002, 8),
    PALETTE.steel,
  );
  put(
    rod(at(-w / 2 - 0.0046, 0.008 * s, 0.0035), at(w / 2 + 0.0046, 0.008 * s, 0.0035), 0.0022, 10),
    PALETTE.fitting,
  );
  const lever = [
    [0.0135, 0.0008],
    [0.0128, 0.0058],
    [0.009, 0.0078],
    [0.002, 0.0078],
    [-0.0065, 0.0062],
    [-0.0098, 0.0076],
    [-0.0106, 0.0062],
    [-0.0068, 0.004],
    [0.002, 0.0022],
  ] as const;
  const h = w / 2 - 0.0006;
  const section = (x: number, shrink: number): Vector3[] =>
    lever.map(([y, z]) => at(x, y * s * shrink, 0.004 + (z - 0.004) * shrink));
  put(
    loftLoops(
      [section(-h, 0.86), section(-h + 0.0014, 1), section(h - 0.0014, 1), section(h, 0.86)],
      { capStart: true, capEnd: true },
    ),
    leverPaint,
  );
}

/**
 * What is left of a strap behind its buckle: folded back onto itself, sewn once, with the free end
 * a little open for a glove to find.
 */
export function strapTail(
  middle: readonly Vector3[],
  normals: readonly Vector3[],
  width: number,
  length: number,
): BufferGeometry {
  const path = resample(middle, 0.006);
  const facing = path.map((p) => {
    const near = middle.reduce(
      (best, q, i) => (q.distanceTo(p) < middle[best]!.distanceTo(p) ? i : best),
      0,
    );
    return normals[near]!.clone();
  });
  const count = Math.min(path.length, Math.round(length / 0.006) + 1);
  const lifted = path.slice(0, count).map((p, i) => {
    const share = i / (count - 1);
    return p.clone().addScaledVector(facing[i]!, 0.0002 + 0.0035 * smoothstep(0.6, 1, share));
  });
  const last = lifted[count - 1]!;
  const before = lifted[count - 2]!;
  const across = last
    .clone()
    .sub(before)
    .cross(facing[count - 1]!)
    .normalize();
  const hem = [-1, 1].map((x) =>
    last
      .clone()
      .addScaledVector(across, x * width * 0.46)
      .addScaledVector(facing[count - 1]!, 0.0016),
  ) as [Vector3, Vector3];
  return mergeGeometries(
    [
      webbing(lifted, facing.slice(0, count), width * 0.92, 0.0028),
      // The end is turned over and sewn, so it is a roll and not a cut.
      rod(hem[0], hem[1], 0.0026, 8),
    ].map((part) => {
      part.deleteAttribute('uv');
      return part;
    }),
  );
}

/** Turns a side profile of [outward, height] around an oval, for rings and collars. */
export function hoop(
  radius: (angle: number) => { x: number; z: number },
  profile: readonly (readonly [number, number])[],
  sides = 64,
  closed = true,
): BufferGeometry {
  const loops = [...profile, ...(closed ? [profile[0]!] : [])].map(([outward, height]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const { x, z } = radius(angle);
      const size = Math.hypot(x, z);
      return at(x * (1 + outward / size), height, z * (1 + outward / size));
    }),
  );
  return loftLoops(loops);
}

/** A round profile for `hoop`: a cord or a padded roll. */
export const circle = (radius: number, sides: number): [number, number][] =>
  Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * Math.PI * 2;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });

export const oval =
  (rx: number, rz: number, power = 2) =>
  (angle: number): { x: number; z: number } => {
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    const k = (Math.abs(s) ** power + Math.abs(c) ** power) ** (-1 / power);
    return { x: rx * s * k, z: rz * c * k };
  };

/** A machined ring. With a joint, a dark line shows that it is two rings locked together. */
export function addRing(
  bin: SkinBin,
  bone: BoneName,
  frame: Matrix4,
  radius: (angle: number) => { x: number; z: number },
  size: { height: number; depth: number; sides: number; joint?: boolean },
): void {
  const { depth, sides, joint = false } = size;
  const h = size.height / 2;
  const b = Math.min(0.0035, h * 0.35);
  const gap = joint ? 0.0016 : 0;
  // Outside, bevel, and the face that looks along the limb. A joint hides its other half.
  const outer = (from: number, to: number): [number, number][] => {
    const inward = Math.sign(to) * b;
    return [
      [depth, from],
      [depth, to - inward],
      [depth - b, to],
      [-0.004, to],
    ];
  };
  const put = (geometry: BufferGeometry, paint: Paint): void => {
    bin.addTo(bone, 'hard', geometry.applyMatrix4(frame), paint);
  };
  if (!joint) {
    put(
      hoop(radius, [...outer(0, -h).reverse(), ...outer(0, h).slice(1)], sides, false),
      enamel(PALETTE.shell, bin.wear),
    );
    return;
  }
  put(hoop(radius, outer(gap, h), sides, false), enamel(PALETTE.shell, bin.wear));
  put(hoop(radius, outer(-gap, -h), sides, false), enamel(PALETTE.shell, bin.wear));
  const deep = depth - 0.0035;
  put(
    hoop(
      radius,
      [
        [deep, -0.0075],
        [deep, 0.0075],
      ],
      sides,
      false,
    ),
    shade(PALETTE.rubber, 0.8),
  );
}

export function addBolt(
  bin: SkinBin,
  bone: BoneName,
  center: Vector3,
  axis: Vector3,
  radius = 0.0035,
): void {
  bin.addTo(bone, 'fittings', button(center, axis, radius, radius * 0.7, 6), PALETTE.steel);
}
