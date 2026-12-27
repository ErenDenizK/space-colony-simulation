/**
 * Where everything on the landing is. The origin is the deck of the raft below the post of its rail in
 * the corner, and +z leads out over the water. y counts from the deck.
 */
import { Vector3 } from 'three';
import { hanging, RAFT, type SeaPlace } from '../../kit/sea';
import { v3 } from './pieces';

/** Heights of the floor and of its rail, and length of the two rails that meet in the corner. */
export const FLOOR = 2.8;
export const RAIL = 1.1;
export const SIDE = 2.7;
export const DEPTH = 4;
/** The page hangs plates with names on the two foremost rails, so these keep this thickness. */
export const RAIL_RADIUS = 0.021;

/** A place beside a rail that leads away from the corner: 1 toward +x and -1 toward -x. */
export const alongRail = (side: number, meters: number, inward: number, y: number): Vector3 =>
  v3(
    side * (meters * (Math.sqrt(3) / 2) - inward * 0.5),
    y,
    -meters * 0.5 - inward * (Math.sqrt(3) / 2),
  );

export const [WIDE, , SIDE_BACK] = alongRail(1, SIDE, 0, 0).toArray();
/** Corners of the floor, from the back on one side to the back on the other. */
export const CORNERS: readonly (readonly [x: number, z: number])[] = [
  [-WIDE, -DEPTH],
  [-WIDE, SIDE_BACK],
  [0, 0],
  [WIDE, SIDE_BACK],
  [WIDE, -DEPTH],
];
/** Half of the way in, at the back, where the steps arrive. */
export const ENTRY = 0.5;
export const STEPS = { half: 0.42, run: 1.5 };

/** The wind comes from +x and a little from ahead, and the spray with it. */
export const PLACE: SeaPlace = {
  water: -RAFT.deck,
  windward: v3(0.96, 0, 0.27).normalize(),
  spray: 0.6,
};

/** Feet of the front legs stand wide enough for the line to run between them. */
export const LEGS = {
  front: [0.47, -0.69],
  side: [2.158, -1.662],
  back: [2.2, -3.94],
} as const;

/** Half of the line's thickness. Two hundred meters of it hold the town. */
export const LINE = 0.03;
export const DRUM = {
  center: v3(0, 0.86, -1.9),
  /** Half of the length between its flanges. */
  half: 0.5,
  flange: 0.62,
  /** Middle of the outermost line, where that layer ends, and what lies below it. */
  layer: 0.49,
  under: 0.44,
  ends: 0.1,
  brake: 0.515,
} as const;
/** A fixed barrel on the deck. Three turns around it take the pull, and the drum only holds the rest. */
export const BARREL = { center: v3(0, 0.52, -0.66), radius: 0.15, half: 0.2, turns: 2 } as const;
export const SHEAVE = { center: v3(0, 2.06, 0.42), radius: 0.27, flange: 0.305 } as const;

/** The way that the line leads down: toward the wind, because the town drifts away from its anchor. */
export const DOWN = v3(0.215, -1, 0.06).normalize();
/** Where the line leaves the sheave, and around which the tube swings. */
export const PIVOT = v3(0, 1.58, SHEAVE.center.z + SHEAVE.radius);
export const TUBE = { radius: 0.125, long: 4.5 };
/** Bar over which the pointer of the tube moves: its distance from the pivot, and half its angle. */
export const ARC = { radius: 1.95, half: 0.37, z: 0.87 };

export const alongTube = (meters: number): Vector3 => PIVOT.clone().addScaledVector(DOWN, meters);

/** The way out from the middle of two circles to a line that lies on top of both. */
function onTop(from: Vector3, to: Vector3, radii: readonly [number, number]): Vector3 {
  const [dy, dz] = [to.y - from.y, to.z - from.z];
  const angle = Math.atan2(dy, dz) + Math.acos((radii[0] - radii[1]) / Math.hypot(dy, dz));
  const back = Math.atan2(dy, dz) - Math.acos((radii[0] - radii[1]) / Math.hypot(dy, dz));
  const way = Math.sin(angle) > Math.sin(back) ? angle : back;
  return v3(0, Math.sin(way), Math.cos(way));
}

/** The line in three parts: from the drum to the barrel, around that, and on over the sheave. */
export function runOfLine(): { slack: Vector3[]; turns: Vector3[]; taut: Vector3[] } {
  const wound = BARREL.radius + LINE;
  const near = onTop(BARREL.center, DRUM.center, [wound, DRUM.layer]);
  const far = onTop(BARREL.center, SHEAVE.center, [wound, SHEAVE.radius]);
  const wide = BARREL.half * 0.52;
  const start = DRUM.center
    .clone()
    .addScaledVector(near, DRUM.layer)
    .setX(DRUM.ends - LINE * 1.2);
  // It leaves the top of the barrel toward the drum, and goes down behind it from the sheave.
  const [first, last] = [
    Math.atan2(near.y, near.z) + Math.PI * 2 * (BARREL.turns + 1),
    Math.atan2(far.y, far.z),
  ];
  const steps = 30;
  const turns = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = first + ((last - first) * i) / steps;
    const on = v3(0, Math.sin(angle), Math.cos(angle)).multiplyScalar(wound);
    return BARREL.center
      .clone()
      .add(on)
      .setX(wide * (1 - (2 * i) / steps));
  });
  const on = SHEAVE.center.clone().addScaledVector(far, SHEAVE.radius);
  const over = Array.from({ length: 9 }, (_, i) => {
    const angle = last * (1 - (i + 1) / 9);
    return SHEAVE.center
      .clone()
      .add(v3(0, Math.sin(angle), Math.cos(angle)).multiplyScalar(SHEAVE.radius));
  });
  return {
    slack: hanging(start, turns[0]!, 0.035, 6),
    turns,
    taut: [turns.at(-1)!, turns.at(-1)!.clone().lerp(on, 0.5), on, ...over],
  };
}

/** The place of the pointer's tip, or of anything on its scale, at an angle to the side. */
export const onArc = (angle: number, radius = ARC.radius, z = ARC.z): Vector3 =>
  v3(Math.sin(angle) * radius, PIVOT.y + Math.cos(angle) * radius, z);
/** What the pointer shows: the opposite of the way that the tube leans. */
export const LEANS = -Math.atan2(DOWN.x, -DOWN.y);
