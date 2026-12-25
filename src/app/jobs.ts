/** Sends work to the workers and hands back promises. */

import type { Report } from '../core/colony/report.ts';
import type { ColonyState, Experiment } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { Look } from '../view/look.ts';
import type { StormAir } from '../view/weather.ts';
import type { WorldData } from '../view/world.ts';
import type { Request, Response } from './worker.ts';

interface Task {
  resolve: (value: Response | null) => void;
  reject: (error: Error) => void;
}

/** A worker of which only the latest question matters. A new one stops the work on the last. */
class LatestOnly {
  private worker = this.start();
  private task: Task | null = null;

  private start(): Worker {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const { task } = this;
      this.task = null;
      if (data.kind === 'error') task?.reject(new Error(data.message));
      else task?.resolve(data);
    };
    worker.onerror = (event) => {
      const { task } = this;
      this.task = null;
      task?.reject(new Error(event.message || 'The worker did not start.'));
    };
    return worker;
  }

  /** The answer, or null if something newer was asked or the work was stopped. */
  ask(request: Request): Promise<Response | null> {
    this.stop();
    return new Promise((resolve, reject) => {
      this.task = { resolve, reject };
      this.worker.postMessage(request);
    });
  }

  stop(): void {
    if (!this.task) return;
    // A worker deep in its work hears nothing, so it is replaced.
    this.worker.terminate();
    this.worker = this.start();
    this.task.resolve(null);
    this.task = null;
  }
}

export class Jobs {
  private readonly builder = new LatestOnly();
  private readonly runner = new LatestOnly();

  /** Builds a planet. Null if another one was asked for in the meantime. */
  async world(planet: Planet, segments: number): Promise<WorldData | null> {
    const answer = await this.builder.ask({ kind: 'world', planet, segments });
    return answer?.kind === 'world' ? answer.world : null;
  }

  /** Works out the air in storms. Null if another planet was asked for in the meantime. */
  async stormAir(look: Look): Promise<StormAir | null> {
    const answer = await this.builder.ask({ kind: 'storms', look });
    return answer?.kind === 'storms' ? answer.storms : null;
  }

  /** Runs a colony. Null if the run was stopped. */
  async run(experiment: Experiment): Promise<{ state: ColonyState; report: Report } | null> {
    const answer = await this.runner.ask({ kind: 'run', experiment });
    return answer?.kind === 'run' ? { state: answer.state, report: answer.report } : null;
  }

  stopRun(): void {
    this.runner.stop();
  }
}
