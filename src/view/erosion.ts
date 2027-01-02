/**
 * What ages of water, slides, and creeping soil make of a square of land.
 *
 * Water runs from each cell to its steepest lower neighbor and takes along what came from above. It cuts
 * the deeper, the more of it there is and the steeper it falls (the stream power law), solved from the
 * mouth upward in one go, as by Braun and Willett (2013), https://doi.org/10.1016/j.geomorph.2012.10.008.
 * So valleys join and lead to the sea, and between them stand ridges. Whatever is steeper than loose
 * rock holds slides down, and soil creeps from every edge.
 */

export interface Wear {
  /** How much water has run over this land, where 1 is a world with rain. */
  water: number;
  /** The slope that loose rock holds, in meters per meter. */
  slides: number;
  /** How far soil creeps in one step, from 0 to 1. It makes edges round. */
  creep: number;
  /** Share of a closed hollow that fills with what streams bring, in one step. */
  fills: number;
  /**
   * Share of what has been worn away that rises again in one step. Land that is lifted while it is cut
   * ends in ridges and valleys all over, and keeps its height as a whole.
   */
  rises: number;
  steps?: number;
}

/** Height of one bucket of the queue, in meters. */
const BUCKET = 0.05;
/** A filled hollow rises by so much from cell to cell toward its back, in meters. */
const LEAST_FALL = 0.002;
/** And by up to so many times more by chance. On a level floor, water would go straight on otherwise. */
const WANDERS = 60;
/** How much faster more water cuts, as a power of the area that it came from. */
const AREA_POWER = 0.45;
/** Meters cut for each step where one square kilometer drains over a slope of 1, before hard rock. */
const CUTS = 34;
/** Share by which hard rock slows a stream. */
const HARDER = 0.88;

export interface Worn {
  heights: Float32Array<ArrayBuffer>;
  /** Square meters from which water comes through each cell. */
  streams: Float32Array<ArrayBuffer>;
}

/**
 * Wears down a square of land of `cells` by `cells`, each `wide` meters. What is marked in `sea` stays, and so does
 * the border of the square. `walls` tells from 0 to 1 where hard rock stands. Streams cut it slowly, and no soil
 * creeps over its edge.
 */
export function wearDown(
  land: Float32Array,
  sea: Uint8Array,
  cells: number,
  wide: number,
  { water, slides, creep, fills, rises, steps = 8 }: Wear,
  walls?: Float32Array,
): Worn {
  const count = cells * cells;
  const heights = Float32Array.from(land);
  const streams = new Float32Array(count).fill(wide * wide);
  const flow = new Flow(cells);
  const chance = new Float32Array(count);
  for (let i = 0; i < count; i += 1) chance[i] = ((Math.imul(i, 2654435761) >>> 8) % 1024) / 1024;
  const before = new Float32Array(count);
  const holds = holding(land, cells, wide, slides);
  for (let step = 0; step < steps; step += 1) {
    if (step > 0)
      for (let i = 0; i < count; i += 1)
        heights[i] = heights[i]! + rises * (land[i]! - heights[i]!);
    if (water > 0) {
      flow.run(heights, sea, wide, chance, step);
      const { order, next } = flow;
      streams.fill(wide * wide);
      for (let i = count - 1; i >= 0; i -= 1) {
        const at = order[i]!;
        const to = next[at]!;
        if (to !== at) streams[to] = streams[to]! + streams[at]!;
      }
      for (let i = 0; i < count; i += 1) {
        const at = order[i]!;
        const to = next[at]!;
        if (to === at) continue;
        const [own, below] = [heights[at]!, heights[to]!];
        if (own <= below) {
          heights[at] = own + fills * (below + LEAST_FALL - own);
          continue;
        }
        const across = at - to === 1 || to - at === 1 || Math.abs(at - to) === cells;
        const away = across ? wide : wide * Math.SQRT2;
        const gives = soft(own) * (walls ? 1 - HARDER * walls[at]! : 1);
        const cut = ((water * CUTS) / away) * Math.pow(streams[at]! * 1e-6, AREA_POWER) * gives;
        heights[at] = (own + cut * below) / (1 + cut);
      }
    }
    for (let round = 0; round < 4; round += 1) slide(heights, sea, cells, holds, round);
    if (creep > 0) {
      before.set(heights);
      for (let row = 1; row < cells - 1; row += 1)
        for (let i = row * cells + 1; i < (row + 1) * cells - 1; i += 1) {
          if (sea[i]) continue;
          const around =
            (before[i - 1]! + before[i + 1]! + before[i - cells]! + before[i + cells]!) / 4;
          // A stream washes away what creeps into it.
          const keeps = streams[i]! > 2e5 ? 0.3 : 1;
          const loose = walls ? 1 - walls[i]! : 1;
          heights[i] = before[i]! + creep * 0.3 * keeps * loose * (around - before[i]!);
        }
    }
  }
  return { heights, streams };
}

/**
 * The step from a cell to the next that holds, in meters. Where the land began as a wall, its rock is hard and
 * it stays one.
 */
function holding(land: Float32Array, cells: number, wide: number, slides: number): Float32Array {
  const holds = new Float32Array(cells * cells).fill(slides * wide);
  for (let row = 1; row < cells - 1; row += 1)
    for (let i = row * cells + 1; i < (row + 1) * cells - 1; i += 1) {
      const steep =
        Math.hypot(land[i + 1]! - land[i - 1]!, land[i + cells]! - land[i - cells]!) / 2;
      holds[i] = Math.max(holds[i]!, 1.15 * steep);
    }
  return holds;
}

/** How easily rock gives way, by its height: hard and soft layers lie one on the other. */
function soft(height: number): number {
  const layer = Math.sin(height / 11) + 0.6 * Math.sin(height / 29 + 1.3);
  return 1 + 0.45 * layer;
}

/** Lets whatever is steeper than it holds slide down to the next cell. */
function slide(
  heights: Float32Array,
  sea: Uint8Array,
  cells: number,
  holds: Float32Array,
  round: number,
): void {
  const pair = (a: number, b: number): void => {
    const over = heights[a]! - heights[b]!;
    const much = Math.abs(over) - holds[a]!;
    if (much <= 0 || sea[a] || sea[b]) return;
    const moved = Math.sign(over) * much * 0.4;
    heights[a] = heights[a]! - moved;
    heights[b] = heights[b]! + moved;
  };
  // Each round goes the other way, so that nothing wanders to one side.
  const turn = round % 2 === 1;
  for (let j = 1; j < cells - 2; j += 1)
    for (let k = 1; k < cells - 2; k += 1) {
      const row = turn ? cells - 2 - j : j;
      const at = row * cells + (turn ? cells - 2 - k : k);
      pair(at, at + 1);
      pair(at, at + cells);
    }
}

/** Finds which way water runs, also out of hollows, by flooding the land from its mouths upward. */
class Flow {
  /** All cells, each after the one that its water runs to. */
  readonly order: Int32Array;
  /** The cell that water runs to next. A mouth is its own. */
  readonly next: Int32Array;
  private readonly filled: Float32Array;
  private readonly state: Uint8Array;
  private readonly behind: Int32Array;
  private first = new Int32Array(0);
  private readonly cells: number;

  constructor(cells: number) {
    this.cells = cells;
    const count = cells * cells;
    this.order = new Int32Array(count);
    this.next = new Int32Array(count);
    this.filled = new Float32Array(count);
    this.state = new Uint8Array(count);
    this.behind = new Int32Array(count);
  }

  run(
    heights: Float32Array,
    sea: Uint8Array,
    wide: number,
    chance: Float32Array,
    turn: number,
  ): void {
    const { cells, order, next, filled, state, behind } = this;
    const count = cells * cells;
    let [low, high] = [Infinity, -Infinity];
    for (const height of heights) {
      if (height < low) low = height;
      if (height > high) high = height;
    }
    const buckets = Math.ceil((high - low) / BUCKET) + 64;
    if (this.first.length < buckets) this.first = new Int32Array(buckets);
    const { first } = this;
    first.fill(-1);
    state.fill(0);
    const push = (at: number, level: number): void => {
      const bucket = Math.min(buckets - 1, Math.floor((level - low) / BUCKET));
      filled[at] = level;
      state[at] = 1;
      behind[at] = first[bucket]!;
      first[bucket] = at;
    };
    for (let at = 0; at < count; at += 1) {
      const column = at % cells;
      if (sea[at] || column === 0 || column === cells - 1 || at < cells || at >= count - cells) {
        next[at] = at;
        push(at, heights[at]!);
      }
    }
    const beside = [1, -1, cells, -cells, cells + 1, cells - 1, 1 - cells, -1 - cells];
    let done = 0;
    for (let bucket = 0; bucket < buckets; bucket += 1)
      for (let at = first[bucket]!; at >= 0; at = first[bucket]!) {
        first[bucket] = behind[at]!;
        state[at] = 2;
        order[done] = at;
        done += 1;
        const own = filled[at]!;
        const column = at % cells;
        const isInside = column > 0 && column < cells - 1 && at >= cells && at < count - cells;
        let steepest = -Infinity;
        const isMouth = next[at] === at && (!isInside || sea[at] === 1);
        for (let k = 0; k < 8; k += 1) {
          const there = at + beside[k]!;
          if (!isInside && (there < 0 || there >= count || Math.abs((there % cells) - column) > 1))
            continue;
          const luck = chance[(at + turn * 7919 + k * 31) % count]!;
          if (state[there] === 0)
            push(there, Math.max(heights[there]!, own + LEAST_FALL * (1 + WANDERS * luck)));
          else if (!isMouth && state[there] === 2) {
            // By chance each way is easier or harder, or all valleys would run in eight directions.
            const away = (k < 4 ? 1 : Math.SQRT2) * (0.6 + 0.8 * luck);
            const falls = (own - filled[there]!) / (away * wide);
            if (falls > steepest) {
              steepest = falls;
              next[at] = there;
            }
          }
        }
      }
  }
}
