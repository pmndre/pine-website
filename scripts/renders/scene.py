"""The three stills of the page: a laptop, two laptops, and a phone, on a plain table in daylight.

blender -b --factory-startup -P scripts/renders/scene.py -- <desk|room|phone> [samples] [percent]

Reads the models export.mjs wrote (out/*.glb). Writes out/<name>.png and out/<name>.json: where the corners of each
screen are in the picture, as parts of its width and height (top left, top right, bottom right, bottom left).
The page lays the running app there.
"""
import json, math, os, random, sys
import bpy
from mathutils import Euler, Matrix, Vector
from bpy_extras.object_utils import world_to_camera_view

args = sys.argv[sys.argv.index("--") + 1:]
name, samples, percent = args[0], int(args[1]) if len(args) > 1 else 96, int(args[2]) if len(args) > 2 else 50
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, "out")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = True
scene.cycles.device = "GPU"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - High Contrast"
scene.view_settings.exposure = 0.3


def rgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1,)


def material(n, color, rough=0.6, metal=0.0, emit=0.0, coat=0.0):
    m = bpy.data.materials.new(n)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    if emit:
        b.inputs["Emission Color"].default_value = rgb(color)
        b.inputs["Emission Strength"].default_value = emit
    return m


def model(file, at, turn=0.0, tilt=0.0, screen=None):
    """A model of ours, at its own size (a unit of the models is ten centimetres). at: metres."""
    was = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(out, file + ".glb"))
    new = [o for o in bpy.data.objects if o not in was]
    root = bpy.data.objects.new(file, None)
    scene.collection.objects.link(root)
    for o in new:
        if o.parent is None:
            o.parent = root
    root.matrix_world = Matrix.Translation(at) @ Euler((tilt, 0, turn)).to_matrix().to_4x4() @ Matrix.Scale(0.1, 4)
    found = None
    for o in new:
        if o.type != "MESH":
            continue
        for s in o.material_slots:
            b = s.material and s.material.use_nodes and s.material.node_tree.nodes.get("Principled BSDF")
            if b and max(b.inputs["Base Color"].default_value[:3]) < 0.01 and not b.inputs["Base Color"].is_linked:
                b.inputs["Specular IOR Level"].default_value = 0.15  # (black glass and rubber stay black in a bright room)
                b.inputs["Coat Weight"].default_value = 0.0
            if s.material and s.material.name.startswith("Screen"):
                found = o
                s.material = screen
    return root, found


# ---- the room: a table that runs up into the wall, and daylight through a branch ---------------------------
paper = material("paper", "#e6e3df", 0.85)
verts, faces, R = [], [], 0.6
prof = [(-3.0, 0.0), (1.1, 0.0)] + [(1.1 + R * math.sin(a), R - R * math.cos(a)) for a in [i / 16 * math.pi / 2 for i in range(1, 17)]] + [(1.1 + R, 4.0)]
for y, z in prof:
    verts += [(-6, y, z), (6, y, z)]
for i in range(len(prof) - 1):
    faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
me = bpy.data.meshes.new("table")
me.from_pydata(verts, [], faces)
for p in me.polygons:
    p.use_smooth = True
table = bpy.data.objects.new("table", me)
table.data.materials.append(paper)
scene.collection.objects.link(table)


def branch(at, aim, length, seed):
    """A pine branch between the sun and the table: needles on a stem and its twigs. It is never in the picture."""
    rnd = random.Random(seed)
    vs, fs = [], []

    def quad(a, b, w):
        d = (b - a).normalized()
        s = d.cross(Vector((0, 0, 1)))
        s = (s if s.length > 0.01 else d.cross(Vector((1, 0, 0)))).normalized() * w
        i = len(vs)
        vs.extend([a - s, a + s, b + s * 0.4, b - s * 0.4])
        fs.append((i, i + 1, i + 2, i + 3))

    def twig(a, d, l, depth):
        steps = max(4, int(l / 0.012))
        p = a.copy()
        for i in range(steps):
            q = p + d * (l / steps)
            quad(p, q, 0.0022 if depth else 0.0045)
            for _ in range(6):
                v = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized()
                quad(q, q + (d * 0.75 + v).normalized() * rnd.uniform(0.05, 0.085), 0.0016)
            if depth == 0 and i % 7 == 3:
                side = d.cross(Vector((0, 0, 1))).normalized() * (1 if (i // 7) % 2 else -1)
                twig(q, (d + side * 1.1 + Vector((0, 0, rnd.uniform(-0.3, 0.2)))).normalized(), l * 0.42 * (1 - i / steps) + 0.08, 1)
            p = q

    twig(Vector(at), Vector(aim).normalized(), length, 0)
    m = bpy.data.meshes.new("branch")
    m.from_pydata(vs, [], fs)
    o = bpy.data.objects.new("branch", m)
    o.data.materials.append(material("needles", "#20302a", 0.8))
    scene.collection.objects.link(o)
    o.visible_camera = False
    o.visible_glossy = False
    return o


def light(kind, energy, at, to=(0, 0, 0.1), size=1.0, color="#ffffff"):
    l = bpy.data.lights.new(kind, kind)
    l.energy = energy
    l.color = rgb(color)[:3]
    if kind == "AREA":
        l.size = size
    else:
        l.angle = size
    o = bpy.data.objects.new(kind, l)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)
    return o


world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = rgb("#e9edf2")
world.node_tree.nodes["Background"].inputs[1].default_value = 0.7


def camera(at, to, lens, focus, fstop, w, h):
    c = bpy.data.cameras.new("c")
    c.lens = lens
    c.sensor_width = 36
    c.dof.use_dof = True
    c.dof.focus_distance = (Vector(focus) - Vector(at)).dot((Vector(to) - Vector(at)).normalized())
    c.dof.aperture_fstop = fstop
    o = bpy.data.objects.new("c", c)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)
    scene.camera = o
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.resolution_percentage = percent


night = material("night", "#000000", 0.4, emit=0.0)
day = material("day", "#000000", 0.4, emit=0.0)
for m, c in ((night, "#14161f"), (day, "#f6f6f8")):
    m.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = rgb(c)
    m.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.8
screens = {}
SUN = Vector((-1.5, -0.55, 1.75))

if name == "desk":
    _, screens["laptop"] = model("dark", (0, 0, 0), math.radians(-10), screen=night)
    model("mug", (0.262, 0.2, 0.04), math.radians(215))
    branch((-0.95, 0.2, 0.62), (1, 0.22, -0.06), 0.95, 4)
    camera((0.11, -1.12, 0.36), (0.02, 0, 0.134), 88, (0, 0.13, 0.14), 1.8, 2400, 1350)
elif name == "room":
    _, screens["laptop"] = model("dark", (-0.2, 0, 0), math.radians(9), screen=night)
    _, screens["guest"] = model("light", (0.2, 0.02, 0), math.radians(-9), screen=day)
    branch((-0.95, 0.28, 0.62), (1, 0.12, -0.04), 1.0, 9)
    camera((0, -1.5, 0.42), (0, 0, 0.116), 71, (0, 0.13, 0.14), 1.6, 2400, 1200)
elif name == "phone":
    lean = math.radians(-17)
    _, screens["phone"] = model("phone", (0, 0, 0.0735), math.radians(-14), lean, screen=night)
    model("mug", (0.045, 0.078, 0.04), math.radians(155))
    branch((-0.72, -0.02, 0.5), (1, 0.32, -0.06), 0.75, 2)
    camera((0.03, -0.62, 0.15), (0.014, 0, 0.073), 132, (0, 0, 0.08), 2.4, 1400, 1600)
light("SUN", 5.6, SUN, size=0.012, color="#ffeedb")
light("AREA", 9, (1.4, -0.9, 1.3), size=1.6, color="#e4ecff")

bpy.context.view_layer.update()
where = {}
for key, o in screens.items():
    pts = [v.co for v in o.data.vertices]
    # The screen lies in a plane of its mesh: the two axes it is wide in.
    spans = [max(p[i] for p in pts) - min(p[i] for p in pts) for i in range(3)]
    flat = spans.index(min(spans))
    u, v = [i for i in range(3) if i != flat]
    lo, hi = [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]
    corners = []
    for a in (lo[u], hi[u]):
        for b in (lo[v], hi[v]):
            c = [0, 0, 0]
            c[flat], c[u], c[v] = lo[flat], a, b
            s = world_to_camera_view(scene, scene.camera, o.matrix_world @ Vector(c))
            corners.append((round(s.x, 5), round(1 - s.y, 5)))
    corners.sort(key=lambda p: p[1])
    top, low = sorted(corners[:2]), sorted(corners[2:])
    where[key] = [top[0], top[1], low[1], low[0]]
json.dump(where, open(os.path.join(out, name + ".json"), "w"))
print("CORNERS", json.dumps(where))
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = os.path.join(out, name + ".png")
bpy.ops.render.render(write_still=True)
