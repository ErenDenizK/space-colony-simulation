import { type BufferGeometry, type Color, Vector3 } from 'three';
import { bent, laggedPipe } from '../../../../buildings/power-kit/lagging';
import { thinTube } from '../../../../buildings/power-kit/plain';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, type PartBin, rod, smoothstep, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { dune, pressed, sheet, stepAt, steppedBox, turnedAlong } from '../../kit/yard';
import { slab } from '../house/plain';
import { CRATE } from './form';
import { flange } from './pipes';

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const [X, Y] = [at3(1, 0, 0), at3(0, 1, 0)];
const BACK = CRATE.z - CRATE.width / 2;

/** The vessel lies along x, as close behind the crate as an arm needs to reach its bolts. */
const VESSEL = { x: CRATE.x - 0.05, y: 1.12, z: BACK - 0.98, radius: 0.68, half: 1.72 } as const;

/** Half of the length over which the vessel carries fins, how many, and how far they reach out. */
const FINS = { half: 1.36, count: 12, reach: 0.16 } as const;

/**
 * Steam that turned the wheel is still warm. Behind the crate it becomes water again in a vessel as
 * long as the crate. Its bare fins give to the sky what the town does not need, and the water goes
 * back into the rock. That is why the well does not run dry.
 */
function addCondenser(parts: PartBin): void {
  const { x, y, z, radius: r, half } = VESSEL;
  const middle = at3(x, y, z);
  const sides = 18;
  const core = r - 0.06;
  const cover: [number, number][] = [
    [0.12, -half - 0.24],
    [r * 0.62, -half - 0.17],
    [r * 0.92, -half - 0.03],
    [r, -half + 0.12],
    [r + 0.09, -half + 0.13],
    [r + 0.09, -half + 0.25],
  ];
  const mirrored = cover.map(([radius, along]): [number, number] => [radius, -along]).reverse();
  const fins = Array.from({ length: FINS.count }, (_, i): [number, number][] => {
    const at = lerp(-FINS.half, FINS.half, i / (FINS.count - 1));
    const tip = core + FINS.reach;
    return [
      [core, at - 0.022],
      [tip, at - 0.016],
      [tip, at + 0.016],
      [core, at + 0.022],
    ];
  }).flat();
  const outline = [...cover, ...fins, ...mirrored];
  parts.add('hard', turnedAlong(middle, X, outline, sides), (_point, _normal, index) => {
    const step = stepAt(index, sides);
    const fin = step - cover.length;
    if (fin >= 0 && fin < fins.length - 1)
      return fin % 4 === 3 ? shade(PALETTE.shellDark, 0.8) : PALETTE.shellInside;
    const fromEnd = Math.min(step, outline.length - 2 - step);
    return fromEnd < 3 ? PALETTE.shell : PALETTE.shellDark;
  });
  // Two saddles carry it.
  for (const dx of [-1.05, 1.1]) {
    const saddle = steppedBox(
      at3(x + dx, -0.06, z),
      [0.34, 1.36, 0.06],
      [
        [0.08, 0],
        [0.08, 0.16],
        [0, 0.19],
        [-0.03, 0.72],
      ],
    );
    parts.add('hard', saddle.geometry, (_point, _normal, index) =>
      saddle.stepOf(index) < 1 ? PALETTE.fitting : PALETTE.shellDark,
    );
  }
  // One wide elbow brings the steam over from the turbine.
  const top = at3(x - 1.02, y + r, z);
  laggedPipe(
    parts,
    [
      at3(top.x, 1.86, BACK + 0.02),
      at3(top.x, 1.96, BACK - 0.22),
      at3(top.x, 2.32, BACK - 0.5),
      at3(top.x, 2.36, z + 0.16),
      at3(top.x, 2.12, z),
      at3(top.x, y + r - 0.04, z),
    ],
    { radius: 0.27, pitch: 0.5, sides: 12 },
  );
  flange(parts, at3(top.x, 1.86, BACK - 0.03), at3(0, 0, -1), 0.38, 8);
  flange(parts, top.clone().add(at3(0, 0.02, 0)), Y, 0.4, 8);
  addMain(parts);
  addPump(parts);
}

/** Where the main goes below the ground, on its way to the houses. */
const MAIN = { x: 7.42, top: 2.72, radius: 0.27 } as const;

/**
 * What the wheel leaves is still enough to warm a town. It goes there in the thickest coat of the
 * whole place, and in a bow, because a hot pipe grows and has to have somewhere to grow to.
 */
function addMain(parts: PartBin): void {
  const { x, y, z, half } = VESSEL;
  const from = x + half + 0.2;
  const rise = from + 0.42;
  const { x: down, top, radius } = MAIN;
  const lift = 0.45;
  laggedPipe(
    parts,
    [
      at3(from, y, z),
      at3(from + 0.18, y, z),
      at3(rise, y + 0.28, z),
      at3(rise + 0.02, top - lift, z),
      at3(rise + 0.36, top, z),
      at3(down - 0.36, top, z),
      at3(down, top - lift, z),
      at3(down, 1.2, z),
      at3(down, 0.12, z),
    ],
    { radius, pitch: 0.6, sides: 12 },
  );
  flange(parts, at3(from - 0.02, y, z), X, 0.37, 8);
  // A collar that is let into the soil, wide enough for the pipe to move in it.
  const collar = steppedBox(
    at3(down, 0, z),
    [0.94, 0.94, 0.16],
    [
      [0.05, -0.08],
      [0.05, 0.2],
      [0, 0.22],
      [0, 0.34],
      [0.03, 0.35],
      [0.03, 0.4],
      [-0.14, 0.42],
    ],
  );
  parts.add('hard', collar.geometry, (_point, _normal, index) =>
    collar.stepOf(index) < 3 ? PALETTE.shell : PALETTE.shellDark,
  );
}

/** What has become water collects at the low end, and a small pump sends it off. */
function addPump(parts: PartBin): void {
  const { x, y, z, radius, half } = VESSEL;
  const at = at3(x - half - 0.42, 0.42, z + 0.05);
  parts.add(
    'hard',
    steppedBox(
      at.clone().setY(-0.05),
      [0.62, 0.62, 0.05],
      [
        [0, 0],
        [0, 0.2],
        [-0.03, 0.22],
      ],
    ).geometry,
    PALETTE.fitting,
  );
  parts.add(
    'hard',
    turnedAlong(
      at,
      at3(0, 0, 1),
      [
        [0.12, -0.42],
        [0.17, -0.38],
        [0.17, -0.04],
        [0.24, -0.02],
        [0.24, 0.14],
        [0.1, 0.18],
      ],
      11,
    ),
    (_point, _normal, index) => (stepAt(index, 11) < 2 ? PALETTE.shellDark : PALETTE.shell),
  );
  const steel = (path: Vector3[]): void => {
    parts.add('fittings', thinTube(bent(path, 9), 0.065, 8), PALETTE.steel);
  };
  steel([
    at3(x - half + 0.3, y - radius + 0.02, z),
    at3(x - half + 0.25, 0.3, z),
    at3(x - half - 0.1, 0.24, z + 0.08),
    at.clone().add(at3(0.1, -0.08, 0.1)),
  ]);
  steel([
    at.clone().add(at3(0, 0.15, 0.08)),
    at.clone().add(at3(-0.02, 0.42, 0.12)),
    at.clone().add(at3(-0.1, 0.5, 0.45)),
    at3(at.x - 0.35, 0.62, -1.2),
    at3(at.x - 0.55, 0.45, -0.95),
  ]);
  // How much stands in the vessel can be read on a glass at its end.
  const gauge = at3(x - half - 0.2, y, z - 0.34);
  parts.add('hard', slab([0.05, 0.86, 0.12], gauge, {}), PALETTE.shellDark);
  parts.add(
    'hard',
    slab([0.02, 0.4, 0.06], gauge.clone().add(at3(-0.03, -0.2, 0)), {}),
    PALETTE.ink,
  );
  parts.add(
    'hard',
    slab([0.02, 0.34, 0.06], gauge.clone().add(at3(-0.03, 0.2, 0)), {}),
    PALETTE.linen,
  );
}

/** What came up in between, and what came up last from the deepest place. */
const [MIDDLE_ROCK, DEEP_ROCK]: readonly [Color, Color] = [
  blend(PALETTE.webbing, PALETTE.shell, 0.35),
  shade(PALETTE.shellDark, 0.4),
];

/** A load of loose rock around `at`. `heightAt` tells how high it is at a distance from its top. */
function load(
  at: Vector3,
  [reach, long]: readonly [reach: number, long: number],
  heightAt: (far: number) => number,
  seed: number,
): BufferGeometry {
  const sides = 18;
  const shares = [0.05, 0.22, 0.42, 0.62, 0.82, 1];
  const rows = shares.map((share) =>
    Array.from({ length: sides + 1 }, (_, i) => {
      const angle = ((i % sides) / sides) * Math.PI * 2;
      // It ran out in tongues, farther here and less far there.
      const tongue =
        1 + share * (0.07 * Math.sin(angle * 2 + seed) + 0.045 * Math.sin(angle * 5 + seed * 2.3));
      const far = share * reach;
      return at
        .clone()
        .add(
          at3(Math.cos(angle) * far * tongue, heightAt(far), Math.sin(angle) * far * tongue * long),
        );
    }),
  );
  return sheet(rows, Y);
}

/**
 * All rock that was in the hole lies beside it, and the last load on top came from the deepest place.
 * So the heap is the hole turned upside down: the color of the plain below, then gray, then black.
 */
function addCuttings(parts: PartBin, footing: Footing): void {
  if (footing === 'deck') return;
  const at = at3(-7.0, 0, -1.2);
  const reach = 1.45;
  // The oldest load has the color of the place, and wind has drawn its foot out into the plain.
  const skirt = load(at, [reach, 1.3], (far) => 1.02 * (1 - far / reach) ** 1.25 - 0.02, 1);
  const [normal, position] = [skirt.getAttribute('normal'), skirt.getAttribute('position')];
  for (let i = 0; i < normal.count; i += 1) {
    const own = smoothstep(0, 0.2, position.getY(i));
    const n = at3(normal.getX(i) * own, normal.getY(i), normal.getZ(i) * own).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  parts.add('ground', skirt, PALETTE.linen);
  const round = (top: number, slope: number, bend: number) => (far: number) =>
    top - slope * far - bend * far * far;
  parts.add(
    'hard',
    load(at.clone().add(at3(0.05, 0, -0.06)), [0.98, 1.24], round(1.1, 0.5, 0.42), 2.2),
    MIDDLE_ROCK,
  );
  parts.add(
    'hard',
    load(at.clone().add(at3(0.1, 0, 0.16)), [0.62, 1.3], round(1.2, 0.2, 1.25), 4.1),
    DEEP_ROCK,
  );
}

/** Long fields in the wall, between the vessel and the roof. */
function addWall(parts: PartBin): void {
  const middle = CRATE.lift + CRATE.height / 2;
  for (const [dx, width] of [
    [-1.32, 1.5],
    [0.28, 1.3],
    [1.72, 0.8],
  ] as const)
    parts.add(
      'hard',
      pressed(at3(CRATE.x + dx, middle, BACK + 0.002), X.clone().negate(), Y, [width, 1.4], 0.035),
      shade(PALETTE.shell, 1.07),
    );
  // The end where the power leaves: a door for the hand that throws the switch.
  const end = CRATE.x + CRATE.length / 2;
  parts.add(
    'hard',
    softBox([0.14, 0.86, 0.74], [end + 0.03, middle + 0.16, -0.42], 0.04),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    pressed(at3(end + 0.099, middle + 0.16, -0.42), at3(0, 0, -1), Y, [0.6, 0.7], 0.025),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    rod(at3(end + 0.16, middle + 0.06, -0.18), at3(end + 0.16, middle + 0.3, -0.18), 0.022, 7),
    PALETTE.accent,
  );
  parts.add(
    'hard',
    slab([0.34, 0.035, 0.9], [end + 0.16, middle + 0.68, -0.42], { rotation: [0, 0, -0.28] }),
    PALETTE.shellDark,
  );
}

export function addRear(parts: PartBin, footing: Footing): void {
  addCondenser(parts);
  addWall(parts);
  addCuttings(parts, footing);
  const { x, z, half } = VESSEL;
  contactShade(parts, boxLoop(at3(x, 0, z), half * 2, 1.1, 0.3), {
    reachMeters: 0.6,
    strength: 0.6,
    detail: 0.25,
    steps: 3,
  });
  dune(parts, footing, {
    at: at3(x + 0.9, 0, z - 0.1),
    reach: [2.2, 2.4, 1.0],
    height: 0.3,
    seed: 5,
  });
}
