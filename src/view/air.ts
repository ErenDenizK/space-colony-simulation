/**
 * How light travels through a planet's air, worked out once per planet.
 *
 * Three small tables hold what every pixel then looks up: how much starlight
 * reaches a height, how much light arrives after many bounces, and how bright
 * the whole sky is. The method follows Hillaire 2020, "A Scalable and
 * Production Ready Sky and Atmosphere Rendering Technique".
 */

import type { Look } from './look.ts';

export interface AirTable {
  width: number;
  height: number;
  /** Red, green, blue, and one unused value per cell. */
  data: Float32Array;
}

export interface AirTables {
  /** Share of starlight left, by height (rows) and star angle (columns). */
  transmittance: AirTable;
  /** Light from all directions after many bounces, per unit of starlight, over the planet's land. */
  scatter: AirTable;
  /** The same over ground that sends nothing back, as the open sea nearly does. */
  scatterOverDark: AirTable;
  /** Light from the whole sky on level ground, per unit of starlight. */
  sky: AirTable;
}

/** Lowest star height, as a sine, that the scatter and sky tables cover. */
export const LOWEST_SINE = -0.5;

type Triple = [number, number, number];

/** The air of one look, prepared for quick sampling. */
class AirModel {
  readonly bottom: number;
  readonly top: number;
  readonly look: Look;
  /** Filled by `sample`. */
  readonly lost: Triple = [0, 0, 0];
  readonly gasShare: Triple = [0, 0, 0];
  readonly hazeShare: Triple = [0, 0, 0];

  constructor(look: Look) {
    this.look = look;
    this.bottom = look.radius;
    this.top = look.radius + look.airTop;
  }

  /** Extinction and scattering per meter at a height above the ground. */
  sample(height: number): void {
    const { gas, haze } = this.look;
    const h = Math.max(height, 0);
    const g = Math.exp(-h / gas.scaleHeight);
    const d = Math.exp(-h / haze.scaleHeight);
    for (let i = 0; i < 3; i += 1) {
      this.gasShare[i] = gas.extinction[i]! * g;
      this.hazeShare[i] = haze.extinction[i]! * d * haze.albedo[i]!;
      this.lost[i] = gas.extinction[i]! * g + haze.extinction[i]! * d;
    }
  }

  /** Distance to the top of the air. */
  exit(r: number, mu: number): number {
    return -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + this.top * this.top));
  }

  /** Distance to the ground, or -1 when the ray misses it. */
  landing(r: number, mu: number): number {
    const inside = r * r * (mu * mu - 1) + this.bottom * this.bottom;
    if (mu >= 0 || inside < 0) return -1;
    return Math.max(0, -r * mu - Math.sqrt(inside));
  }
}

const T_WIDTH = 160;
const T_HEIGHT = 48;

function transmittanceTable(model: AirModel): AirTable {
  const data = new Float32Array(T_WIDTH * T_HEIGHT * 4);
  const { bottom, top } = model;
  const horizon = Math.sqrt(top * top - bottom * bottom);
  for (let y = 0; y < T_HEIGHT; y += 1) {
    const rho = (horizon * y) / (T_HEIGHT - 1);
    const r = Math.sqrt(rho * rho + bottom * bottom);
    for (let x = 0; x < T_WIDTH; x += 1) {
      const nearest = top - r;
      const farthest = rho + horizon;
      const d = nearest + ((farthest - nearest) * x) / (T_WIDTH - 1);
      const mu =
        d < 1e-6
          ? 1
          : Math.min(1, Math.max(-1, (horizon * horizon - rho * rho - d * d) / (2 * r * d)));
      const depth: Triple = [0, 0, 0];
      const steps = 48;
      for (let i = 0; i < steps; i += 1) {
        const t = (d * (i + 0.5)) / steps;
        const height = Math.sqrt(r * r + t * t + 2 * r * mu * t) - bottom;
        model.sample(height);
        for (let c = 0; c < 3; c += 1) depth[c]! += (model.lost[c]! * d) / steps;
      }
      const at = (y * T_WIDTH + x) * 4;
      for (let c = 0; c < 3; c += 1) data[at + c] = Math.exp(-depth[c]!);
      data[at + 3] = 1;
    }
  }
  return { width: T_WIDTH, height: T_HEIGHT, data };
}

/** Reads the transmittance table the same way as the shader does. */
function starlightAt(model: AirModel, table: AirTable, r: number, mu: number, out: Triple): void {
  const { bottom, top } = model;
  const rr = Math.min(Math.max(r, bottom), top);
  const rho = Math.sqrt(Math.max(0, rr * rr - bottom * bottom));
  const horizon = Math.sqrt(top * top - bottom * bottom);
  // Below the horizon the planet itself is in the way.
  const edge = -Math.sqrt(Math.max(0, 1 - (bottom * bottom) / (rr * rr)));
  const clear = Math.min(1, Math.max(0, (mu - edge) / 0.02 + 0.5));
  if (clear <= 0) {
    out[0] = out[1] = out[2] = 0;
    return;
  }
  const d = model.exit(rr, Math.max(mu, edge));
  const nearest = top - rr;
  const farthest = rho + horizon;
  const x = Math.min(1, Math.max(0, (d - nearest) / Math.max(farthest - nearest, 1e-6)));
  const y = rho / horizon;
  const fx = x * (T_WIDTH - 1);
  const fy = y * (T_HEIGHT - 1);
  const x0 = Math.min(T_WIDTH - 2, Math.floor(fx));
  const y0 = Math.min(T_HEIGHT - 2, Math.floor(fy));
  const wx = fx - x0;
  const wy = fy - y0;
  for (let c = 0; c < 3; c += 1) {
    const at = (yy: number, xx: number): number => table.data[(yy * T_WIDTH + xx) * 4 + c]!;
    const low = at(y0, x0) * (1 - wx) + at(y0, x0 + 1) * wx;
    const high = at(y0 + 1, x0) * (1 - wx) + at(y0 + 1, x0 + 1) * wx;
    out[c] = (low * (1 - wy) + high * wy) * clear;
  }
}

const S_WIDTH = 32;
const S_HEIGHT = 20;

/**
 * The share of light without a direction that survives a bounce at the sampled height. Light that
 * haze throws straight on has not been turned at all, so it counts neither as scattered nor as
 * lost. Counted as lost, it would leave thick haze dark, and the gas below would shine through.
 */
function turned(model: AirModel, channel: number): number {
  const haze = model.look.haze;
  const straight = model.hazeShare[channel]! * haze.forward[channel]! * 0.75;
  const scattered = model.gasShare[channel]! + model.hazeShare[channel]!;
  return (scattered - straight) / Math.max(model.lost[channel]! - straight, 1e-12);
}

/** How a cell of the scatter table is lit: by the star at once, and by every other cell. */
interface Exchange {
  /** Light after the first bounce, three channels per cell. */
  first: Float32Array;
  /** Share of each cell's light that arrives, one square table per channel. */
  shares: readonly [Float32Array, Float32Array, Float32Array];
}

function noExchange(cells: number): Exchange {
  const share = (): Float32Array => new Float32Array(cells * CELLS);
  return { first: new Float32Array(cells * 3), shares: [share(), share(), share()] };
}

const CELLS = S_WIDTH * S_HEIGHT;
const S_DIRECTIONS = 40;
const S_STEPS = 16;

/**
 * Walks the air once around every cell, and notes from where its light comes: over the planet's
 * land, and over ground that sends nothing back.
 *
 * `level` asks for the light on level ground instead, for the lowest row only.
 */
function exchange(
  model: AirModel,
  transmittance: AirTable,
  level: boolean,
): { overLand: Exchange; overDark: Exchange } {
  const { bottom, top } = model;
  const cells = level ? S_WIDTH : CELLS;
  const overLand = noExchange(cells);
  // Level ground gets its light from above, so what it sends back does not count there.
  const overDark = level ? overLand : noExchange(cells);
  const all = level ? [overLand] : [overLand, overDark];
  const { first, shares } = overLand;
  const ground = level ? undefined : exchange(model, transmittance, true).overLand;
  const light: Triple = [0, 0, 0];
  const through: Triple = [1, 1, 1];
  const columnOf = (sine: number): number =>
    Math.min(1, Math.max(0, (sine - LOWEST_SINE) / (1 - LOWEST_SINE))) * (S_WIDTH - 1);
  for (let cell = 0; cell < cells; cell += 1) {
    const r =
      bottom + (top - bottom) * Math.pow(Math.floor(cell / S_WIDTH) / (S_HEIGHT - 1), 2) + 1;
    const sine = LOWEST_SINE + ((1 - LOWEST_SINE) * (cell % S_WIDTH)) / (S_WIDTH - 1);
    const flat = Math.sqrt(1 - sine * sine);
    for (let k = 0; k < S_DIRECTIONS; k += 1) {
      const spread = (k + 0.5) / S_DIRECTIONS;
      const mu = level ? Math.sqrt(spread) : 1 - 2 * spread;
      const angle = k * 2.399963229728653;
      const side = Math.sqrt(1 - mu * mu);
      // The star lies in the x-y plane.
      const dx = side * Math.cos(angle);
      const dz = side * Math.sin(angle);
      const landing = level ? -1 : model.landing(r, mu);
      const reach = landing >= 0 ? landing : model.exit(r, mu);
      const weight = (level ? Math.PI : 1) / S_DIRECTIONS;
      through.fill(1);
      let before = 0;
      for (let i = 0; i < S_STEPS; i += 1) {
        const end = reach * Math.pow((i + 1) / S_STEPS, 1.7);
        const dt = end - before;
        const t = before + dt * 0.5;
        before = end;
        const py = r + mu * t;
        const pr = Math.sqrt(dx * t * dx * t + py * py + dz * t * dz * t);
        const starSine = (dx * t * flat + py * sine) / pr;
        model.sample(pr - bottom);
        starlightAt(model, transmittance, pr, starSine, light);
        const fx = columnOf(starSine);
        const fy =
          Math.sqrt(Math.min(1, Math.max(0, (pr - bottom) / (top - bottom)))) * (S_HEIGHT - 1);
        const x0 = Math.min(S_WIDTH - 2, Math.floor(fx));
        const y0 = Math.min(S_HEIGHT - 2, Math.floor(fy));
        const wx = fx - x0;
        const wy = fy - y0;
        const from = cell * CELLS + y0 * S_WIDTH + x0;
        for (let c = 0; c < 3; c += 1) {
          const kept = Math.exp(-model.lost[c]! * dt);
          const sent = turned(model, c) * (1 - kept) * through[c]! * weight;
          through[c]! *= kept;
          for (const one of all) {
            one.first[cell * 3 + c]! += (sent * light[c]!) / (4 * Math.PI);
            const share = one.shares[c]!;
            share[from]! += sent * (1 - wx) * (1 - wy);
            share[from + 1]! += sent * wx * (1 - wy);
            share[from + S_WIDTH]! += sent * (1 - wx) * wy;
            share[from + S_WIDTH + 1]! += sent * wx * wy;
          }
        }
      }
      if (!ground || landing < 0) continue;
      const py = r + mu * reach;
      const pr = Math.sqrt(dx * reach * dx * reach + py * py + dz * reach * dz * reach);
      const starSine = (dx * reach * flat + py * sine) / pr;
      const column = Math.round(columnOf(starSine));
      starlightAt(model, transmittance, bottom + 1, starSine, light);
      for (let c = 0; c < 3; c += 1) {
        const sent = (through[c]! * model.look.ground.plain[c]! * weight) / Math.PI;
        const direct = light[c]! * Math.max(0, starSine);
        first[cell * 3 + c]! += sent * (direct + ground.first[column * 3 + c]!);
        const share = shares[c]!;
        const lit = ground.shares[c]!;
        for (let n = 0; n < CELLS; n += 1)
          share[cell * CELLS + n]! += sent * lit[column * CELLS + n]!;
      }
    }
  }
  return { overLand, overDark };
}

/** Rounds after which even thick air has settled. Thin air needs three or four. */
const MOST_ROUNDS = 40;
/** The light has settled when no cell changes by more than this share. */
const SETTLED = 0.003;

/**
 * Light from two or more bounces, assumed equal from all directions.
 *
 * Hillaire adds up the further bounces as if all air were as bright as the air around a place. Deep
 * under thick smog light comes from above, and that guess left the air near Titan's ground two to
 * five times too dark: the sky was darker than the land. Here the cells light each other until
 * nothing changes. On Titan this agrees with a Monte Carlo of the same air to about a tenth in red
 * and green. The little blue that gets down there comes out up to a fifth too bright.
 */
function scatterTable({ first, shares }: Exchange): AirTable {
  const data = new Float32Array(CELLS * 4).fill(1);
  for (let c = 0; c < 3; c += 1) {
    const share = shares[c]!;
    const light = new Float32Array(CELLS);
    for (let cell = 0; cell < CELLS; cell += 1) {
      let again = 0;
      for (let n = 0; n < CELLS; n += 1) again += share[cell * CELLS + n]!;
      // Hillaire's guess is a good place to begin.
      light[cell] = first[cell * 3 + c]! / (1 - Math.min(again, 0.985));
    }
    for (let round = 0; round < MOST_ROUNDS; round += 1) {
      let change = 0;
      // Light comes from above, so the highest cells go first.
      for (let cell = CELLS - 1; cell >= 0; cell -= 1) {
        const row = cell * CELLS;
        let sum = first[cell * 3 + c]!;
        for (let n = 0; n < CELLS; n += 1) sum += share[row + n]! * light[n]!;
        change = Math.max(change, Math.abs(sum - light[cell]!) / Math.max(sum, 1e-9));
        light[cell] = sum;
      }
      if (change < SETTLED) break;
    }
    for (let cell = 0; cell < CELLS; cell += 1) data[cell * 4 + c] = light[cell]!;
  }
  return { width: S_WIDTH, height: S_HEIGHT, data };
}

function readScatter(model: AirModel, table: AirTable, r: number, sine: number, out: Triple): void {
  const fx = Math.min(1, Math.max(0, (sine - LOWEST_SINE) / (1 - LOWEST_SINE))) * (S_WIDTH - 1);
  const span = Math.min(1, Math.max(0, (r - model.bottom) / (model.top - model.bottom)));
  const fy = Math.sqrt(span) * (S_HEIGHT - 1);
  const x0 = Math.min(S_WIDTH - 2, Math.floor(fx));
  const y0 = Math.min(S_HEIGHT - 2, Math.floor(fy));
  const wx = fx - x0;
  const wy = fy - y0;
  for (let c = 0; c < 3; c += 1) {
    const at = (yy: number, xx: number): number => table.data[(yy * S_WIDTH + xx) * 4 + c]!;
    const low = at(y0, x0) * (1 - wx) + at(y0, x0 + 1) * wx;
    const high = at(y0 + 1, x0) * (1 - wx) + at(y0 + 1, x0 + 1) * wx;
    out[c] = low * (1 - wy) + high * wy;
  }
}

function hazePhase(forward: number, cosine: number): number {
  const lobe = (g: number): number =>
    (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g - 2 * g * cosine, 1.5));
  return 0.82 * lobe(forward) + 0.18 * lobe(-0.25);
}

const K_WIDTH = 48;
const K_HEIGHT = 8;

/** Light from the whole upper half of the sky on level ground. */
function skyTable(model: AirModel, transmittance: AirTable, scatter: AirTable): AirTable {
  const data = new Float32Array(K_WIDTH * K_HEIGHT * 4);
  const { bottom, top, look } = model;
  const directions = 48;
  const steps = 16;
  const light: Triple = [0, 0, 0];
  const many: Triple = [0, 0, 0];
  for (let y = 0; y < K_HEIGHT; y += 1) {
    const r = bottom + (top - bottom) * Math.pow(y / (K_HEIGHT - 1), 2) * 0.6 + 1;
    for (let x = 0; x < K_WIDTH; x += 1) {
      const sine = LOWEST_SINE + ((1 - LOWEST_SINE) * x) / (K_WIDTH - 1);
      const flat = Math.sqrt(1 - sine * sine);
      const total: Triple = [0, 0, 0];
      for (let k = 0; k < directions; k += 1) {
        // Directions are spread by their share of light on level ground.
        const mu = Math.sqrt((k + 0.5) / directions);
        const angle = k * 2.399963229728653;
        const side = Math.sqrt(1 - mu * mu);
        const dx = side * Math.cos(angle);
        const dz = side * Math.sin(angle);
        const cosine = dx * flat + mu * sine;
        const reach = model.exit(r, mu);
        const through: Triple = [1, 1, 1];
        let before = 0;
        for (let i = 0; i < steps; i += 1) {
          const end = reach * Math.pow((i + 1) / steps, 1.7);
          const dt = end - before;
          const t = before + dt * 0.5;
          before = end;
          const py = r + mu * t;
          const px = dx * t;
          const pz = dz * t;
          const pr = Math.sqrt(px * px + py * py + pz * pz);
          const starSine = (px * flat + py * sine) / pr;
          model.sample(pr - bottom);
          starlightAt(model, transmittance, pr, starSine, light);
          readScatter(model, scatter, pr, starSine, many);
          const gasPhase = (3 / (16 * Math.PI)) * (1 + cosine * cosine);
          for (let c = 0; c < 3; c += 1) {
            const lost = Math.max(model.lost[c]!, 1e-12);
            const once =
              light[c]! *
              (model.gasShare[c]! * gasPhase +
                model.hazeShare[c]! * hazePhase(look.haze.forward[c]!, cosine));
            const often = many[c]! * turned(model, c) * lost;
            const kept = Math.exp(-lost * dt);
            total[c]! += (((once + often) * (1 - kept)) / lost) * through[c]!;
            through[c]! *= kept;
          }
        }
      }
      const at = (y * K_WIDTH + x) * 4;
      for (let c = 0; c < 3; c += 1) data[at + c] = (total[c]! * Math.PI) / directions;
      data[at + 3] = 1;
    }
  }
  return { width: K_WIDTH, height: K_HEIGHT, data };
}

/** Where each table lies in the one texture that holds them all. Rows are counted from below, and columns from the left. */
export const AIR_TABLES = {
  width: T_WIDTH,
  height: T_HEIGHT + S_HEIGHT + K_HEIGHT,
  places: {
    transmittance: { width: T_WIDTH, height: T_HEIGHT, row: 0, column: 0 },
    scatter: { width: S_WIDTH, height: S_HEIGHT, row: T_HEIGHT, column: 0 },
    scatterOverDark: { width: S_WIDTH, height: S_HEIGHT, row: T_HEIGHT, column: S_WIDTH },
    sky: { width: K_WIDTH, height: K_HEIGHT, row: T_HEIGHT + S_HEIGHT, column: 0 },
  },
} as const;

export function buildAirTables(look: Look): AirTables {
  const model = new AirModel(look);
  const transmittance = transmittanceTable(model);
  const { overLand, overDark } = exchange(model, transmittance, false);
  const scatter = scatterTable(overLand);
  return {
    transmittance,
    scatter,
    scatterOverDark: scatterTable(overDark),
    sky: skyTable(model, transmittance, scatter),
  };
}

/** Starlight and skylight at the settlement, for choosing an exposure. */
export function lightAtSite(
  look: Look,
  tables: AirTables,
  height: number,
  sine: number,
): { direct: Triple; sky: Triple } {
  const model = new AirModel(look);
  const direct: Triple = [0, 0, 0];
  starlightAt(model, tables.transmittance, model.bottom + height, sine, direct);
  const fx = Math.min(1, Math.max(0, (sine - LOWEST_SINE) / (1 - LOWEST_SINE))) * (K_WIDTH - 1);
  const x0 = Math.min(K_WIDTH - 2, Math.floor(fx));
  const w = fx - x0;
  const sky: Triple = [0, 0, 0];
  for (let c = 0; c < 3; c += 1) {
    sky[c] = tables.sky.data[x0 * 4 + c]! * (1 - w) + tables.sky.data[(x0 + 1) * 4 + c]! * w;
  }
  return { direct, sky };
}
