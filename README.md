# Vilarejo Terralume Online Classic

MMO 2D top-down de navegador. A Etapa 1 inclui abertura, o vilarejo, movimento em oito direções, convidados persistentes, chat, espada, luva, monstros e gralats.

## Edição Android offline

[Baixar Terralume-Offline.apk](https://raw.githubusercontent.com/abelcandy2/terralume2/android-downloads/v0.2.0-android.1/Terralume-Offline.apk)

Abra o APK no celular e instale. Requer Android 8.0 ou superior com Android System WebView atualizado. O jogo funciona em modo avião após a instalação. A edição solo mantém mapa, controles de toque, combate, inventário, cosméticos e perfil local. O progresso fica no aparelho. A edição online continua disponível no navegador para partidas com outras pessoas.

### Compilar o APK

Use um JDK no PATH, o Android SDK Platform 35, Build Tools 35.0.0 e um keystore. Mantenha o keystore e a senha fora do repositório. Use a mesma chave para futuras atualizações do aplicativo.

```bash
npm ci
ANDROID_SDK_ROOT=/caminho/android-sdk \
  TERRALUME_SIGNING_KEYSTORE=/caminho/terralume.pkcs12 \
  TERRALUME_SIGNING_PASS_FILE=/caminho/senha \
  npm run build:android
```

O script lê a senha de um arquivo de uma linha e usa o alias `terralume` por padrão. O APK sai em `android/dist/Terralume-Offline.apk`. O WebView entrega os recursos do próprio APK pelo endereço local `https://terralume.local`. O manifesto inclui a permissão necessária ao WebView para carregar a origem HTTPS virtual. O aplicativo bloqueia requisições para origens externas.

Use `npm run test:offline` para verificar em Chromium o modo landscape, movimento por toque, perfil e recuperação do progresso com as chamadas à API bloqueadas. `npm run test:ui` continua testando a edição online.

## Instalação e execução

Use Node.js 20, 22 ou 24, com npm. A instalação do módulo SQLite pode requerer Python e um compilador C++ quando não houver binário disponível para a plataforma.

```bash
npm ci
npm run dev
```

Abra `http://localhost:5173` no computador que executa o servidor. O script mostra os endereços IPv4 da rede no terminal. O cliente e o servidor escutam em `0.0.0.0`. A porta padrão do WebSocket e do endpoint HTTP é 3001. O Vite encaminha `/ws` e `/status`, então os jogadores só precisam acessar a porta 5173.

```bash
npm test
npx playwright install chromium
npm run test:keyboard
npm run build
npm start
```

Depois do build, `npm start` serve a versão compilada na porta 3001, com WebSocket e arquivos do cliente no mesmo endereço. Execute os comandos na raiz do monorepo. Use `PORT` e `CLIENT_PORT` para escolher outras portas. Use `DB_PATH` para mudar o caminho do SQLite, cujo padrão é `data/terralume.sqlite`. `VITE_SERVER_HTTP` é opcional para um cliente que se conecta a uma origem dedicada.

O Chromium gerenciado pelo Playwright pode ser substituído por um já instalado usando `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Para apontar a suíte de teclado a uma instância em execução, defina também `PLAYWRIGHT_BASE_URL`.

## Arte de abertura

A imagem original apareceu no chat, mas o arquivo binário não foi disponibilizado neste workspace. Por isso, a tela de título exibe uma apresentação tipográfica sobre pergaminho até que a arte seja importada. Com o JPG ou PNG original disponível, instale o ImageMagick e execute:

```bash
npm run splash -- /caminho/arte-original.jpg
```

O script grava `client/public/assets/splash.jpg` e `splash.webp`, verifica o limite de 400.000 bytes do WebP e gera `splash.json` com a cor do papel amostrada dos quatro cantos. O navegador prefere WebP, usa o JPG como alternativa e oculta o título tipográfico assim que a arte carrega. O enquadramento é centralizado no topo, com `contain` abaixo de 3:2 e `cover` nas demais proporções.

## Como testar os marcos

| Marco | No navegador | Verificação automatizada |
| --- | --- | --- |
| 0 · Abertura | Redimensione para 16:9, 16:10, 4:3, 20:9 e 21:9. Abra Opções, ajuste os volumes e atualize a página. Clique em Jogar e observe as três etapas. Para induzir falha, rode só `npx vite client`, clique em Jogar, inicie `npx tsx server/src/index.ts` em outro terminal e clique em Tentar de novo. | `npm test -- splash` valida enquadramento, duração mínima, fases e nova tentativa. |
| 1 · Mapa | Explore caminhos, praça, casa a noroeste e lago a sudeste. Caminhe contra as árvores, o muro ou a água. Teste a ponte e avance até os limites da câmera. Abra `client/public/assets/vilarejo.json` no Tiled para editar as três camadas. | `npm test -- map` valida dimensões, spawn, colisão e tufos. |
| 2 · Jogador | Abra `/?debug=1`, segure ↑ + → ou ↑ + L, solte uma tecla e encoste na parede na diagonal. Experimente teclas opostas, mude de aba e abra o chat com Tab enquanto anda. Use `/?debug=1&latency=150` para simular 150 ms de ida e volta. No toque, mantenha o joystick na diagonal e pressione Espada ou Luva com outro dedo. | `npm test -- movement` testa teclado, oito direções, colisão e reconciliação sob latência. `npm run test:keyboard` testa a entrada física no Chromium. |
| 3 · Multiplayer | Abra uma janela normal e uma anônima. Entre com dois convidados e confirme nomes, contador online e ping. Ande, envie chat local, teste `/w player#2 oi` com o identificador exibido pelo destinatário e reabra uma janela com o token preservado. | `npm test -- multiplayer websocket` testa autenticação, SQLite, orçamento de movimento, protocolo, chat e dois clientes WebSocket reais. |
| 4 · Farm | Posicione-se diante de um tufo e use S. Conte 3,8 s até a recuperação. Em cortes repetidos, recolha o gralat passando por cima ou espere 10 s para ele expirar. Lute contra os monstros, observe o saldo e deixe um deles causar dano até o personagem voltar à praça. | `npm test -- farm` testa espada, luva, prazos, 50 mil sorteios, coleta, transações, monstros, corações e estatísticas. |

### Dois aparelhos na mesma Wi-Fi

1. Execute `npm run dev` no PC e copie do terminal o endereço IPv4 da rede, por exemplo `http://192.168.1.20:5173`.
2. Abra esse endereço no navegador do tablet conectado à mesma Wi-Fi. Entre também pelo computador. Se a página do tablet não conectar, permita acesso à porta 5173 no firewall do computador e verifique se a Wi-Fi permite comunicação entre dispositivos.
3. Caminhe com o personagem do PC e acompanhe a movimentação no tablet. Teste chat, abraço e coleta compartilhada. A solicitação de tela cheia e paisagem depende do navegador. O jogo usa FIT em qualquer orientação.

Duas abas com o mesmo armazenamento representam o mesmo convidado e a conexão mais recente assume a sessão. Use janela anônima, perfil separado ou outro aparelho para testar dois convidados distintos. Cada IP pode abrir cinco conexões WebSocket por minuto.

## Controles

| Ação | PC | Toque |
| --- | --- | --- |
| Mover | Setas ou I, J, K, L. As duas famílias podem ser combinadas. | Joystick à esquerda. |
| Espada | S | Espada à direita. |
| Luva | A | Luva à direita. |
| Abrir chat | Tab | Balão no canto superior esquerdo. |
| Enviar ou fechar | Enter ou Esc | Enviar ou ×. |
| Debug | F3 ou `?debug=1` | `?debug=1`. |

A luva levanta uma caixa à frente e, na próxima ação, empurra a caixa para adiante. Diante de outro jogador, ela anima um abraço quando as mãos estão livres. O nome padrão é `player`. Quando houver nomes iguais, use o identificador `player#número` para mensagens privadas. O chat local alcança 12 tiles, limitado a 120 caracteres e uma mensagem por segundo.

## Estrutura e configuração

- `client/src/config/keybinds.ts` contém os atalhos físicos. `client/src/ui/theme.ts` contém a paleta e a fonte local. Phaser usa `pixelArt`, `roundPixels` e escala FIT.
- `shared/config` contém constantes de jogo, dicas e distribuição de farm. No desenvolvimento, o modo watch recarrega o servidor e o Vite atualiza o cliente quando o código compartilhado muda. Em produção, alterações nas regras compartilhadas exigem novo build e reinício para que cliente e servidor usem os mesmos valores.
- `shared/movement.ts` contém o integrador por eixos, usado nos dois lados. Os intervalos em milissegundos são limitados a 50 por comando.
- `server/src/auth` contém convidados e limite de conexões. A persistência mantém contas, personagens, estatísticas e o histórico de créditos de gralats. Posição, corações, cores e tempo jogado são salvos ao desconectar e a cada 60 s. Saldo e estatísticas são gravados na ação correspondente.
- `server/src/world.ts` contém combate e farm. O prazo lógico de cada tufo é de 3.800 ms, o do item é de 10.000 ms e o de um monstro é de 15.000 ms. As mudanças ficam visíveis no próximo snapshot de 50 ms.
- Defina `SETTINGS_PATH` apontando para um JSON baseado em `shared/config/runtime.example.json` para ajustar o filtro do chat, raio e origens CORS/WebSocket. Envie `SIGHUP` ao processo Node em sistemas POSIX para ler o arquivo novamente. O valor padrão de origens é `["*"]`, adequado ao teste em rede local.
- `node scripts/map.mjs` regenera o mapa original e a folha de tiles por código usando Inkscape. O PNG e o JSON já vêm prontos. As animações e demais sprites também são geradas por código.

## Protocolo

`GET /status` retorna `{ online, version }`. O WebSocket em `/ws` usa JSON com `type`. Os esquemas Zod de entrada e saída estão em `shared/protocol.ts`.

| Direção | Mensagem | Dados |
| --- | --- | --- |
| → servidor | `hello` | Token de convidado opcional. |
| → servidor | `input` | `seq, x, y, axis, dtMs`. O vetor tem componentes inteiras de −1 a 1. `axis` informa qual eixo deve guiar o sprite numa diagonal. |
| → servidor | `action` | Intenção `sword` ou `glove`. |
| → servidor | `chat` | Texto do chat local ou comando `/w`. |
| → servidor | `ping` | Relógio monotônico local para medir o RTT. |
| ← servidor | `welcome` | Token e primeiro estado autoritativo. |
| ← servidor | `snapshot` | A cada 50 ms, posição local, `lastSeq`, corações, gralats, ocupação e entidades no raio de 14 tiles. |
| ← servidor | `chat`, `pong`, `error` | Mensagem roteada, carimbo do ping ou erro legível. |

O servidor ignora e registra mensagens malformadas, descarta sequências já processadas e limita o tempo simulado acumulado pelo relógio do servidor. O cliente prevê o movimento no frame atual, acumula a duração entre envios e reaplica comandos pendentes após cada snapshot. O deslocamento visual por correção pequena decai progressivamente e correções acima de 64 px são imediatas. Entidades remotas usam interpolação com 100 ms de atraso.

Quem tocar um gralat ativo primeiro recebe o crédito. Cada corte tem chance de 50% de soltar um item, que vale 1, 5 ou 10, com probabilidades de 70%, 25% e 5% entre os drops. Monstros soltam um item de valor uniforme entre 5 e 15. O saldo e o lançamento de auditoria são atualizados na mesma transação SQLite.

## Etapa 2 · Versão 0.2.0

A versão mantém o cliente Phaser, o servidor Node/WS e o SQLite da Etapa 1. As janelas de conta, perfil, inventário, social e admin usam DOM sobre o canvas. O tema padrão é natalino, com neve que o dono pode desligar ao vivo. A dependência adicional `nodemailer` atende ao envio SMTP e `@types/nodemailer` fornece as definições TypeScript.

### Ambiente

| Variável | Uso |
| --- | --- |
| `OWNER_EMAIL` | E-mail da conta que pode administrar. É comparado no servidor após verificação. |
| `SMTP_HOST`, `SMTP_PORT` | Host e porta do SMTP. O padrão é 587 com STARTTLS, ou TLS direto na porta 465. |
| `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Credenciais SMTP e remetente. |
| `TZ` | Fuso dos placares. O padrão é `America/Sao_Paulo`. |
| `SETTINGS_PATH` | JSON de configurações locais. A chave `game` aceita os campos de `shared/config/game.ts`. |
| `DB_PATH` | Arquivo SQLite. Use um arquivo separado para ensaiar ações de moderação e desligamento. |

Sem SMTP, o servidor de desenvolvimento imprime os códigos no terminal. Restrinja esse terminal a quem executa o servidor. Para partidas fora da rede de teste, configure SMTP com TLS e HTTPS para a aplicação.

A configuração de jogo é validada e recarregada no processo atual. Os valores gravados pelo painel permanecem no SQLite e têm precedência sobre o JSON. Use **Configurações → Ler configuração atual** como ponto de partida para editar valores. **Aplicar tema sazonal** muda o tema e a neve para todos os clientes. **Recarregar** aplica a configuração do arquivo e as opções persistidas. SIGHUP dispara a mesma leitura. No modo dev, alterações nos módulos TypeScript reiniciam automaticamente o servidor. O comando `npm start` mantém um supervisor para reinícios programados.

### Como testar os marcos 5 a 13

| Marco | No navegador | Automatizado |
| --- | --- | --- |
| 5 · Conta | Entre como convidado. Abra Identificar, digite o e-mail e use o código do terminal em dev. Confira personagem e saldo. Em outro convidado, tente entrar no mesmo e-mail para ver o aviso de troca. Use Sair no fluxo Identificar. | `npm test -- account migrations` |
| 6 · Perfil | Clique uma vez no próprio personagem. Use ←/→, toque no indicador ou deslize para mudar de página. Edite nome, bio, privacidade, cosméticos e cores. Em outra sessão, clique uma vez e depois faça um toque duplo no mesmo jogador para conferir o modo de leitura. | `npm test -- profile` e `npm run test:ui -- stage2` |
| 7 · Inventário | No perfil, abra um slot. Equipe o item do outro slot e veja a troca. Use 1/2 no teclado ou os botões de toque. Largue um item e recupere com A. | `npm test -- items` |
| 8 · PvP | Em dois convidados, use espada, bomba e arco para reduzir corações. Ao derrotar alguém, confira contadores e o retorno com três segundos de proteção. Deixe o atacante 60 s sem golpear para ver a recuperação do alignment. | `npm test -- alignment items farm` |
| 9 · Social | Em dois navegadores, dê nomes distintos, busque o outro em Amigos e aceite o pedido. Feche um navegador, envie `/w Nome mensagem` pelo outro e reabra para conferir o selo e o histórico. Abra Notícias e marque uma como lida. Confira Feedback, VIP e Ajuda. | `npm test -- social websocket` |
| 10 · Ranking | Em dois aparelhos, derrote um jogador e um monstro. Abra Pontuações e compare os dois rankings nos três períodos. O teste automatizado simula o fechamento mensal e a posição fora do top 50. | `npm test -- rankings` |
| 11 · Mapa | Abra Mapa nos dois aparelhos. Desligue **Aparecer no mapa** em um perfil. O ponto some para o outro em até dois segundos e continua visível para o dono. | `npm test -- world-map` |
| 12 · Admin | Configure `OWNER_EMAIL`, identifique o dono, entre no mundo e abra **Menu → Admin**. Confirme um novo código. Troque o tema, consulte Logs e teste moderação com uma conta descartável e banco separado. Confira que um jogador comum não recebe o painel. | `npm test -- admin` |
| 13 · Acabamento | Em landscape, use joystick e itens com dedos separados. Alterne rapidamente entre janelas, faça toque duplo e acompanhe FPS no debug com neve ligada. | `npm test -- traffic`, `npm run test:ui` e `npm run build` |

A suíte de interface completa usa Chromium. `npm run test:keyboard` executa somente os casos do teclado da Etapa 1. `npm run test:ui` executa teclado e interface da Etapa 2.

### Persistência, protocolo e regras

- As migrações SQLite são transacionais, numeradas por `PRAGMA user_version` e reaplicadas automaticamente ao abrir a versão antiga. Códigos são armazenados como HMAC, sessões autenticadas como hashes e o token antigo do convidado é migrado no primeiro login.
- `accounts`, `login_codes`, `sessions`, `characters`, `character_appearance`, `player_settings`, `character_stats`, `inventory_items` e `equipped_slots` guardam conta, perfil, preferências e itens. Inventário e preferências são gravados imediatamente. O relógio do servidor continua salvando a posição a cada 60 s.
- `friendships`, `friend_requests`, `private_messages`, `news`, `news_reads`, `feedback` e `vip` guardam os dados sociais. O nome genérico `player` fica fora da busca e do endereçamento por nome. O comando legado `/w player#ID` continua disponível para convidados online da Etapa 1.
- `ranking_scores`, `ranking_kills`, `ranking_months` e `awards` controlam períodos, deduplicação de abates e troféus. A semana é ISO, de segunda a domingo. Em empate, os IDs dos personagens definem a ordem.
- `admin_logs`, `bans`, `moderation` e `runtime_config` guardam auditoria, moderação e configuração. Ações privilegiadas exigem conta de dono e confirmação recente por e-mail. O HTML dos controles é servido sob essa autorização. Ajustes de gralats usam a mesma função transacional da Etapa 1 com o motivo `admin_adjustment`.
- Novos endpoints: `/api/account/{me,code,verify,logout}` para identificação, `POST /api/game` com comandos JSON discriminados por `kind`, e `/api/admin/{code,verify,ui,action}` para o dono. Use `Authorization: Bearer <token>`. Esquemas de jogo ficam em `shared/features.ts`, `shared/social.ts` e `shared/rankings.ts`. A validação do painel fica no servidor.
- O WebSocket mantém o protocolo anterior e acrescenta `useSlot`, `notice` e metadados de aparência, mundo e tema nos snapshots. O dono pode conceder VIP, que altera apenas aparência. O Menu mostra Loja e Guildas como futuras e Casas desativada. A regra futura da guilda está em `shared/config/guild.ts`.
- Atalhos novos em `client/src/config/keybinds.ts`: `1`/`2` para itens e setas esquerda/direita para páginas de perfil. O painel bloqueia a entrada de movimento enquanto está aberto.
