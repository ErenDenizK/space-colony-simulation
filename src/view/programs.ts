/**
 * Programs for the graphics card, made before anybody needs them.
 *
 * three.js makes a program when something is first drawn with it, and the page stands still until
 * the card is done, on some machines for many seconds. The card can also work while the page goes
 * on (KHR_parallel_shader_compile). So every program that a world can need is sent as soon as the
 * world is chosen, a few at a time, and the first ones are those of the first picture.
 *
 * Nobody may wait for a card that never answers. After a last moment, every program counts as ready,
 * and pictures come as they would without all this: as soon as the card can draw them.
 */

import {
  BufferGeometry,
  Mesh,
  PerspectiveCamera,
  Scene,
  type Material,
  type WebGLProgram,
  type WebGLRenderer,
} from 'three';

/** For so long, one task may send programs, in milliseconds. Then the page gets its turn. */
const TASK_MS = 4;
/** So often it asks whether the card is done, in milliseconds. */
const ASKS_EVERY_MS = 30;

/** A card that has not finished anything for so long will not say so any more, in milliseconds. */
export const SILENT_MS = 12_000;
/** Whatever the card says, nothing waits for its program for longer than this, in milliseconds. */
export const LAST_MS = 40_000;

/** What three.js keeps about a material. It has no type for that. */
interface Kept {
  currentProgram?: WebGLProgram & {
    isReady: () => boolean;
    program: globalThis.WebGLProgram;
    cacheKey: string;
  };
}

/** Longest time between two looks that counts as waiting for the card, and not as sleep. */
const LONGEST_MS = 250;

export class Programs {
  private readonly renderer: WebGLRenderer;
  /** Materials whose program has not been sent yet, in the order in which they are needed. */
  private queue: Material[] = [];
  /** Those among them that nobody waits for. */
  private readonly unhurried = new Set<Material>();
  /** Materials whose program the card is making. */
  private readonly sent = new Set<Material>();
  /** The version of each material for which a program was sent. */
  private versions = new WeakMap<Material, number>();
  /** Keys of all programs that were asked for before any picture needed them. */
  private readonly foreseen = new Set<string>();
  /** Materials that only a picture has brought up. */
  private readonly found = new WeakSet<Material>();
  /** When each material was first asked for, by the clock below. */
  private asked = new WeakMap<Material, number>();
  /**
   * Milliseconds in which the page was awake. A tablet that shows another app stops the page, and a hidden
   * tab runs once in a second or in a minute. Neither says anything about the card.
   */
  private awake = 0;
  private lookedAt = performance.now();
  /** When the card last finished something, or got something to do after a rest. */
  private lastAnswer = 0;
  /** Whether the card has let the last moment pass. From then on, nothing waits for it. */
  private isSilent = false;
  private readonly carrier = new Mesh(new BufferGeometry());
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Whether pictures come out while the card makes programs. The browser draws them on the thread that links
   * programs, and a link waits there until its shaders are translated. So eighteen at once were one stop of
   * 0.2 s, and those that nobody waits for go one at a time, between the pictures.
   */
  isSeen = false;
  private waiting: { materials: readonly Material[]; done: () => void }[] = [];
  /** Called when more programs are ready than before. */
  onReady: () => void = () => {};
  /** Called with the reason when the card refuses a program. */
  onRefusal: (reason: string) => void = () => {};

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
  }

  private now(): number {
    const at = performance.now();
    this.awake += Math.min(at - this.lookedAt, LONGEST_MS);
    this.lookedAt = at;
    return this.awake;
  }

  /** Sends the programs of these materials, the first ones first, before all that still waits. */
  prepare(materials: readonly Material[]): void {
    const wanted = new Set(materials.filter((one) => !this.isKnown(one)));
    const now = this.now();
    if (!this.isBusy) this.lastAnswer = now;
    const queued = new Set(this.queue);
    for (const one of materials) this.unhurried.delete(one);
    for (const one of wanted) if (!queued.has(one)) this.asked.set(one, now);
    this.queue = [...wanted, ...this.queue.filter((one) => !wanted.has(one))];
    this.go();
  }

  /** The same for what may only be needed later, behind all that waits already. */
  prepareLast(materials: readonly Material[]): void {
    const before = this.queue;
    this.queue = [];
    this.prepare(materials.filter((one) => !before.includes(one)));
    for (const one of this.queue) this.unhurried.add(one);
    this.queue = [...before, ...this.queue];
  }

  /** The same for materials that a picture has met and left out. */
  catchUp(materials: readonly Material[]): void {
    const missed = materials.filter((one) => !this.isKnown(one));
    for (const one of missed) if (!this.queue.includes(one)) this.found.add(one);
    if (missed.length > 0) this.prepare(missed);
  }

  /** The card has lost all programs. */
  forget(): void {
    this.versions = new WeakMap();
    this.asked = new WeakMap();
    this.queue = [];
    this.unhurried.clear();
    this.sent.clear();
    this.isSilent = false;
  }

  /** Whether something can be drawn with a material without waiting, or has waited for too long. */
  isReady(material: Material): boolean {
    if (this.isSilent || (this.isKnown(material) && !this.sent.has(material))) return true;
    const asked = this.asked.get(material);
    return asked !== undefined && this.now() - asked > LAST_MS;
  }

  /** Whether any program is still on its way. */
  get isBusy(): boolean {
    return this.queue.length > 0 || this.sent.size > 0;
  }

  /** Resolves when all of these materials can be drawn with, or after the last moment. */
  whenReady(materials: readonly Material[]): Promise<void> {
    this.prepare(materials);
    return new Promise((done) => {
      this.waiting.push({ materials, done });
      // This one holds even while the card has lost everything.
      setTimeout(done, LAST_MS);
      this.go();
    });
  }

  /**
   * Keys of the programs that nobody had foreseen: a picture had to wait for them, or left out what
   * needs them. A key holds the numbers of both shaders and what is defined in them.
   */
  get unforeseen(): string[] {
    const programs = (this.renderer.info.programs ?? []) as (WebGLProgram & { cacheKey: string })[];
    return programs
      .filter(({ cacheKey }) => !this.foreseen.has(cacheKey))
      .map(({ cacheKey }) => cacheKey);
  }

  /** The number of the program that a material is drawn with, or null before there is one. */
  numberOf(material: Material): number | null {
    return (this.keptOf(material).currentProgram as { id?: number } | undefined)?.id ?? null;
  }

  /** Whether a program was sent for the material as it is now. */
  private isKnown(material: Material): boolean {
    return this.versions.get(material) === material.version;
  }

  private keptOf(material: Material): Kept {
    return this.renderer.properties.get(material) as Kept;
  }

  private go(): void {
    this.timer ??= setTimeout(() => {
      this.timer = null;
      this.work();
    }, 0);
  }

  private work(): void {
    // A lost card can make nothing. `forget` follows when it is back.
    if (!this.renderer.getContext().isContextLost()) {
      this.send();
      if (this.listen()) this.onReady();
    }
    this.waiting = this.waiting.filter(({ materials, done }) => {
      if (!materials.every((one) => this.isReady(one))) return true;
      done();
      return false;
    });
    if (this.isBusy)
      this.timer ??= setTimeout(
        () => {
          this.timer = null;
          this.work();
        },
        this.queue.length > 0 && !this.keepsBack ? 0 : ASKS_EVERY_MS,
      );
  }

  /** Whether the next program lets the card finish what it has. */
  private get keepsBack(): boolean {
    return this.isSeen && this.sent.size > 0 && this.unhurried.has(this.queue[0]!);
  }

  /** Sends the next programs for a few milliseconds. */
  private send(): void {
    const start = performance.now();
    while (this.queue.length > 0 && !this.keepsBack && performance.now() - start < TASK_MS) {
      const material = this.queue.shift()!;
      // Those that nobody waits for go one at a time, so the last of many is asked for long after the first.
      if (this.unhurried.delete(material)) this.asked.set(material, this.now());
      this.carrier.material = material;
      this.versions.set(material, material.version);
      try {
        this.renderer.compile(this.carrier, this.camera, this.scene);
      } catch (error) {
        // One bad program must not keep the others from the card.
        this.onRefusal(String(error));
      }
      this.sent.add(material);
      const { currentProgram } = this.keptOf(material);
      // Objects that arrive bring materials of their own, but no new programs.
      if (currentProgram && !this.found.has(material)) this.foreseen.add(currentProgram.cacheKey);
    }
  }

  /** Finds out what the card has finished. Returns whether more can be drawn than before. */
  private listen(): boolean {
    const now = this.now();
    let isNew = false;
    for (const material of this.sent) {
      const { currentProgram } = this.keptOf(material);
      if (currentProgram && !currentProgram.isReady()) continue;
      this.sent.delete(material);
      isNew = true;
      if (currentProgram) this.check(currentProgram.program);
    }
    if (isNew) this.lastAnswer = now;
    const isLate = [...this.sent].some((one) => now - this.asked.get(one)! > LAST_MS);
    if (this.sent.size > 0 && (isLate || now - this.lastAnswer > SILENT_MS)) {
      this.isSilent = true;
      this.sent.clear();
      return true;
    }
    return isNew;
  }

  /** Asks for the reason only where a program has failed, because the question makes the page wait. */
  private check(program: globalThis.WebGLProgram): void {
    const gl = this.renderer.getContext();
    if (gl.isContextLost() || gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    const logs = (gl.getAttachedShaders(program) ?? []).map((one) => gl.getShaderInfoLog(one));
    const reason = [gl.getProgramInfoLog(program), ...logs].filter(Boolean).join('\n');
    this.onRefusal(reason || 'The graphics card gives no reason.');
  }
}
