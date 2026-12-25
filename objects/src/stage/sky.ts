import {
  BackSide,
  Color,
  type DataTexture,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { NOISE_GLSL, SKY_GLSL, SKY_UNIFORMS_GLSL } from './glsl';
import type { Rgb, Setting } from './settings';

export interface SkyUniforms {
  [name: string]: { value: Color | Vector3 | number };
  skyZenith: { value: Color };
  skyHorizon: { value: Color };
  skyGlow: { value: Color };
  skyCore: { value: Color };
  skyFalloff: { value: number };
  sunDirection: { value: Vector3 };
}

export function toColor(rgb: Rgb): Color {
  return new Color(rgb[0], rgb[1], rgb[2]);
}

export function sunDirectionOf(setting: Setting): Vector3 {
  const elevation = (setting.sun.elevationDegrees * Math.PI) / 180;
  const azimuth = (setting.sun.azimuthDegrees * Math.PI) / 180;
  return new Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  );
}

export function createSkyUniforms(setting: Setting): SkyUniforms {
  return {
    skyZenith: { value: toColor(setting.sky.zenith) },
    skyHorizon: { value: toColor(setting.sky.horizon) },
    skyGlow: { value: toColor(setting.sky.glow) },
    skyCore: { value: toColor(setting.sky.core) },
    skyFalloff: { value: setting.sky.falloff },
    sunDirection: { value: sunDirectionOf(setting) },
  };
}

const SKY_VERTEX = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = (modelMatrix * vec4(position, 0.0)).xyz;
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * vDirection, 1.0);
  gl_Position = clip.xyww;
}`;

const SKY_FRAGMENT = /* glsl */ `
varying vec3 vDirection;
uniform vec3 groundColor;
uniform vec3 discColor;
uniform float discCosine;
uniform float stars;
uniform float forEnvironment;
#ifdef CLOUD_SEA
uniform sampler2D cloudSea;
#endif
${SKY_UNIFORMS_GLSL}
${NOISE_GLSL}
${SKY_GLSL}
float starField(vec3 direction) {
  vec3 p = direction * 190.0;
  vec3 cell = floor(p);
  float pick = hash31(cell);
  if (pick < 0.9945) return 0.0;
  vec3 center = cell + 0.5 + 0.5 * (vec3(hash31(cell + 3.1), hash31(cell + 5.7), hash31(cell + 9.2)) - 0.5);
  float size = mix(0.13, 0.3, pow(hash31(cell + 1.7), 6.0));
  return smoothstep(size, size * 0.3, length(p - center)) * mix(0.15, 1.0, pow(hash31(cell + 2.3), 3.0));
}
void main() {
  vec3 direction = normalize(vDirection);
  vec3 color = skyGradient(direction) + skyScatter(direction);
  #ifdef CLOUD_SEA
    vec2 panorama = vec2(atan(direction.x, direction.z) / 6.2831853 + 0.5, asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265 + 0.5);
    // The seam of the panorama lies where atan jumps; an explicit level avoids a visible line.
    vec4 cloud = textureLod(cloudSea, panorama, 0.0);
  #else
    vec4 cloud = vec4(0.0);
    if (forEnvironment > 0.5) color = mix(color, groundColor, smoothstep(0.02, -0.12, direction.y));
  #endif
  if (forEnvironment < 0.5) {
    float cosine = dot(direction, sunDirection);
    float edge = (1.0 - discCosine) * 0.16;
    color += discColor * smoothstep(discCosine - edge, discCosine + edge, cosine);
    color += vec3(0.85, 0.92, 1.0) * stars * starField(direction) * smoothstep(0.0, 0.25, direction.y);
  }
  color = color * (1.0 - cloud.a) + cloud.rgb;
  gl_FragColor = vec4(color, 1.0);
}`;

function createSkyMaterial(
  setting: Setting,
  uniforms: SkyUniforms,
  forEnvironment: boolean,
  cloudSea?: Texture,
): ShaderMaterial {
  const sun = toColor(setting.sun.color);
  // Light the ground sends back up: its color times the light that falls on it.
  const bounce = toColor(setting.ground.light).multiply(
    sun
      .clone()
      .multiplyScalar(
        (setting.sun.intensity * Math.sin((setting.sun.elevationDegrees * Math.PI) / 180)) /
          Math.PI,
      )
      .add(toColor(setting.sky.horizon).multiplyScalar(0.6)),
  );
  // Half of the color is taken out: at full strength every shaded face turns the color of the sand.
  const gray = bounce.r * 0.2126 + bounce.g * 0.7152 + bounce.b * 0.0722;
  bounce.lerp(new Color(gray, gray, gray), 0.5);
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    defines: cloudSea ? { CLOUD_SEA: '' } : {},
    uniforms: {
      cloudSea: { value: cloudSea ?? null },
      ...uniforms,
      groundColor: { value: bounce },
      discColor: { value: sun.clone().multiplyScalar(setting.sun.disc) },
      discCosine: { value: Math.cos((setting.sun.discDegrees * Math.PI) / 180) },
      stars: { value: setting.sky.stars },
      forEnvironment: { value: forEnvironment ? 1 : 0 },
    },
  });
}

export function createSkyMesh(setting: Setting, uniforms: SkyUniforms, cloudSea?: Texture): Mesh {
  const mesh = new Mesh(
    new SphereGeometry(1, 48, 24),
    createSkyMaterial(setting, uniforms, false, cloudSea),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'sky';
  return mesh;
}

/** The sky and the lit ground as an environment map: this is where all soft light comes from. */
export function createEnvironment(
  renderer: WebGLRenderer,
  setting: Setting,
  uniforms: SkyUniforms,
  cloudSea?: Texture,
): Texture | DataTexture {
  const scene = new Scene();
  const mesh = new Mesh(
    new SphereGeometry(10, 48, 24),
    createSkyMaterial(setting, uniforms, true, cloudSea),
  );
  scene.add(mesh);
  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0, 0.1, 20);
  generator.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
  return target.texture;
}
