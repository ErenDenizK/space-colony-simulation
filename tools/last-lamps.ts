/**
 * Writes down what the page says at the end of towns: who was last, and the way back to where it
 * could still have turned. Somebody who knows nothing else can then be asked what they understood.
 *
 *   node tools/last-lamps.ts [towns=mars/1,r-5/1] [truth=yes] [seconds=60] [file=output/last-lamps.jsonl]
 *
 * A town is a planet and its luck. `truth=yes` searches with up to 100 pairs under lucks that the
 * page never uses, so that its answer can be judged by another one. It stops after some seconds
 * and goes on from the file when it is called again.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { lastLampOf, wayBackOf, type Stop, type Turn } from '../src/app/last-lamp.ts';
import { PAIRS, patienceFor } from '../src/app/search.ts';
import { oddsOf, whatDecided } from '../src/core/colony/causes.ts';
import { Inquiry } from '../src/core/colony/inquiry.ts';
import { writeReport } from '../src/core/colony/report.ts';
import { Past } from '../src/core/colony/second-lives.ts';
import { DAYS_PER_YEAR } from '../src/core/colony/types.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { generatePlanet } from '../src/core/planet/generate.ts';
import { PRESETS } from '../src/core/planet/presets.ts';

/** The ends of decision 0093 under rules 21, chosen by a rule before anything was built. */
const TOWNS = [
  'mars/1',
  'venus/1',
  'venus/2',
  'titan/2',
  'undine/2',
  'mars/2',
  'trappist-1e/2',
  ...[1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 14, 15, 16, 21].map((planet) => `r-${planet}/1`),
];
/** Lucks from here on are never tried by the page. */
const OTHER_LUCKS = 5000;

const read = (key: string, usual: string): string =>
  process.argv.find((word) => word.startsWith(`${key}=`))?.slice(key.length + 1) ?? usual;
const isTruth = read('truth', 'no') === 'yes';
const file = read('file', `output/${isTruth ? 'turns' : 'last-lamps'}.jsonl`);
const until = Date.now() + Number(read('seconds', '60')) * 1000;
const towns = read('towns', TOWNS.join()).split(',');

const known = new Set(
  (existsSync(file) ? readFileSync(file, 'utf8') : '')
    .split('\n')
    .filter(Boolean)
    .map((line) => (JSON.parse(line) as { town: string }).town),
);
mkdirSync(dirname(file), { recursive: true });
const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);

function look(town: string): object {
  const [id = '', luck = '1'] = town.split('/');
  const number = /^r-(\d+)$/.exec(id)?.[1];
  const planet = number
    ? generatePlanet(Number(number))
    : PRESETS.find((preset) => preset.id === id);
  if (!planet) throw new Error(`Nobody knows a planet called "${id}".`);
  const past = new Past(createExperiment(planet, Number(luck)));
  const { whole } = past;
  const inquiry = new Inquiry(
    whole,
    isTruth ? { patience: 1200 } : { most: PAIRS, patience: patienceFor(whole) },
  );
  for (let errands = inquiry.wanted(); errands.length > 0; errands = inquiry.wanted())
    for (const errand of errands) {
      const life = past.live(isTruth ? { ...errand, luck: errand.luck + OTHER_LUCKS } : errand);
      inquiry.learn(errand, life);
    }
  const findings = inquiry.findings();
  const { state } = whole;
  if (isTruth) {
    const answer = whatDecided(findings, true);
    return {
      kind: answer.kind,
      landing: oddsOf(findings.chances[0]!.lives),
      last: state.people
        .filter(({ end }) => end?.day === state.outcome!.day)
        .map(({ name }) => name),
      turns: findings.causes
        .filter(({ verdict }) => verdict === 'decided')
        .map(({ event, cost, pairs }) => ({
          year: yearOf(event.day),
          text: event.text,
          cost,
          of: pairs.of,
        })),
      fall: answer.kind === 'slowly' ? [yearOf(answer.from.day), yearOf(answer.to.day)] : undefined,
    };
  }
  const report = writeReport(whole);
  const lamp = lastLampOf(state)!;
  const { turn, earlier, stops, skipped } = wayBackOf(state, report, findings, true);
  const write = ({ day, text }: Stop): string => `Year ${yearOf(day)}. ${text}`;
  const writeTurn = (one: Turn): string[] => [one.head, write(one), ...one.counts];
  return {
    text: [
      report.headline,
      lamp.title,
      ...lamp.lines,
      'The way back',
      ...stops.map(write),
      ...(skipped > 0 ? [`(${skipped} more)`] : []),
      ...[turn!, ...earlier].flatMap(writeTurn),
    ].join('\n'),
  };
}

for (const town of towns) {
  if (known.has(town)) continue;
  if (Date.now() > until) {
    console.log('Not all towns are done. Call it again to go on.');
    break;
  }
  const row = { town, ...look(town) };
  appendFileSync(file, `${JSON.stringify(row)}\n`);
  console.log('text' in row ? `\n## ${town}\n${String(row.text)}` : JSON.stringify(row));
}
