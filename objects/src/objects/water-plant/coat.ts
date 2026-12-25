import { CatmullRomCurve3, type Color, type Vector3 } from 'three';
import type { Space } from '../../kit/hard-parts';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, roundedRectangle, softBox } from '../../kit/shapes';

/** Quilted cloth over the roof of a crate, in bays between straps, with a doubled hem. */
export function roofCoat(
  parts: PartBin,
  options: {
    /** From the space of the crate (its middle, z along it) to the object. */
    space: Space;
    width: number;
    height: number;
    radius: number;
    from: number;
    to: number;
    drop: number;
    bays: number;
    color: Color;
    hem: Color;
  },
): void {
  const { space, width, height, radius, from, to, drop, bays, color, hem } = options;
  const arch = roundedRectangle(width + 0.05, height + 0.05, radius, 3).filter(
    ({ y }) => y >= height / 2 - radius - 0.001,
  );
  const low = height / 2 - drop;
  // Out of the middle of the crate, more on the roof than at its sides.
  const line = [
    { x: width / 2 + 0.1, y: low, out: 0 },
    { x: width / 2 + 0.07, y: low + 0.2, out: 0.4 },
    ...arch.map(({ x, y }) => ({ x, y, out: 1 })),
    { x: -width / 2 - 0.07, y: low + 0.2, out: 0.4 },
    { x: -width / 2 - 0.1, y: low, out: 0 },
  ];
  // The roof itself needs a point in its middle, or it would lie flat.
  const top = line.findIndex(({ x }) => x < 0);
  line.splice(top, 0, { x: 0, y: height / 2 + 0.05, out: 1.3 });
  const fs = [0, 0.07, 0.25, 0.5, 0.75, 0.93, 1];
  const last = line.length - 1;
  const along = Array.from({ length: bays * (fs.length - 1) + 1 }, (_, i) => {
    const bay = Math.min(bays - 1, Math.floor(i / (fs.length - 1)));
    return { bay, f: fs[i - bay * (fs.length - 1)]! };
  });
  const row = (k: number): Vector3[] =>
    along.map(({ bay, f }) => {
      const { x, y, out } = line[k]!;
      const free = 0.1 * out * (1 - Math.abs(2 * f - 1) ** 2.4);
      const long = Math.hypot(x / width, y / height);
      return space(
        x + (free * x) / width / long,
        y + (free * y) / height / long,
        lerp(from, to, (bay + f) / bays),
      );
    });
  const sheet = (ks: readonly number[]) => gridSurface(ks.map(row), { flip: true });
  parts.add('canvas', sheet(Array.from({ length: last - 1 }, (_, k) => k + 1)), (_p, _n, index) =>
    shade(color, (index % along.length) % (fs.length - 1) ? 1 : 0.84),
  );
  for (const ks of [
    [0, 1],
    [last - 1, last],
  ])
    parts.add('canvas', sheet(ks), hem);
  for (let i = 0; i <= bays; i += 1) {
    const z = lerp(from, to, i / bays);
    const strap = line.map(({ x, y }) =>
      [-0.045, 0.045].map((dz) => space(x * 1.008, y + (y > 0 ? 0.012 : 0), z + dz)),
    );
    parts.add('canvas', gridSurface(strap, { flip: true }), shade(PALETTE.webbing, 0.86));
    for (const { x, y } of [line[0]!, line[last]!]) {
      const { x: px, y: py, z: pz } = space(x + Math.sign(x) * 0.03, y + 0.1, z);
      parts.add('hard', softBox([0.09, 0.12, 0.09], [px, py, pz], 0), PALETTE.accent);
    }
  }
}

/** A pipe in a coat against the frost, tied every meter or so. */
export function coatedPipe(
  parts: PartBin,
  points: readonly Vector3[],
  radius: number,
  color: Color,
): void {
  const curve = new CatmullRomCurve3([...points], false, 'centripetal');
  const sides = radius > 0.13 ? 7 : 6;
  const ring = (u: number, r: number): Vector3[] => {
    const [point, along] = [curve.getPointAt(u), curve.getTangentAt(u)];
    // Pipes here lie more than they stand, so up is a good first direction.
    const up = along.clone().set(0, 1, 0);
    if (Math.abs(along.y) > 0.95) up.set(1, 0, 0);
    const normal = up.addScaledVector(along, -up.dot(along)).normalize();
    const other = along.clone().cross(normal);
    return Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return point
        .clone()
        .addScaledVector(normal, Math.cos(angle) * r)
        .addScaledVector(other, Math.sin(angle) * r);
    });
  };
  const long = curve.getLength();
  const bays = Math.max(2, Math.round(long / 1.5));
  const half = 0.05 / long;
  // Cloth and ties are one skin, so that from afar only the pipe is left.
  const rings = Array.from({ length: bays }, (_, i) => {
    const [from, to] = [i / bays, (i + 1) / bays];
    const cloth = [from + half * 1.1, lerp(from, to, 0.2), lerp(from, to, 0.8), to - half * 1.1];
    return [
      { u: i ? from - half : 0, swell: 0, isTie: true },
      { u: from + half, swell: 0, isTie: true },
      ...cloth.map((u, k) => ({ u, swell: k % 3 ? 0.18 : 0, isTie: false })),
    ];
  }).flat();
  parts.add(
    'canvas',
    gridSurface(
      rings.map(({ u, swell }) => ring(u, radius * (1 + swell))),
      { closed: true },
    ),
    (_p, _n, index) =>
      rings[Math.floor(index / sides)]!.isTie ? shade(PALETTE.webbing, 0.8) : color,
  );
}
