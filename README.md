# Previs 3D

*Read in English: [README.en.md](README.en.md)*

Ferramenta de pré-visualização para cinema que roda no navegador. Você monta a cena, posiciona a câmera e vê o enquadramento exato que uma lente e um sensor reais produziriam. Cada plano salvo entra em um storyboard com os dados técnicos.

**[Abrir a ferramenta](https://anac-borba.github.io/Previs-3D/)**

![Tela da Previs 3D](docs/tela.png)

## O que faz

- **Câmera com óptica real.** O campo de visão vem da distância focal e da área útil do sensor (Full Frame, ARRI Alexa 35, Super 35, Micro Quatro Terços, Super 16) recortada na proporção escolhida (2.39:1, 1.85:1, 16:9, 4:3), como acontece na câmera.
- **Tipo de plano automático.** O app encontra o ator mais próximo dentro do quadro, calcula a altura do quadro na distância dele e diz se é close, plano médio, plano americano, plano geral etc.
- **Luz com temperatura de cor.** Refletores com temperatura em Kelvin, intensidade, abertura e sombras.
- **Storyboard.** Salve planos, clique em um para voltar ao enquadramento e exporte a folha em PNG com lente, sensor, altura e inclinação de cada quadro.
- **Projeto.** A cena fica salva no navegador e pode ser exportada e aberta como JSON.

## Como funciona

```mermaid
flowchart LR
  esc["Lente, sensor,<br/>proporção e distância"] --> opt["optica.js<br/>campo de visão e altura do quadro"]
  opt --> cena["Cena 3D<br/>Three.js"]
  cena --> set["Vista do set<br/>pirâmide de visão"]
  cena --> cam["Vista da câmera<br/>tarja e grade de terços"]
  cam --> sb["Storyboard em PNG"]
```

A conta central está em [`optica.js`](optica.js):

- campo de visão: `2 · atan(dimensão do sensor / (2 · focal))`;
- altura do quadro na distância `d`: `2 · d · tan(FOV vertical / 2)`;
- a câmera do canvas enxerga um pouco além da área útil, e a tarja mostra o recorte exato, sem distorcer o campo.

A cena usa Three.js, com duas vistas: o set, com a pirâmide de visão da câmera, e a câmera, com grade de terços e dados no rodapé.

## Rodar localmente

```bash
python3 -m http.server 8000   # abre em http://localhost:8000
npm test                      # testes da parte óptica (Node 22)
```

## Licença

MIT
