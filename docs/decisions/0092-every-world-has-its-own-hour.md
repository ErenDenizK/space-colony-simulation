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
| A closed deck of clouds | Up to 10 degrees up | The deck hides the glow of a star that has set. Under a higher one it is slate, and lamps are lit |
| No air | Where the land in view still gets a seventh of its full light | Nothing glows after it, so the last light has to lie on the land. Hills and slopes decide, and not a fixed height (`last-light.ts`) |
| No air, and a giant in the picture that covers the star | Behind the giant | A ring of fire over lit windows |
| A noon as faint as an evening elsewhere, far from a star or under smog | Up to 19 degrees up | Lower, the ground would be black, and lamps stand out at any hour |

All but the eclipse go over into each other, by the light of the sky, the depth of the dust, the cover of clouds, and the light at noon. All but the eclipses are evenings, because in the morning most windows are dark. An eclipse can come at any hour, since lamps burn in its dark.

**Then the light goes on by itself** (`src/app/going-on.ts`, [half a minute on the page](../look/light-goes-on.jpg)). It waits until the eye has come to rest, and lingers each time at the hour at which the world opened, where its light is rarest: half a minute later, a clean evening still has about two thirds of it, and an eclipse lasts a bit more than a minute. Without that, a day of 24 hours takes 12 minutes, a fast world 9, and a slow one up to 25. A low star takes longer than a high one, and the night is short. The calendar does not wait for it, so no pause gives away what comes.

**A locked world has no hours,** so its light changes in the other two ways that are true there: clouds go on at a week in an hour, as over a living colony, and its neighbors wander through the sky. Storms and rain wait for the calendar, or a pause would show what comes. Its first day is the clear one that `clear-day.ts` finds, as before.

**It stands still** for somebody who has chosen an hour or an eclipse, for whoever asks for less movement, and for `?hour`. A page that is loaded anew comes back to its hour and goes on from there, also from an hour that somebody had chosen. A colony that lives by the real clock keeps the hour of its calendar.

## What came of it

Twelve worlds were drawn by lot for each test, the law was tuned on the first lot and never on the second, and judges who knew nothing of old and new sorted the pictures by their light alone. Each judge saw the old pictures of one lot and the new ones of the other, so a pair was never judged by the same eye. One picture of the tuned lot showed its star some 3 degrees lower than the law has it now.

| | Different lights, old and new | Alone in their light, old and new |
|---|---|---|
| The lot it was tuned on | 8 and 9 | 6 and 7 |
| A fresh lot | 9 and 10 | 7 and 8 |

**The goal was nine of twelve that can be told apart, and none flat or black.** Counted as different lights it is reached, by one in each lot. Counted as worlds alone in their light it is not, and the judges still called one new picture mostly too black (without air, a low star over gray ground) and two or three flat. In the fresh lot, half of the worlds have a star that never moves, or none, so no hour can help them. What is left there has to come from weather and place. [Before and after](../look/own-hours-before-and-after.jpg) shows eight of the worlds, the old one always on the left, and [the fresh lot](../look/own-hours-twelve-by-lot.jpg).

## What it costs

- Years now pass through nights as well. The dark part is about an eighth of the time, and a third without air (computed for nine worlds). Before, windows were lit in every minute.
- Shadows, lamps, and people follow the light once a second, and the light itself in every picture. So near a town no picture rests any more, even if nobody is outside. In a walk through the page on an M1 Pro that was busy with other work, the longest stops were the same as before within its noise. The cost of a picture is not measured.
- Where land faces the star, as on the second world of the pictures, sunlight drowns the lamps. A lower star would save them there, and leave other valleys black.
- A chosen hour flatters. Nothing that the story tells is moved for it.
- A world without a star has no clouds and no hours here, so its light still stands still.
