import type { ProfileView } from '../../shared/features.js'
import type Phaser from 'phaser'
import type { Direction } from '../../shared/movement.js'
import type { PlayerColors } from '../../shared/protocol.js'

const ink = '#2d2530'
const skin = '#e6b384'
const skinLight = '#f4cca0'
const hair = '#503338'
const hairLight = '#83534a'

export function playerTexture(scene: Phaser.Scene, colors: PlayerColors, direction: Direction, phase: number, look?: ProfileView['cosmetics']) {
  const key = `player:${Object.values(colors).join(':')}:${direction}:${phase}:${look ? Object.values(look).join('') : ''}`
  if (scene.textures.exists(key)) return key
  const texture = scene.textures.createCanvas(key, 24, 32)
  if (!texture) return '__MISSING'
  const c = texture.context
  const r = (x: number, y: number, w: number, h: number, color: string) => { c.fillStyle = color; c.fillRect(x,y,w,h) }
  const bob = phase === 2 ? 1 : 0
  const step = phase === 1 ? 2 : phase === 3 ? -2 : 0
  const side = direction === 'left' || direction === 'right'
  if (direction === 'left') { c.translate(24, 0); c.scale(-1, 1) }
  r(5,27,14,3,'#17272050')
  r(5, 24 + step, 6, 5, ink)
  r(13, 24 - step, 6, 5, ink)
  r(6, 25 + step, 4, 3, colors.Shoes)
  r(14, 25 - step, 4, 3, colors.Shoes)
  r(5, 13 + bob, 14, 12, ink)
  r(7, 14 + bob, 10, 10, colors.Coat)
  r(7, 21 + bob, 10, 2, colors.Belt)
  r(10, 21 + bob, 3, 2, '#c99a57')
  r(3, 15 + bob + Math.sign(step), 4, 8, ink)
  r(17, 15 + bob - Math.sign(step), 4, 8, ink)
  r(4, 16 + bob + Math.sign(step), 3, 4, colors.Sleeves)
  r(17, 16 + bob - Math.sign(step), 3, 4, colors.Sleeves)
  r(4, 20 + bob + Math.sign(step), 3, 2, colors.Glove)
  r(17, 20 + bob - Math.sign(step), 3, 2, colors.Glove)
  r(6,3+bob,12,2,ink)
  r(4,5+bob,16,9,ink)
  r(6,14+bob,12,2,ink)
  r(6,5+bob,12,9,hair)
  r(7,5+bob,9,2,hairLight)
  if (direction !== 'up') {
    r(side ? 12 : 7,8+bob,side ? 6 : 10,6,skin)
    r(side ? 15 : 8,8+bob,side ? 3 : 8,2,skinLight)
    r(15,10+bob,1,2,ink)
    if (!side) r(8,10+bob,1,2,ink)
    r(side ? 17 : 11,12+bob,2,1,'#a76f58')
  } else r(7, 12 + bob, 10, 2, '#70454a')
  if (look) {
    const shades = ['#503338','#975d4a','#505b92','#526941','#b48536']
    if (look.Head) r(7, 5 + bob, 10, 2, shades[look.Head])
    if (look.Hat) { r(4, 4 + bob, 16, 2, shades[look.Hat]); r(8, 1 + bob, 8, 3, shades[look.Hat]) }
    if (look.Accessory) r(14, 10 + bob, 5, 2, shades[look.Accessory])
    if (look.Body) r(9, 16 + bob, 6, 2, shades[look.Body])
    if (look.Shield) r(1, 16, 5, 8, shades[look.Shield])
    if (look.Sword) r(22, 12, 2, 11, shades[look.Sword])
  }
  texture.refresh()
  return key
}

export function worldTextures(scene: Phaser.Scene) {
  const draw = (key: string, w: number, h: number, paint: (g: Phaser.GameObjects.Graphics) => void) => {
    if (scene.textures.exists(key)) return
    const g = scene.make.graphics({ x: 0, y: 0 }, false)
    paint(g)
    g.generateTexture(key, w, h)
    g.destroy()
  }
  for (const [kind, color] of [['green', 0x56c477], ['blue', 0x5c97e6], ['red', 0xe45e65]] as const) {
    draw(`gem-${kind}`, 13, 18, g => {
      g.fillStyle(0x293934).fillPoints([{x:6,y:0},{x:12,y:5},{x:12,y:12},{x:6,y:17},{x:0,y:12},{x:0,y:5}], true)
      g.fillStyle(color).fillPoints([{x:6,y:2},{x:10,y:6},{x:10,y:11},{x:6,y:15},{x:2,y:11},{x:2,y:6}], true)
      g.fillStyle(0xffffff, .78).fillRect(4,5,2,5)
    })
  }
  for (const frame of [0, 1]) draw(`monster-${frame}`, 26, 24, g => {
    g.fillStyle(0x24372b, .45).fillEllipse(13,20,24,6)
    g.fillStyle(0x352c32).fillRoundedRect(1, 6 + frame, 24, 15 - frame, 6)
    g.fillStyle(0xa06497).fillRoundedRect(3, 8 + frame, 20, 11 - frame, 4)
    g.fillStyle(0xd387b3).fillRect(8,9+frame,9,3)
    g.fillStyle(0x312833).fillRect(7,14,3,3).fillRect(16,14,3,3)
    g.fillStyle(0xffdf9f).fillRect(8,14,1,1).fillRect(17,14,1,1)
  })
  draw('crate', 23, 23, g => {
    g.fillStyle(0x4c382c).fillRect(0,0,22,22)
    g.fillStyle(0xa57746).fillRect(2,2,18,18)
    g.fillStyle(0x6f4f33).fillRect(3,5,16,2).fillRect(3,14,16,2)
    g.lineStyle(3,0xc49559).lineBetween(4,4,18,18).lineBetween(4,18,18,4)
  })
}
