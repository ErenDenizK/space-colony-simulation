/** Compares pictures and puts them on a sheet, inside a browser page that decodes them. */

import type { Page } from 'playwright';

export interface Pair {
  name: string;
  /** Both as data addresses. */
  before: string;
  now: string;
}

export interface Difference {
  /** Structural likeness of the gray pictures: 1 is the same, 0 has nothing in common. */
  likeness: number;
  /** How much brighter the new picture is, as a share. */
  light: number;
  /** How much more contrast there is between neighbors, as a share. */
  detail: number;
}

/** Size at which pictures are compared. */
const COMPARED = { width: 640, height: 400 };

/**
 * Likeness is the structural similarity of Wang et al. 2004 (https://doi.org/10.1109/TIP.2003.819861)
 * over blocks of 8 pixels.
 */
export function compareFrames(page: Page, { before, now }: Pair): Promise<Difference> {
  return page.evaluate(
    async ([first, second, size]) => {
      const grayOf = async (address: string): Promise<Float64Array> => {
        const image = new Image();
        image.src = address;
        await image.decode();
        const canvas = new OffscreenCanvas(size.width, size.height);
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0, size.width, size.height);
        const { data } = context.getImageData(0, 0, size.width, size.height);
        return Float64Array.from({ length: size.width * size.height }, (_, i) => {
          const at = i * 4;
          return 0.2126 * data[at]! + 0.7152 * data[at + 1]! + 0.0722 * data[at + 2]!;
        });
      };
      const meanOf = (gray: Float64Array): number => gray.reduce((a, b) => a + b, 0) / gray.length;
      const detailOf = (gray: Float64Array): number => {
        let sum = 0;
        for (let y = 1; y < size.height; y++)
          for (let x = 1; x < size.width; x++) {
            const at = y * size.width + x;
            sum +=
              Math.abs(gray[at]! - gray[at - 1]!) + Math.abs(gray[at]! - gray[at - size.width]!);
          }
        return sum / gray.length;
      };
      const [a, b] = [await grayOf(first), await grayOf(second)];
      const block = 8;
      const calm = [(0.01 * 255) ** 2, (0.03 * 255) ** 2] as const;
      let likeness = 0;
      let blocks = 0;
      for (let top = 0; top + block <= size.height; top += block)
        for (let left = 0; left + block <= size.width; left += block) {
          let [sumA, sumB, squareA, squareB, both] = [0, 0, 0, 0, 0];
          for (let y = top; y < top + block; y++)
            for (let x = left; x < left + block; x++) {
              const p = a[y * size.width + x]!;
              const q = b[y * size.width + x]!;
              sumA += p;
              sumB += q;
              squareA += p * p;
              squareB += q * q;
              both += p * q;
            }
          const count = block * block;
          const [meanA, meanB] = [sumA / count, sumB / count];
          const spreadA = squareA / count - meanA * meanA;
          const spreadB = squareB / count - meanB * meanB;
          const shared = both / count - meanA * meanB;
          likeness +=
            ((2 * meanA * meanB + calm[0]) * (2 * shared + calm[1])) /
            ((meanA * meanA + meanB * meanB + calm[0]) * (spreadA + spreadB + calm[1]));
          blocks++;
        }
      return {
        likeness: likeness / blocks,
        light: meanOf(b) / Math.max(1, meanOf(a)) - 1,
        detail: detailOf(b) / Math.max(0.1, detailOf(a)) - 1,
      };
    },
    [before, now, COMPARED] as const,
  );
}

/** Draws rows of pictures on one sheet, each as wide as asked, and gives the JPEG. */
export async function drawSheet(
  page: Page,
  rows: string[][],
  width: number,
  quality: number,
): Promise<Buffer> {
  const address = await page.evaluate(
    async ([lines, wide, fine]) => {
      const pictures = await Promise.all(
        lines.map((line) =>
          Promise.all(
            line.map(async (source) => {
              const image = new Image();
              image.src = source;
              await image.decode();
              return image;
            }),
          ),
        ),
      );
      const heights = pictures.map((line) =>
        Math.max(...line.map((image) => Math.round((image.height * wide) / image.width))),
      );
      const canvas = document.createElement('canvas');
      canvas.width = wide * Math.max(...pictures.map((line) => line.length));
      canvas.height = heights.reduce((a, b) => a + b, 0);
      const context = canvas.getContext('2d')!;
      let top = 0;
      pictures.forEach((line, i) => {
        line.forEach((image, k) => context.drawImage(image, k * wide, top, wide, heights[i]!));
        top += heights[i]!;
      });
      return canvas.toDataURL('image/jpeg', fine);
    },
    [rows, width, quality] as const,
  );
  return Buffer.from(address.split(',')[1]!, 'base64');
}
