# Space Colony Simulation

Choose a planet or imagine one, change any of its numbers, and settle it. Then watch where the colony goes, how long it lasts, and why. One move leads from space down to a single lit window.

![A settlement on a planet without a star, at the end of the descent](docs/images/starless-window.jpg)

> **Status:** it runs, and it is under review. Nothing is published yet.

## Run it

Node 22.18 or newer:

```bash
npm ci
```

```bash
npm run dev
```

Open the address that it prints. `?planet=starless&seed=7` opens a certain planet with a certain luck, and `&settle` lands the colony at once; `r42` is the imagined planet number 42. `&if=3650_people_30` asks what would have happened with 30 more people on day 3650, and `&life=12` follows the person with that number. Whatever you change is kept in the address, so a link brings back the whole experiment. `&quality=low`, `medium`, or `high` sets how much the picture costs. `?ui=old` opens the page as it was until January 2027. `?ui=window` is something else: a colony that lives one week in every real hour, for a small window that stays open beside other work.

## What it does

- **Any planet.** 27 numbers, one switch, and an air mix describe Mars, Venus at cloud height, TRAPPIST-1e, a planet without a star, or an imagined one. All of them take the same path through the code.
- **A colony that can be explained.** People have names, trades, and lives. Every event names its causes, and the report follows them back from the end.
- **The same result every time.** One planet, one set of settings, and one seed give one history.
- **A picture that follows from physics.** Haze, light, landforms, and the way homes stand come from the planet's numbers.

## What is not known yet

- **Whether it runs smoothly.** Not yet at full size. On a MacBook with an M1 Pro, one picture takes between 33 and 73 ms, and 60 pictures a second need 17. Other computers have not been measured.
- **Whether every source holds.** The [model](docs/model.md) marks each value as measured, derived, theoretical, or invented. Several measured values were read in search excerpts and need a check in the original.
- **Whether the balance is right.** The numbers behind people, repairs, and politics are invented and tuned with many runs, not with real colonies.

## Documents

- [Brief](docs/brief.md): the goal and the definition of done
- [Architecture](docs/architecture.md): how the parts fit together
- [Model](docs/model.md): what the simulation assumes and leaves out
- [Objects](docs/objects.md): how a designed object replaces a stand-in
- [Visual direction](docs/visual-direction/README.md): the look
- [Decisions](docs/decisions/), [plan](docs/plan.md), and [assets](docs/assets.md)
- [Contributing](CONTRIBUTING.md): language, branches, commits, pull requests, and code standards

No license has been chosen yet.
