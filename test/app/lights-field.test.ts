import { describe, expect, it } from 'vitest';
import { LightField, type LampKind } from '../../src/app/lights/light-field.ts';
import { Lamps } from '../../src/app/lights/lamps.ts';
import { hashKey } from '../../src/core/random.ts';
import { standInCanvas, townOf, type Shown } from './lights-stand-in.ts';

const WARM: LampKind = { core: 0.95, glow: 2.6, haze: 0.1, shine: [2.3, 1.22, 0.48] };
const COOL: LampKind = { core: 0.8, glow: 1, haze: 0, shine: [0.38, 0.47, 0.67] };
const KINDS = [WARM, COOL] as const;

function fieldOf(width: number, height: number, density = 2): { field: LightField; shown: Shown } {
  const { canvas, shown } = standInCanvas();
  const field = new LightField(canvas, KINDS);
  field.reset(width, height, density);
  field.draw();
  shown.puts = [];
  return { field, shown };
}

/** A number below a limit that is the same in every run. */
function pick(i: number, purpose: string, below: number): number {
  return (hashKey(purpose, i) / 4294967296) * below;
}

describe('a field of light', () => {
  it('adds up lamps and lays the curve of film over the sum', () => {
    const { field, shown } = fieldOf(40, 20);
    // The middle of each lamp is one of the places for which a lamp is worked out.
    const lamps = [
      { kind: 0, x: 15.0625, y: 10.1875, share: 1 },
      { kind: 0, x: 16.5625, y: 9.4375, share: 0.75 },
      { kind: 1, x: 17.8125, y: 10.8125, share: 1 },
      { kind: 1, x: 27.0625, y: 10.0625, share: 0.5 },
    ] as const;
    for (const { kind, x, y, share } of lamps) field.change(kind, x, y, 0, share);
    field.draw();
    for (let y = 0; y < shown.height; y += 1)
      for (let x = 0; x < shown.width; x += 1) {
        const light = [0, 1, 2].map((color) => {
          const sum = lamps.reduce((all, lamp) => {
            const { core, glow, haze, shine } = KINDS[lamp.kind];
            const away = Math.hypot((x + 0.5) / 2 - lamp.x, (y + 0.5) / 2 - lamp.y);
            const fog = haze * Math.exp(-away / glow) * Math.max(0, 1 - (away * 2) / 17);
            const value = Math.exp(-((away / core) ** 2)) + fog;
            return all + value * lamp.share * shine[color]!;
          }, 0);
          return (1 - Math.exp(-sum)) * 255;
        });
        const [red, green, blue, opacity] = shown.at(x, y);
        // What is seen on the night is the color, as strong as it is opaque.
        [red, green, blue].forEach((color, i) => {
          expect(Math.abs((color! * opacity!) / 255 - light[i]!)).toBeLessThan(2);
        });
      }
  });

  it('is as it was after the same lamp has been added and taken away', () => {
    const { field, shown } = fieldOf(120, 40);
    const place = (i: number): [0 | 1, number, number] => [
      i % 3 === 0 ? 1 : 0,
      pick(i, 'x', 130) - 5,
      pick(i, 'y', 50) - 5,
    ];
    for (let i = 0; i < 60; i += 1) field.change(...place(i), 0, pick(i, 'share', 1.4));
    field.draw();
    const [sums, bytes] = [structuredClone(field['sums']), shown.bytes.slice()];
    expect(shown.bounds).not.toEqual([240, 80, 0, 0]);
    // Each of them comes on and goes out in uneven steps, in the middle of the others.
    const steps = 7;
    const level = (i: number, step: number): number =>
      step === 0 || step === steps ? 0 : pick(i * steps + step, 'level', 1.4);
    for (let step = 0; step < steps; step += 1) {
      for (let i = 100; i < 400; i += 1)
        field.change(...place(i), level(i, step), level(i, step + 1));
      field.draw();
    }
    expect(field['sums']).toEqual(sums);
    expect(shown.bytes).toEqual(bytes);
  });

  it('hands over only the surroundings of what has changed', () => {
    const { field, shown } = fieldOf(1200, 128);
    field.draw();
    expect(shown.puts).toEqual([]);
    field.change(0, 600, 64, 0.5, 0.5);
    field.draw();
    expect(shown.puts).toEqual([]);
    field.change(0, 600, 64, 0, 1);
    field.draw();
    expect(shown.puts.length).toBe(1);
    expect(Math.max(...shown.puts[0]!)).toBeLessThanOrEqual(64);
  });

  it('cuts off lamps at its edges', () => {
    const { field, shown } = fieldOf(40, 20);
    field.change(0, 0.3, 10, 0, 1);
    field.draw();
    const [left, , right] = shown.bounds;
    expect(left).toBe(0);
    expect(right).toBeLessThan(20);
    field.change(0, 0.3, 10, 1, 0);
    for (const [x, y] of [
      [-30, 10],
      [70, 10],
      [20, -30],
      [20, 50],
    ] as const)
      field.change(0, x, y, 0, 1);
    field.draw();
    expect(shown.bounds).toEqual([80, 40, 0, 0]);
  });

  it('is dark after a reset, with the same size or another one', () => {
    const { field, shown } = fieldOf(40, 20);
    for (const [width, size] of [
      [40, 1],
      [40, 0.5],
      [30, 0.5],
    ] as const) {
      field.change(0, 20, 10, 0, 1);
      field.draw();
      expect(shown.bounds[2]).toBeGreaterThan(0);
      field.reset(width, 20, 2, size);
      field.draw();
      expect(shown.width).toBe(width * 2);
      expect(shown.bounds).toEqual([width * 2, 40, 0, 0]);
    }
  });
});

describe('the lamps of a colony', () => {
  const people = townOf(5_000);
  const lastDay = 36_500;

  function lampsOf(width: number, height: number, isCalm = false): { lamps: Lamps; shown: Shown } {
    const { canvas, shown } = standInCanvas();
    const lamps = new Lamps(canvas, { isCalm });
    lamps.resize(width, height, 2);
    return { lamps, shown };
  }

  it('burn while somebody lives here, and are embers before and after', () => {
    const { lamps, shown } = lampsOf(1200, 128);
    lamps.show([[{ id: 0, arrivedDay: 1000, parents: null, end: { day: 9000 } as never }]], {
      lastDay,
    });
    const { x, y } = lamps.placeOf({ person: 0, future: 0 });
    expect(Math.abs(x - lamps.xOf(1000))).toBeLessThan(4);
    const after = (day: number, seconds: number): number[] => {
      lamps.move(day);
      for (let i = 0; i < seconds * 60; i += 1) lamps.advance(1 / 60);
      return shown.at(x * 2, y * 2);
    };
    expect(after(0, 1)).toEqual([0, 0, 0, 0]);
    const burning = after(5000, 1);
    expect(burning[0]).toBe(255);
    expect(burning[1]).toBeGreaterThan(burning[2]! + 40);
    expect(burning[3]).toBeGreaterThan(150);
    const goingOut = after(9000, 0.5);
    expect(goingOut[3]).toBeLessThan(burning[3]!);
    expect(goingOut[0]).toBe(255);
    const ember = after(9000, 1.5);
    expect(ember[2]).toBe(255);
    expect(ember[3]).toBeLessThan(130);
    expect(after(5000, 1)).toEqual(burning);
    const known = after(0, 2);
    expect(known[2]).toBe(255);
    expect(known[3]).toBeLessThan(ember[3]! / 2);
  });

  it('look the same after a century and after a jump, with one future or two', () => {
    for (const [width, height, all] of [
      [600, 64, [people]],
      [320, 28, [people, people.slice(0, 2_000)]],
    ] as const) {
      const [lived, jumped] = [lampsOf(width, height), lampsOf(width, height)];
      for (const { lamps } of [lived, jumped]) lamps.show(all, { lastDay });
      for (let day = 0; day <= lastDay; day += 365) {
        lived.lamps.move(day);
        lived.lamps.advance(0.1);
      }
      for (let i = 0; lived.lamps.advance(0.1); i += 1) expect(i).toBeLessThan(1_000);
      jumped.lamps.move(lastDay);
      expect(jumped.lamps.advance(0)).toBe(false);
      expect(lived.shown.bytes).toEqual(jumped.shown.bytes);
      // Once all lights are where they belong, a frame costs nothing.
      lived.shown.puts = [];
      expect(lived.lamps.advance(0.1)).toBe(false);
      expect(lived.shown.puts).toEqual([]);
    }
  });

  it('take turns, so that no frame has too much to do', () => {
    const { lamps } = lampsOf(1200, 128);
    lamps.show([people, people], { lastDay });
    lamps.advance(0);
    const field = lamps['field'];
    const draw = field.draw.bind(field);
    let most = 0;
    field.draw = () => {
      most = Math.max(most, field.work);
      draw();
    };
    let isBusy = false;
    // Both futures change by more than 300 lights with each move, and that is no jump yet.
    for (let day = 0; day <= lastDay; day += 150) {
      if (day % 900 === 0) lamps.move(day);
      if (lamps.advance(1 / 60)) isBusy = true;
    }
    expect(isBusy).toBe(true);
    // The last one of each frame may go beyond the limit.
    expect(most).toBeLessThan(64_000);
  });

  it('change at once for whoever does not want to see things move', () => {
    const { lamps, shown } = lampsOf(600, 64, true);
    lamps.show([people.slice(0, 40)], { lastDay });
    lamps.advance(0);
    lamps.move(people[39]!.arrivedDay);
    expect(lamps.advance(0)).toBe(false);
    const first = shown.bytes.slice();
    lamps.advance(5);
    expect(shown.bytes).toEqual(first);
  });

  it('tell who is nearest, among those who have come', () => {
    const { lamps } = lampsOf(1200, 128);
    lamps.show([people.slice(0, 2_000), people.slice(0, 900)], { lastDay });
    lamps.move(people[1_200]!.arrivedDay);
    for (const light of [
      { person: 3, future: 0 },
      { person: 1_100, future: 0 },
      { person: 850, future: 1 },
    ]) {
      const { x, y } = lamps.placeOf(light);
      expect(lamps.nearest(x, y)).toEqual(light);
      expect(lamps.nearest(x, y > 64 ? 1_000 : -1_000)).toBeNull();
    }
    const { x, y } = lamps.placeOf({ person: 1_990, future: 0 });
    expect(lamps.nearest(x, y)).toBeNull();
    lamps.move(lastDay);
    lamps.move(0);
    expect(lamps.nearest(x, y)).toEqual({ person: 1_990, future: 0 });
    expect(lamps.dayAt(lamps.xOf(20_000))).toBeCloseTo(20_000, 6);
    expect([lamps.dayAt(-50), lamps.dayAt(5_000)]).toEqual([0, lastDay]);
  });

  it('keep their color in a crowd, however little room there is', () => {
    for (const [width, height, density] of [
      [1200, 128, 2],
      [320, 28, 2],
      [320, 28, 1],
    ] as const) {
      const { lamps, shown } = lampsOf(width, height);
      lamps.show([people], { lastDay, day: lastDay });
      lamps.resize(width, height, density);
      // In the last years nearly everybody is still there, side by side.
      const crowd: number[][] = [];
      for (let y = shown.height * 0.4; y < shown.height * 0.6; y += 1)
        for (let x = shown.width * 0.8; x < shown.width * 0.9; x += 1) crowd.push(shown.at(x, y));
      const [red, , blue] = [0, 1, 2].map(
        (color) =>
          crowd.reduce((sum, one) => sum + (one[color]! * one[3]!) / 255, 0) / crowd.length,
      );
      const size = `${width} x ${height} at ${density}`;
      expect(red, size).toBeGreaterThan(100);
      expect(blue! / red!, size).toBeLessThan(0.65);
    }
  });

  it('stand on a canvas of any size, also on one that has none yet', () => {
    const { lamps, shown } = lampsOf(0, 0);
    lamps.show([people], { lastDay });
    lamps.move(lastDay);
    expect(lamps.advance(0.1)).toBe(false);
    expect(lamps.nearest(10, 10)).toBeNull();
    for (const [width, height] of [
      [320, 28],
      [1200, 128],
      [90, 9],
    ] as const) {
      lamps.resize(width, height, 2);
      const [left, top, right, bottom] = shown.bounds;
      expect([shown.width, shown.height]).toEqual([width * 2, height * 2]);
      expect(right - left).toBeGreaterThan(width);
      // The glow may reach the edge, but no lamp is cut in half.
      expect(bottom - top).toBeGreaterThan(height);
      for (const person of [0, 2_500, 4_999]) {
        const { x, y } = lamps.placeOf({ person, future: 0 });
        expect(x > 1 && x < width - 1 && y > 0.5 && y < height - 0.5).toBe(true);
      }
    }
    lamps.show([], { lastDay });
    lamps.advance(0);
    expect(shown.bounds).toEqual([180, 18, 0, 0]);
  });
});
