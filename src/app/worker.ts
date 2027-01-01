/** Runs colonies and builds planets away from the main thread, so that the picture keeps moving. */

import { fateOf, type Trial } from '../core/colony/compare.ts';
import { continueColony, runColony, runColonyUntil } from '../core/colony/engine.ts';
import { askedOf, type Question } from '../core/colony/questions.ts';
import { writeReport, type Report } from '../core/colony/report.ts';
import type { ColonyState, Experiment } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import { CannotGoOn, OwnLife, type Kept } from '../core/own.ts';
import { SharedLife, withWorkUnderWay, type SharedPlan } from '../core/shared.ts';
import type { Look } from '../view/look.ts';
import { chopImages, noiseBlock, type Patterns } from '../view/patterns.ts';
import { buildStormAir, type StormAir } from '../view/weather.ts';
import { buildWorld, type WorldData, type WorldStep } from '../view/world.ts';

export type Request =
  | { kind: 'world'; planet: Planet; segments: number }
  /** The patterns that all worlds share. */
  | { kind: 'patterns' }
  /** The air of a planet in storms. */
  | { kind: 'storms'; look: Look }
  | { kind: 'run'; experiment: Experiment }
  /** The same colony with one thing changed. */
  | { kind: 'fork'; experiment: Experiment; question: Question }
  /** The same question under other lucks. Each is answered with a trial as soon as it is known. */
  | { kind: 'lucks'; experiment: Experiment; question: Question; lucks: readonly number[] }
  /** The shared colony on a day. */
  | { kind: 'shared'; source: SharedSource; day: number };

/**
 * Where the shared colony comes from: its last checkpoint, or its plan before there is one. One's own
 * comes with both, and with the last day that somebody has seen.
 */
export type SharedSource =
  | { file: string }
  | { plan: SharedPlan }
  | { own: SharedPlan; stored: string | null; readUntil: number };

export type Response =
  | { kind: 'world'; world: WorldData }
  /** What the worker does now. The answer itself is still to come. */
  | { kind: 'step'; step: WorldStep }
  | { kind: 'patterns'; patterns: Patterns }
  | { kind: 'storms'; storms: StormAir }
  | { kind: 'run'; state: ColonyState; report: Report }
  | { kind: 'shared'; state: ColonyState; report: Report; kept?: Kept | undefined }
  /** These rules cannot go on with a colony of one's own. */
  | { kind: 'stuck' }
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

/** The text of a packed file. Some hosts unpack it on the way, so the first bytes decide. */
async function unpacked(file: string): Promise<string> {
  const answer = await fetch(file);
  if (!answer.ok) throw new Error(`${file} could not be fetched: ${answer.status}.`);
  const bytes = await answer.arrayBuffer();
  const [first, second] = new Uint8Array(bytes);
  if (first !== 0x1f || second !== 0x8b) return new TextDecoder().decode(bytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new globalThis.Response(stream).text();
}

/** The shared colony stays alive between two questions, so that a step costs milliseconds. */
let shared: { key: string; life: SharedLife | OwnLife } | null = null;

async function lifeFrom(source: SharedSource): Promise<SharedLife | OwnLife> {
  if ('own' in source) return new OwnLife(source.own, source.stored, source.readUntil);
  return new SharedLife('file' in source ? await unpacked(source.file) : source.plan);
}

async function liveShared({ source, day }: Request & { kind: 'shared' }): Promise<void> {
  // What is stored of one's own colony grows with every step that is lived here.
  const key = JSON.stringify('own' in source ? source.own : source);
  try {
    if (shared?.key !== key) shared = { key, life: await lifeFrom(source) };
  } catch (error) {
    if (!(error instanceof CannotGoOn)) throw error;
    console.error(error);
    scope.postMessage({ kind: 'stuck' });
    return;
  }
  const { life } = shared;
  const context = life.on(day);
  const report = writeReport(context);
  const kept = life instanceof OwnLife ? life.keep(context) : undefined;
  scope.postMessage({ kind: 'shared', state: withWorkUnderWay(context), report, kept });
}

function tellError(error: unknown): void {
  scope.postMessage({
    kind: 'error',
    message: error instanceof Error ? error.message : String(error),
  });
}

scope.onmessage = ({ data }) => {
  try {
    if (data.kind === 'world') {
      const world = buildWorld(data.planet, data.segments, {
        tell: (step) => scope.postMessage({ kind: 'step', step }),
      });
      const { positions, normals, ground, cover, sea, holes, indices } = world.mesh;
      const { land } = world.pageMap ?? {};
      scope.postMessage({ kind: 'world', world }, [
        ...[positions, normals, ground, cover, sea, holes, indices].map(({ buffer }) => buffer),
        ...(world.mesh.farIndices ? [world.mesh.farIndices.buffer] : []),
        ...(land ? [land.reached.buffer, land.holding.buffer] : []),
        ...(world.clouds ? [world.clouds.ranks.normals.buffer, world.clouds.even.buffer] : []),
        ...(world.lay ? [world.lay.values.buffer] : []),
        ...(world.layHalves ? [world.layHalves.buffer] : []),
      ]);
    } else if (data.kind === 'patterns') {
      const patterns = { noise: noiseBlock(), chop: chopImages() };
      scope.postMessage({ kind: 'patterns', patterns }, [
        patterns.noise.buffer,
        ...patterns.chop.map((one) => one.data.buffer),
      ]);
    } else if (data.kind === 'storms')
      scope.postMessage({ kind: 'storms', storms: buildStormAir(data.look) });
    else if (data.kind === 'lucks') tryLucks(data);
    else if (data.kind === 'shared') void liveShared(data).catch(tellError);
    else {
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
    tellError(error);
  }
};
