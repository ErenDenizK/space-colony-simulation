import { describe, expect, it } from 'vitest';
import type { ColonyEvent, ColonyState, Ending, Structure } from '../../src/core/colony/types.ts';
import {
  LAST_UNWALLED,
  MARK_CHOICES,
  MARK_PLACES,
  MarkRecord,
  TONE_ROOM,
  isTakenApart,
  packMarks,
  toneBuilt,
  type Marks,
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
const colony = (structures: Structure[], log: Partial<ColonyEvent>[] = []): ColonyState =>
  ({ structures, log }) as unknown as ColonyState;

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
  });

  it('keep each mark apart from all others', () => {
    /** The same steps as `markOf` in the shader. */
    const read = (packed: number, name: keyof typeof MARK_PLACES): number =>
      Math.floor(packed / MARK_PLACES[name] + 1e-4) % MARK_CHOICES[name];
    const cracks = [null, 'open', 'closed'] as const;
    for (const burned of [false, true])
      for (const takenApart of [false, true])
        for (const across of [false, true])
          for (const [i, crack] of cracks.entries()) {
            const marks: Marks = { burned, takenApart, crack, across };
            const packed = packMarks(marks);
            expect(read(packed, 'burned')).toBe(burned ? 1 : 0);
            expect(read(packed, 'takenApart')).toBe(takenApart ? 1 : 0);
            expect(isTakenApart(packed)).toBe(takenApart);
            expect(read(packed, 'crack')).toBe(i === 0 ? 0 : i + (across ? 2 : 0));
          }
  });

  it('show the crack of a quake from its day on, closed once people have mended it', () => {
    const house = {
      ...{ id: 0, kind: 'house', builtDay: 0 },
      timeline: [
        { day: 100, status: 'broken' },
        { day: 160, status: 'working' },
        { day: 400, status: 'broken' },
        { day: 450, status: 'working' },
      ],
    } as unknown as Structure;
    const marks = new MarkRecord(
      colony(
        [house],
        [
          { id: 0, day: 100, kind: 'quake', text: '', causes: [], structures: [] },
          { id: 1, day: 100, kind: 'failure', text: '', causes: [{ event: 0 }], structures: [0] },
          // A worn pump leaves no crack.
          {
            id: 2,
            day: 400,
            kind: 'failure',
            text: '',
            causes: [{ fact: 'Wear.' }],
            structures: [0],
          },
        ],
      ),
    );
    const crackOn = (day: number): number =>
      Math.floor(marks.at(0, day) / MARK_PLACES.crack) % MARK_CHOICES.crack;
    const [open] = [crackOn(120)];
    expect([crackOn(100), crackOn(159), crackOn(160), crackOn(420)]).toEqual([
      ...[0, open, open + 1, open + 1],
    ]);
    expect(open % 2).toBe(1);
  });
});

describe('a copy without marks', () => {
  it('tells how much of it stands above its tone, and no mark', () => {
    for (const tone of [1, 2])
      for (const built of [0, 0.25, 0.5, 1]) {
        const packed = toneBuilt(tone, built);
        expect(packed % TONE_ROOM).toBe(tone);
        const marks = Math.floor(packed / TONE_ROOM);
        expect(marks % MARK_PLACES.unbuilt).toBe(0);
        const missing = Math.floor(marks / MARK_PLACES.unbuilt);
        expect(1 - missing / LAST_UNWALLED).toBeCloseTo(built, 1);
      }
  });
});
