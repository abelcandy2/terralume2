import { expect, it, vi } from 'vitest'
import { applyMovement, normalized, type MoveInput, type Pose } from '../shared/movement.js'
import { Keyboard, joystickVector } from '../client/src/keyboard.js'
import { Prediction } from '../client/src/prediction.js'

const floor = { width: 40, height: 40, tile: 32, blocked: Array<number>(1600).fill(0) }
const initial: Pose = { x: 128, y: 128, direction: 'down' }
function controls() {
  const windowTarget = new EventTarget()
  const documentTarget = new EventTarget()
  const keyboard = new Keyboard(vi.fn(), vi.fn())
  keyboard.attach(windowTarget, documentTarget)
  const press = (type: string, code: string, repeat = false) => {
    windowTarget.dispatchEvent(Object.assign(new Event(type), { code, repeat, key: 'ignorado' }))
  }
  return { keyboard, windowTarget, documentTarget, press }
}
it('↑ e → formam uma diagonal normalizada, inclusive entre famílias de teclas', () => {
  const { keyboard, press } = controls()
  press('keydown', 'ArrowUp')
  press('keydown', 'ArrowRight')
  expect(keyboard.vector()).toEqual({ x: 1, y: -1, axis: 'x' })
  expect(Math.hypot(...Object.values(normalized(1, -1)))).toBeCloseTo(1)
  const pose = applyMovement(initial, keyboard.vector(), 50, floor)
  expect(pose.direction).toBe('right')
  expect(pose.x - initial.x).toBeCloseTo(initial.y - pose.y)
  expect(Math.hypot(pose.x - initial.x, pose.y - initial.y)).toBeCloseTo(7.2)
  press('keyup', 'ArrowRight')
  press('keydown', 'KeyL')
  expect(keyboard.vector()).toEqual({ x: 1, y: -1, axis: 'x' })
})
it('soltar uma tecla mantém a outra e opostas obedecem à mais recente sem repetir', () => {
  const { keyboard, press } = controls()
  press('keydown', 'ArrowUp')
  press('keydown', 'ArrowRight')
  press('keyup', 'ArrowUp')
  expect(keyboard.vector()).toMatchObject({ x: 1, y: 0 })
  press('keydown', 'KeyJ')
  press('keydown', 'ArrowRight', true)
  expect(keyboard.vector().x).toBe(-1)
  press('keyup', 'KeyJ')
  expect(keyboard.vector().x).toBe(1)
})
it('limpa as teclas ao perder foco ou mudar visibilidade', () => {
  const { keyboard, press, windowTarget, documentTarget } = controls()
  press('keydown', 'KeyL')
  windowTarget.dispatchEvent(new Event('blur'))
  expect(keyboard.pressed.size).toBe(0)
  press('keydown', 'KeyI')
  documentTarget.dispatchEvent(new Event('visibilitychange'))
  expect(keyboard.pressed.size).toBe(0)
})
it('desliza ao longo da parede e preserva a direção ao parar', () => {
  const blocked = [...floor.blocked]
  blocked[4 * 40 + 5] = 1
  const pose = applyMovement({ ...initial, x: 152, y: 144 }, { x: 1, y: 1, axis: 'y' }, 50, { ...floor, blocked })
  expect(pose.x).toBeCloseTo(152)
  expect(pose.y).toBeGreaterThan(149)
  expect(applyMovement(pose, { x: 0, y: 0, axis: 'x' }, 50, floor).direction).toBe('down')
})
it('joystick usa oito direções, zona morta e mantém o eixo no mesmo setor', () => {
  const idle = joystickVector(3, 2, { x: 1, y: 0, axis: 'x' })
  expect(idle).toMatchObject({ x: 0, y: 0 })
  const diagonal = joystickVector(-20, 22, idle)
  expect(diagonal).toEqual({ x: -1, y: 1, axis: 'y' })
  expect(joystickVector(-22, 20, diagonal)).toEqual(diagonal)
})
it('prediz imediatamente e reconcilia a cada 50 ms com RTT de 150 ms, sem retroceder', () => {
  let now = 0
  const incoming: { due: number; input: MoveInput }[] = []
  const outgoing: { due: number; state: Pose; seq: number }[] = []
  let server = initial, lastSeq = 0
  const prediction = new Prediction(initial, floor, input => incoming.push({ due: now + 75, input }), now)
  prediction.setVector({ x: 1, y: -1, axis: 'y' }, now)
  let last = prediction.rendered()
  for (now = 5; now <= 800; now += 5) {
    prediction.advance(now)
    for (const { input } of incoming.filter(entry => entry.due === now)) {
      server = applyMovement(server, input, input.dtMs, floor)
      lastSeq = input.seq
    }
    if (now % 50 === 0) outgoing.push({ due: now + 75, state: server, seq: lastSeq })
    for (const entry of outgoing.filter(entry => entry.due === now)) prediction.reconcile(entry.state, entry.seq)
    const pose = prediction.rendered()
    expect(pose.x - last.x).toBeCloseTo(144 / 200 / Math.SQRT2, 5)
    expect(last.y - pose.y).toBeCloseTo(144 / 200 / Math.SQRT2, 5)
    last = pose
  }
})
it('suaviza erro pequeno e salta ao receber correção grande', () => {
  const p = new Prediction(initial, floor, vi.fn(), 0)
  p.reconcile({ ...initial, x: 138 }, 0)
  expect(p.rendered().x).toBe(128)
  p.advance(50)
  expect(p.rendered().x).toBeGreaterThan(128)
  expect(p.rendered().x).toBeLessThan(138)
  p.reconcile({ ...initial, x: 300 }, 0)
  expect(p.rendered().x).toBe(300)
})
