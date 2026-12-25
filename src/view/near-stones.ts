/**
 * Stones around the eye, as bodies.
 *
 * A stone wider than a hand that is only drawn on the ground looks like a lid when one stands
 * before it. So such stones are bodies near the eye, and farther away nobody would see them. The
 * same goes for the blocks on the slopes: from far away a few corners are enough, and close to the
 * eye a finer body of the same form takes their place.
 */

import { lerp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { RandomStream } from '../core/random.ts';
import { Noise } from './noise.ts';
import { objectModel } from './objects/catalog.ts';
import { BOULDER_VARIANTS, restOn } from './objects/rock-form.ts';
import type { FallenBlock } from './scree.ts';
import type { Placement } from './settlement.ts';
import type { Stretch } from './ways.ts';

/** A stone near the eye. */
export interface NearStone extends Placement {
  /** From 0 to 1. Decides which layer of rock it comes from. */
  chance: number;
}

/** Fallen blocks this close to the eye are bodies, in meters. */
export const BODIES_WITHIN = 120;
/** From higher above the ground than this, nobody can tell. */
const BELOW = 60;
/** The eye goes this far before the stones are chosen anew, in meters. */
const STEP = 1.5;

/** One stone at most lies in each cell. Smaller ones are more, and are seen less far. In meters. */
const TIERS = [
  { cell: 3.3, reach: 44, from: 0.32, to: 1 },
  { cell: 1.2, reach: 19, from: 0.12, to: 0.34 },
] as const;
/** How much rarer stones of twice the width are, as a power of the width. */
const RARER = 2;

/** What the stones have to know about the land. Heights are in meters, for a place along x and z. */
export interface StonyGround {
  heightAt: (x: number, z: number) => number;
  /** Height above the sea. Infinity without one. */
  aboveSea: (x: number, z: number) => number;
  footing: Footing;
  blocks: readonly FallenBlock[];
  key: string;
}

/** Share of the cells that hold a stone where many lie. */
function stoniness({ wet, frozen, windReach, loose, snow }: Footing): number {
  // Where no wind blows, rock lies below the dust that impacts have made of it. Sand that moves
  // covers stones, and so does snow. Rivers grind them small.
  const moved = smoothstep(0.7, 2.2, windReach) * loose * (1 - wet);
  const worn = smoothstep(0.15, 0.4, wet) * smoothstep(0.1, 0.3, frozen + wet);
  return (
    lerp(0.3, 0.5, Math.max(wet, frozen)) *
    (windReach === 0 ? 0.6 : 1) *
    lerp(1, 0.4, moved) *
    lerp(1, 0.5, worn) *
    lerp(1, 0.15, snow)
  );
}

/** Width of the cells that say what stands near a place. */
const LOT = 12;
interface Circle {
  x: number;
  z: number;
  r: number;
}

export class NearStones {
  private readonly ground: StonyGround;
  private readonly fields: Noise;
  private readonly many: number;
  /** What lies in each cell that the eye has come close to. */
  private lying = new Map<string, NearStone | null>();
  private readonly fallen = new Map<FallenBlock, NearStone>();
  private taken = new Map<string, Circle[]>();
  private last = '';

  constructor(ground: StonyGround) {
    this.ground = ground;
    this.fields = new Noise(ground.key, 'stones');
    this.many = stoniness(ground.footing);
  }

  /**
   * Keeps stones out of the way of what stands in the town and of those who walk there, and out of
   * holes that were dug after the ground was made.
   */
  avoid(
    placements: readonly Placement[],
    ways: readonly Stretch[],
    holes: readonly Circle[] = [],
  ): void {
    this.taken = new Map();
    this.lying = new Map();
    this.last = '';
    const add = (circle: Circle): void => {
      const lot = (value: number): number => Math.floor(value / LOT);
      for (let i = lot(circle.x - circle.r); i <= lot(circle.x + circle.r); i += 1)
        for (let k = lot(circle.z - circle.r); k <= lot(circle.z + circle.r); k += 1) {
          const at = `${i} ${k}`;
          const there = this.taken.get(at);
          if (there) there.push(circle);
          else this.taken.set(at, [circle]);
        }
    };
    holes.forEach(add);
    for (const { kind, variant, x, z, scale } of placements) {
      const { width, depth } = objectModel(kind, variant);
      const isRock = kind === 'boulder';
      add({ x, z, r: (isRock ? 0.6 : 0.55 * Math.hypot(width, depth)) * scale + 0.3 });
    }
    for (const { from, to, half } of ways)
      add({
        x: (from[0] + to[0]) / 2,
        z: (from[1] + to[1]) / 2,
        r: Math.hypot(to[0] - from[0], to[1] - from[1]) / 2 + half + 0.5,
      });
  }

  /**
   * The stones around an eye that is some meters above the ground, or null if they are the same as
   * at the last call. `within` is how far from the eye the blocks of the slopes are among them.
   */
  around(
    eyeX: number,
    eyeZ: number,
    high: number,
  ): { x: number; z: number; within: number; stones: NearStone[] } | null {
    const x = Math.round(eyeX / STEP) * STEP;
    const z = Math.round(eyeZ / STEP) * STEP;
    const isLow = high < BELOW;
    const place = isLow ? `${x} ${z}` : 'high';
    if (place === this.last) return null;
    this.last = place;
    if (!isLow) return { x, z, within: 0, stones: [] };
    const stones: NearStone[] = [];
    for (const block of this.ground.blocks)
      if (Math.hypot(block.x - x, block.z - z) < BODIES_WITHIN + 0.8 * block.size)
        stones.push(this.bodyOf(block));
    TIERS.forEach(({ cell, reach }, tier) => {
      const span = Math.ceil(reach / cell);
      const [homeX, homeZ] = [Math.round(x / cell), Math.round(z / cell)];
      for (let i = homeX - span; i <= homeX + span; i += 1)
        for (let k = homeZ - span; k <= homeZ + span; k += 1) {
          const stone = this.stoneIn(tier, i, k);
          if (!stone) continue;
          // They come out of the ground bit by bit, so none appears at once.
          const far = Math.hypot(stone.x - x, stone.z - z) / reach;
          const scale = stone.scale * (1 - smoothstep(0.72, 1, far));
          if (scale > 0.05) stones.push({ ...stone, scale });
        }
    });
    return { x, z, within: BODIES_WITHIN, stones };
  }

  private bodyOf(block: FallenBlock): NearStone {
    const known = this.fallen.get(block);
    if (known) return known;
    const { x, z, size, variant, chance, heading, roll, deep } = block;
    const y = this.ground.heightAt(x, z) - deep * size;
    const body = { ...SCENERY, variant, x, y, z, heading, roll, scale: size, chance };
    this.fallen.set(block, body);
    return body;
  }

  private stoneIn(tier: number, i: number, k: number): NearStone | null {
    const at = `${tier} ${i} ${k}`;
    const known = this.lying.get(at);
    if (known !== undefined) return known;
    const stone = this.stoneAt(tier, i, k);
    this.lying.set(at, stone);
    return stone;
  }

  private stoneAt(tier: number, i: number, k: number): NearStone | null {
    const { ground, many } = this;
    const { cell, from, to } = TIERS[tier]!;
    const random = new RandomStream(ground.key, 'near stone', tier, i, k);
    const luck = random.uniform();
    if (luck > many) return null;
    const x = (i + random.between(-0.45, 0.45)) * cell;
    const z = (k + random.between(-0.45, 0.45)) * cell;
    // Stones lie in fields, with open ground between.
    const field = smoothstep(-0.35, 0.3, this.fields.value(x / 17, 0.5, z / 17));
    if (luck > many * field) return null;
    const rest = 1 - Math.pow(from / to, RARER);
    const scale = from * Math.pow(1 - random.uniform() * rest, -1 / RARER);
    const lot = this.taken.get(`${Math.floor(x / LOT)} ${Math.floor(z / LOT)}`) ?? [];
    if (lot.some((other) => Math.hypot(other.x - x, other.z - z) < other.r + 0.5 * scale))
      return null;
    // Waves would carry it away.
    if (ground.aboveSea(x, z) < 0.4) return null;
    const y = ground.heightAt(x, z);
    const e = 0.5;
    const lies = restOn(
      [(ground.heightAt(x + e, z) - y) / e, (ground.heightAt(x, z + e) - y) / e],
      random,
    );
    if (!lies) return null;
    const { deep, heading, roll } = lies;
    const variant = random.integer(0, BOULDER_VARIANTS - 1);
    const chance = random.uniform();
    return { ...SCENERY, variant, x, y: y - deep * scale, z, heading, roll, scale, chance };
  }
}

const SCENERY = { kind: 'boulder', structure: null } as const;
