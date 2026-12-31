import json, math, sys, os
from pathlib import Path
import bpy

aqui = Path(__file__).resolve().parent
sys.path.insert(0, str(aqui.parent))
import lumiere_previs as addon

original = aqui.parent.parent / 'atores' / 'atores.bin'
empacotado = aqui.parent / 'lumiere_previs' / 'atores.bin'
if not empacotado.exists():
    empacotado.write_bytes(original.read_bytes())

addon.register()
bpy.ops.wm.read_factory_settings(use_empty=True)
r = bpy.ops.import_scene.lumiere(filepath=str(aqui / 'projeto.lumiere'))
assert r == {'FINISHED'}, r

cena = bpy.context.scene
cams = sorted([o for o in cena.objects if o.type == 'CAMERA'], key=lambda o: o.name)
luzes = {o.name: o for o in cena.objects if o.type == 'LIGHT'}
falhas = []
def conferir(cond, msg):
    if not cond: falhas.append(msg)

conferir(len(cams) == 2, f'câmeras: {len(cams)}')
conferir(abs(cams[0].data.lens - 50) < 1e-6, 'lente do plano 1')
conferir(abs(cams[0].data.sensor_width - 27.99) < 1e-6, 'sensor')
conferir((cams[0].location - __import__('mathutils').Vector((0, -4, 1.6))).length < 1e-6, f'posição da câmera 1: {tuple(cams[0].location)}')
frente = cams[0].matrix_world.to_3x3() @ __import__('mathutils').Vector((0, 0, -1))
conferir(frente.y > 0.99, f'câmera 1 deve olhar para +Y do Blender (para a cena): {tuple(frente)}')
frente2 = cams[1].matrix_world.to_3x3() @ __import__('mathutils').Vector((0, 0, -1))
conferir(frente2.x < -0.99, f'câmera 2 com pan de 90° deve olhar para -X: {tuple(frente2)}')
conferir(len(luzes) == 3, f'luzes: {list(luzes)}')
p = luzes['Principal']
alvo = __import__('mathutils').Vector((0, 0, 1.63))
mira = (p.matrix_world.to_3x3() @ __import__('mathutils').Vector((0, 0, -1))).normalized()
conferir(mira.dot((alvo - p.location).normalized()) > 0.999, 'luz principal mirando o rosto')
conferir(p.data.color[2] < 0.75 and abs(p.data.color[0] - 1) < 1e-6, f'cor 3200 K: {tuple(p.data.color)}')
conferir(abs(p.data.energy - 750) < 1e-6, 'potência')
conferir(luzes['Janela'].data.spot_blend > 0.8, 'janela difusa')
conferir(len(cena.timeline_markers) == 2 and cena.timeline_markers[1].frame == 73, f'marcadores: {[m.frame for m in cena.timeline_markers]}')
conferir(cena.frame_end == 72 + 48, f'fim da cena: {cena.frame_end}')
cena.frame_set(cena.frame_end)
conferir(abs(cams[1].data.lens - 100) < 1e-6, f'lente animada até 100 mm: {cams[1].data.lens}')
conferir(abs(cams[1].location.x - 2) < 1e-6, 'movimento da câmera 2')
conferir(cena.render.resolution_y == round(1920 / 1.85), 'proporção')

itens = json.loads((aqui / 'projeto.lumiere').read_text(encoding='utf-8'))['extras']['previs']['itens']
bpy.context.view_layer.update()
def limites(o):
    v = [o.matrix_world @ p.co for p in o.data.vertices]
    return [(min(p[k] for p in v), max(p[k] for p in v)) for k in range(3)]
for item in (i for i in itens if i['tipo'] == 'ator'):
    o = cena.objects[item['nome']]
    baixo, alto = limites(o)[2]
    conferir(o.type == 'MESH' and len(o.data.polygons) > 10000, f"{item['nome']} deve ter corpo humano")
    conferir(abs(baixo) < 0.01 and abs(alto - item['altura']) < 0.02, f"altura de {item['nome']}: {baixo} a {alto}")
elenco = bpy.data.collections.new('Poses')
cena.collection.children.link(elenco)
for corpo in ('feminino', 'masculino'):
    for pose in addon.POSES:
        o = addon.criar_ator({'nome': f'{corpo}-{pose}', 'x': 2, 'z': 1, 'rot': 0, 'altura': 1.7, 'corpo': corpo, 'pose': pose}, elenco)
        bpy.context.view_layer.update()
        alto = limites(o)[2][1]
        conferir(1.2 < alto < 1.45 if pose == 'sentado' else 1.66 < alto < 1.74, f'{corpo}-{pose}: {alto}')
for forma, topo in (('caixa', 0.8), ('mesa', 0.8), ('mesaPosta', 0.98), ('cadeira', 0.8), ('luminaria', 3.8)):
    o = addon.criar_objeto({'nome': forma, 'x': 1, 'z': 2, 'largura': 1, 'profundidade': 0.6, 'altura': 0.8, 'forma': forma}, elenco)
    bpy.context.view_layer.update()
    alto = limites(o)[2][1]
    conferir(abs(alto - topo) < 0.01, f'{forma}: {alto}')
for o in list(elenco.objects):
    bpy.data.objects.remove(o)

if os.environ.get('LUMIERE_RENDER'):
    cena.frame_set(1)
    cena.render.engine = 'CYCLES'
    cena.cycles.samples = 24
    cena.cycles.device = 'CPU'
    cena.cycles.use_denoising = False
    chao = bpy.data.meshes.new('Chão'); chao.from_pydata([(-8, -8, 0), (8, -8, 0), (8, 8, 0), (-8, 8, 0)], [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new('Chão', chao); cena.collection.objects.link(o)
    o.data.materials.append(addon.material('Chão', (0.25, 0.24, 0.22)))
    cena.render.resolution_percentage = 40
    cena.render.filepath = os.environ['LUMIERE_RENDER']
    bpy.ops.render.render(write_still=True)

usd = aqui / 'previs.usda'
if hasattr(bpy.types, 'WM_OT_usd_import') or 'usd_import' in dir(bpy.ops.wm):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon.register() if not hasattr(bpy.types, 'IMPORT_SCENE_OT_lumiere_usd') else None
    conferir(bpy.ops.import_scene.lumiere_usd(filepath=str(usd)) == {'FINISHED'}, 'importar o .usda')
    sol = next(o for o in bpy.data.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
    conferir(abs(sol.data.energy - 6.28319) < 1e-3, f'força do sol: {sol.data.energy}')
    conferir(abs(math.degrees(sol.data.angle) - 0.53) < 1e-3, f'tamanho do sol: {math.degrees(sol.data.angle)}')
    fundo = next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    conferir(abs(fundo.inputs[1].default_value - 0.45) < 1e-6, 'luz ambiente')

addon.unregister()
if falhas:
    print('FALHOU:\n' + '\n'.join(falhas))
    sys.exit(1)
print('add-on do Blender: tudo certo')
