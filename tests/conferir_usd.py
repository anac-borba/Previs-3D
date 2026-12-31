"""Abre com a biblioteca oficial o USD que a página exportou e compara as câmeras com o projeto. Precisa de `pip install usd-core`.

Uso: USD_SAIDA=/tmp/previs.usda node --test tests/e2e.test.mjs && python tests/conferir_usd.py /tmp/previs.usda
"""

import json
import math
import sys

from pxr import Gf, Usd, UsdGeom, UsdLux, UsdShade, UsdValidation

caminho = sys.argv[1]
palco = Usd.Stage.Open(caminho)
projeto = json.load(open(caminho + ".json"))
planos = [p for p in projeto["planos"] if p.get("quadro")]
cameras = {c.GetPrim().GetCustomData()["lumiere"]["plano"]: c for c in map(UsdGeom.Camera, palco.Traverse()) if c}
assert len(cameras) == len(planos), f"{len(cameras)} câmeras para {len(planos)} planos"


def direcao(pan: float, tilt: float) -> Gf.Vec3d:
    a, b = math.radians(pan), math.radians(tilt)
    return Gf.Vec3d(-math.sin(a) * math.cos(b), math.sin(b), -math.cos(a) * math.cos(b))


def perto(a, b, folga, o_que):
    assert all(abs(x - y) <= folga for x, y in zip(a, b, strict=True)), f"{o_que}: {a} e {b}"


for p in planos:
    c, dados = cameras[p["id"]], cameras[p["id"]].GetPrim().GetCustomData()["lumiere"]
    pontas = [(dados["inicio"], p["posicao"], p["rotacao"], p["focal"])]
    if m := p.get("movimento"):
        pontas.append((dados["fim"], m["posicao"], m["rotacao"], m.get("focal", p["focal"])))
        assert dados["fim"] - dados["inicio"] + 1 == round(m["duracao"] * 24)
    for quadro, posicao, (pan, tilt, roll), focal in pontas:
        g = c.GetCamera(quadro)
        perto(g.frustum.position, posicao, 1e-4, "posição")
        perto(g.frustum.ComputeViewDirection(), direcao(pan, tilt), 1e-4, "direção")
        if quadro == dados["inicio"]:
            perto([g.GetFieldOfView(Gf.Camera.FOVHorizontal)], [p["hfov"]], 0.02, "ângulo da lente")

malhas = [UsdGeom.Mesh(x) for x in palco.Traverse() if x.IsA(UsdGeom.Mesh)]
assert malhas and all(UsdShade.MaterialBindingAPI(m).ComputeBoundMaterial()[0] for m in malhas), "malha sem material"
for m in malhas:
    ok, motivo = UsdGeom.Mesh.ValidateTopology(m.GetFaceVertexIndicesAttr().Get(), m.GetFaceVertexCountsAttr().Get(), len(m.GetPointsAttr().Get()))
    assert ok, motivo
luzes = [x for x in palco.Traverse() if x.HasAPI(UsdLux.LightAPI)]
regras = UsdValidation.ValidationContext(UsdValidation.ValidationRegistry().GetOrLoadAllValidators())
problemas = [e.GetMessage() for e in regras.Validate(palco)]
assert not problemas, problemas
print(f"{len(cameras)} câmeras, {len(malhas)} malhas e {len(luzes)} luzes conferidas pela biblioteca do USD")
