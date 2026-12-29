import { type BufferGeometry, type Mesh, Vector3 } from 'three';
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
 * The opening that a column stands over. Beside its edge the coils above and below share corners, and
 * the columns are cut askew, so there they wait at the foot of the wall like their neighbors.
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
function waitsAt(wall: PrintedWall, course: number, s: number, isAtFoot: boolean): Vector3 {
  const opening = isAtFoot ? undefined : openingBelow(wall, course, s);
  const low = opening ? opening.spring : (wall.from ?? 0);
  const [x, , z] = facePoint(wall, s, low, wall.thickness(s, low) * 0.7);
  return new Vector3(x, opening ? liftedHeight(wall, s, low) + 0.05 : low - 0.15, z);
}

/** What the printer noted for a corner. */
interface Note {
  wall: string;
  course: number;
  s: number;
  /** It waits at the foot of the wall, even over an opening. */
  isAtFoot?: boolean;
  way?: Way;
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

  const findWay = ({ wall: name, course, s, isAtFoot = false }: Note): Way => {
    const number = /^volume (\d+)$/.exec(name)?.[1];
    if (number === undefined) {
      // The stair and the seat are laid with the coils of the house that they come out of.
      const wall = (name === 'arm' ? arm?.wall : bench)!;
      const { x, z } = wall.line.at(s);
      const { ring } = main;
      const around = ring.nearest(x, z) / ring.lengthMeters;
      const later = name === 'arm' ? 0.2 * clamp01(s / wall.line.lengthMeters) : 0;
      return {
        start: waitsAt(wall, course, s, isAtFoot),
        done: laidAt(mainRounds, course, clamp01(around + later)),
      };
    }
    const volume = volumes[Number(number)]!;
    const { wall, ring } = volume;
    // What stands on a roof grows out of one place, because no ground hides it before.
    const start = wall.from
      ? middleOf(volume).setY(wall.from - 0.15)
      : waitsAt(wall, course, s, isAtFoot);
    // The strip between two houses is laid with the second one, which carries it.
    if (volume === main && annex && ofAnnex) {
      const y = Math.max(0, (wall.levels[course]! + wall.levels[course + 1]!) / 2);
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
  const wayOf = (note: Note): Way => (note.way ??= findWay(note));

  return step('wound', { mesh: /^wall(-far)?$/ }, window, {}, () => {
    const walls = meshes();
    const notes = new Notes(walls);
    hideWaiting(walls, notes, wayOf);
    return (x, y, z, out) => {
      const { start, done } = wayOf(
        notes.at(x, y, z - shift) ?? besideMain(x * side, y, z - shift),
      );
      out.done = Math.min(window[1], done + SWELL / 2);
      out.comes = Math.max(0, out.done - SWELL);
      out.x = start.x * side - x;
      out.y = start.y - y;
      out.z = start.z + shift - z;
    };
  });
}

const middleOf = ({ ring }: Volume): Vector3 => {
  const count = 16;
  const sum = new Vector3();
  for (let i = 0; i < count; i += 1) {
    const { x, z } = ring.at((i / count) * ring.lengthMeters);
    sum.add(new Vector3(x, 0, z));
  }
  return sum.divideScalar(count);
};

/**
 * Where columns are cut askew by the edge of an opening, a triangle can have corners that wait at
 * three places, and would hang there before its time. Those corners go below the ground instead.
 */
function hideWaiting(walls: readonly Mesh[], notes: Notes, wayOf: (note: Note) => Way): void {
  const triangles = walls.flatMap(({ geometry }) => trianglesOf(geometry, notes));
  const [ab, ac] = [new Vector3(), new Vector3()];
  const isSeen = (own: Triangle): boolean => {
    const [a, b, c] = own.map((note) => wayOf(note).start) as [Vector3, Vector3, Vector3];
    return ab.subVectors(b, a).cross(ac.subVectors(c, a)).lengthSq() > 1e-14;
  };
  let isChanged = true;
  // Near and far share their corners, so a change in one of them can reach the other.
  while (isChanged) {
    isChanged = false;
    for (const own of triangles) {
      if (own.every(({ isAtFoot }) => isAtFoot) || !isSeen(own)) continue;
      for (const note of own) {
        note.isAtFoot = true;
        delete note.way;
      }
      isChanged = true;
    }
  }
}

type Triangle = [Note, Note, Note];

function trianglesOf(geometry: BufferGeometry, notes: Notes): Triangle[] {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex()!;
  const corners = Array.from({ length: position.count }, (_, i) =>
    notes.at(position.getX(i), position.getY(i), position.getZ(i))!,
  );
  return Array.from({ length: index.count / 3 }, (_, i): Triangle => {
    const at = (k: number): Note => corners[index.getX(i * 3 + k)]!;
    return [at(0), at(1), at(2)];
  });
}
