<div align="center">
  <img src="DADOS/imagens/readme-banner.svg" alt="Solution, bot de WhatsApp de Kxlyn" width="100%">
  <br><br>
  <a href="https://github.com/DiscNet/Solution"><img src="https://img.shields.io/badge/Projeto-Solution-8B5CF6?style=for-the-badge&logo=github&logoColor=white" alt="Projeto Solution"></a>
  <img src="https://img.shields.io/badge/Node.js-22%2B-18212B?style=for-the-badge&logo=nodedotjs&logoColor=78D990" alt="Node.js 22 ou superior">
  <img src="https://img.shields.io/badge/WhatsApp-Baileys-18212B?style=for-the-badge&logo=whatsapp&logoColor=6EE7B7" alt="WhatsApp com Baileys">
  <img src="https://img.shields.io/badge/Deploy-Railway-18212B?style=for-the-badge&logo=railway&logoColor=C4B5FD" alt="Deploy no Railway">
</div>

# Solution · GrimmJow-WA

Bot de WhatsApp mantido por **Kxlyn**, com comandos para grupos, mídia, utilidades e sistemas de jogo. O prefixo padrão é `.`. A estrutura foi reunida em `DADOS/MÓDULOS/`, com plugins por categoria e textos de menu separados da lógica dos comandos.

## ✦ O que o bot reúne

| Área | Exemplos no projeto |
| --- | --- |
| 🧭 **Menus** | `.menu` apresenta a lista com botões ou um menu geral em texto; `.menurpg`, `.menuadm` e outros mostram categorias com imagem. |
| 🛡️ **Grupos** | Administração, boas-vindas, filtros e ferramentas para moderadores. |
| 🎮 **Sistemas** | RPG, Pokémon, coins, progressão e rankings do próprio bot. |
| 🎧 **Mídia** | Busca e downloads, figurinhas, imagens e comandos de áudio. |
| ✨ **Utilidades** | Perfil, ping, ferramentas de texto e comandos integrados à API. |

Alguns comandos de busca, download e IA precisam de serviços externos ativos e de uma chave configurada para funcionar.

## 🧭 Menus e mensagens em grupos

Com botões, `.menu` conserva a lista interativa e a imagem de apresentação. Sem botões, envia uma única imagem com o menu geral na legenda: uma seção por área e um comando por linha, começando por Figurinhas e Downloads. Essa seleção fica em `DADOS/MÓDULOS/mensagens/menus.js`. Os outros menus, como `.menu adm` e `.menuadm`, continuam organizados por categoria e seção, com suas imagens.

Grupos novos recebem respostas **sem botões** por padrão. Um administrador pode consultar ou alterar esse modo com `.sembotoes`, `.sembotoes 1` (texto) e `.sembotoes 0` (permitir botões). A escolha é salva por grupo. No modo de texto, opções interativas aparecem como comandos para digitar; por exemplo, `.autofigu` mostra o estado e indica `.autofigu 0` quando estiver ativo.

Os dados administrativos e o histórico de moderação usam uma pasta validada para criação e renomeação de arquivos. No Termux, usam `DADOS/database`, sem tentar gravar na pasta de sistema `/data`. Em hospedagens, um `/data` gravável continua sendo reconhecido; se estiver somente para leitura, os arquivos existentes e legíveis são copiados para a pasta local apenas quando ela ainda não tem esses arquivos. `BOT_ADMIN_DATA_DIR` ou `RAILWAY_VOLUME_MOUNT_PATH` definem uma pasta explícita e `BOT_MODLOG_PATH` define o arquivo do histórico. Caminhos explícitos precisam permitir gravação; o bot informa a configuração a corrigir. Testes: `npm run test:data`.

Quando o bot inicia, os grupos dos quais ainda participa e que têm aluguel ativo recebem um aviso de reinício no formato padrão. O dono pode cancelar um plano com `.cancelar-aluguel` dentro do grupo ou `.cancelar-aluguel ID@g.us` no privado. Figurinhas criadas pelo `.autofigu` ocupam um quadro de **512 × 512 pixels** tanto para imagens quanto para vídeos.

O bot processa apenas novas mensagens recebidas em tempo real, com horário posterior ao início do processo. A sincronização do histórico está desativada; lotes antigos, mensagens anteriores ao início e mensagens sem horário válido são ignorados antes de comandos, automações, moderação, encaminhamento privado e do indicador de digitação. O filtro continua ativo nas reconexões. Como o WhatsApp informa horários em segundos, o primeiro segundo inteiro após o início é o limite usado. Um comando novo ainda pode responder a uma mídia antiga citada na conversa. Testes: `npm run test:messages`.

## 🛡️ Proteção dos grupos

Administradores podem cadastrar palavras ou frases com `.addpalavra texto`, consultar `.listapalavra`, remover com `.delpalavra texto` e ativar o filtro usando `.antipalavra 1`. O filtro apaga a mensagem detectada; com `.autoban 1`, também remove o autor. As remoções automáticas ficam registradas em `.modlog` com o motivo.

Para impedir o retorno de um membro, use `.addlistanegra @membro` (ou informe número/ID). `.listanegra` mostra os bloqueios e `.dellistanegra número-da-lista` retira um deles. O bot recusa pedidos de entrada bloqueados e remove o membro se ele entrar por outro caminho, desde que tenha permissão de administrador no grupo.

## Arte ASCII de imagens

Envie uma foto com `.ascii` na legenda ou responda a uma foto, figurinha ou imagem enviada como arquivo. O resultado aparece em texto monoespaçado com proporções ajustadas e contraste automático. A largura padrão de 32 caracteres facilita a leitura no celular.

| Comando | Resultado |
| --- | --- |
| `.ascii` | Arte em tamanho adequado ao chat. |
| `.ascii 80` | Mais resolução; envia um arquivo `.txt` para preservar o alinhamento. |
| `.ascii detalhado` | Mais níveis de caracteres para representar detalhes. |
| `.ascii negativo` | Inverte claro e escuro. |
| `.ascii arquivo` | Envia a arte completa como `.txt`. |
| `.ascii 100 detalhado negativo arquivo` | Combina as opções. |
| `.ascii ajuda` | Mostra as opções e os limites. |

Aceita larguras inteiras de 16 a 120, imagens de até 12 MB e 24 megapixels. Artes longas ou com mais de 36 colunas são enviadas em arquivo completo, evitando cortes no desenho e várias mensagens. O comando usa o `sharp` já incluído no bot; se o motor estiver indisponível, tenta FFmpeg com suporte ao tnode no Termux. A conversão não depende de `jp2a` ou de uma API externa. Testes: `npm run test:ascii`.

## Texto em banner ASCII

Use `.asciitext ASCII BANNER` ou `.ascii text ASCII BANNER` para desenhar palavras com a fonte **ANSI Shadow**, feita de blocos `█` e bordas `╔═╗╚╝`. Também pode responder a uma mensagem de texto ou legenda com `.asciitext`.

| Comando | Resultado |
| --- | --- |
| `.asciitext ASCII BANNER` | Banner ANSI Shadow, o estilo padrão. |
| `.asciitext --quadrados BOT` | Letras feitas de quadrados preenchidos `■`. |
| `.asciitext --blocos BOT` | Letras feitas de blocos `█`. |
| `.asciitext --vazado BOT` | Letras feitas de quadrados vazados `□`. |
| `.asciitext --simples BOT` | Usa o caractere ASCII `#`. |
| `.asciitext --arquivo Meu texto` | Envia o desenho completo como `.txt`. |
| `.asciitext --ajuda` | Mostra os estilos e os limites. |

Aceita até 80 caracteres, letras, números e pontuação comum. A fonte usa maiúsculas e converte acentos para a letra base (`João` vira `JOAO`). Aceita quebras de linha e preserva palavras inteiras em até 80 colunas no banner; palavras maiores são divididas sem perder letras. Os estilos de quadrados usam até 36 colunas. Artes com mais de 36 colunas, altas ou longas são enviadas em arquivo para manter o alinhamento. Opções ficam antes do texto; `.asciitext -- ajuda` desenha a palavra AJUDA. A fonte ANSI Shadow e sua licença acompanham o código; a geração funciona localmente, inclusive no Termux, sem instalar ferramentas adicionais. Testes: `npm run test:ascii`.

## Figurinhas com áudio

O recurso de figurinha sonora permite registrar uma figurinha e reutilizá-la junto de áudios recebidos.

| Comando | Função |
| --- | --- |
| `.rgfigaudio` | Responda a uma figurinha para registrá-la (somente dono). |
| `.figaudio` | Responda a um áudio ou vídeo para enviá-lo junto da figurinha registrada. |
| `.verfigaudio` | Visualiza a figurinha registrada. |
| `.delfigaudio` | Remove o registro (somente dono). |
| `.autostickeraudio 1/0` | Ativa ou desativa a conversão automática de áudios no grupo (administradores). |

O áudio é limitado a 20 MB e 60 segundos. O formato de envio é OGG/Opus, com conversão via FFmpeg (48 kHz, mono e 48 kbps) quando necessário. Ao responder a um vídeo, o Solution extrai separadamente sua faixa sonora, limitada a 60 segundos; o vídeo pode ter até 85 MB. A figurinha visual usada no envio continua sendo a registrada com `.rgfigaudio`. A automação é configurada individualmente por grupo. O envio usa um campo experimental do protocolo de figurinha sonora: o bot confirma o envio pelo socket, mas a reprodução depende da compatibilidade do WhatsApp de quem recebe.

## Reações com figurinha (experimental)

O Solution também pode tentar associar uma figurinha a uma mensagem como reação, usando o protocolo experimental `STICKER_ANNOTATION`.

| Comando | Função |
| --- | --- |
| `.rgreact` | Responda a uma figurinha WebP para registrá-la (somente dono). |
| `.react 1` | Responda à mensagem que receberá a reação. |
| `.react 10` | Faz até 10 tentativas, com intervalo de 650 ms. |
| `.verreact` | Mostra a figurinha registrada. |
| `.delreact` | Remove a figurinha registrada. |

A figurinha precisa ser WebP comum e ter até 1 MB. O registro fica em `DADOS/database/sticker-react.webp`. O envio usa `associatedChildMessage` e `MessageAssociation`, recursos que podem não estar disponíveis em todas as versões do Baileys/WhatsApp. O comando verifica o suporte da biblioteca e informa quando o protocolo não está disponível; mesmo quando o socket aceita o envio, a exibição depende do aplicativo WhatsApp do destinatário. Recurso experimental, sem garantia de compatibilidade.

## 🎨 Visual dos menus

<div align="center">
  <img src="DADOS/imagens/menu.jpg" alt="Arte usada no menu do bot" width="460">
  <br>
  <sub>Arte de menu já incluída no Solution.</sub>
</div>

## 🚀 Rodar localmente

Requer **Node.js 22.22.2 ou superior**. Depois de clonar o repositório:

```bash
npm install
npm run connect
npm start
```

`npm run connect` faz o pareamento e cria a sessão usada pelo bot. Nas próximas inicializações, use `npm start`. O script de início prepara a sessão e carrega `DADOS/index.js`.

## Spotify

`.spotify phonk` busca em `https://zero-two-apis.store/api/spotify/search` com `type=track` e `limit=5`, seleciona o primeiro resultado e consulta `/api/dl/spotify` com o link da faixa. Envia a capa e as informações disponíveis, seguidas do MP3. Links de faixa também funcionam diretamente, sem busca.

Configure a chave da Zero Two na variável de ambiente `ZERO_TWO_API_KEY` da hospedagem ou na propriedade `zeroTwoApiKey` do arquivo `DADOS/config/config.js` local. A variável de ambiente tem prioridade. A chave não acompanha o repositório. Os demais comandos continuam usando suas configurações existentes.

O áudio é obtido de `resultados.audios`, de uma entrada de áudio em `resultados.medias` ou de `resultados.videoUrl` quando o tipo é áudio. A capa nunca é enviada como MP3. Os metadados da busca são preservados quando o download retorna álbum ou duração vazios.

Antes de anunciar o envio, o bot baixa o arquivo com os cabeçalhos exigidos pelo Spotidown, confere a assinatura de MP3 e limita o conteúdo a 32 MB. O WhatsApp recebe os bytes já baixados. Links recusados com HTTP 401, 403, 404 ou 410 são renovados uma vez pela API; uma recusa persistente informa o código HTTP. Falhas de envio ao WhatsApp são identificadas separadamente, sem repetir o envio nem registrar chaves ou tokens nos logs.

Para validar o comando com respostas simuladas, execute `node --test DADOS/tests/spotify.test.js`.

## Iniciar por arquivo JavaScript

Se o painel da hospedagem pede um arquivo de inicialização, informe `start.js`, na raiz do projeto. Se pede um comando, use

```bash
node start.js
```

O arquivo usa o mesmo supervisor do `npm start`, incluindo a preparação da sessão, o reinício após atualizações e o encerramento do bot quando a hospedagem envia um sinal de parada. Pode ser chamado de outra pasta usando o caminho completo até `start.js`.

A hospedagem precisa ter Node.js 22.22.2 ou superior e as dependências do projeto instaladas. O `start.js` inicia o bot sem chamar npm. Para criar a sessão pelo terminal, também é possível executar `node DADOS/connect.js`.

## Atualizações no Termux e na hospedagem

No WhatsApp, o dono pode usar `.up` ou `.up start` para instalar, `.up check` para consultar e `.up rollback` para restaurar o último backup. `.update` sem argumento apenas consulta. No terminal:

```bash
npm run up
npm run update:check
npm run update:rollback
```

O updater preserva a sessão, os dados dos grupos, a configuração local, `.env`, `.npmrc` e `bridge.toml`. Baixa o código para uma pasta temporária, verifica integridade e sintaxe e cria backup antes de aplicar. Alterações apenas nos scripts de `package.json` não reinstalam dependências. Quando elas mudam, a instalação ocorre separadamente; falhas mantêm o código e os módulos anteriores. Uma interrupção durante a aplicação é recuperada na próxima inicialização com `npm start`.

O Termux usa automaticamente o `tnode` instalado para Git, npm e reinício. O npm também pode ser executado pelo Node quando seu script não tem permissão de execução. O download Git usa armazenamento interno mesmo se o bot estiver em `/sdcard` ou `~/storage/shared`. O tnode não instala compiladores ou bibliotecas de sistema necessários a módulos nativos.

Se a versão antiga do updater estiver quebrada, pare o bot e execute **na pasta do projeto**:

```bash
curl -fL https://raw.githubusercontent.com/DiscNet/Solution/main/DADOS/update-bootstrap.js -o "$TMPDIR/solution-update.js"
tnode node "$TMPDIR/solution-update.js" "$PWD"
tnode npm start
```

Em um ambiente sem tnode, use `node` e `npm` diretamente. Depois de instalado o código novo, `npm run update:repair` também executa essa recuperação. `npm start` mantém o supervisor ativo para reiniciar depois de `.up`; uma execução direta de `DADOS/index.js` informa a necessidade de reinício manual.

Os logs seguem o modelo GRIMM: o início mostra `! Bot:`, `! Dono:`, `! número:` (contato do dono) e `! CMD'S:` (comandos únicos, sem contar aliases). A barra de blocos aparece uma vez, logo abaixo dessas informações, separando o cabeçalho dos comandos. Cada comando aparece uma única vez com `+ Comando usado!`, nome do comando, usuário e grupo; no privado, o grupo aparece como `Privado`. Nomes e contatos vêm do `config.js` e das mensagens recebidas. Os dumps de depuração `Closing session: SessionEntry` e `Interactive send:` são filtrados antes da impressão dos objetos; avisos e erros continuam visíveis.

Atualizações mostram um título curto e o progresso, sem repetir o cabeçalho de inicialização, os dados do dono ou a barra. `BOT_UPDATE_VERBOSE=1` mostra também a lista de arquivos na verificação pelo terminal. O resumo dos avisos de reinício segue o estilo `! REINÍCIO:` e tem uma linha vazia separando-o dos comandos; o envio dos avisos aos grupos continua funcionando.

Toda a saída do bot, incluindo avisos, erros, `console.log`, stdout e stderr, recebe o efeito de arco-íris. Usa `lolcat` quando instalado, com chamadas assíncronas; sem ele, usa um efeito equivalente em JavaScript, inclusive no Termux. Para instalar o programa no Termux: `pkg install ruby` e `gem install lolcat`. O banner e os blocos de comandos têm uma animação curta nos terminais que comportam o desenho, sem impedir a execução dos comandos. `BOT_LOG_ANIMATE=0` desliga a animação e `NO_COLOR=1` desliga as cores. Em hospedagens e arquivos de log, não movimenta o cursor. Testes: `npm run test:logs`.

Validação do updater: `npm run test:update`. Os testes usam repositórios Git locais e simulam o ambiente Termux/tnode, incluindo falha de instalação, concorrência, rollback e interrupção do processo.

Para os comandos integrados à API, configure `TOKITO_API` no ambiente. Outras integrações podem pedir variáveis próprias; consulte `DADOS/config/config.js` antes de ativá-las.

> **Sessão:** `DADOS/conexão/bot_auth/` contém credenciais de conexão. Trate essa pasta como privada. Em uma implantação nova, prefira armazenar a sessão em um volume ou usar `AUTH_INFO_B64`, que o inicializador reconhece.

## 🗂️ Organização

| Caminho | Responsabilidade |
| --- | --- |
| `DADOS/MÓDULOS/plugins/` | Comandos divididos por categoria. |
| `DADOS/MÓDULOS/mensagens/` | Menus, mensagens e respostas de erro. |
| `DADOS/MÓDULOS/sistemas/` | Regras e contexto dos sistemas do bot. |
| `DADOS/database/` | Dados e estados dos recursos, incluindo os filtros de moderação. |
| `DADOS/MÓDULOS/functions/` | Integrações, renderização e funções compartilhadas. |
| `DADOS/config/config.js` | Configuração geral do bot. |
| `DADOS/conexão/` | Caminho de sessão e pasta `bot_auth/` do WhatsApp. |
| `DADOS/core/` e `DADOS/eventos/` | Inicialização, conexão e eventos. |
| `DADOS/imagens/` | Artes usadas nas mensagens e neste README. |

O comando de produção é `npm start`; o `Dockerfile` da raiz instala as dependências e inicia o mesmo script.

---

<div align="center">
  <strong>Solution</strong> · feito e mantido por <strong>Kxlyn</strong>
</div>
