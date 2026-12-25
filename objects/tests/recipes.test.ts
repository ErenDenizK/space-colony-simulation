import { describe, expect, it } from 'vitest';
import * as coil from '../recipes/home-coil';
import * as eaves from '../recipes/home-eaves';
import * as hull from '../recipes/home-hull';
import * as strata from '../recipes/home-strata';
import { homeVersions } from '../src/homes/versions';

describe('the recipes of the homes', () => {
  it('make every version once, and nothing else', () => {
    const made = [coil, eaves, hull, strata].flatMap(({ recipes }) => recipes.map(({ id }) => id));
    expect(made.toSorted()).toEqual(
      homeVersions()
        .map(({ id }) => id)
        .toSorted(),
    );
  });
});
