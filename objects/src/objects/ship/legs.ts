import type { Footing } from '../../contract';
import { PALETTE } from '../../kit/palette';
import { Bench, hexagon, smoothTurned } from '../../kit/hard-space';
import {
  clamp01,
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  place,
  rod,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { circleLoop, contactShade, groundAnchor, ribbon, strap } from '../../kit/soft-parts';
import { Color, ExtrudeGeometry, Shape, Vector3 } from 'three';
import { at3, FRAME, type Leg, LEGS } from './layout';

/** A sleeve around an axis, with a round profile of [distance along, radius]. */
function sleeve(
  from: Vector3,
  along: Vector3,
  profile: readonly (readonly [number, number])[],
  sides = 26,
) {
  const a = new Vector3(0, 1, 0).cross(along).normalize();
  const b = along.clone().cross(a);
  return orientOutward(
    gridSurface(
      profile.map(([d, r]) =>
        Array.from({ length: sides }, (_, i) => {
          const angle = (i / sides) * Math.PI * 2;
          return from
            .clone()
            .addScaledVector(along, d)
            .addScaledVector(a, Math.cos(angle) * r)
            .addScaledVector(b, Math.sin(angle) * r);
        }),
      ),
      { closed: true },
    ),
  );
}

export const FOOT_RADIUS = 0.62;

/** How much soil the landing pressed out from under a foot, in meters. */
const SINK = { soil: 0.055, ice: 0.02, deck: 0 } as const;

function addLeg(parts: PartBin, leg: Leg, footing: Footing): void {
  const { hip, foot } = leg;
  // People walk past the foot beside the stair.
  const isNear = hip.x > 0 && hip.z > 0;
  // The far legs are never seen from close by.
  const sides = isNear ? 26 : 18;
  const ankle = foot.clone().setY(0.36);
  const along = ankle.clone().sub(hip);
  const length = along.length();
  along.normalize();
  const at = (d: number): Vector3 => hip.clone().addScaledVector(along, d);
  const barrel = length * 0.55;
  const [sx, sz] = [Math.sign(hip.x), Math.sign(hip.z)];
  parts.add(
    'hard',
    softBox(
      [0.5, FRAME.top - FRAME.bottom - 0.03, 0.5],
      [hip.x, (FRAME.bottom + FRAME.top) / 2, hip.z],
      0.06,
      [0, 0, 0],
      2,
    ),
    PALETTE.fitting,
  );
  const tube: [number, number][] = [
    [0.1, 0.18],
    [barrel - 0.03, 0.18],
    [barrel, 0.16],
    [barrel, 0.05],
  ];
  for (let i = 0; i + 1 < tube.length; i += 1)
    parts.add('hard', sleeve(hip, along, [tube[i]!, tube[i + 1]!], sides), PALETTE.shell);
  for (const d of [0.32, barrel - 0.26])
    parts.add(
      'hard',
      sleeve(
        hip,
        along,
        [
          [d, 0.17],
          [d + 0.004, 0.207],
          [d + 0.016, 0.215],
          [d + 0.134, 0.215],
          [d + 0.146, 0.207],
          [d + 0.15, 0.17],
        ],
        sides,
      ),
      PALETTE.fitting,
    );
  // A rubber boot keeps grit off the piston. It is still pressed together from the landing.
  const folds = 6;
  const perFold = isNear ? 6 : 4;
  const boot = Array.from({ length: folds * perFold + 1 }, (_, i): [number, number] => [
    barrel - 0.01 + (i / (folds * perFold)) * (length - barrel - 0.5),
    0.13 - 0.03 * Math.cos((i / perFold) * Math.PI * 2),
  ]);
  parts.add('hard', sleeve(hip, along, boot, isNear ? 22 : 14), PALETTE.rubber);
  parts.add(
    'fittings',
    sleeve(
      hip,
      along,
      [
        [length - 0.54, 0.082],
        [length, 0.082],
      ],
      sides,
    ),
    PALETTE.steel,
  );
  for (const d of [barrel - 0.01, length - 0.55])
    parts.add(
      'hard',
      sleeve(
        hip,
        along,
        [
          [d, 0.08],
          [d + 0.004, 0.122],
          [d + 0.05, 0.122],
          [d + 0.054, 0.08],
        ],
        sides,
      ),
      PALETTE.fitting,
    );
  const knee = at(barrel - 0.185);
  // Two braces stop the leg from folding sideways or inward.
  for (const root of [
    at3(sx * 1.25, FRAME.bottom + 0.02, sz * (FRAME.halfZ - 0.18)),
    at3(sx * (FRAME.halfX - 0.06), FRAME.bottom + 0.12, sz > 0 ? -0.2 : -0.5),
  ]) {
    parts.add('hard', rod(root, knee, 0.06, 14), PALETTE.shellDark);
    parts.add('hard', softBox([0.2, 0.2, 0.2], root.toArray(), 0.03), PALETTE.fitting);
  }

  addAnkle(parts, ankle, along, isNear);
  addFoot(parts, foot, SINK[footing], isNear, Math.atan2(along.z, along.x));
  if (footing === 'deck') {
    contactShade(parts, circleLoop(foot, FOOT_RADIUS), { reachMeters: 0.16 });
    lashFoot(parts, leg, isNear);
  } else heapSoil(parts, leg, footing, isNear);
}

/** On a floating deck a sling around the socket of each foot runs to two rings in the deck. */
function lashFoot(parts: PartBin, { hip, foot }: Leg, isNear: boolean): void {
  const outward = Math.atan2(foot.z - hip.z, foot.x - hip.x);
  const [width, neck, y] = [0.06, 0.2, 0.225];
  const around = (angle: number, radius: number, height: number): Vector3 =>
    at3(foot.x + Math.cos(angle) * radius, height, foot.z + Math.sin(angle) * radius);
  const loop = Array.from({ length: 17 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2;
    return { point: around(angle, neck, y), normal: at3(Math.cos(angle), 0, Math.sin(angle)) };
  });
  parts.add('canvas', ribbon(loop, width, 0.012), PALETTE.webbing);
  for (const side of [-1, 1]) {
    const angle = outward + side * 0.85;
    const [from, at] = [around(angle, neck + 0.01, y + 0.01), around(angle, 1.22, 0)];
    const pull = from.clone().sub(at).normalize();
    const across = at3(-Math.sin(angle), 0, Math.cos(angle));
    const ring = groundAnchor(parts, 'deck', {
      at,
      pull,
      across,
      strapWidth: width,
      detail: isNear ? 0.6 : 0.25,
    });
    const normal = pull.clone().cross(across).normalize();
    if (normal.y < 0) normal.negate();
    const path = [0, 0.4, 0.74].map((share) => ({
      point: from.clone().lerp(ring.center, share),
      normal: normal.clone(),
    }));
    strap(parts, path, {
      widthMeters: width,
      stitched: false,
      ring,
      foldBackMeters: isNear ? 0.12 : 0,
      ...(isNear ? { buckle: 'cam', buckleMeters: 0.42 } : {}),
    });
  }
}

/** The pin lies across the leg, so that the foot can lean with the ground. */
function addAnkle(parts: PartBin, ankle: Vector3, along: Vector3, isNear: boolean): void {
  const pin = at3(0, 1, 0).cross(along).normalize();
  const at = (meters: number): Vector3 => ankle.clone().addScaledVector(pin, meters);
  parts.add('fittings', rod(at(-0.055), at(0.055), 0.1, isNear ? 28 : 16), PALETTE.steel);
  parts.add('fittings', rod(at(-0.17), at(0.17), 0.036, isNear ? 18 : 10), PALETTE.steel);
  const ear = new Shape();
  ear.moveTo(-0.13, -0.17);
  ear.lineTo(0.13, -0.17);
  ear.lineTo(0.088, 0.02);
  ear.absarc(0, 0, 0.092, 0.22, Math.PI - 0.22, false);
  ear.closePath();
  const turn = Math.atan2(pin.x, pin.z);
  for (const side of [-1, 1]) {
    const plate = new ExtrudeGeometry(ear, {
      depth: 0.03,
      bevelSize: 0.007,
      bevelThickness: 0.007,
      bevelSegments: 1,
      curveSegments: 8,
    }).translate(0, 0, side * 0.088 - 0.015);
    parts.add('hard', place(plate, ankle, [0, turn, 0]), PALETTE.fitting);
    const out = pin.clone().multiplyScalar(side);
    parts.add('fittings', hexagon(at(side * 0.11), out, 0.06, 0.036), PALETTE.steel);
  }
}

/** The dish, from its lower edge over a rolled rim to the socket: [radius, height]. */
const DISH = [
  [FOOT_RADIUS - 0.06, 0],
  [FOOT_RADIUS - 0.02, 0.003],
  [FOOT_RADIUS - 0.004, 0.018],
  [FOOT_RADIUS, 0.045],
  [FOOT_RADIUS - 0.006, 0.072],
  [FOOT_RADIUS - 0.024, 0.088],
  [FOOT_RADIUS - 0.045, 0.086],
  [FOOT_RADIUS - 0.062, 0.07],
  [FOOT_RADIUS - 0.08, 0.062],
  [0.46, 0.075],
  [0.36, 0.098],
  [0.27, 0.128],
  [0.22, 0.158],
  [0.195, 0.19],
  [0.185, 0.208],
  [0.17, 0.218],
  [0.02, 0.22],
] as const;

/** The same dish without the small steps in its rolls, for the feet that nobody bends down to. */
const PLAIN_DISH = DISH.filter((_, i) => ![1, 4, 7, 12, 14].includes(i));

const dishTop = (radius: number): number => {
  const rim = DISH.findIndex(([, height]) => height > 0.086);
  for (let i = rim; i + 1 < DISH.length; i += 1) {
    const [r0, y0] = DISH[i]!;
    const [r1, y1] = DISH[i + 1]!;
    if (radius >= r1) return lerp(y0, y1, clamp01((r0 - radius) / (r0 - r1)));
  }
  return 0.22;
};

function addFoot(parts: PartBin, foot: Vector3, sink: number, isNear: boolean, turn: number): void {
  const bench = new Bench(parts, {
    at: { position: foot.clone().setY(-sink), facing: [0, 1, 0] },
  });
  bench.add('hard', smoothTurned(isNear ? DISH : PLAIN_DISH, isNear ? 48 : 30), PALETTE.shell);
  // Ribs grow out of the socket and run out into the rolled rim.
  const rib = new Shape();
  rib.moveTo(0.15, 0.1);
  rib.lineTo(FOOT_RADIUS - 0.045, 0.045);
  rib.lineTo(FOOT_RADIUS - 0.045, 0.082);
  rib.quadraticCurveTo(0.31, 0.112, 0.17, 0.214);
  rib.closePath();
  const count = 9;
  for (let i = 0; i < count; i += 1) {
    const plate = new ExtrudeGeometry(rib, {
      depth: 0.022,
      bevelEnabled: isNear,
      bevelSize: 0.006,
      bevelThickness: 0.006,
      bevelSegments: 1,
      curveSegments: isNear ? 5 : 3,
    }).translate(0, 0, -0.011);
    parts.add(
      'hard',
      place(plate, [foot.x, -sink, foot.z], [0, -turn - ((i + 0.5) / count) * Math.PI * 2, 0]),
      PALETTE.shell,
    );
  }
}

/**
 * The foot slid outward as it took the load. It pushed the ground up into a heap on that side, and
 * the heap fell back over the rim.
 */
function heapSoil(
  parts: PartBin,
  { hip, foot }: Leg,
  footing: 'soil' | 'ice',
  isNear: boolean,
): void {
  const sink = SINK[footing];
  const amount = footing === 'soil' ? 1 : 0.4;
  const pushed = Math.atan2(foot.z - hip.z, foot.x - hip.x);
  const seed = foot.x + foot.z * 2;
  const around = isNear ? 56 : 32;
  const steps = [-1, -0.8, -0.55, -0.3, -0.1, 0.05, 0.13, 0.23, 0.36, 0.53, 0.76, 1];
  const wave = (angle: number, shift: number): number =>
    0.45 * Math.sin(angle * 3 + seed + shift) +
    0.33 * Math.sin(angle * 7 + seed * 1.7 + shift) +
    0.22 * Math.sin(angle * 13 + seed * 2.9 + shift);
  const rows = steps.map((u) =>
    Array.from({ length: around }, (_, i) => {
      const angle = (i / around) * Math.PI * 2;
      const load = (0.5 + 0.5 * Math.cos(angle - pushed)) ** 2.2 * amount;
      const inward = 0.03 + load * (0.17 + 0.09 * wave(angle, 0)) + 0.012 * wave(angle, 2);
      const outward = 0.42 + load * 0.75 + 0.07 * wave(angle, 4);
      const crest = (0.044 + 0.062 * load) * (1 + 0.22 * wave(angle, 1)) + 0.012 * amount;
      const radius = FOOT_RADIUS + u * (u < 0 ? inward : outward);
      let y: number;
      if (u < 0) {
        // Thin at its inner edge, where it lies on the plate.
        const cover = dishTop(radius) - sink + 0.002;
        y = Math.max(cover, lerp(cover, crest, smoothstep(-1.05, 0.05, u)));
      } else {
        const fall = ((1 - smoothstep(-0.22, 1, u)) / 0.92) ** 1.3;
        const lumps = 0.16 * wave(angle * 2 + u * 3, 5) * u * (1 - u) ** 2 * 5;
        y =
          Math.max(crest, dishTop(radius) - sink) * (fall + lumps) - smoothstep(0.85, 1, u) * 0.006;
      }
      return at3(foot.x + Math.cos(angle) * radius, y, foot.z + Math.sin(angle) * radius);
    }),
  );
  const geometry = gridSurface(rows, { closed: true });
  const normals = geometry.getAttribute('normal');
  const normal = new Vector3();
  const up = at3(0, 1, 0);
  for (let i = 0; i < normals.count; i += 1) {
    const u = steps[Math.floor(i / around)]!;
    normal.fromBufferAttribute(normals, i);
    if (normal.y < 0) normal.negate();
    // At its rim it takes the normal of the plain, so that light crosses without a step.
    normal.lerp(up, smoothstep(0.2, 0.85, u)).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  parts.add('ground', geometry, PALETTE.linen);
  // The line of contact, darkest where soil lies on metal.
  const film = [0, 2, 4, 6, 8, 10];
  const strength = [0.62, 0.36, 0.2, 0.12, 0.04, 0];
  parts.add(
    'contact',
    gridSurface(
      film.map((row) => rows[row]!.map((p) => p.clone().setY(p.y + 0.002))),
      { closed: true },
    ),
    (_p, _n, index) => {
      const s = strength[Math.floor(index / around)]!;
      return new Color(1 - s * 0.88, 1 - s * 0.94, 1 - s);
    },
  );
}

export function addLegs(parts: PartBin, footing: Footing): void {
  for (const leg of LEGS) addLeg(parts, leg, footing);
}
