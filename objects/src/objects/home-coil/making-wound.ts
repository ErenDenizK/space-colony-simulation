import { type Mesh, Vector3 } from 'three';
import { type Lift, passes } from '../../kit/making-lifts';
import { step, type Step } from '../../kit/making-ways';
import { insideRing } from './form';
import type { Laid } from './mesh-writer';
import { clamp01, mix } from './plan-curve';
import {
  edgeAt,
  facePoint,
  halfOpenAt,
  liftedHeight,
  type Opening,
  type PrintedWall,
} from './printed-wall';
import type { ShellPlan, Volume } from './shell';

/** Which walls the line lays when. */
export interface Printed {
  volume: Volume;
  lifts: Lift[];
  /** How often the nozzle goes around for one lift. Each time it lays a hand of coils. */
  rounds: number;
}

/** The coils of one round start one after another, so its front is a stair and not a cut. */
const STAIR = 0.22;
/** How long a coil swells out of the nozzle, as a share of the work. */
const SWELL = 0.022;

/** What the nozzle lays on one way around the house. */
export interface Round {
  courses: readonly [first: number, last: number];
  /** From its first coil to the last of the stair. */
  window: readonly [number, number];
}

export function roundsOf({ volume, lifts, rounds }: Printed): Round[] {
  const { levels, from: base = 0 } = volume.wall;
  const middle = (c: number): number => (levels[c]! + levels[c + 1]!) / 2;
  const courses = Array.from({ length: levels.length - 1 }, (_, c) => c);
  let low = base;
  return lifts.flatMap(({ to, window: [comes, done] }) => {
    const own = courses.filter((c) => middle(c) > low && middle(c) <= to);
    low = to;
    if (own.length === 0) return [];
    const count = Math.min(rounds, own.length);
    const at = (round: number): number => comes + ((done - comes) * round) / (count + STAIR);
    return Array.from({ length: count }, (_, r): Round => {
      const [first, next] = [r, r + 1].map((n) => own[Math.round((n * own.length) / count)]);
      return {
        courses: [first!, (next ?? own.at(-1)! + 1) - 1],
        window: [at(r), at(r + 1 + STAIR)],
      };
    });
  });
}

/** When the nozzle lays a course at a place, which is a share of the way around. */
function laidAt(rounds: readonly Round[], course: number, around: number): number {
  const round = rounds.find(({ courses }) => course <= courses[1]);
  if (!round) return rounds.at(-1)!.window[1];
  const [first, last] = round.courses;
  // What lies below the ground is there from the beginning, where nobody sees it.
  if (course < first) return round.window[0];
  const stair = ((course - first) / (last - first + 1)) * STAIR;
  return mix(...round.window, (around + stair) / (1 + STAIR));
}

interface Way {
  start: Vector3;
  done: number;
}

/**
 * The opening that a column stands over. Beside its edge the coils above and below share corners, so
 * there a column has to wait at the foot of the wall like its neighbors.
 */
function openingBelow(wall: PrintedWall, course: number, s: number): Opening | undefined {
  const middle = (wall.levels[course]! + wall.levels[course + 1]!) / 2;
  return wall.openings.find((opening) => {
    const { center, spring, frame, halfWidth } = opening;
    if (middle < spring || Math.abs(s - center) >= halfWidth) return false;
    const index = wall.levels.findIndex((level) => level >= spring - 0.001);
    const side = s < center ? -1 : 1;
    const edge = frame
      ? Math.min(edgeAt(wall, opening, index, side), edgeAt(wall, opening, index - 1, side))
      : halfOpenAt(wall, opening, index - 1, side);
    return Math.abs(s - center) < edge - 0.06;
  });
}

/**
 * Where a column of the wall waits for the nozzle: at its foot, in the middle of the wall. Over an
 * opening that would hang a curtain into it, so there the column waits in the line of the arch. All
 * corners of a column wait at one point, and so nothing is seen of it.
 */
function waitsAt(wall: PrintedWall, course: number, s: number): Vector3 {
  const opening = openingBelow(wall, course, s);
  const low = opening ? opening.spring : (wall.from ?? 0);
  const [x, , z] = facePoint(wall, s, low, wall.thickness(s, low) * 0.7);
  return new Vector3(x, opening ? liftedHeight(wall, s, low) + 0.05 : low - 0.15, z);
}

/** What the printer noted for a corner. */
interface Note {
  wall: string;
  course: number;
  s: number;
}

const FINE = 1 / 2000;
const COARSE = 0.12;

const cellAt = (x: number, y: number, z: number, size: number): number => {
  const [a, b, c] = [x, y, z].map((v) => Math.floor(v / size) + 65536) as [number, number, number];
  return (a * 131072 + b) * 131072 + c;
};

/** Finds what was noted for a corner by its place. Corners at one place get one answer. */
class Notes {
  private readonly corners = new Map<number, Note>();
  /** One note for each hand of wall, for whoever asks about a place between corners. */
  private readonly about = new Map<number, Note>();

  constructor(meshes: readonly Mesh[]) {
    for (const { geometry } of meshes) {
      const laid = geometry.userData.laid as Laid;
      const position = geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) {
        const place = [position.getX(i), position.getY(i), position.getZ(i)] as const;
        const key = cellAt(...place, FINE);
        const course = laid.course[i]!;
        const known = this.corners.get(key);
        // A joint belongs to the coil that was there first.
        if (known && known.course <= course) continue;
        const note = { wall: laid.walls[laid.wall[i]!]!, course, s: laid.along[i]! };
        this.corners.set(key, note);
        this.about.set(cellAt(...place, COARSE), note);
      }
    }
  }

  at(x: number, y: number, z: number): Note | undefined {
    return (
      this.search(this.corners, x, y, z, FINE, [0, -0.00006, 0.00006]) ??
      this.search(this.about, x, y, z, COARSE, [0, -COARSE, COARSE, -2 * COARSE, 2 * COARSE])
    );
  }

  private search(
    cells: ReadonlyMap<number, Note>,
    x: number,
    y: number,
    z: number,
    size: number,
    steps: readonly number[],
  ): Note | undefined {
    for (const dx of steps)
      for (const dy of steps)
        for (const dz of steps) {
          const note = cells.get(cellAt(x + dx, y + dy, z + dz, size));
          if (note) return note;
        }
    return undefined;
  }
}

/**
 * The walls come coil by coil: the front runs around the house with the nozzle, and climbs by a hand
 * of coils on each round. `meshes` are the walls, near and far.
 */
export function winds(plan: ShellPlan, printed: readonly Printed[], meshes: () => Mesh[]): Step {
  const { volumes, main, form, arm, bench, annex } = plan;
  const shift = form.shift;
  const side = form.isMirrored ? -1 : 1;
  const all = printed.map((one) => ({ ...one, laid: roundsOf(one) }));
  const [{ laid: mainRounds }] = all as [(typeof all)[0]];
  const ofAnnex = printed.find(({ volume }) => volume === annex);

  const wayOf = (name: string, course: number, s: number, y: number): Way => {
    const number = /^volume (\d+)$/.exec(name)?.[1];
    if (number === undefined) {
      // The stair and the seat are laid with the coils of the house that they come out of.
      const wall = (name === 'arm' ? arm?.wall : bench)!;
      const { x, z } = wall.line.at(s);
      const { ring } = main;
      const around = ring.nearest(x, z) / ring.lengthMeters;
      const later = name === 'arm' ? 0.2 * clamp01(s / wall.line.lengthMeters) : 0;
      return {
        start: waitsAt(wall, course, s),
        done: laidAt(mainRounds, course, clamp01(around + later)),
      };
    }
    const volume = volumes[Number(number)]!;
    const { wall, ring } = volume;
    const start = waitsAt(wall, course, s);
    // The strip between two houses is laid with the second one, which carries it.
    if (volume === main && annex && ofAnnex) {
      const { x, z } = wall.place!(s, y);
      if (y < annex.body.top && insideRing(annex.body, x, y, z, -0.35) < 1)
        return { start, done: passes(ofAnnex.lifts, y) };
    }
    const { laid } = all.find((one) => one.volume === volume)!;
    return { start, done: laidAt(laid, course, s / ring.lengthMeters) };
  };

  /** Whoever asks what the wall does away from all of its corners means the house itself. */
  const besideMain = (x: number, y: number, z: number): Note => ({
    wall: `volume ${volumes.indexOf(main)}`,
    course: Math.max(
      0,
      main.wall.levels.findLastIndex((level) => level <= y),
    ),
    s: main.ring.nearest(x, z),
  });

  const window = [
    Math.min(...printed.map(({ lifts }) => lifts[0]!.window[0])),
    Math.max(...printed.map(({ lifts }) => lifts.at(-1)!.window[1])),
  ] as const;
  return step('wound', { mesh: /^wall(-far)?$/ }, window, {}, () => {
    const notes = new Notes(meshes());
    const known = new Map<string, Way>();
    return (x, y, z, out) => {
      const note = notes.at(x, y, z - shift) ?? besideMain(x * side, y, z - shift);
      const key = `${note.wall}/${note.course}/${note.s}`;
      let way = known.get(key);
      if (!way) known.set(key, (way = wayOf(note.wall, note.course, note.s, Math.max(0, y))));
      out.done = Math.min(window[1], way.done + SWELL / 2);
      out.comes = Math.max(0, out.done - SWELL);
      out.x = way.start.x * side - x;
      out.y = way.start.y - y;
      out.z = way.start.z + shift - z;
    };
  });
}
