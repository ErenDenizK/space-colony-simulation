import { describe, expect, it } from 'vitest';
import { sendOnlyNew } from '../../src/view/only-new.ts';

/** A context that only writes down what it is sent. */
function context() {
  const sent: string[] = [];
  const vector =
    (name: string) =>
    (_: unknown, data: ArrayLike<number>): void =>
      void sent.push(`${name} ${Array.from(data).join()}`);
  const matrix =
    (name: string) =>
    (_: unknown, _turned: boolean, data: ArrayLike<number>): void =>
      void sent.push(`${name} ${Array.from(data).join()}`);
  const gl = {
    ...Object.fromEntries(
      ['uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv'].map((name) => [name, vector(name)]),
    ),
    ...Object.fromEntries(
      ['uniformMatrix3fv', 'uniformMatrix4fv'].map((name) => [name, matrix(name)]),
    ),
  } as unknown as WebGL2RenderingContext;
  sendOnlyNew(gl);
  return { gl, sent };
}

describe('lists of numbers for the card', () => {
  it('are sent once, and again when one of them has changed', () => {
    const { gl, sent } = context();
    const place = {} as WebGLUniformLocation;
    // three.js flattens every list into the same array.
    const list = new Float32Array([1, 2, 3, 4]);
    gl.uniform4fv(place, list);
    gl.uniform4fv(place, list);
    list[2] = 9;
    gl.uniform4fv(place, list);
    gl.uniform4fv(place, list);
    expect(sent).toEqual(['uniform4fv 1,2,3,4', 'uniform4fv 1,2,9,4']);
  });

  it('are told apart by their place, their length, and their kind of call', () => {
    const { gl, sent } = context();
    const [one, other] = [{}, {}] as WebGLUniformLocation[];
    gl.uniform3fv(one!, [1, 2, 3]);
    gl.uniform3fv(other!, [1, 2, 3]);
    gl.uniform3fv(one!, [1, 2, 3, 4, 5, 6]);
    gl.uniformMatrix4fv({} as WebGLUniformLocation, false, [7]);
    expect(sent).toHaveLength(4);
  });

  it('are not sent to a place that the program does not have', () => {
    const { gl, sent } = context();
    gl.uniform4fv(null, [1, 2, 3, 4]);
    expect(sent).toEqual([]);
  });
});
