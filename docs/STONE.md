# Stone WPP experimental no Solution

O Baileys oficial permanece o padrão. Stone WPP 1.0.7 é opcional, fixado na versão publicada 1.0.7 no npm (mesma versão declarada pela revisão usada pelo Tokito V10; a equivalência exata do pacote com o commit não foi verificada). Não há troca automática de backend nem reaproveitamento automático da autenticação.

## Validar antes de ativar

- Node >= 22.22.2, Git e FFmpeg disponíveis; em Termux, use o armazenamento interno.
- npm install --include=optional
- npm run test:stone
- npm run check:stone (carrega a biblioteca e verifica imports sem iniciar sessão)
- Execute também os testes existentes e valide comandos, grupos, mensagens, botões e mídia com uma conta de teste.

## Pareamento e uso

1. Pare o bot anterior, sem desconectar ou apagar a sessão.
2. SOLUTION_WA_BACKEND=stone npm run connect
3. SOLUTION_WA_BACKEND=stone npm start
4. Em Railway, use SOLUTION_WA_BACKEND=stone e um STONE_AUTH_DIR persistente distinto de AUTH_DIR; por padrão, bot_auth_stone no volume. Pareie nesse mesmo diretório. AUTH_INFO_B64 legado não é importado no modo Stone.

A sessão nova é separada. O supervisor e o atualizador continuam sendo usados; a pasta nova é ignorada e protegida pelo atualizador. Não execute dois backends simultaneamente com a mesma sessão.

## Comandos (dono, privado)

- .callstatus — consulta recursos; .callstatus on inicializa VoIP sob demanda.
- .linkchamada audio|video — cria link.
- .anticall 1/0 — recusa chamadas privadas de não proprietários, desativado por padrão.
- .call — solicita chamada de voz somente para o dono que executou o comando.
- .playcall música ou link — carrega áudio autorizado, depois do atendimento, na chamada para o próprio dono. Responda também a uma mensagem de áudio, PTT ou arquivo de áudio com .playcall sem argumentos; se informar argumentos, a busca por música mantém prioridade. Requer FFmpeg e suporte audioFiles. Limite de entrada de 80 MiB e reprodução de 10 minutos. Mídia de visualização única não é recuperada.
- .endcall — encerra a chamada iniciada por .call ou .playcall.

A API conn.calls também expõe acceptCall, loadAudio, startCall e outras operações quando o motor está disponível. PlayCall está disponível apenas no modo Stone, para o dono no privado. Chamadas em grupo e atendimento automático não foram habilitados. As capacidades são experimentais e não comprovam que o WhatsApp aceitou a ligação. Não há testes de ligação real neste PR.

## Rollback

Pare o processo; remova SOLUTION_WA_BACKEND ou defina SOLUTION_WA_BACKEND=baileys e rode npm start. O caminho antigo da sessão não é alterado pelo modo Stone. Se npm não conseguir instalar a dependência opcional, o modo oficial continua disponível.

Não publique arquivos de autenticação em repositórios. Revogue sessões expostas e use armazenamento persistente privado.

## Ajustes de compatibilidade com Tokito

O perfil Web é usado no primeiro pareamento e o Android na sessão registrada (STONE_WHATSAPP_TYPE=business para perfil Business). O PlayCall resolve LID para telefone real antes de iniciar, observa estados de encerramento/timeout e só carrega áudio no estado conectado. O Railway pode restaurar a sessão exclusiva do Stone via STONE_AUTH_INFO_B64, como variável privada; nunca publique esse valor. Em caso de falha, use o modo Baileys sem mudar a sessão original.

A instalação da Stone usa o registro npm, não uma clonagem Git. Caso o npm ignore uma falha opcional, execute npm install --include=optional --foreground-scripts --loglevel=verbose e npm run check:stone.

## Troca de áudio durante a ligação

Depois de atender uma chamada iniciada com .call ou .playcall, envie .playcall novamente (nome, link ou resposta a áudio). O bot usa o mesmo callId para carregar a nova faixa. A nova faixa substitui a anterior, não é uma fila automática. Se a chamada ainda estiver tocando, o novo arquivo fica pendente para o atendimento. Uma falha de troca não provoca nova ligação. .endcall continua encerrando a chamada. .callstatus mostra o estado da sessão. O motor VoIP permanece experimental.
