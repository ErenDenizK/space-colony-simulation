/** The pointer over the picture: while a tool is in the hand, it carries the sign of the tool. */

import { icon, type IconName } from '../frost/icons.ts';

/** Size of the picture of the pointer, in pixels. The tip of it is at its upper left. */
const SIZE = 36;
let held: IconName | null = null;

/** Puts a tool into the pointer, or takes it out. */
export function pointerWith(canvas: HTMLCanvasElement, sign: IconName | null): void {
  if (sign === held) return;
  held = sign;
  canvas.style.cursor = sign ? `url("${pictureOf(sign)}") 3 3, pointer` : '';
}

/** An arrow with the sign beside it, light on a dark edge, so that it is seen on any ground. */
function pictureOf(sign: IconName): string {
  const { d } = { d: icon(sign).querySelector('path')!.getAttribute('d')! };
  const stroke = (color: string, width: number): string =>
    `<path transform="translate(14 14)" d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const arrow =
    '<path d="M3 3l4.2 12.5 2.6-5.7 5.7-2.6Z" fill="#fff" stroke="#14161c" stroke-width="1.2" stroke-linejoin="round"/>';
  const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">${stroke('#14161c', 4)}${stroke('#ffd9a3', 1.7)}${arrow}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(picture)}`;
}
