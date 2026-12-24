"""住宅3Dから書き出したGLBを新しいBlenderシーンに読み込んでCyclesで仕上げます。"""
import bpy
import sys
import argparse
import json
import math
from mathutils import Vector
from pathlib import Path

def window_lighting(scene, camera, dusk):
    """Editable daylight presets at confirmed exterior openings, never new walls."""
    try:
        windows = json.loads(camera.get('houseWindows', '[]'))
    except (ValueError, TypeError):
        return 0
    if not isinstance(windows, list):
        return 0
    count = 0
    for window in windows[:200]:
        try:
            values = [float(window[k]) for k in ('x', 'y', 'z', 'nx', 'nz', 'width', 'height')]
        except (KeyError, TypeError, ValueError):
            continue
        if not all(math.isfinite(v) for v in values):
            continue
        x, y, z, nx, nz, width, height = values
        if not (.1 < width < 30 and .1 < height < 10 and .99 < math.hypot(nx, nz) < 1.01):
            continue
        data = bpy.data.lights.new('窓からの光・仮設定', 'AREA')
        data.shape = 'RECTANGLE'
        data.size, data.size_y = width * .92, height * .92
        data.energy = min(600, width * height * (12 if dusk else 95))
        data.color = (.65, .76, 1) if dusk else (.90, .95, 1)
        light = bpy.data.objects.new(data.name, data)
        scene.collection.objects.link(light)
        normal = Vector((nx, -nz, 0))
        light.location = Vector((x, -z, y)) + normal * .04
        light.rotation_euler = normal.to_track_quat('-Z', 'Y').to_euler()
        light['注意'] = '採光の演出用。原図の照度や方位を測定した値ではありません。'
        count += 1
    return count

def finish(path, output=None, render=None):
    path = Path(path).resolve()
    if path.suffix.lower() != ".glb" or not path.is_file():
        raise ValueError("GLBファイルを選んでください")
    if output and Path(output).exists():
        raise FileExistsError("保存先が存在します。別の名前を指定してください")
    if render and Path(render).exists():
        raise FileExistsError("画像が存在します。別の名前を指定してください")
    # Preserve existing scenes. Every import creates a separate scene.
    bpy.ops.scene.new(type='NEW')
    scene = bpy.context.scene
    scene.name = "住宅3D・Cycles完成イメージ"
    importer = {'filepath': str(path)}
    spec_units = 'export_import_convert_lighting_mode' in bpy.ops.import_scene.gltf.get_rna_type().properties
    if spec_units:
        importer['export_import_convert_lighting_mode'] = 'SPEC'
    bpy.ops.import_scene.gltf(**importer)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 256
    scene.cycles.use_denoising = True
    scene.cycles.adaptive_threshold = .01
    scene.cycles.sample_clamp_indirect = 8
    scene.cycles.max_bounces = 8
    scene.cycles.transmission_bounces = 8
    scene.render.image_settings.file_format = 'PNG'
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("住宅3D・環境光")
    world.use_nodes = True
    background = world.node_tree.nodes.get('Background')
    background.inputs['Color'].default_value = (0.72, 0.80, 1.0, 1.0)
    background.inputs['Strength'].default_value = 0.18
    scene.world = world
    cameras = [o for o in scene.objects if o.type == 'CAMERA']
    if cameras:
        scene.camera = cameras[0]
        settings = scene.camera
        scene.render.resolution_x = int(settings.get("houseWidth", 1920))
        scene.render.resolution_y = int(settings.get("houseHeight", 1080))
        settings.data.shift_y = float(settings.get("houseShiftY", 0))
        if settings.get("houseDusk", False):
            background.inputs['Strength'].default_value = 0.035
        scene.view_settings.exposure = float(settings.get("houseExposure", 0))
        scene['窓の仮光源数'] = window_lighting(scene, settings, settings.get('houseDusk', False))
    for o in scene.objects:
        if o.type == 'LIGHT':
            if o.data.type == 'SUN':
                o.data.angle = 0.065
                # Blender's glTF SPEC importer divides illuminance by 683.
                # New exports carry viewer values, independent of importer mode.
                o.data.energy = float(o.get('houseLightPower', o.data.energy * (683 if spec_units else 1)))
            elif o.data.type == 'POINT':
                # The viewer uses artistic values. Use a warm, soft area
                # emitter as an explicit, editable architectural preset.
                source = float(o.get('houseLightPower', o.data.energy * (683 / (4 * math.pi) if spec_units else 1)))
                o.data.type = 'AREA'
                o.data.energy = max(0, min(350, source * 35))
                o.data.shape = 'DISK'
                o.data.size = 0.4
                # An area light emits along local -Z. Point lamps hang overhead.
                o.rotation_euler = (0, 0, 0)
                o.name = "仮設定・面光源・" + o.name
        if o.type != 'MESH':
            continue
        # Small highlights make hard furniture edges legible in Cycles.
        if o.get("houseBevel", False):
            bevel = o.modifiers.new("微小な面取り（仮設定）", 'BEVEL')
            bevel.width = 0.006
            bevel.segments = 2
            bevel.limit_method = 'ANGLE'
    materials = {slot.material for obj in scene.objects if obj.type == 'MESH' for slot in obj.material_slots if slot.material}
    for material in materials:
        if not material.use_nodes:
            continue
        shader = next((n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if shader and material.get("houseGlass", False):
            shader.inputs['Metallic'].default_value = 0
            shader.inputs['Roughness'].default_value = 0.08
            shader.inputs['Alpha'].default_value = 1
            transmission = shader.inputs.get('Transmission Weight') or shader.inputs.get('Transmission')
            if transmission:
                transmission.default_value = 1
            shader.inputs['IOR'].default_value = 1.45
    scene["注意"] = "完成イメージ。照明・面取り・ガラスは仮設定です。実寸と間取りは元図を確認してください。"
    # Do not pack or inspect images belonging to the owner's other scenes.
    for image in {node.image for material in materials if material.use_nodes for node in material.node_tree.nodes if node.type == 'TEX_IMAGE' and node.image}:
        if not image.packed_file:
            image.pack()
    if output:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(output).resolve()))
    if render:
        scene.render.filepath = str(Path(render).resolve())
        bpy.ops.render.render(write_still=True)
    return scene

class HOUSE_OT_finish(bpy.types.Operator):
    bl_idname = "house.finish_glb"
    bl_label = "住宅3DのGLBを選ぶ"
    filepath: bpy.props.StringProperty(subtype='FILE_PATH')
    filter_glob: bpy.props.StringProperty(default="*.glb", options={'HIDDEN'})
    def execute(self, context):
        try:
            finish(self.filepath)
        except Exception as e:
            self.report({'ERROR'}, str(e))
            return {'CANCELLED'}
        self.report({'INFO'}, "Cyclesの準備ができました。F12で画像を作成できます")
        return {'FINISHED'}
    def invoke(self, context, event):
        context.window_manager.fileselect_add(self)
        return {'RUNNING_MODAL'}

if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if args:
        parser = argparse.ArgumentParser()
        parser.add_argument("--input", required=True)
        parser.add_argument("--output")
        parser.add_argument("--render")
        options = parser.parse_args(args)
        finish(options.input, options.output, options.render)
    else:
        bpy.utils.register_class(HOUSE_OT_finish)
        bpy.ops.house.finish_glb('INVOKE_DEFAULT')
