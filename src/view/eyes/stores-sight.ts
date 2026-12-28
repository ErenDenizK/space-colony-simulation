/** The eye for the stores: lays out the crates, and brings the answers of `stores.ts` to the shaders. */

import {
  type BufferGeometry,
  CustomBlending,
  DataTexture,
  DataUtils,
  DynamicDrawUsage,
  GLSL3,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  NoBlending,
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
import { tinyLike } from '../first-draws.ts';
import { DECK_HEIGHT } from '../objects/rafts.ts';
import type { Placement } from '../settlement.ts';
import type { ColonyState } from '../../core/colony/types.ts';
import type { Place } from '../reading.ts';
import { atOnce } from '../work.ts';
import type { ShownColony } from '../shown.ts';
import type { Town } from '../town.ts';
import { groundAt } from '../world.ts';
import { likeness, subjectOf, type Moment, type Sight } from './sight.ts';
import {
  CRATE_FRAGMENT,
  CRATE_VERTEX,
  quietFragment,
  CRATE_IS,
  ROPE,
  STORES_FRAGMENT,
  TRACE_FRAGMENT,
} from './stores-shaders.ts';
import { cratesFor, hollowRadius, iceLight, StoreRecord, STORES, type Store } from './stores.ts';
import { CRATE, layingYards, type Spots, type Yards } from './yards.ts';
import { loadOf, ropeOf, traceOf } from './loads.ts';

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
/** Hollows grow slowly, so they are drawn anew after so many days. */
const DIGGING_DAYS = 200;

/** What never changes about a colony. */
interface Laid {
  record: StoreRecord;
  yards: Yards;
  middle: Vector3;
  half: number;
  /** How clear the ground is at each texel. */
  clear: Float32Array;
}

/** Everything of one kind. */
interface Pile {
  store: Store;
  /** The crate that each copy is, or hangs with. */
  crates: readonly number[];
  /** What each of them shows, in its last number. */
  shows: InstancedBufferAttribute;
}

/** What each town was last told. */
interface Told {
  state: ColonyState;
  laid: Laid;
  key: string;
  piles: Pile[];
  meshes: InstancedMesh[];
  plot: { dugOn: number; texture: DataTexture } | null;
  gives: Vector4;
}

/** What the ground gives: its light, its first meter, how fast it gets dark, and how uneven it is. */
function givesOf(facts: PlanetFacts): Vector4 {
  const light = iceLight(facts.waterKilowattHoursPerKilogram);
  if (facts.site.kind === 'floating') return new Vector4();
  // Clear water has no lumps, and nobody sees a floor.
  if (facts.landless) return new Vector4(0.24, 0, 16, 0.12);
  if (facts.water === 'sea') return new Vector4(0, 6, 9, 1);
  if (facts.water === 'scarce') return new Vector4(0.44 * light, 6, 9, 1);
  return new Vector4(0.38 * light, 5.5, facts.water === 'ice' ? 17 : 11, 1);
}

function* layOut(
  { state, plan, middle }: ShownColony,
  place: Place,
  kept?: Spots,
): Generator<void, Laid> {
  const { world, terrain, planet } = place;
  const record = new StoreRecord(state);
  const heightAt = (x: number, z: number): number => groundAt(world, terrain, x, z);
  yield;
  const yards = yield* layingYards(plan, record.most(), heightAt, planet.id, kept);
  yield;
  const centers = [
    ...plan.placements.filter(({ kind }) => !FAR_OUT.has(kind)),
    ...STORES.flatMap((store) => yards[store].filter((_, i) => i % 9 === 0)),
  ];
  const half = Math.min(
    1100,
    CLEAR.none + Math.max(100, ...centers.map(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)))),
  );
  const clear = new Float32Array(PLOT * PLOT);
  // Of all that stands within one texel, one is enough.
  const texel = (2 * half) / PLOT;
  const apart = new Map(
    centers.map((one) => [`${Math.round(one.x / texel)},${Math.round(one.z / texel)}`, one]),
  );
  stamp(clear, half, [...apart.values()], CLEAR.none, (away) =>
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
  private readonly laid = new WeakMap<ColonyState, Laid>();
  private readonly towns = new Map<Town, Told>();
  /** Where the yards of each colony lay when it was last laid out, by who landed there. */
  private readonly spots = new Map<string, Spots>();
  private readonly things = quietFragment();
  private readonly crate: RawShaderMaterial;
  private readonly trace: RawShaderMaterial;
  readonly drawsExtra: readonly RawShaderMaterial[];
  readonly extraCorners = tinyLike(ropeOf());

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
      uniforms: { ...uniforms, uShows: { value: CRATE_IS.there } },
    });
    this.trace = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: CRATE_VERTEX,
      fragmentShader: TRACE_FRAGMENT,
      uniforms: {
        ...uniforms,
        uShows: { value: CRATE_IS.gone },
        uHalf: { value: STORES.map((store) => new Vector3(...CRATE[store]).multiplyScalar(0.5)) },
      },
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
    });
    this.drawsExtra = [this.crate, this.trace];
    this.extraCorners.setAttribute('crate', new InstancedBufferAttribute(new Float32Array(4), 4));
  }

  prepare(colony: ShownColony, { place }: Moment): Generator<void, unknown> | null {
    return this.laid.has(colony.state) ? null : this.lay(colony, place);
  }

  /** Lays out what never changes about a colony. */
  private *lay(colony: ShownColony, place: Place): Generator<void, Laid> {
    const { state } = colony;
    const settlers = state.people.slice(0, 6).map(({ name }) => name);
    const key = [place.planet.id, ...settlers].join();
    const laid = yield* layOut(colony, place, this.spots.get(key));
    this.laid.set(state, laid);
    this.spots.set(key, laid.yards.spots);
    return laid;
  }

  tell(colony: ShownColony, { place, day }: Moment): void {
    const { town, plan, state } = colony;
    let told = this.towns.get(town);
    if (told?.state !== state) {
      this.forget(town);
      const laid = this.laid.get(state) ?? atOnce(this.lay(colony, place));
      told = { state, laid, key: '', gives: givesOf(place.facts), plot: null, ...this.pile(laid) };
      this.towns.set(town, told);
    }
    const { laid, piles } = told;
    const left = laid.record.at(day);
    const most = laid.record.most(day);
    const counts = STORES.map((store) => [cratesFor(left[store]), cratesFor(most[store])] as const);
    const key = counts.join();
    if (told.key !== key) {
      told.key = key;
      for (const { store, crates, shows } of piles) {
        const [there, ever] = counts[STORES.indexOf(store)]!;
        crates.forEach((crate, i) => {
          const { gone, unknown } = CRATE_IS;
          shows.setW(i, crate < there ? CRATE_IS.there : crate < ever ? gone : unknown);
        });
        shows.needsUpdate = true;
      }
    }
    const dugOn = Math.floor(day / DIGGING_DAYS);
    if (told.plot?.dugOn === dugOn) return;
    told.plot?.texture.dispose();
    const { facts, planet } = place;
    const isDug = facts.site.kind === 'ground' && facts.water !== 'sea' && !facts.landless;
    const share = facts.water === 'ice' ? 1 : planet.parameters.groundIceShare;
    told.plot = { dugOn, texture: plotOf(laid, plan.placements, day, share, isDug) };
  }

  /** One copy for every crate that a town ever has. What each of them shows follows later. */
  private pile({ yards }: Laid): Pick<Told, 'meshes' | 'piles'> {
    const up = new Vector3(0, 1, 0);
    const [turn, one, matrix] = [new Quaternion(), new Vector3(1, 1, 1), new Matrix4()];
    const meshes: InstancedMesh[] = [];
    const piles: Pile[] = [];
    const add = (
      store: Store,
      kind: number,
      crates: readonly number[],
      matrixOf: (i: number) => Matrix4,
      about: (i: number) => readonly [depth: number, tone: number],
      looks: readonly (readonly [BufferGeometry, RawShaderMaterial])[],
    ): void => {
      if (crates.length === 0) return;
      const shows = new InstancedBufferAttribute(new Float32Array(crates.length * 4), 4);
      shows.setUsage(DynamicDrawUsage);
      crates.forEach((_, i) => shows.setXYZW(i, kind, ...about(i), CRATE_IS.unknown));
      for (const [geometry, material] of looks) {
        geometry.setAttribute('crate', shows);
        const mesh = new InstancedMesh(geometry, material, crates.length);
        mesh.frustumCulled = false;
        crates.forEach((_, i) => mesh.setMatrixAt(i, matrixOf(i)));
        meshes.push(mesh);
      }
      piles.push({ store, crates, shows });
    };
    STORES.forEach((store, kind) => {
      const places = yards[store];
      add(
        store,
        kind,
        places.map((_, i) => i),
        (i) => {
          const { x, y, z, heading } = places[i]!;
          return matrix.compose(new Vector3(x, y, z), turn.setFromAxisAngle(up, heading), one);
        },
        (i) => [places[i]!.depth, places[i]!.tone],
        [
          [loadOf(store), this.crate],
          [traceOf(store, yards.ropes.length > 0), this.trace],
        ],
      );
      const ropes = yards.ropes.filter((rope) => rope.store === store);
      add(
        store,
        ROPE,
        ropes.map(({ crate }) => crate),
        (i) => {
          const { x, y, z, length } = ropes[i]!;
          return matrix.makeScale(1, length, 1).setPosition(x, y, z);
        },
        () => [1, 0.5],
        // A net hangs there whether it is full or empty.
        [
          [ropeOf(), this.crate],
          [ropeOf(), this.trace],
        ],
      );
    });
    if (meshes.length > 0) this.extra.add(...meshes);
    return { meshes, piles };
  }

  forget(town: Town): void {
    const told = this.towns.get(town);
    if (!told) return;
    for (const mesh of told.meshes) {
      this.extra.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
    }
    told.plot?.texture.dispose();
    this.towns.delete(town);
  }

  hold(town: Town): boolean {
    const own = this.towns.get(town);
    for (const one of this.towns.values())
      for (const mesh of one.meshes) mesh.visible = one === own;
    if (!own?.plot) return false;
    const { middle, half } = own.laid;
    const { uPlot, uPlotHalf, uMiddle, uGives } = this.uniforms;
    uPlot!.value = own.plot.texture;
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
      uDeck: { value: this.deckOf(light) },
    });
    // A film in front of a dark thing is a part of that thing.
    quiet.transparent = false;
    quiet.depthWrite = true;
    quiet.blending = NoBlending;
    return quiet;
  }

  /** Meters up to which a thing is a floor that this eye looks through, or 0. */
  private deckOf(material: RawShaderMaterial): number {
    if (this.draws(material, 'platform')) return 0.6;
    return this.draws(material, 'raft') || this.draws(material, 'raft-link')
      ? DECK_HEIGHT + 0.1
      : 0;
  }

  private draws(material: RawShaderMaterial, kind: ObjectKind): boolean {
    return Array.from({ length: CATALOG[kind].variants }, (_, i) => objectModel(kind, i)).some(
      (model) => Object.values(this.materials.get(model) ?? {}).includes(material),
    );
  }
}
