/** The eye for warmth: brings the answers of `heat.ts` and `thermal.ts` to the shaders. */

import {
  Data3DTexture,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  Vector2,
  Vector3,
  Vector4,
  type IUniform,
  type PerspectiveCamera,
  type RawShaderMaterial,
} from 'three';
import type { ColonyState, Structure } from '../../core/colony/types.ts';
import { clamp, smoothstep } from '../../core/math.ts';
import type { ModelMaterials } from '../copies.ts';
import { CATALOG, objectModel, type ObjectKind } from '../objects/catalog.ts';
import type { ObjectModel } from '../objects/model.ts';
import type { Placement } from '../settlement.ts';
import type { Place } from '../reading.ts';
import type { ShownColony } from '../shown.ts';
import { SignRecord } from '../signs.ts';
import { starDirection, trueDirection } from '../sky.ts';
import type { Town } from '../town.ts';
import { atOnce, type Work } from '../work.ts';
import { BODY_WATTS, groundWarmth, HeatRecord, outsideAt, skinOf } from './heat.ts';
import type { Shape, TownWarmth, Warmth } from './heat.ts';
import { letsOut, liningOf, type Lining } from './lining.ts';
import { fillsOf, Tally, TONES } from './range.ts';
import { likeness, subjectOf, table, type Moment, type Sight } from './sight.ts';
import {
  HEAT_FRAGMENT,
  LOOKS,
  SUIT_PARTS,
  warmObjectFragment,
  warmTerrainFragment,
  warmVertex,
  type HeatLook,
} from './shaders.ts';
import {
  airNow,
  balanced,
  frostKelvin,
  GROUND_HOURS,
  GROUND_KINDS,
  GroundHeat,
  noonLight,
  skyKelvin,
  suitLoss,
  TAKES_IN,
  type AirNow,
} from './thermal.ts';

/** Height of clouds over land, in scale heights of the air (assumed). The picture draws them higher. */
const CLOUDS_AT = 0.25;
/** Pixels along the longer side of a good thermal camera. */
const SENSOR = 640;
/** Kelvin that one of its pixels errs by, as in data sheets, or this share of a wide range, up to a limit. */
const ERRS_KELVIN = 0.05;
const ERRS_SHARE = 1 / 240;
const ERRS_MOST = 0.3;
/** Kinds that are people in suits, and kinds as thin as cloth, which are as warm in front as behind. */
const SUITED = ['walker', 'sitter'] as const;
const THIN = ['solar-field', 'pennant'] as const;
/** Coarsest mesh that still has the lining of a room in the right place, in meters. */
const LINING_ERROR = 0.04;
/** Depth that counts for all of a building until its lining is measured, in meters. */
const USUAL_DEPTH = 0.3;

/** What the graphics card reads about one town. */
interface TownTables {
  uWarmth: DataTexture;
  uWarmRows: number;
  uHosts: DataTexture;
  uWarmGround: DataTexture;
  uWarmHalf: number;
  uAirNow: Vector4;
  uSkyDown: number;
  uGroundNow: Vector4;
  uShade: Vector3;
  uKinds: Vector4;
  uStarWatts: number;
}

/** Something that may fill a part of the picture: where it is, and which temperatures it has. */
interface Thing {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  parts: readonly Part[];
}

/** A share of a thing that is about so warm, and how far its temperatures spread, in kelvin. */
interface Part {
  kelvin: number;
  share: number;
  spread: number;
}

/** What the balance of a wall needs to know about the hour. See `balanced`. */
interface Hour {
  air: AirNow;
  ground: number;
  star: number;
  holds: number;
  meanKelvin: number;
}

interface Told {
  state: ColonyState;
  placements: readonly Placement[];
  key: string;
  /** How many linings were measured by then. */
  linings: number;
  tables: TownTables;
  things: Thing[];
  air: AirNow;
  ground: GroundNow;
}

/** What the range of the camera has to know about open ground. */
interface GroundNow {
  heat: GroundHeat;
  meanKelvin: number;
  openKelvin: number;
  clock: number;
  radius: number;
  people: number[];
}

function shapeOf({ kind, variant, scale }: Placement): Shape {
  const { windows, width, depth } = objectModel(kind, variant);
  const glass = windows.reduce((sum, one) => sum + one.width * one.height, 0) * scale * scale;
  return { glass, width: width * scale, depth: depth * scale };
}

function halfFloats(
  values: Float32Array,
  width: number,
  height: number,
  format: typeof RedFormat | typeof RGBAFormat,
): DataTexture {
  const halves = new Uint16Array(values.length);
  // Four times as fast here as `from`, which asks an iterator for each of up to 65,536 numbers.
  for (let i = 0; i < halves.length; i += 1) halves[i] = DataUtils.toHalfFloat(values[i]!);
  const texture = new DataTexture(halves, width, height, format, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function depthTexture(
  depths: Uint8Array,
  [x, y, z]: readonly [number, number, number],
): Data3DTexture {
  const texture = new Data3DTexture(depths, x, y, z);
  texture.format = RedFormat;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** What the shaders know about one design. */
interface Design {
  uniforms: {
    uLining: IUniform<Data3DTexture>;
    uLiningLow: IUniform<Vector3>;
    uLiningSize: IUniform<Vector3>;
    uSpread: IUniform<number>;
    uEarthen: IUniform<number>;
    uBothSides: IUniform<number>;
    uSuit: IUniform<Vector3>;
  };
  lining: Lining | null;
  isMeasured: boolean;
}

/** Everything about a world that no hour changes. */
interface World {
  ground: GroundHeat;
  days: DataTexture;
  frost: number;
}

export class HeatSight implements Sight {
  readonly over = HEAT_FRAGMENT;
  readonly pixels = SENSOR;
  readonly uniforms = {
    uSensor: { value: new Vector2(SENSOR, SENSOR) },
    uRange: { value: new Vector2(0, 1) },
    uTones: { value: halfFloats(new Float32Array(TONES + 1), TONES + 1, 1, RedFormat) },
    uGrain: { value: new Vector2(ERRS_KELVIN, 300) },
    uBeat: { value: 0 },
    uClouds: { value: new Vector3() },
    uLook: { value: LOOKS.white as number },
    uAirNow: { value: new Vector4() },
  };
  private readonly materials: ReadonlyMap<ObjectModel, ModelMaterials>;
  private readonly shared: Record<string, IUniform>;
  private readonly records = new WeakMap<ColonyState, HeatRecord>();
  private readonly worlds = new WeakMap<Place, World>();
  private readonly designs = new Map<ObjectModel, Design>();
  private measured = 0;
  private measuring = 0;
  private readonly workNow: () => Work | null;
  /** What each town was last told, and for which moment. */
  private readonly towns = new Map<Town, Told>();
  private readonly own: Record<string, IUniform> = {
    uWarmth: { value: null },
    uWarmRows: { value: 0 },
    uHosts: { value: null },
    uWarmGround: { value: null },
    uWarmHalf: { value: 1 },
    uAirNow: this.uniforms.uAirNow,
    uSkyDown: { value: 0 },
    uGroundNow: { value: new Vector4() },
    uShade: { value: new Vector3(0, 1, 0) },
    uKinds: { value: new Vector4() },
    uStarWatts: { value: 0 },
    uGroundDay: { value: null },
    uCloudTops: { value: new Vector4() },
  };
  private readonly nothing = depthTexture(
    Uint8Array.of(Math.round((USUAL_DEPTH / 2) * 255)),
    [1, 1, 1],
  );
  private readonly suit = new Vector2();
  private readonly ground = warmTerrainFragment();
  private readonly things = warmObjectFragment();

  /**
   * `materials` holds what draws the light of each object that has been drawn so far, and `shared` the
   * uniforms of all shaders. `workNow` tells where long work is done, if not at once.
   */
  constructor(
    materials: ReadonlyMap<ObjectModel, ModelMaterials>,
    shared: Record<string, IUniform>,
    workNow: () => Work | null = () => null,
  ) {
    this.workNow = workNow;
    this.materials = materials;
    this.shared = shared;
  }

  wear(look: string | undefined): void {
    this.uniforms.uLook.value = LOOKS[(look ?? 'white') as HeatLook] ?? LOOKS.white;
  }

  tell(colony: ShownColony, { place, day, clock }: Moment): void {
    const { town, state, plan } = colony;
    const placements = town.rows;
    this.measure(placements, state.structures);
    const storm = this.stormOver(place);
    const key = `${day.toFixed(1)} ${clock.toFixed(3)} ${storm.toFixed(2)}`;
    const told = this.towns.get(town);
    if (
      told?.state === state &&
      told.key === key &&
      told.placements === placements &&
      // The range of the camera follows once for all linings, and not after each of them.
      (told.linings === this.measured || this.measuring > 0)
    )
      return;
    let record = this.records.get(state);
    if (!record) {
      const signs = new SignRecord(state, plan.placements);
      record = new HeatRecord(state, place.facts, plan.placements, signs, shapeOf);
      this.records.set(state, record);
    }
    if (told) this.dispose(told);
    this.towns.set(town, {
      state,
      placements,
      key,
      linings: this.measured,
      ...this.answer(
        record.at(day, clock),
        state.structures,
        placements,
        { place, day, clock },
        storm,
      ),
    });
  }

  forget(town: Town): void {
    const told = this.towns.get(town);
    if (!told) return;
    this.dispose(told);
    this.towns.delete(town);
    if (this.towns.size > 0) return;
    // The graphics card gives back what no hour changes, too. It is sent again when the eye opens.
    for (const { uniforms } of this.designs.values()) uniforms.uLining.value.dispose();
    this.uniforms.uTones.value.dispose();
    (this.own.uGroundDay!.value as DataTexture | null)?.dispose();
  }

  private dispose({ tables: { uWarmth, uHosts, uWarmGround } }: Told): void {
    for (const texture of [uWarmth, uHosts, uWarmGround]) texture.dispose();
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
    if (subject === 'ground') return likeness(light, this.ground, this.own);
    const model = this.modelOf(light);
    return likeness(
      light,
      this.things,
      { ...this.own, ...(model ? this.designOf(model) : this.newDesign()).uniforms },
      warmVertex(light.vertexShader),
    );
  }

  private modelOf(material: RawShaderMaterial): ObjectModel | null {
    for (const [model, own] of this.materials)
      if (Object.values(own).includes(material)) return model;
    return null;
  }

  private newDesign(): Design {
    return {
      uniforms: {
        uLining: { value: this.nothing },
        uLiningLow: { value: new Vector3() },
        uLiningSize: { value: new Vector3(1, 1, 1) },
        uSpread: { value: 1 / letsOut(USUAL_DEPTH) },
        uEarthen: { value: 0 },
        uBothSides: { value: 0 },
        uSuit: { value: new Vector3() },
      },
      lining: null,
      isMeasured: false,
    };
  }

  private designOf(model: ObjectModel): Design {
    let design = this.designs.get(model);
    if (design) return design;
    design = this.newDesign();
    this.designs.set(model, design);
    const isOne = (kinds: readonly ObjectKind[]): boolean =>
      kinds.some((kind) =>
        Array.from({ length: CATALOG[kind].variants }, (_, i) => objectModel(kind, i)).includes(
          model,
        ),
      );
    if (isOne(THIN)) design.uniforms.uBothSides.value = 1;
    if (isOne(SUITED)) design.uniforms.uSuit.value.set(this.suit.x, this.suit.y, model.height);
    return design;
  }

  /** Whether some lining is still measured, or was since anybody was told. */
  get isUnfinished(): boolean {
    const { measured, measuring } = this;
    return measuring > 0 || [...this.towns.values()].some(({ linings }) => linings !== measured);
  }

  /** Measures the linings of designs that are new here: between pictures, or at once in a tool. */
  private measure(placements: readonly Placement[], structures: readonly Structure[]): void {
    const work = this.workNow();
    for (const { kind, variant, structure } of placements) {
      if (structure === null) continue;
      const model = objectModel(kind, variant);
      const design = this.designOf(model);
      if (design.isMeasured) continue;
      const level = model.levels.find(({ error }) => error >= LINING_ERROR) ?? model.levels.at(-1);
      if (!level?.mesh) {
        level?.request();
        continue;
      }
      design.isMeasured = true;
      // The last lamp hangs over the front door, unless all belong to one hall.
      const rooms = new Set(model.lamps.map(({ room }) => room));
      const porch = model.outside ?? model.lamps.at(-1)?.room ?? null;
      const does = liningOf(level.mesh.geometry, rooms.size > 1 ? porch : null);
      const skin = skinOf(structures[structure]!.kind);
      if (!work) {
        this.line(design, atOnce(does), skin);
        continue;
      }
      this.measuring += 1;
      const { done } = work.add({ name: 'the lining of a design', rank: 'now', does });
      void done
        .then((lining) => this.line(design, lining, skin))
        .finally(() => (this.measuring -= 1));
    }
  }

  /** Lets a design give off its heat where its lining lies close to the skin. */
  private line(design: Design, lining: Lining | null, skin: number): void {
    if (!lining) return;
    design.lining = lining;
    const { uniforms } = design;
    uniforms.uLining.value = depthTexture(lining.depths, lining.cells);
    // Texels lie in the middle of their cells, and the space ends at the outer ones.
    const cell = lining.size.map((size, axis) => size / (lining.cells[axis]! - 1));
    uniforms.uLiningLow.value.fromArray(lining.low.map((low, axis) => low - cell[axis]! / 2));
    uniforms.uLiningSize.value.fromArray(lining.size.map((size, axis) => size + cell[axis]!));
    uniforms.uSpread.value = skin / lining.letsOutAll;
    uniforms.uEarthen.value = lining.isEarthen ? 1 : 0;
    this.measured += 1;
  }

  /** Optical depth of what a storm has brought into the air, for visible light. */
  private stormOver({ world: { look } }: Place): number {
    const { uHaze, uHazeHeight } = this.shared;
    if (!uHaze || !uHazeHeight) return 0;
    const now = (uHaze.value as Vector3).y * (uHazeHeight.value as number);
    return Math.max(0, now - look.haze.extinction[1] * look.haze.scaleHeight);
  }

  private worldOf(place: Place, groundWind: number): World {
    let world = this.worlds.get(place);
    if (world) return world;
    const { planet, facts } = place;
    const starAt = (clock: number): [number, number, number] | null =>
      facts.star ? trueDirection(planet.parameters, facts, clock).toArray() : null;
    const ground = new GroundHeat(
      facts,
      place.world.surface.footing,
      groundWind,
      noonLight(facts),
      starAt,
    );
    const days = halfFloats(ground.table, GROUND_HOURS, GROUND_KINDS, RGBAFormat);
    days.wrapS = RepeatWrapping;
    world = { ground, days, frost: frostKelvin(facts) };
    this.worlds.set(place, world);
    return world;
  }

  private answer(
    warmth: TownWarmth,
    structures: readonly Structure[],
    placements: readonly Placement[],
    { place, day, clock }: Moment,
    storm: number,
  ): Pick<Told, 'tables' | 'things' | 'air' | 'ground'> {
    const { facts, planet, world } = place;
    const { cloud, radius } = world.look;
    const { cloudOpticalDepth } = planet.parameters;
    const clouds = {
      coverage: cloud.coverage,
      opticalDepth: cloudOpticalDepth,
      baseKilometers: CLOUDS_AT * facts.scaleHeightKilometers,
    };
    const air = airNow(facts, warmth.outside, clouds, storm);
    const mean = outsideAt(facts, day, null).temperatureKelvin;
    const { ground, days, frost } = this.worldOf(place, air.groundWind);
    this.own.uGroundDay!.value = days;
    const closes = 1 - Math.exp(-0.5 * cloudOpticalDepth);
    this.uniforms.uClouds.value.set(
      cloud.coverage > 0 ? closes : 0,
      air.cloudKelvin ** 4,
      cloud.base,
    );
    (this.own.uCloudTops!.value as Vector4).set(
      facts.lapseRate / 1000,
      air.cloudKelvin,
      closes,
      cloud.coverage > 0 ? cloud.top : 0,
    );
    const { cloth, radiator } = suitLoss(BODY_WATTS, facts.site.suit === 'pressure');
    this.suit.set(cloth, radiator);
    for (const { uniforms } of this.designs.values())
      if (uniforms.uSuit.value.z > 0) uniforms.uSuit.value.setX(cloth).setY(radiator);

    const sine = facts.star ? starDirection(planet.parameters, facts, clock).y : -1;
    // A low star shines through more air.
    const starWatts = sine > 0 ? noonLight(facts) * 0.75 ** (1 / Math.max(sine, 0.03) - 1) : 0;
    const openKelvin = Math.max(frost, mean + ground.level(1, clock));
    const holds = ground.heavyHolds();

    const rows = new Float32Array(Math.max(1, warmth.rows.length) * 4);
    warmth.rows.forEach(({ wall, paneLets, roomKelvin, radiatorKelvin }, i) =>
      rows.set([wall, paneLets, roomKelvin, radiatorKelvin], i * 4),
    );
    const hosts = placements.flatMap(({ host }) => (host === undefined ? [] : [host]));
    const { half, size, values } = groundWarmth(warmth);
    const star = TAKES_IN * starWatts;
    const hour: Hour = { air, ground: openKelvin, star, holds, meanKelvin: mean };
    const known = new Map<string, readonly Part[]>();
    const things = placements.flatMap((placement, i): Thing[] => {
      const { kind, variant, structure, x, y, z, scale } = placement;
      if (structure === null || i >= warmth.rows.length) return [];
      const model = objectModel(kind, variant);
      const one = warmth.rows[i]!;
      const name = `${kind}/${variant} ${one.wall.toFixed(2)} ${one.roomKelvin.toFixed(1)}`;
      let parts = known.get(name);
      if (!parts) {
        const { lining } = this.designOf(model);
        const skin = skinOf(structures[structure]!.kind);
        parts = partsOf(one, { glass: shapeOf(placement).glass, lining, skin }, hour);
        known.set(name, parts);
      }
      const width = Math.max(model.width, model.depth) * scale;
      const height = model.height * scale;
      return [{ x, y: y + height / 2, z, width, height, parts }];
    });
    const suited = (share: number): number =>
      balanced({ up: 0, open: 0.7, gets: cloth * share }, air, openKelvin);
    const people = [SUIT_PARTS.trunk, SUIT_PARTS.limbs, SUIT_PARTS.joints, SUIT_PARTS.visor].map(
      suited,
    );
    return {
      tables: {
        uWarmth: table(rows, 4),
        uWarmRows: warmth.rows.length,
        uHosts: table(Float32Array.from(hosts.length > 0 ? hosts : [0]), 1),
        uWarmGround: halfFloats(values, size, size, RedFormat),
        uWarmHalf: half,
        uAirNow: new Vector4(air.kelvin, air.wallWind, air.groundWind, air.depth),
        uSkyDown: air.sky,
        uGroundNow: new Vector4(
          mean,
          frost,
          ground.hiddenWarms(air, facts.site.nightHours),
          openKelvin,
        ),
        uShade: new Vector3(...ground.shade(sine)),
        uKinds: new Vector4(ground.rock, ground.rockPerMeter, holds, clock),
        uStarWatts: starWatts,
      },
      things,
      air,
      ground: { heat: ground, meanKelvin: mean, openKelvin, clock, radius, people },
    };
  }

  /** Sets the range of the camera to what stands before it. */
  aim(camera: PerspectiveCamera, pixelsWide: number, pixelsHigh: number): void {
    this.uniforms.uSensor.value.set(pixelsWide, pixelsHigh);
    this.uniforms.uBeat.value = (this.uniforms.uBeat.value + 1) % 64;
    const tally = new Tally();
    let around = 300;
    for (const told of this.towns.values()) {
      count(tally, told, camera);
      around = told.ground.openKelvin;
    }
    const { low, high, tones } = tally.curve();
    this.uniforms.uRange.value.set(low, high);
    const texture = this.uniforms.uTones.value;
    tones.forEach(
      (tone, i) => ((texture.image.data as Uint16Array)[i] = DataUtils.toHalfFloat(tone)),
    );
    texture.needsUpdate = true;
    const errs = clamp((high - low) * ERRS_SHARE, ERRS_KELVIN, ERRS_MOST);
    this.uniforms.uGrain.value.set(errs, around);
  }
}

/** The temperatures of a building, as they fill its part of the picture. */
function partsOf(
  { wall, paneLets, roomKelvin, radiatorKelvin }: Warmth,
  { glass, lining, skin }: { glass: number; lining: Lining | null; skin: number },
  { air, ground, star, holds, meanKelvin }: Hour,
): Part[] {
  if (radiatorKelvin > 0)
    return [
      { kelvin: 0.96 * radiatorKelvin, share: 0.5, spread: 0.05 * radiatorKelvin },
      { kelvin: ground, share: 0.5, spread: 1 },
    ];
  const parts: Part[] = [];
  const mean = Math.max(0, wall) * (lining ? skin / lining.area : 1);
  // Walls in the shade and in the light, and a roof.
  for (const [up, share, lit] of [
    [0, 0.4, 0],
    [0, 0.3, 0.5],
    [0.8, 0.3, 0.7],
  ] as const) {
    const heavy = lining?.isEarthen ? { holds, heldKelvin: meanKelvin } : {};
    const kelvins = (lining?.spread ?? [1]).map((times) =>
      balanced({ up, open: 0.8, gets: mean * times + lit * star, ...heavy }, air, ground),
    );
    // Between those that are known lie all others.
    kelvins.forEach((kelvin, i) => {
      const next = kelvins[i + 1] ?? kelvin;
      const before = kelvins[i - 1] ?? kelvin;
      const spread = Math.max(0.003 * kelvin, (next - before) / 3);
      parts.push({ kelvin, share: share / kelvins.length, spread });
    });
  }
  if (glass > 0) {
    const gets = paneLets > 0 ? 0 : wall;
    const pane = { up: 0, open: 1, gets, holds: paneLets, heldKelvin: roomKelvin };
    const kelvin = balanced(pane, air, ground);
    parts.push({ kelvin, share: Math.min(0.4, glass / 40), spread: 0.006 * kelvin });
  }
  return parts;
}

/** Rows and columns of sight lines that ask what is sky and what is ground. */
const LINES = { across: 3, up: 11 };
/** Most of a picture that buildings are thought to fill, because they hide each other. */
const MOST_BUILT = 0.5;

/** Cameras give more grays to what has many details than to an even sky, so buildings count more. */
const DETAILED = 1.5;

/** Counts which temperatures lie before a camera, by what is known of the scene. */
function count(tally: Tally, { things, air, ground }: Told, camera: PerspectiveCamera): void {
  const { heat, meanKelvin, clock, radius, people } = ground;
  const p = camera.projectionMatrix.elements;
  const height = Math.max(
    0,
    Math.hypot(camera.position.x, camera.position.y + radius, camera.position.z) - radius,
  );
  const dip = Math.sqrt(1 - (radius / (radius + height)) ** 2);

  const at = new Vector4();
  let built = 0;
  let largest = 0;
  const seen = things.map(({ x, y, z, width, height: tall, parts }) => {
    at.set(x, y, z, 1).applyMatrix4(camera.matrixWorldInverse);
    const meters = Math.hypot(at.x, at.y, at.z);
    at.applyMatrix4(camera.projectionMatrix);
    const share = fillsOf(at, meters, [width * p[0]!, tall * p[5]!]);
    built += share;
    largest = Math.max(largest, share);
    return { share, parts };
  });
  const fills = Math.max(MOST_BUILT * (1 - Math.exp(-built / MOST_BUILT)), 0.98 * largest);
  if (built > 0)
    for (const { share, parts } of seen)
      if (share > 1e-6)
        for (const part of parts)
          tally.add(part.kelvin, (share / built) * fills * part.share * DETAILED, part.spread);

  const way = new Vector3();
  const up = new Vector3(
    camera.position.x,
    camera.position.y + radius,
    camera.position.z,
  ).normalize();
  const half = 1 / (p[5]! * LINES.up);
  const each = (1 - fills) / (LINES.across * LINES.up);
  let land = 0;
  for (let i = 0; i < LINES.across; i += 1)
    for (let k = 0; k < LINES.up; k += 1) {
      const [x, y] = [((i + 0.5) / LINES.across) * 2 - 1, ((k + 0.5) / LINES.up) * 2 - 1];
      way.set((x + p[8]!) / p[0]!, (y + p[9]!) / p[5]!, -1).normalize();
      const sine = way.transformDirection(camera.matrixWorld).dot(up);
      const share = smoothstep(-half, half, sine + dip);
      land += each * (1 - share);
      if (share <= 0) continue;
      const clear = skyKelvin(air, Math.max(0, sine));
      // The weather leaves a gap over the town, and only small clouds drift through it.
      const closed = 0.3 * air.clouds;
      tally.add(clear, each * share * (1 - closed), 0.01 * clear);
      tally.add(Math.max(clear, air.cloudKelvin), each * share * closed, 0.01 * clear);
    }
  // From space, one sees all hours of the day at once.
  const outside = smoothstep(0.02, 0.5, height / radius);
  for (const [slow, part] of [
    [0.6, 0.3],
    [1, 0.4],
    [1.6, 0.2],
    [heat.rock, 0.1],
  ] as const)
    for (const [hour, share] of outside > 0
      ? [[clock, 1 - outside], ...[0.1, 0.3, 0.5, 0.7, 0.9].map((one) => [one, outside / 5])]
      : [[clock, 1]]) {
      const kelvin = meanKelvin + heat.level(slow, hour!);
      tally.add(kelvin, land * part * share!, 0.006 * kelvin);
    }
  for (const kelvin of people) tally.add(kelvin, 0.002, 0.005 * kelvin);
}
