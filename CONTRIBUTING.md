# Como contribuir com o Previs 3D

O Previs 3D faz parte do [Projeto Lumière](https://anac-borba.github.io/projeto-lumiere/). Correções, ideias e testes são bem-vindos.

## Por onde começar

- As issues marcadas com **good first issue** são pequenas e têm o caminho descrito.
- O [roteiro](https://github.com/anac-borba/Gerador-de-LUT/blob/main/ROADMAP.md) mostra o que está planejado para todo o projeto.
- A ciência de cor fica na biblioteca **cor-cinema**, no repositório [Gerador-de-LUT](https://github.com/anac-borba/Gerador-de-LUT) (`pacote/` em TypeScript e `python/` em Python). As outras ferramentas têm uma cópia dela em `vendor/cor-cinema`; mudanças na biblioteca são feitas lá primeiro.

## Rodar localmente

```
npm ci
npm test          # testes de unidade, ponta a ponta e regressão visual
npm run build     # gera o site em site/
```

Os testes de ponta a ponta usam o Chrome instalado no sistema. Em outro caminho, defina `CHROME_PATH`.

## Regras

- Toda mudança de cálculo vem com teste. Mudanças em conversões de cor precisam continuar batendo com a referência do OpenColorIO em `pacote/validacao/`.
- Mudou a aparência de propósito? Gere a referência visual de novo com `ATUALIZAR_REFERENCIA=1 node --test tests/regressao.test.mjs` e explique no pull request.
- Sem comentários que só repetem o que o código faz.
- Texto da interface em português e inglês (`src/textos.ts`).
- Nada de dados reais de pessoas em issues, testes ou capturas de tela.
- Commits pequenos, com a mensagem dizendo o que muda.

## Versões

O projeto segue o [versionamento semântico](https://semver.org/lang/pt-BR/). Toda mudança visível entra no `CHANGELOG.md`.

## Conduta

Ao participar, você concorda com o [código de conduta](CODE_OF_CONDUCT.md).
