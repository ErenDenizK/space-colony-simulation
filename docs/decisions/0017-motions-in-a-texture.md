# 0017: Motions live in one texture that every corner reads

- **Status:** accepted
- **Date:** 2026-12-25

## Context

The town stood still. Two things moved, each by a trick of its own: a rotor was an object apart, and a walker was eight whole meshes played in turn. Designs with doors, cloth, and skeletons are on their way, and each would have needed another trick.

## Decision

- **A design says how it moves, and the tool writes it down.** The page still runs no code of a design. The tool plays each motion, finds the joints, and keeps as few moments as the eye needs.
- **One texture holds all motions, and the vertex shader reads it.** A uniform buffer would have to be sized for the largest object and set for each one. The texture costs one of the 16 that a program may read. The programs of objects now read 15.
- **A copy says only which moments it is between.** That is eight numbers, in attributes that exist only for models with joints. So hundreds of copies cost the processor nothing for each joint, and what never moves costs nothing at all.
- **Each joint holds a turn, a place, and one size**, in two texels instead of three for a matrix. Turns can be mixed, so a copy can go over from one motion to another. Uneven stretching is lost, and the tool refuses it.
- **Two joints for each corner.** Three bytes in the file. More would double the reads in every shadow map for a difference that nobody could see on cloth.
- **Live bodies use the same texture.** Their first rows are written anew in every frame. The shader needs no second way to read them, and a body can go over from a live pose to a motion and back.
- **Parts that move are made plainer one by one,** so no triangle spans two joints and nothing tears in the distance.
- **Doors open for people.** A door in a hall moves because somebody stands in front of it, and for no other reason.

## Consequences

- Objects without motions keep their files to the last byte.
- Shade and lamp light belong to the pose that a design was built in. A lifted arm brings its shade along.
- Eight walkers became one that can also stand still, and nine pennants became two.
- Every shadow map runs the shader of the corners again. A crowd on skeletons costs up to ten reads for each corner in each map, so distant copies have to get their plainer meshes there too, as they do.
- Doors of houses belong to `objects/` and are one piece with their walls. They stay closed until the design hangs them on a node of their own.
