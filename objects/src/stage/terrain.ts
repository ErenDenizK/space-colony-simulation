import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from '../kit/random';
import { NOISE_GLSL } from './glsl';
import { createPressureRidges } from './ice';
import { fractalNoise, smoothstep, valueNoise } from './noise';
import type { Setting } from './settings';
import { toColor } from './sky';

/** The building site: level around the origin, so that objects stand on y = 0. */
const LEVEL_RADIUS_METERS = 34;
const GROUND_RADIUS_METERS = 4200;

export function groundHeight(x: number, z: number): number {
  const distance = Math.hypot(x, z);
  const away = smoothstep(LEVEL_RADIUS_METERS, LEVEL_RADIUS_METERS * 5, distance);
  const dunes = (fractalNoise(x / 95 + 4.2, z / 60 - 1.7, 3) - 0.5) * 9;
  const swells =
    (fractalNoise(x / 420 + 9, z / 420 + 3, 3) - 0.5) * 46 * smoothstep(120, 900, distance);
  return (dunes + swells) * away;
}

/** Rings of vertices that grow with distance: fine near the site, coarse at the horizon. */
export function createGroundGeometry(
  height: (x: number, z: number) => number,
  segments = 256,
  rings = 190,
): BufferGeometry {
  const positions = new Float32Array((rings * segments + 1) * 3);
  const indices: number[] = [];
  positions.set([0, height(0, 0), 0], 0);
  for (let ring = 0; ring < rings; ring += 1) {
    const radius = 1.2 * (GROUND_RADIUS_METERS / 1.2) ** (ring / (rings - 1));
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const vertex = 1 + ring * segments + segment;
      positions.set([x, height(x, z), z], vertex * 3);
      const next = 1 + ring * segments + ((segment + 1) % segments);
      if (ring === 0) indices.push(0, next, vertex);
      else {
        const inner = vertex - segments;
        const innerNext = next - segments;
        indices.push(inner, next, vertex, inner, innerNext, next);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createGroundMaterial(setting: Setting): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: setting.ground.roughness, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      groundLight: { value: toColor(setting.ground.light) },
      groundDark: { value: toColor(setting.ground.dark) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGround;
        uniform vec3 groundLight; uniform vec3 groundDark;
        ${NOISE_GLSL}
        // Wind ripples: long soft crests that bend, fade in patches, and vanish with distance.
        float ripple(vec2 p) {
          float bend = valueNoise(vec3(p * 0.16, 1.0)) * 5.0 + valueNoise(vec3(p * 0.7, 4.0)) * 0.9;
          float wave = sin(p.x * 5.2 + p.y * 2.1 + bend * 2.4);
          float patches = smoothstep(0.42, 0.72, valueNoise(vec3(p * 0.075, 8.0)));
          return (wave * 0.5 + 0.5) * (wave * 0.5 + 0.5) * patches * 0.016;
        }
        // Distance in meters to the line where a noise field crosses its middle, so width is even.
        float crackLine(vec2 p, float scale, float seed, float halfWidth) {
          vec2 q = p * scale;
          float here = valueNoise(vec3(q, seed)) - 0.5;
          vec2 slope = vec2(valueNoise(vec3(q + vec2(0.04, 0.0), seed)) - 0.5 - here,
            valueNoise(vec3(q + vec2(0.0, 0.04), seed)) - 0.5 - here) / 0.04;
          float meters = abs(here) / max(length(slope), 0.25) / scale;
          float blur = length(vViewPosition) * 0.0015 + 0.02;
          return (1.0 - smoothstep(halfWidth - blur, halfWidth + blur, meters)) * min(1.0, halfWidth / blur);
        }
        float groundRelief(vec2 p) {
          return ripple(p) + valueNoise(vec3(p * 0.9, 2.0)) * 0.035 + valueNoise(vec3(p * 3.4, 6.0)) * 0.006;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float broad = fractalNoise(vec3(vGround.xz * 0.011, 3.0));
        float mid = fractalNoise(vec3(vGround.xz * 0.12, 5.0));
        float tone = smoothstep(0.34, 0.7, broad) * 0.6 + smoothstep(0.35, 0.8, mid) * 0.28;
        diffuseColor.rgb = mix(groundLight, groundDark, tone);
        #ifdef FROZEN
          // Old cracks that closed again: clear dark ice between fields of wind-packed snow.
          float wide = 0.03 + 0.1 * valueNoise(vec3(vGround.xz * 0.09, 12.0));
          float open_ = smoothstep(0.45, 0.62, valueNoise(vec3(vGround.xz * 0.02, 40.0)));
          float clear_ = crackLine(vGround.xz, 0.05, 21.0, wide) + crackLine(vGround.xz, 0.14, 33.0, wide * 0.4) * open_;
          clear_ = saturate(clear_) * smoothstep(12.0, 20.0, length(vGround.xz));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.24, 0.33), clear_ * 0.55);
        #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float reliefFade = exp(-length(vViewPosition) / 38.0);
        if (reliefFade > 0.02) {
          float e = 0.03;
          float h0 = groundRelief(vGround.xz);
          float hx = groundRelief(vGround.xz + vec2(e, 0.0));
          float hz = groundRelief(vGround.xz + vec2(0.0, e));
          vec3 bump = vec3((h0 - hx) / e, 0.0, (h0 - hz) / e) * reliefFade;
          normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz);
        }`,
      );
  };
  if (setting.land === 'ice') material.defines = { ...material.defines, FROZEN: '' };
  material.customProgramCacheKey = () => `colony-ground-${setting.land}`;
  return material;
}

/** Water that lies still but for a light ripple. The page has the real sea. */
function createWaterMaterial({ ground }: Setting): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: toColor(ground.light),
    roughness: ground.roughness,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWater;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvWater = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWater;\n${NOISE_GLSL}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 at = vWater.xz * vec2(0.9, 1.6);
        vec3 tilt = vec3(fractalNoise(vec3(at, 1.0)) - 0.5, 0.0, fractalNoise(vec3(at, 7.0)) - 0.5);
        normal = normalize(normal + (viewMatrix * vec4(tilt * 0.35 * exp(-length(vViewPosition) / 60.0), 0.0)).xyz);`,
      );
  };
  material.customProgramCacheKey = () => 'colony-water';
  return material;
}

/** Table mountains of hard and soft layers. Hard layers stand out, soft ones recede. */
function createMesaGeometry(radius: number, height: number, seed: number): BufferGeometry {
  const around = 220;
  const up = 76;
  const positions: number[] = [];
  const indices: number[] = [];
  const outline = (angle: number, level: number): number => {
    const cx = Math.cos(angle);
    const cz = Math.sin(angle);
    const lobes = fractalNoise(cx * 1.5 + seed, cz * 1.5 - seed, 3) - 0.5;
    const gullies = Math.abs(fractalNoise(cx * 5 + seed * 2, cz * 5 + 7, 3) - 0.5) * 2;
    const fine = valueNoise(cx * 26 + seed, cz * 26 + level * 2) - 0.5;
    return 1 + lobes * 0.75 - (1 - gullies) ** 3 * 0.12 + fine * 0.012;
  };
  for (let row = 0; row <= up; row += 1) {
    const level = row / up;
    for (let column = 0; column <= around; column += 1) {
      const angle = (column / around) * Math.PI * 2;
      const drift = fractalNoise(Math.cos(angle) * 2 + seed, Math.sin(angle) * 2, 2) * 0.08;
      const bands = (level + drift) * 7;
      const inBand = bands - Math.floor(bands);
      const hardness = valueNoise(Math.floor(bands) * 3.7 + seed, 1.3);
      const ledge = smoothstep(0, 0.18, inBand) * (1 - smoothstep(0.55, 1, inBand) * 0.8);
      const cliff = 1 - level * 0.3 + ledge * 0.045 * (0.4 + hardness);
      const talus = Math.max(0, 1 - level / 0.34) ** 1.7 * 0.62;
      const spread = level > 0.985 ? 0 : 1;
      const r = radius * outline(angle, level) * (cliff + talus) * spread;
      const cap = level > 0.93 ? 0.93 + (level - 0.93) * 0.35 : level;
      positions.push(Math.cos(angle) * r, cap * height - height * 0.06, Math.sin(angle) * r);
      if (row < up && column < around) {
        const a = row * (around + 1) + column;
        const b = a + around + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createRockMaterial(setting: Setting): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.95 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      strata: { value: setting.ground.strata.map((rgb) => toColor(rgb)) },
      scree: { value: toColor(setting.ground.light) },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vRock; varying vec3 vRockNormal;',
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vRock = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRockNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRock; varying vec3 vRockNormal;
        uniform vec3 strata[4]; uniform vec3 scree;
        ${NOISE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float warp = (fractalNoise(vRock * vec3(0.004, 0.012, 0.004)) - 0.5) * 34.0;
        float layer = (vRock.y + warp) / 13.0;
        float index = floor(layer);
        float inside = fract(layer);
        vec3 here = strata[int(mod(index * 3.0 + floor(hash31(vec3(index)) * 2.0), 4.0))];
        vec3 next = strata[int(mod((index + 1.0) * 3.0 + floor(hash31(vec3(index + 1.0)) * 2.0), 4.0))];
        vec3 rock = mix(here, next, smoothstep(0.86, 1.0, inside));
        rock *= 0.9 + 0.2 * valueNoise(vec3(vRock.xz * 0.03, vRock.y * 1.1));
        diffuseColor.rgb = mix(rock, scree, smoothstep(0.42, 0.8, vRockNormal.y) * 0.85);`,
      );
  };
  material.customProgramCacheKey = () => 'colony-rock';
  return material;
}

const MESAS = [
  { x: -760, z: -1650, radius: 330, height: 190, seed: 3.1 },
  { x: 640, z: -1500, radius: 260, height: 165, seed: 11.7 },
  { x: 1500, z: -1900, radius: 460, height: 260, seed: 5.3 },
  { x: -1750, z: -700, radius: 420, height: 210, seed: 21.4 },
  { x: -300, z: -2900, radius: 600, height: 330, seed: 8.8 },
  { x: 1500, z: 300, radius: 380, height: 200, seed: 14.2 },
  { x: -1300, z: 1300, radius: 480, height: 210, seed: 2.6 },
  { x: 500, z: 1900, radius: 520, height: 240, seed: 17.9 },
] as const;

function createStones(setting: Setting): InstancedMesh {
  const random = createRandom(81);
  const base = mergeVertices(
    new IcosahedronGeometry(1, 3).deleteAttribute('uv').deleteAttribute('normal'),
  );
  const position = base.getAttribute('position');
  const point = new Vector3();
  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index);
    const facet = Math.max(
      ...[0, 1, 2, 3, 4, 5, 6].map((k) => {
        const direction = new Vector3(
          Math.sin(k * 2.4),
          Math.cos(k * 3.7) * 0.8,
          Math.sin(k * 5.1 + 1),
        );
        return point.dot(direction.normalize());
      }),
    );
    point.multiplyScalar(0.72 / Math.max(facet, 0.62));
    position.setXYZ(index, point.x, point.y * 0.72, point.z);
  }
  base.computeVertexNormals();
  const count = 720;
  const mesh = new InstancedMesh(base, new MeshStandardMaterial({ roughness: 0.95 }), count);
  const color = new Color();
  const light = toColor(setting.ground.light);
  const dark = toColor(setting.ground.strata[0]);
  let placed = 0;
  while (placed < count) {
    const angle = random() * Math.PI * 2;
    const distance = 11 + random() ** 1.6 * 150;
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    if (valueNoise(x / 9 + 40, z / 9) < 0.55 + random() * 0.2) continue;
    const size = 0.035 + random() ** 7 * 0.5 + (distance / 160) * random() ** 3 * 0.5;
    const matrix = new Matrix4().compose(
      new Vector3(x, groundHeight(x, z) + size * 0.12, z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), random() * 7),
      new Vector3(size * (0.8 + random() * 0.6), size * (0.7 + random() * 0.4), size),
    );
    mesh.setMatrixAt(placed, matrix);
    mesh.setColorAt(placed, color.lerpColors(light, dark, 0.35 + random() * 0.5));
    placed += 1;
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'stones';
  return mesh;
}

export function createTerrain(setting: Setting): Group {
  const terrain = new Group();
  terrain.name = 'terrain';
  // Above the clouds there is no land; the sky draws the cloud sea.
  if (setting.land === 'cloud') return terrain;
  if (setting.land === 'sea') {
    const water = new Mesh(
      createGroundGeometry(() => 0, 96, 60),
      createWaterMaterial(setting),
    );
    water.receiveShadow = true;
    terrain.add(water);
    return terrain;
  }
  const ground = new Mesh(createGroundGeometry(groundHeight), createGroundMaterial(setting));
  ground.receiveShadow = true;
  ground.name = 'ground';
  // On ice the same table mountains read as icebergs, locked in a sea that froze around them.
  terrain.add(
    ground,
    setting.land === 'ice' ? createPressureRidges(setting) : createStones(setting),
  );
  const rock = createRockMaterial(setting);
  for (const { x, z, radius, height, seed } of MESAS) {
    const mesa = new Mesh(createMesaGeometry(radius, height, seed), rock);
    mesa.position.set(x, groundHeight(x, z) - 6, z);
    terrain.add(mesa);
  }
  return terrain;
}
