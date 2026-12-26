import { describe, expect, it } from 'vitest';
import { asideOf } from '../../src/app/edges/aside.ts';

describe('a window that somebody has let go of', () => {
  const column = { left: 1236, top: 640, width: 30, height: 146 };
  const bar = { left: 14, top: 756, width: 306, height: 30 };
  const size = { width: 240, height: 326 };
  const drop = (left: number, top: number, pieces = [column, bar]) =>
    asideOf({ left, top, ...size }, pieces, 1280, 800);

  it('stays where nothing lies over it', () => {
    expect(drop(500, 200)).toEqual({ left: 500, top: 200, ...size });
    // Right beside the column, with the usual gap.
    expect(drop(990, 460)).toMatchObject({ left: 990, top: 460 });
  });

  it('takes the shortest way out from behind a piece', () => {
    expect(drop(1026, 460)).toMatchObject({ left: 990, top: 460 });
    expect(drop(40, 440)).toMatchObject({ left: 40, top: 424 });
  });

  it('stays if there is no way inside of the window', () => {
    const wall = { left: 0, top: 0, width: 1280, height: 800 };
    expect(drop(100, 100, [wall])).toMatchObject({ left: 100, top: 100 });
  });
});
