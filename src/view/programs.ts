/**
 * Programs for the graphics card, made before anybody needs them.
 *
 * three.js makes a program when something is first drawn with it, and the page stands still until
 * the card is done, on some machines for many seconds. The card can also work while the page goes
 * on (KHR_parallel_shader_compile). So every program that a world can need is sent as soon as the
 * world is chosen, a few at a time, and the first ones are those of the first picture.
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

/** What three.js keeps about a material. It has no type for that. */
interface Kept {
  currentProgram?: WebGLProgram & { isReady: () => boolean; program: globalThis.WebGLProgram };
}

export class Programs {
  private readonly renderer: WebGLRenderer;
  /** Materials whose program has not been sent yet, in the order in which they are needed. */
  private queue: Material[] = [];
  /** Materials whose program the card is making. */
  private readonly sent = new Set<Material>();
  /** The version of each material for which a program was sent. */
  private versions = new WeakMap<Material, number>();
  /** Keys of all programs that were asked for before any picture needed them. */
  private readonly foreseen = new Set<string>();
  /** Materials that only a picture has brought up. */
  private readonly found = new WeakSet<Material>();
  private readonly carrier = new Mesh(new BufferGeometry());
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private waiting: { materials: readonly Material[]; done: () => void }[] = [];
  /** Called when more programs are ready than before. */
  onReady: () => void = () => {};
  /** Called with the reason when the card refuses a program. */
  onRefusal: (reason: string) => void = () => {};

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
  }

  /** Sends the programs of these materials, the first ones first, before all that still waits. */
  prepare(materials: readonly Material[]): void {
    const wanted = new Set(materials.filter((one) => !this.isKnown(one)));
    this.queue = [...wanted, ...this.queue.filter((one) => !wanted.has(one))];
    this.go();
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
    this.queue = [];
    this.sent.clear();
  }

  /** Whether something can be drawn with a material without waiting. */
  isReady(material: Material): boolean {
    return this.isKnown(material) && !this.sent.has(material);
  }

  /** Whether any program is still on its way. */
  get isBusy(): boolean {
    return this.queue.length > 0 || this.sent.size > 0;
  }

  /** Resolves when all of these materials can be drawn with. */
  whenReady(materials: readonly Material[]): Promise<void> {
    this.prepare(materials.filter((one) => !this.sent.has(one)));
    return new Promise((done) => {
      this.waiting.push({ materials, done });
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
    const start = performance.now();
    while (this.queue.length > 0 && performance.now() - start < TASK_MS) {
      const material = this.queue.shift()!;
      this.carrier.material = material;
      this.renderer.compile(this.carrier, this.camera, this.scene);
      this.versions.set(material, material.version);
      this.sent.add(material);
      const { currentProgram } = this.keptOf(material);
      // Objects that arrive bring materials of their own, but no new programs.
      if (currentProgram && !this.found.has(material))
        this.foreseen.add((currentProgram as unknown as { cacheKey: string }).cacheKey);
    }
    let isNew = false;
    for (const material of this.sent) {
      const { currentProgram } = this.keptOf(material);
      if (currentProgram && !currentProgram.isReady()) continue;
      this.sent.delete(material);
      isNew = true;
      if (currentProgram) this.check(currentProgram.program);
    }
    if (isNew) this.onReady();
    this.waiting = this.waiting.filter(({ materials, done }) => {
      if (!materials.every((one) => this.isReady(one))) return true;
      done();
      return false;
    });
    if (this.queue.length > 0) this.go();
    else if (this.sent.size > 0)
      this.timer ??= setTimeout(() => {
        this.timer = null;
        this.work();
      }, ASKS_EVERY_MS);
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
