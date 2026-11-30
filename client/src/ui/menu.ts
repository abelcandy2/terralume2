import { offlineEdition } from '../offline/mode.js'
import { openRanking, openWorldMap } from './rankings.js'
import { z } from 'zod'
import { GAME_NAME, GAME_SUBTITLE, VERSION } from '../../../shared/config/index.js'
import { accountResult } from '../../../shared/account.js'
import { ok } from '../../../shared/features.js'
import { badges, newsRow, pmRow, searchPage, socialView, vipView, type SocialCommand } from '../../../shared/social.js'
import { KEYBINDS } from '../config/keybinds.js'
import { button, dialog, identify, message, request, show } from './account.js'
import { element, field, openProfile } from './profile.js'
import { openInventory } from './inventory.js'

const api = <T>(schema: z.ZodType<T>, body: SocialCommand) => request('/api/game', schema, body)
const date = (stamp: number) => new Intl.DateTimeFormat('pt-BR', { dateStyle:'short', timeStyle:'short' }).format(stamp)
const empty = (body: HTMLElement, records: readonly unknown[], label: string) => { if (!records.length) body.append(element('p',label)) }
function problem(body: HTMLElement, action: Promise<unknown>) {
  void action.catch(error => { body.append(element('p',message(error),'feature-error')) })
}

export class GameMenu {
  constructor(private readonly whisper: (name: string) => void) {}
  profile(id: number) {
    void openProfile(id, {
      inventory: (slot, back) => { void openInventory(slot,back) },
      ...(offlineEdition ? {} : {
      whisper: this.whisper, guild: this.guild,
      friend: async (target: number) => { await api(ok,{ kind:'friendRequest',id:target }) },
      }),
    })
  }
  guild = (back = this.open) => { show('Guildas',back).body.textContent = 'Em breve.' }

  open = () => {
    const { body, footer } = show(GAME_NAME)
    if (offlineEdition) {
      body.append(element('p','Jogo solo · progresso salvo neste aparelho'))
      const controls = element('div','','feature-fields')
      controls.append(button('Perfil',() => { void openProfile(undefined,{
        inventory:(slot,back) => { void openInventory(slot,back) },
      },this.open) }),button('Mapa',() => { void openWorldMap(this.open) }),button('Sobre',this.about))
      body.append(controls)
      footer.append(button('Ajuda',this.help))
      return
    }
    const tiles = element('div','','menu-grid')
    const options: { label:string; icon:string; action:() => void; badge?: 'news' | 'pm' | 'friends'; disabled?: boolean }[] = [
      { label:'Identificar', icon:'✉', action:() => { void identify(this.open) } },
      { label:'Notícias', icon:'▤', action:this.news, badge:'news' },
      { label:'Loja', icon:'◈', action:() => { show('Loja',this.open).body.textContent = 'Em breve.' } },
      { label:'VIP', icon:'★', action:this.vip },
      { label:'Sobre', icon:'ⓘ', action:this.about },
      { label:'Feedback', icon:'✎', action:this.feedback },
      { label:'Amigos', icon:'♟', action:this.friends, badge:'friends' },
      { label:'Guildas', icon:'⚑', action:() => this.guild() },
      { label:'Casas', icon:'⌂', disabled:true, action:() => {} },
      { label:'Pontuações', icon:'♜', action:() => openRanking(this.open) },
      { label:'Histórico de MP', icon:'▣', action:this.pm, badge:'pm' },
      { label:'Mapa', icon:'◫', action:() => { void openWorldMap(this.open) } },
    ]
    const marks: Partial<Record<'news'|'pm'|'friends',HTMLElement>> = {}
    for (const option of options) {
      const control = button('',option.action)
      control.append(element('span',option.icon,'menu-icon'), element('span',option.label))
      if (option.disabled) { control.disabled = true; control.append(element('small','Em breve')) }
      if (option.badge) {
        const badge = element('strong','','menu-badge')
        badge.hidden = true
        marks[option.badge] = badge
        control.append(badge)
      }
      tiles.append(control)
    }
    body.append(tiles)
    const update = () => {
      if (!body.isConnected || !dialog().open) return
      void api(badges,{kind:'badges'}).then(data => {
        for (const key of ['news','pm','friends'] as const) {
          const badge = marks[key]
          if (badge) { badge.hidden = data[key] === 0; badge.textContent = String(data[key]) }
        }
      }).catch(() => undefined).finally(() => { if (body.isConnected && dialog().open) setTimeout(update,2000) })
    }
    update()
    const help = button('Ajuda',this.help)
    help.className = 'feature-next'
    footer.append(help)
    void request('/api/account/me',accountResult).then(account => {
      if ('owner' in account && account.owner && body.isConnected) footer.prepend(button('Admin',() => this.admin()))
    }).catch(() => undefined)
  }

  private admin() { void import('./owner-access.js').then(({openOwnerAccess}) => openOwnerAccess(this.open)) }

  private help = () => {
    const { body } = show('Ajuda',this.open)
    const labels: Record<keyof typeof KEYBINDS,string> = { up:'Cima',down:'Baixo',left:'Esquerda',right:'Direita',sword:'Espada',glove:'Luva',chat:'Chat',send:'Enviar',close:'Fechar',debug:'Debug',slot1:'Item 1',slot2:'Item 2',profilePrev:'Página anterior',profileNext:'Próxima página' }
    const list = element('dl','','profile-data')
    for (const key of Object.keys(KEYBINDS) as (keyof typeof KEYBINDS)[]) {
      const keys = [KEYBINDS[key]].flat().map(code => code.replace(/^(Key|Digit|Arrow)/,''))
      list.append(element('dt',labels[key]),element('dd',keys.join(' / ')))
    }
    body.append(list)
  }
  private about = () => {
    const { body } = show('Sobre',this.open)
    body.append(element('h3',`${GAME_NAME} · ${GAME_SUBTITLE}`),element('p',`Versão ${VERSION}. Código, mapa e sprites originais do projeto.`),element('p','Respeite outros jogadores e mantenha informações pessoais fora do chat.'))
  }
  private vip = () => {
    const { body } = show('VIP',this.open)
    const status = element('p','Carregando…')
    body.append(status,element('p','Estrela ao lado do nome, nome dourado no chat e opções exclusivas de Hat e Accessory.'))
    problem(body,api(vipView,{kind:'vip'}).then(({ expires }) => { status.textContent = expires ? `Ativo até ${date(expires)}` : 'Inativo' }))
  }
  private news = () => {
    const { body } = show('Notícias',this.open)
    body.textContent = 'Carregando…'
    void api(z.array(newsRow),{kind:'news'}).then(records => {
      body.replaceChildren()
      empty(body,records,'Nenhuma notícia disponível.')
      for (const row of records) {
        const item = element('article','','feature-row')
        item.append(element('h3',row.title),element('small',date(row.created)),element('p',row.text))
        if (!row.read) item.append(button('Marcar como lida',() => problem(body,api(ok,{kind:'newsRead',id:row.id}).then(this.news))))
        body.append(item)
      }
    }).catch(error => { body.textContent = message(error) })
  }
  private feedback = () => {
    const { body } = show('Feedback',this.open)
    const cat = element('select')
    cat.setAttribute('aria-label','Categoria')
    for (const name of ['Sugestão','Bug','Outro']) cat.add(new Option(name,name))
    const text = element('textarea')
    text.maxLength = 500
    text.placeholder = 'Escreva seu feedback'
    text.setAttribute('aria-label','Feedback')
    const status = element('p')
    body.append(cat,text,button('Enviar',() => {
      status.textContent = 'Enviando…'
      const category = cat.value === 'Bug' || cat.value === 'Outro' ? cat.value : 'Sugestão'
      void api(ok,{kind:'feedback',category,text:text.value}).then(() => { text.value=''; status.textContent='Feedback enviado.' }).catch(error => { status.textContent=message(error) })
    }),status)
  }
  private friends = () => {
    const { body } = show('Amigos',this.open)
    const search = field('Buscar jogador')
    search.input.minLength = 2
    const results = element('div')
    const list = element('div','Carregando…')
    const refresh = () => {
      if (!list.isConnected || !dialog().open) return
      void api(socialView,{kind:'social'}).then(data => {
        list.replaceChildren(element('h3','Amigos'))
        empty(list,data.friends,'Nenhum amigo adicionado.')
        for (const row of data.friends) {
          const item = element('div','','feature-row')
          item.append(element('span',`${row.online ? '● Online' : '○ Offline'} · ${row.name}`))
          if (row.name !== 'player') item.append(button('Mensagem',() => this.whisper(row.name)))
          item.append(button('Remover',() => {
            if (confirm(`Remover ${row.name}?`)) problem(body,api(ok,{kind:'friendRemove',id:row.id}).then(this.friends))
          }))
          list.append(item)
        }
        list.append(element('h3','Pedidos pendentes'))
        empty(list,data.pending,'Nenhum pedido pendente.')
        for (const row of data.pending) {
          list.append(element('span',row.name),...([true,false] as const).map(accept => button(accept?'Aceitar':'Recusar',() => {
            problem(body,api(ok,{kind:'friendReply',id:row.id,accept}).then(this.friends))
          })))
        }
      }).catch(error => { list.textContent=message(error) }).finally(() => { if (list.isConnected && dialog().open) setTimeout(refresh,2000) })
    }
    const find = (page: number) => {
      results.textContent = 'Buscando…'
      void api(searchPage,{kind:'search',text: search.input.value,page}).then(data => {
        results.replaceChildren()
        empty(results,data.players,'Nenhum jogador encontrado.')
        for (const row of data.players) results.append(button(`＋ ${row.name}`,() => problem(body,api(ok,{kind:'friendRequest',id:row.id}).then(() => { results.textContent='Pedido enviado.' }))))
        if (page) results.append(button('Anterior',() => find(page-1)))
        if (data.more) results.append(button('Próxima',() => find(page+1)))
      }).catch(error => { results.textContent=message(error) })
    }
    const form = element('form')
    const submit = element('button','Buscar')
    form.append(search.label,submit)
    form.onsubmit = event => { event.preventDefault(); find(0) }
    body.append(form,results,list)
    refresh()
  }
  private pm = () => {
    const { body } = show('Histórico de MP',this.open)
    body.textContent = 'Carregando…'
    void api(z.array(pmRow),{kind:'pm'}).then(records => {
      body.replaceChildren()
      empty(body,records,'Nenhuma mensagem recebida.')
      for (const row of records) {
        const item = element('article','','feature-row')
        item.append(element('h3',`${row.read?'':'● '}${row.name}`),element('small',date(row.created)),element('p',row.text))
        if (!row.read) item.append(button('Marcar como lida',() => problem(body,api(ok,{kind:'pmRead',id:row.id}).then(this.pm))))
        if (row.name !== 'player') item.append(button('Responder',() => {
          problem(body,api(ok,{kind:'pmRead',id:row.id}).then(() => this.whisper(row.name)))
        }))
        body.append(item)
      }
    }).catch(error => { body.textContent=message(error) })
  }
}
