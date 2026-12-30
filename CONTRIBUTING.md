# Como contribuir com o Private Dashboard

Comece pelo [código de conduta](CODE_OF_CONDUCT.md). Para discutir uma ideia antes de implementar, use [Ideias](https://github.com/Malnati/private-dashboard/discussions/categories/ideas). Para uma correção ou proposta definida, pesquise nas [issues](https://github.com/Malnati/private-dashboard/issues) e descreva a mudança desejada ou o erro com um exemplo mínimo. Se houver risco de exposição de dados ou acesso indevido, siga a [política de segurança](SECURITY.md).

## Preparar e testar

Crie uma branch a partir de `main` no seu fork ou no repositório, se tiver permissão. Execute os comandos na raiz do projeto.

Use Node.js 22.19 ou superior, npm e Chromium. Ajuste `CHROMIUM` ao caminho do executável. A suíte simula o Access e os provedores com chaves temporárias.

```sh
npm ci
npm test
npm run build
CHROMIUM=/usr/bin/chromium npm run test:ui
```

Para alterações de permissão, teste também a recusa de acesso. Na interface, confira a seleção de provedor e o cancelamento de ações como revogar um aparelho. Use dados fictícios nas imagens. Consulte também o [guia de operação](docs/operacao.md).

## Enviar a mudança

1. Mantenha o pull request focado em um problema. Para corrigir um erro, adicione um teste que o reproduza e mostre que passa com a correção.
2. Atualize os exemplos afetados. Para mudanças visíveis, siga as [verificações de acessibilidade](ACCESSIBILITY.md) e descreva o resultado em texto.
3. Revise o diff e remova dados reais, inclusive de capturas e logs. Não é preciso publicar uma versão nem usar credenciais de produção.
4. Abra o pull request para `main`, explique o impacto e informe os comandos executados, os resultados e o que ficou sem teste. Para alterações só de documentação, verifique os links e a precisão das instruções.
