# Handover: eyes

Branch `claude/eyes`. The session owns `src/view/eyes/`, `tools/sweep.ts`, and the decisions 0050 to 0059.

## Done

- **Heat eye** ([decision 0050](../decisions/0050-warmth-that-leaves.md)), now a real thermal camera. `heat.ts` has the watts, `thermal.ts` the balance of a point and the day in the ground, `lining.ts` how deep the warm room lies in each wall, `range.ts` which temperature gets which gray, `heat-sight.ts` brings all of it to the card, and `shaders.ts` draws. `eyes.ts` opens and shuts, and `prune.ts` takes out of a borrowed shader what the eye never calls.

## How to open an eye

```ts
view.setEye('heat'); // or null for the ordinary picture; `view.advance` lets it open
view.setEye('heat', true); // at once
view.setEye('heat:iron'); // the same in the colors of real cameras
view.setEye('heat:loss'); // with the watts that leave each surface laid over it
```

For tools: `"sight": "heat"` in a shot of `tools/shoot.ts`, and `"opened": 0.5` for a moment of the change.

## Lines in files of others

| File | What |
|---|---|
| `src/view/stage.ts` | `eyes`, one call before the last pass, and `each` hands the town to its step |
| `src/view/view.ts` | `setEye`, one line in `advance`, one in `render` |
| `src/view/town.ts` | `rows` |
| `src/view/warmth.ts` | Four exports, and `givenOff` and `wasteWatts` |
| `src/app/lab.ts` | `sight` and `opened` |

## Half done

- `stores`, an eye for what is left (decision 0051): being built on `work/eye-stores`, in a worktree of this session.
- `ground`, false color (decision 0052): being built on `work/eye-ground`, the same way.
- No eye has a key or an address on the page yet. That comes with the other two, as one line in `src/app/main.ts`.

## Next

1. The two other eyes. 2. The balance of all worlds, once the rules are at version 18. 3. Draws by lot from number 9 on.

## Surprises

- **A thermal camera made for Earth would be blind on Titan.** Its walls lose the most and are the least warm. The loss is the story there, so `heat:loss` still tells it.
- **The cold sky does most of the work.** Gradients in a wall, dark roofs, and bright eaves came at once when each point began to see how much of the sky is above it. No gradient was painted.
- **The greenhouses are the leak, not the homes.** Their lamps end as heat, and there are six tunnels for each.
- **Leaking air carries almost no heat.** A plan that wanted to see glowing joints had no number behind it.
- **Nobody could see a frost.** The record holds means over a hundred days, and the lamps smooth over four hundred. People froze in warm, lit houses. Whatever shows a short blow has to take its days from the log. `supplyOf` in `heat.ts` does.
- **Days of use lie when a town dies.** Food in days is divided by whoever is left. With nobody left, the last sample says 0 beside a hundred tonnes, and with few left, a store seems to fill.
- **Nearly every dead town had water.** One year before the end, the tanks of 46 towns were full in 96% of all cases. Food or spare parts were gone in about two thirds.
- **A border that follows from the town proves nothing.** The first false color ended the ice just beyond the town, by a rule that began with the town. It looked like a discovery. Move the thing that a picture seems to explain, and see whether the picture moves with it.
