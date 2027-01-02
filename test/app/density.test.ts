/** A window that comes to a screen of another density. */
import { afterEach, expect, it, vi } from 'vitest';
import { Visit } from '../../src/app/visit.ts';

afterEach(() => void vi.unstubAllGlobals());

/** A page on a screen of one pixel for each point, and as much of a visit as the size of its picture needs. */
function pageOn(density: number) {
  const heard = new Map<string, (() => void)[]>();
  const listen = (kind: string, act: () => void): void =>
    void heard.set(kind, [...(heard.get(kind) ?? []), act]);
  const say = (kind: string): void => heard.get(kind)?.forEach((act) => act());
  vi.stubGlobal('devicePixelRatio', density);
  vi.stubGlobal('innerWidth', 900);
  vi.stubGlobal('innerHeight', 600);
  vi.stubGlobal('addEventListener', listen);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  // Whoever listens for the density instead of looking at it hears of a change here.
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: (_: string, act: () => void) => listen('density', act),
    removeEventListener: () => undefined,
  }));
  const asked: number[] = [];
  const stage = {
    sharpness: 1,
    resize: (_width: number, _height: number, ratio: number) => void asked.push(ratio),
    setScale: () => undefined,
    drawn: () => Promise.resolve(true),
  };
  const visit = Object.assign(Object.create(Visit.prototype) as object, {
    ...{ options: new URLSearchParams(), shared: null, quality: { pixelRatio: 1.5 }, pace: null },
    ...{ view: { stage, work: { touch: () => undefined } }, face: {}, live: {}, last: 0 },
    ...{ canvas: { addEventListener: () => undefined }, reshapeAt: Infinity, clearing: null },
    // Ends each step of the clock once the size has been looked at.
    ...{ pulled: 'shown', attend: () => undefined, moveTo: () => undefined },
    ...{ planetFromAddress: () => ({ id: 'mars' }), showPlanet: () => Promise.resolve() },
  }) as unknown as { open(): void; frame(now: number): void };
  visit.open();
  let now = performance.now();
  /** Lets a second pass, with 20 pictures. */
  const pass = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) {
      visit.frame((now += 50));
      await new Promise((done) => setTimeout(done));
    }
  };
  return { asked, pass, say };
}

it('control: takes on the density of another screen if the window changes its size', async () => {
  const { asked, pass, say } = pageOn(1);
  await pass();
  vi.stubGlobal('devicePixelRatio', 2);
  say('resize');
  await pass();
  expect(asked).toEqual([1, 1.5]);
});

it.each([
  ['a finer', 1, 2, [1, 1.5]],
  ['a coarser', 2, 1, [1.5, 1]],
])(
  'takes on the density of %s screen, though the window keeps its size',
  async (_, from, to, all) => {
    const { asked, pass, say } = pageOn(from);
    await pass();
    vi.stubGlobal('devicePixelRatio', to);
    say('density');
    await pass();
    expect(asked).toEqual(all);
  },
);
