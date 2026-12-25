import { Shape, ShapeGeometry, Vector3 } from 'three';
import { bottle, lampStrip, pressureDoor, steps } from '../../kit/hard-parts';
import { bolt, smoothTurned } from '../../kit/hard-space';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  loftLoops,
  type PartBin,
  place,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  smoothstep,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import { circleLoop, contactShade, groundAnchor, stay } from '../../kit/soft-parts';
import { v3 } from './furnish';
import { DECK, FLOOR, type LandedForm, LOCK, NOSE, PORCH } from './landed-form';
import { DARK, landingLeg, PRIMER, WHITE, WHITE_OLD } from './landed-hull';

const [FIRST, LAST] = [(-6 * Math.PI) / 180, (186 * Math.PI) / 180];
/** A point of the nose, seen from its axis. A quarter turn is its back. */
const onNose = (r: number, y: number, turn: number): Vector3 =>
  v3(NOSE.x + r * Math.cos(turn), y, NOSE.z - r * Math.sin(turn));

function addNose(parts: PartBin, form: LandedForm): void {
  const { nose } = form;
  const slopes = nose.map((_, i) => {
    const [a, b] = [nose[Math.max(0, i - 1)]!, nose[Math.min(nose.length - 1, i + 1)]!];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[1] - a[1]) / length, -(b[0] - a[0]) / length] as const;
  });
  const shell = (inset: number): Vector3[][] =>
    nose.map(([r, y], i) =>
      Array.from({ length: 33 }, (_, k) =>
        onNose(
          Math.max(0.004, r - slopes[i]![0] * inset),
          y - slopes[i]![1] * inset,
          lerp(FIRST, LAST, k / 32),
        ),
      ),
    );
  const top = form.build.noseTop;
  // The descent burned the tip, and the streaks reach down past the seam.
  parts.add('hard', gridSurface(shell(0)), (p) => {
    const around = Math.atan2(NOSE.z - p.z, p.x - NOSE.x);
    const streak = 2.1 + 0.4 * Math.sin(around * 7) + 0.25 * Math.sin(around * 17 + 1);
    const burnt = smoothstep(top - streak, top - streak * 0.3, p.y);
    return blend(WHITE, PALETTE.fitting, 0.8 * burnt);
  });
  parts.add('porch', gridSurface(shell(NOSE.wall), { flip: true }), PRIMER);

  // One bar runs up one side, over the tip, and down the other: here the two halves held together.
  const middle = nose.map(([r, y], i) => [
    Math.max(0, r - (slopes[i]![0] * NOSE.wall) / 2),
    y - (slopes[i]![1] * NOSE.wall) / 2,
  ]);
  const rail = [
    ...middle.map(([r, y]) => onNose(r!, y!, FIRST)),
    ...middle
      .slice(0, -1)
      .reverse()
      .map(([r, y]) => onNose(r!, y!, LAST)),
  ];
  const section = [
    [-0.075, -0.05],
    [-0.088, -0.035],
    [-0.088, 0.035],
    [-0.07, 0.052],
    [0.07, 0.052],
    [0.088, 0.035],
    [0.088, -0.035],
    [0.075, -0.05],
  ] as const;
  const frames = rail.map((p, i) => {
    const along = rail[Math.min(rail.length - 1, i + 1)]!.clone()
      .sub(rail[Math.max(0, i - 1)]!)
      .normalize();
    const out = along
      .clone()
      .cross(v3(0, 0, 1))
      .normalize();
    return section.map(([u, w]) =>
      p
        .clone()
        .addScaledVector(out, u)
        .add(v3(0, 0, w)),
    );
  });
  parts.add(
    'hard',
    loftLoops(
      [...section, section[0]].map((_, k) => frames.map((f) => f[k % section.length]!)),
      { closed: false },
    ),
    WHITE_OLD,
  );
  for (const turn of [FIRST, LAST])
    for (let y = 0.95; y < top - 0.75; y += 0.62) {
      const p = onNose(form.noseRadius(y) - NOSE.wall / 2, y, turn);
      parts.add('hard', softBox([0.065, 0.12, 0.03], [p.x, y, p.z + 0.055], 0.01), DARK);
      parts.add('fittings', bolt(p.x, y, p.z + 0.07, 0.016), PALETTE.steel);
    }
  const belt = (
    y: number,
    inset: number,
    tall: number,
    deep: number,
    group: string,
    color = WHITE_OLD,
  ): void => {
    const [a, b] = [form.noseRadius(y - tall), form.noseRadius(y + tall)];
    const rows = (
      [
        [a, -tall, 0],
        [a, -tall, deep],
        [b, tall, deep],
        [b, tall, 0],
      ] as const
    ).map(([r, dy, out]) =>
      Array.from({ length: 29 }, (_, k) =>
        onNose(r - inset + out, y + dy, lerp(FIRST + 0.03, LAST - 0.03, k / 28)),
      ),
    );
    for (let i = 0; i < 3; i += 1) parts.add(group, gridSurface([rows[i]!, rows[i + 1]!]), color);
  };
  for (const y of [NOSE.bend - 0.02, top - 1.6]) belt(y, 0, 0.05, 0.016, 'hard');
  // Frames and stringers stand open inside. The lantern grazes them.
  for (let y = 0.95; y < top - 0.9; y += 0.68)
    belt(y, NOSE.wall, 0.026, -0.08, 'porch', shade(PRIMER, 0.82));
  for (const degrees of [28, 59, 90, 121, 152]) {
    const turn = (degrees * Math.PI) / 180;
    const path = Array.from({ length: 14 }, (_, i) => {
      const y = lerp(0.7, top - 0.65, i / 13);
      return onNose(form.noseRadius(y) - NOSE.wall, y, turn);
    });
    const inward = path.map(() => v3(-Math.cos(turn), 0, Math.sin(turn)));
    parts.add('porch', webbing(path, inward, 0.045, 0.055), shade(PRIMER, 0.82));
  }

  for (const turn of [FIRST, LAST])
    contactShade(parts, circleLoop(onNose(NOSE.radius, 0, turn).setY(0), 0.1), {
      reachMeters: 0.25,
      strength: 0.6,
      detail: 0.5,
    });

  // A shell that was made to split the wind stands across it now, so it needs legs and wires.
  const { leg } = form.build;
  const feet: [number, Vector3][] = [
    [12, v3(6.2, 0, -0.35)],
    [68, v3(4.5, 0, -2.75)],
    [118, v3(1.95, 0, -2.85)],
  ];
  for (const [degrees, foot] of feet) {
    const turn = (degrees * Math.PI) / 180;
    const y = 3.2;
    const at = onNose(form.noseRadius(y) + 0.05, y, turn);
    parts.add('hard', softBox([0.13, 0.34, 0.3], at.toArray(), 0.03, [0, turn, 0]), DARK);
    landingLeg(parts, at, foot, leg * 1.05);
  }
  for (const [turn, x, z] of [
    [0.02, 6.55, 1.75],
    [0.7, 6.4, -2.35],
    [2.2, 1.2, -4.0],
  ] as const) {
    const y = top - 1.75;
    const from = onNose(form.noseRadius(y) + 0.02, y, turn);
    const at = v3(x, 0, z);
    const ring = groundAnchor(parts, 'deck', {
      at,
      pull: from.clone().sub(at).normalize(),
      detail: 0.6,
    });
    stay(parts, from, ring, { radiusMeters: 0.012 + leg * 0.05, detail: 0.6 });
    parts.add('hard', softBox([0.1, 0.12, 0.1], from.toArray(), 0.02, [0, turn, 0]), DARK);
  }

  const { lantern } = form;
  const hook = onNose(0.5, form.build.noseTop - 0.6, Math.PI / 2);
  parts.add(
    'fittings',
    rope([lantern.clone().add(v3(0, 0.14, 0)), lantern.clone().lerp(hook, 0.5), hook], 0.007, 6),
    DARK,
  );
  parts.add(
    'glow',
    softBox([0.17, 0.2, 0.17], lantern.toArray(), 0.05, [0, 0.4, 0], 2),
    PALETTE.linen,
  );
  for (const dy of [-0.115, 0.115])
    parts.add(
      'hard',
      softBox([0.2, 0.035, 0.2], [lantern.x, lantern.y + dy, lantern.z], 0.016, [0, 0.4, 0]),
      DARK,
    );
}

function addLock(parts: PartBin): void {
  const lean = (y: number): number => 1.1 - 0.105 * (y - DECK);
  parts.add(
    'hard',
    place(
      smoothTurned(
        [
          ...[0.45, 0.9, 1.4, 1.9, 2.4, 2.86].map((y): [number, number] => [lean(y), y]),
          [0.83, 2.98],
          [0.72, 3.07],
          [0.55, 3.15],
          [0.3, 3.2],
          [0.004, 3.22],
        ],
        64,
      ),
      [LOCK.x, 0, LOCK.z],
      [-Math.PI / 2, 0, 0],
    ),
    WHITE,
  );
  for (const y of [0.76, 2.82])
    parts.add(
      'hard',
      turned(
        [
          [lean(y), y - 0.05],
          [lean(y) + 0.04, y - 0.03],
          [lean(y) + 0.04, y + 0.03],
          [lean(y), y + 0.05],
        ],
        [LOCK.x, 0, LOCK.z],
        64,
      ),
      WHITE_OLD,
    );
  const door = v3(LOCK.x, FLOOR + LOCK.height / 2, LOCK.doorZ);
  parts.add(
    'hard',
    profileRing(
      { width: LOCK.width, height: LOCK.height, radius: 0.24, cornerSteps: 10 },
      [
        [0.16, -0.9],
        [0.16, -0.02],
        [0.15, 0],
        [0.1, 0],
      ],
      (x, y, z) => door.clone().add(v3(x, y, z)),
      { orient: false },
    ),
    WHITE_OLD,
  );
  // What one sees through the port: the pale wall of the lock, and the light on it.
  const back = new Shape(roundedRectangle(LOCK.width + 0.1, LOCK.height + 0.1, 0.26, 8));
  parts.add(
    'lock',
    new ShapeGeometry(back).translate(door.x, door.y, door.z - 0.5),
    PALETTE.shellInside,
  );
  parts.add(
    'lock',
    profileRing(
      { width: LOCK.width, height: LOCK.height, radius: 0.24, cornerSteps: 8 },
      [
        [0.03, -0.12],
        [0.03, -0.52],
      ],
      (x, y, z) => door.clone().add(v3(x, y, z)),
      { orient: false },
    ),
    PALETTE.shellInside,
  );
  pressureDoor(parts, {
    at: { position: door },
    width: LOCK.width,
    height: LOCK.height,
    radius: 0.24,
    hingeSide: 'right',
    leafPaint: shade(blend(PALETTE.wool, PALETTE.shell, 0.34), 0.78),
    detail: 0.8,
  });
  // A curved cut of hull keeps rain off the seal.
  const y = FLOOR + LOCK.height + 0.24;
  const brow = Array.from({ length: 25 }, (_, i) => {
    const t = (i / 24) * 2 - 1;
    const p = (dy: number, dz: number): Vector3 =>
      v3(LOCK.x + t * 0.72, y + dy - 0.15 * t * t, LOCK.doorZ + dz);
    return [p(0.07, -0.4), p(0.014, 0.42), p(-0.04, 0.43), p(-0.045, 0.4), p(0.03, -0.4)];
  });
  parts.add('hard', loftLoops(brow, { capStart: true, capEnd: true }), WHITE_OLD);
  lampStrip(parts, {
    at: { position: [LOCK.x, y - 0.02, LOCK.doorZ + 0.17], facing: [0, -1, 0.05] },
    length: 0.4,
    width: 0.1,
  });
}

/** Floor plates of the hold, laid as a porch. Where feet go every day they are paler. */
function addPorch(parts: PartBin, form: LandedForm): void {
  const count = 33;
  const wide = (PORCH.right - PORCH.left) / count;
  for (let i = 0; i < count; i += 1) {
    const x = PORCH.left + wide * (i + 0.5);
    const back =
      x > LOCK.x + 0.5
        ? NOSE.z - Math.sqrt(Math.max(0, 1.86 ** 2 - (x - NOSE.x) ** 2))
        : x > 1.35
          ? 0.7
          : 1.25;
    const board = shade(
      blend(PALETTE.ballast, PALETTE.wood, 0.25),
      0.72 + 0.06 * Math.sin(i * 2.4),
    );
    const cuts = 5;
    for (let k = 0; k < cuts; k += 1) {
      const [z0, z1] = [lerp(back, PORCH.front, k / cuts), lerp(back, PORCH.front, (k + 1) / cuts)];
      parts.add(
        'hard',
        softBox([wide - 0.014, 0.045, z1 - z0], [x, DECK - 0.023, (z0 + z1) / 2], 0.004),
        (p) => {
          const door = Math.exp(-(((p.x - LOCK.x) / 0.6) ** 4)) * smoothstep(1.4, 2, p.z);
          const along =
            0.8 *
            Math.exp(-(((p.z - 2.35) / 0.45) ** 4)) *
            smoothstep(-2.4, -0.8, p.x) *
            (1 - smoothstep(3.6, 4.6, p.x));
          return shade(board, 1 + 0.36 * Math.max(door, along));
        },
      );
    }
  }
  const middle = (PORCH.left + PORCH.right) / 2;
  parts.add(
    'hard',
    softBox(
      [PORCH.right - PORCH.left - 0.04, 0.15, 0.07],
      [middle, DECK - 0.125, PORCH.front - 0.06],
      0.014,
      [0, 0, 0],
      2,
    ),
    DARK,
  );
  for (const x of [PORCH.left + 0.06, PORCH.right - 0.06])
    parts.add('hard', softBox([0.07, 0.15, 1.9], [x, DECK - 0.125, 2.2], 0.014), DARK);
  const { posts, leg } = form.build;
  for (let i = 0; i < posts; i += 1)
    for (const z of [PORCH.front - 0.12, 1.65]) {
      const x = lerp(PORCH.left + 0.2, PORCH.right - 0.2, i / (posts - 1));
      const foot = v3(x, 0, z);
      parts.add('hard', rod(foot, foot.clone().setY(DECK - 0.06), leg * 0.62, 14), DARK);
      parts.add(
        'fittings',
        turned(
          [
            [leg * 1.9, 0],
            [leg * 1.9, 0.014],
            [leg * 0.8, 0.03],
          ],
          foot.toArray(),
          20,
        ),
        PALETTE.steel,
      );
      if (z > 2)
        contactShade(parts, circleLoop(foot, leg * 1.7), {
          reachMeters: 0.12,
          strength: 0.5,
          detail: 0.5,
        });
    }
  steps(parts, {
    at: { position: [LOCK.x, 0, PORCH.front - 0.01] },
    height: DECK,
    width: 1.4,
    count: 3,
    run: 0.29,
    handrail: 'both',
    paint: DARK,
  });
  contactShade(
    parts,
    [
      v3(PORCH.left, 0, 1.3),
      v3(PORCH.left, 0, PORCH.front),
      v3(PORCH.right, 0, PORCH.front),
      v3(PORCH.right, 0, 1.3),
    ],
    { reachMeters: 0.35, strength: 0.55 },
  );
}

/** The sheltered corner under the nose: a case to sit on, boots, a mop, and a bottle of air. */
function addNook(parts: PartBin): void {
  const turn = 0.62;
  const seat = v3(4.42, DECK, -0.28);
  parts.add(
    'porch',
    softBox([1.1, 0.42, 0.46], [seat.x, DECK + 0.21, seat.z], 0.05, [0, -turn, 0], 3),
    blend(PALETTE.shell, PALETTE.canvas, 0.12),
  );
  for (const s of [-0.36, 0.36])
    parts.add(
      'porch',
      softBox(
        [0.06, 0.44, 0.49],
        [seat.x + s * Math.cos(turn), DECK + 0.21, seat.z + s * Math.sin(turn)],
        0.016,
        [0, -turn, 0],
      ),
      DARK,
    );
  for (const [dx, dz, yaw] of [
    [-0.12, 0.42, 0.35],
    [0.12, 0.5, 0.1],
  ] as const) {
    const at = v3(seat.x - 0.1 + dx, DECK, seat.z + dz);
    parts.add(
      'porch',
      place(softBox([0.115, 0.03, 0.3], [0, 0.016, 0.03], 0.012), at, [0, yaw, 0]),
      DARK,
    );
    parts.add(
      'porch',
      place(softBox([0.1, 0.09, 0.26], [0, 0.07, 0.04], 0.042, [0, 0, 0], 2), at, [0, yaw, 0]),
      WHITE_OLD,
    );
    parts.add(
      'porch',
      place(
        turned(
          [
            [0.056, 0.08],
            [0.058, 0.2],
            [0.064, 0.33],
            [0.05, 0.335],
          ],
          [0, 0, -0.05],
          16,
        ),
        at,
        [0.05, yaw, 0],
      ),
      WHITE_OLD,
    );
  }
  const [foot, head] = [v3(4.95, DECK + 0.24, 1.0), v3(5.13, DECK + 1.62, 0.66)];
  parts.add('porch', rod(foot, head, 0.016, 10), PALETTE.wood);
  parts.add(
    'porch',
    place(
      turned(
        [
          [0.1, -0.23],
          [0.075, -0.1],
          [0.03, 0.02],
        ],
        [0, 0, 0],
        14,
      ),
      foot,
      [0.22, 0, 0.13],
    ),
    PALETTE.rope,
  );
  bottle(parts, {
    at: { position: [3.95, DECK, -0.95] },
    groups: { hard: 'porch', fittings: 'porch' },
    detail: 0.5,
  });
}

export function addLandedPorch(parts: PartBin, form: LandedForm): void {
  addNose(parts, form);
  addLock(parts);
  addPorch(parts, form);
  addNook(parts);
}
