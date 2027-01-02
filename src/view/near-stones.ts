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
import { shownOf } from './shaders/standing.ts';
import type { FallenBlock } from './scree.ts';
import type { Placement } from './settlement.ts';
import type { Stretch } from './ways.ts';

/** A stone near the eye. */
export interface NearStone extends Placement {
  /** From 0 to 1. Decides which layer of rock it comes from. */
  chance: number;
  /** How high it is against a round stone of its width. Without it, it is one. */
  flat?: number;
  /** So far away it can be seen, in meters. Blocks of the slopes have none, and never fade. */
  reach?: number;
  /** Day until which it is left lying. Somebody builds or walks there from then on. */
  until?: number;
  /** Rows of the plan that need its place, and that rise while somebody looks. See `Start`. */
  room?: readonly number[];
}

/**
 * When something needs its ground: from a day on, or while the thing in this row of the plan rises in
 * the picture. A colony that lives on shows a building only once it is finished, long after the
 * day on which its work began.
 */
export type Start = number | { row: number };

/** Fallen blocks this close to the eye are bodies, in meters. */
export const BODIES_WITHIN = 120;
/** From higher above the ground than this, nobody can tell. */
const BELOW = 60;
/** The eye goes this far before the stones are chosen anew, in meters. */
const STEP = 1.5;
/**
 * The same where the graphics card lets them grow. All that may show before the next step are among them by
 * then, so a longer step costs more stones that nobody sees, and a shorter one more work for the processor.
 */
const STANDING_STEP = 2;
/** How far the eye can be from the middle of its step, in meters. */
const STRAYS = STANDING_STEP * Math.SQRT1_2;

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
/**
 * Stones of a hand's width and less. Only `standing.ts` asks for them: without it, the map of the floor draws
 * them. They end where the eye can no longer tell them from a spot: at 17 meters, the middle one of them is
 * five pixels wide, and hardly one pixel of it stands out of the ground behind it.
 */
const PEBBLES = { tier: 10, cell: 0.34, reach: 17, from: 0.055, to: 0.2, patchy: 0.5 } as const;
/**
 * They lie in patches, and a few nearly everywhere: in the thinnest places in a fifth of the cells, and in the
 * thickest in three of four. Around bare rock more than half of the cells hold one, as the map of the floor
 * draws it in `middleOf`. All of these are estimates, chosen by eye.
 */
const PEBBLES_LIE = { everywhere: 0.2, inGroups: 0.75, byRock: 0.6 } as const;
/** Old, dry land has single stones all over already, so this much of those that lie everywhere is left out. */
const STRAYS_INSTEAD = 0.8;
/** A small stone lies on firm ground more than in it. Deeper, and little more than its shade would show. */
const PEBBLES_SUNK = [-0.16, 0.06] as const;
/** Loose sand holds it. */
const PEBBLES_SUNK_IN_SAND = [-0.04, 0.2] as const;
/** How high they are against a round stone, and how far they lean, in radians. */
const SLAB_FLAT = [0.28, 0.52] as const;
const SLAB_LEANS = 0.16;
/** People take the stones off a lot in so many days before they build there. */
const CLEARING_DAYS = 60;
/**
 * The same as a share of a rise that somebody looks at: until all poles of the scaffold stand. Its
 * cloth closes soon after, and the house comes behind that. See `sites.ts`.
 */
const CLEARED_AT = 0.38;
/** The stones there are chosen anew so many times in between. */
const CLEARING_STEPS = 16;
/** Stones are worked out in squares of so many cells on each side. */
const TILE = 4;
/** Squares farther from the eye than this many times their reach are forgotten. */
const FORGOTTEN = 1.6;
/** While the picture goes on, so many squares are worked out in one piece. A few milliseconds. */
const TILES_AT_ONCE = 90;
/**
 * An eye that comes down finds the stones already there: from this height on, in meters, each picture works
 * out one piece. All of them are about thirty pieces, which is half a second.
 */
const READY_BELOW = 400;
/** But no size before the eye is so many times as high as it can be seen, or it would be gathered on the way. */
const READY_FROM = 4;
/**
 * So many squares a picture may work out ahead of an eye near the ground, and so far ahead, in meters. Whoever
 * walks comes to less than one new square in a picture, and whoever drives to a few.
 */
const TILES_AHEAD = 12;
const AHEAD = 4;
/** What is left of a stone below so many meters shows as nothing. */
const LEAST = { stone: 0.05, pebble: 0.02 } as const;
/** The same where the graphics card lets them grow, in radians. Less than a pixel of a wide picture. */
const LEAST_SEEN = 0.0007;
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

/** Share of the cells that hold a stone where many lie, or one of `PEBBLES`. */
function stoniness({ wet, frozen, windReach, loose, snow }: Footing, isSmall = false): number {
  // Where no wind blows, rock lies below the dust that impacts have made of it. Sand that moves
  // covers stones, and so does snow. Rivers grind them small.
  const moved = smoothstep(0.7, 2.2, windReach) * loose * (1 - wet);
  const worn = smoothstep(0.15, 0.4, wet) * smoothstep(0.1, 0.3, frozen + wet);
  return (
    lerp(0.6, 0.85, Math.max(wet, frozen)) *
    (windReach === 0 ? 0.6 : 1) *
    lerp(1, 0.4, moved) *
    (isSmall ? 1 : lerp(1, 0.5, worn)) *
    lerp(1, 0.15, snow)
  );
}

/** Share of what lies low that no traveling sand goes over. */
const unburied = (windReach: number, loose: number): number =>
  1 - smoothstep(0.45, 1.2, windReach) * smoothstep(0.4, 0.7, loose);

/**
 * How evenly single stones lie on the whole land. What impacts have thrown out comes down anywhere,
 * and where water never flowed and little sand travels, it still lies there. Without wind, dust that
 * impacts have ground hides them again.
 */
function strayStones({ wet, windReach, loose, snow }: Footing): number {
  if (windReach === 0) return 0;
  return 1.1 * (1 - smoothstep(0.02, 0.15, wet)) * (1 - snow) * unburied(windReach, loose);
}

/**
 * Share of the pieces of a plate that still lie loose beside it. Where water flows, mud has filled the
 * gaps between them, and what looks out is worn round. Where much sand travels, it goes over them, for
 * they are flat. Snow hides them with their plate.
 */
const looseSlabs = ({ wet, windReach, loose, snow }: Footing): number =>
  (1 - snow) * (1 - smoothstep(0.02, 0.15, wet)) * unburied(windReach, loose);

/** Width of the cells that say what stands near a place. */
const LOT = 12;
interface Circle {
  x: number;
  z: number;
  r: number;
  /** When nothing may lie there any more. Without it, nothing ever did. */
  from?: Start | undefined;
}
/** A square of cells, by their row and column, and all stones in it. */
interface Tile {
  cells: readonly (NearStone | null)[];
  stones: readonly NearStone[];
}
/** The number of a square, for places up to thousands of kilometers away. */
const tileKey = (a: number, b: number): number => (a + 2 ** 20) * 2 ** 21 + b + 2 ** 20;
const inTile = (cell: number): number => cell - TILE * Math.floor(cell / TILE);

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

/** The eye goes this far before squares are forgotten again, in meters. */
const FORGETS_EVERY = 12;

/** Stones of one size: what `TIERS` and `SLABS` say about where they lie. */
type Layer = Pick<(typeof TIERS)[number] | typeof SLABS | typeof PEBBLES, 'cell' | 'reach'>;

/** Which of the layers the pebbles are. They come right behind the round stones that are always there. */
const PEBBLE_TIER = TIERS.length;
/** The sizes of round stones. */
const sizesOf = (tier: number): (typeof TIERS)[number] | typeof PEBBLES => TIERS[tier] ?? PEBBLES;

/**
 * The squares of a layer that touch the circle around an eye, as their row and column. The circle is as wide as
 * the layer can be seen, and so many meters `more`.
 */
function* tilesWithin(
  { cell, reach }: Layer,
  x: number,
  z: number,
  more = 0,
): Generator<[number, number]> {
  const side = TILE * cell;
  // Half a diagonal, and as far as a stone may lie outside of its own square.
  const far = reach + more + 0.71 * side + cell;
  for (let a = Math.floor((x - far) / side); a <= Math.floor((x + far) / side); a += 1)
    for (let b = Math.floor((z - far) / side); b <= Math.floor((z + far) / side); b += 1)
      if (Math.hypot((a + 0.5) * side - x, (b + 0.5) * side - z) < far) yield [a, b];
}

/** How wide a stone shows that is so far away from the eye, in meters, where the graphics card lets it grow. */
export const shownWidth = ({ scale, reach }: NearStone, away: number): number =>
  reach === undefined ? scale : scale * shownOf(reach, scale, away);

/** How far around a block its pieces lie, from its foot, in meters. */
const crumbsReach = (r: number): number => 1 + 2.6 * r;

export class NearStones {
  private readonly ground: StonyGround;
  private readonly fields: Noise;
  private readonly many: number;
  /** The same for small stones, which rivers leave where they grind large ones away. */
  private readonly manySmall: number;
  private readonly stray: number;
  private readonly smallSunk: readonly [number, number];
  private readonly slabs: number;
  private readonly layers: readonly Layer[];
  /** What lies in the squares that the eye has come close to, for each layer. */
  private lying: Map<number, Tile>[] = [];
  /** What `gather` needs for where the eye was last. Null until it has been low enough for stones. */
  spot: readonly [x: number, z: number, standing: boolean] | null = null;
  /** What the pictures still gather ahead of the eye, and for which place. */
  private ahead: { place: string; pieces: Generator<void> } | null = null;
  /** Where the eye was when far squares were forgotten the last time. */
  private kept: readonly [x: number, z: number] | null = null;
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
  /** How far the rows had come that need room, in steps of clearing. */
  private rooms = new Map<number, number>();

  constructor(ground: StonyGround) {
    this.ground = ground;
    this.fields = new Noise(ground.key, 'stones');
    this.many = stoniness(ground.footing);
    this.manySmall = stoniness(ground.footing, true);
    this.stray = strayStones(ground.footing);
    const inSand = smoothstep(0.3, 0.7, ground.footing.loose) * (1 - ground.footing.wet);
    this.smallSunk = [0, 1].map((i) =>
      lerp(PEBBLES_SUNK[i]!, PEBBLES_SUNK_IN_SAND[i]!, inSand),
    ) as [number, number];
    this.slabs = ground.outcrop ? looseSlabs(ground.footing) : 0;
    this.layers = [...TIERS, PEBBLES, ...(this.slabs > 0 ? [SLABS] : [])];
    this.carries = smoothstep(0.2, 1, ground.footing.windReach);
    this.forgetAll();
    for (const { x, z, size } of ground.blocks)
      if (size > CRUMBLES) note(this.fallenRock, { x, z, r: size / 2 }, 2 * crumbsReach(size / 2));
  }

  /**
   * Keeps stones out of the way of what stands in the town and of those who walk there, and out of
   * holes that were dug after the ground was made. `begins` says when each of them needs its ground.
   * Until then it is as open as any other.
   */
  avoid(
    placements: readonly Placement[],
    ways: readonly Stretch[],
    holes: readonly Circle[] = [],
    begins?: { placement: (row: number) => Start; way: (row: number) => Start },
  ): void {
    this.taken = new Map();
    this.standingRock = new Map();
    this.forgetAll();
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
   * Works out what lies around a place, piece by piece, so that pictures fit in between. The next
   * call of `around` near it then finds nearly everything done. `standing` is the same as there, and `more`
   * widens the circle by so many meters. A piece has so many squares `atOnce`. An eye that is still `high`
   * above the ground needs only the sizes that it comes to next.
   */
  *gather(
    x: number,
    z: number,
    standing = false,
    { more = standing ? STRAYS : 0, atOnce = TILES_AT_ONCE, high = 0 } = {},
  ): Generator<void> {
    let made = 0;
    for (const [tier, layer] of this.layers.entries()) {
      if ((layer === PEBBLES && !standing) || high > READY_FROM * layer.reach) continue;
      for (const [a, b] of tilesWithin(layer, x, z, more)) {
        if (this.lying[tier]!.has(tileKey(a, b))) continue;
        this.tileAt(tier, a, b);
        made += 1;
        if (made % atOnce === 0) yield;
      }
    }
    for (const block of this.blocksNear(x, z)) this.bodyOf(block);
  }

  /**
   * Gathers one more piece for the next calls of `around`, so that no single picture has to work out much. For
   * every picture of an eye that is so `high` above the ground.
   */
  ready(eyeX: number, eyeZ: number, high: number, standing: boolean): void {
    if (high > READY_BELOW) return;
    const isLow = high < BELOW;
    const [x, z] = [eyeX, eyeZ].map((at) => Math.round(at / STANDING_STEP) * STANDING_STEP);
    // An eye that comes down asks for one size after the other.
    const due = this.layers.filter(({ reach }) => high <= READY_FROM * reach).length;
    const place = `${x} ${z} ${isLow} ${standing} ${due}`;
    if (this.ahead?.place !== place) {
      this.forgetFar(x!, z!);
      const atOnce = isLow ? TILES_AHEAD : TILES_AT_ONCE;
      const pieces = this.gather(x!, z!, standing, { more: STRAYS + AHEAD, atOnce, high });
      this.ahead = { place, pieces };
    }
    this.ahead.pieces.next();
  }

  /**
   * The stones around an eye that is some meters above the ground, or null if they are the same as
   * at the last call. `within` is how far from the eye the blocks of the slopes are among them. On
   * `day`, those lie there that nobody has taken away yet, and `risen` says how far, from 0 to 1, the
   * things have come that rise while somebody looks.
   *
   * With `standing`, small stones are among them, and the graphics card lets each grow with its `reach`, see
   * `standing.ts`. So they come in their full size, and a little before they can be seen.
   */
  around(
    eyeX: number,
    eyeZ: number,
    high: number,
    day = Infinity,
    risen: (row: number) => number = () => 1,
    standing = false,
  ): { x: number; z: number; within: number; stones: NearStone[] } | null {
    const step = standing ? STANDING_STEP : STEP;
    const x = Math.round(eyeX / step) * step;
    const z = Math.round(eyeZ / step) * step;
    const isLow = high < BELOW;
    // From higher up than it can be seen, no layer has to be there yet. So they come one after the other.
    const layers = this.layers.map((layer) =>
      standing ? high < layer.reach + STANDING_STEP : layer !== PEBBLES,
    );
    const place = isLow ? `${x} ${z} ${standing} ${layers.join(' ')}` : 'high';
    const [from, to] = this.holds;
    const steps = (row: number): number =>
      Math.round(CLEARING_STEPS * Math.min(risen(row) / CLEARED_AT, 1));
    const isSame =
      day >= from &&
      (day < to || to === Infinity) &&
      [...this.rooms].every(([row, step]) => steps(row) === step);
    if (place === this.last && isSame) return null;
    this.last = place;
    this.holds = [-Infinity, Infinity];
    this.rooms = new Map();
    if (!isLow) return { x, z, within: 0, stones: [] };
    this.spot = [x, z, standing];
    this.forgetFar(x, z);
    const stones = this.blocksNear(x, z).map((block) => this.bodyOf(block));
    this.layers.forEach((layer, tier) => {
      if (!layers[tier]) return;
      const more = standing ? STRAYS : 0;
      const { reach } = layer;
      const least = layer === PEBBLES ? LEAST.pebble : LEAST.stone;
      for (const [a, b] of tilesWithin(layer, x, z, more))
        for (const stone of this.tileAt(tier, a, b).stones) {
          const [aside, along] = [stone.x - x, stone.z - z];
          const away = Math.sqrt(aside * aside + along * along);
          if (away >= reach + more) continue;
          // They come out of the ground bit by bit, so none appears at once.
          let scale = standing
            ? stone.scale
            : stone.scale * (1 - smoothstep(0.72, 1, away / reach));
          if (standing) {
            // How near the eye can come before the next step.
            const nearest = Math.max(away - STRAYS, 0);
            if (shownWidth(stone, nearest) < LEAST_SEEN * nearest) continue;
          }
          if (stone.until !== undefined) scale *= this.leftOn(day, stone.until);
          for (const row of stone.room ?? []) {
            const step = this.rooms.get(row) ?? steps(row);
            this.rooms.set(row, step);
            scale *= 1 - step / CLEARING_STEPS;
          }
          if (scale > least) stones.push(scale === stone.scale ? stone : { ...stone, scale });
        }
    });
    return { x, z, within: BODIES_WITHIN, stones };
  }

  /**
   * How much of a stone is left on a day, when it has to be gone on another one. Notes for which days
   * that holds.
   */
  private leftOn(day: number, until: number): number {
    const begins = until - CLEARING_DAYS;
    const [from, to] = this.holds;
    if (day < begins) this.holds = [from, Math.min(to, begins)];
    else if (day >= until) this.holds = [Math.max(from, until), to];
    // It goes bit by bit. A new picture of all of them every few days is enough for that.
    else this.holds = [Math.max(from, day - 4), Math.min(to, day + 4)];
    return 1 - smoothstep(begins, until, day);
  }

  private forgetAll(): void {
    this.lying = this.layers.map(() => new Map<number, Tile>());
    this.last = '';
    this.kept = null;
    this.ahead = null;
  }

  /** Lets go of what lies far behind, or a long way would fill the memory. */
  private forgetFar(x: number, z: number): void {
    const [farX, farZ] = [x - (this.kept?.[0] ?? x), z - (this.kept?.[1] ?? z)];
    if (this.kept && Math.hypot(farX, farZ) < FORGETS_EVERY) return;
    this.kept = [x, z];
    this.lying.forEach((tiles, tier) => {
      const { cell, reach } = this.layers[tier]!;
      const side = TILE * cell;
      for (const key of tiles.keys()) {
        const [a, b] = [Math.floor(key / 2 ** 21) - 2 ** 20, (key % 2 ** 21) - 2 ** 20];
        if (Math.hypot((a + 0.5) * side - x, (b + 0.5) * side - z) > FORGOTTEN * reach + side)
          tiles.delete(key);
      }
    });
  }

  private blocksNear(x: number, z: number): FallenBlock[] {
    return this.ground.blocks.filter(
      (block) => Math.hypot(block.x - x, block.z - z) < BODIES_WITHIN + 0.8 * block.size,
    );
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

  private tileAt(tier: number, a: number, b: number): Tile {
    const tiles = this.lying[tier]!;
    const key = tileKey(a, b);
    const known = tiles.get(key);
    if (known) return known;
    const cells: (NearStone | null)[] = [];
    for (let i = a * TILE; i < (a + 1) * TILE; i += 1)
      for (let k = b * TILE; k < (b + 1) * TILE; k += 1)
        cells.push(tier <= PEBBLE_TIER ? this.stoneAt(tier, i, k) : this.slabAt(i, k));
    const tile = { cells, stones: cells.filter((stone) => stone !== null) };
    tiles.set(key, tile);
    return tile;
  }

  private stoneIn(tier: number, i: number, k: number): NearStone | null {
    const { cells } = this.tileAt(tier, Math.floor(i / TILE), Math.floor(k / TILE));
    return cells[inTile(i) * TILE + inTile(k)]!;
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
    let most = sizesOf(tier).patchy * Math.max(stray, smoothstep(0.2, 0.6, land + 0.7 * patch));
    if (tier === PEBBLE_TIER && this.ground.outcrop) {
      // Crumbs lie all around a place where rock looks out of the ground. The same as in `middleOf`.
      const thin = this.ground.outcrop(x, z);
      const near = smoothstep(-0.42, -0.02, thin) * smoothstep(0.42, 0.05, thin);
      most = Math.max(most, PEBBLES_LIE.byRock * near * smoothstep(-0.5, 0.3, patch));
    }
    // A few lie nearly everywhere, and more in loose groups. Only what moves much sand or snow hides them, and
    // `stoniness` knows that.
    if (tier === PEBBLE_TIER) {
      const even = PEBBLES_LIE.everywhere * (1 - STRAYS_INSTEAD * Math.min(this.stray, 1));
      most = Math.max(
        even,
        most * smoothstep(-0.35, 0.35, patch),
        PEBBLES_LIE.inGroups * smoothstep(0, 0.6, patch + 0.4 * land),
      );
    }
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
    const { ground } = this;
    const many = tier === PEBBLE_TIER ? this.manySmall : this.many;
    const { cell, reach, from, to } = sizesOf(tier);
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
    const open = this.openUntil(x, z, 0.5 * scale);
    if (!open) return null;
    // Waves would carry it away.
    if (ground.aboveSea(x, z) < 0.4) return null;
    const y = ground.heightAt(x, z);
    const e = 0.5;
    const lies = restOn(
      [(ground.heightAt(x + e, z) - y) / e, (ground.heightAt(x, z + e) - y) / e],
      random,
      tier === PEBBLE_TIER ? this.smallSunk : SUNK,
    );
    if (!lies) return null;
    const { deep, heading, roll } = lies;
    const variant = random.integer(0, BOULDER_VARIANTS - 1);
    const chance = random.uniform();
    return {
      ...SCENERY,
      variant,
      x,
      y: y - deep * scale,
      z,
      heading,
      roll,
      scale,
      chance,
      reach,
      ...open,
    };
  }

  /** When people take away what lies there, or null where nothing has ever been left lying. */
  private openUntil(x: number, z: number, r: number): Pick<NearStone, 'until' | 'room'> | null {
    let until = Infinity;
    const room = new Set<number>();
    for (const { from = -Infinity, ...other } of noted(this.taken, x, z)) {
      if (Math.hypot(other.x - x, other.z - z) >= other.r + r) continue;
      if (typeof from === 'number') until = Math.min(until, from);
      else room.add(from.row);
    }
    if (until <= CLEARING_DAYS) return null;
    return { ...(until < Infinity && { until }), ...(room.size > 0 && { room: [...room] }) };
  }

  /**
   * A piece that broke off a plate of rock. Most lie along the edge of an outcrop, where nothing holds
   * the plate, and a few on it. They have the thickness that a map of the ground can only hint at.
   */
  private slabAt(i: number, k: number): NearStone | null {
    const { ground } = this;
    const { tier, cell, reach, from, to } = SLABS;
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
    const open = this.openUntil(x, z, 0.5 * scale);
    if (!open || ground.aboveSea(x, z) < 0.4) return null;
    const flat = random.between(...SLAB_FLAT) * Math.pow(scale, -0.35);
    return {
      ...{
        ...SCENERY,
        ...open,
        variant: random.integer(0, BOULDER_VARIANTS - 1),
        x,
        z,
        scale,
        flat,
        reach,
      },
      y: ground.heightAt(x, z) - 0.1 * scale * flat,
      heading: random.between(0, 2 * Math.PI),
      roll: random.between(-SLAB_LEANS, SLAB_LEANS),
      chance: random.uniform(),
    };
  }
}

const SCENERY = { kind: 'boulder', structure: null } as const;
