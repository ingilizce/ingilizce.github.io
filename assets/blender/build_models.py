"""Builds the lesson's 3D models: assets/blender/<name>.blend and public/models/<name>.glb.

    blender -b --factory-startup --python-exit-code 1 --python assets/blender/build_models.py [-- cat ball ...]

Without names it builds all six. Sizes, heights and main colours mirror
src/lesson/layout.ts and src/lesson/words.ts; keep them in step.
Blender space here: metres, Z up, front towards -Y. The export turns that into Y up, front +Z.
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]

# width (x), depth (y), height (z)
SIZE = {
    "cat": (0.24, 0.28, 0.38),
    "ball": (0.24, 0.24, 0.24),
    "cup": (0.26, 0.20, 0.20),
    "box": (0.90, 0.70, 0.30),
    "table": (1.30, 0.80, 0.75),
    "chair": (0.85, 0.70, 1.10),
}
SEAT_HEIGHT = 0.5
BOX_FLOOR = 0.03
CREAM = "#fff1da"

# --------------------------------------------------------------- materials


def material(name, hex_color, roughness=0.6):
    """Plain Principled material; the sRGB hex becomes a linear base colour."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    srgb = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    rgb = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0
    mat.diffuse_color = (*rgb, 1)
    return mat


# ---------------------------------------------------------------- geometry


def rounded_rect(hx, hy, r, n):
    """Outline of a rectangle with half sizes hx, hy: n+1 points per corner."""
    r = max(min(r, hx, hy), 1e-4)
    points = []
    for corner, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(n + 1):
            a = (corner + i / n) * math.pi / 2
            points.append((sx * (hx - r) + r * math.cos(a), sy * (hy - r) + r * math.sin(a)))
    return points


def circle(r, n):
    return [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def skin(rings, mats, flat=False):
    """Closed mesh through rings of 3D points. mats: one material, or one per band
    between rings (the end caps take the first and last). flat keeps large faces flat."""
    bm = bmesh.new()
    loops = [[bm.verts.new(p) for p in ring] for ring in rings]
    if not isinstance(mats, list):
        mats = [mats] * (len(rings) - 1)
    assert len(mats) == len(rings) - 1
    slots = list(dict.fromkeys(mats))
    n = len(loops[0])
    for low, high, mat in zip(loops, loops[1:], mats):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((low[i], low[j], high[j], high[i])).material_index = slots.index(mat)
    bm.faces.new(reversed(loops[0])).material_index = slots.index(mats[0])
    bm.faces.new(loops[-1]).material_index = slots.index(mats[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for face in bm.faces:
        face.smooth = True
    mesh = bpy.data.meshes.new("part")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("part", mesh)
    for mat in slots:
        mesh.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    if flat:
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new("Flat faces", "WEIGHTED_NORMAL")
        mod.weight = 100
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def slab(hx, hy, z0, z1, corner, edge, mat, n=6, steps=4):
    """Rounded plate: `corner` rounds the outline, `edge` the top and bottom rims."""
    quarter = [i / steps * math.pi / 2 for i in range(steps + 1)]
    profile = [(edge * (1 - math.sin(a)), z0 + edge * (1 - math.cos(a))) for a in quarter]
    profile += [(edge * (1 - math.cos(a)), z1 - edge * (1 - math.sin(a))) for a in quarter]
    rings = [
        [(x, y, z) for x, y in rounded_rect(hx - d, hy - d, corner - d, n)] for d, z in profile
    ]
    return skin(rings, mat, flat=True)


def lathe(profile, mats, n=32, flat=False):
    """Surface of revolution around Z from (radius, z) pairs."""
    return skin([[(x, y, z) for x, y in circle(max(r, 1e-7), n)] for r, z in profile], mats, flat)


def ellipsoid(center, radii, mat, n=20, m=12, rot=(0, 0, 0)):
    profile = [(math.sin(math.pi * i / m), -math.cos(math.pi * i / m)) for i in range(m + 1)]
    obj = lathe(profile, mat, n)
    turn = Matrix.Identity(4)
    for angle, axis in zip(rot, "XYZ"):
        turn = Matrix.Rotation(math.radians(angle), 4, axis) @ turn
    return place(obj, Matrix.Translation(center) @ turn @ Matrix.Diagonal((*radii, 1)))


def place(obj, matrix):
    obj.data.transform(matrix)
    return obj


def spline(points, per_span):
    """Catmull-Rom through the points."""
    p = [Vector(q) for q in points]
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(per_span):
            t = i / per_span
            out.append(
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)
            )
    return [*out, p[-2]]


def tube(points, radius, mat, n=10, per_span=6, cap=3, tip=None):
    """Round-ended tube. radius: number or f(t). tip: (t, material) recolours the far end."""
    path = spline(points, per_span)
    rad = radius if callable(radius) else lambda t: radius
    last = len(path) - 1
    tangents = [(path[min(i + 1, last)] - path[max(i - 1, 0)]).normalized() for i in range(last + 1)]
    side = tangents[0].orthogonal().normalized()
    rings, along = [], []

    def ring(center, r, u, v, t):
        rings.append([center + u * x + v * y for x, y in circle(max(r, 1e-7), n)])
        along.append(t)

    for i, (point, tan) in enumerate(zip(path, tangents)):
        side = (side - tan * side.dot(tan)).normalized()
        up = tan.cross(side)
        t = i / last
        r = rad(t)
        if i == 0:
            for k in range(cap):
                a = k / cap * math.pi / 2
                ring(point - tan * r * math.cos(a), r * math.sin(a), side, up, 0)
        ring(point, r, side, up, t)
        if i == last:
            for k in range(1, cap + 1):
                a = k / cap * math.pi / 2
                ring(point + tan * r * math.sin(a), r * math.cos(a), side, up, 1)
    mats = [tip[1] if tip and t >= tip[0] else mat for t in along[:-1]]
    return skin(rings, mats)


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    return obj


def bounds(obj):
    axes = list(zip(*(v.co for v in obj.data.vertices)))
    return Vector(map(min, axes)), Vector(map(max, axes))


# ------------------------------------------------------------------ models


def build_ball():
    red = material("ball-red", "#d63a4a", 0.5)
    cream = material("ball-cream", CREAM, 0.5)
    yellow = material("ball-yellow", "#f7c948", 0.5)
    r = 0.12
    seam = 0.0022
    # Latitudes in degrees; the seams between colours are shallow grooves.
    edges = [-62, -19, 19, 62]
    colours = [yellow, red, cream, red, yellow]
    stops = [-90, *edges, 90]
    lat, mats = [], []
    for k, colour in enumerate(colours):
        a, b = stops[k], stops[k + 1]
        inner = [a + (b - a) * i / 6 for i in range(1, 6)]
        if k > 0:
            inner = [a + 1.4, a + 3, *inner[1:]]
        if k < 4:
            inner = [*inner[:-1], b - 3, b - 1.4]
        band = [a, *inner]
        lat += band
        mats += [colour] * len(band)
    lat.append(90)

    def radius(d):
        return r - (seam if d in edges else seam * 0.35 if any(abs(abs(d - e) - 1.4) < 1e-6 for e in edges) else 0)

    profile = [(radius(d) * math.cos(math.radians(d)), radius(d) * math.sin(math.radians(d))) for d in lat]
    ball = lathe(profile, mats, n=44)
    tilt = Matrix.Rotation(math.radians(-30), 4, "Y") @ Matrix.Rotation(math.radians(8), 4, "X")
    return [place(ball, tilt)]


def build_cup():
    yellow = material("cup-yellow", "#f2c12e", 0.5)
    cream = material("cup-cream", CREAM, 0.5)
    amber = material("cup-amber", "#dc9a1c", 0.5)
    outer = [
        (0, 0.004), (0.05, 0.004), (0.054, 0.0), (0.062, 0.0), (0.0665, 0.003), (0.068, 0.008), (0.068, 0.013),
        (0.073, 0.019), (0.080, 0.028), (0.086, 0.041), (0.0905, 0.060), (0.0935, 0.085), (0.0955, 0.115),
        (0.0972, 0.150), (0.0985, 0.180), (0.100, 0.190),
    ]
    rim = [(0.0985, 0.1955), (0.0945, 0.1993), (0.0905, 0.2), (0.0865, 0.1985), (0.0838, 0.194)]
    inner = [(0.0825, 0.180), (0.081, 0.150), (0.0785, 0.105), (0.074, 0.065), (0.066, 0.042), (0.052, 0.029), (0.030, 0.024), (0, 0.023)]
    mats = [amber] * 6 + [yellow] * (len(outer) - 7) + [yellow] * 5 + [cream] * len(inner)
    body = lathe(outer + rim + inner, mats, n=48)
    handle = tube(
        [(0.080, 0, 0.158), (0.112, 0, 0.163), (0.139, 0, 0.142), (0.1455, 0, 0.108), (0.133, 0, 0.073), (0.106, 0, 0.052), (0.074, 0, 0.049)],
        0.0145, yellow, n=14, per_span=5,
    )
    return [body, handle]


def build_box():
    wood = material("box-wood", "#b98552", 0.65)
    dark = material("box-trim", "#8f5f36", 0.65)
    light = material("box-inside", "#dcb07c", 0.7)
    hx, hy, top = 0.45, 0.35, 0.30
    inset, wall, corner = 0.008, 0.045, 0.06
    # (inset from the outer size, height), from the underside up, over the rim and down inside
    rows = [(0.016, 0.0, dark), (0.006, 0.003, dark), (0.001, 0.009, dark), (0, 0.016, dark), (0, 0.044, dark), (0.002, 0.049, dark)]
    rows += [(inset, 0.052, wood)]
    for z in (0.112, 0.178):  # grooves between the boards
        rows += [(inset, z - 0.007, wood), (inset + 0.002, z - 0.003, wood), (inset + 0.007, z, wood), (inset + 0.002, z + 0.003, wood), (inset, z + 0.007, wood)]
    rows += [(inset, 0.240, dark), (0.002, 0.243, dark), (0, 0.248, dark), (0, 0.284, dark)]
    for k in range(1, 7):  # rounded rim
        a = k / 6 * math.pi
        rows.append((wall / 2 * (1 - math.cos(a)), top - 0.016 + 0.016 * math.sin(a), dark))
    rows += [(wall, 0.262, light), (wall, BOX_FLOOR + 0.004, light)]
    for k in range(1, 5):  # fillet down to the floor
        a = k / 4 * math.pi / 2
        rows.append((wall + 0.004 * (1 - math.cos(a)), BOX_FLOOR + 0.004 * (1 - math.sin(a)), light))
    rings = [[(x, y, z) for x, y in rounded_rect(hx - d, hy - d, max(corner - d, 0.012), 6)] for d, z, _ in rows]
    return [skin(rings, [row[2] for row in rows[:-1]], flat=True)]


def build_table():
    blue = material("table-blue", "#2f6fb0", 0.55)
    deep = material("table-deep-blue", "#24578c", 0.6)
    cream = material("table-cream", CREAM, 0.6)
    parts = [
        slab(0.65, 0.40, 0.672, 0.75, 0.13, 0.034, blue, n=8, steps=5),
        slab(0.555, 0.305, 0.60, 0.69, 0.07, 0.014, deep, n=5, steps=3),
    ]
    # Turned legs, thicker at the top, leaning slightly outwards, with dipped feet.
    profile = [(0, 0), (0.026, 0), (0.035, 0.003), (0.041, 0.010), (0.043, 0.020), (0.0455, 0.125)]
    profile += [(0.0475, 0.128), (0.0535, 0.40), (0.058, 0.60), (0.058, 0.68), (0, 0.68)]
    mats = [cream] * 5 + [blue] * 5
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg = lathe(profile, mats, n=20, flat=True)
            lean = Matrix.Identity(4)
            lean[0][2], lean[1][2] = -sx * 0.05, -sy * 0.04
            parts.append(place(leg, Matrix.Translation((sx * 0.565, sy * 0.318, 0)) @ lean))
    return parts


def build_chair():
    purple = material("chair-purple", "#7a4fa3", 0.55)
    lilac = material("chair-lilac", "#b795d8", 0.6)
    cream = material("chair-cream", CREAM, 0.6)
    parts = [slab(0.425, 0.325, 0.442, SEAT_HEIGHT, 0.055, 0.024, purple, n=6, steps=4)]
    place(parts[0], Matrix.Translation((0, -0.025, 0)))

    # Legs stay outside |x| = 0.38 so that toys fit side by side under the seat; they widen
    # only above 0.40 m, where they meet it.
    rows = [(0.38, 0.0, 0.010), (0.38, 0.004, 0.003), (0.38, 0.012, 0.0), (0.38, 0.095, 0.0), (0.38, 0.098, -0.001)]
    rows += [(0.38, 0.402, -0.001), (0.374, 0.418, -0.001), (0.358, 0.434, -0.001), (0.33, 0.448, -0.001), (0.33, 0.47, -0.001)]
    for sx in (-1, 1):
        for y in (-0.262, 0.215):
            rings = []
            for inner, z, d in rows:
                outer = 0.424 - max(0, z - 0.418) * 1.1  # tucks in under the rounded seat edge
                half = (outer - inner) / 2
                rings.append([(sx * (inner + half) + x, y + v, z) for x, v in rounded_rect(half - max(d, 0), 0.05 - d, 0.018, 4)])
            parts.append(skin(rings, [cream] * 4 + [purple] * 5, flat=True))

    # Backrest: posts, slats and a broad top rail, tilted back together.
    back = []
    for sx in (-1, 1):
        back.append(place(slab(0.036, 0.034, 0.47, 1.0, 0.026, 0.014, purple, n=4, steps=3), Matrix.Translation((sx * 0.365, 0, 0))))
    for x in (-0.2, 0, 0.2):
        back.append(place(slab(0.055, 0.017, 0.47, 0.95, 0.015, 0.008, lilac, n=3, steps=2), Matrix.Translation((x, 0, 0))))
    # The rail is a slab lying on its back, so its generous corners show from the front.
    rail = slab(0.425, 0.105, -0.042, 0.042, 0.085, 0.030, purple, n=8, steps=4)
    back.append(place(rail, Matrix.Translation((0, 0, 0.995)) @ Matrix.Rotation(math.radians(90), 4, "X")))
    lean = Matrix.Identity(4)
    lean[1][2] = 0.09
    for part in back:
        place(part, Matrix.Translation((0, 0.2117, 0)) @ lean)
    return parts + back


def build_cat():
    orange = material("cat-orange", "#e8772e")
    stripe = material("cat-stripe", "#b9501a")
    cream = material("cat-cream", CREAM)
    pink = material("cat-pink", "#f08a8a")
    dark = material("cat-dark", "#2b1d1a", 0.5)
    white = material("cat-white", "#ffffff", 0.5)

    head_c, head_r = Vector((0, -0.035, 0.262)), Vector((0.104, 0.084, 0.080))

    def on_head(x, z, lift=0.0):
        """Point on the front of the head at offsets x, z from its centre."""
        k = 1 - (x / head_r.x) ** 2 - (z / head_r.z) ** 2
        return head_c + Vector((x, -head_r.y * math.sqrt(max(k, 0)) - lift, z))

    body_c = Vector((0, 0.028, 0))
    profile = [(0, 0.0), (0.055, 0.0), (0.074, 0.006), (0.086, 0.020), (0.091, 0.042), (0.090, 0.068), (0.084, 0.098), (0.075, 0.130), (0.066, 0.162), (0.058, 0.195), (0.045, 0.225), (0, 0.235)]
    body = lathe(profile, orange, n=28)
    lean = Matrix.Identity(4)
    lean[1][2] = -0.16  # the chest leans forward under the head
    place(body, Matrix.Translation(body_c) @ lean)
    parts = [body, ellipsoid(head_c, head_r, orange, n=30, m=16)]
    parts.append(ellipsoid((0, -0.028, 0.140), (0.047, 0.050, 0.062), cream, n=18, m=10))  # chest

    for s in (-1, 1):
        parts.append(ellipsoid((s * 0.070, 0.022, 0.056), (0.036, 0.066, 0.055), orange, n=16, m=10))  # haunch
        parts.append(ellipsoid((s * 0.080, -0.058, 0.017), (0.024, 0.036, 0.017), cream, n=12, m=8))  # hind paw
        parts.append(tube([(s * 0.034, -0.045, 0.135), (s * 0.034, -0.071, 0.075), (s * 0.033, -0.080, 0.022)], lambda t: 0.024 - 0.003 * t, orange, n=12, per_span=2))
        parts.append(ellipsoid((s * 0.033, -0.092, 0.019), (0.026, 0.036, 0.019), cream, n=12, m=8))  # front paw

        # Ears: soft cones, flattened front to back, with a pink inner face.
        cone = [(0, -0.01), (0.040, -0.01), (0.041, 0.0), (0.034, 0.022), (0.024, 0.044), (0.014, 0.060), (0.007, 0.0665), (0, 0.068)]
        pose = Matrix.Translation((s * 0.064, -0.030, 0.310)) @ Matrix.Rotation(math.radians(s * 17), 4, "Y")
        parts.append(place(lathe(cone, orange, n=18), pose @ Matrix.Diagonal((1, 0.62, 1.05, 1))))
        parts.append(place(lathe(cone, pink, n=14), pose @ Matrix.Translation((0, -0.0135, 0.008)) @ Matrix.Diagonal((0.64, 0.42, 0.72, 1))))

        eye = on_head(s * 0.041, 0.010)
        parts.append(ellipsoid(eye, (0.0150, 0.0075, 0.0195), dark, n=14, m=8, rot=(-6, 0, s * 24)))
        parts.append(ellipsoid(eye + Vector((-0.004 + s * 0.002, -0.0065, 0.0075)), (0.0048, 0.003, 0.0055), white, n=8, m=6))
        parts.append(ellipsoid(on_head(s * 0.0165, -0.029, -0.004), (0.0235, 0.017, 0.0175), cream, n=14, m=8))  # muzzle

        for dz, rise in ((-0.018, 0.010), (-0.028, -0.002), (-0.038, -0.014)):  # whiskers
            start = on_head(s * 0.058, dz)
            end = Vector((s * 0.1185, start.y - 0.004, start.z + rise))
            parts.append(tube([start, (start + end) / 2 + Vector((0, -0.006, 0.002)), end], lambda t: 0.0026 - 0.001 * t, dark, n=4, per_span=2, cap=1))
        for k, z in enumerate((0.075, 0.108, 0.141)):  # flank stripes, wrapping round the back
            r = 0.0895 - 0.0085 * k
            arc = [body_c + Vector((s * r * math.sin(a), r * math.cos(a) - 0.16 * z, z)) for a in (0.28, 0.65, 1.0)]
            parts.append(tube(arc, lambda t: 0.0065 - 0.003 * t, stripe, n=6, per_span=2, cap=2))

    parts.append(ellipsoid(on_head(0, -0.0165, 0.006), (0.0105, 0.007, 0.0075), pink, n=12, m=8))  # nose
    for x, low, high in ((-0.022, 0.046, 0.066), (0, 0.038, 0.072), (0.022, 0.046, 0.066)):  # forehead
        parts.append(tube([on_head(x * (1 - 0.1 * i), low + (high - low) * i / 2) for i in range(3)], lambda t: 0.0052, stripe, n=8, per_span=2, cap=2))

    # The tail leaves the back, sweeps round the cat's left side and curls up at the tip.
    tail = [(0.015, 0.128, 0.022), (0.065, 0.130, 0.020), (0.100, 0.090, 0.030), (0.1045, 0.040, 0.065), (0.1035, 0.010, 0.108), (0.1000, 0.008, 0.152), (0.1030, 0.034, 0.182), (0.1045, 0.064, 0.172)]
    parts.append(tube(tail, lambda t: 0.0165 - 0.003 * t, orange, n=12, per_span=4, tip=(0.8, cream)))
    return parts


# ------------------------------------------------------------------ output


def build(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    obj = join(name, globals()[f"build_{name}"]())

    # Origin at the centre of the base. Shapes must already be right to 3 %; the last
    # fraction is scaled away, except where inner heights and clearances are exact.
    low, high = bounds(obj)
    size = high - low
    want = Vector(SIZE[name])
    print(f"{name}: modelled {tuple(round(v, 4) for v in size)}, wanted {tuple(want)}")
    for got, target in zip(size, want):
        assert abs(got / target - 1) < 0.03, f"{name}: size is off by more than 3 %"
    obj.data.transform(Matrix.Translation((-(low.x + high.x) / 2, -(low.y + high.y) / 2, -low.z)))
    if name in ("cat", "ball", "cup"):
        obj.data.transform(Matrix.Diagonal((*(t / g for t, g in zip(want, size)), 1)))
    obj.data.update()

    blend = ROOT / "assets/blender" / f"{name}.blend"
    glb = ROOT / "public/models" / f"{name}.glb"
    glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True)
    bpy.ops.export_scene.gltf(
        filepath=str(glb), export_format="GLB", export_yup=True, export_apply=True, export_texcoords=False,
        export_animations=False, export_cameras=False, export_lights=False, export_draco_mesh_compression_enable=False,
    )
    kb = glb.stat().st_size / 1000
    print(f"{name}: {kb:.1f} KB, {len(obj.data.vertices)} vertices")
    assert kb < 150, f"{name}.glb is too large"


names = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(SIZE)
unknown = set(names) - set(SIZE)
if unknown:
    raise SystemExit(f"Unknown model: {', '.join(sorted(unknown))}. Choose from {', '.join(SIZE)}.")
for model in names:
    build(model)
