/**
 * Lets the graphics card take what a whole triangle shares from its first corner.
 *
 * Values that a shader marks as `flat` come from one corner of each triangle. WebGL takes the last
 * one, but cards from Apple can only take the first. To make up for it, the browser writes a new
 * list of corners for every draw call of every picture. With millions of triangles that is a lot of
 * work for nothing, because here all corners of a triangle hold the same. The tools that make plainer
 * meshes have to keep it that way, and `tools/objects/thread/glow.test.ts` looks after them.
 */

interface ProvokingVertex {
  readonly FIRST_VERTEX_CONVENTION_WEBGL: number;
  readonly provokingVertexWEBGL?: (convention: number) => void;
}

/** Has to be asked for again when the card has dropped everything. Does nothing where unknown. */
export function takeFirstCorner(gl: { getExtension: (name: string) => unknown }): void {
  const extension = gl.getExtension('WEBGL_provoking_vertex') as ProvokingVertex | null;
  extension?.provokingVertexWEBGL?.(extension.FIRST_VERTEX_CONVENTION_WEBGL);
}
