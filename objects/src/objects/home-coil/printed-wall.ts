import type { MeshWriter, Point3 } from './mesh-writer';
import { clamp01, mix, type PlanCurve, type PlanPoint, smooth } from './plan-curve';

/**
 * What the coils close on: a frame that stands in the wall. Its own space has x to the right as seen
 * from outside and z out of the wall.
 */
export interface Frame {
  place: (x: number, z: number) => PlanPlace;
  /** Height of its middle. */
  y: number;
  halfWidth: number;
  halfHeight: number;
  radius: number;
  /** Where the coils end behind the face of the frame. */
  deep: number;
  /** How much wider the opening is at the face of the wall. */
  splay: number;
  /** Radius of the turn from the face of the wall into the opening. */
  turn: number;
  /** A door stands on the ground, so it has no round corners below. */
  isDoor?: boolean;
}

/**
 * The printed wall. One nozzle lays one bead after another; every course is modeled as its own
 * rounded bead with real thickness. Where a window or door is left open, the nozzle turns inward and
 * lays the bead against the frame, and the courses above part upward to carry the load around the hole.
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
  /** How much narrower an arch without a frame is on the ground: its feet flare. */
  flare?: number;
  /** With a frame, the coils turn into the opening and run back to it. Without one, they end round. */
  frame?: Frame;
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
  /** Height at which the wall begins, for what stands on a roof. */
  from?: number;
  /** True inside another wall. There the nozzle stops, and the two grow together. */
  buried?: (s: number, y: number) => boolean;
  /** Width of the ring at a height. Near the middle of a roof, fewer columns draw it as round. */
  share?: (y: number) => number;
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
  /** True on the way from the face of the wall back to a frame. */
  isReturn?: boolean;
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

export interface PlanPlace {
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
/** Slush sags before it freezes: its belly hangs low, and the joint above it is wide. */
const SLUSH_PROFILE = [
  { rise: 0, inset: 1 },
  { rise: 0.07, inset: 0.42 },
  { rise: 0.22, inset: 0.05 },
  { rise: 0.42, inset: 0 },
  { rise: 0.68, inset: 0.16 },
  { rise: 0.88, inset: 0.52 },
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

/** Half of a frame's width at a height. */
export function frameHalfWidth(frame: Frame, y: number): number {
  const { halfWidth, halfHeight, radius, isDoor } = frame;
  if (isDoor && y < frame.y) return halfWidth;
  const over = Math.abs(y - frame.y) - (halfHeight - radius);
  if (over <= 0) return halfWidth;
  return halfWidth - radius + Math.sqrt(Math.max(0, radius ** 2 - over ** 2));
}

/** Top of a frame at a distance from its middle. */
export function frameTop({ y, halfWidth, halfHeight, radius }: Frame, x: number): number {
  const over = Math.min(radius, Math.max(0, Math.abs(x) - halfWidth + radius));
  return y + halfHeight - radius + Math.sqrt(radius ** 2 - over ** 2);
}

/** The least lift that carries the first arching course clear over the frame below it. */
export function leastRise(
  opening: Opening,
  frame: Frame,
  spring: number,
  clearMeters: number,
): number {
  let rise = 0.1;
  for (let i = 0; i <= 40; i += 1) {
    const x = (i / 40) * frame.halfWidth * 0.97;
    const missing = frameTop(frame, x) + clearMeters - spring;
    rise = Math.max(rise, missing / bend(opening, opening.center + x));
  }
  return rise;
}

/** Two neighboring courses never end farther apart than this, or their ends would be flat tongues. */
const MOST_STEP_METERS = 0.15;
const edges = new WeakMap<Opening, Map<string, number>>();

/** Distance from the middle of a framed opening to where a course boundary meets the frame. */
export function edgeAt(wall: PrintedWall, opening: Opening, index: number, side: 1 | -1): number {
  const known = edges.get(opening) ?? new Map<string, number>();
  edges.set(opening, known);
  const key = `${index}/${side}`;
  const before = known.get(key);
  if (before !== undefined) return before;
  const frame = opening.frame!;
  const heightAt = (d: number): number => {
    const s = opening.center + side * d;
    return liftedHeight(wall, s, boundaryAt(wall, index, s));
  };
  // Outside in: the first place where the frame is no longer in the way.
  let edge = frame.halfWidth;
  while (edge > 0 && frameHalfWidth(frame, heightAt(edge)) < edge) edge -= 0.01;
  const levelOfMiddle = wall.levels.findIndex((level) => level > frame.y - 0.4);
  if (index !== levelOfMiddle && Math.abs(index - levelOfMiddle) < 40) {
    const inner = edgeAt(wall, opening, index + Math.sign(levelOfMiddle - index), side);
    edge = Math.max(edge, inner - MOST_STEP_METERS);
  }
  known.set(key, edge);
  return edge;
}

/** How thick the wall is. Around a frame it reaches at least as far in as the frame stands. */
function depthAt(wall: PrintedWall, s: number, y: number, outer: PlanPlace): number {
  const plain = wall.thickness(s, y);
  const { nx, nz } = wall.line.at(s);
  return wall.openings.reduce((most, { center, frame, halfWidth, spring, sill }) => {
    const near = 1 - smooth(halfWidth, halfWidth + 0.4, Math.abs(s - center));
    const level = smooth(sill - 0.5, sill - 0.3, y) * (1 - smooth(spring + 0.3, spring + 1.1, y));
    if (!frame || near * level === 0) return most;
    const [at, front] = [frame.place(0, frame.deep), frame.place(0, frame.deep + 1)];
    const [ox, oz] = [front.x - at.x, front.z - at.z];
    const reach =
      ((outer.x - at.x) * ox + (outer.z - at.z) * oz) / Math.max(0.4, nx * ox + nz * oz);
    return Math.max(most, mix(plain, Math.min(1.7, reach + 0.05), near * level));
  }, plain);
}

const levelOf = (wall: PrintedWall, index: number): number => wall.levels[index] ?? 0;

export function isPresent(wall: PrintedWall, course: number, s: number): boolean {
  if (course < 0 || course + 1 >= wall.levels.length) return false;
  const middle = (levelOf(wall, course) + levelOf(wall, course + 1)) / 2;
  if (middle > wall.crest(s) || middle < (wall.from ?? -Infinity)) return false;
  if (wall.buried?.(s, middle)) return false;
  return !wall.openings.some(
    (opening) =>
      middle > opening.sill &&
      middle < opening.spring &&
      Math.abs(s - opening.center) < halfOpenAt(wall, opening, course, s < opening.center ? -1 : 1),
  );
}

/** Half of an opening at the face of the wall, for one course. */
export function halfOpenAt(
  wall: PrintedWall,
  opening: Opening,
  course: number,
  side: 1 | -1,
): number {
  const { frame } = opening;
  if (!frame) {
    const level = (levelOf(wall, course) + levelOf(wall, course + 1)) / 2;
    return opening.halfWidth - (opening.flare ?? 0) * clamp01(1 - level / opening.spring) ** 1.6;
  }
  const edge = Math.max(
    edgeAt(wall, opening, course, side),
    edgeAt(wall, opening, course + 1, side),
  );
  return edge + frame.splay;
}

const TURN_STEPS = 6;
const RETURN_STEPS = 3;

/**
 * The way of one course boundary from the face of the wall around the corner and back to the frame.
 * The first point still lies on the face.
 */
export function returnPath(
  wall: PrintedWall,
  opening: Opening,
  index: number,
  side: 1 | -1,
): { s: number; y: number; at: PlanPlace }[] {
  const frame = opening.frame!;
  const edge = edgeAt(wall, opening, index, side);
  const corner = opening.center + side * (edge + frame.splay);
  const yAt = (s: number): number => boundaryAt(wall, index, s);
  // The lowest coil is pressed into the sill and the highest into the arch, so no slit shows.
  const level = levelOf(wall, index);
  const press = level === opening.sill ? -0.035 : level === opening.spring ? 0.03 : 0;
  const heightAt = (s: number, share: number): number =>
    liftedHeight(wall, s, yAt(s)) + press * Math.min(1, share * 3);
  const face = (s: number): PlanPlace => outerFace(wall, s, yAt(s));
  const tip = frame.place(side * edge, frame.deep);
  const [from, bent] = [face(corner + side * frame.turn), face(corner)];
  const length = Math.hypot(tip.x - bent.x, tip.z - bent.z) || 1;
  const share = Math.min(0.8, frame.turn / length);
  const after = { x: mix(bent.x, tip.x, share), z: mix(bent.z, tip.z, share) };
  const way: { s: number; y: number; at: PlanPlace }[] = [];
  for (let i = 0; i <= TURN_STEPS; i += 1) {
    const t = i / TURN_STEPS;
    const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
    const s = corner + side * frame.turn * (1 - t) ** 2 - side * frame.splay * share * t;
    way.push({
      s,
      y: heightAt(s, t),
      at: {
        x: from.x * a + bent.x * b + after.x * c,
        z: from.z * a + bent.z * b + after.z * c,
      },
    });
  }
  for (let i = 1; i <= RETURN_STEPS; i += 1) {
    const t = i / RETURN_STEPS;
    const s = corner - side * frame.splay * mix(share, 1, t);
    way.push({
      s,
      y: heightAt(s, 1),
      at: { x: mix(after.x, tip.x, t), z: mix(after.z, tip.z, t) },
    });
  }
  return way;
}

/** The outer face at a height before it is parted. */
function outerFace(wall: PrintedWall, s: number, y: number): PlanPlace {
  const point = wall.line.at(s);
  const here = wall.place?.(s, y) ?? point;
  const out = wall.offset(s, y) + hood(wall, s, y);
  return { x: here.x + point.nx * out, z: here.z + point.nz * out };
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
    } else if ((index === 0 || index === path.length - 1) && !station.isReturn) {
      // Where the ring closes on itself, both ends must agree exactly.
      const facing = face === 'outer' ? 1 : -1;
      nx = station.outwardX * facing;
      nz = station.outwardZ * facing;
    }
    const depth = inset * (rise < 0.5 ? grooves[0] : grooves[1]);
    const press = rise === 0 ? -PRESS_METERS : rise === 1 ? PRESS_METERS : 0;
    const y = station.bottom + (station.top - station.bottom) * rise + press;
    // On a roof the coils lie more than they stand, and their grooves look up.
    const [low, high] = station[face];
    const inward = (low.x - high.x) * nx + (low.z - high.z) * nz;
    const slope = Math.hypot(inward, station.top - station.bottom) || 1;
    const [out, up] = [(station.top - station.bottom) / slope, inward / slope];
    return [point.x - nx * depth * out, y - depth * up, point.z - nz * depth * out];
  });
}

function writeCourse(
  writer: MeshWriter,
  wall: PrintedWall,
  course: number,
  [from, to]: [number, number],
  outwardSide: 1 | -1,
  name: string,
): void {
  const { line } = wall;
  const baseBottom = levelOf(wall, course);
  const baseTop = levelOf(wall, course + 1);
  const middle = (baseBottom + baseTop) / 2;
  /** The framed opening that this end of the course turns into. */
  const frameAt = (s: number, side: 1 | -1): Opening | undefined =>
    wall.openings.find(
      (opening) =>
        opening.frame &&
        middle > opening.sill &&
        middle < opening.spring &&
        Math.abs(s - opening.center - side * halfOpenAt(wall, opening, course, side)) < 0.08,
    );
  const [startFrame, endFrame] = [frameAt(from, 1), frameAt(to, -1)];
  const roundStart =
    !startFrame && !(line.closed && from <= 0.001) && !(wall.buriedStart && from <= 0.001);
  const roundEnd = !endFrame && !(line.closed && to >= line.lengthMeters - 0.001);
  const noseLength = (s: number): number => wall.thickness(s, middle) * 0.42;
  const startNose = roundStart ? noseLength(from) : 0;
  const endNose = roundEnd ? noseLength(to) : 0;

  const stops: number[] = [];
  const noseSteps = 5;
  for (let i = 0; i < noseSteps && startNose > 0; i += 1)
    stops.push(from + startNose * (i / noseSteps) ** 2);
  const innerFrom = from + startNose + (startFrame ? startFrame.frame!.turn + 0.03 : 0);
  const innerTo = to - endNose - (endFrame ? endFrame.frame!.turn + 0.03 : 0);
  if (!startFrame) stops.push(innerFrom);
  const share = wall.share?.(middle) ?? 1;
  const every = share < 0.42 ? 2 : 1;
  wall.columns.forEach((s, i) => {
    if (i % every === 0 && s > innerFrom + 0.05 && s < innerTo - 0.05) stops.push(s);
  });
  if (!endFrame) stops.push(innerTo);
  for (let i = noseSteps - 1; i >= 0 && endNose > 0; i -= 1)
    stops.push(to - endNose * (i / noseSteps) ** 2);

  const onWall = (s: number): Station => {
    const point = line.at(s);
    const fromStart = startNose > 0 ? clamp01((s - from) / startNose) : 1;
    const fromEnd = endNose > 0 ? clamp01((to - s) / endNose) : 1;
    // A squarish half circle: the nozzle turns around with a tight radius.
    let share = 1;
    for (const along of [fromStart, fromEnd]) share *= (1 - (1 - along) ** 2.4) ** (1 / 2.4);
    const [low0, high0] = [boundaryAt(wall, course, s), boundaryAt(wall, course + 1, s)];
    const faces = [low0 + 0.0005, high0 - 0.0005].map((y) => {
      const front = outerFace(wall, s, y);
      const half = depthAt(wall, s, y, front) / 2;
      const place = (distance: number): PlanPlace => ({
        x: front.x + point.nx * (distance - half),
        z: front.z + point.nz * (distance - half),
      });
      return { outer: place(half * share), inner: place(-half * share) };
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
  };
  /** From the face of the wall back to the frame. */
  const intoOpening = (opening: Opening, side: 1 | -1): Station[] => {
    const low = returnPath(wall, opening, course, side);
    const high = returnPath(wall, opening, course + 1, side);
    const root = onWall(low[0]!.s);
    return low.map((under, i): Station => {
      const over = high[i]!;
      return {
        ...root,
        s: under.s,
        isReturn: true,
        outer: [under.at, over.at],
        bottom: under.y,
        top: over.y,
      };
    });
  };
  const stations: Station[] = [
    ...(startFrame ? intoOpening(startFrame, 1).reverse() : []),
    ...stops.map(onWall),
    ...(endFrame ? intoOpening(endFrame, -1) : []),
  ];

  const tone = wall.tone(course);
  const round = { start: roundStart, end: roundEnd };
  const grooves = [wall.grooves[course] ?? 0, wall.grooves[course + 1] ?? 0] as const;
  const [lower, upper] = grooves.map((depth) => 1 - Math.min(depth * 5.5, 0.36));
  const profile = wall.glow
    ? SLUSH_PROFILE
    : middle > HIGH_COURSE_METERS
      ? HIGH_BEAD_PROFILE
      : BEAD_PROFILE;
  const shades = profile.map(({ rise }) => {
    if (rise === 0) return tone * (lower ?? 1);
    return rise === 1 ? tone * (upper ?? 1) : tone * 0.99;
  });
  const outerRows = profile.map((step) =>
    profileRow(stations, 'outer', step, outwardSide, round, grooves),
  );
  const glows = wall.glow && stations.map(({ s }) => wall.glow!(s, middle));
  // Toward its rim a coil is thin and clear, and most light comes through there.
  const clear = wall.glow && profile.map(({ inset }) => inset ** 0.8);
  const jointsOf = (face: string): [string, string] => [
    `${name} ${face} ${course}`,
    `${name} ${face} ${course + 1}`,
  ];
  /** Tells the writer which columns follow, for whoever winds the wall once more. */
  const laying = (columns: readonly Station[]): void =>
    void (writer.laying = { wall: name, course, along: columns.map(({ s }) => s) });
  laying(stations);
  writer.strip(outerRows, shades, outwardSide === -1, glows, clear, jointsOf('outer'));
  const innerSide = -outwardSide as 1 | -1;
  const innerRows = profile.map((step) =>
    profileRow(stations, 'inner', step, innerSide, round, grooves),
  );
  // The inner face only exists where it can be seen: beside openings, on the arm, at the rim.
  let run: number[] = [];
  const flush = (): void => {
    if (run.length > 1) {
      laying(run.map((i) => stations[i]!));
      writer.strip(
        innerRows.map((row) => run.map((i) => row[i] as Point3)),
        shades,
        innerSide === -1,
        glows && run.map((i) => glows[i]!),
        clear,
        jointsOf('inner'),
      );
    }
    run = [];
  };
  stations.forEach((station, index) => {
    const next = stations[index + 1];
    if (
      next &&
      !next.isReturn &&
      !station.isReturn &&
      wall.innerVisible((station.s + next.s) / 2, middle)
    ) {
      if (run.length === 0) run.push(index);
      run.push(index + 1);
    } else flush();
  });
  flush();

  writeCaps(writer, wall, course, stations, outerRows, innerRows, tone, outwardSide, laying);
  writer.laying = undefined;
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
  laying: (columns: readonly Station[]) => void,
): void {
  const isOpen = (neighbor: number, s: number): boolean =>
    [-0.36, -0.18, 0, 0.18, 0.36].some((shift) => {
      const probe = Math.min(Math.max(s + shift, 0.001), wall.line.lengthMeters - 0.001);
      return isPresent(wall, course, probe) && !isPresent(wall, neighbor, probe);
    });
  for (const side of ['top', 'bottom'] as const) {
    // Nobody sees what a roof carries from below.
    if (side === 'bottom' && (course === 0 || wall.from !== undefined)) continue;
    const neighbor = side === 'top' ? course + 1 : course - 1;
    const outer = outerRows[side === 'top' ? outerRows.length - 1 : 0];
    const inner = innerRows[side === 'top' ? innerRows.length - 1 : 0];
    if (!outer || !inner) continue;
    let run: number[] = [];
    const flush = (): void => {
      if (run.length > 1) {
        // Inside the wall lie parallel beads; they show on sills, soffits, and along the crest.
        // Around a frame they were wiped flat, so that the coils beside it close on them.
        const { s: here } = stations[run[0]!]!;
        const isSill = wall.openings.some(
          ({ frame, center }) => frame && Math.abs(center - here) < frame.halfWidth + 0.6,
        );
        const crown = isSill ? 0 : side === 'top' ? 0.016 : -0.02;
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
        laying(run.map((i) => stations[i]!));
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

/** Courses whose rims are closer than this belong together. */
const JOINT_METERS = 0.035;

/**
 * Writes all courses. `outwardSide` is 1 when the line runs to the right as seen from outside. Each
 * wall of a mesh has its own `name`.
 */
export function writePrintedWall(
  writer: MeshWriter,
  wall: PrintedWall,
  outwardSide: 1 | -1,
  name: string,
): void {
  const courses = wall.levels.length - 1;
  for (let course = 0; course < courses; course += 1)
    for (const run of findRuns(wall, course))
      writeCourse(writer, wall, course, run, outwardSide, name);
  writer.closeJoints(JOINT_METERS);
}

/** A point on the outer face, as deep in it as `inMeters`. */
export function facePoint(wall: PrintedWall, s: number, y: number, inMeters = 0): Point3 {
  const point = wall.line.at(s);
  const here = wall.place?.(s, y) ?? point;
  const out = wall.offset(s, y) + hood(wall, s, y) - inMeters;
  return [here.x + point.nx * out, liftedHeight(wall, s, y), here.z + point.nz * out];
}
