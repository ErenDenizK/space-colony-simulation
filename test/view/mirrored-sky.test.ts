import { Texture, type IUniform, type WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { MirroredSky } from '../../src/view/mirrored-sky.ts';

describe('the table of the mirrored sky', () => {
  it('is drawn once for each air, and again when the card has lost it', () => {
    const shared = new Proxy<Record<string, IUniform>>(
      { uAirTables: { value: new Texture() }, uMirrored: { value: null } },
      { get: (own, name: string) => (own[name] ??= { value: 1 }) },
    );
    const sky = new MirroredSky(shared);
    const card = { setRenderTarget: vi.fn(), render: vi.fn() };
    const renderer = card as unknown as WebGLRenderer;
    sky.prepare(renderer);
    const once = card.render.mock.calls.length;
    expect(once).toBeGreaterThan(0);
    sky.prepare(renderer);
    expect(card.render).toHaveBeenCalledTimes(once);
    sky.forget();
    sky.prepare(renderer);
    expect(card.render).toHaveBeenCalledTimes(2 * once);
  });
});
