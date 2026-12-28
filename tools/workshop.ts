/**
 * A workshop on a stronger computer that draws and tests for sessions in the cloud. See
 * `tools/workshop/post.ts` for how a job gets there.
 *
 * On that computer:
 *   node tools/workshop.ts serve [slots] [testers]   takes jobs until it is stopped
 *   node tools/workshop.ts stop                      lets it finish what it has begun, and then end
 *
 * Anywhere else:
 *   node tools/shoot.ts <folder> <json>              asks the workshop by itself
 *   node tools/workshop.ts test <folder> [files]     runs tests there, all of them if none are named
 *   node tools/workshop.ts shaders <folder>          compiles every program there
 *   node tools/workshop.ts flow <folder> [options]   walks through the built page there, as `tools/flow.ts` does
 *   node tools/workshop.ts wait <id>                 waits on for a job that was not done by then
 */

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { walkFrom, type Job } from './workshop/post.ts';
import { ask, NOBODY, waitFor } from './workshop/send.ts';
import { serve, workFrom } from './workshop/serve.ts';

const home = fileURLToPath(new URL('..', import.meta.url));
const stop = join(home, 'output', 'workshop', 'stop');
const [first, ...others] = process.argv.slice(2);

if (first === 'serve') {
  const [slots, testers] = [Number(others[0] ?? 2), Number(others[1] ?? 4)];
  mkdirSync(join(home, 'output', 'workshop'), { recursive: true });
  rmSync(stop, { force: true });
  // Keeps a Mac awake while it is plugged in, for as long as this runs. It changes no setting.
  if (process.platform === 'darwin')
    // It waits for this program, so this program must not wait for it, or neither would ever end.
    spawn('caffeinate', ['-s', '-w', String(process.pid)], { stdio: 'ignore' }).unref();
  await serve({ home, slots, work: workFrom(home, testers), isClosed: () => existsSync(stop) });
} else if (first === 'stop') writeFileSync(stop, '');
else if (first === 'wait') process.exitCode = (await waitFor(process.cwd(), others[0]!)) ?? NOBODY;
else if (first === 'test' || first === 'shaders' || first === 'flow') {
  const [into, ...files] = others;
  if (!into) throw new Error(`Usage: node tools/workshop.ts ${first} <folder>`);
  const job: Omit<Job, 'id'> =
    first === 'flow' ? { kind: first, walk: walkFrom(files) } : { kind: first, files };
  const code = await ask(process.cwd(), job, into);
  if (code === null) console.log('Nobody is there. Run it on this machine.');
  process.exitCode = code ?? NOBODY;
} else throw new Error('Usage: node tools/workshop.ts serve | stop | test | shaders | flow | wait');
