# Stone WPP experimental no Solution

O Baileys oficial permanece o padrão. Stone WPP 1.0.7 é opcional, fixado no mesmo commit usado pelo Tokito V10. Não há troca automática de backend nem reaproveitamento automático da autenticação.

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
- .endcall — encerra a chamada iniciada por .call.

A API conn.calls também expõe acceptCall, loadAudio, startCall e outras operações quando o motor está disponível. Não há PlayCall ou chamada em grupo habilitados por padrão. As capacidades são experimentais e não comprovam que o WhatsApp aceitou a ligação. Não há testes de ligação real neste PR.

## Rollback

Pare o processo; remova SOLUTION_WA_BACKEND ou defina SOLUTION_WA_BACKEND=baileys e rode npm start. O caminho antigo da sessão não é alterado pelo modo Stone. Se npm não conseguir instalar a dependência opcional, o modo oficial continua disponível.

Não publique arquivos de autenticação em repositórios. Revogue sessões expostas e use armazenamento persistente privado.
