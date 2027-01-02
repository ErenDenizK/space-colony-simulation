/** As much of a page as the parts of the sheet need to be built and read without a browser. */

type Child = Element | string | null | undefined;

class Element {
  readonly tag: string;
  className = '';
  inert = false;
  hidden = false;
  disabled = false;
  checked = false;
  value = '';
  readonly dataset: Record<string, string> = {};
  readonly isConnected = true;
  /** The numbers that the styles read. */
  readonly style = { setProperty: (): void => {} };
  private text = '';
  private children: Child[] = [];
  private parent: Element | null = null;
  private readonly attributes = new Map<string, string>();
  private readonly listeners = new Map<string, (event: unknown) => void>();

  constructor(tag: string) {
    this.tag = tag;
  }

  readonly classList = {
    add: (name: string): void => this.classList.toggle(name, true),
    remove: (name: string): void => this.classList.toggle(name, false),
    toggle: (name: string, on: boolean): void => {
      const names = new Set(this.className.split(' ').filter(Boolean));
      if (on) names.add(name);
      else names.delete(name);
      this.className = [...names].join(' ');
    },
  };

  get textContent(): string {
    return [this.text, ...this.children.map((child) => textOf(child))].join('');
  }

  set textContent(text: string) {
    this.text = text;
    this.children = [];
  }

  get firstElementChild(): Element | null {
    return this.children.find((child) => child instanceof Element) ?? null;
  }

  remove(): void {
    const { parent } = this;
    if (parent) parent.children = parent.children.filter((child) => child !== this);
    this.parent = null;
  }

  /** Whatever has a new place has left its old one. */
  private take(children: readonly Child[]): void {
    for (const child of children)
      if (child instanceof Element) {
        child.remove();
        child.parent = this;
      }
  }

  append(...children: Child[]): void {
    this.take(children);
    this.children.push(...children);
  }

  prepend(...children: Child[]): void {
    this.take(children);
    this.children.unshift(...children);
  }

  replaceChildren(...children: Child[]): void {
    this.take(children);
    this.text = '';
    this.children = children;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(name: string, listener: (event: unknown) => void): void {
    this.listeners.set(name, listener);
  }

  /** Lets something happen to it, as if a hand had done it. */
  dispatch(name: string): void {
    this.listeners.get(name)?.({ target: this });
  }

  focus(): void {}

  scrollIntoView(): void {}

  /** Finds by one class, which is all that the parts ask for. */
  querySelector(selector: string): Element | null {
    return this.all((one) => one.className.split(' ').includes(selector.slice(1)))[0] ?? null;
  }

  /** Everything inside that fits, in the order of the page. */
  all(fits: (element: Element) => boolean): Element[] {
    return this.children.flatMap((child) =>
      child instanceof Element ? [...(fits(child) ? [child] : []), ...child.all(fits)] : [],
    );
  }
}

const textOf = (child: Child): string =>
  child instanceof Element ? child.textContent : (child ?? '');

/** Lets `make` and `svg` build with stand-ins. */
export function standIn(): Record<string, unknown> {
  return {
    createElement: (tag: string) => new Element(tag),
    createElementNS: (_space: string, tag: string) => new Element(tag),
    addEventListener: () => {},
    removeEventListener: () => {},
    hidden: false,
  };
}

/** The first box to tick in a part of the page, and a way to click on it. */
export function boxIn(node: HTMLElement): { box: HTMLInputElement; click: () => void } {
  const [box] = (node as unknown as Element).all(({ tag }) => tag === 'input');
  return {
    box: box as unknown as HTMLInputElement,
    click: () => {
      if (box!.disabled) return;
      box!.checked = !box!.checked;
      box!.dispatch('change');
    },
  };
}

/** The buttons in a part of the page, by what they say. */
export function buttonsIn(node: HTMLElement): string[] {
  return (node as unknown as Element)
    .all(({ tag, inert }) => tag === 'button' && !inert)
    .map(({ textContent }) => textContent);
}

/** Presses the first button that says something, and tells whether there was one. */
export function press(node: HTMLElement, words: string): boolean {
  const [button] = (node as unknown as Element).all(
    ({ tag, textContent }) => tag === 'button' && textContent === words,
  );
  button?.dispatch('click');
  return button !== undefined;
}
