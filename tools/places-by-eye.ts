// Finds a shore, a foot of a hill, a house and a stone on any world, and writes the shots.
import { writeFileSync } from 'node:fs';
import { generatePlanet } from './src/core/planet/generate.ts';
import { PRESETS } from './src/core/planet/presets.ts';
import { buildWorld, groundAt, terrainOf } from './src/view/world.ts';
import { directionFromSite } from './src/view/terrain.ts';
const [out, ...names] = process.argv.slice(2);
const jobs: unknown[] = [];
for (const spec of names) {
  const [name, years = '40'] = spec.split(':') as [string, string?];
  const planet = PRESETS.find(({ id }) => id === name) ?? generatePlanet(Number(name.slice(1)));
  const world = buildWorld(planet, 60);
  const terrain = terrainOf(world);
  const g = (x: number, z: number) => groundAt(world, terrain, x, z);
  const year = Number(years);
  const shots: unknown[] = [];
  const when = { year, clock: 0.62, seconds: 20 };
  shots.push({ name: `${name}-house`, ...when, near: { kind: 'house', nth: 1, from: [11, 1.7, 9], to: [1, 0.5, 1], fov: 50 } });
  shots.push({ name: `${name}-stone`, ...when, near: { kind: 'boulder', nth: 3, from: [5, 1.7, 5], to: [0, 0.2, 0], fov: 50 } });
  let best = { v: -1, a: 0 };
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    const base = g(sx * 260, sz * 260) + 1.7;
    let v = -1;
    for (let r = 500; r < 2800; r *= 1.06) v = Math.max(v, (g(sx * r, sz * r) - base) / (r - 260));
    if (v > best.v) best = { v, a };
  }
  { const a = best.a; const [sx, sz] = [Math.sin(a), Math.cos(a)]; const y = g(sx * 260, sz * 260) + 1.8;
    shots.push({ name: `${name}-hill`, ...when, eye: { from: [sx * 260, y, sz * 260], to: [sx * 900, y + 640 * Math.max(best.v * 0.35, 0), sz * 900], fov: 50 } }); }
  if (world.sea) {
    let hit: [number, number] | null = null;
    search: for (let r = 40; r < 1500; r += 4) for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2; const x = Math.sin(a) * r, z = Math.cos(a) * r;
      const s = terrain.sample(directionFromSite(world.frame, x, 0, z), 8) as any;
      if (s.aboveSea < 0.05) { hit = [x, z]; break search; }
    }
    if (hit) {
      const [x, z] = hit; const l = Math.hypot(x, z); const [ux, uz] = [x / l, z / l];
      const ex = x - ux * 9 - uz * 14, ez = z - uz * 9 + ux * 14; const y = g(ex, ez) + 1.8;
      shots.push({ name: `${name}-shore`, ...when, eye: { from: [ex, y, ez], to: [x + ux * 5 + uz * 20, y - 2.2, z + uz * 5 - ux * 20], fov: 56 } });
    } else console.log(name, 'no shore found');
  }
  console.log(name, planet.name, 'rise', best.v.toFixed(3), 'sea', !!world.sea, world.look.cloudWorld);
  if (!world.look.cloudWorld) jobs.push({ scale: 1, load: { planet: name, seed: 4, years: year, quality: 'medium', width: 800, height: 520 }, shots });
}
writeFileSync(out!, JSON.stringify(jobs, null, 1));
