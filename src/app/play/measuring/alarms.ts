/**
 * How much each reading asks for attention, from 0 for nothing to 1 for a matter of life and death.
 *
 * An alarm rises on the day on which people notice something, and it falls in two steps. Once the
 * trouble is over, the reading keeps just enough of its alarm to stay in sight for some time,
 * because a store that has run empty once mostly does so again. Without that, places on the screen
 * would change to and fro while years pass.
 *
 * All of it follows from the record up to the day, and never from what comes later. The limits are
 * chosen by what came before the end of colonies, and by what goes by in good years.
 */

import { foodTargetDays } from '../../../core/colony/systems/life-support.ts';
import { DAYS_PER_YEAR, type Sample, type ShortageKind } from '../../../core/colony/types.ts';
import { clamp } from '../../../core/math.ts';
import type { MeasureName } from '../measures.ts';
import type { Past } from './past.ts';
import {
  blightOn,
  fuelWarningOn,
  isLastFuel,
  outbreakOn,
  stormOn,
  strikeOn,
  voteOn,
} from './trouble.ts';

/** From here on, a reading asks for a place among the few that stand on the screen all the time. */
export const ASKS = 0.4;
/** From here on, people die of it now or soon. */
export const DANGER = 0.75;
/** Days for which a reading stays in sight after its trouble is over. */
const STAYS_DAYS = 2.5 * DAYS_PER_YEAR;
/** The past is asked in steps of so many days. No shortage is over sooner than that. */
const GRID_DAYS = 40;

/** Rises from 0 to 1 while a value falls from one limit to another. */
const below = (value: number, from: number, to: number): number =>
  clamp((from - value) / (from - to), 0, 1);

type Alarm = (past: Past, day: number) => number;

/** An alarm that holds as long as a shortage does. */
const lacking =
  (kind: ShortageKind, height: number): Alarm =>
  (past, day) =>
    past.lack(kind, day) ? height : 0;

/** An alarm that follows the last count of the town. */
const counted =
  (read: (sample: Sample) => number): Alarm =>
  (past, day) => {
    const sample = past.sampleOn(day);
    return sample ? read(sample) : 0;
  };

const worst =
  (...alarms: readonly Alarm[]): Alarm =>
  (past, day) =>
    Math.max(...alarms.map((alarm) => alarm(past, day)));

/** How many lived here a year ago. */
const peopleBefore = (past: Past, day: number): number =>
  Math.max(1, past.people.on(Math.max(0, day - DAYS_PER_YEAR)));

/** Share of the people that is gone after a year. */
const lostIn = (past: Past, day: number): number =>
  1 - past.people.on(day) / peopleBefore(past, day);

/** How far the food in store fills the barns that this council wants. */
export const foodLevel = ({ foodDays, caution }: Sample): number =>
  foodDays / foodTargetDays(caution);

/** How many people have to go in a year until nothing is as important, as a share of them. */
const GREAT_LOSS = 0.4;

const ALARMS: Partial<Record<MeasureName, Alarm>> = {
  people: (past, day) =>
    past.people.on(day) === 0 ? 1 : clamp(lostIn(past, day) / GREAT_LOSS, 0, 1),
  deaths: (past, day) =>
    clamp(past.deaths.within(day, DAYS_PER_YEAR) / peopleBefore(past, day) / GREAT_LOSS, 0, 1),
  mood: counted(({ morale }) => below(morale, 0.5, 0.2) * 0.7),
  strike: (past, day) => (strikeOn(past, day) ? 0.35 : 0),
  leaving: (past, day) => (voteOn(past, day) ? 0.85 : 0),
  illness: (past, day) => [0, 0.1, 0.35, 0.95][outbreakOn(past, day)?.weight ?? 0]!,
  houses: lacking('housing', 0.3),
  food: worst(
    lacking('food', 0.95),
    // In good years, stores fall to about two thirds now and then, and fill up again.
    counted((sample) => Math.max(below(foodLevel(sample), 0.7, 0), below(sample.foodDays, 90, 10))),
  ),
  water: worst(
    lacking('water', 0.95),
    counted(({ waterDays }) => below(waterDays, 80, 10)),
  ),
  oxygen: worst(
    lacking('oxygen', 1),
    counted(({ oxygenDays }) => below(oxygenDays, 60, 10)),
  ),
  nitrogen: worst(
    lacking('nitrogen', 0.5),
    // From this share on, a small fire takes whole rooms, as in `fire.ts`.
    counted(({ oxygenShare }) => clamp((oxygenShare - 0.37) / 0.08, 0, 0.8)),
  ),
  parts: lacking('parts', 0.5),
  electronics: lacking('electronics', 0.5),
  frost: lacking('warmth', 0.95),
  power: worst(
    counted(({ lifeSupport, farming, industry }) =>
      clamp((1 - lifeSupport) * 4 + (1 - farming) * 0.5 + (1 - industry) * 0.15, 0, 1),
    ),
    // A storm passes. Beds that stay dark for a year empty the stores.
    (past, day) =>
      past.meanOf(day, 4, ({ farming, industry }) => 1 - farming + (1 - industry) * 0.15),
  ),
  fuel: (past, day) => {
    const warning = fuelWarningOn(past, day);
    return warning ? (isLastFuel(warning.text) ? 0.8 : 0.45) : 0;
  },
  balloons: lacking('lift', 0.9),
  rafts: lacking('rafts', 0.45),
  crops: (past, day) => {
    const blight = blightOn(past, day);
    if (!blight) return 0;
    // Up to rules 19, its first line said so, and since then the one about the second sowing does.
    const isGreat = [blight.source, blight.event].some((id) => past.state.log[id]!.weight === 3);
    // Whoever hears that it is in the pipes knows that it can take the next harvest as well.
    return isGreat ? 0.45 + 0.4 * blight.share : 0.45 * blight.share;
  },
  storm: (past, day) => clamp((stormOn(past, day)?.opticalDepth ?? 0) / 30, 0, 0.35),
};

/** The alarms of one colony on any day. */
export class Alarms {
  private readonly past: Past;
  /** How high each alarm was in every step of the past that somebody has asked for. */
  private readonly steps = new Map<MeasureName, number[]>();

  constructor(past: Past) {
    this.past = past;
  }

  /** How much a reading asks for attention, with what is left of an alarm that is over. */
  on(name: MeasureName, day: number): number {
    const alarm = ALARMS[name];
    if (!alarm) return 0;
    const now = alarm(this.past, day);
    if (now >= ASKS) return now;
    const last = Math.floor(day / GRID_DAYS);
    for (let step = last; step >= 0 && step * GRID_DAYS > day - STAYS_DAYS; step -= 1)
      if (this.inStep(name, alarm, step) >= ASKS) return ASKS;
    return now;
  }

  private inStep(name: MeasureName, alarm: Alarm, step: number): number {
    let known = this.steps.get(name);
    if (!known) this.steps.set(name, (known = []));
    return (known[step] ??= alarm(this.past, step * GRID_DAYS));
  }
}
