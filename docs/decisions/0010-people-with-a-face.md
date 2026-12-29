# 0010: People at home have a face, a family, and something to do

- **Status:** accepted
- **Date:** 2026-12-25

## Context

The way down from orbit ends at one lit window, and whoever is behind it is the end of the journey. For the first batch it was a dark outline with a round head. It looked like a sign for "person", not like somebody.

## Decision

- We design our own people in `buildings/resident/`, in the language of the other objects: soft, simple shapes with real proportions, and no attempt at a photograph.
- There are twenty figures: women, men, old people, children, and small children, each doing one thing. Skin, hair, and clothes are colors that every person brings along. The same person therefore looks the same every evening, for life, and no two neighbors do.
- What they do follows from the simulation. Whoever works in a greenhouse waters plants, a cold house is full of coats, and those who share the room are the partner and the children that the record names.
- The camera meets them at the height of their eyes, from outside, through a window that belongs to them.

## Considered and left out

- **Downloaded or generated people.** The rules of the project forbid them, and they would look like people from another picture.
- **Moving bodies.** A person who breathes and turns needs a skeleton in the program that draws everything. Most of the belief came from the face, the pose, and the company.

## Consequences

- A figure is a mesh of its own for each pose, about 20 in all, and only those in sight are loaded.
- Children between two and three years are drawn as smaller five-year-olds. It shows if one looks for it.
