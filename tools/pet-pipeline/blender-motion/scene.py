"""Create or sample a private orthographic Pet Studio scene. Run inside Blender."""
import argparse
import hashlib
import json
import math
import sys
import tempfile
import zipfile
from pathlib import Path
import bpy

CUES = ['idle','sword_strike','elemental_cast','rage_skill','card_cast','guard_buff','hit','faint']
RAD = math.pi / 180
FULL = [0,0,512,0,512,512,0,512]


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def solve(leg, dx, dy, step):
    """Two rigid segments. Bake their rotation keys, keeping the ankle at its mark."""
    hip, knee, foot = [complex(*leg[k]) for k in ('hip', 'knee', 'ankle')]
    a, b = knee-hip, foot-knee
    if not a or not b or hip == foot:
        raise ValueError("A leg requires three distinct pivots")
    goal = foot + complex(*step[:2]) - hip - complex(dx, dy)
    # A short step cannot fold the knee through the thigh. Limit flexion
    # before solving so neither joint wraps around the 180 degree seam.
    flexion = leg.get('max_flexion', 180)
    if not 0 < flexion <= 180:
        raise ValueError('Expected a flexion limit in (0,180]')
    minimum = math.sqrt(max(0, abs(a)**2 + abs(b)**2 + 2*abs(a)*abs(b)*math.cos(flexion*RAD)))
    length = max(.001, minimum, min(abs(goal), abs(a)+abs(b)))
    def angle(v):
        return math.atan2(v.imag, v.real)
    def bend(x, y):
        return math.acos(max(-1, min(1, (abs(x)**2 + length**2 - abs(y)**2) / (2*abs(x)*length))))
    sign = leg.get('bend', 1 if (a/(foot-hip)).imag >= 0 else -1)
    if sign not in (-1, 1):
        raise ValueError("Expected knee bend of -1 or 1")
    upper = angle(goal) + sign * bend(a,b) - angle(a)
    lower = angle(goal) - sign * bend(b,a) - angle(b)
    return upper/RAD, (lower-upper)/RAD, step[2]-lower/RAD


def ground_pose(layout, sheet, cue, frame, pose, origins):
    """Bake marked paw contacts in stage coordinates, releasing into the authored action."""
    stance = sheet['stance']
    free = stance['release'].get(cue, {})
    weight = 1 - free.get(str(frame), 0)
    if not 0 <= weight <= 1:
        raise ValueError(f'{cue} frame {frame}: release must be in [0,1]')
    for channel, offset in stance['offsets'].items():
        pose[channel] = pose.get(channel, 0) + weight * offset
    if not weight:
        return
    origin = complex(*origins['spine'])
    drift = complex(pose['x'], pose['y'])
    pitch = pose['spine'] * RAD
    inverse = complex(math.cos(pitch), -math.sin(pitch))
    for name, support in stance['contacts'].items():
        root, hinge, foot = layout['supports'][name]
        leg = dict(hip=origins[root], knee=origins[hinge], ankle=origins[foot], bend=support['bend'],
                   max_flexion=support.get('max_flexion', 145))
        x, y, turn = support['mark']
        local = origin + (complex(x, y) - origin - drift) * inverse
        shift = local - complex(*leg['ankle'])
        angles = solve(leg, 0, 0, [shift.real, shift.imag, turn-pose['spine']])
        for bone, angle in zip((root, hinge, foot), angles):
            # Keep the same joint branch across all keys, including takeoff.
            fixed = (angle+180) % 360 - 180
            pose[bone] = weight*fixed + (1-weight)*pose.get(bone, 0)


def material(role, file, pixels=512):
    image = bpy.data.images.load(str(file))
    if list(image.size) != [pixels, pixels]:
        raise ValueError(f"{role}: expected a {pixels}px layer")
    image.pack()
    mat = bpy.data.materials.new(role)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    bsdf = nodes.get('Principled BSDF')
    for key in ['Base Color','Alpha']:
        mat.node_tree.links.new(tex.outputs['Alpha' if key == 'Alpha' else 'Color'], bsdf.inputs[key])
    mat.use_backface_culling = False
    return mat


def build(folder, layout, sheet, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.render.resolution_x = scene.render.resolution_y = 720
    scene.render.film_transparent = True
    camera = bpy.data.cameras.new('Pet portrait')
    camera.type = 'ORTHO'
    camera.ortho_scale = 740
    scene.camera = bpy.data.objects.new('Camera', camera)
    scene.collection.objects.link(scene.camera)
    scene.camera.location = (256, -256, 1500)
    camera.clip_end = 3000
    camera.clip_start = 1
    bpy.ops.object.light_add(type='SUN', location=(256, -256, 600))
    bpy.context.object.data.energy = 2.8

    # A pre-approved square atlas can supply separate UV islands on one sheet.
    atlas = folder.is_file() and folder.suffix.lower() == '.png'
    if not atlas and any(b.get('role') == 'head' for b in layout.get('bones', [])):
        raise ValueError("Head contour already in the atlas. Supply the square source PNG as --layers.")
    if atlas:
        regions = layout.get('bones', [])
        if not isinstance(layout.get('pixels'), int) or layout['pixels'] <= 0:
            raise ValueError("Square PNG requires --layout with its native pixel width")
        if {region.get('role', 'body') for region in regions} != {'body', 'head'}:
            raise ValueError("Square PNG requires body and head regions only")
        if any(not region.get('contour') for region in regions):
            raise ValueError("Each atlas region requires a contour")
    pixels = layout['pixels'] if atlas else 512
    rig = {'layers': []} if atlas else read(folder/'pet-rig.json')
    controls, origins, mats, hashes = {}, {}, {}, {}
    def add(name, parent, pivot, mesh=None):
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)
        origins[name] = pivot
        controls[name] = obj
        if parent:
            obj.parent = controls[parent]
        px, py = origins[parent] if parent else (0,0)
        obj.location = (pivot[0]-px, py-pivot[1], 0)
        obj.empty_display_size = 9
        return obj
    add('root', None, [0,0])
    add('spine', 'root', layout.get('spine',[256,300]))
    layers = {l['role']: l for l in rig['layers'] if l['visible']}
    def piece(b, role):
        path = folder if atlas else folder / ('parts/' + role + '.png')
        if role not in mats:
            hashes[role] = hashlib.sha256(path.read_bytes()).hexdigest()
            mats[role] = material(role,path,pixels)
        x,y = b['pivot']
        points = b.get('contour', FULL)
        uv = b.get('uv',points)
        mesh = bpy.data.meshes.new(b['name'])
        verts = [(u-x, y-v, 0) for u,v in zip(points[::2],points[1::2])]
        mesh.from_pydata(verts, [], [list(reversed(range(len(verts))))])
        layer = mesh.uv_layers.new()
        for loop in mesh.loops:
            i = 2 * loop.vertex_index
            layer.data[loop.index].uv = (uv[i]/512,1-uv[i+1]/512)
        mesh.materials.append(mats[role])
        obj = add(b['name'], b['parent'], b['pivot'], mesh)
        if 'socket' in b:
            obj['socket'] = b['socket']['name']
            obj['socket_offset'] = [a-bb for a,bb in zip(b['socket']['point'],b['pivot'])]
        obj['role'] = role
        obj['order'] = b['depth']
        return obj
    for b in layout.get('bones',[]):
        if b['parent'] == 'edgePlane':
            if 'wrist' not in controls:
                add('wrist', 'upperArm', b['pivot'])
            add('edgePlane','wrist', b['pivot'])
        piece(b, b.get('role','body') if atlas else 'body')
    for role,l in layers.items():
        if role not in ('body','head','tail','wing_l','wing_r','eyes_closed','front_fx','back_aura'):
            raise ValueError('Unexpected layer')
        if role in ('back_aura','front_fx','eyes_closed') or (role=='body' and layout.get('bones')):
            continue
        pivot = [512*l['pivot'][k] for k in ('x','y')]
        part = dict(name=role, parent='root' if role=='tail' else 'spine', pivot=pivot,
                    depth={'tail':-10,'head':11 if 'tip' in layout else 22}.get(role,5))
        if role=='tail' and 'tip' in layout and 'tail_contour' not in layout:
            part['contour'] = [280,291,404,291,404,214,512,214,512,440,280,440]
        if role=='tail' and layout.get('tail_contour'):
            part['contour'] = layout['tail_contour']
        piece(part,role)
    if sheet and hashes['body'] != sheet['body']:
        raise ValueError("Art does not match the authored poses")
    if sheet and ('stance' in sheet or 'supports' in layout):
        if not layout.get('supports') or set(sheet.get('stance', {}).get('contacts', {})) != set(layout['supports']):
            raise ValueError("Each planted limb requires a mark")
        for name, chain in layout['supports'].items():
            if chain != [name, name+'Hinge', name+'Pad']:
                raise ValueError(f"{name}: expected {name}, {name}Hinge, {name}Pad")
            if any(b not in controls or controls[b].parent != controls[p] for b,p in zip(chain, ['spine', *chain])):
                raise ValueError(f"{name}: expected three connected joints under spine")
            mark = sheet['stance']['contacts'][name]['mark']
            if len(mark) != 3 or not all(math.isfinite(n) for n in mark):
                raise ValueError(f"{name}: expected a finite ankle position and angle")
        for cue, track in sheet['stance']['release'].items():
            if not set(track) <= {str(p[0]) for p in sheet['clips'][cue][6]}:
                raise ValueError(f"{cue}: release must coincide with an authored key")
    scene['layer_hashes'] = json.dumps(hashes)
    if 'sole' in layout: scene['sole'] = float(layout['sole'])
    if 'tip' in layout:
        grip = origins['blade']
        scene['tip'] = [a-b for a,b in zip(layout['tip'],grip)]
    # Draw order is explicit in the interchange. Offset planes along the camera axis in the editor.
    for name,obj in controls.items():
        if obj.type == 'MESH':
            obj.location.z = .16 * obj['order']
    home = {name:obj.location.copy() for name,obj in controls.items()}
    travel = controls['root']
    travel['approach'] = 0.0
    start = 1
    timeline = {}
    for cue in CUES:
        if sheet:
            title, kind, wind, release, contact, gap, poses = sheet['clips'][cue]
        else:
            # Empty staging ranges intentionally have no animation and fail admission until authored.
            title,kind,wind,release,contact,gap,poses = cue,'body',6,14,21,190,[[0],[36]]
        end = poses[-1][0]
        timeline[cue] = dict(title=title,kind=kind,wind=wind,release=release,contact=contact,gap=gap,start=start,end=end)
        for label,at in [('start',0),('wind',wind),('release',release),('contact',contact),('end',end)]:
            scene.timeline_markers.new(cue+'.'+label, frame=start+at)
        for row in poses:
            f = start+row[0]
            pose = dict(zip(sheet['channels'],row[1:],strict=True)) if sheet else {}
            if sheet and 'stance' in sheet:
                ground_pose(layout, sheet, cue, row[0], pose, origins)
            travel['approach'] = float(pose.get('travel',0))
            travel.keyframe_insert(data_path='["approach"]',frame=f)
            dx,dy = pose.get('x',0),pose.get('y',0)
            moves = {'spine':(dx,dy), 'tail':(dx,dy)}
            angles = dict(pose)
            for i,leg in enumerate(layout.get('legs',[])):
                prefix = ['front','rear','far'][i]
                step = [pose.get(prefix+k,0) for k in ('X','Y','Turn')]
                angles.update(zip(leg['bones'],solve(leg,dx,dy,step)))
                moves[leg['bones'][0]] = (dx,dy)
            if 'tip' in layout:
                rest = math.atan2(-scene['tip'][1],-scene['tip'][0])/RAD
                angles['wrist'] = rest + pose['arc'] - pose['spine'] - pose.get('upperArm',0) - pose.get('elbow',0)
                angles['blade'] = -rest
            for name,obj in controls.items():
                mx,my = moves.get(name,(0,0))
                obj.location = home[name]
                obj.location.x += mx
                obj.location.y -= my
                obj.rotation_euler = (0, pose.get('depth',0)*RAD if name=='edgePlane' else 0, -angles.get(name,0)*RAD)
                obj.keyframe_insert(data_path='location',frame=f)
                obj.keyframe_insert(data_path='rotation_euler',frame=f)
        start += end+6
    scene['timeline'] = json.dumps(timeline, ensure_ascii=False)
    scene.frame_start,scene.frame_end = 1,start-6
    scene.frame_set(1)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                space = area.spaces.active
                space.region_3d.view_perspective = 'CAMERA'
                space.shading.color_type = 'TEXTURE'
                space.shading.light = 'FLAT'
                space.overlay.show_overlays = False
    bpy.ops.wm.save_as_mainfile(filepath=str(output),compress=True)


def export(path):
    scene = bpy.context.scene
    objects = sorted([o for o in scene.objects if o.type=='MESH' and 'role' in o], key=lambda o:o['order'])
    out = dict(schema='pokiwar-performance/v1',fps=scene.render.fps,hashes=json.loads(scene['layer_hashes']),pieces=[],clips={})
    if 'sole' in scene: out['sole'] = scene['sole']
    for idx,obj in enumerate(objects):
        mesh = obj.data
        uv = mesh.uv_layers.active.data
        coords,tex,faces,lookup = [],[],[],{}
        for tri in mesh.loop_triangles:
            for i in tri.loops:
                vertex = mesh.loops[i].vertex_index
                x,y = uv[i].uv
                key = (vertex,x,y)
                if key not in lookup:
                    lookup[key] = len(lookup)
                    p = mesh.vertices[vertex].co
                    coords.extend([round(p.x,4),round(-p.y,4)])
                    tex.extend([round(512*x,4),round(512*(1-y),4)])
                faces.append(lookup[key])
        out['pieces'].append(dict(name=obj.name,role=obj['role'],vertices=coords,uv=tex,triangles=faces))
        if 'socket' in obj:
            socket = obj['socket']
            if socket not in ('offhand', 'emitter', 'wingL', 'wingR', 'fanL', 'fanR', 'claw') or socket in out:
                raise ValueError("Invalid socket " + socket)
            out[socket] = dict(index=idx,tip=list(obj['socket_offset']),grip=[0,0])
        if obj.name=='blade' and 'tip' in scene:
            out['edge'] = dict(index=idx,tip=list(scene['tip']),grip=[0,0])
    for cue,clip in json.loads(scene['timeline']).items():
        def marker(label):
            return scene.timeline_markers[cue+'.'+label].frame
        start = marker('start')
        for name in ('wind','release','contact'):
            clip[name] = marker(name)-start
        end = marker('end')
        if end-start > 240 or start >= end:
            raise ValueError(cue + ': invalid marker range')
        del clip['start'],clip['end']
        clip['frames'] = []
        for f in range(start,end+1):
            scene.frame_set(f)
            row = [round(max(0,min(1,scene.objects['root']['approach'])),5)]
            for obj in objects:
                m = obj.matrix_world
                row.extend(round(v,5) for v in [m[0][0],-m[1][0],-m[0][1],m[1][1],m[0][3],-m[1][3]])
            clip['frames'].append(row)
        out['clips'][cue] = clip
    path.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--layers', type=Path)
    parser.add_argument('--layout',type=Path)
    parser.add_argument('--sheet',type=Path)
    parser.add_argument('--save',type=Path)
    parser.add_argument('--export',type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    if args.layers and args.layers.suffix.lower() == '.zip':
        # Only unpack the known Pet Studio entries. Never load executable content.
        staging = tempfile.TemporaryDirectory()
        with zipfile.ZipFile(args.layers) as archive:
            names = ['pet-rig.json'] + ['parts/'+k+'.png' for k in
                ['body','head','tail','wing_l','wing_r','eyes_closed','front_fx','back_aura']]
            for key in names:
                if key not in archive.namelist():
                    continue
                if archive.getinfo(key).file_size > 4 * 1024 * 1024:
                    raise ValueError('Oversized entry ' + key)
                target = Path(staging.name)/key
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(archive.read(key))
        args.layers = Path(staging.name)
    if args.layers:
        if not args.save or args.save.exists():
            parser.error('Choose a new --save path for the editable .blend')
        build(args.layers.resolve(),read(args.layout) if args.layout else {},read(args.sheet) if args.sheet else None,args.save.resolve())
    if args.export:
        if args.export.suffix.lower() != '.json' or args.export.exists():
            parser.error('Choose a new .json output path')
        export(args.export)
