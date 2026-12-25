/**
 * The colors of one planet at one hour, as a few hues that need each other.
 *
 * A picture is read by the relation between what the light touches and what the shadow keeps, so
 * both get their own hue, and each makes the other stronger. Physics gives the start: the color of
 * the star behind its air, and the color of the sky that fills the shade. Eyes then push the two
 * apart, as they do whenever two colors meet (Chevreul's simultaneous contrast), and this module
 * pushes in the same direction. Nothing here asks which planet it is.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { AirMix } from '../core/planet/parameters.ts';
import { lightAtSite, type AirTables } from './air.ts';
import type { Look, Rgb } from './look.ts';

export interface Chord {
  /** Changes the hue of light that comes straight from the star. */
  light: Rgb;
  /** Changes the hue of sky light where a surface turns to the bright side of the sky. */
  open: Rgb;
  /** The same for the light that fills the shade. */
  shade: Rgb;
  /** The same for the glow of the air itself, far from the star. */
  air: Rgb;
  /** Hue of the night, and how much of it there is. */
  night: Rgb;
  nightLevel: number;
  /** Color of the lamps, as an eye sees them that has got used to this world's light. */
  lamp: Rgb;
  /** What the deepest tones of the picture lean to. Black where there is no air. */
  deep: Rgb;
}

type Triple = [number, number, number];

const LUMA: Rgb = [0.2126, 0.7152, 0.0722];
/** Lamps of people, seen in the dark. */
const LAMP: Rgb = [1, 0.56, 0.21];
/** Where nothing in the light suggests a hue for the shade, eyes see it as blue. */
const PLAIN_SHADE: Triple = [-0.42, -0.02, 0.4];

const map = (a: Rgb, f: (value: number, i: number) => number): Triple => [
  f(a[0], 0),
  f(a[1], 1),
  f(a[2], 2),
];
export const lumaOf = (a: Rgb): number => a[0] * LUMA[0] + a[1] * LUMA[1] + a[2] * LUMA[2];
const blend = (a: Rgb, b: Rgb, share: number): Triple => map(a, (v, i) => lerp(v, b[i]!, share));

/** Hue and saturation as distances from gray, where equal steps look about equal. */
function hueOf(color: Rgb): Triple {
  const luma = Math.max(lumaOf(color), 1e-9);
  return map(color, (v) => clamp(Math.log(Math.max(v, 1e-9) / luma), -7, 1.6));
}

/** A color of brightness 1 with this hue. */
function colorOf(hue: Rgb): Triple {
  const raw = map(hue, Math.exp);
  const luma = lumaOf(raw);
  return map(raw, (v) => v / luma);
}

const sizeOf = (hue: Rgb): number => Math.max(...hue) - Math.min(...hue);

/** The far side of the wheel, at a wanted distance from gray. */
function against(hue: Rgb, distance: number): Triple {
  const size = sizeOf(hue);
  const sure = smoothstep(0.12, 0.5, size);
  const plain = map(PLAIN_SHADE, (v) => (v / sizeOf(PLAIN_SHADE)) * distance);
  if (size < 1e-6) return plain;
  return blend(
    plain,
    map(hue, (v) => (-v / size) * distance),
    sure,
  );
}

/** Colors of the night: what little light there is, by where it comes from. */
const NIGHT_UNDER_RED: Rgb = [0.05, 0.36, 0.4];
const NIGHT_UNDER_WHITE: Rgb = [0.2, 0.25, 0.92];
const NIGHT_IN_SMOG: Rgb = [0.62, 0.13, 0.2];
const SHADE_IN_SMOG: Rgb = [0.48, 0.2, 0.25];
const AFTERGLOW_IN_SMOG: Rgb = [0.58, 0.22, 0.34];
const NIGHT_WITHOUT_AIR: Rgb = [0.5, 0.6, 0.85];

/** How red a star is, from 0 for anything like the Sun to 1. */
function coolness({ star }: Look): number {
  return star ? smoothstep(0.9, 0.3, star.color[2] / star.color[0]) : 0.3;
}

/** How far the haze is smog that swallows blue light. */
function smogOf({ haze }: Look): number {
  return smoothstep(0.85, 0.55, haze.albedo[2]);
}

function nightOf(look: Look, sine: number): { hue: Triple; level: number } {
  // An eye that is used to a red star sees everything else as green and blue.
  const clear = blend(NIGHT_UNDER_WHITE, NIGHT_UNDER_RED, coolness(look));
  // Smog lets only red through.
  const smog = smogOf(look);
  const air = smoothstep(0.0005, 0.05, look.surfaceBar);
  // Above thick smog the thin gas is still lit when the ground has long lost the star. That glow
  // is the only blue that ever gets down here, and it mixes with the red that the smog lets through.
  const after = smog * smoothstep(-0.32, 0.02, sine) * smoothstep(0.4, 0.1, sine);
  const smoggy = blend(NIGHT_IN_SMOG, AFTERGLOW_IN_SMOG, after);
  const hue = colorOf(hueOf(blend(NIGHT_WITHOUT_AIR, blend(clear, smoggy, smog), air)));
  return { hue, level: lerp(0.7, lerp(0.75, lerp(0.3, 1.9, after), smog), air) };
}

export function chordAt(look: Look, tables: AirTables, adapted: Rgb, sine: number): Chord {
  const night = nightOf(look, sine);
  const none: Triple = [1, 1, 1];
  if (!look.star)
    return {
      light: none,
      open: none,
      shade: none,
      air: none,
      night: night.hue,
      nightLevel: night.level,
      lamp: LAMP,
      deep: map(night.hue, (v) => v * night.level),
    };
  const { direct, sky } = lightAtSite(look, tables, look.floatHeight, Math.max(sine, 0.03));
  const seen = map(look.star.color, (v, i) => v * adapted[i]!);
  const beam = map(direct, (v, i) => v * seen[i]!);
  const dome = map(sky, (v, i) => v * seen[i]!);
  const beamLuma = lumaOf(beam) * Math.max(sine, 0.3);
  /** Share of the light that has lost its direction in the air. */
  const spread = lumaOf(dome) / Math.max(lumaOf(dome) + beamLuma, 1e-9);
  const thick = smoothstep(0.6, 0.97, spread);
  const domeHue = hueOf(dome);
  const key = map(blend(hueOf(beam), domeHue, thick), (v) => Math.max(v, -2.6));
  const apart = map(domeHue, (v, i) => v - key[i]!);
  // Where sky and star differ, their difference grows. Where they do not, the eye supplies it.
  const wanted = clamp(1.35 + 0.8 * sizeOf(key), 1.35, 2.5);
  const missing = clamp(1 - sizeOf(apart) / wanted, 0, 1);
  const other = against(key, wanted * lerp(1, 0.8, thick));
  const push = map(apart, (v, i) => 0.3 * v + missing * other[i]!);
  // Thick smog has eaten every trace of blue, so a push cannot bring it back. Down here the shade
  // is filled by what little falls through from the lit gas above, and it is plum, not brown.
  const smog = thick * smogOf(look);
  const plum = map(hueOf(SHADE_IN_SMOG), (v, i) => v - domeHue[i]!);
  const shade = colorOf(blend(push, plum, smog));
  const plainAir = colorOf(map(push, (v) => v * lerp(0.55, 0.12, thick)));
  // Blue gas in front of orange smog would add up to olive.
  const air = blend(plainAir, [1.14, 0.95, 0.9], smog);

  // Used to an orange day, an eye finds its lamps pale. In the dark they are warm again.
  const day = smoothstep(-0.1, 0.12, sine);
  const high = smoothstep(0.04, 0.4, sine);
  const glow = hueOf(blend(beam, dome, thick));
  const lamp = colorOf(map(hueOf(LAMP), (v, i) => v - 0.62 * high * thick * glow[i]!));
  const peak = Math.max(...lamp);
  return {
    // The light leans away from its shade by a little, so sunlight on gray rock is cream.
    light: colorOf(map(push, (v) => v * -0.16)),
    open: colorOf(map(push, (v) => v * lerp(0.85, 0, thick))),
    shade,
    air,
    night: night.hue,
    nightLevel: night.level,
    lamp: map(lamp, (v) => v / peak),
    deep: blend(
      map(night.hue, (v) => v * night.level),
      blend(shade, colorOf(hueOf(SHADE_IN_SMOG)), smog),
      0.7 * day,
    ),
  };
}

/** Colors of the same place for an eye that sees fields and rays instead of light. */
export interface OtherChord {
  /** The scene itself, quiet and dark. */
  film: Rgb;
  /** Whatever rays and field lines light up. */
  rays: Rgb;
  /** The wind of the star, where it meets the field. */
  edge: Rgb;
}

/** Light that each gas gives off when fast particles strike it, as in auroras. */
const STRUCK: Record<keyof AirMix, Rgb> = {
  co2: [0.5, 1, 0.2],
  o2: [0.5, 1, 0.2],
  n2: [0.5, 0.45, 1],
  h2: [1, 0.3, 0.5],
  ch4: [0.2, 0.9, 1],
};

/** Weight of the gas against the wish for a hue that the first picture does not have. Traces count, by their square root, because some glow more easily than others. */
const GAS_SAYS = 0.9;

/** A full color on the wheel, at a share of one turn. */
function onWheel(turn: number, pale: number): Rgb {
  const channel = (shift: number): number => {
    const t = Math.abs((((turn + shift) % 1) + 1) % 1) * 6;
    return lerp(clamp(Math.abs(t - 3) - 1, 0, 1), 1, pale);
  };
  return [channel(0), channel(2 / 3), channel(1 / 3)];
}

/** Closeness of two hues on the wheel, from -1 to 1. Gray has no hue. */
function closeness(a: Rgb, b: Rgb): number {
  const flat = (c: Rgb): [number, number] => [
    c[0] - (c[1] + c[2]) / 2,
    ((c[1] - c[2]) * Math.sqrt(3)) / 2,
  ];
  const [ax, ay] = flat(a);
  const [bx, by] = flat(b);
  const size = Math.hypot(ax, ay) * Math.hypot(bx, by);
  return size < 1e-6 ? 0 : (ax * bx + ay * by) / size;
}

/**
 * The second chord answers the first one, as an infrared photograph answers what the eye saw: its
 * hue lies as far as it can from the light and from the shade of the same hour. Where two hues are
 * equally far, the gas of the air decides, by the color in which it glows when rays strike it.
 * The thickness of the air runs from 0 for none to 1.
 */
export function otherChord(chord: Chord, star: Rgb, air: AirMix, thickness: number): OtherChord {
  const seen: Rgb[] = [
    map(star, (v, i) => v * chord.light[i]!),
    chord.night,
    map(chord.shade, (v) => v),
  ];
  const weights = [0.7, 1, 0.6];
  let best = 0;
  let most = -Infinity;
  for (let i = 0; i < 72; i += 1) {
    const hue = onWheel(i / 72, 0);
    const near = Math.max(...seen.map((color, k) => weights[k]! * closeness(hue, color)));
    let gas = 0;
    for (const kind of Object.keys(STRUCK) as (keyof AirMix)[])
      gas += Math.sqrt(air[kind]) * closeness(hue, STRUCK[kind]);
    const score = GAS_SAYS * gas - near;
    if (score > most) [most, best] = [score, i / 72];
  }
  // Rock without air has no gas to give the glow a color, so there it is almost white.
  const pale = lerp(0.72, 0.3, smoothstep(0, 0.5, Math.max(...Object.values(air)) * thickness));
  return {
    film: colorOf(map(hueOf(onWheel(best - 0.05, pale)), (v) => v * 0.8)),
    rays: colorOf(hueOf(onWheel(best, pale))),
    edge: colorOf(hueOf(onWheel(best - 0.09, 0.45))),
  };
}
