import { writeFileSync } from 'node:fs';
import { bake } from './bake.ts';
import { recipes } from '../../../objects/recipes/home-coil.ts';
import { STRIDE } from './raw.ts';
const id = process.argv[2]!, out = process.argv[3]!;
const recipe = recipes.find((r) => r.id === id)!;
const { levels } = await bake(recipe as never, () => {});
levels.forEach(({ corners, indices }, i) => {
  writeFileSync(`${out}-${i}.f32`, Buffer.from(corners.buffer, corners.byteOffset, corners.byteLength));
  writeFileSync(`${out}-${i}.u32`, Buffer.from(Uint32Array.from(indices).buffer));
});
console.log(STRIDE, levels.map((l) => l.indices.length / 3));
