# Handover: eyes

Branch `claude/eyes`. The session owns `src/view/camera/`, `src/view/eyes/`, `tools/sweep.ts`, and the decisions 0050 to 0059.

## For Eren, first

1. **Hold the camera.** Open the page, settle, and drag, turn, and use the wheel. H brings the town back into the picture. A double click goes to a house, or along with a person.
2. **The thermal camera beside real ones.** `node tools/shoot.ts output/look '[{"load":{"planet":"mars","seed":791,"years":31},"shots":[{"name":"heat","year":30,"clock":0.9,"sight":"heat","free":{"size":230,"heading":30}}]}]'`, and the same with `heat:iron`.
3. **Two worlds that look alike.** Load `r2`, once as it is and once with `"changes":{"groundIceShare":0}`, at `"s":0`. Then the same with `"sight":"ground"`.
4. **What to decide:** [ten rules](balance-18.md) that the balance of all worlds asks to change.

## Done

- **Free camera** ([decision 0053](../decisions/0053-a-hand-on-the-ground.md), [how to use it](../camera.md)). Tried by the lead on a MacBook with a mouse and keys, on Mars and Maren.
- **Heat eye** ([decision 0050](../decisions/0050-warmth-that-leaves.md)), a thermal camera. `heat.ts` has the watts, `thermal.ts` the balance of a point and the day in the ground, `lining.ts` how deep the warm room lies in each wall, `range.ts` which temperature gets which gray, `heat-sight.ts` brings all of it to the card, and `shaders.ts` draws. `eyes.ts` opens and shuts, and `prune.ts` takes out of a borrowed shader what the eye never calls.
- **What is left** ([decision 0051](../decisions/0051-what-is-left.md)): one crate for each tonne of food, spare parts, and water, below a ground that turns to clear ice.
- **What the ground is made of** ([decision 0052](../decisions/0052-what-the-ground-is-made-of.md)): blue is ice in the ground, wine is bare rock, ivory is frozen air.
- **The balance of all worlds** under rules 18. See below.

## What follows a free eye

| Follows | Where |
|---|---|
| People in rooms and outside, their bodies, the lamp, rotors, the sea, names and orbits, the fixed stars while years pass | `view.ts`, `shown.ts` |
| Fine shadow maps, lamps on the sea, the raft below the eye, the near plane | `shadow-areas.ts`, `town.ts` |
| Light of the hour at that place, haze, low fog, waves, ice on the sea. Clouds, smog, and storms open | `free-air.ts`, `stage.ts` |
| Fine ground around the town | `ground-map.ts`, by the lead |
| **Not yet:** land far from the town. See below | |

## Land far from the town

The pages of the land are to solve this, so our own answer is not in. It was a second, finer patch of the same terrain around the place looked at, and it is kept as [a patch](far-ground.patch) against `3badd7b`: `focus-ground.ts`, `shaders/patch.ts`, and about 35 lines in `stage.ts`. In software it made a picture about three times as slow. What the pages have to cover, found while it was built:

- Triangles of the ground are 4, 16, 41, and 123 m wide at 0.5, 2, 5, and 15 km from the town. The eye may not come as near there. Once the land is finer, `finest` in `cameraWorld` of `view.ts` can go down.
- The patterns of the ground read x and z. On the far half of the globe they are drawn out into streaks (Maren seed 1, 90 degrees away, size 3000). Read them from the direction, or from a plane of that place.
- Where two of the six level maps meet, strips several kilometers wide have no fine detail (Mars, 60 km out at 45 degrees).
- What belongs to the town, such as ways and frost, also shows on the exact far side, because the map only asks for x and z.
- A fine piece in a coarse mesh leaves gaps where a coarse triangle has one sunken corner beyond the edge. Up to 22% of the places near the edge were open, all near the horizon.
- Stones and fallen blocks have to stand on the ground that is drawn. Otherwise they hang up to 270 m in the air at 5 km.
- `heightBelow` in `stage.ts` says 0 outside of the 1200 m map.

## For the interface

`src/app/` belongs to the interface session, so only the binding of the camera is in `main.ts`. The rest has been tried and taken back. `git show b90b979 -- src/app/main.ts` has it as code:

- `isDown` should also ask `view.isAtWindow`. Otherwise the sheet tells about a resident while the hand is over a hill. The same goes for `shared.remember` and for the words at `position > 0.77`.
- The two heads of the sheet change places at once when a hand comes to a window, so they need a moment of their own.
- A hand moves without a `heading`, so somebody has to notice when `isDown`, `isOutside`, or the resident changes, and show the buttons anew.
- `playFrom` compares `position` with the hill. A free eye has to fly there in any case, and the years begin once `view.camera.isReturning` is false.
- Rooms fill and empty at one edge. A hand that wavers there rebuilds the town each time, so there should be two edges.
- `adapt` only ever lowers the sharpness. A free eye meets heavy places and leaves them again.

## How to open an eye

```ts
view.setEye('heat'); // or null for the ordinary picture; `view.advance` lets it open
view.setEye('heat', true); // at once
view.setEye('stores'); // what is left of food, spare parts, and water (decision 0051)
view.setEye('ground'); // what the ground is made of (decision 0052)
view.setEye('heat:iron'); // the same in the colors of real cameras
view.setEye('heat:loss'); // with the watts that leave each surface laid over it
```

For tools: `"sight": "heat"` in a shot of `tools/shoot.ts`, and `"opened": 0.5` for a moment of the change.

## Lines in files of others

| File | What |
|---|---|
| `src/view/stage.ts` | `EyePose.hand`, `eyes`, one call before the last pass, and `each` hands the town to its step |
| `src/view/view.ts` | `camera`, `position` as a way of asking how near one is, `lookAround`, `isAtWindow`, `setEye`, one line in `advance`, one in `render` |
| `src/view/shown.ts`, `walkers.ts`, `company.ts` | `near`, `windowNear`, `whereIs`, `floorAt`, `spin`, a `reach` for bodies, and `turnedBy` |
| `src/view/town.ts` | `rows` |
| `src/view/warmth.ts` | Four exports, and `givenOff` and `wasteWatts` |
| `src/app/lab.ts` | `sight`, `opened`, and `free` |
| `src/app/main.ts` | `bindGestures` and `view.camera.onChange` |

## What a command changes

Four worlds, year 20 to 100, with and without each command: `docs/working/commands-20.md`.

## The balance of all worlds

Done under rules 18: [what the sweep found](balance-18.md), with ten rules to change, the largest effect first. For "Many runs" in `docs/plan.md`: "Under rules 18, 63% of the colonies on the known worlds live for a hundred years, from 90% on TRAPPIST-1e to 27% on the starless planet, and 39% on 40 drawn worlds."

## Half done

- **The eyes were not judged to the end.** The heat eye had its strangers but no independent judge, and the stores and ground eyes were judged once by a stranger and a reviewer. Their repairs since then have been compiled, tested and drawn, but not judged again, and both repairers were stopped at 03:27 UTC before their final report.
- **One test fails:** `test/view/craters.test.ts`, "count the same cells". It looks for `const float SIDES` in the shader, which is gone. It fails on `claude/clever-keller-fah63r` too, and nothing of the eyes touches it.
- **No eye has a button on the page.** Whoever builds one should add a line of words: the ground eye shows the world as it was found, blue is ice, red is bare rock, and gray is dust. A stranger who saw the picture alone was not sure that anything had been revealed.
- **The stores are dark and small from above.** At more than about 500 m the crates are patches of color. At sea they cannot be seen from the watch, and below decks in the air hardly at all.
- **Masts.** The camera knows houses and envelopes, but no masts. At Venus, 12 m, heading 0, one hides a third of the picture.
- **Passing an envelope.** Straight above a deck in the air, the eye goes from above the envelope to below it in one picture.
- **What the ring showed** (8 directions, 5 heights, Maren 3, Venus 5, Undine 3): the shade of clouds has hard edges from 4 km up, the seams of the decks of Undine glitter at 12 m, the surf of Maren is four even strokes at 450 m, and Venus from space is an even disc.
- **Undine seed 3, year 15, clock 0.42** had 5 pixels that are no number, on `50324d5`. They were gone once `c1d9211` was merged, and nobody has looked for the reason.
- **Never seen by us:** any of this on a real graphics card, and an eye that opens while the camera moves.

## Next

1. A button and a line of words for each eye. 2. Masts in `walls()` of `shown.ts`. 3. Draws by lot from number 9 on, which have not begun. 4. The sweep once more after the rules have changed: `nice -n 19 node tools/sweep.ts --presets --random 40 --seeds 30 --years 100 --threads 2 --name <name>` takes about half an hour.

## Surprises

- **A merge can break an eye without a word.** The eyes borrow the shaders of the ground. A program that does not compile leaves a black or a plain picture, and only the log of `tools/shoot.ts` tells. `test/view/shaders.test.ts` looks at them now. Draw one picture with each eye after every change to the ground.
- **The ground at the town is not at the radius of the planet.** The first free camera took the next meter of the slope for the town.
- **What a clock says about homes is not what a map says.** The way home took all homes that are ever built, and missed the town of that day.
- **Two wishes for one file.** Rebuilding the ground from two sides cost an evening. Ask who owns a file before a builder starts, and ask for a yes in words.

- **A thermal camera made for Earth would be blind on Titan.** Its walls lose the most and are the least warm. The loss is the story there, so `heat:loss` still tells it.
- **The cold sky does most of the work.** Gradients in a wall, dark roofs, and bright eaves came at once when each point began to see how much of the sky is above it. No gradient was painted.
- **The greenhouses are the leak, not the homes.** Their lamps end as heat, and there are six tunnels for each.
- **Leaking air carries almost no heat.** A plan that wanted to see glowing joints had no number behind it.
- **Nobody could see a frost.** The record holds means over a hundred days, and the lamps smooth over four hundred. People froze in warm, lit houses. Whatever shows a short blow has to take its days from the log. `supplyOf` in `heat.ts` does.
- **Days of use lie when a town dies.** Food in days is divided by whoever is left. With nobody left, the last sample says 0 beside a hundred tonnes, and with few left, a store seems to fill.
- **Nearly every dead town had water.** One year before the end, the tanks of 46 towns were full in 96% of all cases. Food or spare parts were gone in about two thirds.
- **A border that follows from the town proves nothing.** The first false color ended the ice just beyond the town, by a rule that began with the town. It looked like a discovery. Move the thing that a picture seems to explain, and see whether the picture moves with it.
