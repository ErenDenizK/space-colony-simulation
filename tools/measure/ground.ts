/**
 * Times the ground with one part of its shader left out at a time.
 *
 * The ground covers most of a picture and does far more for each pixel than anything else. Its
 * shader is compiled anew without each part, because a card also has to keep room for whatever a
 * part might need, even where a branch skips it.
 */

import type { Camera, Mesh, Object3D, RawShaderMaterial, WebGLRenderer } from 'three';

/** What to look for in the shader, and what to put behind it. */
type Cut = readonly [head: string, cut: string];

/** Each of these ends a function before it does its work, with a result that changes nothing. */
export const GROUND_PARTS: Readonly<Record<string, readonly Cut[]>> = {
  'one flat color': [
    ['void main() {\n  vec3 fromCenter', 'outColor = vec4(uPlain * 0.1, 1.0); return;'],
  ],
  'without its light': [
    [
      'Light lightAt(vec3 p, vec3 n, float open, vec3 ground) {',
      'return Light(uStarLight * 0.1, uStarLight * 0.1, uStarLight * 0.05, vec3(0.0), vec3(0.0));',
    ],
  ],
  'without the maps of shadow': [
    ['float starShadow(vec3 p, vec3 n) {', 'return 1.0;'],
    ['float lampReach(vec3 p, vec3 n) {', 'return 0.0;'],
  ],
  'without the shade of clouds': [
    ['vec2 cloudField(vec3 onSphere) {', 'return vec2(0.0);'],
    ['float veilAt(vec3 onSphere) {', 'return 0.0;'],
  ],
  'without craters': [
    ['  Craters all = Craters(vec3(0.0), 0.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0);', 'return all;'],
  ],
  'without rock and stones': [
    [
      '  land = Land(walls, 0.1, 0.0, 0.5, 0.5, 0.5);',
      'cover.deep = 9.0; cover.coarse = 0.0; return cover;',
    ],
    [
      'vec3 rockColor(vec3 p, vec3 on, vec3 up, float size, float foot, float chance, float away, inout vec3 n) {',
      'return uRubble;',
    ],
  ],
  'without grain and drifts': [
    [
      'vec3 groundColor(vec3 p, vec3 planet, float level, float soft, float climate) {',
      'return uPlain;',
    ],
    [
      'float grain(vec2 at, vec3 planet, float bare, inout vec3 n, inout float open, inout float tone) {',
      'return 0.0;',
    ],
  ],
  'without the floor near the eye': [
    [
      '  skin.day = smoothstep(-0.02, 0.14, dot(n, uStarDirection));',
      'skin.film = skin.powder = skin.crust = 0.0; skin.snow = cover; skin.lit = skin.lamp = skin.foot = 1.0; return skin;',
    ],
  ],
  'without the edge of the sea': [
    ['  if (reach <= 0.001 || sea > 9.0 || depth > 4.5 * uTrain.w) return shore;', 'return shore;'],
    [
      'void wash(vec3 p, vec4 coast, vec2 fall, float foot, float away, inout Shore shore, inout vec3 n, inout float open, inout Cover cover, inout Land land) {',
      'return;',
    ],
  ],
  'without the look of water': [
    [
      'vec3 waterAt(vec3 p, vec3 up, vec3 eye, float away, vec3 bed, vec3 planet, Light level, Shore shore) {',
      'return uSeaColor * 0.1;',
    ],
  ],
  'without what water mirrors': [
    ['vec3 skyToward(vec3 from, vec3 ray, float spread) {', 'return uNight;'],
    [
      'vec3 lampsOnWater(vec3 p, vec3 n, vec3 eye, float ahead, float variance) {',
      'return vec3(0.0);',
    ],
  ],
  'without waves on the water': [
    ['  Waves w = Waves(vec2(0.0), 0.0, 0.0, 0.0);', 'w.lost = 0.01; w.blind = 1.0; return w;'],
  ],
};

/** Puts the cuts of a part into the shader of the ground. */
export function shaderWithout(shader: string, cuts: readonly Cut[]): string {
  return cuts.reduce((text, [head, cut]) => {
    if (text.split(head).length !== 2) throw new Error(`The ground no longer has "${head}" once.`);
    return text.replace(head, () => `${head}\n  ${cut}`);
  }, shader);
}

interface Lab {
  renderer: WebGLRenderer;
  prepare(shot: unknown): Promise<unknown>;
  shoot(shot: unknown): unknown;
  goOn(seconds: number): void;
}

/**
 * Runs in the page. Returns the middle of the times of all pictures in milliseconds, for the whole
 * picture first. The parts take turns, so whatever else the machine does slows all of them alike.
 */
export async function timeGround(
  shot: Record<string, unknown>,
  pictures: number,
): Promise<[part: string, milliseconds: number][]> {
  const { lab } = window as never as { lab: Lab };
  await lab.prepare(shot);
  lab.shoot(shot);
  const { renderer } = lab;
  const gl = renderer.getContext();
  const { render } = renderer;
  const names = ['the whole picture', ...Object.keys(GROUND_PARTS)];
  const others = new Map<string, RawShaderMaterial>();
  /** The same material without a part. It shares its numbers and stays ready for the next turn. */
  const without = (whole: RawShaderMaterial, part: string): RawShaderMaterial => {
    const cuts = GROUND_PARTS[part];
    if (!cuts) return whole;
    const key = `${whole.uuid} ${part}`;
    let other = others.get(key);
    if (!other) {
      other = whole.clone();
      other.uniforms = whole.uniforms;
      other.fragmentShader = shaderWithout(whole.fragmentShader, cuts);
      others.set(key, other);
    }
    return other;
  };
  let part = names[0]!;
  renderer.render = (things: Object3D, camera: Camera): void => {
    const changed: [Mesh, Mesh['material']][] = [];
    if (renderer.getRenderTarget()?.texture.name === 'scene')
      things.traverseVisible((thing) => {
        if (!/ground$/.test(thing.name)) return;
        const mesh = thing as Mesh;
        changed.push([mesh, mesh.material]);
        mesh.material = without(mesh.material as RawShaderMaterial, part);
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
