"""Small modeling kit for house-e.

All coordinates are the ones of the browser: x right, y up, z toward the front, in meters. They are
turned into Blender's z-up space only when a mesh is created, so that numbers in the build script
can be compared with camera positions and lamps.
"""

from __future__ import annotations

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

Color = tuple[float, float, float]


class Sink:
    """Collects vertices, faces, and colors for one material."""

    def __init__(self) -> None:
        self.vertices: list[Vector] = []
        self.faces: list[tuple[int, ...]] = []
        self.colors: list[Color] = []


SINKS: dict[str, Sink] = {}


def is_inside_out(vertices: list[Vector], faces: list[tuple[int, ...]]) -> bool:
    center = sum(vertices, Vector()) / len(vertices)
    volume = 0.0
    for face in faces:
        a = vertices[face[0]] - center
        for i in range(1, len(face) - 1):
            volume += a.dot((vertices[face[i]] - center).cross(vertices[face[i + 1]] - center))
    return volume < 0


def emit(
    material: str,
    vertices: list,
    faces: list[tuple[int, ...]],
    color: Color | list[Color] = (1, 1, 1),
    transform: Matrix | None = None,
    facing: tuple[float, float, float] | None = None,
    inward: bool = False,
) -> None:
    """Adds a part. Closed parts turn their faces outward; open ones turn them toward `facing`,
    or toward their own center line with `inward`."""
    points = [Vector(v) for v in vertices]
    if transform is not None:
        points = [transform @ p for p in points]
    if inward:
        center = sum(points, Vector()) / len(points)
        total = 0.0
        for face in faces:
            a, b, c = (points[face[k]] for k in (0, 1, 2))
            total += (b - a).cross(c - a).dot(center - (a + b + c) / 3)
        flip = total < 0
    elif facing is None:
        flip = is_inside_out(points, faces)
    else:
        toward = Vector(facing)
        total = 0.0
        for face in faces:
            a = points[face[0]]
            for i in range(1, len(face) - 1):
                total += (points[face[i]] - a).cross(points[face[i + 1]] - a).dot(toward)
        flip = total < 0
    sink = SINKS.setdefault(material, Sink())
    start = len(sink.vertices)
    sink.vertices.extend(points)
    for face in faces:
        order = reversed(face) if flip else face
        sink.faces.append(tuple(start + i for i in order))
    if isinstance(color, list):
        sink.colors.extend(color)
    else:
        sink.colors.extend([color] * len(points))


def shade(color: Color, factor: float) -> Color:
    return (color[0] * factor, color[1] * factor, color[2] * factor)


# ---------------------------------------------------------------- primitives


def hexahedron(
    material: str,
    corners: list,
    bevel: float,
    color: Color = (1, 1, 1),
    transform: Matrix | None = None,
) -> None:
    """A chamfered block from eight corners, ordered (x0y0z0, x1y0z0, x0y1z0, x1y1z0, then z1)."""
    c = [Vector(p) for p in corners]
    axis_neighbor = lambda i, axis: i ^ (1 << axis)
    vertices: list[Vector] = []
    index: dict[tuple[int, int], int] = {}
    for i in range(8):
        for axis in range(3):
            # The vertex that belongs to the face across `axis`: it moves along the other two edges.
            p = c[i].copy()
            for other in range(3):
                if other == axis:
                    continue
                edge = c[axis_neighbor(i, other)] - c[i]
                length = edge.length
                if length > 1e-6:
                    p += edge * (min(bevel, length * 0.45) / length)
            index[(i, axis)] = len(vertices)
            vertices.append(p)
    faces: list[tuple[int, ...]] = []
    for axis in range(3):
        a, b = [k for k in range(3) if k != axis]
        for side in (0, 1):
            base = side << axis
            loop = [base, base | 1 << a, base | 1 << a | 1 << b, base | 1 << b]
            if (side == 1) != (axis == 1):
                loop.reverse()
            faces.append(tuple(index[(i, axis)] for i in reversed(loop)))
    for axis in range(3):
        a, b = [k for k in range(3) if k != axis]
        for sa in (0, 1):
            for sb in (0, 1):
                i = (sa << a) | (sb << b)
                j = i | 1 << axis
                faces.append((index[(i, a)], index[(j, a)], index[(j, b)], index[(i, b)]))
    for i in range(8):
        faces.append((index[(i, 0)], index[(i, 1)], index[(i, 2)]))
    # Make the winding agree with the outside, face by face: the block is convex.
    center = sum(vertices, Vector()) / len(vertices)
    fixed = []
    for face in faces:
        p, q, r = (vertices[face[k]] for k in (0, 1, 2))
        outward = sum((vertices[k] for k in face), Vector()) / len(face) - center
        fixed.append(face if (q - p).cross(r - p).dot(outward) > 0 else tuple(reversed(face)))
    emit(material, vertices, fixed, color, transform)


def box(
    material: str,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    bevel: float = 0.01,
    color: Color = (1, 1, 1),
    turn: Matrix | None = None,
) -> None:
    hx, hy, hz = (s / 2 for s in size)
    corners = [
        ((hx if i & 1 else -hx), (hy if i & 2 else -hy), (hz if i & 4 else -hz)) for i in range(8)
    ]
    matrix = Matrix.Translation(Vector(center))
    if turn is not None:
        matrix = matrix @ turn.to_4x4()
    hexahedron(material, corners, bevel, color, matrix)


def turned(axis: str, degrees: float) -> Matrix:
    return Matrix.Rotation(math.radians(degrees), 4, axis.upper())


def loft(
    material: str,
    loops: list[list],
    color: Color | list[Color] = (1, 1, 1),
    closed: bool = True,
    caps: tuple[bool, bool] = (True, True),
    transform: Matrix | None = None,
    facing: tuple[float, float, float] | None = None,
    ring: bool = False,
    inward: bool = False,
) -> None:
    """Skins a row of loops with the same number of points. `ring` joins the last to the first."""
    n = len(loops[0])
    vertices = [p for loop in loops for p in loop]
    faces: list[tuple[int, ...]] = []
    rows = len(loops)
    for r in range(rows if ring else rows - 1):
        below, above = r * n, ((r + 1) % rows) * n
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            faces.append((below + i, below + j, above + j, above + i))
    if not ring and closed:
        if caps[0]:
            faces.append(tuple(reversed(range(n))))
        if caps[1]:
            faces.append(tuple((rows - 1) * n + i for i in range(n)))
    if isinstance(color, list) and len(color) == rows:
        color = [c for c in color for _ in range(n)]
    emit(material, vertices, faces, color, transform, facing, inward)


def circle(radius: float, y: float, segments: int, cx: float = 0, cz: float = 0) -> list:
    return [
        (
            cx + radius * math.cos(2 * math.pi * i / segments),
            y,
            cz + radius * math.sin(2 * math.pi * i / segments),
        )
        for i in range(segments)
    ]


def lathe(
    material: str,
    profile: list[tuple[float, float]],
    at: tuple[float, float, float] = (0, 0, 0),
    segments: int = 20,
    color: Color | list[Color] = (1, 1, 1),
    turn: Matrix | None = None,
    facing: tuple[float, float, float] | None = None,
) -> None:
    """Turns a profile of (radius, height) around the y axis. Radius 0 ends close in a cap."""
    matrix = Matrix.Translation(Vector(at))
    if turn is not None:
        matrix = matrix @ turn.to_4x4()
    loops = [circle(max(r, 0.0005), y, segments) for r, y in profile]
    loft(material, loops, color, transform=matrix, facing=facing)


def tube(
    material: str,
    path: list,
    radius: float | list[float],
    segments: int = 8,
    color: Color = (1, 1, 1),
) -> None:
    """A round bar along a path, with a frame that does not twist."""
    points = [Vector(p) for p in path]
    radii = radius if isinstance(radius, list) else [radius] * len(points)
    tangent = (points[1] - points[0]).normalized()
    side = tangent.cross(Vector((0, 1, 0)))
    if side.length < 0.1:
        side = tangent.cross(Vector((1, 0, 0)))
    side.normalize()
    loops = []
    for k, p in enumerate(points):
        ahead = points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)]
        ahead.normalize()
        side = (side - ahead * side.dot(ahead)).normalized()
        up = side.cross(ahead)
        loops.append(
            [
                p
                + side * (radii[k] * math.cos(2 * math.pi * i / segments))
                + up * (radii[k] * math.sin(2 * math.pi * i / segments))
                for i in range(segments)
            ]
        )
    loft(material, loops, color)


def beam(
    material: str,
    path: list,
    width: float,
    depth: float | list[float],
    color: Color | list[Color] = (1, 1, 1),
    side: tuple[float, float, float] = (1, 0, 0),
    chamfer: float = 0.012,
) -> None:
    """A rectangular bar with chamfered edges along a path. `side` is the direction of its width."""
    points = [Vector(p) for p in path]
    depths = depth if isinstance(depth, list) else [depth] * len(points)
    across = Vector(side).normalized()
    loops = []
    for k, p in enumerate(points):
        ahead = (points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)]).normalized()
        up = across.cross(ahead).normalized()
        w, h, c = width / 2, depths[k] / 2, chamfer
        outline = [
            (w - c, h), (w, h - c), (w, -h + c), (w - c, -h),
            (-w + c, -h), (-w, -h + c), (-w, h - c), (-w + c, h),
        ]  # fmt: skip
        loops.append([p + across * a + up * b for a, b in outline])
    loft(material, loops, color)


def cushion(
    material: str,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    color: Color = (1, 1, 1),
    turn: Matrix | None = None,
    softness: float = 0.5,
) -> None:
    """A soft slab: a rounded outline whose rim is a half circle. For pillows and folded cloth."""
    hx, hy, hz = (v / 2 for v in size)
    rim = hy * 2 * softness
    loops = []
    for degrees in (-90, -55, -20, 20, 55, 90):
        a = math.radians(degrees)
        inset = rim * (1 - math.cos(a))
        outline = rounded_rectangle(hx - inset, hz - inset, min(hx, hz) * 0.3, 3)
        loops.append([(p, hy * math.sin(a), q) for p, q in outline])
    matrix = Matrix.Translation(Vector(center))
    if turn is not None:
        matrix = matrix @ turn.to_4x4()
    loft(material, loops, color, transform=matrix)


def rounded_rectangle(
    half_width: float, half_height: float, radius: float, corner_segments: int = 6
) -> list[tuple[float, float]]:
    """Counterclockwise outline in the plane, with the same number of points for every size."""
    radius = min(radius, half_width, half_height)
    points = []
    for quarter in range(4):
        cx = (half_width - radius) * (1 if quarter in (0, 3) else -1)
        cy = (half_height - radius) * (1 if quarter in (0, 1) else -1)
        for i in range(corner_segments + 1):
            angle = math.pi / 2 * (quarter + i / corner_segments)
            points.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
    return points


# ---------------------------------------------------------------- finishing


def to_blender(p: Vector) -> tuple[float, float, float]:
    return (p.x, -p.z, p.y)


def boolean_difference(target: str, cutter: str) -> None:
    """Cuts one sink out of another with Blender's exact solver, then takes the result back."""
    made = []
    for name in (target, cutter):
        sink = SINKS[name]
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(sink.vertices, [], sink.faces)
        item = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(item)
        made.append(item)
    base_color = SINKS[target].colors[0]
    modifier = made[0].modifiers.new('cut', 'BOOLEAN')
    modifier.operation = 'DIFFERENCE'
    modifier.solver = 'EXACT'
    modifier.object = made[1]
    result = made[0].evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    sink = Sink()
    sink.vertices = [v.co.copy() for v in result.vertices]
    sink.faces = [tuple(p.vertices) for p in result.polygons]
    sink.colors = [base_color] * len(sink.vertices)
    SINKS[target] = sink
    del SINKS[cutter]
    for item in made:
        bpy.data.objects.remove(item)


def hemisphere(samples: int, seed: int) -> list[Vector]:
    """Cosine-weighted directions around +z, spread evenly."""
    rng = random.Random(seed)
    directions = []
    for i in range(samples):
        r = math.sqrt((i + 0.5) / samples)
        angle = i * 2.399963 + rng.random() * 0.2
        directions.append(Vector((r * math.cos(angle), r * math.sin(angle), math.sqrt(1 - r * r))))
    return directions


def tree_of(names: list[str]) -> BVHTree:
    vertices: list[Vector] = []
    faces: list[tuple[int, ...]] = []
    for name in names:
        start = len(vertices)
        vertices.extend(SINKS[name].vertices)
        faces.extend(tuple(start + i for i in face) for face in SINKS[name].faces)
    return BVHTree.FromPolygons(vertices, faces, epsilon=0.0)


def vertex_normals(sink: Sink) -> list[Vector]:
    normals = [Vector() for _ in sink.vertices]
    for face in sink.faces:
        a, b, c = (sink.vertices[face[k]] for k in (0, 1, 2))
        normal = (b - a).cross(c - a)
        if len(face) > 3:
            normal += (c - a).cross(sink.vertices[face[3]] - a)
        for i in face:
            normals[i] += normal
    return [n.normalized() if n.length > 1e-12 else Vector((0, 1, 0)) for n in normals]


def bake_occlusion(
    name: str, tree: BVHTree, reach: float, strength: float, samples: int = 20
) -> None:
    """Multiplies vertex colors by how open each vertex is. It keeps joints dark in flat light."""
    sink = SINKS[name]
    directions = hemisphere(samples, 3)
    for i, normal in enumerate(vertex_normals(sink)):
        helper = Vector((0, 1, 0)) if abs(normal.y) < 0.9 else Vector((1, 0, 0))
        side = normal.cross(helper).normalized()
        up = side.cross(normal)
        origin = sink.vertices[i] + normal * 0.006
        blocked = 0.0
        for d in directions:
            distance = tree.ray_cast(origin, side * d.x + up * d.y + normal * d.z, reach)[3]
            if distance is not None:
                blocked += 1 - 0.6 * distance / reach
        open_share = 1 - strength * blocked / samples
        sink.colors[i] = shade(sink.colors[i], max(open_share, 0.06))


def bake_lamp_shadow(
    name: str, tree: BVHTree, lamp: Vector, radius: float, darkest: float, samples: int = 20
) -> None:
    """Soft shadows of the room lamp. The browser computes the lamp's light without shadows."""
    sink = SINKS[name]
    points = [
        lamp + Vector((d.x, d.z * 0.5 - 0.25, d.y)) * radius for d in hemisphere(samples, 5)
    ]
    for i, normal in enumerate(vertex_normals(sink)):
        origin = sink.vertices[i] + normal * 0.012
        seen = 0
        for p in points:
            ray = p - origin
            length = ray.length
            if tree.ray_cast(origin, ray / length, length - 0.02)[3] is None:
                seen += 1
        sink.colors[i] = shade(sink.colors[i], darkest + (1 - darkest) * seen / samples)


def make_object(name: str, material: bpy.types.Material, sharp_degrees: float = 50) -> None:
    sink = SINKS[name]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([to_blender(v) for v in sink.vertices], [], sink.faces)
    attribute = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(sink.colors):
        attribute.data[i].color = (c[0], c[1], c[2], 1)
    mesh.materials.append(material)
    b = bmesh.new()
    b.from_mesh(mesh)
    bmesh.ops.triangulate(b, faces=[f for f in b.faces if len(f.verts) > 4])
    for face in b.faces:
        face.smooth = True
    for edge in b.edges:
        if len(edge.link_faces) == 2:
            edge.smooth = edge.calc_face_angle(0) < math.radians(sharp_degrees)
    b.to_mesh(mesh)
    b.free()
    item = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(item)
    weighted = item.modifiers.new('weighted normals', 'WEIGHTED_NORMAL')
    weighted.keep_sharp = True
    weighted.weight = 90
