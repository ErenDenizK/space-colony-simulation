import { describe, expect, it } from 'vitest';
import { groundTable, halvesOf, TABLE_SIZE } from '../../src/view/ground-table.ts';

const row = (value: number): Uint8Array<ArrayBuffer> => new Uint8Array(TABLE_SIZE * 4).fill(value);

describe('the table that rock and climate share', () => {
  it('gives back both halves', () => {
    const { rock, climate } = halvesOf(groundTable(row(200), row(30)));
    expect(rock).toEqual(row(200));
    expect(climate).toEqual(row(30));
  });

  it('never mixes the climate into the rock of distant ground', () => {
    const { mipmaps } = groundTable(row(200), row(30));
    expect(mipmaps).toHaveLength(Math.log2(TABLE_SIZE) + 1);
    for (const { data, width, height } of mipmaps as unknown as ImageData[]) {
      expect(data).toHaveLength(width * height * 4);
      // Rock is read a quarter of the way up, between the two rows around that line.
      const above = Math.min(Math.floor(height * 0.25 + 0.5), height - 1);
      const below = Math.max(Math.ceil(height * 0.25 - 0.5), 0);
      for (const line of [Math.min(below, above), Math.max(0, Math.ceil(height * 0.25) - 1)])
        expect(data[line * width * 4]).toBe(200);
    }
  });
});
