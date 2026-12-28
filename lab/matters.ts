/** The matters as data: what is asked, its answers, and what each answer leans to (share, hand, dare, here). */
export interface Answer { id: string; lean: readonly [number, number, number, number]; say: string }
export interface Matter { id: string; rounds: 0 | 1 | 3; great: boolean; answers: readonly Answer[]; title: string }
const a = (id: string, lean: [number, number, number, number], say: string): Answer => ({ id, lean, say });
export const MATTERS: Record<string, Matter> = {
  door: { id: 'door', rounds: 0, great: true, title: 'a seam opened with people behind the door', answers: [
    a('shut', [0, 0.2, -0.8, 0], 'shut the door'), a('go in', [0.4, 0, 0.8, 0], 'go in for them'), a('feed', [0.5, 0.1, 0.1, 0], 'feed the leak from the reserve')] },
  wall: { id: 'wall', rounds: 3, great: true, title: 'a wall that could wait', answers: [
    a('mend', [0, 0.3, -0.6, 0.2], 'mend it now, with hands from the harvest'), a('sign', [0, 0, 0.7, 0], 'sign that it waits'), a('give up', [0, 0.2, -0.4, -0.3], 'give the row up')] },
  dark: { id: 'dark', rounds: 1, great: false, title: 'too little power for everything', answers: [
    a('half', [0.6, 0.1, 0, 0], 'half light for all'), a('homes', [0.2, -0.1, 0.1, -0.1], 'heat the homes and let the crops wait'),
    a('crops', [0, 0.4, -0.4, 0.2], 'light the crops and leave the homes cold'), a('row', [-0.5, 0.2, 0, 0], 'darken one row and keep the others warm')] },
  food: { id: 'food', rounds: 3, great: true, title: 'a store that would not last', answers: [
    a('same', [0.9, 0.2, 0, 0], 'the same for all'), a('workers', [-0.9, 0, 0.1, 0], 'full plates for those who work'), a('children', [0.5, 0.1, -0.1, 0.2], 'the children first'),
    a('seed', [0, -0.1, 0.8, 0], 'eat the seed'), a('as before', [0, -0.2, 0.6, 0], 'eat as before')] },
  beds: { id: 'beds', rounds: 3, great: false, title: 'more sleepers than beds', answers: [
    a('dig', [0.1, 0.1, 0.4, 0.5], 'dig a new row'), a('closer', [0.6, 0.2, -0.2, 0], 'move closer together'), a('first come', [-0.7, 0, -0.1, -0.1], 'let the last who came sleep in the halls')] },
  watch: { id: 'watch', rounds: 3, great: true, title: 'the watch had slept', answers: [
    a('key', [-0.3, 0.5, -0.2, 0], 'take the key away'), a('roster', [0.5, 0.1, -0.4, 0], 'change the roster for everybody'), a('no name', [0.2, -0.3, 0.2, 0], 'name nobody')] },
  taking: { id: 'taking', rounds: 3, great: false, title: 'food was taken from the store', answers: [
    a('make good', [0.1, 0.2, 0, 0], 'make it good by work'), a('silence', [-0.3, 0.3, 0, 0], 'speak to them no more'), a('apart', [-0.5, 0.6, -0.3, 0], 'keep them apart, with a guard'), a('let go', [0.6, -0.4, 0.2, 0], 'let it go')] },
  craft: { id: 'craft', rounds: 3, great: true, title: 'one pair of hands left in a craft', answers: [
    a('pupils', [0.1, 0.2, -0.4, 0.5], 'give them two pupils'), a('paper', [0, 0, 0.1, 0], 'have it written down'), a('ship', [0, 0, 0, -0.6], 'ask the ship for somebody'), a('leave', [0, -0.2, 0.6, 0], 'leave it')] },
  who: { id: 'who', rounds: 3, great: true, title: 'who decides', answers: [
    a('all', [0, -0.7, 0, 0], 'everybody'), a('five', [0, 0, 0, 0], 'the five'), a('one', [0, 0.7, 0, 0], 'one person'), a('other', [0, 0.7, 0, 0], 'the other one'),
    a('hears', [0, 0.3, 0, 0], 'one person who hears everybody first'), a('same', [0, 0, 0, 0], 'leave it as it was')] },
  good: { id: 'good', rounds: 3, great: false, title: 'a good year', answers: [
    a('table', [0.5, 0, 0.3, 0.3], 'lay the long table'), a('store', [-0.1, 0.2, -0.7, 0], 'store it'), a('beautiful', [0.2, 0, 0.3, 0.6], 'build something beautiful'), a('short', [0.3, -0.4, 0.1, 0], 'work shorter shifts')] },
};
export const KIND_IDS = Object.keys(MATTERS);
export const TRADES = ['grower', 'keeper of the air', 'mender', 'maker', 'carer', 'builder'] as const;
