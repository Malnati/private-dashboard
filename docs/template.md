[Private Dashboard](../README.md) / Instalação

# Publicar um painel para outra plataforma

Instale a [API do Private Topic e o leitor](https://github.com/Malnati/private-topic/blob/main/docs/template.md) antes do painel. O dashboard é um terceiro Worker, com seu próprio registro SQLite de provedores. Use a mesma conta da API para o Service Binding `TOPIC`.

## Preparar o Access

1. Reserve um domínio exclusivo, por exemplo `painel.example.org`, em uma zona da sua conta.
2. Em **Zero Trust → Access → Applications**, crie uma aplicação **Self-hosted** para todo o domínio, sem limitar o caminho. Crie uma política **Allow** somente para os administradores e defina a duração da sessão. Evite regras de bypass.
3. Copie o domínio da equipe e o **Application Audience (AUD) Tag** dessa aplicação. Confira as [regras de segurança](operacao.md#cloudflare-zero-trust).

## Configurar o Worker

| Campo | Valor |
| --- | --- |
| `PANEL_TITLE` | Título do painel e da aba |
| `PROVIDER_NAME` | Nome do provedor padrão, com até 64 caracteres |
| `TOPIC_ORIGIN` | Origem HTTPS da API, por exemplo `https://api.example.org` |
| `READER_ORIGIN` | Origem HTTPS do PWA definida na API, por exemplo `https://caixa.example.org` |
| `ACCESS_TEAM_DOMAIN` | Domínio da equipe, como `minha-equipe.cloudflareaccess.com` |
| `ACCESS_AUD` | AUD de 64 dígitos hexadecimais da aplicação |
| `ADMIN_TOKEN` | Secret idêntico ao da API. Recupere-o no gerenciador de segredos usado na instalação |

Use três origens HTTPS distintas, sem caminhos. O painel monta os links e QR Codes com os dois endereços configurados. O destino administrativo é o Worker de `services[0].service`. Confira se ele corresponde à API anunciada. Preserve a entrada padrão do serviço e mantenha `PUBLISHERS` e `VAPID_KEYS` apenas na API.

### Pelo botão

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Malnati/private-dashboard)

O botão pressupõe que o Worker `private-topic-api` já existe. Para outro nome de serviço, use a linha de comando abaixo. Escolha a conta, substitua os exemplos pelas variáveis da tabela e forneça `ADMIN_TOKEN` como **Secret**. O deploy inclui o painel e o Durable Object `ProviderRegistry`. O Access e o domínio são configurados separadamente.

Em **Workers & Pages → seu painel → Settings → Domains & Routes**, associe o domínio protegido pelo Access como **Custom Domain**. O template mantém `workers.dev` e URLs de prévia desativados. Sem domínio associado, o Worker não tem endereço público. Confira as variáveis e o nome do serviço na cópia do GitHub antes de atualizar o painel.

### Pela linha de comando

Na sua cópia, edite [wrangler.jsonc](../wrangler.jsonc). Defina `name`, as seis variáveis públicas de `vars`, o nome da API em `services[0].service` e, na raiz, o domínio já protegido pelo Access.

```json
"routes": [{ "pattern": "painel.example.org", "custom_domain": true }]
```

Use Node.js 22.19 ou superior. O Wrangler solicita o token de forma interativa no último comando. Não coloque o valor em `vars`, argumentos, arquivos públicos ou variáveis `VITE_*`.

```bash
npm ci
npx wrangler login
npx wrangler whoami
npm test
npm run deploy -- --dry-run
npm run deploy
npx wrangler secret put ADMIN_TOKEN
```

## Conferir a instalação

Em uma janela privativa, confirme que a raiz e `/api/config` exigem identificação. Entre com uma conta autorizada, confira tópicos e aparelhos e abra **Provedores**. O link do provedor deve apontar para o PWA configurado e informar a origem da API no parâmetro `provider`. Confira a saída da sessão e o [diagnóstico](operacao.md#diagnóstico). Para ajustar o visual, edite [style.css](../src/style.css) e valide com `npm run test:ui`.

## Atualizar a Aneety

A [configuração da Aneety](../wrangler.aneety.jsonc) conserva nome, domínio, Access, serviço `private-topic`, registro `PROVIDERS`, migração e endereços existentes.

O Workers Builds publica `private-dashboard` a partir da raiz da branch `main`, com `NODE_VERSION=24`. O comando de build é `npm test && npm run build`. Ele testa o Worker, verifica os tipos e gera `dist` antes de executar `npx wrangler deploy --config wrangler.aneety.jsonc --keep-vars`. O arquivo padrão `wrangler.jsonc` pertence ao template.

Nas outras branches, o Workers Builds executa os mesmos testes e compila a interface. O comando de deploy recebe `--dry-run` para verificar o pacote sem publicar uma URL de prévia nem alterar a produção.

Após o push na `main`, confira em **Workers & Pages → private-dashboard → Builds** se o último build corresponde ao commit da `main` e terminou com sucesso. Um deploy local atualiza **Deployments** e mantém o histórico de **Builds**.

Execute `npm run deploy:aneety -- --dry-run` antes de publicar. Preserve a conta e os secrets existentes. As cópias do template evoluem separadamente. Revise alterações de código e configuração antes de incorporar atualizações.
