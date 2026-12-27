import type { BufferGeometry } from 'three';
import { MeshWriter, type Point3 } from './mesh-writer';
import { bezierTrace, createPlanCurve, mix, smooth } from './plan-curve';
import { COURSE_METERS, type ShellPlan } from './shell';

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
 * arm. Its loose start still lies in the sand.
 */
export function buildPavingGeometry(plan: ShellPlan): BufferGeometry {
  const writer = new MeshWriter();
  const door = plan.ring.at(plan.doorOpening.center);
  const center = { x: door.x - door.nx * 0.55, z: door.z - door.nz * 0.55 };
  const facing = Math.atan2(door.nx, door.nz);
  for (let arc = 0; arc < 6; arc += 1) {
    const radius = 0.62 + arc * 0.3;
    // The arcs sink outward, so the paving ends in the ground without an edge.
    const top = mix(COURSE_METERS, 0.022, (arc / 5) ** 1.2);
    const reach = 1.62;
    const steps = 14 + arc * 5;
    writeGroundBead(
      writer,
      Array.from({ length: steps + 1 }, (_, index) => {
        const angle = facing + mix(-reach, reach, index / steps);
        return {
          x: center.x + Math.sin(angle) * radius,
          z: center.z + Math.cos(angle) * radius,
          width: 0.33,
          top: top + 0.008 * Math.sin(angle * 5 + arc * 2),
        };
      }),
      arc % 3 === 1 ? 0.84 : 0.95,
    );
  }

  const tip = plan.arm.at(plan.arm.lengthMeters - 0.35);
  const along = { x: tip.nz * -1, z: tip.nx };
  const start = { x: tip.x - tip.nx * 0.24, z: tip.z - tip.nz * 0.24 };
  const loose = createPlanCurve(
    bezierTrace(
      [start.x, start.z],
      [start.x + along.x * 1.1, start.z + along.z * 1.1],
      [start.x + along.x * 2.5, start.z + 0.05],
      [start.x + along.x * 2.6 - 0.2, start.z + 1.15],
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
  return writer.build();
}

/** Height of the sand blown against the wall, by distance along the ring. */
function driftHeight(plan: ShellPlan, s: number): number {
  const total = plan.ring.lengthMeters;
  const share = s / total;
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

/** Sand settled against the foot of the walls. It uses the ground's own material and is part of it. */
export function buildDriftGeometry(plan: ShellPlan): BufferGeometry {
  const writer = new MeshWriter();
  const write = (
    count: number,
    place: (share: number) => { x: number; z: number; nx: number; nz: number; height: number },
    flip: boolean,
  ): void => {
    const columns = Array.from({ length: count + 1 }, (_, index) => place(index / count));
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
  const { ring, arm } = plan;
  write(
    100,
    (share) => {
      const s = share * ring.lengthMeters;
      const point = ring.at(s);
      return { ...point, height: driftHeight(plan, s) };
    },
    false,
  );
  write(
    30,
    (share) => {
      const s = share * arm.lengthMeters * 0.97;
      const height = mix(driftHeight(plan, 0.35), 0.12, share) * (1 - smooth(0.7, 1, share));
      return { ...arm.at(s), height };
    },
    true,
  );
  return writer.build();
}
