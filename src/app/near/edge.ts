/** Lets a list fade out at an edge as long as there is more beyond it, instead of being cut off. */
export function fadesAtEdges(node: HTMLElement): void {
  const look = (): void => {
    const hasMoreAbove = node.scrollTop > 1;
    const hasMoreBelow = node.scrollTop + node.clientHeight < node.scrollHeight - 1;
    for (const [name, has] of [
      ['more-above', hasMoreAbove],
      ['more-below', hasMoreBelow],
    ] as const)
      if (node.classList.contains(name) !== has) node.classList.toggle(name, has);
  };
  node.classList.add('fades');
  node.addEventListener('scroll', look, { passive: true });
  new ResizeObserver(look).observe(node);
  new MutationObserver(look).observe(node, { childList: true, subtree: true });
}
