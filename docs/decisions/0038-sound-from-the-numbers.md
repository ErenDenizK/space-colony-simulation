# 0038: Sound comes from the numbers of the world

- **Status:** proposed
- **Date:** 2026-12-26

## Context

Eren asked for sound. There was none. The picture follows from the numbers of a world, and sound should as well: where there is no air, no wind is heard. It should help a visitor to believe for a moment that people live there.

## Decision

- **Everything is computed, nothing is recorded.** Noise, hums, waves, and strings are made from formulas in `src/sound/samples.ts`, in a worker, when they are first needed. There is no download and no new dependency.
- **Three parts.** `src/view/heard.ts` writes down what there is to hear, from the numbers that also draw the picture. `src/sound/listening.ts` turns that into levels, tones, sides, and single sounds, without any browser. `src/sound/player.ts` plays it and decides nothing.
- **The air decides.** Its density says how loud wind and walls are, its gas and warmth how fast sound is and which tones get lost on the way. See "What there is to hear" in [the model](../model.md).
- **The ear is an open ear** wherever air carries sound, like the microphone of a rover. Only without air is it in a suit. There it hears the fan and the pump of the suit, and what the ground passes on to its boots. There is no breath and no heartbeat: astronauts speak of fans and pumps.
- **What is heard is what is seen.** A wave sounds when the drawn wave breaks, and later if it is far away. A rotor swishes when its blade passes. A hum stops when the building goes dark.
- **Silence says that something is wrong.** When power fails, machines run down in pitch and level, and nothing takes their place.
- **Sound is off until a visitor turns it on**, fades in and out, and rests while the page is hidden.

## Handover to the page

The new interface plays it: `src/app/edges/sound.ts` holds the key, and a click or the letter M begins it. It comes down to these lines.

```ts
// In the click itself, or browsers refuse. Only then the rest is loaded.
const context = new AudioContext({ latencyHint: 'playback' });
const { Sound } = await import('../../sound/sound.ts');
const sound = new Sound(context);
sound.set(true);
sound.hear(() => view.heard()); // after each picture, and as often while the picture stands still
```

`hear` takes a function, so that nothing is worked out while sound is off or between two looks. It looks about ten times in a second, however often it is called. At most one finished sample is handed to the browser with each call. One look costs 0.03 to 0.16 ms of the main thread, also in a town of 944 parts, and nothing while sound is off. While years pass, it cost 0.8 ms in the page, on a very busy machine. The first look at a world costs more, so the search for its shore is spread over many looks. The page draws only when something changes, but sound goes on. So `hear` has to be called while the picture stands still too, a few times in a second. `node tools/listen-page.ts` measures in the built page what turning it on costs.

## Reasons for the details

- **No AudioWorklet.** Loops, filters, and envelopes of the browser do all of it, outside of the main thread.
- **An ear gets used to quiet, as the eye does.** The shore of Maren and a window on Neral are 40 decibels apart, and no loudspeaker in a room can show both. So worlds are played almost equally loud, down to the level of a quiet room. What is quieter than that stays quiet.
- **Hums have overtones.** The loudspeaker of a phone hardly plays what is below 400 Hz.
- **Titan is quiet, not dull.** Its air carries sound better than that of any other world here. But its wind is so slow that its own sound is too deep to hear.
- **Rain is heard where storms are wet**, although no picture shows it falling yet.
- **While years pass, only what lasts is heard**, and one at a time of the worst that happens.

## Consequences

- **Nobody has listened to it.** Levels, spectra, clipping, and clicks were checked as numbers and pictures, from files that `tools/listen.ts` writes. Whether it sounds good is open until somebody hears it.
- `node tools/listen.ts <folder> tools/listen.json` renders six scenes to files, without a loudspeaker. Since [0106](0106-an-ear-that-settles.md), everything is played about 7 dB lower than at first, and `tools/listen-first.json` holds five scenes of 40 seconds.
- The class has run in Chromium with its worker, from a click to a hidden page and back. It has also run beside the real view of a town, without the interface. Other browsers and phones were not tried.
- There is no music. A very quiet bed of tones is possible, for example from the hum of the town itself, but it would no longer come from the world. It is not proposed for now.
