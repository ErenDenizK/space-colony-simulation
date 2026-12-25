/** Draws the field and the rays around a planet into the finished picture. */

import {
  AddEquation,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  GLSL3,
  Mesh,
  OneFactor,
  RawShaderMaterial,
  Scene,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type IUniform,
  type WebGLRenderer,
} from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import type { Unseen } from '../core/planet/unseen.ts';
import type { Look } from './look.ts';
import { STRAND_FRAGMENT, STRAND_VERTEX } from './shaders/unseen.ts';
import {
  fieldLines,
  raysOverGlobe,
  raysOverTown,
  starWind,
  windLight,
  type Globe,
} from './strands.ts';
import { directionFromSite } from './terrain.ts';
import { terrainOf, type WorldData } from './world.ts';

const DOSES = 16;
/** The field turns with the hour. Its lines are drawn anew when it has turned by a quarter degree. */
const SAME_STAR = Math.cos((0.25 * Math.PI) / 180);

export function unseenUniforms(): Record<string, IUniform> {
  return {
    uImage: { value: null },
    uAxis: { value: new Vector3(0, 1, 0) },
    uField: { value: new Vector4() },
    uCurtain: { value: new Vector2() },
    uDoses: { value: new Array<number>(DOSES).fill(1) },
    uDoseStep: { value: 1000 },
  };
}

/** The picture's air is far shallower than real air, so heights are counted in its own measure. */
function shareAt(unseen: Unseen, look: Look, height: number): number {
  const kilometers = (height / look.gas.scaleHeight) * look.scaleHeightKilometers;
  return clamp(unseen.doseAt(kilometers) / unseen.doseInSpace, 0, 1);
}

/**
 * How much of the picture belongs to the rays between the stars. A strong wind, held off by a
 * field, is the greater event, and two stories in one picture are none.
 */
function raysMatter({ standoffRadii, windPressure }: Unseen): number {
  if ((standoffRadii ?? 0) <= 1) return 1;
  return smoothstep(0.35, 0.9, 1 - windLight(windPressure));
}

export function showUnseen(uniforms: Record<string, IUniform>, unseen: Unseen, look: Look): void {
  const { field, axis, windPressure, standoffRadii } = unseen;
  (uniforms.uAxis!.value as Vector3).set(...axis);
  const edge = standoffRadii ?? 0;
  // Auroras get their light from the wind. A stronger one feeds them more.
  const aurora =
    edge > 1 ? clamp(0.75 + 0.2 * Math.log10(Math.max(windPressure, 1e-3)), 0.4, 1) : 0;
  (uniforms.uField!.value as Vector4).set(field, edge, aurora, raysMatter(unseen));
  const airRadii = look.airTop / look.radius;
  (uniforms.uCurtain!.value as Vector2).set(airRadii * 0.35, airRadii * 0.9);
  const top = look.airTop * 1.3;
  uniforms.uDoseStep!.value = top / (DOSES - 1);
  uniforms.uDoses!.value = Array.from({ length: DOSES }, (_, i) =>
    shareAt(unseen, look, (i / (DOSES - 1)) * top),
  );
}

type Sort = 'raysTown' | 'raysGlobe' | 'fieldTown' | 'fieldGlobe' | 'wind';

/** The lines of light, made once for each planet and drawn over the picture. */
export class Strands {
  private readonly scene = new Scene();
  private readonly meshes: Record<Sort, Mesh<BufferGeometry, RawShaderMaterial>>;
  private of: { unseen: Unseen; world: WorldData; globe: Globe } | null = null;
  private readonly star = new Vector3();

  constructor(shared: Record<string, IUniform>) {
    const make = (): Mesh<BufferGeometry, RawShaderMaterial> => {
      const material = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: STRAND_VERTEX,
        fragmentShader: STRAND_FRAGMENT,
        uniforms: {
          ...shared,
          uShare: { value: 1 },
          uNearest: { value: 0 },
          uSink: { value: 0 },
        },
        depthTest: false,
        depthWrite: false,
        side: DoubleSide,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
      });
      const mesh = new Mesh(new BufferGeometry(), material);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    };
    this.meshes = {
      raysTown: make(),
      raysGlobe: make(),
      fieldTown: make(),
      fieldGlobe: make(),
      wind: make(),
    };
  }

  /** `above` is 0 for an eye in the settlement and 1 for an eye that sees the whole planet. */
  draw(
    renderer: WebGLRenderer,
    camera: Camera,
    unseen: Unseen,
    world: WorldData,
    star: Vector3,
    above: number,
  ): void {
    const fresh = this.of?.unseen !== unseen || this.of.world !== world;
    if (fresh) this.prepare(unseen, world);
    const { globe } = this.of!;
    if (fresh || this.star.dot(star) < SAME_STAR) {
      this.star.copy(star);
      this.replace('fieldTown', fieldLines(unseen, globe, star, 'town'));
      this.replace('fieldGlobe', fieldLines(unseen, globe, star, 'space'));
      this.replace('wind', starWind(unseen, globe, star));
    }
    const rays = raysMatter(unseen);
    this.show('raysTown', rays * (1 - above), 0);
    this.show('raysGlobe', rays * above, globe.radius * 0.25);
    this.show('fieldTown', 1 - above, 0);
    // A line right in front of the eye would only be a smear.
    this.show('fieldGlobe', above, globe.radius * 0.6);
    this.show('wind', 1, globe.radius * above);
    // Low over the horizon, the wind far outside would look as if it came down there.
    this.meshes.wind.material.uniforms.uSink!.value = 1 - above;
    renderer.render(this.scene, camera);
  }

  private show(sort: Sort, share: number, nearest: number): void {
    const { material } = this.meshes[sort];
    material.uniforms.uShare!.value = share;
    material.uniforms.uNearest!.value = nearest;
    this.meshes[sort].visible = share > 0.01;
  }

  private prepare(unseen: Unseen, world: WorldData): void {
    const { look, frame } = world;
    const terrain = look.cloudWorld ? null : terrainOf(world);
    const globe: Globe = {
      radius: look.radius,
      distance: frame.distance,
      airTop: look.airTop,
      shareAt: (height) => shareAt(unseen, look, height),
      groundIn: ({ x, y, z }) => {
        const far = frame.distance;
        const direction = directionFromSite(frame, x * far, (y - 1) * far, z * far);
        return terrain?.sample(direction, 1 + Math.hypot(x, z) * far * 0.01).height ?? 0;
      },
    };
    this.of = { unseen, world, globe };
    this.replace('raysTown', raysOverTown(unseen, globe));
    this.replace('raysGlobe', raysOverGlobe(unseen, globe));
  }

  private replace(sort: Sort, geometry: BufferGeometry): void {
    this.meshes[sort].geometry.dispose();
    this.meshes[sort].geometry = geometry;
  }
}
