/**
 * Light that adds up as light does.
 *
 * A canvas mixes colors, so many lamps close together end as a flat patch of one color. Here every
 * lamp adds to a sum, and only the sum is turned into a color. Because it is a sum, a lamp can also
 * be taken away again, and one that goes out costs only the few pixels around it.
 *
 * There is one sum for each of two kinds of lamps, because all lamps of a kind have one color. The
 * sums are whole numbers. What was added is therefore taken away to the last bit, and a century of
 * lights that come and go leaves nothing behind.
 */

/** What all lamps of a kind look like. */
export interface LampKind {
  /** Radius of the lamp itself, in pixels of the page. */
  readonly core: number;
  /** Distance over which its glow falls to a third. */
  readonly glow: number;
  /** Brightness of the glow, as a share of the lamp. */
  readonly haze: number;
  /** Red, green, and blue in the middle. 1 is about as bright as white on the screen. */
  readonly shine: readonly [number, number, number];
}

/** Places within a pixel for which a lamp is worked out, in each direction. */
const PHASES = 4;
/** The whole numbers that stand for 1 in the shape of a lamp, and in how strongly it burns. */
const SHAPE_STEPS = 2 ** 13;
const SHARE_STEPS = 2 ** 9;
/** The middle of one lamp in the sums, as a power of 2. They hold 500 lamps on one spot. */
const LAMP_BITS = 22;
/** The brightnesses for which a color is worked out: this many for one lamp, up to so many lamps. */
const COLOR_BITS = 10;
const COLOR_LAMPS = 8;
/** What has changed is remembered in squares with a side of so many pixels, as a power of 2. */
const TILE_BITS = 4;
/** To add a pixel of a lamp takes about this share of the time that its color takes afterwards. */
const ADDING = 0.3;

/** The curve of film: a little light is itself, and a lot of it is only nearly white. */
const CURVE = Float32Array.from(
  { length: COLOR_LAMPS << COLOR_BITS },
  (_, i) => 1 - Math.exp(-(i + 0.5) / (1 << COLOR_BITS)),
);

/** The color of a sum of light, given in steps of the curve, as the four bytes of a pixel. */
function colorOf(red: number, green: number, blue: number): number {
  const last = CURVE.length - 1;
  const r = CURVE[Math.min(last, red | 0)]!;
  const g = CURVE[Math.min(last, green | 0)]!;
  const b = CURVE[Math.min(last, blue | 0)]!;
  const most = Math.max(r, g, b);
  const scale = 255 / most;
  // Opacity, blue, green, red. Every browser of today stores them this way round.
  return (
    ((most * 255 + 0.5) << 24) |
    ((b * scale + 0.5) << 16) |
    ((g * scale + 0.5) << 8) |
    (r * scale + 0.5)
  );
}

/** A lamp on a grid of pixels, for each place that its middle can have within one. */
class Stamp {
  /** Pixels from the one with the middle to the last one with light. */
  readonly reach: number;
  readonly phases: readonly Uint16Array[];
  /** The same for each row alone. */
  readonly widths: Uint8Array;

  constructor({ core, glow, haze }: LampKind, density: number) {
    this.reach = Math.ceil(3.2 * Math.max(core, haze > 0 ? glow : 0) * density);
    const { reach } = this;
    const size = 2 * reach + 1;
    this.widths = new Uint8Array(size);
    this.phases = Array.from({ length: PHASES ** 2 }, (_, phase) => {
      const values = new Uint16Array(size * size);
      const middleX = ((phase % PHASES) + 0.5) / PHASES;
      const middleY = (Math.floor(phase / PHASES) + 0.5) / PHASES;
      for (let j = 0; j < size; j += 1)
        for (let i = 0; i < size; i += 1) {
          const away = Math.hypot(i - reach + 0.5 - middleX, j - reach + 0.5 - middleY);
          const lamp = Math.exp(-((away / density / core) ** 2));
          const fog = haze * Math.exp(-away / density / glow) * Math.max(0, 1 - away / reach);
          const value = Math.round((lamp + fog) * SHAPE_STEPS);
          values[j * size + i] = value;
          if (value > 0) this.widths[j] = Math.max(this.widths[j]!, Math.abs(i - reach));
        }
      return values;
    });
  }

  /** The lamp with its middle at a point. */
  at(x: number, y: number): Uint16Array {
    const across = Math.floor((x - Math.floor(x)) * PHASES);
    const down = Math.floor((y - Math.floor(y)) * PHASES);
    return this.phases[down * PHASES + across]!;
  }
}

export class LightField {
  /**
   * What the changes since the last drawing cost, in pixels whose color is worked out. Whoever
   * changes many lamps can stop when it is enough for one frame.
   */
  work = 0;
  private readonly context: CanvasRenderingContext2D;
  private readonly kinds: readonly [LampKind, LampKind];
  /** For each kind, the color of its light alone, from dark to bright. */
  private readonly colors: readonly Int32Array[];
  private stamps: readonly Stamp[] = [];
  /** For each kind, how much of it there is in each pixel. */
  private sums: readonly Int32Array[] = [];
  private image: ImageData | null = null;
  /** The same memory as `image`, with one number for a whole pixel. */
  private pixels = new Int32Array(0);
  private width = 0;
  private height = 0;
  /** Pixels of the canvas for one of the page, and how large the lamps are drawn. */
  private density = 0;
  private size = 0;
  /** 1 for each square that is no longer true, and the numbers of those squares. */
  private isStale = new Uint8Array(0);
  private stale: number[] = [];
  /** Whether all lamps have been turned off, and the canvas does not show it yet. */
  private isDark = false;

  constructor(canvas: HTMLCanvasElement, kinds: readonly [LampKind, LampKind]) {
    this.context = canvas.getContext('2d')!;
    this.kinds = kinds;
    this.colors = kinds.map(({ shine }) =>
      Int32Array.from({ length: CURVE.length }, (_, i) => {
        // Whatever is darker than one step in all three colors cannot be told from the night.
        const [red, green, blue] = shine.map((one) => (i + 0.5) * one);
        const isDark = Math.max(red!, green!, blue!) * 256 < 1 << COLOR_BITS;
        return isDark ? 0 : colorOf(red!, green!, blue!);
      }),
    );
  }

  /**
   * Turns all lamps off, and gives the canvas a size in pixels of the page. In a small one, lamps
   * can be drawn smaller by the factor `size`.
   */
  reset(width: number, height: number, density: number, size = 1): void {
    if (density !== this.density || size !== this.size)
      this.stamps = this.kinds.map((kind) => new Stamp(kind, density * size));
    this.density = density;
    this.size = size;
    const wide = Math.max(1, Math.round(width * density));
    const high = Math.max(1, Math.round(height * density));
    if (!this.image || wide !== this.width || high !== this.height) {
      const { context } = this;
      this.width = context.canvas.width = wide;
      this.height = context.canvas.height = high;
      this.sums = this.kinds.map(() => new Int32Array(wide * high));
      this.image = context.createImageData(wide, high);
      this.pixels = new Int32Array(this.image.data.buffer);
      this.isStale = new Uint8Array(this.columns * (((high - 1) >> TILE_BITS) + 1));
      this.stale = [];
    } else {
      for (const sums of this.sums) sums.fill(0);
      this.pixels.fill(0);
    }
    this.isDark = true;
  }

  /** Squares side by side. */
  private get columns(): number {
    return ((this.width - 1) >> TILE_BITS) + 1;
  }

  /** Lets a lamp of a kind that burns with one share of its strength burn with another one. */
  change(kind: 0 | 1, x: number, y: number, before: number, after: number): void {
    const more = Math.round(after * SHARE_STEPS) - Math.round(before * SHARE_STEPS);
    const stamp = this.stamps[kind];
    if (more === 0 || !stamp) return;
    const { width, height } = this;
    const sums = this.sums[kind]!;
    const { reach, widths } = stamp;
    const size = 2 * reach + 1;
    const values = stamp.at(x * this.density, y * this.density);
    const middle = Math.floor(x * this.density);
    const top = Math.floor(y * this.density) - reach;
    for (let j = Math.max(0, -top); j < Math.min(size, height - top); j += 1) {
      const from = Math.max(0, middle - widths[j]!);
      const until = Math.min(width, middle + widths[j]! + 1);
      let value = j * size + from - middle + reach;
      const end = (top + j) * width + until;
      // This loop is most of what the strip costs.
      for (let at = end - until + from; at < end; at += 1, value += 1)
        sums[at] = (sums[at]! + Math.imul(values[value]!, more)) | 0;
    }
    this.work += size * size * ADDING;
    this.spoil(middle - reach, top, middle + reach + 1, top + size);
  }

  /** Remembers that a rectangle has to be drawn again. */
  private spoil(left: number, top: number, right: number, bottom: number): void {
    const { isStale, stale, columns } = this;
    const lastColumn = (Math.min(right, this.width) - 1) >> TILE_BITS;
    const lastRow = (Math.min(bottom, this.height) - 1) >> TILE_BITS;
    for (let row = Math.max(0, top) >> TILE_BITS; row <= lastRow; row += 1)
      for (let column = Math.max(0, left) >> TILE_BITS; column <= lastColumn; column += 1) {
        const tile = row * columns + column;
        if (isStale[tile] === 1) continue;
        isStale[tile] = 1;
        stale.push(tile);
        this.work += 1 << (2 * TILE_BITS);
      }
  }

  /** Turns the sums into colors, where anything has changed. */
  draw(): void {
    const { image, isStale, stale, columns, width, height } = this;
    this.work = 0;
    if (!image || (stale.length === 0 && !this.isDark)) return;
    let [left, top, right, bottom] = this.isDark ? [0, 0, width, height] : [width, height, 0, 0];
    this.isDark = false;
    for (const tile of stale) {
      isStale[tile] = 0;
      const x = (tile % columns) << TILE_BITS;
      const y = Math.floor(tile / columns) << TILE_BITS;
      const endX = Math.min(width, x + (1 << TILE_BITS));
      const endY = Math.min(height, y + (1 << TILE_BITS));
      this.develop(x, y, endX, endY);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, endX);
      bottom = Math.max(bottom, endY);
    }
    this.stale = [];
    this.context.putImageData(image, 0, 0, left, top, right - left, bottom - top);
  }

  /** Works out the colors of a rectangle. */
  private develop(left: number, top: number, right: number, bottom: number): void {
    const { pixels, width } = this;
    const [first, second] = this.sums as [Int32Array, Int32Array];
    const [firstColors, secondColors] = this.colors as [Int32Array, Int32Array];
    const [{ shine: one }, { shine: other }] = this.kinds;
    const last = CURVE.length - 1;
    const shift = LAMP_BITS - COLOR_BITS;
    const step = 1 / (1 << shift);
    for (let y = top; y < bottom; y += 1)
      for (let at = y * width + left; at < y * width + right; at += 1) {
        const a = first[at]!;
        const b = second[at]!;
        if (b === 0) pixels[at] = firstColors[Math.min(last, a >> shift)]!;
        else if (a === 0) pixels[at] = secondColors[Math.min(last, b >> shift)]!;
        else
          pixels[at] = colorOf(
            (a * one[0] + b * other[0]) * step,
            (a * one[1] + b * other[1]) * step,
            (a * one[2] + b * other[2]) * step,
          );
      }
  }
}
