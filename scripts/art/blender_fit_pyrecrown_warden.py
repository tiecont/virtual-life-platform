"""Build a private Pyrecrown fitting from an existing colored surface and Warden rig.

Usage: blender -b --factory-startup --python-exit-code 1 --python this.py -- SURFACE.ply RIG.glb REFERENCE.png OUT_DIR
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector


JOINTS = ("Root", "Spine", "Head", "CrestOrTail")
CLIPS = {"cinder-terraces-warden_" + name for name in ("Idle", "Attack", "Hit", "Skill")}


def activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def bounds(obj):
    points = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    return tuple(Vector(tuple(extreme(point[axis] for point in points) for axis in range(3))) for extreme in (min, max))


def smooth(start, end, value):
    blend = max(0.0, min(1.0, (value - start) / (end - start)))
    return blend * blend * (3 - 2 * blend)


def set_color_material(mesh, texture):
    material = bpy.data.materials.new("Pyrecrown color from retained concept reconstruction")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    image_node = nodes.new("ShaderNodeTexImage")
    image_node.image = texture
    nodes.active = image_node
    mesh.data.materials.clear()
    mesh.data.materials.append(material)
    return material, image_node


def bake_texture(mesh, output, size, source_projection):
    activate(mesh)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(67), island_margin=18 / size, margin_method="FRACTION")
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh.data.uv_layers.active.name = "Pyrecrown Atlas UV"

    colors = mesh.data.color_attributes.active_color or next(iter(mesh.data.color_attributes), None)
    if colors is None:
        raise ValueError("The reconstructed PLY does not contain vertex colors.")
    texture = bpy.data.images.new("Pyrecrown original reconstructed color", size, size, alpha=False)
    texture.colorspace_settings.name = "sRGB"
    material, image_node = set_color_material(mesh, texture)
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    color = nodes.new("ShaderNodeVertexColor")
    color.layer_name = colors.name
    emission = nodes.new("ShaderNodeEmission")
    pixels = color.outputs["Color"]
    projected_uv = None
    weight_attribute = None
    temporary_nodes = []
    if source_projection is not None:
        reference_image, camera_map = source_projection
        coords = np.column_stack((camera_map["u"], camera_map["v_top"]))
        coverage = camera_map["visibility"]
        if coords.shape != (len(mesh.data.vertices), 2) or coverage.shape != (len(mesh.data.vertices),):
            raise ValueError("The projection map does not match the unchanged input vertex order.")
        if not np.all(np.isfinite(coords)) or not np.all(np.isfinite(coverage)):
            raise ValueError("The projection map contains non-finite UV coordinates or weights.")
        projected_uv = mesh.data.uv_layers.new(name="Pyrecrown Reference Camera", do_init=False)
        loop_vertices = np.empty(len(mesh.data.loops), dtype=np.int32)
        mesh.data.loops.foreach_get("vertex_index", loop_vertices)
        camera_uv = coords[loop_vertices].astype(np.float32)
        camera_uv[:, 1] = 1 - camera_uv[:, 1]
        projected_uv.uv.foreach_set("vector", camera_uv.reshape(-1))
        mesh.data.uv_layers.active_index = 0
        mesh.data.uv_layers[0].active_render = True
        weight_attribute = mesh.data.attributes.new("Projected visibility", "FLOAT", "POINT")
        weight_attribute.data.foreach_set("value", np.clip(coverage, 0, 1).astype(np.float32))
        coordinates = nodes.new("ShaderNodeUVMap")
        coordinates.uv_map = projected_uv.name
        image = nodes.new("ShaderNodeTexImage")
        image.image = bpy.data.images.load(str(reference_image.resolve()), check_existing=True)
        image.extension = "CLIP"
        mask = nodes.new("ShaderNodeAttribute")
        mask.attribute_name = weight_attribute.name
        mix = nodes.new("ShaderNodeMixRGB")
        links.new(coordinates.outputs["UV"], image.inputs["Vector"])
        links.new(mask.outputs["Fac"], mix.inputs[0])
        links.new(pixels, mix.inputs[1])
        links.new(image.outputs["Color"], mix.inputs[2])
        pixels = mix.outputs["Color"]
        temporary_nodes.extend((coordinates, image, mask, mix))
        nodes.active = image_node
    links.new(pixels, emission.inputs["Color"])
    links.new(emission.outputs["Emission"], nodes.get("Material Output").inputs["Surface"])
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    bpy.ops.object.bake(type="EMIT", margin=16)
    texture.filepath_raw = str(output / "pyrecrown-base-color.png")
    texture.file_format = "PNG"
    texture.save()
    texture.pack()

    nodes.remove(emission)
    nodes.remove(color)
    for node in temporary_nodes:
        nodes.remove(node)
    if projected_uv is not None:
        mesh.data.uv_layers.remove(projected_uv)
        mesh.data.attributes.remove(weight_attribute)
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = .69
    links.new(image_node.outputs["Color"], shader.inputs["Base Color"])
    links.new(shader.outputs["BSDF"], nodes.get("Material Output").inputs["Surface"])
    mesh.data.color_attributes.remove(colors)
    return len(mesh.data.uv_layers)


def fit_rig(mesh, armature):
    low, high = bounds(mesh)
    depth = high.y - low.y
    height = high.z - low.z
    center_y = (high.y + low.y) * .5
    activate(armature)
    bpy.ops.object.mode_set(mode="EDIT")
    joints = armature.data.edit_bones
    inverse = armature.matrix_world.inverted()
    targets = {
        "Head": Vector((0, center_y - depth * .31, height * .60)),
        "CrestOrTail": Vector((0, center_y + depth * .10, height * .70)),
    }
    for name, point in targets.items():
        bone = joints[name]
        bone.use_connect = False
        movement = inverse @ point - bone.head
        bone.head += movement
        bone.tail += movement
    bpy.ops.object.mode_set(mode="OBJECT")
    groups = {joint: mesh.vertex_groups.new(name=joint) for joint in JOINTS}
    activate(mesh)
    for vertex in mesh.data.vertices:
        y = (vertex.co.y - low.y) / depth
        z = vertex.co.z / height
        spine = smooth(.18, .52, z)
        head = (1 - smooth(.20, .48, y)) * smooth(.30, .58, z) * .91
        crest = smooth(.51, .75, z) * smooth(.35, .59, y) * (1 - smooth(.78, .97, y)) * .62
        trunk = 1 - head - crest
        for joint, weight in zip(JOINTS, (trunk * (1 - spine), trunk * spine, head, crest)):
            if weight > 0:
                groups[joint].add([vertex.index], weight, "REPLACE")
    mesh.parent = armature
    mesh.matrix_parent_inverse = armature.matrix_world.inverted()
    modifier = mesh.modifiers.new("Verified Warden combat rig", "ARMATURE")
    modifier.object = armature


def camera_at(focus, vector, scale, name):
    data = bpy.data.cameras.new(name)
    camera = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(camera)
    camera.location = focus + Vector(vector).normalized() * 6
    camera.rotation_euler = (focus - camera.location).to_track_quat("-Z", "Y").to_euler()
    data.type = "ORTHO"
    data.ortho_scale = scale
    return camera


def light_at(name, focus, position, power, color, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.color = color
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (focus - obj.location).to_track_quat("-Z", "Y").to_euler()


def setup_render(mesh, fit_transform, reference_camera):
    scene = bpy.context.scene
    low, high = bounds(mesh)
    focus = (low + high) * .5
    span = high - low
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1080, 860
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Pyrecrown neutral studio")
    scene.world.color = (.13, .13, .13)
    scene.view_settings.view_transform = "Standard"
    light_at("Soft reference key", focus, (3.8, -4.5, 5.0), 750, (1, .93, .86), 4.2)
    light_at("Neutral shadow fill", focus, (-4.2, -1.5, 2.5), 300, (.86, .91, 1), 5)
    light_at("Warm edge", focus, (1.5, 3.5, 3.6), 420, (1, .83, .69), 4)
    views = {
        "front": camera_at(focus, (0, -1, .13), max(span.x, span.z) * 1.53, "Warden Front"),
        "quarter": camera_at(focus, (1, -.55, .23), max(span.x, span.y, span.z) * 1.24, "Warden Quarter"),
        "rear": camera_at(focus, (-.55, 1, .19), max(span.x, span.y, span.z) * 1.18, "Warden Rear"),
    }
    if reference_camera is not None:
        basis = fit_transform.to_3x3()
        view = reference_camera
        camera_data = bpy.data.cameras.new("Calibrated Source Perspective")
        camera = bpy.data.objects.new(camera_data.name, camera_data)
        bpy.context.collection.objects.link(camera)
        direction = Vector(view["direction"])
        camera.location = fit_transform @ (direction * view["distance"])
        camera.rotation_euler = Matrix(tuple(
            (basis @ Vector(vector)).normalized() for vector in (view["right"], view["up"], direction)
        )).transposed().to_euler()
        camera_data.type = "PERSP"
        camera_data.sensor_fit = "HORIZONTAL"
        camera_data.lens = camera_data.sensor_width * view["scale"] * view["distance"]
        cx, cy = view["centerUV"]
        camera_data.shift_x = .5 - cx
        camera_data.shift_y = cy - .5
        views["quarter"] = camera
    return views


def export(mesh, armature, output):
    activate(armature)
    mesh.select_set(True)
    armature.animation_data.action = None
    for track in armature.animation_data.nla_tracks:
        track.mute = False
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", use_selection=True,
                              export_animation_mode="NLA_TRACKS", export_animations=True)
    for track in armature.animation_data.nla_tracks:
        track.mute = True


def measure_actions(mesh, armature):
    scene = bpy.context.scene
    deform = {}
    armature.animation_data.action = None
    for track in armature.animation_data.nla_tracks:
        track.mute = True
    rest = np.empty(len(mesh.data.vertices) * 3, dtype=np.float32)
    mesh.data.vertices.foreach_get("co", rest)
    for track in armature.animation_data.nla_tracks:
        track.mute = False
        strip = track.strips[0]
        samples = []
        for position in (0, .25, .50, .75, 1):
            scene.frame_set(round(strip.frame_start + (strip.frame_end - strip.frame_start) * position))
            evaluated = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
            drawn = np.empty_like(rest)
            evaluated.data.vertices.foreach_get("co", drawn)
            movement = np.linalg.norm((drawn - rest).reshape(-1, 3), axis=1)
            samples.append(float(movement.max()))
        track.mute = True
        deform[track.name] = {"maximumDisplacementMeters": max(samples), "samples": samples}
    scene.frame_set(1)
    return deform


def verify_output(path):
    with path.open("rb") as stream:
        header = stream.read(20)
        chunk_size = int.from_bytes(header[12:16], "little")
        document = json.loads(stream.read(chunk_size))
    clips = {animation["name"] for animation in document.get("animations", [])}
    if clips != CLIPS:
        raise RuntimeError(f"Exported animation names differ from native Warden clips: {clips}")
    if len(document.get("skins", [])) != 1 or len(document["skins"][0]["joints"]) != 4:
        raise RuntimeError("The exported Warden does not contain the expected four-joint skin.")
    if len(document.get("images", [])) != 1:
        raise RuntimeError("The exported Warden does not have one embedded baked atlas.")
    primitives = document["meshes"][0]["primitives"]
    required = {"POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"}
    if any(not required.issubset(primitive["attributes"]) for primitive in primitives):
        raise RuntimeError("A required textured skin attribute is missing from the delivered mesh.")
    return {
        "triangles": sum(document["accessors"][primitive["indices"]]["count"] // 3 for primitive in primitives),
        "textures": len(document["images"]), "skins": len(document["skins"]), "animations": sorted(clips),
    }


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser()
    for name in ("surface", "rig", "reference", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--yaw", type=float, default=0, help="Correct the observed surface forward axis, degrees.")
    parser.add_argument("--atlas-size", type=int, default=4096)
    parser.add_argument("--projection-image", type=Path)
    parser.add_argument("--projection-map", type=Path, help="Original-order position, u, v_top and visibility arrays in .npz.")
    parser.add_argument("--reference-camera", type=Path, help="Fitted raw-surface camera for the matched quarter render.")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.rig.resolve()))
    armature = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    old_mesh = next(obj for obj in bpy.context.scene.objects if obj.type == "MESH")
    track_names = {track.name for track in armature.animation_data.nla_tracks}
    if set(bone.name for bone in armature.data.bones) != set(JOINTS) or track_names != CLIPS:
        raise ValueError(f"Native Warden input does not contain its four named joints and clips: {track_names}")
    old_low, old_high = bounds(old_mesh)
    armature.data.pose_position = "REST"
    bpy.data.objects.remove(old_mesh, do_unlink=True)
    bpy.ops.wm.ply_import(filepath=str(args.surface.resolve()), merge_verts=False,
                          forward_axis="Y", up_axis="Z", import_colors="SRGB")
    mesh = bpy.context.object
    if mesh.type != "MESH" or not mesh.data.polygons:
        raise ValueError("The reconstructed file did not import a surface.")
    mesh.name = "Pyrecrown reconstructed native proportions"
    if bool(args.projection_image) != bool(args.projection_map):
        raise ValueError("The direct pixel projection requires both its plate and per-vertex camera map.")
    projection = (args.projection_image, np.load(args.projection_map)) if args.projection_map else None
    if projection:
        raw = np.empty(len(mesh.data.vertices) * 3, dtype=np.float32)
        mesh.data.vertices.foreach_get("co", raw)
        if not np.allclose(raw.reshape(-1, 3), projection[1]["position"], atol=1e-6, rtol=0):
            raise ValueError("Blender import changed surface order or axes relative to the projection map.")
    yaw = Matrix.Rotation(math.radians(args.yaw), 4, "Z")
    mesh.data.transform(yaw)
    mesh.data.update()
    bpy.context.view_layer.update()
    low, high = bounds(mesh)
    center = (low + high) * .5
    factor = (old_high.z - old_low.z) / (high.z - low.z)
    grounding = Matrix.Scale(factor, 4) @ Matrix.Translation((-center.x, -center.y, -low.z))
    mesh.data.transform(grounding)
    mesh.data.update()
    bpy.context.view_layer.update()
    for polygon in mesh.data.polygons:
        polygon.use_smooth = True
    uv_count = bake_texture(mesh, output, args.atlas_size, projection)
    fit_rig(mesh, armature)
    reference_camera = json.loads(args.reference_camera.read_text()) if args.reference_camera else None
    cameras = setup_render(mesh, grounding @ yaw, reference_camera)
    scene = bpy.context.scene
    scene.camera = cameras["quarter"]

    # Export in rest with the actual preserved NLA actions available to glTF.
    armature.data.pose_position = "POSE"
    path = output / "cinder-terraces-warden.glb"
    export(mesh, armature, path)
    evidence = verify_output(path)
    evidence["deformation"] = measure_actions(mesh, armature)
    armature.data.pose_position = "REST"
    for role, camera in cameras.items():
        scene.camera = camera
        scene.render.resolution_x, scene.render.resolution_y = ((960, 960) if role == "quarter" and reference_camera
                                                                 else (1080, 860))
        scene.render.filepath = str(output / (role + ".png"))
        bpy.ops.render.render(write_still=True)
    armature.data.pose_position = "POSE"
    idle_track = next(track for track in armature.animation_data.nla_tracks if track.name.endswith("_Idle"))
    idle_track.mute = False
    scene.frame_set(1)
    scene.camera = cameras["quarter"]
    scene.render.resolution_x, scene.render.resolution_y = (960, 960) if reference_camera else (1080, 860)
    bpy.ops.wm.save_as_mainfile(filepath=str(output / "cinder-terraces-warden.blend"))
    receipt = {
        "route": "Local reference-based private evaluation",
        "surfaceSha256": digest(args.surface), "nativeRigSha256": digest(args.rig),
        "referenceSha256": digest(args.reference), "glbSha256": digest(path),
        "atlasSha256": digest(output / "pyrecrown-base-color.png"),
        "atlasSize": args.atlas_size, "uvLayers": uv_count, "yawDegrees": args.yaw,
        "projection": {
            "imageSha256": digest(args.projection_image),
            "mapSha256": digest(args.projection_map),
            "positiveWeightVertices": int(np.count_nonzero(projection[1]["visibility"] > 0)),
        } if projection else None,
        "rig": list(JOINTS), "geometry": evidence,
        "limitations": [
            "Single-view reconstruction infers unseen surfaces.",
            "Baked source colors preserve reconstruction appearance. No independently authored PBR maps.",
            "Four inherited Warden actions and joint motion remain a private art candidate."
        ],
    }
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")


if __name__ == "__main__":
    main()
