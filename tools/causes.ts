/**
 * Asks over many worlds what ever decides whether a town lives on. It is the scale for every rule:
 * a kind of event that never decides anything is only told.
 *
 *   node tools/causes.ts kinds [planets=20] [lucks=1] [seconds=60] [file=output/kinds.jsonl]
 *   node tools/causes.ts ends  [planets=20] [lucks=1] [seconds=60] [file=output/ends.jsonl]
 *
 * `kinds` takes the heaviest event of each kind out of each town, whether the town ended or not,
 * and compares how many are still there ten years later. `ends` searches for what decided each
 * end, and whether the first thing that the report names is among it. Both stop after some seconds
 * and go on from the file when they are called again.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { oddsOf, whatDecided } from '../src/core/colony/causes.ts';
import { Inquiry, lookInto } from '../src/core/colony/inquiry.ts';
import { writeReport } from '../src/core/colony/report.ts';
import { Past } from '../src/core/colony/second-lives.ts';
import { DAYS_PER_YEAR, type ColonyEvent } from '../src/core/colony/types.ts';
import { undoingOf } from '../src/core/colony/undo.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { generatePlanet } from '../src/core/planet/generate.ts';
import { PRESETS } from '../src/core/planet/presets.ts';
import { RandomStream } from '../src/core/random.ts';

/** Years after an event in which a town has to hold on, and years that a town is followed. */
const AFTER = 10;
const FOLLOWED = 40;
/** Pairs that every event gets. Its cost is taken from these alone, so that no event counts more. */
const PAIRS = 5;
/** Lives after which the search for an end tries nothing new, as on the page. */
const PATIENCE = 400;

interface Row {
  town: string;
  kind: string;
  /** For `kinds`: what one event cost. */
  cost?: number;
  verdict?: string;
  isGift?: boolean;
  /** For `ends`: the answer, and what became of the first thing that the report names. */
  year?: number;
  named?: string;
  decided?: string[];
  landing?: [livedOn: number, of: number];
  saves?: string[];
}

const [mode = '', ...rest] = process.argv.slice(2);
if (mode !== 'kinds' && mode !== 'ends')
  throw new Error('Usage: node tools/causes.ts kinds|ends [planets=20] [lucks=1] [seconds=60]');
const read = (key: string, usual: string): string =>
  rest.find((word) => word.startsWith(`${key}=`))?.slice(key.length + 1) ?? usual;
const file = read('file', `output/${mode}.jsonl`);
const until = Date.now() + Number(read('seconds', '60')) * 1000;

const rows: Row[] = existsSync(file)
  ? readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Row)
  : [];
mkdirSync(dirname(file), { recursive: true });
const keep = (row: Row): void => {
  rows.push(row);
  appendFileSync(file, `${JSON.stringify(row)}\n`);
};

const worlds = [
  ...PRESETS,
  ...Array.from({ length: Number(read('planets', '20')) }, (_, i) => generatePlanet(i + 1)),
];
const towns = Array.from({ length: Number(read('lucks', '1')) }, (_, i) => i + 1).flatMap((luck) =>
  worlds.map((planet) => ({ town: `${planet.id}/${luck}`, planet, luck })),
);
const nameOf = ({ kind, shortage }: ColonyEvent): string =>
  shortage ? `${kind} of ${shortage}` : kind;

function weighKinds({ town, planet, luck }: (typeof towns)[number]): void {
  const experiment = createExperiment(planet, luck, {}, FOLLOWED);
  const past = new Past(experiment);
  const inquiry = new Inquiry(past.whole, { goalOf: (day) => day + AFTER * DAYS_PER_YEAR });
  const { state } = past.whole;
  const byKind = new Map<string, ColonyEvent[]>();
  for (const event of state.log) {
    const undoing = undoingOf(state, event);
    if (undoing?.event === event.id)
      byKind.set(nameOf(event), [...(byKind.get(nameOf(event)) ?? []), event]);
  }
  for (const [kind, events] of byKind) {
    if (known.has(`${town} ${kind}`)) continue;
    if (Date.now() > until) return;
    const heaviest = Math.max(...events.map(({ weight }) => weight));
    const event = new RandomStream(town, kind).pick(
      events.filter(({ weight }) => weight === heaviest),
    );
    const isGift = undoingOf(state, event)!.isGift;
    // The first lives of the first look. The others are only asked for where they may tell more.
    const first = inquiry.wantedFor(event).filter(({ luck }) => luck <= PAIRS);
    for (const errand of first) inquiry.learn(errand, past.live(errand));
    const { cost, pairs } = inquiry.causeOf(event)!;
    // One pair that differs may be luck. From two on, more of them have to tell.
    if (Math.abs(pairs.saved - pairs.spoiled) > 1) lookInto(past, inquiry, event);
    keep({ town, kind, cost, verdict: inquiry.causeOf(event)!.verdict, isGift });
  }
  keep({ town, kind: 'done' });
}

function findEnd({ town, planet, luck }: (typeof towns)[number]): void {
  const experiment = createExperiment(planet, luck);
  const past = new Past(experiment);
  const { state } = past.whole;
  if (!state.outcome) {
    keep({ town, kind: 'alive' });
    return;
  }
  const inquiry = new Inquiry(past.whole, { patience: PATIENCE });
  // The report names the root of its trail first. What cannot be taken out leads on to the next.
  const named = writeReport(past.whole)
    .chain.flatMap(({ event }) => (event === null ? [] : [state.log[event]!]))
    .findLast((event) => undoingOf(state, event) !== null);
  lookInto(past, inquiry);
  if (named) lookInto(past, inquiry, named);
  const findings = inquiry.findings();
  const answer = whatDecided(findings, true);
  const { livedOn, of } = oddsOf(findings.chances[0]!.lives);
  keep({
    town,
    kind: answer.kind,
    year: state.outcome.day / DAYS_PER_YEAR,
    named: named ? inquiry.causeOf(named)!.verdict : 'cannot be taken out',
    decided: findings.causes
      .filter(({ verdict }) => verdict === 'decided')
      .map(({ event }) => nameOf(event)),
    landing: [livedOn, of],
    saves: findings.landings.filter(({ verdict }) => verdict === 'decided').map((one) => one.label),
  });
}

/** What is done already: whole towns, and kinds of events in a town that is not finished. */
const known = new Set(
  rows.flatMap(({ town, kind }) =>
    mode === 'ends' || kind === 'done' ? [town] : `${town} ${kind}`,
  ),
);
const isDone = ({ town }: { town: string }): boolean =>
  rows.some((row) => row.town === town && (mode === 'ends' || row.kind === 'done'));
for (const one of towns) {
  if (known.has(one.town)) continue;
  if (Date.now() > until) break;
  if (mode === 'kinds') weighKinds(one);
  else findEnd(one);
}
const finished = towns.filter(isDone).length;

const percent = (part: number, all: number): string =>
  `${Math.round((100 * part) / Math.max(1, all))}%`;
/** Rows of equal kind, the most frequent first. */
function countBy(names: readonly string[]): [name: string, count: number][] {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

if (mode === 'kinds') {
  console.log(`What ${AFTER} more years cost, over ${finished} towns:\n`);
  for (const [kind, events] of countBy(
    rows.filter(({ cost }) => cost !== undefined).map((row) => row.kind),
  )) {
    const same = rows.filter((row) => row.kind === kind);
    const cost = same.reduce((sum, row) => sum + row.cost!, 0);
    const decided = same.filter(({ verdict }) => verdict === 'decided').length;
    console.log(
      `${kind.padEnd(26)} ${String(events).padStart(4)} tried, ${percent(decided, events).padStart(4)} decided, ` +
        `${((100 * cost) / events).toFixed(1).padStart(6)} lives in 100${same[0]!.isGift ? ', as a gift' : ''}`,
    );
  }
} else {
  const ended = rows.filter(({ kind }) => kind !== 'alive');
  console.log(`${ended.length} of ${rows.length} towns ended.\n`);
  for (const [kind, count] of countBy(ended.map((row) => row.kind)))
    console.log(`decided by ${kind}`.padEnd(30), count, percent(count, ended.length));
  console.log('\nThe first thing that the report names:');
  for (const [verdict, count] of countBy(ended.map((row) => row.named!)))
    console.log(`  ${verdict}`.padEnd(30), count, percent(count, ended.length));
  console.log('\nWhat decided at least one end:');
  for (const [kind, count] of countBy(ended.flatMap((row) => [...new Set(row.decided)])))
    console.log(`  ${kind}`.padEnd(30), count, percent(count, ended.length));
  console.log('\nWhat would have saved a town that was lost on the day of its landing:');
  for (const [label, count] of countBy(ended.flatMap((row) => row.saves!)))
    console.log(`  ${label}`.padEnd(30), count);
}
console.log(`\nleft ${towns.length - finished}`);
