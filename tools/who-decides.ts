/**
 * Counts the towns in which a visitor meets somebody who decides and somebody who disagrees.
 *
 *   node tools/who-decides.ts                      100 towns, the first 504 days
 *   node tools/who-decides.ts --lives --years 100  how many towns still have people at the end
 *
 * Half of the towns stand on known worlds and half on drawn ones, and all of them build themselves,
 * as the shared one does. `--name` keeps every town in `output/<name>.json`, `--show 5` prints the
 * disputes of some towns, and `--part 1/2` runs one half, for two cores. `--skip 100 --towns 200`
 * takes a hundred others.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { runColonyUntil } from '../src/core/colony/engine.ts';
import { DAYS_PER_YEAR, type ColonyEvent, type ColonyState } from '../src/core/colony/types.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { generatePlanet } from '../src/core/planet/generate.ts';
import type { Planet } from '../src/core/planet/parameters.ts';
import { PRESETS } from '../src/core/planet/presets.ts';

const given = process.argv.slice(2);
const option = (name: string, otherwise: string): string =>
  given[given.indexOf(`--${name}`) + 1 || given.length] ?? otherwise;

const isLives = given.includes('--lives');
const towns = Number(option('towns', '100'));
/** Three real days of the shared colony. */
const FIRST_DAYS = 504;
const days = isLives ? Number(option('years', '100')) * DAYS_PER_YEAR : FIRST_DAYS;
const [part = 1, parts = 1] = option('part', '1/1').split('/').map(Number);

function planetOf(town: number): Planet {
  return town % 2 === 0
    ? PRESETS[(town / 2) % PRESETS.length]!
    : generatePlanet(1000 + (town - 1) / 2);
}

/** A decision that names who decided, who wanted something else, and an event or a fact behind it. */
function isDispute(state: ColonyState, event: ColonyEvent): boolean {
  if (event.kind !== 'decision' || event.people.length < 2) return false;
  const isNamed = event.people
    .slice(0, 2)
    .every((id) => event.text.includes(state.people[id]!.name));
  return isNamed && event.causes.some((cause) => 'event' in cause);
}

interface Row {
  town: number;
  planet: string;
  people: number;
  lives: boolean;
  /** The day on which it ended, or the last one that was played. */
  until: number;
  disputes: number;
  first: number | null;
  /** How often somebody came to lead. */
  leaders: number;
}

const rows: Row[] = [];
let decisions = 0;
/** Who came to lead without a vote: because the leader had been wrong, or because they had helped. */
const taken = { afterMistake: 0, byHelping: 0 };
for (let town = Number(option('skip', '0')) + part - 1; town < towns; town += parts) {
  const planet = planetOf(town);
  const experiment = createExperiment(planet, 1 + Math.floor(town / 2), {}, 100);
  experiment.founding = 'gradual';
  const { state } = runColonyUntil(experiment, days);
  const disputes = state.log.filter((event) => isDispute(state, event));
  decisions += state.log.filter(({ kind }) => kind === 'decision').length;
  for (const event of state.log) {
    if (event.kind !== 'election' || !event.text.includes(' takes the lead ')) continue;
    const isMistake = event.causes.some(
      (cause) => 'event' in cause && state.log[cause.event]!.kind === 'tie',
    );
    taken[isMistake ? 'afterMistake' : 'byHelping'] += 1;
  }
  rows.push({
    town,
    planet: planet.id,
    people: state.people.filter(({ end }) => end === null).length,
    lives: state.outcome === null || state.outcome.kind === 'alive',
    until: state.clock.day,
    disputes: disputes.length,
    first: disputes[0]?.day ?? null,
    leaders: state.log.filter(({ kind }) => kind === 'election').length,
  });
  if (rows.length <= Number(option('show', '0'))) {
    console.log(`\n${planet.id}, ${experiment.colony.name}`);
    for (const event of state.log) {
      if (event.kind !== 'election' && !disputes.includes(event)) continue;
      console.log(`  day ${event.day}: ${event.text}`);
      for (const cause of event.causes)
        console.log(`      ${'fact' in cause ? cause.fact : `<- ${state.log[cause.event]!.text}`}`);
    }
  }
}
const count = (test: (row: Row) => boolean): string =>
  `${rows.filter(test).length} of ${rows.length}`;
console.log(`\nTowns with a named dispute: ${count((row) => row.disputes > 0)}`);
console.log(
  `Disputes: ${rows.reduce((sum, row) => sum + row.disputes, 0)}, in ${decisions} decisions`,
);
console.log(`Most of them in one town: ${Math.max(...rows.map((row) => row.disputes))}`);
console.log(`Towns that changed who leads more than once: ${count((row) => row.leaders > 1)}`);
console.log(
  `Seats taken without a vote: ${taken.afterMistake} after a mistake, ${taken.byHelping} by helping`,
);
console.log(`Towns with people after ${Math.round(days)} days: ${count((row) => row.lives)}`);
console.log(`People in all of them: ${rows.reduce((sum, row) => sum + row.people, 0)}`);
if (given.includes('--name')) {
  mkdirSync('output', { recursive: true });
  writeFileSync(`output/${option('name', 'who-decides')}.json`, JSON.stringify(rows));
}
