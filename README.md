# Previs 3D

[![Testes](https://github.com/anac-borba/Previs-3D/actions/workflows/testes.yml/badge.svg)](https://github.com/anac-borba/Previs-3D/actions/workflows/testes.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-555)

*Read in English: [README.en.md](README.en.md)*

**Situação:** estável e completo. Daqui para a frente, só correções.

Ferramenta de pré-visualização para cinema que roda no navegador. Você monta a cena, posiciona a câmera e vê o enquadramento exato que uma lente e um sensor reais produziriam. Cada plano salvo entra em um storyboard com os dados técnicos.

**[Abrir a ferramenta](https://anac-borba.github.io/Previs-3D/)**

![Tela da Previs 3D](docs/tela.png)


Os projetos das quatro ferramentas ficam na **[central do Lumière](https://anac-borba.github.io/Gerador-de-LUT/projetos.html)**, que junta tudo por plano e gera o dossiê em PDF.

Faz parte do **[Projeto Lumière](https://anac-borba.github.io/projeto-lumiere/)**: as quatro ferramentas compartilham um arquivo de projeto `.lumiere` e a biblioteca de cor [cor-cinema](https://github.com/anac-borba/Gerador-de-LUT/tree/main/pacote). Interface em português e inglês, modo claro e escuro, funciona offline. Código em TypeScript.

## Novo na versão 2.8

- **Encenação.** Cômodo com as medidas reais, trilho, dolly e grua com percurso e altura, movimento de câmera com vários pontos e atores que andam durante o plano.
- **Foco.** Abertura e distância de foco da lente escolhida, com a profundidade de campo em metros e o desfoque na imagem.
- **Diálogo.** O eixo entre dois atores aparece na cena, e um aviso mostra quando a câmera cruza a linha dos 180°. A cobertura inteira (geral, dois por cima do ombro e dois closes) é montada de uma vez.
- **Modelos .glb** seus na cena, guardados no navegador.
- **Celular como visor.** Num celular, a câmera virtual gira com o aparelho.
- Som no Animatic, uma trilha por projeto, também no vídeo baixado.

## Novo na versão 2.7

- **Animatic.** Toca os planos salvos em sequência, cada um com a sua duração e o seu movimento de câmera, e baixa o resultado em vídeo.
- **Refazer um plano que já existe.** O quadro estudado no Analisador chega ao lado do set, com a lente estimada e a proporção já ajustadas na câmera. Desfazer volta à cena de antes.

## Cena em USD

O botão **.usda** exporta o set, os atores, as luzes e uma câmera animada por plano no formato que estúdios usam para passar cenas de um programa a outro (Universal Scene Description). Os planos ficam em sequência na linha do tempo, com a mesma duração do `.otio`.

A cada mudança, a biblioteca oficial do USD abre o arquivo que a página exportou, roda as regras de validação dela e compara posição, direção e ângulo de cada câmera com o projeto (`tests/conferir_usd.py`). No Blender, o enquadramento sai igual ao da página. A força dos refletores também: numa parede branca, a diferença foi de 2%. O sol segue a norma do USD, mas o Blender o lê quatro vezes mais forte e com o dobro do tamanho: a opção "Previs do Lumière em USD", do add-on, já importa certo.

## Add-on do Blender

A pasta `blender/` tem um add-on que importa um projeto `.lumiere` para o Blender (3.6 ou mais novo). Ele cria uma câmera para cada plano, com a mesma lente, o mesmo sensor e o movimento animado, coloca os atores, os objetos e as luzes da planta de luz com a temperatura de cor certa e mirando o mesmo ponto, e põe marcadores na linha do tempo que trocam de câmera a cada plano.

Para instalar, baixe `lumiere-previs-blender.zip` na própria Previs, abra Editar › Preferências › Add-ons › Instalar no Blender e escolha o arquivo. Depois use Arquivo › Importar › Projeto Lumière.

O add-on é testado dentro do Blender de verdade no CI (`blender/testes/testar_no_blender.py`): o teste confere posição e direção das câmeras, lente, sensor, cor e mira das luzes, marcadores e animação.

![Render de teste do add-on](blender/render-de-teste.png)

## Novo na versão 2.3

- Planta de luz: esquemas de três pontos, Rembrandt, janela lateral e abajur com contraluz, montados em volta do ator em foco e mirando o rosto dele.
- Razão de contraste no rosto, calculada pela luz que chega em cada lado, e diagrama de luz visto de cima em .svg e .png.
- Lista de planos em .csv e ordem de filmagem, que junta os planos com a mesma posição de câmera e a mesma luz.

## Novo na versão 2.2

- Luz de verão em latitudes altas: Estocolmo, Uppsala, Fårö e Reykjavík, com o horário de verão europeu ajustado pela data.
- Resumo do dia: nascer, pôr e meio-dia solar, e um aviso quando a noite não escurece de todo, quando há noite branca, sol da meia-noite ou noite polar.
- Atalhos para o meio-dia solar e para o fim de tarde.

## Novo na versão 2.0

- **Câmeras e lentes reais.** Catálogo com ARRI Alexa 35, Mini LF, Sony Venice 2, RED V-Raptor, Blackmagic e outras, e jogos de lentes como ARRI Signature, Cooke S4/i e Zeiss Supreme. A focal pula para as distâncias que existem no jogo, e as anamórficas 2x dobram o campo horizontal.
- **Luz do sol.** Escolha lugar, data e hora: o sol entra na cena na posição certa, com hora dourada e hora azul. A posição foi conferida com o pysolar (erro abaixo de 0,5°).
- **Movimento de câmera.** Marque início e fim, veja a prévia animada e salve o movimento junto com o plano.
- **Storyboard em PDF**, gerado no próprio navegador, com os dados técnicos de cada plano.
- **Projeto Lumière.** Os planos (com o quadro) vão para o projeto e viram referência nas outras ferramentas.

## O que faz

- **Câmera com óptica real.** O campo de visão vem da distância focal e da área útil do sensor (Full Frame, ARRI Alexa 35, Super 35, Micro Quatro Terços, Super 16) recortada na proporção escolhida (2.39:1, 1.85:1, 16:9, 4:3), como acontece na câmera.
- **Tipo de plano automático.** O app encontra o ator mais próximo dentro do quadro, calcula a altura do quadro na distância dele e diz se é close, plano médio, plano americano, plano geral etc.
- **Luz com temperatura de cor.** Refletores com temperatura em Kelvin, intensidade, abertura e sombras.
- **Storyboard.** Salve planos, clique em um para voltar ao enquadramento e exporte a folha em PNG com lente, sensor, altura e inclinação de cada quadro.
- **Projeto.** A cena fica salva no navegador e pode ser exportada e aberta como JSON.

## Como funciona

```mermaid
flowchart LR
  esc["Lente, sensor,<br/>proporção e distância"] --> opt["optica.ts<br/>campo de visão e altura do quadro"]
  opt --> cena["Cena 3D<br/>Three.js"]
  cena --> set["Vista do set<br/>pirâmide de visão"]
  cena --> cam["Vista da câmera<br/>tarja e grade de terços"]
  cam --> sb["Storyboard em PNG"]
```

A conta central está em [`src/optica.ts`](src/optica.ts):

- campo de visão: `2 · atan(dimensão do sensor / (2 · focal))`;
- altura do quadro na distância `d`: `2 · d · tan(FOV vertical / 2)`;
- a câmera do canvas enxerga um pouco além da área útil, e a tarja mostra o recorte exato, sem distorcer o campo.

A cena usa Three.js, com duas vistas: o set, com a pirâmide de visão da câmera, e a câmera, com grade de terços e dados no rodapé.

## Rodar localmente

```bash
npm ci
npm run build && python3 -m http.server 8000 -d site   # abre em http://localhost:8000
npm test                                                # testes, tipos e teste de ponta a ponta no Chrome
```

## Licença

MIT
