/**
 * The air of a very small planet.
 *
 * The large picture works its air out in tables that take a tenth of a second (`view/air.ts`). Here
 * the same gas and haze lie in a few shells, and every ray crosses each shell once. Light that was
 * turned aside more than once goes up and down only, as in a flat layer (Eddington's approximation).
 * That is exact enough for a disc of eighty pixels, and it takes about a millisecond.
 *
 * Seen from far away all sight lines are parallel. So the light of the air depends on two numbers
 * alone: how far from the middle of the disc one looks, and how high the star stands there.
 */

import { clamp, lerp } from '../../core/math.ts';
import { pressed, type Look, type Rgb } from '../../view/look.ts';

/** Heights of the star for which light is worked out, as sines from -1 to 1. */
export const SINES = 64;
/** A star that stands lower than this lights nothing. */
const NIGHT_SINE = -0.55;
const NIGHT_COLUMN = (NIGHT_SINE * 0.5 + 0.5) * (SINES - 1);
/** Shells of air. They grow with height, because air thins out. */
const SHELLS = 9;
/** Sight lines from the edge of the disc to its middle, and beside the disc from the ground up. */
const VIEWS = 10;
const RIMS = 8;
/** Steps along a ray of the star. */
const STEPS = 10;
/** Beside the disc, air is drawn as far out as it stops this share of the light that crosses it. */
const LEAST_SEEN = 0.12;
/** The widest rim, in radii of the planet. Thick haze would leave too little room for the rest. */
const WIDEST_RIM = 0.3;

/** Where a height of the star stands among the columns of a table. */
export function columnOf(sine: number): number {
  return clamp(sine * 0.5 + 0.5, 0, 1) * (SINES - 1);
}

function sineOf(column: number): number {
  return (2 * column) / (SINES - 1) - 1;
}

/** Row of a sight line that meets the ground at an angle with this sine. Most rows lie at the edge. */
export function viewRowOf(sine: number): number {
  return Math.sqrt(clamp(sine, 0, 1)) * (VIEWS - 1);
}

/** Ways of sight lines through the shells, and what each part of them turns aside. */
export interface Ways {
  rows: number;
  /** Shell of each part, in the order in which light on its way to the eye leaves them last. */
  shell: Int8Array;
  /** Along a part, the sine of the star is `share` of that at the foot, plus `ahead` times the phase. */
  share: Float32Array;
  ahead: Float32Array;
  parts: number;
  /** Light that a part sends on, for gas, for haze, and for light from all sides. Three channels each. */
  gas: Float32Array;
  haze: Float32Array;
  many: Float32Array;
  /** Share of the light from behind the air that gets through a row, in three channels. */
  kept: Float32Array;
}

/** Share of the light from behind the air that gets through it, for a row between two others. */
export function keptIn({ kept, rows }: Ways, row: number, channel: number): number {
  const low = Math.min(row | 0, rows - 2);
  return lerp(kept[low * 3 + channel]!, kept[(low + 1) * 3 + channel]!, row - low);
}

/** What the air adds to a picture at one hour: a row for each sight line, a column for each sine. */
export type Glow = Float32Array;

export class GlobeAir {
  /** False where nothing of the air could be seen. */
  readonly isSeen: boolean;
  /** Width of the rim in radii of the planet. */
  readonly rim: number;
  /** Share of starlight that reaches the ground, and light from the whole sky there, by sine. */
  readonly direct = new Float32Array(SINES * 3);
  readonly sky = new Float32Array(SINES * 3);
  /** The same for the tops of clouds. */
  readonly directOnClouds = new Float32Array(SINES * 3);
  readonly skyOnClouds = new Float32Array(SINES * 3);
  readonly overGround: Ways;
  readonly overClouds: Ways;
  readonly beside: Ways;

  private readonly look: Look;
  /** Borders of the shells, and the sum of gas and haze in each, for a way straight up. */
  private readonly borders: Float64Array;
  /** Starlight in the middle of each shell, and light from all sides there. */
  private readonly starlight = new Float32Array(SHELLS * SINES * 3);
  private readonly around = new Float32Array(SHELLS * SINES * 3);

  constructor(whole: Look) {
    const look = { ...whole, haze: pressed(whole.haze, whole.hazeInSpace) };
    this.look = look;
    const { gas, haze, radius } = look;
    const depth = Math.max(
      ...[0, 1, 2].map(
        (c) => gas.extinction[c]! * gas.scaleHeight + haze.extinction[c]! * haze.scaleHeight,
      ),
    );
    this.isSeen = depth > 2e-4;
    this.borders = Float64Array.from(
      { length: SHELLS + 1 },
      (_, i) => look.airTop * Math.pow(i / SHELLS, 1.8),
    );
    this.rim = this.isSeen ? this.rimOf() : 0;
    if (this.isSeen) this.lightShells();
    const cloudHeight = 0.5 * (look.cloud.base + look.cloud.top);
    const cloudShell = Math.max(this.borders.findIndex((border) => border > cloudHeight) - 1, 0);
    this.fillLight(0, this.direct, this.sky);
    this.fillLight(cloudShell, this.directOnClouds, this.skyOnClouds);
    const views = Array.from({ length: VIEWS }, (_, i) => Math.max((i / (VIEWS - 1)) ** 2, 0.004));
    this.overGround = this.waysFrom(views, 0);
    this.overClouds = this.waysFrom(views, cloudShell);
    this.beside = this.waysBeside(
      Array.from({ length: RIMS }, (_, i) => radius * (1 + (this.rim * i) / (RIMS - 1))),
    );
  }

  /** Row of a sight line that passes the planet at a distance from its middle, in radii. */
  rimRowOf(distance: number): number {
    return this.rim > 0 ? clamp((distance - 1) / this.rim, 0, 1) * (RIMS - 1) : 0;
  }

  /**
   * Light that the air sends to the eye. `phase` is the cosine of the angle between the way to the
   * eye and the way to the star. It is the same everywhere in the picture. `light` is that of the
   * star before it meets the air.
   */
  glowOf(ways: Ways, phase: number, light: Rgb): Glow {
    const glow = new Float32Array(ways.rows * SINES * 3);
    if (!this.isSeen) return glow;
    const { starlight, around, look } = this;
    // Light that goes on almost straight passes the planet and reaches an eye before the star.
    const phaseGas = (3 / (16 * Math.PI)) * (1 + phase * phase);
    const phaseHaze = look.haze.forward.map((forward) => hazePhase(forward, -phase));
    const { parts, shell, share, ahead, gas, haze, many } = ways;
    for (let part = 0; part < shell.length; part += 1) {
      if (shell[part]! < 0) continue;
      // Along a part, the star stands a little higher or lower than at the foot of the line. From
      // one column of the glow to the next, the place in the tables of light moves on evenly.
      const step = share[part]!;
      const start = (phase * ahead[part]! - step + 1) * 0.5 * (SINES - 1);
      const from = shell[part]! * SINES * 3;
      const row = Math.floor(part / parts) * SINES * 3;
      for (let c = 0; c < 3; c += 1) {
        const once =
          light[c]! * (gas[part * 3 + c]! * phaseGas + haze[part * 3 + c]! * phaseHaze[c]!);
        const often = light[c]! * many[part * 3 + c]!;
        const first = Math.max(Math.ceil((NIGHT_COLUMN - start) / step), 0);
        for (let i = first; i < SINES; i += 1) {
          const at = Math.min(start + step * i, SINES - 1.001);
          const low = at | 0;
          const w = at - low;
          const place = from + low * 3 + c;
          glow[row + i * 3 + c]! +=
            (once * starlight[place]! + often * around[place]!) * (1 - w) +
            (once * starlight[place + 3]! + often * around[place + 3]!) * w;
        }
      }
    }
    return glow;
  }

  /** Height, in radii, above which nobody would notice the air beside the planet. */
  private rimOf(): number {
    const { gas, haze, radius } = this.look;
    let rim = 0;
    for (const { extinction, scaleHeight } of [gas, haze]) {
      // The way through air that thins out evenly, for a ray that just touches the ground.
      const across = Math.max(...extinction) * Math.sqrt(2 * Math.PI * radius * scaleHeight);
      rim = Math.max(rim, (scaleHeight / radius) * Math.log(Math.max(across / LEAST_SEEN, 1)));
    }
    return Math.min(rim, WIDEST_RIM);
  }

  /** Gas and haze between two heights, straight up. */
  private between(low: number, high: number): [gas: number, haze: number] {
    const inside = (scale: number): number =>
      scale * (Math.exp(-low / scale) - Math.exp(-high / scale));
    return [inside(this.look.gas.scaleHeight), inside(this.look.haze.scaleHeight)];
  }

  /** Works out how much light reaches every shell, first straight from the star, then from all sides. */
  private lightShells(): void {
    const { look, borders, starlight } = this;
    const { gas, haze, radius } = look;
    const top = radius + look.airTop;
    for (let shell = 0; shell < SHELLS; shell += 1) {
      const r = radius + 0.5 * (borders[shell]! + borders[shell + 1]!);
      // Below the horizon the planet itself is in the way.
      const edge = -Math.sqrt(1 - (radius * radius) / (r * r));
      for (let i = 0; i < SINES; i += 1) {
        const sine = sineOf(i);
        const clear = clamp((sine - edge) / 0.03 + 0.5, 0, 1);
        if (clear <= 0) continue;
        const mu = Math.max(sine, edge);
        const way = -r * mu + Math.sqrt(r * r * (mu * mu - 1) + top * top);
        let gasSum = 0;
        let hazeSum = 0;
        for (let step = 0; step < STEPS; step += 1) {
          const t = (way * (step + 0.5)) / STEPS;
          const height = Math.sqrt(r * r + t * t + 2 * r * mu * t) - radius;
          gasSum += Math.exp(-height / gas.scaleHeight);
          hazeSum += Math.exp(-height / haze.scaleHeight);
        }
        for (let c = 0; c < 3; c += 1)
          starlight[(shell * SINES + i) * 3 + c] =
            clear *
            Math.exp(
              (-(gas.extinction[c]! * gasSum + haze.extinction[c]! * hazeSum) * way) / STEPS,
            );
      }
    }
    for (let c = 0; c < 3; c += 1) this.spread(c);
  }

  /**
   * Light from all sides. Each shell keeps what arrives, less what it swallows, and the rest flows
   * from bright shells to dark ones. The ground sends a part of it back up. Light that haze throws
   * straight on has not been turned aside, as in `turned` of the large picture.
   */
  private spread(c: number): void {
    const { look, borders, starlight, around } = this;
    const { gas, haze } = look;
    const straight = haze.albedo[c]! * haze.forward[c]! * 0.75;
    const lost = new Float64Array(SHELLS);
    const sent = new Float64Array(SHELLS);
    for (let shell = 0; shell < SHELLS; shell += 1) {
      const [g, h] = this.between(borders[shell]!, borders[shell + 1]!);
      lost[shell] = gas.extinction[c]! * g + haze.extinction[c]! * h * (1 - straight) + 1e-9;
      sent[shell] = gas.extinction[c]! * g + haze.extinction[c]! * h * (haze.albedo[c]! - straight);
    }
    const ground = look.ground.plain[c]!;
    // One equation for each shell, solved from the ground up and back down.
    const carry = new Float64Array(SHELLS);
    const sum = new Float64Array(SHELLS);
    const link = (low: number): number => 1 / (1.5 * (lost[low]! + lost[low + 1]!));
    for (let i = 0; i < SINES; i += 1) {
      const sine = sineOf(i);
      if (sine < NIGHT_SINE) continue;
      const arriving = starlight[i * 3 + c]! * Math.max(sine, 0);
      for (let shell = 0; shell < SHELLS; shell += 1) {
        const source = (sent[shell]! * starlight[(shell * SINES + i) * 3 + c]!) / (4 * Math.PI);
        let own = lost[shell]! - sent[shell]!;
        let right = source;
        if (shell === 0) {
          own += (1 - ground) / (2 * (1 + ground));
          right += (ground * arriving) / (2 * Math.PI * (1 + ground));
        } else {
          own += link(shell - 1) * (1 - carry[shell - 1]!);
          right += link(shell - 1) * sum[shell - 1]!;
        }
        const up = shell === SHELLS - 1 ? 0 : link(shell);
        own += shell === SHELLS - 1 ? 0.5 : up;
        carry[shell] = up / own;
        sum[shell] = right / own;
      }
      let light = 0;
      for (let shell = SHELLS - 1; shell >= 0; shell -= 1) {
        light = sum[shell]! + carry[shell]! * light;
        around[(shell * SINES + i) * 3 + c] = light;
      }
    }
  }

  /** Light on level ground, or on whatever lies as high as a shell. */
  private fillLight(shell: number, direct: Float32Array, sky: Float32Array): void {
    const { starlight, around, isSeen } = this;
    const { haze, ground } = this.look;
    for (let i = 0; i < SINES; i += 1) {
      const sine = sineOf(i);
      for (let c = 0; c < 3; c += 1) {
        const at = i * 3 + c;
        const from = (shell * SINES + i) * 3 + c;
        direct[at] = isSeen ? starlight[from]! : sine > 0 ? 1 : 0;
        if (!isSeen) continue;
        const level = Math.max(sine, 0);
        // Haze throws much of the starlight on toward the ground, only a little beside its way.
        const thrown =
          haze.extinction[c]! * haze.scaleHeight * haze.albedo[c]! * haze.forward[c]! * 0.75;
        const beside = Math.min(thrown / Math.max(sine, 0.12), 2);
        // Of the light around a place on the ground, a part comes from the ground itself.
        const below = shell === 0 ? ground.plain[c]! : 0;
        const all = (shell === 0 ? 2 : 1) * Math.PI * around[from]! - below * direct[at]! * level;
        sky[at] = Math.max(all / (1 + below), 0) + direct[at]! * level * Math.expm1(beside);
      }
    }
  }

  /** Sight lines that end on the ground, or on clouds as high as the shell `from`. */
  private waysFrom(sines: readonly number[], from: number): Ways {
    const ways = emptyWays(sines.length, SHELLS);
    if (!this.isSeen) return ways;
    const { borders, look } = this;
    const foot = look.radius + borders[from]!;
    for (const [row, mu] of sines.entries()) {
      const reach = (shell: number): number => {
        const r = look.radius + borders[shell]!;
        return -foot * mu + Math.sqrt(Math.max(foot * foot * (mu * mu - 1) + r * r, 0));
      };
      // From the eye inward: what a shell sends has to pass all shells above it.
      const through = [1, 1, 1];
      for (let shell = SHELLS - 1; shell >= from; shell -= 1) {
        const [a, b] = [reach(shell), reach(shell + 1)];
        this.cross(ways, row, SHELLS - 1 - shell, shell, foot, mu * foot, a, b, through);
      }
      ways.kept.set(through, row * 3);
    }
    return ways;
  }

  /** Sight lines that pass the planet at some distances from its middle. */
  private waysBeside(distances: readonly number[]): Ways {
    const ways = emptyWays(distances.length, SHELLS * 2);
    if (!this.isSeen) return ways;
    const { borders, look } = this;
    for (const [row, distance] of distances.entries()) {
      const reach = (shell: number): number => {
        const r = look.radius + borders[shell]!;
        return Math.sqrt(Math.max(r * r - distance * distance, 0));
      };
      const through = [1, 1, 1];
      for (let shell = SHELLS - 1; shell >= 0; shell -= 1)
        this.cross(
          ways,
          row,
          SHELLS - 1 - shell,
          shell,
          distance,
          0,
          reach(shell),
          reach(shell + 1),
          through,
        );
      for (let shell = 0; shell < SHELLS; shell += 1)
        this.cross(
          ways,
          row,
          SHELLS + shell,
          shell,
          distance,
          0,
          -reach(shell + 1),
          -reach(shell),
          through,
        );
      ways.kept.set(through, row * 3);
    }
    return ways;
  }

  /**
   * Adds the part of a sight line between two places on it to a row. Places count from the foot of
   * the line toward the eye. The foot lies `foot` from the middle of the planet, and `lean` is how
   * fast the line climbs there, times that distance.
   */
  private cross(
    ways: Ways,
    row: number,
    place: number,
    shell: number,
    foot: number,
    lean: number,
    a: number,
    b: number,
    through: number[],
  ): void {
    if (b - a < 1e-3) return;
    const { gas, haze, radius } = this.look;
    // Light leaves a shell where most of its air is: low down.
    const middle = 0.5 * (a + b);
    const heightAt = (t: number): number => Math.sqrt(foot * foot + t * t + 2 * lean * t) - radius;
    let g = 0;
    let h = 0;
    for (const [t, weight] of [
      [a, 1],
      [middle, 4],
      [b, 1],
    ] as const) {
      const height = Math.max(heightAt(t), 0);
      g += (weight * Math.exp(-height / gas.scaleHeight) * (b - a)) / 6;
      h += (weight * Math.exp(-height / haze.scaleHeight) * (b - a)) / 6;
    }
    const at = row * ways.parts + place;
    const r = radius + Math.max(heightAt(middle), 0);
    // In thick air, light comes from the near end of a part. Beyond it, nothing is seen.
    const thick = gas.extinction[1] * g + haze.extinction[1] * h;
    const depth = thick > 0.01 ? 1 / thick - 1 / Math.expm1(thick) : 0.5;
    ways.shell[at] = shell;
    ways.share[at] = foot / r;
    ways.ahead[at] = (b - depth * (b - a)) / r;
    for (let c = 0; c < 3; c += 1) {
      const gasLost = gas.extinction[c]! * g;
      const hazeLost = haze.extinction[c]! * h;
      const all = Math.max(gasLost + hazeLost, 1e-9);
      const kept = Math.exp(-all);
      const sent = (through[c]! * (1 - kept)) / all;
      const straight = haze.albedo[c]! * haze.forward[c]! * 0.75;
      ways.gas[at * 3 + c] = sent * gasLost;
      ways.haze[at * 3 + c] = sent * hazeLost * haze.albedo[c]!;
      ways.many[at * 3 + c] =
        sent *
        all *
        ((gasLost + hazeLost * (haze.albedo[c]! - straight)) /
          Math.max(gasLost + hazeLost * (1 - straight), 1e-9));
      through[c]! *= kept;
    }
  }
}

function emptyWays(rows: number, parts: number): Ways {
  const size = rows * parts;
  return {
    rows,
    parts,
    shell: new Int8Array(size).fill(-1),
    share: new Float32Array(size),
    ahead: new Float32Array(size),
    gas: new Float32Array(size * 3),
    haze: new Float32Array(size * 3),
    many: new Float32Array(size * 3),
    kept: new Float32Array(rows * 3).fill(1),
  };
}

/** How haze turns light aside, by the cosine of the angle. The large picture uses the same mix. */
function hazePhase(forward: number, cosine: number): number {
  const lobe = (g: number): number =>
    (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g - 2 * g * cosine, 1.5));
  return 0.82 * lobe(forward) + 0.18 * lobe(-0.25);
}
