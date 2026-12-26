import { type BufferGeometry, Vector3 } from 'three';
import { type Space, toSpace } from '../../kit/hard-space';
import { type Body, type Form, halvesAt, insideRing, middleAt, shareAt } from './form';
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
  boundaryAt,
  facePoint,
  type Frame,
  halfOpenAt,
  isPresent,
  leastRise,
  type Opening,
  type PrintedWall,
  returnPath,
  spaceColumns,
  writePrintedWall,
} from './printed-wall';

/** Half of a crate in the back wall of the landed, where bottles are changed from outside. */
export const BOTTLE_BAY = { width: 1.9, height: 1.36, radius: 0.3 } as const;

/** The low door that the neighbors use. */
export const SIDE_DOOR = { width: 0.82, height: 1.36, radius: 0.4, floor: 0.14 } as const;

/** Everything goes this far down, because no ground is level and none of it may show a gap. */
export const DEEP_METERS = 0.95;

const by3 = (weight: 0 | 1 | 2, light: number, usual: number, heavy: number): number =>
  [light, usual, heavy][weight]!;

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
  { courses: 60, courseMeters: 0.1, tone: 1.02 },
] as const;

interface PrintRecord {
  levels: number[];
  grooves: number[];
  tones: number[];
}

function readSessions(form: Form, body: Body): PrintRecord {
  const { isBorn, isIce, course: scale, lift } = form;
  const start = body.from ?? -DEEP_METERS;
  const record: PrintRecord = { levels: [start], grooves: [0.02], tones: [] };
  let height = start;
  const lay = (meters: number, tone: number): void => {
    height += meters;
    record.levels.push(height);
    record.grooves.push(GROOVE_IN_SESSION_METERS * (isIce ? 1.3 : 1));
    record.tones.push(tone * (1 + 0.02 * Math.sin(record.tones.length * 12.9)));
  };
  if (body.from === undefined) {
    // Down to where no slope uncovers it. The last of these courses ends at the ground.
    for (let i = 0; i < 5; i += 1) lay(DEEP_METERS / 5, 0.78);
    record.levels[record.levels.length - 1] = height = 0;
    for (let i = 0; lift > 0 && i < 4; i += 1) lay(lift / 4, 0.8);
  }
  for (const { courses, courseMeters, tone } of SESSIONS) {
    record.grooves[record.grooves.length - 1] = GROOVE_BETWEEN_SESSIONS_METERS;
    for (let course = 0; course < courses; course += 1) {
      if (height > body.top + 0.15) return record;
      // A coil keeps its width. Where the wall leans over, the next one lies beside it more than on it.
      const step = 0.04;
      const run = ((shareAt(body, height) - shareAt(body, height + step)) / step) * body.halfDepth;
      const upright = Math.max(0.16, 1 / Math.hypot(1, Math.max(0, run)));
      // Whoever was born here mixes calmer batches: the tone changes, but less.
      lay(courseMeters * scale * upright, isBorn ? mix(1, tone, 0.62) : tone);
    }
  }
  return record;
}

/** A body with the line that winds around it. */
export interface Volume {
  body: Body;
  ring: PlanCurve;
  wall: PrintedWall;
  /** Windows and doors, without the arches of the feet. */
  large: Opening[];
}

/** The steps at the end of a wall that is not finished. */
export const UNFINISHED_METERS = 1.6;

export interface ShellPlan {
  form: Form;
  volumes: readonly Volume[];
  /** The one with the living room, and the one with the door. */
  main: Volume;
  entry: Volume;
  annex?: Volume;
  volumeOf: (opening: Opening) => Volume;
  /** What the line does outside the walls, if it does anything. */
  arm?: { line: PlanCurve; wall: PrintedWall; leaves: number };
  bench?: PrintedWall;
  windowOpening: Opening;
  doorOpening: Opening;
  /** Space of the door: the middle of its leaf, x to the right, z out of the wall. */
  doorSpace: Space;
  backSpace: Space;
  /** Small windows with their middle on the face of their frame. */
  ports: Port[];
  /** The second window of a long house. */
  second?: Port;
  /** Second way in, at the back or at the end that the neighbors come to. */
  backOpening: Opening;
  /** How far the line has climbed within its course when it comes to an opening. */
  climbedAt: (opening: Opening) => number;
  /** Depth at which the glass of the large window stands. */
  glassZ: number;
}

export interface Port {
  opening: Opening;
  width: number;
  height: number;
  radius: number;
  space: Space;
}

/** How far each frame reaches beyond its opening. */
export const REACH = {
  born: { window: 0.17, door: 0.15, back: 0.12, port: 0.1 },
  landed: { window: 0.155, door: 0, back: 0, port: 0.122 },
} as const;
/** Slush freezes at a hand's distance from the lining. Air moves in the gap, or the wall melts. */
const GAP_METERS = 0.1;

const ringOf = (body: Body, taper: number): PlanCurve => {
  const power = 2 / body.squareness;
  const bent = (value: number): number => Math.sign(value) * Math.abs(value) ** power;
  return createPlanCurve(
    (t) => {
      const angle = (body.start / 180) * Math.PI + t * Math.PI * 2;
      const x = bent(Math.sin(angle)) * body.halfLength;
      // The left end is narrower than the right, so the ring reads as wound, not as cast.
      const z = bent(Math.cos(angle)) * body.halfDepth * (1 + x * taper);
      return { x: body.x + x, z: body.z + z };
    },
    { closed: true, outwardSign: 1 },
  );
};

/** Draws a point of the ring in to the width that the body has at a height. */
function drawnIn(body: Body, point: PlanPoint, y: number, much = 1): PlanPoint {
  const share = shareAt(body, y);
  const [cx, cz] = middleAt(body, y);
  const [dx, dz] = [point.x - body.x, point.z - body.z];
  const kept = body.ridge / body.halfLength;
  const x = cx + dx * mix(share, 1, kept);
  const z = cz + dz * share;
  return { ...point, x: mix(point.x, x, much), z: mix(point.z, z, much) };
}

type Levels = PrintRecord & { near: (y: number) => number; climbed: number };

function levelsOf(form: Form, body: Body): Levels {
  const record = readSessions(form, body);
  /** The line climbs by one course on its way around, and most of that before it reaches the front. */
  const climbed = body.rim ? 0 : 0.09;
  const near = (y: number): number =>
    record.levels.reduce(
      (best, level) =>
        Math.abs(level - y + climbed) < Math.abs(best - y + climbed) ? level : best,
      0,
    );
  return { ...record, near, climbed };
}

/**
 * Few thick feet. Their coils come down out of the wall and flare into the ground, and between them
 * cold air runs through under the floor.
 */
function archesOf(
  form: Form,
  ring: PlanCurve,
  large: readonly Opening[],
  doors: readonly Opening[],
) {
  if (form.lift === 0) return [];
  const total = ring.lengthMeters;
  const count = Math.max(3, Math.round(total / by3(form.weight, 4.6, 4.3, 3.7)));
  const pitch = total / count;
  const half = pitch / 2 - by3(form.weight, 0.55, 0.7, 0.8);
  void large;
  return Array.from({ length: count }, (_, i) => (i + 0.5) * pitch)
    .filter((s) =>
      doors.every(({ center, halfWidth }) => Math.abs(s - center) > halfWidth + half + 0.25),
    )
    .map((center): Opening => ({
      center,
      halfWidth: half,
      sill: -2,
      spring: form.lift * 0.3,
      rise: form.lift * 0.68,
      bendHalfWidth: pitch / 2 - 0.02,
      fadeMeters: 1.15,
      hoodMeters: 0.03,
      flare: 0.26,
    }));
}

/** 0 at an opening, 1 where the wall may fold freely. */
const calmAt = (large: readonly Opening[], s: number, reach: number): number =>
  large.reduce(
    (least, { center, halfWidth }) =>
      Math.min(least, smooth(halfWidth + 0.1, halfWidth + reach, Math.abs(s - center))),
    1,
  );

/** Everything about one wall that does not depend on what else stands there. */
function wallOf(
  form: Form,
  body: Body,
  ring: PlanCurve,
  { levels, grooves, tones }: PrintRecord,
  large: Opening[],
  doors: readonly Opening[],
  buttresses: readonly number[],
): PrintedWall {
  const { isBorn, weight, lift, floor } = form;
  const total = ring.lengthMeters;
  const openings = [...large, ...archesOf(form, ring, large, doors)];
  const flutes = Math.max(5, Math.round(total / by3(weight, 1.75, 2.15, 2)));
  const base = body.from ?? lift;
  const fold = (s: number, y: number): number => {
    if (!isBorn) return 0;
    if (weight === 2) {
      // Real buttresses: wide on the ground, leaning into the wall below the roof.
      const high = Math.min(2.15, body.top - lift - 0.75);
      const up = clamp01((y - lift) / high);
      return buttresses.reduce((out, at) => {
        const away = (s - at) / mix(0.52, 0.3, up);
        return Math.max(out, Math.exp(-(away ** 4)) * 1.12 * (1 - up) ** 0.75);
      }, 0);
    }
    // Folds stiffen a thin wall, as in a fan or a shell. They turn with the line as it climbs.
    const turn = (s / total) * flutes * Math.PI * 2 + (y - lift) * (weight === 0 ? 0.62 : 0.5);
    const high =
      body.from !== undefined
        ? 0.05
        : weight === 0
          ? 0.055 + 0.05 * smooth(1, 3.4, y)
          : 0.03 + 0.045 * smooth(1, 2.6, y);
    const free = mix(calmAt(large, s, 1.3), 1, smooth(2.6, 4.2, y));
    const gone = 1 - 0.55 * smooth(body.top - 1.6, body.top - 0.3, y);
    const ridge = body.ridge > 0 ? 1 - smooth(body.top - 0.9, body.top - 0.1, y) : 1;
    // The folds close with the ring, or they would show as corners on a narrow neck.
    const wide = Math.min(1, shareAt(body, y) * 1.1) ** (body.from === undefined ? 1 : 2);
    return high * wide * free * gone * ridge * (Math.cos(turn) + 0.18 * Math.cos(turn * 2));
  };
  const crestAt = (s: number): number => {
    if (!body.rim) return body.top;
    // The machine stopped where it stood, with one bead half laid.
    // Behind it the coils step down, because each day ends a little before the last.
    const high = mix(body.rim[0], body.rim[1], clamp01(s / total) ** 0.85);
    return mix(high, body.rim[0], clamp01((s - total + UNFINISHED_METERS) / UNFINISHED_METERS));
  };
  const isOnFeet = lift > 0 && body.from === undefined;
  const footWidth = isBorn ? by3(weight, 0.1, 0.14, 0.16) : by3(weight, 0.2, 0.2, 0.34);
  // Thick feet flare farther than a wall that stands on the ground with its whole length.
  const foot = (y: number): number =>
    body.from !== undefined
      ? 0
      : (footWidth + (isOnFeet ? 0.16 : 0)) * Math.exp(-Math.max(y, 0) / (isOnFeet ? 0.34 : 0.24));
  const drift = (s: number, y: number): number =>
    isBorn || body.rim
      ? 0
      : (0.045 * Math.sin((s / total) * Math.PI * 6 + y * 0.9) +
          0.03 * Math.sin(y * 2.1 + (s / total) * Math.PI * 2)) *
        (1 - smooth(body.top - 1, body.top - 0.2, y));
  const [thin, thick] = body.thickness;
  const isBent = (s: number, opening: Opening): boolean =>
    Math.abs(s - opening.center) < opening.bendHalfWidth * 1.05;
  const doorsAndWindow = large.filter(({ frame }) => frame && frame.halfWidth > 0.5);
  return {
    line: ring,
    place: (s, y) => drawnIn(body, ring.at(s), y),
    climbs: !body.rim,
    shortestMeters: 0.3,
    levels,
    grooves,
    from: body.from,
    share: (y) => (body.from === undefined ? halvesAt(body, y)[0] / body.halfLength : 1),
    crest: crestAt,
    offset: (s, y) => foot(y) + drift(s, y) + fold(s, y),
    thickness: (s, y) =>
      // Where the ring closes to a neck, the wall may not fill it.
      Math.min(
        mix(thin, thick, clamp01((crestAt(s) - y) / 1.4)),
        Math.max(0.12, halvesAt(body, y)[1] * 0.42),
      ) +
      foot(y) * (isOnFeet ? 1.7 : 0.6) +
      fold(s, y) * 0.8,
    openings,
    innerVisible: (s, y) =>
      Boolean(body.rim) || y > crestAt(s) - (isBorn ? 0.68 : 0.3) || (isOnFeet && y < lift + 0.2),
    tone: (course) => tones[course] ?? 1,
    glow: form.isIce
      ? (s, y) => {
          if (body.rim) return 0.02;
          // Lamps stand low in the room, so the ice shines around the windows and dims with height.
          const near = large.reduce(
            (sum, { center, frame }) =>
              sum +
              Math.min(0.75, frame!.halfWidth * 0.62) *
                Math.exp(-(((s - center) / (0.7 + frame!.halfWidth * 1.5)) ** 2)),
            0,
          );
          const height = Math.exp(-(((y - floor - 1.5) / (isBorn ? 1.5 : 1.2)) ** 2));
          // Nothing but coils is between a chimney and the lamp below it.
          return body.from !== undefined
            ? 0.3 * (1 - clamp01((y - base) / (body.top - base)))
            : clamp01(height * (0.16 + near));
        }
      : undefined,
    // The front is seen from arm's length, the back is not.
    columns: spaceColumns(total, (s) => {
      if (body.from !== undefined) return form.isIce ? 0.34 : 0.25;
      if (doorsAndWindow.some((opening) => isBent(s, opening))) return 0.155;
      if (buttresses.some((at) => Math.abs(at - s) < 0.85)) return 0.13;
      if (openings.some((opening) => isBent(s, opening))) return 0.22;
      return isBorn
        ? weight === 2
          ? 0.36
          : form.isIce
            ? by3(weight, 0.4, 0.31, 0.36)
            : 0.26
        : 0.42;
    }),
  };
}

export function planShell(planned: Form): ShellPlan {
  const { isBorn, isIce, weight, door, floor, lift } = planned;
  const reach = isBorn ? REACH.born : REACH.landed;
  const gap = isIce ? GAP_METERS : -0.01;
  const taper = !isBorn && planned.plan === 0 ? 0.016 : 0;
  const mainRing = ringOf(planned.main, taper);
  const annexRing = planned.annex && ringOf(planned.annex, 0);
  const mainLevels = levelsOf(planned, planned.main);
  const annexLevels = planned.annex && levelsOf(planned, planned.annex);
  const total = mainRing.lengthMeters;
  const { levels, near, climbed } = mainLevels;
  const isDoorInAnnex = planned.doorIn === 'annex';
  const [doorRing, doorBody, doorLevels] = isDoorInAnnex
    ? [annexRing!, planned.annex!, annexLevels!]
    : [mainRing, planned.main, mainLevels];

  /** Set at the end, when the wall is known that the frames stand in. */
  const spaces = new Map<Frame, Space>();
  const frameOf = (
    y: number,
    size: { width: number; height: number; radius: number },
    beyond: number,
    more: Pick<Frame, 'deep' | 'splay' | 'turn' | 'isDoor'>,
  ): Frame => {
    const frame: Frame = {
      place: (x, z) => spaces.get(frame)!(x, 0, z),
      y,
      halfWidth: size.width / 2 + beyond + gap,
      halfHeight: size.height / 2 + beyond + gap,
      radius: size.radius + beyond + gap,
      ...more,
      deep: isIce ? more.deep - 0.2 : more.deep,
    };
    return frame;
  };
  const openingOf = (
    center: number,
    frame: Frame,
    top: number,
    options: Pick<Opening, 'sill' | 'spring' | 'bendHalfWidth' | 'fadeMeters' | 'hoodMeters'> & {
      clear: number;
    },
  ): Opening => {
    const { clear, ...rest } = options;
    const opening = { ...rest, center, frame, rise: 0 };
    const rise = leastRise({ ...opening, halfWidth: 1 }, frame, rest.spring + climbed, clear);
    return {
      ...opening,
      halfWidth: frame.halfWidth + frame.splay + frame.turn * 0.4,
      rise,
      // The wave has to end below the middle of the roof, where all coils come together. It may not
      // end faster than the coils above it can be squeezed.
      fadeMeters: Math.max(rise * 1.9, Math.min(rest.fadeMeters, top - rest.spring - 0.25)),
    };
  };

  // The frame stands on a course, so the window comes to the height that the print allows.
  const windowAt = mainRing.nearest(planned.window.x + 0.04, 3);
  const halfWindow = planned.window.height / 2 + reach.window + gap;
  const wanted = planned.window.y - halfWindow;
  const sillIndex = Math.max(
    1,
    levels.findLastIndex((level) => level + climbed < wanted + 0.06),
  );
  const sillLevel = levels[sillIndex]!;
  const climb = ((levels[sillIndex + 1]! - sillLevel) * windowAt) / total;
  const window = { ...planned.window, y: sillLevel + climb + halfWindow - (isIce ? 0 : 0.02) };
  const form: Form = { ...planned, window };
  const mainTop = form.main.top;

  const windowFrame = frameOf(window.y, window, reach.window, {
    deep: isBorn ? -0.05 : -0.1,
    splay: isBorn ? by3(weight, 0.24, 0.24, 0.3) : 0.14,
    turn: isBorn ? by3(weight, 0.17, 0.22, 0.26) : 0.14,
  });
  const windowOpening = openingOf(windowAt, windowFrame, mainTop, {
    sill: sillLevel,
    spring: near(window.y + window.height * (weight === 0 && isBorn ? 0.12 : 0.19)),
    bendHalfWidth: isBorn && weight === 0 ? 2.8 : 2.7,
    fadeMeters: 2.5,
    hoodMeters: form.hood,
    clear: isBorn ? 0.015 : 0.03,
  });
  const doorRadius = isBorn ? door.width * 0.485 : 0.32;
  const doorY = door.floor + door.height / 2;
  const doorFrame = frameOf(doorY, { ...door, radius: doorRadius }, reach.door, {
    deep: isBorn ? -0.05 : -0.42,
    splay: isBorn ? 0.12 : 0.02,
    turn: isBorn ? 0.2 : 0.13,
    isDoor: true,
  });
  const doorOpening = openingOf(doorRing.nearest(door.x, door.z), doorFrame, doorBody.top, {
    sill: 0,
    spring: doorLevels.near(door.floor + door.height * (isBorn ? 0.66 : 0.74)),
    bendHalfWidth: isBorn ? door.width / 2 + 1.15 : 2.15,
    fadeMeters: 2.9,
    // On the round flank of a light house the door already looks out from under the belly.
    hoodMeters: form.hood * (isBorn && weight === 0 ? 0.6 : 1.15),
    clear: isBorn ? 0.02 : 0.2,
  });

  type Raw = Omit<Port, 'space'>;
  const portWidth = form.isFrigid ? 0.4 : 0.5;
  const portY = floor + 1.36;
  const port = (
    x: number,
    z: number,
    width: number,
    y = portY,
    height = Math.min(width, 0.5),
    radius = height / 2,
  ): Raw => {
    const frame = frameOf(y, { width, height, radius }, reach.port, {
      // Behind a small pane the wall is thin, and the gap of an ice house must not reach the room.
      deep: isIce ? 0.08 : -0.05,
      splay: 0.07,
      turn: 0.1,
    });
    const opening = openingOf(mainRing.nearest(x, z), frame, mainTop, {
      sill: near(y - frame.halfHeight - 0.02),
      spring: near(y + 0.02),
      bendHalfWidth: frame.halfWidth + 0.5,
      fadeMeters: 1.5,
      hoodMeters: 0.14 * (weight === 2 ? 0.2 : 1),
      clear: 0.02,
    });
    return { width, height, radius, opening };
  };
  const { x: mx, halfLength: long, halfDepth: wide } = form.main;
  const { plan } = form;
  const second =
    form.second &&
    port(
      form.second.x,
      wide,
      form.second.width,
      form.second.y,
      form.second.height,
      form.second.radius,
    );
  const ports: Raw[] = [];
  // To the side, and to the back. A drum that grows at the left takes the place of the first.
  if (!(plan === 2 && !isBorn))
    ports.push(port(mx - long * 0.98, wide * (isBorn ? 0.3 : 0.42), portWidth));
  // The landed push loose ground up their backs, except where the floor stands clear of it.
  const isBare = isBorn || lift > 0;
  if (plan === 0 && isBare) ports.push(port(-2.3, -wide, portWidth * 1.7));
  if (plan === 2 && isBorn) ports.push(port(-3.1, -wide, portWidth * 1.7));
  if (plan === 2 && !isBorn && isBare) ports.push(port(mx + 0.2, -wide, portWidth * 1.7));
  // Up where the bunk is, a second pane from the ship: a light world gives height for little.
  if (form.room.highPort) ports.push(port(-0.4, wide, 0.5, floor + form.room.highPort));
  const backFrame = frameOf(SIDE_DOOR.floor + SIDE_DOOR.height / 2, SIDE_DOOR, reach.back, {
    // The hollow of the children lies close behind it.
    deep: isIce ? 0.15 : -0.05,
    splay: 0.08,
    turn: 0.14,
    isDoor: true,
  });
  // The bay of the landed for their bottles, lined with half a crate.
  const bayFloor = near(0.36 + lift);
  const bayFrame = frameOf(bayFloor + BOTTLE_BAY.height / 2, BOTTLE_BAY, 0, {
    deep: -0.1,
    splay: 0.06,
    turn: 0.14,
  });
  const backOpening: Opening = isBorn
    ? // The door for neighbors is lower than the other: children use it most.
      openingOf(
        [
          mainRing.nearest(-2.3, -wide) + (weight === 0 ? 1.4 : 1.75),
          mainRing.nearest(mx - 1.1, -wide),
          mainRing.nearest(1.5, -wide),
        ][plan]!,
        backFrame,
        mainTop,
        {
          sill: 0,
          spring: near(1.05),
          bendHalfWidth: 1.5,
          fadeMeters: 1.7,
          hoodMeters: form.hood * 0.5,
          clear: 0.02,
        },
      )
    : openingOf(mainRing.nearest([1.5, 3.9, 3.4][plan]!, -wide), bayFrame, mainTop, {
        sill: bayFloor,
        spring: near(bayFrame.y + 0.24),
        bendHalfWidth: 1.9,
        fadeMeters: 2,
        hoodMeters: 0.25,
        clear: 0.02,
      });
  const small = [...ports, ...(second ? [second] : [])].map(({ opening }) => opening);
  const large = [windowOpening, backOpening, ...small, ...(isDoorInAnnex ? [] : [doorOpening])];

  // Where weight carries, two or three stout buttresses take the push of the roof.
  const isHeavy = isBorn && weight === 2;
  const beside = (opening: Opening, side: 1 | -1, more = 0.42): number =>
    opening.center + side * (opening.halfWidth + more);
  const mainButtresses = isHeavy
    ? [
        beside(windowOpening, -1),
        beside(windowOpening, 1),
        ...(isDoorInAnnex ? [] : [beside(doorOpening, 1, 0.5)]),
      ]
    : [];
  const annexButtresses = isHeavy && isDoorInAnnex ? [beside(doorOpening, 1, 0.5)] : [];

  const mainWall = wallOf(
    form,
    form.main,
    mainRing,
    mainLevels,
    large,
    [backOpening, ...(isDoorInAnnex ? [] : [doorOpening])],
    mainButtresses,
  );
  const main: Volume = { body: form.main, ring: mainRing, wall: mainWall, large };
  const volumes = [main];
  let annex: Volume | undefined;
  if (form.annex) {
    const own = isDoorInAnnex ? [doorOpening] : [];
    const wall = wallOf(form, form.annex, annexRing!, annexLevels!, own, own, annexButtresses);
    annex = { body: form.annex, ring: annexRing!, wall, large: own };
    volumes.push(annex);
  }
  for (const body of form.chimneys) {
    const ring = ringOf(body, 0);
    volumes.push({
      body,
      ring,
      wall: wallOf(form, body, ring, readSessions(form, body), [], [], []),
      large: [],
    });
  }
  for (const volume of volumes) {
    const { wall, body, ring } = volume;
    // A chimney ends in the roof. The roof runs on under it, where nobody looks.
    const others = volumes.filter(
      (other) => other !== volume && other.body.from === undefined && !other.body.rim,
    );
    if (others.length === 0) continue;
    wall.buried = (s, y) => {
      const { x, z } = drawnIn(body, ring.at(s), y);
      return others.some((other) => insideRing(other.body, x, y, z, 0.24) < 1);
    };
  }

  const volumeOf = (opening: Opening): Volume =>
    volumes.find(({ wall }) => wall.openings.includes(opening)) ?? main;
  const face = facePoint(mainWall, windowOpening.center, window.y - 0.2);
  const glassZ = face[2] - form.recess;
  // The flange of the ship's window lies in front of its pane, the ring of clay on it.
  const frameZ = glassZ + (isBorn ? 0.03 : 0.2);
  spaces.set(windowFrame, toSpace({ position: [window.x, window.y, frameZ] }));
  /** Space of an opening, that deep in the wall. */
  const spaceIn = (opening: Opening, y: number, inwardMeters: number): Space => {
    const { ring, wall } = volumeOf(opening);
    const { nx, nz } = ring.at(opening.center);
    const low = Math.min(y, opening.spring - 0.25);
    const [x, , z] = facePoint(wall, opening.center, low, inwardMeters);
    const space = toSpace({ position: [x, y, z], facing: [nx, 0, nz] });
    if (opening.frame) spaces.set(opening.frame, space);
    return space;
  };
  const doorSpace = spaceIn(doorOpening, doorY, isBorn ? form.recess * 0.92 : 0.42);
  const backSpace = isBorn
    ? spaceIn(backOpening, backFrame.y, form.recess * 0.62)
    : spaceIn(backOpening, bayFrame.y, 0.2);
  const placed = (one: Raw): Port => ({
    ...one,
    space: spaceIn(one.opening, one.opening.frame!.y, isBorn ? form.recess * 0.6 : 0.3),
  });
  const print: Print = { ...mainLevels, main, form };
  return {
    form,
    volumes,
    main,
    entry: isDoorInAnnex ? annex! : main,
    annex,
    volumeOf,
    arm: form.arm === 'none' ? undefined : planArm(print),
    bench: planBench(print, windowOpening, doorOpening, annex),
    windowOpening,
    doorOpening,
    doorSpace,
    backSpace,
    ports: ports.map(placed),
    second: second && placed(second),
    backOpening,
    climbedAt: (opening) => {
      const { wall } = volumeOf(opening);
      const index = wall.levels.indexOf(opening.spring);
      return index < 0 ? 0 : boundaryAt(wall, index, opening.center) - opening.spring;
    },
    glassZ,
  };
}

interface Print extends PrintRecord {
  main: Volume;
  form: Form;
}

const footOf =
  (width: number) =>
  (y: number): number =>
    width * Math.exp(-Math.max(y, 0) / 0.24);

/**
 * What the line does before it becomes a wall. The landed let it run out into the yard, as a stair
 * with steps as high as on Earth, or as a low wall against the wind. The born wind it around the
 * house, with steps for legs of this weight, until it sinks back into the coils.
 */
function planArm({ main, form, levels, grooves, tones }: Print): NonNullable<ShellPlan['arm']> {
  const { weight, lift } = form;
  const { ring, body } = main;
  const isWinding = form.arm === 'winding';
  const isLow = form.arm === 'windbreak';
  const foot = footOf(isWinding ? 0.12 : 0.2);
  const total = ring.lengthMeters;
  const tone = (course: number): number => tones[course] ?? 1;
  // The windbreak leaves beside the door, the stair where the line has gone once around.
  const rootAt = isLow ? ring.nearest(5.4, 1.4) : 0.35;
  const root = ring.at(rootAt);
  const winds = isWinding ? total * (weight === 0 ? 0.36 : 0.33) : 0;
  const out = isLow ? 3.1 : 4.95;
  const free = bezierTrace(
    [root.x - (isLow ? 0.2 : 0.01), root.z],
    [root.x + (isLow ? 0.5 : 0), root.z + out * 0.4],
    [root.x - (isLow ? -0.35 : 0.05), root.z + out * 0.92],
    [root.x - (isWinding ? 2.4 : isLow ? 1.1 : 1.35), root.z + out],
  );
  const share = winds / (winds + 6.2);
  const line = createPlanCurve(
    (t) => (t < share ? ring.at(0.35 + winds * (1 - t / share)) : free((t - share) / (1 - share))),
    { closed: false, outwardSign: -1 },
  );
  // Measured on the finished curve, so that both parts meet where they should.
  const length = line.lengthMeters;
  const freeLength = length - winds;
  const width = weight === 0 ? 0.62 : 0.78;
  const top = weight === 0 ? 4.5 : 3.3;
  const landing = weight === 0 ? 1.75 : 1.45;
  const step = weight === 0 ? 0.42 : 0;
  const high = isLow ? 1.15 : by3(weight, 2.1, 2.1, 1.75) + lift;
  const crest = (s: number): number => {
    if (isWinding) {
      const raw =
        s < winds
          ? mix(top + lift, landing + lift * 0.6, s / winds)
          : mix(landing + lift * 0.6, 0.3, clamp01((s - winds) / (freeLength * 0.92)) ** 0.8);
      return step > 0 ? Math.ceil((raw - 0.02) / step) * step : raw;
    }
    const along = s / length;
    if (isLow) return mix(high, 0.4, smooth(0.35, 1, along));
    const fall = 0.35 * (1 - along) + 0.65 * (1 - smooth(-0.15, 1.05, along));
    return Math.min(mix(0.36, high * 1.28, fall), high);
  };
  const hugs = (s: number): number => (winds > 0 ? 1 - smooth(winds - 0.6, winds + 1.4, s) : 0);
  /** At its upper end the stair comes out of the wall little by little. */
  const grown = (s: number): number => (isWinding ? smooth(0, 1.7, s) : 1);
  return {
    line,
    leaves: winds,
    wall: {
      line,
      place: isWinding ? (s, y) => drawnIn(body, line.at(s), y, hugs(s)) : undefined,
      levels,
      grooves,
      crest,
      offset: (s, y) =>
        isWinding
          ? mix(0.2, mix(-0.12, width, grown(s)), hugs(s)) + foot(y) * 0.6
          : foot(y) - 0.075 * y - 0.012 * y * y,
      thickness: (s, y) =>
        isWinding
          ? mix(mix(0.5, 0.38, (s - winds) / freeLength), width * grown(s) + 0.3, hugs(s)) + foot(y)
          : mix(weight === 2 ? 0.8 : 0.62, weight === 2 ? 0.62 : 0.42, s / length) -
            0.05 * Math.max(0, y) +
            foot(y) * 1.6 +
            0.05,
      openings: [],
      innerVisible: (s) => s > winds - 0.6,
      tone,
      columns: spaceColumns(length, (s) => (s < winds ? 0.24 : 0.18)),
      beadsAcross: isWinding ? 2 : 1,
      buriedStart: !isWinding,
      shortestMeters: 0.8,
      glow: form.isIce ? () => 0.03 : undefined,
    },
  };
}

/**
 * A seat grown from the foot of the wall, between the window and the lamp of the door.
 */
function planBench(
  { main, form, levels, grooves, tones }: Print,
  window: Opening,
  door: Opening,
  annex: Volume | undefined,
): PrintedWall | undefined {
  // Where the ground is colder than dry ice nobody sits outside, and the feet stay free.
  if (form.lift > 0) return undefined;
  const { isBorn, plan } = form;
  const { ring, body } = main;
  const high = isBorn ? 0.5 : 0.62;
  const count = levels.filter((level) => level <= high + 0.03).length;
  const foot = footOf(0.14);
  const from =
    window.center + (plan === 2 && !isBorn ? 1 : -1) * (window.halfWidth + (isBorn ? 0.5 : -0.2));
  let to = door.center - door.halfWidth - 0.12;
  if (annex && isBorn) {
    // It runs on into the valley where the other house begins.
    to = window.center;
    const isInOther = (s: number): boolean => {
      const { x, z } = ring.at(s);
      return insideRing(annex.body, x, 0.4, z, 0) < 1;
    };
    while (to < ring.lengthMeters - 0.3 && !isInOther(to)) to += 0.1;
    to += 0.75;
  }
  const line = createPlanCurve((t) => ring.at(from + t * (to - from)), {
    closed: false,
    outwardSign: 1,
    steps: 120,
  });
  const length = line.lengthMeters;
  const seat = isBorn ? 0.44 : 0.4;
  const swell = (s: number): number => smooth(0, 1, s) * (1 - smooth(length - 0.6, length, s));
  return {
    line,
    place: (s, y) => drawnIn(body, line.at(s), y),
    levels: levels.slice(0, count),
    grooves,
    crest: () => 9,
    // It swells out of the wall and turns back into it with round corners.
    offset: (s, y) => mix(-0.2, seat, swell(s)) + foot(y) * 0.6 + 0.04 * smooth(0.3, 0.45, y),
    thickness: () => 0.62 + (isBorn ? 0.1 : 0),
    openings: [],
    innerVisible: () => false,
    tone: (course) => tones[course] ?? 1,
    columns: spaceColumns(length, (s) => (s < 1.05 || s > length - 0.8 ? 0.1 : 0.3)),
    glow: form.isIce ? () => 0.06 : undefined,
  };
}

/** What the grooves take from the brightness of a wall, seen from where nobody can tell them apart. */
const FAR_TONE = 0.88;
/** How much farther apart the tones of two days are, now that no joint parts them. */
const FAR_CONTRAST = 1.7;

/**
 * The same wall without its coils: from afar they are thinner than a pixel, and only flicker. What
 * stays is one band for the work of each day.
 */
function plainWall(wall: PrintedWall): PrintedWall {
  const courses = wall.levels.length - 1;
  const isJoint = (level: number): boolean =>
    (wall.grooves[level] ?? 0) >= GROOVE_BETWEEN_SESSIONS_METERS;
  const day = (course: number): number => {
    let [first, last] = [course, course];
    while (first > 0 && !isJoint(first)) first -= 1;
    while (last + 1 < courses && !isJoint(last + 1)) last += 1;
    let sum = 0;
    for (let i = first; i <= last; i += 1) sum += wall.tone(i);
    return mix(1, sum / (last - first + 1), FAR_CONTRAST) * FAR_TONE;
  };
  return { ...wall, grooves: wall.grooves.map(() => 0), tone: day, beadsAcross: 1 };
}

/** All that the line builds. `isFar` leaves out what only a close eye can see. */
export function buildShellGeometry(plan: ShellPlan, isFar = false): BufferGeometry {
  const writer = new MeshWriter(plan.form.isIce);
  const write = (wall: PrintedWall, side: 1 | -1, name: string): void =>
    writePrintedWall(writer, isFar ? plainWall(wall) : wall, side, name);
  plan.volumes.forEach(({ wall }, i) => write(wall, 1, `volume ${i}`));
  if (plan.arm) write(plan.arm.wall, -1, 'arm');
  if (plan.bench) write(plan.bench, 1, 'bench');
  return writer.build();
}

/** Places on the roof: the middle of its top, for lights and flues. */
export function crownOf({ body }: Volume): { at: Vector3; radius: [number, number] } {
  const y = body.top - 0.1;
  const [x, z] = middleAt(body, y);
  const [long, deep] = halvesAt(body, y);
  return { at: new Vector3(x, body.top, z), radius: [long, deep] };
}

/** Height of the vault above a place, found from outside in. */
export function roofAt({ body }: Volume, x: number, z: number): number {
  let [low, high] = [0, body.top];
  for (let i = 0; i < 24; i += 1) {
    const y = (low + high) / 2;
    if (insideRing(body, x, y, z, 0) < 1) low = y;
    else high = y;
  }
  return low;
}

/**
 * Lines of the deep grooves between two days of printing. In a light world the born lay a rope into
 * them: soil does not press the rooms together there, so the rope holds what the air pushes apart.
 */
export function grooveLines({ form, volumes }: ShellPlan): Point3[][] {
  if (!form.isBorn || form.weight === 2) return [];
  return volumes.flatMap(({ wall, body }) => {
    const lines: Point3[][] = [];
    wall.levels.forEach((level, index) => {
      if (level < Math.max(0.7, body.from ?? 0) || level > body.top - 0.5) return;
      if (wall.grooves[index] !== GROOVE_BETWEEN_SESSIONS_METERS) return;
      let run: Point3[] = [];
      let last = 0;
      const isPassed = ({ sill, spring }: Opening, y: number): boolean => y >= sill && y < spring;
      /** Into an opening, the rope follows its groove back to the frame and is tied there. */
      const openingAt = (s: number, side: number, more: number): Opening | undefined =>
        wall.openings.find((opening) => {
          const { center, frame } = opening;
          if (!frame || Math.sign(s - center) !== side) return false;
          const half = halfOpenAt(wall, opening, index, side as 1 | -1);
          return isPassed(opening, level) && Math.abs(s - center) < half + more;
        });
      const tail = (s: number, side: 1 | -1): Point3[] => {
        const opening = openingAt(s, side, 0.7);
        if (!opening) return [];
        const way = returnPath(wall, opening, index, side);
        return way.map(({ at, y }, i): Point3 => {
          const [a, b] = [way[Math.max(0, i - 1)]!.at, way[Math.min(way.length - 1, i + 1)]!.at];
          const long = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          // As deep in its groove as on the face.
          const deep = (0.03 * side) / long;
          return [at.x - (b.z - a.z) * deep, y, at.z + (b.x - a.x) * deep];
        });
      };
      const flush = (): void => {
        if (run.length > 8) lines.push([...run, ...tail(last, -1)]);
        run = [];
      };
      const { lengthMeters } = wall.line;
      const stops = [...wall.columns.filter((_, i) => i % 2 === 0), lengthMeters - 0.001];
      for (const s of stops) {
        if (!isPresent(wall, index - 1, s) || !isPresent(wall, index, s)) flush();
        else if (!openingAt(s, 1, 0.3) && !openingAt(s, -1, 0.3)) {
          if (run.length === 0) run.push(...tail(s, 1).reverse());
          run.push(facePoint(wall, s, boundaryAt(wall, index, s), 0.03));
          last = s;
        }
      }
      flush();
    });
    return lines;
  });
}
