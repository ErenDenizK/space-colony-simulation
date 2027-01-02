/** Runs colonies and builds planets away from the main thread, so that the picture keeps moving. */

import { fateOf, type Trial } from '../core/colony/compare.ts';
import { continueColony, runColony, runColonyUntil } from '../core/colony/engine.ts';
import { askedOf, type Question } from '../core/colony/questions.ts';
import { writeReport, type Report } from '../core/colony/report.ts';
import type { ColonyContext, ColonyState, Experiment } from '../core/colony/types.ts';
import { placesFor, type Prospect } from '../core/land/prospects.ts';
import type { Planet } from '../core/planet/parameters.ts';
import { CannotGoOn, OwnLife, type Kept } from '../core/own.ts';
import { lastStepDay, SharedLife, withWorkUnderWay, type SharedPlan } from '../core/shared.ts';
import type { Look } from '../view/look.ts';
import { chopImages, noiseBlock, type Patterns } from '../view/patterns.ts';
import { buildStormAir, type StormAir } from '../view/weather.ts';
import { buildWorld, type WorldData, type WorldStep } from '../view/world.ts';
import { packed, unpacked } from './packed.ts';

export type Request =
  /** `isWild` leaves the ground as it is, for a place at which nobody has built. */
  | { kind: 'world'; planet: Planet; segments: number; wears: boolean; isWild: boolean }
  /** The places that the program proposes on a planet, and what living there means. */
  | { kind: 'places'; planet: Planet }
  /** The patterns that all worlds share. */
  | { kind: 'patterns' }
  /** The air of a planet in storms. */
  | { kind: 'storms'; look: Look }
  | { kind: 'run'; experiment: Experiment }
  /** The same colony with one thing changed. */
  | { kind: 'fork'; experiment: Experiment; question: Question }
  /** The same question under other lucks. Each is answered with a trial as soon as it is known. */
  | {
      kind: 'lucks';
      /** The colony as it was and with what was asked. Both are the same up to the day of the question. */
      both: readonly [was: Experiment, now: Experiment];
      question: Question;
      lucks: readonly number[];
    }
  /** The shared colony on a day. */
  | { kind: 'shared'; source: SharedSource; day: number };

/**
 * Where the shared colony comes from: its last checkpoint, or its plan before there is one. One's own
 * comes with both, and with the last day that somebody has seen.
 */
export type SharedSource =
  | { file: string }
  | { plan: SharedPlan }
  | { own: SharedPlan; stored: Stored | null; readUntil: number };

/** A checkpoint as a browser has kept it. The first ones were not packed. */
export type Stored = string | Uint8Array<ArrayBuffer>;

/** One's own colony after a step, packed. */
export type Packed = Omit<Kept, 'text'> & { bytes: Uint8Array<ArrayBuffer> };

export type Response =
  | { kind: 'world'; world: WorldData }
  /** What the worker does now. The answer itself is still to come. */
  | { kind: 'step'; step: WorldStep }
  | { kind: 'patterns'; patterns: Patterns }
  | { kind: 'places'; places: Prospect[] }
  | { kind: 'storms'; storms: StormAir }
  | { kind: 'run'; state: ColonyState; report: Report }
  | { kind: 'shared'; state: ColonyState; report: Report; kept?: Packed | undefined }
  /** One's own colony on its way to the day that was asked for. */
  | { kind: 'way'; kept: Packed }
  /** These rules cannot go on with a colony of one's own. */
  | { kind: 'stuck' }
  | { kind: 'trial'; trial: Trial }
  | { kind: 'error'; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage(message: Response, transfer?: Transferable[]): void;
};

function tryLucks({ both, question, lucks }: Request & { kind: 'lucks' }): void {
  const shared = runColonyUntil(both[0], question.day);
  for (const luck of lucks) {
    const [was, now] = both.map((one) =>
      fateOf(continueColony(shared, askedOf(one, question, false, luck)).state),
    );
    scope.postMessage({ kind: 'trial', trial: { luck, was: was!, now: now! } });
  }
}

async function textOf(file: string): Promise<string> {
  const answer = await fetch(file);
  if (!answer.ok) throw new Error(`${file} could not be fetched: ${answer.status}.`);
  return unpacked(new Uint8Array(await answer.arrayBuffer()));
}

/** What a browser has kept. Only a part of it may be left. */
async function textIn(stored: Stored | null): Promise<string | null> {
  if (stored === null || typeof stored === 'string') return stored;
  try {
    return await unpacked(stored);
  } catch (error) {
    throw new CannotGoOn('What was kept cannot be unpacked.', { cause: error });
  }
}

/** The shared colony stays alive between two questions, so that a step costs milliseconds. */
let shared: { key: string; life: SharedLife | OwnLife } | null = null;

async function lifeFrom(source: SharedSource): Promise<SharedLife | OwnLife> {
  if ('own' in source)
    return new OwnLife(source.own, await textIn(source.stored), source.readUntil);
  return new SharedLife('file' in source ? await textOf(source.file) : source.plan);
}

/**
 * After a long absence, one's own colony is kept each time after it has lived for so long. Whoever
 * closes the page too early then does not wait for the same years again.
 */
const STRETCH_MILLIS = 8000;

async function keptOf(life: OwnLife, context: ColonyContext): Promise<Packed> {
  const { text, ...label } = life.keep(context);
  return { ...label, bytes: await packed(text) };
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
  const began = performance.now();
  const isOwn = life instanceof OwnLife;
  const context = isOwn
    ? life.on(day, () => performance.now() - began > STRETCH_MILLIS)
    : life.on(day);
  if (isOwn && !context.state.outcome && context.state.clock.day < lastStepDay(day)) {
    const kept = await keptOf(life, context);
    scope.postMessage({ kind: 'way', kept }, [kept.bytes.buffer]);
    return;
  }
  const report = writeReport(context);
  const state = withWorkUnderWay(context);
  if (!isOwn) {
    scope.postMessage({ kind: 'shared', state, report });
    return;
  }
  const kept = await keptOf(life, context);
  scope.postMessage({ kind: 'shared', state, report, kept }, [kept.bytes.buffer]);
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
        wears: data.wears,
        isWild: data.isWild,
        tell: (step) => scope.postMessage({ kind: 'step', step }),
      });
      const { positions, normals, ground, cover, sea, holes, indices } = world.mesh;
      const { land } = world.pageMap ?? {};
      scope.postMessage({ kind: 'world', world }, [
        ...[positions, normals, ground, cover, sea, holes, indices].map(({ buffer }) => buffer),
        ...(world.mesh.rivers ? [world.mesh.rivers.buffer] : []),
        ...(world.mesh.farIndices ? [world.mesh.farIndices.buffer] : []),
        ...(land ? [land.reached.buffer, land.holding.buffer] : []),
        ...(world.worn
          ? [world.worn.values, ...world.worn.lifts.flat()].map(({ buffer }) => buffer)
          : []),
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
    } else if (data.kind === 'places')
      scope.postMessage({ kind: 'places', places: placesFor(data.planet) });
    else if (data.kind === 'storms')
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
