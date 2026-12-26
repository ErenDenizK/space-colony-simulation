/** A small arrow that points to where something is, seen from the middle of the picture. */

import { svg } from '../dom.ts';

export function arrow(size: number): SVGSVGElement {
  const node = svg('svg', { class: 'arrow', viewBox: '0 0 20 20', width: size, height: size });
  node.setAttribute('aria-hidden', 'true');
  node.append(svg('path', { d: 'M3.5 10h13M11 4.5l5.5 5.5-5.5 5.5' }));
  return node;
}

/** Turns an arrow, and says to which side it points. */
export function pointAlong(node: SVGSVGElement, way: { x: number; y: number }): void {
  const turned = `${Math.round((Math.atan2(way.y, way.x) * 180) / Math.PI)}deg`;
  if (node.style.rotate !== turned) node.style.rotate = turned;
}
