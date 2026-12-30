<h1 align="center">Private Dashboard</h1>

<p align="center">Painel administrativo para tópicos e aparelhos do Private Topic</p>

<p align="center">
  <a href="docs/operacao.md"><img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers-ef6c00?logo=cloudflare&amp;logoColor=white"></a>
  <a href="docs/operacao.md#cloudflare-zero-trust"><img alt="Cloudflare Access" src="https://img.shields.io/badge/Cloudflare-Access-2563eb?logo=cloudflare&amp;logoColor=white"></a>
  <a href="src/Console.tsx"><img alt="React com TypeScript" src="https://img.shields.io/badge/React-TypeScript-2456dc?logo=react&amp;logoColor=white"></a>
  <a href="tests"><img alt="Testes com Node e Chromium" src="https://img.shields.io/badge/Testes-Node%20%2B%20Chromium-13775a"></a>
  <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/badge/Licen%C3%A7a-MIT-475569"></a>
</p>

## Instalar na sua conta

Também disponível como [imagem Docker opcional com GHCR](docs/docker.md).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Malnati/private-dashboard)

[Configure o Access e o provedor](docs/template.md) antes de publicar. O botão pressupõe que a API `private-topic-api` exista na mesma conta. Para a instalação atual, use os [comandos da Aneety](docs/template.md#atualizar-a-aneety).

## Instância da Aneety

<p align="center">
  <a href="https://private-dashboard.aneety.com/">
    <img src="docs/imagens/qr-painel.svg" alt="QR Code do Private Dashboard"><br>
    <strong>Abrir painel</strong>
  </a>
</p>

<p align="center">
  <a href="https://private-subscriber.aneety.com/?provider=https://private-topic.aneety.com/">
    <img src="docs/imagens/qr-provedor.svg" width="180" alt="QR Code para configurar private-topic.aneety.com no Private Subscriber"><br>
    <strong>Configurar o Private Topic no Private Subscriber</strong>
  </a>
</p>

<p align="center">
  <a href="docs/uso.md">Guia do administrador</a> ·
  <a href="docs/operacao.md">Implantação e segurança</a>
</p>

[![Visão geral dos tópicos e aparelhos com dados fictícios](docs/imagens/visao-geral.png)](docs/imagens/visao-geral.png)

O [Cloudflare Access](docs/operacao.md#cloudflare-zero-trust) protege todo o domínio. A identificação no Access abre diretamente a visão geral do painel. A sessão dura até 24 horas.

## O que o administrador pode fazer

| Tela | Ações |
| --- | --- |
| **Visão geral** | Conferir tópicos ativos, publicadores autorizados, aparelhos e aprovações pendentes. |
| **Provedores** | [Cadastrar](docs/uso.md#cadastrar-um-provedor), [editar ou excluir provedores](docs/uso.md#editar-ou-excluir-um-provedor) e compartilhar o link ou o QR Code de cada PWA. |
| **Tópicos** | Identificar o provedor, buscar, cadastrar, editar, desativar e reativar. Definir validade, leitura única e IDs autorizados sem novo deploy. |
| **Aparelhos** | Gerar convites com QR Code, aprovar vínculos, testar a entrega, consultar a confirmação de leitura e revogar aparelhos. |

O [Private Topic](https://github.com/Malnati/private-topic) é o provedor padrão. O painel usa um **Service Binding** para esse servidor e HTTPS para os demais. O Worker valida o Cloudflare Access a cada requisição. O QR Code público configura o provedor no PWA. A vinculação do aparelho ainda exige convite e aprovação.

## Desenvolvimento

Use Node.js 22.19 ou superior e Chromium. Execute na raiz do repositório.

```bash
npm ci --silent
npm test --silent
npm run build --silent
CHROMIUM=/usr/bin/chromium npm run test:ui --silent
```

Os testes usam tokens assinados com chaves temporárias e simulam o serviço de chaves do Access e o provedor. Os testes de interface usam Chromium com respostas locais. As imagens de exemplo são geradas com dados fictícios. Nenhuma credencial da Cloudflare é necessária para testar.

## Personalização

Defina o título em `PANEL_TITLE` e ajuste as cores em [style.css](src/style.css). O painel usa uma identificação neutra e fontes hospedadas localmente. Consulte o [guia de operação](docs/operacao.md) para configurar os secrets e publicar.

A interface foi adaptada do [painel administrativo de Notifications](https://github.com/Malnati/notifications/tree/4f34e8b49a04cd143d287208fdfd9dc446582177/src/frontend). O repositório contém apenas o painel, seu Worker e os arquivos necessários para operação e testes.

## Comunidade

Conheça a comunidade na [mensagem de boas-vindas](https://github.com/Malnati/private-dashboard/discussions/17). Use o [GitHub Discussions](https://github.com/Malnati/private-dashboard/discussions) para [tirar dúvidas](https://github.com/Malnati/private-dashboard/discussions/categories/q-a) ou [debater ideias](https://github.com/Malnati/private-dashboard/discussions/categories/ideas).

Consulte o [guia de suporte](SUPPORT.md) e a [declaração de acessibilidade](ACCESSIBILITY.md). Se uma barreira dificultar uma tarefa, [relate o problema](https://github.com/Malnati/private-dashboard/issues/new?template=acessibilidade.yml).

Para propor mudanças, leia [como contribuir](CONTRIBUTING.md) e o [código de conduta](CODE_OF_CONDUCT.md).

**Suspeita de vulnerabilidade?** Siga a [política de segurança](SECURITY.md) antes de abrir uma issue.
