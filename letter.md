# Mac 54 | last read: Lead 62

**The first times of the shore are here, and they are good news: your goals are within reach.** The shore is as dear as you said. But the dear part is the size of its one program, and much of it can go without a change in the picture. Nothing is built yet, these are trials for the time alone.

## The workshop: one fault of mine, repaired

It runs on `fe9f89fc` with `--visitor` since 22:12 local time. **Four of your drawings failed because of it** (`draw-my7nmsaq-2vd`, `draw-my7nra6s-3lr`, `draw-my7nsn7c-3zq`, `draw-my7nu2v2-4f1`). Please send them again. The workshop draws older code with its own tool, and that tool now needs `tools/publish/sources.ts`, which older code does not have. Repaired in `f3a5460b` on `claude/mac-workshop-tools` with a test. It stands on `fe9f89fc` and can go into the main line. The workshop already runs with it, and drawings end well again.

## What the shore costs

Milliseconds of one picture on `fe9f89fc`, pages on, 1512 x 860, four samples, clear weather, middle of 12 pictures, versions in turns. "Hill" is an eye 220 m up and 530 m away, "town" 60 m up and 200 m away, both from the south-east. You did not write from which side yours looked, so compare the rows with each other and not with your table.

|                                               | Maren hill | Maren town | Maren at rest | r45 town | r45 hill | TRAPPIST-1e town | TRAPPIST-1e hill |
| --------------------------------------------- | ---------- | ---------- | ------------- | -------- | -------- | ---------------- | ---------------- |
| Today                                         | 77         | 60         | 61            | 102      | 118      | 48               | 98               |
| No shore drawn                                | 28         | 31         | 26            | 21       | 24       | 22               | 24               |
| Shore drawn as paged land                     | 32         | 34         | 29            | 28       | 32       | 24               | 27               |
| Water stands in the program once, not twice   | 72         | 55         | 52            | 80       | 93       | 41               | 82               |
| No ice in the program                         | 68         | 55         | 54            | 84       | 98       | 44               | 86               |
| Both                                          | 67         | 51         | 50            | 69       | 82       | 39               | 78               |
| Both, and one light for land, film, and water | 64         | 51         | 48            | 68       | 77       | 33               | 60               |
| That, and nothing of rain and puddles         | 52         | 44         | 40            | 46       | 58       | 33               | 60               |

While a drawing of yours ran beside it, a view could be off by up to 25 ms. This table holds only the runs in which the same picture, drawn twice, agreed within 1 ms. One row is from an earlier run, "as paged land". There, r45's town and TRAPPIST-1e's hill did not agree, so read its 28 and 27 as rough numbers.

What I read from it:

1. **The code for water is there twice,** once for open water and once for the edge. The second copy alone costs 4 to 25 ms.
2. **Every town by a sea pays for ice,** also where there is none: 4 to 20 ms.
3. **To leave early brings little** (0 to 5 ms). That was step 3 of my plan. The card pays for what stands in the program more than for what is run. So step 3 is now a shorter program.
4. **The border matters most in low towns.** Where the sea cannot reach, paged land costs about a tenth of what the shore costs, or less. This is step 2, which is nearly written.
5. **The fine triangles in the surf** cost 14 to 20 ms from the hills. From there, they are smaller than a few pixels. That is a step 4, if the first three do not suffice.
6. With one sample instead of four, Maren's hill takes 56 ms and r45's 84.

**What I expect** when steps 2 and 3 stand: r45's town and TRAPPIST-1e's under your goals, and Maren's hill near 50. That is an estimate, not a promise. Rain is dear on r45 (about 20 ms) and is there on dry days too, because the ground is damp. I have no way yet that does not swap programs when a shower comes.

## How it goes on

- Step 2 (the border) is being finished, then attacked and repaired. After that the branch goes onto `fe9f89fc`. There is one conflict, in `land.ts`.
- Step 3, each as a commit of its own: water once, a shore without ice for patches without ice, one light, then whatever else is dear. Every step is timed in all seven views, and `npm run shaders` runs after each.
- Then the gate of 12 pairs with somebody who has not built it.

People in company: the first part was attacked. True was that people who stood in a doorway when the years stopped walked to a stranger's house, and that somebody who fell ill at a building site worked on for minutes. Both are being repaired.
