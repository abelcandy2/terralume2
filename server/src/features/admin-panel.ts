type Field = readonly [key: string, label: string, type?: string, value?: string]
type Action = readonly [name: string, label: string, fields?: readonly Field[], confirm?: boolean]
const id = ['target','ID','number'] as const
const pos = [['x','X','number'],['y','Y','number']] as const
const yes = (name: string, label: string): Field => [name,label,'checkbox']
const tooltip = (name: string, label: string, options: string): Field => [name,label,'select',options]
const minutes = ['minutes','Minutos','number','60'] as const
const tabs: readonly (readonly [string,readonly Action[]])[] = [
  ['Jogadores',[
    ['players','Buscar jogadores online',[['query','Nome ou ID','text']]],
    ['goto','Ir até',[id]], ['bring','Trazer',[id]],['kick','Kick',[id],true],
    ['mute','Mutar / Desmutar',[id,yes('muted','Mutado')]],
    ['ban','Banir conta e IP',[id,['reason','Motivo','text'],minutes],true],
    ['inventory','Ver inventário',[id]],['transactions','Ver transações',[id]],
  ]],
  ['Economia e Itens',[
    ['gralats','Ajustar gralats',[id,['delta','Valor com sinal','number']],true],
    ['items','Ajustar itens',[id,tooltip('item','Item','bomb|bow|arrow|potion'),['delta','Quantidade com sinal','number']],true],
    ['clearGround','Limpar chão',[],true],
    ['transactions','Transações filtradas',[['target','ID (opcional)','number?'],tooltip('reason','Motivo','|grass_drop|monster_drop|guild_create|admin_adjustment')]],
  ]],
  ['Mundo',[
    ['spawn','Criar monstros',[...pos,tooltip('monster','Tipo','slime|floresta'),['count','Quantidade','number','1']]],
    ['respawn','Forçar respawn',[tooltip('what','Alvo','grass|monsters')],true],
    ['announce','Anúncio global',[['text','Mensagem','text']]],
    ['teleport','Teleportar',[...pos]],
  ]],
  ['Modos de Teste',[
    ['mode','Aplicar modo de teste',[tooltip('mode','Modo','invisible|god|speed|noclip'),yes('enabled','Ativo'),['speed','Velocidade','range','1.5']]],
  ]],
  ['Configurações',[
    ['config','Ler configuração atual'],
    ['season','Aplicar tema sazonal',[tooltip('season','Tema','christmas|none'),yes('snow','Neve')]],
    ['applyConfig','Aplicar ao vivo',[['settings','Configuração JSON','json']]],
    ['reloadConfig','Recarregar'],
  ]],
  ['Notícias',[
    ['newsList','Listar notícias'],['newsSave','Criar ou editar',[['target','ID para editar (opcional)','number?'],['title','Título','text'],['text','Texto','textarea']]],
    ['newsDelete','Apagar notícia',[id],true],
  ]],
  ['Feedback',[
    ['feedbackList','Listar feedback'],['feedbackRead','Marcar como lido',[id]],['feedbackDelete','Apagar feedback',[id],true],
  ]],
  ['VIP',[
    ['vipList','Listar VIP ativos'],['vipSet','Conceder VIP',[id,minutes]],['vipRemove','Remover VIP',[id],true],
  ]],
  ['Servidor',[
    ['save','Salvar tudo'],['server','Agendar operação',[tooltip('kind','Operação','shutdown|restart'),['seconds','Contagem em segundos','number','10']],true],
  ]],
  ['Banimentos e Logs',[
    ['bans','Listar banimentos'],['unban','Desbanir',[id],true],['logs','Ver logs de ações'],
  ]],
]

export function adminMarkup() {
  const control = ([key,label,type='text',value='']: Field) => {
    if (type === 'select') return `<label>${label}<select name="${key}">${value.split('|').map(option => `<option value="${option}">${option || 'Todos'}</option>`).join('')}</select></label>`
    if (type === 'textarea' || type === 'json') return `<label>${label}<textarea name="${key}" data-type="${type}" rows="${type === 'json' ? 8 : 3}" required></textarea></label>`
    const optional = type.endsWith('?')
    return `<label>${label}<input name="${key}" type="${type.replace('?','')}" value="${value}" ${type === 'range' ? 'min=".5" max="3" step=".1"' : 'step="any"'} ${optional || type==='checkbox' ? '' : 'required'}></label>`
  }
  return `<nav class="admin-tabs">${tabs.map(([label],index)=>`<button type="button" data-tab="${index}">${label}</button>`).join('')}</nav>${tabs.map(([label,actions],index)=>`<section data-section="${index}" ${index ? 'hidden' : ''}><h3>${label}</h3>${actions.map(([name,label,fields=[],confirm])=>`<form class="admin-form" data-action="${name}" data-confirm="${Boolean(confirm)}">${fields.map(control).join('')}<button>${label}</button></form>`).join('')}</section>`).join('')}<pre class="admin-output" role="status"></pre>`
}
