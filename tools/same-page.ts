/**
 * Walks through the old page and the new one, tries on each whatever a visitor can do, and says what
 * the new one lacks. It presses with a real mouse or finger, and then looks whether the deed had its
 * effect.
 *
 *   node tools/same-page.ts [folder]       builds the page, and walks through both
 *   node tools/same-page.ts [folder] --on  goes on where the last call had no time left
 *
 * - `--sizes phone,tablet`: only some of `old`, `mouse`, `tablet`, `small tablet`, and `phone`. What the
 *   last walk found at the others is kept, so that one size can be tried again after a repair.
 * - `--abilities link,border`: only abilities that have one of these words in their name, and those
 *   that come before them.
 * - `--built`: takes the build of the last walk, and does not build the page anew.
 * - `--whole`: does not stop after four minutes. Only for a call in the background.
 * - `--list`: names all abilities, and does nothing else.
 *
 * With a folder, it keeps a picture of the page after each ability. Nothing is drawn by the graphics
 * card, so the land stays empty. All of it takes about half an hour, so the tool answers within four
 * minutes. It ends with 75 if something is left, and prints the line that goes on.
 *
 * It ends with 1 if the new page lacks something at any size. A control under something else, or
 * outside of the window, counts as missing. Beside the table it names every key that a finger would
 * hardly hit: smaller than 24 pixels, or with its middle closer than that to the middle of another.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { build } from 'vite';
import { serveBuild } from './flow/serve.ts';
import { SCENES, type Ability, type Scene } from './same-page/abilities.ts';
import { Hand, Hindrance, type Kind } from './same-page/hand.ts';
import { COLUMNS, judge, tableOf, type Column, type Result } from './same-page/verdict.ts';
import { isReady, tidy, until } from './same-page/ways.ts';

const HOME = 'output/same-page';
const BUILD = `${HOME}/build`;
const NOTES = `${HOME}/notes.json`;
/** Milliseconds after which nothing new begins, and after which the tool has to answer. */
const TIMES = { begin: 180_000, answer: 225_000 };
/** The same for one chain, where nobody waits for an answer. */
const LONGEST_CHAIN = 420_000;
const NOT_YET = 75;
const OPENS = 120_000;
/** Milliseconds that the effect of a deed may usually take. */
const EFFECT = 8000;

interface Size {
  readonly width: number;
  readonly height: number;
  readonly kind: Kind;
  readonly face: 'old' | 'edges';
}
const SIZES: Record<Column, Size> = {
  old: { width: 1440, height: 900, kind: 'mouse', face: 'old' },
  mouse: { width: 1440, height: 900, kind: 'mouse', face: 'edges' },
  tablet: { width: 1366, height: 1024, kind: 'finger', face: 'edges' },
  'small tablet': { width: 1180, height: 820, kind: 'finger', face: 'edges' },
  phone: { width: 390, height: 844, kind: 'finger', face: 'edges' },
};

/** Abilities that go on from each other, at one size. It is tried whole, or not at all. */
interface Chain {
  readonly column: Column;
  readonly scene: Scene;
  readonly abilities: readonly Ability[];
}
interface Notes {
  results: Result[];
  /** What a finger would hardly hit, for each size, with the ability at which it stood there. */
  warnings: Partial<Record<Column, Record<string, string>>>;
  /** The names of the first abilities of all chains that are left. */
  left: { column: Column; first: string }[];
}

const begun = Date.now();
const words = process.argv.slice(2);
const flag = (name: string): boolean => {
  const at = words.indexOf(`--${name}`);
  if (at >= 0) words.splice(at, 1);
  return at >= 0;
};
const listAfter = (name: string): string[] => {
  const at = words.indexOf(`--${name}`);
  if (at < 0) return [];
  return (words.splice(at, 2)[1] ?? '').split(',').map((one) => one.trim());
};
const [goesOn, isBuilt, lists] = [flag('on'), flag('built'), flag('list')];
const isWhole = flag('whole');
const sizes = listAfter('sizes');
const wanted = listAfter('abilities');
const [folder] = words;
const NAMES = SCENES.flatMap(({ abilities }) => abilities.map(({ name }) => name));
for (const size of sizes)
  if (!COLUMNS.includes(size as Column)) throw new Error(`The sizes are ${COLUMNS.join(', ')}.`);
if (words.some((word) => word.startsWith('--')))
  throw new Error(`Nobody knows ${words.join(' ')}.`);

/** Every chain at the sizes that are asked for, one page after another. */
function chainsFor(columns: readonly Column[]): Chain[] {
  const isWanted = ({ name }: Ability): boolean =>
    wanted.length === 0 || wanted.some((word) => name.toLowerCase().includes(word.toLowerCase()));
  return columns.flatMap((column) =>
    SCENES.flatMap((scene) => {
      const chains: Ability[][] = [];
      for (const ability of scene.abilities)
        if (ability.goesOn) chains.at(-1)!.push(ability);
        else chains.push([ability]);
      return chains
        .map((chain) => chain.slice(0, chain.findLastIndex(isWanted) + 1))
        .filter((chain) => chain.length > 0)
        .map((abilities) => ({ column, scene, abilities }));
    }),
  );
}

const clock = (): string => `${Math.round((Date.now() - begun) / 1000)} s`.padStart(6);
const save = (notes: Notes): void => writeFileSync(NOTES, JSON.stringify(notes, null, 1));

class Walk {
  private readonly home: string;
  private readonly notes: Notes;
  private context: BrowserContext | null = null;
  private column: Column | null = null;
  private hand: Hand | null = null;
  private isOver = false;
  /** What the open page shows, and whether the next chain can go on with it. */
  private shows = '';

  constructor(home: string, notes: Notes) {
    this.home = home;
    this.notes = notes;
  }

  /**
   * Opens a browser of the right size. It keeps the programs of the graphics card from call to call, or each
   * page would try all of them out for a minute before anybody can press something.
   */
  private async enter(column: Column): Promise<BrowserContext> {
    await this.leave();
    const { width, height, kind } = SIZES[column];
    const isHeld = kind === 'finger';
    const context = await chromium.launchPersistentContext(
      `${HOME}/profile-${column.replace(' ', '-')}`,
      {
        ...(process.platform === 'darwin'
          ? { channel: 'chrome' }
          : { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }),
        viewport: { width, height },
        reducedMotion: 'reduce',
        hasTouch: isHeld,
        isMobile: isHeld,
        permissions: ['clipboard-read', 'clipboard-write'],
      },
    );
    this.column = column;
    this.context = context;
    return context;
  }

  /** What is said after this is only about a page that was taken away. */
  async end(): Promise<void> {
    this.isOver = true;
    await this.leave();
  }

  private async leave(): Promise<void> {
    await this.context?.close();
    this.context = null;
  }

  /** Opens a page that draws nothing. Without a card, each picture would take a second. */
  private async open(column: Column, scene: Scene): Promise<Hand> {
    const { kind, face } = SIZES[column];
    const isHeld = kind === 'finger';
    const context =
      this.context && this.column === column ? this.context : await this.enter(column);
    const before = context.pages();
    const page = await context.newPage();
    for (const one of before) await one.close();
    page.setDefaultTimeout(OPENS);
    page.on('pageerror', ({ message }) => console.log(`${clock()} error on the page: ${message}`));
    await page.addInitScript((isFinger) => {
      const proto = WebGL2RenderingContext.prototype as unknown as Record<string, () => void>;
      for (const name of [
        'drawElements',
        'drawArrays',
        'drawElementsInstanced',
        'drawArraysInstanced',
      ])
        proto[name] = () => {};
      // Nobody sees what the programs would draw, and to make them takes more than a minute for a town.
      const gl = WebGL2RenderingContext.prototype;
      const write = gl.shaderSource;
      gl.shaderSource = function (shader) {
        const isVertex = this.getShaderParameter(shader, this.SHADER_TYPE) === this.VERTEX_SHADER;
        const does = isVertex ? 'gl_Position = vec4(0.0);' : '';
        write.call(this, shader, `#version 300 es\nvoid main() { ${does} }`);
      };
      // The browser stands in for a tablet with a single finger, and no tablet feels only one.
      if (isFinger) Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });
    }, isHeld);
    await page.goto(`${this.home}?ui=${face}&${scene.query}`);
    const hand = new Hand(page, kind);
    this.hand = hand;
    await until(hand, 'the page does not open', () => isReady(hand), OPENS);
    await this.isRight(page, face, isHeld);
    await hand.rest(600);
    this.shows = `${column} ${scene.name}`;
    return hand;
  }

  /** A walk through the wrong page would prove nothing. */
  private async isRight(page: Page, face: Size['face'], isHeld: boolean): Promise<void> {
    const { classList } = await page.evaluate(() => ({
      classList: [...document.documentElement.classList],
    }));
    if (classList.includes('edges') !== (face === 'edges'))
      throw new Error(`?ui=${face} does not open that page.`);
    if (face === 'edges' && classList.includes('fingers') !== isHeld)
      throw new Error('The page does not take the browser for what it stands in for.');
  }

  async pass({ column, scene, abilities }: Chain): Promise<void> {
    const isOld = SIZES[column].face === 'old';
    let broken = '';
    for (const [i, ability] of abilities.entries()) {
      const { name } = ability;
      const isFolly = ability.byKeys && column === 'phone';
      if (isFolly || (isOld && !ability.old)) {
        this.note({ ability: name, column, outcome: 'never' });
        continue;
      }
      if (broken) {
        this.note({ ability: name, column, outcome: 'fails', why: `after "${broken}" failed` });
        continue;
      }
      let why: string | null;
      let hand = this.hand;
      try {
        if (!hand || this.shows !== `${column} ${scene.name}`)
          hand = await this.open(column, scene);
        if (i === 0) await tidy(hand, isOld);
        why = await this.attempt(hand, ability, isOld);
      } catch (error) {
        why = `the walk broke: ${String(error).split('\n')[0]}`;
      }
      if (this.isOver) return;
      this.note({ ability: name, column, outcome: why ? 'fails' : 'works', ...(why && { why }) });
      if (hand) await this.look(hand, column, scene, name);
      if (!why) continue;
      // What was left behind may stand in the way of everything else.
      broken = name;
      this.shows = '';
    }
  }

  /** Returns what stood in the way, or null. */
  private async attempt(hand: Hand, ability: Ability, isOld: boolean): Promise<string | null> {
    const { page } = hand;
    const { reads, holds } = ability;
    const before = reads && (await page.evaluate(reads));
    try {
      await (isOld ? ability.old! : ability.edges)(hand);
    } catch (error) {
      if (error instanceof Hindrance) return error.message;
      throw error;
    }
    if (!reads || !holds) return null;
    const until = Date.now() + (ability.patience ?? EFFECT);
    for (;;) {
      const now = await page.evaluate(reads);
      if (holds(before as never, now as never)) return null;
      if (Date.now() > until)
        return `it has no effect: ${JSON.stringify(before)} became ${JSON.stringify(now)}`;
      await hand.rest(200);
    }
  }

  private async look(hand: Hand, column: Column, scene: Scene, name: string): Promise<void> {
    await hand.look(name);
    this.notes.warnings[column] = {
      ...Object.fromEntries(hand.warnings),
      ...this.notes.warnings[column],
    };
    if (!folder) return;
    const place = `${folder}/${column}/${scene.name}`.replaceAll(' ', '-');
    mkdirSync(place, { recursive: true });
    const file = name.replace(/[^a-z]+/gi, '-').toLowerCase();
    // A picture is for a human look. Without it, what was found out is as true.
    await hand.page
      .screenshot({ path: `${place}/${file}.png`, timeout: 30_000 })
      .catch(() => console.log(`${clock()} no picture of it, because the page stands still`));
  }

  private note(result: Result): void {
    const { results } = this.notes;
    const { ability, column, outcome, why } = result;
    const at = results.findIndex((one) => one.ability === ability && one.column === column);
    if (at >= 0) results.splice(at, 1);
    results.push(result);
    const word = { works: 'ok   ', fails: 'FAIL ', never: '-    ' }[outcome];
    console.log(`${clock()} ${word}${column}: ${ability}${why ? `. ${why}` : ''}`);
  }
}

const idOf = ({ column, abilities }: Chain): string => `${column} ${abilities[0]!.name}`;

/** Walks for as long as there is time. Returns the chains that are left. */
async function walkAll(notes: Notes, chains: readonly Chain[]): Promise<Chain[]> {
  const served = await serveBuild(BUILD);
  const walk = new Walk(served.url, notes);
  const left = [...chains];
  try {
    for (const chain of chains) {
      const since = Date.now() - begun;
      if (!isWhole && since > TIMES.begin) break;
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<'late'>((done) => {
        timer = setTimeout(() => done('late'), isWhole ? LONGEST_CHAIN : TIMES.answer - since);
      });
      const end = await Promise.race([walk.pass(chain), late]);
      clearTimeout(timer);
      // Next time it begins with the whole four minutes. If it had them, it will never come to its end.
      if (end === 'late' && !isWhole && since > TIMES.begin / 4) break;
      if (end === 'late')
        for (const { name } of chain.abilities)
          if (!notes.results.some((one) => one.ability === name && one.column === chain.column))
            notes.results.push({
              ...{ ability: name, column: chain.column, outcome: 'fails' },
              why: 'it did not come to its end in time',
            });
      left.shift();
      notes.left = left.map(({ column, abilities }) => ({ column, first: abilities[0]!.name }));
      save(notes);
      if (end === 'late') break;
    }
  } finally {
    // A walk that is late may still wait for its page.
    await walk.end().catch(() => undefined);
    served.close();
  }
  return left;
}

/** The first build on a machine bakes all objects. What is baked stays, so the next call goes on. */
async function buildInTime(): Promise<void> {
  const timer = setTimeout(
    () => {
      console.log('Not yet, the objects are still being baked. Call it once more in the same way.');
      process.exit(NOT_YET);
    },
    isWhole ? 10 * LONGEST_CHAIN : TIMES.answer,
  );
  await build({ logLevel: 'error', build: { outDir: BUILD, emptyOutDir: true } });
  clearTimeout(timer);
}

function report(notes: Notes, columns: readonly Column[]): void {
  const names = NAMES.filter((name) => notes.results.some(({ ability }) => ability === name));
  const shown = COLUMNS.filter((column) => column === 'old' || columns.includes(column));
  const results = notes.results.filter(({ column }) => shown.includes(column));
  console.log(`\n${tableOf(names, shown, results)}\n`);
  const { lacking, unproven, unmeasured } = judge(names, results);
  for (const { ability, column, why } of lacking)
    console.log(`The new page lacks, ${column}: ${ability}. ${why ?? ''}`);
  for (const name of unproven) {
    const old = results.find(({ ability, column }) => ability === name && column === 'old');
    console.log(`Not even the old page: ${name}. ${old?.why ?? ''}`);
  }
  if (unmeasured.length > 0) console.log(`Not tried on the old page: ${unmeasured.join(', ')}.`);
  for (const column of shown)
    for (const [warning, ability] of Object.entries(notes.warnings[column] ?? {}))
      console.log(`Hard to hit, ${column}: ${warning}, at "${ability}"`);
  console.log(
    lacking.length > 0
      ? `The new page lacks ${new Set(lacking.map(({ ability }) => ability)).size} abilities.`
      : 'The new page can do all that was tried and that the old one can.',
  );
  process.exitCode = lacking.length > 0 ? 1 : 0;
}

if (lists) {
  for (const { name, abilities } of SCENES)
    console.log(`${name}\n${abilities.map((one) => `  ${one.name}`).join('\n')}`);
} else {
  mkdirSync(HOME, { recursive: true });
  const columns = COLUMNS.filter((column) => sizes.length === 0 || sizes.includes(column));
  const notes: Notes = existsSync(NOTES)
    ? (JSON.parse(readFileSync(NOTES, 'utf8')) as Notes)
    : { results: [], warnings: {}, left: [] };
  let chains = chainsFor(columns);
  if (goesOn) {
    const open = new Set(notes.left.map(({ column, first }) => `${column} ${first}`));
    chains = chains.filter((chain) => open.has(idOf(chain)));
  } else {
    const isAnew = ({ ability, column }: Result): boolean =>
      chains.some(
        (chain) => chain.column === column && chain.abilities.some(({ name }) => name === ability),
      );
    notes.results = notes.results.filter((one) => !isAnew(one));
    if (wanted.length === 0) for (const column of columns) delete notes.warnings[column];
    notes.left = chains.map((chain) => ({
      column: chain.column,
      first: chain.abilities[0]!.name,
    }));
    if (!isBuilt || !existsSync(`${BUILD}/index.html`)) {
      await buildInTime();
      console.log(`${clock()} the page is built`);
    }
  }
  save(notes);
  const left = await walkAll(notes, chains);
  if (left.length > 0) {
    const same = process.argv.slice(2).filter((word) => !['--on', '--built'].includes(word));
    const line = same.map((word) => (/[^\w./,-]/.test(word) ? `'${word}'` : word)).join(' ');
    console.log(`Not yet, ${left.length} left. Go on with: node tools/same-page.ts ${line} --on`);
    process.exitCode = NOT_YET;
  } else report(notes, columns);
  // A page that came too late may still hold on to something.
  process.exit();
}
