import { afterEach, describe, expect, it, vi } from 'vitest';
import { Front } from '../../src/view/front.ts';

describe('whether the page is in front', () => {
  afterEach(() => void vi.unstubAllGlobals());

  /** A page that can be hidden and shown. */
  const page = () => {
    const document = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('document', document);
    return {
      front: new Front(),
      hide: (hidden: boolean) => {
        document.hidden = hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      },
    };
  };

  it('knows that the page was away, also after it has come back', () => {
    const { front, hide } = page();
    const start = performance.now();
    expect(front.wasSince(start)).toBe(true);
    hide(true);
    expect(front.wasSince(start)).toBe(false);
    hide(false);
    expect(front.wasSince(start)).toBe(false);
    expect(front.wasSince(performance.now() + 1)).toBe(true);
  });

  it('waits until somebody looks at the page', async () => {
    const { front, hide } = page();
    await front.comes();
    hide(true);
    let isThere = false;
    const comes = front.comes().then(() => (isThere = true));
    await Promise.resolve();
    expect(isThere).toBe(false);
    hide(false);
    await comes;
    expect(isThere).toBe(true);
  });
});
