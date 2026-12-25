/** Counts what a picture asks of the graphics card: by pass, and by the kind of thing that is drawn. */

import type { BufferGeometry, Camera, Object3D, OrthographicCamera, WebGLRenderer } from 'three';
import { CATALOG, objectModel, type ObjectKind } from '../../src/view/objects/catalog.ts';

export interface Cost {
  triangles: number;
  calls: number;
}

/** What one kind of thing costs in one pass. */
export interface Share extends Cost {
  pass: string;
  thing: string;
}

/** Names what a call draws. Copies of a model share its corners, which tells them apart. */
function namer(): (object: Object3D, geometry: BufferGeometry) => string {
  const kinds = new Map<unknown, string>();
  const look = (): void => {
    for (const kind of Object.keys(CATALOG) as ObjectKind[])
      for (let variant = 0; variant < CATALOG[kind].variants; variant += 1)
        for (const { error, mesh } of objectModel(kind, variant).levels)
          if (mesh)
            kinds.set(mesh.geometry.attributes.position, `${kind} ${Math.round(error * 1000)} mm`);
  };
  return (object, geometry) => {
    if (object.name) return object.name;
    const corners = geometry.attributes.position;
    // Models get their meshes one by one, so whatever has no name yet is looked up again.
    if (!kinds.has(corners)) look();
    return kinds.get(corners) ?? 'other';
  };
}

function passOf(renderer: WebGLRenderer, camera: Camera): string {
  const target = renderer.getRenderTarget();
  if (!target) return 'screen';
  const { name } = target.texture;
  // The star has four maps of its shadows in one image.
  if (name === 'shadow') return `shadow ${(camera as OrthographicCamera).right} m`;
  return name || 'other';
}

export interface Watch {
  /** What was drawn since the last call. */
  take: () => Share[];
  stop: () => void;
}

/** Follows everything that a renderer draws from now on. */
export function watch(renderer: WebGLRenderer): Watch {
  const nameOf = namer();
  let shares = new Map<string, Share>();
  const { renderBufferDirect } = renderer;
  const draw = renderBufferDirect.bind(renderer);
  renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
    const { render } = renderer.info;
    const before = { ...render };
    draw(camera, scene, geometry, material, object, group);
    if (render.calls === before.calls) return;
    const pass = passOf(renderer, camera);
    const thing = nameOf(object, geometry);
    const key = `${pass}/${thing}`;
    let share = shares.get(key);
    if (!share) {
      share = { pass, thing, triangles: 0, calls: 0 };
      shares.set(key, share);
    }
    share.triangles += render.triangles - before.triangles;
    share.calls += render.calls - before.calls;
  };
  return {
    take: () => {
      const found = [...shares.values()];
      shares = new Map();
      return found;
    },
    stop: () => {
      renderer.renderBufferDirect = renderBufferDirect;
    },
  };
}

export function totalOf(shares: readonly Cost[]): Cost {
  return shares.reduce<Cost>(
    (sum, { triangles, calls }) => ({
      triangles: sum.triangles + triangles,
      calls: sum.calls + calls,
    }),
    { triangles: 0, calls: 0 },
  );
}

/** Adds up what shares a name, the largest first. */
export function groupedBy(
  shares: readonly Share[],
  name: (share: Share) => string,
): [string, Cost][] {
  const groups = new Map<string, Share[]>();
  for (const share of shares) {
    const key = name(share);
    const group = groups.get(key);
    if (group) group.push(share);
    else groups.set(key, [share]);
  }
  return [...groups]
    .map(([key, group]): [string, Cost] => [key, totalOf(group)])
    .sort((a, b) => b[1].triangles - a[1].triangles);
}
