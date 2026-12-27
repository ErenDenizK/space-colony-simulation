# Visual direction

Three quick sketches of the same scene, all rendered live by code: orbit, day, a window at night, and a floating platform. They are unfinished studies, not targets to copy. This page replaces the three candidate looks in [art directions](../art-directions.md).

| Sketch | What Eren saw in it |
|---|---|
| [A, Living map](a-living-map.jpg) | The character and the rock layers are beautiful. The planet from orbit is tiring, the night is weak, and the outlines make objects look cheap and dirty up close. |
| [B, Printed picture](b-printed-picture.jpg) | The very plain planet puts the settlement first, and the night works better. Objects are still weak. |
| [C, Air](c-air.jpg) | The most striking of the three, and the one worth doing. |

## Direction

**C is the base, simplified with the logic of B, with the rock layers of A.**

- **From C:** light, haze, dust, and cloud as volumes. Air is the subject; the colony is small inside it.
- **From B:** restraint. Quiet ground, few colors, a settlement found at a glance from orbit, a readable blue night.
- **From A:** the layered rock only. No outlines, no color everywhere.

It is stylized, not photorealistic. The room behind a window uses the same light and rendering as everything outside.

## Known weaknesses to fix

- **Objects look cheap in all three,** because they share one set of rough models without thickness, contact with the ground, or variety. A shader cannot repair that. Design a small kit of about a dozen excellent parts that hold up close to the camera, and grow the colony from them.
- C's cloth-like surface grain must go.
- C's day looks like an ordinary Mars game. C's night is too dark.
- Volumes are expensive. Plan quality levels, including phones.
