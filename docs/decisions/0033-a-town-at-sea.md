# 0033: A town at sea

- **Status:** accepted. The numbers are open to tuning.
- **Date:** 2026-12-25

## Context

The owner asked how people would hold on at sea, on a world without land. Until now, the generator took water away from such worlds until a shore was left.

## Decision

Where an open sea leaves no land, the town stands on rafts that lie side by side like the cells of a honeycomb. The sea gives it everything but iron, and what sinks is gone.

- **The hull of a raft comes out of the sea, and its joints do not.** So the ledger of [decision 0030](0030-metal-needs-rock.md) decides how long a town lasts.
- **Waves work the joints of the outer row.** Those behind it have it calm, until one is lost and the open water moves a row closer.
- **A storm breaks a joint, and a later one takes the raft,** if nobody had the parts or the hands to mend it. Everything on it goes down.
- **Homes lie in the middle.** What needs wind or light stands on the rim.
- **The halls stand apart.** The first ship used to put the foundry, the clinic, and both workshops on one raft, because all four take a quarter of a deck. Nobody who can count would do that. Each now goes to the raft with the fewest of them.
- **A council that wants to build looks for room first.** Without room, it casts a raft.

The preset is called Undine.

## Reasons for the details

- **It is the angle between two rafts that breaks a joint, not the height of a wave.** Very long waves lift both alike. So twice the wind isn't eight times as bad. Heavy gravity makes waves small, and yet strong wind wears out more joints there, because everything weighs more.
- **The end does not say for how many years the metal will last.** That was planned. Seven towns that died lived on for 24 to 98 years after their ship was used up, so any number would have been wrong. The last line says what is certain: the only metal they still get comes out of worn parts.
- **Seas that carry a town out of the light are left out.** They need engines, a current, and a picture of a town that moves.
- **Worlds with land keep their results.** The same runs before and after have the same logs, down to the last cause. Drawn worlds change only where the generator had trimmed their water.

## Consequences

- With 600 tonnes, 7 to 11 of 12 towns live for a century, and with 60 people it is 11 since the halls stand apart. More people on the same ship do worse, and more people with a larger ship do better. [The model](../model.md#what-the-sea-decides) has the table.
- It isn't proven that lost rafts decide who lives. They decide what a town loses first, and the log shows it.
- The picture gets `ColonyState.afloat`, and for each building its raft, its cell, and the day on which it sank.
- A stored colony whose world turns out to have no land finds itself on rafts, and nothing is told about it.
