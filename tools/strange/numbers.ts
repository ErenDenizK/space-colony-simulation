/**
 * Looks for what is wrong with the numbers of a world that nobody designed: values that are none or
 * that nature does not allow, and sentences with a hole in them.
 */

import { factRows } from '../../src/app/facts.ts';
import { foundingFacts } from '../../src/app/founding.ts';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { describePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet, type PlanetFacts } from '../../src/core/planet/physics.ts';
import { deriveUnseen } from '../../src/core/planet/unseen.ts';
import type { StrangeWorld } from './draw.ts';

export interface Fault {
  world: string;
  kind: string;
  what: string;
}

/** Every number in some data that is none, with the way that leads to it. */
export function brokenIn(value: unknown, path = '', found: string[] = []): string[] {
  if (typeof value === 'number') {
    if (Number.isNaN(value)) found.push(`${path} is no number`);
  } else if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
    const list = value as unknown as ArrayLike<number>;
    for (let i = 0; i < list.length; i += 1)
      if (!Number.isFinite(list[i]!)) {
        found.push(`${path}[${i}] is ${list[i]}`);
        break;
      }
  } else if (value instanceof Map) {
    for (const [key, item] of value) brokenIn(item, `${path}.${String(key)}`, found);
  } else if (Array.isArray(value)) {
    for (const [i, item] of value.entries()) {
      if (found.length > 20) break;
      brokenIn(item, `${path}[${i}]`, found);
    }
  } else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) brokenIn(item, `${path}.${key}`, found);
  }
  return found;
}

/** What a sentence says when a value behind it was missing. */
const HOLED = /NaN|Infinity|undefined|null|\[object| {2}|(^|\s)[−-]0(\s|$)| ,| \.|\be[+-]\d/;
const ONE_OF_MANY = /(^|\s)1 (days|hours|years|months|weeks)\b/;

export const soundText = (text: string): boolean => !HOLED.test(text) && !ONE_OF_MANY.test(text);

/** Facts that no world can have, whatever its dials say. */
function wrongFacts(facts: PlanetFacts): string[] {
  const { site } = facts;
  const wrong: string[] = [];
  const within = (name: string, value: number, least: number, most: number): void => {
    if (!(value >= least && value <= most)) wrong.push(`${name} is ${value}`);
  };
  within('gravity', facts.gravity, 0.05, 80);
  within('albedo', facts.albedo, 0, 1);
  within('density', facts.densityGramsPerCubicCentimeter, 0.5, 15);
  within('ground temperature', facts.surfaceKelvin, 2.7, 7000);
  within('site temperature', site.temperatureKelvin, 2.7, 7000);
  within('coldest hour', site.temperatureKelvin - site.temperatureSwingKelvin / 2, 2, 7000);
  within('air pressure', facts.surfacePressureBar, 0, 201);
  within('air density', site.airDensity, 0, 1000);
  within('star sine', site.starSine, 0, 1);
  within('panel light', site.panelLight, 0, facts.starlight + 1e-6);
  within('rays', site.radiationMilliSievertPerYear, 0, 5000);
  within('share outside', site.outsideShare, 0, 1);
  within('wind', site.windMetersPerSecond, 0, 150);
  within('molten depth', facts.moltenKilometers, 0, Infinity);
  return wrong;
}

export function faultsOfNumbers({ name, planet }: StrangeWorld): Fault[] {
  const { parameters } = planet;
  const facts = derivePlanet(parameters);
  const data = {
    facts,
    footing: deriveFooting(parameters, facts),
    unseen: deriveUnseen(parameters, facts),
  };
  const texts = [
    describePlanet(parameters, facts),
    ...factRows(parameters, facts).map((row) => row.join(': ')),
    ...foundingFacts(parameters, facts).map(({ text }) => text),
  ];
  return [
    ...brokenIn(data).map((what) => ({ world: name, kind: 'number', what })),
    ...wrongFacts(facts).map((what) => ({ world: name, kind: 'fact', what })),
    ...texts
      .filter((text) => !soundText(text))
      .map((what) => ({ world: name, kind: 'text', what })),
  ];
}
