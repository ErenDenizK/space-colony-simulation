# Art directions (stage 1, finished)

> **History.** Eren chose from the sketches that came out of this page. The [visual direction](visual-direction/README.md) now holds the look, and [batch 1](batches/01-foundation.md) replaced the plan of one world with its own art direction by one system for every planet. Nothing below is a task any more.

Read the [brief](brief.md) first. Build ONE real-time scene that proves your assigned direction could look astonishing. This is a look test, not the product: no real simulation, but the colony must look plausibly mid-growth (roughly month 14) and be alive: light, weather, vehicles or people, machines at work.

- The bar is "I want to keep looking at this", judged by a very demanding eye. Study references first (film, architecture models, planetary photography, real habitat engineering, painters); write 5-8 with links and what you took from each. Reference is a clue, never a copy.
- Own the light: one strong idea for day and one for night, clearly different. Composition, scale cues, atmosphere, material truth, restrained color. No neon-blue sci-fi UI, no dashboard, no purple gradients, no generic low-poly kit look, no lens-flare clutter. At most a clock and a line of text on screen.
- Browser: three.js (WebGL2 or WebGPU with fallback) and vite, installed locally in your own folder. Procedural or self-made geometry and textures only; no downloaded models or images unless clearly CC0, listed with the link. Aim for 60 fps at 1440x900 on an M1 Pro; measure what you can and say on which machine.
- The main scene is on Mars, so that the three directions can be compared. Also deliver one still, `other-world.jpg`, that shows the same direction on a radically different world, such as a floating settlement above Venus. A direction that only works on Mars loses.
- Camera: a slow drift plus drag/zoom within limits that keep the frame beautiful. Must also survive a move from far to near.
- Work only in your own folder. Do not look at the other `spikes/` folders. No global installs, accounts, uploads or publishing.
- This runs in a cloud session. There may be no graphics card: check first, and if rendering is by software, take fewer, slower screenshots, say so, and leave the final verdict on look and speed to Eren's own computer. Stop only processes you started.
- Loop: build, screenshot, criticize in writing, fix. At least four real passes on the image; stop when two passes in a row bring no visible gain.
- Deliver in your folder: the source, `NOTES.md` (short: the idea, references, what is strong, what looks fake, what it would cost to build out, frame time), and `screenshots/` with `day.jpg`, `night.jpg`, `close.jpg`, and `phone.jpg` (390x844).
- Final message under 120 words in Turkish: idea, honest verdict, frame time, start command, screenshot paths. Do not claim what you did not try.

## The three directions

Whichever direction wins, the product has a seamless descent from space to a window. Judge each direction both from afar and up close. The technique is proved separately on `spike/descent`, so do not solve it here.

- **A, Living miniature (`spikes/miniature`):** an architectural miniature on real Martian canyon terrain. Tilt-shift depth, low raking sun, dust in the light; at night small warm windows, greenhouse glow and rover headlights carry the picture. Magnificent terrain, engineered and bermed buildings, tiny people for scale. Not cute.
- **B, Cross-section (`spikes/cross-section`):** the planet cut open like a geological section. A thin strip of surface and weather above; below, a lava-tube settlement spreading room by room through rock and ice, each room a small lit world, with real 3D depth and light spilling between chambers. The rock is as beautiful as the rooms. Not a mobile base builder.
- **C, From orbit (`spikes/orbit`):** one continuous move from the whole planet in darkness, thin atmosphere and dust storms, down to a settlement whose lights spread along terrain over years. A painterly, tactile finish rather than plain photorealism. Both views worth framing.

## Fourth agent: the model (`src/core/`, `docs/model.md`)
Research life support, power, local resource production, failures, building rates and launch windows from NASA and peer-reviewed sources (sourced numbers apart from assumptions). Then a small deterministic TypeScript core whose events emerge from state, a documented view-independent output format, a versioned world format that holds Mars, Venus or Titan, and one generated world as data, and tests: determinism, conservation, colony years 1/10/30/300, 200 seeds per world with a real spread of outcomes, time for ten real years.

## Branches for this stage

The scenes live on `spike/miniature`, `spike/cross-section`, and `spike/orbit`. They are experiments and do not merge as they are. The core goes on `feat/simulation-core`.

## Fifth agent: the descent (`spikes/descent`, branch `spike/descent`)
Prove one continuous move from the whole planet to a window two meters wide, and back, in the browser and with plain materials. Research how existing work handles coordinate precision, depth precision, terrain refinement, and the atmosphere seen from outside and inside; link it. Keep the sun and weather consistent at every height. Show the same move ending at a floating platform. Record a video, list every visible jump honestly, measure frame time and memory, and recommend an architecture in `NOTES.md`.
