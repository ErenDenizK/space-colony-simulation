# 0014: Signs before words

- **Status:** proposed
- **Date:** 2026-12-25

## Context

The log said how a colony fared, and the picture hardly changed until people were gone. A visitor should be able to see it first, and to understand it later.

## Decision

The picture shows seven things that the simulation already decides. None of them changes an outcome, and `RULES_VERSION` stays.

| What happens | What a visitor sees |
|---|---|
| Power runs short | Works and greenhouses go dark one after another, from the far end toward the homes |
| Spare parts run short | The shelves in front of the homes empty from one end |
| The works get too little power | The workshop in front of the homes no longer works in the evening |
| A disease in the crops | Rows turn to straw, then the beds are bare, then green again |
| On a world of frozen air, a house stands empty or a machine stops | Its walls turn white |
| There, a reactor or a well runs | The ground around it is bare, and freezes over once it stops |
| People lose heart | Nobody sits on the bench any more |

## Reasons for the details

- **Means over 200 days on both sides.** With 150 days, lamps still switched more than eight times in a hundred years.
- **The first greenhouse and workshop stand in front of the homes.** Before, nobody on the heap saw a single bed on Mars or on TRAPPIST-1e. The price is that some homes stand a few meters elsewhere.
- **Shelves, but no covered parts beside broken machines.** Most machines stand behind the homes, where nobody would see them from the heap.
- **Works face the homes.** Their gates opened away from the town, so nobody could see from the hill that they had gone dark.
- **Clinics and schools go dark with the works.** The simulation cuts their power in the same step.
- **Beds grow back in 120 days.** That is about one harvest. In 60 days, the bare beds passed too quickly to be seen.
- **White walls instead of rings around homes.** The first version drew a bare ring of 10 m around each house. On the starless planet the wind takes 99% of the heat of a wall, and the ring is 1.8 m, inside the house. The wall itself, 9 K warmer than the air, tells the truth.
- **Only frozen air.** Old water ice below 150 K does not care about one kelvin, so worlds with nothing but water ice show neither.
- **An empty bench instead of cloths on doors.** The bench was empty in 77% of the colonies that perished and in 11% of the others. A cloth beside each door would be a code that has to be learned.

## Limits

The delays of lamps and beds are invented. So are the 600 kg that fill the shelves, the power at which the evening shift ends, the morale at which the bench stays empty, the warmth that keeps frozen air away (1 K), and the temperature of radiators (400 K). The ground is drawn flat, although a ring on the starless planet melts through four meters of frozen air.
