import { SNAPSHOT_MS } from '../../../shared/config/index.js'
import type { readMap } from '../../../shared/map.js'
import type { ClientMessage, ServerMessage, Welcome } from '../../../shared/protocol.js'
import type { GameTransport } from '../net.js'
import { registerLocalApi } from './api.js'
import { createSoloGame } from './solo.js'

export class SoloTransport implements GameTransport {
  onMessage?: (msg: ServerMessage) => void
  onClosed?: (event: CloseEvent) => void
  private stop?: () => void
  private game?: ReturnType<typeof createSoloGame>
  private saveWarning = false

  constructor(private readonly map: ReturnType<typeof readMap>) {}

  async connect(phase: (phase: 'character') => void): Promise<Welcome> {
    phase('character')
    const game = createSoloGame(this.map,localStorage,performance.now())
    game.save()
    this.game=game
    const removeApi = registerLocalApi((path,body) => game.request(path,body,performance.now()))
    const save = () => {
      try { game.save(); this.saveWarning=false }
      catch {
        if (!this.saveWarning) this.onMessage?.({type:'notice',message:'O progresso local não pôde ser salvo. Verifique o espaço do aparelho.'})
        this.saveWarning=true
      }
    }
    const visibility = () => { if (document.hidden) save() }
    document.addEventListener('visibilitychange',visibility)
    document.addEventListener('terralume:save',save)
    const loop = setInterval(() => {
      if (!document.hidden) this.onMessage?.(game.tick(performance.now()))
    }, SNAPSHOT_MS)
    const autosave = setInterval(save,2000)
    this.stop = () => {
      clearInterval(loop)
      clearInterval(autosave)
      document.removeEventListener('visibilitychange',visibility)
      document.removeEventListener('terralume:save',save)
      save()
      removeApi()
    }
    return {type:'welcome',you:game.you(),token:'0'.repeat(64)}
  }

  send(msg: ClientMessage) {
    try { this.game?.send(msg,performance.now()) }
    catch (error) { this.onMessage?.({type:'error',message:error instanceof Error ? error.message : 'Ação indisponível.'}) }
  }

  close() {
    this.stop?.()
    this.stop=undefined
    this.game=undefined
  }
}
