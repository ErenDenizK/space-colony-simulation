/** Power by where it comes from and where it goes, and what runs, breaks, and waits. */

import {
  BATTERY_KILOWATT_HOURS,
  GENERATORS,
  GREENHOUSE_FEEDS,
} from '../../../core/colony/content.ts';
import { generatorOutput } from '../../../core/colony/systems/power.ts';
import { DAYS_PER_YEAR, type Sample, type StructureKind } from '../../../core/colony/types.ts';
import { clamp } from '../../../core/math.ts';
import { seasonOn } from '../../../core/planet/seasons.ts';
import { spoken } from '../../dom.ts';
import type { MeasureName } from '../measures.ts';
import {
  amount,
  COUNTED,
  inKilowatts,
  inMegawattHours,
  lasting,
  lastingSince,
  lastYear,
  NOW,
  percent,
  shared,
  SO_FAR,
  type Draft,
  type Moment,
} from './draft.ts';
import { blightOn, fuelDaysOn } from './trouble.ts';

const SHARE_OF_NEED = '% of the need';
/** A single day would miss a dark spell between two counts, so the simulation keeps a mean. */
const SINCE_COUNT = 'mean of the 100 days before the last count';

const powerShare = ({ powerGeneration, powerDemand }: Sample): number =>
  powerGeneration / Math.max(powerDemand, 1e-6);

/** Whom the power reaches, in the order in which the town serves them. */
const SERVED = [
  ['power-homes', 'Power for homes', ({ lifeSupport }: Sample) => lifeSupport],
  ['power-greenhouses', 'Power for crops', ({ farming }: Sample) => farming],
  ['power-works', 'Power for works', ({ industry }: Sample) => industry],
] as const;

const SOURCES: Partial<Record<StructureKind, readonly [MeasureName, string]>> = {
  reactor: ['reactors', 'Reactors'],
  'solar-field': ['solar', 'Solar fields'],
  'wind-turbine': ['turbines', 'Wind turbines'],
  'high-kite': ['kites', 'High kites'],
  'heat-well': ['wells', 'Heat wells'],
};

/**
 * What all generators of one kind give when they are new and well kept, in kilowatts. Nobody
 * writes down how worn each of them is, so the town gets less than this.
 */
export function atBest(
  { past, facts }: Pick<Moment, 'past' | 'facts'>,
  kind: StructureKind,
  day: number,
  technology: number,
): number {
  const light =
    kind === 'solar-field' ? seasonOn(facts.site.seasons, facts.yearDays, day).light : 1;
  // Whoever knows more gets more out of the same machine, as in `measurePowerSupply`.
  return past.works(day, kind) * generatorOutput(facts, kind) * (1 + 0.15 * technology) * light;
}

function readPower(moment: Moment, sample: Sample): Draft[] {
  const { past, day } = moment;
  const share = powerShare(sample);
  const drafts: Draft[] = [
    {
      name: 'power',
      label: 'Power',
      value: percent(Math.min(share, 9.99)),
      unit: SHARE_OF_NEED,
      when: COUNTED,
      level: clamp(share, 0, 1),
      telling: 0.9,
      past: past.lineOf('power', day, (one) => Math.min(3, powerShare(one))),
      says: shared,
    },
    {
      name: 'power-made',
      label: 'Power made',
      value: spoken(sample.powerGeneration),
      unit: 'kW',
      when: COUNTED,
      past: past.lineOf('power-made', day, ({ powerGeneration }) => powerGeneration),
      says: inKilowatts,
    },
    {
      name: 'power-needed',
      label: 'Power needed',
      value: spoken(sample.powerDemand),
      unit: 'kW',
      when: COUNTED,
      past: past.lineOf('power-needed', day, ({ powerDemand }) => powerDemand),
      says: inKilowatts,
    },
  ];
  for (const [name, label, read] of SERVED)
    drafts.push({
      name,
      label,
      value: percent(read(sample)),
      unit: SHARE_OF_NEED,
      when: SINCE_COUNT,
      level: read(sample),
      past: past.lineOf(name, day, read),
      says: shared,
    });
  for (const kind of GENERATORS) {
    const source = SOURCES[kind];
    if (!source || past.stands(day, kind) === 0) continue;
    const [name, label] = source;
    drafts.push({
      name,
      label,
      value: spoken(atBest(moment, kind, day, sample.technology)),
      unit: 'kW',
      when: `${past.works(day, kind)} running now, at their best`,
      past: past.lineOf(name, day, (one) => atBest(moment, kind, one.day, one.technology)),
      says: inKilowatts,
    });
  }
  return drafts;
}

export function readWorks(moment: Moment): Draft[] {
  const { past, facts, day, sample } = moment;
  const drafts = sample ? readPower(moment, sample) : [];
  const { site } = facts;
  const fuel = fuelDaysOn(past, day);
  if (fuel !== null)
    drafts.push({
      name: 'fuel',
      label: 'Reactor fuel',
      ...lasting(fuel),
      when: 'now, in the fullest reactor',
      past: past.dailyLineOf('fuel', day, (on) => fuelDaysOn(past, on) ?? 0),
      says: lasting,
    });
  const batteries = (on: number): number =>
    (past.works(on, 'battery-bank') * BATTERY_KILOWATT_HOURS) / 1000;
  if (past.stands(day, 'battery-bank') > 0)
    drafts.push({
      name: 'batteries',
      label: 'Batteries',
      value: spoken(batteries(day)),
      unit: 'MWh',
      when: `${past.works(day, 'battery-bank')} running now, at their best`,
      past: past.dailyLineOf('batteries', day, batteries),
      says: inMegawattHours,
    });
  const frost = past.lack('warmth', day);
  if (frost)
    drafts.push({
      name: 'frost',
      label: /cooled/.test(frost.told.text) ? 'Heat indoors' : 'Frost indoors',
      ...lastingSince(frost.since, day),
      when: SO_FAR,
    });
  if (site.kind === 'floating')
    drafts.push({
      name: 'balloons',
      label: 'Balloons',
      value: amount(past.works(day, 'lifting-envelope')),
      unit: `of ${past.stands(day, 'lifting-envelope')} hold`,
      level:
        past.works(day, 'lifting-envelope') / Math.max(1, past.stands(day, 'lifting-envelope')),
      past: past.dailyLineOf('balloons', day, (on) => past.works(on, 'lifting-envelope')),
    });
  if (site.kind === 'sea') {
    const lost = past.stood(day, 'raft') - past.stands(day, 'raft');
    drafts.push({
      name: 'rafts',
      label: 'Rafts',
      value: amount(past.stands(day, 'raft')),
      unit: 'afloat',
      when: lost > 0 ? `now, and ${lost} lost so far` : NOW,
      past: past.dailyLineOf('rafts', day, (on) => past.stands(on, 'raft')),
    });
  }

  const blight = blightOn(past, day);
  const greenhouses = past.works(day, 'greenhouse');
  const technology = sample?.technology ?? 0;
  const fed = greenhouses * GREENHOUSE_FEEDS * (1 + 0.35 * technology) * (1 - (blight?.share ?? 0));
  drafts.push({
    name: 'greenhouses',
    label: 'Greenhouses',
    value: amount(greenhouses),
    unit: `for ${amount(Math.floor(fed))} people at best`,
    level: clamp(fed / Math.max(1, past.people.on(day)), 0, 1),
    past: past.dailyLineOf('greenhouses', day, (on) => past.works(on, 'greenhouse')),
  });
  if (blight)
    drafts.push({
      name: 'crops',
      label: 'Crop disease',
      value: percent(blight.share),
      unit: '% of the harvest lost',
      level: 1 - blight.share,
      past: past.dailyLineOf('crops', day, (on) => blightOn(past, on)?.share ?? 0),
      says: shared,
    });

  const running = past.works(day);
  const standing = past.stands(day);
  const yearlyBreaks = (on: number): number => past.breakdowns.within(on, DAYS_PER_YEAR);
  drafts.push(
    {
      name: 'buildings',
      label: 'Running',
      value: amount(running),
      unit: `of ${amount(standing)} machines and buildings`,
      level: running / Math.max(1, standing),
      past: past.dailyLineOf('buildings', day, (on) => past.works(on)),
    },
    {
      name: 'breakdowns',
      label: 'Broke down',
      value: amount(yearlyBreaks(day)),
      when: lastYear(day),
      past: past.dailyLineOf('breakdowns', day, yearlyBreaks),
    },
    {
      name: 'waiting',
      label: 'Waiting',
      value: amount(past.waiting.on(day)),
      unit: 'for spare parts',
      past: past.dailyLineOf('waiting', day, (on) => past.waiting.on(on)),
    },
    {
      name: 'repairs',
      label: 'Under repair',
      value: amount(past.repairs.on(day)),
      past: past.dailyLineOf('repairs', day, (on) => past.repairs.on(on)),
    },
  );
  return drafts;
}
