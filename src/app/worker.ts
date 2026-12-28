/** Runs colonies and builds planets away from the main thread, so that the picture keeps moving. */

import { Inquiry, type Findings, type Hand, type TriedCause } from '../core/colony/causes.ts';
import { fateOf, type Trial } from '../core/colony/compare.ts';
import { continueColony, runColony, runColonyUntil } from '../core/colony/engine.ts';
import { askedOf, type Question } from '../core/colony/questions.ts';
import { writeReport, type Report } from '../core/colony/report.ts';
import type { ColonyState, Experiment } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import { SharedLife, withWorkUnderWay, type SharedPlan } from '../core/shared.ts';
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
  /**
   * Whether an event decided the end of a colony, or, without an event, what did. It is answered
   * again and again while more lives are lived, until nothing more can be learned or something
   * else is asked.
   */
  | { kind: 'why'; experiment: Experiment; event: number | null; hand: Hand }
  /** Enough is known. What was found is kept for the next question. */
  | { kind: 'enough' }
  /** The shared colony on a day. */
  | { kind: 'shared'; source: SharedSource; day: number };

/** Where the shared colony comes from: its last checkpoint, or its plan before there is one. */
export type SharedSource = { file: string } | { plan: SharedPlan };

export type Response =
  | { kind: 'world'; world: WorldData }
  | { kind: 'storms'; storms: StormAir }
  | { kind: 'run'; state: ColonyState; report: Report }
  | { kind: 'shared'; state: ColonyState; report: Report }
  | { kind: 'trial'; trial: Trial }
  | {
      kind: 'why';
      event: number | null;
      cause: TriedCause | null;
      findings: Findings;
      isDone: boolean;
    }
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

/** The colony that was asked about last, with all that has been found, so that a second question is quick. */
let asked: { key: string; inquiry: Inquiry } | null = null;
let questions = 0;
/** Milliseconds of work between two answers. In between, a newer question can be heard. */
const ANSWER_EVERY = 250;

async function findWhy({ experiment, event, hand }: Request & { kind: 'why' }): Promise<void> {
  questions += 1;
  const mine = questions;
  const key = JSON.stringify([experiment, hand]);
  if (asked?.key !== key) asked = { key, inquiry: new Inquiry(experiment, { hand }) };
  const { inquiry } = asked;
  const about = event === null ? null : inquiry.whole.state.log[event]!;
  for (let isDone = false; !isDone && mine === questions;) {
    const until = performance.now() + ANSWER_EVERY;
    while (!isDone && performance.now() < until)
      isDone = !(about ? inquiry.ask(about) : inquiry.next());
    const cause = about && inquiry.causeOf(about);
    scope.postMessage({ kind: 'why', event, cause, findings: inquiry.findings(), isDone });
    await new Promise((resolve) => setTimeout(resolve));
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
let shared: { key: string; life: SharedLife } | null = null;

async function liveShared({ source, day }: Request & { kind: 'shared' }): Promise<void> {
  const key = JSON.stringify(source);
  if (shared?.key !== key)
    shared = {
      key,
      life: new SharedLife('file' in source ? await unpacked(source.file) : source.plan),
    };
  const context = shared.life.on(day);
  const report = writeReport(context);
  scope.postMessage({ kind: 'shared', state: withWorkUnderWay(context), report });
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
      const world = buildWorld(data.planet, data.segments);
      const { positions, normals, ground, sea, indices } = world.mesh;
      scope.postMessage({ kind: 'world', world }, [
        positions.buffer,
        normals.buffer,
        ground.buffer,
        sea.buffer,
        indices.buffer,
        ...(world.clouds
          ? [world.clouds.data.buffer, world.clouds.origins.buffer, world.clouds.even.buffer]
          : []),
        ...(world.lay ? [world.lay.values.buffer] : []),
      ]);
    } else if (data.kind === 'storms')
      scope.postMessage({ kind: 'storms', storms: buildStormAir(data.look) });
    else if (data.kind === 'lucks') tryLucks(data);
    else if (data.kind === 'why') void findWhy(data).catch(tellError);
    else if (data.kind === 'enough') questions += 1;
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
