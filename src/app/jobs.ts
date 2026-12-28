/** Sends work to the workers and hands back promises. */

import { isSettled, joinCauses, type Findings, type TriedCause } from '../core/colony/causes.ts';
import type { Trial } from '../core/colony/compare.ts';
import type { Question } from '../core/colony/questions.ts';
import type { Report } from '../core/colony/report.ts';
import type { ColonyState, Experiment } from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { Look } from '../view/look.ts';
import type { StormAir } from '../view/weather.ts';
import type { WorldData } from '../view/world.ts';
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

  private start(): Worker {
    const worker = startWorker();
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
  /** Workers that ask the same question under other lucks. */
  private triers: Worker[] = [];
  /** Workers that look for what decided an end. They keep what they have found. */
  private seekers: Worker[] = [];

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

  /**
   * The shared colony after the last step that is over on a day, with the work on its sites in the
   * step that runs. Null if it was asked again in the meantime.
   */
  async shared(
    source: SharedSource,
    day: number,
  ): Promise<{ state: ColonyState; report: Report } | null> {
    const answer = await this.runner.ask({ kind: 'shared', source, day });
    return answer?.kind === 'shared' ? { state: answer.state, report: answer.report } : null;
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
   * Asks a question again under other lucks, and tells each result as soon as it is known.
   * One core stays free for the picture.
   */
  tryLucks(
    experiment: Experiment,
    question: Question,
    count: number,
    tell: (trial: Trial) => void,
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
        if (data.kind === 'error') console.error(data.message);
      };
      const request: Request = { kind: 'lucks', experiment, question, lucks };
      worker.postMessage(request);
      return worker;
    });
  }

  stopLucks(): void {
    for (const worker of this.triers) worker.terminate();
    this.triers = [];
  }

  /**
   * Finds out whether an event decided the end of a colony. All free cores share the lucks, and
   * each answer is better than the one before. Another event of the same colony is quicker.
   */
  whether(experiment: Experiment, event: number, tell: (cause: TriedCause) => void): void {
    const hands = clamp((navigator.hardwareConcurrency || 4) - 1, 1, 4);
    const parts: (TriedCause | null)[] = Array.from({ length: hands }, () => null);
    const seekers = this.seekersFor(hands);
    seekers.forEach((worker, index) => {
      worker.onmessage = ({ data }: MessageEvent<Response>) => {
        if (data.kind === 'error') console.error(data.message);
        if (data.kind !== 'why' || data.event !== event || !data.cause) return;
        parts[index] = data.cause;
        const cause = joinCauses(parts.filter((part) => part !== null))!;
        if (isSettled(cause.pairs))
          for (const one of seekers) one.postMessage({ kind: 'enough' } satisfies Request);
        tell(cause);
      };
      const hand = { index, of: hands };
      worker.postMessage({ kind: 'why', experiment, event, hand } satisfies Request);
    });
  }

  /** Looks for whatever decided the end of a colony, on one core, and tells what is known so far. */
  why(experiment: Experiment, tell: (findings: Findings, isDone: boolean) => void): void {
    const [worker] = this.seekersFor(1);
    worker!.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.kind === 'error') console.error(data.message);
      if (data.kind === 'why') tell(data.findings, data.isDone);
    };
    const hand = { index: 0, of: 1 };
    worker!.postMessage({ kind: 'why', experiment, event: null, hand } satisfies Request);
  }

  private seekersFor(hands: number): Worker[] {
    if (this.seekers.length !== hands) {
      this.stopSeeking();
      this.seekers = Array.from({ length: hands }, startWorker);
    }
    return this.seekers;
  }

  stopSeeking(): void {
    for (const worker of this.seekers) worker.terminate();
    this.seekers = [];
  }

  stopRun(): void {
    this.runner.stop();
    this.stopLucks();
    this.stopSeeking();
  }
}
