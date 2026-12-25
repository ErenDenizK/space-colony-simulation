import { Color, DataTexture, LinearFilter, RGBAFormat, SRGBColorSpace } from 'three';

/**
 * Warm light behind cloth, from none (u = 0) to full (u = 1). With it, the light at a vertex is
 * its texture coordinate, so a large skin needs no picture of its own. Weak light is redder.
 */
export function createLightRamp(): DataTexture {
  const WIDTH = 128;
  const data = new Uint8Array(WIDTH * 4);
  for (let i = 0; i < WIDTH; i += 1) {
    const u = i / (WIDTH - 1);
    const light = new Color(1, 0.4 + 0.2 * u, 0.13 + 0.17 * u)
      .multiplyScalar(u)
      .convertLinearToSRGB();
    data.set([...light.toArray().map((value) => Math.round(value * 255)), 255], i * 4);
  }
  const ramp = new DataTexture(data, WIDTH, 1, RGBAFormat);
  ramp.colorSpace = SRGBColorSpace;
  ramp.minFilter = ramp.magFilter = LinearFilter;
  ramp.needsUpdate = true;
  return ramp;
}
