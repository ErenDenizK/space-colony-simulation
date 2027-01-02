/**
 * Everything that a visitor can do, and how it is done on each page. The list follows "What a
 * visitor can do today" in docs/working/handover-interface.md.
 *
 * A scene is one address. Its abilities are tried one after another. Where one fails, the page opens
 * anew for the next, unless that one goes on from where the last one ended.
 */

import { PARAMETER_DEFINITIONS } from '../../src/core/planet/parameters.ts';
import type { Hand } from './hand.ts';
import {
  CENTURY,
  FLIGHT,
  dial,
  edgesFacts,
  findInLand,
  hinder,
  comeCloser,
  isReady,
  mustRead,
  oldFacts,
  oldOffer,
  oldRow,
  oldTab,
  oldValue,
  oldYear,
  open,
  shut,
  strip,
  toEnd,
  toTown,
  unfold,
  until,
  worldTab,
} from './ways.ts';

type Deed = (hand: Hand) => Promise<unknown>;

export interface Ability {
  readonly name: string;
  /** How it is done, or null for what the old page never offered. */
  readonly old: Deed | null;
  readonly edges: Deed;
  /** Runs in the page before the deed and after it, until `holds` says that the deed had its effect. */
  readonly reads?: () => unknown;
  readonly holds?: (before: never, now: never) => boolean;
  /** Milliseconds that the effect may take. */
  readonly patience?: number;
  /** Goes on where the one before ended. */
  readonly goesOn?: boolean;
  /** Needs a keyboard, which nobody has beside a phone. */
  readonly byKeys?: boolean;
}

export interface Scene {
  readonly name: string;
  readonly query: string;
  readonly abilities: readonly Ability[];
}

const isOther = (before: unknown, now: unknown): boolean => before !== now;
const becomes =
  (wanted: unknown) =>
  (_: unknown, now: unknown): boolean =>
    now === wanted;
const isEarlier = (before: number, now: number): boolean => now < before - 100;

const press =
  (...controls: Parameters<Hand['press']>[0][]): Deed =>
  async (hand) => {
    for (const control of controls) await hand.press(control);
  };
const evaluate = <T>(hand: Hand, read: () => T): Promise<T> =>
  hand.page.evaluate(read) as Promise<T>;
const say = (hand: Hand): Promise<string> => evaluate(hand, () => window.page.visit.mainWords);
const world = (name: string): Deed => press(`.worlds .globe-key[aria-label*="${name}"]`);
const oldMain = 'footer button.main';
const oldPlay = 'footer button.play';
const play = '.years button.play';
const scale = (name: string): string => `button[data-scale="${name}"]`;

/** What the page says about the one whom the visitor got to know. */
const knownLine = (hand: Hand): Promise<string> =>
  evaluate(hand, () => {
    const { summary } = window.page.visit;
    return typeof summary === 'string' ? summary : summary[0]!.text;
  });

/** Words that only a warning of this world says. Both pages show at least one of them. */
async function readsWarning(hand: Hand): Promise<void> {
  const words = 'hot. No machine lasts there, so nobody can settle.';
  await mustRead(hand, words);
}

/** Comes to the marks on the line of the years until one of them says more than how many live there. */
async function pointsAtMark(hand: Hand, marked: string, words: string): Promise<void> {
  const marks = await hand.page.evaluate((selector) => {
    const { visit } = window.page;
    const seen = visit.telling.beats.filter(({ day }) => day > 0 && day <= visit.day).length;
    return [...document.querySelectorAll(selector)]
      .map((one) => one.getBoundingClientRect())
      .filter(({ width, left }) => width > 0 && left > 0)
      .map(({ left, width, top, height }) => ({ x: left + width / 2, y: top + height / 2 }))
      .slice(0, Math.max(1, seen));
  }, marked);
  if (marks.length === 0) hinder('nothing is marked on the line');
  for (const mark of marks.slice(0, 6)) {
    await hand.pointAt(mark);
    await hand.rest(700);
    const said = (await hand.page.locator(words).first().innerText()).trim();
    if (said && !/^(Nobody|[\d,]+ (people|person))/.test(said) && (await hand.canRead(said)))
      return;
  }
  hinder('no mark says what happened there');
}

/** The names of readings beside the rows of the old page. */
const TOWN = ['People', 'Houses', 'Food', 'Power', 'Spare parts', 'Mood'];
const FATES = ['Came by ship', 'Born here', 'Died'];

async function readsNumbers(hand: Hand): Promise<void> {
  await open(hand, 'readings');
  const told = new Set<string>();
  const tabs = hand.page.locator('.reading-tabs button');
  for (let i = 0; i < (await tabs.count()); i += 1) {
    await hand.press(`.reading-tabs button:nth-child(${i + 1})`);
    for (const name of TOWN) if (await hand.canRead(name)) told.add(name);
  }
  const missing = TOWN.filter((name) => !told.has(name));
  if (missing.length > 0) hinder(`no reading of ${missing.join(', ')}`);
}

/** Goes through all values of the world, and names those that have no line. */
async function findsValues(labels: readonly string[], all: readonly string[]): Promise<void> {
  const missing = all.filter((label) => !labels.some((one) => one.startsWith(label)));
  if (missing.length > 0) hinder(`no line for ${missing.join(', ')}`);
}
const VALUES = [
  ...PARAMETER_DEFINITIONS.map(({ label }) => label),
  'People aboard',
  'First cargo',
  'Caution',
  'Ambition',
  'Training',
  'Luck',
];

const storyOf = (hand: Hand, isOld: boolean): Promise<void> =>
  isOld ? oldTab(hand, 'Story') : open(hand, 'story');

/** Goes to the oldest moment in the story, from a year that has several behind it. */
const toOldest =
  (isOld: boolean): Deed =>
  async (hand) => {
    if (await evaluate(hand, () => window.page.visit.day < 9000))
      await (isOld ? oldYear(hand, 0.6) : strip(hand, 0.6));
    await storyOf(hand, isOld);
    if (await hand.isThere('.story.deep button.depth'))
      await hand.press('.story.deep button.depth');
    await hand.press(OLDEST);
  };

/** The last line of a list, which is its oldest. */
const OLDEST = '.story .beats li:last-child .what button';

const everything =
  (isOld: boolean): Deed =>
  async (hand) => {
    await storyOf(hand, isOld);
    await hand.press('.story button.depth');
    await hand.reach('.story.deep .lines.all .line .what');
    // Something that no moment tells, with what led to it.
    await hand.reach('.story.deep .lines.all .why button.link');
  };

const asks: Deed = async (hand) => {
  await open(hand, 'compare');
  await hand.press('.tray-list.questions button.key');
};

const isAsked = {
  reads: () => window.page.visit.other !== null,
  holds: becomes(true),
  patience: CENTURY,
} as const;

const choosesHour = {
  reads: () => window.page.visit.clock,
  holds: (before: number, now: number) => Math.abs(now - before) > 0.05,
} as const;

/** The hour can stand on either side of where the hand goes. */
const pullsHour =
  (control: string): Deed =>
  async (hand) => {
    await hand.reach(control);
    await hand.slideTo(control, 0.35);
  };
const OLD_HOUR = '.hour input[type=range]';
const HOUR = '.hour .dial-hand';

const comparison: (isOld: boolean) => Deed = (isOld) => async (hand) => {
  await toEnd(hand, isOld);
  await storyOf(hand, isOld);
  await hand.reach('.story .report.open h2');
  await until(
    hand,
    'no other lucks come as dots',
    async () => (await hand.page.locator('.story .report.open .lucks circle').count()) > 0,
    CENTURY,
  );
  await hand.reach('.story .report.open .lucks svg');
};

const pullsBorder: Deed = async (hand) => {
  const from = await hand.reach('.border');
  const { width } = hand.page.viewportSize()!;
  await hand.pull(from, { x: from.x + (width - from.x) * 0.5, y: from.y });
};

const pointsAt =
  (kind: 'walker' | 'structure', isOld: boolean): Deed =>
  async (hand) => {
    await toTown(hand, isOld);
    await hand.pressAt(await findInLand(hand, kind));
    if (isOld) {
      const said = await evaluate(hand, () => window.page.visit.answer?.text ?? '');
      await mustRead(hand, said);
    } else {
      await hand.reach('.about.is-card h2');
      await hand.reach('.about.is-card :is(.said, .near, .deeds) >> nth=0');
    }
  };

const pressesTwice =
  (isOld: boolean): Deed =>
  async (hand) => {
    await toTown(hand, isOld);
    await hand.pressTwice(await findInLand(hand, 'walker'));
  };

const goesAlong = {
  reads: () => window.page.view.camera.at.followed !== null,
  holds: becomes(true),
  patience: FLIGHT,
} as const;

/** The town of a young Mars, with people outside. */
const TOWN_ON_MARS = 'planet=mars&seed=3&settle&still=25';
/** A colony whose end stays on the line of the years after a change. */
const THAT_ENDS = 'planet=venus&seed=4&settle&still=25';

export const SCENES: readonly Scene[] = [
  {
    name: 'before a landing',
    query: 'planet=mars',
    abilities: [
      {
        name: 'read what a world is like',
        old: async (hand) => mustRead(hand, await knownLine(hand)),
        edges: async (hand) => mustRead(hand, await knownLine(hand)),
      },
      {
        name: 'read all facts of Mars',
        old: (hand) => oldFacts(hand, 'mars'),
        edges: (hand) => edgesFacts(hand, 'mars'),
      },
      {
        name: 'find every value of a world',
        old: async (hand) => {
          await oldTab(hand, 'Planet');
          await hand.reach('.page.open .row-head');
          await findsValues(await hand.page.locator('.row-head').allTextContents(), VALUES);
        },
        edges: async (hand) => {
          const labels: string[] = [];
          await open(hand, 'world');
          const tabs = await hand.page.locator('.sheet.world .tab').count();
          for (let i = 1; i <= tabs; i += 1) {
            await hand.press(`.sheet.world .tab:nth-child(${i})`);
            labels.push(...(await hand.page.locator('.sheet.world .dial-name').allTextContents()));
          }
          await findsValues(labels, VALUES);
        },
      },
      {
        name: 'read what a value does, and its source',
        old: async (hand) => {
          await oldRow(hand, 'Planet', 'Planet mass');
          await hand.reach('.row.open .row-detail a[href^="http"]');
        },
        edges: async (hand) => {
          await worldTab(hand, 'Planet');
          await hand.press({ at: '.sheet.world .dial', words: /^Planet mass/ });
          await hand.reach('.sheet.world .words a[href^="http"]');
        },
      },
      {
        name: 'change the mix of the air',
        old: (hand) => oldValue(hand, 'Planet', 'Oxygen', 0.4),
        edges: async (hand) => {
          await worldTab(hand, 'Air');
          if (await hand.isThere({ at: '.sheet.world .absent .key', words: 'Oxygen' }))
            await hand.press({ at: '.sheet.world .absent .key', words: 'Oxygen' });
          await dial(hand, 'Air', 'Oxygen');
        },
        reads: () => window.page.visit.planet.parameters.air.o2,
        holds: isOther,
      },
      {
        name: 'change the crew',
        old: (hand) => oldValue(hand, 'Colony', 'People aboard', 0.9),
        edges: (hand) => dial(hand, 'People', 'People aboard'),
        reads: () => window.page.visit.colony.crew,
        holds: isOther,
      },
      {
        name: 'bring families, or a crew',
        old: async (hand) => {
          await oldTab(hand, 'Colony');
          await hand.press({ at: '.row-choice', words: 'Families come along' });
        },
        edges: async (hand) => {
          await worldTab(hand, 'People');
          await hand.press({ at: '.sheet.world .dial-choice', words: /Families/ });
        },
        reads: () => window.page.visit.colony.party,
        holds: isOther,
      },
      {
        name: 'change the luck',
        old: (hand) => oldValue(hand, 'Colony', 'Luck', 0.8),
        edges: (hand) => dial(hand, 'People', 'Luck'),
        reads: () => window.page.visit.seed,
        holds: isOther,
      },
      {
        name: 'choose the hour before a landing',
        old: pullsHour(OLD_HOUR),
        edges: async (hand) => {
          await open(hand, 'world');
          await pullsHour(HOUR)(hand);
        },
        ...choosesHour,
      },
      {
        name: 'change a value of the world',
        old: (hand) => oldValue(hand, 'Planet', 'Air pressure', 0.995),
        edges: (hand) => dial(hand, 'Air', 'Air pressure'),
        reads: () => window.page.visit.planet.parameters.pressureBar,
        holds: isOther,
      },
      {
        name: 'read a warning',
        goesOn: true,
        old: readsWarning,
        edges: async (hand) => {
          await open(hand, 'world');
          await readsWarning(hand);
        },
      },
      {
        name: 'be told that nobody can settle here',
        goesOn: true,
        old: async (hand) => mustRead(hand, await say(hand)),
        edges: async (hand) => {
          await shut(hand, 'world');
          await mustRead(hand, 'Nobody can settle here');
        },
        reads: () => window.page.visit.isHopeless,
        holds: becomes(true),
      },
      {
        name: 'choose a world',
        old: press({ at: '.switcher button', words: 'Maren' }),
        edges: world('Maren'),
        reads: () => window.page.visit.base.id,
        holds: becomes('maren'),
      },
      {
        name: 'read all facts of Maren',
        goesOn: true,
        old: (hand) => oldFacts(hand, 'maren'),
        edges: (hand) => edgesFacts(hand, 'maren'),
      },
      {
        name: 'imagine a world',
        old: press('.switcher .imagine'),
        edges: world('A world that nobody has seen'),
        reads: () => window.page.visit.base.id.startsWith('random-'),
        holds: becomes(true),
        patience: FLIGHT,
      },
    ],
  },
  {
    name: 'a landing',
    query: 'planet=starless&seed=2',
    abilities: [
      {
        name: 'read all facts of the starless planet',
        old: (hand) => oldFacts(hand, 'starless'),
        edges: (hand) => edgesFacts(hand, 'starless'),
      },
      {
        name: 'settle',
        old: press(oldMain),
        edges: press('.landing button.main'),
        reads: () => window.page.visit.run !== null,
        holds: becomes(true),
        patience: CENTURY,
      },
      {
        name: 'begin the years after the landing',
        goesOn: true,
        old: async (hand) => {
          await until(hand, 'the town does not come', () => isReady(hand), FLIGHT);
          if (await hand.isThere({ at: oldMain, words: /Let the years begin/ }))
            await hand.press(oldMain);
        },
        edges: async (hand) => {
          await until(hand, 'the town does not come', () => isReady(hand), FLIGHT);
          if (!(await evaluate(hand, () => window.page.visit.playing))) await hand.press(play);
        },
        reads: () => window.page.visit.playing,
        holds: becomes(true),
        patience: FLIGHT,
      },
    ],
  },
  {
    name: 'time',
    query: TOWN_ON_MARS,
    abilities: [
      {
        name: 'let the years pass',
        old: press(oldPlay),
        edges: press(play),
        reads: () => [window.page.visit.playing, window.page.visit.day],
        holds: ([, before]: [boolean, number], [isPlaying, now]: [boolean, number]) =>
          isPlaying && now > before,
        patience: 30_000,
      },
      {
        name: 'stop the years',
        goesOn: true,
        old: press(oldPlay),
        edges: press(play),
        reads: () => window.page.visit.playing,
        holds: becomes(false),
      },
      {
        name: 'choose how fast the years pass',
        old: null,
        edges: press('.years button.speed:nth-child(3)'),
        reads: () => window.page.visit.speed,
        holds: becomes(9),
      },
      {
        name: 'the key Space lets the years pass',
        byKeys: true,
        old: null,
        edges: (hand) => hand.page.keyboard.press('Space'),
        reads: () => window.page.visit.playing,
        holds: isOther,
      },
      {
        name: 'go to a year on the line',
        old: (hand) => oldYear(hand, 0.1),
        edges: (hand) => strip(hand, 0.1),
        reads: () => window.page.visit.day,
        holds: isEarlier,
      },
      {
        name: 'go to a year that nobody has seen',
        old: (hand) => oldYear(hand, 0.6),
        edges: (hand) => strip(hand, 0.6),
        reads: () => window.page.visit.day,
        holds: (before: number, now: number) => now > before + 1000,
      },
      {
        name: 'read what a mark on the line stands for',
        old: (hand) => pointsAtMark(hand, '.timeline-picture .turn', '.timeline-people'),
        edges: async (hand) => {
          await unfold(hand);
          await pointsAtMark(hand, '.strip .marks rect', '.years p.told');
        },
      },
      {
        name: 'the arrow keys on the line of years',
        byKeys: true,
        old: async (hand) => {
          await hand.tabTo('input[aria-label="Year"]');
          for (let i = 0; i < 20; i += 1) await hand.page.keyboard.press('ArrowLeft');
        },
        edges: async (hand) => {
          await hand.tabTo('input[aria-label="Year"]');
          for (let i = 0; i < 4; i += 1) await hand.page.keyboard.press('ArrowLeft');
        },
        reads: () => window.page.visit.day,
        holds: isEarlier,
      },
      {
        name: 'give the whole window to the land',
        old: press('#sheet .fold'),
        edges: press('.years button.watch'),
        reads: () => document.querySelector('#sheet.folded, html.filming') !== null,
        holds: becomes(true),
      },
      {
        name: 'come back from there',
        goesOn: true,
        old: press('#sheet .fold'),
        edges: async (hand) => {
          // The way out shows itself when a hand moves.
          await hand.pointAt({ x: 300, y: 300 });
          await hand.press('button.leave-film');
        },
        reads: () => document.querySelector('#sheet.folded, html.filming') !== null,
        holds: becomes(false),
      },
    ],
  },
  {
    name: 'what is told',
    query: TOWN_ON_MARS,
    abilities: [
      {
        name: 'read about the one somebody got to know',
        old: async (hand) => mustRead(hand, await knownLine(hand)),
        edges: async (hand) => {
          await hand.reach('button[data-do="known"]');
          await mustRead(hand, await knownLine(hand));
        },
      },
      {
        name: 'read the numbers of the town',
        old: async (hand) => {
          await oldTab(hand, 'Colony');
          for (const name of TOWN) await mustRead(hand, name);
        },
        edges: readsNumbers,
      },
      {
        name: 'read all facts while people live there',
        old: (hand) => oldFacts(hand, 'mars'),
        edges: (hand) => edgesFacts(hand, 'mars'),
      },
      {
        name: 'hear when the next ship lands',
        old: (hand) => mustRead(hand, 'Ship in '),
        edges: async (hand) => {
          await open(hand, 'readings');
          const tabs = await hand.page.locator('.reading-tabs button').count();
          for (let i = 1; i <= tabs; i += 1) {
            await hand.press(`.reading-tabs button:nth-child(${i})`);
            if (await hand.canRead('Ship lands in')) return;
          }
          hinder('no reading says when a ship lands');
        },
      },
      {
        name: 'read the told moments',
        old: async (hand) => {
          await oldTab(hand, 'Story');
          await hand.reach('.story .beats li:nth-child(2) .what');
        },
        edges: async (hand) => {
          await open(hand, 'story');
          await hand.reach('.story .beats li:nth-child(2) .what');
        },
      },
      {
        name: 'read everything that happened, with its reasons',
        goesOn: true,
        old: everything(true),
        edges: everything(false),
      },
      {
        name: 'go to the reason of something',
        goesOn: true,
        old: press('.story.deep .lines.all .why button.link'),
        edges: press('.story.deep .lines.all .why button.link'),
        reads: () => window.page.visit.day,
        holds: isOther,
      },
      {
        name: 'go to a moment from the story',
        old: toOldest(true),
        edges: toOldest(false),
        reads: () => window.page.visit.day,
        holds: (_: unknown, now: number) => now < 3000,
      },
      {
        name: 'find somebody by letters',
        old: null,
        edges: async (hand) => {
          const name = await evaluate(hand, () => {
            const { run, day } = window.page.visit;
            return run!.state.people.find(({ end }) => !end || end.day > day)!.name;
          });
          await hand.press('button[data-open="find"]');
          await hand.press('.find-page input');
          await hand.page.keyboard.type(name.slice(0, 5));
          await hand.press({ at: '.find-page .key.line', words: name.split(' ')[0]! });
          await hand.reach('.about.is-card h2');
        },
      },
      {
        name: 'the key / opens the search',
        byKeys: true,
        old: null,
        edges: async (hand) => {
          await hand.page.keyboard.press('/');
          await hand.reach('.find-page input');
        },
      },
      {
        name: 'copy a link while the colony lives',
        old: null,
        edges: async (hand) => {
          await open(hand, 'world');
          await hand.press('button[data-do="link"]');
          await isCopied(hand);
        },
      },
      {
        name: 'choose the hour over a town',
        old: pullsHour(OLD_HOUR),
        edges: async (hand) => {
          await open(hand, 'eyes');
          await pullsHour(HOUR)(hand);
        },
        ...choosesHour,
      },
    ],
  },
  {
    name: 'the newest moment',
    query: TOWN_ON_MARS,
    abilities: [
      {
        name: 'ask what if about a told moment',
        old: async (hand) => {
          await oldTab(hand, 'Story');
          await hand.press('.story .beats button.if');
        },
        edges: async (hand) => {
          await open(hand, 'story');
          await hand.press('.story .beats button.if');
        },
        ...isAsked,
      },
    ],
  },
  {
    name: 'the land',
    query: TOWN_ON_MARS,
    abilities: [
      {
        name: 'come closer to the land by hand',
        old: (hand) => comeCloser(hand, true),
        edges: (hand) => comeCloser(hand, false),
        reads: () => window.page.view.position,
        holds: (before: number, now: number) => now > before + 0.05,
      },
      {
        name: 'point at a house and read about it',
        old: pointsAt('structure', true),
        edges: pointsAt('structure', false),
      },
      {
        name: 'the key Escape lets go of it',
        goesOn: true,
        byKeys: true,
        old: null,
        edges: (hand) => hand.page.keyboard.press('Escape'),
        reads: () => document.querySelector('.about.is-card') === null,
        holds: becomes(true),
      },
      {
        name: 'point at a person and read about them',
        old: pointsAt('walker', true),
        edges: pointsAt('walker', false),
      },
      {
        name: 'go along with somebody',
        old: pressesTwice(true),
        // A card has a key for it, and two touches of a slow machine are too far apart for one deed.
        edges: async (hand) => {
          if (hand.kind === 'mouse') return pressesTwice(false)(hand);
          await pointsAt('walker', false)(hand);
          await hand.press({ at: '.about.is-card .deeds .key', words: 'Follow' });
        },
        ...goesAlong,
      },
      {
        name: 'go down to a window',
        old: press({ at: oldMain, words: /window/ }),
        edges: press(scale('window')),
        reads: () => window.page.visit.isDown && window.page.visit.nearness > 0.95,
        holds: becomes(true),
        patience: FLIGHT,
      },
      {
        name: 'read who lives there',
        goesOn: true,
        old: async (hand) =>
          mustRead(
            hand,
            await evaluate(hand, () => {
              const { text } = window.page.visit.resident!;
              return typeof text === 'string' ? text : text[0]!.text;
            }),
          ),
        edges: async (hand) => {
          await mustRead(hand, await evaluate(hand, () => window.page.visit.resident!.name));
          await hand.press('.beside-eye button.who');
          await hand.reach('.about.is-card .state-words');
        },
      },
      {
        name: 'another window',
        goesOn: true,
        old: (hand) => oldOffer(hand, /^Another window$/),
        edges: press('.beside-eye button[aria-label="Another window"]'),
        reads: () => window.page.view.residents[0]?.resident ?? window.page.visit.resident?.name,
        holds: isOther,
        patience: FLIGHT,
      },
      {
        name: 'follow a whole life',
        goesOn: true,
        old: async (hand) => {
          await until(hand, 'the eye does not rest', () => isReady(hand), FLIGHT);
          await oldOffer(hand, /^Follow /, FLIGHT);
        },
        edges: async (hand) => {
          await until(hand, 'the eye does not rest', () => isReady(hand), FLIGHT);
          if (!(await hand.isThere({ at: '.about.is-card .key', words: 'Whole life' })))
            await hand.press('.beside-eye button.who', FLIGHT);
          await hand.press({ at: '.about.is-card .key', words: 'Whole life' });
        },
        reads: () => window.page.visit.followed !== null,
        holds: becomes(true),
        patience: FLIGHT,
      },
      {
        name: 'let go of that life',
        goesOn: true,
        old: (hand) => oldOffer(hand, /^Leave /, FLIGHT),
        edges: press('.beside-eye button[aria-label="Back to the whole town"]'),
        reads: () => window.page.visit.followed !== null,
        holds: becomes(false),
        patience: FLIGHT,
      },
      {
        name: 'back to space',
        old: async (hand) => {
          if (await evaluate(hand, () => window.page.visit.isDown))
            await hand.press({ at: oldMain, words: 'Back to space' }, FLIGHT);
          else {
            await toTown(hand, true);
            await oldOffer(hand, /^(Back to space|Ship)/);
          }
        },
        edges: async (hand) => {
          if (!(await evaluate(hand, () => window.page.visit.isDown))) await toTown(hand, false);
          await hand.press(scale('planet'), FLIGHT);
        },
        reads: () => window.page.visit.isInOrbit || window.page.visit.isOutside,
        holds: becomes(true),
        patience: FLIGHT,
      },
      {
        name: 'out to the system',
        goesOn: true,
        old: async (hand) => {
          if (!(await evaluate(hand, () => window.page.visit.isOutside)))
            await oldOffer(hand, /^(See the system|Ship)/, FLIGHT);
        },
        edges: press(scale('system')),
        reads: () => window.page.view.position < -0.9,
        holds: becomes(true),
        patience: FLIGHT,
      },
      {
        name: 'read names and sentences out there',
        goesOn: true,
        old: readsSystem,
        edges: readsSystem,
      },
      {
        name: 'home again',
        goesOn: true,
        old: (hand) => oldOffer(hand, /^Back to the planet/),
        edges: press(scale('town')),
        reads: () => window.page.visit.isOutside,
        holds: becomes(false),
        patience: FLIGHT,
      },
    ],
  },
  {
    name: 'what if',
    query: TOWN_ON_MARS,
    abilities: [
      {
        name: 'ask what if about a day',
        old: async (hand) => {
          await oldOffer(hand, /^What if/);
          await hand.press('.questions .row-head');
        },
        edges: asks,
        ...isAsked,
      },
      {
        name: 'read the names of both futures',
        goesOn: true,
        old: readsFutures,
        edges: readsFutures,
      },
      {
        name: 'move the border between both',
        goesOn: true,
        old: pullsBorder,
        edges: pullsBorder,
        reads: () => window.page.visit.border,
        holds: (before: number, now: number) => Math.abs(now - before) > 0.1,
      },
      {
        name: 'the arrow keys on the border',
        goesOn: true,
        byKeys: true,
        old: arrowsOnBorder,
        edges: arrowsOnBorder,
        reads: () => window.page.visit.border,
        holds: isOther,
      },
      {
        name: 'read the comparison and twenty other lucks',
        goesOn: true,
        old: comparison(true),
        edges: comparison(false),
      },
      {
        name: 'leave it as it was',
        goesOn: true,
        old: press({ at: '.report.open button.link', words: 'Leave it as it was' }),
        edges: press({ at: '.futures .key', words: 'Leave it as it was' }),
        reads: () => window.page.visit.other !== null,
        holds: becomes(false),
      },
      {
        name: 'live on with the other future',
        old: null,
        edges: async (hand) => {
          await asks(hand);
          await until(
            hand,
            'no other future comes',
            () => evaluate(hand, () => window.page.visit.other !== null),
            CENTURY,
          );
          await hand.press({ at: '.futures .key', words: 'Live on with this' }, 15_000);
        },
        reads: () => window.page.visit.run!.deeds.length,
        holds: (before: number, now: number) => now > before,
      },
      {
        name: 'try other luck',
        old: (hand) => oldOffer(hand, /^Try other luck/),
        edges: async (hand) => {
          await open(hand, 'world');
          await hand.press({ at: '.sheet.world .deeds .key', words: 'Other luck' });
        },
        reads: () => (window.page.visit.run ? window.page.visit.seed : 3),
        holds: isOther,
        patience: CENTURY,
      },
    ],
  },
  {
    name: 'a change',
    query: THAT_ENDS,
    abilities: [
      {
        name: 'change a value under a town',
        old: (hand) => oldValue(hand, 'Planet', 'Dust and haze', 0.6),
        edges: (hand) => dial(hand, 'Air', 'Dust and haze'),
        reads: () => window.page.visit.run === null && window.page.visit.earlier !== null,
        holds: becomes(true),
      },
      {
        name: 'see the old years right after a change',
        goesOn: true,
        old: seesEarlier('.timeline .earlier-line'),
        edges: async (hand) => {
          await shut(hand, 'world');
          await seesEarlier('.strip .earlier')(hand);
        },
      },
      {
        name: 'undo a change',
        old: async (hand) => {
          await oldValue(hand, 'Planet', 'Dust and haze', 0.6);
          await oldOffer(hand, /^Undo the change/);
        },
        edges: async (hand) => {
          await dial(hand, 'Air', 'Dust and haze');
          await shut(hand, 'world');
          await hand.press('.landing button[aria-label="Undo the change"]');
        },
        reads: () => window.page.visit.run !== null,
        holds: becomes(true),
        patience: CENTURY,
      },
      {
        name: 'settle again after a change',
        old: async (hand) => {
          await oldValue(hand, 'Planet', 'Dust and haze', 0.6);
          await hand.press(oldMain, FLIGHT);
        },
        edges: async (hand) => {
          await dial(hand, 'Air', 'Dust and haze');
          await shut(hand, 'world');
          await hand.press('.landing button.main', FLIGHT);
        },
        reads: () => window.page.visit.run !== null && !window.page.visit.running,
        holds: becomes(true),
        patience: CENTURY,
      },
      {
        name: 'see where the colony before a change ended',
        goesOn: true,
        old: seesEarlier('.timeline .earlier-line'),
        edges: async (hand) => {
          await until(hand, 'the town does not come', () => isReady(hand), FLIGHT);
          await unfold(hand);
          await seesEarlier('.strip .earlier')(hand);
        },
      },
      {
        name: 'read how the colony before a change ended',
        goesOn: true,
        old: readsBefore(true),
        edges: readsBefore(false),
      },
    ],
  },
  {
    name: 'an end',
    query: 'planet=venus&seed=4&settle&still=99',
    abilities: [
      {
        name: 'read that it ended',
        old: async (hand) => {
          await toEnd(hand, true);
          await oldTab(hand, 'Story');
          await hand.reach('.story .report.open h2');
        },
        edges: async (hand) => {
          await toEnd(hand, false);
          await hand.reach('.news .ended :is(.last-lamp .headline, .moment)');
        },
      },
      {
        name: 'read why it ended, step by step',
        goesOn: true,
        old: async (hand) => {
          await oldTab(hand, 'Story');
          await hand.reach('.story .report.open .chain button.link');
        },
        edges: async (hand) => {
          await hand.press({ at: '.news .ended .deeds .key', words: /Why|Find out|The story/ });
          await hand.reach('.story .report.open .chain button.link');
        },
      },
      {
        name: 'find out what decided it',
        goesOn: true,
        old: findsOut,
        edges: findsOut,
      },
      {
        name: 'read how many came, were born, and died',
        old: async (hand) => {
          await toEnd(hand, true);
          await oldTab(hand, 'Colony');
          for (const name of FATES) await mustRead(hand, name);
        },
        edges: async (hand) => {
          await toEnd(hand, false);
          await open(hand, 'story');
          await hand.reach('.story .report.open h2');
          const said = await hand.page.locator('.story .report.open').innerText();
          await shut(hand, 'story');
          await open(hand, 'readings');
          const tabs = hand.page.locator('.reading-tabs button');
          let all = said;
          for (let i = 1; i <= (await tabs.count()); i += 1) {
            // Where nobody lives any more, some questions have no answer.
            if (await tabs.nth(i - 1).isDisabled()) continue;
            await hand.press(`.reading-tabs button:nth-child(${i})`);
            all += await hand.page.locator('.readings').innerText();
          }
          const report = await evaluate(hand, () => {
            const { arrived, bornHere, deaths } = window.page.visit.run!.report;
            const died = Object.values(deaths).reduce((sum, count) => sum + count, 0);
            return { 'came by ship': arrived, 'were born': bornHere, died };
          });
          const missing = Object.entries(report)
            .filter(([, count]) => !new RegExp(`\\b${count}\\b`).test(all))
            .map(([name]) => name);
          if (missing.length > 0) hinder(`nothing says how many ${missing.join(', ')}`);
        },
      },
      {
        name: 'copy a link at the end',
        old: copiesAtEnd(true, { at: '.report.open button.link', words: 'Copy a link' }),
        edges: copiesAtEnd(false, {
          at: '.report.open button',
          words: 'Copy a link',
        }),
      },
      {
        name: 'go to a step of the way to the end',
        old: async (hand) => {
          await toEnd(hand, true);
          await oldTab(hand, 'Story');
          await hand.press('.report.open .chain button.link >> nth=-1');
        },
        edges: async (hand) => {
          await toEnd(hand, false);
          await open(hand, 'story');
          await hand.press('.report.open .chain button.link >> nth=-1');
        },
        reads: () => [window.page.visit.day, window.page.visit.lastDay],
        holds: (_: unknown, [day, last]: [number, number]) => day < last - 30,
      },
      {
        name: 'begin again',
        old: async (hand) => {
          await toEnd(hand, true);
          await hand.press(oldPlay);
        },
        edges: async (hand) => {
          await toEnd(hand, false);
          await hand.press(play);
        },
        reads: () => [window.page.visit.day, window.page.visit.playing],
        holds: (_: unknown, [day, isPlaying]: [number, boolean]) => day < 3000 && isPlaying,
        patience: FLIGHT,
      },
      {
        name: 'other luck at the end',
        old: async (hand) => {
          await toEnd(hand, true);
          await oldOffer(hand, /^Try other luck/);
        },
        edges: async (hand) => {
          await toEnd(hand, false);
          await hand.press({ at: '.news .ended .key', words: 'Other luck' });
        },
        reads: () => window.page.visit.seed,
        holds: isOther,
      },
    ],
  },
  {
    name: 'after an end',
    query: 'planet=venus&seed=4&settle&still=99',
    abilities: [
      {
        name: 'a new planet at the end',
        old: async (hand) => {
          await toEnd(hand, true);
          await oldOffer(hand, /^New planet/);
        },
        edges: async (hand) => {
          await toEnd(hand, false);
          await hand.press({ at: '.news .ended .key', words: 'New planet' });
        },
        reads: () => window.page.visit.base.id.startsWith('random-'),
        holds: becomes(true),
        patience: FLIGHT,
      },
    ],
  },
  {
    name: 'a life after an end',
    query: 'planet=venus&seed=4&settle&still=99',
    abilities: [
      {
        name: 'follow a life that is offered at the end',
        old: followsOffered(true),
        edges: followsOffered(false),
        reads: () => window.page.visit.followed !== null,
        holds: becomes(true),
        patience: FLIGHT,
      },
    ],
  },
  {
    name: 'the sky of Maren',
    query: 'planet=maren&seed=3&settle&still=10',
    abilities: [
      {
        name: 'go to the eclipse',
        old: press('footer .eclipse.open'),
        edges: async (hand) => {
          await open(hand, 'eyes');
          await hand.press('button[data-do="eclipse"]');
        },
        reads: () => {
          const { clock, eclipseHour } = window.page.visit;
          return eclipseHour !== null && Math.abs(clock - eclipseHour) < 0.005;
        },
        holds: becomes(true),
        patience: FLIGHT,
      },
    ],
  },
  {
    name: 'a star that never moves',
    query: 'planet=trappist-1e&seed=3&settle&still=10',
    abilities: [
      {
        name: 'choose a day in the sky',
        old: pullsHour(OLD_HOUR),
        edges: async (hand) => {
          await open(hand, 'eyes');
          await pullsHour(HOUR)(hand);
        },
        reads: () => window.page.view.skyDays,
        holds: (before: number, now: number) => Math.abs(now - before) > 0.1,
      },
    ],
  },
  {
    name: 'an old link',
    query: 'planet=mars&seed=3&rules=1&settle',
    abilities: [
      {
        name: 'be told that a link has older rules',
        old: (hand) => mustRead(hand, 'This link was made with older rules', CENTURY),
        edges: (hand) => mustRead(hand, 'This link was made with older rules', CENTURY),
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Deeds that are the same on both pages

async function readsSystem(hand: Hand): Promise<void> {
  await until(hand, 'no name stands beside a planet', () => hand.isThere('.far-name.open'), FLIGHT);
  const lines = await hand.page
    .locator(':is(.far-words p, .outside .why):visible')
    .allTextContents();
  for (const line of lines) if (await hand.canRead(line)) return;
  hinder('no sentence stands over the system');
}

async function readsFutures(hand: Hand): Promise<void> {
  const names = await evaluate(hand, () => window.page.visit.futures);
  for (const name of names) await mustRead(hand, name);
}

async function arrowsOnBorder(hand: Hand): Promise<void> {
  await hand.tabTo('.border');
  for (let i = 0; i < 3; i += 1) await hand.page.keyboard.press('ArrowLeft');
}

function seesEarlier(selector: string): Deed {
  return async (hand) => {
    const isSeen = (): Promise<boolean> =>
      hand.page.evaluate((line) => {
        return [...document.querySelectorAll(line)].some((node) => {
          const { left, width, height, top } = node.getBoundingClientRect();
          const isHidden = getComputedStyle(node).visibility === 'hidden';
          return !isHidden && width + height > 0 && left < innerWidth && top < innerHeight;
        });
      }, selector);
    await until(hand, `there is no ${selector}`, isSeen);
  };
}

function readsBefore(isOld: boolean): Deed {
  return async (hand) => {
    await until(hand, 'the town does not come', () => isReady(hand), FLIGHT);
    await toEnd(hand, isOld);
    await storyOf(hand, isOld);
    await hand.reach('.story .report.open h2');
    await mustRead(hand, 'Before the change:');
  };
}

async function findsOut(hand: Hand): Promise<void> {
  await hand.press('.story .report.open button.ask-whole');
  await until(
    hand,
    'no town lives its past again',
    async () => (await hand.page.locator('.story .report.open .question circle').count()) > 0,
    CENTURY,
  );
}

async function isCopied(hand: Hand): Promise<void> {
  const isSame = (): Promise<boolean> =>
    hand.page.evaluate(async () => (await navigator.clipboard.readText()) === location.href);
  await until(hand, 'the link is not in the clipboard', isSame);
}

function copiesAtEnd(isOld: boolean, control: Parameters<Hand['press']>[0]): Deed {
  return async (hand) => {
    await toEnd(hand, isOld);
    await storyOf(hand, isOld);
    await hand.press(control);
    await isCopied(hand);
  };
}

function followsOffered(isOld: boolean): Deed {
  return async (hand) => {
    await toEnd(hand, isOld);
    await storyOf(hand, isOld);
    await hand.press('.report.open .lives button');
  };
}
