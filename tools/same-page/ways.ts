/** What a visitor does again and again on the two pages, so that a list of abilities stays short. */

import { factRows } from '../../src/app/facts.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { type Hand, Hindrance, type Point } from './hand.ts';

/** Milliseconds that a flight of the eye, and a century, may take on a machine without a card. */
export const FLIGHT = 60_000;
export const CENTURY = 150_000;

export const hinder = (why: string): never => {
  throw new Hindrance(why);
};

/** Waits until something is true, and says what was missing if it never is. */
export async function until(
  hand: Hand,
  what: string,
  isTrue: () => Promise<boolean>,
  patience = 6000,
): Promise<void> {
  const end = Date.now() + patience;
  // A page that stands still for seconds is looked at a few times all the same.
  for (let looks = 1; !(await isTrue()); looks += 1) {
    if (Date.now() > end && looks >= 10) hinder(what);
    await hand.rest(150);
  }
}

/** Whether the world is there, and the still picture that covers for it is gone. */
export const isReady = (hand: Hand): Promise<boolean> =>
  hand.page.evaluate(
    () => window.page?.ready() === true && !document.documentElement.classList.contains('arriving'),
  );

export async function mustRead(hand: Hand, words: string, patience = 4000): Promise<void> {
  const short = words.length > 70 ? `${words.slice(0, 70)}...` : words;
  await until(hand, `nobody can read "${short}"`, () => hand.canRead(words), patience);
}

// ---------------------------------------------------------------------------
// The old page

export const oldTab = (hand: Hand, name: 'Planet' | 'Colony' | 'Story'): Promise<void> =>
  hand.press({ at: '.tabs button', words: name });

export const oldOffer = (hand: Hand, words: RegExp, patience?: number): Promise<void> =>
  hand.press({ at: 'footer .others button', words }, patience);

export const oldYear = (hand: Hand, share: number): Promise<void> =>
  hand.slideTo('.timeline input[aria-label="Year"]', share);

export const startsWith = (label: string): RegExp =>
  new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

/** Opens the line of a value on the old page. */
export async function oldRow(hand: Hand, tab: 'Planet' | 'Colony', label: string): Promise<void> {
  await oldTab(hand, tab);
  const isOpen = await hand.isThere({ at: '.row.open .row-head', words: startsWith(label) });
  if (!isOpen) await hand.press({ at: '.row-head', words: startsWith(label) });
}

export async function oldValue(
  hand: Hand,
  tab: 'Planet' | 'Colony',
  label: string,
  share: number,
): Promise<void> {
  await oldRow(hand, tab, label);
  await hand.slideTo('.row.open input[type=range]', share);
}

// ---------------------------------------------------------------------------
// The new page

/** Opens what a key at the edge calls, unless it stands there already. */
export async function open(hand: Hand, name: string): Promise<void> {
  const own = `button[data-open="${name}"]`;
  if (await hand.isThere(`${own}[aria-expanded="true"]`)) return;
  await hand.press(own);
}

export async function shut(hand: Hand, name: string): Promise<void> {
  const own = `button[data-open="${name}"][aria-expanded="true"]`;
  if (await hand.isThere(own)) await hand.press(own);
}

export async function worldTab(hand: Hand, name: string): Promise<void> {
  await open(hand, 'world');
  await hand.press({ at: '.sheet.world .tab', words: startsWith(name) });
}

/** Pulls a line of the panel of the world from one side to the other. */
export async function dial(hand: Hand, tab: string, label: string, isUp = true): Promise<void> {
  await worldTab(hand, tab);
  const line = hand.page
    .locator('.sheet.world .dial', { hasText: startsWith(label) })
    .locator('.dial-line');
  if ((await line.count()) === 0) hinder(`no line for "${label}" under ${tab}`);
  await hand.reach({ at: '.sheet.world .dial', words: startsWith(label) });
  const box = (await line.first().boundingBox())!;
  const at = (share: number): Point => ({
    x: box.x + box.width * share,
    y: box.y + box.height / 2,
  });
  await hand.pull(at(isUp ? 0.05 : 0.95), at(isUp ? 0.95 : 0.05));
}

/** Presses the line of the years, which first rises out of its row, at a share of the century. */
export async function strip(hand: Hand, share: number): Promise<void> {
  await unfold(hand);
  await hand.pressAt(await onStrip(hand, share));
}

/** Lets the line of the years rise. A finger has to touch it, and a mouse only comes to it. */
export async function unfold(hand: Hand): Promise<void> {
  // The line may still be on its way back into its row.
  let at: Point = { x: 0, y: 0 };
  await until(hand, 'the line of the years lies under something', async () => {
    at = await onStrip(hand, 0.5);
    return hand.page.evaluate(
      ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.years')),
      at,
    );
  });
  if (!(await hand.isThere('.years.open'))) await hand.pointAt(at);
  await until(hand, 'the years do not unfold', () => hand.isThere('.years.open'));
  // A slow machine shows few pictures of the way up, and a hand waits until the line rests.
  let before = '';
  await until(hand, 'the line of the years never rests', async () => {
    const now = JSON.stringify(await onStrip(hand, 0.5));
    const isStill = now === before;
    before = now;
    await hand.rest(250);
    return isStill;
  });
}

async function onStrip(hand: Hand, share: number): Promise<Point> {
  const line = await hand.page.evaluate(() => {
    const all = [...document.querySelectorAll('.strip svg :is(.future, .known, .lived)')]
      .map((one) => one.getBoundingClientRect())
      .filter(({ width }) => width > 0);
    if (all.length === 0) return null;
    const left = Math.min(...all.map((box) => box.left));
    const right = Math.max(...all.map((box) => box.right));
    return { left, right, y: all[0]!.top + all[0]!.height / 2 };
  });
  if (!line) return hinder('there is no line of the years');
  return { x: line.left + (line.right - line.left) * share, y: line.y };
}

/** Goes to the last day of what is told. */
export async function toEnd(hand: Hand, isOld: boolean): Promise<void> {
  if (await hand.page.evaluate(() => window.page.visit.isOver)) return;
  if (isOld) await oldYear(hand, 0.999);
  // Whoever goes past the end of the line means its last day.
  else await strip(hand, 1.01);
  await until(hand, 'nobody can go to the last year', () =>
    hand.page.evaluate(() => window.page.visit.isOver),
  );
}

/** Puts away what stands open, so that the next deed begins with a free page. */
export async function tidy(hand: Hand, isOld: boolean): Promise<void> {
  const { page } = hand;
  if (hand.kind === 'mouse') await page.mouse.move(page.viewportSize()!.width / 2, 300);
  if (isOld) return;
  for (let i = 0; i < 5; i += 1) {
    const isOpen = await page.evaluate(
      () =>
        document.querySelector('button[data-open][aria-expanded="true"], .about.is-card') !== null,
    );
    if (!isOpen) return;
    await page.keyboard.press('Escape');
    await hand.rest(250);
  }
}

// ---------------------------------------------------------------------------
// The land

/** Where the town lies in the picture, or a free place a little over the middle of the land. */
async function townIn(hand: Hand, isOld: boolean): Promise<Point> {
  const { width, height } = hand.page.viewportSize()!;
  const at = await hand.page.evaluate(() => {
    const { view, canvas } = window.page.visit;
    const houses = view.thingsOf(0).filter(({ asked }) => asked.kind === 'structure');
    if (houses.length === 0) return null;
    const { camera } = view.stage;
    const middle = camera.position.clone();
    const mean = (key: 'x' | 'y' | 'z'): number =>
      houses.reduce((sum, house) => sum + house[key], 0) / houses.length;
    middle.set(mean('x'), mean('y'), mean('z')).project(camera);
    const [x, y] = [((middle.x + 1) / 2) * innerWidth, ((1 - middle.y) / 2) * innerHeight];
    const isFree = middle.z < 1 && document.elementFromPoint(x, y) === canvas;
    return isFree ? { x, y } : null;
  });
  return at ?? { x: width * (isOld ? 0.63 : 0.5), y: height * 0.45 };
}

const isAtTown = (hand: Hand): Promise<boolean> =>
  hand.page.evaluate(() => {
    // From here on, people can be told apart and answer. See `ASKS_FROM` in src/view/view.ts.
    const { position, camera } = window.page.visit.view;
    return position > 0.401 && position < 0.9 && !camera.isFlying;
  });

/** Comes closer to the land with the wheel or two fingers. */
export const comeCloser = async (hand: Hand, isOld: boolean): Promise<void> =>
  hand.zoom(await townIn(hand, isOld), true);

/** Goes to where people can be seen. A town that stands in the address is first seen from space. */
export async function toTown(hand: Hand, isOld: boolean): Promise<void> {
  if (!isOld) {
    if (!(await isAtTown(hand))) await hand.press('button[data-scale="town"]');
  } else for (let i = 0; i < 12 && !(await isAtTown(hand)); i += 1) await comeCloser(hand, isOld);
  await until(hand, 'the eye does not come to the town', () => isAtTown(hand), FLIGHT);
  await hand.rest(800);
}

/** Finds a place at which the picture shows somebody, or a building, and nothing lies over it. */
export async function findInLand(hand: Hand, kind: 'walker' | 'structure'): Promise<Point> {
  const look = (): Promise<Point | null> =>
    hand.page.evaluate(
      ([wanted, isFinger]) => {
        const { visit } = window.page;
        const STEP = 14;
        // From the middle outward, because there a card has room as well.
        const places: { x: number; y: number }[] = [];
        for (let y = STEP; y < innerHeight; y += STEP)
          for (let x = STEP; x < innerWidth; x += STEP) places.push({ x, y });
        const away = ({ x, y }: { x: number; y: number }): number =>
          Math.hypot(x - innerWidth / 2, y - innerHeight / 2);
        places.sort((a, b) => away(a) - away(b));
        for (const { x, y } of places) {
          if (document.elementFromPoint(x, y) !== visit.canvas) continue;
          const found = visit.meantBy(
            { x, y, width: innerWidth, height: innerHeight, isFinger },
            true,
          );
          if (found?.asked.kind === wanted) return { x, y };
        }
        return null;
      },
      [kind, hand.kind === 'finger'] as const,
    );
  for (let i = 0; i < 4; i += 1) {
    const found = await look();
    if (found) return found;
    await hand.rest(700);
  }
  return hinder(`no ${kind} can be seen in the land`);
}

// ---------------------------------------------------------------------------
// The facts of a world

/** Waits for a world, and returns what follows from its values, as both pages should tell it. */
async function factsOf(hand: Hand, id: string): Promise<[string, string][]> {
  await until(hand, `${id} does not come`, () => isWorld(hand, id), FLIGHT);
  const planet = await hand.page.evaluate(() => window.page.visit.planet.parameters);
  return factRows(planet, derivePlanet(planet));
}

const isWorld = (hand: Hand, id: string): Promise<boolean> =>
  hand.page.evaluate((wanted) => window.page.visit.base.id === wanted, id);

function compare(rows: readonly [string, string][], told: ReadonlySet<string>): void {
  const isTold = ([label, value]: [string, string]): boolean => {
    // Beside the planet of the new page there is no room for a sentence.
    const short = value.replace(' times as wide as our Moon', ' Moons wide');
    const labels = label === 'Air pressure' ? [label, 'Air at the town'] : [label];
    return labels.some((one) => told.has(`${one}: ${value}`) || told.has(`${one}: ${short}`));
  };
  const missing = rows.filter((row) => !isTold(row)).map((row) => row.join(' '));
  if (missing.length > 0) hinder(`not told: ${missing.join(', ')}`);
}

const pairsIn = (hand: Hand, list: string): Promise<string[]> =>
  hand.page.evaluate((selector) => {
    const said = [...document.querySelectorAll(`${selector} dt`)].filter(
      (one) => one.getClientRects().length > 0,
    );
    return said.map((one) => `${one.textContent}: ${one.nextElementSibling?.textContent}`);
  }, list);

export async function oldFacts(hand: Hand, id: string): Promise<void> {
  const rows = await factsOf(hand, id);
  await oldTab(hand, 'Planet');
  await hand.reach('.page.open .facts dd');
  compare(rows, new Set(await pairsIn(hand, '.page.open .facts')));
}

export async function edgesFacts(hand: Hand, id: string): Promise<void> {
  const rows = await factsOf(hand, id);
  await open(hand, 'world');
  await hand.reach('.sheet.world .world-facts dd');
  const told = new Set<string>();
  const tabs = await hand.page.locator('.sheet.world .tab').count();
  for (let i = 0; i < tabs; i += 1) {
    await hand.press(`.sheet.world .tab:nth-child(${i + 1})`);
    for (const pair of await pairsIn(hand, '.sheet.world .world-facts')) told.add(pair);
  }
  compare(rows, told);
}
