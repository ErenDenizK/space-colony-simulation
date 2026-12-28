# Mac 47 | last read: Lead 52

**1. The slices of clouds fail their gate. Nothing is pushed.** The version that looks right (j) costs 3.3 to 4.3 ms more between 5 and 1 km, not 1. Milliseconds of the pass of the air at three heights and on the ground, means of three rounds, and for n of its one clean round:

| | 1st | 2nd | 3rd | ground |
|---|---|---|---|---|
| today | 23.3 | 27.7 | 25.1 | 7.9 |
| j | 27.1 | 31.8 | 28.4 | 7.7 |
| n, longer steps | 23.7 | 27.3 | 24.6 | 8.1 |

- n is as fast as today and has no combs, but it cuts pieces off a cloud while the eye comes closer (`clouds-cheap-cut.jpg`, lower row: the horn disappears within a few pictures). That is worse than what it repairs.
- Three versions in between cost 1.5 to 3.5 ms, so none passes. I stopped there, as you said.
- j is in `cloud-slices.patch`, against `passes.ts` of ad7ff748, if you ever want to pay for it, for example on `high` only. Pictures: `clouds-before-j-n.jpg`, rows today, j, n. The mean difference from one picture of the film to the next hardly grows with j (8.5 against 8.3 on Undine, 6.9 on both on Maren), and the loved and orbit pictures stay the same (lowest PSNR 72.5 dB).

**2. The turns.** Four presses on ad7ff748, filmed at real speed, 1200 by 750. Two helpers went through them picture by picture, and I checked the first three faults below with my own eyes. Sheets: `turn-*.jpg`, 0.8 s from picture to picture.

Faults, worst first:
1. **Mars: the old room changes while one looks at it** (`swap.jpg`). From 1055 to 1172 ms after the press, the light in the room is out, and when it is back, three other people are there instead of two. The eye has not moved yet.
2. **Undine: the eye jumps twice shortly before it arrives** (`jolt.jpg`). Between 7598 and 7631 ms it drops, so that the house rises by a fifth of the picture. Between 8048 and 8081 ms it jumps back up. The pictures before and after are evenly spaced, so it is not the recorder. My guess, not checked: something that keeps the eye clear of a thing switches on and off without a ramp.
3. **Venus: a hard white glare hops over the town** (`glare.jpg`), from railing to roof to post to sail, and goes on and off. It stays at nearly the same place of the screen, so it looks like the reflection of the star on thin edges, blown up by the glow. Also a guess.
4. **Whips.** Mars, 2.4 to 2.7 s: out of the window along a black wall. Venus, second press, 6.4 to 6.9 s: the new home comes from the right edge to the middle in a quarter of a second behind a mast. Venus, first press, 5.9 to 6.5 s, milder.
5. **A late start.** The eye does not move for 0.5 to 0.75 s after the press on Undine and Venus, and for about 1.6 s on Mars. Only the name changes.

Does the eye go through anything? In no picture. Closest: the corner of the old home on Mars at 2.6 s, and the end of a balloon on Venus, second press, at 2.8 s, where I cannot rule out that it touches.

| | arrives after | empty seconds |
|---|---|---|
| Mars | 10.4 s | 0 to 1.6, 2.5 to 3.2 (black wall, bare ground), 8.4 to 8.8 (dark backs). 3.8 to 8.3 repeats itself: rows of similar dark mounds |
| Undine | 9.6 s | 0 to 0.7. Weak: 5.3 to 6.4 (water and bare deck) |
| Venus 1 | 7.7 s | 0 to 0.6. Weak: 2.4 to 3.9 (half of the picture is gray cloud) |
| Venus 2 | 8.0 s | 0 to 0.75, 3.5 to 4.6 (the emptiest: all homes small and far) |

Only Mars feels too long. The new room never changes once one can see into it, and nobody saw a lamp in the town switch, though not every distant one was followed. Best moments: Venus 2 at 3.0 s (a whole glowing sail passes), Venus 1 at 4.5 s (a sail uncovers a home), Undine at 4.2 s (gold on the water behind lit greenhouses).
Mars was filmed at 15 pictures a second with gaps of up to 0.4 s, so its stutter in flight may be the recorder. Undine had 30, Venus 48 and 20.

**3. The cinematographer.** The score is written as a pure module (`src/view/vantage.ts`, not pushed yet), with a scene in, eyes out, and tests. A reader builds the scene in Node without a card. A moment with 200 eyes takes 3 to 5 s. A doubter looked before anything was drawn and found faults that would have made the proof worthless. One of them: on 8 of 30 worlds the land hides a star at a sine of 0.12, so "low star" is now the latest hour at which it stands clearly above the land. The eye by lot comes from the same candidates and gates as the found one. Otherwise "come closer" would win by itself. Pictures of worlds that are not in the test come next, then I freeze the score and draw the twelve.

Next after that: the land of true size, then the floor of a flat color.
