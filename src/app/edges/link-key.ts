/** The key that copies the link to what is shown, and says whether that has worked. */

import { copyLink } from '../link.ts';
import { key, say } from './parts.ts';

const WORDS = 'Copy the link';
/** The address holds a whole colony and no day of it. */
const NAME = 'A friend sees the same place from its first day on';

export function linkKey(className = ''): HTMLButtonElement {
  return key({
    class: className,
    words: WORDS,
    name: NAME,
    data: { do: 'link' },
    act: (own) => void copyLink().then((words) => say(own.querySelector('span')!, words)),
  });
}

/** Offers it once more. What was copied before may be something else by now. */
export const offerLink = (node: HTMLButtonElement): void => say(node.querySelector('span')!, WORDS);
