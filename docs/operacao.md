[Private Dashboard](../README.md) / Operação

# Implantação e segurança

```mermaid
flowchart LR
  A["Navegador"] -->|"HTTPS · cookie de sessão"| B["private-dashboard"]
  B -->|"TOPIC · Service Binding"| C["private-topic"]
  C --> D["Mailbox · SQLite"]
```

O endereço público é [private-dashboard.aneety.com](https://private-dashboard.aneety.com). O Worker usa o serviço padrão de `private-topic` na mesma conta. O provedor administra os dados e as permissões. O painel encaminha somente as dez operações permitidas em [worker.js](../src/worker.js). Não há proxy para publicação de mensagens nem para o protocolo do leitor.

## Configuração

| Identificador | Local | Função |
| --- | --- | --- |
| `PANEL_TITLE` | Variável do painel | Título da interface e da aba do navegador. |
| `DASHBOARD_PASSWORD` | Secret do painel | Senha exclusiva do operador. |
| `SESSION_SECRET` | Secret do painel | Chave independente para assinar o cookie de sessão. |
| `ADMIN_TOKEN` | Secret em ambos os Workers | Mesmo valor nos dois serviços. Autoriza somente as operações administrativas. |
| `PUBLISHERS` | Secret do provedor | Lista JSON de credenciais com `id` e `token`. A identidade inicial desta instalação é `principal`. |
| `TOPIC` | Service Binding do painel | Serviço `private-topic` sem entrada nomeada. |
| `LOGIN_LIMIT` | Rate Limiting do painel | Cinco tentativas por IP por minuto em cada localidade da Cloudflare. |

Use valores aleatórios independentes gerados por um gerenciador de segredos. Para cada senha ou chave, use pelo menos 32 bytes aleatórios em hexadecimal ou base64url. O provedor aceita tokens com 32 a 256 caracteres ASCII visíveis, sem espaços. Para cadastrar publicadores, siga o [formato do provedor](https://github.com/Malnati/private-topic/blob/main/docs/devops.md#credenciais). Conceda acesso ao ID no painel. O painel não precisa das chaves de publicação.

Cadastre os secrets no painel da Cloudflare em **Workers & Pages → Worker → Settings → Variables and Secrets**. Confira os valores já existentes antes de alterar a configuração. Mantenha as credenciais fora de arquivos públicos, do Git e de variáveis com prefixo `VITE_`. Restrinja a senha ao administrador. Use uma credencial da Cloudflare com permissão de deploy exclusivamente no ambiente de operação.

O cookie `__Host-dashboard` usa HTTPS, HttpOnly e SameSite Strict. A validade é de 30 minutos. Rotacionar `SESSION_SECRET` ou `DASHBOARD_PASSWORD` invalida as sessões anteriores. Ao trocar `ADMIN_TOKEN`, atualize os dois Workers na mesma janela de manutenção. A coleção de tópicos e o vínculo dos aparelhos são mantidos pelo provedor.

## Validar e publicar

Confira [wrangler.jsonc](../wrangler.jsonc), a conta selecionada, o domínio e o serviço de destino. Use Node.js 22.19 ou superior, um navegador Chromium local e autenticação do Wrangler. O processo de deploy preserva os secrets existentes e publica somente o painel.

```bash
npm ci --silent
npm test --silent
CHROMIUM=/usr/bin/chromium npm run test:ui --silent
npm run deploy --silent
```

Para recriar as capturas com dados simulados, execute `CAPTURE_DOCS=1 npm run test:ui --silent`. Os testes não acessam a conta Cloudflare. Para validar a publicação, abra o domínio, entre, confira as duas listas e saia. Se necessário, reative a versão anterior em **Deployments** e confira os vínculos e secrets dessa versão.

## Diagnóstico

| Sintoma | Ação |
| --- | --- |
| Entrada recusada ou sessão expirada | Confira a senha e o domínio. Após várias tentativas, aguarde um minuto. |
| Lista indisponível | Confira o binding `TOPIC` e a correspondência de `ADMIN_TOKEN`. Aguarde a propagação após um deploy. |
| Atualização recusada | Verifique nome, validade e IDs provisionados no provedor. Recarregue antes de repetir. |
| Falha de build ou de teste | Reinstale com `npm ci --silent`, confirme a versão do Node e o caminho `CHROMIUM`. |
