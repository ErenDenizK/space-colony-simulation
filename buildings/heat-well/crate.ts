import { Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import {
  crateShell,
  grabRail,
  lampStrip,
  pressureGauge,
  radiator,
} from '../../objects/src/kit/hard-parts';
import { hexagon } from '../../objects/src/kit/hard-space';
import { PALETTE, shade, wornEdges } from '../../objects/src/kit/palette';
import {
  gridSurface,
  loftLoops,
  type PartBin,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
} from '../../objects/src/kit/shapes';
import { ballastBag, boxLoop, contactShade, soilLip } from '../../objects/src/kit/soft-parts';
import { gland } from '../../objects/src/objects/antenna/gland';
import { smooth } from '../../objects/src/objects/antenna/mast';
import { thinTube, v } from '../power-kit/plain';
import { CRATE, HOT_TO, OPENING, VENT } from './form';
import { flange } from './pipes';

const MIDDLE = CRATE.lift + CRATE.height / 2;
const FRONT = CRATE.z + CRATE.width / 2;
/** Place in the front wall, from its middle, and out of it. */
const wall = (x: number, y: number, out = 0): Vector3 => v(CRATE.x + x, MIDDLE + y, FRONT + out);

export const BAY_LAMP = v(CRATE.x + OPENING.x + 0.2, MIDDLE + OPENING.y + 0.38, 0.55);

/** The crate of the turbine, open at the front. What is warm inside glows by night. */
export function addCrate(parts: PartBin, footing: Footing): void {
  const { x, z, length, width, height, lift } = CRATE;
  crateShell(parts, {
    at: { position: [x, MIDDLE, z], facing: [1, 0, 0] },
    width,
    height,
    depth: length,
    radius: 0.32,
    front: 'closed',
    back: 'closed',
    left: [
      {
        z: OPENING.x,
        y: OPENING.y,
        width: OPENING.width,
        height: OPENING.height,
        radius: OPENING.radius,
      },
    ],
    hoops: [1.62],
  });
  addBay(parts);
  addLid(parts);
  // Heat that is left over goes out through fins on the roof and at the back.
  for (const dz of [-0.62, 0.02])
    radiator(parts, {
      at: {
        position: [x - 0.75, lift + height + 0.36, z + dz],
        facing: [0, 0, 1],
      },
      width: 2.5,
      height: 0.62,
      depth: 0.16,
      pitch: 0.16,
    });
  for (const dx of [-1.85, 0.35])
    parts.add(
      'hard',
      softBox([0.09, 0.42, 1.1], [x + dx, lift + height + 0.16, z - 0.28], 0.02),
      PALETTE.shellDark,
    );
  grabRail(parts, {
    at: { position: wall(1.62, 0.05, 0.03), facing: [0, 0, 1], turn: Math.PI / 2 },
    length: 0.7,
  });
  const loop = boxLoop(v(x, 0, z), length - 0.12, width - 0.12, 0.26);
  for (const dx of [-1.8, 0, 1.8])
    parts.add(
      'hard',
      softBox([0.34, lift + 0.16, width - 0.2], [x + dx, lift / 2 - 0.06, z], 0.015),
      PALETTE.woodDark,
    );
  contactShade(parts, loop, { reachMeters: 0.5, strength: 0.65, detail: 0.4 });
  soilLip(parts, footing, loop, {
    heightMeters: 0.22,
    reachMeters: 0.85,
    overlapMeters: 0.12,
    detail: 0.55,
    seed: 4,
  });
  for (const [i, dx] of [-1.25, 0.4].entries())
    ballastBag(parts, footing, {
      from: v(x + dx - 0.78, 0, FRONT + 0.3),
      to: v(x + dx + 0.76, 0, FRONT + 0.33 + 0.04 * i),
      outward: v(0, 0, 1),
      depthMeters: 0.6,
      heightMeters: 0.44,
      detail: 0.5,
      seed: i * 2 + 3,
      tone: 1 - i * 0.05,
    });
  // Power goes out at the right end.
  const lie = footing === 'deck' ? 0.05 : 0.03;
  for (const [i, dz] of [0.25, 0.48].entries()) {
    const from = v(x + length / 2 - 0.03, 0.62, dz);
    gland(parts, from, v(1, 0, 0), 0.05);
    parts.add(
      'hard',
      rope(
        smooth(
          [
            from,
            from.clone().add(v(0.16, 0, 0)),
            from.clone().add(v(0.42, -0.2, 0.03)),
            v(from.x + 0.62, 0.07, dz + 0.08),
            v(from.x + 1, lie, dz + 0.32 + i * 0.12),
            v(from.x + 1.5, footing === 'deck' ? lie : -0.07, dz + 0.9 + i * 0.2),
          ],
          5,
        ),
        0.05,
        8,
      ),
      PALETTE.rubber,
    );
  }
}

function addBay(parts: PartBin): void {
  // A lining behind the opening makes a niche of its own.
  const hole = roundedRectangle(OPENING.width, OPENING.height, OPENING.radius, 7);
  const row = (grow: number, out: number): Vector3[] =>
    hole.map((p) =>
      wall(
        OPENING.x + p.x * (1 + (grow * 2) / OPENING.width),
        OPENING.y + p.y * (1 + (grow * 2) / OPENING.height),
        out,
      ),
    );
  parts.add(
    'bay',
    loftLoops([row(0, 0.0), row(0.03, -0.14), row(0.1, -0.2), row(0.12, -1.2)], {
      capEnd: true,
      orient: false,
    }),
    shade(PALETTE.shellInside, 0.95),
  );
  parts.add(
    'hard',
    loftLoops(
      [row(0.09, 0.0), row(0.085, 0.045), row(0.02, 0.055), row(-0.012, 0.03), row(-0.012, -0.1)],
      {
        orient: false,
      },
    ),
    wornEdges(PALETTE.shellDark),
  );
  // The turbine: hot in at the left, a fat drum, and the generator on the same shaft.
  const y = MIDDLE + OPENING.y - 0.06;
  const [x0, zt] = [CRATE.x + OPENING.x, 0.32];
  const lathe = (profile: readonly (readonly [number, number])[], color = PALETTE.shell): void => {
    const loops = profile.map(([r, dx]) =>
      Array.from({ length: 30 }, (_, i) => {
        const angle = (i / 30) * Math.PI * 2;
        return v(x0 + dx, y + Math.sin(angle) * r, zt + Math.cos(angle) * r);
      }),
    );
    parts.add('bay', loftLoops(loops, { capStart: true, capEnd: true }), color);
  };
  lathe(
    [
      [0.2, -1.32],
      [0.2, -0.98],
      [0.34, -0.94],
      [0.34, -0.86],
      [0.3, -0.84],
      [0.43, -0.3],
      [0.43, -0.12],
      [0.47, -0.1],
      [0.47, 0],
    ],
    shade(PALETTE.shell, 1.1),
  );
  lathe(
    [
      [0.1, 0],
      [0.1, 0.26],
    ],
    PALETTE.steel,
  );
  lathe(
    [
      [0.3, 0.26],
      [0.36, 0.3],
      [0.36, 1.02],
      [0.3, 1.06],
      [0.2, 1.1],
    ],
    PALETTE.shellDark,
  );
  for (let i = 0; i < 7; i += 1)
    lathe(
      [
        [0.36, 0.36 + i * 0.09],
        [0.4, 0.365 + i * 0.09],
        [0.4, 0.385 + i * 0.09],
        [0.36, 0.39 + i * 0.09],
      ],
      PALETTE.shellDark,
    );
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2;
    parts.add(
      'bay',
      hexagon(
        v(x0 + 0.0, y + Math.sin(angle) * 0.44, zt + Math.cos(angle) * 0.44),
        v(1, 0, 0),
        0.02,
        0.025,
      ),
      PALETTE.steel,
    );
  }
  parts.add('bay', softBox([2.2, 0.14, 0.7], [x0, y - 0.52, zt], 0.02), PALETTE.fitting);
  for (const dx of [0.42, 0.72])
    pressureGauge(parts, {
      at: { position: [x0 + dx, MIDDLE + OPENING.y + 0.44, -0.04] },
      radius: 0.09,
      reading: dx,
      groups: { hard: 'bay', fittings: 'bay' },
    });
  parts.add(
    'bay',
    rope(
      smooth(
        [v(HOT_TO.x + 0.1, HOT_TO.y, 0), v(x0 - 1.45, y + 0.12, 0.12), v(x0 - 1.25, y, zt)],
        5,
      ),
      0.17,
      14,
    ),
    PALETTE.steel,
  );
  lampStrip(parts, {
    at: {
      position: [BAY_LAMP.x, MIDDLE + OPENING.y + OPENING.height / 2 + 0.02, 0.72],
      facing: [0, -1, 0.3],
    },
    length: 1.1,
    width: 0.06,
  });
}

/** The wall that was here is now the roof of whoever reads the dials. */
function addLid(parts: PartBin): void {
  const tilt = 0.3;
  const hinge = wall(OPENING.x, OPENING.y + OPENING.height / 2 + 0.16, 0.05);
  const on = (dx: number, reach: number, up: number): Vector3 =>
    hinge
      .clone()
      .add(
        v(
          dx,
          reach * Math.sin(tilt) + up * Math.cos(tilt),
          reach * Math.cos(tilt) - up * Math.sin(tilt),
        ),
      );
  const plan = (out: number, up: number): Vector3[] =>
    roundedRectangle(
      OPENING.width + 0.22 + out * 2,
      OPENING.height + 0.1 + out * 2,
      0.3 + out,
      5,
    ).map((p) => on(p.x, p.y + OPENING.height / 2 + 0.06, up));
  parts.add(
    'hard',
    loftLoops(
      [
        plan(-0.16, 0.03),
        plan(-0.12, 0),
        plan(0, 0),
        plan(0.012, 0.05),
        plan(-0.02, 0.085),
        plan(-0.15, 0.09),
      ],
      { capStart: true, capEnd: true },
    ),
    (_p, n) => (n.y < -0.4 ? PALETTE.shellInside : n.y < 0.55 ? PALETTE.shellDark : PALETTE.shell),
  );
  for (const side of [-1, 1]) {
    const dx = side * (OPENING.width / 2 + 0.02);
    parts.add(
      'fittings',
      rod(wall(OPENING.x + dx * 1.045, 0.18, 0.05), on(dx, 0.98, -0.01), 0.018, 9),
      PALETTE.steel,
    );
    parts.add(
      'hard',
      rod(on(dx * 0.7 - 0.09, 0, 0.02), on(dx * 0.7 + 0.09, 0, 0.02), 0.035, 12),
      PALETTE.fitting,
    );
  }
}

/** Steam that did its work, or has to get out at once, leaves here under a hood of cloth. */
export function addVent(parts: PartBin): void {
  const top = VENT.y + 2.5;
  const { x, z } = VENT;
  flange(parts, v(x, VENT.y + 0.06, z), v(0, 1, 0), 0.36, 10);
  parts.add('hard', thinTube([v(x, VENT.y - 0.05, z), v(x, top, z)], 0.2, 22), PALETTE.shell);
  parts.add(
    'hard',
    thinTube([v(x, VENT.y + 1.18, z), v(x, VENT.y + 1.42, z)], 0.24, 22),
    PALETTE.fitting,
  );
  // A cowl like on old ships: hoops, cloth, and an open mouth turned out of the wind.
  const hoops = [
    { at: v(0, -0.32, 0), turn: 0, r: 0.24 },
    { at: v(0, 0.05, 0), turn: 0, r: 0.27 },
    { at: v(0.03, 0.42, 0), turn: 0.18, r: 0.36 },
    { at: v(0.15, 0.78, 0), turn: 0.62, r: 0.47 },
    { at: v(0.45, 1.05, 0), turn: 1.12, r: 0.56 },
    { at: v(0.86, 1.13, 0), turn: 1.5, r: 0.61 },
  ];
  const around = 28;
  const ring = (index: number, grow = 0, along = 0): Vector3[] => {
    const { at, turn, r } = hoops[index]!;
    const axis = v(Math.sin(turn), Math.cos(turn), 0);
    const a = v(Math.cos(turn), -Math.sin(turn), 0);
    return Array.from({ length: around }, (_, i) => {
      const angle = (i / around) * Math.PI * 2;
      return v(x, top, z)
        .add(at)
        .addScaledVector(axis, along)
        .addScaledVector(a, Math.cos(angle) * (r + grow))
        .add(v(0, 0, Math.sin(angle) * (r + grow)));
    });
  };
  const rows: Vector3[][] = [];
  const tones: number[] = [];
  for (let i = 0; i + 1 < hoops.length; i += 1)
    for (const f of [0, 0.12, 0.32, 0.5, 0.68, 0.88]) {
      const bow = Math.sqrt(1 - (1 - Math.min(1, Math.min(f, 1 - f) / 0.4)) ** 2);
      const [p, q] = [ring(i), ring(i + 1)];
      const middle = p.reduce((s, c) => s.add(c), v(0, 0, 0)).divideScalar(around);
      const next = q.reduce((s, c) => s.add(c), v(0, 0, 0)).divideScalar(around);
      const center = middle.lerp(next, f);
      rows.push(
        p.map((c, k) => {
          const point = c.clone().lerp(q[k]!, f);
          return point.addScaledVector(
            point.clone().sub(center).normalize(),
            (i === 0 ? 0.015 : 0.05) * bow,
          );
        }),
      );
      tones.push(0.87 + 0.13 * bow);
    }
  rows.push(ring(hoops.length - 1));
  tones.push(0.87);
  parts.add('canvas', gridSurface(rows, { closed: true }), (_p, _n, index) =>
    shade(PALETTE.canvas, tones[Math.floor(index / around)]!),
  );
  for (const [i] of hoops.entries()) {
    const isMouth = i === hoops.length - 1;
    parts.add(
      isMouth ? 'hard' : 'canvas',
      isMouth
        ? rope(ring(i, 0.005), 0.032, 9, true)
        : gridSurface([ring(i, 0.006, -0.03), ring(i, 0.012, 0), ring(i, 0.006, 0.03)], {
            closed: true,
          }),
      isMouth ? PALETTE.shellDark : PALETTE.webbing,
    );
  }
  // Lines to the roof keep it from turning.
  for (const [dx, dz] of [
    [-1.1, -0.55],
    [0.55, 0.95],
  ] as const)
    parts.add(
      'canvas',
      thinTube([v(x, top + 0.02, z), v(x + dx, VENT.y + 0.02, z + dz)], 0.012, 5),
      PALETTE.webbing,
    );
}

/** A pole with a lamp on the front leg of the mast lights the valves. */
export function addWorkLamp(parts: PartBin, on: Vector3, target: Vector3): Vector3 {
  const reach = target.clone().sub(on).setY(0).normalize();
  const head = on
    .clone()
    .addScaledVector(reach, 0.75)
    .add(v(0, 0.12, 0));
  parts.add(
    'hard',
    thinTube(
      [
        on,
        on
          .clone()
          .lerp(head, 0.6)
          .add(v(0, 0.12, 0)),
        head,
      ],
      0.03,
      8,
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.05, 0.06],
        [0.12, 0.02],
        [0.2, -0.09],
        [0.19, -0.09],
        [0.11, 0.0],
      ],
      head.toArray(),
      20,
    ),
    PALETTE.shell,
  );
  parts.add(
    'glow',
    turned(
      [
        [0.13, -0.075],
        [0.13, -0.055],
      ],
      head.toArray(),
      16,
    ),
    PALETTE.linen,
  );
  return head.clone().add(v(0, -0.14, 0));
}
