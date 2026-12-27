/**
 * The folder in which the shared colony is stored: an index and one file for each checkpoint.
 *
 * Files are only ever added. The code that visitors have been watching writes a checkpoint, up
 * to the last step that is over, and only then does newer code take the colony over.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { RULES_VERSION } from '../src/core/colony/engine.ts';
import { changedPast } from '../src/core/colony/past.ts';
import { STEP_DAYS } from '../src/core/colony/types.ts';
import {
  adopt,
  currentEra,
  foundShared,
  lastStepDay,
  millisOfDay,
  readCheckpoint,
  resume,
  sharedDay,
  writeCheckpoint,
  type Checkpoint,
  type SharedIndex,
  type SharedPlan,
} from '../src/core/shared.ts';

const INDEX = 'index.json';

/** What is stored, or null for an empty folder. */
export function readIndex(folder: string): SharedIndex | null {
  const path = join(folder, INDEX);
  if (!existsSync(path)) return null;
  const index = JSON.parse(readFileSync(path, 'utf8')) as SharedIndex;
  if (index.format !== 1) throw new Error(`Unknown format of ${path}.`);
  return index;
}

function storedIn(folder: string): SharedIndex {
  const index = readIndex(folder);
  if (!index) throw new Error(`${folder} holds no colony. The first release begins one.`);
  return index;
}

/** The newest checkpoint, or null before the first one. */
export function readNewest(folder: string, index: SharedIndex): Checkpoint | null {
  if (index.file === null) return null;
  const checkpoint = readCheckpoint(gunzipSync(readFileSync(join(folder, index.file))).toString());
  const era = currentEra(checkpoint);
  if (checkpoint.day !== index.day || era.commit !== index.commit || era.rules !== index.rules)
    throw new Error(`${index.file} is not the checkpoint that the index describes.`);
  return checkpoint;
}

/** Replaces the index at once, so that a reader sees the old one or the new one. */
function writeIndex(folder: string, index: SharedIndex): SharedIndex {
  const draft = join(folder, `${INDEX}.new`);
  writeFileSync(draft, `${JSON.stringify(index, null, 2)}\n`);
  renameSync(draft, join(folder, INDEX));
  return index;
}

/** Adds a checkpoint and points the index to it. */
function add(folder: string, index: SharedIndex, next: Checkpoint): SharedIndex {
  const { rules, commit } = currentEra(next);
  // Two releases can fall into the same eight hours, so the day alone would not do as a name.
  const file = `${next.day}-${commit.slice(0, 12)}.json.gz`;
  const text = writeCheckpoint(next, next.eras);
  const path = join(folder, file);
  if (!existsSync(path)) writeFileSync(path, gzipSync(text, { level: 9 }));
  else if (gunzipSync(readFileSync(path)).toString() !== text)
    throw new Error(`${file} exists and says something else. A checkpoint is never written twice.`);
  return writeIndex(folder, { ...index, rules, commit, day: next.day, file });
}

/** Begins to keep a colony. Only the very first release does this. */
export function begin(folder: string, plan: SharedPlan, commit: string): SharedIndex {
  mkdirSync(folder, { recursive: true });
  const known = readIndex(folder);
  if (known) throw new Error(`${folder} already holds the colony of ${known.plan.begins}.`);
  return writeIndex(folder, {
    format: 1,
    plan,
    rules: RULES_VERSION,
    commit,
    day: 0,
    file: null,
  });
}

/**
 * Lets the colony live up to the last step that is over at a moment, and stores it. Only the
 * commit that visitors have been watching may do this, because its steps are the ones they saw.
 */
export function advance(folder: string, nowMillis: number, commit: string): SharedIndex {
  const index = storedIn(folder);
  if (index.commit !== commit || index.rules !== RULES_VERSION) {
    throw new Error(
      `Visitors watch commit ${index.commit} with rules ${index.rules}. Run this in a checkout of that commit, not of ${commit} with rules ${RULES_VERSION}.`,
    );
  }
  const { plan } = index;
  if (nowMillis < millisOfDay(plan, 0)) return index;
  const day = lastStepDay(sharedDay(plan, nowMillis));
  const before = readNewest(folder, index);
  if (!before) {
    const { experiment, state } = foundShared(index.plan);
    const eras = [{ from: 0, rules: RULES_VERSION, commit }];
    const landed: Checkpoint = { format: 1, eras, day: 0, experiment, state };
    return add(folder, index, live(landed, day));
  }
  // A clock that runs behind takes nothing back.
  if (day <= before.day || before.state.outcome) return index;
  return add(folder, index, live(before, day));
}

function live(before: Checkpoint, day: number): Checkpoint {
  const { state } = resume(before, day);
  const changed = changedPast(before.state, state);
  if (changed) throw new Error(`The past has changed at ${changed}. Nothing was written.`);
  return { ...before, day: state.clock.day, state };
}

const PLAN_KEYS = [
  'begins',
  'landsAtHour',
  'world',
  'crew',
  'cargoTonnes',
  'founding',
  'rehearsal',
] as const;

/** Hands the stored colony to this code, on the day on which the old code has stopped. */
export function handOver(
  folder: string,
  plan: SharedPlan,
  nowMillis: number,
  commit: string,
): SharedIndex {
  const index = storedIn(folder);
  const other = PLAN_KEYS.find((key) => index.plan[key] !== plan[key]);
  if (other) {
    throw new Error(
      `"${other}" has changed since the colony of ${index.plan.begins} was founded, and its past with it.`,
    );
  }
  if (index.commit === commit) return index;
  checkFresh(folder, nowMillis);
  const before = readNewest(folder, index);
  // Before the landing, nobody has seen anyone yet.
  if (!before) return writeIndex(folder, { ...index, rules: RULES_VERSION, commit });
  return add(folder, index, adopt(before, commit));
}

/**
 * Fails when visitors have seen a step that the newest checkpoint does not hold, or will see one
 * within some minutes. Whatever is published after that would take the step back from them.
 */
export function checkFresh(folder: string, nowMillis: number, marginMinutes = 0): void {
  const index = storedIn(folder);
  const newest = readNewest(folder, index);
  if (newest?.state.outcome) return;
  const next = millisOfDay(index.plan, newest ? newest.day + STEP_DAYS : 0);
  if (nowMillis + marginMinutes * 60_000 < next) return;
  throw new Error(
    `The stored colony stands at day ${index.day}. Its next step came or comes at ${new Date(next).toISOString()}, too close to publish now. Let the old code advance it after that.`,
  );
}
