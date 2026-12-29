"""The island: ground, buildings and the meeting place. Also writes src/scenes/forest.json, the
numbers that walking, water and planting share. Map: x east, y north, metres; the sea is at 0."""
from kit import *
from plants import mesh, shaft, rough, fade, RNG

HALF, CELLS = 28.0, 96
STEP = 2 * HALF / CELLS

CLEARING = (-9.5, -1.0)
DOCK = (6.0, -5.0)
HR = (-1.5, 11.0)
# Where the paths meet, and where the rabbit starts: on the dock, in the title picture.
SPAWN = (-2.0, -6.0)
START = (3.4, -5.9)
BRIDGE = ((-4.4, -14.2), (15.6, -8.2))
LINE = ((4.6, 9.4), (13.6, -4.6))  # the Nut Express, from the hill to the east shore
PATHS = [
    [SPAWN, (-4.2, -4.2), (-6.5, -2.4), CLEARING],
    [SPAWN, (-0.6, -3.6), (2.2, -2.7), (5.0, -2.6)],
    [(-0.6, -3.6), (-0.4, 0.5), (0.6, 4.2), (-0.6, 8.2)],
    [SPAWN, (-4.2, -9.5), (-5.0, -12.6), BRIDGE[0]],
    [BRIDGE[1], (16.0, -6.2), (14.6, -3.0), (11.5, -1.2), (5.0, -2.6)],
]


def smooth(a, b, t):
    t = np.clip((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def wave(x, y, s):
    return np.sin(x * 0.31 + s) * np.cos(y * 0.27 - s * 1.7) + 0.5 * np.sin(x * 0.67 - y * 0.53 + s * 2.3)


def ground(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    a = np.arctan2(y, x)
    edge = 20.5 + 1.4 * np.sin(3 * a + 0.6) + 0.9 * np.sin(5 * a + 2.1) - np.hypot(x, y)
    cove = np.hypot((x - 6.5) / 1.15, y + 13.5) - 8.0 + 0.5 * np.sin(4 * np.arctan2(y + 13.5, x - 6.5))
    k = 1.6
    h = np.clip(0.5 + 0.5 * (cove - edge) / k, 0, 1)
    d = cove * (1 - h) + edge * h - k * h * (1 - h)  # metres inland from the shore
    land = 0.62 * smooth(0, 2.6, d) + 0.10 * wave(x, y, 1.0) * smooth(1, 5, d)
    hill = 11.0 - np.hypot((x + 2.5) * 0.85, y - 12.5) + 0.7 * wave(x, y, 4.0)
    land = land + 1.7 * smooth(0, 4.2, hill) * smooth(0.5, 3, d)
    sea = np.clip(d * 0.30, -2.6, 0) + np.clip(d, -0.6, 0) * 0.2
    return np.where(d > 0, land, sea)


def path_distance(x, y):
    best = np.full(np.shape(x), 99.0)
    for line in PATHS:
        for a, b in zip(line, line[1:]):
            a, b = np.array(a), np.array(b)
            t = np.clip(((x - a[0]) * (b - a)[0] + (y - a[1]) * (b - a)[1]) / ((b - a) @ (b - a)), 0, 1)
            best = np.minimum(best, np.hypot(x - a[0] - t * (b - a)[0], y - a[1] - t * (b - a)[1]))
    return np.minimum(best, np.hypot(x - CLEARING[0], y - CLEARING[1]) - 2.0)


def rope_distance(x, y):
    a, b, p = np.array(LINE[0]), np.array(LINE[1]), np.array((x, y))
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
    return float(np.linalg.norm(p - a - (b - a) * t))


def z_at(x, y):
    return float(ground(x, y))


def terrain():
    axis = np.linspace(-HALF, HALF, CELLS + 1)
    x, y = np.meshgrid(axis, axis)
    z = ground(x, y)
    n = CELLS + 1
    keep = lambda r, c: z[r : r + 2, c : c + 2].max() > -2.2
    faces = []
    for r in range(CELLS):
        for c in range(CELLS):
            if keep(r, c):
                i = r * n + c
                faces += [(i, i + 1, i + n + 1), (i, i + n + 1, i + n)]
    o = mesh(np.c_[x.ravel(), y.ravel(), z.ravel()], faces, "#ffffff")
    data = o.data
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(data)
    bm.free()

    def color(p):
        px, py, pz = p.T
        grass = mix(rgb("#aba63c")[None], rgb("#cfc257")[None], 0.5 + 0.35 * wave(px, py, 2.0) + 0.12 * wave(px * 3, py * 3, 5))
        slope = np.hypot(*(np.array([ground(px + 0.4, py) - ground(px - 0.4, py), ground(px, py + 0.4) - ground(px, py - 0.4)]) / 0.8))
        grass = mix(grass, rgb("#9c9238")[None], (slope - 0.25) * 1.6)
        out = mix(rgb("#d8b98a")[None], grass, 0.5 + (path_distance(px, py) - 0.85 + 0.22 * wave(px * 2.4, py * 2.4, 3)) * 2.2)
        out = mix(rgb("#ecd9ac")[None], out, (pz - 0.12) / 0.22)
        return mix(rgb("#8f7fae")[None], out, (pz + 0.9) / 0.9)

    return paint(o, color), z


def shade(hex_color, amount):
    """Slightly lighter or darker, for planks that differ."""
    c = [int(hex_color[i : i + 2], 16) for i in (1, 3, 5)]
    k = 1 + float(RNG.uniform(-amount, amount))
    return "#" + "".join(f"{int(min(255, v * k)):02x}" for v in c)


def box(size, at, color, turn=None, vary=0.06, loose=0.0):
    """Box centred on `at`."""
    sx, sy, sz = (s / 2 for s in size)
    v = np.array([(x, y, z) for z in (-sz, sz) for x, y in ((-sx, -sy), (sx, -sy), (sx, sy), (-sx, sy))])
    v = v + RNG.normal(0, loose, v.shape) if loose else v
    o = mesh(v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], shade(color, vary))
    return put(o, at, turn)


def move(parts, at, angle=0):
    for o in parts:
        put(o, at, turned(z=angle))
    return parts


def cabin(w, d, h, roof, wall, sign):
    """A-frame with a planked roof that almost reaches the ground. The front looks to -y."""
    parts = []
    slope = math.atan2(h, w / 2)
    length = math.hypot(h, w / 2) + 0.45
    # walls: standing boards cut by the roof line
    boards = 9
    for y in (-d / 2 + 0.35, d / 2 - 0.3):
        for i in range(boards):
            x0, x1 = (-w / 2 + 0.2) + (w - 0.4) * i / boards, (-w / 2 + 0.2) + (w - 0.4) * (i + 1) / boards
            t0, t1 = (h * (1 - abs(x) / (w / 2)) - 0.03 for x in (x0, x1))
            c = shade(wall, 0.09)
            y1 = y + 0.09
            mid = [(0, h - 0.03)] if x0 < -1e-6 and x1 > 1e-6 else []
            top = [(x0, max(t0, 0.02)), *mid, (x1, max(t1, 0.02))]
            line = [(x0, 0), (x1, 0), *reversed(top)]
            n = len(line)
            parts.append(mesh([(x, y, z) for x, z in line] + [(x, y1, z) for x, z in line], [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)], c))
    # roof: overlapping rows
    rows, planks = 6, 5
    for s in (1, -1):
        for r in range(rows):
            along = 0.02 + (length - 0.02) * (r + 0.5) / rows
            widths = RNG.uniform(0.8, 1.2, planks)
            widths = widths / widths.sum() * (d + 0.3)
            y = -(d + 0.3) / 2
            for pw in widths:
                size = (length / rows + 0.10, pw - 0.012, 0.075)
                cx, cz = s * along * math.cos(slope), h - along * math.sin(slope)
                lift = 0.07
                at = (cx + s * lift * math.sin(slope), y + pw / 2, cz + lift * math.cos(slope))
                parts.append(box(size, at, roof, turned(y=s * math.degrees(slope) - s * 4), 0.07, 0.006))
                y += pw
        for y in (-d / 2 + 0.12, d / 2 - 0.1):  # rafters
            parts.append(box((length, 0.12, 0.13), (s * length / 2 * math.cos(slope), y, h - length / 2 * math.sin(slope) - 0.05), "#91614a", turned(y=s * math.degrees(slope))))
    # the roll along the ridge
    roll = shaft([(0.02, 0), (0.19, 0.01), (0.2, 0.18), (0.15, 0.2), (0.15, d * 0.5), (0.15, d + 0.12), (0.2, d + 0.14), (0.19, d + 0.31), (0.02, d + 0.32)], 9, roof, 0.004)
    parts.append(put(roll, (0, d / 2 + 0.16, h + 0.06), turned(x=90)))
    front = -d / 2 + 0.33
    # door, awning, sign, window
    parts += [box((0.62, 0.06, 1.02), (0, front - 0.01, 0.51), "#5a3a2b"), box((0.50, 0.05, 0.92), (0, front - 0.04, 0.48), "#a8683c")]
    parts.append(put(shaft([(0.03, 0), (0.03, 0.04)], 6, "#f0c25a", 0), (0.17, front - 0.06, 0.48), turned(x=90)))
    for i in range(4):
        parts.append(box((0.31, 0.52, 0.05), (-0.465 + 0.31 * i, front - 0.26, 1.16), roof, turned(x=17), 0.08))
    for s in (1, -1):
        parts.append(box((0.07, 0.07, 1.1), (s * 0.56, front - 0.44, 0.55), "#91614a"))
    parts.append(box((0.78, 0.07, 0.40), (0, front - 0.05, 1.47), "#d98a4a", vary=0))
    parts += sign(front - 0.095, 1.47)
    return parts


def leaf_sign(y, z):
    """Two paws shaking, reduced to two leaves: the company's mark."""
    o = []
    for s, c in ((1, "#f7ead4"), (-1, "#7fb59a")):
        line = [(0, -0.10), (s * 0.11, -0.05), (s * 0.15, 0.04), (s * 0.09, 0.12), (s * 0.015, 0.05)]
        o.append(mesh([(x, y, z + q) for x, q in line], [tuple(range(5) if s > 0 else reversed(range(5)))], c))
    return o


def acorn_sign(y, z):
    nut = [(0.10, 0.02), (0.075, -0.07), (0, -0.13), (-0.075, -0.07), (-0.10, 0.02)]
    hat = [(0.13, 0.02), (0.10, 0.09), (0.02, 0.11), (0.02, 0.15), (-0.02, 0.15), (-0.02, 0.11), (-0.10, 0.09), (-0.13, 0.02)]
    flat = lambda line, c, d: mesh([(x, y - d, z + q) for x, q in line], [tuple(reversed(range(len(line))))], c)
    return [flat(nut, "#f7ead4", 0), flat(hat, "#7a4a30", 0.004)]


def dock():
    """A half-round deck over the water, boards running out to sea."""
    top, parts = 0.62, []
    width, boards = 9.0, 17
    for i in range(boards):
        x = -width / 2 + width * (i + 0.5) / boards
        reach_out = 3.0 * math.sqrt(max(0.05, 1 - (x / (width / 2 + 0.2)) ** 2)) + 0.5
        parts.append(box((width / boards - 0.025, reach_out + 1.6, 0.14), (x, 0.8 - reach_out / 2, top - 0.07), "#b08a70", vary=0.09, loose=0.008))
    parts.append(box((width * 0.9, 0.16, 0.2), (0, -0.4, top - 0.22), "#6d4c3c"))
    parts.append(box((width * 0.6, 0.16, 0.2), (0, -2.2, top - 0.22), "#6d4c3c"))
    posts = [(-3.6, -1.7), (-1.5, -3.15), (1.5, -3.15), (3.6, -1.7)]
    for x, y in posts:
        parts.append(put(shaft([(0.19, 0), (0.17, 1.6), (0.18, 2.75), (0.21, 2.78), (0.19, 2.9)], 9, "#a07a62", 0.006), (x, y, -2.0)))
    return parts, top, posts


def lantern():
    parts = [shaft([(0.16, 0), (0.13, 0.16), (0.06, 0.24), (0.045, 1.4), (0.05, 2.5), (0.02, 2.95)], 6, "#75593f", 0.004, (0.07, 0))]
    parts.append(box((0.62, 0.05, 0.05), (0.30, 0, 2.52), "#75593f", turned(y=-8), 0))
    at = (0.55, 0, 1.95)
    parts.append(put(shaft([(0.02, 0.52), (0.09, 0.50), (0.17, 0.40), (0.155, 0.385)][::-1], 6, "#6f7440", 0), at))
    parts.append(put(shaft([(0.08, 0.0), (0.14, 0.03), (0.13, 0.05)], 6, "#6f7440", 0), at))
    for i in range(6):
        a = math.radians(60 * i)
        parts.append(box((0.02, 0.02, 0.35), (at[0] + 0.14 * math.cos(a), at[1] + 0.14 * math.sin(a), at[2] + 0.22), "#6f7440", vary=0))
    glass = put(shaft([(0.115, 0.05), (0.128, 0.39)], 6, "#ffe9a8", 0), at)
    return parts, [glass]


def mailbox():
    parts = [shaft([(0.09, 0), (0.07, 0.42), (0.19, 0.45), (0.19, 0.52), (0.165, 0.55), (0.17, 0.98), (0.22, 1.0), (0.21, 1.06), (0.13, 1.16), (0.03, 1.2)], 8, "#d8503c", 0.003)]
    parts.append(box((0.18, 0.03, 0.035), (0, -0.165, 0.86), "#5a231d", vary=0))
    parts.append(box((0.15, 0.02, 0.10), (0, -0.163, 0.70), "#f7ead4", vary=0))
    return parts


def fence(n):
    parts = []
    for i in range(n + 1):
        parts.append(box((0.16, 0.14, 0.78), (i * 1.15, 0, 0.34), "#b56f50", turned(y=float(RNG.uniform(-5, 5))), 0.08, 0.012))
    for i in range(n):
        for z in (0.30, 0.56):
            parts.append(box((1.3, 0.07, 0.15), (i * 1.15 + 0.57, -0.09, z), "#c98262", turned(y=float(RNG.uniform(-5, 5))), 0.08, 0.012))
    return parts


def boat():
    def ring(k, z, inset=0.0):
        side = [(-1.15, 0.30), (-0.5, 0.48), (0.4, 0.48), (1.0, 0.30), (1.45, 0.02)]
        line = [(x * k, -(y * k - inset), z + 0.10 * max(0, x) ** 2) for x, y in side]
        return line + [(x, -y, q) for x, y, q in reversed(line)]
    hull = skin([ring(0.78, -0.12), ring(1.0, 0.32), ring(0.93, 0.32, 0.0), ring(0.72, 0.0)], ["#a07760", "#cda184", "#8a6452"])
    rod = tube([(0.30, 0.28, 0.30), (0.75, 0.75, 0.95), (1.15, 1.25, 1.20)], lambda t: 0.018 * (1 - t) + 0.005, "#d8743a", n=5, per_span=2)
    line = tube([(1.15, 1.25, 1.20), (1.17, 1.28, 0.6), (1.16, 1.27, 0.0)], 0.004, "#f7ead4", n=3, per_span=1)
    return [hull, box((0.24, 0.82, 0.05), (-0.25, 0, 0.2), "#b5764c"), rod, line]


def table():
    parts = [shaft([(0.72, 0), (0.56, 0.10), (0.53, 0.38), (0.80, 0.43), (0.82, 0.50), (0.79, 0.52)], 13, "#b07650", 0.010)]
    for r, z, c in ((0.77, 0.523, "#e9c08a"), (0.56, 0.526, "#d8a870"), (0.50, 0.529, "#e9c08a"), (0.30, 0.532, "#d8a870"), (0.24, 0.535, "#e9c08a")):
        parts.append(mesh([(x, y, z) for x, y in circle(r, 13)], [tuple(range(13))], c))
    # Plans, acorns and a cup
    parts.append(box((0.30, 0.21, 0.004), (0.10, 0.10, 0.540), "#fdf8ea", turned(z=14), 0))
    parts.append(box((0.24, 0.17, 0.004), (0.05, 0.16, 0.545), "#f3ead2", turned(z=-9), 0))
    for x, y in ((-0.34, 0.22), (-0.27, 0.27), (-0.29, 0.17)):
        parts.append(put(shaft([(0.004, 0), (0.026, 0.02), (0.030, 0.045)], 7, "#d59a4c", 0.0005), (x, y, 0.535)))
        parts.append(put(shaft([(0.036, 0.044), (0.030, 0.062), (0.006, 0.070), (0.005, 0.082)], 7, "#8a5636", 0.0005), (x, y, 0.535)))
    parts.append(put(shaft([(0.030, 0), (0.040, 0.02), (0.042, 0.07), (0.036, 0.07), (0.034, 0.055)], 9, "#7fb59a", 0), (0.38, 0.12, 0.535)))
    return parts


SEAT, SEAT_AT = 0.30, 1.0


def stool():
    return [shaft([(0.23, 0), (0.18, 0.06), (0.17, 0.24), (0.205, 0.28), (0.19, SEAT - 0.005)], 9, "#b9805a", 0.006), mesh([(x, y, SEAT) for x, y in circle(0.185, 9)], [tuple(range(9))], "#e9c08a")]


def bridge():
    """An arch of boards; walk.ts uses the same curve."""
    (ax, ay), (bx, by) = BRIDGE
    length = math.hypot(bx - ax, by - ay)
    angle = math.degrees(math.atan2(by - ay, bx - ax))
    low = (z_at(ax, ay) + 0.04, z_at(bx, by) + 0.04)
    rise = 1.55
    top = lambda t: low[0] + (low[1] - low[0]) * t + rise * math.sin(math.pi * t)
    parts, n = [], 44
    for i in range(n):
        t = (i + 0.5) / n
        tilt = -math.degrees(math.atan2(top(t + 0.01) - top(t - 0.01), 0.02 * length))
        parts.append(box((length / n - 0.02, 1.7, 0.09), (length * t, 0, top(t) - 0.045), "#b08a70", turned(y=tilt), 0.09, 0.006))
    for s in (1, -1):
        for i in range(12):
            t0, t1 = i / 12, (i + 1) / 12
            tilt = -math.degrees(math.atan2(top(t1) - top(t0), length / 12))
            for up, thick in ((-0.16, 0.16), (0.40, 0.07), (0.66, 0.09)):
                parts.append(box((length / 12 / math.cos(math.radians(tilt)) + 0.05, 0.08, thick), (length * (t0 + t1) / 2, s * 0.84, (top(t0) + top(t1)) / 2 + up), "#a56a4c", turned(y=tilt), 0.05))
        for i in range(13):
            t = i / 12
            parts.append(put(shaft([(0.075, -0.25), (0.065, 0.72), (0.09, 0.76), (0.03, 0.86)], 6, "#91614a", 0.003), (length * t, s * 0.84, top(t))))
    legs = []
    for t in (0.22, 0.42, 0.58, 0.78):
        for s in (1, -1):
            parts.append(put(shaft([(0.12, 0), (0.10, top(t) + 2.2)], 7, "#91614a", 0.004), (length * t, s * 0.7, -2.4)))
            a = math.radians(angle)
            legs.append((ax + length * t * math.cos(a) - s * 0.7 * math.sin(a), ay + length * t * math.sin(a) + s * 0.7 * math.cos(a)))
    move(parts, (ax, ay, 0), angle)
    return parts, dict(from_=(ax, ay), to=(bx, by), low=low, rise=rise), legs


ROPE_TOP, SAG = 3.3, 0.9


def rope_line():
    """Two posts with a rope between them. The basket travels in the scene."""
    parts, ends = [], []
    for x, y in LINE:
        z = z_at(x, y) - 0.1
        parts.append(put(shaft([(0.24, 0), (0.17, 0.3), (0.13, 2.0), (0.14, ROPE_TOP + 0.35), (0.04, ROPE_TOP + 0.6)], 7, "#b07650", 0.008), (x, y, z)))
        parts.append(put(shaft([(0.02, -0.05), (0.26, -0.05), (0.26, -0.02), (0.20, 0), (0.26, 0.02), (0.26, 0.05), (0.02, 0.05)], 10, "#e0a04a", 0.002), (x, y, z + ROPE_TOP), turned(z=math.degrees(math.atan2(LINE[1][1] - LINE[0][1], LINE[1][0] - LINE[0][0]))) @ turned(x=90)))
        parts.append(box((0.9, 0.9, 0.12), (x, y, z + 0.14), "#b08a70"))
        ends.append((x, y, z + ROPE_TOP + 0.24))
    a, b = (np.array(e) for e in ends)
    points = [tuple(a + (b - a) * t - [0, 0, SAG * 4 * t * (1 - t)]) for t in np.linspace(0, 1, 13)]
    parts.append(tube(points, 0.022, "#7a5a44", n=4, per_span=1))
    return parts, ends


def basket():
    parts = [shaft([(0.17, -0.86), (0.25, -0.62), (0.27, -0.52), (0.24, -0.52), (0.20, -0.60)], 9, "#d2a062", 0.006)]
    parts.append(put(shaft([(0.03, -0.05), (0.10, -0.04), (0.10, 0.04), (0.03, 0.05)], 8, "#e0a04a", 0), (0, 0, 0.03), turned(x=90)))
    for s in (1, -1):
        parts.append(tube([(s * 0.25, 0, -0.53), (s * 0.20, 0, -0.30), (0, 0, 0.0)], 0.014, "#7a5a44", n=4, per_span=2))
    for i in range(7):
        a = i * 2.4
        parts.append(put(shaft([(0.01, -0.05), (0.055, -0.01), (0.06, 0.03)], 6, "#d59a4c", 0.001), (0.11 * math.cos(a) * (i > 0), 0.11 * math.sin(a) * (i > 0), -0.56)))
        parts.append(put(shaft([(0.072, 0.03), (0.055, 0.065), (0.008, 0.075), (0.008, 0.10)], 6, "#8a5636", 0.001), (0.11 * math.cos(a) * (i > 0), 0.11 * math.sin(a) * (i > 0), -0.56)))
    return parts


def foam(x, y, r, n=14):
    """A bright ring where something stands in the water."""
    a, b = circle(r, n), circle(r + 0.075, n)
    v = [(x + p * float(RNG.uniform(0.98, 1.06)), y + q * float(RNG.uniform(0.98, 1.06)), 0.012) for p, q in a + b]
    return mesh(v, [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)], "#ffffff")


def scatter(blocks, count, gap, ok, tries=4000):
    """Random places that keep `gap` from each other and stay out of the blocks."""
    out = []
    for _ in range(tries):
        if len(out) == count:
            break
        x, y = RNG.uniform(-HALF + 5, HALF - 5, 2)
        if not ok(x, y, z_at(x, y)) or any(math.hypot(x - q[0], y - q[1]) < gap for q in out):
            continue
        if any(math.hypot(x - bx, y - by) < r + gap * 0.5 for bx, by, r in blocks):
            continue
        out.append((x, y))
    return out


def build_island():
    land, heights = terrain()
    wood, rings, glass = [], [], []
    blocks = []  # x, y, radius: nothing grows or walks here

    deck, deck_top, posts = dock()
    wood += move(deck, (*DOCK, 0))
    rings += [foam(DOCK[0] + x, DOCK[1] + y, 0.19) for x, y in posts]

    boathouse = (DOCK[0] + 1.7, DOCK[1] + 0.9)
    wood += move(cabin(3.4, 2.9, 2.75, "#7fb59a", "#c79a6c", acorn_sign), (*boathouse, deck_top), -14)
    blocks += [(boathouse[0] + dx, boathouse[1] + dy, 1.25) for dx, dy in ((-0.6, 0), (0.6, 0.2))]
    hr_z = z_at(*HR) - 0.05
    wood += move(cabin(3.6, 3.0, 2.9, "#74ab95", "#b98560", leaf_sign), (*HR, hr_z), 10)
    blocks += [(HR[0] + dx, HR[1], 1.35) for dx in (-0.6, 0.6)]

    for (x, y), a in (((-0.2, -5.2), 180), ((-5.6, -4.3), 60), ((1.6, 6.2), 200), ((-7.2, 1.4), -60)):
        post, lamp = lantern()
        wood += move(post, (x, y, z_at(x, y) - 0.04), a)
        glass += move(lamp, (x, y, z_at(x, y) - 0.04), a)
        blocks.append((x, y, 0.25))
    at = (1.2, 9.2)
    wood += move(mailbox(), (*at, z_at(*at) - 0.03), 15)
    blocks.append((*at, 0.3))
    for x, y, a, n in ((-5.9, 1.9, 28, 3), (1.7, 0.4, 70, 2), (4.0, 8.0, -30, 3)):
        rails = fence(n)
        for o in move(rails, (x, y, 0), a):  # every vertex follows the ground
            for v in o.data.vertices:
                v.co.z += z_at(v.co.x, v.co.y) - 0.06
        wood += rails
        for i in range(n * 2 + 1):
            blocks.append((x + i * 0.575 * math.cos(math.radians(a)), y + i * 0.575 * math.sin(math.radians(a)), 0.25))
    skiff = (1.4, -9.2)
    wood += move(boat(), (*skiff, 0.0), -18)
    rings.append(put(mesh(*boat_foam(), "#ffffff"), (*skiff, 0.012), turned(z=-18)))
    cz = z_at(*CLEARING) - 0.02
    wood += move(table(), (*CLEARING, cz))
    blocks.append((*CLEARING, 0.95))
    seats = []
    for a in (158, 90, 22, -90):
        x, y = CLEARING[0] + SEAT_AT * math.cos(math.radians(a)), CLEARING[1] + SEAT_AT * math.sin(math.radians(a))
        wood += move(stool(), (x, y, cz), a)
        seats.append((x, y))
        blocks.append((x, y, 0.32))
    arch, span, legs = bridge()
    wood += arch
    rings += [foam(x, y, 0.13, 9) for x, y in legs if z_at(x, y) < 0]
    posts_and_rope, ends = rope_line()
    wood += posts_and_rope
    blocks += [(x, y, 0.5) for x, y in LINE]
    blocks += [(DOCK[0] + x, DOCK[1] + y, 0.24) for x, y in posts]

    # Planting
    inland = lambda low, away: lambda x, y, z: z > low and path_distance(x, y) > away and math.hypot(x - DOCK[0], y - DOCK[1]) > 5.3
    sunny = lambda x, y: math.hypot(x - CLEARING[0], y - CLEARING[1]) > 4.2 and math.hypot(x - CLEARING[0] + 4.2, y - CLEARING[1] + 4.0) > 4.6 and math.hypot(x - CLEARING[0] - 3.5, y - CLEARING[1] + 5) > 4.2 and rope_distance(x, y) > 1.9
    behind = lambda x, y, z: z > 0.45 and sunny(x, y) and path_distance(x, y) > 1.7 and math.hypot(x - DOCK[0], y - DOCK[1]) > 5.6 and (y > 1 or x < -6 or x > 12)
    blocks += [(HR[0] + 1.3, HR[1] - 2.5, 0.35), (at[0] + 0.75, at[1] - 0.45, 0.35)]
    lots = {}
    trees = scatter(blocks, 34, 2.5, behind)
    lots["flame"] = trees[:23]
    lots["cloud"] = trees[23:]
    blocks += [(x, y, 0.45) for x, y in trees]
    rocks = scatter(blocks, 11, 3.0, inland(0.1, 1.4))
    lots["rock"] = rocks
    blocks += [(x, y, 0.6) for x, y in rocks]
    lots["tuft"] = scatter(blocks, 60, 0.9, inland(0.3, 1.0))
    lots["sprig"] = scatter(blocks, 260, 0.35, inland(0.25, 0.75))
    patch = lambda s: lambda x, y, z: z > 0.3 and path_distance(x, y) > 0.8 and wave(x * 1.6, y * 1.6, s) > 0.75 and math.hypot(x - DOCK[0], y - DOCK[1]) > 5
    lots["tulip"] = scatter(blocks, 55, 0.38, patch(1.3))
    lots["lily-flower"] = scatter(blocks, 34, 0.42, patch(6.1))
    lots["daisy"] = scatter(blocks, 70, 0.32, patch(3.2))
    lots["pebble"] = scatter(blocks, 34, 0.5, lambda x, y, z: -0.14 < z < 0.08)
    lots["lily"] = scatter(blocks, 16, 0.75, lambda x, y, z: -1.0 < z < -0.35 and math.hypot(x - 5, y + 11) < 8 and math.hypot(x - DOCK[0], y - DOCK[1]) > 4.4 and math.hypot(x - skiff[0], y - skiff[1]) > 1.7)
    rings += [foam(x, y, 0.19, 9) for x, y in lots["pebble"] if z_at(x, y) < 0.02]

    join("ground", [land], mat="ground")
    buildings = join("buildings", wood, mat="wood")
    join("lamps", glass, mat="glow")
    join("foam", rings, mat="foam")
    join("basket", basket(), mat="wood")
    occlude([bpy.data.objects["ground"], buildings], 1.1, 0.36, 24)

    # three: x = x, z = -y
    r2 = lambda v: round(float(v), 3)
    spot = lambda p: [round(float(p[0]), 2), round(-float(p[1]), 2)]
    plants = {}
    for name, places in lots.items():
        plants[name] = [[*spot(p), round(z_at(*p) if name != "lily" else 0.0, 2), round(float(RNG.uniform(0, 6.28)), 2), round(float(RNG.uniform(0.78, 1.22)), 2)] for p in places]
    data = dict(
        half=HALF, cells=CELLS,
        # rows from north (z = -half) to south, centimetres
        heights=[int(round(v * 100)) for v in heights[::-1].ravel()],
        dock=dict(x=DOCK[0], z=-DOCK[1], y=deck_top),
        bridge=dict(start=spot(BRIDGE[0]), end=spot(BRIDGE[1]), low=[r2(v) for v in span["low"]], rise=span["rise"]),
        rope=dict(ends=[[r2(x), r2(z), r2(-y)] for x, y, z in ends], sag=SAG),
        blocks=[[*spot(b), round(b[2], 2)] for b in blocks],
        spawn=spot(START), clearing=spot(CLEARING), seats=[spot(s) for s in seats], floor=r2(cz), stool=SEAT,
        folk=dict(badger=spot((HR[0] + 1.3, HR[1] - 2.5)), hedgehog=spot((at[0] + 0.75, at[1] - 0.45)), frog=spot(skiff)),
        plants=plants,
    )
    (ROOT / "src/scenes/forest.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")


def boat_foam():
    side = [(-0.96, 0.25), (-0.42, 0.40), (0.33, 0.40), (0.83, 0.25), (1.19, 0.02)]
    line = side + [(x, -y) for x, y in reversed(side)]
    n = len(line)
    v = [(x * k, y * k, 0) for k in (0.9, 1.05) for x, y in line]
    return v, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
