import type { BufferGeometry } from 'three';
import { type Form, middleAt, shareAt } from './form';
import { MeshWriter, type Point3 } from './mesh-writer';
import {
  bezierTrace,
  clamp01,
  createPlanCurve,
  mix,
  type PlanCurve,
  type PlanPoint,
  smooth,
} from './plan-curve';
import {
  facePoint,
  isPresent,
  liftedHeight,
  type Opening,
  type PrintedWall,
  spaceColumns,
  writePrintedWall,
} from './printed-wall';

/** Azimuth where the line has gone once around. */
const LINE_START_DEGREES = 84;
const GROOVE_IN_SESSION_METERS = 0.02;
const GROOVE_BETWEEN_SESSIONS_METERS = 0.055;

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
  { courses: 5, courseMeters: 0.1, tone: 0.94 },
  { courses: 6, courseMeters: 0.1, tone: 1.05 },
  { courses: 4, courseMeters: 0.1, tone: 0.86 },
  { courses: 7, courseMeters: 0.1, tone: 1.0 },
  { courses: 5, courseMeters: 0.1, tone: 0.92 },
  { courses: 6, courseMeters: 0.1, tone: 1.04 },
  { courses: 5, courseMeters: 0.1, tone: 0.9 },
  { courses: 30, courseMeters: 0.1, tone: 1.02 },
] as const;

interface PrintRecord {
  levels: number[];
  grooves: number[];
  tones: number[];
}

function readSessions(form: Form): PrintRecord {
  const { isBorn, isIce, crest, course: scale, lift } = form;
  const record: PrintRecord = { levels: [0], grooves: [0.02], tones: [] };
  let height = 0;
  const lay = (meters: number, tone: number): void => {
    height += meters;
    record.levels.push(height);
    record.grooves.push(GROOVE_IN_SESSION_METERS * (isIce ? 1.3 : 1));
    record.tones.push(tone * (1 + 0.02 * Math.sin(record.tones.length * 12.9)));
  };
  if (isBorn) {
    // One course below the ground, because the line climbs from there.
    record.levels = [-0.16];
    height = -0.16;
    lay(0.16, 0.8);
  }
  // Feet: courses that the arches cut into. They only exist on frozen ground.
  for (let i = 0; lift > 0 && i < 4; i += 1) lay(lift / 4, 0.78);
  for (const { courses, courseMeters, tone } of SESSIONS) {
    record.grooves[record.grooves.length - 1] = GROOVE_BETWEEN_SESSIONS_METERS;
    for (let course = 0; course < courses; course += 1) {
      if (height > crest[1] + 0.15) return record;
      // Whoever was born here mixes calmer batches: the tone changes, but less.
      lay(courseMeters * scale, isBorn ? mix(1, tone, 0.62) : tone);
    }
  }
  return record;
}

export interface ShellPlan {
  form: Form;
  ring: PlanCurve;
  wall: PrintedWall;
  arm: PlanCurve;
  armWall: PrintedWall;
  /** Distance along the arm where it leaves the house. */
  armLeaves: number;
  benchWall: PrintedWall;
  windowOpening: Opening;
  doorOpening: Opening;
  /** Small windows, each with half of its width. The first ones look forward. */
  ports: { opening: Opening; width: number }[];
  /** Second way in, at the back or at the end that the neighbors come to. */
  backOpening: Opening;
  /** Depth at which the glass of the large window stands. */
  glassZ: number;
}

/** Places along the line of the arches that the house stands on. */
function archesOf(form: Form, ring: PlanCurve, keepOut: readonly [number, number][]): Opening[] {
  if (form.lift === 0) return [];
  const count = form.weight === 2 ? 16 : 13;
  return Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * ring.lengthMeters)
    .filter((s) => keepOut.every(([from, to]) => s < from || s > to))
    .map((center) => ({
      center,
      halfWidth: form.weight === 0 ? 0.68 : form.weight === 1 ? 0.55 : 0.38,
      sill: -1,
      spring: form.lift * 0.66,
      rise: 0.17,
      bendHalfWidth: form.weight === 2 ? 0.66 : 0.95,
      fadeMeters: 0.7,
      hoodMeters: 0.03,
    }));
}

export function planShell(form: Form): ShellPlan {
  const { isBorn, weight, window, door, crest, floor, lift } = form;
  const { levels, grooves, tones } = readSessions(form);
  const power = 2 / form.squareness;
  const bent = (value: number): number => Math.sign(value) * Math.abs(value) ** power;
  const ring = createPlanCurve(
    (t) => {
      const angle = (LINE_START_DEGREES / 180) * Math.PI + t * Math.PI * 2;
      const x = bent(Math.sin(angle)) * form.halfLength;
      // The left end is narrower than the right, so the ring reads as wound, not as cast.
      return { x, z: bent(Math.cos(angle)) * form.halfDepth * (isBorn ? 1 : 1 + x * 0.016) };
    },
    { closed: true, outwardSign: 1 },
  );
  const total = ring.lengthMeters;
  /** The line climbs by one course on its way around, and most of that before it reaches the front. */
  const climbed = isBorn ? 0.09 : 0;
  const near = (y: number): number =>
    levels.reduce(
      (best, level) =>
        Math.abs(level - y + climbed) < Math.abs(best - y + climbed) ? level : best,
      0,
    );

  const windowOpening: Opening = {
    center: ring.nearest(window.x + 0.04, 3),
    halfWidth: window.width / 2 + (isBorn ? 0.3 : 0.34),
    sill: near(window.y - window.height / 2 - (isBorn ? 0.24 : 0.12)),
    spring: near(window.y + window.height * (weight === 0 && isBorn ? 0.22 : 0.19)),
    rise: window.height * (isBorn ? 0.42 : 0.36) + 0.33,
    bendHalfWidth: isBorn && weight === 0 ? 2.8 : 2.7,
    fadeMeters: 2.5,
    hoodMeters: form.hood,
  };
  const doorOpening: Opening = {
    center: ring.nearest(door.x, 3),
    halfWidth: door.width / 2 + (isBorn ? 0.3 : 0.12),
    sill: 0,
    spring: near(door.floor + door.height * (isBorn ? 0.7 : 0.74)),
    rise: isBorn ? door.height * 0.3 + 0.42 : 1.12,
    bendHalfWidth: isBorn ? door.width / 2 + 1.15 : 2.15,
    fadeMeters: 2.9,
    hoodMeters: form.hood * 1.15,
  };
  const portWidth = form.isFrigid ? 0.36 : 0.5;
  const port = (x: number, z: number, width: number): { opening: Opening; width: number } => ({
    width,
    opening: {
      center: ring.nearest(x, z),
      halfWidth: width / 2 + 0.16,
      sill: near(floor + 1.36 - 0.42),
      spring: near(floor + 1.36 + 0.02),
      rise: 0.26,
      bendHalfWidth: width / 2 + 0.55,
      fadeMeters: 1.5,
      hoodMeters: 0.14 * (weight === 2 ? 0.2 : 1),
    },
  });
  const front = form.halfDepth;
  const ports = [
    ...(form.windows >= 1
      ? [port(-form.halfLength * 0.98, front * (isBorn ? 0.3 : 0.42), portWidth)]
      : []),
    ...(form.windows >= 2 ? [port(-form.halfLength, -front * 0.4, portWidth)] : []),
    port(-2.3, -front, portWidth * 1.7),
  ];
  const backOpening: Opening = isBorn
    ? {
        // The door for neighbors is lower than the other: children use it most.
        // It stands beside the small window at the back, and the hollow of the children comes after it.
        center: ring.nearest(-2.3, -front) + (weight === 0 ? 1.35 : 1.7),
        halfWidth: 0.62,
        sill: 0,
        spring: near(1.25),
        rise: 0.6,
        bendHalfWidth: 1.5,
        fadeMeters: 1.7,
        hoodMeters: form.hood * 0.5,
      }
    : {
        center: ring.nearest(1.5, -3),
        halfWidth: 0.95,
        sill: near(0.36 + lift),
        spring: near(1.33 + lift),
        rise: 0.62,
        bendHalfWidth: 1.7,
        fadeMeters: 2,
        hoodMeters: 0.25,
      };
  // Two windows at the left end would meet the neighbors' door.
  const free = isBorn ? ports.filter((_, i) => !(i === 1 && form.windows >= 2)) : ports;
  const large = [windowOpening, doorOpening, backOpening, ...free.map(({ opening }) => opening)];
  const arches = archesOf(form, ring, [
    [doorOpening.center - doorOpening.halfWidth - 0.55, doorOpening.center + 1.6],
    [backOpening.center - 1.2, backOpening.center + 1.2],
    [-1, 0.6],
    [total - 0.6, total + 1],
  ]);
  const openings = [...large, ...arches];

  /** 0 at an opening, 1 where the wall may fold freely. */
  const calmAt = (s: number, reach: number): number =>
    large.reduce(
      (least, { center, halfWidth }) =>
        Math.min(least, smooth(halfWidth + 0.1, halfWidth + reach, Math.abs(s - center))),
      1,
    );
  // Where weight carries, stout ribs stand beside every opening and on every long stretch between.
  const ribs: number[] = [];
  if (isBorn && weight === 2) {
    for (const { center, halfWidth } of [windowOpening, doorOpening, backOpening])
      ribs.push(center - halfWidth - 0.5, center + halfWidth + 0.5);
    for (let i = 0; i < 9; i += 1) {
      const s = ((i + 0.4) / 9) * total;
      if (ribs.every((rib) => Math.abs(rib - s) > 1.35) && calmAt(s, 0.7) > 0.95) ribs.push(s);
    }
  }
  const flutes = weight === 0 ? 15 : 12;
  const fold = (s: number, y: number): number => {
    if (!isBorn) return 0;
    if (weight === 2)
      return ribs.reduce((out, rib) => {
        const away = (s - rib) / (0.36 + 0.05 * clamp01(1 - y));
        return Math.max(out, Math.exp(-(away ** 4)) * 0.68 * clamp01(1 - y / 2.6) ** 0.85);
      }, 0);
    // Folds stiffen a thin wall, as in a fan or a shell. They turn with the line as it climbs.
    const turn = (s / total) * flutes * Math.PI * 2 + (y - lift) * (weight === 0 ? 0.62 : 0.5);
    const high = weight === 0 ? 0.055 + 0.05 * smooth(1, 3.4, y) : 0.03 + 0.045 * smooth(1, 2.6, y);
    const free = mix(calmAt(s, 1.3), 1, smooth(2.6, 4.2, y));
    const gone = 1 - 0.55 * smooth(crest[1] - 1.6, crest[1] - 0.3, y);
    return high * free * gone * (Math.cos(turn) + 0.18 * Math.cos(turn * 2));
  };

  /** Climbs all the way around, then stops above its own beginning. */
  const crestAt = (s: number): number => {
    if (crest[0] === crest[1]) return crest[0];
    const climb = mix(crest[0], crest[1], clamp01(s / total) ** 1.1);
    const end = smooth(total - 2.5, total + 0.7, s) / smooth(total - 2.5, total + 0.7, total);
    return mix(climb, crest[0], end);
  };
  const footWidth = isBorn ? (weight === 0 ? 0.1 : 0.14) : weight === 2 ? 0.34 : 0.2;
  const foot = (y: number): number => footWidth * Math.exp(-Math.max(y, 0) / 0.24);
  const drift = (s: number, y: number): number =>
    isBorn
      ? 0
      : 0.045 * Math.sin((s / total) * Math.PI * 6 + y * 0.9) +
        0.03 * Math.sin(y * 2.1 + (s / total) * Math.PI * 2);
  const batter = (y: number): number => -form.batter * y - (isBorn ? 0 : 0.012 * y * y);
  const shrunk = (point: PlanPoint, y: number, much = 1): PlanPoint => {
    const share = mix(1, shareAt(form, y), much);
    const [cx, cz] = middleAt(form, y);
    return { ...point, x: point.x * share + cx * much, z: point.z * share + cz * much };
  };
  const [thin, thick] = form.thickness;
  const tone = (course: number): number => tones[course] ?? 1;

  const wall: PrintedWall = {
    line: ring,
    place: isBorn ? (s, y) => shrunk(ring.at(s), y) : undefined,
    climbs: isBorn,
    // The feet of a house on frozen ground are shorter than any other bead.
    shortestMeters: lift > 0 ? 0.3 : 1.2,
    levels,
    grooves,
    crest: crestAt,
    offset: (s, y) => batter(y) + foot(y) + drift(s, y) + fold(s, y),
    thickness: (s, y) =>
      mix(thin, thick, clamp01((crestAt(s) - y) / 1.4)) + foot(y) * 0.6 + fold(s, y) * 0.8,
    openings,
    innerVisible: (s, y) =>
      y > crestAt(s) - (isBorn ? 0.68 : 1.15) ||
      y < lift + 0.2 ||
      large.some(
        (opening) =>
          y > opening.sill - 0.2 &&
          y < opening.spring + 0.3 &&
          Math.abs(s - opening.center) < opening.halfWidth + 0.45,
      ),
    tone,
    glow: form.isIce
      ? (s, y) => {
          // Lamps stand low in the room, so the ice shines around the windows and dims with height.
          const nearWindow = Math.exp(-(((s - windowOpening.center) / 2.6) ** 2));
          const nearDoor = Math.exp(-(((s - doorOpening.center) / 1.5) ** 2));
          const height = Math.exp(-(((y - floor - 1.5) / (isBorn ? 1.5 : 1.2)) ** 2));
          return clamp01(height * (0.16 + 0.75 * nearWindow + 0.4 * nearDoor));
        }
      : undefined,
    // The front is seen from arm's length, the back is not.
    columns: spaceColumns(total, (s) => {
      const isBent = (opening: Opening): boolean =>
        Math.abs(s - opening.center) < opening.bendHalfWidth * 1.05;
      if (isBent(windowOpening) || isBent(doorOpening)) return 0.155;
      if (openings.some(isBent)) return 0.22;
      if (ribs.some((rib) => Math.abs(rib - s) < 0.75)) return 0.15;
      return isBorn ? (weight === 2 ? 0.4 : 0.26) : 0.48;
    }),
  };

  const { arm, armWall, armLeaves } = planArm(form, { ring, shrunk, levels, grooves, tone, foot });
  const benchWall = planBench(form, { ring, levels, grooves, tone, foot, batter, shrunk }, [
    windowOpening.center - windowOpening.halfWidth + (isBorn ? -0.5 : 0.2),
    doorOpening.center - doorOpening.halfWidth - 0.12,
  ]);
  if (wall.glow) {
    armWall.glow = () => 0.03;
    benchWall.glow = () => 0.06;
  }
  const face = facePoint(wall, windowOpening.center, window.y - 0.2);
  return {
    form,
    ring,
    wall,
    arm,
    armWall,
    armLeaves,
    benchWall,
    windowOpening,
    doorOpening,
    ports: free,
    backOpening,
    glassZ: face[2] - form.recess,
  };
}

interface Print {
  ring: PlanCurve;
  shrunk: (point: PlanPoint, y: number, much?: number) => PlanPoint;
  levels: readonly number[];
  grooves: readonly number[];
  tone: (course: number) => number;
  foot: (y: number) => number;
}

/**
 * The stair that grows from the wall. The landed let the line run out into the yard, with steps as
 * high as on Earth. The born wind it around the house up to the light well, with steps for legs of
 * this weight, and on a heavy world nobody climbs: there it is a low wall to sit and lean on.
 */
function planArm(
  form: Form,
  { ring, shrunk, levels, grooves, tone, foot }: Print,
): Pick<ShellPlan, 'arm' | 'armWall' | 'armLeaves'> {
  const { isBorn, weight, crest, lift } = form;
  const total = ring.lengthMeters;
  const root = ring.at(0.35);
  const winds = isBorn && weight < 2 ? total * (weight === 0 ? 0.31 : 0.3) : 0;
  const out = weight === 2 && isBorn ? 4.3 : 4.95;
  const free = bezierTrace(
    [root.x - 0.01, root.z],
    [root.x, root.z + out * 0.4],
    [root.x - 0.05, root.z + out * 0.92],
    [root.x - (isBorn ? 2.4 : 1.35), root.z + out],
  );
  const share = winds / (winds + 6.2);
  const arm = createPlanCurve(
    (t) => (t < share ? ring.at(0.35 + winds * (1 - t / share)) : free((t - share) / (1 - share))),
    { closed: false, outwardSign: -1 },
  );
  // Measured on the finished curve, so that both parts meet where they should.
  const armLeaves = winds;
  const length = arm.lengthMeters;
  const freeLength = length - winds;
  const width = weight === 0 ? 0.62 : 0.78;
  const top = weight === 0 ? 4.2 : 3.2;
  const landing = weight === 0 ? 1.75 : 1.45;
  const step = weight === 0 ? 0.42 : 0;
  const armTop = 1.95 + lift;
  const crestAt = (s: number): number => {
    if (isBorn && weight === 2) return mix(0.62, 0.36, smooth(0, 1, s / length));
    if (isBorn) {
      const raw =
        s < winds
          ? mix(top + lift, landing + lift * 0.6, s / winds)
          : mix(landing + lift * 0.6, 0.3, clamp01((s - winds) / (freeLength * 0.92)) ** 0.8);
      return step > 0 ? Math.ceil((raw - 0.02) / step) * step : raw;
    }
    const along = s / length;
    const fall = 0.35 * (1 - along) + 0.65 * (1 - smooth(-0.15, 1.05, along));
    return Math.min(mix(0.36, crest[0], fall), armTop);
  };
  const hugs = (s: number): number => (winds > 0 ? 1 - smooth(winds - 0.6, winds + 1.4, s) : 0);
  return {
    arm,
    armLeaves,
    armWall: {
      line: arm,
      place: isBorn && weight < 2 ? (s, y) => shrunk(arm.at(s), y, hugs(s)) : undefined,
      levels,
      grooves,
      crest: crestAt,
      offset: (s, y) =>
        winds > 0
          ? mix(0.2, width, hugs(s)) + foot(y) * 0.6
          : -form.batter * y + foot(y) - 0.012 * y * y,
      thickness: (s, y) =>
        winds > 0
          ? mix(mix(0.5, 0.38, (s - winds) / freeLength), width + 0.3, hugs(s)) + foot(y)
          : mix(weight === 2 ? 0.8 : 0.62, weight === 2 ? 0.62 : 0.42, s / length) -
            0.05 * y +
            foot(y) * 1.6 +
            0.05,
      openings: [],
      innerVisible: (s) => s > winds - 0.6,
      tone,
      columns: spaceColumns(length, (s) => (s < winds ? 0.24 : 0.18)),
      beadsAcross: winds > 0 ? 2 : 1,
      buriedStart: winds === 0,
      shortestMeters: 0.8,
    },
  };
}

/** A seat grown from the foot of the wall, between the window and the lamp of the door. */
function planBench(
  form: Form,
  { ring, shrunk, levels, grooves, tone, foot, batter }: Print & { batter: (y: number) => number },
  [from, to]: readonly [number, number],
): PrintedWall {
  const length = to - from;
  const high = form.isBorn ? 0.5 : 0.62;
  const count = levels.filter((level) => level <= high + 0.03).length;
  const seat = form.isBorn ? 0.44 : 0.4;
  return {
    line: createPlanCurve((t) => ring.at(from + t * length), {
      closed: false,
      outwardSign: 1,
      steps: 120,
    }),
    place: form.isBorn ? (s, y) => shrunk(ring.at(from + s), y) : undefined,
    levels: levels.slice(0, count),
    grooves,
    crest: () => 9,
    // It swells out of the wall and turns back into it with round corners.
    offset: (s, y) =>
      mix(-0.2, seat, smooth(0, 1, s) * (1 - smooth(length - 0.6, length, s))) +
      foot(y) * 0.6 +
      batter(y) * 0.5 +
      0.04 * smooth(0.3, 0.45, y),
    thickness: () => 0.62 + (form.isBorn ? 0.1 : 0),
    openings: [],
    beadsAcross: 1,
    innerVisible: () => false,
    tone,
    columns: spaceColumns(length, (s) => (s < 1.05 || s > length - 0.8 ? 0.1 : 0.3)),
  };
}

export function buildShellGeometry(plan: ShellPlan): BufferGeometry {
  const writer = new MeshWriter(plan.form.isIce);
  writePrintedWall(writer, plan.wall, 1);
  writePrintedWall(writer, plan.armWall, -1);
  // Where the ground is colder than dry ice nobody sits outside, and the feet stay free.
  if (plan.form.lift === 0) writePrintedWall(writer, plan.benchWall, 1);
  return writer.build();
}

/**
 * Loose ground poured inside the ring. A meter of it above the rooms stops most radiation. The dome
 * of the born needs none: its coils close by themselves.
 */
export function writeFill(writer: MeshWriter, plan: ShellPlan): void {
  const { ring, wall, form } = plan;
  if (form.isDome) return;
  const around = 72;
  const rings = 9;
  const heart = { x: 0.1, z: -0.1 };
  const heap = form.isBorn ? form.crest[1] + 0.12 : mix(form.crest[0], form.crest[1], 0.52);
  const rows: Point3[][] = [];
  for (let r = 0; r <= rings; r += 1) {
    const share = r / rings;
    rows.push(
      Array.from({ length: around + 1 }, (_, index): Point3 => {
        const s = (index / around) * ring.lengthMeters;
        // First and last column are the same place, so that the soil has no seam.
        const probe = index === around ? 0.02 : Math.max(s, 0.02);
        // Averaging the crest lets the soil slump from the high end down to the low beginning.
        let level = 0;
        for (let k = -3; k <= 3; k += 1) {
          const { lengthMeters } = ring;
          const near = (((probe - 0.02 + k * 0.45) % lengthMeters) + lengthMeters) % lengthMeters;
          level += Math.min(wall.crest(near), liftedHeight(wall, near, wall.crest(near))) / 7;
        }
        const rim = level - (form.isBorn ? 0.12 : 0.34);
        const edge = wall.place?.(probe, rim) ?? ring.at(probe);
        const inward = wall.offset(probe, rim) - wall.thickness(probe, rim) * 0.6;
        const x = edge.x + edge.nx * inward;
        const z = edge.z + edge.nz * inward;
        return [mix(heart.x, x, share), mix(rim, heap, 1 - share ** 2), mix(heart.z, z, share)];
      }),
    );
  }
  writer.strip(rows.reverse(), 1);
}

/**
 * Lines of the deep grooves between two days of printing. In a light world the born lay a rope into
 * them: soil does not press the rooms together there, so the rope holds what the air pushes apart.
 */
export function grooveLines(plan: ShellPlan): Point3[][] {
  const { wall, form } = plan;
  if (!form.isBorn || form.weight === 2) return [];
  const lines: Point3[][] = [];
  wall.levels.forEach((level, index) => {
    if (level < 0.7 || level > form.crest[1] - 0.5) return;
    if (wall.grooves[index] !== GROOVE_BETWEEN_SESSIONS_METERS) return;
    let run: Point3[] = [];
    const flush = (): void => {
      if (run.length > 14) lines.push(run);
      run = [];
    };
    const { lengthMeters } = wall.line;
    const stops = [...wall.columns.filter((_, i) => i % 2 === 0), lengthMeters - 0.001];
    for (const s of stops) {
      if (!isPresent(wall, index - 1, s) || !isPresent(wall, index, s)) flush();
      else {
        const y = mix(level, wall.levels[index + 1] ?? level, s / lengthMeters);
        run.push(facePoint(wall, s, y, 0.03));
      }
    }
    flush();
  });
  return lines;
}
