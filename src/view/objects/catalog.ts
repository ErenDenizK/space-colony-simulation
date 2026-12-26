/** Which object stands for what. Swap an entry to replace a stand-in; nothing else changes. */

import type { StructureKind } from '../../core/colony/types.ts';
import { spoilHeap } from '../lookout.ts';
import { breakwater, deckLamp, RACK_VARIANTS, raftEdge, skiff, SKIFF_VARIANTS, weedRack } from './deck-things.ts';
import { HOUSES } from './homes.ts';
import { designedModel, versionsOf } from './library.ts';
import type { ObjectModel } from './model.ts';
import { RACK_STEPS } from './racks.ts';
import { namePlate, PLATE_VARIANTS } from './name-plates.ts';
import { raftStand } from './raft-stand.ts';
import { HULL_SLICES, raft, RAFT_VARIANTS, raftLink, shipHull } from './rafts.ts';
import { RESIDENTS } from './people.ts';
import { boulder, BOULDER_VARIANTS } from './rocks.ts';
import { modelOf, type StandIn } from './stand-in.ts';
import * as standIns from './stand-ins.ts';

/** Things that belong to a settlement without being simulated structures. */
export type SceneryKind =
  | 'platform'
  | 'gangway'
  | 'mast'
  | 'staffed-electronics-works'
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
  | 'pennant'
  | 'stores-rack'
  | 'raft-link'
  | 'raft-stand'
  | 'skiff'
  | 'weed-rack'
  | 'deck-lamp'
  | 'raft-edge'
  | 'breakwater'
  | 'ship-hull'
  | 'name-plate';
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
/** A design once it is made, called `name` and a number, and until then a plain version. */
const designedOr = (name: string, plainly: CatalogEntry): CatalogEntry => {
  const ids = versionsOf(name);
  return ids.length > 0 ? designed(...ids) : plainly;
};
const [LONG, SHORT, REEFED] = ['solar-field-0', 'solar-field-1', 'solar-field-2'] as const;

export const CATALOG: Record<ObjectKind, CatalogEntry> = {
  // First the crates from the ship, then what people built here. `homes.ts` chooses.
  house: designed(...HOUSES),
  greenhouse: designed('greenhouse-0', 'greenhouse-1'),
  // One row in seven is half rolled up.
  'solar-field': designed(LONG, SHORT, LONG, REEFED, LONG, SHORT, LONG),
  reactor: designed('reactor'),
  'heat-well': designed('heat-well'),
  'wind-turbine': designed('wind-turbine-0', 'wind-turbine-1'),
  // A plain housing stands in for the drum house until someone draws it with its rope.
  'high-kite': designed('battery-bank-0', 'battery-bank-1'),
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
  walker: designed('walker'),
  rover: designed('rover'),
  boulder: { variants: BOULDER_VARIANTS, create: boulder },
  'spoil-heap': plain(spoilHeap),
  // One for each of the dead.
  stone: plain(standIns.stone, standIns.STONE_VARIANTS),
  // What a town at sea stands on.
  raft: { variants: RAFT_VARIANTS, create: raft },
  'raft-link': designedOr('raft-link', { variants: 3, create: raftLink }),
  'raft-stand': designedOr('raft-stand', { variants: 1, create: raftStand }),
  skiff: designedOr('skiff', { variants: SKIFF_VARIANTS, create: skiff }),
  'weed-rack': designedOr('weed-rack', { variants: RACK_VARIANTS, create: weedRack }),
  // The first one at a bridge, and the second one at an outer corner of the town.
  'deck-lamp': designedOr('lantern-mast', { variants: 1, create: deckLamp }),
  'raft-edge': designedOr('raft-edge', { variants: 4, create: raftEdge }),
  breakwater: designedOr('breakwater', { variants: 1, create: breakwater }),
  'ship-hull': { variants: HULL_SLICES + 1, create: shipHull },
  'name-plate': { variants: PLATE_VARIANTS, create: namePlate },
  // On soil, on ice, and on a deck.
  bench: designed('lookout-bench', 'lookout-bench-ice', 'lookout-bench-deck'),
  // Leaning back, resting on the knees, turned to somebody, and a child.
  sitter: designed('sitter-0', 'sitter-1', 'sitter-2', 'sitter-3'),
  // One flies, and one hangs without wind.
  pennant: designed('pennant', 'pennant-calm'),
  // From empty to full.
  'stores-rack': designed(...Array.from({ length: RACK_STEPS + 1 }, (_, i) => `stores-rack-${i}`)),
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
