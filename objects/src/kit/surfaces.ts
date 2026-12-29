import {
  Color,
  type Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  type Object3D,
  Mesh,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { NOISE_GLSL } from '../stage/glsl';

/** Values of the place that every surface reacts to. The stage owns and updates them. */
export interface WorldUniforms {
  worldDust: { value: Color };
  /** 1 on the ground of a dusty world, 0 on a floating platform. */
  worldDustiness: { value: number };
}

/** Light inside a room, computed in the material. It costs no real light and cannot leak out. */
export interface RoomLight {
  /** Lamp position in the lit mesh's own geometry space. Build rooms untransformed to share one lamp. */
  position: Vector3;
  color: Color;
  /** 1 is an ordinary room at night. */
  intensity: number;
  /** Turns the lamp into a row of lamps along x, this far to both sides of `position`, in meters. */
  halfLengthMeters?: number;
}

export interface SurfaceOptions extends MeshStandardMaterialParameters {
  /** 0 to 1: dust on upward faces and in a soft band above the ground. */
  dust?: number;
  /** Height of the dusty band above the ground, in meters. */
  dustBandMeters?: number;
  /** 0 to 1: slow unevenness in tone and gloss, so that a large face does not look like plastic. */
  variation?: number;
  /** Size of that unevenness in meters. */
  variationMeters?: number;
  /** Light from inside a room. Use it for walls, floors, furniture, and people behind a window. */
  room?: RoomLight;
}

export interface GlassOptions {
  tint?: Color | number | string;
  /** Opacity when looked at straight on; edges reflect more on their own. */
  opacity?: number;
  roughness?: number;
  dust?: number;
}

const patchedKeys = new WeakMap<Material, string>();

export class SurfaceKit {
  constructor(
    readonly world: WorldUniforms,
    /** The very material of the terrain, for drifts, banks, and spoil heaps that belong to it. */
    readonly ground: MeshStandardMaterial,
  ) {}

  /** The one opaque material of the colony: standard shading plus dust, variation, and room light. */
  createSurface(options: SurfaceOptions = {}): MeshStandardMaterial {
    const { dust, dustBandMeters, variation, variationMeters, room, ...standard } = options;
    const material = new MeshStandardMaterial({ roughness: 0.7, metalness: 0, ...standard });
    this.weather(material, { dust, dustBandMeters, variation, variationMeters, room });
    return material;
  }

  /** Clear glass or film: reflections grow at grazing angles, and it does not hide what is behind. */
  createGlass(options: GlassOptions = {}): MeshPhysicalMaterial {
    const { tint = 0xdfe8e4, opacity = 0.1, roughness = 0.06, dust = 0.15 } = options;
    const material = new MeshPhysicalMaterial({
      color: tint,
      roughness,
      metalness: 0,
      transparent: true,
      opacity,
      depthWrite: false,
      specularIntensity: 1,
    });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.world, { surfaceDust: { value: dust } });
      addWorldVaryings(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vSurfaceWorld; varying vec3 vSurfaceNormal;
          uniform vec3 worldDust; uniform float worldDustiness; uniform float surfaceDust;
          ${NOISE_GLSL}`,
        )
        .replace(
          '#include <opaque_fragment>',
          `float glassFresnel = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0);
          float film = surfaceDust * worldDustiness * smoothstep(0.35, 0.8, fractalNoise(vSurfaceWorld * 1.7));
          film += surfaceDust * worldDustiness * 1.5 * saturate(vSurfaceNormal.y);
          outgoingLight = mix(outgoingLight, outgoingLight + worldDust * 0.12, film);
          diffuseColor.a = saturate(mix(diffuseColor.a + film * 0.25, 0.92, glassFresnel));
          #include <opaque_fragment>`,
        );
    };
    material.customProgramCacheKey = () => 'colony-glass';
    return material;
  }

  /** A shining surface: a lamp, a sign, a strip. Brightness 1 is as bright as a white wall by day. */
  createGlow(color: Color | number | string, brightness = 3): MeshStandardMaterial {
    return new MeshStandardMaterial({
      color: 0x000000,
      emissive: new Color(color),
      emissiveIntensity: brightness,
      roughness: 1,
    });
  }

  /** Adds dust, variation, and room light to a material, for example one loaded from glTF. */
  weather(
    material: MeshStandardMaterial,
    options: Pick<
      SurfaceOptions,
      'dust' | 'dustBandMeters' | 'variation' | 'variationMeters' | 'room'
    >,
  ): MeshStandardMaterial {
    const {
      dust = 0.35,
      dustBandMeters = 0.7,
      variation = 0.25,
      variationMeters = 1.6,
      room,
    } = options;
    const uniforms = {
      surfaceDust: { value: dust },
      surfaceDustBand: { value: dustBandMeters },
      surfaceVariation: { value: variation },
      surfaceVariationScale: { value: 1 / variationMeters },
      roomLamp: { value: room?.position ?? new Vector3() },
      roomReach: { value: room?.halfLengthMeters ?? 0 },
      roomColor: { value: room ? room.color.clone().multiplyScalar(room.intensity) : new Color(0) },
    };
    material.userData.surface = uniforms;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.world, uniforms);
      addWorldVaryings(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vSurfaceWorld; varying vec3 vSurfaceNormal; varying vec3 vSurfaceRoom;
          uniform vec3 worldDust; uniform float worldDustiness;
          uniform float surfaceDust; uniform float surfaceDustBand;
          uniform float surfaceVariation; uniform float surfaceVariationScale;
          uniform vec3 roomLamp; uniform vec3 roomColor; uniform float roomReach;
          ${NOISE_GLSL}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          vec3 surfaceUp = normalize(vSurfaceNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          float slow = fractalNoise(vSurfaceWorld * surfaceVariationScale * vec3(1.0, 0.45, 1.0)) - 0.5;
          diffuseColor.rgb *= 1.0 + slow * surfaceVariation * 0.7;
          roughnessFactor = clamp(roughnessFactor + slow * surfaceVariation * 0.5, 0.03, 1.0);
          float settle = smoothstep(0.25, 0.95, surfaceUp.y) * (0.55 + 0.9 * fractalNoise(vSurfaceWorld * 1.3 + 5.0));
          float splash = exp(-max(vSurfaceWorld.y, 0.0) / max(surfaceDustBand, 0.01))
            * (0.45 + 1.1 * fractalNoise(vSurfaceWorld * vec3(2.2, 0.8, 2.2)));
          float dustCover = saturate((settle + splash) * surfaceDust * worldDustiness);
          diffuseColor.rgb = mix(diffuseColor.rgb, worldDust, dustCover);
          roughnessFactor = mix(roughnessFactor, 0.97, dustCover);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          metalnessFactor *= 1.0 - dustCover;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          #ifdef ROOM_LIGHT
            vec3 toLamp = roomLamp - vSurfaceRoom;
            toLamp.x -= clamp(toLamp.x, -roomReach, roomReach);
            float lampDistance = length(toLamp);
            vec3 roomNormal = normalize(vSurfaceNormal) * (gl_FrontFacing ? 1.0 : -1.0);
            float facing = dot(roomNormal, toLamp / max(lampDistance, 0.001));
            float direct = pow(saturate(facing * 0.6 + 0.4), 1.5) / (0.55 + 0.32 * lampDistance * lampDistance);
            totalEmissiveRadiance += diffuseColor.rgb * roomColor * (direct * 1.5 + 0.16);
          #endif`,
        );
    };
    if (room) {
      material.defines = { ...material.defines, ROOM_LIGHT: '' };
      patchedKeys.set(material, 'room');
    }
    material.customProgramCacheKey = () => `colony-surface-${patchedKeys.get(material) ?? 'open'}`;
    return material;
  }

  /** Applies `weather` to every standard material below an object, once per material. */
  weatherAll(root: Object3D, options: Parameters<SurfaceKit['weather']>[1] = {}): void {
    const seen = new Set<Material>();
    root.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      const materials: Material[] = Array.isArray(child.material)
        ? child.material
        : [child.material];
      for (const material of materials) {
        if (seen.has(material) || !(material instanceof MeshStandardMaterial)) continue;
        seen.add(material);
        if (!material.transparent) this.weather(material, options);
      }
    });
  }
}

/**
 * `vSurfaceRoom` is the position in the mesh's own object space, so a room keeps its light when the
 * building is moved. Instances share one room space.
 */
function addWorldVaryings(shader: WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec3 vSurfaceWorld; varying vec3 vSurfaceNormal; varying vec3 vSurfaceRoom;`,
    )
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 surfaceLocal = vec4(transformed, 1.0);
      vec3 surfaceNormalLocal = objectNormal;
      #ifdef USE_INSTANCING
        surfaceLocal = instanceMatrix * surfaceLocal;
        surfaceNormalLocal = mat3(instanceMatrix) * surfaceNormalLocal;
      #endif
      vSurfaceRoom = surfaceLocal.xyz;
      vSurfaceWorld = (modelMatrix * surfaceLocal).xyz;
      vSurfaceNormal = normalize(mat3(modelMatrix) * surfaceNormalLocal);`,
    );
}
