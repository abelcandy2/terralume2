export const theme = {
  paper: '#ddd0ac',
  light: '#f2e5c4',
  ink: '#292016',
  muted: '#65513a',
  accent: '#ebc780',
  font: '"Crimson Text", Georgia, serif',
  admin: '#ffacb7',
  festPaper: '#e6dcc7',
  festLight: '#fff0d1',
  festInk: '#241e20',
  festMuted: '#4d674e',
  festAccent: '#e7bf79',
  vipInk: '#725006',
  snow: '#fff5eb',
  gold: '#f2c65b',
  green: '#216636',
  red: '#912e35',
  heart: '#f06a69',
  gem: '#80df9a',
} as const

export function applyTheme(root = document.documentElement) {
  for (const [key, value] of Object.entries(theme)) root.style.setProperty(`--${key}`, value)
}


export function applySeason(season: 'christmas' | 'none', snow: boolean, root = document.documentElement) {
  const active = season === 'christmas'
  root.dataset.season = season
  root.dataset.snow = active && snow ? 'on' : 'off'
  root.style.setProperty('--paper',active ? theme.festPaper : theme.paper)
  root.style.setProperty('--light',active ? theme.festLight : theme.light)
  root.style.setProperty('--ink',active ? theme.festInk : theme.ink)
  root.style.setProperty('--muted',active ? theme.festMuted : theme.muted)
  root.style.setProperty('--accent',active ? theme.festAccent : theme.accent)
  root.style.setProperty('--vip-ink',theme.vipInk)
}
