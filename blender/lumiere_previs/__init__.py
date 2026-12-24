bl_info = {
    "name": "Lumière Previs",
    "author": "Ana Clara Alcântara",
    "version": (2, 4, 0),
    "blender": (3, 6, 0),
    "location": "Arquivo > Importar > Projeto Lumière (.lumiere)",
    "description": "Importa a cena da Previs 3D do Projeto Lumière: câmeras de cada plano com lente e sensor, movimentos, atores, objetos e a planta de luz",
    "doc_url": "https://anac-borba.github.io/projeto-lumiere/",
    "category": "Import-Export",
}

import json
import math

import bpy
from bpy.props import BoolProperty, FloatProperty, StringProperty
from bpy_extras.io_utils import ImportHelper
from mathutils import Matrix, Vector

FPS = 24
DE_THREE = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))


def para_blender(x, y, z):
    return Vector((x, -z, y))


def rotacao_three(pan, tilt, roll):
    ry = Matrix.Rotation(math.radians(pan), 3, 'Y')
    rx = Matrix.Rotation(math.radians(tilt), 3, 'X')
    rz = Matrix.Rotation(math.radians(roll), 3, 'Z')
    return DE_THREE @ (ry @ rx @ rz)


def kelvin_para_rgb(k):
    t = max(1000, min(40000, k)) / 100
    r = 255 if t <= 66 else 329.698727446 * (t - 60) ** -0.1332047592
    g = 99.4708025861 * math.log(t) - 161.1195681661 if t <= 66 else 288.1221695283 * (t - 60) ** -0.0755148492
    b = 255 if t >= 66 else (0 if t <= 19 else 138.5177312231 * math.log(t - 10) - 305.0447927307)
    return tuple(max(0.0, min(255.0, v)) / 255 for v in (r, g, b))


def material(nome, cor):
    m = bpy.data.materials.get(nome) or bpy.data.materials.new(nome)
    m.diffuse_color = (*cor, 1)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*cor, 1)
        bsdf.inputs['Roughness'].default_value = 0.7
    return m


def hex_para_rgb(h, padrao=(0.6, 0.6, 0.6)):
    try:
        h = h.lstrip('#')
        return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    except Exception:
        return padrao


def mirar(obj, alvo):
    direcao = alvo - obj.location
    if direcao.length > 1e-6:
        obj.rotation_euler = direcao.to_track_quat('-Z', 'Y').to_euler()


def criar_ator(item, colecao):
    altura = item.get('altura', 1.7)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.2, depth=altura - 0.25, location=(0, 0, (altura - 0.25) / 2))
    corpo = bpy.context.active_object
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.12, location=(0, 0.04, altura - 0.12))
    cabeca = bpy.context.active_object
    nariz = bpy.data.objects.new(f"{item.get('nome', 'Ator')} · frente", None)
    nariz.empty_display_type = 'SINGLE_ARROW'
    nariz.empty_display_size = 0.35
    nariz.location = (0, 0, altura - 0.12)
    nariz.rotation_euler = (math.radians(-90), 0, 0)
    for o in (corpo, cabeca):
        o.data.materials.append(material(f"Lumière · {item.get('nome', 'Ator')}", hex_para_rgb(item.get('cor', '#c9a27a'))))
    raiz = bpy.data.objects.new(item.get('nome', 'Ator'), None)
    raiz.empty_display_type = 'PLAIN_AXES'
    for o in (corpo, cabeca, nariz):
        for c in o.users_collection:
            c.objects.unlink(o)
        colecao.objects.link(o)
        o.parent = raiz
    colecao.objects.link(raiz)
    raiz.location = para_blender(item['x'], 0, item['z'])
    raiz.rotation_euler = (0, 0, math.radians(item.get('rot', 0)))
    return raiz


def criar_objeto(item, colecao):
    w, d, h = item.get('largura', 1), item.get('profundidade', 1), item.get('altura', 1)
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object
    for c in o.users_collection:
        c.objects.unlink(o)
    colecao.objects.link(o)
    o.name = item.get('nome', 'Objeto')
    o.scale = (w, d, h)
    o.location = para_blender(item['x'], h / 2, item['z'])
    o.rotation_euler = (0, 0, math.radians(item.get('rot', 0)))
    o.data.materials.append(material(f"Lumière · {o.name}", hex_para_rgb(item.get('cor', '#8a8a8a'))))
    return o


def criar_luz(item, colecao, escala_watts):
    dados = bpy.data.lights.new(item.get('nome', 'Luz'), 'SPOT')
    dados.energy = item.get('intensidade', 1) * escala_watts
    dados.color = kelvin_para_rgb(item.get('kelvin', 3200))
    dados.spot_size = math.radians(item.get('abertura', 40))
    difusa = bool(item.get('difusa'))
    dados.spot_blend = 0.9 if difusa else 0.3
    dados.shadow_soft_size = 0.6 if difusa else 0.05
    o = bpy.data.objects.new(item.get('nome', 'Luz'), dados)
    colecao.objects.link(o)
    o.location = para_blender(item['x'], item.get('altura', 2), item['z'])
    if item.get('mira'):
        mirar(o, para_blender(*item['mira']))
    else:
        rot = math.radians(item.get('rot', 0))
        mirar(o, para_blender(item['x'] - math.sin(rot) * 3.4, 1.1, item['z'] - math.cos(rot) * 3.4))
    o['lumiere_funcao'] = item.get('funcao', '')
    o['lumiere_kelvin'] = item.get('kelvin', 3200)
    return o


def criar_camera(plano, indice, colecao):
    dados = bpy.data.cameras.new(plano.get('nome', f'Plano {indice + 1}'))
    dados.lens = plano.get('focal', 35)
    sensor = plano.get('sensor') or {'largura': 36, 'altura': 24}
    dados.sensor_fit = 'HORIZONTAL'
    dados.sensor_width = sensor['largura']
    dados.sensor_height = sensor['altura']
    o = bpy.data.objects.new(f"{indice + 1:02d} · {plano.get('nome', 'Plano')}", dados)
    colecao.objects.link(o)
    pan, tilt, roll = plano.get('rotacao') or (0, 0, 0)
    o.location = para_blender(*(plano.get('posicao') or (0, 1.6, 5)))
    o.rotation_euler = rotacao_three(pan, tilt, roll).to_euler()
    for chave in ('lente', 'anamorfico', 'tipo', 'sujeito', 'notas', 'escala'):
        if plano.get(chave) not in (None, ''):
            o[f'lumiere_{chave}'] = plano[chave]
    return o


def importar(caminho, ctx, criar_marcadores=True, escala_watts=250.0):
    projeto = json.loads(open(caminho, encoding='utf-8').read())
    if projeto.get('formato') not in (None, 'lumiere') and 'planos' not in projeto:
        raise ValueError('O arquivo não é um projeto Lumière.')
    cena = ctx.scene
    colecao = bpy.data.collections.new(f"Lumière · {projeto.get('titulo', 'Projeto')}")
    cena.collection.children.link(colecao)
    grupos = {}
    for nome in ('Câmeras', 'Elenco', 'Cenário', 'Luz'):
        grupos[nome] = bpy.data.collections.new(nome)
        colecao.children.link(grupos[nome])
    previs = (projeto.get('extras') or {}).get('previs') or {}
    for item in previs.get('itens', []):
        if item.get('tipo') == 'ator':
            criar_ator(item, grupos['Elenco'])
        elif item.get('tipo') == 'objeto':
            criar_objeto(item, grupos['Cenário'])
        elif item.get('tipo') == 'luz':
            criar_luz(item, grupos['Luz'], escala_watts)
    planos = projeto.get('planos', [])
    cena.render.fps = FPS
    quadro = 1
    cameras = []
    for i, plano in enumerate(planos):
        cam = criar_camera(plano, i, grupos['Câmeras'])
        cameras.append(cam)
        mov = plano.get('movimento')
        duracao = (mov or {}).get('duracao') or 3
        n = max(1, round(duracao * FPS))
        if mov:
            cam.keyframe_insert('location', frame=quadro)
            cam.keyframe_insert('rotation_euler', frame=quadro)
            cam.data.keyframe_insert('lens', frame=quadro)
            cam.location = para_blender(*mov['posicao'])
            cam.rotation_euler = rotacao_three(*mov['rotacao']).to_euler()
            if mov.get('focal'):
                cam.data.lens = mov['focal']
            fim = quadro + n - 1
            cam.keyframe_insert('location', frame=fim)
            cam.keyframe_insert('rotation_euler', frame=fim)
            cam.data.keyframe_insert('lens', frame=fim)
        if criar_marcadores:
            m = cena.timeline_markers.new(cam.name, frame=quadro)
            m.camera = cam
        quadro += n
    if cameras:
        cena.camera = cameras[0]
        cena.frame_start, cena.frame_end = 1, quadro - 1
        proporcao = planos[0].get('proporcao')
        if proporcao:
            cena.render.resolution_x = 1920
            cena.render.resolution_y = round(1920 / proporcao)
    return {'planos': len(cameras), 'itens': len(previs.get('itens', []))}


class ImportarLumiere(bpy.types.Operator, ImportHelper):
    """Importa um projeto .lumiere da Previs 3D"""
    bl_idname = 'import_scene.lumiere'
    bl_label = 'Importar projeto Lumière'
    bl_options = {'REGISTER', 'UNDO'}
    filename_ext = '.lumiere'
    filter_glob: StringProperty(default='*.lumiere;*.json', options={'HIDDEN'})
    criar_marcadores: BoolProperty(name='Marcadores de corte', description='Cria marcadores na linha do tempo que trocam a câmera a cada plano', default=True)
    escala_watts: FloatProperty(name='Watts por unidade', description='Potência no Blender para cada unidade de intensidade da Previs', default=250.0, min=1.0)

    def execute(self, context):
        try:
            r = importar(self.filepath, context, self.criar_marcadores, self.escala_watts)
        except (OSError, ValueError, KeyError) as e:
            self.report({'ERROR'}, str(e))
            return {'CANCELLED'}
        self.report({'INFO'}, f"{r['planos']} planos e {r['itens']} itens importados")
        return {'FINISHED'}


def menu(self, context):
    self.layout.operator(ImportarLumiere.bl_idname, text='Projeto Lumière (.lumiere)')


def register():
    bpy.utils.register_class(ImportarLumiere)
    bpy.types.TOPBAR_MT_file_import.append(menu)


def unregister():
    bpy.types.TOPBAR_MT_file_import.remove(menu)
    bpy.utils.unregister_class(ImportarLumiere)
