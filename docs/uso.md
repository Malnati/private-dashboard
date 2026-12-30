[Private Dashboard](../README.md) / Administração

# Administrar a caixa

1. Abra o endereço do seu painel. Na Aneety, use [private-dashboard.aneety.com](https://private-dashboard.aneety.com). Se o Cloudflare Access pedir identificação, entre com o e-mail autorizado e conclua a verificação. A duração da sessão depende da política do Access. Na Aneety, é de até 24 horas.
2. A visão geral abre diretamente com os tópicos e aparelhos. Se o acesso expirar, recarregue a página e conclua a identificação no Access. Confira a lista antes de repetir qualquer alteração interrompida.
3. Selecione **Sair** para encerrar a sessão do Cloudflare Access. Se a saída falhar, limpe os cookies do site antes de deixar o aparelho.

## Cadastrar um provedor

![Lista de provedores com links e QR Codes de configuração](imagens/provedores.png)

O provedor padrão já vem configurado. Para adicionar outro servidor, tenha em mãos os dois domínios HTTPS e a chave administrativa exclusiva do servidor.

1. Abra **Provedores → Novo provedor**. Escolha um nome que identifique o servidor na lista de tópicos.
2. Informe a URL do servidor e a URL do PWA compatível. Use apenas os domínios com HTTPS, sem caminhos ou parâmetros.
3. Confira os endereços antes de inserir a chave administrativa. Selecione **Cadastrar provedor**. O painel verifica se o PWA anuncia esse servidor e se a chave permite consultar os tópicos e aparelhos.
4. Leia o QR Code exibido após o cadastro ou selecione **Configurar no PWA**. Para enviar o endereço a outra pessoa, use **Copiar link**. O link e o QR Code ficam disponíveis em **Provedores**.

Se o link abrir no navegador e você usar o aplicativo instalado, faça a leitura com a câmera do próprio PWA na tela **Vincular aparelho**. Aguarde **Servidor configurado** antes de ler o convite privado.

## Editar ou excluir um provedor

Na tela **Provedores**, cada servidor cadastrado pelo painel tem as opções **Editar** e **Excluir**. O provedor com a marca **Padrão** é gerenciado pela Cloudflare e fica protegido.

![Edição de um provedor e prévia do QR Code com endereços de exemplo](imagens/editar-provedor.png)

1. Selecione **Editar** e ajuste o nome, o endereço do servidor ou o endereço do PWA. A prévia do QR Code acompanha a alteração dos endereços.
2. Deixe a chave em branco para manter a atual ou informe a nova para substituí-la. Se mudar o domínio do servidor, informe a chave do destino.
3. Selecione **Salvar alterações**. Quando o painel confirmar o servidor e o PWA, compartilhe o novo QR Code ou use **Copiar link**. Se a validação falhar, o cadastro anterior permanece em uso.

Para remover a conexão, selecione **Excluir**, confira o nome e o domínio e escolha **Confirmar exclusão**. O painel apaga o cadastro e a chave armazenada. Os tópicos, mensagens, aparelhos e credenciais no servidor continuam intactos. Para reconectar, cadastre o provedor novamente.

## Liberar a primeira publicação

1. Em **Tópicos**, selecione **Editar** ao lado de `private`.
2. Em **IDs dos publicadores**, informe `principal` para autorizar a identidade inicial desta instalação. Digite apenas o ID. Mantenha a chave de publicação no serviço que envia as mensagens.
3. Marque **Tópico ativo** e selecione **Salvar tópico**.
4. Confira o cadastro na lista e aprove pelo menos um aparelho para receber mensagens.

O painel conta os IDs distintos autorizados em tópicos ativos de cada provedor. A lista de IDs em um tópico substitui a anterior. Para revogar um publicador, remova seu ID e salve. Uma lista vazia bloqueia todos os envios comuns.

## Criar e configurar tópicos

A visão geral e a lista de tópicos mostram o provedor de cada registro. Pesquise pelo nome ou domínio do provedor para distinguir tópicos de mesmo nome. Ao criar um tópico, selecione o provedor. A edição mantém o provedor original.

![Editor de tópico com dados fictícios](imagens/topico.png)

- **Nome** aceita até 64 caracteres. Comece com letra minúscula e use letras minúsculas, números, hífen ou sublinhado. Os nomes `admin` e `vault` são reservados. O nome fica fixo após o cadastro.
- **Validade** aceita um número inteiro de 1 a 86.400 segundos, contado a partir da publicação.
- **Leitura única** consome a mensagem em toda a caixa na primeira abertura autorizada. Desmarque para permitir releitura até o vencimento.
- **IDs dos publicadores** devem existir no provedor. Separe os IDs por vírgulas e evite repetições.
- **Desativar** interrompe novos envios. Para retomar, selecione **Reativar**. Alterações na política preservam o modo de leitura e a validade das mensagens anteriores.

## Vincular e conferir aparelhos

1. Em **Aparelhos**, selecione o provedor correto e depois **Gerar convite**. Apresente o QR Code ao destinatário por um canal privado. O convite vence em 60 segundos e substitui o anterior.
2. Depois da leitura pelo aplicativo, selecione **Atualizar**. Aguarde a confirmação do aparelho. A aprovação deve ocorrer em até cinco minutos.
3. Compare os oito grupos do identificador com o destinatário. Se coincidirem, selecione **Aprovar**, confirme o identificador e conclua.
4. Selecione **Enviar teste** e mantenha a tela aberta. A mensagem de teste é de leitura única, destinada somente ao aparelho escolhido e válida por 120 segundos. O painel aguarda o recibo de abertura.

**Revogar** remove o aparelho e suas cópias. A operação também cancela convites e cadastros pendentes da caixa. Confira o identificador antes de confirmar.

Se uma operação ficar sem confirmação, atualize a lista antes de repetir a ação. Consulte o [guia de operação](operacao.md) se a falha persistir.
