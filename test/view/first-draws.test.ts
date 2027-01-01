import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BufferGeometry,
  Group,
  InstancedMesh,
  InterleavedBufferAttribute,
  Matrix4,
  PerspectiveCamera,
  RawShaderMaterial,
  WebGLRenderTarget,
  type BufferAttribute,
  type WebGLRenderer,
} from 'three';
import {
  FirstDraws,
  tinyCopies,
  tinyLand,
  tinyLike,
  type Use,
} from '../../src/view/first-draws.ts';
import { Copies, type ModelMaterials } from '../../src/view/copies.ts';
import { Floor } from '../../src/view/floor.ts';
import { landCorners } from '../../src/view/land-corners.ts';
import { NearGround } from '../../src/view/near-ground.ts';
import { dropMesh } from '../../src/view/objects/at-rest.ts';
import { meshOf, type ObjectMesh, type ObjectModel } from '../../src/view/objects/model.ts';
import { Raising } from '../../src/view/objects/raising.ts';
import { Rainfall } from '../../src/view/rainfall.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { buildWorld } from '../../src/view/world.ts';

/** What a graphics card has to know about the corners of something. */
function layoutOf(geometry: BufferGeometry): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(geometry.attributes).map(([name, one]) => {
      const { itemSize, normalized } = one;
      const { array } = one as BufferAttribute;
      const rows = one instanceof InterleavedBufferAttribute ? [one.data.stride, one.offset] : [];
      return [name, [array.constructor.name, itemSize, normalized, one.constructor.name, ...rows]];
    }),
  );
}

describe('the first draw with each program', () => {
  it('lays corners out as the ground does, with room for one triangle', () => {
    const { geometry } = new NearGround(40, 2).mesh;
    const tiny = tinyLike(geometry);
    expect(layoutOf(tiny)).toEqual(layoutOf(geometry));
    expect(tiny.getAttribute('position').count).toBe(3);
    expect(tiny.index?.array).toEqual(new Uint32Array(3));
  });

  /** The mesh that `Copies` draws one copy of a model with. */
  function shownOf(mesh: ObjectMesh, moves: boolean): BufferGeometry {
    const material = new RawShaderMaterial();
    const names = ['solid', 'torn', 'bars', 'lines', 'films', 'depth', 'hidden'];
    const materials = Object.fromEntries(names.map((name) => [name, material]));
    const copies = new Copies(() => materials as unknown as ModelMaterials);
    const model = {
      ...{ width: 1, depth: 1, height: 1, lamps: [], windows: [], stands: [] },
      ...{ outside: null, hosted: false, door: null },
      levels: [{ error: 0, mesh, request: () => {} }],
      joints: moves
        ? {
            ...{ count: 1, strays: 0, bones: null, binds: null, address: 5000 },
            motions: { turn: { seconds: 1, loops: true, moments: 10, first: 0 } },
            request: () => {},
          }
        : null,
    } satisfies ObjectModel;
    copies.set([
      { model, matrix: new Matrix4(), state: [0, 0, 0, 0], scale: 1, motion: undefined },
    ]);
    const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
    camera.position.set(0, 1, 20);
    camera.updateMatrixWorld();
    copies.choose(camera, 500);
    return (copies.solids.children[0] as InstancedMesh).geometry;
  }
  const corners = {
    position: new Float32Array(9),
    normal: new Int8Array(12),
    paint: new Uint8Array(12),
    trait: new Uint8Array(12),
    index: new Uint16Array(3),
    parts: [3, 0, 0] as [number, number, number],
  };

  it('lays out all things in one way, whether they stay, move, or go up piece by piece', () => {
    const raising = new Raising();
    raising.bar(0, [0, 0, 0], [0, 1, 0], 0.1, 4);
    const all = [
      shownOf(meshOf(corners), false),
      shownOf(meshOf({ ...corners, joint: new Uint8Array(12) }), true),
      shownOf(raising.build(), false),
    ];
    for (const one of all) expect(layoutOf(one)).toEqual(layoutOf(tinyCopies()));
  });

  it('tells the shaders of what has no joints that nothing moves', () => {
    const still = shownOf(meshOf(corners), false);
    for (const name of ['joint', 'origin', 'pose', 'other']) {
      const rows = still.getAttribute(name);
      const first = [rows.getX(0), rows.getY(0), rows.getZ(0), rows.getW(0)];
      // The same as what a shader reads where a mesh leaves something out.
      expect(first, name).toEqual([0, 0, 0, 1]);
      expect(rows.count, name).toBeGreaterThanOrEqual(name === 'joint' ? 3 : 1);
    }
  });

  it('keeps what others share when a mesh is let go', () => {
    const [gone, kept] = [shownOf(meshOf(corners), false), shownOf(meshOf(corners), false)];
    const shared = kept.getAttribute('joint');
    expect(gone.getAttribute('joint')).toBe(shared);
    let left: string[] = [];
    gone.addEventListener('dispose', () => (left = Object.keys(gone.attributes)));
    dropMesh(gone);
    expect(left).toContain('position');
    expect(left).not.toEqual(expect.arrayContaining(['joint']));
    expect(left).not.toEqual(expect.arrayContaining(['pose']));
  });

  it('knows that the mesh of the planet lies in memory in another way than the ground nearby', () => {
    const planet = new BufferGeometry();
    const { mesh } = buildWorld(
      PRESETS.find(({ id }) => id === 'maren')!,
      24,
    );
    for (const [name, rows] of Object.entries(landCorners(mesh).corners))
      planet.setAttribute(name, rows);
    expect(layoutOf(tinyLand())).toEqual(layoutOf(planet));
    expect(layoutOf(tinyLand())).not.toEqual(layoutOf(new NearGround(40, 2).mesh.geometry));
  });

  it('knows every program that lays prints and stones into the ground', () => {
    const floor = new Floor({}, 8);
    const uses = floor.tinyUses();
    expect(new Set(uses.map(({ material }) => material))).toEqual(new Set(floor.programs));
    for (const { material, corners } of uses) {
      const inputs = [...material.vertexShader.matchAll(/^in vec(\d) (\w+);/gm)];
      expect(inputs.length).toBeGreaterThan(0);
      for (const [, size, name] of inputs)
        expect(corners.getAttribute(name!)?.itemSize, name).toBeGreaterThanOrEqual(Number(size));
    }
  });

  it('knows every program of a shower, and lets the dry days come first', () => {
    const rainfall = new Rainfall({});
    const [picture, eaves] = [new WebGLRenderTarget(8, 8), new WebGLRenderTarget(8, 8)];
    const uses = rainfall.uses(picture, eaves, new BufferGeometry());
    expect(new Set(uses.map(({ material }) => material))).toEqual(new Set(rainfall.programs));
    expect(uses.every(({ isLater }) => isLater)).toBe(true);
    expect(uses.filter(({ into }) => into === eaves)).toHaveLength(1);
  });

  const drawn: { material: unknown; many: boolean }[] = [];
  const renderer = {
    setRenderTarget: () => {},
    render: (scene: Group) => {
      const [thing] = scene.children as InstancedMesh[];
      drawn.push({ material: thing!.material, many: thing instanceof InstancedMesh });
    },
  } as unknown as WebGLRenderer;

  it('draws a few at a time, waits for the card, and never draws the same twice', () => {
    drawn.length = 0;
    const [first, second, late, twin] = [1, 2, 3, 1].map((program) =>
      Object.assign(new RawShaderMaterial(), { program }),
    );
    let isLateReady = false;
    const draws = new FirstDraws(
      renderer,
      (one) => one !== late || isLateReady,
      (one) => (one as unknown as { program: number }).program,
    );
    const into = new WebGLRenderTarget(8, 8);
    const corners = tinyCopies();
    const uses = [late, first, twin, second].map((material): Use => ({
      material: material!,
      corners,
      way: 'many',
      into,
    }));
    draws.expect(uses);
    expect(draws.draw(1)).toBe(1);
    expect([late, first, twin, second].map((one) => draws.awaits(one!))).toEqual([
      ...[true, false, false, true],
    ]);
    expect(draws.draw(5)).toBe(1);
    expect(drawn.map(({ material }) => material)).toEqual([first, second]);
    expect(draws.isCold).toBe(true);
    isLateReady = true;
    expect(draws.draw(5)).toBe(1);
    expect(draws.isCold).toBe(false);
    // Another world with the same programs costs nothing, until the card has lost them.
    draws.expect(uses);
    expect(draws.draw(5)).toBe(0);
    draws.forget();
    draws.expect(uses);
    expect(draws.draw(5)).toBe(3);
  });

  it('leaves what can wait for a calm moment, and counts it only then', () => {
    drawn.length = 0;
    const [later, now, other] = [1, 2, 1].map((program) =>
      Object.assign(new RawShaderMaterial(), { program }),
    ) as unknown as [RawShaderMaterial, RawShaderMaterial, RawShaderMaterial];
    const draws = new FirstDraws(
      renderer,
      () => true,
      (one) => (one as unknown as { program: number }).program,
    );
    const rest = { corners: tinyCopies(), way: 'many', into: new WebGLRenderTarget(8, 8) } as const;
    draws.expect([
      { material: later, ...rest, isLater: true },
      { material: now, ...rest },
    ]);
    expect(draws.draw(5, false)).toBe(1);
    expect(drawn.map(({ material }) => material)).toEqual([now]);
    expect([draws.isCold, draws.isEmpty]).toEqual([false, false]);
    // Another thing with the same program waits as well.
    expect([draws.awaits(other), draws.awaits(other, true)]).toEqual([true, false]);
    // Somebody asks for it.
    draws.add([{ material: later, ...rest }]);
    expect(draws.isCold).toBe(true);
    expect(draws.draw(5, false)).toBe(1);
    expect([draws.awaits(other), draws.isCold]).toEqual([false, false]);
  });

  it('spares a slow card what only saves time, and keeps pictures from it', () => {
    drawn.length = 0;
    const [spare, later] = [new RawShaderMaterial(), new RawShaderMaterial()] as const;
    const draws = new FirstDraws(
      renderer,
      () => true,
      () => null,
    );
    const rest = { corners: tinyCopies(), way: 'many', into: new WebGLRenderTarget(8, 8) } as const;
    const uses: Use[] = [
      { material: spare, ...rest, isLater: true, isSpare: true },
      { material: later, ...rest, isLater: true },
    ];
    let told = 0;
    draws.onSlow = () => (told += 1);
    draws.expect(uses);
    draws.took(700);
    draws.took(700);
    expect(told).toBe(1);
    expect(draws.draw(5)).toBe(1);
    expect(drawn.map(({ material }) => material)).toEqual([later]);
    // The other eyes come once nothing is left, and this one never comes.
    expect([draws.isEmpty, draws.awaits(spare), draws.awaits(later)]).toEqual([true, true, false]);
    // The next world meets the same card.
    draws.expect(uses);
    expect([draws.draw(5), draws.awaits(spare)]).toEqual([0, true]);
  });

  describe('behind a still picture', () => {
    afterEach(() => void vi.useRealTimers());

    /**
     * Draws eight programs, the last two of which can wait, and every other one of which is long, on a card that
     * takes so long for those and a tenth for the others. A new card also gets the two of an eye. The one that is
     * `late` takes as long as a `hiccup`. Before the first, the card still works for some time on the programs
     * that it was `sent`.
     */
    async function behind(
      takes: number,
      most = 30_000,
      hiccup = takes,
      isInFront = true,
      late = 3,
      sent = 0,
    ) {
      vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] });
      const make = (_: unknown, i: number): RawShaderMaterial =>
        new RawShaderMaterial({ fragmentShader: ' '.repeat(i % 2 ? 10 : 90_000) });
      const materials = Array.from({ length: 8 }, make);
      const eye = Array.from({ length: 2 }, make);
      const draws = new FirstDraws(
        renderer,
        () => true,
        () => null,
      );
      const rest = {
        corners: tinyCopies(),
        way: 'many',
        into: new WebGLRenderTarget(8, 8),
      } as const;
      draws.expect(materials.map((material, i) => ({ material, ...rest, isLater: i > 5 })));
      const told: string[] = [];
      const signs = [0];
      let left = sent;
      drawn.length = 0;
      const isLong = (): boolean =>
        (drawn.at(-1)!.material as RawShaderMaterial).fragmentShader.length > 10;
      const all = draws.drawBehind({
        ...{ least: 3000, most },
        drawn: () => {
          const itself =
            drawn.length === 0 ? 0 : drawn.length === late ? hiccup : isLong() ? takes : takes / 10;
          const wait = itself + left;
          left = 0;
          return new Promise((done) => setTimeout(() => done(true), wait));
        },
        isBusy: () => false,
        inFront: () => Promise.resolve(),
        wasInFront: () => isInFront,
        ...{
          isWhole: () => true,
          isAlone: () => true,
          onDraw: () => {},
          shown: () => Promise.resolve(),
          onIdle: () => {},
        },
        onBegin: () => signs.push(performance.now()),
        onNew: () => draws.add(eye.map((material) => ({ material, ...rest, isLater: true }))),
        tell: ({ done, all }) => {
          told.push(`${done}/${all}`);
          signs.push(performance.now());
        },
      });
      await vi.runAllTimersAsync();
      await all;
      const cold = [...materials, ...eye].filter((one) => draws.awaits(one)).length;
      return { left: cold, told, signs };
    }

    it('says nothing to a card that knows the programs, and draws also what can wait', async () => {
      expect(await behind(20)).toMatchObject({ left: 0, told: [] });
    });

    it('takes no card for new that was late once', async () => {
      expect(await behind(20, undefined, 180)).toMatchObject({ left: 0, told: [] });
    });

    it('takes no card for new that is still at the programs it was sent', async () => {
      expect(await behind(20, undefined, 20, true, 3, 570)).toMatchObject({ left: 0, told: [] });
    });

    it('takes a card for new that needs long for those, and gives a sign before the first draw', async () => {
      const { left, told } = await behind(20, undefined, 20, true, 3, 2000);
      expect(left).toBe(0);
      expect(told.slice(0, 2)).toEqual(['0/10', '1/10']);
      expect(told.at(-1)).toBe('10/10');
    });

    it('stays for a world of which the card knows only the way down', async () => {
      const { left, told } = await behind(20, undefined, 440, true, 7);
      expect(left).toBe(0);
      expect(told.at(-1)).toMatch(/^(\d+)\/\1$/);
    });

    it('learns nothing about a card from a page that lies behind others', async () => {
      expect(await behind(1000, undefined, 1000, false)).toMatchObject({ told: [] });
    });

    it('stays until a new card has drawn with all of them, also those of the eyes, and counts', async () => {
      const { left, told } = await behind(700);
      expect(left).toBe(0);
      expect(told).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((done) => `${done}/10`));
    });

    it('lets a short draw follow a long one', async () => {
      await behind(700);
      const lengths = drawn.map(
        ({ material }) => (material as RawShaderMaterial).fragmentShader.length,
      );
      expect(lengths.slice(1).every((length, i) => length !== lengths[i])).toBe(true);
    });

    it('never stays for ever', async () => {
      expect((await behind(700, 2500)).left).toBeGreaterThan(0);
    });

    /**
     * Draws with what all worlds share from the beginning, and with the rest of a world that comes after some time. For
     * as long as the page `settles` the land after that, the card has other work, and every draw takes as long.
     */
    async function ahead(
      takes: number,
      { comes = 3000, settles = 0, shared = 6, most = 30_000 } = {},
    ) {
      vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] });
      const make = (): RawShaderMaterial => new RawShaderMaterial();
      const draws = new FirstDraws(
        renderer,
        () => true,
        () => null,
      );
      const rest = {
        corners: tinyCopies(),
        way: 'many',
        into: new WebGLRenderTarget(8, 8),
      } as const;
      const common = Array.from({ length: shared }, make).map((material) => ({
        material,
        ...rest,
      }));
      const own = Array.from({ length: 4 }, make).map((material) => ({ material, ...rest }));
      let [hasWorld, isWhole] = [false, false];
      drawn.length = 0;
      draws.expect(common);
      setTimeout(() => {
        hasWorld = true;
        draws.expect([...own, ...common]);
      }, comes);
      setTimeout(() => (isWhole = true), comes + settles);
      const told: string[] = [];
      const signs = { idle: [] as number[], begin: [] as number[], fresh: 0 };
      let seen = 0;
      let before = 0;
      await Promise.all([
        draws
          .drawBehind({
            ...{ least: 3000, most, isBusy: () => false },
            drawn: () => {
              const wait = drawn.length > seen ? (hasWorld && !isWhole ? settles : takes) : 10;
              seen = drawn.length;
              return new Promise((done) => setTimeout(() => done(true), wait));
            },
            inFront: () => Promise.resolve(),
            wasInFront: () => true,
            isWhole: () => isWhole,
            isAlone: () => !hasWorld || isWhole,
            onDraw: () => {},
            shown: () => Promise.resolve(),
            onIdle: () => signs.idle.push(performance.now()),
            onBegin: () => signs.begin.push(performance.now()),
            onNew: () => (signs.fresh += 1),
            tell: ({ done, all }) => {
              if (!hasWorld) before = done;
              told.push(all === null ? `${done}` : `${done}/${all}`);
            },
          })
          .then(() => (signs.begin[1] ??= performance.now())),
        vi.runAllTimersAsync(),
      ]);
      const all = drawn.map(({ material }) => material);
      return { told, signs, before, all, left: draws.isEmpty };
    }

    it('begins with what all worlds share, and draws with nothing twice when the world comes', async () => {
      const { told, before, all, left, signs } = await ahead(700);
      expect(before).toBeGreaterThanOrEqual(3);
      expect(told.slice(0, 3)).toEqual(['1', '2', '3']);
      expect(told.at(-1)).toBe('10/10');
      expect([left, all.length, new Set(all).size, signs.fresh]).toEqual([true, 10, 10, 1]);
    });

    it('never counts back, and says how many there are once it knows', async () => {
      const { told } = await ahead(700, { settles: 900 });
      const done = told.map((one) => Number.parseInt(one));
      expect(done).toEqual([...done].sort((a, b) => a - b));
      const first = told.findIndex((one) => one.includes('/'));
      expect(told.slice(first).every((one) => one.endsWith('/10'))).toBe(true);
    });

    it('says nothing ahead to a card that knows the programs, and waits for the world', async () => {
      const { told, signs, left } = await ahead(20);
      expect([told, signs.fresh, left]).toEqual([[], 0, true]);
      expect(signs.idle).toHaveLength(1);
      expect(signs.begin[0]).toBeGreaterThanOrEqual(3000);
    });

    it('takes no card for new that was held up by the land', async () => {
      const { told, signs } = await ahead(20, { comes: 65, settles: 900 });
      expect([told, signs.fresh]).toEqual([[], 0]);
    });

    it('gives the draws of a world that is long in coming as much time as any other', async () => {
      const { left, told } = await ahead(700, { comes: 9000, most: 4000 });
      expect([left, told.at(-1)]).toEqual([true, '10/10']);
      expect((await ahead(700, { comes: 9000, most: 1000 })).left).toBe(false);
    });

    /** Milliseconds that four long draws take one after another, when the page shows a picture so soon. */
    async function longOnes(shown: () => Promise<void>): Promise<number> {
      vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] });
      const draws = new FirstDraws(
        renderer,
        () => true,
        () => null,
      );
      const rest = {
        corners: tinyCopies(),
        way: 'many',
        into: new WebGLRenderTarget(8, 8),
      } as const;
      const fragmentShader = ' '.repeat(90_000);
      draws.expect(
        Array.from({ length: 4 }, () => ({
          material: new RawShaderMaterial({ fragmentShader }),
          ...rest,
        })),
      );
      const start = performance.now();
      let end = start;
      const all = draws.drawBehind({
        ...{ least: 3000, most: 30_000, shown },
        drawn: () => new Promise((done) => setTimeout(() => done(true), 500)),
        ...{
          isBusy: () => false,
          isWhole: () => true,
          isAlone: () => true,
          wasInFront: () => true,
        },
        ...{
          onDraw: () => {},
          onIdle: () => {},
          onBegin: () => {},
          onNew: () => {},
          tell: () => {},
        },
        inFront: () => Promise.resolve(),
      });
      await Promise.all([all.then(() => (end = performance.now())), vi.runAllTimersAsync()]);
      return end - start;
    }

    it('goes on after a long draw once the page has shown it, and waits no longer where nothing shows', async () => {
      const quick = await longOnes(() => new Promise((done) => setTimeout(done, 16)));
      const never = await longOnes(() => new Promise(() => {}));
      // Three pauses between four draws.
      expect(never - quick).toBeCloseTo(3 * (100 - 16), 0);
    });
  });
});
