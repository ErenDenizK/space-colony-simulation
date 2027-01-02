import { expect, it } from 'vitest';
import type { Profile } from '../../tools/flow/profile.ts';
import { isOfSound, spansOf } from '../../tools/listen-page/spans.ts';

const node = (id: number, name: string, children: number[] = []): Profile['nodes'][0] => ({
  id,
  callFrame: { functionName: name, url: '', lineNumber: 0, columnNumber: 0 },
  children,
});

it('joins what runs without a pause, with whatever sound calls', () => {
  const heard = 'at (src/view/heard.ts:1)';
  const coast = 'coastAt (src/view/shore.ts:1)';
  const profile: Profile = {
    nodes: [
      node(1, '(root)', [2, 4, 5]),
      node(2, heard, [3]),
      node(3, coast),
      // The same function, called by the picture, is not the time of sound.
      node(4, coast),
      node(5, '(idle)'),
    ],
    startTime: 1_000,
    samples: [5, 2, 3, 3, 4, 5, 2, 5],
    timeDeltas: [0, 2_000, 4_000, 4_000, 4_000, 4_000, 4_000, 3_000],
  };
  expect(spansOf(profile, ({ functionName }) => functionName)).toEqual([
    {
      at: 2,
      ms: 12,
      parts: [
        { name: heard, ms: 12 },
        { name: coast, ms: 8 },
      ],
    },
    { at: 22, ms: 3, parts: [{ name: heard, ms: 3 }] },
  ]);
});

it('knows the code of sound', () => {
  expect(isOfSound('keep (src/sound/player.ts:174)')).toBe(true);
  expect(isOfSound('heard (src/view/view.ts:1523)')).toBe(false);
});
