import { KEYBINDS } from './config/keybinds.js'
import { IDLE, type Direction, type Step, type Vector } from '../../shared/movement.js'

type Action = 'sword' | 'glove' | 'chat' | 'debug' | 'slot1' | 'slot2'
const directions = ['up', 'down', 'left', 'right'] as const
const movementCodes = new Set<string>(directions.flatMap(dir => [...KEYBINDS[dir]]))

export class Keyboard {
  readonly pressed = new Set<string>()
  private order = new Map<string, number>()
  private stamp = 0
  blocked = false

  constructor(private readonly changed: () => void, private readonly action: (action: Action) => void) {}

  attach(windowTarget: EventTarget = window, documentTarget: EventTarget = document) {
    windowTarget.addEventListener('keydown', this.keydown)
    windowTarget.addEventListener('keyup', this.keyup)
    windowTarget.addEventListener('blur', this.clear)
    documentTarget.addEventListener('visibilitychange', this.clear)
    return () => {
      windowTarget.removeEventListener('keydown', this.keydown)
      windowTarget.removeEventListener('keyup', this.keyup)
      windowTarget.removeEventListener('blur', this.clear)
      documentTarget.removeEventListener('visibilitychange', this.clear)
    }
  }

  private keydown = (raw: Event) => {
    const event = raw as KeyboardEvent
    const { code } = event
    if (code === KEYBINDS.chat) event.preventDefault()
    if (event.repeat || this.blocked) return
    if (movementCodes.has(code)) {
      event.preventDefault()
      if (this.pressed.has(code)) return
      this.pressed.add(code)
      this.order.set(code, ++this.stamp)
      this.changed()
    } else for (const action of ['sword', 'glove', 'chat', 'debug', 'slot1', 'slot2'] as const) {
      if (KEYBINDS[action] === code) {
        event.preventDefault()
        this.action(action)
        break
      }
    }
  }

  private keyup = (raw: Event) => {
    const { code } = raw as KeyboardEvent
    if (this.pressed.delete(code)) {
      this.order.delete(code)
      this.changed()
    }
  }

  clear = () => {
    this.pressed.clear()
    this.order.clear()
    this.changed()
  }

  vector(): Vector {
    if (this.blocked) return IDLE
    const rank = (dir: Direction) => Math.max(0, ...KEYBINDS[dir].map(code => this.order.get(code) ?? 0))
    const left = rank('left'), right = rank('right'), up = rank('up'), down = rank('down')
    const axis = Math.max(left, right) > Math.max(up, down) ? 'x' : 'y'
    return { x: Math.sign(right - left) as Step, y: Math.sign(down - up) as Step, axis }
  }
}

export function joystickVector(dx: number, dy: number, previous: Vector): Vector {
  if (Math.hypot(dx, dy) < 9) return IDLE
  const sector = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8
  const octants: ReadonlyArray<readonly [Step, Step]> = [[1,0], [1,1], [0,1], [-1,1], [-1,0], [-1,-1], [0,-1], [1,-1]]
  const [x, y] = octants[sector]
  const axis = x && y && x === previous.x && y === previous.y
    ? previous.axis
    : Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'
  return { x, y, axis }
}
