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
  raysTurned,
  starWind,
  windLight,
  type Globe,
} from './strands.ts';
import { directionFromSite } from './terrain.ts';
import type { Town } from './town.ts';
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
  return smoothstep(0.35, 0.8, 1 - windLight(windPressure));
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

type Sort =
  'raysTown' | 'raysGlobe' | 'raysTurned' | 'fieldTown' | 'fieldGlobe' | 'windTown' | 'windGlobe';

/** What has to be made anew when the star has moved. */
const TURNING: readonly Sort[] = ['fieldTown', 'fieldGlobe', 'windTown', 'windGlobe'];

/** The lines of light, made once for each planet and drawn over the picture. */
export class Strands {
  private readonly scene = new Scene();
  private readonly meshes: Record<Sort, Mesh<BufferGeometry, RawShaderMaterial>>;
  private of: { unseen: Unseen; world: WorldData; globe: Globe } | null = null;
  private readonly star = new Vector3();
  private readonly made = new Set<Sort>();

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
          uFront: { value: 0 },
          uThick: { value: 0 },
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
      raysTurned: make(),
      fieldTown: make(),
      fieldGlobe: make(),
      windTown: make(),
      windGlobe: make(),
    };
  }

  /** `above` is 0 for an eye in the settlement and 1 for an eye that sees the whole planet. */
  draw(
    renderer: WebGLRenderer,
    camera: Camera,
    unseen: Unseen,
    world: WorldData,
    town: Town,
    star: Vector3,
    above: number,
  ): void {
    if (this.of?.unseen !== unseen || this.of.world !== world) this.prepare(unseen, world);
    if (this.star.dot(star) < SAME_STAR) {
      this.star.copy(star);
      for (const sort of TURNING) this.made.delete(sort);
    }
    const { globe } = this.of!;
    const rays = raysMatter(unseen);
    this.show('raysTown', rays * (1 - above), 0, () => raysOverTown(unseen, globe, town.homes()));
    this.show('raysGlobe', rays * above, globe.radius * 0.6, () => raysOverGlobe(unseen, globe));
    const globeRays = this.meshes.raysGlobe.material.uniforms;
    globeRays.uFront!.value = above;
    globeRays.uThick!.value = (1 - globe.shareAt(0)) * above;
    this.show('raysTurned', rays * above, globe.radius * 0.6, () => raysTurned(unseen, globe));
    this.meshes.raysTurned.material.uniforms.uThick!.value = 1;
    // From space, a line right in front of the eye would only be a smear.
    const make = (from: 'space' | 'town') => ({
      field: () => fieldLines(unseen, globe, star, from),
      wind: () => starWind(unseen, globe, star, from),
    });
    this.show('fieldTown', 1 - above, 0, make('town').field);
    // Where the rays are the event, the field stands back behind them.
    this.show('fieldGlobe', above * (1 - 0.35 * rays), globe.radius * 0.6, make('space').field);
    this.show('windTown', 1 - above, 0, make('town').wind);
    this.show('windGlobe', above, globe.radius, make('space').wind);
    // Low over the horizon, the wind far outside would look as if it came down there.
    this.meshes.windTown.material.uniforms.uSink!.value = 1;
    renderer.render(this.scene, camera);
  }

  /** Lines are made only once somebody sees them. */
  private show(sort: Sort, share: number, nearest: number, make: () => BufferGeometry): void {
    const mesh = this.meshes[sort];
    mesh.visible = share > 0.01;
    if (!mesh.visible) return;
    mesh.material.uniforms.uShare!.value = share;
    mesh.material.uniforms.uNearest!.value = nearest;
    if (this.made.has(sort)) return;
    mesh.geometry.dispose();
    mesh.geometry = make();
    this.made.add(sort);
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
    this.made.clear();
  }
}
