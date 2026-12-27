# 0025: What a town dies of, and who is told

- **Status:** accepted
- **Date:** 2026-12-25

## Context

Three readers went through the large towns of the last batch. Their complaints fell into three
groups. Rules that are not true to their sources: nitrogen dug out of frost on ground at 240 K,
nitrogen pressed out of thin air at 3,000 kWh a kilogram while it lay frozen at the door, fires
that begin only above 40% oxygen, plagues of a kind nobody had ever seen in towns that no ship had
visited for ninety years, 15% of a sealed store spoiling every year. Explanations that point at the
wrong thing: a shortage of spares whose reason was fixed on its first day, an ordinary flare called
what a colony never got over, "not everyone is fast enough" where nobody was hurt, a town that
died out in year 39 after 129 of its 137 people had gone home. And a collapse that takes half a
year, whatever it says in the log.

## Decision

- A colony takes the cheapest nitrogen its world offers, and digs frost only where the ground it
  stands on is colder than 77 K. Nobody presses it out of the air above 50 kWh a kilogram.
- Below 37% oxygen the model has no great fires, and the line about it says that this is
  optimistic rather than a margin.
- A body goes without 40% of its food; below that the loss of strength goes with the square of what
  is missing. Two months without any food kills, two thirds of a ration does not.
- A great crop failure runs over three sowings, worst at the second, as the potato blight did.
- A plague is a germ from a ship, or an old illness that the last medicines no longer hold.
- A shortage that deepens by a fifth is told again, and later trouble points at that line. A parts
  shortage weighs ships, empty workshops, and power cuts in kilograms, and names the largest.
- Empty workshops, thinning shelves, and the last years of reactor fuel are lines of their own,
  years before anyone goes hungry.
- A flare's line follows what it did. A headline says when most people had already gone home.
- A test watches what each system reads, so that the `reads` lists cannot drift again.

## Consequences

- Warm worlds with frozen nitrogen somewhere on them are now bare rock, and a few cold worlds with
  thick, poor air dig instead of pumping. Four of the 44 worlds in the sweep changed their source.
- Famines last longer and more towns survive them as smaller towns. Of the large towns that ended,
  the share that lost half of their people within two years fell, but worlds whose power dies in a
  dust storm still fall within a year, because nothing there can hold the lights.
- Trails are longer: the first cause is now often a warning that the colony was given.
