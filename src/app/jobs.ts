/** Sends work to the worker and hands back promises. */

import type { Report } from '../core/colony/report.ts';
import type { ColonyState, Experiment } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { WorldData } from '../view/world.ts';
import type { Request, Response } from './worker.ts';

type RequestBody = Request extends infer R
  ? R extends { id: number }
    ? Omit<R, 'id'>
    : never
  : never;

export class Jobs {
  private readonly worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private readonly waiting = new Map<
    number,
    { resolve: (value: Response) => void; reject: (error: Error) => void }
  >();
  private next = 1;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const job = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (data.kind === 'error') job?.reject(new Error(data.message));
      else job?.resolve(data);
    };
  }

  private send(body: RequestBody): Promise<Response> {
    const id = this.next;
    this.next += 1;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ ...body, id });
    });
  }

  async world(planet: Planet, segments: number): Promise<WorldData> {
    const answer = await this.send({ kind: 'world', planet, segments });
    if (answer.kind !== 'world') throw new Error('Unexpected answer.');
    return answer.world;
  }

  async run(experiment: Experiment): Promise<{ state: ColonyState; report: Report }> {
    const answer = await this.send({ kind: 'run', experiment });
    if (answer.kind !== 'run') throw new Error('Unexpected answer.');
    return { state: answer.state, report: answer.report };
  }
}
