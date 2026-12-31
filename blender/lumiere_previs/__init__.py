bl_info = {
    "name": "Lumière Previs",
    "author": "Ana Clara Alcântara",
    "version": (2, 6, 0),
    "blender": (3, 6, 0),
    "location": "Arquivo > Importar > Projeto Lumière (.lumiere) ou Previs em USD (.usda)",
    "description": "Importa a cena da Previs 3D do Projeto Lumière: câmeras de cada plano com lente e sensor, movimentos, atores, objetos e a planta de luz",
    "doc_url": "https://anac-borba.github.io/projeto-lumiere/",
    "category": "Import-Export",
}

import json
import math
import re
import struct
from array import array
from pathlib import Path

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


CORES_ATOR = {'calca': '#2b2f36', 'sapato': '#171718', 'cabelo': '#1c1512', 'cabelo2': '#1c1512', 'olho': '#c4beb7', 'iris': '#1d1613'}
PELE = {'feminino': '#b07d63', 'masculino': '#9a6c52'}
POSES = ('pe', 'sentado', 'andando')
modelos = {}


def linear(cor):
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in cor)


def material_hex(nome, cor, rugosidade=0.7):
    m = material(nome, linear(hex_para_rgb(cor)))
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Roughness'].default_value = rugosidade
    return m


def carregar_modelos():
    if modelos:
        return modelos
    dados = (Path(__file__).parent / 'atores.bin').read_bytes()
    n = struct.unpack_from('<I', dados)[0]
    base = 4 + n
    for nome, m in json.loads(dados[4:base]).items():
        vertices, faces, partes = [], [], []
        for parte, (pv, nv, pf, nf) in m['partes'].items():
            v = array('h', dados[base + pv:base + pv + nv * 2])
            t = array('H', dados[base + pf:base + pf + nf * 2])
            inicio = len(vertices)
            vertices += [(v[k] / 20000, -v[k + 2] / 20000, v[k + 1] / 20000) for k in range(0, nv, 3)]
            faces += [(t[k] + inicio, t[k + 1] + inicio, t[k + 2] + inicio) for k in range(0, nf, 3)]
            partes += [parte] * (nf // 3)
        modelos[nome] = {'topo': m['topo'], 'vertices': vertices, 'faces': faces, 'partes': partes}
    return modelos


def criar_ator(item, colecao):
    nome, altura = item.get('nome', 'Ator'), item.get('altura', 1.7)
    corpo = item.get('corpo') if item.get('corpo') in PELE else 'masculino' if altura >= 1.74 else 'feminino'
    pose = item.get('pose') if item.get('pose') in POSES else 'pe'
    modelo = carregar_modelos()[f'{corpo}-{pose}']
    malha = bpy.data.meshes.new(nome)
    malha.from_pydata(modelo['vertices'], [], modelo['faces'])
    indices = {}
    for parte in dict.fromkeys(modelo['partes']):
        cor = item.get('cor', '#c9a27a') if parte == 'camisa' else item.get('pele', PELE[corpo]) if parte == 'pele' else CORES_ATOR[parte]
        proprio = f'Lumière · {nome} · {parte}' if parte in ('camisa', 'pele') else f'Lumière · {parte}'
        indices[parte] = len(malha.materials)
        malha.materials.append(material_hex(proprio, cor, 0.6 if parte == 'pele' else 0.85))
    malha.polygons.foreach_set('material_index', [indices[p] for p in modelo['partes']])
    malha.polygons.foreach_set('use_smooth', [True] * len(malha.polygons))
    malha.update()
    o = bpy.data.objects.new(nome, malha)
    colecao.objects.link(o)
    o.scale = (altura / (1 if pose == 'sentado' else modelo['topo']),) * 3
    o.location = para_blender(item['x'], 0, item['z'])
    o.rotation_euler = (0, 0, math.radians(item.get('rot', 0)))
    o['lumiere_pose'] = pose
    return o


class Malha:
    def __init__(self):
        self.vertices, self.faces, self.materiais, self.suaves = [], [], [], []

    def juntar(self, vertices, faces, material_=0, suave=False):
        inicio = len(self.vertices)
        self.vertices += vertices
        self.faces += [tuple(k + inicio for k in f) for f in faces]
        self.materiais += [material_] * len(faces)
        self.suaves += [suave] * len(faces)

    def caixa(self, w, d, h, x, y, z, material_=0):
        v = [(x + a * w / 2, y + b * d / 2, z + c * h / 2) for c in (-1, 1) for b in (-1, 1) for a in (-1, 1)]
        self.juntar(v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], material_)

    def pes(self, w, d, espessura, topo):
        for a in (-1, 1):
            for b in (-1, 1):
                self.caixa(espessura, espessura, topo, a * (w / 2 - espessura), b * (d / 2 - espessura), topo / 2)

    def torno(self, perfil, x, y, z, material_, lados=32):
        v = [(x + r * math.cos(2 * math.pi * k / lados), y + r * math.sin(2 * math.pi * k / lados), z + h) for r, h in perfil for k in range(lados)]
        f = [(i * lados + k, i * lados + (k + 1) % lados, (i + 1) * lados + (k + 1) % lados, (i + 1) * lados + k) for i in range(len(perfil) - 1) for k in range(lados)]
        self.juntar(v, f, material_, True)


def criar_objeto(item, colecao):
    w, d, h = item.get('largura', 1), item.get('profundidade', 1), item.get('altura', 1)
    nome, forma = item.get('nome', 'Objeto'), item.get('forma', 'caixa')
    m, extras = Malha(), []
    if forma in ('mesa', 'mesaPosta'):
        m.caixa(w, d, 0.05, 0, 0, h - 0.025)
        m.pes(w, d, 0.06, h - 0.05)
        if forma == 'mesaPosta':
            extras = [material_hex('Lumière · louça', '#e4e0d8', 0.35), material_hex('Lumière · vidro', '#cfd6d6', 0.1)]
            bsdf = extras[1].node_tree.nodes.get('Principled BSDF')
            if bsdf:
                bsdf.inputs['Transmission Weight' if 'Transmission Weight' in bsdf.inputs else 'Transmission'].default_value = 1
            for s in (-1, 1):
                m.torno([(0, 0), (0.08, 0), (0.12, 0.018), (0, 0.018)], s * (w / 2 - 0.3), 0, h, 1)
                m.torno([(0.03, 0), (0.03, 0.004), (0.004, 0.008), (0.004, 0.08), (0.03, 0.1), (0.036, 0.14), (0.03, 0.18)], s * (w / 2 - 0.43), d * 0.22, h, 2)
    elif forma == 'cadeira':
        assento = h * 0.485
        m.caixa(w, d, 0.045, 0, 0, assento)
        m.pes(w, d, 0.035, assento)
        m.caixa(w, 0.035, h - assento, 0, -(d / 2 - 0.018), assento + (h - assento) / 2)
    elif forma == 'luminaria':
        m.torno([(w / 2, -w * 0.21), (0.004, w * 0.21), (0.004, 3)], 0, 0, h, 0)
        extras = [material_hex('Lumière · lâmpada', '#ffe3bd')]
        raio = w * 0.12
        m.torno([(raio * math.sin(math.pi * k / 10), -w * 0.1 - raio * math.cos(math.pi * k / 10)) for k in range(11)], 0, 0, h, 1)
    elif forma == 'cilindro':
        r, passos = d / 2, 40
        for x0, x1, raio, mat in [(-w / 2, w / 2, r, 0)] + [(k * w - w * 0.0175, k * w + w * 0.0175, r * 1.08, 1) for k in (-0.36, -0.12, 0.12, 0.36)]:
            anel = [(raio * math.cos(2 * math.pi * k / passos), raio * math.sin(2 * math.pi * k / passos)) for k in range(passos)]
            v = [(x, y, h - r + z) for x in (x0, x1) for y, z in anel]
            m.juntar(v, [(k, (k + 1) % passos, passos + (k + 1) % passos, passos + k) for k in range(passos)], mat, True)
            m.juntar(v, [tuple(reversed(range(passos))), tuple(range(passos, 2 * passos))], mat)
        extras = [material_hex('Lumière · aro', '#9a9a98', 0.3), material_hex('Lumière · base', '#3a3a3a')]
        if h > d + 0.1:
            m.caixa(w * 1.06, d * 1.2, 0.05, 0, 0, h - d - 0.025, 2)
            m.pes(w, d, 0.05, h - d - 0.05)
    elif forma == 'esfera':
        r = w / 2
        m.torno([(r * math.sin(math.pi * k / 24), -r * math.cos(math.pi * k / 24)) for k in range(25)], 0, 0, h, 0)
        m.torno([(w * 0.07, r * 0.9), (w * 0.07, 3)], 0, 0, h, 0)
    else:
        m.caixa(w, d, h, 0, 0, h / 2)
    malha = bpy.data.meshes.new(nome)
    malha.from_pydata(m.vertices, [], m.faces)
    malha.materials.append(material_hex(f'Lumière · {nome}', item.get('cor', '#8a8a8a')))
    for extra in extras:
        malha.materials.append(extra)
    malha.polygons.foreach_set('material_index', m.materiais)
    malha.polygons.foreach_set('use_smooth', m.suaves)
    malha.update()
    o = bpy.data.objects.new(nome, malha)
    colecao.objects.link(o)
    o.location = para_blender(item['x'], 0, item['z'])
    o.rotation_euler = (0, 0, math.radians(item.get('rot', 0)))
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



def luzes_do_usd(texto):
    """O sol e a luz ambiente como estão escritos no .usda da Previs."""
    def bloco(tipo):
        achado = re.search(tipo + r' "[^"]*"\s*\{(.*?)\n\s*\}', texto, re.S)
        return achado and achado.group(1)
    def numero(b, nome):
        return float(re.search(re.escape(nome) + r' = ([-\d.e]+)', b).group(1))
    sol, ambiente = bloco('DistantLight'), bloco('DomeLight')
    cor = ambiente and re.search(r'inputs:color = \(([^)]*)\)', ambiente)
    return {
        'sol': sol and {'forca': numero(sol, 'inputs:intensity'), 'angulo': numero(sol, 'inputs:angle')},
        'ambiente': ambiente and {'forca': numero(ambiente, 'inputs:intensity'), 'cor': tuple(float(v) for v in cor.group(1).split(','))},
    }


def importar_usd(caminho, ctx):
    """
    Importa o .usda e acerta o que o Blender lê diferente da norma: o sol chega quatro vezes mais forte e com o dobro do tamanho.
    Os valores vêm do arquivo, e não de uma divisão, para continuar certo se o Blender mudar.
    """
    texto = Path(caminho).read_text(encoding='utf-8', errors='replace')
    if 'Previs 3D, Projeto Lumière' not in texto[:2000]:
        raise ValueError('Este arquivo não veio da Previs. Use a importação de USD do próprio Blender.')
    antes = set(bpy.data.objects)
    if 'FINISHED' not in bpy.ops.wm.usd_import(filepath=str(caminho)):
        raise ValueError('O Blender não conseguiu abrir este USD.')
    novos = [o for o in bpy.data.objects if o not in antes]
    luzes = luzes_do_usd(texto)
    for o in novos:
        if o.type == 'LIGHT' and o.data.type == 'SUN' and luzes['sol']:
            o.data.energy = luzes['sol']['forca']
            o.data.angle = math.radians(luzes['sol']['angulo'])
    if luzes['ambiente']:
        mundo = bpy.data.worlds.new('Lumière · ambiente')
        mundo.use_nodes = True
        fundo = next(n for n in mundo.node_tree.nodes if n.type == 'BACKGROUND')
        fundo.inputs[0].default_value = (*luzes['ambiente']['cor'], 1)
        fundo.inputs[1].default_value = luzes['ambiente']['forca']
        ctx.scene.world = mundo
    return {'cameras': sum(o.type == 'CAMERA' for o in novos), 'luzes': sum(o.type == 'LIGHT' for o in novos)}


class ImportarPrevisUsd(bpy.types.Operator, ImportHelper):
    """Importa o .usda da Previs 3D com o sol e a luz ambiente na força certa"""
    bl_idname = 'import_scene.lumiere_usd'
    bl_label = 'Importar USD da Previs'
    bl_options = {'REGISTER', 'UNDO'}
    filename_ext = '.usda'
    filter_glob: StringProperty(default='*.usda', options={'HIDDEN'})

    def execute(self, context):
        try:
            r = importar_usd(self.filepath, context)
        except (OSError, ValueError, AttributeError, RuntimeError) as e:
            self.report({'ERROR'}, str(e))
            return {'CANCELLED'}
        self.report({'INFO'}, f"{r['cameras']} câmeras e {r['luzes']} luzes importadas")
        return {'FINISHED'}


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
    self.layout.operator(ImportarPrevisUsd.bl_idname, text='Previs do Lumière em USD (.usda)')


def register():
    bpy.utils.register_class(ImportarLumiere)
    bpy.utils.register_class(ImportarPrevisUsd)
    bpy.types.TOPBAR_MT_file_import.append(menu)


def unregister():
    bpy.types.TOPBAR_MT_file_import.remove(menu)
    bpy.utils.unregister_class(ImportarPrevisUsd)
    bpy.utils.unregister_class(ImportarLumiere)
