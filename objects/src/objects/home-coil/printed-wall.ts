import type { MeshWriter, Point3 } from './mesh-writer';
import { clamp01, mix, type PlanCurve, type PlanPoint } from './plan-curve';

/**
 * The printed wall. One nozzle lays one bead after another; every course is modeled as its own
 * rounded bead with real thickness. Where a window or door is left open, the nozzle turns around,
 * which gives round jambs, and the courses above part upward to carry the load around the hole.
 */
export interface Opening {
  /** Middle of the opening along the wall, in meters. */
  center: number;
  halfWidth: number;
  sill: number;
  /** Height at which the courses start to arch over the opening. */
  spring: number;
  /** How far the first arching course is lifted in the middle. */
  rise: number;
  /** Half of the length over which courses bend; larger than `halfWidth`, so the arch flows out. */
  bendHalfWidth: number;
  /** Height over which the bend fades out. */
  fadeMeters: number;
  /** How far the arching courses step forward to shade the opening. */
  hoodMeters: number;
}

export interface PrintedWall {
  line: PlanCurve;
  /**
   * Where the line runs at a height. A dome draws it in and may lean; its direction stays that of
   * the line on the ground.
   */
  place?: (s: number, y: number) => PlanPoint;
  /**
   * True where one course climbs into the next while it goes around, so that the whole wall is one
   * thread from the ground to its rim. The first level then lies one course below the ground.
   */
  climbs?: boolean;
  /** Share of lamp light that comes through, for a wall of ice. */
  glow?: (s: number, y: number) => number;
  /** Heights of the course boundaries, from the ground up. Courses get thinner toward the top. */
  levels: readonly number[];
  /** Depth of the groove at each boundary: shallow within a day's print, deep between two days. */
  grooves: readonly number[];
  /** Total height of the wall at a distance along the line. */
  crest: (s: number) => number;
  /** Outward shift of the outer face from the line. */
  offset: (s: number, y: number) => number;
  thickness: (s: number, y: number) => number;
  openings: readonly Opening[];
  /** True where the inner face can be seen and must exist. */
  innerVisible: (s: number, y: number) => boolean;
  tone: (course: number) => number;
  /** Places along the line where columns stand. Shared by all courses, so their joints are tight. */
  columns: readonly number[];
  /** Range along the line that is buried in another wall and needs no rounded end. */
  buriedStart?: boolean;
  /** Parallel beads that show on top of a course; three fill the thick wall, one the thin arm. */
  beadsAcross?: number;
  /** A shorter bead is left out. */
  shortestMeters?: number;
}

interface Station {
  s: number;
  /** Direction of the line, needed where both faces meet at a rounded end. */
  alongX: number;
  alongZ: number;
  outwardX: number;
  outwardZ: number;
  /** Outer and inner points at the lower and upper boundary; neighbors share them exactly. */
  outer: readonly [PlanPlace, PlanPlace];
  inner: readonly [PlanPlace, PlanPlace];
  bottom: number;
  top: number;
}

interface PlanPlace {
  x: number;
  z: number;
}

/** Beads press into each other a little, which also keeps their joints tight. */
const PRESS_METERS = 0.006;
const BEAD_PROFILE = [
  { rise: 0, inset: 1 },
  { rise: 0.13, inset: 0.3 },
  { rise: 0.48, inset: 0 },
  { rise: 0.86, inset: 0.24 },
  { rise: 1, inset: 1 },
] as const;
/** High courses are never seen from close by, so one row less rounds them well enough. */
const HIGH_BEAD_PROFILE = [
  { rise: 0, inset: 1 },
  { rise: 0.24, inset: 0.12 },
  { rise: 0.78, inset: 0.12 },
  { rise: 1, inset: 1 },
] as const;
const HIGH_COURSE_METERS = 2.75;

function bend(opening: Opening, s: number): number {
  const reach = Math.abs(s - opening.center) / opening.bendHalfWidth;
  return reach >= 1 ? 0 : Math.cos((reach * Math.PI) / 2) ** 2;
}

/** Height of a course boundary after it has been parted around the openings below it. */
export function liftedHeight(wall: PrintedWall, s: number, y: number): number {
  let height = y;
  for (const opening of wall.openings) {
    // Beside the opening, the courses fan out bit by bit; above it, the bend slowly fades.
    const start = Math.max(opening.sill, opening.spring - 1.5);
    const gather = clamp01((y - start) / (opening.spring - start)) ** 1.5;
    const fade = clamp01(1 - (y - opening.spring) / opening.fadeMeters) ** 1.35;
    height += opening.rise * bend(opening, s) * (y < opening.spring - 0.001 ? gather : fade);
  }
  return height;
}

/** The course that ends up at this height after the courses have been parted. */
export function unliftedHeight(wall: PrintedWall, s: number, y: number, highest: number): number {
  let [low, high] = [0, highest];
  if (liftedHeight(wall, s, high) <= y) return high;
  for (let i = 0; i < 12; i += 1) {
    const middle = (low + high) / 2;
    if (liftedHeight(wall, s, middle) < y) low = middle;
    else high = middle;
  }
  return low;
}

function hood(wall: PrintedWall, s: number, y: number): number {
  let forward = 0;
  for (const opening of wall.openings) {
    const above = (y - opening.spring) / (opening.fadeMeters * 0.62);
    if (above >= 1) continue;
    const reach = above >= -0.001 ? (1 - above) ** 1.6 : clamp01(1 + above * 2.2) ** 2;
    forward += opening.hoodMeters * bend(opening, s) * reach;
  }
  return forward;
}

/** Height of a course boundary at a distance along the line, before it is parted for openings. */
export function boundaryAt(wall: PrintedWall, index: number, s: number): number {
  const base = levelOf(wall, index);
  if (!wall.climbs) return base;
  const above = wall.levels[index + 1] ?? base + (base - levelOf(wall, index - 1));
  return mix(base, above, s / wall.line.lengthMeters);
}

const levelOf = (wall: PrintedWall, index: number): number => wall.levels[index] ?? 0;

export function isPresent(wall: PrintedWall, course: number, s: number): boolean {
  if (course < 0 || course + 1 >= wall.levels.length) return false;
  const middle = (levelOf(wall, course) + levelOf(wall, course + 1)) / 2;
  if (middle > wall.crest(s)) return false;
  return !wall.openings.some(
    (opening) =>
      middle > opening.sill &&
      middle < opening.spring &&
      Math.abs(s - opening.center) < opening.halfWidth,
  );
}

function findRuns(wall: PrintedWall, course: number): [number, number][] {
  const scan = 0.03;
  const { lengthMeters } = wall.line;
  const steps = Math.ceil(lengthMeters / scan);
  const runs: [number, number][] = [];
  let start: number | undefined;
  for (let index = 0; index <= steps; index += 1) {
    const s = (index / steps) * lengthMeters;
    const present = isPresent(wall, course, s);
    if (present && start === undefined) start = s;
    if (start !== undefined && (!present || index === steps)) {
      // A shorter bead would not be worth starting the pump for.
      if (s - start > (wall.shortestMeters ?? 1.2)) runs.push([start, s]);
      start = undefined;
    }
  }
  return runs;
}

/** One face of a bead, shifted by the bead profile, using directions of the line itself. */
function profileRow(
  stations: readonly Station[],
  face: 'outer' | 'inner',
  { rise, inset }: { rise: number; inset: number },
  side: 1 | -1,
  round: { start: boolean; end: boolean },
  grooves: readonly [number, number],
): Point3[] {
  const path = stations.map((station): PlanPlace => {
    const [low, high] = station[face];
    return { x: low.x + (high.x - low.x) * rise, z: low.z + (high.z - low.z) * rise };
  });
  return stations.map((station, index) => {
    const point = path[index] as PlanPlace;
    const before = path[Math.max(index - 1, 0)] ?? point;
    const after = path[Math.min(index + 1, path.length - 1)] ?? point;
    const dx = after.x - before.x;
    const dz = after.z - before.z;
    const length = Math.hypot(dx, dz) || 1;
    let nx = (-dz / length) * side;
    let nz = (dx / length) * side;
    // At the tip of a rounded end, both faces meet and the bead looks straight along the line.
    if (index === 0 && round.start) {
      nx = -station.alongX;
      nz = -station.alongZ;
    } else if (index === path.length - 1 && round.end) {
      nx = station.alongX;
      nz = station.alongZ;
    } else if (index === 0 || index === path.length - 1) {
      // Where the ring closes on itself, both ends must agree exactly.
      const facing = face === 'outer' ? 1 : -1;
      nx = station.outwardX * facing;
      nz = station.outwardZ * facing;
    }
    const depth = inset * (rise < 0.5 ? grooves[0] : grooves[1]);
    const press = rise === 0 ? -PRESS_METERS : rise === 1 ? PRESS_METERS : 0;
    const y = station.bottom + (station.top - station.bottom) * rise + press;
    return [point.x - nx * depth, y, point.z - nz * depth];
  });
}

function writeCourse(
  writer: MeshWriter,
  wall: PrintedWall,
  course: number,
  [from, to]: [number, number],
  outwardSide: 1 | -1,
): void {
  const { line } = wall;
  const baseBottom = levelOf(wall, course);
  const baseTop = levelOf(wall, course + 1);
  const middle = (baseBottom + baseTop) / 2;
  const roundStart = !(line.closed && from <= 0.001) && !(wall.buriedStart && from <= 0.001);
  const roundEnd = !(line.closed && to >= line.lengthMeters - 0.001);
  const noseLength = (s: number): number => wall.thickness(s, middle) * 0.42;
  const startNose = roundStart ? noseLength(from) : 0;
  const endNose = roundEnd ? noseLength(to) : 0;

  const stops: number[] = [];
  const noseSteps = 5;
  for (let i = 0; i < noseSteps && startNose > 0; i += 1)
    stops.push(from + startNose * (i / noseSteps) ** 2);
  const innerFrom = from + startNose;
  const innerTo = to - endNose;
  stops.push(innerFrom);
  for (const s of wall.columns) if (s > innerFrom + 0.05 && s < innerTo - 0.05) stops.push(s);
  stops.push(innerTo);
  for (let i = noseSteps - 1; i >= 0 && endNose > 0; i -= 1)
    stops.push(to - endNose * (i / noseSteps) ** 2);

  const stations: Station[] = stops.map((s) => {
    const point = line.at(s);
    const fromStart = startNose > 0 ? clamp01((s - from) / startNose) : 1;
    const fromEnd = endNose > 0 ? clamp01((to - s) / endNose) : 1;
    // A squarish half circle: the nozzle turns around with a tight radius.
    let share = 1;
    for (const along of [fromStart, fromEnd]) share *= (1 - (1 - along) ** 2.4) ** (1 / 2.4);
    const [low0, high0] = [boundaryAt(wall, course, s), boundaryAt(wall, course + 1, s)];
    const faces = [low0 + 0.0005, high0 - 0.0005].map((y) => {
      const thickness = wall.thickness(s, y);
      const center = wall.offset(s, y) + hood(wall, s, y) - thickness / 2;
      const half = (thickness / 2) * share;
      const here = wall.place?.(s, y) ?? point;
      const place = (distance: number): PlanPlace => ({
        x: here.x + point.nx * distance,
        z: here.z + point.nz * distance,
      });
      return { outer: place(center + half), inner: place(center - half) };
    });
    const [low, high] = faces as [(typeof faces)[0], (typeof faces)[0]];
    return {
      s,
      alongX: point.nz * outwardSide,
      alongZ: -point.nx * outwardSide,
      outwardX: point.nx,
      outwardZ: point.nz,
      outer: [low.outer, high.outer],
      inner: [low.inner, high.inner],
      bottom: liftedHeight(wall, s, low0 + 0.0005),
      top: liftedHeight(wall, s, high0 - 0.0005),
    };
  });

  const tone = wall.tone(course);
  const round = { start: roundStart, end: roundEnd };
  const grooves = [wall.grooves[course] ?? 0, wall.grooves[course + 1] ?? 0] as const;
  const [lower, upper] = grooves.map((depth) => 1 - Math.min(depth * 5.5, 0.36));
  const profile = middle > HIGH_COURSE_METERS ? HIGH_BEAD_PROFILE : BEAD_PROFILE;
  const shades = profile.map(({ rise }) => {
    if (rise === 0) return tone * (lower ?? 1);
    return rise === 1 ? tone * (upper ?? 1) : tone * 0.99;
  });
  const outerRows = profile.map((step) =>
    profileRow(stations, 'outer', step, outwardSide, round, grooves),
  );
  const glows = wall.glow && stations.map(({ s }) => wall.glow!(s, middle));
  // The joints are the thinnest places of the ice, so most light comes through there.
  const clear = profile.map(({ rise }) => (rise === 0 || rise === 1 ? 1 : 0.42));
  writer.strip(outerRows, shades, outwardSide === -1, glows, clear);
  const innerSide = -outwardSide as 1 | -1;
  const innerRows = profile.map((step) =>
    profileRow(stations, 'inner', step, innerSide, round, grooves),
  );
  // The inner face only exists where it can be seen: beside openings, on the arm, at the rim.
  let run: number[] = [];
  const flush = (): void => {
    if (run.length > 1)
      writer.strip(
        innerRows.map((row) => run.map((i) => row[i] as Point3)),
        shades,
        innerSide === -1,
        glows && run.map((i) => glows[i]!),
      );
    run = [];
  };
  stations.forEach((station, index) => {
    const next = stations[index + 1];
    if (next && wall.innerVisible((station.s + next.s) / 2, middle)) {
      if (run.length === 0) run.push(index);
      run.push(index + 1);
    } else flush();
  });
  flush();

  writeCaps(writer, wall, course, stations, outerRows, innerRows, tone, outwardSide);
}

/** How far along the line the next stretch covered by the neighboring course is, up to 0.4 m. */
function distanceToCover(wall: PrintedWall, neighbor: number, s: number): number {
  for (let distance = 0; distance < 0.4; distance += 0.04)
    if (isPresent(wall, neighbor, s - distance) || isPresent(wall, neighbor, s + distance))
      return distance;
  return 0.4;
}

/** Closes a course from above or below wherever no other course covers it. */
function writeCaps(
  writer: MeshWriter,
  wall: PrintedWall,
  course: number,
  stations: readonly Station[],
  outerRows: readonly Point3[][],
  innerRows: readonly Point3[][],
  tone: number,
  outwardSide: 1 | -1,
): void {
  const isOpen = (neighbor: number, s: number): boolean =>
    [-0.36, -0.18, 0, 0.18, 0.36].some((shift) => {
      const probe = Math.min(Math.max(s + shift, 0.001), wall.line.lengthMeters - 0.001);
      return isPresent(wall, course, probe) && !isPresent(wall, neighbor, probe);
    });
  for (const side of ['top', 'bottom'] as const) {
    if (side === 'bottom' && course === 0) continue;
    const neighbor = side === 'top' ? course + 1 : course - 1;
    const outer = outerRows[side === 'top' ? outerRows.length - 1 : 0];
    const inner = innerRows[side === 'top' ? innerRows.length - 1 : 0];
    if (!outer || !inner) continue;
    let run: number[] = [];
    const flush = (): void => {
      if (run.length > 1) {
        // Inside the wall lie parallel beads; they show on sills, soffits, and along the crest.
        const crown = side === 'top' ? 0.016 : -0.02;
        const beads = wall.beadsAcross ?? 3;
        const shares = Array.from({ length: beads * 3 + 1 }, (_, index) => index / (beads * 3));
        const across = shares.map((share, row) =>
          run.map((i): Point3 => {
            const a = outer[i] as Point3;
            const b = inner[i] as Point3;
            // Under a neighboring course the bead stays flat, or it would show in the groove.
            const { s } = stations[i] as Station;
            const exposed = clamp01((distanceToCover(wall, neighbor, s) - 0.16) / 0.24);
            const width = Math.hypot(a[0] - b[0], a[2] - b[2]);
            const full = Math.min(1, (width / 0.34) ** 2);
            const lift = row % 3 === 0 ? 0 : crown * full * exposed ** 2 * (3 - 2 * exposed);
            return [
              a[0] + (b[0] - a[0]) * share,
              a[1] + (b[1] - a[1]) * share + lift,
              a[2] + (b[2] - a[2]) * share,
            ];
          }),
        );
        // Undersides see only the bright ground; a cooler tone keeps them from turning orange.
        if (side === 'bottom' && !wall.glow) writer.tint = [0.74, 0.88, 1.06];
        writer.strip(
          across,
          shares.map((_, row) => tone * (row % 3 === 0 ? 0.82 : 0.97)),
          (side === 'bottom') === (outwardSide === 1),
          wall.glow && run.map((i) => wall.glow!(stations[i]!.s, side === 'top' ? 9 : 0)),
        );
        writer.tint = [1, 1, 1];
      }
      run = [];
    };
    stations.forEach((station, index) => {
      const next = stations[index + 1];
      if (next && isOpen(neighbor, (station.s + next.s) / 2)) {
        if (run.length === 0) run.push(index);
        run.push(index + 1);
      } else flush();
    });
    flush();
  }
}

/** Columns stand closer where the line bends or opens, and farther apart on calm stretches. */
export function spaceColumns(lengthMeters: number, spacing: (s: number) => number): number[] {
  const columns: number[] = [];
  for (let s = 0; s < lengthMeters; s += spacing(s)) columns.push(s);
  return columns;
}

/** Writes all courses. `outwardSide` is 1 when the line runs to the right as seen from outside. */
export function writePrintedWall(writer: MeshWriter, wall: PrintedWall, outwardSide: 1 | -1): void {
  const courses = wall.levels.length - 1;
  for (let course = 0; course < courses; course += 1)
    for (const run of findRuns(wall, course)) writeCourse(writer, wall, course, run, outwardSide);
}

/** A point on the outer face, as deep in it as `inMeters`. */
export function facePoint(wall: PrintedWall, s: number, y: number, inMeters = 0): Point3 {
  const point = wall.line.at(s);
  const here = wall.place?.(s, y) ?? point;
  const out = wall.offset(s, y) + hood(wall, s, y) - inMeters;
  return [here.x + point.nx * out, liftedHeight(wall, s, y), here.z + point.nz * out];
}
