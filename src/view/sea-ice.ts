/**
 * What the ice on a frozen sea is like: how thick it has grown, what still works at it, and where
 * this world draws its lots.
 *
 * Ice grows until the warmth from below goes through it as fast as it arrives. On a world that is
 * frozen all over, only the rock below the sea sends warmth, some hundredths of a watt on each
 * square meter, so the ice gets kilometers thick, and no crack in it reaches the water. Where part of the
 * sea stays open, currents bring far more, and the sheet stays as thin as it is on Earth.
 */

import { log, smoothstep } from '../core/math.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { RandomStream } from '../core/random.ts';

export interface SeaIce {
  /** 1 where no air protects it from space, and 0 below air. */
  airless: number;
  meters: number;
  /** How far the sea falls and rises below it in one turn, in meters. */
  tideMeters: number;
  /** Where this world begins in the endless field of floes, along x and z in meters. */
  place: readonly [x: number, z: number];
}

/** What a sheet is like that nobody describes: as on Earth. */
export const THIN_ICE: SeaIce = { airless: 0, meters: 2, tideMeters: 1, place: [0, 0] };

/** Ice conducts 567 watts per meter, over its temperature (Klinger 1980). Below the salt of a sea it melts at 271 K. */
const CONDUCTS = 567;
const MELTS_KELVIN = 271;
/**
 * Warmth that currents bring below the ice of a sea that is open elsewhere, in watts per square
 * meter. Measured below the ice of Earth: 2 in a strait of the Arctic, and 8 to 20 at places around
 * Antarctica.
 */
const CURRENTS_BRING = 10;

/** How thick the ice at the settlement has grown, in meters (derived; it leaves out the snow on it). */
export function iceMeters({ site, heatFromBelow, water }: PlanetFacts): number {
  const warmth = heatFromBelow + (water === 'sea' ? CURRENTS_BRING : 0);
  const colder = Math.max(MELTS_KELVIN / Math.min(site.temperatureKelvin, MELTS_KELVIN - 1), 1);
  return (CONDUCTS * log(colder)) / Math.max(warmth, 0.001);
}

/** The world's name decides where it begins, so that no two worlds have the same leads. */
export function seaIce(key: string, facts: PlanetFacts, airless: number): SeaIce {
  const random = new RandomStream(key, 'sea-ice');
  const place = (): number => Math.round(random.between(-6000, 6000));
  return {
    airless,
    meters: iceMeters(facts),
    tideMeters: facts.tideMeters,
    place: [place(), place()],
  };
}

/**
 * How well cracks reach the water, from 0 to 1. On Earth, cracks in glaciers end some 30 m down,
 * because the weight of the ice closes them below that (the border is taken wider here).
 */
export function crackShare({ airless, meters }: SeaIce): number {
  return (1 - airless) * smoothstep(60, 20, meters);
}

/** How well waves below thin ice, or tides, keep its cracks at work, from 0 to 1 (invented form). */
export function workShare(ice: SeaIce): number {
  return Math.max(crackShare(ice), (1 - ice.airless) * smoothstep(0.1, 2, ice.tideMeters));
}
