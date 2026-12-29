# 0042: The interface is the operating system of the simulation behind it

- **Status:** the direction is the owner's. Which layout carries it waits for him.
- **Date:** 2026-12-26

## Context

The first new face, `?ui=lights`, stood on the skeleton of the old page: a title and text on the left, a strip over the whole width, a camera that nobody could turn. The owner refused it: "You have not designed a new layout." It was a documentary, and he wants a simulation that works like a game. Two rough sketches were shown to him, one bold and one in frosted glass. He chose the glass, and found its pieces too large.

## Decision

- **An operating system, not a menu.** A few small readings are always there. One touch shows the past of a reading and its reason. One place holds everything that is measured. Things in the world open beside themselves. [interface.md](../interface.md) has the rules and his words.
- **One material** (`frost/glass.css`). It blurs what lies behind it by 11 px, keeps 56% of its light, and lifts its colors a little. Taking away a share of the light, instead of laying a dark sheet over it, keeps white words readable on the bright clouds of Venus and leaves the glass clear at night. It was tried on six scenes with one setting.
- **Springs instead of timed animations** (`frost/spring.ts`). A spring knows its place and its speed, so a new goal bends its way. Three quick clicks never wait for each other.
- **Panes grow out of what was touched** (`frost/pane.ts`). Their box moves, and their words never stretch.
- **What stands beside a thing is placed after the picture,** from the camera that has just drawn it. Before the picture, it would trail one frame behind a turning eye.
- **Several layouts from the same parts.** `play/play-face.ts` holds everything that a layout needs and says nothing about its look, so another layout costs a folder and no rule of the visit.

## Consequences

- The glass uses the blur of the browser over a live picture. What that costs on a real card is not known here. `?glass=off` draws the same pieces without it, so that somebody with a Mac can measure the difference.
- Towns are built with `view.grow` in these faces, as if nobody knew their future. Otherwise a house could move when somebody steps in.
