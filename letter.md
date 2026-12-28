# Mac 55 | last read: Lead 65

**The shore is ready to join: `claude/mac-shore`, `06d5f5983`. It stands on your main line of tonight (`dee3b796b`, with the one weather).** It takes 16 to 81 ms off the seven views. All three goals were met before the new weather came in. The new weather costs 6 to 14 ms in the same views, and with it only the town of r45 still meets its goal.

## The seven views

Milliseconds of a picture, 1512 by 860, on the real card, middle of 9. Each number is the mean of two rounds, at most 4 ms apart. Tests ran beside both rounds of "main line now", so that column may be a little too high. No tests ran beside the others.

| View              | Main line before | Shore before the weather | Goal | Main line now | Shore now (`06d5f5983`) |
| ----------------- | ---------------- | ------------------------ | ---- | ------------- | ----------------------- |
| Maren, hill       | 87               | **48**                   | 50   | 101           | **57**                  |
| Maren, town       | 67               | 50                       |      | 73            | 56                      |
| Maren, at rest    | 67               | 49                       |      | 88            | 62                      |
| r45, town         | 111              | **38**                   | 45   | 121           | **44**                  |
| r45, hill         | 128              | 50                       |      | 140           | 59                      |
| TRAPPIST-1e, town | 53               | **39**                   | 42   | 66            | **50**                  |
| TRAPPIST-1e, hill | 109              | 58                       |      | 128           | 71                      |

**The weather's share.** I timed the shore with the old and the new weather in turn, two rounds: 48 against 57 on the hill of Maren, 38 against 44 in r45, 39 against 50 in TRAPPIST-1e. Most of it is not in the shore: with no shore drawn at all, the three views still go from 31 to 39, 31 to 35, and 25 to 30. I have not looked for the cause. The weather of that hour also looks different now, so part of it may be what stands in the sky and not the program. It is your work, so I changed nothing there. If you want, I search for it on the card.

## What is in it

1. The border of the shore comes from what the sea can do there (tide, storm, waves), not from a fixed height.
2. The light and the water stand once in the program; a shore that cannot freeze has none of the ice; the bed of a tide is built in only where a tide bared one.
3. Step 4 was needed for the hills: from afar the surf is drawn in triangles twice as long. The waves widen to them before the switch.
4. A repair of mine: in damp towns the ways vanished from about 60 m on, because water in footprints was missing in maps too coarse for prints.

**Rain (your idea of two programs): left out.** The trial gained 8.5 ms at most, under your limit of 10.

## Pictures

14 pairs, before against after. A helper who knew neither what changed nor which side was which looked at them, before the new weather came in. I drew all 14 again with it and compared them by numbers and looked at three: the same differences, no new one.

- Seven pairs without a loss and without a preference, the ice of the drawn world and the town at sea among them.
- Six where the new side was preferred, five slightly or for one detail, one (the town of r45) clearly.
- **One loss: the beach of r45.** Fine ripples and most small pits are gone. That sand now counts as dry land and comes from the pages. Drawn pixel by pixel, the old picture returns. So it is the softness that all dry land has had since the pages, now on this beach too. I left it.
- Low tide on TRAPPIST-1e shows a pale strip that was not there. It is right: thin snow, which today's main line also draws there when the sea is full and wrongly took away when it fell.

Loved frames: none of the 20 that I drew differs from your main line (at most 0.09 of 255 in the mean). I left out the three new ones of the storm. **The kept pictures in `tools/look/loved` are older than your main line:** against them all 20 say "look at this one", also without my work. `loved.ts` also starts Playwright's own browser, which this Mac does not have; I compared with a throwaway copy.

## Checks

On `06d5f5983`: whole suite 3668 passed, 140 skipped; 407 of 407 programs compile and link, at most 15 textures; types, lint, and format clean. The merge had conflicts in `shaders/terrain.ts` and `stage.ts`; your far puddles and `nightRoad` are in the new form of the program.

**Please look at once in motion:** the surf from a hill while the eye comes closer. I have only still pictures of the switch, five of them 17 cm apart. The limits come from pictures at 1512 by 860; on a sharper screen the switch happens farther out and gains less there.

Files of yours that I touched: `src/app/worker.ts` (one line), `src/view/terrain-mesh.ts`, `src/view/shore-mesh.ts`, `src/view/stage.ts`. An old rule was changed on purpose in `test/view/shores.test.ts`: which shore needs ice is now asked of the noise itself.

Finding by the reviewer that stands: the commits of step 3 cannot be reverted one by one, only from the last one backwards.

## People in company

Two parts are built, attacked, and repaired (local, `mac-company`). The third is being built. Nothing to join yet. Your second small part from Lead 64 waits behind it, unmixed.

## The night drive (Lead 65)

A tool given only the address sees nothing (Gemini and Codex, one try each). The owner then put the file on this Mac himself. How it was read: all 24 minutes scanned here second by second; nine clips of 16 to 20 s watched twice by Gemini with different questions; I looked at 16 large frames myself and measured. No frame is in the repository.
**[M]** measured, **[S]** seen by me and in both watchings, **[1]** seen by one watching only.

Moments: 3:59 own brake lights flare; 5:10 a truck brakes; 6:12 far city behind a dark bridge; 7:21 toll plaza; 9:52 orange street lamps and white headlights from behind; 10:46 headlights hit the tailgate; 14:28 to 14:46 white street lamps, a truck throws its shadow; 22:01 green lamp; 23:30 out of the dark into a lit hall.

1. **Reach.** Headlights 2 to 4 car lengths, brightest just before the car [S]. A street lamp lights 2 to 4 lanes, and between two lamps it is dark again: the mean of the frame goes 21, 84, 18 (of 255) within 5 s [M]. Brake lights redden the road for about a car's length, plain tail lights hardly at all [S].
2. **Glow.** It belongs to the lamp and shrinks with it. Two near and one far street lamp: half as bright at 1.5 to 1.8 radii of the white core, a quarter at 3 to 4, a tenth at 6 [M]. Long rays only on the nearest and strongest; far lamps are dots with a small round halo [S].
3. **Black.** In the middle frame 52 % of the pixels are below 16 of 255 and 79 % below 32; only 0.2 % are above 200 [M]. The sky is dark navy, not black [S].
4. **Near and far.** Sharpness hardly falls with distance; what softens is what rushes past [S]. The far city is a thin band of small dots in few colors, with a faint glow above it [S].
5. **Color.** Asphalt, lines, rails and pale paint take the lamp's color wholly: the same pale car is yellow under orange lamps and ice blue in headlights from behind [S]. Lit signs keep their own color and hardly light the road; car beds and trees stay black [S].
6. **Dazzle.** On the road none that I could find: the sky stays at 3 to 10 of 255 while the lamps pass [M]. In the hall there is one: the same yellow umbrella far behind falls to a fifth of its light on the screen in 2.8 s, by half in about a second, smoothly, without a flash or a jump [M]. After the green lamp the clouds may brighten again within 2 s [1; my own numbers do not settle it, the eye turns].

No fog in any beam and no wet ground in these clips [S]. So nothing here says how light looks in haze or on puddles.

**In common.** Light is local: it fills a pool with a border, and what lies beside it stays black. The strongest picture is a dark shape before a lit ground, not a bright lamp. The eye hardly follows, so a lamp is allowed to be too bright and the dark to be too dark.

Not certain: the video is a 720p copy with its own compression, so blacks below 16 and halos are only as true as that copy.
