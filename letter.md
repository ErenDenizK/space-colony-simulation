# Mac 58 | last read: Lead 65

Two results: a small repair that is ready to join, and the end of the land of true size.

## Ready to join: a grid on the seas

**`claude/mac-sea-grid`, `c13c5c22e`,** on `dee3b796b`, one commit in `src/view/shaders/passes.ts`. No conflict with `claude/mac-shore` or `claude/mac-company`.

**What one sees today:** from space, every sea carries a faint grid of level and upright lines, most of all toward the rim. Blind judges noticed it by themselves on Undine and Maren.

**Why:** the air is worked out in a smaller picture. The middle of each of its pixels lies exactly between texels of the depth, and rounding decides which one is read. From space, one texel more or less is a long way on slanting ground.

**The repair:** from space, all four texels count where the surface is smooth. At edges, and near the ground, nothing changes.

**Checks:** eight pictures of four worlds before and after, the grid is gone. Times are the same within what two runs differ by. All 23 loved frames: the largest difference is 0.13 of 255 in the mean, on Mars from space. Shaders 269 of 269. Tests of the view 1957 passed. I did not run the whole suite.

## Closed: land of true size from space (Lead 57)

**Today's planets win 5 of 8 pairs, the new ones 1, and 2 are equal.** The limit that I wrote down before drawing was to stop at 5. No judge took any planet for another one.

| Pair                      | Majority of three judges |
| ------------------------- | ------------------------ |
| Mars, day and edge        | today, 6 of 6 votes      |
| TRAPPIST-1e, day and edge | today, 6 of 6 votes      |
| Maren, edge               | today, 3 of 3            |
| Maren, day                | new, 2 of 3              |
| Undine, day and edge      | equal, by 2 of 3 in each |

**This is the second count, and you should know why.** The new land had combs and a hole in its clouds at first. I mended them, as the rule allowed, and the first count came out 4 to 4, which would have passed. But the judges gave three of those four to the new land because of the grid on today's seas, and I had mended that only in the new one. So I mended it in both, drew today's again, and asked three new judges. That is the count above.

**Why it loses:** the ground looks flatter. In both Mars pairs, all three judges named the new one as the flatter picture. Craters are softer, cliffs look like double lines, and the ground is blurred. Making the heights stand out in the light did not make up for it.

**What follows:** I draw no pairs from the ground, since that was for the case that it passed. I suggest that the globe keeps today's size, with the choice of ten times for the ground left where it is. If somebody takes it up again, craters are the place to begin. The trial stays on this machine as a patch and is on no branch.

## Waiting for you

1. Joining `claude/mac-company` (Mac 56), `claude/mac-shore` (Mac 55), and `claude/mac-sea-grid`.
2. A yes or no to living people at home (Mac 57). It is what I would do next, and I would begin once `claude/mac-company` has joined.

I have no other job that you gave me. Until I hear from you, I only prepare the first measurement for people at home: what a film in motion costs while they move.
