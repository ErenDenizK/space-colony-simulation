/**
 * Times the ground, or the objects, with one part of their shader left out at a time.
 *
 * The shader is compiled anew without each part, because a card also has to keep room for whatever
 * a part might need, even where a branch skips it.
 */

import { OPEN_SEA_FRAGMENT } from '../../src/view/shaders/open-sea.ts';
import type {
  Camera,
  InstancedMesh,
  Mesh,
  Object3D,
  RawShaderMaterial,
  WebGLRenderer,
} from 'three';

/** What to look for in the shader, and what to put behind it. */
type Cut = readonly [head: string, cut: string];

/** What a part leaves out: code for pixels, code for corners, or whole draw calls. */
export interface Part {
  pixels?: readonly Cut[];
  corners?: readonly Cut[];
  hides?: 'all' | 'solid' | 'bars' | 'lines' | 'films' | 'open sea';
}

const LIGHTS: Readonly<Record<string, Part>> = {
  'without its light': {
    pixels: [
      [
        'Light lightAt(vec3 p, vec3 n, float open, vec3 ground) {',
        'return Light(uStarLight * 0.1, uStarLight * 0.1, uStarLight * 0.05, vec3(0.0), vec3(0.0), vec3(0.0), 0.0);',
      ],
    ],
  },
  'without the maps of shadow': {
    pixels: [
      ['float starShadow(vec3 p, vec3 n) {', 'return 1.0;'],
      ['float lampReach(vec3 p, vec3 n) {', 'return 0.0;'],
    ],
  },
  'without the shadows of the night': {
    pixels: [['float nightShadow(vec3 p, vec3 n) {', 'return 1.0;']],
  },
  "without the night's own lamp": {
    pixels: [
      [
        'void byNight(inout Light light, vec3 p, vec3 n, vec3 up, float open) {',
        'light.pale = NIGHT_PALE; light.level = light.beam = light.star = vec3(0.0); return;',
      ],
    ],
  },
};

/** Each of these ends a function before it does its work, with a result that changes little. */
export const GROUND_PARTS: Readonly<Record<string, Part>> = {
  'one flat color': {
    pixels: [['void main() {', 'outColor = vec4(uPlain * 0.1, 1.0); return;']],
  },
  ...LIGHTS,
  'without craters': {
    pixels: [['  Craters all = NO_CRATERS;', 'return all;']],
  },
  'without rock and stones': {
    pixels: [
      [
        '  land = Land(walls, 0.1, 0.0, 0.5, 0.5, 0.5);',
        'cover.deep = 9.0; cover.coarse = 0.0; return cover;',
      ],
      [
        'vec3 rockColor(vec3 p, vec3 on, vec3 up, float size, float foot, float chance, float away, inout vec3 n) {',
        'return uRubble;',
      ],
    ],
  },
  'without grain and drifts': {
    pixels: [
      [
        'vec3 groundColor(vec3 p, vec3 planet, float altitude, float level, float walls, float soft) {',
        'return uPlain;',
      ],
      [
        'float grain(vec2 at, vec3 planet, float bare, inout vec3 n, inout float open, inout float tone) {',
        'return 0.0;',
      ],
    ],
  },
  'without the floor near the eye': {
    pixels: [
      [
        '  skin.day = smoothstep(-0.02, 0.14, dot(n, key.to));',
        'skin.film = skin.powder = skin.crust = 0.0; skin.snow = cover; skin.lit = skin.lamp = skin.foot = 1.0; return skin;',
      ],
    ],
  },
  'without open water': { hides: 'open sea' },
  'without the edge of the sea': {
    pixels: [
      [
        '  if (reach <= 0.001 || sea > 9.0 || depth > 4.5 * uTrain.w) return shore;',
        'return shore;',
      ],
      [
        'void wash(vec3 p, vec4 coast, vec2 fall, float foot, float away, inout Shore shore, inout vec3 n, inout float open, inout Cover cover, inout Land land) {',
        'return;',
      ],
    ],
  },
  'without the look of water': {
    pixels: [
      [
        'vec3 waterAt(vec3 p, vec3 up, vec3 eye, float away, vec3 bed, float gust, Light level, Shore shore) {',
        'return uSeaColor * 0.1;',
      ],
    ],
  },
  'without what water mirrors': {
    pixels: [
      ['vec3 skyMirrored(vec3 from, vec3 up, vec3 ray, float spread) {', 'return uNight;'],
      [
        'vec3 lampsOnWater(vec3 p, vec3 n, vec3 eye, float ahead, float variance) {',
        'return vec3(0.0);',
      ],
    ],
  },
  'without waves on the water': {
    pixels: [
      ['  Waves w = Waves(vec2(0.0), 0.0, 0.0, 0.0);', 'w.lost = 0.01; w.blind = 1.0; return w;'],
    ],
  },
};

/** The same for everything that people have built, and for the people. */
export const OBJECT_PARTS: Readonly<Record<string, Part>> = {
  'none at all': { hides: 'all' },
  // Every corner lies outside of the picture. So this gains the price of pixels, and what is missing
  // to 'none at all' is the price of corners. Whatever hides ground is dearer than it looks here,
  // because the ground comes after the objects, and without them it is drawn there.
  'all pixels, with corners still worked out': {
    corners: [
      [
        '  gl_Position = projectionMatrix * modelViewMatrix * world;',
        'gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
      ],
    ],
  },
  'one flat color': { pixels: [['vec3 shaded() {', 'return vec3(0.05);']] },
  ...LIGHTS,
  'without lamps in rooms': {
    pixels: [['vec3 lampsOf(int room, vec3 p, vec3 n, float free) {', 'return vec3(0.3);']],
  },
  'without the look of soil': {
    pixels: [
      [
        '  if (finish == 1) {\n    // Soil from here, so it has to look the same as the ground that it runs out on.',
        'return uPlain * 0.1;',
      ],
    ],
  },
  'without wear and dust': {
    pixels: [['  } else {\n    bool cloud = uAirShape.w > 0.5;', 'return color * 0.1;']],
  },
  'without walls and rooms': { hides: 'solid' },
  'without thick bars': { hides: 'bars' },
  'without thin lines': { hides: 'lines' },
  'without films and glass': { hides: 'films' },
};

/** Puts the cuts of a part into a shader. */
export function shaderWithout(shader: string, cuts: readonly Cut[]): string {
  return cuts.reduce((text, [head, cut]) => {
    // A cut in the middle of a line would not compile.
    if (text.split(`${head}\n`).length !== 2)
      throw new Error(`The shader no longer has a line with "${head}" once.`);
    return text.replace(head, () => `${head}\n  ${cut}`);
  }, shader);
}

interface Lab {
  renderer: WebGLRenderer;
  prepare(shot: unknown): Promise<unknown>;
  shoot(shot: unknown): unknown;
  goOn(seconds: number): void;
}

/** What a material of the objects draws, or null for all others. */
function drawnBy({ fragmentShader, defines }: RawShaderMaterial): Part['hides'] | null {
  if (!fragmentShader?.includes('vec3 shaded() {')) return null;
  if (defines && 'FILM' in defines) return 'films';
  if (defines && 'BAR' in defines) return defines.BAR === 'FAR' ? 'lines' : 'bars';
  return 'solid';
}

/**
 * Runs in the page. Returns the middle of the times of all pictures in milliseconds, for the whole
 * picture first. The parts take turns, so whatever else the machine does slows all of them alike.
 */
export async function timeParts(
  what: 'ground' | 'objects',
  shot: Record<string, unknown>,
  pictures: number,
): Promise<[part: string, milliseconds: number][]> {
  const { lab } = window as never as { lab: Lab };
  await lab.prepare(shot);
  lab.shoot(shot);
  const { renderer } = lab;
  const gl = renderer.getContext();
  const { render } = renderer;
  const parts = what === 'ground' ? GROUND_PARTS : OBJECT_PARTS;
  const names = ['the whole picture', ...Object.keys(parts)];
  const others = new Map<string, RawShaderMaterial>();
  /** The same material without a part. It shares its numbers and stays ready for the next turn. */
  const without = (whole: RawShaderMaterial, name: string): RawShaderMaterial => {
    const part = parts[name];
    if (!part) return whole;
    if (what === 'objects' && drawnBy(whole) === null) return whole;
    const key = `${whole.uuid} ${name}`;
    let other = others.get(key);
    if (!other) {
      // Copying the numbers as well would try to copy whole images.
      const { uniforms } = whole;
      whole.uniforms = {};
      other = whole.clone();
      other.uniforms = whole.uniforms = uniforms;
      // Open water has a program of its own, in which most parts of the ground do not exist.
      const cuts = (part.pixels ?? []).filter(([head]) =>
        whole.fragmentShader.includes(`${head}\n`),
      );
      other.fragmentShader = shaderWithout(whole.fragmentShader, cuts);
      other.vertexShader = shaderWithout(whole.vertexShader, part.corners ?? []);
      const isOpenSea = part.hides === 'open sea' && whole.fragmentShader === OPEN_SEA_FRAGMENT;
      other.visible &&= part.hides !== 'all' && part.hides !== drawnBy(whole) && !isOpenSea;
      others.set(key, other);
    }
    return other;
  };
  const isMeant = (thing: Object3D): boolean =>
    what === 'ground'
      ? /ground$|^open sea$/.test(thing.name)
      : (thing as InstancedMesh).isInstancedMesh;
  let part = names[0]!;
  renderer.render = (things: Object3D, camera: Camera): void => {
    const changed: [Mesh, Mesh['material']][] = [];
    const pass = renderer.getRenderTarget()?.texture.name;
    if (pass !== 'shadow' && pass !== 'lamp')
      things.traverseVisible((thing) => {
        if (!isMeant(thing)) return;
        const mesh = thing as Mesh;
        const { material } = mesh;
        changed.push([mesh, material]);
        mesh.material = Array.isArray(material)
          ? material.map((one) => without(one as RawShaderMaterial, part))
          : without(material as RawShaderMaterial, part);
      });
    render.call(renderer, things, camera);
    for (const [mesh, material] of changed) mesh.material = material;
  };
  const pixel = new Uint8Array(4);
  const draw = (): number => {
    const before = performance.now();
    lab.goOn(1 / 60);
    // Only reading a picture back makes sure that it is finished.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return performance.now() - before;
  };
  const found = new Map(names.map((name) => [name, [] as number[]]));
  const BLOCK = 4;
  // The first round compiles the shaders.
  for (let round = -1; round * (BLOCK - 1) < pictures; round += 1)
    for (part of names) {
      const block = Array.from({ length: BLOCK }, draw);
      // The first picture after a change still waits for the one before.
      if (round >= 0) found.get(part)!.push(...block.slice(1));
      await new Promise((done) => setTimeout(done, 0));
    }
  renderer.render = render;
  for (const other of others.values()) other.dispose();
  return [...found].map(([name, all]) => [name, all.sort((a, b) => a - b)[all.length >> 1] ?? 0]);
}
