/**
 * Tells three.js how the graphics card reads images from memory, so that it never has to ask.
 *
 * Before it copies one texture into another, three.js asks the card for five numbers, to put them
 * back afterwards. It remembers whatever it has once set itself, but the first copy is in the first
 * live picture of a town, and an answer comes only after all that the card still has to do. On an M1
 * Pro, that picture stood still for 35 ms. All five are 0 in a new context, so it may as well be told.
 */

/** The part of `WebGLRenderer.state` that keeps these numbers. */
interface State {
  readonly pixelStorei: (name: number, value: number) => void;
}

/** Has to be told again when the card has dropped everything. */
export function rememberUnpacking(gl: WebGL2RenderingContext, state: State): void {
  for (const name of [
    gl.UNPACK_ROW_LENGTH,
    gl.UNPACK_IMAGE_HEIGHT,
    gl.UNPACK_SKIP_PIXELS,
    gl.UNPACK_SKIP_ROWS,
    gl.UNPACK_SKIP_IMAGES,
  ])
    state.pixelStorei(name, 0);
}
