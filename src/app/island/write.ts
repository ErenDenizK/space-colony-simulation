/** Writes into the page only what is new there. A page at rest stays untouched. */

/** Puts words into an element. */
export function say(node: HTMLElement, words: string): void {
  if (node.textContent !== words) node.textContent = words;
}

/** Sets an attribute, or takes it away. */
export function mark(node: Element, name: string, value: string | null): void {
  if (node.getAttribute(name) === value) return;
  if (value === null) node.removeAttribute(name);
  else node.setAttribute(name, value);
}

/** Says of a key whether what it stands for is on. */
export const press = (node: Element, isOn: boolean): void =>
  mark(node, 'aria-pressed', String(isOn));

/** Says of a key whether what it opens is open. */
export const expand = (node: Element, isOpen: boolean): void =>
  mark(node, 'aria-expanded', String(isOpen));

/** Puts other elements into one, unless they are there already. */
export function hold(node: HTMLElement, children: readonly HTMLElement[]): void {
  const isSame =
    node.childElementCount === children.length &&
    children.every((child, i) => node.children[i] === child);
  if (!isSame) node.replaceChildren(...children);
}
