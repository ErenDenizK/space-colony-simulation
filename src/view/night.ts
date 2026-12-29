/**
 * The night in numbers: how far an eye opens for it, and what lights it.
 *
 * Nothing here draws. `Stage` tells the shaders what this says.
 */

import { Vector3, type Matrix4 } from 'three';
import { lerp, smoothstep } from '../core/math.ts';

import type { Look, Rgb } from './look.ts';
import type { Company } from './stage.ts';
import { BAND_HIGH, BAND_SINKS } from './shaders/night-light.ts';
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
 * The place where a line of sight meets the ground, as a direction from the middle of the planet, or
 * else the edge of the planet that is closest below it.
 */
function groundAlong(eye: Vector3, toward: Vector3, radius: number): Vector3 {
  const away = eye.length();
  const below = eye.clone().divideScalar(away);
  const ahead = -eye.dot(toward);
  const past = away * away - ahead * ahead;
  if (ahead > 0 && past <= radius * radius)
    return eye
      .clone()
      .addScaledVector(toward, ahead - Math.sqrt(radius * radius - past))
      .normalize();
  // An eye at the radius can lie a last digit below it, and then a root of less than 0 would be asked for.
  const horizon = Math.min(radius / away, 1);
  const flat = toward.clone().addScaledVector(below, -toward.dot(below));
  if (flat.lengthSq() < 1e-12) return below;
  return flat.setLength(Math.sqrt(1 - horizon * horizon)).addScaledVector(below, horizon);
}

/** Lines of sight on which `landInSight` looks, as shares of the way from the middle to an edge. */
const LINES = { wide: [-1.1, -0.6, 0, 0.6, 1.1], high: [-1.1, -0.7, -0.35, 0, 0.35, 0.7, 1.1] };

/** Land all over a picture and a little beyond, as directions from the middle of the planet. */
export function landInSight({ position, toward, up, half }: Outlook, radius: number): Vector3[] {
  const eye = position.clone().setLength(Math.max(position.length(), radius));
  const right = new Vector3().crossVectors(toward, up).normalize();
  const over = new Vector3().crossVectors(right, toward);
  return LINES.high.flatMap((high) =>
    LINES.wide.map((wide) => {
      const line = toward
        .clone()
        .addScaledVector(right, wide * half.wide)
        .addScaledVector(over, high * half.high);
      return groundAlong(eye, line.normalize(), radius);
    }),
  );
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
  const start = groundAlong(eye, toward, radius);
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
 * What comes from one side counts for so many times its light against what comes from everywhere. This
 * is chosen for the picture: with the band's own light, land would lie there without a shape, as
 * it does for an eye. A camera sees that shape after minutes, and none beside a lit window.
 */
const ONE_SIDE = 24;
/** Light of air that glows by itself, on level ground. It needs only a little air, as over Earth's highest layers. */
const AIRGLOW = 2e-9;
/**
 * A shadow keeps at least this share of the light on a slope that is as steep as `SLOPE` and faces the
 * lamp. Lit ground sends that much back into it, and an eye that is wide open sees it.
 */
const IN_SHADOW = 0.27;
const SLOPE = 0.35;
/** A lamp has to be so many times brighter than the next one before it throws all of its shadows. */
const ALONE = Math.log(6);
/** Sine of half the width of the band's light. It is so soft that only what touches has a shadow. */
const BAND_WIDE = 0.3;
/** Haze still lets the side of a lamp count if it has this half width or more, as a sine. */
const KEPT_IN_HAZE = 0.15;
/** A body gives no sharper shadow than this, as a sine. Stones and dust are rounder than any edge. */
const LEAST_WIDE = 0.004;
/** The light of a body on land fades between these heights over the horizon, as sines. */
const RISES = { from: 0, to: 0.13 };
/** Once a body stands so far below the horizon of all land in the picture, the next lamp has all of its light. */
const SUNK = 0.05;
/**
 * What stands lower than this, as a sine, lights walls no brighter than if it stood here. The eye never
 * adapts to level ground alone, by night as by day.
 */
const LOW = 0.08;
/** How steep the land is, as a sine: half of it lies in shadow where a lamp stands so high. */
const ROUGH = 0.04;
/** Gray that the eye gives to the light of the stars, before the air takes its share. */
const SILVER: Rgb = [0.79, 1.02, 1.42];
/** Eyes that have opened for the night see blue better than red. So sunlight from a giant looks cool as well. */
const NIGHT_EYES: Rgb = [0.78, 1.01, 1.48];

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
  /** Direction to it. That of the band of stars is the true one, however high it stands: see `lampOver`. */
  to: Vector3;
  isBand: boolean;
  /** Sine of half its width in the sky, which is how soft its shadows are. */
  wide: number;
  /** Its color, as bright as white. */
  tint: Rgb;
  /** Light on a surface that faces it, and light from everywhere else, as shares of what level ground gets. */
  beam: number;
  dome: number;
  /** Toward the brighter side of the rest of the sky, and shorter than 1 while that side changes. */
  side: Vector3;
  /** All light on level ground above the air, before any choice for the picture. */
  real: number;
}

/** What the lamp has to come through. */
export interface NightAir {
  /**
   * Share of the light of a lamp that arrives from there and is not scattered. The air takes it at a
   * height, given as a sine, and clouds take it on the way toward the lamp.
   */
  straight: (sine: number, to: Vector3) => number;
  /** How far the air glows by itself, from 0 to 1. */
  glows: number;
}

/** What an eye sees of the night: the place that it looks at, and land all over its picture. */
export interface NightSight {
  up: Vector3;
  land: readonly Vector3[];
  /** How far a lit window close by has dazzled it, from 0 to 1. */
  dazzled: number;
}

/** A lit window: where it is, which way it faces, and how bright it is times its area in square meters. */
export interface Pane {
  at: Vector3;
  toward: Vector3;
  strength: number;
}
/**
 * How much of its picture a lit window has to fill before an eye closes for it, as its area over the square
 * of its distance: not at all below the first, and wholly from the second on.
 */
const DAZZLES = { from: 0.006, to: 0.022 };

/**
 * How far lit windows close by have dazzled an eye, from 0 to 1. It depends on where the eye is and not on
 * where it looks, so that a turn of the head changes no light.
 */
export function dazzledBy(panes: readonly Pane[], eye: Vector3): number {
  const to = new Vector3();
  let seen = 0;
  for (const { at, toward, strength } of panes) {
    const away = to.copy(eye).sub(at).lengthSq() + 1;
    // From the side, little of the room is seen, and its light still lies on the ground.
    const facing = Math.max(to.dot(toward) / Math.sqrt(away), 0);
    // As a sum of squares, all windows of a town far away count for less than a single one close by.
    seen += ((strength * (0.2 + 0.8 * facing)) / away) ** 2;
  }
  const { from, to: whole } = DAZZLES;
  return smoothstep(Math.log(from), Math.log(whole), 0.5 * Math.log(Math.max(seen, 1e-18)));
}

/** The town stands here, and all lamps of the night keep their direction while an eye flies. */
const TOWN = new Vector3(0, 1, 0);

const luminanceOf = ([r, g, b]: Rgb): number => r * 0.2126 + g * 0.7152 + b * 0.0722;

/** A color as eyes see it at night, with the brightness of white: half of its own at best, and cooler. */
function paled(color: Rgb): Rgb {
  const light = Math.max(luminanceOf(color), 1e-6);
  const seen = color.map((c, i) => (0.5 + (0.5 * c) / light) * NIGHT_EYES[i]!) as unknown as Rgb;
  const all = luminanceOf(seen);
  return seen.map((c) => c / all) as unknown as Rgb;
}

/**
 * Where a lamp of the night lights a place from, and how much of its light gets there. A giant stands in one
 * direction for all of the planet. The band of stars goes around all of the sky, and its light comes in from
 * the side of its brightest part, but nowhere steeper than `BAND_HIGH`. Matches `findKey`.
 */
export function lampOver(
  { to, isBand }: Pick<NightLamp, 'to' | 'isBand'>,
  up: Vector3,
): { to: Vector3; share: number } {
  const high = to.dot(up);
  if (!isBand) return { to: to.clone(), share: smoothstep(-0.02, 0.1, high) };
  const aside = to.clone().addScaledVector(up, -high);
  const side = Math.max(aside.length(), 1e-4);
  const low = Math.max(Math.min(high, BAND_HIGH), BAND_HIGH / 2);
  return {
    to: aside.multiplyScalar(Math.sqrt(1 - low * low) / side).addScaledVector(up, low),
    share:
      Math.min(side / Math.sqrt(1 - BAND_HIGH * BAND_HIGH), 1) * smoothstep(-BAND_SINKS, 0, high),
  };
}

/**
 * Finds what throws the shadows of a night: the brightest thing in its sky, which is a giant for its moon,
 * and the band of stars where nothing else is.
 *
 * Only one of them can have the maps of shadows, and the picture must not jump when another takes over. So
 * all that counts is how far a lamp leads before the next one, and at the moment when two change places,
 * neither has any light. A body that sets keeps its place as long as it lights any land in the picture. It
 * goes with its own light, bit by bit, and only then the next one begins to shine.
 */
export function nightLamp(
  { bodies, star, turn }: Pick<Company, 'bodies' | 'star' | 'turn'>,
  { up, land, dazzled }: NightSight,
  radius: number,
  air: NightAir,
): NightLamp {
  const band = bandOver(turn, TOWN);
  const strong = band.toward.length();
  const toBand = band.toward.divideScalar(Math.max(strong, 1e-9));
  const rest = STARS + AIRGLOW * air.glows + 0.5 * BAND * band.sum;
  const found = [
    {
      to: toBand,
      isBand: true,
      wide: BAND_WIDE,
      tint: SILVER,
      light: BAND * strong,
      // How far it leads, as a power of e, before a light like that of the band.
      leads: 0,
      seen: 1,
      height: BAND_HIGH,
      // The air takes from it what it takes at its true height.
      from: Math.max(toBand.dot(up), 0),
    },
  ];
  for (const { kind, position, radius: size, bright, light } of bodies) {
    if (kind === 'star' || !star) continue;
    const to = position.clone().addScaledVector(up, -radius);
    const away = to.length();
    to.divideScalar(away);
    const lit = phaseLight(star.clone().sub(position).angleTo(to.clone().negate()));
    const wide = Math.min(size / away, 0.5);
    const sends = light * luminanceOf(bright) * (2 / 3) * wide * wide * lit;
    if (sends <= 0) continue;
    // How high it stands where it stands highest in the picture.
    const highest = land.reduce((most, place) => Math.max(most, place.dot(to)), to.dot(up));
    const seen = smoothstep(RISES.from, RISES.to, highest);
    const more = Math.log(sends / (BAND * strong));
    const height = Math.sqrt(Math.max(to.dot(up), LOW) * Math.max(highest, LOW));
    found.push({
      to,
      isBand: false,
      wide: Math.max(wide, LEAST_WIDE),
      tint: paled(bright),
      light: sends,
      leads: seen * Math.max(more, 0) + Math.min(more, 0) - ALONE * smoothstep(0, -SUNK, highest),
      seen,
      height,
      from: height,
    });
  }
  found.sort((a, b) => b.leads - a.leads);
  const [first, second] = found;
  const { to, isBand, wide, tint, light, seen, height, from } = first!;
  const share = smoothstep(0, ALONE, first!.leads - (second?.leads ?? -Infinity)) * seen;
  // Before a low lamp, much of the land lies in the shadow of the rest.
  const level = (height * height) / (height + ROUGH);
  // Haze turns half of what it scatters aside by so little that it still comes from a wide lamp.
  const through = Math.pow(air.straight(from, to), 1 - 0.5 * Math.min(wide / KEPT_IN_HAZE, 1));
  const lead = Math.pow(ONE_SIDE, 1 - dazzled) * light;
  const beam = lead * through;
  const dome = Math.max(
    rest + lead * (1 - through) * height,
    IN_SHADOW * beam * Math.max(height, SLOPE),
  );
  const all = beam * level + dome;
  return {
    to,
    isBand,
    wide,
    tint,
    beam: (share * beam) / all,
    dome: 1 - share * (1 - dome / all),
    side: (isBand ? to.clone() : toBand.clone().lerp(to, share)).multiplyScalar(1 - 0.6 * dazzled),
    real: rest * Math.pow(1 + (light * height) / rest, share),
  };
}

/**
 * How far a lamp turns before its shadows follow, in radians: a quarter of a degree, and for a wide one so
 * much more that the step is lost in the softness of the shadow.
 */
const STEP = { least: 0.004, wide: 0.7 };

/**
 * The direction that shadows are drawn for. The sky turns all night, so they follow in steps that nobody
 * sees, and in between nothing has to be drawn again.
 */
export function heldWay(held: Vector3, now: Vector3, wide: number): Vector3 {
  return held.angleTo(now) < STEP.least + STEP.wide * wide * wide ? held : now;
}

/**
 * Share of the light that land sends back.
 *
 * @param second Share of the second kind of soil there. Around a town, `WorldData.soil` tells it. On some
 * worlds that soil is old lava, and a town stands on ground seven times darker than the hills.
 */
export function landShare(
  { plain, patch, frostColor, frost }: Look['ground'],
  second: number,
): number {
  const bare = Math.pow(luminanceOf(plain), 1 - second) * Math.pow(luminanceOf(patch), second);
  return lerp(bare, luminanceOf(frostColor), frost);
}

/**
 * How bright level land looks to an eye that has settled for the night, where 1 is white: that of most
 * worlds, and the most that a night may have before one would take it for a dull day.
 */
const SEEN = { usual: 0.011, most: 0.02 };
/** Dark land and faint light are lifted this far toward the usual, on a scale of powers. */
const LIFTS = 0.65;
/** From high above, no lamp stands close enough to dazzle, and the eye opens for so many times the light. */
const ALOFT = 1.6;
/**
 * No eye settles all the way. A night with a hundred times the light of a usual one looks 8% brighter, and one
 * under a giant that fills a good part of the sky about a quarter. With twice this power, the sky over
 * Maren pales behind its stars.
 */
const UNSETTLED = { usual: 2e-9, power: 1 / 60 };

/**
 * How many times brighter the eye lets the light of a night look, against what it would be if it had settled
 * for the light alone. All of this is chosen: an eye opens for dark land and closes over snow, and it stops
 * at both ends before it is done.
 *
 * @param land How bright level land would look.
 * @param high How far the eye stands above the night, from 0 on the ground to 1 in orbit.
 * @param real Light that the night has, see `NightLamp`.
 */
export function nightGain(land: number, high: number, real: number): number {
  const wide = Math.max(land, 1e-9) * Math.pow(ALOFT, high);
  const lifted = wide < SEEN.usual ? SEEN.usual * Math.pow(wide / SEEN.usual, 1 - LIFTS) : wide;
  const held = lifted / Math.cbrt(1 + Math.pow(lifted / SEEN.most, 3));
  const more = Math.pow(Math.max(real, 0.1 * UNSETTLED.usual) / UNSETTLED.usual, UNSETTLED.power);
  return (held * more) / Math.max(land, 1e-9);
}
