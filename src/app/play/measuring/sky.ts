/** The world outside: its weather, and what stays the same. */

import { stormWind, waveMeters } from '../../../core/colony/afloat.ts';
import { DAYS_PER_YEAR } from '../../../core/colony/types.ts';
import { GAS_NAMES, type GasName, type PlanetFacts } from '../../../core/planet/physics.ts';
import { seasonOn } from '../../../core/planet/seasons.ts';
import { outsideAt } from '../../../view/eyes/heat.ts';
import { spoken } from '../../dom.ts';
import {
  ALWAYS,
  lasting,
  lastingSince,
  MEAN,
  percent,
  SO_FAR,
  type Draft,
  type Moment,
} from './draft.ts';
import type { Past } from './past.ts';
import { stormOn } from './trouble.ts';

/** Below this pressure there is no wind that anybody could measure, in bar. */
const HARDLY_ANY_AIR = 0.0005;
/** Push of a wind from which on people live by it, in pascals: 4 m/s in the air of Earth. */
const FELT_PASCALS = 10;
/** Hours of a day or kelvin of a year below which nobody notices that anything changes. */
const NOTICED = 1;

const GASES: Record<GasName, string> = {
  co2: 'carbon dioxide',
  n2: 'nitrogen',
  o2: 'oxygen',
  h2: 'hydrogen',
  ch4: 'methane',
};

const celsius = (kelvin: number): string => {
  const value = Math.round(kelvin - 273.15);
  return `${value < 0 ? '−' : ''}${Math.abs(value)}`;
};

/** The wind on a day. The simulation has one wind for all calm days, and one for each storm. */
function windOn(past: Past, { site, stormOpticalDepth }: PlanetFacts, day: number): number {
  const { kind, windMetersPerSecond } = site;
  const storm = stormOn(past, day);
  // A platform drifts with the storm that carries it, and feels hardly more than before.
  return storm && kind !== 'floating'
    ? stormWind(windMetersPerSecond, storm.opticalDepth / stormOpticalDepth)
    : windMetersPerSecond;
}

/**
 * When the temperature holds. The simulation also lets it drift by a few kelvin over decades, and
 * keeps that only for its last day.
 */
function warmthHolds({ facts, clock }: Moment): string {
  const { seasons, temperatureSwingKelvin } = facts.site;
  const hour = clock !== null && temperatureSwingKelvin >= NOTICED;
  const season = seasons.swingKelvin >= NOTICED;
  if (hour) return season ? 'usual for this hour and season' : 'usual for this hour';
  return season ? 'usual for this season' : MEAN;
}

function readWeather(moment: Moment): Draft[] {
  const { past, facts, day, clock } = moment;
  const { site } = facts;
  const storm = stormOn(past, day);
  const drafts: Draft[] = [];
  if (storm)
    drafts.push(
      { name: 'storm', label: 'Storm', ...lastingSince(storm.startDay, day), when: SO_FAR },
      {
        name: 'storm-strength',
        label: 'Strength of the storm',
        value: spoken(Number((storm.opticalDepth / facts.stormOpticalDepth).toFixed(1))),
        unit: 'times an ordinary one',
      },
    );
  const wind = windOn(past, facts, day);
  const isWindy = 0.5 * site.airDensity * site.windMetersPerSecond ** 2 >= FELT_PASCALS;
  drafts.push({
    name: 'temperature',
    label: 'Outside',
    value: celsius(outsideAt(facts, day, clock).temperatureKelvin),
    unit: '°C',
    when: warmthHolds(moment),
    telling: isWindy ? 0.2 : 0.7,
    past: past.dailyLineOf(
      'temperature',
      day,
      (on) => outsideAt(facts, on, null).temperatureKelvin - 273.15,
    ),
  });
  if (site.pressureBar > HARDLY_ANY_AIR)
    drafts.push({
      name: 'wind',
      label: 'Wind',
      value: spoken(Number(wind.toFixed(1))),
      unit: 'm/s',
      when: storm ? 'now, in the storm' : MEAN,
      telling: isWindy ? 0.7 : 0.2,
      past: past.dailyLineOf('wind', day, (on) => windOn(past, facts, on)),
    });
  if (site.kind === 'sea') {
    const waves = (on: number): number => waveMeters(facts, windOn(past, facts, on));
    drafts.push({
      name: 'waves',
      label: 'Waves',
      value: spoken(Number(waves(day).toFixed(1))),
      unit: 'm',
      when: storm ? 'now, in the storm' : MEAN,
      past: past.dailyLineOf('waves', day, waves),
    });
  }
  if (facts.star && site.seasons.winterLight < 0.95) {
    const light = (on: number): number => seasonOn(site.seasons, facts.yearDays, on).light;
    drafts.push({
      name: 'daylight',
      label: 'Daylight',
      value: percent(light(day)),
      unit: '% of the yearly mean',
      when: 'today, in clear air',
      past: past.dailyLineOf('daylight', day, light),
    });
  }
  return drafts;
}

/** What stays the same for as long as anybody will live here. */
function readWorld({ facts }: Moment): Draft[] {
  const { site, air, star, yearDays } = facts;
  const { pressureBar } = site;
  const drafts: Draft[] = [];
  const main = GAS_NAMES.reduce((a, b) => (air[b] > air[a] ? b : a));
  if (pressureBar > HARDLY_ANY_AIR)
    drafts.push(
      {
        name: 'pressure',
        label: 'Air pressure',
        value: spoken(pressureBar < 0.01 ? pressureBar * 1000 : pressureBar),
        unit: pressureBar < 0.01 ? 'mbar' : 'bar',
        when: MEAN,
        telling: 0.1,
      },
      {
        name: 'air',
        label: 'Air outside',
        value: percent(air[main]),
        unit: `% ${GASES[main]}`,
        when: ALWAYS,
      },
    );
  else drafts.push({ name: 'pressure', label: 'Air pressure', value: 'Almost none', when: ALWAYS });
  drafts.push(
    {
      name: 'gravity',
      label: 'Gravity',
      value: spoken(facts.gravity / 9.81),
      unit: 'of Earth’s',
      when: ALWAYS,
      telling: 0.05,
    },
    {
      name: 'radiation',
      label: 'Radiation',
      value: spoken(
        site.radiationMilliSievertPerYear + site.beltMilliSievertPerDay * DAYS_PER_YEAR,
      ),
      unit: 'mSv a year',
      when: `${MEAN}, without cover`,
    },
    {
      name: 'starlight',
      label: 'Starlight',
      value: star ? spoken(facts.insolationEarth) : 'None',
      unit: star ? 'of Earth’s' : '',
      when: star ? MEAN : ALWAYS,
    },
  );
  if (site.dayHours > 0)
    drafts.push({
      name: 'day',
      label: 'One day',
      ...(site.dayHours > 72
        ? { value: spoken(site.dayHours / 24), unit: 'days' }
        : { value: spoken(site.dayHours), unit: 'hours' }),
      when: ALWAYS,
    });
  if (yearDays !== null)
    drafts.push({ name: 'year', label: 'One year', ...lasting(yearDays), when: ALWAYS });
  return drafts;
}

/** The world as it is, whether anybody lives there or not. */
export const readSky = (moment: Moment): Draft[] => [...readWeather(moment), ...readWorld(moment)];
