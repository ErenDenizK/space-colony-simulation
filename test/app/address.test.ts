import { afterEach, describe, expect, it, vi } from 'vitest';
import { RULES_VERSION } from '../../src/core/colony/engine.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { Visit } from '../../src/app/visit.ts';

const SITE = 'https://example.org/builds/a/';

/** Stands in for the picture and the face: everything can be asked for, and nothing happens. */
const silent = (): unknown =>
  new Proxy(() => undefined, {
    get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : silent()),
    apply: () => undefined,
    set: () => true,
  });

/** Opens an address as far as the page comes before the land and the colony arrive. */
function opened(words: string) {
  const page = { href: `${SITE}?${words}` };
  vi.stubGlobal('location', page);
  vi.stubGlobal('window', {
    history: { replaceState: (_: unknown, __: string, to: URL) => (page.href = to.href) },
  });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  let end!: () => void;
  const landed = new Promise<void>((done) => (end = done));
  const settle = (): Promise<void> => {
    visit.running = true;
    return landed;
  };
  const visit: Visit = Object.assign(Object.create(Visit.prototype) as object, {
    options: new URL(page.href).searchParams,
    ...{
      shared: null,
      run: null,
      other: null,
      followed: null,
      answer: null,
      landsOn: null,
      curtain: null,
    },
    ...{ view: silent(), jobs: silent(), canvas: silent(), opening: silent() },
    face: silent(),
    ...{ resize: () => undefined, loadWorld: () => landed, settle },
    ...{ running: false, runTicket: 0, hasEnded: false, worldShown: false },
  }) as unknown as Visit;
  return { visit, end, address: () => new URL(page.href).searchParams };
}

describe('the address during the opening', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('keeps the town that it asks for until that has landed', async () => {
    const words = `planet=mars&seed=3&rules=${RULES_VERSION}&still=25&settle=yes&did=storm&hour=kept`;
    const { visit, end, address } = opened(words);
    visit.open();
    for (const [name, value] of new URLSearchParams(words)) expect(address().get(name)).toBe(value);
    end();
    await new Promise((done) => setTimeout(done));
    expect(address().has('settle')).toBe(false);
  });

  it('forgets it when somebody chooses another world, or the same one without a town', () => {
    for (const next of ['titan', 'mars']) {
      const { visit, address } = opened('planet=mars&seed=3&settle=yes');
      visit.open();
      void visit.showPlanet(findPreset(next));
      expect([address().get('planet'), address().get('seed'), address().get('settle')]).toEqual([
        next,
        null,
        null,
      ]);
    }
  });
});
