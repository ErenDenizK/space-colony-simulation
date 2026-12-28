/** The eye for the ground: brings the answers of `ground.ts` to the shaders. */

import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
  RGFormat,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
  type IUniform,
  type RawShaderMaterial,
  type Texture,
} from 'three';
import type { ShownColony } from '../shown.ts';
import type { WorldData } from '../world.ts';
import { groundMakeup, STEPS, type GroundMakeup } from './ground.ts';
import { groundFragment, GROUND_OVER_FRAGMENT, thingFragment } from './ground-shaders.ts';
import { likeness, subjectOf, type Moment, type Sight } from './sight.ts';

/** Open water, deep and dark, in the same family as ice. Methane is as dark and has no hue. */
const WATER = new Vector4(0.005, 0.024, 0.041, 1);
const METHANE = new Vector4(0.013, 0.013, 0.014, 0);

function makeupTexture({ ice, frozenAir }: GroundMakeup): DataTexture {
  // Half as long as usual, because the cards of many tablets cannot blend between longer numbers.
  const data = new Uint16Array(STEPS * 2);
  for (let i = 0; i < STEPS; i += 1)
    data.set([DataUtils.toHalfFloat(ice[i]!), DataUtils.toHalfFloat(frozenAir[i]!)], i * 2);
  const texture = new DataTexture(data, STEPS, 1, RGFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The layers of rock with nothing left of their colors but how well each one holds. */
function hardnessOf(strata: DataTexture): DataTexture {
  const data = Uint8Array.from(strata.image.data as Uint8Array, (value, i) =>
    i % 4 === 3 ? value : i % 4 === 0 ? 255 : 0,
  );
  const { width, height } = strata.image;
  const texture = new DataTexture(data, width, height, RGBAFormat);
  texture.wrapS = strata.wrapS;
  texture.wrapT = strata.wrapT;
  texture.minFilter = strata.minFilter;
  texture.magFilter = strata.magFilter;
  texture.generateMipmaps = strata.generateMipmaps;
  texture.needsUpdate = true;
  return texture;
}

export class GroundSight implements Sight {
  readonly over = GROUND_OVER_FRAGMENT;
  readonly uniforms = { uDeck: { value: new Vector2() } };
  /** The world that the numbers belong to, held loosely: an eye must not keep an old world alive. */
  private world: WeakRef<WorldData> | null = null;
  /** The layers of the living picture that the hardness was read from. */
  private strata: Texture | null = null;
  private living: Record<string, IUniform> | null = null;
  private readonly ground = groundFragment();
  private readonly things = thingFragment();
  /** Shares of bedrock, loose ground, and frost, in place of the colors of the ordinary picture. */
  private readonly own = {
    uPlain: { value: new Vector3(0, 1, 0) },
    uPatch: { value: new Vector3() },
    uFrostColor: { value: new Vector3(0, 0, 1) },
    uRubble: { value: new Vector3(1, 0, 0) },
    uSand: { value: new Vector4(0, 1, 0, 0) },
    uStrata: { value: null as DataTexture | null },
    uSeam: { value: new Vector4(0, 1, 0, 0) },
    uDuneShade: { value: 0.3 },
    uMakeup: { value: null as DataTexture | null },
    uTownMakeup: { value: new Vector4() },
    uLiquid: { value: new Vector4() },
    uLocked: { value: 0 },
  };

  tell(_colony: ShownColony, moment: Moment): void {
    this.look(moment);
  }

  /** The ground is there before anybody lands. */
  look({ place }: Moment): void {
    if (this.world?.deref() === place.world) return;
    this.world = new WeakRef(place.world);
    const { look } = place.world;
    const makeup = groundMakeup(place.planet.parameters, place.facts, look);
    const { own } = this;
    own.uPatch.value.set(makeup.basinRock, 1 - makeup.basinRock, 0);
    own.uSeam.value.w = look.landforms.plates;
    own.uMakeup.value?.dispose();
    own.uMakeup.value = makeupTexture(makeup);
    own.uTownMakeup.value.set(
      makeup.iceAtTown,
      makeup.hasRock ? 1 : 0,
      makeup.isIceBelow ? 1 : 0,
      0,
    );
    own.uLocked.value = place.planet.parameters.tidallyLocked ? 1 : 0;
    this.uniforms.uDeck.value.set(look.cloudWorld ? 1 : 0, makeup.droplets);
    own.uLiquid.value.copy(look.sea.kind === 'methane' ? METHANE : WATER);
  }

  /** The ground is the same whoever lives on it. */
  forget(): void {}

  hold(): boolean {
    const strata = (this.living?.uStrata?.value ?? null) as DataTexture | null;
    if (!this.world || !strata) return false;
    if (strata !== this.strata) {
      this.strata = strata;
      this.own.uStrata.value?.dispose();
      this.own.uStrata.value = hardnessOf(strata);
    }
    return true;
  }

  /**
   * Things are drawn as well, as holes. Whatever they cover is left to the finished picture, and only
   * the same test of depth as there can tell where a low roof ends and the ground begins.
   */
  materialFor(light: RawShaderMaterial): RawShaderMaterial | null {
    const subject = subjectOf(light);
    if (subject === 'ground') {
      this.living = light.uniforms;
      return likeness(light, this.ground, this.own);
    }
    if (subject !== 'thing') return null;
    const hole = likeness(light, this.things, this.own);
    if (light.transparent) hole.blendSrc = ZeroFactor;
    return hole;
  }
}
