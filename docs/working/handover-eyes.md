# Handover: eyes

Branch `claude/eyes`. The session owns `src/view/camera/`, `src/view/eyes/`, `tools/sweep.ts`, and the decisions 0050 to 0059.

## Done

- **Heat eye** ([decision 0050](../decisions/0050-warmth-that-leaves.md)), now a real thermal camera. `heat.ts` has the watts, `thermal.ts` the balance of a point and the day in the ground, `lining.ts` how deep the warm room lies in each wall, `range.ts` which temperature gets which gray, `heat-sight.ts` brings all of it to the card, and `shaders.ts` draws. `eyes.ts` opens and shuts, and `prune.ts` takes out of a borrowed shader what the eye never calls.

- **Free camera** ([decision 0053](../decisions/0053-a-hand-on-the-ground.md), [how to use it](../camera.md)). Drag, wheel, and keys have been tried on the live page, without a graphics card.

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
view.setEye('heat:iron'); // the colors of real cameras; 'heat:loss' lays the watts over the grays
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

## The balance of all worlds

Done under rules 18: [what the sweep found](balance-18.md), with ten rules to change, the largest effect first. For "Many runs" in `docs/plan.md`: "Under rules 18, 63% of the colonies on the known worlds live for a hundred years, from 90% on TRAPPIST-1e to 27% on the starless planet, and 39% on 40 drawn worlds."

## Half done

- `heat`, `stores`, and `ground` are in and work. The second round of judging and repairing runs on `work/eye-heat`, `work/eye-stores`, and `work/eye-ground`.
- No eye has a key or an address on the page yet. That comes with the other two, as one line in `src/app/main.ts`.

## Next

1. The free camera: a ring of eight directions at five heights on three worlds, and what is ugly in it. 2. The heat eye as a real instrument, on `work/eye-heat`. 3. The two other eyes. 4. The balance of all worlds, once the rules are at version 18. 5. Draws by lot from number 9 on.

## Surprises

- **A thermal camera made for Earth would be blind on Titan.** Its walls lose the most and are the least warm. The loss is the story there, so `heat:loss` still tells it.
- **The cold sky does most of the work.** Gradients in a wall, dark roofs, and bright eaves came at once when each point began to see how much of the sky is above it. No gradient was painted.
- **The greenhouses are the leak, not the homes.** Their lamps end as heat, and there are six tunnels for each.
- **Leaking air carries almost no heat.** A plan that wanted to see glowing joints had no number behind it.
- **Nobody could see a frost.** The record holds means over a hundred days, and the lamps smooth over four hundred. People froze in warm, lit houses. Whatever shows a short blow has to take its days from the log. `supplyOf` in `heat.ts` does.
- **Days of use lie when a town dies.** Food in days is divided by whoever is left. With nobody left, the last sample says 0 beside a hundred tonnes, and with few left, a store seems to fill.
- **Nearly every dead town had water.** One year before the end, the tanks of 46 towns were full in 96% of all cases. Food or spare parts were gone in about two thirds.
- **A border that follows from the town proves nothing.** The first false color ended the ice just beyond the town, by a rule that began with the town. It looked like a discovery. Move the thing that a picture seems to explain, and see whether the picture moves with it.
