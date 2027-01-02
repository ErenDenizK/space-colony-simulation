import { describe, expect, it } from 'vitest';
import {
  judge,
  tableOf,
  type Column,
  type Outcome,
  type Result,
} from '../../tools/same-page/verdict.ts';

const result = (ability: string, column: Column, outcome: Outcome, why?: string): Result => ({
  ...{ ability, column, outcome },
  ...(why && { why }),
});

describe('what the new page lacks', () => {
  it('names every size at which it cannot do what the old page can', () => {
    const results = [
      result('settle', 'old', 'works'),
      result('settle', 'mouse', 'works'),
      result('settle', 'phone', 'fails', 'it lies under the news'),
    ];
    expect(judge(['settle'], results)).toEqual({
      lacking: [results[2]],
      unproven: [],
      unmeasured: [],
    });
  });

  it('holds the new page to what only the new page promises', () => {
    const results = [result('film', 'old', 'never'), result('film', 'mouse', 'fails')];
    expect(judge(['film'], results).lacking).toEqual([results[1]]);
  });

  it('does not blame the new page for what nobody could do on the old one', () => {
    const results = [result('fly', 'old', 'fails'), result('fly', 'mouse', 'fails')];
    const { lacking, unproven } = judge(['fly'], results);
    expect(lacking).toEqual([]);
    expect(unproven).toEqual(['fly']);
  });

  it('says so where the old page was not tried', () => {
    const { lacking, unmeasured } = judge(['link'], [result('link', 'mouse', 'fails')]);
    expect(lacking).toEqual([]);
    expect(unmeasured).toEqual(['link']);
  });

  it('misses nothing that makes no sense at a size', () => {
    const results = [result('Space', 'old', 'works'), result('Space', 'phone', 'never')];
    expect(judge(['Space'], results).lacking).toEqual([]);
  });
});

describe('the table', () => {
  it('has a row for each ability, and a point where nothing was tried', () => {
    const results = [
      result('settle', 'old', 'works'),
      result('settle', 'phone', 'fails'),
      result('film', 'old', 'never'),
    ];
    expect(tableOf(['settle', 'film'], ['old', 'phone'], results).split('\n')).toEqual([
      'ability | old page | phone',
      'settle  | yes      | NO',
      'film    | -        | .',
    ]);
  });
});
