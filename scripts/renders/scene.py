"""The machines of the page, each on nothing: a transparent picture with the machine and its shadow on the ground.

blender -b --factory-startup -P scripts/renders/scene.py -- <laptop|pair|phone> [samples] [percent]

Reads out/machines.blend (not in the repository), a scene with these two models from Sketchfab, both CC BY 4.0:
"macbook pro M3 16 inch 2024" by jackbaeten and "Apple iPhone 16 White 2024" by UnknownOrigin.
Writes out/<name>.png and out/<name>.json: where the corners of each screen are in the picture, as parts of its width
and height (top left, top right, bottom right, bottom left). The page lays the running app there.
"""
import json, math, os, sys
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from bpy_extras.object_utils import world_to_camera_view

args = sys.argv[sys.argv.index("--") + 1:]
name, samples, percent = args[0], int(args[1]) if len(args) > 1 else 64, int(args[2]) if len(args) > 2 else 50
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
bpy.ops.wm.open_mainfile(filepath=os.path.join(out, "machines.blend"))


def tree(o):
    return [o] + [x for c in o.children for x in tree(c)]


mac, phone = bpy.data.objects["MacPivot"], bpy.data.objects["PhonePivot"]
phone.parent = None
keep = set(tree(mac) + tree(phone))
for o in list(bpy.data.objects):
    if o not in keep:
        bpy.data.objects.remove(o, do_unlink=True)

scene = bpy.data.scenes.new("page")
bpy.context.window.scene = scene
for o in keep:
    scene.collection.objects.link(o)
    o.animation_data_clear()
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = True
scene.cycles.device = "GPU"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.render.film_transparent = True


def bsdf(m):
    return next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m and m.node_tree else None


def glass():
    m = bpy.data.materials.new("off")
    m.use_nodes = True
    b = bsdf(m)
    b.inputs["Base Color"].default_value = (0.004, 0.004, 0.004, 1)
    b.inputs["Roughness"].default_value = 1
    b.inputs["Specular IOR Level"].default_value = 0.0
    return m


OFF = glass()
# As much of the shadow is not drawn: it is what the whole room around a machine darkens.
FAINT = 0.09


def place(root, x, y, turn, lid=0.0, lying=None):
    """Stands a machine on the ground, its middle at x and y (metres), or lays it on its back. Gives back its screen."""
    root.rotation_mode = "XYZ"
    root.location = (0, 0, 0)
    root.rotation_euler = (0 if root.name.startswith("Mac") else -math.pi / 2, 0, 0)
    parts = tree(root)
    for o in parts:
        if o.name.startswith("LidHinge"):
            o.rotation_euler = (math.radians(lid), 0, 0)
    bpy.context.view_layer.update()
    if not root.name.startswith("Mac"):
        # (The phone's own up is found, whichever way it lay.)
        def size():
            pts = [o.matrix_world @ Vector(c) for o in parts if o.type == "MESH" and not o.hide_render for c in o.bound_box]
            return pts, max(p.z for p in pts) - min(p.z for p in pts)
        best = max(((size_of(root, r, size), r) for r in ((0, 0, 0), (math.pi / 2, 0, 0), (-math.pi / 2, 0, 0))), key=lambda t: t[0])
        root.rotation_euler = best[1]
        bpy.context.view_layer.update()
        if lying is not None:
            root.matrix_world = Matrix.Rotation(math.radians(lying - 90), 4, "X") @ root.matrix_world
            bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in parts if o.type == "MESH" and not o.hide_render for v in o.data.vertices]
    mid = Vector(((min(p.x for p in pts) + max(p.x for p in pts)) / 2, (min(p.y for p in pts) + max(p.y for p in pts)) / 2, min(p.z for p in pts)))
    root.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Translation(-mid) @ root.matrix_world
    screen = None
    for o in parts:
        if o.type == "MESH":
            for s in o.material_slots:
                if s.material and (s.material.name.startswith("Screen_") or s.material == OFF):
                    screen = o
                    s.material = OFF
    bpy.context.view_layer.update()
    return screen


def size_of(root, r, size):
    root.rotation_euler = r
    bpy.context.view_layer.update()
    return size()[1]


def copy(root):
    twin = {o: o.copy() for o in tree(root)}
    for o, c in twin.items():
        scene.collection.objects.link(c)
        if o.parent in twin:
            c.parent = twin[o.parent]
            c.matrix_parent_inverse = o.matrix_parent_inverse
    return twin[root]


def black(root):
    """The aluminium of a machine, in space black."""
    made = {}
    for o in tree(root):
        if o.type != "MESH":
            continue
        for s in o.material_slots:
            m = s.material
            b = bsdf(m)
            # (Its aluminium is the light grey: white are the letters on the keys, black are the keys.)
            if m and m.name.startswith(("COLOUR_White_Frame", "COLOUR_White_Capture", "COLOUR_White_Antenna")) and b:
                for l in list(b.inputs["Base Color"].links):
                    m.node_tree.links.remove(l)
                b.inputs["Base Color"].default_value = (0.8, 0.8, 0.8, 1)
            if not b or b.inputs["Base Color"].is_linked or not 0.6 < b.inputs["Base Color"].default_value[0] < 0.9:
                continue
            if m not in made:
                made[m] = m.copy()
                n = bsdf(made[m])
                n.inputs["Base Color"].default_value = (0.045, 0.0445, 0.047, 1)
                n.inputs["Metallic"].default_value = 0.55
                n.inputs["Roughness"].default_value = 0.42
            s.link = "OBJECT"
            s.material = made[m]


def silver(root):
    """Refined bead-blasted silver/white aluminum so light frames read cleanly on pure white."""
    made = {}
    for o in tree(root):
        if o.type != "MESH":
            continue
        for s in o.material_slots:
            m = s.material
            b = bsdf(m)
            if not b or b.inputs["Base Color"].is_linked:
                continue
            if m and m.name.startswith(("COLOUR_White_Frame", "COLOUR_White_Capture", "COLOUR_White_Antenna")):
                if m not in made:
                    made[m] = m.copy()
                    n = bsdf(made[m])
                    n.inputs["Base Color"].default_value = (0.86, 0.865, 0.875, 1)
                    n.inputs["Metallic"].default_value = 0.48
                    n.inputs["Roughness"].default_value = 0.32
                s.link = "OBJECT"
                s.material = made[m]
            elif root.name.startswith("Mac") and 0.45 < b.inputs["Base Color"].default_value[0] < 0.96:
                if m not in made:
                    made[m] = m.copy()
                    n = bsdf(made[m])
                    n.inputs["Base Color"].default_value = (0.56, 0.57, 0.59, 1)
                    n.inputs["Metallic"].default_value = 0.68
                    n.inputs["Roughness"].default_value = 0.34
                s.link = "OBJECT"
                s.material = made[m]


def drop(root):
    for o in tree(root):
        bpy.data.objects.remove(o, do_unlink=True)


def light(at, size, energy, to=(0, 0, 0.1)):
    l = bpy.data.lights.new("l", "AREA")
    l.energy, l.size = energy, size
    o = bpy.data.objects.new("l", l)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)


def camera(at, to, lens, fstop, w, h, focus=None):
    c = bpy.data.cameras.new("c")
    c.lens, c.sensor_width = lens, 36
    c.dof.use_dof = True
    c.dof.focus_distance = (Vector(focus or to) - Vector(at)).dot((Vector(to) - Vector(at)).normalized())
    c.dof.aperture_fstop = fstop
    o = bpy.data.objects.new("c", c)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)
    scene.camera = o
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = w, h, percent


world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.75

# The ground is not in the picture: only the shadow on it is.
me = bpy.data.meshes.new("ground")
me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
ground = bpy.data.objects.new("ground", me)
ground.is_shadow_catcher = True
scene.collection.objects.link(ground)

screens = {}
if name == "laptop":
    drop(phone)
    screens["laptop"] = place(mac, 0, 0, math.radians(-14), -20)
    black(mac)
    camera((0.02, -1.25, 1.55), (-0.012, 0.022, 0.058), 93, 11, 2400, 1820, (0, 0.06, 0.08))
elif name == "pair":
    drop(phone)
    twin = copy(mac)
    screens["laptop"] = place(mac, -0.200, -0.065, math.radians(10), -20)
    screens["other"] = place(twin, 0.205, 0.055, math.radians(-8), -20)
    black(mac)
    silver(twin)
    camera((0.01, -1.65, 2.05), (0.005, 0.005, 0.042), 77, 9, 2600, 1440, (0, 0.04, 0.08))
else:
    drop(mac)
    # (On its back it rests on the edge of its cameras: the top is a little higher.)
    screens["phone"] = place(phone, 0, 0, math.radians(-20), lying=1.6)
    silver(phone)
    camera((0, -0.66, 1.0), (-0.002, -0.006, 0), 268, 11, 1360, 1360)
light((-0.5, -0.35, 1.5), 0.8, 22)
light((0.9, -1.1, 0.9), 1.4, 8)
light((0.0, 1.0, 1.2), 1.0, 6)

bpy.context.view_layer.update()
where = {}
for key, o in screens.items():
    # The glass is flat: its width is along x, and its height from its lowest point to its highest.
    pts = [v.co for v in o.data.vertices]
    x0, x1 = min(p.x for p in pts), max(p.x for p in pts)
    axis = max((1, 2), key=lambda i: max(p[i] for p in pts) - min(p[i] for p in pts))
    ends = [min(pts, key=lambda p: p[axis]), max(pts, key=lambda p: p[axis])]
    c = []
    for e in ends:
        for x in (x0, x1):
            s = world_to_camera_view(scene, scene.camera, o.matrix_world @ Vector((x, e[1], e[2])))
            c.append((round(s.x, 5), round(1 - s.y, 5)))
    c.sort(key=lambda p: p[1])
    top, low = sorted(c[:2]), sorted(c[2:])
    where[key] = [top[0], top[1], low[1], low[0]]
json.dump(where, open(os.path.join(out, name + ".json"), "w"))
print("CORNERS", json.dumps(where))
scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.image_settings.color_depth = "32"
scene.render.image_settings.color_mode = "RGBA"


def shot(file):
    scene.render.filepath = os.path.join(out, file)
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(scene.render.filepath)
    im.colorspace_settings.name = "Non-Color"
    px = np.empty(len(im.pixels), dtype=np.float32)
    im.pixels.foreach_get(px)
    os.remove(scene.render.filepath)
    return px.reshape(im.size[1], im.size[0], 4), im


# The machine with its shadow, and once more alone: what is not the machine is shadow. The shadow is let go before the
# picture ends, so that no edge of the picture is ever seen on the page.
both, im = shot("both.exr")
ground.hide_render = True
scene.cycles.samples = 48
alone, _ = shot("alone.exr")
m = np.clip(alone[..., 3], 0, 1)
shade = np.where(m < 0.999, (both[..., 3] - m) / np.maximum(1 - m, 1e-3), 0)
h, w = m.shape
y, x = np.mgrid[0:h, 0:w].astype(np.float32)
edge = np.minimum(np.minimum(x, w - 1 - x) / (0.07 * w), np.minimum(y, h - 1 - y) / (0.10 * h))
edge = np.clip(edge, 0, 1)
edge = edge * edge * (3 - 2 * edge)
shade = np.clip((shade - FAINT) / (1 - FAINT), 0, 1) * edge
a = m + (1 - m) * shade
rgb = both[..., :3] / np.maximum(both[..., 3:], 1e-4)
# (Where shadow and machine meet, the colour is the machine's: the shadow under it is black.)
rgb = np.where(m[..., None] > 0.001, both[..., :3] / np.maximum(a[..., None], 1e-4), 0)
c = np.clip(rgb, 0, 1)
c = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)
done = bpy.data.images.new("done", w, h, alpha=True)
done.alpha_mode = "STRAIGHT"
done.pixels.foreach_set(np.dstack([c, a]).astype(np.float32).ravel())
done.file_format = "PNG"
done.filepath_raw = os.path.join(out, name + ".png")
done.save()
print("SHADE", float(shade.max()), float(np.median(shade[m < 0.001])))
