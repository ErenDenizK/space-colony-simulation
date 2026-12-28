/**
 * What this device remembers about its visitor, so that nobody is told twice what they know
 * already. It never leaves the device.
 */

/** What is remembered under a name, or nothing where the browser keeps nothing. */
export function remembered(name: string): Set<string> {
  try {
    return new Set((localStorage.getItem(name) ?? '').split(' ').filter(Boolean));
  } catch {
    return new Set();
  }
}

export function remember(name: string, known: ReadonlySet<string>): void {
  try {
    localStorage.setItem(name, [...known].join(' '));
  } catch {
    // Full or refused. The next visit then begins with the same words.
  }
}
