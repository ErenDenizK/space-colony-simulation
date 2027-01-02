/**
 * Whether water answers to what it touches ([0104](../../docs/decisions/0104-water-answers.md)): waves that
 * part at boats and stones, things that mirror while they are wet, and ground that dries as the air
 * lets it. Without it, every shader has the same text as before, to the letter.
 *
 * `?water=new` and `?water=old` in the address choose one of the two to compare them, and so does
 * `VITE_WATER` for tests and tools that have no address.
 */

/** What a visitor gets who asks for nothing. */
const BY_DEFAULT = false;

const around = globalThis as {
  location?: { search?: string };
  process?: { env: Record<string, string | undefined> };
};
const asked =
  new URLSearchParams(around.location?.search ?? '').get('water') ??
  around.process?.env.VITE_WATER ??
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_WATER ??
  null;

export const WATER_ANSWERS: boolean = asked === null ? BY_DEFAULT : asked === 'new';
/** Text of a shader that belongs to it, or nothing. */
export const ifAnswers = (text: string, otherwise = ''): string =>
  WATER_ANSWERS ? text : otherwise;
