export const ALIGNMENT_INITIAL = 50
export const ALIGNMENT_RECOVERY_MS = 60_000
export const ALIGNMENT_HIT = 2
export const ALIGNMENT_KILL = 10
export const RESPAWN_PROTECTION_MS = 3_000

export function alignmentColor(value: number) {
  const part = Math.max(0, Math.min(100, value)) / 50
  const red = [115,21,24], white = [255,255,255], yellow = [244,201,35]
  const a = part <= 1 ? red : white
  const b = part <= 1 ? white : yellow
  const factor = part <= 1 ? part : part - 1
  return `rgb(${a.map((n,i) => Math.round(n + (b[i] - n) * factor)).join(', ')})`
}
