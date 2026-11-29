export const SPLASH_MIN_MS = 600
export const splashFit = (width: number, height: number) => width / height < 1.5 ? 'contain' : 'cover'

export async function loadEntry<Map, Character>(
  getMap: () => Promise<Map>,
  connect: (progress: (phase: 'character') => void) => Promise<Character>,
  report: (phase: 'map' | 'connection' | 'character' | 'ready') => void,
  wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
) {
  const minimum = wait(SPLASH_MIN_MS)
  try {
    report('map')
    const map = await getMap()
    report('connection')
    const character = await connect(report)
    await minimum
    report('ready')
    return { map, character }
  } catch (err) {
    await minimum
    throw err
  }
}
