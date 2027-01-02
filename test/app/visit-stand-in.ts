/** A visit with its real rules for landings, questions, and time, and without a picture, a face, or workers. */
import { vi } from 'vitest';
import type { Jobs } from '../../src/app/jobs.ts';
import { Opening } from '../../src/app/opening.ts';
import { Visit } from '../../src/app/visit.ts';
import { continueColony, runColony, runColonyUntil } from '../../src/core/colony/engine.ts';
import { askedOf, type Question } from '../../src/core/colony/questions.ts';
import { writeReport } from '../../src/core/colony/report.ts';

import type { ColonyContext, Experiment } from '../../src/core/colony/types.ts';
import { defaultColony } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

/** Everything can be asked of it, and nothing happens. */
export const silent = (own: Record<string | symbol, unknown> = {}): unknown =>
  new Proxy(() => undefined, {
    get: (_, name) => {
      if (name in own) return own[name];
      if (name === Symbol.toPrimitive) return () => 0;
      return name === 'then' ? undefined : silent();
    },
    apply: () => undefined,
    set: (_, name, value) => {
      own[name] = value;
      return true;
    },
  });

/** What a test may look at and change, also where a page may not. */
export type Inside = Omit<Visit, 'view'> & {
  awaited: boolean;
  opening: Opening;
  view: Record<string, unknown>;
  act(): void;
  passWay(seconds: number): void;
};

const ended = (context: ColonyContext) => ({ state: context.state, report: writeReport(context) });

/** Opens the page at an address. All lives are short, so that a test is quick. */
export function visitAt(words: string, years = 3) {
  const page = { href: `https://example.org/a/?${words}` };
  vi.stubGlobal('location', page);
  vi.stubGlobal('innerWidth', 1000);
  vi.stubGlobal('innerHeight', 700);
  vi.stubGlobal('document', { createElement: () => silent(), createElementNS: () => silent() });
  const replaceState = (_: unknown, _title: string, to: URL): void => void (page.href = to.href);
  vi.stubGlobal('window', { history: { replaceState } });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  const options = new URL(page.href).searchParams;
  const planet = findPreset('mars');
  const tried: Parameters<Jobs['tryLucks']>[0][] = [];
  const jobs = {
    run: (experiment: Experiment) => Promise.resolve(ended(runColony({ ...experiment, years }))),
    fork: (experiment: Experiment, question: Question) => {
      const short = { ...experiment, years };
      const asked = askedOf(short, question, true, null);
      return Promise.resolve(ended(continueColony(runColonyUntil(short, question.day), asked)));
    },
    tryLucks: (...[both]: Parameters<Jobs['tryLucks']>) => void tried.push(both),
  };
  const view = {
    ...{ position: 0, calm: false, camera: { isFree: false, isReturning: false }, residents: [] },
    ...{ restOn: () => 0.56, clearDayFrom: () => 0, isHidden: () => false, turningAt: () => 0 },
  };
  const visit = Object.assign(Object.create(Visit.prototype) as object, {
    ...{ options, view: silent(view), face: silent({ canStepIn: true }), jobs: silent(jobs) },
    ...{ canvas: silent(), curtain: null, opening: new Opening() },
    sharedQuestion: options.get('if'),
    sharedDeeds: options.get('did')?.split('*') ?? [],
    sharedLife: options.has('life') ? Number(options.get('life')) : null,
    ...{ shared: null, run: null, other: null, followed: null, answer: null, landsOn: null },
    ...{ earlier: null, recap: null, host: null, heading: null, evening: null, town: null },
    ...{ base: planet, planet, facts: derivePlanet(planet.parameters) },
    ...{ seed: 1, colony: defaultColony(planet, 1), running: false, playing: false },
    ...{ awaited: false, passing: false, asking: false, worldReady: true, worldShown: false },
    ...{ hasEnded: false, runTicket: 0, landed: 0, day: 0, clock: 0.5, toldSeconds: 0 },
    ...{ drift: 0, speed: 1, lastMoment: 0, pulled: null, landPlaced: Promise.resolve() },
    ...{ landRaised: Promise.resolve(), resize: () => undefined },
    loadWorld: () => Promise.resolve(),
  }) as unknown as Inside;
  /** Waits until nothing is being lived any more. */
  const landed = async (): Promise<void> => {
    await vi.waitFor(() => {
      if (!visit.run || visit.running) throw new Error('Nobody has landed yet.');
    }, 20_000);
    await aMoment();
  };
  return { visit, tried, landed, address: () => new URL(page.href).searchParams };
}

export const aMoment = (): Promise<void> => new Promise((done) => setTimeout(done, 20));
