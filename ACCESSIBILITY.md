# Acessibilidade no Private Dashboard

## Nosso compromisso

Queremos que pessoas com deficiência possam administrar provedores, tópicos e aparelhos pelo teclado, identificar o alvo de cada ação e perceber confirmações e erros com um leitor de tela. A documentação e os canais de contribuição também devem ser acessíveis.

Usamos as [WCAG 2.2, nível AA](https://www.w3.org/TR/WCAG22/) como meta para o conteúdo web. Ainda não há uma avaliação completa de conformidade.

## Encontrou uma barreira?

[Abra um relato de acessibilidade](https://github.com/Malnati/private-dashboard/issues/new?template=acessibilidade.yml) e conte qual tarefa tentou fazer, onde encontrou dificuldade e o que ajudaria. Se quiser, inclua a versão do aplicativo, o sistema, o navegador ou terminal e a tecnologia assistiva utilizada. Basta uma descrição em texto. Imagens são opcionais e você não precisa informar deficiência ou diagnóstico.

A issue é pública. Use dados fictícios. Se a barreira também expuser informações privadas, siga a [política de segurança](SECURITY.md).

A manutenção prioriza barreiras que impedem a tarefa e considera as alternativas disponíveis. Acompanhe o andamento na própria issue e, se puder, confirme se a correção resolveu o problema.

## Ambientes de uso e testes

O painel funciona no navegador após autenticação pelo Cloudflare Access. Os testes de interface usam Chromium com provedores simulados. A tela de autenticação depende da configuração de cada instalação e fica fora desses testes.

Os testes automatizados verificam o funcionamento do projeto. A compatibilidade com leitores de tela precisa de verificação manual em cada ambiente.

## Limitações conhecidas e alternativas

- Para configurar um provedor sem ler o QR Code, escolha **Configurar no PWA** ou **Copiar link**. Se o link abrir apenas na aba do navegador, a instalação pode exigir a câmera do aplicativo.
- O [convite privado](docs/uso.md#vincular-e-conferir-aparelhos) expira em 60 segundos. O código aparece também em texto ao lado do QR Code. Combine o momento do envio com o destinatário e compartilhe o código em privado. Gerar outro convite invalida o anterior.

## Como verificar mudanças

Use Tab, Shift+Tab e Enter para escolher um provedor e editar um tópico de teste. Cancele a edição e confira se o foco volta a um controle útil. Em uma ação destrutiva, o nome do alvo e a opção de cancelar devem ser perceptíveis antes da confirmação.

Com zoom de 200% e um leitor de tela, confira rótulos, erros de validação e mudanças de estado. Identifique o provedor ativo por texto e ofereça o link de configuração junto ao QR Code.

Use títulos em ordem lógica, links descritivos e alternativas em texto para imagens e diagramas. Confira se a informação continua compreensível sem cor. Registre no pull request o ambiente, as etapas verificadas e as limitações do teste. Ao mudar os requisitos ou resolver uma barreira, atualize esta declaração com a manutenção do projeto.
