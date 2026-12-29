[Private Dashboard](../README.md) / Administração

# Administrar a caixa

1. Abra [private-dashboard.aneety.com](https://private-dashboard.aneety.com). Se o Cloudflare Access pedir identificação, entre com o e-mail autorizado e conclua a verificação. A sessão do Access dura até 24 horas.
2. Digite a senha exclusiva do painel. A sessão administrativa dura 30 minutos e só vale para a identidade que entrou. Se a sessão do Access expirar, recarregue a página para se identificar novamente.
3. Ao terminar, selecione **Sair** para encerrar a sessão do painel. Em aparelho compartilhado, encerre também a [sessão do Cloudflare Access](https://private-dashboard.aneety.com/cdn-cgi/access/logout). Se a saída falhar, limpe os cookies do site antes de deixar o aparelho.

## Liberar a primeira publicação

1. Em **Tópicos**, selecione **Editar** ao lado de `private`.
2. Em **IDs dos publicadores**, informe `principal` para autorizar a identidade inicial desta instalação. Digite apenas o ID. Mantenha a chave de publicação no serviço que envia as mensagens.
3. Marque **Tópico ativo** e selecione **Salvar tópico**.
4. Confira o cadastro na lista e aprove pelo menos um aparelho para receber mensagens.

O painel conta os IDs distintos autorizados em tópicos ativos. A lista de IDs em um tópico substitui a anterior. Para revogar um publicador, remova seu ID e salve. Uma lista vazia bloqueia todos os envios comuns.

## Criar e configurar tópicos

![Editor de tópico com dados fictícios](imagens/topico.png)

- **Nome** aceita até 64 caracteres. Comece com letra minúscula e use letras minúsculas, números, hífen ou sublinhado. Os nomes `admin` e `vault` são reservados. O nome fica fixo após o cadastro.
- **Validade** aceita um número inteiro de 1 a 86.400 segundos, contado a partir da publicação.
- **Leitura única** consome a mensagem em toda a caixa na primeira abertura autorizada. Desmarque para permitir releitura até o vencimento.
- **IDs dos publicadores** devem existir no provedor. Separe os IDs por vírgulas e evite repetições.
- **Desativar** interrompe novos envios. Para retomar, selecione **Reativar**. Alterações na política preservam o modo de leitura e a validade das mensagens anteriores.

## Vincular e conferir aparelhos

1. Selecione **Aparelhos → Gerar convite**. Apresente o QR Code ao destinatário por um canal privado. O convite vence em 60 segundos e substitui o anterior.
2. Depois da leitura pelo aplicativo, selecione **Atualizar**. Aguarde a confirmação do aparelho. A aprovação deve ocorrer em até cinco minutos.
3. Compare os oito grupos do identificador com o destinatário. Se coincidirem, selecione **Aprovar**, confirme o identificador e conclua.
4. Selecione **Enviar teste** e mantenha a tela aberta. A mensagem de teste é de leitura única, destinada somente ao aparelho escolhido e válida por 120 segundos. O painel aguarda o recibo de abertura.

**Revogar** remove o aparelho e suas cópias. A operação também cancela convites e cadastros pendentes da caixa. Confira o identificador antes de confirmar.

Se uma operação ficar sem confirmação, atualize a lista antes de repetir a ação. Consulte o [guia de operação](operacao.md) se a falha persistir.
