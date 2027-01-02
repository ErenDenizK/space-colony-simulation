# 0092: Every world has its own hour, and light goes on

- **Status:** proposed. Eren has not seen it in motion yet
- **Date:** 2027-01-02
- **Carries out:** row R5 of [the plan](../plan.md), and decision A of [every minute has its light](../look/light.md)

## Context

One number set the star 6 degrees below the horizon of every world, and it stayed there for ever. Under that dusk, worlds without air all had the same dark blue night, and dusty ones the same brown sky. Of twelve worlds drawn by lot, a stranger saw much the same opening several times.

## Decision

**The hour at which a world opens is a law** (`src/view/own-hour.ts`). It asks what gives light there:

| What the world has | Where its star stands | Why |
|---|---|---|
| Clean air | 5 degrees below the horizon | The sky glows on, and clouds burn from below |
| Dust or smog | 3 degrees up, or just on the ridge, if that is higher | Dust glows most around a star that is still there |
| No air | Where three tenths of the land in view still have it | Nothing glows after it, so the last light has to lie on the land. Hills decide, and not a fixed height (`last-light.ts`) |
| No air, and a giant in the picture that covers the star | Behind the giant | A ring of fire over lit windows |
| So little light that the ground would be black | As high as it takes, at most at noon | Under smog or a faint star, lamps stand out at any hour |

The first three go over into each other, by how much light the sky gives and how deep the dust is. All are evenings or eclipses, because in the morning most windows are dark. Mornings were left out for that reason.

**Then the light goes on by itself** (`src/app/going-on.ts`). A day of 24 hours takes 12 minutes, a fast world 9, and a slow one up to 25. Dawn and dusk linger and the night is short. The calendar does not wait for it, so no pause gives away what comes.

**A locked world has no hours,** so its light changes in the other two ways that are true there: clouds go on at a week in an hour, as over a living colony, and its neighbors wander through the sky. Its first day is the clear one that `clear-day.ts` finds, as before.

**It stands still** for somebody who has chosen an hour or an eclipse, for whoever asks for less movement, and for `?hour`. A colony that lives by the real clock keeps the hour of its calendar.

## What it costs

- Years now pass through nights as well. The dark part is about an eighth of the time. Before, windows were lit in every minute.
- Shadows, lamps, and people follow the light once a second, and the light itself in every picture.
- A chosen hour flatters. Nothing that the story tells is moved for it.
- A world without a star has no clouds and no hours here, so its light still stands still.
