import { CatmullRomCurve3, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  type Paint,
  type PartBin,
  rope,
  smoothstep,
  webbing,
} from '../../kit/shapes';
import { lathe, slab } from './smith';

/** The group of everything inside the chamber, which shares one computed lamp. */
export const CHAMBER = 'chamber';

type Local = (x: number, y: number, z: number) => Vector3;
type Ring = readonly [y: number, rx: number, rz: number, z?: number];

const CLOTH = PALETTE.canvas;
const DARK = PALETTE.shellDark;
const UP = new Vector3(0, 1, 0);

const ringOf = (count: number, point: (angle: number) => Vector3): Vector3[] =>
  Array.from({ length: count }, (_, i) => point((i / count) * Math.PI * 2));

const curve = (points: readonly Vector3[], count: number): Vector3[] =>
  new CatmullRomCurve3([...points], false, 'centripetal').getPoints(count);

/** A turn of a superellipse: rounder than a box, fuller than an egg. */
const full = (value: number, power: number): number => Math.sign(value) * Math.abs(value) ** power;

/** How far a place is below its neighbors: folds of loose cloth keep their shade. */
const SHADE_OF_FOLD = 0.72;

/** Height of the hook above the floor: the helmet then hangs at the height of the round windows. */
export const HOOK_HEIGHT = 1.83;
const NECK = 1.335;
const HEAD = 1.5;

/**
 * The suit of whoever goes out next. Nobody is in it: it hangs by its shoulders from a hook, its
 * hard chest keeps its shape, and arms and legs hang down flat and folded. `foot` is the point on
 * the floor below its neck.
 */
export function addSuit(
  parts: PartBin,
  foot: Vector3,
  options: { turn: number; hook: Vector3; isWhole: boolean },
): void {
  const { turn, hook, isWhole } = options;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const at: Local = (x, y, z) =>
    new Vector3(foot.x + x * cos + z * sin, foot.y + y, foot.z - x * sin + z * cos);
  const way = (x: number, y: number, z: number): Vector3 => at(x, y, z).sub(at(0, 0, 0));
  const put = (rows: Vector3[][], paint: Paint): void => {
    parts.add(CHAMBER, orientOutward(gridSurface(rows, { closed: true })), paint);
  };
  const hull = (
    rings: readonly Ring[],
    paint: Paint,
    power = 0.86,
    sides = isWhole ? 24 : 16,
  ): void =>
    put(
      rings.map(([y, rx, rz, z = 0]) =>
        ringOf(sides, (a) =>
          at(full(Math.cos(a), power) * rx, y, z + full(Math.sin(a), power) * rz),
        ),
      ),
      paint,
    );

  // The hard upper body: a shell with a rolled lower rim that the soft part is clamped to.
  hull(
    [
      [NECK + 0.012, 0.112, 0.108],
      [NECK - 0.004, 0.13, 0.118],
      [NECK - 0.022, 0.165, 0.128],
      [NECK - 0.05, 0.198, 0.14],
      [NECK - 0.095, 0.214, 0.15],
      [NECK - 0.17, 0.212, 0.153],
      [NECK - 0.25, 0.2, 0.147],
      [NECK - 0.32, 0.188, 0.139],
      [NECK - 0.345, 0.184, 0.136],
      [NECK - 0.35, 0.17, 0.124],
    ],
    PALETTE.linen,
    0.84,
  );
  hull(
    [
      [0.992, 0.176, 0.128],
      [0.99, 0.193, 0.144],
      [0.984, 0.197, 0.148],
      [0.966, 0.197, 0.148],
      [0.96, 0.193, 0.144],
      [0.958, 0.17, 0.122],
    ],
    DARK,
    0.84,
  );
  // The soft lower body has sunk into itself, in folds, because nothing fills it.
  const soft: Ring[] = [];
  const folds = isWhole ? 20 : 14;
  for (let i = 0; i <= folds; i += 1) {
    const u = i / folds;
    const fold = 0.0115 * Math.sin(u * (isWhole ? 21 : 14)) * (1 - smoothstep(0.55, 0.9, u));
    const wide = lerp(0.176, 0.168, u) * (1 - 0.32 * smoothstep(0.8, 1, u));
    const deep = lerp(0.124, 0.092, smoothstep(0, 0.6, u)) * (1 - 0.45 * smoothstep(0.8, 1, u));
    soft.push([lerp(0.962, 0.665, u), wide + fold, deep + fold, 0.012 * u]);
  }
  hull(soft, (_position, normal) => shade(CLOTH, normal.y < -0.35 ? SHADE_OF_FOLD : 1), 0.9);

  /** A sleeve or a leg: a tube of cloth that is flat where it is empty and folds at its joint. */
  const limb = (
    points: readonly Vector3[],
    width: (u: number) => number,
    joint: number,
    flatness: number,
  ): Vector3[] => {
    const path = curve(points, isWhole ? 30 : 18);
    const last = path.length - 1;
    const side = way(1, 0, 0);
    const rows = path.map((center, i) => {
      const u = i / last;
      const tangent = path[Math.min(last, i + 1)]!.clone()
        .sub(path[Math.max(0, i - 1)]!)
        .normalize();
      const across = side.clone().addScaledVector(tangent, -side.dot(tangent)).normalize();
      const front = tangent.clone().cross(across);
      const near = Math.exp(-(((u - joint) / 0.13) ** 2));
      const fold = 0.0085 * Math.sin((u - joint) * 78) * near + 0.003 * Math.sin(u * 31);
      const r = width(u) + fold;
      return ringOf(isWhole ? 14 : 10, (a) =>
        center
          .clone()
          .addScaledVector(across, Math.cos(a) * r)
          .addScaledVector(front, Math.sin(a) * r * flatness),
      );
    });
    put(rows, (_position, normal) => shade(CLOTH, normal.y < -0.4 ? SHADE_OF_FOLD : 1));
    return path;
  };
  const ring = (
    center: Vector3,
    axis: Vector3,
    radius: number,
    paint: Paint,
    length = 0.026,
  ): void => {
    parts.add(
      CHAMBER,
      lathe(
        [
          [radius - 0.012, 0],
          [radius, 0, 0.004],
          [radius, length, 0.004],
          [radius - 0.012, length],
        ],
        center,
        axis,
        isWhole ? 22 : 14,
      ),
      paint,
    );
  };
  for (const side of [-1, 1]) {
    const arm = limb(
      [
        [0.15, 1.262, 0],
        [0.212, 1.232, 0.002],
        [0.25, 1.15, 0.008],
        [0.262, 1.0, 0.014],
        [0.26, 0.88, 0.034],
        [0.25, 0.765, 0.062],
      ].map(([x, y, z]) => at(side * x!, y!, z!)),
      (u) => lerp(0.074, 0.05, smoothstep(0.05, 0.9, u)),
      0.58,
      0.8,
    );
    const wrist = arm.at(-1)!;
    const down = wrist.clone().sub(arm.at(-3)!).normalize();
    ring(wrist.clone().addScaledVector(down, -0.012), down, 0.052, DARK);
    ring(wrist.clone().addScaledVector(down, 0.016), down, 0.047, PALETTE.steel, 0.012);
    addGlove(
      parts,
      wrist.clone().addScaledVector(down, 0.024),
      down,
      way(side, 0, 0),
      way(0, 0, 1),
    );
    // From the round window nobody can see what hangs below the hip.
    if (!isWhole) continue;
    const leg = limb(
      [
        [0.085, 0.76, 0.0],
        [0.092, 0.66, 0.01],
        [0.1, 0.52, 0.022],
        [0.105, 0.38, 0.014],
        [0.1, 0.262, 0.0],
      ].map(([x, y, z]) => at(side * x!, y!, z!)),
      (u) => lerp(0.092, 0.068, smoothstep(0, 0.8, u)),
      0.52,
      0.66,
    );
    const ankle = leg.at(-1)!;
    ring(ankle.clone().setY(ankle.y - 0.014), UP, 0.068, DARK, 0.024);
    // The end is open: the boots stand under the bench.
    parts.add(
      CHAMBER,
      lathe(
        [
          [0.062, 0],
          [0.05, 0.02],
          [0.0005, 0.03],
        ],
        ankle.clone().setY(ankle.y - 0.013),
        UP,
        20,
      ),
      PALETTE.rubber,
    );
  }
  // Neck: a dark ring that locks, with a bright one that turns in it.
  ring(at(0, NECK + 0.002, 0), UP, 0.128, DARK, 0.03);
  ring(at(0, NECK + 0.032, 0), UP, 0.12, PALETTE.steel, 0.014);
  addHelmet(parts, (x, y, z) => at(x, y + HEAD, z + 0.012), isWhole ? 32 : 22);
  addChest(parts, at, way);
  // The pack stays on the suit. Its frame rests against the wall and keeps the whole upright.
  const pack = slab(0.31, 0.5, 0.06, 0.12, 0.018, 8);
  pack.rotateY(turn).translate(...at(0, 1.1, -0.27).toArray());
  parts.add(CHAMBER, pack, PALETTE.shell);
  // A sling from the hook to both shoulders carries it.
  for (const side of [-1, 1]) {
    const path = curve(
      [
        hook.clone().addScaledVector(way(side, 0, 0), 0.008),
        hook.clone().add(way(side * 0.05, -0.08, 0.004)),
        at(side * 0.15, 1.52, -0.07),
        at(side * 0.166, 1.36, -0.075),
        at(side * 0.166, 1.3, -0.055),
      ],
      14,
    );
    parts.add(
      CHAMBER,
      webbing(
        path,
        path.map((_, i) => way(side * lerp(0.2, 0.9, i / 14), 0.2, 0.7).normalize()),
        0.034,
        0.006,
      ),
      PALETTE.accent,
    );
  }
}

/** An empty glove hangs open: a flat palm, four fingers with their folds, and a thumb. */
function addGlove(
  parts: PartBin,
  wrist: Vector3,
  down: Vector3,
  outward: Vector3,
  front: Vector3,
): void {
  // Thumbs look forward, palms look at the thigh.
  const place = (along: number, wide: number, thick: number): Vector3 =>
    wrist
      .clone()
      .addScaledVector(down, along)
      .addScaledVector(front, wide)
      .addScaledVector(outward, thick);
  const cloth = PALETTE.ballast;
  const palm = (
    [
      [0, 0.04, 0.036],
      [0.012, 0.041, 0.034],
      [0.03, 0.036, 0.026],
      [0.055, 0.04, 0.022],
      [0.085, 0.043, 0.019],
      [0.104, 0.041, 0.016],
      [0.112, 0.034, 0.008],
    ] as const
  ).map(([along, wide, thick]) =>
    ringOf(18, (a) => place(along, full(Math.cos(a), 0.8) * wide, full(Math.sin(a), 0.8) * thick)),
  );
  parts.add(CHAMBER, orientOutward(gridSurface(palm, { closed: true })), cloth);
  const finger = (points: Vector3[], radius: number): void => {
    const path = curve(points, 6);
    parts.add(
      CHAMBER,
      rope(
        path,
        (u) =>
          radius *
          (1 - 0.1 * Math.max(0, Math.cos(u * Math.PI * 4.4))) *
          Math.sqrt(Math.max(0.02, 1 - Math.max(0, (u - 0.8) / 0.2) ** 2)),
        9,
      ),
      cloth,
    );
  };
  [0.062, 0.074, 0.07, 0.056].forEach((length, i) => {
    const wide = 0.031 - i * 0.0205;
    finger(
      [
        place(0.096, wide, 0),
        place(0.096 + length * 0.45, wide * 1.08, -0.004),
        place(0.096 + length, wide * 1.1, -0.018 - i * 0.002),
      ],
      0.0108,
    );
  });
  finger(
    [place(0.032, 0.026, 0), place(0.062, 0.054, -0.004), place(0.098, 0.063, -0.014)],
    0.0125,
  );
}

/** On the chest: one block where air and power come in, and the hose that leads around to the pack. */
function addChest(parts: PartBin, at: Local, way: Local): void {
  const front = way(0, 0, 1);
  const turn = Math.atan2(front.x, front.z);
  const block = slab(0.15, 0.092, 0.018, 0.038, 0.006, 6);
  parts.add(
    CHAMBER,
    block.rotateY(turn).translate(...at(0, 1.13, 0.136).toArray()),
    PALETTE.fitting,
  );
  for (const x of [-0.04, 0.012])
    parts.add(
      CHAMBER,
      lathe(
        [
          [0.0195, 0],
          [0.0195, 0.014, 0.003],
          [0.013, 0.014],
          [0.012, 0.006],
          [0.0004, 0.006],
        ],
        at(x, 1.13, 0.172),
        front,
        22,
      ),
      PALETTE.steel,
    );
  parts.add(
    CHAMBER,
    lathe(
      [
        [0.011, 0],
        [0.011, 0.016, 0.004],
        [0.0004, 0.016],
      ],
      at(0.052, 1.13, 0.172),
      front,
      18,
    ),
    PALETTE.accent,
  );
  const hose = curve(
    [
      at(-0.04, 1.13, 0.176),
      at(-0.044, 1.12, 0.212),
      at(-0.085, 1.07, 0.222),
      at(-0.15, 1.05, 0.18),
      at(-0.205, 1.08, 0.08),
      at(-0.2, 1.12, -0.06),
      at(-0.16, 1.14, -0.17),
    ],
    26,
  );
  parts.add(
    CHAMBER,
    // Its ribs keep it open when it bends.
    rope(hose, (u) => 0.0135 + 0.0013 * Math.cos(u * 26 * Math.PI), 9),
    PALETTE.ink,
  );
}

/**
 * The hood stands open and empty: one looks through the frame of the visor on the pale lining
 * behind it, dark toward its edges.
 */
function addHelmet(parts: PartBin, at: Local, around: number): void {
  const size = [0.15, 0.16, 0.157] as const;
  const tilt = -0.07;
  const rim = (angle: number): { yaw: number; pitch: number } => {
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    const k = (Math.abs(s) ** 2.6 + Math.abs(c) ** 2.6) ** (-1 / 2.6);
    return { yaw: s * k * 0.86, pitch: c * k * 0.7 + tilt };
  };
  const on = (angle: number, back: number, grow = 1): Vector3 => {
    const { yaw, pitch } = rim(angle);
    const front = new Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    );
    // From the rim of the opening over the crown to the middle of the back.
    const axis = new Vector3(0, 0, -1);
    const full_ = front.angleTo(axis);
    const turned = front
      .clone()
      .multiplyScalar(Math.sin((1 - back) * full_) / Math.sin(full_))
      .addScaledVector(axis, Math.sin(back * full_) / Math.sin(full_));
    return at(turned.x * size[0] * grow, turned.y * size[1] * grow, turned.z * size[2] * grow);
  };
  const shell = Array.from({ length: 11 }, (_, i) =>
    ringOf(around, (a) => on(a, Math.min(0.999, i / 10))),
  );
  parts.add(CHAMBER, orientOutward(gridSurface(shell, { closed: true })), CLOTH);
  // Two ribs hold the hood in shape.
  for (const back of [0.33, 0.66])
    parts.add(
      CHAMBER,
      rope(
        Array.from({ length: 17 }, (_, i) => on(lerp(-1.75, 1.75, i / 16), back, 1.012)),
        0.0065,
        6,
      ),
      PALETTE.webbing,
    );
  const middle = at(0, -0.01, 0.1);
  const hollow = Array.from({ length: 9 }, (_, i) => {
    const u = i / 8;
    const depth = 0.17 * Math.sin((u * Math.PI) / 2);
    const back = at(0, 0, -depth).sub(at(0, 0, 0));
    return ringOf(around, (a) =>
      on(a, 0)
        .lerp(middle, u ** 1.7 * 0.995)
        .add(back),
    );
  });
  parts.add(CHAMBER, gridSurface(hollow, { closed: true }), (_position, _normal, index) => {
    const u = Math.floor(index / around) / 8;
    return blend(shade(PALETTE.rubber, 0.9), shade(PALETTE.lining, 0.1), smoothstep(0.1, 0.95, u));
  });
  parts.add(
    CHAMBER,
    rope(
      ringOf(around + 8, (a) => on(a, 0, 1.012)),
      0.0145,
      8,
      true,
    ),
    DARK,
  );
  // The pivots of the shield, one at each ear.
  for (const side of [-1, 1]) {
    const axis = at(side, 0, 0).sub(at(0, 0, 0));
    parts.add(
      CHAMBER,
      lathe(
        [
          [0.024, 0],
          [0.024, 0.016, 0.004],
          [0.0004, 0.018],
        ],
        at(side * 0.141, 0.0, -0.012),
        axis,
        22,
      ),
      PALETTE.steel,
    );
  }
  parts.add(
    CHAMBER,
    lathe(
      [
        [0.113, 0],
        [0.122, 0.022],
      ],
      at(0, NECK - HEAD + 0.04, -0.012),
      UP,
      24,
    ),
    CLOTH,
  );
}

/** A boot without anybody in it: a shaft that stands open, a round toe, and a thick sole. */
export function addBoot(parts: PartBin, spot: Vector3, heading: number): void {
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
  const at: Local = (x, y, z) =>
    new Vector3(spot.x + x * cos + z * sin, spot.y + y, spot.z - x * sin + z * cos);
  const rows = (rings: readonly Ring[], power: number): Vector3[][] =>
    rings.map(([y, rx, rz, z = 0]) =>
      ringOf(28, (a) => at(full(Math.cos(a), power) * rx, y, z + full(Math.sin(a), power) * rz)),
    );
  parts.add(
    CHAMBER,
    orientOutward(
      gridSurface(
        rows(
          [
            [0.03, 0.05, 0.128, 0.03],
            [0.055, 0.052, 0.13, 0.03],
            [0.085, 0.049, 0.118, 0.022],
            [0.115, 0.047, 0.088, 0.0],
            [0.15, 0.05, 0.068, -0.016],
            [0.2, 0.054, 0.066, -0.02],
            [0.25, 0.057, 0.068, -0.02],
          ],
          0.86,
        ),
        { closed: true },
      ),
    ),
    shade(PALETTE.canvasSoil, 0.68),
  );
  parts.add(
    CHAMBER,
    gridSurface(
      rows(
        [
          [0.25, 0.057, 0.068, -0.02],
          [0.256, 0.053, 0.064, -0.02],
          [0.25, 0.048, 0.058, -0.02],
          [0.14, 0.044, 0.056, -0.02],
          [0.13, 0.002, 0.002, -0.02],
        ],
        0.86,
      ),
      { closed: true },
    ),
    (position) => (position.y - spot.y > 0.245 ? DARK : PALETTE.rubber),
  );
  parts.add(
    CHAMBER,
    orientOutward(
      gridSurface(
        rows(
          [
            [0.002, 0.052, 0.134, 0.032],
            [0.005, 0.056, 0.139, 0.032],
            [0.03, 0.057, 0.14, 0.032],
            [0.036, 0.053, 0.134, 0.032],
            [0.037, 0.01, 0.02, 0.032],
          ],
          0.86,
        ),
        { closed: true },
      ),
    ),
    PALETTE.rubber,
  );
}
