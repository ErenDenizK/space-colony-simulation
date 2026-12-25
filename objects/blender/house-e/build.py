"""Builds house-e: a padded body on short legs under a separate, heavy roof of ground-made slabs.

Run: /opt/blender-env/bin/python blender/house-e/build.py
Writes public/models/house-e.glb. Coordinates are explained in meshkit.py.

Two structures that never touch each other:
- The roof stands on its own four arched ribs. In the back they spring from the ground; in front
  they rest on posts beside the openings, and the brim is carried by braces. It holds the mass
  that stops radiation, and it takes the dust.
- The body is a pressure vessel in a quilted coat, on six screw feet, with a drum-shaped airlock.
"""

from __future__ import annotations

import math
import random
import sys
import time
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).parent))
import meshkit as kit  # noqa: E402
from meshkit import beam, box, cushion, emit, hexahedron, lathe, loft, rounded_rectangle, shade, tube, turned  # noqa: E402

OUTPUT = Path(__file__).parents[2] / 'public' / 'models' / 'house-e.glb'
rng = random.Random(7)
started = time.time()

# ------------------------------------------------------------------ colors (linear)

TILE = (0.050, 0.058, 0.066)
NEW_TILE = (0.115, 0.098, 0.086)
CORE = (0.30, 0.17, 0.11)
BOARD = (0.40, 0.385, 0.33)
TIMBER = (0.115, 0.066, 0.042)
DECK = (0.30, 0.215, 0.145)
COAT = (0.34, 0.42, 0.375)
STEEL = (0.075, 0.07, 0.066)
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
    (4.65, 3.52), (3.0, 4.02), (1.5, 4.84), (0.15, 5.36),
    (-1.25, 5.06), (-2.55, 4.14), (-3.6, 2.8), (-4.45, 1.38),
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


def half_length(s: float) -> float:
    """The ridge reaches farther than the eaves, so it also shelters the two end walls."""
    if s < RIDGE_S:
        return 5.25 + 0.6 * smoothstep(0, 1, s / RIDGE_S)
    return 5.25 + 0.6 * smoothstep(0, 1, (1 - s) / (1 - RIDGE_S))


def roof_point(x: float, s: float, offset: float = 0) -> Vector:
    point, normal = curve_at(s)
    side = min(abs(x) / half_length(s), 1.05)
    front = 1 - smoothstep(0, RIDGE_S, s)
    lift = 0.44 * side**3 * front + 0.3 * side**3 * (1 - front) * smoothstep(1, RIDGE_S, s)
    bow = 0.22 * (1 - side**2) * front
    return Vector((x, point.y + normal.y * offset + lift, point.x + normal.x * offset + bow))


def s_at_z(z: float) -> float:
    return min(range(401), key=lambda i: abs(CURVE[i][0] - z)) / 400


def build_skylight() -> None:
    """A lens in the back slope. It feeds daylight to the beds; at night it shows that someone is home."""
    x, s = 1.21, s_at_z(-2.62)
    point, normal = curve_at(s)
    axis = Vector((0, normal.y, normal.x))
    turn = Vector((0, 1, 0)).rotation_difference(axis).to_matrix().to_4x4()
    at = tuple(roof_point(x, s, 0.1))
    lathe('steel', [(0.5, -0.12), (0.5, 0.115), (0.47, 0.14), (0.44, 0.14), (0.43, 0.13), (0.43, -0.12)], at, 28,
          shade(STEEL, 1.5), turn)  # fmt: skip
    lathe('shell', [(0.425, -0.1), (0.425, 0.27), (0.405, 0.295), (0.355, 0.295), (0.33, 0.27), (0.33, 0.14), (0.0, 0.13)], at, 28,
          shade(SHELL, 0.9), turn)  # fmt: skip
    lathe('glow-port', [(0.328, 0.155), (0.16, 0.16), (0.0, 0.16)], at, 24, turn=turn, facing=tuple(axis))
    lathe('glass', [(0.345, 0.27), (0.29, 0.31), (0.18, 0.34), (0.0, 0.352)], at, 24, turn=turn, facing=tuple(axis))
    for k in range(8):
        a = math.pi / 4 * (k + 0.5)
        bolt = Vector(at) + turn @ Vector((0.455 * math.cos(a), 0.138, 0.455 * math.sin(a)))
        lathe('steel', [(0.018, -0.01), (0.018, 0.012), (0, 0.016)], tuple(bolt), 6, shade(STEEL, 2.6), turn)


def build_roof_ladder() -> None:
    """Someone climbs up to wipe the dust from the lens. The ladder hangs from the ring and ends at knee height."""
    x, first = 1.21, s_at_z(-2.62) + 0.56 / ROOF_LENGTH
    color = shade(BOARD, 0.95)
    reach = [roof_point(x, first + (1.0 - first) * k / 6, 0.25) for k in range(7)]
    heading = (reach[-1] - reach[-2]).normalized()
    reach.append(reach[-1] + heading * ((reach[-1].y - 0.42) / -heading.y))
    for side in (-1, 1):
        beam('wood', [p + Vector((side * 0.21, 0, 0)) for p in reach], 0.035, 0.06, color, chamfer=0.008)
        top = reach[0] + Vector((side * 0.21, 0, 0))
        tube('steel', [top - heading * -0.05, top - heading * 0.09, top - heading * 0.2 - Vector((0, 0.08, 0))], 0.013, 6,
             shade(STEEL, 1.8))  # fmt: skip
    travelled, want = 0.0, 0.16
    for a, b in zip(reach, reach[1:]):
        length = (b - a).length
        while want <= travelled + length:
            at = a.lerp(b, (want - travelled) / length)
            tube('wood', [at - Vector((0.21, 0, 0)), at + Vector((0.21, 0, 0))], 0.015, 6, shade(color, 1.15))
            want += 0.31
        travelled += length


def build_roof() -> None:
    build_skylight()
    build_roof_ladder()
    build_slabs()
    build_core()
    build_soffit()
    build_frame()


PLATE_THICKNESS = 0.085


def plate(x0: float, x1: float, low: float, high: float, color: kit.Color) -> None:
    """One cast plate of melted ground. Its nose lies on the plate below; its tail is tucked under."""
    thickness, bevel = PLATE_THICKNESS, 0.022
    droop = rng.uniform(-0.006, 0.008)
    length = abs(high - low) * ROOF_LENGTH
    edge = bevel / length
    raised = lambda t: (thickness * 1.02 + droop) * (1 - t) + 0.004 * t
    outline = [(edge, thickness), (0.5, thickness), (1, thickness), (1, 0), (edge, 0), (0, bevel),
               (0, thickness - bevel)]  # fmt: skip
    # Noses are rubbed pale by the brooms that clear the dust.
    worn = shade(color, 2.3)
    tones = [shade(color, 1.35), color, color, color, color, worn, worn]
    columns = 3
    stations = [(0, bevel), (bevel, 0)]
    stations += [((x1 - x0) * c / columns, 0) for c in range(1, columns)]
    stations += [(x1 - x0 - bevel, 0), (x1 - x0, bevel)]
    loops = []
    for along, inset in stations:
        loop = []
        for t, up in outline:
            s = low + (high - low) * min(max(t, inset / length), 1 - inset / length)
            reach = half_length(s)
            x = min(max(x0 + along, -reach + inset * 0.5), reach - inset * 0.5)
            loop.append(roof_point(x, s, raised(t) + min(max(up, inset), thickness - inset)))
        loops.append(loop)
    loft('tile', loops, tones * len(loops))


JOINTS = (-6.2, -3.2, -1.6, 0.27, 2.15, 3.6, 6.2)


def build_slabs() -> None:
    for front in (True, False):
        share = RIDGE_S if front else 1 - RIDGE_S
        rows = round(share * ROOF_LENGTH / 0.88)
        overlap = 0.1 / ROOF_LENGTH
        for row in range(rows):
            step = share / rows
            if front:
                low, high = row * step - 0.012, (row + 1) * step + overlap
            else:
                low, high = 1 - row * step + 0.012, 1 - (row + 1) * step - overlap
            for a, b in zip(JOINTS, JOINTS[1:]):
                reach = half_length((low + high) / 2) + 0.05
                color = vary(TILE, 0.17)
                if not front and (row, a) in ((1, -1.6), (3, -3.2)):
                    # Two plates broke and were cast again, from the ground of another year.
                    color = NEW_TILE
                plate(max(a, -reach) + 0.005, min(b, reach) - 0.005, low, high, color)
            for x in JOINTS[1:-1]:
                hook(x, low, 1 if high > low else -1)
    build_ridge()


def hook(x: float, low: float, direction: int) -> None:
    """A bent steel hook holds the noses of two plates. Without wind-proof mortar, hooks can be undone."""
    t = PLATE_THICKNESS
    unit = direction / ROOF_LENGTH
    profile = [(0.17, 2 * t + 0.004), (0.17, 2 * t + 0.018), (-0.016, 2 * t + 0.022), (-0.024, 2 * t + 0.012),
               (-0.024, t * 0.95), (-0.002, t * 0.95), (-0.002, 2 * t + 0.004)]  # fmt: skip
    slope = PLATE_THICKNESS / 0.98
    loops = [
        [roof_point(x + side * 0.045, low + along * unit, up - max(along, 0) * slope) for along, up in profile]
        for side in (-1, 1)
    ]
    loft('steel', loops, shade(STEEL, 1.9))


def build_ridge() -> None:
    reach = 0.42 / ROOF_LENGTH
    for a, b in zip(JOINTS, JOINTS[1:]):
        half = half_length(RIDGE_S) + 0.06
        x0, x1 = max(a, -half) + 0.005, min(b, half) - 0.005
        loops = []
        stations = [x0, x0 + 0.02, *(x0 + (x1 - x0) * k / 4 for k in (1, 2, 3)), x1 - 0.02, x1]
        for i, x in enumerate(stations):
            inset = 0.018 if i in (0, len(stations) - 1) else 0
            top, bottom = [], []
            for k in range(11):
                u = k / 5 - 1
                s = RIDGE_S + reach * u
                # The cap follows the curve and rests with both noses on the last plates.
                base = 0.085 + 0.045 * (1 - u * u)
                nose = 0.02 if k in (0, 10) else 0
                top.append(roof_point(x, s, base + PLATE_THICKNESS - inset - nose))
                bottom.append(roof_point(x, s, base + inset + nose * 0.5))
            loops.append(top + bottom[::-1])
        loft('tile', loops, vary(TILE, 0.12))


def sheet(
    material: str, top: float, bottom: float, inset: float, color: kit.Color, thin: float = 0
) -> None:
    """A closed layer of the roof. `thin` tapers it toward the eaves."""
    columns, rows = 10, 18
    loops = []
    for r in range(rows + 1):
        s = inset / ROOF_LENGTH + (1 - 2 * inset / ROOF_LENGTH) * r / rows
        reach = half_length(s) - inset
        taper = 1 - thin * (1 - math.sin(math.pi * r / rows) ** 0.6)
        upper = [
            roof_point(-reach + 2 * reach * c / columns, s, top) for c in range(columns + 1)
        ]
        lower = [
            roof_point(reach - 2 * reach * c / columns, s, top + (bottom - top) * taper)
            for c in range(columns + 1)
        ]
        loops.append(upper + lower)
    loft(material, loops, color)


CORE_BOTTOM = -0.24


def build_core() -> None:
    sheet('tile', 0.0, -0.05, 0.03, shade(TILE, 0.8))
    # Packed ground: the mass that stops radiation. Boards close it on all four sides.
    sheet('earth', -0.05, CORE_BOTTOM, 0.075, CORE)
    middle, high = -0.145, 0.255
    trim = shade(BOARD, 0.42)
    for side in (-1, 1):
        path = [roof_point(side * (half_length(s) - 0.055), s, middle) for s in (k / 18 for k in range(19))]
        beam('wood', path, 0.05, high, trim, chamfer=0.008)
    for s in (0.0, 1.0):
        normal = curve_at(s)[1]
        reach = half_length(s) - 0.035
        path = [roof_point(-reach + 2 * reach * k / 12, s, middle) for k in range(13)]
        beam('wood', path, 0.05, high, trim, side=(0, -normal.x, normal.y), chamfer=0.008)


def build_soffit() -> None:
    rows = 27
    for r in range(rows):
        s0 = (r + 0.03) / rows
        s1 = (r + 0.97) / rows
        color = vary(BOARD, 0.16)
        loops = []
        middle = (s0 + s1) / 2
        reach = half_length(middle) - 0.06
        for c in range(6):
            x = -reach + 2 * reach * c / 5
            loops.append(
                [
                    roof_point(x, s0, CORE_BOTTOM),
                    roof_point(x, s1, CORE_BOTTOM),
                    roof_point(x, s1, CORE_BOTTOM - 0.02),
                    roof_point(x, s1 - 0.0008, CORE_BOTTOM - 0.032),
                    roof_point(x, s0 + 0.0008, CORE_BOTTOM - 0.032),
                    roof_point(x, s0, CORE_BOTTOM - 0.02),
                ]
            )
        loft('wood', loops, color)


RAFTER_DEPTH = 0.12
RAFTER_OFFSET = CORE_BOTTOM - 0.032 - RAFTER_DEPTH / 2 + 0.004
PURLIN_OFFSET = CORE_BOTTOM - 0.032 - RAFTER_DEPTH - 0.07
RIB_DEPTH = 0.30
RIB_OFFSET = PURLIN_OFFSET - 0.07 - RIB_DEPTH / 2 + 0.02
PURLINS = (3.72, 2.16, 0.1, -1.7, -3.1)


def build_frame() -> None:
    for i in range(14):
        x = -4.9 + 9.8 * i / 13
        steps = 16 if i in (0, 13) else 8
        path = [roof_point(x, 0.022 + 0.956 * k / steps, RAFTER_OFFSET) for k in range(steps + 1)]
        beam('wood', path, 0.062, RAFTER_DEPTH, vary(shade(BOARD, 0.55), 0.12))
    for z in PURLINS:
        s = s_at_z(z)
        path = [roof_point(-5.12 + 10.24 * k / 8, s, PURLIN_OFFSET) for k in range(9)]
        normal = curve_at(s)[1]
        beam(
            'wood', path, 0.13, 0.15, vary(TIMBER, 0.1), side=(0, -normal.x, normal.y)
        )
    for x in RIB_X:
        build_rib(x)


def build_rib(x: float) -> None:
    first = s_at_z(3.9)
    path = [roof_point(x, first + (1 - first) * k / 18, RIB_OFFSET) for k in range(19)]
    # Behind the back eave the rib keeps its direction until it reaches its foot.
    heading = (path[-1] - path[-3]).normalized()
    foot_y = 0.36
    path.append(path[-1] + heading * ((path[-1].y - foot_y) / -heading.y))
    depths = [0.13 + (RIB_DEPTH - 0.13) * smoothstep(0, 5, k) for k in range(19)] + [0.22]
    # A tapered nose: the top edge stays on the purlins, only the lower edge rises.
    lifted = []
    for k, p in enumerate(path):
        normal = curve_at(first + (1 - first) * min(k, 18) / 18)[1]
        lifted.append(p + Vector((0, normal.y, normal.x)) * ((RIB_DEPTH - depths[k]) / 2))
    beam('wood', lifted, 0.17, depths, TIMBER, chamfer=0.02)
    foot = path[-1]
    build_foot(foot.x, foot.z, foot_y, 0.46, heading)
    # Steel shoe where the timber meets the joint.
    shoe = [foot - heading * 0.42, foot + heading * 0.03]
    beam('steel', shoe, 0.2, 0.255, STEEL, chamfer=0.012)
    for along in (0.12, 0.3):
        for side in (-1, 1):
            center = foot - heading * along + Vector((side * 0.1, 0, 0))
            lathe('steel', [(0, -0.012), (0.022, -0.012), (0.022, 0.012), (0, 0.014)],
                  tuple(center), 6, shade(STEEL, 1.8), turned('z', 90))  # fmt: skip

    # Front strut: a turned steel column that swells in the middle, and an arm that carries the brim.
    s = s_at_z(POST_Z)
    top = roof_point(x, s, RIB_OFFSET - RIB_DEPTH / 2)
    build_foot(x, POST_Z, 0.36, 0.42, Vector((0, -1, 0)))
    color = shade(STEEL, 1.15)
    knot = 2.62
    lathe('steel', [(0, 0.38), (0.058, 0.42), (0.066, 0.7), (0.078, 1.1), (0.088, 1.6), (0.084, 2.1),
                    (0.07, knot - 0.08), (0.084, knot - 0.06), (0.09, knot), (0.084, knot + 0.06), (0.066, knot + 0.08),
                    (0.054, top.y - 0.1), (0.1, top.y - 0.07), (0.1, top.y + 0.02), (0, top.y + 0.02)],
          (x, 0, POST_Z), 12, color)  # fmt: skip
    nose = roof_point(x, s_at_z(3.6), RIB_OFFSET - 0.04)
    start = Vector((x, knot, POST_Z))
    ahead = (nose - start).normalized()
    path = [start.lerp(nose, t) for t in (0, 0.12, 0.3, 0.5, 0.7, 0.88, 1)]
    tube('steel', path, [0.036, 0.042, 0.054, 0.06, 0.052, 0.036, 0.03], 10, color)
    # The fork that holds the rib from both sides.
    for side in (-1, 1):
        plate_center = nose + Vector((side * 0.096, 0.02, 0))
        lathe('steel', [(0, -0.012), (0.06, -0.012), (0.06, 0.012), (0, 0.014)], tuple(plate_center), 14,
              shade(STEEL, 1.5), turned('z', 90))  # fmt: skip


def build_foot(x: float, z: float, joint_y: float, radius: float, heading: Vector) -> None:
    """A wide pad, a screw to level it, and a ball joint. Wide, because the ground is weak."""
    lathe('steel', [(radius, -0.05), (radius, 0.045), (radius - 0.02, 0.065), (0.17, 0.105), (0.12, 0.15),
                    (0.055, 0.155)], (x, 0, z), 22 if radius > 0.35 else 14, shade(STEEL, 1.5))  # fmt: skip
    # The wing nut that levels the foot, the screw, and the collar around the joint.
    lathe('steel', [(0.05, 0.14), (0.05, 0.19), (0.095, 0.193), (0.095, 0.232), (0.05, 0.235),
                    (0.05, joint_y - 0.06), (0.09, joint_y - 0.05), (0.1, joint_y - 0.03), (0.1, joint_y + 0.05),
                    (0.085, joint_y + 0.075), (0, joint_y + 0.08)], (x, 0, z), 12 if radius > 0.35 else 8, shade(STEEL, 1.7))  # fmt: skip
    ground_ring(x, z, radius)


def ground_ring(x: float, z: float, radius: float) -> None:
    """Ground pushed up around a pad. It ends below the surface, so no edge is visible."""
    phase = rng.random() * 7
    profile = [(0.86, 0.03), (1.0, 0.052), (1.12, 0.05), (1.36, 0.028), (1.7, 0.0085), (2.2, -0.0015)]
    loops = []
    for share, height in profile:
        loop = []
        for i in range(16):
            a = 2 * math.pi * i / 16
            wave = 1 + 0.16 * math.sin(2 * a + phase) + 0.05 * math.sin(3 * a + 2 * phase)
            r = radius * (share * (1 + (wave - 1) * min(share - 0.8, 0.8)))
            loop.append((x + r * math.cos(a), height * (wave if height > 0 else 1), z + r * math.sin(a)))
        loops.append(loop)
    loft('ground', loops, caps=(False, False), facing=(0, 1, 0))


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


def build_body() -> None:
    pads = 40
    across = (0, 0.07, 0.28, 0.72, 0.93)
    outline = plan_outline([(p + f - 0.5) / pads % 1 for p in range(pads) for f in across])
    plump = [1 - abs(2 * f - 1) ** 3.2 for f in across] * pads
    # inward offset, height, share of the quilting
    profile = [
        (0.62, 0.60, 0), (0.26, 0.64, 0), (0.08, 0.77, 0.0), (0.03, 0.95, 0.0), (0.02, 1.04, 0.15), (0.0, 1.12, 0.85),
        (0.0, 1.48, 0.85), (0.02, 1.56, 0.15), (0.0, 1.64, 0.85), (0.0, 1.95, 1), (0.0, 2.88, 1), (0.03, 3.07, 0.9),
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
    # Hard skirt: feet, brooms, and drifting grains touch the wall here.
    lathe('cutter', [(0, 0.0), (0.4, 0.0), (0.4, 0.6), (0, 0.6)], (4.0, 2.42, -0.72), 32, turn=turned('z', -90))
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
            build_foot(x, z, 0.4, 0.3, Vector((0, -1, 0)))
            lathe('steel', [(0, 0.38), (0.085, 0.38), (0.09, 0.4), (0.09, 0.5), (0, 0.5)],
                  (x, 0, z), 14, STEEL)  # fmt: skip
    # The one line that ties the house to the colony: water, power, and heat, in a wrapped bellows.
    ripple = [(0.15 + (0.022 if k % 2 else 0), 0.03 + 0.045 * k) for k in range(13)]
    lathe('wool', [(0.27, -0.03), (0.27, 0.03), (0.2, 0.05), *ripple, (0.13, 0.66)], (1.75, 0, -0.55), 18, (0.30, 0.27, 0.22))
    ground_ring(1.75, -0.55, 0.27)
    for x in (-3.3, 0, 3.3):
        beam('steel', [(x, 0.56, -1.6), (x, 0.56, 1.0)], 0.1, 0.12, STEEL)


def window_ring(material: str, profile: list[tuple[float, float]], color: kit.Color,
                place, half_w: float, half_h: float, radius: float) -> None:  # fmt: skip
    """Sweeps a profile of (outward offset, depth) around a rounded opening."""
    loops = []
    for grow, depth in profile:
        outline = rounded_rectangle(half_w + grow, half_h + grow, max(radius + grow, 0.02), 9)
        loops.append([place(a, b, depth) for a, b in outline])
    loft(material, loops, color, ring=True)


def build_main_window() -> None:
    place = lambda a, b, d: (a, WINDOW_Y + b, d)
    front = FRONT_Z + 0.17
    window_ring('steel', [(0.15, 1.6), (0.15, front - 0.03), (0.125, front), (0.05, front),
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
    # Outer sill: a tray that keeps dust off the frame. The family puts stones on it.
    box('steel', (0, WINDOW_Y - WINDOW_H - 0.185, front - 0.02), (2.62, 0.035, 0.24), 0.008, shade(STEEL, 1.6),
        turned('x', 5))  # fmt: skip


# ------------------------------------------------------------------ airlock

DOOR_X, DOOR_Z = -3.2, 1.62
DOOR_Y, DOOR_W, DOOR_H = 1.98, 0.48, 1.05


def build_airlock() -> None:
    radius = 0.98
    lathe('shell', [(0, 0.58), (radius - 0.08, 0.58), (radius, 0.66), (radius, 3.12), (radius - 0.03, 3.2),
                    (radius - 0.16, 3.32), (radius - 0.42, 3.4), (0, 3.43)],
          (DOOR_X, 0, DOOR_Z), 32, SHELL)  # fmt: skip
    for y in (0.98, 3.06):
        lathe('steel', [(radius - 0.05, y - 0.045), (radius + 0.03, y - 0.045), (radius + 0.04, y - 0.035),
                        (radius + 0.04, y + 0.035), (radius + 0.03, y + 0.045), (radius - 0.05, y + 0.045)],
              (DOOR_X, 0, DOOR_Z), 32, shade(STEEL, 1.4))  # fmt: skip
    # A rubber roll seals the coat against the drum.
    for side in (-1, 1):
        x, z = DOOR_X + side * 0.985, FRONT_Z + 0.05
        tube('steel', [(x, 0.7, z - 0.1), (x, 0.9, z), (x, 1.6, z + 0.01), (x, 2.9, z), (x, 3.12, z - 0.09), (x, 3.24, z - 0.17), (x, 3.38, z - 0.33), (x, 3.4, z - 0.6)],
             0.055, 10, shade(STEEL, 0.9))  # fmt: skip
    place = lambda a, b, d: (DOOR_X + a, DOOR_Y + b, DOOR_Z + d)
    face = 1.15
    window_ring('shell', [(0.125, 0.6), (0.125, face - 0.03), (0.095, face), (0.035, face), (0.0, face - 0.03),
                          (0.0, 0.6)], shade(SHELL, 0.92), place, DOOR_W, DOOR_H, 0.2)  # fmt: skip
    build_door(place, face)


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
    port_y, port_r = 0.52, 0.13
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
             rect(0.082, front - 0.018), port(0.21, front - 0.018), port(0.2, front + 0.004),
             port(port_r + 0.012, front + 0.004), port(port_r, front - 0.006), port(port_r, front - 0.05)]  # fmt: skip
    loft('shell', loops, DOOR)
    emit('glow-port', port(port_r - 0.001, front - 0.034), [tuple(range(count))], facing=(0, 0, 1))
    # Hinges on the left, a long lever on the right: it moves with a gloved hand.
    for y in (-0.62, 0.62):
        lathe('steel', [(0, -0.11), (0.032, -0.11), (0.032, 0.11), (0, 0.11)], place(-DOOR_W - 0.02, y, face + 0.012), 12,
              shade(STEEL, 1.5))  # fmt: skip
        box('steel', place(-DOOR_W + 0.13, y, front + 0.016), (0.3, 0.075, 0.03), 0.008, shade(STEEL, 1.5))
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


def footfall(x: float, z: float) -> float:
    """Boards are paler where people walk: from the steps to the door, and along to the bench."""
    door = math.exp(-(((x - DOOR_X) / 0.6) ** 2))
    path = math.exp(-(((z - 3.0) / 0.45) ** 2)) * smoothstep(-4, -3, x) * (1 - smoothstep(3.6, 4.6, x))
    return 0.86 + 0.42 * max(door, path)


def build_deck() -> None:
    rows = 7
    back = 1.93
    width = (DECK_FRONT - back) / rows
    for r in range(rows):
        z = back + width * (r + 0.5)
        joints = [-4.98, *((-1.6, 2.15) if r % 2 else (0.27,)), 4.98]
        for a, b in zip(joints, joints[1:]):
            count = max(2, round((b - a) / 0.75))
            xs = [a + 0.004 + (b - a - 0.008) * k / count for k in range(count + 1)]
            y = DECK_Y - 0.0225 + rng.uniform(-0.002, 0.002)
            tone = vary(DECK, 0.13)
            beam('wood', [(x, y, z) for x in xs], width - 0.012, 0.045, [shade(tone, footfall(x, z)) for x in xs],
                 side=(0, 0, 1), chamfer=0.007)  # fmt: skip
    beam('wood', [(-4.9, DECK_Y - 0.13, DECK_FRONT - 0.14), (4.9, DECK_Y - 0.13, DECK_FRONT - 0.14)], 0.07, 0.17,
         TIMBER, side=(0, 0, 1))  # fmt: skip
    for x in RIB_X:
        for side in (-0.115, 0.115):
            beam('wood', [(x + side, DECK_Y - 0.13, 1.98), (x + side, DECK_Y - 0.13, DECK_FRONT - 0.16)], 0.055, 0.17, TIMBER)
        # Strut from the post's foot to the deck's front edge, so that the front stays off the ground.
        beam('wood', [(x, 0.52, POST_Z + 0.06), (x, DECK_Y - 0.16, 3.2)], 0.07, 0.09, TIMBER)
    build_steps()


def build_end_wall() -> None:
    """A round window in the end wall, and the bottles that feed the house through it."""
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
    loft('wood', [outline(0.352, d) for d in (0.05, -0.27)], BOARD, caps=(False, False), inward=True)
    emit('glass', outline(0.36, 0.03), [tuple(range(32))], facing=(1, 0, 0))
    emit('glow-port', outline(0.352, -0.26), [tuple(range(32))], facing=(1, 0, 0))
    drape = []
    for r in range(6):
        t = r / 5
        drape.append([(x - 0.2 + 0.014 * math.sin(k * math.pi / 2.5), y + 0.36 - 0.72 * t,
                       z + 0.36 - 0.42 * k / 24 * (1 - 0.25 * t)) for k in range(25)])  # fmt: skip
    loft('wool', drape, (0.62, 0.42, 0.24), closed=False, facing=(1, 0, 0))
    # Bottles for air and water, strapped to a small frame that stands by itself.
    for k, bz in enumerate((0.42, 0.96)):
        r = 0.23
        lathe('shell', [(0, 0.3), (r * 0.6, 0.31), (r * 0.92, 0.37), (r, 0.47), (r, 1.72), (r * 0.92, 1.83), (r * 0.6, 1.9),
                        (0.06, 1.93), (0, 1.93)], (4.92, 0, bz), 26, shade(SHELL, (0.95, 0.7)[k]))  # fmt: skip
        lathe('steel', [(0, 1.9), (0.05, 1.9), (0.05, 2.0), (0.03, 2.01), (0.03, 2.06), (0.07, 2.065), (0.07, 2.09), (0, 2.09)],
              (4.92, 0, bz), 12, shade(STEEL, 1.6))  # fmt: skip
        for by in (0.7, 1.45):
            lathe('steel', [(r - 0.01, by - 0.03), (r + 0.012, by - 0.03), (r + 0.012, by + 0.03), (r - 0.01, by + 0.03)],
                  (4.92, 0, bz), 26, shade(STEEL, 1.3))  # fmt: skip
        tube('steel', [(4.92, 2.03, bz), (4.8, 2.1, bz), (4.6, 2.12, bz - 0.02), (4.42, 2.0, bz - 0.05), (4.3, 1.95, bz - 0.05)],
             0.022, 8, shade(STEEL, 1.2))  # fmt: skip
    for bz in (0.12, 1.26):
        beam('steel', [(4.68, 0.02, bz), (4.68, 1.62, bz)], 0.05, 0.05, STEEL, side=(0, 0, 1), chamfer=0.006)
        beam('steel', [(5.2, 0.02, bz), (5.2, 0.34, bz)], 0.05, 0.05, STEEL, side=(0, 0, 1), chamfer=0.006)
        beam('steel', [(4.66, 0.3, bz), (5.22, 0.3, bz)], 0.05, 0.05, STEEL, side=(0, 0, 1), chamfer=0.006)
        for fx in (4.68, 5.2):
            box('steel', (fx, 0.012, bz), (0.16, 0.03, 0.16), 0.006, shade(STEEL, 1.5))
    for by, bx in ((0.3, 5.2), (0.3, 4.68), (0.7, 4.68), (1.45, 4.68)):
        beam('steel', [(bx, by, 0.12), (bx, by, 1.26)], 0.05, 0.05, STEEL, chamfer=0.006)


BENCH = (2.42, 4.45, 2.2)


def build_porch_things() -> None:
    """What people leave where they take their boots off."""
    x0, x1, z = BENCH
    seat = DECK_Y + 0.43
    for k in (-1, 0, 1):
        box('wood', ((x0 + x1) / 2, seat, z + k * 0.125), (x1 - x0, 0.045, 0.117), 0.008, vary(shade(BOARD, 0.8), 0.1))
    for x in (x0 + 0.2, x1 - 0.2):
        for dz in (-0.13, 0.13):
            beam('wood', [(x, DECK_Y, z + dz * 1.15), (x, seat - 0.02, z + dz)], 0.06, 0.05, TIMBER, chamfer=0.008)
        beam('wood', [(x, seat - 0.05, z - 0.17), (x, seat - 0.05, z + 0.17)], 0.05, 0.06, TIMBER, chamfer=0.008)
    boot_pair(2.92, z + 0.36, 8, (0.33, 0.27, 0.19))
    boot_pair(3.42, z + 0.02, -4, (0.10, 0.095, 0.09))
    boot_pair(3.80, z + 0.38, -24, (0.36, 0.12, 0.05), 0.72)
    # A folded blanket and a mug wait on the bench.
    for k in range(3):
        cushion('wool', (4.08, seat + 0.05 + 0.052 * k, z - 0.02), (0.44 - 0.012 * k, 0.056, 0.31),
                shade((0.40, 0.115, 0.05), 1 - 0.08 * k), turned('y', 3 * k - 4))  # fmt: skip
    lathe('shell', [(0, 0), (0.038, 0), (0.043, 0.01), (0.043, 0.092), (0.036, 0.09), (0.036, 0.03), (0, 0.03)],
          (3.1, seat + 0.0225, z - 0.05), 16, SHELL)  # fmt: skip
    build_broom()
    # Stones from walks, sorted by size on the sill.
    for k in range(6):
        stone((-0.95 + 0.17 * k + 0.02 * k * k, WINDOW_Y - WINDOW_H - 0.165, FRONT_Z + 0.19), 0.058 - 0.0065 * k, k)
    stone((DOOR_X + 0.92, DECK_Y, 3.35), 0.13, 11)
    # Lantern under the brim, over the bench.
    x, z = 3.42, 3.05
    top = roof_point(x, s_at_z(z), RAFTER_OFFSET).y
    tube('steel', [(x, top, z), (x, 3.09, z)], 0.007, 6, STEEL)
    lathe('steel', [(0, 0.3), (0.03, 0.3), (0.05, 0.27), (0.12, 0.235), (0.125, 0.22), (0.02, 0.225), (0, 0.225)], (x, 2.79, z), 20,
          shade(STEEL, 1.4))  # fmt: skip
    lathe('glow-lamp', [(0, 0.06), (0.055, 0.06), (0.066, 0.08), (0.066, 0.2), (0.05, 0.222), (0, 0.222)], (x, 2.79, z), 16)
    lathe('steel', [(0, 0.03), (0.07, 0.03), (0.078, 0.045), (0.072, 0.062), (0, 0.062)], (x, 2.79, z), 16, shade(STEEL, 1.4))


def boot_pair(x: float, z: float, turn: float, color: kit.Color, size: float = 1) -> None:
    for side in (-1, 1):
        place = (Matrix.Translation((x, DECK_Y, z)) @ turned('y', turn + side * rng.uniform(1, 7))
                 @ Matrix.Translation((side * 0.075 * size, 0, 0)) @ Matrix.Scale(size, 4))  # fmt: skip
        rows = [  # height, half width, half length, middle
            (0.0, 0.048, 0.145, 0.0), (0.022, 0.052, 0.15, 0.0), (0.024, 0.047, 0.143, 0.0), (0.06, 0.049, 0.142, 0.0),
            (0.095, 0.047, 0.115, -0.025), (0.13, 0.045, 0.082, -0.058), (0.2, 0.05, 0.074, -0.066), (0.29, 0.058, 0.08, -0.066),
            (0.3, 0.063, 0.085, -0.066), (0.325, 0.062, 0.084, -0.066), (0.325, 0.05, 0.072, -0.066), (0.2, 0.044, 0.066, -0.066),
        ]  # fmt: skip
        loops = [
            [(w * math.sin(a), y, c + l * math.cos(a) * (1 if math.cos(a) > 0 else 0.92)) for a in
             (2 * math.pi * i / 12 for i in range(12))]
            for y, w, l, c in rows
        ]  # fmt: skip
        tones = [shade(color, 0.45)] * 2 + [color] * 6 + [shade(color, 0.7)] * 2 + [shade(color, 0.3)] * 2
        loft('wool', loops, tones, transform=place)


def build_broom() -> None:
    foot, top = Vector((1.62, DECK_Y + 0.02, 2.2)), Vector((1.78, DECK_Y + 1.42, 1.98))
    tube('wood', [foot.lerp(top, 0.2), top], 0.013, 8, shade(BOARD, 0.9))
    ahead = (foot - top).normalized()
    loops = []
    for t, w, d in ((0.0, 0.03, 0.02), (0.05, 0.09, 0.025), (0.1, 0.125, 0.025), (0.33, 0.17, 0.035), (0.345, 0.16, 0.03)):
        center = foot.lerp(top, 0.24) + ahead * t
        loops.append([center + Vector((w * math.cos(a), 0, d * math.sin(a))) for a in (2 * math.pi * i / 12 for i in range(12))])
    loft('wool', loops, [TIMBER, TIMBER, (0.36, 0.25, 0.12), (0.42, 0.30, 0.15), (0.42, 0.30, 0.15)])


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


def build_door_lamp() -> None:
    """A hooded lamp over the door: it grazes the door, the steps, and the first stones."""
    z = DOOR_Z + 1.15
    y = 3.18
    lathe('steel', [(0.0, 0.10), (0.07, 0.095), (0.13, 0.05), (0.15, 0.0), (0.142, 0.0), (0.12, 0.045), (0.06, 0.08), (0, 0.083)],
          (DOOR_X, y, z + 0.13), 22, shade(STEEL, 1.4))  # fmt: skip
    lathe('glow-lamp', [(0, -0.01), (0.03, 0.0), (0.045, 0.03), (0.03, 0.06), (0, 0.07)], (DOOR_X, y, z + 0.13), 14)
    tube('steel', [(DOOR_X, y + 0.09, z + 0.13), (DOOR_X, y + 0.14, z + 0.1), (DOOR_X, y + 0.12, z), (DOOR_X, y + 0.03, z - 0.12)],
         0.014, 8, shade(STEEL, 1.4))  # fmt: skip


def build_drift() -> None:
    """The wind comes from behind. It leaves a low bank of dust in the lee of the back feet."""
    nx, nz = 46, 12
    points = []
    for j in range(nz + 1):
        for i in range(nx + 1):
            x = -7.4 + 14.8 * i / nx
            z = -7.0 + 4.4 * j / nz
            edge = min(1, 4 * (1 - abs(x) / 7.4)) * min(1, 5 * j / nz, 5 * (1 - j / nz))
            crest = -4.75 + 0.22 * math.sin(x * 0.9) + 0.12 * math.sin(x * 2.3 + 1)
            across = (z - crest) / (0.5 if z > crest else 1.15)
            height = (0.17 + 0.09 * math.sin(x * 0.7 + 2) + 0.05 * math.sin(x * 1.9)) * math.exp(-across * across)
            points.append((x, height * max(edge, 0) - 0.012 - 0.03 * (1 - max(edge, 0)), z))
    faces = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i)
             for j in range(nz) for i in range(nx)]  # fmt: skip
    emit('ground', points, faces, facing=(0, 1, 0))


def build_steps() -> None:
    for i in range(3):
        y = DECK_Y - 0.22 * (i + 1)
        z = DECK_FRONT + 0.17 + 0.3 * i
        for k in (-1, 1):
            box('wood', (DOOR_X, y - 0.0225, z + k * 0.076), (1.5, 0.045, 0.142), 0.007, vary(DECK, 0.13))
    for side in (-0.66, 0.66):
        beam('wood', [(DOOR_X + side, DECK_Y - 0.13, DECK_FRONT - 0.12), (DOOR_X + side, 0.05, DECK_FRONT + 0.98)],
             0.06, 0.16, TIMBER)  # fmt: skip
    # One rail: a person in a stiff suit cannot see the steps.
    rail = DOOR_X - 0.72
    tube('steel', [(rail, DECK_Y - 0.02, DECK_FRONT - 0.2), (rail, DECK_Y + 0.8, DECK_FRONT - 0.2),
                   (rail, DECK_Y + 0.9, DECK_FRONT - 0.13), (rail, DECK_Y + 0.88, DECK_FRONT - 0.02),
                   (rail, 0.98, DECK_FRONT + 0.88), (rail, 0.9, DECK_FRONT + 0.95), (rail, 0.8, DECK_FRONT + 0.97),
                   (rail, -0.05, DECK_FRONT + 0.97)], 0.021, 10, shade(STEEL, 1.5))  # fmt: skip
    # A threshold stone made of the same ground as the roof.
    box('tile', (DOOR_X, 0.015, DECK_FRONT + 1.42), (1.9, 0.09, 0.85), 0.02, shade(TILE, 3), turned('y', 1.5))
    box('tile', (DOOR_X + 0.25, -0.005, DECK_FRONT + 2.5), (1.25, 0.09, 0.8), 0.02, shade(TILE, 2.8), turned('y', -4))


def finish() -> None:
    outside = [n for n in kit.SINKS if n not in ('glass', 'ground') and not n.startswith('room')]
    tree = kit.tree_of(outside)
    for name in outside:
        if not name.startswith('glow'):
            kit.bake_occlusion(name, tree, 0.9, 0.75, 16)
    room = [n for n in kit.SINKS if n.startswith('room')]
    if room:
        inside = kit.tree_of(room)
        for name in room:
            kit.bake_occlusion(name, inside, 0.6, 0.8, 18)
            kit.bake_lamp_shadow(name, inside, LAMP, 0.13, 0.42, 14)
    export()


# base color is white where vertex colors carry the color; roughness, metalness
MATERIALS: dict[str, tuple[float, float]] = {
    'tile': (0.4, 0),
    'earth': (0.95, 0),
    'wood': (0.58, 0),
    'coat': (0.86, 0),
    'steel': (0.55, 0.2),
    'shell': (0.42, 0),
    'wool': (0.9, 0),
    'glass': (0.06, 0),
    'ground': (1, 0),
    'room': (0.75, 0),
    'room-gloss': (0.3, 0),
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
build_porch_things()
build_door_lamp()
build_drift()
try:
    import interior

    interior.build(LAMP, FLOOR_Y)
except ModuleNotFoundError:
    pass
finish()
