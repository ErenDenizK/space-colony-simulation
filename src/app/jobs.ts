/** Sends work to the workers and hands back promises. */

import type { Trial } from '../core/colony/compare.ts';
import type { Question } from '../core/colony/questions.ts';
import type { Report } from '../core/colony/report.ts';
import type { ColonyState, Experiment } from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import type { Prospect } from '../core/land/prospects.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { Look } from '../view/look.ts';
import type { Patterns } from '../view/patterns.ts';
import type { StormAir } from '../view/weather.ts';
import type { WorldData, WorldStep } from '../view/world.ts';
import type { LivedSoFar, OnItsWay } from './shared.ts';
import type { Request, Response, SharedSource } from './worker.ts';

interface Task {
  resolve: (value: Response | null) => void;
  reject: (error: Error) => void;
}

function startWorker(): Worker {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
}

/** A worker of which only the latest question matters. A new one stops the work on the last. */
class LatestOnly {
  private worker = this.start();
  private task: Task | null = null;
  /** Whether the worker has failed. One whose script did not load never hears anything again. */
  private isBroken = false;
  /** Hears what the worker does while somebody waits for its answer. */
  onStep: (step: WorldStep) => void = () => {};

  private start(): Worker {
    const worker = startWorker();
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const { task } = this;
      if (data.kind === 'step') {
        this.onStep(data.step);
        return;
      }
      this.task = null;
      if (data.kind === 'error') task?.reject(new Error(data.message));
      else task?.resolve(data);
    };
    worker.onerror = (event) => {
      const { task } = this;
      this.task = null;
      this.isBroken = true;
      task?.reject(new Error(event.message || 'The worker did not start.'));
    };
    return worker;
  }

  /** The answer, or null if something newer was asked or the work was stopped. */
  ask(request: Request): Promise<Response | null> {
    this.stop();
    // Only now, because without a connection the next one would fail as well, and again and again.
    if (this.isBroken) this.replace();
    return new Promise((resolve, reject) => {
      this.task = { resolve, reject };
      this.worker.postMessage(request);
    });
  }

  stop(): void {
    if (!this.task) return;
    // A worker deep in its work hears nothing, so it is replaced.
    this.replace();
    this.task.resolve(null);
    this.task = null;
  }

  private replace(): void {
    this.worker.terminate();
    this.isBroken = false;
    this.worker = this.start();
  }
}

/** A worker for `Search`. It knows the rules and nothing of the picture, so it starts quickly. */
export const startSecondLives = (): Worker =>
  new Worker(new URL('./second-life-worker.ts', import.meta.url), { type: 'module' });

export class Jobs {
  private readonly builder = new LatestOnly();
  private readonly runner = new LatestOnly();
  /** Workers that ask the same question under other lucks. */
  private triers: Worker[] = [];

  /**
   * Makes the patterns that all worlds share. A worker of its own does it once, beside the one that
   * builds the first world, and is gone afterwards.
   */
  async patterns(): Promise<Patterns> {
    const answer = await this.once({ kind: 'patterns' });
    if (answer.kind !== 'patterns') throw new Error('The worker made no patterns.');
    return answer.patterns;
  }

  /** Looks for places to come down on a planet. Few visitors ask, so no worker waits for it. */
  async places(planet: Planet): Promise<Prospect[]> {
    const answer = await this.once({ kind: 'places', planet });
    return answer.kind === 'places' ? answer.places : [];
  }

  /** One answer from a worker that is gone afterwards. */
  private once(request: Request): Promise<Response> {
    const worker = startWorker();
    return new Promise<Response>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Response>) => {
        if (data.kind === 'error') reject(new Error(data.message));
        else resolve(data);
      };
      worker.onerror = ({ message }) => reject(new Error(message || 'The worker did not start.'));
      worker.postMessage(request);
    }).finally(() => worker.terminate());
  }

  /**
   * Builds a planet, and tells what is being done. Null if another one was asked for in the meantime.
   */
  async world(
    planet: Planet,
    how: { segments: number; wears: boolean },
    tell: (step: WorldStep) => void,
    isWild = false,
  ): Promise<WorldData | null> {
    this.builder.onStep = tell;
    const answer = await this.builder.ask({ kind: 'world', planet, ...how, isWild });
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

  /**
   * The shared colony after the last step that is over on a day, with the work on its sites in the
   * step that runs. Null if it was asked again in the meantime, and `stuck` if these rules cannot go
   * on with it. One's own may need more than one answer, see `OnItsWay`.
   */
  async shared(source: SharedSource, day: number): Promise<LivedSoFar | OnItsWay | 'stuck' | null> {
    const answer = await this.runner.ask({ kind: 'shared', source, day });
    if (answer?.kind === 'way') return { isOnItsWay: true, kept: answer.kept };
    if (answer?.kind === 'stuck') return 'stuck';
    if (answer?.kind !== 'shared') return null;
    const { state, report, kept } = answer;
    return { state, report, kept };
  }

  /** Runs a colony again with one thing changed. Null if the run was stopped. */
  async fork(
    experiment: Experiment,
    question: Question,
  ): Promise<{ state: ColonyState; report: Report } | null> {
    const answer = await this.runner.ask({ kind: 'fork', experiment, question });
    return answer?.kind === 'run' ? { state: answer.state, report: answer.report } : null;
  }

  /**
   * Asks a question again under other lucks, and tells each result as soon as it is known. `fail` runs
   * when some of them will never come.
   * One core stays free for the picture.
   */
  tryLucks(
    both: readonly [was: Experiment, now: Experiment],
    question: Question,
    count: number,
    tell: (trial: Trial) => void,
    fail: () => void,
  ): void {
    this.stopLucks();
    const hands = clamp((navigator.hardwareConcurrency || 4) - 1, 1, 4);
    this.triers = Array.from({ length: hands }, (_, hand) => {
      const worker = startWorker();
      const lucks = Array.from({ length: count }, (_none, i) => i + 1).filter(
        (luck) => luck % hands === hand,
      );
      worker.onmessage = ({ data }: MessageEvent<Response>) => {
        if (data.kind === 'trial') tell(data.trial);
        if (data.kind !== 'error') return;
        console.error(data.message);
        fail();
      };
      // Without a connection, there may be no script for it any more.
      worker.onerror = fail;
      const request: Request = { kind: 'lucks', both, question, lucks };
      worker.postMessage(request);
      return worker;
    });
  }

  stopLucks(): void {
    for (const worker of this.triers) worker.terminate();
    this.triers = [];
  }

  stopRun(): void {
    this.runner.stop();
    this.stopLucks();
  }
}
