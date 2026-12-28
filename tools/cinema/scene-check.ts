/**
 * Prints what `scene.ts` makes of a few worlds, and how well it agrees with the drawn picture.
 *
 *   node tools/cinema/scene-check.ts [r7 r21 r33]
 *
 * Every run lasts 25 years. `r7:10` looks at year 10 of it.
 */

import type { TownScene } from './scene.ts';
import { clocksOf, openWorld, whyNot, whyNotOn } from './scene.ts';

const [SEED, YEARS] = [3, 25];
const names = process.argv.slice(2);

const round = (value: number, digits = 2): number => Number(value.toFixed(digits));
const list = (values: readonly number[]): string => values.map((v) => round(v)).join(', ');
function timed<T>(does: () => T): [made: T, milliseconds: number] {
  const start = performance.now();
  const made = does();
  return [made, round(performance.now() - start, 1)];
}
function counted(of: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const name of of) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => `${name} ${count}`).join(', ');
}
/** Places all over the land around the town, always the same ones. */
const spots = (count: number, reach: number): [x: number, z: number][] =>
  Array.from({ length: count }, (_, i) => {
    const [angle, far] = [i * 2.399963, reach * Math.sqrt((i + 0.5) / count)];
    return [far * Math.sin(angle), far * Math.cos(angle)];
  });
const litOf = ({ solids }: TownScene): number =>
  solids.filter(({ kind, lit }) => kind === 'home' && lit).length;

for (const asked of names.length > 0 ? names : ['r7', 'r21', 'r33']) {
  const [name, year] = [asked.split(':')[0]!, Number(asked.split(':')[1] ?? YEARS)];
  const [world, opening] = timed(() => openWorld(name, SEED, YEARS));
  const reason = whyNot(world, year);
  console.log(`\n${name} in year ${year}: ${reason ?? 'takes part'}, openWorld ${opening} ms`);
  if (whyNotOn(world.planet)) continue;
  const clocks = clocksOf(world.planet);
  console.log('  clocks', JSON.stringify(clocks));

  const [evening, first] = timed(() => world.sceneAt(year, clocks.evening));
  const eveningHomes = world.colony.litHomes;
  const [noon, second] = timed(() => world.sceneAt(year, clocks.noon));
  const noonHomes = world.colony.litHomes;
  console.log(`  sceneAt ${first} ms, then ${second} ms`);
  console.log('  solids', evening.solids.length, '=', counted(evening.solids.map((s) => s.kind)));
  console.log('  stands', counted(world.town.placements.map(({ kind }) => kind)));
  console.log(
    `  lit homes: evening ${litOf(evening)} (colony ${eveningHomes}),`,
    `noon ${litOf(noon)} (colony ${noonHomes})`,
  );
  console.log(`  passers: evening ${evening.passers.length}, noon ${noon.passers.length}`);
  console.log('  star', evening.star && list(evening.star), '|', noon.star && list(noon.star));
  const { x, y, z, reach } = evening.subject;
  console.log('  subject', list([x, y, z]), 'reach', round(reach));

  const { today, resting } = evening;
  if (today && resting) {
    const under = evening.groundAt(today.from[0], today.from[2]);
    console.log('  today from', list(today.from), 'to', list(today.to), 'fov', round(today.fov));
    console.log(
      '  resting to',
      list(resting.to),
      `fov ${round(resting.fov)} shift ${list(resting.shift)} clearance ${round(resting.clearance)}`,
      `focus ${round(resting.focus)} height ${round(resting.height)} s ${round(resting.s, 4)}`,
    );
    console.log(
      `  ground below it ${round(under.y)}, wet ${under.wet}, eye ${round(today.from[1] - under.y, 3)} above`,
    );
  } else console.log('  nobody has a place to stand');

  // The same moment again, after another one: nothing may depend on what was asked before.
  const again = world.sceneAt(year, clocks.evening);
  const same = (of: (scene: TownScene) => unknown): boolean =>
    JSON.stringify(of(again)) === JSON.stringify(of(evening));
  console.log(
    `  asked again: passers ${same((s) => s.passers)}, solids ${same((s) => s.solids)},`,
    `today ${same((s) => s.today)}`,
  );

  const many = spots(100_000, 3000);
  const ask = (): number => many.reduce((sum, [x, z]) => sum + again.groundAt(x, z).y, 0);
  const [, cold] = timed(ask);
  const [, warm] = timed(ask);
  console.log(`  100,000 heights within 3 km: ${cold} ms, once more ${warm} ms`);

  // Against the heights that people of the town stand on, which do not come from the mesh.
  for (const within of [150, 240, 1000, 3000]) {
    const off = spots(4000, within)
      .filter(([x, z]) => !again.groundAt(x, z).wet)
      .map(([x, z]) => Math.abs(again.groundAt(x, z).y - world.colony.floorAt(x, z)))
      .sort((a, b) => a - b);
    const at = (share: number): number => round(off[Math.floor(share * (off.length - 1))] ?? 0, 3);
    console.log(
      `  within ${within} m, off floorAt: median ${at(0.5)}, 95% ${at(0.95)}, most ${at(1)}`,
    );
  }
  const wet = many.filter(([x, z]) => again.groundAt(x, z).wet).length;
  console.log(`  wet: ${round((100 * wet) / many.length, 1)}% within 3 km`);
}
