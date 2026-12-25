/** The eye for warmth: brings the answers of `heat.ts` to the shaders. */

import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RedFormat,
  type IUniform,
  type RawShaderMaterial,
} from 'three';
import type { ModelMaterials } from '../copies.ts';
import { CATALOG, objectModel } from '../objects/catalog.ts';
import type { ObjectModel } from '../objects/model.ts';
import type { Placement } from '../settlement.ts';
import type { ShownColony } from '../shown.ts';
import { SignRecord } from '../signs.ts';
import type { Town } from '../town.ts';
import { groundWarmth, HeatRecord, type Shape, type TownWarmth } from './heat.ts';
import { likeness, subjectOf, table, type Moment, type Sight } from './sight.ts';
import { HEAT_FRAGMENT, warmObjectFragment, warmTerrainFragment } from './shaders.ts';

/** Kinds that are people in suits. */
const SUITED = ['walker', 'sitter'] as const;

/** What the graphics card reads about one town. */
interface TownTables {
  uWarmth: DataTexture;
  uWarmRows: number;
  uHosts: DataTexture;
  uWarmGround: DataTexture;
  uWarmHalf: number;
}

function shapeOf({ kind, variant, scale }: Placement): Shape {
  const { windows, width, depth } = objectModel(kind, variant);
  const glass = windows.reduce((sum, one) => sum + one.width * one.height, 0) * scale * scale;
  return { glass, width: width * scale, depth: depth * scale };
}

function tablesOf(warmth: TownWarmth, placements: readonly Placement[]): TownTables {
  const rows = new Float32Array(Math.max(1, warmth.rows.length) * 4);
  warmth.rows.forEach(({ wall, pane, room, body }, i) => rows.set([wall, pane, room, body], i * 4));
  const hosts = placements.flatMap(({ host }) => (host === undefined ? [] : [host]));
  const { half, size, values } = groundWarmth(warmth);
  const uWarmGround = new DataTexture(
    Uint16Array.from(values, (value) => DataUtils.toHalfFloat(value)),
    size,
    size,
    RedFormat,
    HalfFloatType,
  );
  uWarmGround.minFilter = LinearFilter;
  uWarmGround.magFilter = LinearFilter;
  uWarmGround.needsUpdate = true;
  return {
    uWarmth: table(rows, 4),
    uWarmRows: warmth.rows.length,
    uHosts: table(Float32Array.from(hosts.length > 0 ? hosts : [0]), 1),
    uWarmGround,
    uWarmHalf: half,
  };
}

function disposeAll({ uWarmth, uHosts, uWarmGround }: TownTables): void {
  for (const texture of [uWarmth, uHosts, uWarmGround]) texture.dispose();
}

export class HeatSight implements Sight {
  readonly over = HEAT_FRAGMENT;
  readonly uniforms: Record<string, IUniform> = {};
  private readonly materials: ReadonlyMap<ObjectModel, ModelMaterials>;
  private readonly records = new WeakMap<ShownColony, HeatRecord>();
  /** What each town was last told, and for which moment. */
  private readonly towns = new Map<
    Town,
    { colony: ShownColony; placements: readonly Placement[]; key: string; tables: TownTables }
  >();
  private readonly own: Record<string, IUniform> = {
    uWarmth: { value: null },
    uWarmRows: { value: 0 },
    uHosts: { value: null },
    uWarmGround: { value: null },
    uWarmHalf: { value: 1 },
  };
  private readonly suit = { value: 0 };
  private readonly ground = warmTerrainFragment();
  private readonly things = warmObjectFragment();

  /** `materials` holds what draws the light of each object that has been drawn so far. */
  constructor(materials: ReadonlyMap<ObjectModel, ModelMaterials>) {
    this.materials = materials;
  }

  tell(colony: ShownColony, { place, day, clock }: Moment): void {
    const { town, state, plan } = colony;
    const placements = town.rows;
    const key = `${day.toFixed(1)} ${clock.toFixed(3)}`;
    const told = this.towns.get(town);
    if (told?.colony === colony && told.key === key && told.placements === placements) return;
    let record = this.records.get(colony);
    if (!record) {
      const signs = new SignRecord(state, plan.placements);
      record = new HeatRecord(state, place.facts, plan.placements, signs, shapeOf);
      this.records.set(colony, record);
    }
    if (told) disposeAll(told.tables);
    const warmth = record.at(day, clock);
    this.suit.value = warmth.walker;
    this.towns.set(town, { colony, placements, key, tables: tablesOf(warmth, placements) });
  }

  forget(town: Town): void {
    const told = this.towns.get(town);
    if (!told) return;
    disposeAll(told.tables);
    this.towns.delete(town);
  }

  hold(town: Town): boolean {
    const told = this.towns.get(town);
    if (!told) return false;
    for (const [name, value] of Object.entries(told.tables)) this.own[name]!.value = value;
    return true;
  }

  materialFor(light: RawShaderMaterial): RawShaderMaterial | null {
    const subject = subjectOf(light);
    if (!subject) return null;
    return likeness(light, subject === 'ground' ? this.ground : this.things, {
      ...this.own,
      uSuit: this.isSuit(light) ? this.suit : { value: -1 },
    });
  }

  /** Whether something draws people outside. */
  private isSuit(material: RawShaderMaterial): boolean {
    return SUITED.some((kind) =>
      Array.from({ length: CATALOG[kind].variants }, (_, i) => objectModel(kind, i)).some((model) =>
        Object.values(this.materials.get(model) ?? {}).includes(material),
      ),
    );
  }
}
