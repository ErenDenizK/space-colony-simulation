import { type Vector3 } from 'three';
import { crateShell, radiator } from '../../objects/src/kit/hard-parts';
import { hexagon } from '../../objects/src/kit/hard-space';
import { PALETTE, shade, wornEdges } from '../../objects/src/kit/palette';
import {
  chamferedOutline,
  clamp01,
  gridSurface,
  lerp,
  type PartBin,
  rod,
  roundedRectangle,
  softBox,
  turned,
} from '../../objects/src/kit/shapes';
import { quilt, type Spot, strap, sweepFrames } from '../../objects/src/kit/soft-parts';
import { thinTube, v } from '../power-kit/plain';
import { HUB, MAST_TOP } from './form';

/** The crate of the head: generator, brake, and bearing. Its middle is behind the mast. */
export const HEAD = { width: 1.5, height: 1.42, depth: 3.5, z: -0.02 } as const;
/** End of the boom that carries the tail. */
const TAIL = v(0, HUB.y + 0.95, -7.3);

/** What turns with the wind on top of the mast, but not with the rotor. */
export function addHead(parts: PartBin): void {
  const at = (x: number, y: number, z: number): Vector3 => v(x, HUB.y + y, HEAD.z + z);
  parts.add(
    'hard',
    turned(
      [
        [0.3, -0.1],
        [0.43, -0.06],
        [0.43, 0.12],
        [0.36, 0.14],
        [0.36, 0.2],
        [0.52, 0.22],
        [0.52, 0.42],
        [0.46, 0.46],
        [0.46, 0.62],
      ],
      [0, MAST_TOP, 0],
      40,
    ),
    PALETTE.fitting,
  );
  for (let i = 0; i < 10; i += 1) {
    const angle = (i / 10) * Math.PI * 2;
    const out = v(Math.cos(angle), 0, Math.sin(angle));
    parts.add(
      'fittings',
      hexagon(
        out
          .clone()
          .multiplyScalar(0.515)
          .setY(MAST_TOP + 0.32),
        out,
        0.04,
        0.035,
      ),
      PALETTE.steel,
    );
  }
  crateShell(parts, {
    at,
    width: HEAD.width,
    height: HEAD.height,
    depth: HEAD.depth,
    radius: 0.3,
    front: 'closed',
    back: 'closed',
    hoops: [0.72],
  });
  // The bearing of the rotor stands out of the front.
  const z = HEAD.z + HEAD.depth / 2;
  const collar = (radius: number, out: number): Vector3[] =>
    Array.from({ length: 36 }, (_, i) => {
      const angle = (i / 36) * Math.PI * 2;
      return v(Math.cos(angle) * radius, HUB.y + Math.sin(angle) * radius, z + out);
    });
  parts.add(
    'hard',
    gridSurface([collar(0.6, -0.04), collar(0.6, 0.05), collar(0.52, 0.08), collar(0.44, 0.09)], {
      closed: true,
    }),
    wornEdges(PALETTE.shellDark),
  );
  for (const side of [-1, 1])
    radiator(parts, {
      at: {
        position: [(side * HEAD.width) / 2, HUB.y + 0.02, HEAD.z + 1.14],
        facing: [side, 0, 0],
      },
      width: 0.86,
      height: 0.78,
      depth: 0.14,
      pitch: 0.16,
    });
  addHood(parts);
  addTail(parts);
  // A small arm behind the crate, with the block for the line of the seat.
  parts.add(
    'hard',
    thinTube([at(0.5, 0.62, -1.4), at(1.02, 0.72, -1.4), at(1.1, 0.62, -1.4)], 0.045, 10),
    PALETTE.shellDark,
  );
}

/** Upper end of the line that carries the seat. */
export const SEAT_BLOCK = v(1.1, HUB.y + 0.6, HEAD.z - 1.4);

/** A quilted hood over the back of the crate keeps frost off the gears. */
function addHood(parts: PartBin): void {
  const { width, height } = HEAD;
  const outline = roundedRectangle(width + 0.05, height + 0.05, 0.31, 6, 3);
  // From the lower left over the top to the lower right.
  const lowest = outline
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.y < -height / 2 + 0.2)
    .map(({ i }) => i);
  const count = outline.length;
  const open = new Set(lowest);
  const start = Array.from({ length: count }, (_, i) => i).find(
    (i) => !open.has(i) && open.has((i + count - 1) % count),
  )!;
  const path: { x: number; y: number }[] = [];
  for (let i = start; !open.has(i % count) && path.length < count; i += 1)
    path.push(outline[i % count]!);
  const lengths = [0];
  path.slice(1).forEach((p, i) => {
    lengths.push(lengths[i]! + Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y));
  });
  const total = lengths.at(-1)!;
  const [near, far] = [HEAD.z + 0.58, HEAD.z - HEAD.depth / 2 + 0.1];
  const over = (u: number, along: number): Spot => {
    const wanted = clamp01(u) * total;
    const i = Math.max(
      1,
      lengths.findIndex((l) => l >= wanted - 1e-6),
    );
    const [a, b] = [path[i - 1]!, path[i]!];
    const share = (wanted - lengths[i - 1]!) / (lengths[i]! - lengths[i - 1]!);
    const side = v(b.y - a.y, a.x - b.x, 0).normalize();
    const point = v(lerp(a.x, b.x, share), HUB.y + lerp(a.y, b.y, share), lerp(near, far, along));
    if (side.x * point.x + side.y * (point.y - HUB.y) < 0) side.negate();
    return { point, normal: side };
  };
  const straps = [0.32, 0.67];
  const on = quilt(parts, over, {
    sizeMeters: [total, near - far],
    strapsV: straps,
    swellMeters: 0.06,
    perMeter: 5,
    hemRadius: 0.016,
  });
  for (const along of [0.012, ...straps, 0.988])
    strap(
      parts,
      Array.from({ length: 17 }, (_, i) => on(i / 16, along, 0.004)),
      { widthMeters: 0.07, stitched: false },
    );
}

/** A boom and a fin of cloth hold the rotor in the wind, as on every mill that has no motor. */
function addTail(parts: PartBin): void {
  const from = v(0, HUB.y + 0.35, HEAD.z - HEAD.depth / 2 + 0.05);
  const side = v(1, 0, 0);
  const along = TAIL.clone().sub(from).normalize();
  const up = along.clone().cross(side);
  if (up.y < 0) up.negate();
  parts.add(
    'hard',
    sweepFrames(
      [0, 1].map((t) => ({ origin: from.clone().lerp(TAIL, t), side, up })),
      chamferedOutline(0.16, 0.2, 0.04),
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    sweepFrames(
      [0, 0.09].map((t) => ({ origin: from.clone().lerp(TAIL, t), side, up })),
      chamferedOutline(0.25, 0.29, 0.04),
    ),
    PALETTE.fitting,
  );
  // Battens open like the ribs of a fan. Between them the edge of the cloth hollows out.
  const ribs = [
    { base: 0.5, low: -0.95, high: 1.15, back: 0.5 },
    { base: 0.655, low: -1.25, high: 1.65, back: 0.32 },
    { base: 0.82, low: -1.4, high: 2.05, back: 0.28 },
    { base: 0.985, low: -1.2, high: 2.3, back: 0.42 },
  ];
  const tip = (index: number, t: number): Vector3 => {
    const rib = ribs[index]!;
    const height = lerp(rib.low, rib.high, t);
    const lean = rib.back * (height / 2) ** 2 * (height > 0 ? 1 : 0.6);
    return from
      .clone()
      .lerp(TAIL, rib.base)
      .addScaledVector(up, height)
      .add(v(0, 0, -lean));
  };
  const steps = 14;
  const columns: Vector3[][] = [];
  for (let bay = 0; bay + 1 < ribs.length; bay += 1)
    for (const f of bay === 0
      ? [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1]
      : [0.12, 0.3, 0.5, 0.7, 0.88, 1]) {
      const bow = 4 * f * (1 - f);
      columns.push(
        Array.from({ length: steps + 1 }, (_, i) => {
          const t = lerp(0.045 * bow, 1 - 0.055 * bow, i / steps);
          const p = tip(bay, t).lerp(tip(bay + 1, t), f);
          // The wind fills it from the left.
          return p.setX(0.07 * bow * Math.sin(Math.PI * t) + 0.012);
        }),
      );
    }
  parts.add('canvas', gridSurface(columns), PALETTE.canvas);
  ribs.forEach((_, index) => {
    const path = Array.from({ length: 9 }, (_, i) => tip(index, lerp(-0.02, 1.02, i / 8)));
    parts.add(
      'hard',
      thinTube(
        path.map((p) => p.clone().setX(-0.03)),
        0.028,
        8,
      ),
      PALETTE.shellDark,
    );
    for (const x of [0.02])
      parts.add(
        'canvas',
        gridSurface([-0.045, 0.045].map((z) => path.map((p) => p.clone().add(v(x, 0, z))))),
        PALETTE.webbing,
      );
  });
  // Lines from the boom's root keep the fan open.
  for (const t of [0, 1])
    parts.add(
      'canvas',
      thinTube([from.clone().add(v(0, t ? 0.3 : -0.3, 0.1)), tip(3, t)], 0.012, 5),
      PALETTE.webbing,
    );
  parts.add(
    'hard',
    softBox([0.1, 0.34, 0.12], tip(3, 0.36).toArray(), 0.02),
    shade(PALETTE.fitting, 1.1),
  );
}

/** A red lamp warns whoever flies. */
export function addWarningLamp(parts: PartBin): Vector3 {
  const foot = v(0, HUB.y + HEAD.height / 2 + 0.02, HEAD.z + 0.95);
  parts.add('hard', rod(foot, foot.clone().add(v(0, 0.2, 0)), 0.035, 12), PALETTE.shellDark);
  parts.add(
    'beacon',
    turned(
      [
        [0.075, 0.2],
        [0.08, 0.27],
        [0.06, 0.33],
        [0.03, 0.35],
      ],
      foot.toArray(),
      14,
    ),
    PALETTE.linen,
  );
  return foot.add(v(0, 0.28, 0));
}
