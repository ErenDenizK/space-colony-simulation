/**
 * Surveys the town of the founding trial, before anybody lands there.
 *
 *   node tools/survey.ts [tries=24]        draw sheets, keep the best, write it to `shared/`
 *   node tools/survey.ts plan <folder>     draw the sheet in `shared/` from above, as plan.svg
 *
 * All sheets have the same ship, square, and streets, which people chose. Luck only moves buildings
 * by a few meters, and it decides what fits into which gap. A sheet counts by what can be named:
 * whether anything lacks a lot, how far the first 37 houses are from the square, how much of the
 * first fourteen the quiet window shows, what leans against the ship there, and how long the ways are. 37 is what the trial builds in 40
 * years.
 *
 * Run it again when an object grows or the land changes, but only until the trial has landed. After
 * that, the file is what people have built on.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { FOUNDING_TRIAL, sharedExperiment } from '../src/core/shared.ts';
import { probeOf } from '../src/view/ground-probe.ts';
import { shipFor } from '../src/view/objects/home-ship.ts';
import { besideShip, laySurvey, shownOf, type Site } from '../src/view/survey/lay.ts';
import { lengthOf, spotsIn } from '../src/view/survey/plane.ts';
import { ROOM } from '../src/view/survey/sizes.ts';
import { lotsOf, type Survey } from '../src/view/survey/survey.ts';
import { buildWorld, terrainOf } from '../src/view/world.ts';
import { planOf } from './survey/plan.ts';

const FILE = new URL('../shared/founding-trial.json', import.meta.url);
const HOUSES = 37;
const FIRST = 14;
/** The ship stands alone in the picture for so many days. */
const ALONE_DAYS = 700;

const [first = '', folder] = process.argv.slice(2);
const experiment = sharedExperiment(FOUNDING_TRIAL);
const world = buildWorld(experiment.planet, 24);
const site: Site = { probe: probeOf(world, terrainOf(world)), front: world.front };
const { crew } = experiment.colony;

if (first === 'plan') {
  if (!folder) throw new Error('Usage: node tools/survey.ts plan <folder>');
  mkdirSync(folder, { recursive: true });
  const survey = JSON.parse(readFileSync(FILE, 'utf8')) as Survey;
  writeFileSync(`${folder}/plan.svg`, planOf(survey, site));
} else {
  const tries = Number(first.replace('tries=', '') || 24);
  const sheets = Array.from({ length: tries }, (_, luck) => {
    const key = `${experiment.planet.id} ${luck}`;
    const survey = laySurvey(site, { key, crew, ship: shipFor(crew) });
    const found = measured(survey);
    const { lacking, meters, seen, least, leaning, detour } = found;
    console.log(
      `${key}: ${lacking} without a lot, houses ${meters.toFixed(0)} m from the square, ` +
        `${(100 * seen).toFixed(0)}% of ${FIRST} houses seen and ${(100 * least).toFixed(0)}% of ` +
        `the least, beside the ship: ${leaning.join(', ') || 'nothing'}, ways ${detour.toFixed(3)} times as long as a straight line`,
    );
    return { survey, cost: costOf(found) };
  });
  const best = sheets.reduce((a, b) => (b.cost < a.cost ? b : a)).survey;
  writeFileSync(FILE, asText(best));
  console.log(`The sheet of "${best.key}" is in ${FILE.pathname}.`);
}

interface Measured {
  /** Buildings for which there was no ground. */
  lacking: number;
  /** How far the houses of 40 years are from the square on average. */
  meters: number;
  /** Which share of the first houses the quiet window shows on average, and of the one it hides most. */
  seen: number;
  least: number;
  /** What stands right beside the ship in that window during the first years. */
  leaning: readonly string[];
  /** Length of the ways to the square against a straight line. */
  detour: number;
}

function measured(survey: Survey): Measured {
  const lots = lotsOf(survey);
  const houses = lots.filter(({ kind }) => kind === 'house');
  const mean = (values: readonly number[]): number =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const shown = shownOf(survey, site, FIRST);
  return {
    lacking: Object.values(ROOM).reduce((sum, room) => sum + room, 0) - lots.length,
    meters: mean(houses.slice(0, HOUSES).map(({ x, z }) => Math.hypot(x, z))),
    seen: mean(shown),
    least: Math.min(...shown),
    leaning: besideShip(survey, site, ALONE_DAYS),
    detour: mean(
      lots.map(({ way }) => {
        const line = spotsIn(way);
        return lengthOf(line) / Math.hypot(...line[0]!);
      }),
    ),
  };
}

/** In meters: hiding all of the first houses is as bad as if all houses stood 60 m farther out. */
function costOf({ lacking, meters, seen, least, leaning, detour }: Measured): number {
  return (
    1000 * lacking +
    meters +
    60 * (1 - seen) +
    20 * (1 - least) +
    15 * leaning.length +
    100 * detour
  );
}

/** One line for each thing that somebody may want to find or compare. */
function asText({ sheets, ...rest }: Survey): string {
  const list = (items: readonly unknown[], indent: string): string =>
    `[\n${items.map((item) => `${indent}  ${JSON.stringify(item)}`).join(',\n')}\n${indent}]`;
  const lines = Object.entries(rest).map(([name, value]) => {
    const isList = Array.isArray(value) && typeof value[0] === 'object';
    return `  ${JSON.stringify(name)}: ${isList ? list(value, '  ') : JSON.stringify(value)}`;
  });
  const drawn = sheets.map((sheet) => `    ${list(sheet, '    ')}`).join(',\n');
  return `{\n${lines.join(',\n')},\n  "sheets": [\n${drawn}\n  ]\n}\n`;
}
