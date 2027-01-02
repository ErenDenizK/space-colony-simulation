/**
 * The link to what the page shows. The address holds the planet, the luck, and every change, so it
 * is all that a friend needs.
 */

/** What a key says once it has been pressed, or that the browser refuses, and what to do then. */
const COPIED = 'The link is copied';
const REFUSED = 'Copy the address of this page to share it';

/** Copies the link, and answers in words. A page that is not served safely has no clipboard. */
export async function copyLink(
  address = location.href,
  clipboard: Pick<Clipboard, 'writeText'> | undefined = navigator.clipboard,
): Promise<string> {
  try {
    if (!clipboard) return REFUSED;
    await clipboard.writeText(address);
    return COPIED;
  } catch {
    return REFUSED;
  }
}
