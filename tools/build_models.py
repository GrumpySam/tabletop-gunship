# Builds every model in the game. Run: blender --background --python tools/build_models.py -- models
# Everything is y up and faces +z, in real metres. Each corner carries a daylight colour, a heat value
# for the thermal view, baked shading, and (soldiers only) up to two bones.
import bpy, bmesh, json, math, random, struct, sys
from mathutils import Vector as V, Matrix, Euler
from mathutils.bvhtree import BVHTree
OUT = sys.argv[sys.argv.index('--') + 1]
random.seed(4)
WOOD, METAL, RUBBER, GLASS = 0x6b5842, 0x3b3e3c, 0x232323, 0x26303a

class Model:
    def __init__(s, name, ao=0.6, reach=1.0, ground=True): s.name, s.ao, s.reach, s.ground, s.parts = name, ao, reach, ground, []
    def add(s, bm, color, heat, bone=0, group=0, weights=None, jitter=0.0):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.ensure_lookup_table(); bm.verts.index_update()
        s.parts.append(dict(v=[v.co.copy() for v in bm.verts], f=[[v.index for v in f.verts] for f in bm.faces], c=color, h=heat, b=bone, g=group, w=weights, j=jitter)); bm.free()
    def box(s, w, h, d, x, y, z, color, heat=.3, bone=0, bevel=0, rot=(0, 0, 0), top=(1, 1), shift=0, group=0, pivot=None):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            t = v.co.y > 0; v.co = V((v.co.x * w * (top[0] if t else 1), v.co.y * h, v.co.z * d * (top[1] if t else 1) + (shift if t else 0)))
        if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect='EDGES', profile=.5)
        R = Euler(rot).to_matrix()
        for v in bm.verts: v.co = R @ v.co + V((x, y, z))
        s.add(bm, color, heat, bone, group)
    def cyl(s, a, b, r0, r1, color, heat=.3, n=8, bone=0, group=0):
        a, b = V(a), V(b); q = (b - a).to_track_quat('Z', 'Y').to_matrix(); bm = bmesh.new()
        A = [bm.verts.new(a + q @ V((math.cos(i / n * math.tau) * r0, math.sin(i / n * math.tau) * r0, 0))) for i in range(n)]
        B = [bm.verts.new(b + q @ V((math.cos(i / n * math.tau) * r1, math.sin(i / n * math.tau) * r1, 0))) for i in range(n)]
        for i in range(n): bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
        bm.faces.new(A); bm.faces.new(B); s.add(bm, color, heat, bone, group)
    def ball(s, c, r, color, heat=.3, n=8, m=6, low=-1, bone=0, group=0, lump=0):
        # low: cut the ellipsoid off below this height (-1..1)
        bm = bmesh.new(); rows = []
        for j in range(m + 1):
            y = low + (1 - low) * j / m if low > -1 else -math.cos(math.pi * j / m); k = math.sqrt(max(0, 1 - y * y))
            if low > -1: a = math.asin(low); a = a + (math.pi / 2 - a) * j / m; y, k = math.sin(a), math.cos(a)
            if k < 1e-3: rows.append([bm.verts.new((c[0], c[1] + y * r[1], c[2]))]); continue
            row = []
            for i in range(n):
                g = 1 + random.uniform(-lump, lump); row.append(bm.verts.new((c[0] + math.cos(i / n * math.tau) * k * r[0] * g, c[1] + y * r[1] * g, c[2] + math.sin(i / n * math.tau) * k * r[2] * g)))
            rows.append(row)
        for A, B in zip(rows, rows[1:]):
            for i in range(n):
                i2 = (i + 1) % n
                if len(A) == 1: bm.faces.new((A[0], B[i], B[i2]))
                elif len(B) == 1: bm.faces.new((A[i], A[i2], B[0]))
                else: bm.faces.new((A[i], A[i2], B[i2], B[i]))
        if len(rows[0]) > 1: bm.faces.new(rows[0])
        s.add(bm, color, heat, bone, group)
    def loft(s, rings, color, heat=.3, n=8, axis='y', square=1.0, bone=0, group=0):
        # rings: (centre, half width, half depth[, (bone a, bone b, share of b)[, heat]]). square < 1 gives boxier sections.
        bm = bmesh.new(); rows, W = [], []
        for ring in rings:
            c, rx, rz = ring[:3]; row = []
            for i in range(n):
                a = (i + .5) / n * math.tau; ca, sa = math.cos(a), math.sin(a); u = math.copysign(abs(ca) ** square, ca) * rx; w = math.copysign(abs(sa) ** square, sa) * rz
                p = V((u, 0, w)) if axis == 'y' else V((u, w, 0)); row.append(bm.verts.new(V(c) + p)); W.append(ring[3] if len(ring) > 3 and ring[3] else (bone, bone, 0))
            rows.append(row)
        for A, B in zip(rows, rows[1:]):
            for i in range(n): bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
        bm.faces.new(rows[0]); bm.faces.new(rows[-1]); s.add(bm, color, heat, bone, group, W)
    def prism(s, pts, x0, x1, color, heat=.3, bevel=0, axis='x', bone=0):
        # pts: outline as (z, y) for axis x, (x, y) for axis z, (x, z) for axis y
        P = {'x': lambda p, t: V((t, p[1], p[0])), 'z': lambda p, t: V((p[0], p[1], t)), 'y': lambda p, t: V((p[0], t, p[1]))}[axis]; bm = bmesh.new()
        A = [bm.verts.new(P(p, x0)) for p in pts]; B = [bm.verts.new(P(p, x1)) for p in pts]; k = len(pts)
        for i in range(k): bm.faces.new((A[i], A[(i + 1) % k], B[(i + 1) % k], B[i]))
        bm.faces.new(A); bm.faces.new(B)
        if bevel: bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect='EDGES', profile=.5)
        s.add(bm, color, heat, bone)
    def bake(s):
        trees = {}
        for g in {p['g'] for p in s.parts}:
            vs, fs = [], []
            for p in s.parts:
                if p['g'] == g: o = len(vs); vs += p['v']; fs += [[i + o for i in f] for f in p['f']]
            trees[g] = BVHTree.FromPolygons(vs, fs)
        rays = []
        for i in range(40): y = 1 - (i + .5) / 40; a = i * 2.39996; k = math.sqrt(1 - y * y); rays.append(V((math.cos(a) * k, math.sin(a) * k, y)))
        seen, out, idx = {}, [], []
        for p in s.parts:
            norm = []
            for f in p['f']:
                n = V((0, 0, 0))
                for i in range(len(f)): a, b = p['v'][f[i]], p['v'][f[(i + 1) % len(f)]]; n += a.cross(b)
                norm.append(n)
            at = {}
            for k, f in enumerate(p['f']):
                for i in f: at.setdefault(i, []).append(k)
            cache = {}
            for k, f in enumerate(p['f']):
                if norm[k].length < 1e-9: continue
                nk = norm[k].normalized(); ids = []
                for i in f:
                    n = V((0, 0, 0))
                    for m in at[i]:
                        if norm[m].length > 1e-9 and norm[m].normalized().dot(nk) > .72: n += norm[m]
                    n.normalize(); key = (i, round(n.x, 2), round(n.y, 2), round(n.z, 2))
                    if key not in cache:
                        co = p['v'][i]; q = n.to_track_quat('Z', 'Y').to_matrix(); hit = 0
                        # Nudge towards the face centre so corners that touch another part still see out.
                        mid = sum((p['v'][j] for j in f), V((0, 0, 0))) / len(f); o = co.lerp(mid, .06) + n * s.reach * .015
                        for r in rays:
                            d = q @ r; h = trees[p['g']].ray_cast(o, d, s.reach)
                            if h[0] is not None: hit += 1 - h[3] / s.reach * .6
                            elif s.ground and p['g'] == 0 and d.y < 0 and o.y / -d.y < s.reach: hit += .7
                        shade = 1 - s.ao * hit / len(rays); w = p['w'][i] if p['w'] else (p['b'], p['b'], 0); c = p['c']; j = 1 + (random.uniform(-p['j'], p['j']) if p['j'] else 0)
                        rec = (co.x, co.y, co.z, n.x, n.y, n.z, *[min(255, int(((c >> sh) & 255) * shade * j)) for sh in (16, 8, 0)], min(255, int(255 * p['h'] * (.35 + .65 * shade) * j)), int(w[0]), int(w[1]), int(w[2] * 255), 0)
                        cache[key] = len(out); out.append(rec)
                    ids.append(cache[key])
                for i in range(1, len(f) - 1): idx += [ids[0], ids[i], ids[i + 1]]
        return out, idx

models = []
def model(*a, **k): m = Model(*a, **k); models.append(m); return m

# ---------- Soldiers ----------
# Bones: 0 pelvis 1 chest 2 head 3/4 left arm 5/6 right arm 7 gun 8/9/10 left leg 11/12/13 right leg. Left is +x. Arms hang straight down.
def limbs(m, cloth, ch, glove, gh, boot, slim=1.0):
    for sx, a, b in ((1, 3, 4), (-1, 5, 6)):
        x = .205 * sx
        m.loft([((x * .9, 1.50, 0), .05, .06, (1, a, .5)), ((x, 1.45, 0), .075, .08, (a, a, 0)), ((x, 1.33, 0), .064, .07, (a, a, 0)), ((x, 1.20, 0), .054, .058, (a, b, .25)), ((x, 1.15, 0), .054, .058, (a, b, .75)), ((x, 1.05, 0), .052, .055, (b, b, 0)), ((x, .94, 0), .04, .043, (b, b, 0))], cloth, ch)
        m.box(.075, .12, .09, x, .88, .01, glove, gh, b, .02)
    for sx, a, b, c in ((1, 8, 9, 10), (-1, 11, 12, 13)):
        x = .105 * sx
        m.loft([((x * .85, .98, 0), .10, .115, (0, a, .4)), ((x, .88, 0), .098 * slim, .11, (a, a, 0)), ((x, .70, 0), .086 * slim, .095, (a, a, 0)), ((x, .54, .005), .07, .076, (a, b, .3)), ((x, .47, .005), .068, .074, (a, b, .75)), ((x, .33, -.005), .068, .074, (b, b, 0)), ((x, .18, 0), .058, .062, (b, b, 0)), ((x, .13, 0), .056, .06, (b, c, .4))], cloth, ch)
        m.loft([((x, .22, -.005), .055, .06, (b, b, 0)), ((x, .10, 0), .055, .07, (b, c, .7))], boot, .5)
        m.box(.10, .09, .28, x, .045, .055, boot, .45, c, .025, top=(.8, .7), shift=-.03)
s = model('squad', .75, .35, ground=False)
BDU, GEAR, SKIN = 0x6a6b4c, 0x4d4c38, 0xb48a6c
limbs(s, BDU, .80, 0x3a3a30, .92, 0x4a3c2c)
s.loft([((0, .90, 0), .15, .115, (0, 0, 0)), ((0, 1.0, 0), .16, .12, (0, 1, .3)), ((0, 1.12, 0), .155, .115, (1, 1, 0)), ((0, 1.32, 0), .19, .125, (1, 1, 0)), ((0, 1.47, 0), .18, .105, (1, 1, 0)), ((0, 1.54, .01), .075, .075, (1, 2, .4))], BDU, .82, 10, square=.8)
s.box(.33, .36, .09, 0, 1.28, .115, GEAR, .58, 1, .025, top=(.8, 1)); s.box(.33, .38, .08, 0, 1.28, -.12, GEAR, .55, 1, .025, top=(.85, 1))
for x in (-.1, 0, .1): s.box(.085, .15, .06, x, 1.16, .18, 0x5b5941, .5, 1, .012)
s.box(.10, .14, .09, .19, 1.13, .03, 0x5b5941, .5, 1, .015); s.box(.12, .15, .1, -.19, 1.13, -.03, 0x5b5941, .5, 1, .015)
s.box(.30, .34, .15, 0, 1.33, -.225, 0x565640, .42, 1, .04); s.box(.22, .13, .07, 0, 1.24, -.32, 0x4e4e3a, .4, 1, .02)
s.cyl((.11, 1.5, -.22), (.15, 1.98, -.27), .009, .005, METAL, .3, 4, 1)
s.box(.35, .07, .27, 0, .99, 0, GEAR, .5, 0, .02); s.box(.07, .19, .10, -.185, .80, .02, 0x2f2f28, .4, 11, .015); s.box(.055, .15, .12, .185, .76, 0, 0x5b5941, .6, 8, .015)
for x, b in ((.105, 9), (-.105, 12)): s.box(.115, .13, .06, x, .50, .07, 0x3a3a30, .5, b, .02)
s.ball((0, 1.645, .015), (.082, .115, .10), SKIN, 1.0, 10, 7, bone=2); s.ball((0, 1.675, -.005), (.128, .135, .148), 0x5a5b42, .52, 12, 5, low=-.12, bone=2)
s.box(.18, .02, .06, 0, 1.70, .135, 0x4a4b38, .5, 2, .006, rot=(.2, 0, 0)); s.box(.05, .055, .05, 0, 1.755, .14, METAL, .4, 2, .01); s.box(.035, .035, .10, 0, 1.79, .15, METAL, .6, 2, .01)
for x in (-.115, .115): s.box(.035, .075, .06, x, 1.63, 0, METAL, .45, 2, .012)
s.box(.15, .045, .03, 0, 1.665, .095, 0x202428, .35, 2, .008)
# Carbine: grip at the origin, muzzle towards +z.
g = dict(bone=7, group=1)
s.box(.045, .075, .22, 0, .025, .04, METAL, .34, bevel=.008, **g); s.box(.05, .055, .25, 0, .03, .27, METAL, .4, bevel=.01, **g); s.cyl((0, .035, .39), (0, .035, .50), .011, .011, METAL, .6, 6, **g); s.cyl((0, .035, .48), (0, .035, .66), .023, .023, 0x1d1e1e, .75, 8, **g)
s.box(.03, .03, .16, 0, .03, -.14, METAL, .3, **g); s.box(.04, .12, .09, 0, 0, -.25, METAL, .3, bevel=.012, **g); s.box(.035, .10, .045, 0, -.05, -.02, METAL, .5, bevel=.008, rot=(.35, 0, 0), **g); s.box(.028, .17, .06, 0, -.08, .11, 0x54554f, .3, rot=(-.2, 0, 0), **g)
s.cyl((0, .10, -.01), (0, .10, .10), .026, .026, 0x1d1e1e, .3, 8, **g); s.box(.045, .04, .07, .03, .075, .31, 0x57513c, .45, **g)

h = model('hostile', .75, .35, ground=False)
KH, RIG, JEAN = 0x7a7455, 0x4c5238, 0x565a55
limbs(h, KH, .88, 0xa67c5f, 1.0, 0x33302b, 1.05)
h.loft([((0, .82, 0), .175, .135, (0, 0, 0)), ((0, .95, 0), .165, .13, (0, 0, 0)), ((0, 1.08, 0), .165, .125, (0, 1, .7)), ((0, 1.30, 0), .20, .135, (1, 1, 0)), ((0, 1.46, 0), .19, .11, (1, 1, 0)), ((0, 1.54, .01), .09, .09, (1, 2, .4))], 0x6d6a4c, .88, 10, square=.85)
h.box(.31, .16, .07, 0, 1.17, .145, RIG, .55, 1, .02)
for x in (-.11, 0, .11): h.box(.08, .19, .055, x, 1.18, .19, 0x5b6042, .5, 1, .015)
for x in (-.1, .1): h.box(.04, .36, .29, x, 1.36, 0, RIG, .6, 1, .01)
h.box(.36, .05, .30, 0, .97, 0, 0x4a3b28, .5, 0, .012); h.box(.16, .20, .09, -.17, .84, -.09, 0x59583f, .5, 0, .025)
h.ball((0, 1.645, .015), (.085, .118, .102), SKIN, 1.0, 10, 7, bone=2); h.ball((0, 1.675, -.01), (.1, .115, .118), 0x2f3130, .66, 10, 5, low=-.05, bone=2); h.cyl((0, 1.655, -.01), (0, 1.70, -.01), .108, .104, 0x2a2c2b, .62, 10, 2); h.box(.12, .07, .04, 0, 1.585, .085, 0x2f3130, .8, 2, .015)
s = h # Kalashnikov: wooden furniture and a curved magazine
s.box(.042, .07, .26, 0, .025, .05, METAL, .36, bevel=.008, **g); s.box(.05, .05, .18, 0, .02, .27, 0x7a4a26, .5, bevel=.012, **g); s.cyl((0, .025, .36), (0, .025, .60), .011, .011, METAL, .75, 6, **g); s.cyl((0, .058, .22), (0, .058, .42), .012, .012, METAL, .6, 6, **g); s.box(.014, .07, .02, 0, .055, .55, METAL, .5, **g)
s.box(.038, .09, .28, 0, -.005, -.21, 0x7a4a26, .3, bevel=.012, rot=(-.12, 0, 0), top=(1, .9), **g); s.box(.033, .1, .045, 0, -.05, -.03, 0x7a4a26, .5, bevel=.008, rot=(.35, 0, 0), **g)
for i, (y, z, r) in enumerate(((-.05, .12, -.15), (-.11, .14, -.4), (-.165, .175, -.7))): s.box(.028, .08, .06, 0, y, z, 0x5a3420, .32, rot=(r, 0, 0), **g)

# ---------- Vehicles ----------
def wheel(m, x, y, z, r, w, hub=0x5a5d4a, heat=.5, n=12):
    m.cyl((x - w / 2, y, z), (x + w / 2, y, z), r, r, RUBBER, heat, n); o = math.copysign(w / 2, x); m.cyl((x + o * .9, y, z), (x + o * 1.12, y, z), r * .58, r * .5, hub, heat * .8, 8)
t = model('armour', .7, 1.4); OD, OD2 = 0x59603f, 0x4a5035
t.prism([(-3.3, .62), (-3.35, 1.25), (-2.9, 1.52), (1.75, 1.52), (3.35, .98), (2.75, .48), (-2.9, .45)], -1.05, 1.05, OD, .42, .03)
for sx in (-1, 1):
    t.prism([(-3.15, .75), (-2.6, .08), (2.35, .08), (3.2, .72), (3.1, .98), (2.4, 1.08), (-3.0, 1.08)], sx * 1.06, sx * 1.62, 0x2b2b27, .72, .03)
    for i in range(6): wheel(t, sx * 1.52, .42, -2.15 + i * .88, .38, .26, OD2, .8)
    wheel(t, sx * 1.5, .72, 2.78, .32, .26, OD2, .7); wheel(t, sx * 1.5, .74, -2.78, .34, .26, OD2, .75)
    t.box(.78, .06, 6.3, sx * 1.33, 1.17, -.1, OD, .38, bevel=.015); t.box(.05, .42, 4.9, sx * 1.70, .96, -.15, 0x3e4231, .3)
    for i in range(4): t.box(.62, .2, .95, sx * 1.36, 1.3, -2.1 + i * 1.08, OD2, .36, bevel=.03)
    for i in range(3): t.box(.44, .09, .3, sx * (.3 + .0 * i) + sx * .22, 1.29 - i * .125, 2.2 + i * .37, 0x656c48, .34, bevel=.02, rot=(.33, 0, 0))
    t.cyl((sx * .1, 1.42, -3.5), (sx * 1.0, 1.42, -3.5), .27, .27, 0x4a5035, .3, 10); t.box(.16, .13, .12, sx * .75, 1.24, 2.62, 0x9a9a8a, .5, bevel=.03)
t.box(1.7, .05, 1.35, 0, 1.55, -2.1, 0x3c4030, .95, bevel=.01)
for i in range(6): t.box(1.55, .05, .08, 0, 1.6, -2.62 + i * .21, OD2, .7)
t.box(.12, .22, .7, 1.66, 1.22, -1.55, 0x2f2f2a, 1.0, bevel=.02); t.cyl((0, 1.52, .15), (0, 1.62, .15), 1.12, 1.12, OD2, .35, 16)
r = model('armour-top', .7, 1.2, ground=False)
r.loft([((0, 0, -.05), 1.28, 1.35), ((0, .28, -.08), 1.30, 1.32), ((0, .55, -.15), 1.02, 1.05), ((0, .70, -.2), .62, .68)], OD, .40, 16)
for a in range(-3, 4):
    if a == 0: continue
    q = a * .33; r.box(.34, .3, .16, math.sin(q) * 1.36, .3, math.cos(q) * 1.36 - .05, 0x656c48, .34, bevel=.03, rot=(-.35, q, 0))
r.box(.5, .42, .5, 0, .30, 1.2, OD2, .5, bevel=.06); r.cyl((0, .33, 1.3), (0, .36, 3.0), .13, .115, OD, .5, 10); r.cyl((0, .36, 2.9), (0, .37, 3.55), .165, .165, OD, .55, 10); r.cyl((0, .37, 3.5), (0, .40, 5.6), .10, .088, OD, .62, 10); r.cyl((0, .4, 5.55), (0, .4, 5.72), .105, .105, METAL, .8, 10)
r.cyl((-.45, .62, -.25), (-.45, .84, -.25), .36, .32, OD2, .45, 12); r.cyl((.45, .60, -.2), (.45, .74, -.2), .32, .30, OD2, .42, 12); r.box(.26, .24, .2, .42, .82, .35, METAL, .5, bevel=.03); r.box(.12, .1, .9, -.45, 1.02, .2, METAL, .5, bevel=.02); r.cyl((-.45, 1.03, .5), (-.45, 1.05, 1.35), .025, .02, METAL, .6, 6)
for sx in (-1, 1):
    for i in range(4): r.cyl((sx * (1.18 + i * .02), .42, .5 - i * .17), (sx * (1.42 + i * .02), .58, .66 - i * .17), .055, .055, METAL, .4, 6)
r.box(1.5, .36, .5, 0, .3, -1.42, 0x4a5035, .3, bevel=.05); r.cyl((-.9, .5, -1.0), (-.9, 2.4, -1.15), .015, .008, METAL, .3, 4); r.cyl((-1.1, .22, -1.35), (1.1, .22, -1.62), .13, .13, OD2, .3, 8)

u = model('soft', .7, 1.0); GR, GR2 = 0x5f6650, 0x4d5341 # light 4x4 with a gun in the back
u.prism([(-2.0, .52), (-2.05, 1.0), (.55, 1.0), (.62, 1.08), (1.75, 1.0), (1.95, .85), (1.98, .52)], -.86, .86, GR, .42, .05)
u.box(1.45, .04, 1.05, 0, 1.075, 1.2, GR, .95, bevel=.01); u.prism([(-.72, 1.0), (-.68, 1.78), (.32, 1.80), (.66, 1.08)], -.78, .78, GR, .45, .05)
u.box(1.38, .5, .03, 0, 1.44, .53, GLASS, .22, rot=(-.44, 0, 0)); u.box(1.3, .36, .03, 0, 1.45, -.72, GLASS, .22)
for sx in (-1, 1):
    u.box(.03, .4, .72, sx * .79, 1.42, -.12, GLASS, .24); u.box(.05, .42, 1.25, sx * .84, 1.2, -1.4, GR2, .38, bevel=.012); u.box(.1, .13, .06, sx * .92, 1.25, .5, METAL, .4)
    for z in (1.22, -1.22): wheel(u, sx * .78, .39, z, .39, .24, 0x6e7466, .72); u.box(.26, .07, .98, sx * .84, .86, z, GR2, .4, bevel=.02)
    u.cyl((sx * .58, .82, 1.96), (sx * .58, .82, 2.02), .11, .11, 0xd8d6c4, .7, 8)
u.box(1.6, .12, .12, 0, .55, 2.05, METAL, .4, bevel=.03); u.box(.7, .3, .05, 0, .78, 1.98, 0x2c2f2a, .85); u.box(1.6, .42, .05, 0, 1.2, -2.03, GR2, .36, bevel=.012); u.box(1.6, .05, 1.3, 0, 1.0, -1.38, 0x3a3c33, .35); u.cyl((-.5, .9, -2.05), (-.5, .9, -2.22), .36, .36, RUBBER, .4, 12)
u.cyl((.55, .42, -1.9), (.55, .42, -2.15), .05, .05, METAL, 1.0, 6); u.box(.35, .28, .5, .5, 1.17, -1.75, 0x4b5535, .3, bevel=.02)
r = model('soft-top', .7, .7, ground=False) # pedestal, heavy machine gun and gunner; origin on the truck bed
r.cyl((0, 0, 0), (0, .85, 0), .07, .05, METAL, .4, 8); r.box(.14, .16, .75, 0, .98, .15, METAL, .6, bevel=.02); r.cyl((0, 1.0, .5), (0, 1.02, 1.55), .035, .028, METAL, .9, 8); r.cyl((0, 1.02, 1.5), (0, 1.02, 1.66), .055, .055, METAL, .9, 8); r.box(.2, .2, .26, .2, .93, .15, 0x4b5535, .4, bevel=.02); r.box(.62, .5, .03, 0, 1.05, .42, GR2, .4)
for sx in (-1, 1):
    r.loft([((sx * .12, .02, -.62), .06, .07), ((sx * .11, .45, -.5), .07, .08), ((sx * .09, .85, -.58), .10, .11)], KH, .88); r.box(.1, .09, .26, sx * .12, .045, -.58, 0x33302b, .45, bevel=.02); r.cyl((sx * .2, 1.3, -.5), (sx * .24, 1.05, -.38), .065, .055, KH, .88, 7); r.cyl((sx * .24, 1.05, -.38), (sx * .1, 1.0, -.2), .055, .045, 0xa67c5f, 1.0, 7)
r.loft([((0, .8, -.58), .16, .12), ((0, 1.1, -.54), .19, .13), ((0, 1.36, -.5), .18, .11), ((0, 1.44, -.48), .08, .08)], 0x6d6a4c, .88, 10, square=.85); r.ball((0, 1.55, -.45), (.09, .12, .1), SKIN, 1.0, 10, 6); r.ball((0, 1.59, -.47), (.12, .13, .13), 0x4a5035, .55, 10, 4, low=-.05)

k = model('helicopter', .7, 1.6, ground=False); BK, BK2 = 0x3d4238, 0x2f332d
k.loft([((0, 1.25, 5.0), .25, .2), ((0, 1.35, 4.6), .75, .55), ((0, 1.55, 3.8), 1.08, .85), ((0, 1.72, 2.7), 1.18, 1.02), ((0, 1.75, -1.0), 1.2, 1.02), ((0, 1.95, -2.6), .95, .82), ((0, 2.15, -4.2), .5, .5), ((0, 2.35, -8.2), .27, .32)], BK, .46, 14, axis='z', square=.7)
k.loft([((0, 2.75, 2.2), .35, .1), ((0, 2.9, 1.6), .75, .28), ((0, 2.95, -.6), .85, .34), ((0, 2.75, -2.6), .4, .22)], BK2, .7, 10, axis='z', square=.7)
for sx in (-1, 1):
    k.cyl((sx * .72, 2.95, 1.3), (sx * .72, 2.92, -1.5), .3, .27, BK2, .92, 10); k.cyl((sx * .78, 2.92, -1.45), (sx * 1.0, 2.95, -2.0), .24, .22, 0x20201e, 1.0, 10)
    k.box(.05, .62, .8, sx * .98, 1.95, 3.55, GLASS, .25, bevel=.02, rot=(0, -sx * .22, -sx * .12)); k.box(.06, 1.25, 1.75, sx * 1.17, 1.65, .55, 0x15171a, .85, bevel=.02); k.box(.05, 1.25, .5, sx * 1.22, 1.65, -.7, BK2, .4)
    k.cyl((sx * 1.0, .95, 2.2), (sx * 1.5, .45, 2.45), .07, .06, METAL, .4, 6); wheel(k, sx * 1.56, .34, 2.45, .34, .22, BK, .4); k.box(1.0, .06, .5, sx * .75, 1.85, -7.6, BK, .35, bevel=.015)
    k.loft([((sx * .95, 1.35, 1.75), .15, .12), ((sx * .95, 1.65, 1.75), .19, .13), ((sx * .95, 1.85, 1.75), .1, .09)], BDU, .9); k.ball((sx * .95, 2.0, 1.75), (.13, .15, .14), 0x5a5b42, .7, 8, 5); k.cyl((sx * 1.05, 1.62, 1.75), (sx * 1.95, 1.5, 1.95), .045, .035, METAL, .7, 6)
for sx in (-1, 1): k.box(.62, .5, .04, sx * .36, 2.0, 4.12, GLASS, .25, bevel=.01, rot=(-.95, sx * .25, 0))
k.prism([(-7.7, 2.2), (-8.7, 2.4), (-9.35, 4.3), (-8.75, 4.35)], -.09, .09, BK, .38, .02); k.cyl((0, 3.1, .3), (0, 3.75, .3), .14, .12, METAL, .7, 8); k.cyl((0, 2.0, -7.3), (0, 1.1, -7.6), .05, .05, METAL, .4, 6); wheel(k, .12, .95, -7.65, .22, .14)
r = model('rotor', .3, .5, ground=False)
for i in range(4):
    a = i * math.pi / 2; r.box(.42, .06, 7.0, math.sin(a) * 4.2, 0, math.cos(a) * 4.2, 0x23251f, .42, rot=(0, a, .05), bevel=.01); r.box(.2, .1, .9, math.sin(a) * .5, 0, math.cos(a) * .5, METAL, .6, rot=(0, a, 0), bevel=.02)
r.cyl((0, -.12, 0), (0, .16, 0), .3, .2, METAL, .6, 10)
r = model('tail-rotor', .3, .4, ground=False)
for i in range(2): r.box(.05, 2.9, .2, 0, 0, 0, 0x23251f, .45, rot=(i * math.pi / 2, 0, 0), bevel=.01)

b = model('boat', .7, 1.0, ground=False); TUBE = 0x35393a # rigid inflatable
b.prism([(-3.6, .35), (-3.6, .62), (3.2, .62), (4.0, .85), (2.6, .1), (-3.4, .05)], -.85, .85, 0x55595a, .3, .05)
for sx in (-1, 1):
    pts = [((sx * 1.15, .62, -3.9), .22), ((sx * 1.18, .62, -3.2), .3), ((sx * 1.18, .64, 1.8), .3), ((sx * .85, .76, 3.2), .29), ((sx * .3, .9, 4.15), .26), ((0, .93, 4.35), .25)]
    for (p, q0), (q, q1) in zip(pts, pts[1:]): b.cyl(p, q, q0, q1, TUBE, .42, 10)
    b.box(.42, .75, .5, sx * .42, .85, -4.0, 0x202224, .95, bevel=.08); b.box(.12, .7, .18, sx * .42, .25, -4.05, 0x202224, .6)
b.box(.85, .75, .7, 0, 1.0, -.6, 0x4a4e4f, .4, bevel=.06); b.box(.8, .35, .04, 0, 1.5, -.35, GLASS, .25, rot=(-.4, 0, 0)); b.cyl((-.7, .7, -2.8), (-.7, 2.3, -2.9), .035, .035, METAL, .35, 6); b.cyl((.7, .7, -2.8), (.7, 2.3, -2.9), .035, .035, METAL, .35, 6); b.box(1.5, .06, .3, 0, 2.3, -2.9, METAL, .35)
# The game draws the passengers and the bow gun itself.
for x, z in ((0, -1.25),): b.loft([((x, .75, z), .17, .16), ((x, 1.15, z), .19, .13), ((x, 1.38, z), .15, .1)], BDU, .85); b.ball((x, 1.55, z + .02), (.12, .15, .13), 0x5a5b42, .7, 8, 5)

c = model('car', .7, 1.0) # boxy 1980s saloon, common well into the 2000s
c.prism([(-2.0, .42), (-2.03, .88), (-1.2, .94), (.75, .92), (1.98, .82), (2.03, .42)], -.8, .8, 0xffffff, .34, .05); c.prism([(-1.45, .92), (-1.05, 1.40), (.25, 1.42), (.88, .92)], -.7, .7, 0xffffff, .32, .05)
c.box(1.2, .52, .03, 0, 1.17, .57, GLASS, .2, rot=(-.9, 0, 0)); c.box(1.2, .48, .03, 0, 1.17, -1.26, GLASS, .2, rot=(.7, 0, 0))
for sx in (-1, 1):
    c.box(.03, .33, 1.35, sx * .71, 1.17, -.35, GLASS, .2)
    for z in (1.25, -1.22): wheel(c, sx * .72, .31, z, .31, .19, 0x9a9a9a, .28)
c.box(1.62, .1, .1, 0, .5, 2.05, 0x8d8d8d, .3); c.box(1.62, .1, .1, 0, .5, -2.05, 0x8d8d8d, .3)

# ---------- Buildings ----------  Origin: centre, at the higher side's ground. Walls run down 5 m to meet slopes.
PLAST, STONE, TILE, TIN = 0xd9cfb8, 0x8b867b, 0x8a4f3a, 0x8c9291
def window(m, x, y, z, face, w=.95, hh=1.25, lit=0, trim=0xe9e4d6):
    d = {'z': (w, hh, .06), 'x': (.06, hh, w)}[face]; e = .05
    m.box(d[0] + (.26 if face == 'z' else 0), d[1] + .26, d[2] + (.26 if face == 'x' else 0), x, y, z, trim, .62); s = (1 if (z if face == 'z' else x) > 0 else -1) * e
    m.box(*d, x + (s if face == 'x' else 0), y, z + (s if face == 'z' else 0), GLASS, .98 if lit else .22)
    s *= 1.6; m.box(*((.06, hh, .05) if face == 'z' else (.05, hh, .06)), x + (s if face == 'x' else 0), y, z + (s if face == 'z' else 0), trim, .55)
def roof(m, w, d, y, rise, color, heat, over=.55, x=0, z=0, ribs=0, wall=PLAST, wh=.78):
    # ridge along x: gable walls, two overhanging slabs, ridge cap
    m.prism([(z - d / 2, y - .02), (z + d / 2, y - .02), (z, y + rise)], x - w / 2, x + w / 2, wall, wh); sl = math.hypot(d / 2, rise); a = math.atan2(rise, d / 2); L = sl + over
    for s in (-1, 1):
        cx = z + s * (d / 4 + over / 2 * math.cos(a)); cy = y + rise / 2 - over / 2 * math.sin(a) + .08; n = ribs or 1; ww = w + over * 2
        for i in range(n): m.box(ww / n - (.05 if ribs else 0), .12, L, x - ww / 2 + ww / n * (i + .5), cy + (.05 if ribs and i % 2 else 0), cx, color, heat * (1.12 if i % 2 else .95), rot=(s * a, 0, 0))
    m.box(w + over * 2 + .1, .16, .34, x, y + rise + .1, z, color, heat * 1.2)
def shell(m, w, d, hh, x=0, z=0, wall=PLAST, heat=.82):
    m.box(w, hh, d, x, hh / 2, z, wall, heat); m.box(w + .16, 5.5, d + .16, x, -2.2, z, STONE, .5)
def chimney(m, x, y, z, hh=1.5): m.box(.6, hh, .6, x, y + hh / 2, z, 0x8a5a46, .55); m.box(.78, .14, .78, x, y + hh, z, 0x77736a, .5); m.box(.34, .2, .34, x, y + hh + .1, z, 0x1d1d1d, 1.0)
def door(m, x, z, s, face='z', steps=True):
    d = (1.0, 2.05, .1) if face == 'z' else (.1, 2.05, 1.0); m.box(*d, x, 1.05, z, 0x5b4530, .4)
    if steps: m.box(1.6, .24, .9, x + (s * .45 if face == 'x' else 0), .02, z + (s * .45 if face == 'z' else 0), STONE, .5)
def dish(m, x, y, z): m.cyl((x, y, z), (x + .1, y + .1, z + .16), .42, .34, 0xd8d8d4, .5, 10)
m = model('house1', .6, 2.2); w, d, e = 12.4, 9, 3.5; shell(m, w, d, e); roof(m, w, d, e, 3.7, TILE, .24, ribs=0); chimney(m, 2.6, e + 2.6, .7)
for x in (-4.4, -1.8, 4.2): window(m, x, 1.75, d / 2, 'z', lit=x == 4.2); window(m, x + .4, 1.75, -d / 2, 'z')
for z in (-2, 2): window(m, w / 2, 1.75, z, 'x'); window(m, -w / 2, 1.75, z, 'x', lit=z > 0)
window(m, w / 2, e + 1.5, 0, 'x', .8, 1); window(m, -w / 2, e + 1.5, 0, 'x', .8, 1); door(m, 1.2, d / 2, 1); m.box(2.6, .1, 1.7, 1.2, 2.6, d / 2 + .8, TIN, .3, rot=(.2, 0, 0)); [m.box(.12, 2.5, .12, x, 1.2, d / 2 + 1.5, WOOD, .35) for x in (.05, 2.35)]; dish(m, -5.6, 3.1, d / 2 + .1)
m = model('house2', .6, 2.2); shell(m, 9.2, 8.6, 3.4, -2, 0, 0xcfd0c0); roof(m, 9.2, 8.6, 3.4, 3.9, 0x777c7c, .30, x=-2, ribs=12, wall=0x8a6d4c, wh=.6); shell(m, 4.2, 6, 2.6, 4.7, -.6, 0xb9b4a4, .7); m.box(4.7, .13, 6.9, 4.75, 2.95, -.6, TIN, .28, rot=(0, 0, -.13)); chimney(m, -3.4, 6.0, -.6, 1.6)
for x in (-5, -2, .8): window(m, x, 1.75, 4.3, 'z', lit=x == -2); window(m, x, 1.75, -4.3, 'z')
for z in (-2, 1.8): window(m, -6.6, 1.75, z, 'x')
window(m, -6.6, 4.9, 0, 'x', .9, 1); door(m, 4.4, 2.4, 1); window(m, 6.8, 1.6, -1, 'x', .8, .9); m.box(1.7, .9, .6, -4.6, .45, -4.8, WOOD, .3); m.cyl((3.4, 0, 3.3), (3.4, .95, 3.3), .32, .32, 0x4a6a80, .3, 10)
m = model('house3', .6, 2.2); w, d, e = 10.6, 8.8, 5.6; shell(m, w, d, e, wall=0xc8b79a); roof(m, w, d, e, 3.1, 0x6e4438, .25); chimney(m, -2.6, e + 2, .7) # two storeys, unfinished brick upstairs
m.box(w + .06, 2.5, d + .06, 0, 4.25, 0, 0xa06a50, .74)
for y in (1.6, 4.4):
    for x in (-3.4, 0, 3.4):
        if not (y < 2 and x == 0): window(m, x, y, d / 2 + .04, 'z', lit=(y > 4 and x > 0))
        window(m, x, y, -d / 2 - .04, 'z')
    for z in (-2.1, 2.1): window(m, w / 2 + .04, y, z, 'x'); window(m, -w / 2 - .04, y, z, 'x')
door(m, 0, d / 2, 1); m.box(4.4, .16, 1.5, 0, 3.0, d / 2 + .7, 0x9a968c, .5); [m.box(.06, .9, 1.4, x, 3.5, d / 2 + .7, METAL, .35) for x in (-2.15, 2.15)]; m.box(4.3, .07, .06, 0, 3.95, d / 2 + 1.42, METAL, .35); dish(m, 3.6, 5.2, d / 2 + .1)
m = model('ruin', .7, 2.5); w, d = 11.2, 9; m.box(w + .16, 5.5, d + .16, 0, -2.4, 0, STONE, .4); BR = 0x7d6a5c # burnt out, roof gone
for z, hs in ((-d / 2, (3.4, 2.8, 3.6, 1.2)), (d / 2, (1.1, 2.4, 3.3, 3.5))):
    for i, hh in enumerate(hs): m.box(w / 4 + .02, hh, .45, -w / 2 + w / 4 * (i + .5), hh / 2, z, BR, .6, top=(1, 1))
for x, hs in ((-w / 2, (3.4, 5.2, 1.6)), (w / 2, (1.5, 2.2, 3.5))):
    for i, hh in enumerate(hs): m.box(.45, hh, d / 3 + .02, x, hh / 2, -d / 2 + d / 3 * (i + .5), BR, .58)
for i in range(9): m.box(.18, .18, random.uniform(3, 6), random.uniform(-4, 4), random.uniform(.5, 1.7), random.uniform(-2, 2), 0x2a2522, .22, rot=(random.uniform(-.5, .5), random.uniform(0, 3), 0))
for i in range(14): q = random.uniform(.4, 1.3); m.box(q, q * .6, q, random.uniform(-4.8, 4.8), .3, random.uniform(-3.6, 3.6), 0x8a7a6c, .42, rot=(random.random(), random.random(), 0), bevel=.08)
chimney(m, 2.4, .2, -1, 5.2)
m = model('barn', .6, 3); w, d, e = 20, 12, 4.6; shell(m, w, d, e, wall=0x9a9184, heat=.5); roof(m, w, d, e, 4.4, 0x858a88, .27, .7, ribs=22, wall=0x6a5439, wh=.36)
for x in range(-9, 10, 3): m.box(.32, e, .2, x, e / 2, d / 2 + .06, 0x77706a, .55); m.box(.32, e, .2, x, e / 2, -d / 2 - .06, 0x77706a, .55)
for s in (-1, 1): m.box(.12, 3.8, 2.0, w / 2 + .05, 1.9, s * 1.05, 0x5a4632, .36); m.box(.12, 1.0, 1.6, -w / 2 - .03, 3, s * 2.6, 0x202020, .5)
for x in range(-6, 8, 4): window(m, x, 3.3, d / 2 + .02, 'z', 1.3, .7); window(m, x, 3.3, -d / 2 - .02, 'z', 1.3, .7)
m = model('shed', .6, 1.6); shell(m, 6, 5.4, 2.5, wall=0x6f5d47, heat=.42); m.box(6.9, .12, 6.5, 0, 2.95, 0, TIN, .27, rot=(.14, 0, 0)); m.box(6, .7, .1, 0, 2.7, -2.68, 0x6f5d47, .42); m.box(1.9, 2.1, .1, -.8, 1.05, 2.72, 0x4a3a28, .34); m.box(1.5, .8, .6, 2, .4, 3.0, WOOD, .3)
for i in range(11): m.box(.05, 2.5, .05, -2.8 + i * .56, 1.25, 2.73, 0x5b4b38, .36)
m = model('block', .6, 2.6); w, d = 19, 10; shell(m, w, d, 7, wall=0xbab6a8, heat=.72); m.box(w + .5, .5, d + .5, 0, 7.1, 0, 0x9a978c, .5); m.box(w - .3, .1, d - .3, 0, 7.4, 0, 0x4b4b48, .3) # concrete school or shop
for y in (1.9, 5.2):
    for i in range(6):
        x = -7.6 + i * 3.04
        if not (y < 2 and i == 3): window(m, x, y, d / 2 + .02, 'z', 1.7, 1.45, lit=(i + int(y)) % 5 == 0)
        window(m, x, y, -d / 2 - .02, 'z', 1.7, 1.45)
    window(m, w / 2 + .02, y, 0, 'x', 1.2, 1.4); window(m, -w / 2 - .02, y, 0, 'x', 1.2, 1.4)
for i in range(7): m.box(.18, 7, .14, -9.12 + i * 3.04, 3.5, d / 2 + .05, 0xa29e92, .6)
m.box(2.2, 2.3, .15, 1.5, 1.15, d / 2 + .02, 0x3a3f3f, .5); m.box(3.4, .2, 1.8, 1.5, 2.6, d / 2 + .9, 0x9a978c, .5); m.box(2.4, 2.1, 2.2, -5, 8.4, -1.5, 0xa8a498, .6); m.cyl((4, 7.4, -2), (4, 11.5, -2), .05, .03, METAL, .4, 5); m.box(1.4, .8, 1, 6, 7.8, 1.5, 0x8b8e8c, .7)
m = model('church', .6, 3.4); WH = 0xe6e2d6; shell(m, 13, 24, 8, wall=WH, heat=.86) # nave along z with the bell tower at +z
m.prism([(-6.5, 7.98), (6.5, 7.98), (0, 13.2)], -12, 12, WH, .82, axis='z')
for s in (-1, 1):
    a = math.atan2(5.2, 6.5); m.box(9.1, .16, 25.2, s * 3.55, 10.45, 0, 0x4f5a55, .24, rot=(0, 0, -s * a))
    for z in (-9, -5, -1, 3): window(m, s * 6.52, 4.2, z, 'x', 1.2, 3.4, lit=0); m.box(.5, 7.4, .7, s * 6.6, 3.7, z + 2, WH, .75)
m.cyl((0, 0, -12), (0, 7, -12), 4, 4, WH, .82, 12); m.cyl((0, 7, -12), (0, 9.4, -12), 4.4, .2, 0x4f5a55, .24, 12)
m.box(7.6, 17, 7.6, 0, 8.5, 16, WH, .86); m.box(7.8, 5.5, 7.8, 0, -2.4, 16, STONE, .5); m.box(8.3, .5, 8.3, 0, 17.1, 16, 0xcfcabc, .7); m.box(8.1, .35, 8.1, 0, 10.6, 16, 0xcfcabc, .7); m.cyl((0, 17.3, 16), (0, 20.5, 16), 3.1, 3.1, WH, .82, 8)
for s in (-1, 1): m.box(.12, 3.2, 1.9, s * 3.82, 13.6, 16, 0x1c1c1c, .3); m.box(1.9, 3.2, .12, 0, 13.6, 16 + s * 3.82, 0x1c1c1c, .3)
m.loft([((0, 20.4, 16), 3.2, 3.2), ((0, 21.5, 16), 3.9, 3.9), ((0, 23, 16), 3.5, 3.5), ((0, 24.6, 16), 1.7, 1.7), ((0, 26, 16), .45, .45), ((0, 27, 16), .12, .12)], 0x5b7a6b, .34, 14); m.box(.14, 2.4, .14, 0, 28.1, 16, 0xc9a94a, .6); m.box(1.2, .14, .14, 0, 28.5, 16, 0xc9a94a, .6); door(m, 0, 19.85, 1)

# ---------- Village and compound props ----------
def foliage(m, blobs, color, heat, n=8, r=5):
    for x, y, z, a, b in blobs: m.ball((x, y, z), (a, b, a), color, heat * random.uniform(.85, 1.15), n, r, lump=.17)
m = model('tree', .8, 2.4); m.cyl((0, -1, 0), (.1, 2.6, 0), .24, .15, 0x54483a, .36, 6); m.cyl((.1, 2.4, 0), (.9, 4.2, .3), .12, .05, 0x54483a, .34, 5); foliage(m, [(0, 4.6, 0, 1.9, 1.7), (1.2, 4.1, .6, 1.3, 1.1), (-1.2, 4.0, -.4, 1.35, 1.15), (.2, 4.0, -1.3, 1.25, 1.1), (-.3, 5.9, .3, 1.25, 1.05)], 0x55643a, .27, 7, 5)
m = model('tree2', .8, 2.4); m.cyl((0, -1, 0), (-.1, 2.2, .1), .2, .13, 0x5a4c3c, .36, 6); foliage(m, [(0, 3.4, 0, 1.5, 1.4), (.8, 3.0, -.7, 1.15, .95), (-.9, 2.9, .5, 1.1, .95), (.1, 4.4, .3, 1.0, .9)], 0x66703f, .29, 7, 5)
m = model('poplar', .7, 2); m.cyl((0, -1, 0), (0, 2, 0), .2, .14, 0x5a5142, .36, 6); foliage(m, [(0, 3.4, 0, 1.0, 2.0), (.15, 6.2, .1, .95, 2.4), (-.05, 9.0, 0, .6, 2.0)], 0x56663c, .26, 7, 6)
m = model('pine', .8, 2.2); m.cyl((0, -1, 0), (0, 8.2, 0), .2, .04, 0x4c4035, .34, 6)
for y, q, hh in ((1.5, 1.9, 2.3), (2.9, 1.6, 2.1), (4.3, 1.25, 1.9), (5.6, .9, 1.7), (6.8, .55, 1.6)): m.loft([((random.uniform(-.1, .1), y - .25, random.uniform(-.1, .1)), q, q * random.uniform(.88, 1.1)), ((0, y + hh * .35, 0), q * .55, q * .55), ((0, y + hh, 0), .05, .05)], 0x3d4e36, .22 + random.uniform(-.02, .03), 8)
m = model('bush', .8, 1); foliage(m, [(0, .5, 0, .9, .75), (.7, .4, .3, .65, .55), (-.6, .35, -.3, .7, .5)], 0x5d6b40, .27, 7, 4)
m = model('bale', .6, 1.2); m.cyl((0, .72, -.75), (0, .72, .75), .75, .75, 0xb09a5e, .16, 14); [m.cyl((0, .72, z), (0, .72, z + .06), .77, .77, 0x8a7848, .13, 14) for z in (-.5, 0, .45)]
m = model('stack', .7, 2); m.loft([((0, 0, 0), 1.7, 1.7), ((0, 1.4, 0), 1.9, 1.85), ((0, 2.9, 0), 1.1, 1.05), ((0, 3.8, 0), .15, .15)], 0xa9945c, .2, 10); m.cyl((0, 3.5, 0), (0, 4.6, 0), .06, .04, WOOD, .3, 5)
m = model('fence', .5, .7)
for i in range(7): m.box(.05, random.uniform(1.15, 1.4), .3, 0, .5, -1.95 + i * .62, 0x8d8271, .5, rot=(0, 0, random.uniform(-.06, .06)))
for y in (.35, .95): m.box(.06, .09, 4.4, .05, y, 0, 0x776c5c, .45)
m.box(.14, 1.9, .14, .05, .55, 2.15, 0x6a5f50, .45)
m = model('pole', .5, 1); m.cyl((0, -1, 0), (0, 8.2, 0), .15, .1, 0x5d4e3d, .42, 7); m.cyl((0, -1, .32), (0, 1.8, .16), .13, .12, 0x9a968c, .5, 6); m.box(1.9, .12, .1, 0, 7.5, 0, 0x5d4e3d, .42); [m.cyl((x, 7.55, 0), (x, 7.78, 0), .06, .05, 0xd8d8d0, .6, 6) for x in (-.85, .85)]; m.cyl((0, 8.2, 0), (0, 8.4, 0), .06, .05, 0xd8d8d0, .6, 6)
m = model('well', .6, 1); m.cyl((0, 0, 0), (0, .85, 0), .7, .7, 0x9a968c, .5, 12); [m.box(.12, 2.1, .12, x, 1.05, 0, WOOD, .4) for x in (-.75, .75)]; m.cyl((-.8, 1.45, 0), (.8, 1.45, 0), .12, .12, WOOD, .4, 8); [m.box(2.1, .06, .95, 0, 2.3, s * .36, 0x5f4a35, .3, rot=(s * .65, 0, 0)) for s in (-1, 1)]
m = model('watertower', .6, 3); m.cyl((0, -1, 0), (0, 11, 0), .95, .95, 0x9aa09c, .4, 14); m.cyl((0, 11, 0), (0, 12, 0), .95, 1.9, 0x8c928e, .42, 14); m.cyl((0, 12, 0), (0, 16.2, 0), 1.9, 1.9, 0x9aa09c, .46, 16); m.cyl((0, 16.2, 0), (0, 17.6, 0), 1.95, .2, 0x7a807c, .3, 16)
for y in range(1, 16): m.box(.5, .05, .05, 0, y, 1.05 if y < 12 else 1.98, METAL, .4)
W = 0xa9a598
# A low brick garden wall with piers, coping stones and a few lost bricks. Same length as a fence panel.
m = model('brick', .5, .8); m.box(.26, 1.15, 4.3, 0, .5, 0, 0x8f5a46, .5, bevel=.02); [m.box(.36, .1, 1.05, 0, 1.12, z, 0xa39c8c, .5, bevel=.02, rot=(0, .02 * i, 0)) for i, z in enumerate((-1.6, -.53, .54, 1.61))]; [m.box(.42, 1.5, .42, 0, .65, z, 0x865340, .5, bevel=.03) for z in (-1.98, 1.98)]; [m.box(.28, .14, .3, 0, .3 + .28 * (i % 3), -1.5 + i * .6, 0x9d6a53, .55) for i in range(6)]
m = model('wall', .6, 1.6); m.box(4.1, 2.6, .3, 0, 1.2, 0, W, .55, bevel=.03); m.box(.42, 3.0, .5, 2.05, 1.3, 0, 0x96928a, .5, bevel=.04); [m.box(1.55, 1.7, .06, x, 1.3, s * .16, 0xb8b4a8, .6) for x in (-.95, .95) for s in (-1, 1)]; [m.cyl((-2, 2.75 + i * .22, 0), (2.1, 2.75 + i * .22, 0), .025, .025, METAL, .4, 4) for i in range(3)]
m = model('container', .6, 1.8); m.box(2.44, 2.6, 6.1, 0, 1.3, 0, 0x6b4a3a, .42, bevel=.04); [m.box(2.52, 2.3, .16, 0, 1.3, -2.8 + i * .4, 0x5e4033, .5) for i in range(15)]; m.box(2.2, 2.3, .06, 0, 1.3, 3.06, 0x74523f, .48)
m = model('sandbags', .7, .6)
for r0, n0, y in ((1.75, 11, .16), (1.72, 10, .44), (1.7, 9, .70)):
    for i in range(n0): a = -2.3 + 4.6 * (i + (.5 if n0 % 2 else .2)) / n0; m.box(.72, .27, .42, math.sin(a) * r0, y, math.cos(a) * r0, 0x9c8f6c, random.uniform(.36, .46), rot=(0, a, 0), top=(.8, .7))
m = model('guard', .6, 2); [m.cyl((x * 1.45, -1, z * 1.45), (x * 1.1, 5, z * 1.1), .1, .09, WOOD, .4, 5) for x in (-1, 1) for z in (-1, 1)]; m.box(2.9, .14, 2.9, 0, 5, 0, WOOD, .4)
for x, z, w0, d0 in ((0, 1.4, 2.9, .1), (0, -1.4, 2.9, .1), (1.4, 0, .1, 2.9), (-1.4, 0, .1, 2.9)): m.box(w0, 1.0, d0, x, 5.6, z, 0x7a6a50, .42)
[m.box(.1, 2.2, .1, x * 1.35, 6.1, z * 1.35, WOOD, .4) for x in (-1, 1) for z in (-1, 1)]; m.box(3.6, .1, 3.6, 0, 7.3, 0, TIN, .28, rot=(.1, 0, 0)); [m.box(2.3, .06, .07, 0, y, -1.5 + y * .02, WOOD, .4) for y in (1, 2, 3, 4)]; m.box(.35, .3, .3, 1.1, 6.6, 1.35, 0xe8e4d0, 1.0, bevel=.05)
m = model('crates', .6, 1); [m.box(a, a * .7, a, x, y, z, 0x6d6a48, .4, bevel=.03, rot=(0, q, 0)) for a, x, y, z, q in ((1.2, 0, .42, 0, .1), (1.1, 1.3, .38, .2, -.2), (1.0, .3, 1.18, .1, .5), (1.2, -.4, .42, 1.3, 0))]; [m.cyl((x, 0, z), (x, .9, z), .3, .3, 0x4a5a48, .4, 10) for x, z in ((-1.3, 0), (-1.3, .7), (-1.9, .35))]
o = model('objective', .6, 2) # radar truck: cab, equipment cabin with its bay open on the left, generator behind, a mast for the antenna
OL, OL2 = 0x656b4e, 0x4f553d
o.box(2.5, .35, 7.4, 0, .95, 0, 0x3a3d33, .5, bevel=.04); o.prism([(2.2, 1.05), (2.2, 2.9), (3.4, 2.9), (3.85, 2.0), (3.95, 1.05)], -1.25, 1.25, 0x5b6146, .55, .06); o.box(2.1, .75, .04, 0, 2.45, 3.66, GLASS, .3, rot=(-.46, 0, 0))
o.box(1.9, 2.3, 3.5, .3, 2.25, .1, OL, .5, bevel=.05); [o.box(.6, 2.3, .12, -.95, 2.25, z, OL, .5) for z in (1.79, -1.59)]; o.box(.6, .12, 3.5, -.95, 3.34, .1, OL, .5); o.box(.6, .12, 3.5, -.95, 1.16, .1, OL, .5)
for i in range(4): # racks of electronics, warm in the infrared
    z = 1.3 - i * .8; o.box(.12, 1.9, .66, -.7, 2.25, z, 0x8d9184, .8)
    for j in range(4): o.box(.06, .3, .54, -.79, 1.55 + j * .46, z, 0xc9ccbe, 1.0 if (i + j) % 3 else .55)
o.box(.05, 2.2, 1.7, -1.75, 2.25, 1.95, OL2, .4, rot=(0, .9, 0)); o.box(.05, 2.2, 1.7, -1.75, 2.25, -1.75, OL2, .4, rot=(0, -.9, 0)) # its two doors, swung open
o.box(2.3, 1.5, 1.6, 0, 1.9, -2.75, 0x5b6146, .8, bevel=.06); [o.box(1.9, .06, .05, 0, 1.45 + i * .22, -3.57, 0x33362c, 1.0) for i in range(5)]; o.cyl((.7, 2.6, -2.9), (.7, 3.3, -2.9), .11, .11, METAL, 1.0, 8)
for s in (-1, 1):
    [wheel(o, s * 1.08, .55, z, .55, .36, 0x4b5038, .5) for z in (2.8, -1.1, -2.6)]
    for z in (1.95, -3.55): o.cyl((s * 1.2, 1, z), (s * 2.2, .1, z), .09, .09, METAL, .4, 6); o.box(.8, .08, .5, s * 2.3, .04, z, METAL, .4)
o.cyl((0, 3.4, -1.4), (0, 4.9, -1.4), .42, .34, OL2, .5, 8); o.cyl((0, 4.9, -1.4), (0, 6.6, -1.4), .26, .22, METAL, .55, 8); o.box(1.1, .5, .9, 0, 3.6, -1.4, METAL, .8, bevel=.05)
for s in (-1, 1): o.cyl((s * .85, 3.4, -.3), (0, 5.0, -1.3), .07, .07, METAL, .4, 5)
r = model('radar', .55, 1, ground=False) # a flat array of many small antennas, leaning back, with folding wings
T = Euler((-.22, 0, 0)).to_matrix(); at = lambda x, y, z: (V((0, .9, .35)) + T @ V((x, y, z)))[:]
r.box(4.7, 4.1, .3, *at(0, 0, 0), OL2, .5, rot=(-.22, 0, 0))
for i in range(6):
    for j in range(5): r.box(.68, .7, .1, *at(-1.925 + i * .77, -1.6 + j * .8, .19), 0x9aa084, .95 if (i * 2 + j) % 5 else .7, rot=(-.22, 0, 0))
for s in (-1, 1):
    W = T @ Euler((0, -s * .42, 0)).to_matrix(); c = V(at(s * 2.38, 0, 0)) + W @ V((s * .75, 0, .05)); r.box(1.5, 3.3, .2, *c, OL2, .5, rot=W.to_euler()[:])
    for i in range(2):
        for j in range(4): r.box(.62, .66, .1, *(c + W @ V((-.36 + i * .72, -1.2 + j * .8, .14))), 0x9aa084, .95 if (i + j) % 3 else .7, rot=W.to_euler()[:])
    r.cyl(at(s * 1.5, 1.6, -.15), (s * .3, -.1, -.3), .07, .07, METAL, .5, 5); r.box(.12, 4.1, .2, *at(s * 1.2, 0, -.24), METAL, .5, rot=(-.22, 0, 0))
r.box(3.6, .34, .3, *at(0, 2.35, .05), 0x7b8163, .85, rot=(-.22, 0, 0)); r.box(1.0, .7, .9, 0, -.15, 0, METAL, .9, bevel=.06)

index, blob, tris = {}, bytearray(), 0
for m in models:
    v, i = m.bake(); assert len(v) < 65536, m.name
    e = dict(verts=len(v), tris=len(i) // 3, v=len(blob))
    for r in v: blob += struct.pack('<3f3bx4B4B', *r[:3], *[max(-127, min(127, round(x * 127))) for x in r[3:6]], *r[6:14])
    e['i'] = len(blob); blob += struct.pack(f'<{len(i)}H', *i); blob += b'\0' * (-len(blob) % 4)
    index[m.name] = e; print(m.name, e['verts'], e['tris'])
open(f'{OUT}/models.bin', 'wb').write(blob); json.dump(index, open(f'{OUT}/models.json', 'w'))
print('BYTES', len(blob))
