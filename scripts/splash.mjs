import { mkdir, rename } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

const input = process.argv[2]
if (!input) throw new Error('Uso: npm run splash -- caminho/arte-original.jpg (ImageMagick necessário)')
const assets = new URL('../client/public/assets/', import.meta.url)
const path = filename => new URL(filename, assets).pathname
await mkdir(assets, { recursive: true })
const convert = args => execFileSync('convert', args, { encoding: 'utf8' }).trim()
convert([input, '-auto-orient', '-strip', '-quality', '92', path('splash.tmp.jpg')])
convert([path('splash.tmp.jpg'), '-strip', '-resize', '1539x>', '-quality', '84', '-define', 'webp:target-size=399000', path('splash.tmp.webp')])
const paper = convert([path('splash.tmp.jpg'), '-gravity', 'NorthWest', '-crop', '5%x5%+0+0', '+repage', '-scale', '1x1!', '-format', '#%[hex:p{0,0}]', 'info:']).slice(0, 7)
await rename(path('splash.tmp.jpg'), path('splash.jpg'))
await rename(path('splash.tmp.webp'), path('splash.webp'))
console.log(`Arte importada. Cor do papel: ${paper}`)
const { writeFile } = await import('node:fs/promises')
await writeFile(path('splash.json'), JSON.stringify({ paper }))
