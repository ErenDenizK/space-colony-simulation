# People at home: asleep, ill, at a bedside, not speaking, a child

They were seen in the lab on 2026-12-26, on a plain ground, as single pictures of films. They were never in the page.
`node tools/film.mjs --film home-acts --query "scene=ill&at=97"` makes a film again.

## How the page uses it

```ts
const house = new Household({ seed, world, celsius, eye, tableMeters }, [
  {
    figure,
    self,
    at,
    heading,
    scale: 1,
    act: { kind: 'ill', bed: COT, sickness: 1 - person.health },
  },
  { figure, self, at, heading, scale: 1, act: { kind: 'beside', whom: 0 } }, // place in this list
]);
house.at(seconds, bones); // 31 x 12 numbers for each person
house.cover(0, seconds, folds); // 61 x 12 numbers; false for whoever is not in bed
```

- **Recipes:** `objects/recipes/bed.ts` gives `cot`, `cot-raised` (slope `RAISED` = 0.3; pass `{ ...COT, raised: RAISED }`) and `cover-0` to `cover-3`. Each needs a file in `tools/objects/thread/recipes/` that hands it to the page. It does not exist yet.
- **Joints:** A blanket has 61, and the page allows 64 per object. They are named `cover-0` to `cover-60`, in the order that `house.cover` writes.

| Act                        | Place and heading                                                                                                                      | From the record                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `asleep`                   | `at` = floor below the middle of the bed, heading from pillow to foot end; cot and blanket get the same                                | The view's clock, since the core has no hour. `morale` makes the sleep restless                                                |
| `ill`                      | as above                                                                                                                               | Low `health` (there is no sickness field), and `society.outbreak`                                                              |
| `beside`                   | Stool about 0.86 m from the middle of the bed, level with the chest, facing it                                                         | `partner`, `parents`, `children`, `friends` of the ill one                                                                     |
| `apart`, `from` each other | Chairs at one table, edge at most about 0.2 m from the middle of the body, `tableMeters` set; film: heading ±1.25, 1.46 m between them | A `ties.quarrels` entry with this `a` and `b` and `until === null`. Its `over` is the dead person it is about, not an end flag |
| `nestled`, `against`       | Child (figure 20) about 0.38 m to the adult's left, one bench. The left hand is free for cup figures, the right one for book and talk  | `bornDay`, `parents`                                                                                                           |
| `playing`                  | On the floor (figure 18, the rabbit)                                                                                                   | `bornDay`                                                                                                                      |

Whoever has an act does not get up, and neither does an adult with a child asleep on the arm. Nobody talks to a sleeper.

## Numbers

- **Time per call:** `Household.at` for two people 0.29 ms, one blanket 0.62 ms (in vitest, on the shared machine).
- **Triangles:** cot 8,092, cot with raised head end 8,252, blanket 2,244.

## Still weak

- The blanket has no real folds. From close by, a thin line of shadow shows near its edge.
- A turn in bed takes about two seconds, and the arms pass quickly.
- People sleep in the clothes of the day.
- Nobody gets into bed, and nobody sits down beside it. Change from one act to another while nobody looks.
- The beds in the clinic have their blanket baked in, so nobody can lie under it. Use the cot there.
- Nobody looked at them blind yet.
