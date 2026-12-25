/**
 * Light that adds up as light does.
 *
 * A canvas mixes colors, so many lamps close together end as a flat patch of one color. Here every
 * lamp adds to a sum, and only the sum is turned into a color. Because it is a sum, a lamp can also
 * be taken away again, and one that goes out costs only the few pixels around it.
 */

/** How bright a lamp is, in red, green, and blue. 1 is about as bright as white on the screen. */
export type Shine = readonly [number, number, number];

/** Places within a pixel for which a lamp is worked out, in each direction. */
const PHASES = 4;

export interface LampShape {
  /** Radius of the lamp itself, in pixels of the page. */
  readonly core: number;
  /** Distance over which its glow falls to a third. */
  readonly glow: number;
  /** Brightness of the glow, as a share of the lamp. */
  readonly haze: number;
}

/** A lamp on a grid of pixels, for each place that its middle can have within one. */
class Stamp {
  readonly reach: number;
  private readonly phases: Float32Array[];

  constructor({ core, glow, haze }: LampShape, density: number) {
    this.reach = Math.ceil(Math.max(core * 2.4, glow * 3.2) * density);
    const size = 2 * this.reach + 1;
    this.phases = Array.from({ length: PHASES * PHASES }, (_, phase) => {
      const values = new Float32Array(size * size);
      const [ox, oy] = [(phase % PHASES) + 0.5, Math.floor(phase / PHASES) + 0.5];
      for (let j = 0; j < size; j += 1)
        for (let i = 0; i < size; i += 1) {
          const x = (i - this.reach + 0.5 - ox / PHASES) / density;
          const y = (j - this.reach + 0.5 - oy / PHASES) / density;
          const away = Math.hypot(x, y);
          const edge = Math.max(0, 1 - (away * density) / this.reach);
          const lamp = Math.exp(-((away / core) ** 2));
          values[j * size + i] = lamp + haze * Math.exp(-away / glow) * edge;
        }
      return values;
    });
  }

  at(x: number, y: number): Float32Array {
    const across = Math.floor((x - Math.floor(x)) * PHASES);
    const down = Math.floor((y - Math.floor(y)) * PHASES);
    return this.phases[down * PHASES + across]!;
  }
}

export class LightField {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly stamps = new Map<LampShape, Stamp>();
  private width = 0;
  private height = 0;
  private density = 1;
  private sums = new Float32Array(0);
  private image: ImageData | null = null;
  /** The part of the canvas that is no longer true, in pixels: left, top, right, bottom. */
  private stale: [number, number, number, number] | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d')!;
  }

  /** Sets the size in pixels of the page, and turns all lamps off. */
  resize(width: number, height: number, density: number): void {
    if (density !== this.density) this.stamps.clear();
    this.density = density;
    this.width = Math.max(1, Math.round(width * density));
    this.height = Math.max(1, Math.round(height * density));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.sums = new Float32Array(this.width * this.height * 3);
    this.image = this.context.createImageData(this.width, this.height);
    this.stale = [0, 0, this.width, this.height];
  }

  clear(): void {
    this.sums.fill(0);
    this.stale = [0, 0, this.width, this.height];
  }

  /** Adds a lamp, or takes it away again with a negative `share`. */
  add(x: number, y: number, shape: LampShape, shine: Shine, share: number): void {
    let stamp = this.stamps.get(shape);
    if (!stamp) this.stamps.set(shape, (stamp = new Stamp(shape, this.density)));
    const { width, height, sums } = this;
    const { reach } = stamp;
    const px = x * this.density;
    const py = y * this.density;
    const values = stamp.at(px, py);
    const size = 2 * reach + 1;
    const left = Math.floor(px) - reach;
    const top = Math.floor(py) - reach;
    const [red, green, blue] = [shine[0] * share, shine[1] * share, shine[2] * share];
    const fromX = Math.max(0, -left);
    const toX = Math.min(size, width - left);
    const fromY = Math.max(0, -top);
    const toY = Math.min(size, height - top);
    if (toX <= fromX || toY <= fromY) return;
    for (let j = fromY; j < toY; j += 1) {
      let k = ((top + j) * width + left + fromX) * 3;
      for (let i = fromX; i < toX; i += 1, k += 3) {
        const value = values[j * size + i]!;
        sums[k]! += red * value;
        sums[k + 1]! += green * value;
        sums[k + 2]! += blue * value;
      }
    }
    this.spoil(left + fromX, top + fromY, left + toX, top + toY);
  }

  private spoil(left: number, top: number, right: number, bottom: number): void {
    const { stale } = this;
    if (!stale) {
      this.stale = [left, top, right, bottom];
      return;
    }
    stale[0] = Math.min(stale[0], left);
    stale[1] = Math.min(stale[1], top);
    stale[2] = Math.max(stale[2], right);
    stale[3] = Math.max(stale[3], bottom);
  }

  /** Turns the sums into colors, where anything has changed. The dark lets the picture through. */
  draw(): void {
    const { stale, image, sums, width } = this;
    if (!stale || !image) return;
    this.stale = null;
    const { data } = image;
    const [left, top, right, bottom] = stale;
    for (let y = top; y < bottom; y += 1)
      for (let x = left; x < right; x += 1) {
        const at = y * width + x;
        // The curve of film: a little light is itself, and a lot of it is only nearly white.
        const red = 1 - Math.exp(-sums[at * 3]!);
        const green = 1 - Math.exp(-sums[at * 3 + 1]!);
        const blue = 1 - Math.exp(-sums[at * 3 + 2]!);
        const most = Math.max(red, green, blue);
        const k = at * 4;
        if (most < 0.004) {
          data[k + 3] = 0;
          continue;
        }
        data[k] = (red / most) * 255;
        data[k + 1] = (green / most) * 255;
        data[k + 2] = (blue / most) * 255;
        data[k + 3] = most * 255;
      }
    this.context.putImageData(image, 0, 0, left, top, right - left, bottom - top);
  }
}
