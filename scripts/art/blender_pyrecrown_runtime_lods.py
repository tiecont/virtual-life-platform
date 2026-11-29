"""Build the private map-Legendary Warden LOD bundle from its immutable Blender master.

Usage: blender -b --factory-startup --python-exit-code 1 --python this.py -- MASTER.blend OUT_DIR
"""
import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_fit_pyrecrown_warden import CLIPS, JOINTS, activate, bounds, digest, smooth


BUDGETS = (28000, 15000, 5000)
NAMES = tuple(f"Pyrecrown_LOD{index}" for index in range(len(BUDGETS)))


def triangle_count(mesh):
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def preserve_detail(obj):
    low, high = bounds(obj)
    extent = high - low
    group = obj.vertex_groups.new(name="Private reduction contour weights")
    for vertex in obj.data.vertices:
        y = (vertex.co.y - low.y) / extent.y
        z = (vertex.co.z - low.z) / extent.z
        head = (1 - smooth(.20, .42, y)) * smooth(.30, .63, z)
        crest = smooth(.55, .81, z)
        paws = (1 - smooth(.11, .25, z)) * .72
        group.add([vertex.index], .15 + .85 * max(head, crest, paws), "REPLACE")
    return group


def reduce(master, name, budget):
    obj = master.copy()
    obj.data = master.data.copy()
    obj.name = obj.data.name = name
    master.users_collection[0].objects.link(obj)
    activate(obj)
    detail_name = preserve_detail(obj).name
    modifier = obj.modifiers.new("Silhouette-constrained quadric collapse", "DECIMATE")
    obj.modifiers.move(len(obj.modifiers) - 1, 0)
    modifier.decimate_type = "COLLAPSE"
    modifier.ratio = (budget - 64) / triangle_count(master.data)
    modifier.use_collapse_triangulate = True
    modifier.vertex_group = detail_name
    modifier.vertex_group_factor = 2.75
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.vertex_groups.remove(obj.vertex_groups[detail_name])
    # Quadric collapse can produce duplicate coincident faces. Validate before
    # both render and export, preserving the remaining loop UV custom data.
    before_validation = triangle_count(obj.data)
    obj.data.validate(verbose=False, clean_customdata=False)
    obj["removedDuplicateFaces"] = before_validation - triangle_count(obj.data)
    count = triangle_count(obj.data)
    if count <= 0 or count > budget:
        raise ValueError(f"{name} has {count} triangles. Budget is {budget}.")
    if len(obj.data.uv_layers) != 1:
        raise ValueError(f"{name} must retain the one baked master UV map.")
    return obj


def build_texture(master, output):
    material = master.data.materials[0].copy()
    material.name = "Pyrecrown shared 2K runtime material"
    source_node = next(node for node in material.node_tree.nodes if node.type == "TEX_IMAGE")
    atlas = source_node.image.copy()
    atlas.name = "Pyrecrown shared 2048 atlas"
    if atlas.packed_file:
        atlas.unpack(method="REMOVE")
    atlas.scale(2048, 2048)
    atlas.filepath_raw = str(output / "pyrecrown-base-color-2048.png")
    atlas.file_format = "PNG"
    atlas.save()
    atlas.pack()
    source_node.image = atlas
    return material, Path(atlas.filepath_raw)


def render(scene, obj, camera, label, output):
    for item in scene.objects:
        if item.type == "MESH":
            item.hide_render = item != obj
    scene.camera = camera
    scene.render.filepath = str(output / (label + ".png"))
    bpy.ops.render.render(write_still=True)
    return Path(scene.render.filepath)


def mask(path):
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        pixels = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(pixels)
        return pixels.reshape(-1, 4)[:, 3] > .5
    finally:
        bpy.data.images.remove(image)


def mesh_metrics(obj):
    mesh = obj.data
    uv = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    mesh.uv_layers.active.uv.foreach_get("vector", uv)
    if not np.all(np.isfinite(uv)) or uv.min() < -.001 or uv.max() > 1.001:
        raise ValueError(f"{obj.name} has invalid UV coordinates.")
    referenced = {group.index for group in obj.vertex_groups if group.name in JOINTS}
    max_weight_error = 0
    for vertex in mesh.vertices:
        weight_sum = sum(entry.weight for entry in vertex.groups if entry.group in referenced)
        max_weight_error = max(max_weight_error, abs(weight_sum - 1))
    if max_weight_error > .005:
        raise ValueError(f"{obj.name} has a surface vertex without normalized binding.")
    return {
        "triangles": triangle_count(mesh),
        "vertices": len(mesh.vertices),
        "uvRange": [float(uv.min()), float(uv.max())],
        "maxWeightError": max_weight_error,
    }


def inspect_glb(path):
    buffer = path.read_bytes()
    with path.open("rb") as stream:
        header = stream.read(20)
        if header[:4] != b"glTF":
            raise ValueError("Expected binary glTF output.")
        document = json.loads(stream.read(int.from_bytes(header[12:16], "little")))
        stream.read(8)
        binary_start = stream.tell()
        if len(document.get("images", [])) != 1 or len(document.get("materials", [])) != 1:
            raise ValueError("All Warden LODs must share one embedded texture and material.")
        image = document["images"][0]
        view = document["bufferViews"][image["bufferView"]]
        stream.seek(binary_start + view.get("byteOffset", 0))
        png = stream.read(24)
        if png[:8] != b"\x89PNG\r\n\x1a\n" or (int.from_bytes(png[16:20], "big"), int.from_bytes(png[20:24], "big")) != (2048, 2048):
            raise ValueError("Runtime glTF image must be an actual embedded 2048-square PNG.")
    if {animation["name"] for animation in document.get("animations", [])} != CLIPS:
        raise ValueError("The transferred runtime animation names changed.")
    if len(document["skins"]) != 1 or len(document["skins"][0]["joints"]) != 4:
        raise ValueError("The runtime bundle needs exactly one four-bone skeleton shared by all LODs.")
    nodes = {node["name"]: node for node in document["nodes"] if "mesh" in node}
    if set(nodes) != set(NAMES) or any(node.get("skin") != 0 for node in nodes.values()):
        raise ValueError("The runtime bundle must contain precisely three correctly named skinned meshes.")
    def accessor(index):
        entry = document["accessors"][index]
        view = document["bufferViews"][entry["bufferView"]]
        dtype = np.dtype({5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[entry["componentType"]])
        columns = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[entry["type"]]
        offset = binary_start + view.get("byteOffset", 0) + entry.get("byteOffset", 0)
        return np.ndarray((entry["count"], columns), dtype, buffer=buffer, offset=offset,
                          strides=(view.get("byteStride", columns * dtype.itemsize), dtype.itemsize))

    topology = {}
    for name, budget in zip(NAMES, BUDGETS):
        physical = document["meshes"][nodes[name]["mesh"]]["primitives"]
        if len(physical) != 1:
            raise ValueError(f"Expected one primitive on {name}.")
        primitive = physical[0]
        required = ("POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0")
        positions, normals, uv, joint_ids, weights = (accessor(primitive["attributes"][key]) for key in required)
        triangles = accessor(primitive["indices"]).reshape(-1, 3)
        if len(triangles) > budget or np.any(triangles >= len(positions)):
            raise ValueError(f"Invalid indices or triangle budget on {name}.")
        if not all(np.all(np.isfinite(values)) for values in (positions, normals, uv, weights)):
            raise ValueError(f"Non-finite exported attributes on {name}.")
        unique_faces = np.unique(np.sort(triangles, axis=1), axis=0)
        if len(unique_faces) != len(triangles):
            raise ValueError(f"Duplicate exported faces on {name}.")
        points = positions[triangles]
        geom_area = np.linalg.norm(np.cross(points[:, 1] - points[:, 0], points[:, 2] - points[:, 0]), axis=1)
        tex = uv[triangles]
        dx, dy = tex[:, 1] - tex[:, 0], tex[:, 2] - tex[:, 0]
        tex_area = abs(dx[:, 0] * dy[:, 1] - dx[:, 1] * dy[:, 0])
        normal_error = float(abs(np.linalg.norm(normals, axis=1) - 1).max())
        weight_error = float(abs(weights.sum(axis=1) - 1).max())
        if (geom_area.min() <= 1e-10 or tex_area.min() <= 1e-12 or normal_error > .001 or
                weight_error > .001 or joint_ids.max() > 3 or uv.min() < -.001 or uv.max() > 1.001):
            raise ValueError(f"Degenerate geometry / UV or invalid normals / weights on {name}.")
        topology[name] = {
            "triangles": len(triangles), "splitVertices": len(positions),
            "minimumDoubledTriangleArea": float(geom_area.min()),
            "minimumDoubledUvArea": float(tex_area.min()),
            "normalUnitMaxError": normal_error, "weightSumMaxError": weight_error,
        }
    return {"skinCount": 1, "textureSize": 2048, "animationNames": sorted(CLIPS), "topology": topology}


def finalize(master_path, output):
    path = output / "cinder-terraces-warden-runtime.glb"
    atlas = output / "pyrecrown-base-color-2048.png"
    gltf = inspect_glb(path)
    metrics = {name: {} for name in NAMES}
    for label in ("front", "quarter"):
        reference = mask(output / ("master-" + label + ".png"))
        for name in NAMES:
            actual = mask(output / (name + "-" + label + ".png"))
            overlap = np.count_nonzero(reference & actual) / np.count_nonzero(reference | actual)
            metrics[name][label + "SilhouetteIoU"] = overlap
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    # Blender's importer may create an unskinned viewport-only Icosphere for armature controls.
    imported = {obj.name: obj for obj in bpy.context.scene.objects
                if obj.type == "MESH" and any(modifier.type == "ARMATURE" for modifier in obj.modifiers)}
    if set(imported) != set(NAMES):
        raise ValueError(f"Blender readback did not preserve the three named meshes: {sorted(imported)}")
    for name, obj in imported.items():
        if len(obj.vertex_groups) != 4 or obj.data.validate(verbose=False, clean_customdata=False):
            raise ValueError(f"Blender readback found invalid imported geometry or binding for {name}.")
        metrics[name].update(mesh_metrics(obj))
    reread_tracks = {track.name for obj in bpy.context.scene.objects if obj.type == "ARMATURE"
                     for track in obj.animation_data.nla_tracks}
    if reread_tracks != CLIPS:
        raise ValueError("Blender readback lost a native action track.")
    (output / "runtime-receipt.json").write_text(json.dumps({
        "masterBlendSha256": digest(master_path), "glbSha256": digest(path),
        "atlasSha256": digest(atlas), "budgets": list(BUDGETS),
        "countsAndSilhouettes": metrics, "glb": gltf, "blenderVersion": bpy.app.version_string,
        "blenderReadbackMeshes": sorted(imported), "blenderReadbackActions": sorted(reread_tracks),
    }, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("master", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--verify-existing", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    output = args.output.resolve()
    if args.verify_existing:
        finalize(args.master, output)
        return
    output.mkdir(parents=True, exist_ok=False)
    bpy.ops.wm.open_mainfile(filepath=str(args.master.resolve()))
    scene = bpy.context.scene
    master = next(obj for obj in scene.objects if obj.type == "MESH")
    rig = next(obj for obj in scene.objects if obj.type == "ARMATURE")
    rig.data.pose_position = "REST"
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    cameras = {
        "front": bpy.data.objects["Warden Front"],
        "quarter": bpy.data.objects["Calibrated Source Perspective"],
    }
    material, _ = build_texture(master, output)
    lods = []
    for name, budget in zip(NAMES, BUDGETS):
        lod = reduce(master, name, budget)
        lod.data.materials[0] = material
        lods.append(lod)
        mesh_metrics(lod)

    for label, camera in cameras.items():
        scene.render.resolution_x, scene.render.resolution_y = (960, 960)
        render(scene, master, camera, "master-" + label, output)
        for lod in lods:
            render(scene, lod, camera, lod.name + "-" + label, output)

    bpy.data.objects.remove(master, do_unlink=True)
    for lod in lods:
        lod.hide_render = False
    rig.data.pose_position = "POSE"
    rig.animation_data.action = None
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    activate(rig)
    for lod in lods:
        lod.select_set(True)
    path = output / "cinder-terraces-warden-runtime.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                              export_animation_mode="NLA_TRACKS", export_animations=True)
    finalize(args.master, output)


if __name__ == "__main__":
    main()
