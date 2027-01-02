# Mudanças

Todas as versões do projeto, da mais nova para a mais antiga.

## 2.8.1 — 2027-01-02

- Os controles da câmera não mostram mais uma barra de rolagem clara em janelas de largura média.

## 2.8.0 — 2027-01-01

- **Encenação.** Cômodo com as medidas reais, trilho, dolly e grua com percurso e altura, movimento de câmera com vários pontos e atores que andam durante o plano.
- **Foco.** Abertura e distância de foco da lente escolhida, com a profundidade de campo em metros e o desfoque na imagem.
- **Diálogo.** O eixo entre dois atores aparece na cena, e um aviso mostra quando a câmera cruza a linha dos 180°. A cobertura inteira (geral, dois por cima do ombro e dois closes) é montada de uma vez.
- **Modelos .glb** seus na cena, guardados no navegador.
- **Celular como visor.** Num celular, a câmera virtual gira com o aparelho.
- Som no Animatic, uma trilha por projeto, também no vídeo baixado.
- Um passeio curto pela ferramenta na primeira visita, e de novo no botão "?".

## 2.7.0 — 2027-01-01

- **Animatic.** Toca os planos salvos em sequência, cada um com a sua duração e o seu movimento de câmera, e baixa o resultado em vídeo.
- **Refazer um plano que já existe.** O quadro estudado no Analisador chega ao lado do set, com a lente estimada e a proporção já ajustadas na câmera. Desfazer volta à cena de antes.
- Correção: um plano com movimento era salvo na posição em que a câmera estava na hora, e não no começo do movimento.
- Correção: o site guardado para uso sem internet agora se renova com qualquer arquivo que mude, não só com o código.
- O Animatic e o quadro que vem do Analisador agora são testados também no Firefox e no WebKit, o motor do Safari.

## 2.6.0 — 2027-01-01

- Desfazer e refazer, com botão e com teclado (Ctrl ou ⌘ + Z), para tudo o que muda na cena: itens, câmera, luz, sol, movimento e quadro de referência.
- Duplicar o item escolhido (Ctrl ou ⌘ + D), remover com a tecla Delete e começar com a cena vazia.
- Remover um plano do storyboard pede confirmação.
- Quem recebe o link da ferramenta no LinkedIn ou no WhatsApp vê uma imagem dela.
- Exportação em USD (`.usda`), com o set, os atores, as luzes e uma câmera por plano, na mesma sequência do `.otio`. Abre no Blender, no Houdini, no Maya e no Unreal. A força das luzes é calculada: uma parede branca renderizada no Blender recebeu dos refletores a claridade da página, com 2% de diferença. O sol segue a norma do USD, que o Blender lê quatro vezes mais forte e com o dobro do tamanho. O add-on ganhou uma importação de USD que acerta isso e a luz ambiente.
- Os controles da câmera viraram réguas que giram como o anel de uma lente, com inércia, limite e parada suave. A focal usa escala de lente, e, com lente fixa, a régua mostra só as focais da série. Teclado e leitor de tela continuam funcionando.
- Correção: os dados do plano passavam por cima da imagem e saíam do quadro. Agora ficam em uma linha embaixo dela.
- Correção: “Trocar vistas” deixava o set preso no tamanho da miniatura, atrás da câmera.
- Correção: em navegador sem suporte a 3D, a tela ficava preta. Agora há um aviso, e o resto da ferramenta continua funcionando.
- A cena de exemplo agora é o laboratório de *Metrópolis* (1927), com a foto de cena ao lado do set.
- Quadro de referência: uma imagem de filme ao lado do set, ou por cima dele, para ajustar a câmera. Novas formas: cilindro deitado e esfera suspensa, também no add-on do Blender. Nova proporção de tela: 1,37:1.
- Add-on do Blender 2.5.0: os atores chegam com o corpo, a pose, a roupa e a pele da Previs, no lugar dos cilindros, e a mesa, a cadeira e a luminária chegam com a forma certa.
- Novo visual, inspirado no visor de uma câmera de cinema: a imagem ocupa a tela, e os dados técnicos ficam no topo. A fonte agora é a Archivo, servida pelo próprio site.
- Atores com corpo humano no lugar dos cilindros: dois corpos, em pé, sentados ou andando, com cor de roupa e de pele. Vêm do MakeHuman (CC0), e `scripts/gerar-atores.py` refaz o arquivo.
- Objetos novos: mesa, mesa posta, cadeira e luminária pendente.
- A leitura do plano considera a altura da cabeça de quem está sentado.
- Os quadros salvos no projeto têm 960 px de largura, em vez de 480.

## 2.5.0 — 2026-12-25

- Vários projetos: cada projeto fica guardado no navegador, e a [central](https://anac-borba.github.io/Gerador-de-LUT/projetos.html) abre, duplica e exclui qualquer um deles. “Novo projeto” não apaga mais o anterior.
- Correção: com o armazenamento do navegador cheio, o projeto deixava de ser salvo sem aviso. Agora ele passa para o IndexedDB, que tem muito mais espaço, e, se nem isso funcionar, a ferramenta avisa.
- Correção: a cena agora pertence ao projeto. Antes, abrir outro projeto mostrava a cena do anterior.
- **Segurança:** nomes e imagens de um arquivo `.lumiere` iam para a página sem tratamento, e um projeto preparado por outra pessoa podia rodar código nela. Agora todo texto do projeto é tratado, só imagens embutidas são aceitas e a página recusa scripts de fora. Um teste abre um projeto hostil a cada mudança.
- Correção: mover a câmera e salvar um plano logo depois podia apagar o plano, porque a cena era gravada com uma cópia antiga do projeto.
- Uma cena salva com itens inválidos não impede mais a página de abrir.
- Biblioteca Cor Cinema atualizada: um EXR cortado não congela mais a página, e o código de tempo em 23,976 e 29,97 quadros por segundo conta quadros inteiros.
- Um projeto salvo que não pode ser lido é guardado numa cópia em vez de apagado.
- Acessibilidade: a página passa no axe (WCAG 2.1 AA) no celular e no computador, no claro e no escuro, e o CI barra qualquer problema novo.
- Correção: no celular, a página rolava 40px para o lado por causa da barra do storyboard.

## 2.4.0 — 2026-12-23

- Visual novo em preto, branco e cinza, igual nas quatro ferramentas, no caderno e na página do projeto.
- Barra do topo mais compacta no celular.
- O campo do nome mostra "Dar nome ao projeto" enquanto o projeto não tem nome.

## 2.3.0 — 2026-12-23

- Planta de luz, razão de contraste e diagrama.
- Lista de planos e ordem de filmagem.

## 2.2.0 — 2026-12-23

- Lugares nórdicos, horário de verão europeu e resumo do dia com o tipo de noite.
- Atalhos para o meio-dia solar e o fim de tarde.

## 2.0.0 — 2026-12-23

- Catálogo de câmeras de cinema (ARRI, Sony, RED, Blackmagic, Panasonic) e jogos de lentes reais, inclusive anamórficas 2x; a focal pula para as distâncias que existem no jogo escolhido.
- Luz do sol pela data, hora e lugar, com hora dourada e hora azul; posição conferida com o pysolar (erro abaixo de 0,5°).
- Movimento de câmera entre dois pontos marcados, com prévia animada e salvo junto com o plano.
- Storyboard em PDF, gerado no navegador.
- Os planos vão para o projeto Lumière e aparecem nas outras ferramentas; a cena também fica salva no arquivo .lumiere.
- Three.js empacotado com o app (funciona offline), interface em português e inglês, modo claro e escuro.
- Código em TypeScript; teste de ponta a ponta no navegador.

## 1.0.0 — 22/12/2026

Primeira versão estável.

- Cena 3D com câmera de lente e sensor reais, e o enquadramento exato na proporção escolhida.
- Tipos de plano, altura e distância da câmera.
- Exportação de storyboard em PNG.
