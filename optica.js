(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Optica = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  const SENSORES = {
    'Full Frame': [36.0, 24.0],
    'ARRI Alexa 35': [27.99, 19.22],
    'Super 35': [24.89, 18.66],
    'Micro Quatro Terços': [17.3, 13.0],
    'Super 16': [12.52, 7.41],
  };
  const PROPORCOES = { '2.39:1': 2.39, '1.85:1': 1.85, '16:9': 16 / 9, '4:3': 4 / 3 };
  const grau = (rad) => (rad * 180) / Math.PI;

  function areaUtil(sensor, proporcao) {
    const [w, h] = sensor;
    return w / h >= proporcao ? [h * proporcao, h] : [w, w / proporcao];
  }

  function campoDeVisao(focalMm, sensor, proporcao) {
    const [w, h] = areaUtil(sensor, proporcao);
    return {
      horizontal: grau(2 * Math.atan(w / (2 * focalMm))),
      vertical: grau(2 * Math.atan(h / (2 * focalMm))),
      diagonal: grau(2 * Math.atan(Math.hypot(w, h) / (2 * focalMm))),
    };
  }

  function alturaDoQuadro(distanciaM, fovVerticalGraus) {
    return 2 * distanciaM * Math.tan((fovVerticalGraus * Math.PI) / 360);
  }

  const PLANOS = [
    [0.3, 'Plano detalhe'],
    [0.6, 'Close'],
    [0.95, 'Primeiro plano'],
    [1.4, 'Plano médio'],
    [1.9, 'Plano americano'],
    [3.2, 'Plano inteiro'],
    [Infinity, 'Plano geral'],
  ];
  function tipoDePlano(alturaQuadroM) {
    if (!(alturaQuadroM > 0)) return null;
    return PLANOS.find(([limite]) => alturaQuadroM < limite)[1];
  }

  function focalEquivalenteFF(focalMm, sensor, proporcao) {
    const [w] = areaUtil(sensor, proporcao);
    const [wff] = areaUtil(SENSORES['Full Frame'], proporcao);
    return focalMm * (wff / w);
  }

  return { SENSORES, PROPORCOES, areaUtil, campoDeVisao, alturaDoQuadro, tipoDePlano, focalEquivalenteFF };
});
