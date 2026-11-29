import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const dir = new URL('../client/public/assets/', import.meta.url)
const w = 40
const h = 40
const names = ['grama', 'grama com flores', 'trilha', 'água', 'margem', 'laje', 'árvore', 'muro', 'telhado', 'casa', 'porta', 'mato', 'rocha', 'ponte', 'mato cortado', 'placa', 'canteiro', 'telhado esquerdo', 'telhado direito', 'janela', 'bandeira', 'cerca']
let seed = 13429
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2 ** 32
}
const grass = Array.from({ length: w * h }, () => random() < .17 ? 2 : 1)
const objects = Array(w * h).fill(0)
const collision = Array(w * h).fill(0)
const put = (arr, x, y, g) => { arr[y * w + x] = g }
const box = (arr, x, y, width, height, g) => {
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) put(arr, i, j, g)
}
box(grass, 17, 4, 4, 32, 3)
box(grass, 4, 20, 31, 4, 3)
box(grass, 16, 17, 9, 10, 3)
box(grass, 18, 18, 5, 7, 6)
box(grass, 8, 5, 7, 6, 3)
box(grass, 23, 21, 7, 2, 3)
box(grass, 27, 22, 7, 10, 5)
box(grass, 28, 23, 5, 8, 4)
for (let y = 22; y < 32; y++) for (let x = 27; x < 34; x++) put(collision, x, y, 8)
box(grass, 26, 25, 4, 2, 14)
box(collision, 26, 25, 4, 2, 0)
for (let i = 0; i < 40; i++) {
  for (const [x, y] of [[i,0],[i,39],[0,i],[39,i]]) {
    put(objects, x, y, 7)
    put(collision, x, y, 8)
  }
}
const solid = (x, y, id) => { put(objects, x, y, id); put(collision, x, y, 8) }
for (let i = 8; i < 16; i++) solid(i, 14, 8)
for (let x = 9; x <= 13; x++) {
  solid(x, 6, x === 9 ? 18 : x === 13 ? 19 : 9)
  solid(x, 7, x === 9 ? 18 : x === 13 ? 19 : 9)
  solid(x, 8, x === 11 ? 11 : x === 10 || x === 12 ? 20 : 10)
}
solid(14, 9, 16)
solid(17, 19, 21)
solid(23, 19, 21)
for (let x = 26; x < 34; x++) solid(x, 13, 22)
for (let x = 26; x < 34; x++) solid(x, 17, 22)
for (let y = 14; y < 17; y++) for (let x = 27; x <= 32; x++) put(grass, x, y, 17)
for (const [x,y] of [[13,16],[11,18],[9,19],[4,16],[5,13],[15,27],[24,31],[27,34],[33,32],[35,17],[36,10],[26,11],[24,10],[23,15],[32,7],[9,28],[13,33],[8,29],[6,25],[4,27],[35,28],[7,9],[4,6],[13,4],[23,5],[16,28],[34,20],[26,19],[25,28],[21,14]]) {
  solid(x, y, 7)
}
for (let y = 2; y < 38; y++) for (let x = 2; x < 38; x++) {
  const index = y * w + x
  if (objects[index] || grass[index] > 2 || (x > 17 && x < 23 && y > 17 && y < 25)) continue
  const roll = random()
  if (roll < .20) put(objects, x, y, 12)
  else if (roll < .225) solid(x, y, 13)
}
const layer = (id, name, data, visible = true) => ({ id, name, type: 'tilelayer', width: w, height: h, x: 0, y: 0, opacity: 1, visible, data })
const map = {
  compressionlevel: -1, height: h, width: w, infinite: false, orientation: 'orthogonal',
  renderorder: 'right-down', tiledversion: '1.11.2', tilewidth: 32, tileheight: 32, type: 'map', version: '1.10',
  nextlayerid: 4, nextobjectid: 1,
  layers: [layer(1, 'chão', grass), layer(2, 'objetos', objects), layer(3, 'colisão', collision, false)],
  tilesets: [{
    firstgid: 1, name: 'Terralume', columns: names.length, image: 'tiles.png', imagewidth: names.length * 32, imageheight: 32,
    margin: 0, spacing: 0, tilecount: names.length, tilewidth: 32, tileheight: 32,
    tiles: names.map((name, id) => ({ id, properties: [
      { name: 'nome', type: 'string', value: name },
      ...(id === 11 ? [{ name: 'cuttable', type: 'bool', value: true }, { name: 'cutGid', type: 'int', value: 15 }] : []),
    ] })),
  }],
}
writeFileSync(new URL('vilarejo.json', dir), JSON.stringify(map, null, 2) + '\n')

const rect = (x, y, width, height, color) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${color}"/>`
const poly = (points, color) => `<polygon points="${points}" fill="${color}"/>`
const full = color => rect(0, 0, 32, 32, color)
const flecks = (n, palette) => Array.from({length:n}, () => rect(~~(random()*30),~~(random()*30),1+~~(random()*3),1,palette[~~(random()*palette.length)])).join('')
const grassBase = full('#60964d') + flecks(22, ['#6a9f51','#548947','#78a859','#5b914a'])
const tuft = poly('4,28 3,21 7,23 8,15 12,22 15,10 18,19 23,12 23,22 29,17 26,28', '#284f34') + poly('6,26 7,20 11,24 11,18 15,24 16,13 19,24 22,16 23,25 27,20 25,28 8,29', '#448342') + poly('14,25 16,15 17,23 22,18 20,27', '#8eb75a')
const roof = full('#693d39') + rect(0,0,32,3,'#3e3333') + Array.from({length:4}, (_,row) => Array.from({length:5}, (_,col) => rect(col*8-(row%2)*4,4+row*7,7,5,row%2 ? '#a35c48' : '#b97152')+rect(col*8-(row%2)*4,4+row*7,7,1,'#d48a62')).join('')).join('')
const house = full('#d9ae75') + rect(0,0,32,5,'#553934') + rect(0,27,32,5,'#916c52') + rect(1,5,2,22,'#a07853') + rect(29,5,2,22,'#a07853') + rect(5,10,22,2,'#ebbd83')
const tiles = [
  grassBase,
  grassBase + rect(8,17,5,1,'#f4df97') + rect(10,15,1,5,'#fff0bc') + rect(22,7,4,1,'#dcc6e5') + rect(23,6,1,4,'#ead5f2') + rect(11,20,1,4,'#386943'),
  full('#c8a96a') + flecks(44,['#d5b777','#b7985d','#bfa063','#e0bf80']),
  full('#4a8f9a') + flecks(27,['#49909b','#5ea6a6','#408793']) + rect(5,10,12,1,'#6eb5ae') + rect(21,23,7,1,'#6cb0aa') + rect(11,12,4,1,'#60a7a5'),
  full('#719889') + flecks(28,['#9cab7b','#5a8e89','#7fa692','#b2b483']),
  full('#b5ac87') + rect(0,0,32,1,'#8d866b') + rect(0,15,32,1,'#918973') + rect(8,0,1,15,'#9c9379') + rect(23,16,1,16,'#9c9379') + flecks(16,['#aaa17d','#c4bb96']),
  poly('5,24 30,23 32,29 27,31 6,31 1,28','#385637') + rect(13,16,7,14,'#4a3930') + rect(15,19,2,10,'#987148') +
  poly('3,11 7,6 12,6 12,3 21,2 27,7 30,8 32,17 29,23 23,26 7,25 1,20 1,15','#254936') +
  poly('5,12 9,8 13,8 15,4 22,4 26,9 29,10 29,18 25,22 8,23 3,18','#3b7247') +
  poly('6,12 10,9 15,9 18,5 23,6 23,10 25,13 21,16 11,16 8,19 5,17','#629752') + rect(12,11,7,2,'#85b064') + rect(22,17,5,2,'#4f8350'),
  full('#6c6858') + rect(0,1,32,8,'#b4a383') + rect(1,11,14,8,'#90836b') + rect(17,11,14,8,'#a0987d') + rect(1,21,22,8,'#8c7f69') + rect(25,21,7,8,'#9e9179') + rect(2,12,11,1,'#b0a185'),
  roof, house, house + rect(9,8,14,24,'#503536') + rect(11,11,10,21,'#836347') + rect(13,12,1,19,'#654b38') + rect(19,21,2,2,'#eac77c'),
  tuft,
  poly('3,24 5,18 11,15 12,10 23,12 28,18 30,25 25,29 7,28','#4c5e51') + poly('5,24 8,18 13,17 14,12 22,13 26,19 24,24 16,26','#849084') + rect(13,16,8,2,'#a2a696'),
  full('#8a6746') + Array.from({length:6},(_,i)=>rect(0,i*6,32,5,i%2?'#b78a54':'#cc9b5c')).join('') + rect(0,0,32,3,'#5e4b39'),
  poly('4,27 8,23 10,25 15,22 17,25 23,23 29,27 25,29 7,29','#527d42') + rect(11,26,4,2,'#c4a46b') + rect(19,25,5,2,'#bd9a59'),
  rect(14,11,5,18,'#633d31') + rect(3,5,26,15,'#5c3f32') + rect(5,7,22,11,'#d3a66a') + rect(8,10,15,1,'#8f6849') + rect(8,14,11,1,'#8f6849'),
  full('#836747') + Array.from({length:5},(_,i)=>rect(0,i*7,32,3,'#a18055')+rect(5,i*7+2,6,2,'#679750')+rect(20,i*7+2,7,2,'#7ba758')).join(''),
  roof + rect(0,0,4,32,'#523838'), roof + rect(28,0,4,32,'#523838'),
  house + rect(9,9,14,14,'#63453a') + rect(11,11,10,9,'#6d9690') + rect(15,10,2,11,'#dfb584') + rect(10,15,12,2,'#dfb584'),
  rect(11,2,3,28,'#493b32') + poly('14,4 29,5 24,11 29,17 14,16','#a24e3f') + rect(18,7,3,6,'#efbd69') + rect(16,9,7,2,'#efbd69'),
  rect(0,12,32,5,'#99714b') + rect(0,22,32,5,'#7f5940') + rect(3,6,5,24,'#634a39') + rect(4,6,2,21,'#c19967'),
]
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${32 * tiles.length}" height="32" shape-rendering="crispEdges">${tiles.map((tile,i)=>`<svg x="${i*32}" width="32" height="32">${tile}</svg>`).join('')}</svg>`
execFileSync('inkscape', ['--pipe', '--export-filename='+new URL('tiles.png',dir).pathname], {input: svg})
