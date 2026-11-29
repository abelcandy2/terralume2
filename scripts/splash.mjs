import { mkdir, rename, stat, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const input = process.argv[2]
if (!input) throw new Error('Uso: npm run splash -- caminho/arte-original.jpg (ImageMagick necessário)')
const assets = new URL('../client/public/assets/', import.meta.url)
const path = filename => fileURLToPath(new URL(filename, assets))
await mkdir(assets, { recursive: true })
const convert = args => execFileSync('convert', args, { encoding: 'utf8' }).trim()
convert([input, '-auto-orient', '-strip', '-quality', '92', path('splash.tmp.jpg')])
convert([path('splash.tmp.jpg'), '-strip', '-resize', '1539x>', '-quality', '84', '-define', 'webp:target-size=399000', path('splash.tmp.webp')])
const corners = ['NorthWest', 'NorthEast', 'SouthWest', 'SouthEast'].map(corner =>
  convert([path('splash.tmp.jpg'), '-gravity', corner, '-crop', '4%x4%+0+0', '+repage',
    '-scale', '1x1!', '-format', '%[hex:p{0,0}]', 'info:']).slice(0, 6),
)
const paper = '#' + [0, 2, 4].map(channel => {
  const values = corners.map(hex => Number.parseInt(hex.slice(channel, channel + 2), 16)).sort((a, b) => a - b)
  return Math.round((values[1] + values[2]) / 2).toString(16).padStart(2, '0')
}).join('')
for (const quality of [78, 68, 58, 45, 32]) {
  if ((await stat(path('splash.tmp.webp'))).size <= 400_000) break
  convert([path('splash.tmp.jpg'), '-strip', '-resize', '1539x>', '-quality', String(quality), path('splash.tmp.webp')])
}
if ((await stat(path('splash.tmp.webp'))).size > 400_000) throw new Error('Não foi possível reduzir a imagem a 400 KB.')
await rename(path('splash.tmp.jpg'), path('splash.jpg'))
await rename(path('splash.tmp.webp'), path('splash.webp'))
console.log(`Arte importada. Cor do papel: ${paper}`)
await writeFile(path('splash.json'), JSON.stringify({ paper }))
