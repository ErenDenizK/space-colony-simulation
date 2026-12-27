# Views by lot

Pictures for judging how the worlds look. This branch is never merged.

- `lots/`: 48 views, 12 worlds with 4 views each, 1440 x 900, medium quality, `lot=1226`. `lots.json`
  holds the jobs, `key.json` what each picture shows, and `said.json` the numbers of the eye.
- `space/`: eight worlds from about 1,000, 5,000, and 20,000 km, with a high star and near the edge of
  the night. `space.json` holds the jobs and `said.json` the numbers of the eye.

Drawn from f6e5d82 on an Apple M1 Pro with the installed Chrome.

## The interface on December 27

`interface-1227/` holds real pictures of the interface at `b9f36a6`, 1280 x 800 with two pixels for one, taken with
`node src/app/studio/shoot.ts <folder> <names> --ui <face> --real` on an Apple M1 Pro. The face is the first word of each name.

## The trial of noon on December 27

`noon-1227/` holds the pictures of the sheet that Eren has: nine places, each in five versions, 1440 x 900, medium quality.
The letter in each name is the button on that sheet: `a` air, `b` all three joined without the costly part of the shade,
`c` today (df2d806), `d` shade, `e` eye. No builder had been given the last five places. The two pictures of the volcano are the only
loved frame that changes. The code of `b` is on `claude/mac-noon`. The sheet itself is in Turkish and stays on the Mac.

## The new night on December 27

`night-1227/` was drawn from `cde3dd7`, the merge of the new light of the night, on an Apple M1 Pro with the installed Chrome.

- `lots/`: the same 48 views as in `lots/` above, with the same files beside them. None of them has a broken pixel.
- `loved/`: the six loved frames at night or at dusk. The ones that end in `-before` are from `6295493`, before the merge.
- `more/`: Titan from 2,500 m at clock 0.95, Mars from 390 m and from 16 m, and a flight over r70 from x 2 to 18 km at size 5,000
  and clock 0.95, 362 pictures, slower around 7.6 and 13 km. The mean light of a picture never moves by more than 0.2 of 255 codes
  between two neighbors. `jobs.json` holds the jobs of the stills, and those of other hours over r70 that are not kept here.
- `after-3949129/`: four of the 48 views again, once low ground has its day back.
- `land-and-rim/`: `3949129` on the left, and on the right the same with land and rim from `claude/mac-planet`, by day and by night.
