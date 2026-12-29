# 0039: Nothing pops

- **Status:** proposed
- **Date:** 2026-12-26

## Context

Eren asked for a story without breaks: buildings are built, people are born and grow, and nothing may jump into the picture or out of it. It does not have to be detailed.

A test now films a century at play speed on three worlds. It compares every moment with the one before and measures each change as it looks from the hill, in pixels of a picture with 1,080 lines. Between two moments of a playing story, up to about 130 days pass, and a building took 40 days to rise. So on Mars 149 houses were there from one picture to the next, the largest with 80 pixels. People on the bench came and went 33 times with up to 468 pixels, the shelves changed 187 times, and lamps went on or off 2,255 times.

## Decision

1. **Changes take the visitor's time, not the colony's.** While years fly, whatever comes later begins so many days earlier that it takes seconds and is done on its day. A building takes 2.6 seconds, a stone or a battery 1.2, and a lamp a third of a second.
2. **No share changes faster than that**, however the speed of the years changes on the way. `src/view/unfolding.ts` holds both rules.
3. **When the years stop, what has begun stays as a building site.** The alternative was to take it down again.
4. **Walls rise first. Then the roof, which lies on the floor between them, is lifted into its place.** Only corners move, and no pixel is thrown away, because that costs most on Apple chips. This stands in for the stages that the designs will bring.
5. **The bench is empty while years pass.** Whoever sits there gets up and walks out of the picture, and somebody walks up once the years stand still.
6. **People at home change in the dark.** When somebody comes, goes, or has grown into another figure, the lamp goes out for a moment first. While years pass, a room stays as it is for at least 3.5 seconds. Behind the window of one life on Mars, that had been 88 jumps of 400 to 565 pixels in a century.
7. **After a jump, everything is there at once.** Somebody who drags the line of years to another day has asked for another picture.

## Reasons for the details

- **Early, not late.** If a building began on its day and took 2.6 seconds, it would be done up to ten years after people moved in.
- **The speed of the years is averaged over a third of a second.** The story slows down at each of its moments, and a building that had begun must not sink back into the ground.
- **The shelves stand for some seconds.** They really go up and down every few months. While years fly, they show the mean, and they ignore what only wavers.
- **A ship that could not get away before the next one comes stays on its pad.** Otherwise it would bob up and down.
- **The roof hangs like a curtain while the walls rise.** It is one closed surface, and only its corners can move, so it seems to close the openings from within. The stages of the designs will say for each triangle when it comes, and then it is gone.
- **The eye used to jump as well.** It stands on a heap that grows, and its place was looked for in steps of a tenth of a meter.
- **A turn to another window is worked out before it begins.** Its height and its look are found for all of the way at once, in about 5 ms. Only so can the eye rise long before a roof or a hill, and slow down before the look has to turn far. A limit for each picture alone would let the look lag behind the eye. A sharp turn therefore takes longer, up to 13 seconds in place of 8.
- **The rooms that the eye has left stay as they are**, until the years go on or the next command comes. Letting them go in the middle of the turn put out lamps and laid the town out anew while the eye flew.

## Consequences

- In the picture, a town is a little ahead of its record while years fly. Numbers and words come from the record.
- The unfinished house at a stop can belong to a day some years ahead.
- While years pass, nearly every step brings the copies and the shadows up to date. That was already so in large towns.
- Three things may still change more than 25 pixels, and the test names them: somebody at the bench who sits in one picture and stands in the next, because no body has a motion for sitting down; the bench on a raft or a platform, where people appear and vanish at once because nobody walks to it; and the ship, which flies fast.
- Not measured: puddles, drifts, a town in the air, the colony that grows day by day, and what this costs per picture while years pass.
