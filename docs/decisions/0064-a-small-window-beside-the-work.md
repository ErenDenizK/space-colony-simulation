# 0064: A small window beside the work

- **Status:** proposed, waits for Eren's verdict on his own computer
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and step 2 on the [board](../working/board.md#what-remains)

## Context

Before any rule changes, one question has to be answered: does somebody look up from their work by themselves when a colony lives beside them and nothing special happens? Every other plan for a colony of one's own rests on that.

## Decision

`?ui=window` opens a page that holds nothing but the picture. It is meant for a small browser window that stays open.

- **One week in an hour.** The colony on Maren has a plan of its own (`TRIAL` in `src/core/shared.ts`) and lives by the rules of today. A day there lasts about 21 minutes, so the light changes slowly enough not to disturb and fast enough to be another one at the next look.
- **One place to stand.** Every town already has a lookout that faces the windows, the last light, and the sea. The small window looks nearly the same way from higher up, down the street between the twelve oldest homes, where nothing is ever built (`src/app/window/posts.ts`). At first it looked at the middle of all homes from farther back, and the best place of the picture belonged to bare sand. The closer view has a price: in the first four years of the trial, 9 of 20 new buildings rise in the picture instead of 11, and in the next eight 9 of 37 instead of 16. When the founding takes time, the place is chosen again, because then the ship and the first sites have to be in it. From straight above, a town is a map without weather or distance.
- **No words, one key.** It appears under the pointer and lets the last two real days pass in 20 seconds. One day of light passes over them, because the true days would flicker, and the night takes a fifth of its time, because nobody sees in the dark what was built.
- **Twelve pictures a second.** From this place, somebody who walks moves by half a pixel from one picture to the next. More would only cost power. The film runs with 30.
- **The picture comes up whole.** It stays dark until the card can draw all of the town. Elsewhere the eye waits high in the air meanwhile, but here it is close.

## What is not known

- Whether the fan starts when it stands open for hours. Only single minutes were measured.
- Whether the eye drifts to it. Only somebody who works beside it can say.

## What it costs

Measured on a MacBook with an M1 Pro on 26 December 2026, at medium quality, one minute each:

| Window | Pictures | Canvas | One picture | Graphics card busy | Power of the card |
|---|---|---|---|---|---|
| 720 x 450 | whole | 900 x 562 | 18 ms | 65% | not told apart from the rest |
| 1440 x 900 | whole | 2160 x 1350 | 102 ms | 100% | 12.3 W |
| 1440 x 900 | small ones that add up (`scale=0.5`) | 2160 x 1350 | 43 ms | 54% | 5.7 W |

With nothing open, the card draws no power that can be measured. The cost lies in the pixels and not in the town: about 35 ms for a million of them.

So the window draws small pictures that add up, because its eye stands still. Two things suffered from that at first. Thin posts turned into dots, and people left a smear. Now what has been gathered is kept wherever it explains the new samples, and it follows everybody who walks. After that change, the large window took 50 ms a picture, kept the card 61% busy, and drew 6.9 W, against 12.9 W for whole pictures at the same hour. In the small window it was 0.9 W against 2.3 W. People stay a little softer than in whole pictures ([crops](../look/film/README.md)). The film keeps whole pictures only on a canvas of up to a million pixels.

## What it has shown already

Of the 57 buildings of this town, 47 stand on the day of the landing. After that, about one is added in a real day. The rules let people unpack a whole town at once, so the time in which a colony grows most is never lived. No picture can repair that. When the rules begin to move by days, the founding has to take its time as well: a ship, tents, the first greenhouse, and only then a street.
