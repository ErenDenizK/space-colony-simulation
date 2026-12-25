import { MeshWriter, type Point3 } from './mesh-writer';
import { bezierTrace, type Corner, createPlanCurve, mix, smooth } from './plan-curve';
import { facePoint } from './printed-wall';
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

/**
 * Sand settled against the foot of the walls. It uses the ground's own material. Each column starts
 * inside the coils at its own height and leaves them at their true face, folds included, so that the
 * sand never shows as an island on a coil.
 */
export function writeDrift(writer: MeshWriter, plan: ShellPlan): void {
  const write = (
    count: number,
    /** Height of the sand there, and a point on the face of the coils at a height. */
    placeAt: (share: number) => { height: number; face: (y: number) => Point3; out: Corner },
    flip: boolean,
  ): void => {
    const steps = 8;
    const rows: Point3[][] = Array.from({ length: steps + 2 }, () => []);
    for (let index = 0; index <= count; index += 1) {
      const { height, face, out } = placeAt(index / count);
      const [nx, nz] = out;
      const [x, , z] = face(Math.max(0.02, height));
      const widest = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9].reduce((most, v) => {
        const [fx, , fz] = face(Math.max(0.02, height * v));
        return Math.max(most, (fx - x) * nx + (fz - z) * nz);
      }, 0.02);
      rows[0]!.push([x - nx * 0.12, height - 0.05, z - nz * 0.12]);
      for (let row = 0; row <= steps; row += 1) {
        const share = row / steps;
        // Steep at the wall, then running out level, so that no edge shows on the ground.
        const reach = -0.03 + share * (0.15 + height * 4.2) + widest * Math.min(1, share * 6);
        const y = height > 0.012 ? height * (1 - share) ** 2.3 - 0.006 * share : -0.05;
        rows[row + 1]!.push([x + nx * reach, y, z + nz * reach]);
      }
    }
    writer.strip(rows.reverse(), 1, flip);
  };
  const { ring, arm, wall, armWall, form } = plan;
  const total = ring.lengthMeters;
  // Under a house on feet the wind keeps the ground clean.
  if (form.lift === 0)
    write(
      200,
      (share) => {
        const s = share * total;
        const { nx, nz } = ring.at(s);
        // Where the line starts and where the stair leaves, the coils lie over each other.
        const ends = smooth(0.012, 0.06, share);
        return {
          height: driftHeight(plan, s) * ends,
          face: (y) => facePoint(wall, s, y),
          out: [nx, nz],
        };
      },
      false,
    );
  write(
    80,
    (share) => {
      const s = share * arm.lengthMeters * 0.97;
      const { nx, nz } = arm.at(s);
      const height =
        mix(form.lift > 0 ? 0.05 : 0.24, 0.1, share) *
        (1 - smooth(0.7, 1, share)) *
        smooth(0.06, 0.2, share);
      return { height, face: (y) => facePoint(armWall, s, y), out: [nx, nz] };
    },
    true,
  );
}
