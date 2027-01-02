# 0106: An ear settles on what people do

- **Status:** proposed
- **Date:** 2027-01-02
- **Builds on:** [0038](0038-sound-from-the-numbers.md)

## Goal, written before the work

Measured in the recordings of `claude/clever-gates-t2r33z` before this change: an instrument at home cannot be told from the wind one meter from the house, where no tone stands 15 dB above its surroundings. A door in a storm on Maren can hardly be found.

1. **Twelve named events** can each be found in a recording of 40 seconds by a checker who gets the name and not the second. A single sound counts as found within 1 second, and whatever grows or fades within 3 seconds. The twelve are: an instrument in the evening, an instrument in a storm, a door in a storm, voices in a street, a power failure, blows in a workshop, the bell, rain that begins on a roof, a storm that arrives, a wave that breaks, a quake without air, and a landing.
2. **The instrument** has a tone at least 15 dB above its surroundings 6 m from the house on a calm evening.
3. **Eight worlds differ:** Mars, Venus, TRAPPIST-1e, Titan, the starless planet, Maren, Undine, and the imagined planet 27, which has no air. Six measures are named here: level, middle of the spectrum in octaves, its width in octaves, swing of the level, hits in a second, and how far the strongest tone stands out. From three recordings of each world with other places, hours, and lucks, the nearest other recording belongs to the same world in at least 21 of 24 cases. By chance, it would be 2 of 24.
4. **No air, no sound:** on planet 27, nothing but the suit is heard once the boots leave the ground.
5. **Switching sound on** costs no picture longer than 50 ms.

What would stop the work: fewer than eight of the twelve events found after the repair round, or a picture of more than 100 ms that no change of order removes.

**No human ear has judged any of this.** All of it is spectra and levels.

## Context

The levels were right, and an ear would still not have found the people. An instrument behind its wall has 31 dB at 6 m, and the wind at the ear of Maren 55 dB. In the band where the instrument is strongest, it lay about 9 dB below the wind, and in a storm 19 dB. A real ear finds more than that. It compares only what lies in the same narrow band, it has two sides, and a mind stays with a voice in a crowd. One loudspeaker takes the last two away.

## Decision

- **The ear settles on a place** (`src/sound/attention.ts`). After a few seconds at one place, it finds what people do nearby up to 18 dB below the noise of the same band, and only 6 dB while it moves. What a real ear would find is played 12 to 19 dB above that noise. What lies deeper sinks by 3 dB for each decibel, and **nothing is heard that the air does not carry**: on Mars, the instrument stays lost outside of its wall.
- **Noise makes nothing louder than it is.** Near the threshold of hearing, a sound is never played more than 2 dB above what it would be in a silence, and a plain one 16 dB, each doubling of its distance beyond 7 m takes 6 dB, and the noise counts over four seconds, so no voice swells with a gust.
- **Noise is added up in seven bands** from what is really played. `src/sound/recipes.ts` holds how much of each sound lies in each band, and a test measures it again from the samples.
- **Doors count.** An open door lets out 16 dB of what its room holds.
- **Wind slams doors.** Its push on the leaf becomes the blow. In thin air, it hardly does.
- **People outside have steps, and voices where nobody needs a helmet.** A mask muffles them, and they hold no word.
- **The weather of a world has a manner.** Ground that heats by day and cools by night makes gusts, and where no day comes the wind blows evenly. Sand ticks at a hood in them. Ropes and the stays of every building sing 18 dB louder than before, because Curle's formula says so. In the air, cloth snaps and decks creak.
- **Everything is played about 7 dB lower,** near the level of radio and television. At the old one, the limiter flattened each blow before it stood out of the wind.
- **Rain booms on the roof that is nearest,** and a storm is heard as a low roar from its own side before it is here.

## What came of it

| Goal | Before | After |
|---|---|---|
| Strongest tone of the instrument above its surroundings, 6 m from the house, evening | 6.0 dB, less than noise alone | 15.8 dB |
| The same in a storm | 6.0 dB | 16.6 dB |
| Twelve events, found blind | not tried | 10 of 12 at first. After the repair 11, and the bell in a round of its own |
| Recordings nearest to their own world, in four sets of 24 | not tried | 19, 24, 23, and 22 |
| Longest wait for a picture when sound is turned on | no key | 17 ms, and 17 ms in silence |

- **How blind the checkers were:** they got names and recordings, and the seconds came from a lot. What repeats counts with any one of its sounds. In the second round, the town of the bell had died out, so there was no bell, and the checker found none. In a third round, three bells were found within 0.2 s and three storms within 2.5 s.
- **The storm is the weakest event.** It was found within 3 s four times, but the checkers called it a guess twice, with 30 and 45 percent. It rises by about 8 dB on Mars, and its beginning hides in the gusts.
- **The eight worlds:** the numbers of the laws were chosen with the first set, which ended below the goal of 21. The other three meet it. The second and third had been looked at on the way, and only the last was new when it was first measured. TRAPPIST-1e and Undine are the closest pair, in steady strong wind.
- **Where nobody is left and no wind is heard, a recording is silent.** That happened with one town on Titan.
- **The longest wait was measured without drawing,** in Chromium on a machine with four cores. Before the search for the shore was cut up, one of five visits had a wait of 135 ms.
- **A review found nine faults.** Eight are repaired, or their part is gone. Left: another town on the same world may still ring with what its log holds of its last 45 days.
- **Not tested:** any loudspeaker, any ear, phones, Safari, and Firefox.
