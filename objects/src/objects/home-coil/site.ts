import { machineAt } from './air-plant';
import { MeshWriter, type Point3 } from './mesh-writer';
import { type Corner, mix, smooth } from './plan-curve';
import { facePoint } from './printed-wall';
import { DEEP_METERS, type ShellPlan, type Volume } from './shell';

const COURSE_METERS = 0.13;

interface GroundPoint {
  x: number;
  z: number;
  width: number;
  top: number;
}

/** A single bead laid flat on the ground: rounded, wider than high, on a footing that goes down. */
function writeGroundBead(writer: MeshWriter, path: readonly GroundPoint[], tone: number): void {
  const across = [
    [-0.46, 0],
    [-0.46, 0.35],
    [-0.38, 0.75],
    [-0.2, 1],
    [0.2, 1],
    [0.38, 0.75],
    [0.46, 0.35],
    [0.46, 0],
  ] as const;
  const at = (index: number, side: number, y: number): Point3 => {
    const point = path[index]!;
    const before = path[Math.max(index - 1, 0)]!;
    const after = path[Math.min(index + 1, path.length - 1)]!;
    const length = Math.hypot(after.x - before.x, after.z - before.z) || 1;
    return [
      point.x - ((after.z - before.z) / length) * side * point.width,
      y,
      point.z + ((after.x - before.x) / length) * side * point.width,
    ];
  };
  const rows = across.map(([side, share]) =>
    path.map(({ top }, index) =>
      at(index, side, share === 0 ? -DEEP_METERS : top - (1 - share) * COURSE_METERS),
    ),
  );
  const shades = [0.72, 0.84, 1, 1, 1, 1, 0.84, 0.72].map((shade) => shade * tone);
  writer.strip(rows, shades, true);
  // Both ends are closed, because the ground may fall away from them.
  for (const [index, flip] of [
    [0, false],
    [path.length - 1, true],
  ] as const) {
    const edge = rows.map((row) => row[index]!);
    writer.strip([edge.slice(0, 4), edge.slice(4).reverse()], tone * 0.9, flip);
  }
}

/** The way from the door out into the yard, in plan: `out` meters away from it, `side` to its right. */
type Yard = (out: number, side: number) => { x: number; z: number };

function yardOf(plan: ShellPlan): Yard {
  const { nx, nz } = plan.entry.ring.at(plan.doorOpening.center);
  const door = plan.doorSpace(0, 0, 0);
  return (out, side) => ({ x: door.x + nx * out + nz * side, z: door.z + nz * out - nx * side });
}

/** Where the ramp ends, measured from the leaf of the door, and half of its width. */
export const RAMP = { length: 3.3, halfWidth: 0.98, curb: 0.3 } as const;

/**
 * Whoever weighs half as much again does not climb steps. The line goes to and fro across the way
 * to the door and rises by a hand on each meter, between two low walls to hold on to.
 */
function writeRamp(writer: MeshWriter, plan: ShellPlan): void {
  const yard = yardOf(plan);
  const { floor } = plan.form.door;
  const start = -0.1;
  const topAt = (out: number): number =>
    floor * (1 - smooth(0.35, RAMP.length, out) * 0.999) + 0.012;
  const beads = 19;
  const pitch = (RAMP.length - start) / beads;
  const rows: Point3[][] = [];
  const tones: number[] = [];
  const lanes = [-1, -0.6, -0.25, 0.25, 0.6, 1];
  for (let i = 0; i <= beads * 3; i += 1) {
    const out = start + (i / 3) * pitch;
    const isJoint = i % 3 === 0;
    rows.push(
      lanes.map((lane): Point3 => {
        // The middle is worn smooth: there the joints have gone.
        const worn = Math.exp(-((lane / 0.45) ** 2));
        const { x, z } = yard(out, lane * RAMP.halfWidth);
        return [x, topAt(out) - (isJoint ? 0.03 * (1 - 0.75 * worn) : 0.008 * worn), z];
      }),
    );
    tones.push(isJoint ? 0.82 : 0.98);
  }
  const last = rows.at(-1)!;
  rows.push(last.map(([x, , z]) => [x, -DEEP_METERS, z] as const));
  tones.push(0.8);
  writer.strip(rows, tones, true);
  for (const side of [-1, 1])
    for (const [level, high] of [0, 0.14, 0.27].entries())
      writeGroundBead(
        writer,
        Array.from({ length: 22 }, (_, i) => {
          const u = i / 21;
          // Each lies a little back on the one below, and they run out one after the other.
          const out = mix(0.45, RAMP.length + 0.25 - level * 0.32, u);
          const place = yard(out, side * (RAMP.halfWidth + 0.12 + 0.25 * smooth(0.55, 1, u)));
          const end = 1 - smooth(0.9, 1, u);
          return {
            ...place,
            width: (0.4 - 0.045 * level) * (0.55 + 0.45 * end),
            top: topAt(Math.min(out, RAMP.length)) + high + 0.09 - 0.15 * (1 - end),
          };
        }),
        0.9 + 0.06 * ((level + 1) % 2),
      );
}

/**
 * Where the print began: the line first swept the threshold in arcs, then ran out to the tip of the
 * arm. On a heavy world a ramp takes their place, so that nobody has to lift a foot.
 */
export function writePaving(writer: MeshWriter, plan: ShellPlan): void {
  const { form } = plan;
  if (form.isBorn && form.weight === 2) {
    writeRamp(writer, plan);
    return;
  }
  const { ring, wall } = plan.entry;
  const s = plan.doorOpening.center;
  const line = ring.at(s);
  const door = wall.place?.(s, 0) ?? line;
  const inward = form.isBorn ? 0.6 : 0.2;
  const center = { x: door.x - line.nx * inward, z: door.z - line.nz * inward };
  const facing = Math.atan2(line.nx, line.nz);
  const arcs = 6;
  for (let arc = 0; arc < arcs; arc += 1) {
    const radius = 0.62 + arc * 0.3;
    // The arcs sink outward, so the paving ends in the ground without an edge.
    const top = mix(COURSE_METERS, 0.022, (arc / (arcs - 1)) ** 1.2);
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
          width: 0.36,
          top: Math.max(0.012, top - worn + 0.008 * Math.sin(angle * 5 + arc * 2)),
        };
      }),
      arc % 3 === 1 ? 0.84 : 0.95,
    );
  }
}

/**
 * Around the crate the coils end one by one. Whoever set it there smeared a thick bead of the same
 * soil into the joint by hand, from the ground over the top and down again.
 */
export function writeCollar(writer: MeshWriter, plan: ShellPlan): void {
  const { form, doorOpening, doorSpace, entry } = plan;
  if (form.isBorn) return;
  const { width, height, floor } = form.door;
  const middle = floor + height / 2;
  const [half, top, round] = [width / 2 + 0.03, height / 2 + 0.03, 0.34];
  const origin = doorSpace(0, 0, 0);
  const ahead = doorSpace(0, 0, 1).sub(origin);
  /** How far before the middle of the crate the coils beside it stand. */
  const faceAt = (side: number, y: number): number => {
    const [x, , z] = facePoint(
      entry.wall,
      doorOpening.center + side * (half + 0.12),
      Math.max(0.05, y + middle),
    );
    return Math.min(0.5, (x - origin.x) * ahead.x + (z - origin.z) * ahead.z);
  };
  const SACKS = 0.38;
  const path: { x: number; y: number; z: number; ox: number; oy: number }[] = [];
  const levels = [-0.75, 0.1, 0.7, 1.3, 1.9];
  for (const level of levels)
    path.push({ x: -half, y: level - middle, z: faceAt(-1, level - middle), ox: -1, oy: 0 });
  for (const side of [-1, 1]) {
    const z = faceAt(side, top - round);
    for (let i = 0; i <= 4; i += 1) {
      const angle = ((side < 0 ? i : 4 - i) / 4) * (Math.PI / 2);
      const [ox, oy] = [side * Math.cos(angle), Math.sin(angle)];
      path.push({
        x: side * (half - round) + ox * round,
        y: top - round + oy * round,
        z: mix(z, SACKS, angle / (Math.PI / 2)),
        ox,
        oy,
      });
    }
  }
  for (const level of levels.reverse())
    path.push({ x: half, y: level - middle, z: faceAt(1, level - middle), ox: 1, oy: 0 });
  // Nobody sees the half that lies in the joint.
  const sides = 4;
  const rows = Array.from({ length: sides + 1 }, (_, k) => {
    const angle = (k / sides) * Math.PI;
    return path.map(({ x, y, z, ox, oy }, i): Point3 => {
      // Pressed in by hand, one grip after the other.
      const thick = 0.085 + 0.014 * Math.sin(i * 2.3);
      const out = Math.cos(angle) * thick;
      const {
        x: px,
        y: py,
        z: pz,
      } = doorSpace(x + ox * out, y + oy * out, z + Math.sin(angle) * thick * 1.15);
      return [px, py, pz];
    });
  });
  writer.strip(rows, 0.86, true);
}

/** Height of the sand blown against a wall. The wind comes from the back and the right. */
function driftHeight({ ring, large }: Volume, s: number): number {
  const { nx, nz } = ring.at(s);
  const share = s / ring.lengthMeters;
  const waves = 0.5 + 0.5 * Math.sin(share * Math.PI * 6 + 1.2) * Math.cos(share * Math.PI * 4);
  const windward = smooth(-0.2, 0.7, -nz * 0.85 + nx * 0.4);
  let height = 0.07 + windward * (0.12 + 0.24 * waves) + 0.08 * smooth(0.3, 0.9, nz);
  for (const { center, halfWidth, sill } of large) {
    if (sill > 0.6) continue;
    const near = Math.abs(s - center) / (halfWidth + 0.9);
    height *= smooth(0.75, 1.5, near);
  }
  return height;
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
  const { form, volumes, arm } = plan;
  // Under a house on feet the wind keeps the ground clean.
  if (form.lift === 0)
    for (const volume of volumes) {
      const { ring, wall, body } = volume;
      if (body.from !== undefined) continue;
      write(
        Math.round(ring.lengthMeters * 7.5),
        (share) => {
          const s = share * ring.lengthMeters;
          const { x, z, nx, nz } = ring.at(s);
          // The wind blows the flanks of a buttress clean.
          const [fx, , fz] = facePoint(wall, s, 0.1);
          const stands = (fx - x) * nx + (fz - z) * nz;
          const height = driftHeight(volume, s) * (1 - smooth(0.4, 0.62, stands));
          return {
            height: wall.buried?.(s, 0.1) ? 0 : height,
            face: (y) => facePoint(wall, s, y),
            out: [nx, nz],
          };
        },
        false,
      );
    }
  if (!arm) return;
  write(
    80,
    (share) => {
      const s = share * arm.line.lengthMeters * 0.97;
      const { nx, nz } = arm.line.at(s);
      const height =
        mix(form.lift > 0 ? 0.05 : 0.24, 0.1, share) *
        (1 - smooth(0.7, 1, share)) *
        smooth(0.06, 0.2, share);
      return { height, face: (y) => facePoint(arm.wall, s, y), out: [nx, nz] };
    },
    true,
  );
}

/**
 * The landed do not trust a hand of coils against the sky. They push loose ground against the back
 * of the house with the blade of a rover, load after load. It has settled since, and lies as steep
 * as loose ground lies by itself.
 */
export function writeBerm(writer: MeshWriter, plan: ShellPlan): void {
  const { main, form, backOpening } = plan;
  // Loose ground would close the way of the cold air under the floor.
  if (form.isBorn || form.lift > 0) return;
  const { ring, wall, body } = main;
  const [around, steps] = [90, 16];
  const span = ring.lengthMeters;
  const middle = ring.nearest([-2.2, -1.6, -0.2][form.plan]!, -body.halfDepth);
  const half = [4.4, 5, 3.9][form.plan]!;
  const rows: Point3[][] = Array.from({ length: steps + 1 }, () => []);
  for (let c = 0; c <= around; c += 1) {
    const u = (c / around) * 2 - 1;
    const s = (((middle + u * half) % span) + span) % span;
    const { nx, nz } = ring.at(s);
    // Three loads, each a little off the last. The bottles behind their pane stay in reach.
    const bay = Math.abs(((s - backOpening.center + span * 1.5) % span) - span / 2);
    // The machine beside them runs warm and has to stay free, so nobody heaps ground against it.
    const machine = Math.abs(((s - machineAt(plan) + span * 1.5) % span) - span / 2);
    const loads =
      smooth(0.6, 3, machine) *
      (0.86 + 0.14 * Math.cos(u * 8.2 + 0.7)) *
      (1 - u * u) ** 1.4 *
      smooth(backOpening.halfWidth + 0.35, backOpening.halfWidth + 2.4, bay);
    const height = Math.min(1.45, body.top * 0.4) * loads;
    const reach = 0.15 + height * 1.35;
    const [x, , z] = facePoint(wall, s, Math.max(0.05, height), 0.12);
    // The foot of the wall stands farther out than the place where the slope meets it.
    for (let r = 0; r <= steps; r += 1) {
      const v = r / steps;
      const slope = v < 0.3 ? (v * v) / 0.6 : v - 0.15;
      const y = (height * slope) / 0.85;
      const out = reach * (1 - v);
      const ripple = 0.05 * Math.sin(u * 23 + v * 5) * Math.sin(v * Math.PI) * loads;
      rows[r]!.push([x + nx * out, y + ripple - 0.06 * (1 - v) ** 2, z + nz * out]);
    }
  }
  writer.strip(rows, 1);
}
