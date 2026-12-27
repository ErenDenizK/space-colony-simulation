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
  /** How high it is against a round stone of its width. Without it, it is one. */
  flat?: number;
  /** Day until which it is left lying. Somebody builds or walks there from then on. */
  until?: number;
}

/** Fallen blocks this close to the eye are bodies, in meters. */
export const BODIES_WITHIN = 120;
/** From higher above the ground than this, nobody can tell. */
const BELOW = 60;
/** The eye goes this far before the stones are chosen anew, in meters. */
const STEP = 1.5;

/**
 * One stone at most lies in each cell. Smaller ones are more, and are seen less far. In meters.
 * `patchy` is the share of the cells that hold one in a patch where the cover has worn thin.
 */
const TIERS = [
  { cell: 7, reach: 150, from: 0.7, to: 1.7, patchy: 0.4 },
  { cell: 2.6, reach: 78, from: 0.32, to: 1, patchy: 0.7 },
  { cell: 0.9, reach: 54, from: 0.12, to: 0.36, patchy: 0.35 },
] as const;
/** Pieces of the plates that look out of the ground lie beside them, flat, in cells of this many meters. */
const SLABS = { tier: 9, cell: 1.9, reach: 125, from: 0.7, to: 3 } as const;
/** How high they are against a round stone, and how far they lean, in radians. */
const SLAB_FLAT = [0.28, 0.52] as const;
const SLAB_LEANS = 0.16;
/** People take the stones off a lot in so many days before they build there. */
const CLEARING_DAYS = 60;
/**
 * How deep the ground holds them, as shares of their size. Between a third and two thirds of a
 * piece stand out: it is about 0.8 high, and its lowest point is 0.3 below its middle.
 */
const SUNK = [0.12, 0.3] as const;
/** Blocks smaller than this are crumbs themselves, in meters. */
const CRUMBLES = 0.9;
/** How much rarer stones of twice the width are, as a power of the width. */
const RARER = 2;

/** What the stones have to know about the land. Heights are in meters, for a place along x and z. */
export interface StonyGround {
  heightAt: (x: number, z: number) => number;
  /** Height above the sea. Infinity without one. */
  aboveSea: (x: number, z: number) => number;
  footing: Footing;
  /** Direction toward which the wind blows, as an angle around y. */
  wind: number;
  blocks: readonly FallenBlock[];
  key: string;
  /** How much rock looks out of the ground at a place, see `outcropAt`. Without it, none does. */
  outcrop?: (x: number, z: number) => number;
}

/**
 * Share of the large stones that sand has buried. Under gusts that just move it, as on Mars, it
 * only gathers around them. A little more wind, and ripples and low dunes go over them.
 */
const buriedShare = ({ windReach, loose, wet }: Footing): number =>
  0.95 * smoothstep(0.4, 0.48, windReach) * smoothstep(0.5, 0.9, loose) * (1 - wet);

/** Share of the cells that hold a stone where many lie. */
function stoniness({ wet, frozen, windReach, loose, snow }: Footing): number {
  // Where no wind blows, rock lies below the dust that impacts have made of it. Sand that moves
  // covers stones, and so does snow. Rivers grind them small.
  const moved = smoothstep(0.7, 2.2, windReach) * loose * (1 - wet);
  const worn = smoothstep(0.15, 0.4, wet) * smoothstep(0.1, 0.3, frozen + wet);
  return (
    lerp(0.6, 0.85, Math.max(wet, frozen)) *
    (windReach === 0 ? 0.6 : 1) *
    lerp(1, 0.4, moved) *
    lerp(1, 0.5, worn) *
    lerp(1, 0.15, snow)
  );
}

/**
 * How evenly single stones lie on the whole land. What impacts have thrown out comes down anywhere,
 * and where water never flowed and little sand travels, it still lies there. Without wind, dust that
 * impacts have ground hides them again.
 */
function strayStones({ wet, windReach, snow }: Footing): number {
  return windReach === 0 ? 0 : 1.1 * (1 - smoothstep(0.02, 0.15, wet)) * (1 - snow);
}

/**
 * Share of the pieces of a plate that still lie loose beside it. Where water flows, mud has filled the
 * gaps between them, and what looks out is worn round. Where much sand travels, it goes over them, for
 * they are flat.
 */
const looseSlabs = ({ wet, windReach, loose }: Footing): number =>
  (1 - smoothstep(0.02, 0.15, wet)) *
  (1 - smoothstep(0.45, 1.2, windReach) * smoothstep(0.4, 0.7, loose));

/** Width of the cells that say what stands near a place. */
const LOT = 12;
interface Circle {
  x: number;
  z: number;
  r: number;
  /** Day on which nothing may lie there any more. */
  from?: number | undefined;
}
type Lots = Map<string, Circle[]>;

const lotOf = (value: number): number => Math.floor(value / LOT);

/** Notes a thing in every lot that lies within `reach` of its middle. */
function note(lots: Lots, circle: Circle, reach: number): void {
  for (let i = lotOf(circle.x - reach); i <= lotOf(circle.x + reach); i += 1)
    for (let k = lotOf(circle.z - reach); k <= lotOf(circle.z + reach); k += 1) {
      const at = `${i} ${k}`;
      const there = lots.get(at);
      if (there) there.push(circle);
      else lots.set(at, [circle]);
    }
}
const noted = (lots: Lots, x: number, z: number): readonly Circle[] =>
  lots.get(`${lotOf(x)} ${lotOf(z)}`) ?? [];

/** How far around a block its pieces lie, from its foot, in meters. */
const crumbsReach = (r: number): number => 1 + 2.6 * r;

export class NearStones {
  private readonly ground: StonyGround;
  private readonly fields: Noise;
  private readonly many: number;
  private readonly stray: number;
  private readonly slabs: number;
  /** What lies in each cell that the eye has come close to. */
  private lying = new Map<string, NearStone | null>();
  private readonly fallen = new Map<FallenBlock, NearStone>();
  private taken: Lots = new Map();
  /** Rock that falls apart: the blocks below the slopes, and those of the town. */
  private readonly fallenRock: Lots = new Map();
  private standingRock: Lots = new Map();
  /** How far wind carries what lies in the open, so that more stays in the lee, from 0 to 1. */
  private readonly carries: number;
  private last = '';
  /** Days between which the stones of the last call stay as they are. */
  private holds: readonly [from: number, until: number] = [-Infinity, Infinity];

  constructor(ground: StonyGround) {
    this.ground = ground;
    this.fields = new Noise(ground.key, 'stones');
    this.many = stoniness(ground.footing);
    this.stray = strayStones(ground.footing);
    this.slabs = ground.outcrop ? looseSlabs(ground.footing) : 0;
    this.carries = smoothstep(0.2, 1, ground.footing.windReach);
    for (const { x, z, size } of ground.blocks)
      if (size > CRUMBLES) note(this.fallenRock, { x, z, r: size / 2 }, 2 * crumbsReach(size / 2));
  }

  /**
   * Keeps stones out of the way of what stands in the town and of those who walk there, and out of
   * holes that were dug after the ground was made. `begins` says on which day each of them is begun.
   * Until then the ground there is as open as any other.
   */
  avoid(
    placements: readonly Placement[],
    ways: readonly Stretch[],
    holes: readonly Circle[] = [],
    begins?: { placement: (row: number) => number; way: (row: number) => number },
  ): void {
    this.taken = new Map();
    this.standingRock = new Map();
    this.lying = new Map();
    this.last = '';
    const add = (circle: Circle): void => note(this.taken, circle, circle.r);
    holes.forEach(add);
    placements.forEach(({ kind, variant, x, z, scale }, row) => {
      const { width, depth } = objectModel(kind, variant);
      const isRock = kind === 'boulder';
      const r = (isRock ? 0.45 : 0.55 * Math.hypot(width, depth)) * scale + 0.3;
      add({ x, z, r, from: begins?.placement(row) });
      if (isRock)
        note(this.standingRock, { x, z, r: scale / 2 }, scale / 2 + 2 * crumbsReach(scale / 2));
    });
    // Circles as wide as the way, one after the other. A single one around a long stretch would sweep
    // the open ground beside it as well.
    ways.forEach(({ from, to, half }, row) => {
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const pieces = Math.max(1, Math.ceil(long / (2 * half + 1)));
      const r = Math.hypot(long / pieces / 2, half) + 0.5;
      for (let i = 0; i < pieces; i += 1) {
        const share = (i + 0.5) / pieces;
        const [x, z] = [lerp(from[0], to[0], share), lerp(from[1], to[1], share)];
        add({ x, z, r, from: begins?.way(row) });
      }
    });
  }

  /**
   * The stones around an eye that is some meters above the ground, or null if they are the same as
   * at the last call. `within` is how far from the eye the blocks of the slopes are among them. On
   * `day`, those lie there that nobody has taken away yet.
   */
  around(
    eyeX: number,
    eyeZ: number,
    high: number,
    day = Infinity,
  ): { x: number; z: number; within: number; stones: NearStone[] } | null {
    const x = Math.round(eyeX / STEP) * STEP;
    const z = Math.round(eyeZ / STEP) * STEP;
    const isLow = high < BELOW;
    const place = isLow ? `${x} ${z}` : 'high';
    const [from, to] = this.holds;
    const isSame = day >= from && (day < to || to === Infinity);
    if (place === this.last && isSame) return null;
    this.last = place;
    this.holds = [-Infinity, Infinity];
    if (!isLow) return { x, z, within: 0, stones: [] };
    const stones: NearStone[] = [];
    for (const block of this.ground.blocks)
      if (Math.hypot(block.x - x, block.z - z) < BODIES_WITHIN + 0.8 * block.size)
        stones.push(this.bodyOf(block));
    let [since, until] = [-Infinity, Infinity];
    const all = [...TIERS, ...(this.slabs > 0 ? [SLABS] : [])];
    all.forEach(({ cell, reach }, tier) => {
      const span = Math.ceil(reach / cell);
      const [homeX, homeZ] = [Math.round(x / cell), Math.round(z / cell)];
      for (let i = homeX - span; i <= homeX + span; i += 1)
        for (let k = homeZ - span; k <= homeZ + span; k += 1) {
          if (Math.hypot(i - homeX, k - homeZ) > span + 1) continue;
          const stone = this.stoneIn(tier, i, k);
          if (!stone) continue;
          // They come out of the ground bit by bit, so none appears at once.
          const far = Math.hypot(stone.x - x, stone.z - z) / reach;
          let scale = stone.scale * (1 - smoothstep(0.72, 1, far));
          if (stone.until !== undefined) {
            const begins = stone.until - CLEARING_DAYS;
            if (day < begins) until = Math.min(until, begins);
            else if (day >= stone.until) {
              since = Math.max(since, stone.until);
              continue;
            } else {
              // It goes bit by bit. A new picture of all of them every few days is enough for that.
              [since, until] = [Math.max(since, day - 4), Math.min(until, day + 4)];
              scale *= 1 - smoothstep(begins, stone.until, day);
            }
          }
          if (scale > 0.05) stones.push({ ...stone, scale });
        }
    });
    this.holds = [since, until];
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
    const stone = tier < TIERS.length ? this.stoneAt(tier, i, k) : this.slabAt(i, k);
    this.lying.set(at, stone);
    return stone;
  }

  /** How many pieces of a rock lie at a place, from 0 to 1. Behind it, no wind buries them. */
  private brokenOff({ x, z, r }: Circle, atX: number, atZ: number): number {
    const [dx, dz] = [atX - x, atZ - z];
    const away = Math.hypot(dx, dz);
    const { wind } = this.ground;
    const lee = away > 0 ? (dx * Math.sin(wind) + dz * Math.cos(wind)) / away : 0;
    const reach = crumbsReach(r) * (1 + 0.8 * this.carries * lee);
    return 1 - smoothstep(0.1, 1, (away - r) / reach);
  }

  /**
   * How many stones have gathered at a place, from 0 to 1. Nothing strews them evenly: they lie
   * around the rock that they broke off from, the small ones around the large ones, and in a few
   * patches where the cover has worn thin. Between them lie wide places without any.
   */
  private gatheredAt(tier: number, x: number, z: number): number {
    const land = this.fields.value(x / 31, 0.5, z / 31);
    const patch = this.fields.value(x / 8, 7.5, z / 8);
    const stray = this.stray * smoothstep(-0.55, 0.25, land);
    let most = TIERS[tier]!.patchy * Math.max(stray, smoothstep(0.2, 0.6, land + 0.7 * patch));
    for (const lots of [this.fallenRock, this.standingRock])
      for (const rock of noted(lots, x, z)) most = Math.max(most, this.brokenOff(rock, x, z));
    if (tier > 0) {
      const { cell } = TIERS[tier - 1]!;
      const [homeX, homeZ] = [Math.round(x / cell), Math.round(z / cell)];
      for (let i = homeX - 1; i <= homeX + 1; i += 1)
        for (let k = homeZ - 1; k <= homeZ + 1; k += 1) {
          const large = this.stoneIn(tier - 1, i, k);
          if (large)
            most = Math.max(
              most,
              0.8 * this.brokenOff({ x: large.x, z: large.z, r: large.scale / 2 }, x, z),
            );
        }
    }
    return most;
  }

  private stoneAt(tier: number, i: number, k: number): NearStone | null {
    const { ground, many } = this;
    const { cell, from, to } = TIERS[tier]!;
    const random = new RandomStream(ground.key, 'near stone', tier, i, k);
    const luck = random.uniform();
    if (luck > many) return null;
    const x = (i + random.between(-0.45, 0.45)) * cell;
    const z = (k + random.between(-0.45, 0.45)) * cell;
    const gathered = this.gatheredAt(tier, x, z);
    const bare = tier === 0 ? 1 - buriedShare(ground.footing) : 1;
    if (luck > many * gathered * bare) return null;
    const rest = 1 - Math.pow(from / to, RARER);
    // Toward the edge of a heap, only small ones have come that far.
    const scale =
      from *
      Math.pow(1 - random.uniform() * rest, -1 / RARER) *
      lerp(0.65, 1, smoothstep(0.1, 0.6, gathered));
    const until = this.openUntil(x, z, 0.5 * scale);
    if (until === null) return null;
    // Waves would carry it away.
    if (ground.aboveSea(x, z) < 0.4) return null;
    const y = ground.heightAt(x, z);
    const e = 0.5;
    const lies = restOn(
      [(ground.heightAt(x + e, z) - y) / e, (ground.heightAt(x, z + e) - y) / e],
      random,
      SUNK,
    );
    if (!lies) return null;
    const { deep, heading, roll } = lies;
    const variant = random.integer(0, BOULDER_VARIANTS - 1);
    const chance = random.uniform();
    const stone = { ...SCENERY, variant, x, y: y - deep * scale, z, heading, roll, scale, chance };
    return until === Infinity ? stone : { ...stone, until };
  }

  /** Day on which people take away what lies there, or null where nothing has ever been left lying. */
  private openUntil(x: number, z: number, r: number): number | null {
    let until = Infinity;
    for (const other of noted(this.taken, x, z))
      if (Math.hypot(other.x - x, other.z - z) < other.r + r)
        until = Math.min(until, other.from ?? -Infinity);
    return until <= CLEARING_DAYS ? null : until;
  }

  /**
   * A piece that broke off a plate of rock. Most lie along the edge of an outcrop, where nothing holds
   * the plate, and a few on it. They have the thickness that a map of the ground can only hint at.
   */
  private slabAt(i: number, k: number): NearStone | null {
    const { ground } = this;
    const { tier, cell, from, to } = SLABS;
    const random = new RandomStream(ground.key, 'near stone', tier, i, k);
    const luck = random.uniform();
    if (luck > 0.8) return null;
    const x = (i + random.between(-0.5, 0.5)) * cell;
    const z = (k + random.between(-0.5, 0.5)) * cell;
    const out = ground.outcrop!(x, z);
    const edge = smoothstep(-0.13, -0.02, out) * (1 - 0.7 * smoothstep(0.03, 0.14, out));
    if (luck > 0.8 * edge * this.slabs) return null;
    const rest = 1 - Math.pow(from / to, RARER);
    const scale = from * Math.pow(1 - random.uniform() * rest, -1 / RARER) * lerp(0.6, 1, edge);
    const until = this.openUntil(x, z, 0.5 * scale);
    if (until === null || ground.aboveSea(x, z) < 0.4) return null;
    const flat = random.between(...SLAB_FLAT) * Math.pow(scale, -0.35);
    const slab = {
      ...{ ...SCENERY, variant: random.integer(0, BOULDER_VARIANTS - 1), x, z, scale, flat },
      y: ground.heightAt(x, z) - 0.1 * scale * flat,
      heading: random.between(0, 2 * Math.PI),
      roll: random.between(-SLAB_LEANS, SLAB_LEANS),
      chance: random.uniform(),
    };
    return until === Infinity ? slab : { ...slab, until };
  }
}

const SCENERY = { kind: 'boulder', structure: null } as const;
