/**
 * How many pictures the graphics card still has before it. A browser lets a page hand over several,
 * and then everything else on the page stands in line behind them: with 75 ms for a picture, an open
 * card or a pressed key was seen 0.2 s late. So the page waits with the next picture until the line
 * is short, and has its time for itself meanwhile.
 */
export class CardQueue {
  private readonly marks: WebGLSync[] = [];
  private readonly gl: WebGL2RenderingContext;
  /** So many pictures may wait. */
  private readonly most: number;

  constructor(gl: WebGL2RenderingContext, most: number) {
    this.gl = gl;
    this.most = most;
  }

  /** Follows a picture that was just handed over. */
  add(): void {
    const { gl } = this;
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (mark) this.marks.push(mark);
    // A mark that stays on this side would never be reached.
    gl.flush();
  }

  /** Whether the next picture should wait. */
  get isFull(): boolean {
    const { gl, marks } = this;
    // A card that was lost answers nothing, and has nothing left to do.
    if (gl.isContextLost()) marks.length = 0;
    while (marks[0] && gl.getSyncParameter(marks[0], gl.SYNC_STATUS) === gl.SIGNALED)
      gl.deleteSync(marks.shift()!);
    return marks.length >= this.most;
  }
}
