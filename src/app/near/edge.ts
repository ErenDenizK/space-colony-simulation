/** Lets a list fade out at its lower edge only as long as there is more below. */
export function fadesBelow(node: HTMLElement): void {
  const look = (): void => {
    const isShort = node.scrollTop + node.clientHeight >= node.scrollHeight - 2;
    if (node.classList.contains('is-short') !== isShort) node.classList.toggle('is-short', isShort);
  };
  node.classList.add('is-short');
  node.addEventListener('scroll', look, { passive: true });
  const watch = new ResizeObserver(look);
  watch.observe(node);
  new MutationObserver(look).observe(node, { childList: true, subtree: true });
}
