import { offlineEdition } from '../offline/mode.js'
import { KEYBINDS } from '../config/keybinds.js'
import { alignmentColor } from '../../../shared/config/alignment.js'
import { ITEMS } from '../../../shared/config/items.js'
import { inventoryView } from '../../../shared/features.js'
import { COLORS_BY_NAME, COSMETICS } from '../../../shared/config/profile.js'
import { profileView, type ProfileCommand, type ProfileView } from '../../../shared/features.js'
import { volumes } from './splash.js'
import { button, message, request, show } from './account.js'

const cmd = (command: ProfileCommand) => request('/api/game', profileView, command)
export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, value = '', className = '') => {
  const node = document.createElement(tag)
  node.textContent = value
  node.className = className
  return node
}
export function applyPreferences(options: NonNullable<ProfileView['options']>) {
  volumes.music = options.music / 100
  volumes.sound = options.sound / 100
  document.documentElement.style.setProperty('--control-scale', String(options.controls / 100))
}
export const display = (value: string | number | null) => value === null ? 'Oculto' : value === '' ? 'Not set' : String(value)
const stats: [keyof ProfileView['stats'], string][] = [
  ['kills','Abates'], ['baddy_kills','Baddy Kills'], ['spar_wins','Spar Wins'], ['spar_losses','Spar Losses'],
  ['carnival_wins','Carnival Wins'], ['ctf_wins','CTF Wins'], ['kill_streak','Kill Streak'],
  ['baddy_streak','Baddy Streak'], ['spar_streak','Spar Streak'],
]

export function avatar(profile: Pick<ProfileView, 'cosmetics' | 'colors'>, direction = 'down', portrait = false) {
  const canvas = element('canvas', '', portrait ? 'profile-portrait' : 'profile-sprite')
  canvas.width = 24
  canvas.height = 32
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const box = (x: number, y: number, w: number, h: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(x,y,w,h) }
  const { colors, cosmetics } = profile
  const hues = ['#503338','#975d4a','#505b92','#526941','#b48536']
  if (direction === 'left') { ctx.translate(24, 0); ctx.scale(-1,1) }
  box(6,5,12,11,hues[cosmetics.Head]); box(8,8,8,7,'#dfaa79')
  if (direction !== 'up') { box(14,11,2,2,'#27201a'); if (direction === 'down') box(9,11,2,2,'#27201a') }
  if (cosmetics.Hat) { box(6,4,13,3,hues[cosmetics.Hat]); box(9,1,7,3,hues[cosmetics.Hat]) }
  if (cosmetics.Accessory) box(13,10,5,2,hues[cosmetics.Accessory])
  if (portrait && cosmetics.Portrait) { box(4,4,2,13,hues[cosmetics.Portrait]); box(18,4,2,13,hues[cosmetics.Portrait]) }
  box(6,16,12,10,colors.Coat); box(7,17,10,cosmetics.Body || 1,hues[cosmetics.Body]); box(6,23,12,2,colors.Belt)
  box(3,17,3,5,colors.Sleeves); box(18,17,3,5,colors.Sleeves); box(3,22,3,2,colors.Glove); box(18,22,3,2,colors.Glove)
  box(6,26,5,4,colors.Shoes); box(13,26,5,4,colors.Shoes)
  if (cosmetics.Shield) box(1,17,4,8,hues[cosmetics.Shield])
  if (cosmetics.Sword) box(21,13,2,11,hues[cosmetics.Sword])
  return canvas
}

interface ProfileLinks {
  inventory?: (slot: 1 | 2, back: () => void) => void
  friend?: (id: number) => Promise<void>
  whisper?: (name: string) => void
  guild?: (back: () => void) => void
}

export async function openProfile(id?: number, links: ProfileLinks = {}, back?: () => void) {
  const { panel, body } = show('Perfil', back)
  body.textContent = 'Carregando…'
  try {
    const profile = await cmd({ kind: 'profile', id })
    if (panel.open && body.isConnected) render(profile, 0, links, back)
  }
  catch (error) { body.textContent = message(error) }
}

function render(profile: ProfileView, index: number, links: ProfileLinks, back?: () => void) {
  const { panel, body, title, footer } = show(profile.name, back)
  const redraw = (page: number) => render(profile, (page + 3) % 3, links, back)
  title.prepend(avatar(profile, 'down', true), element('span', profile.online ? '● ' : '○ ', profile.online ? 'profile-online' : 'profile-offline'))
  if (offlineEdition) title.append(' · Local')
  if (profile.owner) title.append(' [ADM]')
  panel.onkeydown = event => {
    if (event.code !== KEYBINDS.profilePrev && event.code !== KEYBINDS.profileNext) return
    event.preventDefault()
    redraw(index + (event.code === KEYBINDS.profileNext ? 1 : -1))
  }
  let start = 0
  body.ontouchstart = event => { start = event.changedTouches[0]?.clientX ?? 0 }
  body.ontouchend = event => {
    const dx = (event.changedTouches[0]?.clientX ?? start) - start
    if (Math.abs(dx) > 45) redraw(index + (dx < 0 ? 1 : -1))
  }
  if (index === 0) {
    const layout = element('div', '', 'profile-layout')
    const data = element('dl', '', 'profile-data')
    const duration = profile.time === null ? null : `${Math.floor(profile.time / 60)} m ${profile.time % 60} s`
    for (const [label, value, style] of [
      ['🌐 País', profile.country], ['Language', profile.language], ['Gênero', profile.gender], ['Birthday', profile.birthday],
      ['Tempo online', duration], ['Gralats', profile.gralats, 'profile-money'], ['Alignment', profile.alignment, 'profile-alignment'],
    ] as const) {
      const result = element('dd', display(value), style ?? '')
      if (style === 'profile-alignment') result.style.color = alignmentColor(profile.alignment)
      data.append(element('dt', label), result)
    }
    const preview = element('div', '', 'profile-preview')
    preview.append(avatar(profile))
    if (profile.bio) preview.append(element('p', profile.bio))
    const items = element('div', '', 'profile-slots')
    for (const slot of [1, 2] as const) {
      const item = button(`Slot ${slot}`, () => links.inventory?.(slot, () => redraw(index)))
      item.disabled = !profile.own || !links.inventory
      items.append(item)
      if (profile.own && links.inventory) void request('/api/game', inventoryView, { kind: 'inventory' }).then(data => {
        const equipped = data.slots.find(entry => entry.slot === slot)?.item
        item.textContent = equipped ? `${slot} · ${ITEMS[equipped].name}` : `Slot ${slot} · vazio`
      }).catch(() => undefined)
    }
    layout.append(data, preview, items)
    body.append(layout)
  } else if (index === 1) {
    const columns = element('div', '', 'stat-columns')
    for (const group of [stats.slice(0,6), stats.slice(6)]) {
      const list = element('dl', '', 'profile-data')
      for (const [key, label] of group) list.append(element('dt', label), element('dd', String(profile.stats[key]), 'profile-stat'))
      columns.append(list)
    }
    body.append(columns)
  } else {
    body.append(element('h3', 'Troféus'))
    if (!profile.awards.length) body.append(element('p','Nenhum troféu conquistado.'))
    for (const award of profile.awards) body.append(element('p', `🏆 ${award.tipo} · ${award.period_key} · ${award.position}º · ${award.metric === 'kills' ? 'Abates' : 'Monstros'}`))
  }
  const indicator = button(`${index + 1} / 3`, () => redraw(index + 1))
  indicator.className = 'feature-indicator'
  footer.append(indicator)
  if (profile.own) {
    const edit = button('Editar', () => editProfile(profile, 0, links, back))
    edit.className = 'feature-next'
    footer.append(edit)
  } else {
    if (links.friend) footer.append(button('Adicionar amigo', () => { void links.friend?.(profile.id).then(() => body.append(element('p','Pedido enviado.'))).catch(error => body.append(element('p', message(error)))) }))
    if (links.whisper && profile.name !== 'player') footer.append(button('Mensagem', () => links.whisper?.(profile.name)))
  }
}

function editProfile(profile: ProfileView, tab: number, links: ProfileLinks, back?: () => void) {
  const { panel, body, footer } = show('Editar perfil', () => render(profile, 0, links, back))
  panel.onkeydown = null
  const tabs = element('nav')
  for (const [index, name] of ['Informação','Opções','Personagem'].entries()) {
    const control = button(name, () => editProfile(profile, index, links, back))
    control.disabled = index === tab
    tabs.append(control)
  }
  body.append(tabs)
  const status = element('p')
  status.setAttribute('role','status')
  const save = (command: ProfileCommand) => {
    status.textContent = 'Salvando…'
    void cmd(command).then(result => {
      if (result.options) {
        applyPreferences(result.options)
        window.dispatchEvent(new Event('terralume:preferences'))
      }
      editProfile(result, tab, links, back)
    }).catch(error => {
      if (status.isConnected) status.textContent = message(error)
      else panel.querySelector('.feature-body')?.append(element('p',message(error),'feature-error'))
    })
  }
  if (tab === 0) {
    body.append(element('p',offlineEdition ? 'Esses dados estão salvos neste aparelho' : 'Esses dados estão salvos no servidor'), button('Apagar Dados', () => {
      if (confirm('Voltar o nome para player? Os outros dados serão preservados.')) save({ kind: 'profileReset' })
    }))
    if (links.guild) body.append(button('Guildas', () => links.guild?.(() => editProfile(profile, tab, links, back))))
    const rows = element('div', '', 'feature-fields')
    const fields = {
      name: field('Usuário', profile.name), country: field('País', profile.country ?? ''),
      language: field('Language', profile.language), timezone: field('Timezone', profile.timezone),
      gender: field('⚥ Gênero', profile.gender ?? ''), birthday: field('Birthday', profile.birthday ?? '', 'date'),
      bio: field('Bio', profile.bio),
    }
    fields.bio.input.maxLength = 200
    Object.values(fields).forEach(item => rows.append(item.label))
    body.append(rows)
    footer.append(button('Salvar', () => save({ kind: 'profileInfo', info: {
      name: fields.name.input.value, country: fields.country.input.value, language: fields.language.input.value,
      timezone: fields.timezone.input.value, gender: fields.gender.input.value, birthday: fields.birthday.input.value, bio: fields.bio.input.value,
    } })))
  } else if (tab === 1 && profile.options) {
    const options = { ...profile.options }
    const labels = { music: 'Música', sound: 'Sons', controls: 'Tamanho dos controles', names: 'Mostrar nomes', map: 'Aparecer no mapa', gralats: 'Ocultar gralats', time: 'Ocultar tempo online', gender: 'Ocultar gênero', birthday: 'Ocultar aniversário', country: 'Ocultar país' }
    for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
      const value = options[key]
      const { label, input } = field(labels[key], String(value), typeof value === 'number' ? 'range' : 'checkbox')
      if (typeof value === 'number') {
        input.min = key === 'controls' ? '80' : '0'
        input.max = key === 'controls' ? '150' : '100'
        input.value = String(value)
        input.oninput = () => {
          if (key === 'music' || key === 'sound' || key === 'controls') options[key] = Number(input.value)
          applyPreferences(options)
        }
      } else {
        input.checked = value
        input.disabled = profile.owner && key !== 'names' && key !== 'map'
        input.onchange = () => { if (key !== 'music' && key !== 'sound' && key !== 'controls') options[key] = input.checked }
      }
      body.append(label)
    }
    footer.append(button('Salvar', () => save({ kind: 'profileOptions', options })))
  } else {
    const look = { ...profile, cosmetics: { ...profile.cosmetics }, colors: { ...profile.colors } }
    const choices = element('div', '', 'feature-fields')
    const preview = element('div', '', 'preview-directions')
    const update = () => preview.replaceChildren(...['left','down','right'].map(direction => avatar(look,direction)))
    update()
    const icons = ['♜','☺','✦','◆','⬟','⚔','▣']
    COSMETICS.forEach((key, i) => choices.append(button(`${icons[i]} ${key}`, () => {
      const select = element('div', '', 'cosmetic-options')
      for (let option = 0; option <= (!offlineEdition && (key === 'Hat' || key === 'Accessory') ? 4 : 3); option++) {
        select.append(button(option === 4 ? 'VIP' : `Opção ${option + 1}`, () => {
          look.cosmetics[key] = option
          update()
          select.remove()
        }))
      }
      body.querySelector('.cosmetic-options')?.remove()
      choices.after(select)
    })))
    body.append(choices, preview, button('Mudar cores', () => colorPicker(look, () => editProfile(profile, tab, links, back), () => save({ kind: 'profileLook', colors: look.colors, cosmetics: look.cosmetics }))))
    footer.append(button('Salvar', () => save({ kind: 'profileLook', cosmetics: look.cosmetics, colors: look.colors })))
  }
  body.append(status)
}

export function field(label: string, value = '', type = 'text') {
  const caption = element('label', label)
  const input = element('input')
  input.type = type
  input.value = value
  caption.append(input)
  return { label: caption, input }
}

function colorPicker(look: ProfileView, back: () => void, apply: () => void) {
  const { body, footer } = show('Mudar cores', back)
  const layout = element('div', '', 'stat-columns')
  const rows = element('div')
  const preview = element('div')
  const update = () => {
    preview.replaceChildren(avatar(look))
    rows.replaceChildren()
    for (const key of Object.keys(look.colors) as (keyof typeof look.colors)[]) {
      const color = look.colors[key]
      const name = Object.entries(COLORS_BY_NAME).find(([,rgb]) => rgb === color)?.[0] ?? color
      const swatch = button(`${key} · ${name}`, () => {
        const palette = element('div', '', 'feature-fields')
        for (const [colorName, rgb] of Object.entries(COLORS_BY_NAME)) {
          const choice = button(colorName, () => { look.colors[key] = rgb; update() })
          choice.style.borderColor = rgb
          palette.append(choice)
        }
        rows.querySelector('.feature-fields')?.remove()
        swatch.after(palette)
      })
      swatch.className = 'profile-swatch'
      swatch.style.setProperty('--swatch',color)
      rows.append(swatch)
    }
  }
  update()
  layout.append(rows, preview)
  body.append(layout)
  footer.append(button('Aplicar', apply))
}
