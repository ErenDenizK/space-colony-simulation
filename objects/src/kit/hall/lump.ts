import { type BufferGeometry, IcosahedronGeometry, Vector3 } from 'three';

/** A broken piece of rock or ice with flat faces, about `size` meters across. */
export function lump(at: Vector3, size: number, random: () => number): BufferGeometry {
  const geometry = new IcosahedronGeometry(size / 2, 0);
  const position = geometry.getAttribute('position');
  const stretch = new Vector3(0.8 + 0.5 * random(), 0.6 + 0.4 * random(), 0.8 + 0.5 * random());
  const turn = random() * Math.PI * 2;
  const cut = new Vector3(random() - 0.5, random() - 0.2, random() - 0.5).normalize();
  const moved = new Map<string, Vector3>();
  const p = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i);
    const key = p
      .toArray()
      .map((value) => value.toFixed(3))
      .join();
    let to = moved.get(key);
    if (!to) {
      to = p.clone().multiplyScalar(0.78 + 0.44 * random());
      // One side is broken off flat.
      const over = to.dot(cut) - size * 0.27;
      if (over > 0) to.addScaledVector(cut, -over);
      to.multiply(stretch).applyAxisAngle(new Vector3(0, 1, 0), turn);
      moved.set(key, to);
    }
    position.setXYZ(i, at.x + to.x, at.y + to.y, at.z + to.z);
  }
  geometry.deleteAttribute('normal');
  geometry.computeVertexNormals();
  return geometry;
}
