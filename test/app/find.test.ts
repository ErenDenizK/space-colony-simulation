import { describe, expect, it } from 'vitest';
import { find } from '../../src/app/island/find.ts';
import { isHere } from '../../src/app/known.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

describe('finding somebody, a house, or a moment', () => {
  const { state } = runColony(createExperiment(findPreset('mars'), 3, {}, 30));
  const day = 20 * DAYS_PER_YEAR;

  it('leads to whoever has the name, and to nobody who has not come yet', () => {
    const here = state.people.find((person) => isHere(person, day))!;
    const [first] = find(here.name, state, [], day);
    expect(first).toMatchObject({ title: here.name, to: { kind: 'person', person: here.id } });

    const later = state.people.find(({ arrivedDay }) => arrivedDay > day)!;
    const found = find(later.name, state, [], day);
    expect(found.filter(({ to }) => 'person' in to && to.person === later.id)).toEqual([]);
  });

  it('leads to the stone of somebody who has died', () => {
    const dead = state.people.find(({ end }) => end?.kind === 'died' && end.day < day)!;
    const found = find(dead.name, state, [], day);
    expect(found).toContainEqual(
      expect.objectContaining({ to: { kind: 'stone', person: dead.id } }),
    );
  });

  it('finds buildings by their name and number, but only once they stand', () => {
    const [house] = find('house 1', state, [], day);
    expect(house!.title).toBe('House 1');
    const last = state.structures.filter(({ builtDay }) => builtDay > day);
    const shown = find('house', state, [], day).map(({ to }) => 'structure' in to && to.structure);
    for (const { id } of last) expect(shown).not.toContain(id);
  });

  it('finds told moments, and says nothing to an empty field', () => {
    const beat = { day: 900, weight: 2, text: 'A violent quake shakes the settlement.' };
    const told = [{ ...beat, event: null }] as unknown as Parameters<typeof find>[2];
    expect(find('quake', state, told, day)).toEqual([
      { title: beat.text, note: 'year 2', to: told[0] },
    ]);
    expect(find('  ', state, told, day)).toEqual([]);
  });
});
