# Log for the objects

Surprises worth remembering, newest first. The [guide](../docs/working/guide.md#learning-as-we-go) explains when to write here.

## 2026-12-25: The stage

- **Software rendering is fast enough to work with.** One 1600x1000 frame with soft shadows, contact darkening, and light in the air takes 0.7 to 0.9 seconds without a graphics card (4 cores, SwiftShader). A picture takes about 4 seconds in total, so looking often is cheap.
- **Blender installs from PyPI.** `download.blender.org` is blocked in this environment, but the official `bpy` package (5.2.6 LTS, Python 3.13) is a complete headless Blender.
- **A hard bloom threshold draws a contour across a bright sky.** It looked like a shadow of the house in the air. A wide threshold removes it.
- **Contact darkening invented dark bands at the edge of the picture,** because samples outside the frame returned the depth of its border. They are skipped now.
