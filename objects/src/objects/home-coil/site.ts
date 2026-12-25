import { MeshWriter, type Point3 } from './mesh-writer';
import { bezierTrace, createPlanCurve, mix, smooth } from './plan-curve';
import type { ShellPlan } from './shell';

const COURSE_METERS = 0.13;

/** A single bead laid flat on the ground: rounded, wider than high. */
function writeGroundBead(
  writer: MeshWriter,
  path: readonly { x: number; z: number; width: number; top: number }[],
  tone: number,
): void {
  const across = [
    [-0.5, -0.09],
    [-0.42, 0],
    [-0.36, 0.72],
    [-0.2, 1],
    [0.2, 1],
    [0.36, 0.72],
    [0.42, 0],
    [0.5, -0.09],
  ] as const;
  const rows = across.map(([side, share]) =>
    path.map((point, index): Point3 => {
      const before = path[Math.max(index - 1, 0)] ?? point;
      const after = path[Math.min(index + 1, path.length - 1)] ?? point;
      const length = Math.hypot(after.x - before.x, after.z - before.z) || 1;
      const nx = -(after.z - before.z) / length;
      const nz = (after.x - before.x) / length;
      return [
        point.x + nx * side * point.width,
        share <= 0 ? share : point.top * share,
        point.z + nz * side * point.width,
      ];
    }),
  );
  writer.strip(
    rows,
    [0.72, 0.8, 1, 1, 1, 1, 0.8, 0.72].map((shade) => shade * tone),
    true,
  );
}

/**
 * Where the print began: the line first swept the threshold in arcs, then ran out to the tip of the
 * arm. On a heavy world the arcs are wide and flat, so that nobody has to lift a foot.
 */
export function writePaving(writer: MeshWriter, plan: ShellPlan): void {
  const { form } = plan;
  const flat = form.isBorn && form.weight === 2;
  const line = plan.ring.at(plan.doorOpening.center);
  const door = plan.wall.place?.(plan.doorOpening.center, 0) ?? line;
  const inward = form.isBorn ? 0.6 : 0.2;
  const center = { x: door.x - line.nx * inward, z: door.z - line.nz * inward };
  const facing = Math.atan2(line.nx, line.nz);
  const arcs = flat ? 8 : 6;
  for (let arc = 0; arc < arcs; arc += 1) {
    const radius = 0.62 + arc * (flat ? 0.31 : 0.3);
    // The arcs sink outward, so the paving ends in the ground without an edge.
    const top = mix(COURSE_METERS, 0.022, (arc / (arcs - 1)) ** (flat ? 0.9 : 1.2));
    const reach = 1.62;
    const steps = 14 + arc * 5;
    writeGroundBead(
      writer,
      Array.from({ length: steps + 1 }, (_, index) => {
        const angle = facing + mix(-reach, reach, index / steps);
        // Boots have worn a shallow way straight out of the door of an old house.
        const worn = form.isBorn ? 0.028 * Math.exp(-(((angle - facing) / 0.5) ** 2)) : 0;
        return {
          x: center.x + Math.sin(angle) * radius,
          z: center.z + Math.cos(angle) * radius,
          width: 0.33,
          top: Math.max(0.012, top - worn + 0.008 * Math.sin(angle * 5 + arc * 2)),
        };
      }),
      arc % 3 === 1 ? 0.84 : 0.95,
    );
  }
  if (form.isBorn) return;
  // The loose start of the line still lies in the sand: nobody went back to cut it off.
  const tip = plan.arm.at(plan.arm.lengthMeters - 0.35);
  const along = { x: -tip.nz, z: tip.nx };
  const start = { x: tip.x - tip.nx * 0.24, z: tip.z - tip.nz * 0.24 };
  const loose = createPlanCurve(
    bezierTrace(
      [start.x, start.z],
      [start.x + along.x * 1.1, start.z + along.z * 1.1],
      [start.x + along.x * 2.3, start.z + 0.1],
      [start.x + along.x * 2.9, start.z + 0.42],
    ),
    { closed: false, outwardSign: 1, steps: 120 },
  );
  writeGroundBead(
    writer,
    Array.from({ length: 29 }, (_, index) => {
      const share = index / 28;
      const point = loose.at(share * loose.lengthMeters);
      return {
        x: point.x,
        z: point.z,
        width: mix(0.4, 0.26, share),
        top: mix(COURSE_METERS, -0.05, share ** 1.8),
      };
    }),
    0.7,
  );
}

/** Height of the sand blown against the wall, by distance along the ring. */
function driftHeight(plan: ShellPlan, s: number): number {
  const share = s / plan.ring.lengthMeters;
  // The wind comes from the back and right, which is why the arm shelters the door from there.
  const waves = 0.5 + 0.5 * Math.sin(share * 21 + 1.2) * Math.cos(share * 9);
  const windward = 1 - smooth(0.42, 0.62, share);
  const front = smooth(0.52, 0.62, share) * (1 - smooth(0.68, 0.8, share));
  let height = 0.06 + windward * (0.12 + 0.24 * waves) + front * 0.13;
  for (const opening of [plan.doorOpening, plan.backOpening]) {
    const near = Math.abs(s - opening.center) / (opening.halfWidth + 0.9);
    height *= smooth(0.75, 1.5, near);
  }
  return height * (1 - smooth(0.93, 0.99, share));
}

/** Sand settled against the foot of the walls. It uses the ground's own material. */
export function writeDrift(writer: MeshWriter, plan: ShellPlan): void {
  const write = (
    count: number,
    placeAt: (share: number) => { x: number; z: number; nx: number; nz: number; height: number },
    flip: boolean,
  ): void => {
    const columns = Array.from({ length: count + 1 }, (_, index) => placeAt(index / count));
    const steps = 7;
    const rows = Array.from({ length: steps + 1 }, (_, row) =>
      columns.map(({ x, z, nx, nz, height }): Point3 => {
        const share = row / steps;
        const reach = 0.12 + height * 4.4;
        const out = mix(-0.15, reach, share);
        // Steep at the wall, then running out level, so that no edge shows on the ground.
        return [x + nx * out, height * (1 - share) ** 2.3 - 0.006, z + nz * out];
      }),
    );
    writer.strip(rows.reverse(), 1, flip);
  };
  const { ring, arm, wall, armWall, form } = plan;
  // Under a house on feet the wind keeps the ground clean.
  if (form.lift === 0)
    write(
      100,
      (share) => {
        const s = share * ring.lengthMeters;
        const point = wall.place?.(s, 0) ?? ring.at(s);
        return { ...point, height: driftHeight(plan, s) };
      },
      false,
    );
  write(
    40,
    (share) => {
      const s = share * arm.lengthMeters * 0.97;
      const point = armWall.place?.(s, 0) ?? arm.at(s);
      const out = form.isBorn && form.weight < 2 ? armWall.offset(s, 0.3) : 0;
      const height =
        mix(form.lift > 0 ? 0.05 : 0.3, 0.12, share) *
        (1 - smooth(0.7, 1, share)) *
        smooth(-0.01, 0.1, share);
      return { ...point, x: point.x + point.nx * out, z: point.z + point.nz * out, height };
    },
    true,
  );
}
