import { volumes } from './splash.js'

let audio: AudioContext | undefined
let musicStarted = false

export function unlockAudio() {
  try {
    audio ??= new AudioContext()
    void audio.resume().catch(() => undefined)
  } catch { /* dispositivo sem Web Audio */ }
}

function note(frequency: number, start: number, duration: number, volume: number, type: OscillatorType) {
  if (!audio || audio.state !== 'running' || volume <= 0) return
  const oscillator = audio.createOscillator()
  const envelope = audio.createGain()
  oscillator.type = type
  oscillator.frequency.value = frequency
  envelope.gain.setValueAtTime(.0001, start)
  envelope.gain.exponentialRampToValueAtTime(volume, start + .02)
  envelope.gain.exponentialRampToValueAtTime(.0001, start + duration)
  oscillator.connect(envelope).connect(audio.destination)
  oscillator.start(start)
  oscillator.stop(start + duration)
}

export function startMusic() {
  if (!audio || musicStarted) return
  musicStarted = true
  const play = () => {
    if (!audio || document.hidden) return
    for (const [index, hz] of [262, 0, 330, 392, 440, 392, 330, 294, 262, 0, 294, 330, 392, 330, 294, 0].entries()) {
      if (hz) note(hz, audio.currentTime + index * .42, .37, volumes.music * .045, 'sine')
    }
  }
  play()
  setInterval(play, 6720)
}

export function effect(kind: 'sword' | 'glove' | 'collect') {
  if (!audio) return
  note(kind === 'collect' ? 660 : kind === 'sword' ? 165 : 294, audio.currentTime, .14, volumes.sound * .07, 'triangle')
}
