/**
 * What a colony can build, as data.
 *
 * Masses and rates are engineering estimates unless a source is named. They
 * are sized so that a hundred people need about sixty structures.
 * `docs/model.md` lists the sources and the assumptions.
 */

import type { Occupation, StructureKind } from './types.ts';

export interface StructureType {
  kind: StructureKind;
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
  /** Power it draws while it runs, in kilowatts. */
  power: number;
  /** Person-days of work per step to run it. */
  crew: Partial<Record<Occupation, number>>;
  /** Years until it is worn out with normal care on a mild world. */
  lifetimeYears: number;
  /** Breakdowns per year when it is new. */
  failuresPerYear: number;
  /** Order of repair. Lower goes first. */
  priority: number;
}

export const STRUCTURE_TYPES: Record<StructureKind, StructureType> = {
  house: {
    kind: 'house',
    label: 'House',
    use: 'homes',
    material: 30_000,
    parts: 2_500,
    electronics: 90,
    labor: 420,
    power: 0,
    crew: {},
    lifetimeYears: 55,
    failuresPerYear: 0.04,
    priority: 4,
  },
  greenhouse: {
    kind: 'greenhouse',
    label: 'Greenhouse',
    use: 'food',
    material: 24_000,
    parts: 4_000,
    electronics: 180,
    labor: 520,
    power: 80,
    crew: { grower: 8 },
    lifetimeYears: 28,
    failuresPerYear: 0.1,
    priority: 3,
  },
  'solar-field': {
    kind: 'solar-field',
    label: 'Solar field',
    use: 'power',
    material: 6_000,
    parts: 4_500,
    electronics: 160,
    labor: 260,
    power: 0,
    crew: { engineer: 1.2 },
    lifetimeYears: 24,
    failuresPerYear: 0.06,
    priority: 1,
  },
  reactor: {
    kind: 'reactor',
    label: 'Reactor',
    use: 'power',
    material: 9_000,
    parts: 1_500,
    electronics: 60,
    labor: 240,
    power: 0,
    crew: { engineer: 3 },
    // Fuel for about fourteen years; NASA asks for 8 to 10 from a first surface unit.
    lifetimeYears: 14,
    failuresPerYear: 0.05,
    priority: 1,
  },
  'heat-well': {
    kind: 'heat-well',
    label: 'Heat well',
    use: 'power from the hot rock below',
    material: 18_000,
    parts: 7_500,
    electronics: 160,
    labor: 1_100,
    power: 0,
    crew: { engineer: 2.5 },
    lifetimeYears: 34,
    failuresPerYear: 0.09,
    priority: 1,
  },
  'wind-turbine': {
    kind: 'wind-turbine',
    label: 'Wind turbine',
    use: 'power',
    material: 14_000,
    parts: 4_000,
    electronics: 110,
    labor: 380,
    power: 0,
    crew: { engineer: 1 },
    lifetimeYears: 22,
    failuresPerYear: 0.13,
    priority: 1,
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
    power: 0,
    crew: { engineer: 3 },
    lifetimeYears: 14,
    failuresPerYear: 0.35,
    priority: 1,
  },
  'battery-bank': {
    kind: 'battery-bank',
    label: 'Battery bank',
    use: 'power through the night',
    material: 6_000,
    parts: 3_000,
    electronics: 120,
    labor: 160,
    power: 0,
    crew: { engineer: 0.5 },
    lifetimeYears: 18,
    failuresPerYear: 0.04,
    priority: 2,
  },
  'water-plant': {
    kind: 'water-plant',
    label: 'Water plant',
    use: 'water',
    material: 5_000,
    parts: 3_000,
    electronics: 110,
    labor: 260,
    power: 0,
    crew: { miner: 5 },
    lifetimeYears: 22,
    failuresPerYear: 0.14,
    priority: 0,
  },
  'oxygen-plant': {
    kind: 'oxygen-plant',
    label: 'Oxygen plant',
    use: 'air to breathe',
    material: 3_000,
    parts: 2_500,
    electronics: 140,
    labor: 220,
    power: 0,
    crew: { engineer: 2 },
    lifetimeYears: 20,
    failuresPerYear: 0.12,
    priority: 0,
  },
  foundry: {
    kind: 'foundry',
    label: 'Foundry',
    use: 'building material',
    material: 16_000,
    parts: 5_000,
    electronics: 180,
    labor: 520,
    power: 45,
    crew: { miner: 14 },
    lifetimeYears: 28,
    failuresPerYear: 0.14,
    priority: 6,
  },
  workshop: {
    kind: 'workshop',
    label: 'Workshop',
    use: 'spare parts',
    material: 14_000,
    parts: 4_500,
    electronics: 260,
    labor: 480,
    power: 28,
    crew: { engineer: 12 },
    lifetimeYears: 30,
    failuresPerYear: 0.1,
    priority: 2,
  },
  'electronics-works': {
    kind: 'electronics-works',
    label: 'Electronics works',
    use: 'electronics that no longer have to come from far away',
    material: 45_000,
    parts: 16_000,
    electronics: 900,
    labor: 2_600,
    power: 110,
    crew: { engineer: 26 },
    lifetimeYears: 30,
    failuresPerYear: 0.12,
    priority: 2,
  },
  clinic: {
    kind: 'clinic',
    label: 'Clinic',
    use: 'care for the sick',
    material: 26_000,
    parts: 3_000,
    electronics: 300,
    labor: 460,
    power: 8,
    crew: {},
    lifetimeYears: 40,
    failuresPerYear: 0.05,
    priority: 4,
  },
  school: {
    kind: 'school',
    label: 'School',
    use: 'the children, and what the first crew knew',
    material: 26_000,
    parts: 1_500,
    electronics: 120,
    labor: 400,
    power: 4,
    crew: {},
    lifetimeYears: 45,
    failuresPerYear: 0.03,
    priority: 7,
  },
  'lifting-envelope': {
    kind: 'lifting-envelope',
    label: 'Lifting balloon',
    use: 'lift',
    material: 3_500,
    parts: 1_800,
    electronics: 30,
    labor: 170,
    power: 2,
    crew: { engineer: 0.8 },
    lifetimeYears: 20,
    failuresPerYear: 0.05,
    priority: 0,
  },
};

export const STRUCTURE_KINDS = Object.keys(STRUCTURE_TYPES) as StructureKind[];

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
