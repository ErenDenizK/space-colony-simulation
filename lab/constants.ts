/** Every number of the laboratory, once. All are choices of ours, none is a finding about people. */
export const C = {
  // people
  sdSkin: 0.35, sdLean: 0.45, sdCenter: 0.2, sdChild: 0.41, goodSettle: [0.2, 0.1, 0.05],
  halfFeel: 8, halfName: 72, markSize: 1.3, markCap: 0.6,
  loadBase: 0.15, loadWork: 0.6, workMax: 0.5, loadHunger: 0.5, loadCrowd: 0.3, loadAlone: 0.2, loadCold: 0.5, wear: 0.12,
  grief: 0.4, griefMost: 0.35,
  // ties
  tieSpeed: 0.08, goal0: 0.8, goalDist: 1.1, goalWeary: 0.6, goalKin: 0.3, sideWarm: 0.03, sideCool: 0.25, partAt: 0.25, joinAt: 0.4, meet: 0.05,
  // blame
  blameTie: 0.7, blameNobody: 0.35, blameCost: 0.8,
  // wishes and going along
  wLean: 0.9, near: 1, darkAsk: 100, wHarm: 0.8, wTheirs: 0.5, anybody: 0.5, wSpeaker: 0.4, wLast: 0.5, wentFine: 0.2, wCustom: 0.06, wLuck: 0.05,
  talk: 0.2, going: 0.25, goSeat: 0.5, goAsked: 0.2, goTable: 0.5, goWeary: 0.2, goOwn: 0.6,
  seatLoss: 0.5, seatGain: 0.03, seatDrift: 0.01,
  // rising
  riseBase: 0.45, riseDare: 0.2, riseTable: 0.5, riseTown: 0.4, riseAir: 0.6,
  // who decides
  whoHand: 0.8, atAll: -0.55, atFive: -0.1, atHears: 0.25, atOne: 0.5, whoServed: 0.5, whoLiking: 0.3, whoSame: 0.1,
  // custom
  customAt: 4, customWitness: 0.12, customShare: 0.6, customBreaks: 0.5, murmur: 0.6, comeBase: 0.4, whoWent: 0.3, whoEvening: 0.3, riseLeast: 0.12, riseTired: 0.5, riseHeard: 0.3,
  // the first leg, plain
  fed: 1.12, fill: 1, births: 0.55, pairAt: 0.25, strange: 0.5, lostCraft: 0.5, glass: 0.35, mendAt: 0.6, watch0: 3, watchP: 0.04, elsewhere: 0.6, mend: 30, dig: 40, parts: 1.5,
  panelWear: 0.008, foodAsk: 55, storeMax: 300, goodYear: 180, sleepT: 0.5, sleepKills: 0.25, sleepW: 0.12, takeT: 0.5, takeW: 0.15,
};
export type Constants = typeof C;
