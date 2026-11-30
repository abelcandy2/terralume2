import { MAP_PATH } from '../../../shared/config/index.js'
import { mapView, rankingView, metric, period } from '../../../shared/rankings.js'
import { tiledSchema } from '../../../shared/map.js'
import { dialog, message, request, show } from './account.js'
import { element } from './profile.js'
import { theme } from './theme.js'

export function openRanking(back: () => void) {
  const { body } = show('Pontuações',back)
  const chooseMetric = element('select')
  chooseMetric.setAttribute('aria-label','Ranking')
  chooseMetric.add(new Option('Abates','kills')); chooseMetric.add(new Option('Monstros','monsters'))
  const choosePeriod = element('select')
  choosePeriod.setAttribute('aria-label','Período')
  for (const [label,value] of [['Dia','day'],['Semana','week'],['Mês','month']]) choosePeriod.add(new Option(label,value))
  const listing = element('div')
  body.append(chooseMetric,choosePeriod,listing)
  let serial = 0
  const update = () => {
    const updateId = ++serial
    listing.textContent = 'Carregando…'
    void request('/api/game',rankingView,{ kind:'ranking', metric:metric.parse(chooseMetric.value),period:period.parse(choosePeriod.value) }).then(data => {
      if (updateId !== serial) return
      listing.replaceChildren(element('p',data.key))
      if (!data.rows.length) listing.append(element('p','Nenhuma pontuação no período.'))
      const table = element('table','','rank-table')
      const head = element('tr')
      for (const label of ['Posição','Jogador','Pontos']) head.append(element('th',label))
      table.append(head)
      const add = (row: NonNullable<typeof data.self>, self: boolean) => {
        const record = element('tr','',self?'rank-self':'')
        record.append(element('td',String(row.position)),element('td',row.name),element('td',String(row.value)))
        table.append(record)
      }
      for (const row of data.rows) add(row,row.id === data.self?.id)
      if (data.self && data.self.position > 50) add(data.self,true)
      listing.append(table)
      if (!data.self) listing.append(element('p','Você ainda não pontuou neste período.'))
    }).catch(error => { if (updateId === serial) listing.textContent=message(error) })
  }
  chooseMetric.onchange = update
  choosePeriod.onchange = update
  update()
}

export async function openWorldMap(back: () => void) {
  const { body } = show('Mapa',back)
  const status = element('p','Carregando…')
  const canvas = element('canvas','','world-map')
  canvas.width = 760; canvas.height = 345
  canvas.setAttribute('aria-label','Mapa com jogadores online')
  const label = element('p','● Você · ● Amigos · ● Jogadores')
  body.append(status,canvas,label)
  const ctx = canvas.getContext('2d')
  if (!ctx) { status.textContent = 'Mapa indisponível.'; return }
  try {
    const raw = await fetch(MAP_PATH, { signal: AbortSignal.timeout(6000) })
    if (!raw.ok) throw new Error('Mapa indisponível.')
    const map = tiledSchema.parse(await raw.json())
    const ground = map.layers.find(layer => layer.name === 'chão')
    const objects = map.layers.find(layer => layer.name === 'objetos')
    const colors = [theme.paper,'#6c964e','#789d56','#be9e60','#548695','#849d8c','#b3aa84']
    const background = document.createElement('canvas')
    background.width = canvas.width; background.height = canvas.height
    const terrain = background.getContext('2d')
    const dw = canvas.width / map.width, dh = canvas.height / map.height
    if (terrain) {
      ground?.data.forEach((gid,i) => {
        terrain.fillStyle = colors[gid] ?? theme.paper
        terrain.fillRect(Math.floor((i % map.width)*dw),Math.floor(Math.floor(i/map.width)*dh),Math.ceil(dw)+1,Math.ceil(dh)+1)
      })
      objects?.data.forEach((gid,i) => {
        if (gid === 7 || gid === 8 || gid === 9) {
          terrain.fillStyle=gid===7?'#365539':'#715647'
          terrain.fillRect((i%map.width)*dw,Math.floor(i/map.width)*dh,dw,dh)
        }
      })
    }
    const update = () => {
      if (!body.isConnected || !dialog().open) return
      void request('/api/game',mapView,{kind:'worldMap'}).then(data => {
        status.textContent = `${data.points.length} no mapa`
        ctx.drawImage(background,0,0)
        ctx.font = 'bold 14px Georgia'
        for (const p of data.points) {
          const x=p.x/data.width*canvas.width, y=p.y/data.height*canvas.height
          ctx.beginPath()
          ctx.fillStyle=p.self?theme.gold:p.friend?'#7ceeff':theme.light
          ctx.arc(x,y,p.self?6:4,0,Math.PI*2)
          ctx.fill()
          ctx.strokeStyle=theme.ink; ctx.lineWidth=3
          ctx.strokeText(p.self?'Você':p.name,x+7,y-5)
          ctx.fillStyle=theme.light
          ctx.fillText(p.self?'Você':p.name,x+7,y-5)
        }
      }).catch(error => { status.textContent=message(error) }).finally(() => { if (body.isConnected && dialog().open) setTimeout(update,2000) })
    }
    update()
  } catch (error) { status.textContent=message(error) }
}
