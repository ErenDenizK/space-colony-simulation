# Handover: eyes

Branch `claude/eyes`. The session owns `src/view/eyes/`, `tools/sweep.ts`, and the decisions 0050 to 0059.

## Done

- **Heat eye** ([decision 0050](../decisions/0050-warmth-that-leaves.md)). `heat.ts` has the physics, `heat-sight.ts` the tables, `shaders.ts` the colors, `eyes.ts` the opening and shutting, and `prune.ts` takes out of a borrowed shader what the eye never calls.

## How to open an eye

```ts
view.setEye('heat'); // or null for the ordinary picture; `view.advance` lets it open
view.setEye('heat', true); // at once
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

- An eye for supplies and the underground, and one for false color, are being designed.
- The heat eye has not been shown to a stranger yet, and has no key on the page.

## Next

1. The two other eyes. 2. The balance of all worlds, once the rules are at version 18. 3. Draws by lot from number 9 on.

## Surprises

- **A thermal camera would be blind on Titan.** Its walls lose the most and are the least warm. The loss is the story, not the temperature.
- **The greenhouses are the leak, not the homes.** Their lamps end as heat, and there are six tunnels for each.
- **Leaking air carries almost no heat.** A plan that wanted to see glowing joints had no number behind it.
