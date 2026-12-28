/**
 * Turns what `pick.ts` found into jobs for `tools/shoot.ts`: for each moment, the eye that was found,
 * the one of today, and one by lot, all with the same way of setting the lens.
 *
 *   node tools/cinema/jobs.ts <picks.json> <jobs.json>
 */

import { readFileSync, writeFileSync } from 'node:fs';
import type { Eye, Vantage } from '../../src/view/vantage.ts';

const [picks = '', jobs = ''] = process.argv.slice(2);
/** So far in front of the eye everything must stay visible, at most, in meters. */
const CLEARANCE = 9;

type Lens = Omit<Vantage, 'place' | 'score' | 'marks'>;
interface Pick {
  name: string;
  seed: number;
  year: number;
  hour: string;
  clock: number;
  best: Vantage | null;
  lot: Vantage | null;
  simple: Lens | null;
  today: Eye;
  resting: { clearance: number; focus: number };
}
const found = JSON.parse(readFileSync(picks, 'utf8')) as Pick[];
writeFileSync(
  jobs,
  JSON.stringify(
    found.map(({ name, seed, year, hour, clock, best, lot, simple, today, resting }) => {
      const shot = (kind: string, eye: unknown): unknown => ({
        name: `${name}-${hour}-${kind}`,
        ...{ year, clock, eye },
      });
      const lens = (v: Lens): unknown => ({
        ...v.eye,
        clearance: Math.min(CLEARANCE, v.nearest),
        focus: v.focus,
      });
      return {
        load: { planet: name, seed, years: year, quality: 'high', width: 1440, height: 900 },
        shots: [
          ...(best ? [shot('found', lens(best))] : []),
          ...(lot ? [shot('lot', lens(lot))] : []),
          ...(simple ? [shot('simple', lens(simple))] : []),
          shot('today', { ...today, clearance: resting.clearance, focus: resting.focus }),
          { name: `${name}-${hour}-rest`, year, clock, rest: true },
        ],
      };
    }),
  ),
);
