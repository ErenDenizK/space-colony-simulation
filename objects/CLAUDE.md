# Designed objects

Programs that build houses, machines, people, and things. [`README.md`](README.md) says how to work here, [`LANGUAGE.md`](LANGUAGE.md) how they look, and [`docs/objects.md`](../docs/objects.md) how they get into the picture. Read the first two before you design something new.

- **A change bakes every object that imports the file,** even if it is a comment. In `src/kit`, `shapes`, `random`, `surfaces`, and `palette` reach all of them, and so does `stage/glsl.ts`. The files `soft-*` and `hard-*` reach about two thirds.
- **An object answers its world:** wind, weight, cold, radiation, rain, and what the town has to build with. Nothing gets a shape only to look good.
- **Look at it where it will stand,** at eye height, in the light of two worlds, with people beside it, and not only in the viewer.
- **Contact and edges decide whether it is believed:** feet that reach the ground, thickness, doors that people fit through.
