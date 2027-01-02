import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENT, TakingTurns } from '../../src/app/arrival/taking-turns.ts';

describe('the line under the still picture', () => {
  let said: string[];
  let turns: TakingTurns;
  beforeEach(() => {
    vi.useFakeTimers();
    said = [];
    turns = new TakingTurns('place', (words) => said.push(words));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('belongs to the count while that goes on', () => {
    for (let i = 0; i < 5; i += 1) {
      turns.count(false);
      turns.step(`land ${i}`);
      vi.advanceTimersByTime(SILENT - 1);
    }
    expect(said).toEqual([]);
  });

  it('goes on with the steps while the card works on the next programs', () => {
    turns.count(false);
    turns.step('air');
    turns.step('1 of 9');
    vi.advanceTimersByTime(SILENT);
    turns.step('2 of 9');
    expect(said).toEqual(['1 of 9', '2 of 9']);
    turns.count(false);
    turns.step('3 of 9');
    expect(said).toHaveLength(2);
  });

  it('stays with the last count, however long a program takes', () => {
    turns.count(false);
    turns.count(true);
    vi.advanceTimersByTime(20 * SILENT);
    expect(said).toEqual([]);
  });

  it('says what goes on as soon as nothing is left to count', () => {
    turns.count(false);
    turns.step('clouds');
    turns.pause();
    expect(said).toEqual(['clouds']);
  });

  it('says nothing more once nobody waits', () => {
    turns.count(false);
    turns.stop();
    vi.advanceTimersByTime(20 * SILENT);
    expect(said).toEqual([]);
  });
});
