/** Runs colonies and builds planets away from the main thread, so that the picture keeps moving. */

import { fateOf, type Trial } from '../core/colony/compare.ts';
import { continueColony, runColony, runColonyUntil } from '../core/colony/engine.ts';
import { askedOf, type Question } from '../core/colony/questions.ts';
import { writeReport, type Report } from '../core/colony/report.ts';
import type { ColonyState, Experiment } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import { SharedLife, type SharedPlan } from '../core/shared.ts';
import type { Look } from '../view/look.ts';
import { buildStormAir, type StormAir } from '../view/weather.ts';
import { buildWorld, type WorldData } from '../view/world.ts';

export type Request =
  | { kind: 'world'; planet: Planet; segments: number }
  /** The air of a planet in storms. */
  | { kind: 'storms'; look: Look }
  | { kind: 'run'; experiment: Experiment }
  /** The same colony with one thing changed. */
  | { kind: 'fork'; experiment: Experiment; question: Question }
  /** The same question under other lucks. Each is answered with a trial as soon as it is known. */
  | { kind: 'lucks'; experiment: Experiment; question: Question; lucks: readonly number[] }
  /** The shared colony on a day. `source` is the text of its checkpoint, or its plan. */
  | { kind: 'shared'; source: string | SharedPlan; day: number };

export type Response =
  | { kind: 'world'; world: WorldData }
  | { kind: 'storms'; storms: StormAir }
  | { kind: 'run'; state: ColonyState; report: Report }
  | { kind: 'shared'; experiment: Experiment; state: ColonyState }
  | { kind: 'trial'; trial: Trial }
  | { kind: 'error'; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage(message: Response, transfer?: Transferable[]): void;
};

function tryLucks({ experiment, question, lucks }: Request & { kind: 'lucks' }): void {
  const shared = runColonyUntil(experiment, question.day);
  for (const luck of lucks) {
    const [was, now] = [false, true].map((changed) =>
      fateOf(continueColony(shared, askedOf(experiment, question, changed, luck)).state),
    );
    scope.postMessage({ kind: 'trial', trial: { luck, was: was!, now: now! } });
  }
}

/** The shared colony stays alive between two questions, so that a step costs milliseconds. */
let shared: { key: string; life: SharedLife } | null = null;

function lifeOfShared(source: string | SharedPlan): SharedLife {
  const key = typeof source === 'string' ? source : JSON.stringify(source);
  if (shared?.key !== key) shared = { key, life: new SharedLife(source) };
  return shared.life;
}

scope.onmessage = ({ data }) => {
  try {
    if (data.kind === 'world') {
      const world = buildWorld(data.planet, data.segments);
      const { positions, normals, ground, sea, indices } = world.mesh;
      scope.postMessage({ kind: 'world', world }, [
        positions.buffer,
        normals.buffer,
        ground.buffer,
        sea.buffer,
        indices.buffer,
        ...(world.clouds ? [world.clouds.data.buffer] : []),
        ...(world.lay ? [world.lay.values.buffer] : []),
      ]);
    } else if (data.kind === 'storms')
      scope.postMessage({ kind: 'storms', storms: buildStormAir(data.look) });
    else if (data.kind === 'lucks') tryLucks(data);
    else if (data.kind === 'shared') {
      const { experiment, state } = lifeOfShared(data.source).on(data.day);
      scope.postMessage({ kind: 'shared', experiment, state });
    } else {
      const { experiment } = data;
      const context =
        data.kind === 'run'
          ? runColony(experiment)
          : continueColony(
              runColonyUntil(experiment, data.question.day),
              askedOf(experiment, data.question, true, null),
            );
      scope.postMessage({
        kind: 'run',
        state: context.state,
        report: writeReport(context),
      });
    }
  } catch (error) {
    scope.postMessage({
      kind: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
