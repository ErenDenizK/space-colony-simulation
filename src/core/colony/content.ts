/**
 * What a colony can build, as data. Every kind has one entry, and the systems, the page, and the
 * picture read it. The compiler asks for each field; `test/core/structures.test.ts` finds an entry
 * that nothing uses.
 *
 * Masses and rates are engineering estimates unless a source is named. They
 * are sized so that a hundred people need about sixty structures.
 * `docs/model.md` lists the sources and the assumptions.
 */

import type { Occupation, PowerGroup, StructureKind } from './types.ts';

/** How many of a kind the council wants, where the number of people says it all. */
export interface Share {
  /** People from whom on the colony builds the first one. */
  from: number;
  /** One more for every so many people. */
  each: number;
  /** Only while children live here. */
  forChildren: boolean;
  /** How much it matters. A colony without air gives 6, without a home 2.4, without a school 1.1. */
  weight: number;
  /** The reason that the log gives, as a sentence. */
  reason: string;
}

export interface StructureType {
  kind: StructureKind;
  /** What the log, the report, and the page call it. */
  label: string;
  /** Why the colony builds it, for the log. */
  use: string;

  /** Local material, in kilograms. */
  material: number;
  /** Machined parts, in kilograms. */
  parts: number;
  /** Sensors, motors' control, lamps, and other things that need a chip works. */
  electronics: number;
  /** Person-days to build it. */
  labor: number;

  /** How many the council wants, or the file with a rule of its own for that. */
  wanted: Share | 'planner.ts';
  /** Order of repair. Lower goes first. */
  priority: number;
  /**
   * When a floating colony that sinks cuts it loose: 1 goes first. Null for what keeps everyone
   * alive from day to day, and is never cut loose.
   */
  overboard: number | null;

  /** Power it draws while it runs, in kilowatts. */
  power: number;
  /**
   * `steady` draws `power` all the time. `by load` depends on how hard it works, which `power.ts`
   * reckons for this kind by itself.
   */
  draws: 'steady' | 'by load';
  /** With whom it goes dark when power is short. The last group goes first. */
  powerGroup: PowerGroup;
  /** What the report says of a colony that had no other source of power. Null for all but sources. */
  aloneAsSource: string | null;
  /** Person-days of work per step to run it. */
  crew: Partial<Record<Occupation, number>>;

  /**
   * Air behind its walls, in cubic meters (invented). It takes nitrogen to fill them, they leak,
   * and they can burn. 0 for what stands outside.
   */
  roomCubicMeters: number;
  /** People inside at an ordinary hour, besides those who live there (invented). */
  peopleInside: number;

  /** Years until it is worn out with normal care on a mild world. */
  lifetimeYears: number;
  /** Breakdowns per year when it is new. */
  failuresPerYear: number;
  /** Long cables, in which a flare that shakes the magnetic field drives currents. */
  longCables: boolean;
  /** How easily a quake cracks it. An ordinary building has 1. */
  quakeWeakness: number;

  /** The part of the town in which it stands. */
  district: District;
  /** What holds it up. People dig only for what stands in the ground. */
  footing: 'ground' | 'feet' | 'air';
  /**
   * What it is, for its lamps and its heat: people live in a home, plants grow in beds, people
   * work in a hall, and nobody is in a machine or a balloon.
   */
  form: 'home' | 'beds' | 'hall' | 'machine' | 'balloon';
  /** Somebody is always there, so its lamps burn all night. */
  openAtNight: boolean;
}

export type District = 'homes' | 'works' | 'gardens' | 'panels' | 'reactors' | 'wells' | 'wind';

export const STRUCTURE_TYPES: Record<StructureKind, StructureType> = {
  house: {
    kind: 'house',
    label: 'House',
    use: 'homes',
    material: 30_000,
    parts: 2_500,
    electronics: 90,
    labor: 420,
    wanted: 'planner.ts',
    priority: 4,
    overboard: 7,
    power: 0,
    draws: 'steady',
    powerGroup: 'lifeSupport',
    aloneAsSource: null,
    crew: {},
    roomCubicMeters: 400,
    peopleInside: 0,
    lifetimeYears: 55,
    failuresPerYear: 0.04,
    longCables: false,
    quakeWeakness: 1,
    district: 'homes',
    footing: 'ground',
    form: 'home',
    openAtNight: false,
  },
  greenhouse: {
    kind: 'greenhouse',
    label: 'Greenhouse',
    use: 'food',
    material: 24_000,
    parts: 4_000,
    electronics: 180,
    labor: 520,
    wanted: 'planner.ts',
    priority: 3,
    overboard: 8,
    power: 80,
    draws: 'by load',
    powerGroup: 'farming',
    aloneAsSource: null,
    crew: { grower: 8 },
    roomCubicMeters: 1_800,
    peopleInside: 5,
    lifetimeYears: 28,
    failuresPerYear: 0.1,
    longCables: false,
    quakeWeakness: 1,
    district: 'gardens',
    footing: 'ground',
    form: 'beds',
    openAtNight: false,
  },
  'solar-field': {
    kind: 'solar-field',
    label: 'Solar field',
    use: 'power',
    material: 6_000,
    parts: 4_500,
    electronics: 160,
    labor: 260,
    wanted: 'planner.ts',
    priority: 1,
    overboard: null,
    power: 0,
    draws: 'steady',
    powerGroup: 'lifeSupport',
    aloneAsSource: 'All its power came from the sun, and nothing could take over.',
    crew: { engineer: 1.2 },
    roomCubicMeters: 0,
    peopleInside: 0,
    lifetimeYears: 24,
    failuresPerYear: 0.06,
    longCables: true,
    quakeWeakness: 1,
    district: 'panels',
    footing: 'feet',
    form: 'machine',
    openAtNight: false,
  },
  reactor: {
    kind: 'reactor',
    label: 'Reactor',
    use: 'power',
    material: 9_000,
    parts: 1_500,
    electronics: 60,
    labor: 240,
    wanted: 'planner.ts',
    priority: 1,
    overboard: null,
    power: 0,
    draws: 'steady',
    powerGroup: 'lifeSupport',
    aloneAsSource: 'All its power came from reactors, and nothing could take over.',
    crew: { engineer: 3 },
    roomCubicMeters: 0,
    peopleInside: 0,
    // Fuel for about fourteen years; NASA asks for 8 to 10 from a first surface unit.
    lifetimeYears: 14,
    failuresPerYear: 0.05,
    longCables: false,
    quakeWeakness: 1,
    district: 'reactors',
    footing: 'ground',
    form: 'machine',
    openAtNight: false,
  },
  'heat-well': {
    kind: 'heat-well',
    label: 'Heat well',
    use: 'power from the hot rock below',
    material: 18_000,
    parts: 7_500,
    electronics: 160,
    labor: 1_100,
    wanted: 'planner.ts',
    priority: 1,
    overboard: null,
    power: 0,
    draws: 'steady',
    powerGroup: 'lifeSupport',
    aloneAsSource: 'All its power came from the heat below, and nothing could take over.',
    crew: { engineer: 2.5 },
    roomCubicMeters: 0,
    peopleInside: 0,
    lifetimeYears: 34,
    failuresPerYear: 0.09,
    longCables: true,
    quakeWeakness: 2,
    district: 'wells',
    footing: 'ground',
    form: 'machine',
    openAtNight: false,
  },
  'wind-turbine': {
    kind: 'wind-turbine',
    label: 'Wind turbine',
    use: 'power',
    material: 14_000,
    parts: 4_000,
    electronics: 110,
    labor: 380,
    wanted: 'planner.ts',
    priority: 1,
    overboard: null,
    power: 0,
    draws: 'steady',
    powerGroup: 'lifeSupport',
    aloneAsSource: 'All its power came from the wind, and nothing could take over.',
    crew: { engineer: 1 },
    roomCubicMeters: 0,
    peopleInside: 0,
    lifetimeYears: 22,
    failuresPerYear: 0.13,
    longCables: true,
    quakeWeakness: 1,
    district: 'wind',
    footing: 'feet',
    form: 'machine',
    openAtNight: false,
  },
  'high-kite': {
    kind: 'high-kite',
    label: 'High kite',
    use: 'power from the wind far above',
    material: 5_000,
    // Sail, winch, and tens of kilometers of rope, which wear out in the wind.
    parts: 9_000,
    electronics: 260,
    labor: 700,
    wanted: 'planner.ts',
    priority: 1,
    overboard: null,
    power: 0,
    draws: 'steady',
    powerGroup: 'lifeSupport',
    aloneAsSource: 'All its power came from the wind far above, and nothing could take over.',
    crew: { engineer: 3 },
    roomCubicMeters: 0,
    peopleInside: 0,
    lifetimeYears: 14,
    failuresPerYear: 0.35,
    longCables: true,
    quakeWeakness: 1,
    district: 'wind',
    footing: 'feet',
    form: 'machine',
    openAtNight: false,
  },
  'battery-bank': {
    kind: 'battery-bank',
    label: 'Battery bank',
    use: 'power through the night',
    material: 6_000,
    parts: 3_000,
    electronics: 120,
    labor: 160,
    wanted: 'planner.ts',
    priority: 2,
    overboard: 4,
    power: 0,
    draws: 'steady',
    powerGroup: 'lifeSupport',
    aloneAsSource: null,
    crew: { engineer: 0.5 },
    roomCubicMeters: 0,
    peopleInside: 0,
    lifetimeYears: 18,
    failuresPerYear: 0.04,
    longCables: true,
    quakeWeakness: 1,
    district: 'works',
    footing: 'feet',
    form: 'machine',
    openAtNight: false,
  },
  'water-plant': {
    kind: 'water-plant',
    label: 'Water plant',
    use: 'water',
    material: 5_000,
    parts: 3_000,
    electronics: 110,
    labor: 260,
    wanted: 'planner.ts',
    priority: 0,
    overboard: null,
    power: 0,
    draws: 'by load',
    powerGroup: 'lifeSupport',
    aloneAsSource: null,
    crew: { miner: 5 },
    roomCubicMeters: 0,
    peopleInside: 0,
    lifetimeYears: 22,
    failuresPerYear: 0.14,
    longCables: false,
    quakeWeakness: 1,
    district: 'works',
    footing: 'ground',
    form: 'hall',
    openAtNight: true,
  },
  'oxygen-plant': {
    kind: 'oxygen-plant',
    label: 'Oxygen plant',
    use: 'air to breathe',
    material: 3_000,
    parts: 2_500,
    electronics: 140,
    labor: 220,
    wanted: 'planner.ts',
    priority: 0,
    overboard: null,
    power: 0,
    draws: 'by load',
    powerGroup: 'lifeSupport',
    aloneAsSource: null,
    crew: { engineer: 2 },
    roomCubicMeters: 0,
    peopleInside: 0,
    lifetimeYears: 20,
    failuresPerYear: 0.12,
    longCables: true,
    quakeWeakness: 1,
    district: 'works',
    footing: 'ground',
    form: 'hall',
    openAtNight: true,
  },
  foundry: {
    kind: 'foundry',
    label: 'Foundry',
    use: 'building material',
    material: 16_000,
    parts: 5_000,
    electronics: 180,
    labor: 520,
    wanted: {
      from: 0,
      each: 90,
      forChildren: false,
      weight: 2,
      reason: 'Building needs material from here.',
    },
    priority: 6,
    overboard: 2,
    power: 45,
    draws: 'by load',
    powerGroup: 'industry',
    aloneAsSource: null,
    crew: { miner: 14 },
    roomCubicMeters: 1_200,
    peopleInside: 10,
    lifetimeYears: 28,
    failuresPerYear: 0.14,
    longCables: false,
    quakeWeakness: 1,
    district: 'works',
    footing: 'ground',
    form: 'hall',
    openAtNight: true,
  },
  workshop: {
    kind: 'workshop',
    label: 'Workshop',
    use: 'spare parts',
    material: 14_000,
    parts: 4_500,
    electronics: 260,
    labor: 480,
    wanted: 'planner.ts',
    priority: 2,
    overboard: 5,
    power: 28,
    draws: 'by load',
    powerGroup: 'industry',
    aloneAsSource: null,
    crew: { engineer: 12 },
    roomCubicMeters: 1_200,
    peopleInside: 10,
    lifetimeYears: 30,
    failuresPerYear: 0.1,
    longCables: false,
    quakeWeakness: 1,
    district: 'works',
    footing: 'ground',
    form: 'hall',
    openAtNight: false,
  },
  'electronics-works': {
    kind: 'electronics-works',
    label: 'Electronics works',
    use: 'electronics that no longer have to come from far away',
    material: 45_000,
    parts: 16_000,
    electronics: 900,
    labor: 2_600,
    wanted: 'planner.ts',
    priority: 2,
    overboard: 3,
    power: 110,
    draws: 'by load',
    powerGroup: 'industry',
    aloneAsSource: null,
    crew: { engineer: 26 },
    roomCubicMeters: 2_500,
    peopleInside: 18,
    lifetimeYears: 30,
    failuresPerYear: 0.12,
    longCables: true,
    quakeWeakness: 1,
    district: 'works',
    footing: 'ground',
    form: 'hall',
    openAtNight: false,
  },
  clinic: {
    kind: 'clinic',
    label: 'Clinic',
    use: 'care for the sick',
    material: 26_000,
    parts: 3_000,
    electronics: 300,
    labor: 460,
    wanted: {
      from: 12,
      each: 160,
      forChildren: false,
      weight: 1.6,
      reason: 'The sick need a place.',
    },
    priority: 4,
    overboard: 6,
    power: 8,
    draws: 'steady',
    powerGroup: 'industry',
    aloneAsSource: null,
    crew: {},
    roomCubicMeters: 900,
    peopleInside: 9,
    lifetimeYears: 40,
    failuresPerYear: 0.05,
    longCables: false,
    quakeWeakness: 1,
    district: 'homes',
    footing: 'ground',
    form: 'hall',
    openAtNight: true,
  },
  school: {
    kind: 'school',
    label: 'School',
    use: 'the children, and what the first crew knew',
    material: 26_000,
    parts: 1_500,
    electronics: 120,
    labor: 400,
    wanted: {
      from: 26,
      each: 220,
      forChildren: true,
      weight: 1.1,
      reason: 'Children are growing up here.',
    },
    priority: 7,
    overboard: 1,
    power: 4,
    draws: 'steady',
    powerGroup: 'industry',
    aloneAsSource: null,
    crew: {},
    roomCubicMeters: 900,
    peopleInside: 22,
    lifetimeYears: 45,
    failuresPerYear: 0.03,
    longCables: false,
    quakeWeakness: 1,
    district: 'homes',
    footing: 'ground',
    form: 'hall',
    openAtNight: false,
  },
  'lifting-envelope': {
    kind: 'lifting-envelope',
    label: 'Lifting balloon',
    use: 'lift',
    material: 3_500,
    parts: 1_800,
    electronics: 30,
    labor: 170,
    wanted: 'planner.ts',
    priority: 0,
    overboard: null,
    power: 2,
    draws: 'steady',
    powerGroup: 'lifeSupport',
    aloneAsSource: null,
    crew: { engineer: 0.8 },
    roomCubicMeters: 0,
    peopleInside: 0,
    lifetimeYears: 20,
    failuresPerYear: 0.05,
    longCables: false,
    quakeWeakness: 1,
    district: 'works',
    footing: 'air',
    form: 'balloon',
    openAtNight: false,
  },
  // Every number of the raft is invented. Its hull is magnesium out of the sea, and its joints
  // are steel, which the sea does not give.
  raft: {
    kind: 'raft',
    label: 'Raft',
    use: 'room to stand on',
    material: 60_000,
    parts: 900,
    electronics: 15,
    labor: 300,
    wanted: 'planner.ts',
    priority: 0,
    overboard: null,
    power: 0,
    draws: 'steady',
    powerGroup: 'lifeSupport',
    aloneAsSource: null,
    crew: { engineer: 0.5 },
    roomCubicMeters: 0,
    peopleInside: 0,
    lifetimeYears: 32,
    failuresPerYear: 0.04,
    longCables: false,
    quakeWeakness: 0,
    district: 'works',
    footing: 'air',
    form: 'machine',
    openAtNight: false,
  },
};

export const STRUCTURE_KINDS = Object.keys(STRUCTURE_TYPES) as StructureKind[];

/** Every kind whose entry passes a test, in the order of the entries. */
export function kindsWhere(test: (type: StructureType) => boolean): StructureKind[] {
  return STRUCTURE_KINDS.filter((kind) => test(STRUCTURE_TYPES[kind]));
}

/** What makes power out of something else. A battery bank only keeps it. */
export const GENERATORS: readonly StructureKind[] = kindsWhere(
  ({ aloneAsSource }) => aloneAsSource !== null,
);

/** People who live well in one house. */
export const HOUSE_CAPACITY = 5;
/** People who can squeeze into one house for a while. */
export const HOUSE_CROWDED = 8;

/** People that a well-lit greenhouse feeds. About 50 m² feed one person (NASA, 2020). */
export const GREENHOUSE_FEEDS = 12;
/** Starlight, day and night averaged, that crops need without lamps, in W/m². */
export const CROP_LIGHT = 230;

/** Panel area of a solar field in square meters. */
export const SOLAR_AREA = 2_000;
export const SOLAR_EFFICIENCY = 0.24;
export const REACTOR_KILOWATTS = 150;
/** About 330 watt hours per kilogram brought from Earth: cells better than today's best packs. */
export const BATTERY_KILOWATT_HOURS = 1_000;
export const WIND_ROTOR_AREA = 900;
export const WELL_DEPTH_KILOMETERS = 3.5;
/** Hotter than this, drills and pipes fail, so a well ends above it. From memory of Iceland. */
export const WELL_HOTTEST_KELVIN = 700;

/** Kilograms per day from one water plant on good ground. */
export const WATER_PLANT_OUTPUT = 420;
export const OXYGEN_PLANT_OUTPUT = 34;
export const FOUNDRY_OUTPUT = 330;
export const WORKSHOP_OUTPUT = 22;
export const ELECTRONICS_OUTPUT = 1.5;

/** Per person and day, in kilograms. NASA's planning values, rounded. */
export const OXYGEN_USE = 0.84;
export const FOOD_USE = 0.62;
/** Water lost for good per person and day, after recycling (our estimate). */
export const WATER_LOSS = 0.9;
/** Water that leaves with the crop and the leaks, per greenhouse and day. */
export const GREENHOUSE_WATER = 22;
/** Splitting water: 1.125 kg of water give 1 kg of oxygen. */
export const WATER_PER_OXYGEN = 1.125;
export const OXYGEN_KILOWATT_HOURS = 7;

/** Power for air, water, light, and daily life, per person. */
export const LIVING_KILOWATTS = 1.7;

/** Building on a platform uses thin walls, because every kilogram must float. */
export const FLOATING_MATERIAL_SHARE = 0.35;

export const FIRST_NAMES_FEMALE: readonly string[] = [
  'Ada',
  'Amara',
  'Anahit',
  'Asel',
  'Ayla',
  'Beatriz',
  'Chiara',
  'Dalia',
  'Defne',
  'Efua',
  'Elif',
  'Esra',
  'Farida',
  'Freya',
  'Hana',
  'Ines',
  'Ingrid',
  'Irem',
  'Jia',
  'Kaori',
  'Kiri',
  'Lale',
  'Leila',
  'Linh',
  'Lucia',
  'Malia',
  'Mei',
  'Mina',
  'Nadia',
  'Naomi',
  'Nour',
  'Oksana',
  'Priya',
  'Rania',
  'Rosa',
  'Ruta',
  'Saanvi',
  'Selin',
  'Sofia',
  'Tala',
  'Thandi',
  'Tuva',
  'Vera',
  'Wanjiru',
  'Yuki',
  'Yara',
  'Zeynep',
  'Zofia',
];

export const FIRST_NAMES_MALE: readonly string[] = [
  'Ada',
  'Aditya',
  'Akin',
  'Alejo',
  'Anton',
  'Aras',
  'Baran',
  'Bilal',
  'Chidi',
  'Daniel',
  'Dario',
  'Deniz',
  'Emil',
  'Emre',
  'Farid',
  'Goran',
  'Hiro',
  'Ibrahim',
  'Idris',
  'Ivan',
  'Jonas',
  'Juan',
  'Kaan',
  'Kwame',
  'Lars',
  'Luca',
  'Marat',
  'Mateo',
  'Minh',
  'Musa',
  'Nico',
  'Omar',
  'Pavel',
  'Rafael',
  'Ravi',
  'Samir',
  'Sami',
  'Tariq',
  'Tomas',
  'Umut',
  'Viktor',
  'Wei',
  'Yusuf',
  'Zoran',
];

export const LAST_NAMES: readonly string[] = [
  'Abara',
  'Aksoy',
  'Almeida',
  'Andersen',
  'Arslan',
  'Bakr',
  'Banerjee',
  'Bekele',
  'Castro',
  'Chen',
  'Cruz',
  'Demir',
  'Diallo',
  'Dogan',
  'Eriksen',
  'Farah',
  'Fischer',
  'Garcia',
  'Haddad',
  'Horvat',
  'Ito',
  'Ivanova',
  'Jansen',
  'Kaya',
  'Khan',
  'Kim',
  'Kovacs',
  'Kurt',
  'Laine',
  'Lopez',
  'Mensah',
  'Mori',
  'Moreau',
  'Nakamura',
  'Ndiaye',
  'Nguyen',
  'Novak',
  'Okafor',
  'Oz',
  'Park',
  'Petrov',
  'Rahman',
  'Reyes',
  'Rossi',
  'Sahin',
  'Santos',
  'Sato',
  'Silva',
  'Singh',
  'Tanaka',
  'Tekin',
  'Torres',
  'Vasquez',
  'Wang',
  'Weber',
  'Yilmaz',
  'Zhang',
];
