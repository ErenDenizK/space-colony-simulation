import { Matrix4, Vector3 } from 'three';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, softBox, turned } from '../../kit/shapes';
import { slabs } from '../../kit/worn';
import { pressed } from '../../kit/yard';
import { facePoint } from './printed-wall';
import type { ShellPlan } from './shell';

/** From the bottles along the wall to the pipe, past the flue and past the window of each plan. */
const ASIDE = [1.6, 3.4, 1.5] as const;

/**
 * There is air outside, a hundredth of what a body needs. A horn on the shoulder of the roof turns
 * its mouth to the wind, a compressor at the foot of the wall squeezes what it swallows, and the
 * bottles beside it are what people live on. The pipe between them is the spine of the back.
 */
export function addAirPlant(parts: PartBin, plan: ShellPlan): void {
  const s = plan.backOpening.center + ASIDE[plan.form.plan];
  addHorn(parts, plan, s);
  addPipe(parts, plan, s);
  addCompressor(parts, plan, s);
  if (plan.form.arm !== 'stair') addServiceLadder(parts, plan, s + 0.72);
  addMend(parts, plan, s + 2.35);
}

/** Up the outside of the wall at one place of the ring, `away` from the coils. */
function upTheWall(
  { main }: ShellPlan,
  s: number,
  [from, to]: readonly [number, number],
  away: number,
  count: number,
): Vector3[] {
  return Array.from(
    { length: count + 1 },
    (_, i) => new Vector3(...facePoint(main.wall, s, lerp(from, to, i / count), -away)),
  );
}

const outOf = ({ main }: ShellPlan, s: number): Vector3 => {
  const { nx, nz } = main.ring.at(s);
  return new Vector3(nx, 0, nz).normalize();
};

/** How high on the vault the horn stands, as a share of the height of the roof. */
const PERCH = 0.9;

interface Horn {
  middle: Vector3;
  /** Which way its mouth looks: out over the back, and a little up. */
  face: Vector3;
  size: number;
}

function hornOf(plan: ShellPlan, s: number): Horn {
  const { form, main } = plan;
  const foot = new Vector3(...facePoint(main.wall, s, main.body.top * PERCH, 0));
  const out = outOf(plan, s);
  // More air for a colder house, because it also burns more to stay warm. Tall legs only where light.
  const size = form.isFrigid ? 1.12 : 0.98;
  const up = [0.98, 0.84, 0.72][form.weight]!;
  return {
    middle: foot
      .clone()
      .add(new Vector3(0, up, 0))
      .addScaledVector(out, 0.12),
    face: out
      .clone()
      .multiplyScalar(0.93)
      .add(new Vector3(0, 0.36, 0))
      .normalize(),
    size,
  };
}

function addHorn(parts: PartBin, plan: ShellPlan, s: number): void {
  const { middle, face, size } = hornOf(plan, s);
  const side = new Vector3(0, 1, 0).cross(face).normalize();
  const own = new Matrix4().makeBasis(side, face, side.clone().cross(face)).setPosition(middle);
  const put = (
    outline: readonly (readonly [number, number])[],
    paint: Parameters<PartBin['add']>[2],
    sides = 26,
  ): void => {
    const shape = outline.map(([r, y]) => [r * size, y * size] as const);
    parts.add('hard', turned(shape, [0, 0, 0], sides).applyMatrix4(own), paint);
  };
  put(
    [
      [0.16, -0.62],
      [0.34, -0.56],
      [0.36, -0.5],
      [0.36, -0.12],
      [0.42, -0.04],
      [0.56, 0.12],
      [0.74, 0.24],
      [0.78, 0.25],
      [0.78, 0.31],
      [0.72, 0.31],
      [0.6, 0.24],
      [0.48, 0.12],
    ],
    blend(PALETTE.shell, PALETTE.shellInside, 0.18),
  );
  put(
    [
      [0.375, -0.42],
      [0.39, -0.4],
      [0.39, -0.3],
      [0.375, -0.28],
    ],
    PALETTE.shellDark,
  );
  // The filter, and the vanes before it that throw out the coarse sand.
  put(
    [
      [0.5, 0.1],
      [0.02, 0.1],
    ],
    PALETTE.rubber,
    20,
  );
  put(
    [
      [0.15, 0.1],
      [0.14, 0.2],
      [0.07, 0.26],
    ],
    PALETTE.shellInside,
    14,
  );
  for (let i = 0; i < 9; i += 1) {
    const vane = softBox([0.42 * size, 0.1 * size, 0.014], [0, 0, 0], 0, [0.7, 0, 0])
      .translate(0.33 * size, 0.18 * size, 0)
      .rotateY((i / 9) * Math.PI * 2);
    parts.add('hard', vane.applyMatrix4(own), PALETTE.shellInside);
  }
  addLegs(parts, plan, s, own, size);
}

/** Four legs that stand on the coils, each on a foot that spreads its load. */
function addLegs(parts: PartBin, plan: ShellPlan, s: number, own: Matrix4, size: number): void {
  const { wall, body } = plan.main;
  for (const [ds, share] of [
    [-0.46, PERCH - 0.1],
    [0.46, PERCH - 0.1],
    [-0.34, PERCH + 0.045],
    [0.34, PERCH + 0.045],
  ] as const) {
    const foot = new Vector3(...facePoint(wall, s + ds, body.top * share, -0.02));
    const back = share < PERCH ? -0.14 : -0.46;
    // The ring may run the other way around than the horn's own right.
    const heads = [-0.33, 0.33].map((x) =>
      new Vector3(x, back, 0.1).multiplyScalar(size).applyMatrix4(own),
    );
    const near = heads[0]!.distanceTo(foot) < heads[1]!.distanceTo(foot) ? heads[0]! : heads[1]!;
    parts.add('hard', rod(foot, near, 0.034, 7), PALETTE.shellDark);
    parts.add('hard', softBox([0.24, 0.08, 0.24], foot.toArray(), 0.02), PALETTE.shellInside);
  }
}

/** Where the compressor stands, before the foot of the wall. */
const housingAt = (plan: ShellPlan, s: number): Vector3 =>
  new Vector3(...facePoint(plan.main.wall, s, 0.35, -0.3)).setY(0);

/** Down the back in one line. The clamps stand closer where the pipe hangs than where it lies. */
function addPipe(parts: PartBin, plan: ShellPlan, s: number): void {
  const { middle, face, size } = hornOf(plan, s);
  const { body } = plan.main;
  const radius = 0.12;
  const wall = upTheWall(plan, s, [1.0 + plan.form.lift, body.top * 0.78], radius + 0.03, 12);
  const throat = middle.clone().addScaledVector(face, -0.62 * size);
  const path = [
    housingAt(plan, s).setY(0.85),
    ...wall,
    throat
      .clone()
      .setY(throat.y - 0.26)
      .lerp(wall.at(-1)!, 0.42),
    throat,
  ];
  parts.add('hard', rope(path, radius, 10), wornEdges(shade(PALETTE.shell, 1.08)));
  for (const k of [1, 4, 6, 8, 9, 10]) {
    const [a, b] = [wall[k]!, wall[k + 1]!];
    const along = b.clone().sub(a).setLength(0.045);
    parts.add(
      'hard',
      rod(a.clone().sub(along), a.clone().add(along), radius + 0.028, 10),
      PALETTE.shellDark,
    );
  }
}

/** Three stages in one housing. It is warm, so the sand around it stays dry and blows away. */
function addCompressor(parts: PartBin, plan: ShellPlan, s: number): void {
  const out = outOf(plan, s);
  const side = new Vector3(0, 1, 0).cross(out).normalize();
  const foot = housingAt(plan, s);
  const own = new Matrix4().makeBasis(side, new Vector3(0, 1, 0), out).setPosition(foot);
  const [wide, high, deep] = [1.15, 0.78, 0.5];
  const low = 0.16;
  const put = (
    geometry: ReturnType<typeof softBox>,
    paint: Parameters<PartBin['add']>[2],
  ): void => {
    parts.add('hard', geometry.applyMatrix4(own), paint);
  };
  const middle = low + high / 2;
  put(softBox([wide, high, deep], [0, middle, 0], 0.07, [0, 0, 0], 2), PALETTE.shell);
  put(
    softBox([wide + 0.05, 0.1, deep + 0.05], [0, low + high - 0.03, 0], 0.035, [0, 0, 0], 2),
    PALETTE.shellInside,
  );
  put(softBox([wide + 0.24, 1, deep + 0.2], [0, low - 0.5, 0.02], 0.03), PALETTE.shellInside);
  const [right, up] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0)];
  put(
    pressed(
      new Vector3(-0.3, middle - 0.03, deep / 2 - 0.002),
      right,
      up,
      [0.42, high - 0.24],
      0.03,
    ),
    shade(PALETTE.shell, 0.86),
  );
  // Fins stand closer from stage to stage, as the air gets denser and hotter.
  for (const x of [0, 0.13, 0.24, 0.33, 0.4, 0.46])
    put(
      softBox([0.022, high - 0.2, 0.12], [x, middle - 0.03, deep / 2 + 0.03], 0),
      PALETTE.shellDark,
    );
  // The dense air goes over to the bottles in a pipe as thin as a finger.
  const bay = plan.backSpace(0.98, -0.18, 0.05);
  const start = new Vector3(-wide / 2 + 0.1, low + high - 0.1, 0.1).applyMatrix4(own);
  const other = new Vector3(wide / 2 - 0.1, low + high - 0.1, 0.1).applyMatrix4(own);
  const goal = plan.backSpace(-0.98, -0.18, 0.05);
  const target = goal.distanceTo(foot) < bay.distanceTo(foot) ? goal : bay;
  const from = start.distanceTo(target) < other.distanceTo(target) ? start : other;
  parts.add(
    'fittings',
    rope(
      [
        from,
        from.clone().add(new Vector3(0, 0.22, 0)),
        from
          .clone()
          .lerp(target, 0.35)
          .setY(from.y + 0.24),
        target.clone().addScaledVector(out, 0.1),
        target,
      ],
      0.026,
      6,
    ),
    PALETTE.steel,
  );
  const reach = foot.clone().addScaledVector(out, 0.3);
  const beside = plan.backSpace(0, 0, 0.38);
  slabs(
    parts,
    [0.62, 1.05].map((t) => [lerp(reach.x, beside.x, t), lerp(reach.z, beside.z, t)] as const),
    { size: [0.62, 0.5], top: 0.045, color: shade(PALETTE.shellInside, 0.95) },
  );
}

/** Somebody has to beat the sand out of the filter and brush the light in the crown. */
function addServiceLadder(parts: PartBin, plan: ShellPlan, s: number): void {
  const { ring, body } = plan.main;
  const { nx, nz } = ring.at(s);
  const side = new Vector3(nz, 0, -nx);
  const path = upTheWall(plan, s, [0.12, body.top * 0.93], 0.12, Math.round(body.top / 0.27));
  for (const k of [-0.2, 0.2])
    parts.add(
      'hard',
      rope(
        path.map((p) => p.clone().addScaledVector(side, k)),
        0.022,
        6,
      ),
      PALETTE.shellInside,
    );
  for (const p of path.slice(1))
    parts.add(
      'hard',
      rod(p.clone().addScaledVector(side, -0.2), p.clone().addScaledVector(side, 0.2), 0.016, 5),
      PALETTE.steel,
    );
}

/** Here the wall let go once. A bent sheet of the hull lies over the place, bolted and still tight. */
function addMend(parts: PartBin, plan: ShellPlan, s: number): void {
  // A window looks out here where the ground does not reach up the wall.
  if (plan.form.lift > 0) return;
  const { wall, body } = plan.main;
  const y = Math.min(1.75, body.top * 0.46);
  const [wide, high] = [1.5, 0.78];
  const at = (u: number, v: number, away: number): Vector3 =>
    new Vector3(...facePoint(wall, s + u * wide, y + v * high + 0.05 * u, -away));
  const rows = [-0.5, -0.47, 0.47, 0.5].map((v, r) =>
    [-0.5, -0.485, -0.3, -0.1, 0.1, 0.3, 0.485, 0.5].map((u, c) =>
      at(u, v, r % 3 === 0 || c % 7 === 0 ? -0.02 : 0.06),
    ),
  );
  const sheet = gridSurface(rows);
  const normal = sheet.getAttribute('normal');
  const out = outOf(plan, s);
  const isIn = normal.getX(10) * out.x + normal.getZ(10) * out.z < 0;
  parts.add(
    'hard',
    isIn ? gridSurface(rows, { flip: true }) : sheet,
    wornEdges(blend(PALETTE.canvas, PALETTE.shellInside, 0.4)),
  );
  for (const v of [-0.38, 0.38])
    for (const u of [-0.42, -0.14, 0.14, 0.42])
      parts.add('fittings', rod(at(u, v, 0.05), at(u, v, 0.085), 0.026, 6), PALETTE.steel);
}
