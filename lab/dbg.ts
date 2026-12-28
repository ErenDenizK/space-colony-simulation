import { runTown } from './town.ts'; import { madeSky } from './sky.ts';
const r = runTown({ sky: madeSky('mild', 2), crew: 2, luck: 2 }); for (const e of r.log.filter((e) => e.kind === process.argv[2]).slice(0, 12)) console.log((e.m/12).toFixed(1), JSON.stringify(e)); console.log(r.centers[0], r.centers[1]);
