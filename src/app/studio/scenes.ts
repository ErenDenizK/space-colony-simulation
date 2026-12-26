/**
 * The moments at which a face is looked at: very different colonies, on every size. They name no
 * element of a face, except by `data-open`, `data-tool`, `data-near`, and `data-command`, which
 * every playable face sets.
 */

export const SIZES = {
  desktop: { width: 1280, height: 800, touch: false },
  phone: { width: 390, height: 844, touch: true },
  low: { width: 844, height: 390, touch: true },
} as const;

/** What a visitor does, one after another. Waits are in milliseconds of the page. */
export type Step =
  | { wait: number }
  /** Clicks on an element of the page. */
  | { click: string }
  | { press: string }
  | { hover: [x: number, y: number] }
  /** Rests on an element of the page, at a share of its width. */
  | { over: string; at: number }
  /** Clicks on a place of the picture, as shares of its width and height. */
  | { point: [x: number, y: number] }
  /** Clicks on the bare land between the houses. */
  | { land: true }
  /** Clicks on the largest thing of a kind that is in the picture, wherever that is. */
  | { pick: 'house' | 'machine' | 'person' | 'stone' | 'sky' }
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
  /** The way of seeing that its photograph needs. */
  readonly sight?: 'heat';
  /** Frames that are taken after the steps, and what is done while they are, each at its frame. */
  readonly film?: {
    readonly acts: readonly { readonly at: number; readonly step: Step }[];
    readonly frames: number;
    /** Milliseconds between two frames. */
    readonly every: number;
  };
}

type Place = Omit<Scene, 'size'>;

const EVENING = { wait: 5000 };
const town = (planet: string, seed: number, year: number): string =>
  `planet=${planet}&seed=${seed}&settle&still=${year}`;
const YOUNG = town('mars', 3, 25.95);
const ON_THE_HILL = [{ stand: 'rest' }, EVENING] as const;

/** With a hand on the years, so that the lights stand over them. */
const UNFOLDED = [
  ...ON_THE_HILL,
  { over: '[aria-label="Year"]', at: 0.5 },
  { wait: 1000 },
] as const;

/** Each place has a photograph of its own. */
const PLACES: readonly Place[] = [
  { name: 'mars-new', query: 'planet=mars&seed=3', steps: [{ wait: 1000 }] },
  { name: 'titan-new', query: 'planet=titan&seed=3', steps: [{ wait: 1000 }] },
  { name: 'mars-young', query: YOUNG, steps: ON_THE_HILL },
  { name: 'mars-large', query: town('mars', 3, 88), steps: ON_THE_HILL },
  { name: 'venus-over', query: town('venus', 4, 16), steps: ON_THE_HILL },
  { name: 'starless-dying', query: town('starless', 1, 54.7), steps: ON_THE_HILL },
  { name: 'trappist-day', query: town('trappist-1e', 2, 40), steps: ON_THE_HILL },
  { name: 'titan-window', query: town('titan', 4, 45), steps: [{ stand: 1 }, EVENING] },
  { name: 'mars-outside', query: town('mars', 3, 40), steps: [{ stand: -0.92 }, EVENING] },
  { name: 'mars-heat', query: YOUNG, steps: ON_THE_HILL, sight: 'heat' },
];

/** What somebody does at one of the places. */
const DOINGS: readonly Place[] = [
  ...(['house', 'machine', 'person', 'sky'] as const).map((kind) => ({
    name: `pick-${kind}`,
    query: YOUNG,
    backdrop: 'mars-young',
    steps: [...ON_THE_HILL, { pick: kind }, { wait: 1000 }],
  })),
  {
    name: 'pick-large',
    query: town('mars', 3, 88),
    backdrop: 'mars-large',
    steps: [...ON_THE_HILL, { pick: 'house' }, { wait: 1000 }],
  },
  {
    name: 'land',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: [...ON_THE_HILL, { land: true }, { wait: 1000 }],
  },
  {
    name: 'done-renew',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: [
      ...ON_THE_HILL,
      { pick: 'machine' },
      { wait: 1000 },
      { click: '[data-command="Renew"]' },
      { wait: 1000 },
    ],
  },
  {
    name: 'open-hands',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: [...ON_THE_HILL, { click: '[data-open="hands"]' }, { wait: 1000 }],
  },
  {
    name: 'hold-renew',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: [
      ...ON_THE_HILL,
      { click: '[data-open="hands"]' },
      { wait: 500 },
      { click: '[data-tool="renew"]' },
      { wait: 1000 },
    ],
  },
  {
    name: 'open-eyes',
    query: YOUNG,
    backdrop: 'mars-heat',
    steps: [
      ...ON_THE_HILL,
      { click: '[data-open="eyes"]' },
      { wait: 500 },
      { click: '[data-tool="heat"]' },
      { wait: 2000 },
    ],
  },
  {
    name: 'open-compare',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: [...ON_THE_HILL, { click: '[data-open="compare"]' }, { wait: 1000 }],
  },
  {
    name: 'open-story',
    query: town('starless', 1, 54.7),
    backdrop: 'starless-dying',
    steps: [...ON_THE_HILL, { click: '[data-open="story"]' }, { wait: 1000 }],
  },
  {
    name: 'open-world',
    query: 'planet=titan&seed=3',
    backdrop: 'titan-new',
    steps: [{ wait: 1000 }, { click: '[data-open="world"]' }, { wait: 1000 }],
  },
  {
    name: 'point-at-world',
    query: 'planet=mars&seed=3',
    backdrop: 'mars-new',
    steps: [{ wait: 1000 }, { over: '.landing .globe-key:nth-child(4)', at: 0.5 }, { wait: 1000 }],
  },
  {
    name: 'end-story',
    query: town('starless', 1, 56),
    backdrop: 'starless-dying',
    steps: [...ON_THE_HILL, { click: '[data-open="story"]' }, { wait: 1000 }],
  },
  {
    name: 'one-reading',
    query: town('starless', 1, 54.7),
    backdrop: 'starless-dying',
    steps: [...ON_THE_HILL, { click: '[data-reading="food"]' }, { wait: 1000 }],
  },
  {
    name: 'all-readings',
    query: town('starless', 1, 54.7),
    backdrop: 'starless-dying',
    steps: [...ON_THE_HILL, { click: '[data-open="readings"]' }, { wait: 1000 }],
  },
  {
    name: 'bright-readings',
    query: town('trappist-1e', 2, 40),
    backdrop: 'trappist-day',
    steps: [...ON_THE_HILL, { click: '[data-open="readings"]' }, { wait: 1000 }],
  },
  ...(['people', 'needs', 'machines', 'outside'] as const).map((field) => ({
    name: `readings-${field}`,
    query: town('mars', 3, 88),
    backdrop: 'mars-large',
    steps: [
      ...ON_THE_HILL,
      { click: '[data-open="readings"]' },
      { wait: 800 },
      { click: `[data-field="${field}"]` },
      { wait: 1000 },
    ],
  })),
  {
    name: 'point-at-year',
    query: YOUNG,
    backdrop: 'mars-young',
    // Coming to the years unfolds them, and the second look means a day on the longer line.
    steps: [...UNFOLDED, { over: '.years rect.lived', at: 0.75 }, { wait: 500 }],
  },
  {
    name: 'point-at-light',
    query: town('mars', 3, 88),
    backdrop: 'mars-large',
    steps: [...UNFOLDED, { over: '.years canvas', at: 0.62 }, { wait: 500 }],
  },
  {
    name: 'lights-of-two',
    query: `${town('starless', 1, 54.7)}&if=10950_luck_7`,
    backdrop: 'starless-dying',
    steps: UNFOLDED,
  },
  ...(['mars-large', 'venus-over', 'starless-dying', 'trappist-day'] as const).map((place) => ({
    name: `watch-${place}`,
    query: PLACES.find(({ name }) => name === place)!.query,
    backdrop: place,
    steps: [...ON_THE_HILL, { press: 'c' }, { wait: 2500 }],
  })),
  {
    name: 'two-futures',
    query: `${town('starless', 1, 54.7)}&if=10950_luck_7`,
    backdrop: 'starless-dying',
    steps: ON_THE_HILL,
  },
];

/** The transitions, frame by frame. */
const FILMS: readonly Place[] = [
  {
    name: 'film-pick',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: ON_THE_HILL,
    film: {
      // Chooses a house, chooses a machine before the first pane has settled, and lets go.
      acts: [
        { at: 1, step: { pick: 'house' } },
        { at: 14, step: { pick: 'machine' } },
        { at: 28, step: { press: 'Escape' } },
      ],
      frames: 38,
      every: 34,
    },
  },
  {
    name: 'film-worlds',
    query: 'planet=mars&seed=3',
    backdrop: 'mars-new',
    steps: [{ wait: 1000 }],
    film: {
      // Rests on a world, chooses another one, and imagines a third before that one has come.
      acts: [
        { at: 1, step: { over: '.landing .globe-key:nth-child(2)', at: 0.5 } },
        { at: 10, step: { click: '.landing .globe-key:nth-child(4)' } },
        { at: 34, step: { click: '.landing .globe-key:last-child' } },
      ],
      frames: 60,
      every: 34,
    },
  },
  {
    name: 'film-chain',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: ON_THE_HILL,
    film: {
      // From somebody to their home, from there to somebody else, back, and out.
      acts: [
        { at: 1, step: { pick: 'person' } },
        { at: 16, step: { click: '.open [data-near]' } },
        { at: 30, step: { click: '.open .pane-content:not([inert]) [data-near] >> nth=1' } },
        { at: 44, step: { click: '.open .pane-content:not([inert]) [data-open="before"]' } },
        { at: 56, step: { press: 'Escape' } },
      ],
      frames: 66,
      every: 34,
    },
  },
  {
    name: 'film-landing',
    query: 'planet=mars&seed=3',
    backdrop: 'mars-new',
    steps: [{ wait: 1000 }],
    film: { acts: [{ at: 1, step: { click: '.key.main' } }], frames: 60, every: 34 },
  },
  {
    name: 'film-tools',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: ON_THE_HILL,
    film: {
      acts: [
        { at: 1, step: { click: '[data-open="hands"]' } },
        { at: 14, step: { click: '[data-open="eyes"]' } },
        { at: 26, step: { press: 'Escape' } },
      ],
      frames: 36,
      every: 34,
    },
  },
  {
    name: 'film-reading',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: ON_THE_HILL,
    film: {
      // Opens the past of one reading, goes on to the next, points at a year, and closes it.
      acts: [
        { at: 1, step: { click: '[data-reading="food"]' } },
        { at: 13, step: { click: '[data-reading="power"]' } },
        { at: 25, step: { over: '.flyout .past-plot', at: 0.3 } },
        { at: 36, step: { press: 'Escape' } },
      ],
      frames: 46,
      every: 34,
    },
  },
  {
    name: 'film-readings',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: ON_THE_HILL,
    film: {
      // Opens all readings, goes to another question, chooses a reading there, and closes them.
      acts: [
        { at: 1, step: { click: '[data-open="readings"]' } },
        { at: 14, step: { click: '[data-field="machines"]' } },
        { at: 27, step: { click: '[data-cell="parts"]' } },
        { at: 39, step: { press: 'Escape' } },
      ],
      frames: 49,
      every: 34,
    },
  },
  {
    name: 'film-years',
    query: YOUNG,
    backdrop: 'mars-young',
    steps: ON_THE_HILL,
    film: {
      // Comes to the years, points at a told moment, and leaves.
      acts: [
        { at: 1, step: { over: '[aria-label="Year"]', at: 0.174 } },
        { at: 19, step: { over: '.years .marks rect:nth-child(3)', at: 0.5 } },
        { at: 25, step: { hover: [600, 300] } },
      ],
      frames: 46,
      every: 34,
    },
  },
  {
    name: 'film-watching',
    query: town('mars', 3, 88),
    backdrop: 'mars-large',
    steps: ON_THE_HILL,
    film: {
      // Becomes a film, and comes back out of it.
      acts: [
        { at: 1, step: { press: 'c' } },
        { at: 40, step: { press: 'Escape' } },
      ],
      frames: 72,
      every: 34,
    },
  },
];

const withSize =
  (size: keyof typeof SIZES) =>
  (scene: Place): Scene => ({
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
  ...[...PLACES, ...DOINGS, ...FILMS].map(withSize('desktop')),
  ...[...PLACES, ...DOINGS, ...FILMS].map(withSize('phone')),
  ...[...PLACES, ...DOINGS]
    .filter(({ name }) => ['mars-new', 'mars-young', 'pick-house', 'open-world'].includes(name))
    .map(withSize('low')),
];
