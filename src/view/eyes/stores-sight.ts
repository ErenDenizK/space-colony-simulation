/** The eye for the stores: lays out the crates, and brings the answers of `stores.ts` to the shaders. */

import {
  BoxGeometry,
  CustomBlending,
  DataTexture,
  DataUtils,
  GLSL3,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  OneFactor,
  Quaternion,
  RawShaderMaterial,
  RGFormat,
  Vector3,
  Vector4,
  type IUniform,
} from 'three';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import type { ModelMaterials } from '../copies.ts';
import { CATALOG, objectModel, type ObjectKind } from '../objects/catalog.ts';
import type { ObjectModel } from '../objects/model.ts';
import type { Placement } from '../settlement.ts';
import type { Place, ShownColony } from '../shown.ts';
import type { Town } from '../town.ts';
import { groundAt } from '../world.ts';
import { likeness, subjectOf, type Moment, type Sight } from './sight.ts';
import {
  CRATE_FRAGMENT,
  CRATE_VERTEX,
  quietFragment,
  STORES_FRAGMENT,
  TRACE_FRAGMENT,
} from './stores-shaders.ts';
import { cratesFor, hollowRadius, iceLight, StoreRecord, STORES } from './stores.ts';
import { CRATE, layYards, type Yards } from './yards.ts';

/** What stands so far out that the ground around it is not looked into. */
const FAR_OUT: ReadonlySet<ObjectKind> = new Set([
  'wind-turbine',
  'high-kite',
  'solar-field',
  'boulder',
  'rover',
  'reactor',
  'heat-well',
  'landing-ship',
  'landing-pad',
]);
/** The ground is clear this far from what people use, and ordinary at the second distance, in meters. */
const CLEAR = { full: 24, none: 78 };
/** Side of the texture that says so, in texels. */
const PLOT = 256;

/** What never changes about a colony. */
interface Laid {
  record: StoreRecord;
  yards: Yards;
  middle: Vector3;
  half: number;
  /** How clear the ground is at each texel. */
  clear: Float32Array;
}

/** What each town was last told. */
interface Told {
  colony: ShownColony;
  key: string;
  crates: InstancedMesh;
  traces: InstancedMesh;
  plot: DataTexture;
  laid: Laid;
  gives: Vector4;
}

/** What the ground gives: its light, its first meter, how fast it gets dark, and how uneven it is. */
function givesOf(facts: PlanetFacts): Vector4 {
  const light = iceLight(facts.waterKilowattHoursPerKilogram);
  if (facts.site.kind === 'floating') return new Vector4();
  // Clear water has no lumps, and nobody sees a floor.
  if (facts.landless) return new Vector4(0.16, 0, 16, 0.12);
  if (facts.water === 'sea') return new Vector4();
  if (facts.water === 'scarce') return new Vector4(0.5 * light, 6, 9, 1);
  return new Vector4(0.42 * light, 5.5, facts.water === 'ice' ? 17 : 11, 1);
}

function layOut(colony: ShownColony, place: Place): Laid {
  const { state, plan } = colony;
  const { world, terrain, planet } = place;
  const record = new StoreRecord(state);
  const heightAt = (x: number, z: number): number =>
    world.look.landless ? groundAt(world, terrain, x, z) : groundAt(world, terrain, x, z);
  const yards = layYards(plan, state, record.most(), heightAt, planet.id);
  const centers = [
    ...plan.placements.filter(({ kind }) => !FAR_OUT.has(kind)),
    ...STORES.flatMap((store) => yards[store].filter((_, i) => i % 9 === 0)),
  ];
  const middle = colony.middle;
  const half = Math.min(
    1100,
    CLEAR.none + Math.max(100, ...centers.map(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)))),
  );
  const clear = new Float32Array(PLOT * PLOT);
  stamp(clear, half, centers, CLEAR.none, (away) =>
    Math.min(1, Math.max(0, (CLEAR.none - away) / (CLEAR.none - CLEAR.full))),
  );
  return { record, yards, middle, half, clear };
}

/** Writes something around each center, and keeps the largest where two of them meet. */
function stamp(
  into: Float32Array,
  half: number,
  centers: readonly { x: number; z: number }[],
  reach: number,
  value: (away: number) => number,
): void {
  const texel = (2 * half) / PLOT;
  const at = (meters: number): number => (meters + half) / texel - 0.5;
  for (const { x, z } of centers)
    for (let v = Math.max(0, Math.ceil(at(z - reach))); v <= Math.min(PLOT - 1, at(z + reach)); v++)
      for (
        let u = Math.max(0, Math.ceil(at(x - reach)));
        u <= Math.min(PLOT - 1, at(x + reach));
        u++
      ) {
        const away = Math.hypot((u + 0.5) * texel - half - x, (v + 0.5) * texel - half - z);
        const i = v * PLOT + u;
        into[i] = Math.max(into[i]!, value(away));
      }
}

function plotOf(
  { record, clear, half }: Laid,
  placements: readonly Placement[],
  day: number,
  iceShare: number,
  isDug: boolean,
): DataTexture {
  const hollows = new Float32Array(PLOT * PLOT);
  if (isDug) {
    const taken = record.waterTaken(day);
    for (const [id, share] of record.plants(day)) {
      const plant = placements.find(({ structure }) => structure === id);
      if (!plant) continue;
      const radius = hollowRadius(taken * share, iceShare);
      stamp(hollows, half, [plant], radius, (away) =>
        Math.sqrt(Math.max(0, radius * radius - away * away)),
      );
    }
  }
  const both = new Uint16Array(PLOT * PLOT * 2);
  clear.forEach((value, i) => {
    both[2 * i] = DataUtils.toHalfFloat(value);
    both[2 * i + 1] = DataUtils.toHalfFloat(hollows[i]!);
  });
  const plot = new DataTexture(both, PLOT, PLOT, RGFormat, HalfFloatType);
  plot.minFilter = LinearFilter;
  plot.magFilter = LinearFilter;
  plot.needsUpdate = true;
  return plot;
}

export class StoresSight implements Sight {
  readonly over = STORES_FRAGMENT;
  readonly uniforms: Record<string, IUniform> = {
    uPlot: { value: null },
    uPlotHalf: { value: 1 },
    uMiddle: { value: new Vector3() },
    uGives: { value: new Vector4() },
  };
  readonly extra = new Group();
  private readonly materials: ReadonlyMap<ObjectModel, ModelMaterials>;
  private readonly shared: Record<string, IUniform>;
  private readonly laid = new WeakMap<ShownColony, Laid>();
  private readonly towns = new Map<Town, Told>();
  private readonly things = quietFragment();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly crate: RawShaderMaterial;
  private readonly trace: RawShaderMaterial;

  /** `materials` holds what draws the light of each object that has been drawn so far. */
  constructor(
    materials: ReadonlyMap<ObjectModel, ModelMaterials>,
    shared: Record<string, IUniform>,
  ) {
    this.materials = materials;
    this.shared = shared;
    const uniforms = { uNoise: shared.uNoise ?? { value: null } };
    this.crate = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: CRATE_VERTEX,
      fragmentShader: CRATE_FRAGMENT,
      uniforms,
    });
    this.trace = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: CRATE_VERTEX,
      fragmentShader: TRACE_FRAGMENT,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
    });
  }

  tell(colony: ShownColony, { place, day }: Moment): void {
    const { town, plan } = colony;
    const told = this.towns.get(town);
    let laid = this.laid.get(colony);
    if (!laid) {
      laid = layOut(colony, place);
      this.laid.set(colony, laid);
    }
    const left = laid.record.at(day);
    const most = laid.record.most(day);
    const counts = STORES.map((store) => [cratesFor(left[store]), cratesFor(most[store])]);
    const key = [...counts.flat(), Math.floor(day / 100)].join();
    if (told?.colony === colony && told.key === key) return;
    this.forget(town);
    const rows = STORES.flatMap((store, kind) =>
      laid.yards[store].slice(0, counts[kind]![1]).map((at, i) => ({
        ...at,
        kind,
        size: CRATE[store],
        isThere: i < counts[kind]![0]!,
      })),
    );
    const meshOf = (isThere: boolean, material: RawShaderMaterial): InstancedMesh => {
      const own = rows.filter((row) => row.isThere === isThere);
      const mesh = new InstancedMesh(this.box.clone(), material, Math.max(1, own.length));
      mesh.count = own.length;
      mesh.frustumCulled = false;
      const about = new Float32Array(Math.max(1, own.length) * 4);
      const up = new Vector3(0, 1, 0);
      own.forEach(({ x, y, z, heading, size, kind, depth, tone }, i) => {
        const turn = new Quaternion().setFromAxisAngle(up, heading);
        mesh.setMatrixAt(
          i,
          new Matrix4().compose(new Vector3(x, y, z), turn, new Vector3(...size)),
        );
        about.set([kind, depth, tone, 1], i * 4);
      });
      mesh.geometry.setAttribute('crate', new InstancedBufferAttribute(about, 4));
      this.extra.add(mesh);
      return mesh;
    };
    const { facts, planet } = place;
    const isDug = facts.site.kind === 'ground' && facts.water !== 'sea' && !facts.landless;
    const share = facts.water === 'ice' ? 1 : planet.parameters.groundIceShare;
    this.towns.set(town, {
      colony,
      key,
      crates: meshOf(true, this.crate),
      traces: meshOf(false, this.trace),
      plot: plotOf(laid, plan.placements, day, share, isDug),
      laid,
      gives: givesOf(facts),
    });
  }

  forget(town: Town): void {
    const told = this.towns.get(town);
    if (!told) return;
    for (const mesh of [told.crates, told.traces]) {
      this.extra.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
    }
    told.plot.dispose();
    this.towns.delete(town);
  }

  hold(town: Town): boolean {
    const own = this.towns.get(town);
    for (const { crates, traces } of this.towns.values()) {
      crates.visible = crates === own?.crates;
      traces.visible = traces === own?.traces;
    }
    if (!own) return false;
    const { middle, half } = own.laid;
    const { uPlot, uPlotHalf, uMiddle, uGives } = this.uniforms;
    uPlot!.value = own.plot;
    uPlotHalf!.value = half;
    (uMiddle!.value as Vector3).set(middle.x, middle.z, half);
    (uGives!.value as Vector4).copy(own.gives);
    return true;
  }

  materialFor(light: RawShaderMaterial): RawShaderMaterial | null {
    if (subjectOf(light) !== 'thing') return null;
    const { uDepth, uClip } = this.shared;
    const quiet = likeness(light, this.things, {
      uSeenDepth: uDepth!,
      uSeenClip: uClip!,
      uHome: { value: this.draws(light, 'house') ? 1 : 0 },
      uDeck: { value: this.draws(light, 'platform') ? 1 : 0 },
    });
    // A film in front of a dark thing is a part of that thing.
    quiet.transparent = false;
    quiet.depthWrite = true;
    return quiet;
  }

  private draws(material: RawShaderMaterial, kind: ObjectKind): boolean {
    return Array.from({ length: CATALOG[kind].variants }, (_, i) => objectModel(kind, i)).some(
      (model) => Object.values(this.materials.get(model) ?? {}).includes(material),
    );
  }
}
