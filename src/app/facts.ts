/** What follows from the values of a planet, as short rows that anyone can read. */

import { spokenDays } from '../core/colony/colony.ts';
import { findMolten } from '../core/planet/below.ts';
import type { PlanetParameters } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { spoken } from './dom.ts';

/** Width of our Moon in the sky, in degrees. */
const MOON_DEGREES = 0.52;

function pressure(bar: number): string {
  if (bar < 0.0005) return 'Almost none';
  return bar < 0.01 ? `${spoken(bar * 1000)} millibars` : `${spoken(bar)} bar`;
}

function celsius(kelvin: number): string {
  const value = Math.round(kelvin - 273.15);
  return `${value < 0 ? '−' : ''}${Math.abs(value)} °C`;
}

/** An amount with its unit, and a single one without the s. */
function counted(amount: number, unit: string): string {
  const said = spoken(amount);
  return `${said} ${unit}${said === '1' ? '' : 's'}`;
}

function dayInWords({ tidallyLocked }: PlanetParameters, { star, site }: PlanetFacts): string {
  if (!star) return 'No sun rises';
  if (tidallyLocked) return 'Never ends';
  if (site.dayHours <= 0) return 'None in this season';
  return site.dayHours > 72 ? counted(site.dayHours / 24, 'day') : counted(site.dayHours, 'hour');
}

/** What the giant and the way from home mean for this world, where it has them. */
function neighborRows(facts: PlanetFacts): [string, string][] {
  const { giant, supply } = facts;
  const rows: [string, string][] = [];
  if (giant) {
    const width = Math.round(giant.widthDegrees / MOON_DEGREES);
    rows.push([
      'Giant in the sky',
      giant.heightDegrees > -giant.widthDegrees / 2
        ? `${width} times as wide as our Moon`
        : 'Never rises here',
    ]);
    if (giant.eclipseHours > 0 && giant.heightDegrees > 0)
      rows.push(['Longest eclipse', counted(giant.eclipseHours, 'hour')]);
  }
  const molten = findMolten(facts);
  if (molten)
    rows.push([
      molten.what === 'rock' ? 'Molten rock' : 'Water under the ice',
      `${spoken(molten.kilometers)} km down`,
    ]);
  if (supply) {
    rows.push(['Ships', `Every ${spokenDays(supply.intervalDays)}`]);
    rows.push(['Flight from home', spokenDays(supply.flightDays)]);
  }
  return rows;
}

export function factRows(parameters: PlanetParameters, facts: PlanetFacts): [string, string][] {
  const { site } = facts;
  return [
    ['Gravity', `${spoken(facts.gravity / 9.81)} of Earth’s`],
    ['Temperature', celsius(site.temperatureKelvin)],
    ['Air pressure', pressure(site.pressureBar)],
    ['Starlight', facts.star ? `${spoken(facts.insolationEarth)} of Earth’s` : 'None'],
    ['Day', dayInWords(parameters, facts)],
    ['Year', facts.yearDays === null ? 'None' : counted(facts.yearDays, 'day')],
    ...neighborRows(facts),
  ];
}

/** An hour of the day, given as a share of it, to ten minutes. */
export function hourOf(share: number): string {
  const minutes = Math.round(share * 24 * 6) * 10;
  return `${Math.floor(minutes / 60) % 24}:${String(minutes % 60).padStart(2, '0')}`;
}
