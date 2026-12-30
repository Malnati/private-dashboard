[Private Dashboard](../README.md) / Docker

# Executar o painel em Docker

A imagem opcional reúne o painel e o Worker administrativo em Linux amd64. Ela exige Cloudflare Access em todo o domínio, inclusive para os arquivos estáticos. Como o Docker não dispõe do Service Binding da Cloudflare, a imagem usa HTTPS para a API configurada em `TOPIC_ORIGIN`, recusa redirecionamentos e usa a mesma lista de operações administrativas do Worker. A API pode estar em Workers ou em Docker.

## Obter a imagem

Após a primeira publicação no GHCR, prefira a tag da versão ou um digest. Se o pacote for privado, autentique o Docker no GHCR antes do download.

```bash
docker pull ghcr.io/malnati/private-dashboard:latest
export IMAGE=ghcr.io/malnati/private-dashboard:latest
```

Para compilar e testar localmente com Docker e BuildKit, execute na raiz do projeto.

```bash
docker build -t private-dashboard:local .
export IMAGE=private-dashboard:local
bash docker/check.sh "$IMAGE"
```

## Proteger e iniciar

1. [Configure o Cloudflare Access](template.md#preparar-o-access) para um domínio exclusivo do painel. Use um proxy reverso ou Cloudflare Tunnel, preserve o domínio em `Host`, o cabeçalho `Origin` e a asserção `Cf-Access-Jwt-Assertion`. Desative o cache para o painel. Mantenha a porta de origem fechada para a Internet.
2. No gerenciador de secrets, prepare um arquivo `.dev.vars` com apenas `ADMIN_TOKEN` no formato de [exemplo](../.dev.vars.example). Use o valor da API padrão. Mantenha as chaves de publicação e Web Push exclusivamente na API. Monte o arquivo somente para leitura, com permissão restrita ao UID 1000 do contêiner ou equivalente no seu gerenciador de secrets.
3. Substitua os três domínios, a equipe e o AUD pelos valores reais. Confira se o destino da API pertence ao operador correto antes de iniciar o serviço. Use a origem pública do PWA em `READER_ORIGIN`.

```bash
docker run -d --name private-dashboard --restart unless-stopped \
  -p 127.0.0.1:8081:8080 \
  -v private-dashboard-data:/data \
  --mount "type=bind,source=$PWD/.dev.vars,target=/run/secrets/dashboard,readonly" \
  -e SECRETS_FILE=/run/secrets/dashboard \
  -e PANEL_ORIGIN=https://painel.example.org \
  -e TOPIC_ORIGIN=https://api.example.org \
  -e READER_ORIGIN=https://caixa.example.org \
  -e PANEL_TITLE='Painel administrativo' \
  -e PROVIDER_NAME='Private Topic' \
  -e ACCESS_TEAM_DOMAIN=minha-equipe.cloudflareaccess.com \
  -e ACCESS_AUD="$ACCESS_AUD" \
  "$IMAGE"
```

O proxy local deve encaminhar para `127.0.0.1:8081`. O contêiner precisa de saída HTTPS para consultar as chaves do Access, a API e os provedores cadastrados. [Valide a entrada e os QR Codes](template.md#conferir-a-instalação). A consulta direta sem asserção deve receber 403 com o domínio configurado.

## Dados e limites

O painel usa Miniflare/workerd com SQLite em `/data`. Use uma única réplica por volume e faça backups com o contêiner parado. O cadastro de provedores adicionais contém chaves administrativas. Restrinja o acesso ao disco e proteja os backups com criptografia. O volume local começa vazio e não sincroniza com o Durable Object na Cloudflare. Os dados das caixas continuam no servidor de tópicos.

Esta alternativa é indicada para testes e instalações controladas. Em Docker, o operador gerencia HTTPS, atualizações, backups, disponibilidade e isolamento de rede. Para uma implantação gerenciada com Service Binding, consulte o [template Workers](template.md).

## Publicar no GitHub Container Registry

O [workflow Docker](../.github/workflows/ghcr.yml) compila e testa a imagem em pull requests, sem publicar. Ao integrar o workflow à branch padrão, use **Actions → Docker (GHCR) → Run workflow** para publicar uma imagem `sha-<commit>` com o token do GitHub Actions. Uma release publicada também recebe a tag da versão e atualiza `latest` se for estável. Use tags compatíveis com Docker, como `v1.0.0`.

O caminho segue `ghcr.io/<proprietário>/<repositório>` em minúsculas, inclusive em cópias do template. O workflow precisa da permissão `packages: write`. Depois da primeira publicação, confira o vínculo com o repositório e a visibilidade em **Packages → Package settings**. Um repositório público pode ter pacote privado. Não há publicação automática a cada commit nem deploy na Cloudflare por esse workflow.
