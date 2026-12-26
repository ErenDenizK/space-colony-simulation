import { BufferGeometry, CatmullRomCurve3, type Color, Matrix4, Vector3 } from 'three';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import { gridSurface, lerp, type Paint, type PartBin, rod, rope, softBox } from '../../kit/shapes';
import { slabs } from '../../kit/worn';
import { pressed } from '../../kit/yard';
import { facePoint } from './printed-wall';
import { crownOf, type ShellPlan } from './shell';

/** From the bottles along the wall to the machine, past the flue and past the window of each plan. */
const ASIDE = [1.78, 3.4, 1.74] as const;

/**
 * A dome loses a little of its air through every joint, and something has to push back. Outside is
 * gas, a hundredth of what a room needs and nothing that anybody could breathe: mostly carbon
 * dioxide, a little nitrogen and argon. A square mouth low on the wall takes it in, the pump below
 * presses it into the bottles as the gas that only fills the room, and what is carbon dioxide goes
 * on to the plant that makes oxygen of it. On ice there is nothing to press. There, people shovel
 * the ground itself into the mouth, and the machine melts it to water. Either way it runs hot, so a
 * thick pipe carries the heat up the back, where it keeps the light in the crown free of frost.
 */
export function addAirPlant(parts: PartBin, plan: ShellPlan): void {
  const { center } = plan.backOpening;
  const s = machineAt(plan);
  const own = standAt(plan, s);
  addPump(parts, plan, own);
  if (plan.form.isIce) addHopper(parts, plan, own);
  else addMouth(parts, plan, own);
  addPipe(parts, plan, s, own);
  if (plan.form.arm !== 'stair')
    addServiceLadder(parts, plan, s < center ? center + 3.5 : s + 0.98);
  addMend(parts, plan, s + 2.15);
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

/**
 * Where along the ring of the wall the machine stands. Where the third house stands lifted, a window
 * takes the usual place, and the other side of the bottles is free.
 */
export const machineAt = ({ form, backOpening }: ShellPlan): number =>
  backOpening.center + (form.plan === 2 && form.lift > 0 ? -1.72 : ASIDE[form.plan]);

type Put = (geometry: BufferGeometry, paint: Paint, group?: string) => void;

/** The machine stands on the ground, set a little into the foot of the wall: x along the wall, z away from it. */
function standAt(plan: ShellPlan, s: number): Matrix4 {
  const out = outOf(plan, s);
  const side = new Vector3(0, 1, 0).cross(out).normalize();
  const foot = new Vector3(...facePoint(plan.main.wall, s, 0.35, -0.08)).setY(0);
  return new Matrix4().makeBasis(side, new Vector3(0, 1, 0), out).setPosition(foot);
}

const putInto =
  (parts: PartBin, own: Matrix4): Put =>
  (geometry, paint, group = 'hard') =>
    void parts.add(group, geometry.applyMatrix4(own), paint);

const RIGHT = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const LOW = 0.16;
const PUMP = { wide: 1.15, high: 0.72, deep: 0.5 } as const;
/** Where the mouth begins, on the lid of the pump. A colder house burns more, so it takes in more. */
const MOUTH_FOOT = LOW + PUMP.high + 0.05;
const mouthSize = ({ form }: ShellPlan): { wide: number; high: number } =>
  form.isFrigid && !form.isIce ? { wide: 1.46, high: 1.24 } : { wide: 1.3, high: 1.1 };

/** Three stages in one housing. It is warm, so the sand around it stays dry and blows away. */
function addPump(parts: PartBin, plan: ShellPlan, own: Matrix4): void {
  const put = putInto(parts, own);
  const { wide, high, deep } = PUMP;
  const middle = LOW + high / 2;
  put(softBox([wide, high, deep], [0, middle, 0], 0.07, [0, 0, 0], 2), PALETTE.shell);
  put(softBox([wide + 0.24, 1, deep + 0.24], [0, LOW - 0.5, 0.02], 0.03), PALETTE.shellInside);
  put(
    pressed(new Vector3(-0.3, middle, deep / 2 - 0.002), RIGHT, UP, [0.42, high - 0.22], 0.03),
    shade(PALETTE.shell, 0.86),
  );
  // Fins stand closer from stage to stage, as what it presses gets denser and hotter.
  for (const x of [0, 0.13, 0.24, 0.33, 0.4, 0.46])
    put(softBox([0.022, high - 0.18, 0.12], [x, middle, deep / 2 + 0.03], 0), PALETTE.shellDark);
  addFeed(parts, plan, own);
  const beside = plan.backSpace(0, 0, 0.38);
  const reach = new Vector3(0, 0, 0.3).applyMatrix4(own);
  slabs(
    parts,
    [0.62, 1.05].map((t) => [lerp(reach.x, beside.x, t), lerp(reach.z, beside.z, t)] as const),
    { size: [0.62, 0.5], top: 0.045, color: shade(PALETTE.shellInside, 0.95) },
  );
}

/** What was pressed goes over to the bottles in a pipe as thin as a finger. */
function addFeed(parts: PartBin, plan: ShellPlan, own: Matrix4): void {
  const foot = new Vector3().setFromMatrixPosition(own);
  const nearest = (points: Vector3[], to: Vector3): Vector3 =>
    points.reduce((a, b) => (a.distanceTo(to) < b.distanceTo(to) ? a : b));
  const target = nearest(
    [-0.98, 0.98].map((x) => plan.backSpace(x, -0.18, 0.05)),
    foot,
  );
  const y = LOW + PUMP.high - 0.16;
  const from = nearest(
    [-1, 1].map((side) => new Vector3((side * PUMP.wide) / 2, y, 0).applyMatrix4(own)),
    target,
  );
  const away = target.clone().add(new Vector3(0, 0, 0.12).transformDirection(own).setLength(0.1));
  parts.add(
    'fittings',
    rope(
      [
        from,
        from
          .clone()
          .lerp(away, 0.45)
          .setY(y - 0.06),
        away,
        target,
      ],
      0.026,
      6,
    ),
    PALETTE.steel,
  );
}

/** A square hood that looks down a little, so that nothing falls in, and the mat that holds dust back. */
function addMouth(parts: PartBin, plan: ShellPlan, own: Matrix4): void {
  const put = putInto(parts, own);
  const { wide, high } = mouthSize(plan);
  const [front, back] = [0.36, -0.53];
  const y0 = MOUTH_FOOT;
  const wall = 0.07;
  const paint = blend(PALETTE.shell, PALETTE.shellInside, 0.12);
  const middle = (front + back) / 2;
  const deep = front - back;
  for (const side of [-1, 1])
    put(
      softBox([wall, high, deep], [side * (wide / 2 - wall / 2), y0 + high / 2, middle], 0.025),
      paint,
    );
  put(softBox([wide + 0.04, wall, deep + 0.03], [0, y0 + wall / 2, middle], 0.025), paint);
  // The roof of the hood reaches out over its mouth and sheds what falls from the vault.
  put(
    softBox(
      [wide + 0.14, 0.08, deep + 0.24],
      [0, y0 + high + 0.06, middle + 0.1],
      0.03,
      [0.13, 0, 0],
    ),
    PALETTE.shellInside,
  );
  put(
    softBox([wide - 0.1, high - 0.1, 0.05], [0, y0 + high / 2, front - 0.24], 0.02),
    blend(PALETTE.canvasSoil, PALETTE.webbing, 0.4),
  );
  const slats = 6;
  const pitch = (high - 0.16) / slats;
  for (let i = 0; i < slats; i += 1)
    put(
      softBox(
        [wide - 0.12, 0.022, 0.19],
        [0, y0 + 0.16 + pitch * i, front - 0.09],
        0.009,
        [0.62, 0, 0],
      ),
      PALETTE.shellInside,
    );
  put(softBox([0.05, high - 0.1, 0.06], [0, y0 + high / 2, front - 0.02], 0.015), paint);
}

/** A funnel from the sheets of a tank. Whoever comes home throws in a few blocks. */
function addHopper(parts: PartBin, plan: ShellPlan, own: Matrix4): void {
  const put = putInto(parts, own);
  const { wide, high } = mouthSize(plan);
  const y0 = MOUTH_FOOT;
  const top = y0 + high * 0.72;
  const loop = (w: number, front: number, back: number, yf: number, yb: number): Vector3[] =>
    [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ].map(([x, z]) => new Vector3((x! * w) / 2, z! > 0 ? yf : yb, z! > 0 ? front : back));
  const sides = (low: Vector3[], up: Vector3[], paint: Paint): void => {
    for (let i = 0; i < 4; i += 1) {
      const n = (i + 1) % 4;
      const face = new BufferGeometry().setFromPoints([low[i]!, low[n]!, up[n]!, up[i]!]);
      face.setIndex([0, 1, 2, 0, 2, 3]);
      face.computeVertexNormals();
      put(face, paint);
    }
  };
  const paint = blend(PALETTE.shell, PALETTE.shellInside, 0.12);
  const [foot, lip] = [loop(0.7, 0.2, -0.3, y0, y0), loop(wide, 0.62, -0.48, top, top + 0.42)];
  sides(foot, lip, paint);
  sides(
    loop(wide - 0.1, 0.57, -0.43, top, top + 0.42),
    loop(0.6, 0.1, -0.2, y0, y0),
    PALETTE.shellDark,
  );
  put(rope([...lip, lip[0]!], 0.04, 7), PALETTE.shellInside);
  const ice = blend(PALETTE.linen, PALETTE.ink, 0.22);
  for (const [x, y, z, size, turn] of [
    [-0.36, 0.0, 0.2, 0.44, 0.3],
    [0.16, 0.04, 0.24, 0.5, -0.2],
    [0.46, 0.14, -0.14, 0.42, 0.7],
    [-0.12, 0.2, -0.2, 0.54, 0.1],
    [-0.4, 0.2, -0.18, 0.34, -0.5],
  ] as const)
    put(
      softBox([size, size * 0.8, size * 0.86], [x, top + y, z], 0.05, [0.2 * turn, turn, 0.15]),
      shade(ice, 0.95 + 0.1 * turn),
    );
}

/** Where the pipe goes in at the top, and which way it comes from. */
function crownEnd(plan: ShellPlan, s: number): Vector3 {
  const { main, form } = plan;
  const edge = new Vector3(...facePoint(main.wall, s, main.body.top * 0.94, 0));
  if (form.plan === 1) return edge.addScaledVector(outOf(plan, s), -0.3);
  const { at } = crownOf(main);
  // Into the collar of the light, below its rim.
  const side = edge.clone().sub(at).setY(0).setLength(0.7);
  return at
    .clone()
    .add(side)
    .setY(main.body.top + 0.06);
}

/** Up the back in one line. The clamps stand closer where the pipe hangs than where it lies. */
function addPipe(parts: PartBin, plan: ShellPlan, s: number, own: Matrix4): void {
  const { body } = plan.main;
  const radius = 0.12;
  const from = MOUTH_FOOT + mouthSize(plan).high - 0.12;
  const wall = upTheWall(plan, s, [from + 0.2, body.top * 0.93], radius + 0.03, 13);
  const root = new Vector3(0, from, -0.32).applyMatrix4(own);
  const end = crownEnd(plan, s);
  const last = wall[wall.length - 1]!;
  const over = last.clone().lerp(end, 0.55);
  over.y = lerp(last.y, Math.max(last.y, end.y), 0.8) + 0.04;
  // One bend without a corner: the pipe was drawn warm over the vault.
  const crown = new CatmullRomCurve3([wall[wall.length - 2]!, last, over, end]).getPoints(12);
  const path = [root, ...wall.slice(0, -2), ...crown];
  parts.add('hard', rope(path, radius, 10), wornEdges(shade(PALETTE.shell, 1.08)));
  for (const k of [1, 2, 4, 7, 11]) {
    const [a, b] = [wall[k]!, wall[k + 1]!];
    const along = b.clone().sub(a).setLength(0.045);
    parts.add(
      'hard',
      rod(a.clone().sub(along), a.clone().add(along), radius + 0.028, 10),
      PALETTE.shellDark,
    );
  }
}

/** Somebody has to brush the light in the crown, and follow the pipe when it leaks. */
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
  const [wide, high] = [0.92, 0.46];
  const at = (u: number, v: number, away: number): Vector3 =>
    new Vector3(...facePoint(wall, s + u * wide, y + v * high + 0.03 * u, -away));
  // It was beaten over two coils, so it keeps their two bellies.
  const across = [
    [-0.5, -0.03],
    [-0.46, 0.035],
    [-0.25, 0.085],
    [0, 0.04],
    [0.25, 0.085],
    [0.46, 0.035],
    [0.5, -0.03],
  ] as const;
  const along = [-0.5, -0.47, -0.3, -0.24, 0, 0.24, 0.3, 0.47, 0.5];
  const rows = across.map(([v, away], r) =>
    along.map((u, c) => at(u, v, r % 6 === 0 || c % 8 === 0 ? -0.03 : away)),
  );
  const metal = blend(PALETTE.shell, PALETTE.shellInside, 0.5);
  // Below each bolt the metal has bled, and dust stuck to it.
  const stained = (_p: Vector3, _n: Vector3, index: number): Color => {
    const [r, u] = [Math.floor(index / along.length), Math.abs(along[index % along.length]!)];
    return u > 0.2 && u < 0.4 && r < 4 ? blend(metal, PALETTE.clay, 0.32 - 0.05 * r) : metal;
  };
  const sheet = gridSurface(rows);
  const normal = sheet.getAttribute('normal');
  const out = outOf(plan, s);
  const isIn = normal.getX(22) * out.x + normal.getZ(22) * out.z < 0;
  parts.add('hard', isIn ? gridSurface(rows, { flip: true }) : sheet, stained);
  for (const v of [-0.3, 0.3])
    for (const u of [-0.27, 0.27])
      parts.add('fittings', rod(at(u, v, 0.06), at(u, v, 0.1), 0.026, 6), PALETTE.steel);
}
