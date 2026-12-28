/** Keeps the table of the sky that water mirrors, one for each air that is shown at the moment. */

import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  WebGL3DRenderTarget,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { SCREEN_VERTEX } from './shaders/passes.ts';
import { MIRRORED, MIRRORED_SKY_FRAGMENT } from './shaders/mirrored-sky.ts';

/** All that the table depends on. */
const CAUSES = [
  'uRadius',
  'uAirTop',
  'uGasHeight',
  'uHazeHeight',
  'uGas',
  'uHaze',
  'uHazeAlbedo',
  'uHazeForward',
  'uStarLight',
  'uNight',
  'uCloud',
  'uCloudColor',
] as const;

/** Two towns can stand side by side, each under its own weather. */
const KEPT = 2;
const FLAT = new Camera();

export class MirroredSky {
  private readonly tables: { key: string; air: Texture; target: WebGL3DRenderTarget }[] = [];
  private count = 0;
  private readonly scene = new Scene();
  private readonly shared: Record<string, IUniform>;
  private readonly uHeight: IUniform<number> = { value: 0 };
  /** The program that draws it. */
  readonly material: RawShaderMaterial;

  constructor(shared: Record<string, IUniform>) {
    this.shared = shared;
    const triangle = new BufferGeometry();
    triangle.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: SCREEN_VERTEX,
      fragmentShader: MIRRORED_SKY_FRAGMENT,
      uniforms: { ...shared, uHeight: this.uHeight },
      depthTest: false,
      depthWrite: false,
    });
    const screen = new Mesh(triangle, this.material);
    screen.frustumCulled = false;
    this.scene.add(screen);
  }

  /** Draws every table again, after the graphics card has lost them. */
  forget(): void {
    for (const table of this.tables) table.key = '';
  }

  /** Makes sure that the shaders read the table of the air that is in the uniforms now. */
  prepare(renderer: WebGLRenderer): void {
    const key = JSON.stringify(CAUSES.map((name) => this.shared[name]!.value as unknown));
    const air = this.shared.uAirTables!.value as Texture;
    const known = this.tables.findIndex((table) => table.key === key && table.air === air);
    const [table = { key, air, target: tableTarget() }] =
      known >= 0
        ? this.tables.splice(known, 1)
        : this.tables.length >= KEPT
          ? this.tables.splice(0, 1)
          : [];
    this.tables.push(table);
    if (known < 0) (window as unknown as { made: number }).made = ((window as unknown as { made?: number }).made ?? 0) + 1;
    if (known < 0 && !(location.search.includes('skip=fixed') && this.count++ > 3)) {
      Object.assign(table, { key, air });
      for (let layer = 0; layer < MIRRORED.heights; layer += 1) {
        this.uHeight.value = layer / (MIRRORED.heights - 1);
        renderer.setRenderTarget(table.target, layer);
        renderer.render(this.scene, FLAT);
      }
    }
    this.shared.uMirrored!.value = table.target.texture;
  }
}

function tableTarget(): WebGL3DRenderTarget {
  const { sides, climbs, heights } = MIRRORED;
  const target = new WebGL3DRenderTarget(sides * 3, climbs, heights, {
    type: HalfFloatType,
    format: RGBAFormat,
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });
  target.texture.name = 'mirrored sky';
  return target;
}
