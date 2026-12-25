/**
 * What stands in a town changes the ground around it: how much, and since when.
 *
 * Wind digs in front of a wall and drops sand behind it, year after year, until the drift has the
 * shape that the wind leaves alone. People shovel their doors free and tread the ground in front of
 * them. When the last of them is gone, nobody does, and the sand closes the door. This file knows
 * the rules. The formula of the shape is in `shaders/settled.ts`.
 */

import { clamp, exp, lerp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { doorstepOf } from './doors.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';

/** Something that stands in the wind. Lengths are in meters. */
export interface Obstacle {
  x: number;
  z: number;
  heading: number;
  halfWidth: number;
  halfDepth: number;
  height: number;
  /** Differs from thing to thing, so that no two drifts are alike. */
  chance: number;
  /** How far its drift has grown, from 0 to 1. */
  grown: number;
  /** How far it lies under what nobody has cleared away, from 0 to 1. */
  buried: number;
  isStone: boolean;
  /** How much soil people have pushed against it, from 0 to 1. */
  banked: number;
}

/** Ground in front of a door, kept free and trodden as long as somebody goes in and out. */
export interface Doorstep {
  x: number;
  z: number;
  heading: number;
  radius: number;
  /** From 0 to 1. */
  used: number;
}

export interface Settling {
  obstacles: Obstacle[];
  doorsteps: Doorstep[];
}

/** What the picture knows about a thing on one day. */
export interface Standing {
  /** How far it has risen, from 0 to 1. */
  risen: number;
  /** Since when it has stood there. Rocks have always been there. */
  years: number;
  /** See `Neglect`. */
  neglect: number;
}

/** Below this, no gust ever keeps sand moving. Matches the ripples of `deriveFooting`. */
const LEAST_REACH = 0.25;
/** Years in which a drift grows to two thirds where gusts just reach the wind that lifts sand. */
const DRIFT_YEARS = 3;

/** What meets the wind and the ground, in the space of a thing: its ropes and porches do not count. */
interface Body {
  /** From its left to its right end, and from its back to its front, in meters. */
  across: readonly [number, number];
  along: readonly [number, number];
  /** How high it holds against the wind. Panels stand on legs, and the wind runs on below them. */
  height: number;
}

/** Measured from the meshes, between knee and hip. What is left out throws no drift. */
const BODIES: Partial<Record<ObjectKind, Body>> = {
  greenhouse: { across: [-7, 6.8], along: [-2.2, 2.5], height: 3 },
  'solar-field': { across: [-12.5, 12.5], along: [-2.6, 1.6], height: 1.3 },
  reactor: { across: [-4.1, 4.1], along: [-4.2, 4.1], height: 6 },
  'heat-well': { across: [-5.6, 6.3], along: [-1.6, 2.4], height: 3 },
  'battery-bank': { across: [-4.4, 5.2], along: [-2.9, 1.9], height: 2.6 },
  'water-plant': { across: [-7.6, 6.7], along: [-4.8, 3.4], height: 4.8 },
  'oxygen-plant': { across: [-6.6, 6.3], along: [-4.4, 4.3], height: 4.8 },
  foundry: { across: [-11.8, 9.5], along: [-4, 4.8], height: 5.5 },
  workshop: { across: [-7, 7.5], along: [-6, 3.8], height: 5 },
  'electronics-works': { across: [-6.8, 8], along: [-4.3, 3.6], height: 4.2 },
  clinic: { across: [-9.4, 11.2], along: [-4.6, 4.8], height: 4 },
  school: { across: [-6.2, 12], along: [-7, 5.6], height: 5 },
};

/** Beyond its body, a home has the ropes of its sail on one side and a rack on the other. */
const HOME = { left: 2.35, right: 1.85, along: [-2.6, 2.5], height: 3.4 } as const;

function bodyOf(kind: ObjectKind, variant: number): Body | null {
  const { width, depth, height } = objectModel(kind, variant);
  if (kind === 'house') return { ...HOME, across: [HOME.left - width / 2, width / 2 - HOME.right] };
  if (kind === 'staffed-electronics-works') return BODIES['electronics-works']!;
  if (kind === 'boulder')
    return { across: [-0.42 * width, 0.42 * width], along: [-0.42 * depth, 0.42 * depth], height };
  if (kind === 'stone')
    return { across: [-width / 2, width / 2], along: [-depth / 2, depth / 2], height };
  return BODIES[kind] ?? null;
}

/** What people heap soil against where no air protects them. */
const SHIELDED = new Set<ObjectKind>(['house', 'reactor', 'clinic', 'school', 'battery-bank']);

/** Middle of the door of a home and how far its steps reach, in meters from its own middle. */
const HOME_DOOR = { right: 4.4, ahead: 4.9 };

/** Things without a door that people still walk up to: how far they tread the ground, in meters. */
const VISITED: Partial<Record<ObjectKind, number>> = {
  reactor: 5,
  'heat-well': 4,
  'battery-bank': 4,
  greenhouse: 3,
};

/** Share of its final shape that a drift has reached after some years. 0 where no sand flies. */
export function driftAfter(years: number, { windReach, loose }: Footing): number {
  if (windReach <= LEAST_REACH || years <= 0) return 0;
  const moves =
    smoothstep(LEAST_REACH, LEAST_REACH + 0.1, windReach) * smoothstep(0.05, 0.4, loose);
  return moves * (1 - exp((-years * windReach) / DRIFT_YEARS));
}

/** Where people step out of a thing or walk up to it, and how far around they tread the ground. */
export function doorOf(p: Placement): Omit<Doorstep, 'used'> | null {
  const { heading } = p;
  const step = doorstepOf(p);
  if (step) return { x: step[0], z: step[1], heading, radius: 5 };
  const visited = VISITED[p.kind];
  if (p.kind !== 'house' && !visited) return null;
  const { right, ahead } =
    p.kind === 'house' ? HOME_DOOR : { right: 0, ahead: BODIES[p.kind]!.along[1] + 1 };
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return {
    x: p.x + (cos * right + sin * ahead) * p.scale,
    z: p.z + (cos * ahead - sin * right) * p.scale,
    heading,
    radius: visited ?? 3.2,
  };
}

/**
 * What many feet do to this ground: how deep they press a way into it, and how high its rim stands,
 * both in meters. One step goes in as deep as `sinkMillimeters`, and a way about three times that.
 */
export function treadOf({ sinkMillimeters, loose, holdsEdges }: Footing): {
  depth: number;
  rim: number;
} {
  const depth = clamp(0.004 + (3 * sinkMillimeters * loose) / 1_000, 0.004, 0.3);
  return { depth, rim: depth * lerp(0.35, 0.7, holdsEdges) };
}

export function settlingOf(
  placements: readonly Placement[],
  standing: (row: number) => Standing,
  footing: Footing,
): Settling {
  const obstacles: Obstacle[] = [];
  const doorsteps: Doorstep[] = [];
  // Under a bare sky, soil against the walls keeps out rays and small impacts. No wind shapes it.
  const shielded = footing.windReach === 0 ? 1 : 0;
  placements.forEach((p, row) => {
    const { risen, years, neglect } = standing(row);
    if (risen < 0.3) return;
    const isStone = p.kind === 'boulder';
    const body = bodyOf(p.kind, p.variant);
    if (!body) return;
    const { across, along } = body;
    const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
    /** From meters to its right and ahead of it to a place in the town. */
    const at = (right: number, ahead: number): { x: number; z: number } => ({
      x: p.x + (cos * right + sin * ahead) * p.scale,
      z: p.z + (cos * ahead - sin * right) * p.scale,
    });
    const grown = driftAfter(years, footing) * risen;
    // Its place decides, so a thing keeps its drift when others come and go.
    const chance = Math.abs(Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453) % 1;
    obstacles.push({
      ...at((across[0] + across[1]) / 2, (along[0] + along[1]) / 2),
      heading: p.heading,
      halfWidth: ((across[1] - across[0]) / 2) * p.scale,
      halfDepth: ((along[1] - along[0]) / 2) * p.scale,
      height: body.height * p.scale,
      chance,
      grown,
      buried: isStone ? 0 : grown * neglect,
      isStone,
      banked: SHIELDED.has(p.kind) ? shielded * (0.7 + 0.3 * chance) : 0,
    });

    const used = 1 - smoothstep(0.02, 0.5, neglect);
    if (used <= 0 || isStone) return;
    const door = doorOf(p);
    if (door) doorsteps.push({ ...door, used });
  });
  return { obstacles, doorsteps };
}

/** How much rain drips from the roofs, from 0 to 1. */
export function rainOf({ liquid, wet }: Footing): number {
  return liquid === null ? 0 : clamp(smoothstep(0.02, 0.3, wet), 0, 1);
}
