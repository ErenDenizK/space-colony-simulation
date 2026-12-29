/**
 * How high above the still sea a sea changes its beach, for the border between shore and dry land.
 *
 * Above that height the shore looks as dry land does, so dry land can take over there and nobody
 * sees where. Each rule here belongs to one in `shoreAt`, `wash`, or `iceAt` of the shaders, with
 * whatever chance adds to it at its highest, and for a place where the waves arrive in full. Two
 * things are no part of it, because dry land has them as well: how the sea evens out the ground
 * beside it, and the damp rim that an eye far away sees. See `BESIDE_SEA`.
 */

import { lerp, smoothstep } from '../core/math.ts';
import type { SeaIce } from './sea-ice.ts';
import type { SeaCauses } from './sea.ts';
import { HIGHEST_SHARE, type Lay } from './shore.ts';
import { Water } from './water.ts';

/** Weather to look at, in units of the usual storm. None is stronger than the last. See `windIn`. */
const STORMS = [0, 0.5, 1, 1.25];
/** Where the climate has more ice than this, the sea is one closed sheet, whatever chance adds. */
const CLOSED_ICE = 0.8;
/** Chance frays the edge of the water by up to so much, in meters. */
const FRAYED = 0.031;
/** The edge of the damp ground blurs while it dries, in meters per second. */
const DRIES = 0.012;
/** Up to here, quiet water has left rings, in meters. Every coast has a bay without waves. */
const RINGS = 1.4;
/** A storm that climbs less than this has left no line, in meters. */
const LEAST_LINE = 0.12;
/** Chance moves the line of the last storm by up to this share of its height. */
const STRAYS = 0.22;
/** What a falling tide leaves on its beach ends so high above the last high water, in meters. */
const STRAND = 0.9;

type Uniforms = Water['uniforms'];

/**
 * Where the last flake of foam lies, in lines of the last storm, or 0 without any. They thin out from
 * 0.9 to 2.2 lines, and the shader draws none where they would cover less than 2 % of the ground.
 */
function flakesEnd(stormy: number): number {
  const least = 0.02 / (0.62 * stormy);
  if (!(least < 1)) return 0;
  // `smoothstep`, solved for its place.
  return lerp(2.2, 0.9, 0.5 - Math.sin(Math.asin(1 - 2 * least) / 3));
}

/** What the waves and the last storm reach, in meters. */
function reachedBy({ uRun, uPlane, uRipple, uCaps }: Uniforms): number {
  const [rise, climb, turns, slope] = uRun as unknown as [number, number, number, number];
  // Water, and the damp edge that it leaves. The shader forgets a wave after three more have come.
  const seconds = (3 - 0.5 * turns) * uPlane[2]!;
  const damp = rise + climb * HIGHEST_SHARE + FRAYED + DRIES * seconds;
  const line = uRipple[3]!;
  // Snow has melted there, and nothing is left that the wind has pressed into the ground.
  const washed = 1.5 * Math.max(line, LEAST_LINE);
  if (line < LEAST_LINE) return Math.max(damp, washed);
  // The heaps of pebbles end at 1.22 lines. Flakes of foam go on, in a sea that foams enough.
  const stormy = smoothstep(0.012, 0.06, uCaps[1]!) * uCaps[2]!;
  const strewn = line * (Math.max(1.22, flakesEnd(stormy)) + STRAYS);
  // Arcs of dark grains, as wide as the largest pixel that shows them makes them.
  const arcs = rise + 1.42 * climb + 0.015 + 2 * (0.42 * slope + 0.001);
  return Math.max(damp, washed, strewn, arcs);
}

/** How high ice stands on the beach that it has frozen to, in meters. */
function footOf({ uIce, uShell, uSheet, uRun }: Uniforms): number {
  const [heaps, works, airless] = [uIce[1]!, uShell[1]!, uSheet[1]!];
  // In the thinnest air, loose blocks lie all the way up the beach, and none of them is the last.
  if (airless > 0 && airless < 0.5) return Infinity;
  const foot = lerp(lerp(0.08, 0.22 + 0.24 * heaps, works), 0.05, airless);
  // Without air, the rim breaks against the land itself.
  return airless > 0 ? Math.max(foot, 1.5 * Math.max(uRun[3]!, 0.012)) : foot;
}

/**
 * The highest place where the sea of a world changes the ground, in any weather, in meters above
 * the still sea. `ices` holds the shares of ice that the climate has around the town. Where a tide
 * bares its bed, the height counts from the last high water.
 */
export function highestMark(
  causes: SeaCauses,
  lay: Lay,
  sheet: SeaIce,
  ices: readonly number[],
  isBared = false,
): number {
  const [least, most] = [Math.min(...ices), Math.max(...ices)];
  const isClosed = least > CLOSED_ICE;
  const marks = [isBared ? STRAND : 0, isClosed ? 0 : RINGS];
  const water = new Water(causes, lay, 1, least, { ratio: 1, least: 1 }, undefined, sheet);
  const { uniforms } = water;
  // Lower waves are less steep and may climb higher, so the two ends alone do not tell.
  for (let step = 0; step <= 4; step += 1) {
    water.freeze(lerp(least, most, step / 4));
    if (uniforms.uIce[0]! > 0) marks.push(footOf(uniforms));
    // Below a closed sheet no wave runs, but storms have buried the stones that lay there.
    if (isClosed) marks.push(1.1 * uniforms.uRipple[3]!);
    else
      for (const storm of STORMS) {
        water.setStorm(causes.stormDepth * storm);
        marks.push(reachedBy(uniforms));
      }
  }
  return Math.max(...marks);
}
