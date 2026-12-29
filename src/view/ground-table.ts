/**
 * One small texture for two tables that the ground reads: the layers of rock from below to above, and
 * snow and ice from pole to pole. A program may read 16 textures, and the ground needs all of them.
 *
 * Its lower half holds the rock, and its upper half the climate. The levels for distant ground keep the
 * two apart for as long as they have two rows. The smaller ones hold only rock, because the climate is
 * always read at the full size.
 */

import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';

/** Texels along the table. */
export const TABLE_SIZE = 512;
/** Rows of the largest level. Each half has as many equal ones, so that nothing is mixed between them. */
const ROWS = 8;
/** Where the shaders read each half. */
export const ROCK_ROW = 0.25;
export const CLIMATE_ROW = 0.75;

type Row = Uint8Array<ArrayBuffer>;

/** The same row at half its length. */
function halved(row: Row): Row {
  const half = new Uint8Array(Math.max(row.length / 2, 4));
  for (let i = 0; i < half.length; i += 1) {
    const at = Math.floor(i / 4) * 8 + (i % 4);
    half[i] = Math.round((row[at]! + (row[at + 4] ?? row[at]!)) / 2);
  }
  return half;
}

/** `rock` and `climate` have four bytes for each texel. */
export function groundTable(rock: Row, climate: Row): DataTexture {
  const levels: { data: Row; width: number; height: number }[] = [];
  let [low, high] = [rock, climate];
  for (let width = TABLE_SIZE, height = ROWS; ;) {
    const data = new Uint8Array(width * height * 4);
    for (let row = 0; row < height; row += 1)
      data.set(height > 1 && row >= height / 2 ? high : low, row * width * 4);
    levels.push({ data, width, height });
    if (width === 1) break;
    [low, high] = [halved(low), halved(high)];
    width /= 2;
    height = Math.max(height / 2, 1);
  }
  const texture = new DataTexture(levels[0]!.data, TABLE_SIZE, ROWS, RGBAFormat, UnsignedByteType);
  texture.mipmaps = levels as unknown as DataTexture['mipmaps'];
  texture.generateMipmaps = false;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Both halves of a table, to make another one that shares one of them. */
export function halvesOf(table: DataTexture): { rock: Row; climate: Row } {
  const data = table.image.data as Row;
  const length = TABLE_SIZE * 4;
  return { rock: data.slice(0, length), climate: data.slice((ROWS - 1) * length) };
}
