# 0041: Two faces share one visit

- **Status:** accepted. The face `lights` was refused and deleted later; see [0042](0042-the-operating-system-of-the-simulation.md). The sharing stays.
- **Date:** 2026-12-25

## Context

The old interface stays the default until the owner approves the new one. `main.ts` held 1,858 lines in which the state of a visit and its elements on the page were one thing. A second interface would have had to copy the first.

## Decision

- `visit.ts` holds what is shown, on which day, from where, and what can be done next. It knows no element of the page.
- `face.ts` says what a visit needs from the page. `sheet.ts` is the old interface, `lights/face.ts` the new one. `hands.ts` and `over.ts` serve both.
- `?ui=lights` opens the new face. A page loads the code and the style of one face only.
- What can be done now is one list, `visit.offers`. A face shows it and decides nothing.

## Consequences

- A rule of a visit is changed in one place and holds for both faces.
- Three moments of the old page are the same to the last pixel before and after the split.
- If the new face is approved, `sheet.ts`, `sheet.css`, and the drawn line in `timeline.ts` go. If it is not, `lights/` goes.
