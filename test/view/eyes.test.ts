import { describe, expect, it } from 'vitest';
import {
  BufferGeometry,
  InstancedMesh,
  PerspectiveCamera,
  RawShaderMaterial,
  Scene,
  Texture,
  type Material,
  type WebGLRenderer,
} from 'three';
import { Eyes, OPENING_SECONDS } from '../../src/view/eyes/eyes.ts';
import { BODY_WATTS } from '../../src/view/eyes/heat.ts';
import type { Moment, Sight } from '../../src/view/eyes/sight.ts';
import { pruned } from '../../src/view/eyes/prune.ts';
import {
  HEAT_FRAGMENT,
  IRON,
  SUIT_PARTS,
  warmObjectFragment,
  warmTerrainFragment,
} from '../../src/view/eyes/shaders.ts';
import { suitLoss } from '../../src/view/eyes/thermal.ts';
import type { ShownColony } from '../../src/view/shown.ts';
import type { Town } from '../../src/view/town.ts';
import { Work } from '../../src/view/work.ts';

describe('opening an eye', () => {
  const eyes = (): Eyes => new Eyes(null as unknown as WebGLRenderer, {}, new Map(), 0);

  it('takes its time, stops when it is open, and leaves nothing when it is shut', () => {
    const one = eyes();
    expect(one.advance(1)).toBe(false);
    expect(one.isOpen).toBe(false);
    one.set('heat');
    expect(one.advance(OPENING_SECONDS / 2)).toBe(true);
    expect(one.isOpen).toBe(true);
    expect(one.advance(OPENING_SECONDS)).toBe(true);
    expect(one.advance(1)).toBe(false);
    one.set(null);
    expect(one.advance(OPENING_SECONDS / 2)).toBe(true);
    expect(one.isOpen).toBe(true);
    one.advance(OPENING_SECONDS);
    expect(one.isOpen).toBe(false);
    expect(one.advance(1)).toBe(false);
  });

  it('can be open or shut at once', () => {
    const one = eyes();
    one.set('heat', true);
    expect(one.isOpen).toBe(true);
    expect(one.advance(1)).toBe(false);
    one.set(null, true);
    expect(one.isOpen).toBe(false);
  });

  it('changes its look without opening again', () => {
    const one = eyes();
    one.set('heat', true);
    one.set('heat:iron');
    expect(one.isOpen).toBe(true);
    expect(one.advance(1)).toBe(false);
    one.set(null);
    one.advance(OPENING_SECONDS / 2);
    one.advance(OPENING_SECONDS);
    expect(one.isOpen).toBe(false);
  });
});

describe('what an eye waits for', () => {
  it('includes what it adds to the scene', () => {
    const one = new Eyes(null as unknown as WebGLRenderer, {}, new Map(), 0);
    const crate = new RawShaderMaterial();
    const sight: Sight = {
      tell: () => undefined,
      forget: () => undefined,
      hold: () => true,
      materialFor: () => null,
      drawsExtra: [crate],
      over: '',
      uniforms: {},
    };
    Object.assign(one, { made: { stores: () => sight }, isReady: (of: unknown) => of !== crate });
    const wished: unknown[] = [];
    one.onWish = (kind) => wished.push(kind);
    expect(one.isWaiting).toBe(false);
    one.set('stores');
    expect(wished).toEqual(['stores']);
    expect([...one.foreseen()][0]!.extra.materials).toContain(crate);
    expect(one.isWaiting).toBe(true);
    one.advance(OPENING_SECONDS / 2);
    expect(one.isOpen).toBe(false);
    one.isReady = () => true;
    one.advance(OPENING_SECONDS / 2);
    expect([one.isOpen, one.isWaiting]).toEqual([true, false]);
  });
});

describe('changing from one eye to another', () => {
  it('lets the first one forget its towns once the second is fully open', () => {
    const eyes = new Eyes(null as unknown as WebGLRenderer, {}, new Map(), 0);
    const forgotten: Town[] = [];
    const sight = (kind: string): Sight => ({
      tell: () => undefined,
      forget: (town) => kind === 'heat' && forgotten.push(town),
      hold: () => true,
      materialFor: () => null,
      over: '',
      uniforms: {},
    });
    Object.assign(eyes, { made: { heat: () => sight('heat'), stores: () => sight('stores') } });
    const town = {} as Town;
    const follow = (): void => eyes.follow([{ town } as ShownColony], {} as Moment);
    eyes.set('heat', true);
    follow();
    eyes.set('stores');
    eyes.advance(OPENING_SECONDS / 2);
    follow();
    expect(forgotten).toHaveLength(0);
    eyes.advance(OPENING_SECONDS);
    expect(forgotten).toEqual([town]);
  });
});

describe('an eye that has never drawn an object', () => {
  /** Lets an eye draw things until it has met them all. Returns how many of them each picture showed. */
  const meets = (names: readonly string[]): number[] => {
    const shown: string[][] = [];
    const scene = new Scene();
    const things = names.map((name) => {
      const thing = new InstancedMesh(new BufferGeometry(), new RawShaderMaterial({ name }), 1);
      scene.add(thing);
      return thing;
    });
    const nothing = (): void => undefined;
    const renderer = {
      ...{ setRenderTarget: nothing, setClearColor: nothing, clear: nothing },
      render: () =>
        shown.push(things.flatMap(({ material }) => (material.visible ? [material.name] : []))),
    };
    const eyes = new Eyes(renderer as unknown as WebGLRenderer, {}, new Map(), 0);
    const sight: Sight = {
      tell: nothing,
      forget: nothing,
      hold: () => true,
      materialFor: ({ name }) => new RawShaderMaterial({ name }),
      over: '',
      uniforms: {},
    };
    // Things of one name share a program, as the walls of all houses do.
    const programOf = ({ name }: Material): number => names.indexOf(name);
    Object.assign(eyes, { made: { stores: () => sight }, work: new Work(), programOf });
    const camera = new PerspectiveCamera();
    const image = Object.assign(new Texture(), { image: { width: 8, height: 8 } });
    const draw = (): Texture =>
      eyes.draw({ scene, camera, image, each: (_, step) => step({} as Town) }, nothing);
    eyes.set('stores', true);
    draw();
    while (eyes.advance(1) && shown.length < 200) {
      expect(eyes.isSettled).toBe(false);
      draw();
    }
    expect(eyes.isSettled).toBe(true);
    return shown.map((one) => one.length);
  };

  it('meets one program in each picture, and stays faint until it has met them all', () => {
    expect(meets(['wall', 'glass', 'post'])).toEqual([0, 1, 2, 3]);
  });

  it('does not wait for each of many models that share their programs', () => {
    const models = Array.from({ length: 42 }, () => ['wall', 'glass', 'post']).flat();
    expect(meets(models)).toEqual([0, 42, 84, 126]);
  });
});

describe('an eye between pictures', () => {
  /** An eye that needs three pieces of work for each state of a colony. */
  const lazy = (): { eyes: Eyes; work: Work; told: unknown[] } => {
    const [told, known]: [unknown[], Set<unknown>] = [[], new Set()];
    const sight: Sight = {
      prepare: ({ state }) =>
        known.has(state)
          ? null
          : (function* () {
              yield;
              yield;
              known.add(state);
            })(),
      tell: ({ state }) => told.push(state),
      forget: () => undefined,
      hold: () => true,
      materialFor: () => null,
      over: '',
      uniforms: {},
    };
    const eyes = new Eyes(null as unknown as WebGLRenderer, {}, new Map(), 0);
    const work = new Work();
    Object.assign(eyes, { made: { stores: () => sight }, work });
    return { eyes, work, told };
  };
  const town = {} as Town;
  const colony = (state: string): ShownColony[] => [{ town, state } as unknown as ShownColony];
  /** One picture of the page, and the work after it. */
  const picture = async (eyes: Eyes, work: Work, state: string): Promise<void> => {
    eyes.advance(OPENING_SECONDS);
    eyes.follow(colony(state), {} as Moment);
    work.finish();
    await Promise.resolve();
  };

  it('opens after the picture that shows the touch, and once its work is done', async () => {
    const { eyes, work, told } = lazy();
    eyes.set('stores');
    expect(eyes.advance(1)).toBe(false);
    eyes.follow(colony('first'), {} as Moment);
    expect(work.has('now')).toBe(true);
    expect(eyes.advance(1)).toBe(false);
    work.finish();
    await Promise.resolve();
    expect(eyes.advance(1)).toBe(true);
    eyes.follow(colony('first'), {} as Moment);
    expect(told).toEqual(['first']);
  });

  it('shows what was true until it has worked out what is', async () => {
    const { eyes, work, told } = lazy();
    eyes.set('stores');
    for (let i = 0; i < 3; i += 1) await picture(eyes, work, 'first');
    eyes.follow(colony('second'), {} as Moment);
    expect(told).not.toContain('second');
    work.finish();
    await Promise.resolve();
    eyes.follow(colony('second'), {} as Moment);
    expect(told.at(-1)).toBe('second');
  });

  it('leaves the work of an eye that nobody wants any more', () => {
    const { eyes, work } = lazy();
    eyes.set('stores');
    eyes.follow(colony('first'), {} as Moment);
    eyes.set(null);
    eyes.follow(colony('first'), {} as Moment);
    expect(work.has()).toBe(false);
  });
});

const WARM_OBJECT_FRAGMENT = warmObjectFragment();
const WARM_TERRAIN_FRAGMENT = warmTerrainFragment();

describe('shaders of the eyes', () => {
  it('name far fewer textures than a graphics card has to offer', () => {
    for (const shader of [HEAT_FRAGMENT, WARM_OBJECT_FRAGMENT, WARM_TERRAIN_FRAGMENT]) {
      const textures = shader.match(/uniform\s+(?:highp\s+)?sampler\w+/g) ?? [];
      expect(textures.length).toBeLessThanOrEqual(14);
      expect(shader.match(/void main\(\)/g)).toHaveLength(1);
      expect(shader.split('{').length).toBe(shader.split('}').length);
    }
    // What is broken or carried away in the ordinary picture has to be gone here as well.
    expect(WARM_OBJECT_FRAGMENT).toContain('bool isCarriedOff()');
    expect(WARM_OBJECT_FRAGMENT).toContain('vec2 brokenAt(');
  });

  it('take nothing from the ordinary picture but its shapes', () => {
    // No paint, no light, and no look through glass: only what says where things are or how warm.
    for (const shader of [WARM_OBJECT_FRAGMENT, WARM_TERRAIN_FRAGMENT])
      for (const word of ['uWindowLight', 'uStarLight', 'uAirTables', 'uPlain', 'uExposure'])
        expect(shader).not.toContain(word);
    expect(WARM_OBJECT_FRAGMENT).not.toContain('grayOf(vColor)');
    expect(HEAT_FRAGMENT).not.toMatch(/texture\(uImage/);
  });

  it('give the colors of a camera an even way from dark to bright', () => {
    const levels = IRON.map(([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b);
    levels.slice(1).forEach((level, i) => expect(level).toBeGreaterThan(levels[i]!));
    expect(levels[0]!).toBeLessThan(25);
    expect(levels.at(-1)!).toBeGreaterThan(240);
  });

  it('let a body in a suit lose what it eats, and no more', () => {
    for (const isSealed of [true, false]) {
      const { cloth, radiator } = suitLoss(BODY_WATTS, isSealed);
      expect(cloth * 3.1 * 0.93 + radiator * 0.1).toBeCloseTo(BODY_WATTS, 6);
    }
    expect(BODY_WATTS).toBeGreaterThan(100);
    expect(BODY_WATTS).toBeLessThan(140);
    expect(SUIT_PARTS.visor).toBeGreaterThan(SUIT_PARTS.gloves);
    expect(SUIT_PARTS.gloves).toBeGreaterThan(SUIT_PARTS.trunk);
  });

  it('keep what main can reach, and every switch', () => {
    const shader = pruned(`
precision highp float; // a comment { that opens
uniform sampler2D uUsed;
uniform sampler2D uIdle;
#ifdef ONE
const vec2 PAIR[2] = vec2[](vec2(1.0), vec2(2.0));
#endif
struct Thing {
  float a;
};
float inner(vec2 at) { return texture(uUsed, at).r; }
float outer(vec2 at) { return inner(at); }
float idle() { return texture(uIdle, vec2(0.0)).r; }
layout(location = 0) out vec4 outColor;
void main() {
#ifdef ONE
  outColor = vec4(outer(PAIR[0]));
#endif
}
`);
    expect(shader).toContain('uUsed');
    expect(shader).toContain('PAIR[2]');
    expect(shader).toContain('float inner');
    expect(shader).not.toContain('uIdle');
    expect(shader).not.toContain('Thing');
    expect(shader.match(/^#ifdef ONE$/gm)).toHaveLength(2);
  });
});
