import { type BufferGeometry, Vector3 } from 'three';
import {
  angleOf,
  arcFrame,
  BATTER,
  crestHeight,
  degrees,
  FACE_RADIUS,
  flankFrame,
  LEFT_END,
  pointAt,
  RIGHT_END,
  wallPlacement,
} from './crescent';
import { box, buildGeometry, type PartBin, roundCorners, sweepBlock, turned } from './geometry';
import { plainSlope } from './mound';
import { clamp01, ease, wobble } from './noise';
import type { Palette } from './palette';

/** A hole sawn through the face, for one casting or for the door. */
export interface Opening {
  angle: number;
  widthMeters: number;
  /** How far back the sides of the hole are visible. */
  depthMeters: number;
  bottom: number;
  top: number;
}

/** One layer of the old dune, which hardened long before anyone cut into it. */
interface Bed {
  /** Height of its lower edge at the prow, in meters. */
  bottom: number;
  /** Index into the strata tones, dark to pale. */
  tone: number;
  /** How far wind and dust have eaten into the face, in meters. Soft beds lose more. */
  worn: number;
  /** How far the lower edge wanders up and down, in meters. */
  wander: number;
}

/** Bottom to top: a few deep calm beds, then a cluster of thin ones where the wind had turned. */
const BEDS: readonly Bed[] = (
  [
    [-0.5, 2, 0, 0],
    [0.28, 1, 0.008, 0.08],
    [0.6, 3, 0.002, 0.08],
    [0.72, 0, 0.03, 0.06],
    [0.79, 2, 0.002, 0.06],
    [1.3, 1, 0.012, 0.08],
    [1.42, 4, 0.004, 0.06],
    [1.56, 2, 0, 0.07],
    [2.02, 0, 0.032, 0.08],
    [2.1, 1, 0.01, 0.07],
    [2.28, 3, 0, 0.08],
    [2.95, 2, 0.006, 0.08],
    [3.3, 4, 0.006, 0.07],
    [3.42, 0, 0.034, 0.06],
    [3.5, 1, 0.01, 0.07],
    [3.72, 2, 0, 0.08],
    [4.2, 3, 0.004, 0.06],
    [4.36, 1, 0.022, 0.05],
    [4.44, 2, 0, 0.05],
  ] as const
).map(([bottom, tone, worn, wander]) => ({ bottom, tone, worn, wander }));
const FACE_TOP = 5.1;
const TRIM_BELOW_CREST = 0.12;
const THINNEST_BED = 0.012;
/** How strongly the beds follow the fall of the crest: 0 is level, 1 runs parallel to it. */
const FOLLOW_CREST = 0.72;

/** The beds fan out from the low horn, because the wind laid them down along the slope. */
function bedScale(along: number): number {
  const angle = along / FACE_RADIUS;
  if (angle < LEFT_END) return 1;
  return 1 - FOLLOW_CREST * (1 - crestHeight(angle) / crestHeight(LEFT_END));
}

function edgeHeight(index: number, along: number): number {
  const bed = BEDS[index];
  if (!bed) return FACE_TOP;
  const slow = wobble(along * 0.27 + index * 5.3, index * 2.9);
  const quick = wobble(along * 0.95 + index * 3.1, index * 1.3);
  const height = (bed.bottom + bed.wander * (0.8 * slow + 0.25 * quick)) * bedScale(along);
  // Where two edges meet, the bed between them pinches out to a seam but never turns over.
  return index === 0 ? height : Math.max(height, edgeHeight(index - 1, along) + THINNEST_BED);
}

/** Bulges that the saw and later the wind left in the face. */
function reliefAt(along: number, index: number): number {
  return (
    0.014 * wobble(along * 0.5 + 3, index * 0.31) + 0.006 * wobble(along * 1.9 + index * 3.7, index)
  );
}

/** A station along the face of the wall, seen from above. */
interface Station {
  position: Vector3;
  outward: Vector3;
  /** Where the face moves per meter of lean; at a corner, both faces lean at once. */
  lean: Vector3;
  /** Meters along the face, continuous around corners, so that the beds run through. */
  along: number;
  top: number;
  /** Set on the arc of a rounded corner: the way from the sharp corner to the arc's center. */
  round?: Vector3;
}

const SPACING = 0.3;
const CORNER_RADIUS = 0.05;
/** Near the prow both faces lean at once, so stations beside the corner lean both ways too. */
const PROW_REACH_METERS = 1.6;
const nearProw = (distance: number): number => ease(PROW_REACH_METERS, 0, distance);

const courtward = (angle: number): Vector3 => arcFrame(angle).x.negate();
const arcLean = (angle: number): Vector3 => {
  const { x, along } = arcFrame(angle);
  return x.addScaledVector(along, nearProw((angle - LEFT_END) * FACE_RADIUS));
};
const topAt = (angle: number): number => crestHeight(angle) - TRIM_BELOW_CREST;

function frontStation(angle: number): Station {
  return {
    position: pointAt(angle, 0, 0),
    outward: courtward(angle),
    lean: arcLean(angle),
    along: angle * FACE_RADIUS,
    top: topAt(angle),
  };
}

function cornerStations(angle: number, from: Vector3, to: Vector3): Station[] {
  return Array.from({ length: 5 }, (_, index) => {
    const turn = (index / 4) * (Math.PI / 2);
    return {
      ...frontStation(angle),
      outward: from.clone().multiplyScalar(Math.cos(turn)).addScaledVector(to, Math.sin(turn)),
      round: from.clone().add(to).negate(),
    };
  });
}

function revealStations(angle: number, side: Vector3, depths: readonly number[]): Station[] {
  const front = courtward(angle);
  return depths.map((depth) => ({
    ...frontStation(angle),
    position: pointAt(angle, 0, 0).addScaledVector(front, -depth),
    outward: side,
    along: angle * FACE_RADIUS,
  }));
}

function faceStations(start: number, end: number): Station[] {
  const count = Math.max(2, Math.round(((end - start) * FACE_RADIUS) / SPACING));
  return Array.from({ length: count + 1 }, (_, index) =>
    frontStation(start + ((end - start) * index) / count),
  );
}

const isOpenAt = (opening: Opening | undefined, height: number): opening is Opening =>
  opening !== undefined && height > opening.bottom && height < opening.top;

/**
 * The face between two openings at one height, with the sides of those openings, which show how
 * thick the wall is. Above and below an opening the face simply runs on.
 */
function pierStations(
  start: number,
  end: number,
  height: number,
  before: Opening | undefined,
  after: Opening | undefined,
): Station[] {
  const depthsOf = ({ depthMeters }: Opening): number[] => [
    CORNER_RADIUS,
    depthMeters / 2,
    depthMeters,
  ];
  const stations: Station[] = [];
  const startSide = arcFrame(start).along.negate();
  const face = faceStations(start, end);
  if (!before) {
    const { along: back } = flankFrame(0);
    const corner = pointAt(start, 0, 0);
    const front = courtward(start);
    for (let distance = FLANK_END; distance > CORNER_RADIUS * 1.5; distance -= SPACING) {
      stations.push({
        position: corner.clone().addScaledVector(back, distance),
        outward: startSide,
        lean: startSide.clone().negate().addScaledVector(front, -nearProw(distance)),
        along: start * FACE_RADIUS - distance,
        top: flankHeight(distance) - TRIM_BELOW_CREST,
      });
    }
  } else if (isOpenAt(before, height)) {
    stations.push(...revealStations(start, startSide, depthsOf(before).reverse()));
  }
  if (!before || isOpenAt(before, height)) {
    stations.push(...cornerStations(start, startSide, courtward(start)));
    face.shift();
  }
  if (!isOpenAt(after, height)) return [...stations, ...face];
  const endSide = arcFrame(end).along;
  stations.push(...face.slice(0, -1), ...cornerStations(end, courtward(end), endSide));
  stations.push(...revealStations(end, endSide, depthsOf(after)));
  return stations;
}

/** Depth of a face at an edge: halfway to its neighbor, so the wall stays one piece. */
const sharedWear = (index: number): number =>
  ((BEDS[index]?.worn ?? 0) + (BEDS[index - 1]?.worn ?? BEDS[index]?.worn ?? 0)) / 2;

function placeOnFace(station: Station, height: number, wear: number, index: number): Vector3 {
  const y = Math.min(height, station.top);
  const place = station.position
    .clone()
    .addScaledVector(station.lean, BATTER * Math.max(y, 0))
    .addScaledVector(station.outward, reliefAt(station.along, index) - wear)
    .setY(y);
  if (station.round) {
    place
      .addScaledVector(station.round, CORNER_RADIUS)
      .addScaledVector(station.outward, CORNER_RADIUS);
  }
  return place;
}

type Level = [height: number, wear: number, relief: number];

/** The section of a bed at a height between its levels, so that two cut sheets meet exactly. */
function levelAt(levels: readonly Level[], height: number): Level {
  for (let row = 1; row < levels.length; row += 1) {
    const below = levels[row - 1];
    const above = levels[row];
    if (!below || !above || height > above[0]) continue;
    const share = clamp01((height - below[0]) / (above[0] - below[0] || 1));
    return [
      height,
      below[1] + (above[1] - below[1]) * share,
      below[2] + (above[2] - below[2]) * share,
    ];
  }
  return [height, 0, 0];
}

/** One bed along a row of stations, between the heights `from` and `to`. */
function bedSheet(
  stations: readonly Station[],
  index: number,
  from: number,
  to: number,
): BufferGeometry | undefined {
  const { worn } = BEDS[index] ?? { worn: 0 };
  const positions: number[] = [];
  const indices: number[] = [];
  const rows = 4;
  const cut = (height: number) => Math.min(to, Math.max(from, height));
  let tallest = 0;
  for (const station of stations) {
    const bottom = edgeHeight(index, station.along);
    const top = edgeHeight(index + 1, station.along);
    const edge = Math.min(0.02, (top - bottom) * 0.25);
    const levels: Level[] = [
      [bottom, sharedWear(index), index - 0.5],
      [bottom + edge * 0.5, worn, index],
      // The upper edge of a bed is exposed, so it is rounder than the lower one.
      [top - edge, worn, index],
      [top, sharedWear(index + 1), index + 0.5],
    ];
    tallest = Math.max(tallest, Math.min(cut(top), station.top) - cut(bottom));
    for (const [level] of levels) {
      const [height, wear, relief] = levelAt(levels, cut(level));
      placeOnFace(station, height, wear, relief).toArray(positions, positions.length);
    }
  }
  if (tallest <= 0) return undefined;
  const isFlat = (a: number, b: number, c: number) =>
    positions[a * 3 + 1] === positions[b * 3 + 1] && positions[b * 3 + 1] === positions[c * 3 + 1];
  const push = (a: number, b: number, c: number) => {
    if (!isFlat(a, b, c)) indices.push(a, b, c);
  };
  for (let column = 0; column < stations.length - 1; column += 1) {
    for (let row = 0; row < rows - 1; row += 1) {
      const a = column * rows + row;
      const b = a + rows;
      push(a, b, a + 1);
      push(b, b + 1, a + 1);
    }
  }
  if (indices.length === 0) return undefined;
  const geometry = buildGeometry(positions, positions, indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** The straight cut follows the back of the dune down to the ground. */
export function flankHeight(distance: number): number {
  return plainSlope(LEFT_END, distance) + 0.12 * ease(1, 2.6, distance) - 0.06;
}

export const FLANK_END = 9.2;

/**
 * Long rods run back into the dune and hold the cut face, as they do in road cuttings. Only their
 * heads show: a cast pad that spreads the load, a plate, and a nut that is tightened every year.
 */
function addAnchors(bin: PartBin, palette: Palette, openings: readonly Opening[]): void {
  const spacing = angleOf(1.62);
  const isFree = (angle: number, height: number): boolean =>
    height < crestHeight(angle) - 0.5 &&
    !openings.some(
      (opening) =>
        Math.abs(angle - opening.angle) < angleOf(opening.widthMeters / 2 + 0.42) &&
        height > opening.bottom - 0.3 &&
        height < opening.top + 0.3,
    );
  [1.05, 3.42].forEach((height, row) => {
    for (let step = 0; step < 14; step += 1) {
      const angle = LEFT_END + angleOf(0.72) + (step + row * 0.5) * spacing;
      if (angle > RIGHT_END || !isFree(angle, height)) continue;
      const position = placeOnFace(frontStation(angle), height, 0, 0);
      const place = wallPlacement(angle).setPosition(position);
      const pad = turned(
        [
          [0.125, -0.06],
          [0.12, 0.03, 0.012],
          [0.06, 0.045, 0.02],
          [0, 0.045],
        ],
        18,
      ).rotateX(Math.PI / 2);
      bin.add('stone', pad, palette.stoneDark, { place });
      // The square plate stands on its corner, so that dust slides off it.
      const plate = box(0.1, 0.1, 0.016, 0.004, 1)
        .rotateZ(Math.PI / 4)
        .translate(0, 0, 0.052);
      bin.add('dark', plate, palette.dark.clone().multiplyScalar(2), { place });
      const nut = turned(
        [
          [0.028, 0],
          [0.028, 0.026, 0.004],
          [0.013, 0.028],
          [0.012, 0.05, 0.004],
          [0, 0.05],
        ],
        6,
        1,
      ).rotateX(Math.PI / 2);
      bin.add('dark', nut.translate(0, 0, 0.058), palette.enamelShade, { place });
    }
  });
}

/**
 * The body of the wall behind its face. Nobody sees it, but without it the lamps in the rooms draw
 * bright lines wherever something leans against the wall outside.
 */
function addCore(bin: PartBin, palette: Palette): void {
  const blocks = [
    { from: -26, to: 20, bottom: -0.1, top: 0.78 },
    { from: 1, to: 20, bottom: 2.08, top: 2.5 },
    { from: 17.5, to: 46, bottom: -0.1, top: 1.5 },
    { from: 17.5, to: 30, bottom: 1.45, top: 2.4 },
  ];
  for (const { from, to, bottom, top } of blocks) {
    const section = roundCorners([
      [0.3, bottom],
      [0.55, bottom],
      [0.55, top],
      [0.3, top],
    ]);
    const start = degrees(from) * FACE_RADIUS;
    const end = degrees(to) * FACE_RADIUS;
    const core = sweepBlock(section, (along) => arcFrame(angleOf(along)), start, end, 0.01, 0.8);
    bin.add('earth', core, palette.stoneDark);
  }
}

export function addStrataWall(bin: PartBin, palette: Palette, openings: readonly Opening[]): void {
  const ordered = [...openings].sort((a, b) => a.angle - b.angle);
  const edges = (opening: Opening): [number, number] => [
    opening.angle - angleOf(opening.widthMeters / 2),
    opening.angle + angleOf(opening.widthMeters / 2),
  ];
  // The wall is built in tiers between the sills and heads of all openings: within one tier, an
  // opening is either there or not, and no sheet has to end halfway up a corner.
  const levels = [...new Set(ordered.flatMap(({ bottom, top }) => [bottom, top]))].sort(
    (a, b) => a - b,
  );
  const tiers = [-1, ...levels.filter((level) => level > 0), FACE_TOP];
  const runs: { stations: Station[]; from: number; to: number }[] = [];
  tiers.slice(0, -1).forEach((from, tier) => {
    const to = tiers[tier + 1] ?? from;
    const middle = (from + to) / 2;
    let start = LEFT_END;
    let before: Opening | undefined;
    for (const opening of ordered) {
      const [left, right] = edges(opening);
      runs.push({ stations: pierStations(start, left, middle, before, opening), from, to });
      if (!isOpenAt(opening, middle)) runs.push({ stations: faceStations(left, right), from, to });
      start = right;
      before = opening;
    }
    runs.push({ stations: pierStations(start, RIGHT_END, middle, before, undefined), from, to });
  });

  BEDS.forEach(({ tone }, index) => {
    const color = palette.strata[tone] ?? palette.stone;
    // Tone drifts within a bed, slowly, along the wind that laid it down.
    const shade = (point: Vector3) => 1 + 0.1 * wobble(point.x * 0.5 + index * 3, point.z * 0.5);
    for (const { stations, from, to } of runs) {
      const sheet = bedSheet(stations, index, from, to);
      if (sheet) bin.add('earth', sheet, color, { shade });
    }
  });
  addAnchors(bin, palette, openings);
  addCore(bin, palette);
}
