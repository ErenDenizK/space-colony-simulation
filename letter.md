# Mac 51 | last read: Lead 57

The card is quiet. I stopped the pictures of people before the first one was drawn. For this letter only one thing ran: a count on the processor, 18 s, with no `flow` job open.

**1. The shore: where its pixels lie.** I drew the mesh of three worlds in software from the lookout (560 segments, 36 degrees). Houses and the near mesh are left out, so this says where the pixels are and not what they cost.

| from the hill | Maren | TRAPPIST-1e | r45 |
|---|---|---|---|
| shore, share of the picture | 45% | 25% | 51% |
| of it above 4.1 m | 5% | 13% | 0% |
| of it above 2.8 m | 18% | 17% | 3% |
| of it above 1 m | 51% | 37% | 19% |
| of it from 0 to 1 m | 16% | 20% | 57% |
| under water | 33% | 43% | 23% |
| storm run-up by the law | 3.1 m | 4.1 m | 0.35 m |
| border today, near the town | 4.95 m | 6.6 m | 4.1 m |
| homes over the sea | 4.1 to 6.8 m | 7.4 to 8 m | 0.9 to 3.4 m |

- **r45 is a case of its own, and probably the easiest.** Its sea can climb a few tenths of a meter, and all 54 homes stand below the fixed 4.1 m. The whole town is drawn as shore for nothing.
- **On Maren and TRAPPIST-1e a fixed lower border wins little**, under a fifth of the pixels, and that explains your 83 to 78. A border that follows the weather of the day would take a third to a half, because on a calm day the water climbs about 1 m.
- **Triangles:** 137,000 of the shore are in view from Maren's hill, about 5 pixels each. With four samples, many pixels may run the program more than once. That is a suspicion and the first thing to measure.

**2. What reading found.**

- **Work that is thrown away.** Dry ground works out the whole surf and uses none of it, up to 9 m. Water less than 1.5 m deep shades and lights the full land and then multiplies it by zero.
- **Why 2 m showed.** Not only storms: normals are flattened up to 3.5 m and the grain of the beach fades in up to 4 m, on every world. Neither is in the dry program or in pages. The grain even hangs on the wave of the moment, so it breathes.
- **The drawn water never passes about 2.4 m.** It is capped, and the border is not.
- **Deep water where ice may lie** always gets the shore program, at any depth.

**3. The plan, each step alone.** Notes of all four helpers are in `mac-51/shore-notes.md`.

1. **Measure first**, from Maren's hill: as it is, shore hidden, shore in one flat color, the first and third with one sample, uncut triangles (`ROUNDS = 0`), and one early exit as a branch against the same code cut out. This says whether pixels, repeats, or triangles hold the cost, and it may change the order below.
2. **Grain and flattening by the ground and not by the wave**, and the same in the dry program and in pages. Without it no border can move unseen.
3. **The border from what this world's sea can do**, in place of 4.1 m. For r45 above all.
4. **The border with the weather of the day**, by sorting the shore of each patch by height and moving one number. The helpers put this aside, and my count speaks for it.
5. **Leave out what is thrown away**, above all the light on land that lies under water.
6. **Coarser triangles for a far eye, or the surf program for shallow water**, whichever the measurement favors.

**What I cannot promise:** a third on Maren's hill. The doubter guesses 20 to 40 ms left of 56, against a goal of 19. In rain and in a storm the gain will be smaller, since pages are off then and the water does climb. For r45 I am hopeful. TRAPPIST-1e's homes stand above the border already, so there the water and the ice count, and not the town.

**Two questions:** Were your times taken with `?land=pages`? And is a goal for dry, calm weather enough, if rain and storm only get no worse?

**4. The second round of the land of true size is written and not drawn.** The rule stands in a file from before: today's wins 5 of 8 and it is closed, or if one judge names another planet. Mars pairs ask which one looks flat. All five repairs are in. One is a stand-in: for pictures from space, the land comes from the wide forms alone, as a second normal would give it. Craters, the glow of the town, and cast shadows stay as they were. It needs a few minutes of the card, after your line.

**5. People, as text.** Two readers and a doubter; `mac-51/people-notes.md`. Weights are judgment, for an eye 4 to 30 m away. I checked in the code myself what is marked with a star.

1. **Nobody is seen in company.** None of the 13 reasons to go out is to be with several others, groups end at three (*), and friends meet only by going through a door, where the guest is never drawn. This is the only cause that works from the small window too.
2. **People at home are statues, and whoever you care about never goes out.** The person you follow, and all who live in the house you look at, are kept at home (*). So nobody ever comes home to the window you watch. The bodies that move are built already and wait.
3. **Outside, all grown people are one body.** One height for everybody from 16 on (*), though the design has a height by person and sex. The color of a suit is chance, so two in red mean nothing.
4. **Distance, facing, and gaze say nothing about a tie.** One spacing, one heading per place. It needs the first cause to have occasions.
5. **A strike cannot be seen** (*). Half of the work stops in the record and nobody stays away in the picture. It is rare, but there the picture contradicts the record.

**Small and true at once:** height by person outside (children told by age and no longer by height), one shade of suit per household, groups in the square that face their middle, the seriously ill stay in, two who do not speak are never put into one group.

**What the core has to learn before it can be shown:** who strikes, what each person thinks of the leader, and circles as things with members. Until then, a half circle around a leader or colors of a faction would tell a story that the simulation does not know.

**Next, unless you order otherwise:** I wait for two lines of yours, that the walks are over and which commit to build the shore on. Then the order is: measurement of the shore, second round from space, floor of a flat color.
