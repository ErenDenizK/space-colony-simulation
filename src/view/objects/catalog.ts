/** Which object stands for what. Swap an entry to replace a stand-in; nothing else changes. */

import type { StructureKind } from '../../core/colony/types.ts';
import { spoilHeap } from '../lookout.ts';
import { designedModel } from './library.ts';
import type { ObjectModel } from './model.ts';
import { RESIDENTS } from './people.ts';
import { modelOf, type StandIn } from './stand-in.ts';
import * as standIns from './stand-ins.ts';

/** Things that belong to a settlement without being simulated structures. */
export type SceneryKind =
  | 'platform'
  | 'gangway'
  | 'mast'
  | 'wind-mast'
  | 'staffed-electronics-works'
  | 'wind-rotor'
  | 'landing-pad'
  | 'landing-ship'
  | 'person'
  | 'walker'
  | 'rover'
  | 'boulder'
  | 'spoil-heap'
  | 'stone'
  | 'bench'
  | 'sitter'
  | 'pennant';
export type ObjectKind = StructureKind | SceneryKind;

export interface CatalogEntry {
  /** Number of versions, so that repetition does not show. */
  variants: number;
  create: (variant: number) => ObjectModel;
}

const plain = (create: (variant: number) => StandIn, variants = 1): CatalogEntry => ({
  variants,
  create: (variant) => modelOf(create(variant)),
});
const shared = new Map<string, ObjectModel>();
/** Name a version more than once to see it more often. All its copies share one model. */
const designed = (...ids: string[]): CatalogEntry => ({
  variants: ids.length,
  create: (variant) => {
    const id = ids[variant]!;
    const model = shared.get(id) ?? designedModel(id);
    shared.set(id, model);
    return model;
  },
});
const [LONG, SHORT, REEFED] = ['solar-field-0', 'solar-field-1', 'solar-field-2'] as const;

/** Moments of a step. Playing them in turn makes the figure walk. */
export const STEPS = 8;

export const CATALOG: Record<ObjectKind, CatalogEntry> = {
  house: designed('house-0', 'house-1', 'house-2', 'house-3', 'house-4', 'house-5'),
  greenhouse: designed('greenhouse-0', 'greenhouse-1'),
  // One row in seven is half rolled up.
  'solar-field': designed(LONG, SHORT, LONG, REEFED, LONG, SHORT, LONG),
  reactor: designed('reactor'),
  'heat-well': designed('heat-well'),
  'wind-turbine': designed('wind-turbine-0', 'wind-turbine-1'),
  // A turbine in two parts, for as long as the wind turns it.
  'wind-mast': designed('wind-mast'),
  'wind-rotor': designed('wind-rotor'),
  'battery-bank': designed('battery-bank-0', 'battery-bank-1'),
  'water-plant': designed('water-plant-0', 'water-plant-1'),
  'oxygen-plant': designed('oxygen-plant-0', 'oxygen-plant-1'),
  foundry: designed('foundry-0', 'foundry-1'),
  workshop: designed('workshop-0', 'workshop-1'),
  'electronics-works': designed('electronics-works-0', 'electronics-works-1'),
  // The same with people at the benches.
  'staffed-electronics-works': designed(
    'staffed-electronics-works-0',
    'staffed-electronics-works-1',
  ),
  clinic: designed('clinic-0', 'clinic-1'),
  school: designed('school-0', 'school-1'),
  // The hall borrows the school's design, classroom and all, so it stands in the town as a
  // second school. It needs a design of its own; see docs/decisions/0015-the-drill.md.
  'common-hall': designed('common-hall-0', 'common-hall-1'),
  // An envelope and the deck that it carries are one design.
  'lifting-envelope': designed('platform'),
  platform: designed('platform'),
  gangway: designed('gangway'),
  mast: designed('antenna'),
  'landing-pad': designed('landing-pad'),
  'landing-ship': designed('ship'),
  person: {
    variants: RESIDENTS.length,
    create: (variant) => ({ ...designedModel(`resident-${variant}`), hosted: true }),
  },
  walker: designed(...Array.from({ length: STEPS }, (_, step) => `walker-${step}`)),
  rover: designed('rover'),
  boulder: plain(standIns.boulder, standIns.BOULDER_VARIANTS),
  'spoil-heap': plain(spoilHeap),
  // One for each of the dead.
  stone: plain(standIns.stone, standIns.STONE_VARIANTS),
  // On soil, on ice, and on a deck.
  bench: designed('lookout-bench', 'lookout-bench-ice', 'lookout-bench-deck'),
  // Leaning back, resting on the knees, turned to somebody, and a child.
  sitter: designed('sitter-0', 'sitter-1', 'sitter-2', 'sitter-3'),
  // Eight moments of one wave, and the last one hangs without wind.
  pennant: designed(...Array.from({ length: 8 }, (_, i) => `pennant-${i}`), 'pennant-calm'),
};

const models = new Map<string, ObjectModel>();

export function objectModel(kind: ObjectKind, variant = 0): ObjectModel {
  const entry = CATALOG[kind];
  const version = variant % entry.variants;
  const key = `${kind}/${version}`;
  let model = models.get(key);
  if (!model) {
    model = entry.create(version);
    models.set(key, model);
  }
  return model;
}
