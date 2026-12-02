"""Blender entry point. Read shoujo_town_v2_master.blend without saving any edits."""
from collections import defaultdict
from functools import cache
from importlib import import_module
from pathlib import Path
import sys
import re

import bpy
import numpy as np

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from batch import glb
from shade import bake, refine
from detail import Draw, dress, rgb

OUT = HERE.parents[1] / "assets/life3d/places"
Y_UP = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype="f")
OUTDOOR = {"street", "park", "field", "river", "rooftop"}


def upgrade(place):
    if place in OUTDOOR:
        return import_module("public")
    if place in {"classroom", "canteen", "library"}:
        return import_module("campus")
    if place == "room" or place.endswith("-home"):
        return import_module("homes")
    return import_module("shops")


def window_center(obj):
    center = np.mean(np.array(obj.bound_box), axis=0)
    return tuple(np.round((np.array(obj.matrix_world) @ [*center,1])[:3], 3))


# Both variants share a room. Use the night scene's actual illuminated
# apartment windows on the day geometry, rather than duplicating the room.
bpy.context.window.scene = bpy.data.scenes["Mio_Night"]
lit_windows = {window_center(o) for o in bpy.context.scene.objects
               if o.active_material and o.active_material.name == "SP2_Lived_in_windows"}


@cache  # Shop meshes also appear at the end of street. Decimate them once.
def simplify(obj, name, collection):
    if obj.type in {"CURVE", "FONT"}:
        obj.data.resolution_u = min(obj.data.resolution_u, 5)
        obj.data.bevel_resolution = min(obj.data.bevel_resolution, 1)
        return
    for mod in obj.modifiers:
        if mod.type == "BEVEL":
            mod.show_viewport = mod.width >= .0045 and collection not in {
                "Exterior", "Buildings", "Books", "Surroundings", "Floor"}
            mod.segments = 1 if mod.width < .012 else 2
    # High resolution soft surfaces were sampled for close-up stills.
    if len(obj.data.loops) > 500 and re.search("Bedding|Upholstered|Moulded|[Cc]urtain", name) and (
            not name.startswith("Bedding_Duvet_WashedIndigo")):
        obj.modifiers.new("game detail", "DECIMATE").ratio = .18
    if "stock level" in name or "refrigerated row" in name:
        obj.modifiers.new("product detail", "DECIMATE").ratio = .38


def fit(place, name, group, p):
    """Seat at .42 m, table at .72 m and free space for the handheld props."""
    x, y, z = p.T
    if place == "room":
        y -= .022  # finished floor, not structural slab
        if group in ("Desk", "Desktop"):
            y -= .008
            if name.startswith("Keyboard"):
                x -= .085
            elif name.startswith("Notebook"):
                z += .162
            elif name.startswith("Cup |"):
                z += .080
        elif group == "TaskChair":
            x += .113
            y *= .96
        elif name.startswith(("Stool_leg", "Breakfast_stool")):
            y *= .955
            z -= .08
            x += .05
        elif name.startswith("Breakfast"):
            y *= .9863
        elif name.startswith(("Bedding", "Bed_")):
            x[:] = 1.48 + (x-1.48) * .80
            y *= .82
            if "Pillow" in name:
                z += .07
        elif name.startswith("Hob"):
            y += .021
            x += .09
        elif name.startswith(("Washbasin", "Washstand")):
            y -= .007
        elif group == "Exterior" and not name.startswith("Exterior"):
            y += 3.3
    elif place.endswith("-home"):
        y -= .010
        if name.startswith(("Bed_", "Bedding")):
            mid = {"chinatsu-home": 3.58, "shiori-home": 3.48, "rina-home": 2.98}[place]
            x[:] = mid + .80*(x-mid)
            y *= .80
            if "Pillow" in name:
                z += .07
        elif name.startswith(("Dining_", "Study_chair")):
            y *= .955 if "chair" in name else .973
            if name.startswith("Study_chair"):
                z -= .075 if place == "rina-home" else .05
        elif name.startswith("Sofa"):
            y *= .92
        elif name.startswith("Stove"):
            y += .011
            z += .09
        elif name.startswith("Laptop_"):
            y -= .024
            z -= .110
        elif (group in ("Desktop", "Desk") and z.max() < 0) or name.startswith(("Desk_", "Compact_study")):
            y -= .02
            if name.startswith("Notebook") and place != "rina-home":
                x += .33
    elif place == "field" and name.startswith(("Campus_board","Campus_gate","Campus_notice")):
        z += .35
    elif place == "park" and name.startswith("Park_seat"):
        y *= .946
    elif place == "rooftop" and name.startswith("RoofBench"):
        y *= .975
    elif place == "cinema" and "Seat_folding_cushion" in name:
        y -= .075
    elif place == "bookstore" and name.startswith("Reading window bench"):
        y *= .923
    elif place == "classroom":
        if name.startswith("StudentChair"):
            y *= .936
            x -= .13
        elif name.startswith("StudentDesk"):
            y *= .9555
    elif place == "canteen":
        if name.startswith("DiningSeat"):
            y *= .955
            row = 3.37 if z.mean() > 1.9 else .43
            z += .169 * np.sign(z.mean()-row)
        elif name.startswith(("DiningTable", "LunchTray", "TeaCup")):
            y *= .976
    elif place == "library":
        if name.startswith("LibraryChair"):
            y *= .955
            row = .18 if z.mean() > -1 else -3.79
            z += .20 * np.sign(z.mean()-row)
        elif name.startswith("ReadingDesk") or (group == "Details" and x.max() < 0 and z.max() < 2):
            y *= .9772
    elif place == "cafe":
        if "dining chair" in name:
            y *= .955
        elif name.startswith("Window banquette"):
            y *= .89
        elif name.startswith(("Window | round", "Window table")):
            y *= .982


def surface(place, obj, name, group, mat, extent):
    if name == "Original_projection_ground":
        return "Screen"
    if mat in ("emissive", "Cinema_aisle_light", "Cinema_sconce_lamp", "Foyer_warm_lamp",
               "retail_amber_diffuser", "retail_panel_lamp", "Park_lamp_glow", "Sch_light_diffuser"):
        return "Lamp"
    if name.startswith(("Bathroom_leaf", "Bathroom_flush_pull", "Bath_sliding_leaf", "Bath_pull")):
        return "BathDoor"
    if mat == "glass":
        return "RainWindow" if group == "Windows" or name.startswith("Street_entry") else "Glass"
    if mat == "City_glass_day" and window_center(obj) in lit_windows:
        return "LampCity"
    if mat == "Waterfront_evening_window" or ("home_window_glass" in name and sum(map(ord, name)) % 5 == 0):
        return "LampCity"
    if "leaf" in mat or mat.startswith("Park_grass_blade"):
        return "Leaf"
    if place not in OUTDOOR and group in ("Exterior", "Surroundings", "Landscape", "Backdrop"):
        return "Outside"
    if mat in {"River_water_painted_current", "Park_fountain_water", "water"} or mat.startswith("River_reflect"):
        return "Water"
    if mat == "Park_water_jet":
        return "Jet"
    if mat in {"grass", "Park_lawn", "River_grass_bank", "Sch_mown_turf"}:
        return "Grass"
    if mat in {"asphalt", "River_walk_concrete", "Park_path_stone", "Park_bound_gravel", "track"} or (
            place in OUTDOOR and mat in {"concrete","tile"} and extent[1]<.3):
        return "Asphalt"
    if group == "Ceiling":
        return "Ceiling"
    if group == "Windows":
        return "WindowFrame"
    if "curtain" in mat:
        return "Curtain"
    if mat.startswith("display_") or mat == "screen":
        return "Display"
    if mat in {"oak", "oak_edge", "walnut", "Cinema_wood_ribs"}:
        axis = 2 if name.startswith("Floor_finish") else int(np.argmax(extent))
        return "Wood" + "XYZ"[axis]
    if name.startswith(("Bedding_Duvet", "Bedding_Turned")):
        return "BeddingCover"
    if "fabric" in mat or mat == "linen" or name.startswith(("Bedding", "Sofa_s")):
        return "Fabric"
    if mat in {"metal", "silver", "brass", "steel", "retail_brushed_housing", "River_bridge_steel", "Cinema_brass_trim"}:
        return "Metal"
    if mat.startswith(("plaster", "house", "Waterfront_house")) or mat in {"concrete","city_wall"}:
        return "Stucco"
    if place in OUTDOOR and group in ("Landscape","Surroundings"):
        return "Scenery"
    return "Studio"


def values(collection, key, width=1, dtype="f"):
    a = np.empty(len(collection)*width, dtype=dtype)
    collection.foreach_get(key, a)
    return a.reshape(-1, width)


def panel(corners):
    """Single surface with UV coordinates increasing left→right and bottom→top."""
    p = corners[:, :3]
    lo, hi = p.min(axis=0), p.max(axis=0)
    width = 0 if hi[0]-lo[0] > hi[2]-lo[2] else 2
    result = np.zeros((6, 11), dtype="f")
    result[:, :3] = (lo + hi) / 2
    u, v = result[:, 9], result[:, 10]
    u[:], v[:] = [0, 1, 1, 0, 1, 0], [0, 0, 1, 0, 1, 1]
    result[:, width] = lo[width] + u * (hi[width] - lo[width])
    result[:, 1] = lo[1] + v * (hi[1] - lo[1])
    result[:, 3:6] = [0, 0, 1] if width == 0 else [-1, 0, 0]
    result[:, 6:9] = corners[0, 6:9]
    return result


def collect(place, item, graph, buckets, module):
    obj, name, group = item
    evaluated = obj.evaluated_get(graph)
    mesh = evaluated.to_mesh()
    mesh.calc_loop_triangles()
    if not mesh.loop_triangles:
        return
    world = Y_UP @ np.array(evaluated.matrix_world, dtype="f")[:3]
    p = values(mesh.vertices, "co", 3) @ world[:, :3].T + world[:, 3]
    if place == "street" and name.startswith(("North_home_", "Garden_")):
        if 28.05 < p[:,0].mean() < 46.78:
            if name.startswith("Garden_"):
                evaluated.to_mesh_clear()
                return
            p[:,1] += 3.41
    fit(place, name, group, p)
    if module and module.adjust(place, name, group, p) is False:
        evaluated.to_mesh_clear()
        return
    normals = values(mesh.corner_normals, "vector", 3) @ np.linalg.inv(world[:, :3])
    normals /= np.maximum(np.linalg.norm(normals, axis=1)[:, None], 1e-8)
    if place == "room" and name.startswith("Monitor |"):
        center = [-2.237,0,-1.67]
        swivel = np.array([[.980,0,.199], [0,1,0], [-.199,0,.980]], dtype="f")
        p[:] = (p - center) @ swivel + center
        normals = normals @ swivel
    tri = mesh.loop_triangles
    verts = values(tri, "vertices", 3, "i").ravel()
    loops = values(tri, "loops", 3, "i").ravel()
    material = values(tri, "material_index", 1, "i").ravel()
    materials = [s.material for s in evaluated.material_slots]
    colors = np.array([list(m.diffuse_color)[:3] for m in materials], "f")
    if name.startswith("Bedding_Duvet_WashedIndigo"):
        colors[0] = rgb({"room":"e9dfca", "shiori-home":"e2e1d8", "rina-home":"963f50",
                         "chinatsu-home":"dc9073"}[place])
    elif name.startswith("Bedding_FittedMattress"):
        colors[0] = rgb("95acbf" if place in ("room","shiori-home") else "b2a4a0")
    elif name == "Desk_OakVeneer_Worktop" and place == "room":
        colors[0] = rgb("cc9867")
    corners = np.column_stack((p[verts], normals[loops], np.repeat(colors[material], 3, axis=0)))
    if place == "room":
        corners = module.entry_layout(name,group,corners)
    # Densely stacked books use separate blocks for every spine band.
    if "books bay" in name or (place == "library" and "_Shelf" in name and group == "Books"):
        axis = 0 if np.ptp(p[:,0]) < np.ptp(p[:,2]) else 2
        faces = corners.reshape(-1,3,9)
        n = faces[:,0,3:6]
        edges = np.ptp(faces[:,:,:3], axis=1)
        outward = np.sign(faces[:,:,axis].mean(axis=1)-p[:,axis].mean())
        if place == "library":
            outward = 1 if "Front" in name and axis == 0 else -1
        keep = (n[:,axis]*outward > .8) | (edges[:,axis] > .07) & (n[:,1] > .5)
        material, corners = material[keep], faces[keep].reshape(-1,9)
    if "leaf_clusters" in name:
        # Keep the solid crown; thin its disconnected sprays of tiny leaves.
        faces = corners.reshape(-1,3,9)
        poly = values(tri, "polygon_index", 1, "i").ravel()
        n = values(mesh.polygons, "loop_total", 1, "i").ravel()[poly]
        keep = (n <= 4) | (poly % 11 == 0)
        material, corners = material[keep], faces[keep].reshape(-1,9)
    extent = np.ptp(p, axis=0)
    slots = [surface(place,obj,name,group,m.name.split(".")[0].removeprefix("SP2_"),extent) for m in materials]
    for batch in set(slots):
        part = corners if len(set(slots)) == 1 else corners[np.repeat(np.asarray(slots)[material] == batch, 3)]
        if len(part):
            buckets[batch].append(panel(part) if batch in ("RainWindow", "Screen") else part)
    evaluated.to_mesh_clear()


def read_scene(place, storefront=False):
    scene = bpy.data.scenes["Mio_Day" if place == "room" else place]
    objects = []
    for obj in sorted(scene.objects, key=lambda o: o.name):
        if obj.type not in {"MESH", "CURVE", "FONT"} or obj.hide_render:
            continue
        name = obj.name.split("__", 1)[-1]
        group = obj.users_collection[0].name.split("__", 1)[-1]
        if group == "SkyDay" or re.search(r"(?:sky\b|cloud)", name, re.I):
            continue
        if name.startswith("Original_projection_") and name != "Original_projection_ground":
            continue
        if storefront and (group in ("Backdrop", "Surroundings", "Street view", "Merchandise") or "books bay" in name):
            continue
        simplify(obj, name, group)
        objects.append((obj, name, group))
    bpy.context.window.scene = scene
    graph = bpy.context.evaluated_depsgraph_get()
    buckets = defaultdict(list)
    module = None if storefront else upgrade(place)
    for item in objects:
        collect(place, item, graph, buckets, module)
    return buckets


def build(place):
    buckets = read_scene(place)
    if place == "street":
        # Use the V2 shopfronts and furniture for the commerce end of the same road.
        for store,x,z in [("convenience",23.5,-10.78),("cafe",33,-9.03),("bookstore",42,-10.28)]:
            for k,v in read_scene(store,storefront=True).items():
                a = np.concatenate(v)
                a[:,:3] += [x,.12,z]
                if k == "RainWindow":
                    k,a = "Glass",a[:,:9]
                buckets[k].append(a)
    dress(place,buckets)
    extras = Draw(buckets)
    upgrade(place).dress(place,extras)
    batches = {k: np.concatenate(v) for k, v in buckets.items()}
    if place not in OUTDOOR:
        for k in {"Studio","WoodX","WoodZ","Stucco"} & batches.keys():
            batches[k] = refine(batches[k])
    solid = sorted({"Studio","WoodX","WoodY","WoodZ","Stucco","Fabric","Metal",
                    "WindowFrame","Curtain","BathDoor","BeddingCover"} & batches.keys())
    together = np.concatenate([batches[k] for k in solid])
    bake(together)
    chunks = np.split(together, np.cumsum([len(batches[k])for k in solid[:-1]]))
    batches.update(zip(solid, chunks))
    glb(batches, OUT / (place + ".glb"), extras.prints)


OUT.mkdir(parents=True, exist_ok=True)
names = ["room" if n == "Mio_Day" else n for n in bpy.data.scenes.keys() if n != "Mio_Night"]
for selected in sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else names:
    build(selected)
