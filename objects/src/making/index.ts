import type { ColonyObject } from '../contract';
import type { MakingPlan } from '../kit/making';
import { homeEaves } from './eaves';
import { clinic, electronicsWorks, foundry, school, workshop } from './halls';
import { antenna, heatWell, reactor, windTurbine } from './masts';
import { Site } from './site';
import { batteryBank, landingPad, oxygenPlant, solarField, storesRack, waterPlant } from './yards';

/** What is framed and raised, by the name that the registry gives it. */
const SITES: Readonly<Record<string, (site: Site) => void>> = {
  antenna,
  'home-eaves': homeEaves,
  'buildings/battery-bank': batteryBank,
  clinic: clinic,
  'electronics-works': electronicsWorks,
  foundry: foundry,
  'heat-well': heatWell,
  'buildings/landing-pad': landingPad,
  'oxygen-plant': oxygenPlant,
  'buildings/reactor': reactor,
  school: school,
  'solar-field': solarField,
  'stores-rack': storesRack,
  'buildings/water-plant': waterPlant,
  'wind-turbine': windTurbine,
  workshop: workshop,
};

export const PLANNED: readonly string[] = Object.keys(SITES);

/**
 * How an object is made: what it says itself, or the plan that is kept for it here. Without either,
 * `makingOf` finds an order of its own.
 */
export function planFor(id: string, built: ColonyObject): MakingPlan | undefined {
  const draw = SITES[id];
  if (built.making || !draw) return built.making;
  const site = new Site(built.root);
  draw(site);
  return site.plan();
}
