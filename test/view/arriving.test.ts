import { readFile } from 'node:fs/promises';
import { afterAll, describe, expect, it } from 'vitest';
import {
  allArrived,
  decodeWith,
  designedModel,
  meshesOnTheWay,
  setReader,
} from '../../src/view/objects/library.ts';
import { outlineOf } from '../../src/view/objects/outline.ts';
import { Work } from '../../src/view/work.ts';
import { makeObjects } from '../../tools/objects/make.ts';

const { files } = await makeObjects();
setReader(async (file) => {
  const { buffer, byteOffset, byteLength } = await readFile(files.get(file)!);
  return buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer;
});
const NAMES = ['antenna', 'landing-pad', 'rover'];

describe('files that arrive together', () => {
  afterAll(() => decodeWith(null));

  it('are decoded one after the other between pictures', async () => {
    const work = new Work();
    decodeWith(work);
    const models = NAMES.map(designedModel);
    for (const model of models) {
      outlineOf(model)!.request();
      model.levels[0]!.request();
    }
    const asked = meshesOnTheWay();
    expect(asked).toBeGreaterThanOrEqual(2 * NAMES.length);
    // They are on this disk within moments, and still nobody decodes them.
    while (!work.has()) await new Promise((done) => setTimeout(done, 5));
    await new Promise((done) => setTimeout(done, 100));
    expect(meshesOnTheWay()).toBe(asked);
    const spending = setInterval(() => work.spend(16), 1);
    await allArrived();
    clearInterval(spending);
    for (const model of models) {
      expect(model.levels[0]!.mesh).not.toBeNull();
      expect(outlineOf(model)!.contact).toBeTruthy();
    }
  });

  it('are there at once where nobody draws pictures', async () => {
    decodeWith(null);
    const model = designedModel('antenna');
    model.levels[0]!.request();
    await allArrived();
    expect(model.levels[0]!.mesh).not.toBeNull();
  });
});
