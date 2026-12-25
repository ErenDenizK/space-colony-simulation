import { describe, expect, it } from 'vitest';
import type { ColonyState, Ending, Structure } from '../../src/core/colony/types.ts';
import {
  MARK_PLACES,
  MarkRecord,
  TONE_ROOM,
  isTakenApart,
  packMarks,
} from '../../src/view/marks.ts';

function ruin(id: number, day: number, ending: Ending): Structure {
  return {
    id,
    kind: 'house',
    builtDay: 0,
    timeline: [
      { day: day - 50, status: 'broken' },
      { day, status: 'ruined', ending },
    ],
  } as unknown as Structure;
}
const colony = (structures: Structure[]): ColonyState => ({ structures }) as unknown as ColonyState;

describe('the marks of the past', () => {
  const state = colony([ruin(0, 500, 'taken apart'), ruin(1, 700, 'fallen'), ruin(2, 90, 'spent')]);

  it('are the same on a day, whichever day was shown before', () => {
    const days = [0, 499, 500, 501, 699, 701, 4000];
    const forward = new MarkRecord(state);
    const back = new MarkRecord(state);
    const there = days.map((day) => [0, 1, 2].map((id) => forward.at(id, day)));
    const again = days
      .toReversed()
      .map((day) => [0, 1, 2].map((id) => back.at(id, day)))
      .toReversed();
    expect(again).toEqual(there);
  });

  it('begin after the day of the end, and belong to things in the record', () => {
    const marks = new MarkRecord(state);
    expect(marks.endOf(0, 500)).toBeNull();
    expect(marks.endOf(0, 501)).toEqual({ day: 500, ending: 'taken apart' });
    expect(marks.endOf(null, 501)).toBeNull();
    expect(isTakenApart(marks.at(0, 501))).toBe(true);
    expect(marks.at(1, 9000)).toBe(0);
  });

  it('leave the tone of a structure as it was, also when stored as a 32-bit float', () => {
    for (let packed = 0; packed < 256; packed += 1)
      for (const tone of [0.9, 0.977, 1.06, 2]) {
        const stored = Math.fround(tone + TONE_ROOM * packed);
        // The same steps as in the shader
        expect(stored % TONE_ROOM).toBeCloseTo(tone, 3);
        expect(Math.floor(stored / TONE_ROOM + 1e-4)).toBe(packed);
      }
    const packed = packMarks({ takenApart: true });
    expect(Math.floor(packed / MARK_PLACES.takenApart + 1e-4) % 2).toBe(1);
  });
});
