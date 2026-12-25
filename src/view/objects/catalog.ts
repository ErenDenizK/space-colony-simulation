/** Which object stands for what. Swap an entry to replace a stand-in; nothing else changes. */

import type { StructureKind } from '../../core/colony/types.ts';
import { ROOM_VARIANTS, belongings } from './belongings.ts';
import { FACADE_VARIANTS, facade } from './facade.ts';
import type { ObjectModel } from './model.ts';
import { WALKER_VARIANTS, rover, walker } from './outdoors.ts';
import { PERSON_VARIANTS, person } from './people.ts';
import * as standIns from './stand-ins.ts';

/** Things that belong to a settlement without being simulated structures. */
export type SceneryKind =
  | 'platform'
  | 'gangway'
  | 'mast'
  | 'landing-pad'
  | 'landing-ship'
  | 'person'
  | 'belongings'
  | 'facade'
  | 'walker'
  | 'rover'
  | 'boulder';
export type ObjectKind = StructureKind | SceneryKind;

export interface CatalogEntry {
  /** Number of versions, so that repetition does not show. */
  variants: number;
  create: (variant: number) => ObjectModel;
}

export const CATALOG: Record<ObjectKind, CatalogEntry> = {
  house: { variants: standIns.HOUSE_VARIANTS, create: standIns.house },
  greenhouse: { variants: 1, create: standIns.greenhouse },
  'solar-field': { variants: 1, create: standIns.solarField },
  reactor: { variants: 1, create: standIns.reactor },
  'heat-well': { variants: 1, create: standIns.heatWell },
  'wind-turbine': { variants: 1, create: standIns.windTurbine },
  'battery-bank': { variants: 1, create: standIns.batteryBank },
  'water-plant': { variants: 1, create: standIns.waterPlant },
  'oxygen-plant': { variants: 1, create: standIns.oxygenPlant },
  foundry: { variants: 1, create: standIns.foundry },
  workshop: { variants: 1, create: standIns.workshop },
  'electronics-works': { variants: 1, create: standIns.electronicsWorks },
  clinic: { variants: 1, create: standIns.clinic },
  school: { variants: 1, create: standIns.school },
  'lifting-envelope': { variants: 1, create: standIns.liftingEnvelope },
  platform: { variants: 1, create: standIns.platform },
  gangway: { variants: 1, create: standIns.gangway },
  mast: { variants: 1, create: standIns.mast },
  'landing-pad': { variants: 1, create: standIns.landingPad },
  'landing-ship': { variants: 1, create: standIns.landingShip },
  belongings: { variants: ROOM_VARIANTS, create: belongings },
  facade: { variants: FACADE_VARIANTS, create: facade },
  person: { variants: PERSON_VARIANTS, create: person },
  walker: { variants: WALKER_VARIANTS, create: walker },
  rover: { variants: 1, create: rover },
  boulder: { variants: standIns.BOULDER_VARIANTS, create: standIns.boulder },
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
