/**
 * What the walk of `tools/flow.ts` hides in the page before anything of the page runs. It notes each gap
 * between two pictures and what ran in it, how long an answer took to be seen, and what lies on the card.
 *
 * The page knows nothing of it. It takes the place of the methods of the few objects through which everything
 * goes, and of the calls to the card that can keep the page waiting, and measures them from outside. So
 * two builds can be compared even if one of them is older than this tool.
 */

import { watchHands, type Answered, type Hands } from './answers.ts';

/** Two pictures further apart than this are noted, in milliseconds. */
export const GAP_MS = 50;

/** A gap between two pictures. Times are those of `performance.now()` in milliseconds. */
export interface Gap {
  step: string;
  at: number;
  ms: number;
  /** Time in our own steps, each without the steps inside it. The name is the way to it. */
  parts: Record<string, number>;
}

/** A long task as the browser saw it, with the scripts in it, if it names them. */
export interface LongTask {
  at: number;
  ms: number;
  scripts: { name: string; at: number; ms: number }[];
}

/** What the page has noted since it was asked last. */
export interface Noted {
  gaps: Gap[];
  tasks: LongTask[];
  answers: Answered[];
  /** Every time between two pictures of the step. */
  frames: number[];
  /** When the step began, when its world was first seen, and when nothing of it was left out any more. */
  began: number;
  first: number | null;
  complete: number | null;
  /** When something of the world was seen for the first time, be it a still picture. */
  still: number | null;
  /** Each time until then at which the page gave a sign: other words, or another picture. */
  signs: number[];
  /** When a colony that landed in this step was seen from above for the first time. */
  arrived: number | null;
  /** Bytes on the card, as they were asked for. */
  textures: number;
  buffers: number;
  /** The largest images there, each with its size in texels, and how many are alike. */
  largest: { name: string; count: number; bytes: number }[];
  /** The moment of all this, by the clock of the page and by that of the computer. */
  now: number;
  origin: number;
}

export interface Flow {
  /** Begins a step. With `isLeaving`, the world that is shown now does not count. */
  begin(step: string, isLeaving?: boolean): void;
  noted(): Noted;
  /**
   * Puts another page in front of this one, or takes it away again. A browser without a window never does that
   * by itself, so the page is told as if it had, and gets no pictures meanwhile.
   */
  cover(isCovered: boolean): void;
  /** Whether nothing of a new world is left out any more. */
  isComplete(): boolean;
  /** Takes a few milliseconds under a name of its own, so that a profile can be laid over the clock. */
  flowSync(): number;
}

/** The objects of the page whose methods are measured, by the way to them from `window.page`. */
const WATCHED = ['visit', 'face', 'view', 'view.camera', 'view.stage', 'view.stage.programs'];

/** Runs in the page, so it can use nothing from outside of itself. */
export function hideProbe({
  gapMs,
  isBlind,
  watched,
  handsFrom,
}: {
  gapMs: number;
  /** Draws nothing. Without a card, the processor would do its work and hide what the page does. */
  isBlind: boolean;
  watched: readonly string[];
  /** The text of `watchHands`, because this function can use nothing from outside of itself. */
  handsFrom: string;
}): void {
  /** A step inside others. The same step on another way is another one. */
  interface Mark {
    name: string;
    self: number;
    picture: number;
    inside: Map<string, Mark>;
  }
  type Method = (this: unknown, ...words: unknown[]) => unknown;
  const markOf = (name: string): Mark => ({ name, self: 0, picture: -1, inside: new Map() });
  const root = markOf('');
  let here = root;
  /** Time in the steps inside the one that runs. */
  let within = 0;
  let touched: Mark[] = [];
  let picture = 0;
  const add = (mark: Mark, ms: number): void => {
    if (mark.picture !== picture) {
      mark.picture = picture;
      mark.self = 0;
      touched.push(mark);
    }
    mark.self += ms;
  };
  const measured = (label: string, method: Method): Method =>
    function (...words) {
      const outer = here;
      const outerWithin = within;
      let mark = outer.inside.get(label);
      if (!mark) {
        mark = markOf(outer.name ? `${outer.name} > ${label}` : label);
        outer.inside.set(label, mark);
      }
      here = mark;
      within = 0;
      const start = performance.now();
      try {
        return method.apply(this, words);
      } finally {
        const ms = performance.now() - start;
        add(mark, ms - within);
        here = outer;
        within = outerWithin + ms;
      }
    };

  // ---- The card
  const card = { textures: 0, buffers: 0 };
  interface Held {
    kind: keyof typeof card;
    levels: Map<string, number>;
    /** What it is, such as `1024 x 1024 x 8 of 0x881a`. */
    name: string;
  }
  const sizes = new WeakMap<object, Held>();
  const all = new Set<Held>();
  const keep = (
    thing: object | null,
    kind: keyof typeof card,
    level: string,
    bytes: number,
    name = '',
  ): void => {
    if (!thing) return;
    let own = sizes.get(thing);
    if (!own) {
      sizes.set(thing, (own = { kind, levels: new Map(), name }));
      all.add(own);
    }
    card[kind] += bytes - (own.levels.get(level) ?? 0);
    own.levels.set(level, bytes);
  };
  const drop = (thing: object | null): void => {
    const own = thing && sizes.get(thing);
    if (!own) return;
    for (const bytes of own.levels.values()) card[own.kind] -= bytes;
    sizes.delete(thing);
    all.delete(own);
  };
  const gl = WebGL2RenderingContext.prototype;
  const proto = gl as unknown as Record<string, Method>;
  /** Bytes for one pixel of a format. One that is not listed counts as four. */
  const WIDE: [number, readonly number[]][] = [
    [1, [gl.R8, gl.R8UI, gl.RED, gl.ALPHA, gl.LUMINANCE]],
    [2, [gl.RG8, gl.R16F, gl.RGB565, gl.RGBA4, gl.RGB5_A1, gl.DEPTH_COMPONENT16, gl.R16UI]],
    [8, [gl.RGBA16F, gl.RG32F, gl.DEPTH32F_STENCIL8, gl.RGBA16UI]],
    [16, [gl.RGBA32F, gl.RGBA32UI]],
  ];
  const bytesOf = (format: number): number =>
    WIDE.find(([, formats]) => formats.includes(format))?.[0] ?? 4;
  const nameOf = (format: number, ...size: (number | undefined)[]): string =>
    `${size.join(' x ')} of 0x${format.toString(16)}`;
  const isCube = (target: number): boolean =>
    target >= gl.TEXTURE_CUBE_MAP && target <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z;
  const boundTo = (context: WebGL2RenderingContext, target: number): WebGLTexture | null => {
    const what = isCube(target)
      ? gl.TEXTURE_BINDING_CUBE_MAP
      : target === gl.TEXTURE_2D_ARRAY
        ? gl.TEXTURE_BINDING_2D_ARRAY
        : target === gl.TEXTURE_3D
          ? gl.TEXTURE_BINDING_3D
          : gl.TEXTURE_BINDING_2D;
    return context.getParameter(what) as WebGLTexture | null;
  };
  /** What is noted before a call goes on to the card. */
  const seen: Record<string, (context: WebGL2RenderingContext, words: never[]) => void> = {
    texStorage2D: (context, [target, levels, format, width, height]: number[]) =>
      keep(
        boundTo(context, target!),
        'textures',
        'all',
        width! * height! * bytesOf(format!) * (levels! > 1 ? 4 / 3 : 1) * (isCube(target!) ? 6 : 1),
        nameOf(format!, width, height),
      ),
    texStorage3D: (context, [target, levels, format, width, height, depth]: number[]) =>
      keep(
        boundTo(context, target!),
        'textures',
        'all',
        width! * height! * depth! * bytesOf(format!) * (levels! > 1 ? 4 / 3 : 1),
        nameOf(format!, width, height, depth),
      ),
    texImage2D: (context, words: unknown[]) => {
      const [target, level, format] = words as number[];
      const image = words[5] as { width?: number; height?: number } | undefined;
      const [width, height] =
        words.length > 6 ? (words.slice(3, 5) as number[]) : [image?.width, image?.height];
      const bytes = (width ?? 0) * (height ?? 0) * bytesOf(format!);
      const name = nameOf(format!, width, height);
      keep(boundTo(context, target!), 'textures', `${target} ${level}`, bytes, name);
    },
    texImage3D: (context, [target, level, format, width, height, depth]: number[]) =>
      keep(
        boundTo(context, target!),
        'textures',
        String(level),
        width! * height! * depth! * bytesOf(format!),
        nameOf(format!, width, height, depth),
      ),
    generateMipmap: (context, [target]: number[]) => {
      const texture = boundTo(context, target!);
      const own = texture && sizes.get(texture);
      // One of `texStorage2D` has room for all of its levels already.
      if (!own || own.levels.has('all')) return;
      let first = 0;
      for (const [level, bytes] of own.levels) if (/(^| )0$/.test(level)) first += bytes;
      keep(texture, 'textures', 'smaller', first / 3);
    },
    renderbufferStorage: (context, [, format, width, height]: number[]) =>
      keep(
        context.getParameter(gl.RENDERBUFFER_BINDING) as object | null,
        'textures',
        'all',
        width! * height! * bytesOf(format!),
        nameOf(format!, width, height),
      ),
    renderbufferStorageMultisample: (context, [, samples, format, width, height]: number[]) =>
      keep(
        context.getParameter(gl.RENDERBUFFER_BINDING) as object | null,
        'textures',
        'all',
        width! * height! * bytesOf(format!) * Math.max(1, samples!),
        `${nameOf(format!, width, height)} with ${samples} samples`,
      ),
    bufferData: (context, [target, data, , , length]: unknown[]) => {
      const binding: Record<number, number> = {
        [gl.ARRAY_BUFFER]: gl.ARRAY_BUFFER_BINDING,
        [gl.ELEMENT_ARRAY_BUFFER]: gl.ELEMENT_ARRAY_BUFFER_BINDING,
        [gl.UNIFORM_BUFFER]: gl.UNIFORM_BUFFER_BINDING,
        [gl.PIXEL_UNPACK_BUFFER]: gl.PIXEL_UNPACK_BUFFER_BINDING,
        [gl.PIXEL_PACK_BUFFER]: gl.PIXEL_PACK_BUFFER_BINDING,
      };
      const what = binding[target as number];
      if (what === undefined) return;
      const view = data as { byteLength?: number; BYTES_PER_ELEMENT?: number } | number | null;
      const bytes =
        typeof view === 'number'
          ? view
          : length
            ? Number(length) * (view?.BYTES_PER_ELEMENT ?? 1)
            : (view?.byteLength ?? 0);
      keep(context.getParameter(what) as object | null, 'buffers', 'all', bytes);
    },
    deleteTexture: (_, [texture]: (object | null)[]) => drop(texture ?? null),
    deleteRenderbuffer: (_, [buffer]: (object | null)[]) => drop(buffer ?? null),
    deleteBuffer: (_, [buffer]: (object | null)[]) => drop(buffer ?? null),
  };
  for (const [name, note] of Object.entries(seen)) {
    const method = proto[name]!;
    const own = measured(`card.${name}`, method);
    proto[name] = function (...words) {
      note(this as WebGL2RenderingContext, words as never[]);
      return own.apply(this, words);
    };
  }
  const DRAWS = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'];
  for (const name of DRAWS) proto[name] = isBlind ? () => {} : measured('card.draw', proto[name]!);
  for (const name of ['clear', 'blitFramebuffer', 'drawRangeElements'])
    proto[name] = isBlind ? () => {} : measured(`card.${name}`, proto[name]!);
  // Each of these can make the page wait until the card has an answer.
  for (const name of [
    'linkProgram compileShader getProgramParameter getShaderParameter getProgramInfoLog',
    'getActiveUniform getActiveAttrib getUniformLocation getAttribLocation getUniformBlockIndex',
    'texSubImage2D texSubImage3D bufferSubData readPixels getError finish',
    'clientWaitSync getBufferSubData checkFramebufferStatus',
  ].flatMap((names) => names.split(' ')))
    proto[name] = measured(`card.${name}`, proto[name]!);

  // ---- What comes from the workers. The browser unpacks it when somebody first looks at it.
  const data = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'data')!;
  Object.defineProperty(MessageEvent.prototype, 'data', {
    ...data,
    get: measured('unpack a message', data.get as Method) as () => unknown,
  });

  // ---- The page
  type Things = Record<string, unknown>;
  let page: Things | undefined;
  const watch = (made: Things): void => {
    for (const way of watched) {
      const thing = way.split('.').reduce<unknown>((one, name) => (one as Things)?.[name], made);
      if (!thing) continue;
      const kind = Object.getPrototypeOf(thing) as Things;
      const label = way.split('.').at(-1)!;
      for (const [name, { value, writable }] of Object.entries(
        Object.getOwnPropertyDescriptors(kind),
      ))
        if (name !== 'constructor' && typeof value === 'function' && writable)
          kind[name] = measured(`${label}.${name}`, value as Method);
    }
  };
  Object.defineProperty(window, 'page', {
    configurable: true,
    get: () => page,
    set: (made: Things) => {
      page = made;
      watch(made);
    },
  });

  // ---- Another page in front
  const nextPicture = window.requestAnimationFrame.bind(window);
  const forget = window.cancelAnimationFrame.bind(window);
  let isCovered = false;
  /** Pictures that were asked for while nobody could see the page. Their numbers are below zero. */
  const held = new Map<number, FrameRequestCallback>();
  let heldSoFar = 0;
  window.requestAnimationFrame = (draw) => {
    if (!isCovered) return nextPicture(draw);
    heldSoFar -= 1;
    held.set(heldSoFar, draw);
    return heldSoFar;
  };
  window.cancelAnimationFrame = (id) => {
    if (!held.delete(id)) forget(id);
  };
  const cover = (wanted: boolean): void => {
    isCovered = wanted;
    Object.defineProperties(document, {
      hidden: { configurable: true, value: wanted },
      visibilityState: { configurable: true, value: wanted ? 'hidden' : 'visible' },
    });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    if (wanted) return;
    for (const draw of held.values()) nextPicture(draw);
    held.clear();
  };

  // ---- The clock
  let step = 'open';
  let noted = { gaps: [] as Gap[], frames: [] as number[] };
  let tasks: LongTask[] = [];
  let began = 0;
  let isLeaving = false;
  let hadWorld = false;
  let first: number | null = null;
  let complete: number | null = null;
  let still: number | null = null;
  let signs: number[] = [];
  let hasSign = false;
  let arrived: number | null = null;
  /** The colony that was there when the step began. */
  let runBefore: unknown = null;
  let lastSlide = 0;
  let lastAsked = 0;
  let last = performance.now();
  const lookAtWorld = (now: number): void => {
    if (complete !== null || !page || now - lastAsked < (first === null ? 0 : 100)) return;
    lastAsked = now;
    const { visit, view, ready } = page as unknown as {
      visit: { worldReady: boolean };
      view: { slide: number; stage: { isComplete: boolean } };
      ready: () => boolean;
    };
    if (isLeaving) {
      isLeaving = visit.worldReady;
      return;
    }
    // This looks at the picture that was drawn before.
    if (first === null && visit.worldReady && Math.abs(view.slide) < 1) {
      const live = document.querySelector('#view');
      // A still one may lie over it, until it is good enough to be shown.
      if (!live || !isClear(live)) first = now;
    }
    if (first !== null && ready() && view.stage.isComplete) complete = now;
  };
  const make = new Function(`return (${handsFrom})`) as () => typeof watchHands;
  const hands: Hands = make()(() => step);

  /** What the page shows of itself, once it is there. */
  interface Shown {
    visit: { day: number; run: unknown; running: boolean; worldReady: boolean };
    view: {
      position: number;
      slide: number;
      camera: {
        isFree: boolean;
        orbit: { size: number; lean: number; round: number; over: number };
        at: { heading: number; focus: { x: number; y: number; z: number } | null };
      };
      stage: { isComplete: boolean; solids: { visible: boolean } };
    };
  }
  /** Where the eye is. A tenth of the way, a tenth of the size, and a tenth of a turn count alike. */
  const eyeOf = ({ view }: Shown): number[] => {
    const { camera, position, slide } = view;
    if (!camera.isFree) return [position, slide, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const { size, lean, round, over } = camera.orbit;
    const { heading, focus } = camera.at;
    const place = focus ? [focus.x, focus.y, focus.z].map((meters) => meters / size) : [0, 0, 0];
    const turned = [Math.cos(heading), Math.sin(heading), lean, round, over];
    return [position, slide, Math.log(size), ...turned, ...place];
  };

  /** Whether something large that shows a picture lies over the middle of the page, beside the live one. */
  const hasStill = (): boolean => {
    const isLarge = (node: Element): boolean => {
      const { left, right, top, bottom, width, height } = node.getBoundingClientRect();
      const [x, y] = [innerWidth / 2, innerHeight / 2];
      const isThere = left < x && right > x && top < y && bottom > y;
      return isThere && width * height > (innerWidth * innerHeight) / 4 && !isClear(node);
    };
    const shows = (node: Element): boolean => {
      if (node instanceof HTMLImageElement) return node.complete && node.naturalWidth > 0;
      if (node instanceof HTMLElement && node.dataset['still'] === undefined)
        return getComputedStyle(node).backgroundImage.includes('url(');
      return true;
    };
    // Not by a look at a point, because what no hand can touch would not be found there.
    return [...document.querySelectorAll('img, svg, [data-still], body, body > div')].some(
      (node) => isLarge(node) && shows(node),
    );
  };
  const isClear = (node: Element): boolean => Number(getComputedStyle(node).opacity) < 0.1;
  new MutationObserver((changes) => {
    hasSign ||= changes.some(({ target }) => Boolean(target.textContent?.trim()));
  }).observe(document, { subtree: true, childList: true, characterData: true });

  /** Runs once a picture is done, and with it all that the page did for it. */
  const lookAfter = (): void => {
    const now = performance.now();
    const shown = page as unknown as Shown | undefined;
    if (first === null) {
      // Another world comes in place of the last one, which is a picture too.
      if (still === null && !hadWorld && hasStill()) {
        still = now;
        hasSign = true;
      }
      if (shown && shown.view.slide !== lastSlide) {
        lastSlide = shown.view.slide;
        hasSign = true;
      }
      if (hasSign) signs.push(now);
      hasSign = false;
    }
    hands.look(now, shown?.visit.worldReady ? { eye: eyeOf(shown), day: shown.visit.day } : null);
    if (arrived === null && shown) {
      const { visit, view } = shown;
      const isNew = visit.run !== null && visit.run !== runBefore && !visit.running;
      if (isNew && view.stage.solids.visible && view.slide === 0) arrived = now;
    }
  };
  const after = new MessageChannel();
  after.port1.onmessage = lookAfter;

  /** The time in which nobody can see the page is no gap. */
  document.addEventListener('visibilitychange', () => (last = performance.now()));
  const tick = (): void => {
    requestAnimationFrame(tick);
    // A message that is sent while a picture is made arrives once it is done.
    after.port2.postMessage(0);
    const now = performance.now();
    const ms = now - last;
    noted.frames.push(ms);
    if (ms > gapMs) {
      const parts: Record<string, number> = {};
      for (const { name, self } of touched) if (self >= 1) parts[name] = self;
      noted.gaps.push({ step, at: last, ms, parts });
    }
    last = now;
    picture += 1;
    touched = [];
    lookAtWorld(now);
  };
  requestAnimationFrame(tick);

  const isKnown = (kind: string): boolean =>
    PerformanceObserver.supportedEntryTypes?.includes(kind) ?? false;
  interface LongFrame extends PerformanceEntry {
    scripts: (PerformanceEntry & {
      invoker: string;
      sourceFunctionName: string;
      sourceURL: string;
      sourceCharPosition: number;
    })[];
  }
  const kind = ['long-animation-frame', 'longtask'].find(isKnown);
  if (kind)
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        tasks.push({
          at: entry.startTime,
          ms: entry.duration,
          scripts: ((entry as LongFrame).scripts ?? []).map((script) => ({
            name: `${script.invoker} ${script.sourceFunctionName}`.trim(),
            at: script.startTime,
            ms: script.duration,
          })),
        });
    }).observe({ type: kind, buffered: true });

  const largest = (): Noted['largest'] => {
    const alike = new Map<string, Noted['largest'][0]>();
    for (const { kind: what, levels, name } of all) {
      if (what !== 'textures') continue;
      const one = alike.get(name) ?? { name, count: 0, bytes: 0 };
      alike.set(name, one);
      one.count += 1;
      for (const bytes of levels.values()) one.bytes += bytes;
    }
    return [...alike.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 12);
  };
  const flow: Flow = {
    begin(name, leaves = false) {
      step = name;
      noted = { gaps: [], frames: [] };
      tasks = [];
      // What the tool itself did between two steps belongs to none of them.
      began = last = performance.now();
      hands.end(began);
      isLeaving = hadWorld = leaves;
      first = complete = still = arrived = null;
      signs = [];
      runBefore = (page as unknown as Shown | undefined)?.visit.run ?? null;
    },
    cover,
    isComplete: () => complete !== null,
    noted: () => ({
      ...noted,
      ...{ tasks, began, first, complete, still, signs, arrived, ...card },
      answers: hands.end(performance.now()),
      largest: largest(),
      now: performance.now(),
      origin: performance.timeOrigin,
    }),
    flowSync: function flowSync() {
      const start = performance.now();
      while (performance.now() - start < 4);
      return start;
    },
  };
  Object.assign(window, { flow });
}

/** What `hideProbe` needs. */
export const probeFor = (isBlind: boolean): Parameters<typeof hideProbe>[0] => ({
  gapMs: GAP_MS,
  isBlind,
  watched: WATCHED,
  handsFrom: watchHands.toString(),
});
