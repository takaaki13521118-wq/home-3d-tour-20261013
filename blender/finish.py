"""住宅3Dから書き出したGLBを新しいBlenderシーンに読み込んでCyclesで仕上げます。"""
import bpy
import sys
import argparse
from pathlib import Path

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
    bpy.ops.import_scene.gltf(filepath=str(path))
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 128
    scene.cycles.use_denoising = True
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
    for o in scene.objects:
        if o.type == 'LIGHT':
            if o.data.type == 'SUN':
                o.data.angle = 0.065
            elif o.data.type == 'POINT':
                # The viewer uses artistic values. Use a warm, soft area
                # emitter as an explicit, editable architectural preset.
                o.data.type = 'AREA'
                o.data.energy = max(40, min(260, o.data.energy * 35))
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
    for material in {slot.material for obj in scene.objects if obj.type == 'MESH' for slot in obj.material_slots if slot.material}:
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
    bpy.ops.file.pack_all()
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
