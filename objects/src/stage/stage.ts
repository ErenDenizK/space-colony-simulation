import {
  BasicShadowMap,
  type BufferGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  InstancedMesh,
  type Material,
  Mesh,
  NoToneMapping,
  PerspectiveCamera,
  Scene,
  SpotLight,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import type {
  AtSea,
  BuildContext,
  ColonyObject,
  Footing,
  Lamp,
  ObjectDefinition,
  ParameterValues,
} from '../contract';
import { createRandom, hashText } from '../kit/random';
import { SurfaceKit } from '../kit/surfaces';
import { createCloudPanorama } from './cloud-sea';
import { MAX_LAMPS, PostPipeline } from './post';
import type { Land, Setting } from './settings';
import {
  createEnvironment,
  createSkyMesh,
  createSkyUniforms,
  sunDirectionOf,
  toColor,
} from './sky';
import { installSoftShadows, LAMP_FAR_METERS, LAMP_NEAR_METERS } from './soft-shadows';
import { createRaft } from './raft';
import { createGroundMaterial, createTerrain } from './terrain';

/** Above the clouds and at sea there is neither soil nor dust. */
const footingOf = (land: Land): Footing => (land === 'soil' || land === 'ice' ? land : 'deck');

const SUN_DISTANCE_METERS = 220;
const SUN_DEPTH_METERS = 440;

export interface ObjectCost {
  triangles: number;
  meshes: number;
  materials: number;
  /** Size of vertex and index data as uploaded, in bytes. */
  geometryBytes: number;
}

export interface StageOptions {
  canvas: HTMLCanvasElement;
  setting: Setting;
  /** Multisampling; 0 or 4. */
  samples: number;
  shadowMapSize: number;
}

/** The one place where every object is judged: light, air, ground, and camera. */
export class Stage {
  readonly camera = new PerspectiveCamera(40, 1, 0.08, 9000);
  readonly scene = new Scene();
  readonly renderer: WebGLRenderer;
  /** Where real lamps matter most. Without it, that is a few meters ahead of the camera. */
  lampFocus?: Vector3;
  private readonly post: PostPipeline;
  private readonly sun: DirectionalLight;
  private readonly lamps: SpotLight[] = [];
  private readonly requestedLamps: { lamp: Lamp; owner: Group }[] = [];
  private readonly setting: Setting;
  private readonly surfaces: SurfaceKit;
  private readonly updaters: ((timeSeconds: number) => void)[] = [];
  private readonly objects = new Group();

  constructor(options: StageOptions) {
    installSoftShadows();
    this.setting = options.setting;
    this.renderer = new WebGLRenderer({
      canvas: options.canvas,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = BasicShadowMap;

    const { setting } = this;
    const sky = createSkyUniforms(setting);
    const cloudSea =
      setting.land === 'cloud' ? createCloudPanorama(this.renderer, setting, sky) : undefined;
    this.scene.add(createSkyMesh(setting, sky, cloudSea));
    this.scene.environment = createEnvironment(this.renderer, setting, sky, cloudSea);
    this.scene.environmentIntensity = setting.sky.ambient;
    this.scene.add(createTerrain(setting), this.objects);

    this.sun = this.createSun(options.shadowMapSize);
    for (let index = 0; index < MAX_LAMPS; index += 1) this.lamps.push(this.createLampLight());

    this.surfaces = new SurfaceKit(
      {
        worldDust: { value: toColor(setting.ground.dust) },
        worldDustiness: { value: footingOf(setting.land) === 'deck' ? 0 : 1 },
      },
      createGroundMaterial(setting),
    );
    this.post = new PostPipeline(this.renderer, setting, sky, options.samples);
  }

  private createSun(shadowMapSize: number): DirectionalLight {
    const { sun } = this.setting;
    const light = new DirectionalLight(toColor(sun.color), sun.intensity);
    light.castShadow = true;
    light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    light.shadow.camera.near = 1;
    light.shadow.camera.far = SUN_DEPTH_METERS;
    light.shadow.bias = -0.00006;
    light.shadow.normalBias = 0.025;
    this.scene.add(light, light.target);
    return light;
  }

  /** Points the sun's shadow at a circle of the given radius around a point on the ground. */
  focusShadow(center: Vector3, radiusMeters: number): void {
    const direction = sunDirectionOf(this.setting);
    this.sun.position.copy(center).addScaledVector(direction, SUN_DISTANCE_METERS);
    this.sun.target.position.copy(center);
    this.sun.target.updateMatrixWorld();
    const { camera } = this.sun.shadow;
    camera.left = camera.bottom = -radiusMeters;
    camera.right = camera.top = radiusMeters;
    camera.updateProjectionMatrix();
    const spread = 2 * Math.tan((this.setting.sun.softnessDegrees * Math.PI) / 180);
    this.sun.shadow.radius = (spread * SUN_DEPTH_METERS) / (2 * radiusMeters);
  }

  private createLampLight(): SpotLight {
    const light = new SpotLight(0xffffff, 0, LAMP_FAR_METERS, 1, 0.85, 2);
    light.castShadow = true;
    light.visible = false;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = LAMP_NEAR_METERS;
    light.shadow.camera.far = LAMP_FAR_METERS;
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.02;
    this.scene.add(light, light.target);
    return light;
  }

  /** Builds an object and puts it on the ground. Unknown parameters fall back to their initial value. */
  async place(
    definition: ObjectDefinition,
    values: ParameterValues = {},
    at: { x?: number; y?: number; z?: number; turnRadians?: number; seed?: number } = {},
  ): Promise<ColonyObject> {
    const complete: ParameterValues = {};
    for (const [key, parameter] of Object.entries(definition.parameters ?? {})) {
      complete[key] = values[key] ?? parameter.initial;
    }
    const context: BuildContext = {
      surfaces: this.surfaces,
      random: createRandom(hashText(definition.id) + (at.seed ?? 1)),
      nightness: this.setting.nightness,
      footing: footingOf(this.setting.land),
    };
    const built = await definition.build(context, complete);
    const holder = new Group();
    holder.name = definition.id;
    holder.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
    holder.rotation.y = at.turnRadians ?? 0;
    holder.add(built.root);
    this.objects.add(holder);
    if (built.update) this.updaters.push(built.update);
    for (const lamp of built.lamps ?? []) this.requestedLamps.push({ lamp, owner: holder });
    return built;
  }

  /** Real lights are few, so they go to the lamps nearest to what the camera looks at. */
  private assignLamps(): void {
    const ahead = new Vector3();
    this.camera.getWorldDirection(ahead);
    const focus = this.lampFocus ?? this.camera.position.clone().addScaledVector(ahead, 6);
    const candidates = this.requestedLamps
      .map(({ lamp, owner }) => {
        owner.updateWorldMatrix(true, false);
        const position = owner.localToWorld(lamp.position.clone());
        return { lamp, owner, position, distance: position.distanceTo(focus) };
      })
      .sort((a, b) => a.distance - b.distance);
    // By day a lamp adds nothing visible outside, so it is not worth a shadow map.
    const strength = 0.12 + 0.88 * this.setting.nightness;
    this.lamps.forEach((light, index) => {
      const candidate = this.setting.nightness > 0.2 ? candidates[index] : undefined;
      light.visible = Boolean(candidate);
      if (!candidate) return;
      const { lamp, owner, position } = candidate;
      light.position.copy(position);
      light.target.position.copy(owner.localToWorld(lamp.target.clone()));
      light.target.updateMatrixWorld();
      light.color.copy(lamp.color);
      light.intensity = lamp.intensity * strength * 9;
      light.angle = Math.min(lamp.halfAngle, 1.25);
      light.shadow.radius = (lamp.sizeMeters ?? 0.12) / (2 * Math.tan(light.angle));
      light.updateMatrixWorld();
    });
  }

  /** In the clouds nothing can stand on the ground, so a single object gets a bare round deck. */
  addPlainDeck(radiusMeters: number): void {
    const material = this.surfaces.createSurface({ color: 0x8f8a80, roughness: 0.8 });
    const deck = new Mesh(
      new CylinderGeometry(radiusMeters + 2.5, radiusMeters + 2, 0.5, 96),
      material,
    );
    deck.position.y = -0.25;
    deck.receiveShadow = deck.castShadow = true;
    this.scene.add(deck);
  }

  /** At sea: the raft that a thing belongs to. */
  addRaft(about: AtSea, values: ParameterValues): void {
    this.scene.add(createRaft(this.surfaces, about, values));
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.post.setSize(Math.floor(width * pixelRatio), Math.floor(height * pixelRatio));
  }

  render(timeSeconds: number): void {
    for (const update of this.updaters) update(timeSeconds);
    this.assignLamps();
    this.post.render({
      scene: this.scene,
      camera: this.camera,
      sun: this.sun,
      lamps: this.lamps,
      timeSeconds,
    });
  }

  /** What the placed objects cost, without the stage itself. */
  measure(): ObjectCost {
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    let triangles = 0;
    let meshes = 0;
    this.objects.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      const geometry = child.geometry as BufferGeometry;
      const corners = geometry.index?.count ?? geometry.getAttribute('position').count;
      triangles += (corners / 3) * (child instanceof InstancedMesh ? child.count : 1);
      meshes += 1;
      geometries.add(geometry);
      const used = child.material as Material | Material[];
      for (const material of Array.isArray(used) ? used : [used]) materials.add(material);
    });
    let geometryBytes = 0;
    for (const geometry of geometries) {
      for (const attribute of Object.values(geometry.attributes))
        geometryBytes += attribute.array.byteLength;
      geometryBytes += geometry.index?.array.byteLength ?? 0;
    }
    return { triangles: Math.round(triangles), meshes, materials: materials.size, geometryBytes };
  }
}
