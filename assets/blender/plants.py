"""Trees, grass and flowers: one mesh each, drawn many times by src/scenes. Pivots are on the ground."""
from kit import *

RNG = np.random.default_rng(4)


def mesh(verts, faces, color):
    """color: one hex, or f(vertex index) -> hex"""
    data = bpy.data.meshes.new("part")
    data.from_pydata([tuple(v) for v in verts], [], faces)
    layer = data.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    for loop in data.loops:
        layer.data[loop.index].color = (*rgb(color(loop.vertex_index) if callable(color) else color), 1)
    data.shade_smooth()
    obj = bpy.data.objects.new("part", data)
    bpy.context.collection.objects.link(obj)
    return obj


def fade(low, high, z0, z1):
    """Colour by height."""
    return lambda p: mix(rgb(low)[None], rgb(high)[None], (p[:, 2] - z0) / (z1 - z0))


def rough(rings, amount):
    """Moves ring points a little, so that nothing looks machined."""
    return [[tuple(np.array(p) + RNG.normal(0, amount, 3)) for p in ring] for ring in rings]


def shaft(profile, n, color, wobble=0.02, bend=(0, 0)):
    top = profile[-1][1]
    rings = [[(x + bend[0] * (z / top) ** 2, y + bend[1] * (z / top) ** 2, z) for x, y in circle(max(r, 1e-3), n)] for r, z in profile]
    return skin(rough(rings, wobble), color)


def petal(height, width, bulge, angle, z, tip=0.0, n=7):
    """One big folded leaf standing around the crown."""
    rows = []
    for i in range(n):
        t = i / (n - 1)
        w = width * (math.sin(math.pi * min(1, t * 0.86 + 0.12)) ** 0.75) * (1 if i < n - 1 else 0.02)
        out = bulge * math.sin(math.pi * (t * 0.8 + 0.1)) + tip * t**3
        rows.append([(out - 0.10 * w, -w, height * t), (out + 0.10 * w + 0.05, 0, height * t + 0.04), (out - 0.10 * w, w, height * t), (out - 0.32, 0, height * t)])
    return put(skin(rows, "#ffffff"), (0, 0, z), turned(z=angle))


def flame_tree():
    trunk = shaft([(0.30, 0), (0.17, 0.25), (0.13, 0.9), (0.15, 1.7)], 7, "#b07650", 0.012, (0.06, 0))
    join("flame-trunk", [trunk], mat="wood")
    crown = [shaft([(0.05, 1.0), (0.62, 1.35), (0.98, 2.1), (1.02, 2.9), (0.80, 3.8), (0.42, 4.5), (0.04, 4.9)], 9, "#ffffff", 0.035)]
    for angle, height, z, width, tip in ((10, 3.3, 1.2, 0.72, 0.42), (74, 2.3, 1.05, 0.66, 0.62), (138, 3.7, 1.25, 0.74, 0.30), (200, 2.0, 1.0, 0.62, 0.66), (262, 2.9, 1.15, 0.72, 0.52), (318, 1.6, 0.95, 0.56, 0.70)):
        crown.append(petal(height, width, 1.06, angle, z, tip))
    for o in crown:
        paint(o, fade("#8f9a3c", "#ffffff", 1.0, 4.6))
    join("flame-crown", crown, mat="leaf")


def cloud_tree():
    trunk = [shaft([(0.42, 0), (0.24, 0.35), (0.19, 1.2), (0.24, 2.1)], 8, "#b07650", 0.02)]
    for a in (20, 140, 250):
        trunk.append(put(shaft([(0.17, 0), (0.09, 0.4), (0.01, 0.8)], 5, "#a56d4a", 0.01), (0, 0, 0.14), turned(z=a) @ turned(y=103)))
    join("cloud-trunk", trunk, mat="wood")
    crown = []
    for x, y, z, r, h in ((0, 0, 1.75, 1.75, 1.15), (0.35, 0.2, 2.6, 1.35, 1.0), (-0.3, -0.1, 3.3, 0.9, 0.8)):
        o = shaft([(r * 0.55, 0), (r * 0.95, h * 0.18), (r, h * 0.45), (r * 0.78, h * 0.8), (r * 0.36, h)], 9, "#ffffff", 0.06)
        crown.append(put(o, (x, y, z), turned(z=x * 200)))
    for o in crown:
        paint(o, fade("#98a04a", "#ffffff", 1.6, 3.9))
    join("cloud-crown", crown, mat="leaf")


def blade(height, width, lean, angle, at=(0, 0), low="#6d8a2c", high="#c3cf4a", fold=0.35):
    rows, colors = [], []
    for t, w in ((0, 0.55), (0.38, 1.0), (0.74, 0.72), (1, 0.03)):
        out, z = lean * t**1.7, height * (t - 0.12 * lean / height * t * t)
        rows += [(out + w * width * fold, -w * width / 2, z), (out, 0, z), (out + w * width * fold, w * width / 2, z)]
        colors += [t] * 3
    faces = []
    for i in range(3):
        for j in range(2):
            a = i * 3 + j
            faces.append((a, a + 1, a + 4, a + 3))
    o = mesh(rows, faces, "#ffffff")
    paint(o, lambda p: mix(rgb(low)[None], rgb(high)[None], p[:, 2] / height))
    return put(o, (*at, 0), turned(z=angle))


def tuft(name, blades, low="#6d8a2c", high="#c3cf4a"):
    join(name, [blade(h, w, lean, a, (0.07 * math.cos(math.radians(a)), 0.07 * math.sin(math.radians(a))), low, high) for h, w, lean, a in blades], mat="leaf")


def blossom(name, petals, z, stem, middle=None, leaves=2):
    parts = [tube([(0, 0, 0), (0.015, 0, z * 0.5), (0, 0, z)], 0.012, stem, n=4, per_span=1)]
    for i in range(leaves):
        parts.append(blade(z * 0.75, 0.09, 0.13, 40 + i * 170, low="#5f7d2e", high="#a9bb4a"))
    for length, width, up, open_, count, turn, low, high in petals:
        for i in range(count):
            rows = []
            for t, w in ((0, 0.25), (0.45, 1), (0.8, 0.7), (1, 0.04)):
                out = open_ * length * t**1.2
                rows += [(out, -w * width / 2, up * length * t), (out + width * 0.22 * w, 0, up * length * t - 0.01), (out, w * width / 2, up * length * t)]
            faces = [(a, a + 1, a + 4, a + 3) for a in (0, 1, 3, 4, 6, 7)]
            o = mesh(rows, faces, "#ffffff")
            paint(o, lambda p: mix(rgb(low)[None], rgb(high)[None], np.hypot(p[:, 0], p[:, 2]) / length))
            parts.append(put(o, (0, 0, z), turned(z=turn + 360 * i / count)))
    if middle:
        parts.append(put(shaft([(0.02, 0), (0.026, 0.012), (0.01, 0.026)], 6, middle, 0.001), (0, 0, z + 0.004)))
    join(name, parts, mat="leaf")


def rock(name, size, color, seed):
    rng = np.random.default_rng(seed)
    bm = bmesh.new()
    for _ in range(15):
        d = rng.normal(size=3)
        d /= np.linalg.norm(d)
        bm.verts.new(d * size * rng.uniform(0.85, 1.1) + [0, 0, size[2] * 0.35])
    hull = bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    data = bpy.data.meshes.new("part")
    bm.to_mesh(data)
    bm.free()
    data.shade_smooth()
    o = bpy.data.objects.new("part", data)
    bpy.context.collection.objects.link(o)
    paint(o, fade("#6f655f", color, -0.1, size[2]))
    join(name, [o], mat="rock")


def lily_pad():
    n, r = 11, 0.34
    ring = [(r * math.cos(a), r * math.sin(a), 0.035 + 0.02 * (i % 2)) for i, a in enumerate(np.linspace(0.25, 2 * math.pi - 0.25, n))]
    verts = [(0.05, 0, 0.02), *ring]
    o = mesh(verts, [(0, i, i + 1) for i in range(1, n)], lambda i: "#6f9a35" if i == 0 else "#a3c14a")
    join("lily", [o], mat="rock")


def build_plants():
    flame_tree()
    cloud_tree()
    tuft("tuft", [(0.52, 0.24, 0.30, 0), (0.60, 0.25, 0.16, 55), (0.46, 0.22, 0.32, 110), (0.66, 0.26, 0.10, 165), (0.50, 0.24, 0.30, 220), (0.58, 0.24, 0.22, 275), (0.42, 0.22, 0.34, 325)])
    tuft("sprig", [(0.17, 0.05, 0.07, 10), (0.22, 0.05, 0.04, 130), (0.15, 0.05, 0.08, 250)], "#9aa53c", "#d2cf5c")
    blossom("tulip", [(0.17, 0.13, 1.0, 0.42, 3, 0, "#4a3fae", "#7f74e0"), (0.16, 0.12, 1.0, 0.28, 3, 60, "#5a4cc0", "#938af0")], 0.42, "#6d8a34")
    blossom("lily-flower", [(0.20, 0.06, 0.55, 0.85, 6, 0, "#b8263a", "#f0596a")], 0.40, "#6d8a34", "#ffd76a", 1)
    blossom("daisy", [(0.10, 0.06, 0.25, 0.95, 6, 0, "#e79a1e", "#ffd84a")], 0.22, "#7d9438", "#b86a1c", 2)
    rock("rock", np.array([0.62, 0.5, 0.4]), "#a89a90", 3)
    rock("pebble", np.array([0.22, 0.18, 0.13]), "#8fb5a0", 8)
    lily_pad()
    for o in bpy.data.objects:
        if o.name in ("flame-trunk", "cloud-trunk", "flame-crown", "cloud-crown", "tuft"):
            occlude([o], 0.5, 0.35, 24)
