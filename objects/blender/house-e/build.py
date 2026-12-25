"""Builds house-e: a soft, padded body under a thick shell of local ground.

Run: /opt/blender-env/bin/python blender/house-e/build.py
Writes public/models/house-e.glb. Coordinates are explained in meshkit.py.

The rule of the house, and of every object that follows it: what holds air is soft and was brought
here; what protects it is hard, heavy, and made of the place; steel straps tie the two together.
- The shell rises out of the dune behind the house, passes over the body, and ends in a brim.
  Cast plates take the dust and the grains; almost half a meter of packed ground below them stops
  radiation. A cast verge frames the plates in front and at both ends. Four steel ribs carry the
  shell. The two outer ones rest in shoes on walls of the same packed ground, and wall and shell
  share one level footing.
- The body is a pressure vessel in a quilted coat. It stands on screw feet, because a warm house
  that touched the frozen ground would thaw it and sink.
"""

from __future__ import annotations

import math
import random
import sys
import time
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

sys.path.insert(0, str(Path(__file__).parent))
import meshkit as kit  # noqa: E402
from meshkit import beam, box, cushion, emit, lathe, loft, rounded_rectangle, shade, tube, turned  # noqa: E402

OUTPUT = Path(__file__).parents[2] / 'public' / 'models' / 'house-e.glb'
rng = random.Random(7)
started = time.time()

# ------------------------------------------------------------------ colors (linear)

TILE = (0.100, 0.073, 0.063)
NEW_TILE = (0.23, 0.135, 0.092)
STRATA = ((0.315, 0.192, 0.134), (0.215, 0.118, 0.082), (0.385, 0.268, 0.192))
LINING = (0.50, 0.44, 0.35)
PAVING = (0.27, 0.185, 0.14)
COAT = (0.34, 0.42, 0.375)
STEEL = (0.066, 0.068, 0.068)
SHELL = (0.66, 0.63, 0.55)
DOOR = (0.60, 0.25, 0.025)

FLOOR_Y = 0.90
DECK_Y = 0.88
RIB_X = (-4.8, -1.6, 2.15, 4.8)
POST_Z = 2.16
LAMP = Vector((0.35, 2.5, 0.05))


def vary(color: kit.Color, amount: float) -> kit.Color:
    return shade(color, 1 + rng.uniform(-amount, amount))


def smoothstep(a: float, b: float, x: float) -> float:
    t = min(max((x - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ roof surface

SECTION = [
    (4.15, 3.94), (3.0, 4.3), (1.5, 4.71), (0, 4.92), (-1.5, 4.7),
    (-2.95, 3.9), (-3.95, 2.6), (-4.62, 1.1), (-5.1, -0.45), (-5.25, -1.0),
]  # fmt: skip


def sample_section() -> list[tuple[float, float]]:
    """Catmull-Rom through the points, then evenly spaced by length."""
    p = [Vector(q) for q in SECTION]
    p = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]
    dense: list[Vector] = []
    for i in range(1, len(p) - 2):
        for k in range(40):
            t = k / 40
            dense.append(
                0.5
                * (
                    2 * p[i]
                    + (p[i + 1] - p[i - 1]) * t
                    + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t**2
                    + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t**3
                )
            )
    dense.append(p[-2])
    lengths = [0.0]
    for a, b in zip(dense, dense[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    total = lengths[-1]
    result = []
    k = 0
    for i in range(401):
        want = total * i / 400
        while k < len(lengths) - 2 and lengths[k + 1] < want:
            k += 1
        f = (want - lengths[k]) / max(lengths[k + 1] - lengths[k], 1e-9)
        q = dense[k].lerp(dense[k + 1], f)
        result.append((q.x, q.y))
    return result


CURVE = sample_section()
ROOF_LENGTH = sum(math.dist(a, b) for a, b in zip(CURVE, CURVE[1:]))
RIDGE_S = max(range(401), key=lambda i: CURVE[i][1]) / 400


def curve_at(s: float) -> tuple[Vector, Vector]:
    """Point (z, y) and outward normal of the section at s: 0 is the front eave, 1 the back eave."""
    f = min(max(s, 0), 1) * 400
    i = min(int(f), 399)
    a, b = Vector(CURVE[i]), Vector(CURVE[i + 1])
    point = a.lerp(b, f - i)
    i0, i1 = max(i - 3, 0), min(i + 4, 400)
    tangent = (Vector(CURVE[i1]) - Vector(CURVE[i0])).normalized()
    if s < 0 or s > 1:
        point = point + tangent * ((s - min(max(s, 0), 1)) * ROOF_LENGTH)
    return point, Vector((tangent.y, -tangent.x))


# Both ends of the shell lie in one plane, so every layer and every row of plates ends on it.
ROOF_REACH = 5.5
VERGE_WIDTH = 0.13


def roof_point(x: float, s: float, offset: float = 0) -> Vector:
    point, normal = curve_at(s)
    side = min(abs(x) / ROOF_REACH, 1.05)
    # The ends bend down over the end walls, as a carapace does. The front edge stays level.
    droop = 0.1 * side**4 * smoothstep(0, RIDGE_S, s) * (1 - smoothstep(0.7, 1, s))
    return Vector((x, point.y + normal.y * offset - droop, point.x + normal.x * offset))


def s_at_z(z: float) -> float:
    return min(range(401), key=lambda i: abs(CURVE[i][0] - z)) / 400


SKYLIGHT_X = 0.275


def build_skylight() -> None:
    """A lens in the back slope feeds daylight into the room. Its high rim keeps creeping sand out."""
    s = s_at_z(-2.72)
    normal = curve_at(s)[1]
    axis = Vector((0, normal.y, normal.x))
    turn = Vector((0, 1, 0)).rotation_difference(axis).to_matrix().to_4x4()
    at = tuple(roof_point(SKYLIGHT_X, s, 0.1))
    lathe('steel', [(0.56, -0.1), (0.56, 0.16), (0.545, 0.175), (0.47, 0.175), (0.46, 0.165), (0.46, -0.1)], at, 30,
          shade(STEEL, 1.4), turn)  # fmt: skip
    lathe('shell', [(0.465, -0.1), (0.465, 0.44), (0.45, 0.475), (0.42, 0.49), (0.38, 0.49), (0.355, 0.475), (0.345, 0.44),
                    (0.30, 0.2), (0.0, 0.195)], at, 30, shade(SHELL, 0.9), turn)  # fmt: skip
    lathe('glow-port', [(0.297, 0.21), (0.0, 0.21)], at, 24, turn=turn, facing=tuple(axis))
    lathe('glass', [(0.356, 0.45), (0.27, 0.485), (0.15, 0.51), (0.0, 0.52)], at, 24, turn=turn, facing=tuple(axis))
    # The shaft that carries the light down to the body.
    lathe('shell', [(0.4, -0.95), (0.4, -0.45)], at, 24, shade(SHELL, 0.7), turn)
    for k in range(8):
        a = math.pi / 4 * (k + 0.5)
        bolt = Vector(at) + turn @ Vector((0.508 * math.cos(a), 0.173, 0.508 * math.sin(a)))
        lathe('steel', [(0.02, -0.01), (0.02, 0.012), (0, 0.016)], tuple(bolt), 6, shade(STEEL, 2.6), turn)


def build_roof() -> None:
    build_skylight()
    build_slabs()
    build_straps()
    build_core()
    build_lining()
    for x in RIB_X:
        build_rib(x)
    build_verge()
    for side in (-1, 1):
        build_end_wall_of_ground(side)


PLATE_THICKNESS = 0.085


def plate(x0: float, x1: float, low: float, high: float, color: kit.Color) -> None:
    """One cast plate of melted ground. Its nose lies on the plate below; its tail is tucked under."""
    thickness, bevel = PLATE_THICKNESS, 0.028
    length = abs(high - low) * ROOF_LENGTH
    edge = bevel / length
    raised = lambda t: thickness * 1.02 * (1 - t) + 0.004 * t
    outline = [(edge, thickness), (0.36, thickness), (0.7, thickness), (1, thickness), (1, 0),
               (edge, 0), (0, bevel), (0, thickness - bevel), (edge * 0.3, thickness - bevel * 0.3)]  # fmt: skip
    # Blown grains polish the noses, so they are paler than the rest.
    worn = shade(color, 1.75)
    tones = [shade(color, 1.45), *[color] * 5, shade(color, 1.3), worn, worn]
    columns = max(1, round((x1 - x0) / 1.4))
    stations = [(0, bevel), (bevel, 0)]
    stations += [((x1 - x0) * c / columns, 0) for c in range(1, columns)]
    stations += [(x1 - x0 - bevel, 0), (x1 - x0, bevel)]
    loops = []
    for along, inset in stations:
        loop = []
        for t, up in outline:
            s = low + (high - low) * min(max(t, inset / length), 1 - inset / length)
            loop.append(roof_point(x0 + along, s, raised(t) + min(max(up, inset), thickness - inset)))
        loops.append(loop)
    loft('tile', loops, tones * len(loops))


# Every second joint lies on a rib, under a strap. The others mark the middle of the door, of the
# room, and of the bottles below, so that roof and front share their lines.
JOINTS = (-7, RIB_X[0], -3.2, RIB_X[1], 0.275, RIB_X[2], 3.475, RIB_X[3], 7)


def plate_rows() -> list[tuple[bool, int, float, float]]:
    """Front or back, row number, and the shares of the section where nose and tail lie."""
    result = []
    overlap = 0.12 / ROOF_LENGTH
    for front in (True, False):
        share = RIDGE_S if front else 1 - RIDGE_S
        rows = round(share * ROOF_LENGTH / (0.95 if front else 1.08))
        # On the steep back, the plates grow toward the ground, where they carry the most.
        weights = [1 if front else 1.3 - 0.6 * row / (rows - 1) for row in range(rows)]
        edges = [share * sum(weights[:row]) / sum(weights) for row in range(rows + 1)]
        for row in range(rows):
            low = edges[row] + (VERGE_WIDTH / ROOF_LENGTH if front and row == 0 else 0)
            high = min(edges[row + 1] + overlap, share - 0.05 / ROOF_LENGTH)
            result.append((front, row, low, high) if front else (front, row, 1 - low, 1 - high))
    return result


def build_slabs() -> None:
    reach = ROOF_REACH - VERGE_WIDTH
    for front, row, low, high in plate_rows():
        # Each row was cast from another layer of the pit, as the cliffs show them.
        layer = shade(TILE, (0.9, 1.22, 1.0, 1.32)[row % 4])
        # The back is laid in bond: every second row spans from strap to strap.
        joints = JOINTS if front or row % 2 else (-7, *RIB_X, 7)
        for a, b in zip(joints, joints[1:]):
            color = vary(layer, 0.05)
            if not front and (row, a) == (3, 3.475):
                # One plate broke and was cast again, from the ground of another year.
                color = NEW_TILE
            plate(max(a, -reach) + 0.006, min(b, reach) - 0.006, low, high, color)
    build_ridge()


RIDGE_REACH = 0.3 / ROOF_LENGTH
RIDGE_BASE = 0.094
RIDGE_CROWN = 0.03


def plate_top(s: float) -> float:
    """Height of the plates over the shell's surface."""
    if abs(s - RIDGE_S) <= RIDGE_REACH * 1.05:
        return RIDGE_BASE + PLATE_THICKNESS + RIDGE_CROWN * (1 - ((s - RIDGE_S) / RIDGE_REACH) ** 2)
    tops = [0.0]
    for _, _, low, high in plate_rows():
        t = (s - low) / (high - low)
        if 0 <= t <= 1:
            tops.append(PLATE_THICKNESS * (1 + 1.02 * (1 - t)) + 0.004 * t)
    return max(tops)


def build_straps() -> None:
    """A flat steel band over each rib presses the plates down. Open one bolt, and a plate comes out."""
    color = shade(STEEL, 1.5)
    small = 0.022 / ROOF_LENGTH
    spots = [k * 0.985 / 12 for k in range(1, 13)]
    noses = [(low, 1 if front else -1) for front, row, low, _ in plate_rows() if row > 0]
    noses += [(RIDGE_S - RIDGE_REACH * 1.05, 1), (RIDGE_S + RIDGE_REACH * 1.05, -1)]
    spots = [s for s in spots if all(abs(s - nose) > small * 3 for nose, _ in noses)]
    spots = sorted(spots + [nose + side * small * d for nose, d in noses for side in (-1, 1)])
    for x in RIB_X:
        under = LINING_BOTTOM - 0.012
        # Hooked under the brim, up its face, and over the verge.
        front = [(0.45, under), (0.03, under), (-0.002, under + 0.01), (-0.012, under + 0.035), (-0.012, -0.05), (-0.018, 0.0),
                 (-0.05, 0.07), (-0.057, 0.1), (-0.057, VERGE_TOP - 0.03), (-0.045, VERGE_TOP), (-0.015, VERGE_TOP + 0.012),
                 (0.09, VERGE_TOP + 0.012), (0.12, VERGE_TOP), (0.17, plate_top(0.17 / ROOF_LENGTH) + 0.013)]  # fmt: skip
        path = [roof_point(x, along / ROOF_LENGTH, up) for along, up in front]
        path += [roof_point(x, s, plate_top(s) + 0.013) for s in spots]
        beam('steel', path, 0.13, 0.02, color, chamfer=0.005)
        # The tensioner: a bolt through two lugs, where a person can reach it from the brim.
        s = 0.055
        at = roof_point(x, s, plate_top(s) + 0.02)
        ahead = (roof_point(x, s + 0.01, 0) - roof_point(x, s - 0.01, 0)).normalized()
        normal = curve_at(s)[1]
        up = Vector((0, normal.y, normal.x))
        for along in (-0.075, 0.075):
            foot = at + ahead * along
            beam('steel', [foot - up * 0.02, foot + up * 0.06], 0.1, 0.03, shade(STEEL, 2.0), chamfer=0.007)
        tube('steel', [at + up * 0.034 - ahead * 0.14, at + up * 0.034 + ahead * 0.14], 0.013, 8, shade(STEEL, 3.0))


def build_ridge() -> None:
    """Saddles that ride on the last plate of both slopes, with the same edge as every row."""
    reach = ROOF_REACH - VERGE_WIDTH
    for a, b in zip(JOINTS, JOINTS[1:]):
        x0, x1 = max(a, -reach) + 0.006, min(b, reach) - 0.006
        columns = max(1, round((x1 - x0) / 1.4))
        stations = [(x0, 0.028), (x0 + 0.028, 0), *((x0 + (x1 - x0) * k / columns, 0) for k in range(1, columns)),
                    (x1 - 0.028, 0), (x1, 0.028)]  # fmt: skip
        color = shade(vary(TILE, 0.05), 1.15)
        worn = shade(color, 1.6)
        loops = []
        for x, shy in stations:
            top = [(-1.0, 0.028), (-1.0, 0.057), (-0.97, 0.076), (-0.9, 0.085)]
            top += [(u, 0.085 + RIDGE_CROWN * (1 - u * u)) for u in (-0.6, -0.3, 0, 0.3, 0.6)]
            top += [(-u, up) for u, up in reversed(top[:4])]
            loops.append([
                roof_point(x, RIDGE_S + RIDGE_REACH * u * (1 - shy * 2), RIDGE_BASE + max(up - shy, 0.01))
                for u, up in [*top, (0.9, 0), (0, -0.03), (-0.9, 0)]
            ])  # fmt: skip
        tones = [worn, worn, worn, shade(color, 1.3), *[color] * 5, shade(color, 1.3), worn, worn, worn, *[color] * 3]
        loft('tile', loops, tones * len(loops))


# Everything on the edge of the shell is swept along the same stations, so its layers never cross.
EDGE_STATIONS = [k / 52 for k in range(53)]
VERGE_TOP = 0.232


def sweep(material: str, profile: list[tuple[float, float]], places: list, tones: list[kit.Color]) -> None:
    """Sweeps a profile of (outward, up) through places that turn it into points."""
    loft(material, [[place(out, up) for out, up in profile] for place in places], tones * len(places))


def on_side(side: int, s: float):
    return lambda out, up: roof_point(side * (ROOF_REACH + out), s, up)


def on_front(x: float):
    return lambda out, up: roof_point(x, -out / ROOF_LENGTH, up)


def on_corner(side: int):
    return lambda out, up: roof_point(side * (ROOF_REACH + out), -out / ROOF_LENGTH, up)


def around_the_edge() -> list:
    """From the ground on the left over the front edge to the ground on the right, mitred twice."""
    left = [on_side(-1, s) for s in reversed(EDGE_STATIONS[1:])]
    right = [on_side(1, s) for s in EDGE_STATIONS[1:]]
    return [*left, on_corner(-1), *(on_front(-5.2 + 0.65 * k) for k in range(17)), on_corner(1), *right]


def build_verge() -> None:
    """A slim cast verge frames the roof on three sides. It stands higher than every plate and hides
    their ends. Its joints continue the joints of the plates; the straps hold it down in front."""
    # The bed below it lies back in the shade, so that the verge reads as a lid on the packed ground.
    bed = [(-0.12, -0.02), (-0.12, 0.13), (-0.03, 0.13), (-0.03, -0.02)]
    sweep('tile~', bed, around_the_edge(), [shade(TILE, 0.75)] * 4)
    profile = [(-0.115, 0.03), (-0.115, 0.212), (-0.109, 0.226), (-0.095, VERGE_TOP), (0.014, VERGE_TOP), (0.034, 0.224),
               (0.045, 0.202), (0.045, 0.114), (0.034, 0.1), (-0.045, 0.118), (-0.045, 0.03)]  # fmt: skip
    color = shade(TILE, 1.4)
    pale = shade(color, 1.45)
    tones = [color, color, pale, pale, pale, pale, pale, shade(color, 0.6), *[shade(color, 0.3)] * 3]
    gap, soft = 0.007, 0.012

    def finish_ends(places: list, first, last) -> list:
        """Softens the two ends of a piece, where it meets the next one."""
        shy = lambda place: lambda out, up: place(-0.035 + (out + 0.035) * 0.9, 0.13 + (up - 0.13) * 0.9)
        return [shy(first), *places, shy(last)]

    def piece_on_side(side: int, a: float, b: float, start: list) -> None:
        g, e = gap / ROOF_LENGTH, (gap + soft) / ROOF_LENGTH
        inner = [s for s in EDGE_STATIONS if a + 2 * e < s < b - 2 * e]
        places = [on_side(side, s) for s in ([] if start else [a + e]) + inner + [b - e]]
        first = start[0] if start else on_side(side, a + g)
        sweep('tile~', profile, finish_ends(start[1:] + places, first, on_side(side, b - g)), [shade(t, tone()) for t in tones])

    tone = lambda: 1 + rng.uniform(-0.04, 0.04)
    rows = plate_rows()
    noses = sorted([low for _, row, low, _ in rows if row > 0] + [RIDGE_S - RIDGE_REACH, RIDGE_S + RIDGE_REACH])
    noses = [s for s in noses if curve_at(s)[0].y > -0.2]
    for side in (-1, 1):
        ends = [*noses, 1.0]
        # The corner is one piece from the last strap to the first joint on the side.
        x = side * RIB_X[3]
        corner = [on_front(x + side * gap), on_front(x + side * (gap + soft)), on_corner(side)]
        piece_on_side(side, 0, ends[0], corner)
        for a, b in zip(ends, ends[1:]):
            piece_on_side(side, a, b, [])
    for a, b in zip(JOINTS[1:-1], JOINTS[2:-1]):
        places = [on_front(a + gap + soft), on_front(b - gap - soft)]
        sweep('tile~', profile, finish_ends(places, on_front(a + gap), on_front(b - gap)), [shade(t, tone()) for t in tones])


CORE_BOTTOM = -0.40
LINING_BOTTOM = CORE_BOTTOM - 0.03


# Top, bottom, set-back, and color of the pressed layers. They repeat the bands of the cliffs.
LAYERS = (
    (0.0, -0.13, 0.0, STRATA[0]),
    (-0.13, -0.19, 0.022, STRATA[1]),
    (-0.19, -0.32, 0.002, STRATA[2]),
    (-0.32, -0.40, 0.016, shade(STRATA[1], 1.25)),
)


def build_core() -> None:
    """Packed ground: the mass that stops radiation. Its edge is one body that turns the two front
    corners, so its layers run on without a joint. What plates and lining hide is left out."""
    soft = 0.009
    outline, tones = [(-0.3, 0.02), (-0.05, 0.012)], [LAYERS[0][3]] * 2
    for top, bottom, back, color in LAYERS:
        # One slanted face leads from layer to layer: a flat ledge would flicker when seen edge-on.
        outline += [(-back, top - soft), (-back, bottom + soft)]
        tones += [color, color]
    outline += [(-0.03, CORE_BOTTOM), (-0.3, CORE_BOTTOM)]
    tones += [shade(LAYERS[-1][3], 0.8)] * 2
    sweep('earth~', outline, around_the_edge(), tones)


BAYS = (-7, *RIB_X, 7)


def build_lining() -> None:
    """Pale sheets that held the ground while it was pressed. They throw the light back down."""
    # A dark membrane behind the joints of the sheets.
    spots = [0.02 + 0.96 * k / 24 for k in range(25)]
    edge = ROOF_REACH - 0.13
    loft('shell~', [[roof_point(edge * (k / 2 - 1), s, CORE_BOTTOM + 0.02) for s in spots] for k in range(5)], shade(LINING, 0.3),
         closed=False, facing=(0, -1, 0.35))  # fmt: skip
    rows = 7
    for r in range(rows):
        s0, s1 = 0.012 + 0.97 * r / rows, 0.012 + 0.97 * (r + 1) / rows - 0.0011
        for a, b in zip(BAYS, BAYS[1:]):
            reach = ROOF_REACH - 0.115
            x0, x1 = max(a, -reach) + 0.005, min(b, reach) - 0.005
            columns = max(1, round((x1 - x0) / 1.6))
            loops = []
            for c in range(columns + 1):
                x = x0 + (x1 - x0) * c / columns
                spans = [s0 + (s1 - s0) * k / 6 for k in range(7)]
                loops.append([roof_point(x, s0, CORE_BOTTOM + 0.01), *(roof_point(x, s, LINING_BOTTOM) for s in spans),
                              roof_point(x, s1, CORE_BOTTOM + 0.01)])  # fmt: skip
            # The sheets are folded up at their ends, too, so that nothing shows between them and the ground.
            fold = lambda x: [roof_point(x, s, CORE_BOTTOM + 0.01) for s in (s0, *spans, s1)]
            loops = [fold(x0), *loops, fold(x1)]
            loft('shell~', loops, vary(LINING, 0.035), closed=False, facing=(0, -1, 0.35))


RIB_DEPTH = 0.27
RIB_OFFSET = LINING_BOTTOM - RIB_DEPTH / 2 + 0.004


def build_rib(x: float) -> None:
    """A bent steel girder. It tapers toward the brim, which it carries alone."""
    first = s_at_z(3.92)
    count = 16
    spots = [first + (0.985 - first) * k / count for k in range(count + 1)]
    depths = [0.1 + (RIB_DEPTH - 0.1) * smoothstep(0, 5.6, k) for k in range(count + 1)]
    color = shade(STEEL, 1.25)
    along = lambda up: [roof_point(x, s, LINING_BOTTOM + 0.004 - up(d)) for s, d in zip(spots, depths)]
    beam('steel', along(lambda d: d / 2), 0.05, depths, color, chamfer=0)
    beam('steel', along(lambda d: 0.014), 0.17, 0.028, color, chamfer=0)
    beam('steel', along(lambda d: d - 0.014), 0.17, 0.028, shade(color, 1.15), chamfer=0.006)
    # Front column, right under the rib, with a pinned head.
    s = s_at_z(POST_Z)
    depth = depths[min(range(count + 1), key=lambda k: abs(spots[k] - s))]
    top = roof_point(x, s, LINING_BOTTOM - depth).y
    build_foot(x, POST_Z, True)
    lathe('steel', [(0, 0.43), (0.066, 0.43), (0.068, 0.7), (0.08, 1.2), (0.086, 1.8), (0.08, 2.5), (0.066, top - 0.3),
                    (0.06, top - 0.2), (0.075, top - 0.185), (0.075, top - 0.15), (0, top - 0.15)], (x, 0, POST_Z), 18, color)  # fmt: skip
    for side in (-1, 1):
        beam('steel', [(x + side * 0.052, top - 0.19, POST_Z), (x + side * 0.052, top + 0.12, POST_Z)], 0.022, 0.13, color,
             chamfer=0.008)  # fmt: skip
    lathe('steel', [(0, -0.09), (0.03, -0.09), (0.034, -0.082), (0.034, 0.082), (0.03, 0.09), (0, 0.09)], (x, top - 0.06, POST_Z), 12,
          shade(STEEL, 2.4), turned('z', 90))  # fmt: skip


def shell_z(y: float) -> float:
    """Where the middle of the packed ground is on the back slope at a height."""
    for k in range(200, 401):
        s = k / 400
        q = roof_point(4.8, s, -0.22)
        if s > RIDGE_S and q.y <= y:
            return q.z
    return -5.1


WALL_FRONT_Z = -2.48


def build_end_wall_of_ground(side: int) -> None:
    """Fills the arch from the shell to the back of the body, and leaves a shadow gap there, because
    the body moves with its pressure. Pressed in lifts of the same ground as the shell: thick ones
    with edges that wind and hands have rounded, and thin soft ones that the wind has hollowed."""
    x = side * 4.8
    y = 0.1
    lifts = ((0.42, 0), (0.07, 1), (0.38, 2), (0.36, 0), (0.07, 1), (0.40, 2), (0.34, 0), (0.07, 1), (0.40, 2), (0.36, 0), (0.07, 1),
             (0.40, 2), (0.4, 0))  # fmt: skip
    for high, layer in lifts:
        top = y + high
        back_low, back_high = shell_z(y), min(shell_z(top), WALL_FRONT_Z - 0.03)
        if back_low > WALL_FRONT_Z - 0.12:
            break
        thin = layer == 1
        # The thick lifts differ less than the bands of the shell: one wall, not stripes.
        color = shade(STRATA[1], 1.5) if thin else tuple(a * 0.62 + b * 0.38 for a, b in zip(STRATA[layer], STRATA[2 - layer]))
        shy = 0.03 if thin else 0
        ground_lift(x, 0.27 - shy, y - 0.004, top + 0.004, back_low, back_high, WALL_FRONT_Z - shy, vary(color, 0.04), 0.004 if thin else 0.026)
        y = top
    # One level footing carries the wall and the edge of the shell.
    x0, x1, z0, z1 = END_FOOTING
    cast_slab(side * (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 0.13)
    build_shoe(x)


# Inner and outer x, back and front z of the footing on the right. The left one mirrors it.
END_FOOTING = (4.42, 5.68, -5.45, -2.36)


def build_shoe(x: float) -> None:
    """Takes the outer rib into the head of the wall: a plate on the ground, two cheeks, and one bolt."""
    middle = LINING_BOTTOM - RIB_DEPTH / 2
    s = min((k / 400 for k in range(200, 360)), key=lambda s: abs(roof_point(x, s, middle).z - WALL_FRONT_Z))
    at = roof_point(x, s, middle)
    ahead = (roof_point(x, s - 0.01, middle) - roof_point(x, s + 0.01, middle)).normalized()
    up = Vector((-1, 0, 0)).cross(ahead)
    up = up if up.y > 0 else -up
    box('steel', (x, at.y - 0.02, WALL_FRONT_Z + 0.012), (0.4, 0.56, 0.05), 0.008, shade(STEEL, 1.5))
    for across in (-0.155, 0.155):
        for high in (-0.24, 0.2):
            lathe('steel', [(0.026, -0.01), (0.026, 0.016), (0, 0.021)], (x + across, at.y + high, WALL_FRONT_Z + 0.036), 6,
                  shade(STEEL, 2.6), turned('x', 90))  # fmt: skip
    half = RIB_DEPTH / 2
    for side in (-1, 1):
        # Each cheek is cut like a tongue: deep at the plate, narrow around the bolt.
        outline = [(-0.16, half + 0.03), (0.2, half - 0.01), (0.3, half * 0.62), (0.335, 0), (0.3, -half * 0.62), (0.2, -half - 0.01),
                   (-0.16, -half - 0.03)]  # fmt: skip
        inner, outer = x + side * 0.091, x + side * 0.117
        loops = []
        for px, shy in ((inner, 0), (outer - side * 0.006, 0), (outer, 0.006)):
            loops.append([Vector((px, 0, 0)) + Vector((0, at.y, at.z)) + ahead * (a - shy) + up * (b * (1 - shy * 6)) for a, b in outline])
        loft('steel', loops, shade(STEEL, 1.7))
    pin = at + ahead * 0.225
    lathe('steel', [(0, -0.155), (0.04, -0.15), (0.045, -0.142), (0.045, -0.118), (0.03, -0.117), (0.03, 0.117), (0.045, 0.118), (0.045, 0.142),
                    (0.04, 0.15), (0, 0.155)], tuple(pin), 6, shade(STEEL, 2.6), turned('z', 90))  # fmt: skip


def ground_lift(x: float, half: float, low: float, high: float, back_low: float, back_high: float, front: float, color: kit.Color,
                soft: float) -> None:  # fmt: skip
    """One lift with rounded edges, fine enough along its length to hold baked shade."""
    stations = [(0, 0), (0.4, 0), (0.8, 0)]
    length = front - back_low
    for degrees in (0, 45, 90):
        a = math.radians(degrees)
        stations.append((1 - soft * (1 - math.sin(a)) / length, soft * (1 - math.cos(a))))
    loops = []
    for t, shy in stations:
        loop = []
        for p, q in rounded_rectangle(half - shy, (high - low) / 2 - shy, max(soft - shy, 0.001), 2):
            up = (q + (high - low) / 2) / (high - low)
            back = back_low + (back_high - back_low) * up
            loop.append((x + p, low + (high - low) * up, back + (front - back) * t))
        loops.append(loop)
    loft('earth~', loops, color)


def cast_slab(x: float, z: float, half_x: float, half_z: float, top: float) -> None:
    """A slab cast in the sand: level, with a broken edge, and vertices close enough to hold shade."""
    def outline(shy: float) -> list[tuple[float, float]]:
        hx, hz = half_x - shy, half_z - shy
        nx, nz = max(2, round(half_x / 0.13)), max(2, round(half_z / 0.13))
        points = [(-hx + 2 * hx * k / nx, -hz) for k in range(nx)] + [(hx, -hz + 2 * hz * k / nz) for k in range(nz)]
        return points + [(hx - 2 * hx * k / nx, hz) for k in range(nx)] + [(-hx, hz - 2 * hz * k / nz) for k in range(nz)]

    tone = shade(PAVING, 1.25)
    rows = [(0, -0.1), (0, 0.03), (0, top - 0.024), (0.024, top), (0.09, top), (0.22, top)]
    tones = [tone, tone, shade(tone, 1.1), shade(tone, 1.15), tone, tone]
    loft('earth~', [[(x + p, y, z + q) for p, q in outline(shy)] for shy, y in rows], tones)


def build_foot(x: float, z: float, heavy: bool) -> None:
    """A flat plate that spreads the load on weak ground, a screw and a nut that level it, and a cup.
    The columns of the shell carry more, so their plates are square, bolted down, and have gussets."""
    base = shade(STEEL, 1.55)
    if heavy:
        box('steel', (x, 0.04, z), (0.6, 0.06, 0.6), 0.007, base)
        for k in range(4):
            matrix = Matrix.Translation(Vector((x, 0, z))) @ turned('y', 90 * k)
            corners = [
                (0.23 if i & 1 else 0.05, (0.095 if i & 1 else 0.25) if i & 2 else 0.065, 0.011 if i & 4 else -0.011) for i in range(8)
            ]  # fmt: skip
            kit.hexahedron('steel', corners, 0.004, base, matrix)
            bolt = matrix @ Vector((0.235, 0.07, 0.235))
            lathe('steel', [(0.036, 0), (0.036, 0.007), (0.022, 0.008), (0.022, 0.026), (0.018, 0.03), (0.0, 0.031)], tuple(bolt), 6,
                  shade(STEEL, 2.4))  # fmt: skip
    else:
        lathe('steel', [(0, 0), (0.27, 0), (0.27, 0.045), (0.262, 0.054), (0.08, 0.06)], (x, 0, z), 22, base)
    stub = 0.27 if heavy else 0.17
    count = 14 if heavy else 9
    lathe('steel', [(0.068, 0.05), (0.068, stub), (0.06, stub + 0.012), (0.045, stub + 0.012), (0.045, 0.45)], (x, 0, z), count, base)
    lathe('steel', [(0.05, 0.02), (0.094, 0.02), (0.1, 0.026), (0.1, 0.064), (0.094, 0.07), (0.05, 0.07)], (x, stub, z), 6, shade(STEEL, 2.2))
    cup = 0.42 if heavy else 0.36
    lathe('steel', [(0.05, cup - 0.012), (0.088, cup - 0.006), (0.096, cup + 0.004), (0.096, cup + 0.09), (0.09, cup + 0.1), (0, cup + 0.1)],
          (x, 0, z), count, shade(STEEL, 1.7))  # fmt: skip
    sand_around(x, z, *((0.3, 0.3) if heavy else (0.27, 0)))


# What stands in the sand: x, z, half width, half depth (0 for a disc of that radius).
STANDING: list[tuple[float, float, float, float]] = []


def sand_around(x: float, z: float, half_x: float, half_z: float) -> None:
    """The sand gives way under a load and rises in a low ring around it. See `build_sand`."""
    STANDING.append((x, z, half_x, half_z))


# ------------------------------------------------------------------ body

BODY_HALF_X, BODY_HALF_Z, BODY_Z = 4.3, 2.0, -0.3
FRONT_Z = BODY_Z + BODY_HALF_Z
WINDOW_Y, WINDOW_W, WINDOW_H, WINDOW_R = 2.36, 1.12, 0.66, 0.26


def plan_outline(steps: list[float]) -> list[tuple[Vector, Vector]]:
    """Points and normals of the body's plan at shares of its perimeter, from the front middle."""
    r = 0.72
    dense: list[tuple[Vector, Vector]] = []
    corners = [
        (BODY_HALF_X - r, BODY_HALF_Z - r, 0), (BODY_HALF_X - r, -BODY_HALF_Z + r, 1),
        (-BODY_HALF_X + r, -BODY_HALF_Z + r, 2), (-BODY_HALF_X + r, BODY_HALF_Z - r, 3),
    ]  # fmt: skip
    dense.append((Vector((0, BODY_HALF_Z)), Vector((0, 1))))
    for cx, cz, quarter in corners:
        for i in range(25):
            a = math.pi / 2 * (1 - quarter - i / 24)
            n = Vector((math.cos(a), math.sin(a)))
            dense.append((Vector((cx, cz)) + n * r, n))
    dense.append((Vector((0, BODY_HALF_Z)), Vector((0, 1))))
    lengths = [0.0]
    for (a, _), (b, _) in zip(dense, dense[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    result = []
    for share in steps:
        want = share * lengths[-1]
        k = max(i for i in range(len(lengths) - 1) if lengths[i] <= want + 1e-9)
        f = (want - lengths[k]) / max(lengths[k + 1] - lengths[k], 1e-9)
        p = dense[k][0].lerp(dense[k + 1][0], f)
        n = dense[k][1].lerp(dense[k + 1][1], f).normalized()
        result.append((p, n))
    return result


BODY_TREE = None


def build_body() -> None:
    pads = 40
    across = (0, 0.07, 0.28, 0.72, 0.93)
    outline = plan_outline([(p + f - 0.5) / pads % 1 for p in range(pads) for f in across])
    plump = [1 - abs(2 * f - 1) ** 3.2 for f in across] * pads
    # inward offset, height, share of the quilting
    profile = [
        (0.62, 0.60, 0), (0.26, 0.64, 0), (0.09, 0.77, 0.0), (0.035, 0.92, 0.12), (0.01, 1.03, 0.5), (0.0, 1.13, 0.85),
        (0.0, 1.38, 0.9), (0.006, 1.48, 0.55), (0.02, 1.56, 0.15), (0.006, 1.64, 0.55), (0.0, 1.74, 0.9), (0.0, 1.98, 1), (0.0, 2.88, 1), (0.03, 3.07, 0.9),
        (0.065, 3.14, 0.25), (0.13, 3.24, 0.9), (0.26, 3.4, 1), (0.46, 3.5, 0.8), (0.68, 3.54, 0.3),
    ]  # fmt: skip
    loops = []
    for inward, y, share in profile:
        loop = []
        for (p, n), bulge in zip(outline, plump):
            q = p + n * (bulge * 0.1 * share - inward)
            loop.append((q.x, y, q.y + BODY_Z))
        loops.append(loop)
    loft('coat', loops, COAT)
    global BODY_TREE
    BODY_TREE = kit.tree_of(['coat'])
    for p in range(pads):
        (point, normal) = plan_outline([(p - 0.5) / pads % 1])[0]
        for y in (1.56,):
            at = (point.x + normal.x * 0.0, y, point.y + normal.y * 0.0 + BODY_Z)
            if abs(at[0]) < WINDOW_W + 0.2 and at[2] > 0 or (at[2] > 1 and at[0] < -2.1):
                continue
            angle = math.degrees(math.atan2(normal.x, normal.y))
            lathe('steel', [(0.026, -0.02), (0.03, 0.008), (0.02, 0.019)], at, 6, shade(STEEL, 2.2),
                  turned('y', angle) @ turned('x', 90))  # fmt: skip
    hollow_out()
    cut_opening(0, WINDOW_Y, WINDOW_W + 0.05, WINDOW_H + 0.05, WINDOW_R + 0.05)
    # The airlock reaches into the body.
    box('cutter', (DOOR_X, 2.0, 1.76), (1.54, 2.18, 1.22), 0.02)
    kit.boolean_difference('coat', 'cutter')
    # The opening of the round window in the end wall.
    lathe('cutter', [(0, 0.0), (0.4, 0.0), (0.4, 1.6), (0, 1.6)], (3.2, 2.42, -0.72), 32, turn=turned('z', -90))
    kit.boolean_difference('coat', 'cutter')
    build_undercarriage()


def cut_opening(x: float, y: float, half_w: float, half_h: float, radius: float) -> None:
    outline = rounded_rectangle(half_w, half_h, radius)
    loft('cutter', [[(x + a, y + b, z) for a, b in outline] for z in (0.9, 2.4)])
    kit.boolean_difference('coat', 'cutter')


def hollow_out() -> None:
    """Removes the volume of the room. Its inner walls come from interior.py."""
    box('cutter', (0.25, 2.06, -0.355), (4.84, 2.50, 3.37), 0.02)
    kit.boolean_difference('coat', 'cutter')


def build_undercarriage() -> None:
    for z in (-1.55, 0.95):
        beam('steel', [(-3.95, 0.55, z), (3.95, 0.55, z)], 0.14, 0.15, STEEL, side=(0, 0, 1))
        for x in (-3.3, 0, 3.3):
            build_foot(x, z, False)
            lathe('steel', [(0, 0.38), (0.085, 0.38), (0.09, 0.4), (0.09, 0.5), (0, 0.5)],
                  (x, 0, z), 14, STEEL)  # fmt: skip
    # The one line that ties the house to the colony: water, power, and heat, in a wrapped bellows.
    ripple = [(0.15 + (0.022 if k % 2 else 0), 0.03 + 0.045 * k) for k in range(13)]
    lathe('wool', [(0.27, -0.03), (0.27, 0.03), (0.2, 0.05), *ripple, (0.13, 0.66)], (1.75, 0, -0.55), 18, (0.30, 0.27, 0.22))
    sand_around(1.75, -0.55, 0.27, 0)
    for x in (-3.3, 0, 3.3):
        beam('steel', [(x, 0.56, -1.6), (x, 0.56, 1.0)], 0.1, 0.12, STEEL)


def window_ring(material: str, profile: list[tuple[float, float]], color: kit.Color,
                place, half_w: float, half_h: float, radius: float) -> None:  # fmt: skip
    """Sweeps a profile of (outward offset, depth) around a rounded opening."""
    loops = []
    for grow, depth in profile:
        outline = rounded_rectangle(half_w + grow, half_h + grow, max(radius + grow, 0.02), 7)
        loops.append([place(a, b, depth) for a, b in outline])
    loft(material, loops, color, ring=True)


def build_main_window() -> None:
    place = lambda a, b, d: (a, WINDOW_Y + b, d)
    front = FRONT_Z + 0.17
    window_ring('steel~', [(0.15, 1.6), (0.15, front - 0.03), (0.125, front), (0.05, front),
                          (0.03, front - 0.02), (0.012, front - 0.12), (0.0, front - 0.13), (0.0, 1.6)],
                shade(STEEL, 1.35), place, WINDOW_W, WINDOW_H, WINDOW_R)  # fmt: skip
    # Bolts that press the frame on the vessel, evenly along the straight sides.
    spots = [(x, s * (WINDOW_H + 0.088)) for x in (-0.8, -0.4, 0, 0.4, 0.8) for s in (-1, 1)]
    spots += [(s * (WINDOW_W + 0.088), y) for y in (-0.3, 0, 0.3) for s in (-1, 1)]
    for a, b in spots:
        lathe('steel', [(0, 0), (0.02, 0), (0.02, 0.01), (0.014, 0.016), (0, 0.016)],
              (a, WINDOW_Y + b, front), 6, shade(STEEL, 2.6), turned('x', 90))  # fmt: skip
    outline = rounded_rectangle(WINDOW_W + 0.01, WINDOW_H + 0.01, WINDOW_R)
    emit('glass', [place(a, b, front - 0.17) for a, b in outline],
         [tuple(range(len(outline)))], facing=(0, 0, 1))  # fmt: skip
    # A shelf as wide as the frame. It stands clear of the cloth, which swells and sinks, on two
    # brackets that reach in through the seams of the quilting. The family puts stones on it.
    half = WINDOW_W + 0.15
    box('steel', (0, SHELF_TOP - 0.011, SHELF_Z), (half * 2, 0.022, 0.2), 0.005, shade(STEEL, 1.7))
    box('steel', (0, SHELF_TOP - 0.006, SHELF_Z + 0.094), (half * 2, 0.05, 0.012), 0.005, shade(STEEL, 2.0))
    # The apron it hangs from is clamped under the frame.
    box('steel', (0, SHELF_TOP + 0.045, 1.852), (half * 2, 0.13, 0.012), 0.004, shade(STEEL, 1.5))
    for x in (-0.9, 0.9):
        outline = [(1.66, SHELF_TOP - 0.02), (SHELF_Z + 0.07, SHELF_TOP - 0.02), (SHELF_Z + 0.07, SHELF_TOP - 0.05),
                   (1.76, SHELF_TOP - 0.27), (1.66, SHELF_TOP - 0.27)]  # fmt: skip
        loft('steel', [[(x + d, y, z) for z, y in outline] for d in (-0.014, 0.014)], shade(STEEL, 1.6))


SHELF_TOP, SHELF_Z = 1.495, 1.95


# ------------------------------------------------------------------ airlock

DOOR_X, DOOR_Z = -3.2, 1.62
DOOR_Y, DOOR_W, DOOR_H = 1.995, 0.48, 1.05
# Door frame, window frame, the upper ring, and the rims of the lamps end on this line.
HEAD_Y = WINDOW_Y + WINDOW_H + 0.15
DRUM_RADIUS = 0.98
DRUM_DOME = ((0.98, 3.19), (0.95, 3.27), (0.90, 3.335), (0.82, 3.39), (0.56, 3.47), (0.0, 3.5))


def build_airlock() -> None:
    radius = DRUM_RADIUS
    lathe('drum', [(0, 0.8), (radius, 0.8), *DRUM_DOME], (DOOR_X, 0, DOOR_Z), 40, SHELL)
    box('cutter', (DOOR_X, 2.0, 1.95), (1.1, 2.12, 1.5), 0.02)
    kit.boolean_difference('drum', 'cutter')
    box('cutter', (DOOR_X, 2.0, 1.66), (1.54, 2.18, 1.02), 0.02)
    kit.boolean_difference('drum', 'cutter')
    drum = kit.SINKS.pop('drum')
    emit('shell', drum.vertices, drum.faces, SHELL)
    build_airlock_room()
    # The lower ring is a flange, bolted to the deck.
    for y, grow in ((0.915, 0.075), (HEAD_Y - 0.045, 0.04)):
        lathe('steel', [(radius - 0.05, y - 0.045), (radius + grow - 0.01, y - 0.045), (radius + grow, y - 0.035),
                        (radius + grow, y + 0.03), (radius + grow - 0.015, y + 0.045), (radius - 0.05, y + 0.045)],
              (DOOR_X, 0, DOOR_Z), 40, shade(STEEL, 1.4))  # fmt: skip
    for degrees in range(-60, 240, 15):
        a = math.radians(degrees)
        at = (DOOR_X + 1.035 * math.cos(a), 0.96, DOOR_Z + 1.035 * math.sin(a))
        if abs(at[0] - DOOR_X) > 0.78 and at[2] > FRONT_Z:
            lathe('steel', [(0.018, -0.01), (0.018, 0.01), (0, 0.014)], at, 6, shade(STEEL, 2.6))
    # The sill block: the frame sits in it, and boots step on it.
    box('steel', (DOOR_X, 0.875, 2.5), (1.42, 0.13, 0.86), 0.022, shade(STEEL, 1.5))
    for k in range(5):
        box('steel', (DOOR_X, 0.942, 2.805 + 0.024 * k), (1.1, 0.008, 0.01), 0.003, shade(STEEL, 2.8))
    # A pan closes the chamber from below: it catches the dust that falls through the floor grate.
    lathe('steel', [(radius - 0.012, 0.88), (radius - 0.012, 0.80), (radius - 0.05, 0.735), (radius - 0.14, 0.685), (radius - 0.3, 0.655),
                    (0, 0.64)], (DOOR_X, 0, DOOR_Z), 40, shade(STEEL, 1.25))  # fmt: skip
    build_seal()
    place = lambda a, b, d: (DOOR_X + a, DOOR_Y + b, DOOR_Z + d)
    face = 1.15
    window_ring('shell', [(0.125, 0.6), (0.125, face - 0.03), (0.095, face), (0.035, face), (0.0, face - 0.03),
                          (0.0, 0.6)], shade(SHELL, 0.92), place, DOOR_W, DOOR_H, 0.2)  # fmt: skip
    build_door(place, face)


def build_seal() -> None:
    """A closed rubber collar in the line where the chamber enters the soft body. The rings of the
    chamber end in it. It is found by walking on the chamber until the body begins."""

    def inside_body(p: Vector) -> bool:
        location, normal, _, _ = BODY_TREE.find_nearest(p)
        return (p - location).dot(normal) < 0

    def at_height(y: float, side: int) -> Vector:
        for k in range(315):
            p = Vector((DOOR_X + side * DRUM_RADIUS * math.sin(k / 100), y, DOOR_Z + DRUM_RADIUS * math.cos(k / 100)))
            if inside_body(p):
                break
        return p

    def across(x: float, height) -> Vector:
        z = DOOR_Z + 0.9
        while z > 0 and not inside_body(Vector((x, height(math.hypot(x - DOOR_X, z - DOOR_Z)), z))):
            z -= 0.01
        return Vector((x, height(math.hypot(x - DOOR_X, z - DOOR_Z)), z))

    def dome(r: float) -> float:
        for (r0, y0), (r1, y1) in zip(DRUM_DOME, DRUM_DOME[1:]):
            if r >= r1:
                return y0 + (y1 - y0) * min(max((r0 - r) / (r0 - r1), 0), 1)
        return DRUM_DOME[-1][1]

    heights = [0.82 + (3.16 - 0.82) * k / 16 for k in range(17)]
    left, right = ([at_height(y, side) for y in heights] for side in (-1, 1))
    # The quilting swells and narrows; the collar is stiffer than that and stays straight.
    for column in (left, right):
        middle = sorted(column[2:-2], key=lambda p: p.z)[len(column) // 3]
        for p in column[1:-1]:
            p.x, p.z = middle.x, middle.z
    xs = [DOOR_X + DRUM_RADIUS * math.sin(math.radians(a)) for a in (-80, -70, -58, -44, -30, -15, 0, 15, 30, 44, 58, 70, 80)]
    path = left + [across(x, dome) for x in xs] + right[::-1] + [across(x, lambda _: 0.70) for x in reversed(xs)]
    for _ in range(3):
        path = [(path[k - 1] + path[k] * 2 + path[(k + 1) % len(path)]) / 4 for k in range(len(path))]
    # Rolls of rubber that fill the hollow of the quilting, and a steel band that presses them on.
    rubber = shade(STEEL, 1.7)
    for radius, color, spread in ((0.055, rubber, 0.05), (0.06, rubber, -0.045), (0.05, shade(STEEL, 3.2), 0), (0.14, COAT, -0.17)):
        loops = []
        for k, p in enumerate(path):
            ahead = (path[(k + 1) % len(path)] - path[k - 1]).normalized()
            away = Vector((p.x - DOOR_X, (p.y - 2) * 0.6, 0.25)).normalized()
            away = (away - ahead * away.dot(ahead)).normalized()
            along = ahead.cross(away)
            if along.z < 0:
                along = -along
            wide, shift = 0.016 if spread == 0 else radius, spread
            if color == COAT:
                # It narrows below, where the body curves away under the chamber.
                share = smoothstep(0.72, 1.2, p.y)
                wide, shift = 0.02 + 0.12 * share, -0.05 - 0.12 * share
            tall = 0.066 if spread == 0 else min(radius, 0.06)
            loops.append([
                p + along * (shift + 0.02 + wide * math.cos(2 * math.pi * i / 8)) + away * (0.012 + tall * math.sin(2 * math.pi * i / 8))
                for i in range(8)
            ])  # fmt: skip
        # Behind the rubber follows a gaiter of the body's own cloth.
        loft('coat' if color == COAT else 'steel', loops, color, ring=True)


def build_airlock_room() -> None:
    """What the porthole shows: a lit chamber, so that nobody opens the door on somebody else."""
    x, z0, z1 = DOOR_X, 1.21, 2.5
    outline = rounded_rectangle(0.74, 1.03, 0.16)
    narrow = rounded_rectangle(0.54, 1.03, 0.16)
    loops = [[(x + a, 2.0 + b, z) for a, b in shape] for shape, z in ((narrow, z1), (narrow, 2.12), (outline, 2.11), (outline, 1.65), (outline, z0))]
    loft('room-lock', loops, (0.42, 0.39, 0.33), caps=(False, False), inward=True)
    emit('room-lock', [(x + a, 2.0 + b, z0 + 0.002) for a, b in outline], [tuple(range(len(outline)))], (0.30, 0.40, 0.33),
         facing=(0, 0, 1))  # fmt: skip
    # The strip lamp stands in the corner that the porthole shows, between two clips.
    corner = (x - 0.66, 2.53, z0 + 0.07)
    lathe('glow-lamp', [(0, -0.3), (0.02, -0.295), (0.02, 0.295), (0, 0.3)], corner, 10)
    for y in (-0.31, 0.31):
        box('room-lock', (corner[0], corner[1] + y, corner[2] - 0.01), (0.07, 0.04, 0.1), 0.008, (0.16, 0.16, 0.15))


def build_door(place, face: float) -> None:
    # Gauge and valve on the frame: nobody opens a door before the pressures agree.
    gauge = place(DOOR_W + 0.062, 0.22, face)
    lathe('steel', [(0, 0), (0.05, 0), (0.054, 0.012), (0.054, 0.034), (0.046, 0.036), (0.044, 0.026), (0, 0.026)], gauge, 18,
          shade(STEEL, 1.6), turned('x', 90))  # fmt: skip
    lathe('shell', [(0, 0.0265), (0.044, 0.0265), (0.044, 0.02), (0, 0.02)], gauge, 18, (0.8, 0.76, 0.66), turned('x', 90))
    box('shell', (gauge[0] + 0.008, gauge[1] + 0.012, gauge[2] + 0.029), (0.006, 0.042, 0.003), 0.001, (0.5, 0.06, 0.02),
        turned('z', -35))  # fmt: skip
    valve = place(DOOR_W + 0.062, 0.02, face)
    lathe('steel', [(0, 0), (0.02, 0), (0.02, 0.05), (0, 0.05)], valve, 10, shade(STEEL, 1.6), turned('x', 90))
    for k in range(3):
        box('steel', (valve[0], valve[1], valve[2] + 0.048), (0.1, 0.018, 0.014), 0.005, shade(STEEL, 2.4), turned('z', 60 * k))
    front = face - 0.075
    w, h = DOOR_W - 0.014, DOOR_H - 0.014
    port_y, port_r = 0.52, 0.15
    outline = rounded_rectangle(w, h, 0.19)
    count = len(outline)

    def rect(shrink: float, depth: float) -> list:
        return [place(a, b, depth) for a, b in rounded_rectangle(w - shrink, h - shrink, 0.19 - shrink * 0.6)]

    def port(r: float, depth: float) -> list:
        return [
            place(r * math.cos(2 * math.pi * i / count), port_y + r * math.sin(2 * math.pi * i / count), depth)
            for i in range(count)
        ]

    loops = [rect(0, front - 0.14), rect(0, front - 0.012), rect(0.012, front), rect(0.07, front),
             rect(0.082, front - 0.018), port(0.235, front - 0.018), port(0.222, front + 0.004),
             port(port_r + 0.012, front + 0.004), port(port_r, front - 0.006), port(port_r, front - 0.14)]  # fmt: skip
    loft('shell', loops, DOOR, ring=True)
    gasket = [port(port_r + 0.002, front - 0.02), port(port_r - 0.008, front - 0.012), port(port_r - 0.02, front - 0.02),
              port(port_r - 0.02, front - 0.05), port(port_r + 0.002, front - 0.05)]  # fmt: skip
    loft('steel', gasket, shade(STEEL, 0.8), ring=True)
    lathe('glass', [(port_r - 0.018, 0), (0.08, 0.012), (0.04, 0.017), (0, 0.019)], place(0, port_y, front - 0.036), 28,
          turn=turned('x', 90), facing=(0, 0, 1))  # fmt: skip
    # Hinges on the left, a long lever on the right: it moves with a gloved hand.
    for y in (-0.62, 0.62):
        lathe('steel', [(0, -0.11), (0.032, -0.11), (0.032, 0.11), (0, 0.11)], place(-DOOR_W - 0.02, y, face + 0.012), 12,
              shade(STEEL, 1.5))  # fmt: skip
        # The strap thins toward its end, so it lies on the door without a step.
        beam('steel', [place(-DOOR_W - 0.02, y, front), place(-DOOR_W + 0.1, y, front), place(-DOOR_W + 0.3, y, front)], 0.075,
             [0.066, 0.06, 0.016], shade(STEEL, 1.5), side=(0, 1, 0), chamfer=0.006)  # fmt: skip
        # The strap steps out of the recess to its barrel.
        box('steel', place(-DOOR_W - 0.008, y, (front + face) / 2 + 0.01), (0.05, 0.075, abs(face - front) + 0.045), 0.008,
            shade(STEEL, 1.5))  # fmt: skip
    hub = place(DOOR_W - 0.14, -0.12, front)
    lathe('steel', [(0, 0), (0.06, 0), (0.06, 0.025), (0.035, 0.04), (0.03, 0.075), (0, 0.075)], hub, 16,
          shade(STEEL, 1.6), turned('x', 90))  # fmt: skip
    start = Vector(hub) + Vector((0, 0, 0.065))
    tube('steel', [start, start + Vector((-0.1, 0.0, 0.012)), start + Vector((-0.24, -0.01, 0.018)),
                   start + Vector((-0.36, -0.012, 0.016))], [0.016, 0.016, 0.019, 0.019], 10, shade(STEEL, 4.5))  # fmt: skip


# ------------------------------------------------------------------ deck

DECK_FRONT = 3.74
# The deck ends on the lines of the first and the third column.
DECK_ENDS = (RIB_X[0], RIB_X[2])


def footfall(x: float, z: float) -> float:
    """The deck is polished pale where people walk: from the steps to the door, and along the window."""
    door = math.exp(-(((x - DOOR_X) / 0.55) ** 2))
    path = 0.6 * math.exp(-(((z - 2.9) / 0.4) ** 2)) * (1 - smoothstep(0, 2, x))
    return 0.82 + 0.6 * max(door, path)


def build_deck() -> None:
    """Cast slabs in a steel tray. The tray is closed, so neither light nor sand falls through."""
    left, right = DECK_ENDS
    back = 1.80
    rows = 3
    width = (DECK_FRONT - 0.05 - back) / rows
    joints = [left + 0.03, -1.6, 0.275, right - 0.03]
    for r in range(rows):
        z = back + width * (r + 0.5)
        for a, b in zip(joints, joints[1:]):
            count = max(4, round((b - a) / 0.3))
            tone = vary(PAVING, 0.05)
            slab(a + 0.004, b - 0.004, z - width / 2 + 0.004, z + width / 2 - 0.004, tone, count)
    middle = (left + right) / 2
    box('steel', (middle, DECK_Y - 0.1, (back + DECK_FRONT) / 2), (right - left - 0.01, 0.05, DECK_FRONT - back - 0.03), 0.006,
        STEEL)  # fmt: skip
    rim = shade(STEEL, 1.35)
    beam('steel', [(left, DECK_Y - 0.075, DECK_FRONT - 0.02), (right, DECK_Y - 0.075, DECK_FRONT - 0.02)], 0.045, 0.158, rim,
         side=(0, 0, 1), chamfer=0.01)  # fmt: skip
    for x in DECK_ENDS:
        beam('steel', [(x, DECK_Y - 0.075, back), (x, DECK_Y - 0.075, DECK_FRONT + 0.002)], 0.045, 0.158, rim, chamfer=0.01)
    for x in RIB_X[:3]:
        if x not in DECK_ENDS:
            beam('steel', [(x, DECK_Y - 0.17, 1.9), (x, DECK_Y - 0.17, DECK_FRONT - 0.12)], 0.1, 0.1, STEEL)
        # From the column's foot to the front edge, so that nothing stands in the way of the steps.
        beam('steel', [(x, 0.47, POST_Z + 0.05), (x, DECK_Y - 0.2, 3.3)], 0.06, 0.07, STEEL)
    build_steps()


def slab(x0: float, x1: float, z0: float, z1: float, tone: kit.Color, count: int) -> None:
    """A cast slab with a soft edge. Its color carries the wear, so it has vertices inside."""
    top, soft = DECK_Y, 0.014
    xs = [x0, x0 + soft * 0.3, x0 + soft, *(x0 + (x1 - x0) * k / count for k in range(1, count)), x1 - soft, x1 - soft * 0.3, x1]
    zs = [z0, z0 + soft * 0.3, z0 + soft, *(z0 + (z1 - z0) * k / 4 for k in (1, 2, 3)), z1 - soft, z1 - soft * 0.3, z1]
    drop = {0: soft, 1: soft * 0.3}
    points, tones = [], []
    for j, z in enumerate(zs):
        for i, x in enumerate(xs):
            edge = min(i, j, len(xs) - 1 - i, len(zs) - 1 - j)
            points.append((x, top - drop.get(edge, 0), z))
            tones.append(shade(tone, footfall(x, z) * (1.12 if edge < 3 else 1)))
    n = len(xs)
    faces = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(zs) - 1) for i in range(n - 1)]
    emit('earth', points, faces, tones, facing=(0, 1, 0))
    ring = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    loft('earth', [[(x, y, z) for x, z in ring] for y in (top - soft, top - 0.08)], shade(tone, 0.8), caps=(False, True))


def build_end_wall() -> None:
    """A round window beside the beds, with a curtain."""
    y, z, x = 2.42, -0.72, BODY_HALF_X
    outline = lambda r, d: [
        (x + d, y + r * math.cos(2 * math.pi * i / 32), z + r * math.sin(2 * math.pi * i / 32)) for i in range(32)
    ]
    loft('steel', [outline(r, d) for r, d in ((0.47, -0.1), (0.47, 0.115), (0.445, 0.14), (0.385, 0.14), (0.37, 0.12),
                                              (0.355, 0.02), (0.355, -0.1))], shade(STEEL, 1.35), ring=True)  # fmt: skip
    for i in range(8):
        a = math.pi / 4 * (i + 0.5)
        lathe('steel', [(0, 0), (0.018, 0), (0.018, 0.01), (0, 0.014)],
              (x + 0.139, y + 0.415 * math.cos(a), z + 0.415 * math.sin(a)), 6, shade(STEEL, 2.6), turned('z', -90))  # fmt: skip
    build_nook(outline)
    emit('glass', outline(0.36, 0.03), [tuple(range(32))], facing=(1, 0, 0))


def build_nook(outline) -> None:
    """Behind the round window: a deep, padded nook to read in, lit by its own small lamp."""
    x, y, z = BODY_HALF_X, 2.42, -0.72
    depth = -0.99
    quilt = [(0.352, 0.05), (0.352, -0.03)]
    for k in range(4):
        quilt += [(0.33, -0.09 - 0.24 * k), (0.326, -0.15 - 0.24 * k), (0.33, -0.21 - 0.24 * k), (0.352, -0.27 - 0.24 * k)]
    loft('room-nook', [outline(r, d) for r, d in quilt], (0.56, 0.46, 0.34), caps=(False, False),
         inward=True)  # fmt: skip
    emit('room-nook', outline(0.352, depth + 0.002), [tuple(range(32))], (0.42, 0.52, 0.42), facing=(1, 0, 0))
    lathe('glow-lamp', [(0.05, 0), (0.045, 0.02), (0.0, 0.03)], (x + depth, y + 0.13, z - 0.1), 14, turn=turned('z', -90), facing=(1, 0, 0))
    # Pillow, blanket, and three books.
    cushion('room-nook', (x - 0.72, y - 0.2, z + 0.02), (0.2, 0.3, 0.46), (0.80, 0.72, 0.58), turned('z', 14))
    for k in range(2):
        cushion('room-nook', (x - 0.36, y - 0.295 + 0.05 * k, z - 0.02), (0.44, 0.055, 0.34 + 0.06 * k),
                ((0.62, 0.30, 0.10), (0.55, 0.16, 0.07))[k], turned('y', 3 * k))  # fmt: skip
    for k, tone in enumerate(((0.12, 0.2, 0.2), (0.7, 0.62, 0.48))):
        box('room-nook', (x - 0.3, y - 0.2 + 0.03 * k, z - 0.05), (0.15, 0.026, 0.21), 0.004, tone, turned('y', 12 - 30 * k))


def build_bottles() -> None:
    """Air and water stand below the brim. The rail that holds them runs from column to column."""
    rail_z = POST_Z - 0.02
    x0, x1 = RIB_X[2], RIB_X[3]
    middle = (x0 + x1) / 2
    r, z = 0.24, rail_z + 0.31
    for y in (0.82, 1.62):
        tube('steel', [(x0, y, rail_z), (x1, y, rail_z)], 0.026, 12, shade(STEEL, 1.5))
        for x in (x0, x1):
            lathe('steel', [(0.075, -0.06), (0.105, -0.055), (0.105, 0.055), (0.075, 0.06)], (x, y, POST_Z), 16, shade(STEEL, 1.7))
    cast_slab(middle, z, 0.65, 0.36, 0.15)
    sand_around(middle, z, 0.65, 0.36)
    for k, x in enumerate((middle - 0.3, middle + 0.3)):
        lathe('steel', [(r - 0.04, 0.145), (r - 0.02, 0.145), (r - 0.01, 0.16), (r - 0.01, 0.3), (r - 0.04, 0.3)], (x, 0, z), 26, shade(STEEL, 1.3))
        body = shade(SHELL, 0.92) if k == 0 else shade(COAT, 1.25)
        lathe('shell', [(0, 0.24), (r * 0.55, 0.25), (r * 0.8, 0.28), (r * 0.95, 0.34), (r, 0.42), (r, 1.72), (r * 0.985, 1.77), (r * 0.94, 1.82), (r * 0.86, 1.875), (r * 0.76, 1.915),
                        (r * 0.66, 1.945), (0.08, 1.985), (0.06, 2.0), (0, 2.0)], (x, 0, z), 30, body)  # fmt: skip
        lathe('steel', [(0, 1.98), (0.052, 1.98), (0.052, 2.05), (0.032, 2.06), (0.032, 2.11), (0.075, 2.115), (0.08, 2.125), (0.075, 2.145),
                        (0, 2.145)], (x, 0, z), 16, shade(STEEL, 1.6))  # fmt: skip
        for y in (0.82, 1.62):
            lathe('steel', [(r - 0.01, y - 0.028), (r + 0.01, y - 0.028), (r + 0.01, y + 0.028), (r - 0.01, y + 0.028)], (x, 0, z), 30,
                  shade(STEEL, 1.3))  # fmt: skip
            box('steel', (x, y, z - r - 0.03), (0.1, 0.07, 0.09), 0.008, shade(STEEL, 1.6))
        tube('steel', rounded([(x, 2.03, z - 0.03), (x, 2.03, z - 0.3), (x, 1.9, z - 0.42), (x, 1.9, z - 0.74)], 0.08), 0.018, 8,
             shade(STEEL, 1.8))  # fmt: skip
        lathe('steel', [(0, 0), (0.06, 0), (0.06, 0.02), (0.03, 0.03), (0.03, 0.06), (0, 0.06)], (x, 1.9, FRONT_Z + 0.08), 14, shade(STEEL, 1.5),
              turned('x', 90))  # fmt: skip


def rounded(points: list, radius: float, steps: int = 6) -> list[Vector]:
    """Replaces every corner of a path with an arc, as a pipe bender does."""
    p = [Vector(q) for q in points]
    result = [p[0]]
    for before, corner, after in zip(p, p[1:], p[2:]):
        a = corner + (before - corner).normalized() * min(radius, (before - corner).length * 0.49)
        b = corner + (after - corner).normalized() * min(radius, (after - corner).length * 0.49)
        for k in range(steps + 1):
            t = k / steps
            result.append(a * (1 - t) ** 2 + corner * (2 * t * (1 - t)) + b * t * t)
    return [*result, p[-1]]


def build_stones() -> None:
    """Finds from walks, sorted by size on the sill."""
    for k in range(6):
        stone((-0.95 + 0.17 * k + 0.02 * k * k, SHELF_TOP + 0.007, SHELF_Z), 0.058 - 0.0065 * k, k)


def stone(at: tuple[float, float, float], size: float, seed: int) -> None:
    phase = seed * 1.7
    loops = []
    for r, y in ((0.8, -0.12), (0.95, 0.1), (1.0, 0.36), (0.86, 0.58), (0.5, 0.74), (0.12, 0.78)):
        loops.append([
            (at[0] + size * r * math.cos(a) * (1.15 + 0.14 * math.sin(2 * a + phase)),
             at[1] + size * y * (1 + 0.1 * math.sin(a + phase)),
             at[2] + size * r * math.sin(a) * (0.9 + 0.12 * math.sin(3 * a + phase)))
            for a in (2 * math.pi * i / 10 for i in range(10))
        ])  # fmt: skip
    loft('earth', loops, vary([(0.33, 0.17, 0.10), (0.16, 0.14, 0.13), (0.46, 0.34, 0.24)][seed % 3], 0.15))


def hooded_lamp(x: float, z: float) -> None:
    """The one outdoor lamp of the house. It hangs where hands need light: at the door and the valves.
    Its rim is on the line of the door frame and the window frame."""
    y = HEAD_Y
    lathe('steel', [(0.0, 0.10), (0.07, 0.095), (0.11, 0.07), (0.135, 0.04), (0.15, 0.0), (0.142, 0.0), (0.12, 0.045), (0.06, 0.08),
                    (0, 0.083)], (x, y, z), 26, shade(STEEL, 1.4))  # fmt: skip
    lathe('glow-lamp', [(0, -0.01), (0.03, 0.0), (0.045, 0.03), (0.03, 0.06), (0, 0.07)], (x, y, z), 14)
    top = roof_point(x, s_at_z(z), LINING_BOTTOM).y
    lathe('steel', [(0.011, 0.09), (0.011, top - y - 0.03), (0.045, top - y - 0.026), (0.05, top - y + 0.03)], (x, y, z), 10, shade(STEEL, 1.4))


def crest(x: float) -> float:
    """Height of the sand where it meets the back of the shell."""
    rise = 1.02 + 0.2 * math.sin(x * 0.5 + 0.9)
    return rise * (1 - 0.5 * smoothstep(1.6, 5.8, abs(x))) * (1 - smoothstep(5.4, 10.4, abs(x)))


def back_z(y: float) -> float:
    """Where the outside of the plates is on the back slope at a height."""
    k = min(range(230, 401), key=lambda k: abs(roof_point(0, k / 400, 0.1).y - y))
    return roof_point(0, k / 400, 0.1).z


BACK_Z = [back_z(k * 0.05) for k in range(40)]


def meeting_z(x: float) -> float:
    f = min(crest(x) / 0.05, 38)
    return BACK_Z[int(f)] + (BACK_Z[int(f) + 1] - BACK_Z[int(f)]) * (f - int(f))


def distance_to(standing: tuple[float, float, float, float], x: float, z: float) -> float:
    """Signed distance to the outline of something that stands in the sand."""
    cx, cz, half_x, half_z = standing
    if half_z == 0:
        return math.hypot(x - cx, z - cz) - half_x
    dx, dz = abs(x - cx) - half_x, abs(z - cz) - half_z
    return math.hypot(max(dx, 0), max(dz, 0)) + min(max(dx, dz), 0)


# The way that everybody takes from the steps, one stride after the other.
WALK = [(-3.32, 5.86, 4), (-2.98, 6.36, 10), (-3.02, 6.98, 16), (-2.5, 7.4, 24), (-2.42, 8.02, 30), (-1.8, 8.3, 36), (-1.62, 8.9, 38)]


def distance_to_print(step: tuple[float, float, float], x: float, z: float) -> float:
    a = math.radians(step[2])
    dx, dz = x - step[0], z - step[1]
    along = dx * math.sin(a) + dz * math.cos(a)
    across = dx * math.cos(a) - dz * math.sin(a)
    along -= min(max(along, -0.1), 0.1)
    return math.hypot(along, across) - 0.062


def emerging(standing: tuple[float, float, float, float], dune: float) -> float:
    """0 where the dune has buried a footing, whose trace must then not show."""
    return 1 - smoothstep(0.03, 0.13, dune) if standing[3] > 1 else 1


def sand_height(x: float, z: float) -> float:
    """One surface: the dune against the shell, the rings around what stands in it, and footprints."""
    top, meet = crest(x), meeting_z(x)
    start = -10.3 + 0.5 * math.sin(x * 0.6)
    if z < meet:
        t = min(max((z - start) / (meet - start), 0), 1)
        dune = top * t**2.1
    else:
        # Beside the shell the heap runs out toward the front; under the shell it ends inside it.
        reach = 1.3 + 1.7 * top
        beside = 0.5 + 0.5 * math.cos(math.pi * min((z - meet) / reach, 1))
        within = 1 - smoothstep(0.0, 0.11, z - meet)
        share = smoothstep(4.75, 5.15, abs(x))
        dune = top * (beside**1.5 * share + within * (1 - share))
    dune = max(dune, 0)
    total = dune**3
    for standing in STANDING:
        d = distance_to(standing, x, z)
        # The wind comes from behind: the heap is longer on the lee side.
        wide = 0.34 + 0.3 * smoothstep(-0.3, 0.6, z - standing[1])
        if d < wide:
            total += (0.036 * (1 - smoothstep(0.02, wide, d)) * emerging(standing, dune)) ** 3
    total = total ** (1 / 3)
    path = min(math.hypot(x - px, z - pz) for px, pz, _ in WALK)
    total = max(total, 0.024 * (1 - smoothstep(0.3, 1.0, path)))
    for step in WALK:
        d = distance_to_print(step, x, z)
        if d < 0.12:
            total += -0.017 * (1 - smoothstep(-0.022, 0.008, d)) + 0.006 * math.exp(-(((d - 0.026) / 0.018) ** 2))
    yard = math.hypot(max(abs(x) - 5.7, 0), max(z - 5.6, -5 - z, 0))
    return total + 0.007 * (1 - smoothstep(0.8, 1.5, yard)) - 0.003


def sand_contact(x: float, z: float) -> tuple[float, float]:
    """Distances to the nearest contact line and to the nearest footprint."""
    # Slabs have long straight edges, which need fewer vertices than plates and discs.
    near = min(abs(distance_to(standing, x, z)) + (0.05 if standing[3] > 0.32 else 0) for standing in STANDING)
    if abs(x) < 5.7:
        near = min(near, abs(z - meeting_z(x) - 0.06) * 0.8)
    return near, min(abs(distance_to_print(step, x, z)) for step in WALK)


def build_sand() -> None:
    """The sand is one smooth mesh, fine along the lines where something stands in it."""
    for side in (-1, 1):
        x0, x1, z0, z1 = END_FOOTING
        sand_around(side * (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2)
    spots: set[tuple[int, int]] = set()
    unit = 0.02

    def divide(i: int, j: int, size: int) -> None:
        middle = (i + size / 2) * unit, (j + size / 2) * unit
        near, step = sand_contact(*middle)
        wide = size * unit
        if size > 1 and (wide > 0.09 + 1.0 * max(near - wide * 0.7, 0) or wide > 0.041 + 1.6 * max(step - wide * 0.7, 0)):
            half = size // 2
            for a, b in ((0, 0), (half, 0), (0, half), (half, half)):
                divide(i + a, j + b, half)
            return
        spots.update(((i, j), (i + size, j), (i, j + size), (i + size, j + size)))

    cell = 64
    for i in range(-9, 9):
        for j in range(-9, 8):
            divide(i * cell, j * cell, cell)
    flat = [Vector((i * unit, j * unit)) for i, j in sorted(spots)]
    result = delaunay_2d_cdt(flat, [], [], 0, 1e-6)
    points = [(p.x, sand_height(p.x, p.y), p.y) for p in result[0]]
    # Left out: what lies under the plain, and what a slab or a plate covers.
    covered = [
        p[1] < -0.001 or any(distance_to(standing, p[0], p[2]) < -0.06 and emerging(standing, p[1]) > 0.5 for standing in STANDING)
        for p in points
    ]  # fmt: skip
    faces = [tuple(face) for face in result[2] if not all(covered[i] for i in face)]
    index = {old: new for new, old in enumerate(sorted({i for face in faces for i in face}))}
    emit('ground', [points[i] for i in index], [tuple(index[i] for i in face) for face in faces], facing=(0, 1, 0))


def build_boots() -> None:
    """Overboots stay outside, so that the dust does too: one large pair, one small."""
    left = -WINDOW_W - 0.15
    y, z = DECK_Y, 2.1
    # A folded tray, flush with the left edge of the window above it.
    wide, deep = 0.86, 0.42
    box('steel', (left + wide / 2, y + 0.008, z), (wide, 0.016, deep), 0.003, shade(STEEL, 1.5))
    for side in (-1, 1):
        box('steel', (left + wide / 2, y + 0.022, z + side * (deep / 2 - 0.006)), (wide, 0.044, 0.012), 0.003, shade(STEEL, 1.8))
        box('steel', (left + wide / 2 + side * (wide / 2 - 0.006), y + 0.022, z), (0.012, 0.044, deep), 0.003, shade(STEEL, 1.8))
    boot((left + 0.13, y + 0.016, z), 1, 4)
    boot((left + 0.31, y + 0.016, z + 0.01), 1, -7)
    boot((left + 0.55, y + 0.016, z - 0.04), 0.66, 3)
    boot((left + 0.68, y + 0.016, z - 0.02), 0.66, -14)


def boot(at: tuple[float, float, float], size: float, degrees: float) -> None:
    turn = Matrix.Translation(Vector(at)) @ turned('y', degrees) @ Matrix.Scale(size, 4)

    def ring(y: float, half_x: float, half_z: float, z: float, slope: float = 0) -> list:
        return [(p, y + slope * q, z + q) for p, q in rounded_rectangle(half_x, half_z, half_x * 0.92, 3)]

    sole = [ring(0, 0.055, 0.145, 0.02), ring(0.004, 0.062, 0.155, 0.02), ring(0.036, 0.063, 0.157, 0.02), ring(0.042, 0.058, 0.15, 0.02)]
    loft('steel', sole, shade(STEEL, 1.1), transform=turn)
    upper = [ring(0.038, 0.056, 0.148, 0.02), ring(0.07, 0.058, 0.146, 0.018), ring(0.10, 0.056, 0.128, 0.0, -0.1), ring(0.135, 0.053, 0.1, -0.028, -0.18),
             ring(0.175, 0.052, 0.082, -0.044, -0.12), ring(0.21, 0.054, 0.077, -0.048), ring(0.30, 0.062, 0.082, -0.05), ring(0.36, 0.066, 0.086, -0.05),
             ring(0.375, 0.07, 0.09, -0.05), ring(0.39, 0.066, 0.086, -0.05), ring(0.385, 0.056, 0.076, -0.05), ring(0.25, 0.046, 0.064, -0.05)]  # fmt: skip
    pale = (0.52, 0.47, 0.38)
    dusty = (0.42, 0.25, 0.16)
    tones = [dusty, dusty, shade(pale, 0.8), *[pale] * 5, *[shade(DOOR, 0.9)] * 2, *[shade(pale, 0.4)] * 2]
    loft('wool', upper, tones, transform=turn)
    # One strap over the instep keeps it on.
    loft('steel', [ring(0.168, 0.0555, 0.087, -0.043, -0.13), ring(0.192, 0.0575, 0.084, -0.046, -0.07)], shade(STEEL, 1.6), transform=turn)


def build_steps() -> None:
    for i in range(3):
        y = DECK_Y - 0.22 * (i + 1)
        z = DECK_FRONT + 0.17 + 0.3 * i
        box('earth', (DOOR_X, y - 0.035, z), (1.44, 0.07, 0.31), 0.016, shade(PAVING, 1.25))
        # The nose is a steel strip, bright from boots.
        box('steel', (DOOR_X, y - 0.02, z + 0.15), (1.44, 0.045, 0.03), 0.008, shade(STEEL, 2.6))
    for side in (-0.74, 0.74):
        beam('steel', [(DOOR_X + side, DECK_Y - 0.1, DECK_FRONT - 0.01), (DOOR_X + side, 0.09, DECK_FRONT + 0.99)],
             0.035, 0.2, shade(STEEL, 1.35), chamfer=0.008)  # fmt: skip
    # One rail: a person in a stiff suit cannot see the steps.
    rail = DOOR_X - 0.74
    path = rounded([(rail, DECK_Y - 0.03, DECK_FRONT - 0.22), (rail, DECK_Y + 0.92, DECK_FRONT - 0.22),
                    (rail, 0.98, DECK_FRONT + 0.98), (rail, 0.02, DECK_FRONT + 0.98)], 0.2)  # fmt: skip
    path = path[:8] + [path[7].lerp(path[8], k / 9) for k in range(1, 9)] + path[8:]
    # Hands polished it where people reach for it first.
    wear = [1.5 + 3.2 * math.exp(-(((p.z - DECK_FRONT - 0.2) / 0.3) ** 2)) for p in path]
    tube('steel', path, 0.024, 12, [shade(STEEL, w) for w in wear])
    lathe('steel', [(0.07, -0.01), (0.07, 0.012), (0.03, 0.02), (0.03, 0.05)], (rail, DECK_Y, DECK_FRONT - 0.22), 14, shade(STEEL, 1.6))
    # The landing: a slab of the same casting, partly taken back by the sand.
    z = DECK_FRONT + 1.2
    cast_slab(DOOR_X, z, 1.0, 0.55, 0.087)
    sand_around(DOOR_X, z, 1.0, 0.55)


def finish() -> None:
    closed = [n for n in kit.SINKS if n not in ('ground', 'glass')]
    kit.drop_hidden_faces([n for n in closed if not n.endswith('~')], [*closed, 'ground'])
    kit.drop_deep_faces(closed, -0.12)
    kit.merge_kept()
    outside = [n for n in kit.SINKS if n not in ('glass', 'ground') and not n.startswith('room')]
    tree = kit.tree_of(outside)
    for name in outside:
        if not name.startswith('glow'):
            kit.bake_occlusion(name, tree, 0.9, 0.75, 16)
    kit.bake_occlusion('ground', tree, 1.1, 0.72, 48)
    sand = kit.SINKS['ground']
    for i, p in enumerate(sand.vertices):
        # The last centimeters before a contact line, which the rays are too coarse to find.
        dark = 0.0
        for standing in STANDING:
            near = distance_to(standing, p.x, p.z)
            dark = max(dark, math.exp(-((near / 0.07) ** 2)) * emerging(standing, p.y))
        if abs(p.x) < ROOF_REACH:
            dark = max(dark, math.exp(-(((p.z - meeting_z(p.x)) / 0.12) ** 2)))
        sand.colors[i] = shade(sand.colors[i], 1 - 0.3 * dark)
    # The cut edge lies under the frame of the round window. Its darkness must not run out over the cloth.
    coat = kit.SINKS['coat']
    for i, p in enumerate(coat.vertices):
        if p.x > 3.8 and math.hypot(p.y - 2.42, p.z + 0.72) < 0.42:
            coat.colors[i] = shade(COAT, 0.8)
        elif coat.colors[i][0] < COAT[0] * 0.5:
            coat.colors[i] = shade(COAT, 0.5)
    for name in ('room-lock', 'room-nook'):
        kit.bake_occlusion(name, kit.tree_of([name]), 0.3, 0.8, 18)
    room = ['room', 'room-gloss']
    inside = kit.tree_of(room)
    for name in room:
        kit.bake_occlusion(name, inside, 0.6, 0.8, 18)
        kit.bake_lamp_shadow(name, inside, LAMP, 0.13, 0.42, 14)
    export()


# base color is white where vertex colors carry the color; roughness, metalness
MATERIALS: dict[str, tuple[float, float]] = {
    'tile': (0.5, 0),
    'earth': (0.95, 0),
    'coat': (0.86, 0),
    'steel': (0.55, 0.2),
    'shell': (0.42, 0),
    'wool': (0.9, 0),
    'glass': (0.06, 0),
    'ground': (1, 0),
    'room': (0.75, 0),
    'room-gloss': (0.3, 0),
    'room-lock': (0.5, 0),
    'room-nook': (0.8, 0),
}
GLOWS: dict[str, tuple[kit.Color, float]] = {
    'glow-lamp': ((1.0, 0.62, 0.3), 5.0),
    'glow-port': ((1.0, 0.6, 0.29), 1.75),
}


def create_material(name: str) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes['Principled BSDF']
    if name in GLOWS:
        color, strength = GLOWS[name]
        shader.inputs['Base Color'].default_value = (0, 0, 0, 1)
        shader.inputs['Emission Color'].default_value = (*color, 1)
        shader.inputs['Emission Strength'].default_value = strength
        shader.inputs['Roughness'].default_value = 1
    else:
        roughness, metalness = MATERIALS[name]
        shader.inputs['Base Color'].default_value = (1, 1, 1, 1) if name != 'glass' else (0.72, 0.78, 0.74, 1)
        shader.inputs['Roughness'].default_value = roughness
        shader.inputs['Metallic'].default_value = metalness
    material.use_backface_culling = name != 'glass'
    return material


def export() -> None:
    for name in kit.SINKS:
        kit.make_object(name, create_material(name))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT),
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_texcoords=False,
        export_vertex_color='ACTIVE',
        export_animations=False,
        export_skins=False,
        export_morph=False,
    )
    kit.pack_normals(OUTPUT)
    total = 0
    for name, sink in kit.SINKS.items():
        count = sum(len(f) - 2 for f in sink.faces)
        total += count
        print(f'{name:14} {count:7} triangles')
    print(f'{"total":14} {total:7} triangles, {OUTPUT.stat().st_size / 1e6:.2f} MB, {time.time() - started:.0f} s')


bpy.ops.wm.read_factory_settings(use_empty=True)
build_roof()
build_body()
build_main_window()
build_airlock()
build_deck()
build_end_wall()
build_bottles()
build_stones()
build_boots()
hooded_lamp(DOOR_X, DOOR_Z + 1.28)
hooded_lamp((RIB_X[2] + RIB_X[3]) / 2, FRONT_Z + 0.62)
build_sand()
try:
    import interior

    interior.build(LAMP, FLOOR_Y)
except ModuleNotFoundError:
    pass
finish()
