import type { Color, Vector3 } from 'three';
import { clampedWindow } from '../../kit/hard-parts';
import { bolt, smoothTurned } from '../../kit/hard-space';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  loftLoops,
  orientOutward,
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
  stage,
} from '../../kit/shapes';
import {
  circleLoop,
  contactShade,
  groundAnchor,
  type Spot,
  stay,
  strap,
} from '../../kit/soft-parts';
import { v3 } from './furnish';
import { addFrames, baysOf, FRAME, holesOf, hood, isPlated, onTank } from './landed-envelope';
import { END, type LandedForm, LOCK, TANK, WINDOW } from './landed-form';
import { MovedBin, shiftBy } from './moved-bin';

/** Factory white outside, and the green primer wherever the ship was cut open. */
export const WHITE = blend(PALETTE.linen, PALETTE.steel, 0.12);
export const WHITE_OLD = blend(PALETTE.linen, PALETTE.steel, 0.42);
export const PRIMER = blend(PALETTE.shell, PALETTE.shellInside, 0.62);
export const DARK = PALETTE.shellDark;
/** The big window came out of the side of the ship, with its frame. */
const FRAME_PAINT = blend(PALETTE.shell, PALETTE.shellInside, 0.3);

const RAD = Math.PI / 180;

/** What is left of the ship's plating: the belly, both ends, and the fields around the windows. */
function addTank(parts: PartBin, form: LandedForm): void {
  const { left } = form;
  const { right, radius, y } = TANK;
  const holes = holesOf(form);
  const columns = [
    ...Array.from({ length: 15 }, (_, i) => lerp(left, right, i / 14)),
    ...baysOf(form).flatMap(({ x0, x1 }) => [x0, x1]),
    ...holes.flatMap(({ x, halfWidth }) => [x - halfWidth, x + halfWidth]),
  ].sort((a, b) => a - b);
  const angles = [
    ...Array.from({ length: 61 }, (_, i) => (-90 + i * 6) * RAD),
    ...holes.flatMap(({ angle, halfAngle }) => [angle - halfAngle, angle + halfAngle]),
  ].sort((a, b) => a - b);
  parts.add(
    'hard',
    gridSurface(
      angles.map((a) => columns.map((x) => onTank(x, a, radius))),
      {
        keep: (r, c) => {
          const [x, a] = [(columns[c]! + columns[c + 1]!) / 2, (angles[r]! + angles[r + 1]!) / 2];
          const isCut = holes.some(
            (h) => Math.abs(x - h.x) < h.halfWidth && Math.abs(a - h.angle) < h.halfAngle,
          );
          return !isCut && isPlated(form, x, a);
        },
      },
    ),
    WHITE,
  );
  const ends = form.isLong ? [left, right] : [left];
  for (const x of ends) {
    const inward = x === left ? 0.06 : -0.06;
    const rows = (
      [
        [-0.08, 0],
        [-0.05, 0.05],
        [0.05, 0.05],
        [0.08, 0],
      ] as const
    ).map(([dx, up]) =>
      Array.from({ length: 65 }, (_, i) =>
        onTank(x + inward + dx, (i / 64) * Math.PI * 2, radius + up),
      ),
    );
    parts.add('hard', gridSurface(rows, { flip: true }), WHITE_OLD);
  }
  const dome = Array.from({ length: 13 }, (_, i): [number, number] => {
    const t = (i / 12) * (Math.PI / 2);
    return [Math.max(0.004, radius * Math.cos(t) ** 0.86), TANK.dome * Math.sin(t)];
  });
  for (const x of ends)
    parts.add(
      'hard',
      place(smoothTurned(dome, 48), [x, y, 0], [0, ((x === left ? -1 : 1) * Math.PI) / 2, 0]),
      WHITE,
    );
  // Eight welded gores meet at the pole of the dome, and one sees them from the hill.
  for (const x of ends)
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      const side = x === left ? -1 : 1;
      parts.add(
        'hard',
        rope(
          dome.slice(0, 11).map(([r, out]) => onTank(x + side * (out + 0.004), a, r + 0.004)),
          0.014,
          5,
        ),
        WHITE_OLD,
      );
    }
  // The manhole through which men with brushes once climbed into the tank.
  const end = left - TANK.dome;
  if (form.isLong && form.smallWindows >= 2)
    clampedWindow(parts, {
      at: { position: [end - 0.02, y, 0], facing: [-1, 0, 0] },
      groups: { lining: 'snug' },
      width: 0.76,
      height: 0.76,
      radius: 0.38,
      depth: 0.5,
      reach: 0.17,
      boltPitch: 0.2,
      detail: 0.6,
    });
  else
    parts.add(
      'hard',
      place(
        turned(
          [
            [0.5, -0.06],
            [0.5, 0.02],
            [0.46, 0.045],
            [0.02, 0.05],
          ],
          [0, 0, 0],
          36,
        ),
        v3(end, y, 0),
        [0, 0, Math.PI / 2],
      ),
      WHITE_OLD,
    );
}

function addWindows(parts: PartBin, form: LandedForm): void {
  const at = (x: number, y: number, z: number): Vector3 =>
    v3(WINDOW.x + x, WINDOW.y + y, WINDOW.z + z);
  // A box carries the load of the shell around the hole that was cut into it.
  parts.add(
    'hard',
    profileRing(
      { width: WINDOW.width, height: WINDOW.height, radius: WINDOW.radius, cornerSteps: 10 },
      [
        [0.26, -0.52],
        [0.15, -0.3],
        [0.15, -0.06],
      ],
      at,
      { orient: false },
    ),
    PRIMER,
  );
  clampedWindow(parts, {
    at: { position: [WINDOW.x, WINDOW.y, WINDOW.z] },
    groups: { lining: 'room' },
    width: WINDOW.width,
    height: WINDOW.height,
    radius: WINDOW.radius,
    depth: 0.47,
    stand: 0.002,
    reach: 0.17,
    innerReach: 0.14,
    sill: true,
    detail: 0.8,
    framePaint: wornEdges(FRAME_PAINT),
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.42),
  });
  addPorthole(parts, form.porthole, [0, 0, 1], 'snug');
}

function addPorthole(
  parts: PartBin,
  position: Vector3,
  facing: [number, number, number],
  room: string,
): void {
  clampedWindow(parts, {
    at: { position, facing },
    groups: { lining: room },
    width: 0.62,
    height: 0.62,
    radius: 0.31,
    depth: 0.36,
    reach: 0.15,
    boltPitch: 0.2,
    detail: 0.6,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.2),
  });
}

/**
 * The end where the hold was sawn open. A plate closes it around the window, and the shares of the
 * push that the window cannot take go through six stiffeners to the first frame.
 */
function addSawnEnd(home: PartBin): void {
  const z = END.z;
  const steps = 96;
  const hole = roundedRectangle(WINDOW.width + 0.04, WINDOW.height + 0.04, WINDOW.radius, 9, 12);
  const middle = v3(0, WINDOW.y - TANK.y, 0);
  const inner = hole.map((p) => v3(p.x, p.y + middle.y, 0));
  const rings = [0, 0.4, 0.6, 0.8, 1].map((t) =>
    inner.map((p) => {
      const edge = p.clone().setLength(TANK.radius);
      const at = p.clone().lerp(edge, t);
      // The plate is dished, as every plate is that holds air, and flat where the window sits.
      const bulge = 0.055 * (1 - smoothstep(0.55, 1, t));
      return v3(at.x, TANK.y + at.y, z + bulge);
    }),
  );
  home.add('hard', gridSurface(rings, { closed: true, flip: true }), WHITE);
  const rim = (r: number, dz: number): Vector3[] =>
    Array.from({ length: steps }, (_, i) => {
      const a = (i / steps) * Math.PI * 2;
      return v3(r * Math.cos(a), TANK.y + r * Math.sin(a), z + dz);
    });
  home.add(
    'hard',
    gridSurface(
      [
        rim(1.7, 0.02),
        rim(1.72, 0.07),
        rim(1.93, 0.07),
        rim(1.95, 0.03),
        rim(1.95, -0.1),
        rim(1.84, -0.1),
      ],
      {
        closed: true,
      },
    ),
    PRIMER,
  );
  for (let i = 0; i < 30; i += 1) {
    const a = ((i + 0.5) / 30) * Math.PI * 2;
    home.add(
      'fittings',
      bolt(1.83 * Math.cos(a), TANK.y + 1.83 * Math.sin(a), z + 0.07, 0.02),
      PALETTE.steel,
    );
  }
  for (const degrees of [-125, -90, -55, 55, 90, 125]) {
    const a = degrees * RAD;
    const start = degrees < 0 ? 1.08 : 0.98;
    const at = (r: number): Vector3 => v3(r * Math.cos(a), TANK.y + r * Math.sin(a), z + 0.05);
    home.add('hard', rod(at(start / Math.abs(Math.sin(a))), at(1.72), 0.035, 8), PRIMER);
  }
  clampedWindow(home, {
    at: { position: [0, WINDOW.y, z + 0.06] },
    groups: { lining: 'room' },
    width: WINDOW.width,
    height: WINDOW.height,
    radius: WINDOW.radius,
    depth: 0.4,
    stand: 0.002,
    reach: 0.17,
    innerReach: 0.1,
    sill: true,
    detail: 0.8,
    framePaint: wornEdges(FRAME_PAINT),
    liningPaint: blend(PALETTE.shellInside, PALETTE.linen, 0.3),
  });
}

/** The very piece of hull that was cut out, hinged above the hole it left. */
function addShutter(parts: PartBin): void {
  const width = WINDOW.width + 0.16;
  const arc = WINDOW.height + 0.1;
  const hinge = v3(WINDOW.x, WINDOW.y + WINDOW.height / 2 + 0.27, WINDOW.z + 0.1);
  const lift = 98 * RAD;
  const top = 0.42;
  const [cos, sin] = [Math.cos(lift), Math.sin(lift)];
  // Drawn as it hung in the hull: x along it, y down from the hinge, z out. Then swung up.
  const at = (x: number, down: number, out: number): Vector3 => {
    const a = top - down / TANK.radius;
    const r = TANK.radius + out;
    const y = r * Math.sin(a) - TANK.radius * Math.sin(top);
    const z = r * Math.cos(a) - TANK.radius * Math.cos(top);
    return v3(hinge.x + x, hinge.y + y * cos + z * sin, hinge.z - y * sin + z * cos);
  };
  const outline = roundedRectangle(width, arc, WINDOW.radius, 7, 10);
  const ring = (share: number, out: number, inset = 0): Vector3[] =>
    outline.map((p) =>
      at(p.x * share * (1 - inset / width), 0.05 + arc / 2 - p.y * share * (1 - inset / arc), out),
    );
  const shares = [1, 0.8, 0.6, 0.4, 0.2, 0.004];
  parts.add(
    'hard',
    gridSurface(
      shares.map((s) => ring(s, 0, 0.03)),
      { closed: true },
    ),
    WHITE,
  );
  parts.add(
    'hard',
    gridSurface(
      shares.map((s) => ring(s, -0.06, 0.03)),
      { closed: true, flip: true },
    ),
    PRIMER,
  );
  parts.add(
    'hard',
    loftLoops([ring(1, 0, 0.03), ring(1, -0.012), ring(1, -0.048), ring(1, -0.06, 0.03)], {
      orient: false,
    }),
    WHITE_OLD,
  );
  // The ship's own frames, still riveted to its inner face.
  const beam = (points: Vector3[], wide: number, tall: number): void => {
    const away = points.map(() => v3(0, -1, 0));
    parts.add('hard', webbing(points, away, wide, tall), shade(PRIMER, 0.8));
  };
  for (const x of [-0.92, -0.46, 0, 0.46, 0.92])
    beam(
      Array.from({ length: 8 }, (_, i) => at(x, lerp(0.16, arc - 0.04, i / 7), -0.058)),
      0.036,
      0.05,
    );
  for (const down of [0.5, 1.15])
    beam(
      [-1, 0, 1].map((side) => at(side * (width / 2 - 0.08), down, -0.058)),
      0.05,
      0.075,
    );
  parts.add(
    'fittings',
    rod(hinge.clone().add(v3(-1.12, 0, 0)), hinge.clone().add(v3(1.12, 0, 0)), 0.02, 12),
    PALETTE.steel,
  );
  for (const x of [-0.95, 0, 0.95]) {
    parts.add(
      'hard',
      softBox([0.15, 0.1, 0.2], [hinge.x + x, hinge.y - 0.02, hinge.z - 0.1], 0.014),
      DARK,
    );
    parts.add(
      'hard',
      softBox([0.11, 0.05, 0.26], [hinge.x + x, hinge.y + 0.015, hinge.z + 0.12], 0.012),
      DARK,
    );
  }
  for (const side of [-1, 1]) {
    const foot = v3(WINDOW.x + side * (WINDOW.width / 2 + 0.11), WINDOW.y + 0.36, WINDOW.z + 0.05);
    const head = at(side * (width / 2 - 0.1), 1.0, -0.09);
    const middle = foot.clone().lerp(head, 0.55);
    parts.add('hard', rod(foot, middle, 0.024, 12), DARK);
    parts.add('fittings', rod(middle, head, 0.013, 10), PALETTE.steel);
    for (const p of [foot, head])
      parts.add('hard', softBox([0.055, 0.07, 0.07], p.toArray(), 0.012), DARK);
  }
}

/**
 * The house's own way out. If the deck went down, this envelope would fill, the slings would be
 * cut from the legs, and the hull would float off alone. It has lain folded above it ever since.
 */
function addReserve(parts: PartBin, y: number, x0: number, long: number): void {
  const round = 0.3;
  const color = blend(PALETTE.accent, PALETTE.canvas, 0.22);
  const bands = [0.2, 0.5, 0.8];
  const rows = Array.from({ length: 41 }, (_, i) => {
    const u = i / 40;
    const end = Math.min(u, 1 - u) / 0.11;
    const close = end >= 1 ? 1 : Math.max(0.05, Math.sqrt(1 - (1 - end) ** 2));
    const pinch = bands.reduce((sum, b) => sum + 0.17 * Math.exp(-(((u - b) / 0.028) ** 2)), 0);
    return Array.from({ length: 28 }, (__, k) => {
      const a = (k / 28) * Math.PI * 2;
      const fold = 1 + 0.05 * Math.sin(a * 7 + Math.sin(u * 9) * 1.5) * close;
      const r = round * close * (1 - pinch) * fold;
      return v3(
        x0 + long * u,
        y + r * Math.sin(a) * (Math.sin(a) < 0 ? 0.62 : 0.9),
        r * 1.35 * Math.cos(a),
      );
    });
  });
  parts.add('cloth', orientOutward(gridSurface(rows, { closed: true })), color);
  for (const b of bands) {
    const x = x0 + long * b;
    const path = Array.from({ length: 29 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2;
      return v3(
        x,
        y + round * 0.8 * Math.sin(a) * (Math.sin(a) < 0 ? 0.8 : 1),
        round * 1.2 * Math.cos(a),
      );
    });
    const out = path.map((p) => v3(0, p.y - y, p.z).normalize());
    parts.add('cloth', webbing(path, out, 0.075, 0.012), PALETTE.webbing);
    parts.add(
      'hard',
      softBox([0.1, 0.05, 0.075], [x, y + 0.02, round * 1.2 + 0.012], 0.014),
      PALETTE.wool,
    );
  }
}

/** Where the slings go around: clear of every window, and with the weight between them. */
export const slingsOf = (form: LandedForm): [number, number] =>
  form.isLong ? [form.left + 0.44, 0.38] : [form.left + 0.9, 0.24];

/**
 * The legs of the lander, stood up in pairs with a beam across. The hull hangs between them in two
 * broad slings, as a boat hangs in its hoist, and no part of it touches the deck.
 */
function addHoist(yard: PartBin, form: LandedForm): void {
  const { leg, lift } = form.build;
  const middle = TANK.y + lift;
  const top = middle + TANK.radius + 0.42;
  const slings = slingsOf(form);
  const [half, wide] = [2.16, 2.82];
  const sling = blend(PALETTE.accent, PALETTE.webbing, 0.3);
  slings.forEach((x, i) => stage(`hoist ${i}`, () => addPair(x)));
  function addPair(x: number): void {
    for (const side of [-1, 1]) {
      landingLeg(yard, v3(x, top, side * half), v3(x, 0, side * wide), leg);
      yard.add(
        'hard',
        softBox([0.24, 0.3, 0.26], [x, top - 0.02, side * half], 0.03, [0, 0, 0], 2),
        DARK,
      );
    }
    yard.add(
      'hard',
      softBox([0.13, 0.2, half * 2], [x, top + 0.02, 0], 0.025, [0, 0, 0], 2),
      WHITE_OLD,
    );
    // Drilled out by hand, to save the weight of a child.
    for (let k = -4; k <= 4; k += 1)
      for (const face of [-1, 1])
        yard.add(
          'hard',
          rod(
            v3(x + face * 0.06, top + 0.02, k * 0.42),
            v3(x + face * 0.067, top + 0.02, k * 0.42),
            0.055,
            14,
          ),
          shade(DARK, 0.45),
        );
    // The sling: from one end of the beam, under the keel, to the other end.
    const r = TANK.radius + 0.1;
    const hook = v3(x, top - 0.2, 2.0);
    const lean = Math.atan2(hook.y - middle, hook.z);
    const leave = lean - Math.acos(Math.min(1, r / Math.hypot(hook.y - middle, hook.z)));
    const around = Array.from({ length: 41 }, (_, i) => {
      const a = lerp(leave, -Math.PI - leave, i / 40);
      return {
        p: v3(x, middle + r * Math.sin(a), r * Math.cos(a)),
        n: v3(0, Math.sin(a), Math.cos(a)),
      };
    });
    const first = around[0]!;
    const last = around[40]!;
    const path = [hook, ...around.map(({ p }) => p), hook.clone().setZ(-hook.z)];
    const out = [first.n, ...around.map(({ n }) => n), last.n];
    stage('slings', () => yard.add('cloth', webbing(path, out, 0.24, 0.016), sling));
    for (const side of [-1, 1]) {
      const at = hook.clone().setZ(hook.z * side);
      yard.add(
        'fittings',
        rod(at.clone().add(v3(-0.16, 0, 0)), at.clone().add(v3(0.16, 0, 0)), 0.026, 10),
        PALETTE.steel,
      );
      for (const dx of [-0.14, 0.14])
        yard.add(
          'fittings',
          rod(at.clone().add(v3(dx, 0, 0)), v3(x + dx * 0.4, top - 0.06, at.z), 0.014, 8),
          PALETTE.steel,
        );
    }
  }
  // One beam along both keeps the pairs from falling over, and carries what must not weigh on cloth.
  const [a, b] = slings;
  yard.add('hard', rod(v3(a - 0.45, top + 0.2, 0), v3(b + 0.35, top + 0.2, 0), 0.075, 14), DARK);
  for (const [x, sign] of [
    [a, 1],
    [b, -1],
  ] as const)
    for (const side of [-1, 1])
      yard.add(
        'fittings',
        rod(v3(x, top + 0.04, side * 1.5), v3(x + sign * 1.5, top + 0.2, 0), 0.016, 8),
        PALETTE.steel,
      );
  stage('reserve', () => addReserve(yard, top + 0.46, a + 0.7, b - a - 1.5));
  // It may sway a hand's width, no more: two thin lines at each end lead down to the deck.
  for (const [x, dx] of [
    [a, -0.7],
    [b, 0.5],
  ] as const)
    for (const side of [-1, 1]) stage('tethers', () => addTether(x, dx, side));
  function addTether(x: number, dx: number, side: number): void {
    const from = v3(x, middle + 1.96 * Math.sin(-52 * RAD), side * 1.96 * Math.cos(-52 * RAD));
    const at = v3(x + dx, 0, side * 0.7);
    const ring = groundAnchor(yard, 'deck', {
      at,
      pull: from.clone().sub(at).normalize(),
      detail: 0.5,
    });
    stay(yard, from, ring, { radiusMeters: 0.011, detail: 0.5, screwMeters: 0 });
  }
}

/** Two straps over the roof hold a hull that lies on its belly. */
function addStraps(parts: PartBin, form: LandedForm): void {
  const reach = TANK.radius + 0.09;
  for (const x of slingsOf(form))
    for (const side of [1, -1]) {
      const far = 2.62;
      const height = TANK.y + form.build.lift;
      const leave = -Math.atan2(height, far) + Math.acos(reach / Math.hypot(height, far));
      const [a0, a1] = side > 0 ? [92 * RAD, leave] : [88 * RAD, Math.PI - leave];
      const path: Spot[] = Array.from({ length: 34 }, (_, i) => {
        const a = lerp(a0, a1, i / 33);
        return {
          point: form.up(onTank(x, a, reach)),
          normal: v3(0, Math.sin(a), Math.cos(a)),
        };
      });
      const at = v3(x, 0, side * far);
      const pull = path[33]!.point.clone().sub(at).normalize();
      strap(parts, path, {
        widthMeters: 0.16,
        color: blend(PALETTE.accent, PALETTE.webbing, 0.3),
        group: 'cloth',
        ring: groundAnchor(parts, 'deck', { at, pull, detail: 0.6 }),
        stitched: false,
        buckle: 'ratchet',
        buckleMeters: 0.62,
      });
    }
}

const saddlesOf = ({ left, isLong }: LandedForm): number[] =>
  isLong
    ? [left + 0.95, left + 2.1, -2.2, -1.15, -0.1]
    : [left + 0.3, left + 1.75, left + 3.0, left + 4.3];

/** Where the slings tore, a row of short props stands under the hull, and wedges lift it off them. */
function addProps(parts: PartBin, form: LandedForm): void {
  const { leg } = form.build;
  for (const x of saddlesOf(form)) {
    const isBesideWindow = form.isLong && x > WINDOW.x - 1.5;
    const [a0, a1] = [-148 * RAD, (isBesideWindow ? -40 : -32) * RAD];
    const wide = 0.13;
    const rows = (
      [
        [-wide, 0],
        [-wide, 0.07],
        [-wide * 0.75, 0.1],
        [wide * 0.75, 0.1],
        [wide, 0.07],
        [wide, 0],
      ] as const
    ).map(([dx, up]) =>
      Array.from({ length: 27 }, (_, i) => {
        const u = i / 26;
        const thin = 0.2 + 0.8 * smoothstep(0, 0.1, Math.min(u, 1 - u));
        return form.up(onTank(x + dx, lerp(a0, a1, u), TANK.radius + up * thin));
      }),
    );
    parts.add('hard', gridSurface(rows, { flip: true }), DARK);
    for (const side of [1, -1]) {
      const degrees = isBesideWindow && side > 0 ? 45 : 33;
      const a = (side > 0 ? -degrees : degrees - 180) * RAD;
      const head = form.up(onTank(x, a - side * 0.12, TANK.radius + 0.1));
      prop(parts, v3(x, 0, side * 2.42), head, leg * 0.58);
    }
  }
}

/** A short round post with a plate at each end, driven in with a wedge. */
export function prop(parts: PartBin, foot: Vector3, head: Vector3, radius: number): void {
  parts.add('hard', rod(foot.clone().setY(0.05), head, radius, 16), WHITE_OLD);
  const lean = Math.atan2(head.x - foot.x, head.z - foot.z);
  parts.add(
    'hard',
    softBox([radius * 3.6, 0.07, radius * 4.4], [foot.x, 0.035, foot.z], 0.014, [0, lean, 0]),
    DARK,
  );
  parts.add(
    'hard',
    softBox([radius * 2.9, 0.09, radius * 2.2], [foot.x, 0.1, foot.z], 0.014, [0.25, lean, 0]),
    PALETTE.wood,
  );
  parts.add('hard', rod(head.clone().lerp(foot, 0.09), head, radius * 1.5, 16), DARK);
  contactShade(parts, circleLoop(foot, radius * 2), {
    reachMeters: 0.2,
    strength: 0.6,
    detail: 0.5,
  });
}

/**
 * Water in sacks: what they drink, what they wash with, and what goes over the side first. They
 * hang below the keel, where they also keep the hull upright. One pull at the red cord drops them.
 */
function addBallast(yard: PartBin, form: LandedForm): void {
  const wet = blend(PALETTE.ink, PALETTE.canvas, 0.5);
  const [a, b] = slingsOf(form);
  if (form.weight === 2) {
    // Nothing can hang below a hull that lies on its belly. The sacks lean on it instead.
    const spots = form.isLong ? [form.left + 1.5, -2.72, -1.68, -0.62] : [a + 1.65, a + 2.9];
    for (const [i, x] of spots.entries())
      for (const side of form.isLong ? [1] : [1, -1]) {
        const foot = v3(x, 0.02, side * (2.02 + 0.06 * (i % 2)));
        sack(yard, foot, 0.3, 0.56, shade(wet, 0.94 + 0.05 * (i % 3)), 0.16);
        contactShade(yard, circleLoop(foot.clone().setY(0), 0.26), {
          reachMeters: 0.16,
          strength: 0.55,
          detail: 0.4,
        });
      }
    return;
  }
  const count = 4;
  const tall = form.weight === 0 ? 1.0 : 0.66;
  const y = TANK.y + form.build.lift - TANK.radius * Math.sin(66 * RAD) - 0.1;
  const z = (TANK.radius + 0.1) * Math.cos(66 * RAD);
  const [from, to] = [a + 0.8, b - 0.8];
  yard.add('hard', rod(v3(from - 0.4, y, z), v3(to + 0.4, y, z), 0.032, 10), DARK);
  const cord: Vector3[] = [];
  for (let i = 0; i < count; i += 1) {
    const x = lerp(from, to, i / (count - 1));
    sack(yard, v3(x, y - tall - 0.1, z), 0.31, tall, shade(wet, 0.94 + 0.05 * (i % 3)));
    yard.add('fittings', rod(v3(x, y, z), v3(x, y - 0.12, z), 0.018, 8), PALETTE.steel);
    yard.add('hard', softBox([0.08, 0.07, 0.06], [x, y - 0.03, z + 0.04], 0.014), PALETTE.wool);
    cord.push(v3(x, y - 0.03, z + 0.08));
    if (i + 1 < count) cord.push(v3(x + (to - from) / (count - 1) / 2, y - 0.14, z + 0.08));
  }
  yard.add('cloth', rope(cord, 0.011, 5), PALETTE.wool);
  const grip = cord[cord.length - 1]!.clone().add(v3(0.3, -0.12, 0.04));
  yard.add(
    'cloth',
    rod(cord[cord.length - 1]!, grip.clone().add(v3(0, 0.08, 0)), 0.011, 5),
    PALETTE.wool,
  );
  yard.add(
    'hard',
    rope(
      circleLoop(v3(0, 0, 0), 0.075, 18).map((p) => v3(grip.x + p.x, grip.y + p.z, grip.z)),
      0.015,
      8,
      true,
    ),
    PALETTE.wool,
  );
}

/** A skin full of water, tied at the neck. `slump` is how much it gives way below. */
function sack(
  parts: PartBin,
  foot: Vector3,
  radius: number,
  tall: number,
  color: Color,
  slump = 0,
): void {
  const outline = [
    [0.02, 0],
    [0.62 + slump * 2, 0.02],
    [0.93 + slump, 0.13],
    [1, 0.3],
    [0.94, 0.5],
    [0.76, 0.7],
    [0.42, 0.85],
    [0.2, 0.92],
    [0.3, 1],
    [0.02, 1],
  ] as const;
  const rows = outline.map(([r, y], j) =>
    Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      const fold = j > 4 && j < 9 ? 1 + 0.09 * Math.sin(a * 5) : 1;
      return foot
        .clone()
        .add(v3(Math.cos(a) * r * radius * fold, y * tall, Math.sin(a) * r * radius * fold));
    }),
  );
  parts.add('cloth', orientOutward(gridSurface(rows, { closed: true })), color);
  parts.add(
    'cloth',
    turned(
      [
        [radius * 0.24, tall * 0.905],
        [radius * 0.3, tall * 0.92],
        [radius * 0.24, tall * 0.935],
      ],
      foot.toArray(),
      10,
    ),
    PALETTE.rope,
  );
}

/** An outer sleeve, a bright piston, and a dished foot that was made for soil, not for a deck. */
export function landingLeg(parts: PartBin, top: Vector3, foot: Vector3, radius: number): void {
  const ankle = foot.clone().setY(0.13);
  const at = (t: number): Vector3 => top.clone().lerp(ankle, t);
  parts.add('hard', rod(at(0), at(0.52), radius, 18), WHITE_OLD);
  parts.add('hard', rod(at(0.49), at(0.55), radius * 1.2, 18), DARK);
  parts.add('fittings', rod(at(0.5), at(1), radius * 0.64, 14), PALETTE.steel);
  parts.add('hard', rod(at(0.94), at(1), radius * 0.95, 14), DARK);
  const wide = 0.22 + radius * 1.4;
  parts.add(
    'fittings',
    turned(
      [
        [wide * 0.8, 0],
        [wide, 0.045],
        [wide, 0.065],
        [wide * 0.93, 0.065],
        [wide * 0.72, 0.03],
        [wide * 0.3, 0.07],
        [wide * 0.2, 0.16],
      ],
      foot.toArray(),
      32,
    ),
    shade(PALETTE.steel, 0.9),
  );
  contactShade(parts, circleLoop(foot, wide * 0.8), {
    reachMeters: 0.16,
    strength: 0.6,
    detail: 0.6,
  });
}

/**
 * The way from the hull to the lock has folds, because the two sway apart. A ring clamps them at
 * each end: one is welded to the hull, and one sits on a neck that goes into the lock. Drawn beside
 * the lock, with `start` where the hull ends.
 */
function addBellows(porch: PartBin, z: number, start: number, sunk: number): void {
  const to = LOCK.x - 1.48;
  const from = start + 0.02;
  const y = LOCK.neckY;
  const along = (outline: [number, number][], color: Color, group: string): void => {
    porch.add(group, place(smoothTurned(outline, 48), [0, y, z], [0, Math.PI / 2, 0]), color);
  };
  const r = LOCK.neck;
  const count = Math.max(4, Math.round((to - from) / 0.11));
  const folds = Array.from({ length: count * 8 + 1 }, (_, i): [number, number] => {
    const u = i / (count * 8);
    const wave = 0.5 - 0.5 * Math.cos(u * count * Math.PI * 2);
    return [r - 0.03 + 0.085 * wave ** 0.8, lerp(from, to, u)];
  });
  along(folds, blend(PALETTE.webbing, PALETTE.steel, 0.4), 'cloth');
  for (const [a, b] of [
    [from - sunk, from + 0.03],
    [to - 0.03, LOCK.x - 0.6],
  ] as const)
    along(
      [
        [r - 0.05, a],
        [r - 0.05, b],
      ],
      WHITE_OLD,
      'hard',
    );
  // What of the neck stands beside the round lock is closed with a dished plate.
  along(
    [
      [r - 0.05, LOCK.x - 0.61],
      [r - 0.12, LOCK.x - 0.53],
      [0.004, LOCK.x - 0.46],
    ],
    WHITE_OLD,
    'hard',
  );
  for (const x of [from, to]) {
    along(
      [
        [r - 0.06, x - 0.045],
        [r + 0.075, x - 0.045],
        [r + 0.085, x - 0.035],
        [r + 0.085, x + 0.035],
        [r + 0.075, x + 0.045],
        [r - 0.06, x + 0.045],
      ],
      DARK,
      'hard',
    );
    for (let i = 0; i < 20; i += 1) {
      const a = ((i + 0.5) / 20) * Math.PI * 2;
      const at = v3(x, y + Math.sin(a) * (r + 0.09), z + Math.cos(a) * (r + 0.09));
      porch.add(
        'fittings',
        softBox([0.055, 0.03, 0.03], at.toArray(), 0.008, [-a, 0, 0]),
        PALETTE.steel,
      );
    }
  }
}

export function addLandedHull(parts: PartBin, form: LandedForm): void {
  const tank = new MovedBin(parts, form.tank());
  const yard = new MovedBin(parts, form.tank(false));
  const home = new MovedBin(parts, shiftBy(0, form.build.lift, 0));
  stage('tank', () => {
    addTank(tank, form);
    addFrames(tank, form);
    if (form.isLong) return;
    addSawnEnd(home);
    tank.add('hard', rope(hood().hoop, form.build.rib * 1.1, 8), FRAME);
  });
  if (form.isLong) {
    stage('windows', () => addWindows(tank, form));
    stage('shutter', () => addShutter(tank));
  } else {
    stage('windows', () => {
      for (const [i, { x }] of holesOf(form).entries())
        addPorthole(
          tank,
          onTank(x, Math.PI - 0.06, TANK.radius + 0.05),
          [0, 0, -1],
          i ? 'room' : 'snug',
        );
    });
  }
  // The hull ends at its dome, or at the round of its side.
  const [start, sunk] = form.isLong ? [0.58, 0.32] : [0.6, 0.45];
  stage('bellows', () =>
    addBellows(new MovedBin(parts, form.porchMatrix()), form.neckZ, start, sunk),
  );
  if (form.weight === 2) {
    stage('props', () => addProps(yard, form));
    stage('straps', () => addStraps(yard, form));
    stage('reserve', () =>
      addReserve(yard, TANK.y + form.build.lift + TANK.radius + 0.32, form.left + 0.9, 2.3),
    );
  } else stage('hoist', () => addHoist(yard, form));
  stage('ballast', () => addBallast(yard, form));
  contactShade(
    yard,
    [
      v3(form.left, 0, -0.75),
      v3(form.left, 0, 0.75),
      v3(TANK.right, 0, 0.75),
      v3(TANK.right, 0, -0.75),
    ],
    {
      reachMeters: 1,
      strength: form.weight === 2 ? 0.7 : 0.36 - 0.1 * form.build.lift,
    },
  );
}
