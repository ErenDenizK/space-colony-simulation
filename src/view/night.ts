/**
 * The night in numbers: how far an eye opens for it, and what lights it.
 *
 * Nothing here draws. `Stage` tells the shaders what this says.
 */

import { Vector3, type Matrix4 } from 'three';
import { smoothstep } from '../core/math.ts';

import type { Rgb } from './look.ts';
import type { Company } from './stage.ts';
import { phaseLight } from './system.ts';

/** Sine of the star's height over a piece of land, from below which it is night to above which it is day. */
const DAY_SHOWS = { from: -0.1, to: 0.1 };
/**
 * Where lit land counts as in the picture, as shares of the way from its middle to its edge: all of it up to
 * the first, and none from the second on. So the eye closes while the day comes in, as a camera does.
 */
const FRAMED = { from: 0.7, to: 1.1 };
/** So far behind the horizon, lit land no longer counts. In radians. */
const BEHIND = 0.05;
const STEPS = 60;

/** An eye above a planet, as far as its view of the ground goes. */
export interface Outlook {
  /** From the middle of the planet, in meters. */
  position: Vector3;
  /** Where it looks. */
  toward: Vector3;
  /** What is up in its picture. */
  up: Vector3;
  /** Tangents of half the angle that its picture is wide, and high. */
  half: { wide: number; high: number };
}

/**
 * How far an eye high above a planet has the lit side in sight, from 0 to 1.
 *
 * By day it always has. By night, the walk goes over the ground from the place that the eye looks at
 * toward the star, and the best lit place that is within the horizon and in the picture counts. So an
 * eye that looks down on the night settles for the night, and it closes as the day comes into view.
 *
 * @param star Direction to the star. Null where there is none, so that no side is ever lit.
 */
export function dayInSight(
  { position, toward, up, half }: Outlook,
  star: Vector3 | null,
  radius: number,
): number {
  if (!star) return 0;
  const below = position.clone().normalize();
  const away = Math.max(position.length(), radius);
  const eye = below.clone().multiplyScalar(away);
  const horizon = Math.acos(radius / away);
  const lit = (place: Vector3): number => smoothstep(DAY_SHOWS.from, DAY_SHOWS.to, place.dot(star));
  // Where the line of sight meets the ground, or else the edge of the planet that is closest to it.
  const ahead = -eye.dot(toward);
  const past = away * away - ahead * ahead;
  const start =
    ahead > 0 && past <= radius * radius
      ? eye.clone().addScaledVector(toward, ahead - Math.sqrt(radius * radius - past))
      : toward
          .clone()
          .addScaledVector(below, -toward.dot(below))
          .setLength(Math.sin(horizon))
          .addScaledVector(below, Math.cos(horizon));
  start.normalize();
  const right = new Vector3().crossVectors(toward, up).normalize();
  const over = new Vector3().crossVectors(right, toward);
  /** Where a place lies between the middle of the picture, at 0, and its edge, at 1. */
  const framed = (sight: Vector3): number => {
    const ahead = sight.dot(toward);
    if (ahead <= 0) return Infinity;
    const across = Math.abs(sight.dot(right)) / (ahead * half.wide);
    return Math.max(across, Math.abs(sight.dot(over)) / (ahead * half.high));
  };
  const way = start.angleTo(star);
  let best = lit(below);
  for (let i = 0; i <= STEPS && best < 1; i += 1) {
    // Along the great circle from there to the place below the star.
    const on = (i / STEPS) * way;
    const place = start.clone();
    if (i > 0)
      place
        .multiplyScalar(Math.sin(way - on))
        .addScaledVector(star, Math.sin(on))
        .normalize();
    const hidden = smoothstep(horizon, horizon + BEHIND, place.angleTo(below));
    const edge = framed(place.clone().multiplyScalar(radius).sub(eye));
    const seen = (1 - hidden) * (1 - smoothstep(FRAMED.from, FRAMED.to, edge));
    best = Math.max(best, lit(place) * seen);
  }
  return best;
}

/**
 * What lights the night. All of it is there: other bodies in the sky, the band of stars as
 * `GALAXY_FRAGMENT` draws it, the single stars, and air that glows by itself. Strengths count the
 * light on a square meter that faces it, where 1 is sunlight at Earth.
 */

/** Light of all single stars on level ground. With the band, a clear dark night on Earth has twice that. */
const STARS = 0.8e-9;
/** What the whole band would send if all of it stood in one place. */
const BAND = 0.8e-9;
/**
 * The band counts for so many times its light. This is chosen for the picture: by its own light it
 * would throw shadows that only a camera sees after minutes, and land would lie there without a shape.
 */
const BAND_SHOWN = 8;
/** Light of air that glows by itself, on level ground. It needs only a little air, as over Earth's highest layers. */
const AIRGLOW = 2e-9;
/**
 * A shadow keeps at least this share of the light around it. Lit ground sends that much back into
 * it, and an eye that is wide open sees it.
 */
const IN_SHADOW = 0.13;
/** Sine of half the width of the band's light. */
const BAND_WIDE = 0.5;
/** A body gives no sharper shadow than this, as a sine. Stones and dust are rounder than any edge. */
const LEAST_WIDE = 0.004;
/** The lamp fades between these heights over the horizon, as sines. */
const RISES = { from: 0, to: 0.13 };
/** What stands lower than this, as a sine, lights walls no brighter than if it stood here. */
const LOW = 0.35;
/** Gray that the eye gives to the light of the stars, before the air takes its share. */
const SILVER: Rgb = [0.94, 0.99, 1.1];

/** The disc of the galaxy, along the axes of the sky. Matches `GALAXY_FRAGMENT`. */
const POLE = new Vector3(-0.657, 0.5026, 0.5619).normalize();
const CORE = new Vector3(-0.628, 0.05, -0.777).normalize();

/** Places along the band, and the share of its light that comes from each. */
const ALONG_BAND: readonly { way: Vector3; light: number }[] = (() => {
  const count = 48;
  const ahead = CORE.clone().addScaledVector(POLE, -CORE.dot(POLE)).normalize();
  const aside = new Vector3().crossVectors(POLE, ahead);
  const parts = Array.from({ length: count }, (_, i) => {
    const turn = (i / count) * 2 * Math.PI;
    const way = ahead.clone().multiplyScalar(Math.cos(turn)).addScaledVector(aside, Math.sin(turn));
    const toCore = (0.5 + 0.5 * way.dot(CORE)) ** 2;
    return { way, light: Math.sqrt(0.012 + 0.038 * toCore) * (0.35 + 1.5 * toCore) };
  });
  const all = parts.reduce((sum, { light }) => sum + light, 0);
  return parts.map(({ way, light }) => ({ way, light: light / all }));
})();

/** The light of the band as it stands over a place: its sum, and the way that most of it comes from. */
export function bandOver(turn: Matrix4, up: Vector3): { sum: number; toward: Vector3 } {
  // The same place, along the axes of the sky.
  const place = up.clone().transformDirection(turn.clone().transpose());
  const toward = new Vector3();
  let sum = 0;
  for (const { way, light } of ALONG_BAND) {
    const seen = light * smoothstep(-0.05, RISES.to, way.dot(place));
    sum += seen;
    toward.addScaledVector(way, seen);
  }
  return { sum, toward: toward.applyMatrix4(turn) };
}

/** What throws the shadows of a night. */
export interface NightLamp {
  /** Direction to it. */
  to: Vector3;
  /** Sine of half its width in the sky, which is how soft its shadows are. */
  wide: number;
  /** Its color, as bright as white. */
  tint: Rgb;
  /** Light on a surface that faces it, and light from everywhere else, as shares of what level ground gets. */
  beam: number;
  dome: number;
}

/** What the lamp has to come through. */
export interface NightAir {
  /** Share of the light from a height, given as a sine, that arrives from there and is not scattered. */
  straight: (sine: number) => number;
  /** How far the air glows by itself, from 0 to 1. */
  glows: number;
}

const luminanceOf = ([r, g, b]: Rgb): number => r * 0.2126 + g * 0.7152 + b * 0.0722;

/** A color with the brightness of white. By night, an eye sees half of it at best. */
function paled(color: Rgb): Rgb {
  const light = Math.max(luminanceOf(color), 1e-6);
  return color.map((c) => 0.5 + (0.5 * c) / light) as unknown as Rgb;
}

/**
 * Finds what throws the shadows over a place by night: the brightest thing in its sky, which is a
 * giant for its moon, and the band of stars where nothing else is. Only what it has more than the
 * second brightest counts, so while two of them change places, no shadow turns.
 */
export function nightLamp(
  { bodies, star, turn }: Pick<Company, 'bodies' | 'star' | 'turn'>,
  up: Vector3,
  radius: number,
  air: NightAir,
): NightLamp {
  const band = bandOver(turn, up);
  const sent = BAND * BAND_SHOWN;
  const found = [
    {
      to: band.toward.clone().normalize(),
      wide: BAND_WIDE,
      tint: SILVER,
      light: sent * band.toward.length(),
    },
  ];
  for (const { kind, position, radius: size, bright, light } of bodies) {
    if (kind === 'star' || !star) continue;
    const way = position.clone().addScaledVector(up, -radius);
    const away = way.length();
    way.divideScalar(away);
    const lit = phaseLight(star.clone().sub(position).angleTo(way.clone().negate()));
    const wide = Math.min(size / away, 0.5);
    const above = smoothstep(RISES.from, RISES.to, way.dot(up));
    found.push({
      to: way,
      wide: Math.max(wide, LEAST_WIDE),
      tint: paled(bright),
      light: light * luminanceOf(bright) * (2 / 3) * wide * wide * lit * above,
    });
  }
  found.sort((a, b) => b.light - a.light);
  const [first, second] = found;
  const { to, wide, tint } = first!;
  const height = Math.max(to.dot(up), LOW);
  const through = air.straight(Math.max(to.dot(up), 0));
  const lead = first!.light - (second?.light ?? 0);
  const even =
    STARS +
    AIRGLOW * air.glows +
    0.5 * sent * (band.sum - band.toward.length()) +
    found.reduce((sum, { light }) => sum + light, -lead) * height;
  const beam = lead * through;
  const dome = Math.max(even + lead * (1 - through) * height, IN_SHADOW * beam * height);
  const all = beam * height + dome;
  return { to, wide, tint, beam: beam / all, dome: dome / all };
}

/** How far a lamp turns before its shadows follow, in radians: half a degree, and more for a wide one. */
const STEP = { least: 0.004, wide: 0.04 };

/**
 * The direction that shadows are drawn for. The sky turns all night, so they follow in steps that nobody
 * sees, and in between nothing has to be drawn again.
 */
export function heldWay(held: Vector3, now: Vector3, wide: number): Vector3 {
  return held.angleTo(now) < STEP.least + STEP.wide * wide ? held : now;
}
