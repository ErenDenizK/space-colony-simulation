/** The years of a living colony, with the real `Visit` and `Play` and stand-ins for picture and face. */
import { expect, it } from 'vitest';
import { Play } from '../../src/app/play/play.ts';
import { Visit } from '../../src/app/visit.ts';

/** Takes every call and every value that the visit hands on. */
const silent = (own: object = {}): never =>
  new Proxy(own, { get: (on, name) => Reflect.get(on, name) ?? (() => undefined) }) as never;

/** A living colony whose past can be told up to a day, looked at on another one. */
function living(day: number, { told, today }: { told: number; today: number }): Visit {
  const visit = Object.create(Visit.prototype) as Visit;
  const telling = { seconds: 100, dayAt: () => told, secondsAt: (at: number) => (100 * at) / told };
  const fields = {
    ...{ day, playing: true, toldSeconds: 0, speed: 1, clock: 0.5, lastMoment: 0 },
    ...{ run: { state: { people: [], log: [] }, telling }, shared: { lastDay: today } },
    ...{
      followed: null,
      other: null,
      recap: null,
      host: null,
      pulled: null,
      opening: { end: () => false },
      asking: false,
    },
    ...{ planet: { parameters: {} }, facts: {}, view: silent({ position: 1 }), face: silent() },
  };
  for (const [name, value] of Object.entries(fields))
    Object.defineProperty(visit, name, { value, writable: true, configurable: true });
  for (const name of ['say', 'redraw', 'endRecall'])
    Object.defineProperty(visit, name, { value: () => undefined });
  return visit;
}

it('go on in the past when the card of somebody is closed', () => {
  const visit = living(3000, { told: 10_000, today: 10_000 });
  const play = new Play(visit, () => undefined);
  Object.assign(play, { refresh: () => undefined, find: () => null });
  play.choose({ kind: 'person', index: 0 } as never);
  expect([visit.day, visit.playing]).toEqual([3000, false]);
  play.letGo();
  expect([visit.day, visit.playing]).toEqual([3000, true]);
});

it('come to an end, also where the colony ended long before today', () => {
  const visit = living(0, { told: 27_045, today: 38_080 });
  const pass = (now: number): unknown =>
    (visit as unknown as { passYears(now: number, seconds: number): boolean }).passYears(now, 30);
  for (let i = 1; i <= 6; i += 1) pass(1000 * i);
  expect([visit.day, visit.playing]).toEqual([38_080, false]);
});
