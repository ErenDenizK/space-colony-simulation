/**
 * Towns that the tests of the picture look at, as rules 20 have left them.
 *
 * What these tests look for happens in some towns and not in others, so new rules would move every
 * one of them. The picture reads a stored town as it reads a shared colony that has lived on
 * through new rules: with a past that stays. `tools/picture-towns.ts` writes them.
 */

import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { RULES_VERSION } from '../../src/core/colony/engine.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { upgradeColony } from '../../src/core/colony/upgrade.ts';
import { missingPart } from '../../src/core/colony/whole.ts';
import { readCheckpoint } from '../../src/core/shared.ts';

/** What became of a town on a known world with this luck, after so many years. */
export function storedTown(world: string, luck: number, years: number): ColonyState {
  const file = new URL(`../fixtures/towns/${world}-${luck}-${years}.json.br`, import.meta.url);
  const checkpoint = readCheckpoint(brotliDecompressSync(readFileSync(file)).toString('utf8'));
  upgradeColony(checkpoint, checkpoint.eras.at(-1)!.rules, RULES_VERSION);
  const lacking = missingPart(checkpoint);
  if (lacking) throw new Error(`The stored town lacks ${lacking}.`);
  return checkpoint.state;
}
