/** The state of a colony: plain data that every system reads and writes. */

import type { PlanetFacts } from '../planet/physics.ts';
import type { Planet } from '../planet/parameters.ts';

/** The simulation advances in steps of this many Earth days. */
export const STEP_DAYS = 10;
export const DAYS_PER_YEAR = 365;

export interface ColonyParameters {
  name: string;
  /** People on the first ship. */
  crew: number;
  /** Mass of the first cargo, in tonnes. */
  cargoTonnes: number;
  /** 0 builds for today, 1 keeps large reserves and spare machines. */
  caution: number;
  /** 0 is content with its size, 1 wants to grow as fast as it can. */
  ambition: number;
  /** How well trained the first crew is, from 0 to 1. */
  training: number;
  /** Who lands. Missing means a work crew, as in every experiment from before rules 20. */
  party?: Party;
  /**
   * What those at home have put aboard. Missing means that the program packs by itself, as in every
   * experiment from before.
   */
  load?: Load;
}

/**
 * What somebody can do that others cannot. It takes years to learn, only from somebody who knows
 * it, and it is gone with the last who does.
 */
export type Craft = 'wells' | 'fuel' | 'tools' | 'chips' | 'surgery' | 'seeds';

/** What can stand on the pier. `cargo.ts` says what each crate weighs and holds. */
export type Crate =
  | 'food'
  | 'spares'
  | 'reactor'
  | 'drill'
  | 'machine-tools'
  | 'chip-line'
  | 'clinic'
  | 'medicine'
  | 'seed-vault'
  | 'library';

/** The choice of those who stay at home: who goes, and what goes with them. */
export interface Load {
  /** A name for it, such as "What makes things". Only for the log. */
  name: string;
  /** Numbers of the people on the list who go. */
  people: number[];
  /** Beyond what nobody lands without, in the order in which it is carried aboard. */
  crates: { crate: Crate; count: number }[];
}

/**
 * Who comes down the ramp: grown-ups without ties who came to work, or families with children and
 * a few old parents. `partyOf` in `settlers.ts` says who really lands, because very few people
 * always come as a crew.
 */
export type Party = 'crew' | 'families';

/** Something that a visitor does to an experiment on a given day. */
export type Intervention = { day: number } & (
  | {
      /** Without people and tonnes, an ordinary ship lands with whatever is needed most. */
      kind: 'send-ship';
      people?: number;
      /** Spare parts and electronics. */
      tonnes?: number;
      /** Reactors that only have to be set up. */
      reactors?: number;
    }
  /** From this day on, no ship comes any more, or none is ever canceled. */
  | { kind: 'end-ships' | 'keep-ships' }
  /** A share of the people, from 0 to 1, goes home. */
  | { kind: 'send-home'; share: number }
  /** All spare parts and electronics in the stores are gone. */
  | { kind: 'burn-stores' }
  /** A structure is as good as new. */
  | { kind: 'renew'; structure: number }
  /** What chance brings on this day does not happen. */
  | { kind: 'spare' }
  /** The world strikes, and harder than it mostly does. */
  | { kind: 'start-storm' | 'start-flare' | 'shake-ground' | 'start-outbreak' }
  /** A machine stops. Without a number, chance picks one. */
  | { kind: 'break-machine'; structure?: number }
  /** All the air of a building is lost through a wall, or a stone from the sky destroys it. */
  | { kind: 'tear-wall' | 'strike'; structure: number }
  /** The next ship never lands. */
  | { kind: 'lose-ship' }
  /** From this day on, chance falls out differently. The past stays as it was. */
  | { kind: 'other-luck'; seed: number }
  /**
   * What those at home put aboard the next ship that has not left yet, in place of what the colony
   * asks for. Only for a colony with a load.
   */
  | { kind: 'load-ship'; crates: Load['crates']; crafts: Craft[]; people: number }
);

/** Everything that is needed to repeat a run exactly. */
export interface Experiment {
  version: number;
  seed: number;
  planet: Planet;
  colony: ColonyParameters;
  years: number;
  interventions: Intervention[];
  /**
   * How the town begins. In a finished founding, robots have built it before anybody lands. In a
   * gradual one, people live in their ship and build it themselves. Missing means finished.
   */
  founding?: Founding;
}

export type Founding = 'finished' | 'gradual';

/** Stocks in kilograms. */
export interface Stocks {
  water: number;
  oxygen: number;
  food: number;
  material: number;
  parts: number;
  electronics: number;
  /** All of it: in the rooms, in the beds, and in the tanks. */
  nitrogen: number;
  /** Metal of worn parts and wrecks that waits for its next use. Only where no rock is in reach. */
  scrap: number;
}
export type Resource = keyof Stocks;
export const RESOURCES: readonly Resource[] = [
  'water',
  'oxygen',
  'food',
  'material',
  'parts',
  'electronics',
  'nitrogen',
  'scrap',
];

export type StructureKind =
  | 'house'
  | 'greenhouse'
  | 'solar-field'
  | 'reactor'
  | 'heat-well'
  | 'wind-turbine'
  | 'high-kite'
  | 'battery-bank'
  | 'water-plant'
  | 'oxygen-plant'
  | 'foundry'
  | 'workshop'
  | 'electronics-works'
  | 'clinic'
  | 'school'
  | 'lifting-envelope'
  | 'raft';

/** Who shares the same fate when power is short: the last group goes dark first. */
export type PowerGroup = 'lifeSupport' | 'farming' | 'industry';

export type StructureStatus = 'working' | 'broken' | 'ruined';

/**
 * How the life of a structure ended. People take one apart for its parts, a reactor is spent when
 * its fuel is burned, and so is the foundry that robots ran until people came, a deck is cut loose,
 * a raft sinks with all that stands on it, and the rest falls to age, fire, or a meteorite.
 */
export type Ending =
  'taken apart' | 'spent' | 'fallen' | 'burned' | 'struck' | 'cut loose' | 'sunk';

export interface StatusChange {
  day: number;
  status: StructureStatus;
  /**
   * Set on a break: the day from which people really work on it. Until then it waits for parts.
   * Only for the picture; no rule reads it.
   */
  workFrom?: number;
  /** Set on a ruin: how it ended. Only for the picture and its sentences; no rule reads it. */
  ending?: Ending;
}

/** A stretch of time in which somebody worked on one site. Its days are those of the colony. */
export interface Spell {
  person: number;
  from: number;
  until: number;
  /** Person-days of work that they gave. Skill, health, and an unfamiliar trade count. */
  days: number;
}

/** How far a site was on a day. */
export interface Growth {
  day: number;
  /** Person-days of work so far. */
  labor: number;
}

/**
 * A place where something is built, from the stakes to the finished building, which keeps all of
 * it. It is for the picture and the account. Only one rule reads any of it, and only while people
 * sleep in the ship: whoever worked longest on a house moves in first.
 */
export interface Site {
  kind: StructureKind;
  /**
   * Its place in the order in which sites were staked out. Whoever lays out the town in this order
   * never has to move a site, whichever is finished first.
   */
  plot: number;
  /** Counts structures of one kind, for names such as "Greenhouse 3". */
  number: number;
  /** The log entry of the council's decision. Null for what stood when the first people came. */
  decision: number | null;
  /** The day on which work began. Null while nobody has come yet, and where nobody wrote it down. */
  begunDay: number | null;
  /** Who leads the work, or led it last. */
  lead: number | null;
  /** How many people have worked here. */
  crew: number;
  /** Who worked here and when. A finished building with a large crew names only its lead. */
  spells: Spell[];
  /** How much work was done by which day, one mark for each step in which somebody came. */
  growth: Growth[];
}

export interface Structure extends Site {
  id: number;
  /** The end of the step in which it was finished. Rules and the log go by this day. */
  builtDay: number;
  /** The day on which it was really finished, at most one step before. For the picture. */
  doneDay: number;
  status: StructureStatus;
  /** 1 is new, 0 is worn out. */
  condition: number;
  /** How well it was made, or how lucky it is. An ordinary one has 1. */
  durability: number;
  /** Kilograms of electronics that went into it, and that taking it apart can give back in part. */
  electronics: number;
  /** The event that broke it, so that later trouble can point to it. */
  brokenBy: number | null;
  /** Share of the repair that is done. */
  repair: number;
  /** Someone made it run without the electronics it needs. */
  improvised: boolean;
  /**
   * The day on which nothing was left of its wreck, because a town without rock uses every bolt
   * again, or because it was cut loose. Null while it stands, and for wrecks that lie where they
   * fell.
   */
  clearedDay: number | null;
  /** Id of the raft that it stands on. Null on land, and for rafts. */
  raft: number | null;
  /** Only for rafts: the cell of the honeycomb that it floats in, 0 in the middle. */
  cell: number | null;
  /** The day on which it went down with its raft, or null. What sinks leaves no wreck. */
  sunkDay: number | null;
  /** Every change of status, so that any past day can be drawn. */
  timeline: StatusChange[];
}

export type Occupation = 'engineer' | 'grower' | 'medic' | 'builder' | 'miner' | 'teacher';
export const OCCUPATIONS: readonly Occupation[] = [
  'engineer',
  'grower',
  'medic',
  'builder',
  'miner',
  'teacher',
];

export type DeathCause =
  | 'old age'
  | 'illness'
  | 'accident'
  | 'cancer'
  | 'hunger'
  | 'thirst'
  | 'suffocation'
  | 'cold'
  | 'heat'
  | 'decompression'
  | 'radiation'
  | 'impact'
  | 'fire'
  | 'drowning'
  | 'the fall of the platform';

export interface HomeChange {
  day: number;
  /** Null while the person has no home of their own. */
  house: number | null;
}

export interface TradeChange {
  day: number;
  occupation: Occupation;
}

export interface Partnership {
  /** The other person. */
  id: number;
  from: number;
  /** Day on which the first of the two died or went home, or null while both are here. */
  until: number | null;
  /** What happened on that day. */
  end: 'died' | 'left' | null;
}

export interface Person {
  id: number;
  name: string;
  female: boolean;
  bornDay: number;
  /** Day of landing, or the day of birth for people born here. */
  arrivedDay: number;
  bornHere: boolean;
  /** One or two of them. Null for whoever has none here. Somebody who landed may have some too. */
  parents: readonly number[] | null;
  /** The partner now. Whoever dies or leaves keeps the last one. */
  partner: number | null;
  /** Every partnership, the oldest first, so that the past of a person can be told. */
  partners: Partnership[];
  children: number[];
  /** The trade now, or null for a child. */
  occupation: Occupation | null;
  /** Every trade with its first day, the oldest first. Nobody has one before growing up. */
  trades: TradeChange[];
  /** 0 is untrained, 1 is a specialist. */
  skill: number;
  /** Only in a colony with a load, and only for those who have one. */
  craft?: Craft;
  /** 0 is dying, 1 is well. */
  health: number;
  morale: number;
  /** Lifts or lowers this person's morale for life. */
  temperament: number;
  doseMilliSievert: number;
  homes: HomeChange[];
  /** The house that broke and that they go back to once it works again, or null. */
  claim: number | null;
  /** Numbers of friendships in `ties.friendships`, also of those that are over. */
  friends: number[];
  /** Numbers of quarrels in `ties.quarrels`. */
  quarrels: number[];
  /** What the loss of others takes from this person's morale now. It fades over years. */
  grief: number;
  /** The person whom they miss the most, for as long as the grief lasts. */
  misses: number | null;
  /** The times without anybody here who matters to them, the first one first. */
  alone: { since: number; until: number | null }[];
  end: { day: number; kind: 'died' | 'left'; cause: DeathCause | null; event: number } | null;
}

export type EventCause =
  | { event: number }
  | {
      fact: string;
      /** Set when it was so from the first day, and so cannot explain why something happens now. */
      always?: true;
    };

export type EventKind =
  | 'landing'
  | 'giant'
  | 'ship-arrived'
  | 'ship-lost'
  | 'ship-missed'
  | 'support-changed'
  | 'storm'
  | 'storm-ended'
  | 'flare'
  | 'quake'
  | 'impact'
  | 'climate'
  | 'season'
  | 'deposit'
  | 'built'
  | 'moved'
  | 'failure'
  | 'repaired'
  | 'abandoned'
  | 'worn-out'
  | 'cleared'
  | 'shortage'
  | 'shortage-ended'
  | 'decision'
  | 'blight'
  | 'fire'
  | 'outbreak'
  | 'outbreak-ended'
  | 'illness'
  | 'illness-ended'
  | 'birth'
  | 'death'
  | 'departure'
  | 'tie'
  | 'unrest'
  | 'knowledge'
  | 'milestone'
  | 'election'
  | 'rule'
  | 'intervention'
  | 'end';

export interface ColonyEvent {
  id: number;
  day: number;
  kind: EventKind;
  /** 0 is daily life, 1 is notable, 2 is serious, 3 is a turning point. */
  weight: 0 | 1 | 2 | 3;
  text: string;
  /** Why it happened. Never empty. */
  causes: EventCause[];
  people: number[];
  structures: number[];
  /** What runs short, for the beginning and the end of a shortage. */
  shortage?: ShortageKind;
  /** For a decision in a gradual founding: what the council wanted next, and put off. */
  second?: StructureKind;
  /** Days for which there is still enough of what that would make. */
  secondLasts?: number;
  /** When it happened, if that was before the end of the step. Only in a gradual founding. */
  trueDay?: number;
}

export type ShortageKind =
  | 'power'
  | 'oxygen'
  | 'nitrogen'
  | 'water'
  | 'food'
  | 'warmth'
  | 'housing'
  | 'parts'
  | 'electronics'
  | 'lift'
  | 'rafts';

export interface Shortage {
  startedDay: number;
  /** The event that later trouble points to: the last one that made it clearly worse. */
  event: number;
  /** The event that began it. */
  opened: number;
  /** Share of the need that is not met, from 0 to 1. */
  depth: number;
  /** The depth on the day of `event`, and on the first day. */
  told: number;
  first: number;
  /** Steps in a row without a shortage. A few of them end it. */
  calmSteps: number;
}

export interface Storm {
  event: number;
  startDay: number;
  endDay: number;
  opticalDepth: number;
  /** How hard its gusts push on what stands outside. 1 is an ordinary hurricane on Earth. */
  force: number;
  /** Relative to an ordinary storm of this place. Null in the years before rules 20 kept it. */
  strength: number | null;
}

/**
 * A quake or a flare that the log tells of. Its strength is relative to an ordinary one of its kind,
 * and null in the years before rules 20 kept it.
 *
 * What a strength means outside of these rules is an assumption. For a quake, 1 stands for a peak
 * of 1.5 m/s², so that a violent one, from 2 on, is about intensity VII on the scale of Mercalli,
 * where good houses crack a little and poor ones badly (Wald and others 1999,
 * https://pubs.usgs.gov/publication/70021541, excerpt only). For a flare, 1 is the median of the
 * strong ones of its star.
 */
export interface Blow {
  event: number;
  day: number;
  strength: number | null;
}

export interface EnvironmentState {
  storm: Storm | null;
  /** Every storm so far, the first one first, so that the weather of any day can be shown. */
  storms: Storm[];
  /** Every quake and every flare that the log tells of, the first one first. */
  quakes: Blow[];
  flares: Blow[];
  /** Slow change of the dust load over decades. 1 is normal. */
  dustFactor: number;
  /** The event that began this dusty spell, or null while the air is as clear as usual. */
  dusty: number | null;
  /** Slow drift of the temperature, in kelvin. */
  temperatureDrift: number;
  /** Warmer or colder than the mean of the year, in kelvin. */
  seasonKelvin: number;
  /** Starlight that reaches the panels now, relative to a calm day of mean season. */
  lightFactor: number;
  /** The event that began this winter, or null in the bright part of the year. */
  winter: number | null;
}

/** A place where miners dig for water, seen from the edge of the town. */
export interface Field {
  /** The day on which they opened it. */
  day: number;
  meters: number;
  /** Direction, clockwise from north. */
  degrees: number;
}

export interface SiteState {
  /** Water that has been taken from the nearby deposit, in kilograms. */
  waterTaken: number;
  /** Multiplies the effort of winning water. Grows as the deposit thins out. */
  waterEffort: number;
  /** How the ground turned out, relative to what probes had promised. 1 is as promised. */
  waterLuck: number;
  /** How many times the colony had to open a new deposit. */
  depositsOpened: number;
  /** Where each new deposit lies. Those from before rules 20 are missing. */
  fields: Field[];
  /** Rooms are sealed off, so that less air leaks away. */
  sealed: boolean;
}

/** The mix that people breathe, and what the council does to keep it. */
export interface AirState {
  /** Event that told people where their nitrogen comes from, if not from the air outside. */
  origin: number | null;
  /** How well the rooms are filled with nitrogen. 1 is the usual mix, 0 is pure oxygen. */
  filling: number;
  /** Nitrogen that the plants win from the air or the ice, in kilograms a day. */
  wonPerDay: number;
  /** The decision to check every seal and every airlock, while it holds. */
  strict: number | null;
  /** The decision to open no new rooms, while there is nothing to fill them. */
  noNewRooms: number | null;
  /** The decision to ask for nitrogen by ship. */
  asked: number | null;
  /** The last deadly fire, for as long as people fear the next one. */
  fire: number | null;
}

/** A disease of the crops. */
export interface Blight {
  /** The last event that made it worse. */
  event: number;
  startedDay: number;
  endDay: number;
  /** Share of the harvest that is lost now. */
  share: number;
  disease: string;
  /** Whether it is one of the rare ones that come back worse. Nobody there knows it at first. */
  great: boolean;
  /** How a great failure goes on from sowing to sowing, the next turn first. */
  turns: { day: number; share: number }[];
}

/** One stretch of a disease of the crops as the record keeps it, for the picture. */
export interface PastBlight {
  /** The event that began the disease. A great failure has several stretches with one source. */
  source: number;
  /** The event that began this stretch. */
  event: number;
  startDay: number;
  endDay: number;
  /** Share of the harvest that was lost. */
  share: number;
}

/** What a disease leaves behind. While it lasts, the disease can return. */
export interface Spores {
  disease: string;
  event: number;
  endDay: number;
}

export interface FarmState {
  blight: Blight | null;
  /** The day on which the last great failure began, or null. New seeds keep the next one away. */
  lastGreat: number | null;
  /** The last one that is over. */
  lastBlight: Blight | null;
  spores: Spores | null;
  /** Every one so far, the first one first, so that the beds of any day can be drawn. */
  past: PastBlight[];
}

/** What the workshops did not make, so that empty shelves can be explained years later. */
export interface WorksState {
  /** Share of the workshops that has had people over the last months. */
  staffed: number;
  /** Days in a row in which fewer than half of the workshops had hands. */
  shortDays: number;
  /** The event that told of empty workshops, while they are empty. */
  empty: number | null;
  /** The warning that the shelves are getting empty, until they are full again. */
  thinning: number | null;
  /** Spare parts that were not made, in kilograms, by what was missing. They fade over years. */
  missed: { hands: number; power: number };
}

export interface PowerState {
  generation: number;
  demand: number;
  /** Share of each group's demand that is met. */
  lifeSupport: number;
  farming: number;
  industry: number;
}

export interface LaborState {
  /** Person-days of skilled work available per step, by occupation. */
  capacity: Record<Occupation, number>;
  demand: Record<Occupation, number>;
  /** Share of the demand that is met. */
  coverage: Record<Occupation, number>;
  /** Share of the industry's work that is staffed. Industry gets hands after life support. */
  industry: number;
  /** The same for the workshops, which move to the front when spare parts run out. */
  workshops: number;
  /** Person-days per step that are left for building. */
  spare: number;
  /** The same by trade. What people do outside their own trade counts for less already. */
  free: Record<Occupation, number>;
  /** Person-days of the last step that no site and no crate needed. */
  idle: number;
}

/** What a ship held and who slept in it at the end of a step. */
export interface ShipDay {
  day: number;
  aboard: number;
  /** Days for which the filters would last one person. */
  filterDays: number;
  /** Tonnes in the hold. */
  holdTonnes: number;
}

/** The ship in which the first people live until there are houses for them. */
export interface HomeShip {
  beds: number;
  /** Power for the town, for as long as the ship runs. */
  kilowatts: number;
  /** The day on which it flies home, or on which its reactor has burned its fuel. */
  until: number;
  /** Which of the two will happen on that day. Nobody can change it after the landing. */
  leaves: 'home' | 'fuel';
  /** Whether that day has come. From then on, the ship gives nothing any more. */
  isOver: boolean;
  /** Days for which the filters would last one person. Without them, nobody can sleep there. */
  filterDays: number;
  /** Kilograms of the stocks that nobody has carried out yet. */
  hold: number;
  /** How many of them are wall panels, which are carried out last. */
  panels: number;
  /** The town that was planned at home, as a number for each kind of building. */
  plan: Partial<Record<StructureKind, number>>;
  /** How many people sleep there. */
  aboard: number;
  /** One entry for each step in which something changed, from the day of the landing. */
  days: ShipDay[];
  /** Who carried crates out of the hold, and when. */
  unloading: Spell[];
  /** The event that said how long people can still sleep there. */
  warned: number | null;
  /** The times in which nobody could build, because the wall panels were gone. The oldest first. */
  halts: Halt[];
  /** Who is seriously ill now, there and in the houses. */
  sick: Sick[];
  /**
   * The event that ended the nights aboard, or null while people sleep there. While there are
   * beds, somebody can come back, for example when a house breaks.
   */
  ended: number | null;
}

/** Somebody who is seriously ill. On the last day, it is known whether they live. */
export interface Sick {
  person: number;
  /** The event that said so. */
  event: number;
  until: number;
}

/** A time without a building site, although the council wanted one. */
export interface Halt {
  from: number;
  /** The day on which people began to build again, or null while they wait. */
  until: number | null;
  /** What the council would have built first, and the panels that this takes, in kilograms. */
  kind: StructureKind;
  needed: number;
  /** Why there were no panels: no foundry yet, one that is too slow, or one that is broken. */
  why: 'no foundry' | 'slow' | 'broken';
}

/** A building that is not finished yet. */
export interface Project extends Site {
  id: number;
  /** Person-days of building so far. */
  laborDone: number;
  /** Person-days that it still takes to carry everything here. Always 0 in a finished founding. */
  haul: number;
  /** The log entry of the council's decision. */
  decision: number;
}

export interface Outbreak {
  event: number;
  name: string;
  endDay: number;
  /** Chance per step that a healthy person falls ill. */
  spread: number;
  /** Chance that an untreated case kills. */
  lethality: number;
}

/** Who leads, and what they want. A new council can turn a colony around, or into a wall. */
export interface Council {
  /** Null for the crew's own rule in the first years. */
  leader: number | null;
  caution: number;
  ambition: number;
  nextVoteDay: number;
}

export interface SocietyState {
  morale: number;
  council: Council;
  /** Current caution. Disasters raise it, and quiet years wear it down. */
  caution: number;
  technology: number;
  /** Steps of knowledge that the colony holds now, from 0 to 3. */
  crafts: number;
  rationing: number;
  strike: { event: number; endDay: number } | null;
  outbreak: Outbreak | null;
  /** The event that made people decide to leave for good. */
  leaving: number | null;
  recentLoss: number;
}

export interface SupplyState {
  /** Day of the next ship, or null when none will come. */
  nextShipDay: number | null;
  /** Number of the flight window that the next ship uses. Windows follow the orbits. */
  window: number;
  /** Coming windows for which nobody at home will start a ship, because the money was cut. */
  unsent: number[];
  /** Window of the last ship, once the program has ended. */
  last: number | null;
  /** The last cut or lost ship, until a ship arrives that left after it. */
  trouble: number | null;
  shipsArrived: number;
  /** Willingness at home to keep sending ships, from 0 to 1. */
  support: number;
  /** Reactors that were delivered but are not built yet. */
  reactorKits: number;
}

/** Somebody who learns a craft beside somebody who has it. */
export interface Lesson {
  craft: Craft;
  /** Null for whoever learns from books alone, because nobody is left who could show them. */
  teacher: number | null;
  pupil: number;
  since: number;
  /** Share of what there is to learn, from 0 to 1. */
  done: number;
}

/** What a ship carries, from the day on which it left. */
export interface Shipment {
  /** Number of its window. */
  window: number;
  left: number;
  people: number;
  crafts: Craft[];
  stocks: Partial<Stocks>;
  crates: Partial<Record<Crate, number>>;
  /** Whether a visitor loaded it, or the colony asked for it by radio. */
  yours: boolean;
}

/** What home alone can make, and who knows how to use it. */
export interface LoadState {
  /** The log entry that says what was loaded. Whatever is missing later points to it. */
  event: number;
  /** What came down with the first ship. */
  crates: Partial<Record<Crate, number>>;
  /** Those with a craft who were on the list and stayed at home, by name. */
  stayed: Partial<Record<Craft, string[]>>;
  /** Sets that lie ready: tools for one workshop each, bits for one well, a line for chips. */
  sets: { tools: number; bits: number; chips: number };
  /** Work on the next set that people make by themselves, from 0 to 1. */
  making: { tools: number; bits: number; chips: number };
  /** Years for which the medicine would last one person. */
  medicine: number;
  /** Kinds of crops that a sickness has to find one by one. */
  seedLines: number;
  hasLibrary: boolean;
  lessons: Lesson[];
  /** Everybody who ever had each craft here, in the order in which they came to it. */
  known: Partial<Record<Craft, number[]>>;
  /** The log entry that says that nobody has a craft any more. */
  lost: Partial<Record<Craft, number>>;
  /** The log entry that says that something cannot be built, while it is so. */
  barred: Partial<Record<StructureKind, number>>;
  /** The log entry of the last medicine, while there is none. */
  noMedicine: number | null;
  /** The ships that are on their way, the next one first. */
  sent: Shipment[];
  /** The day on which the last one left home. */
  lastLeft: number | null;
}

export type RuleKind = 'second-door' | 'sealed-store' | 'never-alone' | 'distance';

/** What a blow taught the colony. It holds for as long as enough people remember why. */
export interface Rule {
  kind: RuleKind;
  /** The day it was made. */
  since: number;
  /** The day it was dropped, or null while it stands. */
  until: number | null;
  /** The last day on which such a blow killed enough people to be remembered. */
  lastBlow: number;
  /** The log entry of the day it was made. */
  event: number;
  /** The deaths behind it: the worst day of the blow. */
  reason: number;
  /** People who died in that blow. */
  dead: number;
  /** Who asked for it, or null for the whole crew. */
  author: number | null;
  /** The log entry of the day it was dropped. */
  dropped: number | null;
  /** Who led the council that dropped it. */
  droppedBy: number | null;
  /** How well it is remembered, from 0 to 1: grown-ups who were there, and in part their children. */
  memory: number;
}

/** What two people shared when they became friends. */
export type Ground = 'ship' | 'house' | 'work' | 'childhood' | 'teaching';

export interface Friendship {
  a: number;
  b: number;
  ground: Ground;
  /** How much they matter to each other, from 0 to 1. */
  strength: number;
  from: number;
  /** The day it ended for another reason than that one of them died or left. */
  until: number | null;
}

/** Two people who do not speak to each other. */
export interface Quarrel {
  a: number;
  b: number;
  since: number;
  until: number | null;
  /** The log entry that says why. */
  event: number;
  /** The dead whom it is about. */
  over: number;
}

export interface TiesState {
  friendships: Friendship[];
  quarrels: Quarrel[];
  /** Grief over those whom somebody knew only by sight, summed over everybody. */
  common: number;
}

/** A town at sea. */
export interface AfloatState {
  /** Height of the waves in open water now, in meters: the mean of the highest third. */
  waveMeters: number;
  /** The last storm that the rafts have met, by its event. */
  stormSeen: number | null;
}

/** The metal of a town that has no rock in reach. What is in store is in `stocks.scrap`. */
export interface MetalState {
  /** The log entry of the first day that says so. */
  told: number;
  /** Metal in store at the landing, as scrap and in spare parts, in kilograms. */
  first: number;
  /** The least that has been in store on any day since. */
  least: number;
  /** The log entry that says that metal gets scarce, until there is enough again. */
  scarce: number | null;
  /** The log entry that says that the council saves metal, until it builds again. */
  halted: number | null;
}

/** One line of the colony's statistics, taken every hundred days. */
export interface Sample {
  day: number;
  population: number;
  powerGeneration: number;
  powerDemand: number;
  foodDays: number;
  waterDays: number;
  oxygenDays: number;
  partsKilograms: number;
  electronicsKilograms: number;
  morale: number;
  caution: number;
  technology: number;
  structures: number;
  /** Share of oxygen in the air of the rooms. Everything burns faster above 0.4. */
  oxygenShare: number;
  /**
   * Share of each group's demand for power that was met, as the mean of all steps since the last
   * sample. A single step would miss a dark spell of ninety days between two samples.
   */
  lifeSupport: number;
  farming: number;
  industry: number;
  /**
   * The least metal that a town without rock has had so far, as a share of what landed. It never
   * grows back, not even when a ship lands. Null where there is rock.
   */
  metalShare: number | null;
  /**
   * Warmth outside the walls on this day, in kelvin, with the season and the slow drift. Null in
   * samples from before rules 18.
   */
  outsideKelvin: number | null;
}

/** Sums of `PowerState` since the last sample. */
export interface PowerTally {
  steps: number;
  lifeSupport: number;
  farming: number;
  industry: number;
}

export type OutcomeKind = 'alive' | 'died-out' | 'abandoned';

export interface Outcome {
  kind: OutcomeKind;
  day: number;
  event: number;
}

export interface ColonyState {
  clock: { step: number; day: number };
  environment: EnvironmentState;
  site: SiteState;
  air: AirState;
  farm: FarmState;
  people: Person[];
  structures: Structure[];
  stocks: Stocks;
  /** Kilograms moved so far, by reason. Stocks always equal the sum of these. */
  flows: Record<string, Stocks>;
  power: PowerState;
  works: WorksState;
  /** Null where there is rock to dig in. */
  metal: MetalState | null;
  /** What the sea does to the town, or null where nobody lives on rafts. */
  afloat: AfloatState | null;
  labor: LaborState;
  /** Null where the town was finished on the day of the landing. */
  ship: HomeShip | null;
  projects: Project[];
  society: SocietyState;
  /** Rules that blows have left behind, the oldest first. Dropped ones stay in the list. */
  rules: Rule[];
  /** Friends and quarrels, the oldest first. Families are in `people`. */
  ties: TiesState;
  supply: SupplyState;
  /** Missing where nobody chose what was loaded, so that those states stay what they were. */
  load?: LoadState;
  shortages: Partial<Record<ShortageKind, Shortage>>;
  log: ColonyEvent[];
  history: Sample[];
  /** What the next sample is the mean of. */
  tally: PowerTally;
  counters: { person: number; structure: number; project: number; plot: number };
  outcome: Outcome | null;
}

/** What a system receives. The experiment and the facts never change during a run. */
export interface ColonyContext {
  experiment: Experiment;
  facts: PlanetFacts;
  state: ColonyState;
}

export type StatePart = keyof ColonyState;

/**
 * One part of colony life.
 *
 * `reads` and `writes` are promises that `test/core/colony.test.ts` checks. What a system
 * writes, it may also read. A new system
 * needs its own file and one line in `SYSTEMS` in `engine.ts`.
 */
export interface ColonySystem {
  id: string;
  /** What the system is responsible for, in one sentence. */
  purpose: string;
  reads: readonly StatePart[];
  writes: readonly StatePart[];
  step(context: ColonyContext): void;
}
