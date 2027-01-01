/** Packs long texts, so that a browser has room for them. */

type Bytes = Uint8Array<ArrayBuffer>;

const through = (data: BlobPart, way: CompressionStream | DecompressionStream): Response =>
  new Response(new Blob([data]).stream().pipeThrough(way));

/** A text as the bytes of a packed file. */
export async function packed(text: string): Promise<Bytes> {
  return new Uint8Array(await through(text, new CompressionStream('gzip')).arrayBuffer());
}

/** The text of a packed file. Some hosts unpack a file on its way, so the first bytes decide. */
export async function unpacked(bytes: Bytes): Promise<string> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes);
  return through(bytes, new DecompressionStream('gzip')).text();
}

/** More arguments than this are too many for some browsers. */
const PIECE = 0x8000;

/** Bytes as a text, for a place that only takes texts. It is a third longer. */
export function asText(bytes: Bytes): string {
  let letters = '';
  for (let i = 0; i < bytes.length; i += PIECE)
    letters += String.fromCharCode(...bytes.subarray(i, i + PIECE));
  return btoa(letters);
}

export const fromText = (text: string): Bytes =>
  Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
