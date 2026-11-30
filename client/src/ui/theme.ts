export const theme = {
  paper: '#ddd0ac',
  light: '#f2e5c4',
  ink: '#292016',
  muted: '#65513a',
  accent: '#ebc780',
  font: '"Crimson Text", Georgia, serif',
  admin: '#ffacb7',
  gold: '#f2c65b',
  green: '#216636',
  red: '#912e35',
  heart: '#f06a69',
  gem: '#80df9a',
} as const

export function applyTheme(root = document.documentElement) {
  for (const [key, value] of Object.entries(theme)) root.style.setProperty(`--${key}`, value)
}
