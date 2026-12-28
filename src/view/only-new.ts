/**
 * Sends lists of numbers to the graphics card only if they have changed.
 *
 * three.js remembers every single number that a program has got, but not the lists. Hundreds of things in a
 * town share one program, and for each of them it sent all lamps, all poses, and all windows once more, although
 * nothing in them had changed. The browser works off these orders one by one. In a grown town, that took more
 * than half of each picture.
 */

type Numbers = Float32Array | readonly number[];

const CALLS = ['uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv'] as const;
const MATRICES = ['uniformMatrix3fv', 'uniformMatrix4fv'] as const;

function isSame(kept: Float32Array, numbers: Numbers): boolean {
  if (kept.length !== numbers.length) return false;
  for (let i = 0; i < kept.length; i += 1) if (kept[i] !== numbers[i]) return false;
  return true;
}

/** Lets everything that draws through this context spare what the card knows already. */
export function sendOnlyNew(gl: WebGL2RenderingContext): void {
  const isOff = location.search.includes('cache=no');
  const count = { sent: 0, spared: 0, draws: 0, pictures: 0 };
  const byProgram = new Map<string, number>();
  void byProgram;
  const draw = gl.drawElementsInstanced.bind(gl);
  gl.drawElementsInstanced = (...words) => {
    count.draws += 1;
    draw(...words);
  };
  const next = (): void => {
    count.pictures += 1;
    if (count.pictures === 200) {
      const { sent, spared, draws } = count;
      const w = window as unknown as { made?: number; shaded?: number };
      console.error(`mirrors ${w.made}, shades ${w.shaded}`);
      console.error(`numbers in each of 200 pictures: sent ${(sent / 200).toFixed()}, spared ${(spared / 200).toFixed()}, draws ${(draws / 200).toFixed()}`);
      Object.assign(count, { sent: 0, spared: 0, draws: 0, pictures: 0 });
    }
    requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
  // A place belongs to one program, and a program that is made anew has new places.
  const known = new WeakMap<WebGLUniformLocation, Float32Array>();
  const isKnown = (place: WebGLUniformLocation | null, numbers: Numbers): boolean => {
    if (!place) return true;
    const kept = known.get(place);
    if (kept && isSame(kept, numbers)) return true;
    // Whoever calls uses the same list again for other numbers.
    if (kept?.length === numbers.length) kept.set(numbers);
    else known.set(place, Float32Array.from(numbers));
    return false;
  };
  for (const name of CALLS) {
    const send = gl[name].bind(gl) as (place: WebGLUniformLocation | null, data: Numbers) => void;
    gl[name] = (place: WebGLUniformLocation | null, data: Numbers) => {
      const is = isKnown(place, data) && !isOff;
      count[is ? 'spared' : 'sent'] += 1;
      if (!is) send(place, data);
    };
  }
  for (const name of MATRICES) {
    const send = gl[name].bind(gl) as (
      place: WebGLUniformLocation | null,
      turned: boolean,
      data: Numbers,
    ) => void;
    gl[name] = (place: WebGLUniformLocation | null, turned: boolean, data: Numbers) => {
      const is = isKnown(place, data) && !isOff;
      count[is ? 'spared' : 'sent'] += 1;
      if (!is) send(place, turned, data);
    };
  }
}
