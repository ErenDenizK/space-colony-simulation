import type { BufferGeometry } from 'three';
import { WINDOW } from './window-size';
import { MeshWriter, type Point3 } from './mesh-writer';
import { bezierTrace, clamp01, createPlanCurve, mix, type PlanCurve, smooth } from './plan-curve';
import {
  liftedHeight,
  type Opening,
  type PrintedWall,
  spaceColumns,
  writePrintedWall,
} from './printed-wall';

/** The plan of the house: a rounded, slightly squared ring, flatter in front than an ellipse. */
const HALF_LENGTH_METERS = 5.25;
const HALF_DEPTH_METERS = 3.35;
const SQUARENESS = 2.45;
/** Azimuth where the line has gone once around and ends on top of its own beginning. */
const LINE_START_DEGREES = 84;
/** Height of a single bead laid on the ground. */
export const COURSE_METERS = 0.13;
const LOW_CREST_METERS = 2.5;
const HIGH_CREST_METERS = 4.5;

function ringTrace(t: number): { x: number; z: number } {
  const angle = (LINE_START_DEGREES / 180) * Math.PI + t * Math.PI * 2;
  const power = 2 / SQUARENESS;
  const shape = (value: number): number => Math.sign(value) * Math.abs(value) ** power;
  const x = shape(Math.sin(angle)) * HALF_LENGTH_METERS;
  // The left end is narrower than the right, so the ring reads as wound, not as cast.
  const taper = 1 + x * 0.016;
  return { x, z: shape(Math.cos(angle)) * HALF_DEPTH_METERS * taper };
}

export interface ShellPlan {
  ring: PlanCurve;
  arm: PlanCurve;
  wall: PrintedWall;
  armWall: PrintedWall;
  benchWall: PrintedWall;
  windowOpening: Opening;
  doorOpening: Opening;
  /** Small windows of the sleeping rooms: left end, right side, and back. */
  smallOpenings: readonly [Opening, Opening, Opening];
  backOpening: Opening;
}

/** Place of the door on the front face, as x in meters. */
export const DOOR_X = 2.35;

/**
 * The wall as it was printed, session by session. Each session has its own batch of ground, and so
 * its own tone. The first courses are thick and heavy; the pump lifts less with every meter.
 */
const SESSIONS = [
  { courses: 2, courseMeters: 0.18, tone: 0.72 },
  { courses: 4, courseMeters: 0.145, tone: 0.98 },
  { courses: 3, courseMeters: 0.13, tone: 0.84 },
  { courses: 4, courseMeters: 0.125, tone: 1.04 },
  { courses: 5, courseMeters: 0.12, tone: 0.93 },
  { courses: 4, courseMeters: 0.115, tone: 1.07 },
  { courses: 3, courseMeters: 0.11, tone: 0.82 },
  { courses: 6, courseMeters: 0.105, tone: 1.02 },
  { courses: 9, courseMeters: 0.1, tone: 0.94 },
] as const;
const GROOVE_IN_SESSION_METERS = 0.02;
const GROOVE_BETWEEN_SESSIONS_METERS = 0.055;

interface PrintRecord {
  levels: number[];
  grooves: number[];
  tones: number[];
  /** Height at which each session starts. */
  starts: number[];
}

function readSessions(): PrintRecord {
  const record: PrintRecord = { levels: [0], grooves: [0.02], tones: [], starts: [] };
  let height = 0;
  for (const { courses, courseMeters, tone } of SESSIONS) {
    record.starts.push(height);
    record.grooves[record.grooves.length - 1] = GROOVE_BETWEEN_SESSIONS_METERS;
    for (let course = 0; course < courses; course += 1) {
      height += courseMeters;
      record.levels.push(height);
      record.grooves.push(GROOVE_IN_SESSION_METERS);
      record.tones.push(tone * (1 + 0.02 * Math.sin(record.tones.length * 12.9)));
    }
  }
  return record;
}

export function planShell(): ShellPlan {
  const { levels, grooves, tones, starts } = readSessions();
  const sessionStart = (index: number): number => starts[index] ?? 0;
  const tone = (course: number): number => tones[course] ?? 1;
  const ring = createPlanCurve(ringTrace, { closed: true, outwardSign: 1 });
  const total = ring.lengthMeters;
  const windowOpening: Opening = {
    center: ring.nearest(WINDOW.x + 0.06, 3),
    halfWidth: 1.42,
    sill: sessionStart(2),
    spring: sessionStart(4),
    rise: 0.74,
    bendHalfWidth: 2.7,
    fadeMeters: 2.5,
    hoodMeters: 0.34,
  };
  const doorOpening: Opening = {
    center: ring.nearest(DOOR_X, 3),
    halfWidth: 0.86,
    sill: 0,
    spring: sessionStart(4),
    rise: 0.88,
    bendHalfWidth: 1.75,
    fadeMeters: 2.9,
    hoodMeters: 0.42,
  };
  const smallOpening = (x: number, z: number, halfWidth: number): Opening => ({
    center: ring.nearest(x, z),
    halfWidth,
    sill: sessionStart(3),
    spring: sessionStart(3) + 0.25,
    rise: 0.36,
    bendHalfWidth: halfWidth + 0.6,
    fadeMeters: 1.5,
    hoodMeters: 0.14,
  });
  const smallOpenings = [
    smallOpening(-5.25, 0.1, 0.42),
    smallOpening(5.25, -1.15, 0.42),
    smallOpening(-2.5, -3.3, 0.62),
  ] as const;
  const backOpening: Opening = {
    center: ring.nearest(1.5, -3),
    halfWidth: 0.95,
    sill: sessionStart(1),
    spring: sessionStart(3),
    rise: 0.62,
    bendHalfWidth: 1.7,
    fadeMeters: 2,
    hoodMeters: 0.25,
  };
  const openings = [windowOpening, doorOpening, ...smallOpenings, backOpening];

  /** Climbs all the way around, then stops above its own beginning. */
  const crest = (s: number): number => {
    const climb = mix(LOW_CREST_METERS, HIGH_CREST_METERS, (s / total) ** 1.1);
    const end = smooth(total - 2.5, total + 0.7, s) / smooth(total - 2.5, total + 0.7, total);
    return mix(climb, LOW_CREST_METERS, end);
  };
  const foot = (y: number): number => 0.2 * Math.exp(-y / 0.24);
  const drift = (s: number, y: number): number =>
    0.045 * Math.sin((s / total) * Math.PI * 6 + y * 0.9) +
    0.03 * Math.sin(y * 2.1 + (s / total) * Math.PI * 2);
  const batter = (y: number): number => -0.105 * y - 0.012 * y * y;

  const wall: PrintedWall = {
    line: ring,
    levels,
    grooves,
    crest,
    offset: (s, y) => batter(y) + foot(y) + drift(s, y),
    thickness: (s, y) => {
      const nearCrest = clamp01((crest(s) - y) / 1.4);
      return mix(0.46, 0.74, nearCrest) + foot(y) * 0.6;
    },
    openings,
    innerVisible: (s, y) =>
      y > crest(s) - 0.68 ||
      openings.some(
        (opening) =>
          y > opening.sill - 0.2 &&
          y < opening.spring + 0.3 &&
          Math.abs(s - opening.center) < opening.halfWidth + 0.45,
      ),
    tone,
    // The front is seen from arm's length, the back is not.
    columns: spaceColumns(total, (s) => {
      const isBent = (opening: Opening): boolean =>
        Math.abs(s - opening.center) < opening.bendHalfWidth * 1.05;
      if (isBent(windowOpening) || isBent(doorOpening)) return 0.155;
      return openings.some(isBent) ? 0.24 : 0.48;
    }),
  };

  const root = ring.at(0.35);
  const arm = createPlanCurve(
    bezierTrace(
      [root.x - 0.01, root.z],
      [root.x, root.z + 2.0],
      [root.x - 0.05, root.z + 4.7],
      [root.x - 2.0, root.z + 5.1],
    ),
    { closed: false, outwardSign: -1 },
  );
  // Higher courses would leave the house only by a hand and look like crumbs on its wall.
  const armTop = sessionStart(4) + 0.13;
  const armCrest = (s: number): number => {
    const along = s / arm.lengthMeters;
    const fall = 0.35 * (1 - along) + 0.65 * (1 - smooth(-0.15, 1.05, along));
    return Math.min(mix(0.36, LOW_CREST_METERS, fall), armTop);
  };
  const armWall: PrintedWall = {
    line: arm,
    levels,
    grooves,
    crest: armCrest,
    offset: (s, y) => batter(y) + foot(y) + drift(0.35, y) * (1 - s / arm.lengthMeters),
    thickness: (s, y) => mix(0.62, 0.42, s / arm.lengthMeters) - 0.05 * y + foot(y) * 1.6 + 0.05,
    openings: [],
    innerVisible: () => true,
    tone,
    columns: spaceColumns(arm.lengthMeters, () => 0.18),
    beadsAcross: 1,
    buriedStart: true,
  };
  // A seat grown from the foot of the wall, in the lee of the arm and in reach of the door light.
  const benchFrom = ring.nearest(-2.55, 3);
  const benchLength = ring.nearest(1.4, 3) - benchFrom;
  const benchWall: PrintedWall = {
    line: createPlanCurve((t) => ring.at(benchFrom + t * benchLength), {
      closed: false,
      outwardSign: 1,
      steps: 120,
    }),
    levels: levels.slice(0, 4),
    grooves,
    crest: () => 0.6,
    // It swells out of the wall and turns back into it with round corners.
    offset: (s, y) =>
      mix(-0.2, 0.4, smooth(0, 1, s) * (1 - smooth(benchLength - 0.6, benchLength, s))) +
      foot(y) * 0.6 +
      0.04 * smooth(0.3, 0.45, y),
    thickness: () => 0.62,
    openings: [],
    beadsAcross: 1,
    innerVisible: () => false,
    tone,
    columns: spaceColumns(benchLength, (s) => (s < 1.05 || s > benchLength - 0.8 ? 0.1 : 0.3)),
  };
  return {
    ring,
    arm,
    wall,
    armWall,
    benchWall,
    windowOpening,
    doorOpening,
    smallOpenings,
    backOpening,
  };
}

export function buildShellGeometry(plan: ShellPlan): BufferGeometry {
  const writer = new MeshWriter();
  writePrintedWall(writer, plan.wall, 1);
  writePrintedWall(writer, plan.armWall, -1);
  writePrintedWall(writer, plan.benchWall, 1);
  return writer.build();
}

/** Loose ground poured inside the ring. A meter of it above the rooms stops most radiation. */
export function buildFillGeometry(plan: ShellPlan): BufferGeometry {
  const writer = new MeshWriter();
  const around = 72;
  const rings = 9;
  const { ring, wall } = plan;
  const heart = { x: 0.1, z: -0.1 };
  const rows: Point3[][] = [];
  for (let r = 0; r <= rings; r += 1) {
    const share = r / rings;
    rows.push(
      Array.from({ length: around + 1 }, (_, index): Point3 => {
        const s = (index / around) * ring.lengthMeters;
        // First and last column are the same place, so that the soil has no seam.
        const probe = index === around ? 0.02 : Math.max(s, 0.02);
        const edge = ring.at(probe);
        // Averaging the crest lets the soil slump from the high end down to the low beginning.
        let level = 0;
        for (let k = -3; k <= 3; k += 1) {
          const near =
            (((probe - 0.02 + k * 0.45) % ring.lengthMeters) + ring.lengthMeters) %
            ring.lengthMeters;
          level += Math.min(wall.crest(near), liftedHeight(wall, near, wall.crest(near))) / 7;
        }
        const rim = level - 0.34;
        const inward = wall.offset(probe, rim) - wall.thickness(probe, rim) * 0.6;
        const x = edge.x + edge.nx * inward;
        const z = edge.z + edge.nz * inward;
        const heap = 3.55;
        const y = mix(rim, heap, 1 - share ** 2);
        return [mix(heart.x, x, share), y, mix(heart.z, z, share)];
      }),
    );
  }
  writer.strip(rows.reverse(), 1);
  return writer.build();
}
