/**
 * What the ground would feel like under a boot: hard or loose, wet or frozen, and how long it
 * remembers a step. A picture of the ground has to be drawn from these numbers.
 */

import { clamp, exp, lerp, power, smoothstep } from '../math.ts';
import type { PlanetParameters } from './parameters.ts';
import type { PlanetFacts } from './physics.ts';

export interface Footing {
  /** Usual size of a loose grain. */
  grainMillimeters: number;
  /** Share of the open ground that lies loose, against rock, ice, and crust. 0 to 1. */
  loose: number;
  /** How far ice glues the grains together. 1 is as hard as concrete. */
  frozen: number;
  /** How wet the open ground is with a liquid, 0 to 1. At a shore, ground is wetter than this. */
  wet: number;
  /** The liquid that wets it. Null where nothing on the ground is liquid. */
  liquid: 'water' | 'methane' | null;
  /** Share of the ground at the settlement under snow or frost that has fallen from the air. */
  snow: number;
  /** How far snow grains have grown together into crust: 0 is powder, 1 is ice that bears a rover. */
  crusted: number;
  /** How deep the boot of a person in a suit goes into the loose parts. */
  sinkMillimeters: number;
  /** How well loose ground holds the edge of a print, from 0 for dry sand to 1. */
  holdsEdges: number;
  /** How strongly dust clings to boots, walls, and glass, 0 to 1. */
  clings: number;
  /** How often the wind can lift loose grains: gusts over the wind that this takes. 0 without air. */
  windReach: number;
  /** Distance between two ripples of loose grains. 0 where the wind moves none. */
  rippleMeters: number;
  /** Days until wind, falling dust, or small impacts have wiped out a print. */
  printDays: number;
}

const GAS_CONSTANT = 8.314;
/** Mass of an adult in a suit, and the area of one sole. */
const WALKER_KILOGRAMS = 120;
const SOLE_SQUARE_METERS = 0.03;
/** Strong gust over the mean wind, its share of the time, and friction speed over wind speed at 2 m. */
const GUST = 2;
const GUST_SHARE = 0.01;
const FRICTION = 0.05;
/** Force between grains, in newtons per meter. */
const GRIP = 3e-4;

/** Air that streams past the ground: its density, and its density-free viscosity. */
function streamOf(facts: PlanetFacts): { density: number; viscosity: number } | null {
  const { pressureBar, temperatureKelvin: kelvin } = facts.site;
  if (pressureBar < 1e-6) return null;
  const density = (pressureBar * 1e5 * facts.meanMolarMass * 1e-3) / (GAS_CONSTANT * kelvin);
  return { density, viscosity: (1.8e-5 * power(kelvin / 288, 0.7)) / density };
}

/**
 * The threshold at which wind lifts grains follows Shao and Lu 2000
 * (https://doi.org/10.1029/2000JD900304), which also names the size that goes first. Ripples
 * grow with the thickness of the calm layer above the ground, as the two-thirds power of the
 * viscosity, from 10 cm on Earth to the 2 to 3 m that rovers met on Mars (Lapotre and others 2016,
 * https://doi.org/10.1126/science.aaf3206). How deep a boot sinks is its pressure over the
 * stiffness of the ground. The stiffness of each material is an estimate, set so that a boot sinks
 * about 1 cm on the Moon, 2 cm in dry sand, and a hand's width in fresh snow.
 */
export function deriveFooting(parameters: PlanetParameters, facts: PlanetFacts): Footing {
  const { waterCoverage, groundIceShare, internalHeat, hazeOpticalDepth } = parameters;
  const { gravity, surfacePressureBar: bar } = facts;
  const kelvin = facts.site.temperatureKelvin;
  const stream = streamOf(facts);

  // Only liquids that can stand open at this heat and pressure wet the ground.
  const water = smoothstep(271, 275, kelvin) * smoothstep(400, 365, kelvin);
  const rain = clamp(waterCoverage * 1.3 + groundIceShare * 0.3, 0, 1);
  const waterWet = bar > 0.02 ? water * rain * 0.7 : 0;
  const methaneBar = facts.air.ch4 * bar;
  const methaneWet =
    smoothstep(88, 91, kelvin) * smoothstep(112, 98, kelvin) * smoothstep(0.01, 0.08, methaneBar);
  const wet = Math.max(waterWet, methaneWet * 0.55);
  const liquid = wet < 0.02 ? null : waterWet >= methaneWet * 0.55 ? 'water' : 'methane';

  const cold = smoothstep(274, 262, kelvin);
  // Under thin air, the ice has left the top of the ground, and only deeper ground is hard.
  const kept = 0.25 + 0.75 * smoothstep(0.01, 0.2, bar);
  // In deep cold, ice is a rock among rocks and no longer creeps between the grains.
  const creeps = 0.3 + 0.7 * smoothstep(110, 220, kelvin);
  const frozen = cold * kept * creeps * clamp(groundIceShare * 1.1 + waterCoverage * 0.5, 0, 1);
  const snow = clamp(
    Math.max(
      cold * smoothstep(0.1, 0.5, waterCoverage) * smoothstep(0.01, 0.1, bar),
      smoothstep(0.0002, 0.05, facts.frostBar),
    ),
    0,
    1,
  );
  // Snow bakes together near its melting point and stays powder for ages in deep cold.
  const crusted = snow * smoothstep(190, 268, kelvin);

  // Without wind, small impacts grind the ground to flour. Wind carries flour off and leaves sand.
  const solid = kelvin < 150 ? 1_000 : 2_700;
  const sandMeters = Math.sqrt(GRIP / (solid * gravity));
  const grainMeters = stream && bar > 1e-3 ? sandMeters : 6e-5;

  const bare =
    clamp(1 - 0.8 * frozen - 0.55 * smoothstep(0.08, 0.6, internalHeat), 0.05, 1) * (1 - 0.6 * wet);
  const loose = lerp(bare, 1 - 0.85 * (crusted / Math.max(snow, 1e-6)), snow);

  // Pascals per meter of depth.
  const soil = 8e5 * (1 + (stream ? 0.9 : 0)) * (1 + 0.5 * wet) * (1 + 12 * frozen * frozen);
  const powder = 1.6e5 * (1 + 40 * crusted * crusted);
  const stiffness = 1 / (snow / powder + (1 - snow) / soil);
  const sinkMillimeters = Math.min(
    400,
    ((WALKER_KILOGRAMS * gravity) / SOLE_SQUARE_METERS / stiffness) * 1_000,
  );

  // Edges stand when grains are sharp and fine, damp, or stick as snow does.
  const flour = 1 - smoothstep(6e-5, 1.4e-4, grainMeters);
  const holdsEdges = clamp(0.15 + 0.75 * flour + 1.1 * wet * (1 - wet) + 0.6 * snow, 0, 1);
  const dry = (1 - wet) * (1 - snow) * (1 - 0.7 * frozen);
  const clings = clamp(dry * (bar < 1e-3 ? 1 : 0.65 * exp(-bar / 3)), 0, 1);

  let windReach = 0;
  let rippleMeters = 0;
  let buried = 0;
  if (stream) {
    const threshold = Math.sqrt(
      0.0123 *
        ((solid / stream.density) * gravity * grainMeters + GRIP / (stream.density * grainMeters)),
    );
    const gust = facts.site.windMetersPerSecond * GUST * FRICTION;
    windReach = (gust / threshold) * (1 - 0.8 * wet) * (1 - 0.7 * frozen) * (1 - 0.7 * crusted);
    // Once a grain flies, its landing kicks up others, so far weaker wind keeps ripples moving.
    if (windReach > 0.25)
      rippleMeters = clamp(0.1 * power(stream.viscosity / 1.5e-5, 2 / 3), 0.03, 4);
    if (windReach > 1) {
      // Bagnold's law for the mass that a width of one meter carries, in gusts.
      const carried = ((1.5 * stream.density) / gravity) * power(gust, 3) * (1 - 1 / windReach);
      buried = (carried * 86_400 * GUST_SHARE) / (solid * 0.6 * 0.3);
    }
  }
  // Dust in the air falls out about once in two months: a few hundredths of a millimeter each time.
  const settled = stream ? (hazeOpticalDepth * 6e-6) / 60 : 0;
  // On the Moon, small impacts turn over the top millimeter in about a million years.
  const churned = 1e-3 / 3.65e8;
  const depth = Math.max(sinkMillimeters, 0.2) / 1_000;
  const printDays = depth / (buried + settled + churned);

  return {
    grainMillimeters: grainMeters * 1_000,
    loose,
    frozen,
    wet,
    liquid,
    snow,
    crusted,
    sinkMillimeters,
    holdsEdges,
    clings,
    windReach,
    rippleMeters,
    printDays,
  };
}
