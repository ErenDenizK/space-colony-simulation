# 0066: Suits that can be found

- **Status:** accepted, and Eren judges it in the next film
- **Belongs to:** scene 1 in [the five scenes](../scenes.md)

## Context

In the first film of the small window, nobody seemed to be outside, although the numbers said between ten and twenty-seven people by day. They were there. Their suits are made of undyed canvas, the ground is sand, and from the place of the camera somebody is twelve pixels tall in a picture of 560 lines.

## Decision

People dye what they go out in, in a color that stands out from the ground of their world (`src/view/suits.ts`).

- **The world chooses the color.** There are four dyes that a small workshop could make: red lead, saffron, verdigris, and cobalt. Each is compared with the ground in the light of the star and in the shade, where dense air turns the light blue. The one that stays farthest from both is worn by most people, and one in four prefers the second.
- **On Maren that is red, and on Mars blue.** Red ground hides red cloth, and blue shade hides blue cloth.
- **Only the cloth is dyed.** Pack, helmet, sash, and tools keep their colors. Nobody's suit is as faded as the next one, and everybody keeps theirs, on the way and on the bench.

## Why not

- **People drawn larger than they are.** The scale of the town is what makes the land look large.
- **An outline or a glow around them.** The brief wants nothing in the picture that is not in the world.
- **A closer camera.** It would show three houses and no town. Scene 2 is for that.
