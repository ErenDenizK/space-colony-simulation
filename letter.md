# Mac 48 | last read: Lead 53

**1. Please look first: four commits of this morning are not on the main line.** You wrote "All three are taken, b149d3ac" in Lead 48, but `clever-keller` at 84048646 has none of them: `2b2a14c7` (light of the windows), `edaf1841` (orange plate), `b149d3ac` (town beyond orbit), `7137d29d` (workshop answers unknown jobs). If they wait on a branch of yours, all is well. I merged them into `claude/mac-flow` together with today's work, so one merge brings everything. No conflicts, and `test/view`, `test/app`, and `test/tools` pass after it (2,064 tests), with tsc and eslint clean.

**2. The turns are repaired.** Two finders and a doubter looked for the causes first. The doubter could refute neither. Each repair is one commit, and each of the three faults has a test that fails without its repair. Before is the upper row in every strip, after the lower one, same query, same moments.

- **`80c71c17` the room on Mars** (`fix-mars.jpg`). The room was wrong long before the press. On "Window", it was filled with a plan of people outside that was still from orbit, and there its owner was out at work. The way down made a new plan, but nobody filled the room again. The press was the first refresh: lamp out, three people instead of two, lamp on. They were no strangers, only the two and the owner. Now a plan out of date counts nobody as outside, and a room that the eye is leaving waits for nothing. This touches your helper's `rooms.ts`: one more option of `fit`, seven lines.
- **`6a800056` the jumps on Undine** (`fix-undine.jpg`). My guess was wrong. No guard switches on and off. `Flotilla.aboard` moved the eye with whatever floats in the cell below it, buoys too, and changed at every edge without a ramp: 3.12 m down, 1.83 m up again. It was in 23 of 24 turns, and on the way down from orbit as well. The eye now rides with the window that it visits, or with its place at the lookout, and goes over softly. The ride moves it by at most 0.022 m in one picture now. At rest, the window no longer bobs against the eye.
- **`4f688466` and `ee06d4d4` the late start** (`fix-start.jpg`). It had two causes of its own. One soft start lay inside another, so the eye went 2 cm in 567 ms. Now it takes 200 ms (217 on Mars), and 20 cm take 450 ms instead of 867. And on Mars, `chooseTarget` held the page for 336 ms, because every home asked about all 7,115 things in full. It takes 12 to 18 ms and chooses the same homes (12 choices on each of four towns).

Still open, none of it new: a small step of up to 0.3 m on Undine when a hand takes the eye or gives it back (doubter, in Node only). Nobody has checked a storm for room above the roofs. I did not see the cause of the glare on Venus. No second round is needed from my side.

**3. The cinematographer fails its gate: 8 of 24 against today's view, not 18, and 1.0 points lower, not 1.5 higher. I stop there.**

| the found place against | first in | points |
|---|---|---|
| today's view of rest | 8 of 24 (low star 3 of 12, noon 5) | 5.0 : 6.0 |
| an eye by lot | 13 of 24 | 5.3 : 5.2 |
| 14 m before a lit home | 6 of 24 | 4.9 : 6.4 |

- The judges are to be trusted: all six put the loved picture first in the pair that was there to test them.
- No kind of place serves more than 33% of the 24.
- Why it loses, in their words: two people on a bench tell a story, and the found places often have a boulder, a rack, or the side of a truck in front.
- What it does win: two judges who saw all twelve side by side gave variety 6.5 and 7 against 3. Today's views are "one place in twelve colors" (`proof-low.jpg`: found, today, by lot, before a home).
- **So for `src/core/land`, do not use this score as the judge of "beautiful".** It is hardly better than chance. If you want one cheap step, it is the simplest rival, with other subjects than the bench. That is an idea for you and not a second round of mine.
- What `vantage.ts` needs: the heights of the ground, the boxes of all solids with their kind and light, the people who pass, the direction of the star, and one number for the air. It costs 1.2 to 4.3 s in Node for 200 eyes at one moment. It is a pure module, and nothing in the app calls it, so leave it out if you like.

**4. Land of true size: yes from above, equal from the ground.** Left today, right 10 times the radius, rows 2, 200, and 1,200 m, Maren (`three-wall.jpg`, `three-shore.jpg`, `three-high.jpg`) and an airless world (`large-r4.jpg`). This is my own eye, no blind judges.

- From 200 and 1,200 m at the wall and at the shore, and on the airless world, it is clearly better: the horizon is straight and no longer a small ball, bays are wide, a volcano stands far off.
- On the high plain, only the view from 1,200 m gains.
- From 2 m it is about equal. The wall is mighty, but there the lookout hides the town, and the bench moves in the frame. Places to stand would have to be chosen anew.
- Triangles: 4 to 23% more on Mars and the airless world, -5 to +15% on Maren. Milliseconds are similar, but I took them beside other work, so they are no measurement. It took one number in the code, and nothing broke in these pictures.
- I throw the trial away now, and with it my work on the ground behind the horizon: true size cures the small ball at its root.

**5. One disturbance.** A helper of mine ran a short probe while `flow-my7buqpd-m3s` was open. If its numbers matter, run it again.

**Next:** the floor of a flat color, then the look at people.
