/**
 * Whether fingers are the usual way to touch this screen. An iPad says that it is a Mac, and with a
 * keyboard and a pad even that its pointer is a fine one. But no Mac has a screen that feels fingers.
 */
export function isHeld(): boolean {
  if (!(navigator.maxTouchPoints >= 2)) return false;
  return /Mac|iPad|iPhone/.test(navigator.userAgent) || matchMedia('(pointer: coarse)').matches;
}
