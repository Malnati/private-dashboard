[Private Dashboard](../README.md) / Operação

# Implantação e segurança

[Instale o template](template.md) para outra plataforma. Os nomes, o domínio e a duração de sessão descritos a seguir são os da Aneety.

```mermaid
flowchart LR
  A["Navegador"] -->|"HTTPS"| Z["Cloudflare Access"]
  Z -->|"JWT do Access"| B["private-dashboard"]
  B -->|"TOPIC · Service Binding"| C["private-topic"]
  C --> D["Mailbox · SQLite"]
  B --> E["ProviderRegistry · SQLite"]
  E -->|"HTTPS"| F["Servidores independentes"]
```

O endereço público é [private-dashboard.aneety.com](https://private-dashboard.aneety.com). O Worker usa o serviço padrão de `private-topic` na mesma conta. O provedor administra os dados e as permissões. O painel encaminha somente as dez operações permitidas em [worker.js](../src/worker.js). Não há proxy para publicação de mensagens nem para o protocolo do leitor.

## Servidores independentes

O Worker mantém o provedor padrão no binding `TOPIC`. O cadastro de outros servidores fica no Durable Object `ProviderRegistry`, em SQLite com criptografia em repouso da Cloudflare. Cada instalação do painel compartilha o cadastro entre os administradores autorizados pelo Access. Preserve o binding `PROVIDERS`, o nome da classe e a migração `v1` ao atualizar o Worker.

Cada provedor adicional precisa oferecer os mesmos endpoints administrativos do Private Topic e um PWA compatível em outro domínio HTTPS. A configuração pública em `GET /reader.json` deve informar `origin` igual à origem do PWA, `rpId` igual ao seu hostname, um identificador `storage` e o cabeçalho `X-Private-Topic-Server` igual à origem do servidor sem barra final. O PWA deve aceitar o endereço `https://caixa.example.org/?provider=https://topicos.example.org/` pelo navegador e pela câmera. Adapte os domínios à instalação. O cadastro não provisiona um novo PWA nem altera o leitor padrão.

O Worker confere a configuração pública sem enviar a chave ao PWA. Para validar o acesso, consulta `/admin/topics/list` e `/admin/list` por HTTPS no servidor informado. Só use serviços confiáveis e uma chave diferente por provedor. As chamadas recusam redirecionamentos. A lista e os QR Codes contêm apenas dados públicos. O navegador envia o identificador do provedor nas operações posteriores e o Worker recupera a chave correspondente.

Ao atualizar o painel, o registro SQLite recebe uma coluna de revisão. Os cadastros existentes começam na revisão 1 e mantêm os identificadores e as chaves. A edição exige uma nova validação do PWA e do acesso administrativo. A chave armazenada só pode ser reutilizada para a mesma origem do servidor.

O painel confere a revisão antes de salvar, excluir ou encaminhar operações administrativas. Em caso de conflito, cancele a edição, atualize a lista e confira o provedor antes de tentar novamente. A exclusão é local e funciona mesmo quando o servidor está indisponível. Se precisar invalidar a chave no próprio servidor, faça a rotação na origem.

## Cloudflare Zero Trust

Em **Zero Trust → Access → Applications**, mantenha a aplicação **Self-hosted** `private-dashboard` em todo o domínio `private-dashboard.aneety.com`, sem restringir o caminho. A política **Allow** existente seleciona o e-mail do administrador. Gerencie a lista de pessoas no Access. A sessão da aplicação é de 24 horas. Mantenha desativados o bypass de preflight, as URLs de prévia e o subdomínio `workers.dev`.

O Worker processa todas as requisições antes de entregar HTML, recursos estáticos ou API. [A verificação](../src/access.js) usa as chaves públicas da equipe em `/cdn-cgi/access/certs` para conferir a assinatura RS256 de `Cf-Access-Jwt-Assertion`, o emissor, a audiência da aplicação, a validade e a identidade. O Access é o único mecanismo de autenticação do operador. O botão **Sair** abre `/cdn-cgi/access/logout` para encerrar a sessão. O painel nunca devolve as chaves salvas ao navegador.

Ao recriar a aplicação ou trocar de equipe, atualize os dois identificadores públicos em [wrangler.aneety.jsonc](../wrangler.aneety.jsonc) e publique novamente. Mudanças na lista de e-mails são feitas apenas na política do Access. Preserve `assets.run_worker_first: true` e o binding `ASSETS` para manter os arquivos sob a mesma proteção da API.

## Configuração

| Identificador | Local | Função |
| --- | --- | --- |
| `ACCESS_TEAM_DOMAIN` | Variável do painel | Domínio da equipe do Access, sem protocolo ou caminho. |
| `ACCESS_AUD` | Variável do painel | **Application Audience (AUD) Tag** da aplicação, disponível no Zero Trust. |
| `PROVIDER_NAME` | Variável do painel | Identificação pública do provedor padrão. |
| `TOPIC_ORIGIN` e `READER_ORIGIN` | Variáveis do painel | Origens da API e do leitor para links e QR Codes. |
| `PANEL_TITLE` | Variável do painel | Título da interface e da aba do navegador. |
| `ADMIN_TOKEN` | Secret em ambos os Workers | Mesmo valor nos dois serviços. Autoriza somente as operações administrativas. |
| `PUBLISHERS` | Secret do provedor | Lista JSON de credenciais com `id` e `token`. A identidade inicial desta instalação é `principal`. |
| `PROVIDERS` | Durable Object do painel | Cadastro persistente dos provedores adicionais. |
| `TOPIC` | Service Binding do painel | Serviço `private-topic` sem entrada nomeada. |

Use valores aleatórios independentes gerados por um gerenciador de segredos. Para cada chave, use pelo menos 32 bytes aleatórios em hexadecimal ou base64url. O provedor aceita tokens com 32 a 256 caracteres ASCII visíveis, sem espaços. Para cadastrar publicadores, siga o [formato do provedor](https://github.com/Malnati/private-topic/blob/main/docs/devops.md#credenciais). Conceda acesso ao ID no painel. O painel não precisa das chaves de publicação.

Cadastre os secrets no painel da Cloudflare em **Workers & Pages → Worker → Settings → Variables and Secrets**. Confira os valores já existentes antes de alterar a configuração. Mantenha as credenciais fora de arquivos públicos, do Git e de variáveis com prefixo `VITE_`. Use uma credencial da Cloudflare com permissão de deploy exclusivamente no ambiente de operação.

Ao trocar `ADMIN_TOKEN`, atualize os dois Workers na mesma janela de manutenção. A coleção de tópicos e o vínculo dos aparelhos são mantidos pelo provedor.

## Validar e publicar

Confira [wrangler.aneety.jsonc](../wrangler.aneety.jsonc), a conta selecionada, o domínio e o serviço de destino. Use Node.js 22.19 ou superior, um navegador Chromium local e autenticação do Wrangler. O processo de deploy preserva os secrets existentes e publica somente o painel.

```bash
npm ci --silent
npm test --silent
CHROMIUM=/usr/bin/chromium npm run test:ui --silent
npm run deploy:aneety --silent -- --dry-run
npm run deploy:aneety --silent
```

Para recriar as capturas com dados simulados, execute `CAPTURE_DOCS=1 npm run test:ui --silent`. Os testes locais usam uma chave temporária, um serviço de chaves simulado e o runtime Miniflare. Não crie exceções de acesso para testes.

Após publicar, abra uma janela privativa e confirme que tanto a raiz quanto `/api/config` exigem identificação no Access. Entre com a identidade autorizada, confira se a visão geral abre diretamente e valide as duas listas. Selecione **Sair** e confirme que o Access exige identificação ao voltar ao domínio. Se necessário, reative a versão anterior em **Deployments** e confira os vínculos e secrets dessa versão.

## Diagnóstico

| Sintoma | Ação |
| --- | --- |
| O Access recusa a identidade | Confira o e-mail autorizado, a política da aplicação e o domínio. |
| O Worker retorna 403 após a identificação | Confira o domínio da equipe e o AUD da aplicação. Renove a sessão do Access. |
| O Worker retorna 503 | Confira as variáveis, os bindings e a disponibilidade das chaves públicas do Access. |
| Sessão expirada | Recarregue a página para renovar a identificação no Access. Confira o estado da operação antes de repeti-la. |
| Lista indisponível | Confira o binding `TOPIC` e a correspondência de `ADMIN_TOKEN`. Aguarde a propagação após um deploy. |
| Atualização recusada | Verifique nome, validade e IDs provisionados no provedor. Recarregue antes de repetir. |
| Falha de build ou de teste | Reinstale com `npm ci --silent`, confirme a versão do Node e o caminho `CHROMIUM`. |
