import { offlineEdition } from './offline/mode.js'
import { GameMenu } from './ui/menu.js'
import { ProfileTap } from '../../shared/profile-input.js'
import { applyPreferences } from './ui/profile.js'
import { request } from './ui/account.js'
import { profileView } from '../../shared/features.js'
import Phaser from 'phaser'
import type { readMap } from '../../shared/map.js'
import { facing, IDLE, type Point, type Vector } from '../../shared/movement.js'
import type { PlayerView, SelfView, ServerMessage } from '../../shared/protocol.js'
import { playerTexture, worldTextures } from './art.js'
import { interpolate, SnapshotBuffer } from './interpolation.js'
import type { GameTransport } from './net.js'
import { Prediction } from './prediction.js'
import { volumes } from './ui/splash.js'
import { effect } from './ui/audio.js'
import { GameUI } from './ui/game-ui.js'
import { applySeason, theme } from './ui/theme.js'

export interface MapAssets {
  raw: unknown
  parsed: ReturnType<typeof readMap>
  atlas: string
}
interface Avatar {
  image: Phaser.GameObjects.Image
  label: Phaser.GameObjects.Text
  bubble: Phaser.GameObjects.Text
  fx: Phaser.GameObjects.Graphics
}
interface Bubble { text: string; until: number }

export class WorldScene extends Phaser.Scene {
  private readonly profileTap = new ProfileTap()
  private names = true
  private season?: 'christmas' | 'none'
  private snow = false
  private flakes?: Phaser.GameObjects.Graphics
  private lastSnow = 0
  private prediction!: Prediction
  private ui?: GameUI
  private menu?: GameMenu
  private objects!: Phaser.Tilemaps.TilemapLayer
  private you: SelfView
  private move = IDLE
  private readonly snapshots = new SnapshotBuffer()
  private readonly avatars = new Map<number, Avatar>()
  private readonly images = new Map<string, Phaser.GameObjects.Image>()
  private readonly bubbles = new Map<number, Bubble>()
  private grassState = new Set<number>()
  private follow!: Phaser.GameObjects.Zone
  private ping?: number
  private online = 1
  private pingAt = 0
  private actionAt = -Infinity
  private lastAction: SelfView['action'] = null
  private lastRendered?: Point

  constructor(private readonly assets: MapAssets, private readonly net: GameTransport, initial: SelfView, private readonly ready: () => void, private readonly failed: (err: unknown) => void) {
    super('Vilarejo')
    this.you = initial
  }

  preload() {
    this.cache.tilemap.add('vilarejo', { format: Phaser.Tilemaps.Formats.TILED_JSON, data: this.assets.raw })
    this.load.image('terrain', this.assets.atlas)
  }

  create() {
    try { this.createWorld() }
    catch (error) { this.failed(error) }
  }

  private createWorld() {
    this.input.addPointer(3)
    this.flakes = this.add.graphics().setScrollFactor(0).setDepth(2010)
    const map = this.make.tilemap({ key: 'vilarejo' })
    const tiles = map.addTilesetImage('Terralume', 'terrain')
    if (!tiles) throw new Error('Tileset Terralume indisponível.')
    const ground = map.createLayer('chão', tiles)
    const objects = map.createLayer('objetos', tiles)
    if (!ground || !objects) throw new Error('Camadas visuais do mapa indisponíveis.')
    this.objects = objects
    ground.setDepth(-2)
    objects.setDepth(-1)
    worldTextures(this)
    const icons = this.make.graphics({ x: 0, y: 0 }, false)
    icons.fillStyle(0x302b32).fillCircle(12,12,8).fillStyle(0xffb33b).fillRect(14,3,4,4).generateTexture('item-bomb',24,24)
    icons.clear().lineStyle(3,0xe8d4a8).lineBetween(2,18,19,4).fillStyle(0xe8d4a8).fillTriangle(21,2,10,5,17,13).generateTexture('item-arrow',24,24)
    icons.clear().fillStyle(0xffcb64,.55).fillCircle(72,72,70).fillStyle(0xff8f40,.5).fillCircle(72,72,49).generateTexture('item-blast',144,144)
    icons.clear().fillStyle(0x644328).fillRoundedRect(3,4,18,16,4).fillStyle(0xe9b769).fillRect(7,9,10,6).generateTexture('item-drop',24,24)
    icons.destroy()

    this.follow = this.add.zone(this.you.x, this.you.y, 1, 1)
    this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels)
      .centerOn(this.you.x, this.you.y).startFollow(this.follow, true, .16, .16)
    this.prediction = new Prediction(this.you, this.assets.parsed.collisionMap, input => {
      this.net.send({ type: 'input', ...input })
    }, performance.now())
    this.ui = new GameUI(msg => this.net.send(msg), vector => this.setVector(vector), action => {
      const t = performance.now()
      this.prediction.advance(t)
      this.prediction.flush()
      this.net.send({ type: 'action', action })
    })
    this.menu = new GameMenu(name => this.ui?.whisper(name))
    document.getElementById('game-menu')?.addEventListener('click',this.menu.open)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.ui?.dispose())
    void request('/api/game', profileView, { kind: 'profile' }).then(async profile => {
      if (!profile.options) return
      const pending = sessionStorage.getItem('terralume.volumeChanged') === 'yes'
      if (pending || !profile.optionsStored) {
        const options = { ...profile.options, music: Math.round(volumes.music*100), sound: Math.round(volumes.sound*100) }
        if (pending || options.music !== profile.options.music || options.sound !== profile.options.sound) {
          await request('/api/game', profileView, { kind:'profileOptions', options })
          sessionStorage.removeItem('terralume.volumeChanged')
        }
        applyPreferences(options)
      } else applyPreferences(profile.options)
      this.names = profile.options.names
    }).catch(() => undefined)
    window.addEventListener('terralume:preferences', this.refreshPreferences)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener('terralume:preferences', this.refreshPreferences))
    this.net.onMessage = msg => this.receive(msg)
    this.ui.updateHud(this.you, this.online, this.ping)
    this.drawAvatar(this.you, performance.now())
    this.ready()
  }

  private refreshPreferences = () => {
    void request('/api/game', profileView, { kind: 'profile' }).then(profile => {
      if (profile.options) this.names = profile.options.names
    }).catch(() => undefined)
  }

  private setVector(vector: Vector) {
    this.move = vector
    this.prediction.setVector(vector, performance.now())
  }

  private receive(msg: ServerMessage) {
    const now = performance.now()
    if (msg.type === 'snapshot') {
      const season = msg.season ?? 'none'
      const snow = Boolean(msg.snow)
      if (season !== this.season || snow !== this.snow) {
        this.season = season
        this.snow = snow
        applySeason(season,snow)
        this.flakes?.clear()
      }
      this.prediction.advance(now)
      this.prediction.setMode(msg.you.speed,msg.you.noclip)
      const teleported = this.you.spawnCount !== msg.you.spawnCount
      this.prediction.reconcile(msg.you, msg.you.lastSeq, teleported)
      if (teleported) {
        const pos = this.prediction.current()
        this.follow.setPosition(pos.x, pos.y)
        this.cameras.main.centerOn(pos.x, pos.y)
        this.cameras.main.flash(210, 220, 136, 118)
      }
      this.you = msg.you
      this.online = msg.online
      this.snapshots.add(msg, now)
      this.ui?.updateHud(this.you, this.online, this.ping)
      const next = new Set(msg.grass)
      for (const id of this.grassState) if (!next.has(id)) {
        const x = id % this.objects.layer.width, y = Math.floor(id / this.objects.layer.width)
        const original = this.assets.parsed.map.layers.find(layer => layer.name === 'objetos')
        const gid = original?.data[id]
        if (gid) this.objects.putTileAt(gid, x, y)
      }
      for (const tuft of this.assets.parsed.grass) {
        if (next.has(tuft.id) && !this.grassState.has(tuft.id)) this.objects.putTileAt(tuft.cutGid, tuft.x, tuft.y)
      }
      this.grassState = next
      if (this.you.action && this.you.action !== this.lastAction) {
        effect(this.you.action === 'sword' ? 'sword' : 'glove')
        this.actionAt = now
      }
      this.lastAction = this.you.action
    } else if (msg.type === 'chat') {
      this.ui?.chatLine(msg)
      if (!msg.private) this.bubbles.set(msg.id, { text: msg.text, until: now + 4100 })
    } else if (msg.type === 'pong') {
      this.ping = now - msg.stamp
      this.ui?.updateHud(this.you, this.online, this.ping)
    } else if ((msg.type === 'error' || msg.type === 'notice')) this.ui?.notice(msg.message)
  }

  private drawAvatar(p: PlayerView, now: number) {
    let entity = this.avatars.get(p.id)
    if (!entity) {
      const common = { fontFamily: theme.font, resolution: 2 }
      entity = {
        image: this.add.image(p.x, p.y, playerTexture(this, p.colors, p.direction, 0, p.cosmetics)).setOrigin(.5, .84),
        label: this.add.text(0, 0, p.name, { ...common, fontSize: '14px', color: '#fff0cd', stroke: '#26251d', strokeThickness: 3 }).setOrigin(.5, 1),
        bubble: this.add.text(0, 0, '', {
          ...common, fontSize: '15px', color: theme.ink, backgroundColor: theme.light, align: 'center',
          padding: { x: 7, y: 3 }, wordWrap: { width: 174, useAdvancedWrap: true },
        }).setOrigin(.5, 1).setVisible(false),
        fx: this.add.graphics(),
      }
      entity.image.setInteractive().on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        const rect = this.game.canvas.getBoundingClientRect()
        if (this.profileTap.accept(p.id, p.id === this.you.id, pointer.x * rect.width / this.scale.gameSize.width,
          pointer.y * rect.height / this.scale.gameSize.height, performance.now())) this.menu?.profile(p.id)
      })
      this.avatars.set(p.id, entity)
    }
    const phase = p.moving ? Math.floor(now / 91) % 4 : 0
    const x = Math.round(p.x), y = Math.round(p.y)
    entity.image.setTexture(playerTexture(this, p.colors, p.direction, phase, p.cosmetics)).setPosition(x, y).setDepth(y)
    entity.label.setVisible(this.names).setColor(p.owner ? theme.admin : p.vip ? theme.gold : theme.light).setText(p.owner ? `[ADM] ${p.name}` : p.vip ? `★ ${p.name}` : p.name).setPosition(x, y - 27).setDepth(2000)
    const chat = this.bubbles.get(p.id)
    entity.bubble.setVisible(Boolean(chat && chat.until > now))
    if (chat && chat.until > now) entity.bubble.setText(chat.text).setPosition(x, y - 46).setDepth(2001)
    const g = entity.fx.clear().setDepth(y + 1)
    if (p.action === 'sword') {
      const d = facing(p.direction)
      const angle = Math.atan2(d.y, d.x)
      const progress = p.id === this.you.id ? Math.min(1, (now - this.actionAt) / 230) : .52
      g.lineStyle(6, 0xc7e4da, 1 - progress * .7)
      g.beginPath().arc(x, y - 8, 23 + progress * 6, angle - .86, angle + .86).strokePath()
      g.lineStyle(2, 0xffefb8, 1 - progress * .7)
      g.beginPath().arc(x, y - 8, 27 + progress * 6, angle - .86, angle + .86).strokePath()
    } else if (p.action) {
      const d = facing(p.direction)
      g.fillStyle(p.action === 'hug' ? 0xf17991 : 0xeab775).fillCircle(x + d.x * 17, y - 9 + d.y * 15, 6)
    }
  }

  private image(key: string, texture: string, p: Point, visible: Set<string>, shift = 0, depth = 0) {
    visible.add(key)
    let sprite = this.images.get(key)
    if (!sprite) {
      sprite = this.add.image(p.x, p.y, texture).setOrigin(.5, .65)
      this.images.set(key, sprite)
    }
    sprite.setTexture(texture).setPosition(Math.round(p.x), Math.round(p.y + shift)).setDepth(p.y + depth)
  }

  update() {
    if (!this.ui) return
    const now = performance.now()
    if (this.season === 'christmas' && this.snow && this.flakes && now >= this.lastSnow) {
      this.lastSnow = now + 33
      this.flakes.clear()
      this.flakes.fillStyle(Phaser.Display.Color.HexStringToColor(theme.snow).color,.7)
      for (let n=0;n<44;n++) {
        const x = (n*97 + Math.sin(now/1900+n)*16 + 768) % 768
        const y = (n*59 + now*(.021 + n%4*.006)) % 432
        this.flakes.fillRect(x,y,n%5 ? 1 : 2,n%5 ? 1 : 2)
      }
    }
    if (!offlineEdition && now >= this.pingAt) {
      this.pingAt = now + 1000
      this.net.send({ type: 'ping', stamp: now })
    }
    this.prediction.advance(now)
    const local = this.prediction.rendered()
    const moved = Boolean(this.lastRendered && Math.hypot(local.x - this.lastRendered.x, local.y - this.lastRendered.y) > .04)
    this.lastRendered = local
    this.follow.setPosition(local.x, local.y)
    this.drawAvatar({ ...this.you, ...local, moving: moved && Boolean(this.move.x || this.move.y) }, now)
    this.ui.debugInfo(this.move, local.x, local.y, local.direction, this.game.loop.actualFps, this.ping)
    const frame = this.snapshots.at(now)
    const online = new Set([this.you.id])
    const visible = new Set<string>()
    if (frame) {
      const { a, b, alpha } = frame
      const chronological = alpha >= 1 ? b : a
      for (const p of interpolate(a.players, b.players, alpha)) { online.add(p.id); this.drawAvatar(p, now) }
      for (const m of interpolate(a.monsters, b.monsters, alpha)) {
        this.image(`m:${m.id}`, `monster-${Math.floor(now / (m.chasing ? 100 : 200)) % 2}`, m, visible)
        const sprite = this.images.get(`m:${m.id}`)
        if (m.variant === 'floresta') sprite?.setTint(0x91ce91)
        else sprite?.clearTint()
      }
      for (const gem of chronological.gems) {
        const color = gem.value === 1 ? 'green' : gem.value < 10 ? 'blue' : 'red'
        this.image(`g:${gem.id}`, 'gem-' + color, gem, visible, -6 + Math.round(Math.sin(now / 225 + gem.id) * 2))
      }
      for (const item of interpolate(a.items ?? [], b.items ?? [], alpha)) {
        this.image(`i:${item.id}`, `item-${item.kind}`, item, visible, item.kind === 'blast' ? 22 : 0)
      }
      for (const crate of interpolate(a.crates, b.crates, alpha)) {
        const held = crate.carrier !== null
        this.image(`c:${crate.id}`, 'crate', crate.carrier === this.you.id ? local : crate, visible, held ? -37 : 0, held ? 2 : 0)
      }
    }
    for (const [id, avatar] of this.avatars) if (!online.has(id)) {
      avatar.image.destroy(); avatar.label.destroy(); avatar.bubble.destroy(); avatar.fx.destroy()
      this.avatars.delete(id)
    }
    for (const [key, sprite] of this.images) if (!visible.has(key)) {
      sprite.destroy()
      this.images.delete(key)
    }
    for (const [id, chat] of this.bubbles) if (chat.until <= now) this.bubbles.delete(id)
  }
}

export function launchGame(assets: MapAssets, net: GameTransport, you: SelfView) {
  let game: Phaser.Game
  let timeout: ReturnType<typeof setTimeout>
  const loaded = new Promise<void>((resolve, reject) => {
    const done = () => { clearTimeout(timeout); resolve() }
    const fail = (err: unknown) => { clearTimeout(timeout); reject(err) }
    timeout = setTimeout(() => fail(new Error('O mapa demorou a abrir.')), 8000)
    game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      width: 768, height: 432,
      backgroundColor: '#2b4034',
      pixelArt: true, roundPixels: true,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene: [new WorldScene(assets, net, you, done, fail)],
      banner: false, audio: { noAudio: true },
    })
  })
  return {
    loaded,
    destroy: () => { clearTimeout(timeout); game?.destroy(true) },
  }
}
