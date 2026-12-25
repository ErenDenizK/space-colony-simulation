# Log for the objects

Surprises worth remembering, newest first. The [guide](../docs/working/guide.md#learning-as-we-go) explains when to write here.

## 2026-12-25: The house contest

- **Designers judged their own houses kindly, reviewers did not, but they agreed on faults.** Five designers reported about 12 to 22 rounds and named few weak points. Three reviewers who had built nothing (Opus 5.6, high) found the same shadow streaks, blunt strap ends, and floating plates in several houses. Faults that appear in more than one entry were mostly faults of the stage or of a shared habit, and cheaper to fix once.
- **Fresh reviewers kept asking for contact with the ground.** It was the lowest craft point in every round of both finalists. It needed parts made for it: a lip of soil, a sunken plate, a dark line.
- **Blender and code reached the same quality.** One finalist came from each. What decided was reach: the language of the winner carries over to a rover or a balloon.
- **One stage fault looked like bad craft in every entry.** Contact darkening read the depth between two pixels, which drew faint stripes on every slanted wall. Designers worked around it for an hour. Look for a stage fault first when several people report the same thing.
- **Chromium refuses some ports** (6668, 6697). A random port for the picture server failed about once in 40 runs. It now stays above 9000.
- **Clouds as a mesh look like snow.** Marching them once as a volume into a panorama takes about 5 seconds without a graphics card, and nothing afterwards.

## 2026-12-25: The stage

- **Software rendering is fast enough to work with.** One 1600x1000 frame with soft shadows, contact darkening, and light in the air takes 0.7 to 0.9 seconds without a graphics card (4 cores, SwiftShader). A picture takes about 4 seconds in total, so looking often is cheap.
- **Blender installs from PyPI.** `download.blender.org` is blocked in this environment, but the official `bpy` package (5.2.6 LTS, Python 3.13) is a complete headless Blender.
- **A hard bloom threshold draws a contour across a bright sky.** It looked like a shadow of the house in the air. A wide threshold removes it.
- **Contact darkening invented dark bands at the edge of the picture,** because samples outside the frame returned the depth of its border. They are skipped now.
