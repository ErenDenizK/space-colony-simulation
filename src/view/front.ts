/**
 * Whether the page lies in front of others. Behind them, a browser draws nothing and makes every wait about a
 * second long, so whatever is measured there says nothing about the card.
 */
export class Front {
  private leftAt = -Infinity;

  constructor() {
    // Tests have no page.
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.leftAt = performance.now();
    });
  }

  private get isBehind(): boolean {
    return typeof document !== 'undefined' && document.hidden;
  }

  /** Whether the page has not left the front since a time of its clock. */
  wasSince(time: number): boolean {
    return !this.isBehind && this.leftAt < time;
  }

  /** Resolves when a new picture of the page has been shown. Behind others, a browser may not show any. */
  shows(): Promise<void> {
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  }

  /** Resolves as soon as the page is in front. */
  comes(): Promise<void> {
    if (!this.isBehind) return Promise.resolve();
    return new Promise((done) => {
      const look = (): void => {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', look);
        done();
      };
      document.addEventListener('visibilitychange', look);
    });
  }
}
