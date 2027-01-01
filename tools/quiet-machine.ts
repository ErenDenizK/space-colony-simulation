/**
 * Keeps a run of all tests away from a machine that is busy with something else. Beside other work
 * it takes hours instead of minutes, and fails only because its time runs out.
 *
 * It holds for sessions of Claude Code alone. GitHub runs all tests after each push, and somebody at
 * a keyboard knows what else is running.
 */

import { availableParallelism, loadavg } from 'node:os';

/** Share of the cores that may be busy before a run of all tests begins. */
const BUSY = 0.5;

/** Whether the words after `vitest` name no file, so that all tests would run, or a numbered part of all. */
export const runsAll = (words: readonly string[]): boolean =>
  !words.some((word) => /[\w-]+\.test|^(test|tools)\//.test(word));

export default function setup(): void {
  if (!process.env.CLAUDECODE || process.env.CI || !runsAll(process.argv.slice(2))) return;
  const [load, cores] = [loadavg()[0]!, availableParallelism()];
  if (load <= cores * BUSY) return;
  throw new Error(
    `${load.toFixed(1)} jobs are running on ${cores} cores, too many for all tests. ` +
      'Name the files that you touched, or push: GitHub runs all tests after each push to the main line.',
  );
}
