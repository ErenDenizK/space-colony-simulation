import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { BuildContext, ColonyObject, ObjectDefinition, ParameterValues } from '../contract';
import { createRandom, hashText } from '../kit/random';
import { SurfaceKit } from '../kit/surfaces';

const BACKDROP = 0xb9b6ae;

/**
 * A gray room with one lamp, quick enough to draw a film without a graphics card. It says nothing
 * about the world, so whoever can still tell the world has seen it in the walk or in the house.
 */
export class Studio {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 1, 0.05, 900);
  readonly renderer: WebGLRenderer;
  readonly surfaces: SurfaceKit;
  private readonly sun = new DirectionalLight(0xfff2e0, 2.7);

  constructor(canvas: HTMLCanvasElement, width: number, height: number) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.camera.aspect = width / height;
    this.scene.background = new Color(BACKDROP);
    this.scene.add(new HemisphereLight(0xf4f3f0, 0x9d968a, 2.1), this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.02;
    this.look([0, 1.4, 6], [0, 0.9, 0], 30, 5);

    const ground = new MeshStandardMaterial({ color: 0x9c978d, roughness: 1 });
    this.surfaces = new SurfaceKit(
      { worldDust: { value: new Color(0x9c978d) }, worldDustiness: { value: 0.6 } },
      ground,
    );
    const floor = new Mesh(new PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), ground);
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  /** Points the camera, and spreads the shadow over a circle around the target. */
  look(
    from: [number, number, number],
    to: [number, number, number],
    fovDegrees: number,
    shadowRadiusMeters: number,
  ): void {
    this.camera.position.set(...from);
    this.camera.fov = fovDegrees;
    this.camera.lookAt(...to);
    this.camera.updateProjectionMatrix();
    const target = new Vector3(...to);
    const away = this.camera.position.distanceTo(target);
    this.scene.fog = new Fog(BACKDROP, away * 2, away * 9);
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).add(new Vector3(-14, 22, 16));
    const { camera } = this.sun.shadow;
    camera.left = camera.bottom = -shadowRadiusMeters;
    camera.right = camera.top = shadowRadiusMeters;
    camera.far = 80;
    camera.updateProjectionMatrix();
  }

  /** Builds a design and stands it in the room. Move its `root` as you like. */
  async place(
    definition: ObjectDefinition,
    values: ParameterValues = {},
    options: { seed?: number; footing?: BuildContext['footing']; nightness?: number } = {},
  ): Promise<ColonyObject> {
    const { seed = 1, footing = 'soil', nightness = 0 } = options;
    const initial = Object.fromEntries(
      Object.entries(definition.parameters ?? {}).map(([key, value]) => [key, value.initial]),
    );
    const random = createRandom(hashText(definition.id) ^ Math.imul(seed, 0x9e3779b1));
    const built = await definition.build(
      { surfaces: this.surfaces, random, nightness, footing },
      { ...initial, ...values },
    );
    this.scene.add(built.root);
    return built;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
