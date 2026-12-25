/** The moments at which the interface is looked at: very different colonies, on every size. */

export const SIZES = {
  desktop: { width: 1280, height: 800, touch: false },
  phone: { width: 390, height: 844, touch: true },
  low: { width: 844, height: 390, touch: true },
} as const;

/** What a visitor does, one after another. Waits are in milliseconds of the page. */
export type Step =
  | { wait: number }
  | { click: string }
  | { press: string }
  | { hover: [x: number, y: number] }
  | { point: [x: number, y: number] }
  /** Puts the eye on a place of the way: 0 in orbit, 'rest' on the hill, 1 at the window. */
  | { stand: number | 'rest' }
  | { year: number };

export interface Scene {
  readonly name: string;
  readonly size: keyof typeof SIZES;
  /** What the address asks for, beside the interface itself. */
  readonly query: string;
  readonly steps: readonly Step[];
  /** The scene whose photograph lies behind this one, where it is not its own. */
  readonly backdrop?: string;
  readonly film?: { readonly frames: number; readonly every: number };
}

const EVENING = { wait: 5000 };
const town = (planet: string, seed: number, year: number): string =>
  `planet=${planet}&seed=${seed}&settle&still=${year}`;

/** Each place once, before it is multiplied by the sizes. */
const PLACES: readonly Omit<Scene, 'size'>[] = [
  { name: 'mars-new', query: 'planet=mars&seed=3', steps: [{ wait: 1000 }] },
  { name: 'titan-new', query: 'planet=titan&seed=3', steps: [{ wait: 1000 }] },
  {
    name: 'mars-young',
    query: town('mars', 3, 25.95),
    steps: [{ stand: 'rest' }, EVENING],
  },
  {
    name: 'mars-large',
    query: town('mars', 3, 88),
    steps: [{ stand: 'rest' }, EVENING],
  },
  {
    name: 'venus-over',
    query: town('venus', 4, 16),
    steps: [{ stand: 'rest' }, EVENING],
  },
  {
    name: 'undine-middle',
    query: town('undine', 4, 60),
    steps: [{ stand: 'rest' }, EVENING],
  },
  {
    name: 'starless-dying',
    query: town('starless', 1, 54.7),
    steps: [{ stand: 'rest' }, EVENING],
  },
  {
    name: 'trappist-day',
    query: town('trappist-1e', 2, 40),
    steps: [{ stand: 'rest' }, EVENING],
  },
  {
    name: 'titan-window',
    query: town('titan', 4, 45),
    steps: [{ stand: 1 }, EVENING],
  },
  { name: 'mars-outside', query: town('mars', 3, 40), steps: [{ stand: -0.92 }, EVENING] },
];

/** What is opened over one of the places. */
const OPENED: readonly Omit<Scene, 'size'>[] = [
  {
    name: 'world-page',
    query: 'planet=titan&seed=3',
    backdrop: 'titan-new',
    steps: [{ wait: 1000 }, { click: '.words .word:nth-child(1)' }, { wait: 1000 }],
  },
  {
    name: 'colony-page',
    query: town('mars', 3, 25.95),
    backdrop: 'mars-young',
    steps: [{ stand: 'rest' }, EVENING, { click: '.words .word:nth-child(2)' }, { wait: 1000 }],
  },
  {
    name: 'story-page',
    query: town('starless', 1, 54.7),
    backdrop: 'starless-dying',
    steps: [{ stand: 'rest' }, EVENING, { click: '.words .word:nth-child(3)' }, { wait: 1000 }],
  },
  {
    name: 'story-end',
    query: town('venus', 4, 16),
    backdrop: 'venus-over',
    steps: [{ stand: 'rest' }, EVENING, { click: '.moment .word' }, { wait: 1000 }],
  },
  {
    name: 'questions',
    query: town('mars', 3, 25.95),
    backdrop: 'mars-young',
    steps: [{ stand: 'rest' }, EVENING, { click: '[data-name="what if"]' }, { wait: 1000 }],
  },
  {
    name: 'two-futures',
    query: `${town('starless', 1, 50)}&if=10950_luck_7`,
    backdrop: 'starless-dying',
    steps: [{ stand: 'rest' }, EVENING],
  },
  {
    name: 'only-lights',
    query: town('mars', 3, 88),
    backdrop: 'mars-large',
    steps: [{ stand: 'rest' }, EVENING, { click: '.alone' }, { wait: 1000 }],
  },
];

const withSize =
  (size: keyof typeof SIZES) =>
  (scene: Omit<Scene, 'size'>): Scene => ({
    ...scene,
    size,
    name: `${size}-${scene.name}`,
    // A low window is no place of its own. The photograph for the desk is cut to it.
    ...(size === 'low'
      ? { backdrop: `desktop-${scene.backdrop ?? scene.name}` }
      : scene.backdrop
        ? { backdrop: `${size}-${scene.backdrop}` }
        : {}),
  });

export const SCENES: readonly Scene[] = [
  ...[...PLACES, ...OPENED].map(withSize('desktop')),
  ...[...PLACES, ...OPENED].map(withSize('phone')),
  ...[...PLACES, ...OPENED]
    .filter(({ name }) => ['mars-new', 'mars-young', 'story-page', 'world-page'].includes(name))
    .map(withSize('low')),
];
