# Vilarejo Terralume Online Classic

MMO 2D top-down de navegador. A Etapa 1 inclui abertura, o vilarejo, movimento em oito direções, convidados persistentes, chat, espada, luva, monstros e gralats.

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
