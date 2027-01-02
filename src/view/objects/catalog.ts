/** Which object stands for what. Swap an entry to replace a stand-in; nothing else changes. */

import type { StructureKind } from '../../core/colony/types.ts';
import { figureIds, isNewLook } from '../figures.ts';
import { spoilHeap } from '../lookout.ts';
import {
  breakwater,
  deckLamp,
  flotsam,
  FLOTSAM_VARIANTS,
  RACK_VARIANTS,
  raftEdge,
  skiff,
  SKIFF_VARIANTS,
  weedRack,
  wreckBuoy,
} from './deck-things.ts';
import { type CabinModel, lightOut, SHIP_OBJECTS, type ShipKind } from './home-ship.ts';
import { GROWN_IDS, HOUSES } from './homes.ts';
import { designedModel, versionsOf } from './library.ts';
import type { ObjectModel } from './model.ts';
import { RACK_STEPS } from './racks.ts';
import { namePlate, PLATE_VARIANTS } from './name-plates.ts';
import { MOST_STICKS, scaffoldCount, scaffoldFrame, scaffoldStick } from './scaffold.ts';
import {
  cart,
  clothRoll,
  gearRolls,
  gearSticks,
  gearWagon,
  MOST_ROLLS,
  MOST_STICKS_LYING,
  FORK_PARTS,
  forkPart,
  rake,
  ROLL_STEPS,
  BUNDLE_VARIANTS,
  bundle,
  CRATE_FOLDS,
  CRATE_LOOKS,
  pallet,
  smallCrate,
  dolly,
  rammer,
} from './haulage.ts';
import { MOST_ACTS } from './raising.ts';
import { porch } from './porch.ts';
import { clothAct, scaffoldCloth } from './site-cloth.ts';
import { sparWalk, watchSpar } from './watch-spar.ts';
import { HULL_SLICES, raft, RAFT_VARIANTS, raftLink, shipHull } from './rafts.ts';
import { RESIDENTS } from './people.ts';
import { LOAD_VARIANTS, loosePiece, panelStack, stakedPlots, stakes } from './plots.ts';
import { pulpit } from './pulpit.ts';
import { beside, BESIDE_VARIANTS } from './beside.ts';
import { REMAINS_VARIANTS, remains } from './remains.ts';
import { boulder, BOULDER_VARIANTS } from './rocks.ts';
import * as ropes from './ropes.ts';
import { modelOf, type StandIn } from './stand-in.ts';
import * as standIns from './stand-ins.ts';
import type { SuitedModel } from '../suits.ts';

/** Things that belong to a settlement without being simulated structures. */
export type SceneryKind =
  | ShipKind
  | 'platform'
  | 'gangway'
  | 'pulpit'
  | 'mooring'
  | 'plumb-line'
  | 'hanging'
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
  | 'grown'
  | 'beside'
  | 'remains'
  | 'stores-rack'
  | 'raft-link'
  | 'watch-spar'
  | 'spar-walk'
  | 'skiff'
  | 'weed-rack'
  | 'deck-lamp'
  | 'wreck-buoy'
  | 'flotsam'
  | 'raft-edge'
  | 'breakwater'
  | 'ship-hull'
  | 'name-plate'
  | 'scaffold'
  | 'site-cloth'
  | 'panels'
  | 'stakes'
  // What people have in their hands while they build. See `src/view/works.ts`.
  | 'scaffold-stick'
  | 'cloth-act'
  | 'porch'
  | 'cart'
  | 'loose-piece'
  | 'gear-wagon'
  | 'gear-sticks'
  | 'gear-rolls'
  | 'cloth-roll'
  | 'rake'
  | 'rammer'
  | 'dolly'
  | 'bundle'
  // What comes out of the hold of a ship by hand. See `src/view/unloading.ts`.
  | 'small-crate'
  | 'pallet'
  | 'fork-part';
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
/** People in suits. */
const suited = (...ids: string[]): CatalogEntry => ({
  variants: ids.length,
  create: (variant): SuitedModel => ({ ...designedModel(ids[variant]!), suited: true }),
});
/** The same for those who walk, in the look that `figures.ts` has chosen. */
const walkers: CatalogEntry = {
  get variants() {
    return figureIds().length;
  },
  create: (variant): SuitedModel => ({
    ...designedModel(figureIds()[variant]!),
    suited: true,
    colored: isNewLook(),
  }),
};
/** Pieces of the first ship with cabins. */
const cabins = (ids: readonly string[]): CatalogEntry => ({
  variants: ids.length,
  create: (variant): CabinModel => ({
    ...designedModel(ids[variant]!),
    through: lightOut(variant),
  }),
});
/** A design once it is made, called `name` and a number, and until then a plain version. */
const designedOr = (name: string, plainly: CatalogEntry): CatalogEntry => {
  const ids = versionsOf(name);
  return ids.length > 0 ? designed(...ids) : plainly;
};
/** What goes around a building site. There are more of them whenever a site needs another one. */
const around = (create: (variant: number) => ObjectModel): CatalogEntry => ({
  get variants() {
    return scaffoldCount();
  },
  create,
});
const [LONG, SHORT, REEFED] = ['solar-field-0', 'solar-field-1', 'solar-field-2'] as const;

export const CATALOG: Record<ObjectKind, CatalogEntry> = {
  // First the crates from the ship, then what people built here. `homes.ts` chooses.
  house: designed(...HOUSES),
  // What people added to a crate. It stands on the same spot. `homes.ts` chooses.
  grown: designed(...GROWN_IDS),
  // What stands outside a home whose shell cannot grow. `src/view/beside.ts` chooses.
  beside: { variants: BESIDE_VARIANTS, create: beside },
  // What people did about a blow and have left. `src/view/remains.ts` chooses.
  remains: { variants: REMAINS_VARIANTS, create: remains },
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
  pulpit: plain(pulpit),
  mooring: plain(ropes.mooring, ropes.MOORING_VARIANTS),
  'plumb-line': plain(ropes.plumbLine),
  hanging: plain(ropes.hanging, ropes.HANGING.length),
  mast: designed('antenna'),
  'landing-pad': designed('landing-pad'),
  'landing-ship': designed('ship'),
  // The ship that people live in until their houses stand, in pieces. See `home-ship.ts`.
  'home-ship': designed(...SHIP_OBJECTS['home-ship']),
  'home-ship-cabins': cabins(SHIP_OBJECTS['home-ship-cabins']),
  'home-ship-load': designed(...SHIP_OBJECTS['home-ship-load']),
  person: {
    variants: RESIDENTS.length,
    create: (variant) => ({ ...designedModel(`resident-${variant}`), hosted: true }),
  },
  // Grown, about five, and about ten years old, as in `STATURES`, and the old in a new look.
  walker: walkers,
  rover: designed('rover'),
  boulder: { variants: BOULDER_VARIANTS, create: boulder },
  'spoil-heap': plain(spoilHeap),
  // One for each of the dead.
  stone: plain(standIns.stone, standIns.STONE_VARIANTS),
  // What a town at sea stands on.
  raft: { variants: RAFT_VARIANTS, create: raft },
  'raft-link': designedOr('raft-link', { variants: 3, create: raftLink }),
  'watch-spar': { variants: 1, create: watchSpar },
  'spar-walk': { variants: 1, create: sparWalk },
  skiff: designedOr('skiff', { variants: SKIFF_VARIANTS, create: skiff }),
  'weed-rack': designedOr('weed-rack', { variants: RACK_VARIANTS, create: weedRack }),
  // The first one stands beside a bridge, and the second one in an outer corner of the town.
  'deck-lamp': designedOr('lantern-mast', { variants: 1, create: deckLamp }),
  'raft-edge': designedOr('raft-edge', { variants: 4, create: raftEdge }),
  breakwater: designedOr('breakwater', { variants: 1, create: breakwater }),
  'wreck-buoy': { variants: 1, create: wreckBuoy },
  flotsam: { variants: FLOTSAM_VARIANTS, create: flotsam },
  'ship-hull': { variants: HULL_SLICES + 1, create: shipHull },
  'name-plate': { variants: PLATE_VARIANTS, create: namePlate },
  // One for each shape that a site has asked for. `src/view/sites.ts` chooses.
  scaffold: around(scaffoldFrame),
  'site-cloth': around(scaffoldCloth),
  // The cloth that goes up just now, apart from all that hangs. See `actVariant`.
  'cloth-act': {
    get variants() {
      return scaffoldCount() * MOST_ACTS;
    },
    create: clothAct,
  },
  porch: { variants: 1, create: porch },
  cart: { variants: 1, create: cart },
  'scaffold-stick': {
    get variants() {
      return scaffoldCount() * MOST_ACTS * MOST_STICKS;
    },
    create: scaffoldStick,
  },
  // What a site is put up with, see `works.ts`. The versions count what lies there.
  'gear-wagon': { variants: 1, create: gearWagon },
  'gear-sticks': { variants: MOST_STICKS_LYING + 1, create: gearSticks },
  'gear-rolls': { variants: MOST_ROLLS + 1, create: gearRolls },
  'cloth-roll': { variants: ROLL_STEPS, create: clothRoll },
  rake: { variants: 1, create: rake },
  rammer: { variants: 1, create: rammer },
  dolly: { variants: 1, create: dolly },
  bundle: { variants: BUNDLE_VARIANTS, create: bundle },
  'small-crate': { variants: CRATE_LOOKS * CRATE_FOLDS, create: smallCrate },
  pallet: { variants: 1, create: pallet },
  'fork-part': { variants: FORK_PARTS, create: forkPart },
  'loose-piece': { variants: LOAD_VARIANTS, create: loosePiece },
  // Its version is what lies there, and how many pieces of it. See `loadVariant`.
  panels: { variants: LOAD_VARIANTS, create: panelStack },
  // One for each piece of ground that people have staked out. `src/view/survey/town.ts` chooses.
  stakes: {
    get variants() {
      return stakedPlots();
    },
    create: stakes,
  },
  // On soil, on ice, and on a deck.
  bench: designed('lookout-bench', 'lookout-bench-ice', 'lookout-bench-deck'),
  // Leaning back, resting on the knees, turned to somebody, and a child.
  sitter: suited('sitter-0', 'sitter-1', 'sitter-2', 'sitter-3'),
  // One flies, and one hangs without wind.
  pennant: designed('pennant', 'pennant-calm'),
  // From empty to full.
  'stores-rack': designed(...Array.from({ length: RACK_STEPS + 1 }, (_, i) => `stores-rack-${i}`)),
};

/** By kind and version. No name is put together here, because a town asks 100,000 times a second. */
const models = new Map<ObjectKind, ObjectModel[]>();

export function objectModel(kind: ObjectKind, variant = 0): ObjectModel {
  const entry = CATALOG[kind];
  const version = variant % entry.variants;
  let own = models.get(kind);
  if (!own) models.set(kind, (own = []));
  return (own[version] ??= entry.create(version));
}
