import { z } from 'zod'

const layer = z.object({ name: z.string(), type: z.literal('tilelayer'), data: z.array(z.number().int().nonnegative()) })
export const tiledSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  tilewidth: z.number().int().positive(),
  tileheight: z.number().int().positive(),
  layers: z.array(layer),
  tilesets: z.array(z.object({
    firstgid: z.number(), name: z.string(), image: z.string(),
    tiles: z.array(z.object({
      id: z.number(), properties: z.array(z.object({ name: z.string(), value: z.union([z.boolean(), z.number(), z.string()]) })),
    })).optional(),
  })),
})

export interface CollisionMap {
  width: number
  height: number
  tile: number
  blocked: readonly number[]
}

export interface GrassTile { id: number; x: number; y: number; cutGid: number }

export function readMap(raw: unknown) {
  const map = tiledSchema.parse(raw)
  if (map.tilewidth !== map.tileheight) throw new Error('O mapa precisa usar tiles quadrados.')
  const collision = map.layers.find(layer => layer.name === 'colisão')
  const objects = map.layers.find(layer => layer.name === 'objetos')
  if (!collision || !objects || collision.data.length !== map.width * map.height || objects.data.length !== map.width * map.height) {
    throw new Error('Camadas obrigatórias de colisão e objetos inválidas.')
  }
  const collisionMap: CollisionMap = { width: map.width, height: map.height, tile: map.tilewidth, blocked: collision.data }
  const cuttable = new Map<number, number>()
  for (const set of map.tilesets) for (const tile of set.tiles ?? []) {
    const props = Object.fromEntries(tile.properties.map(p => [p.name, p.value]))
    if (props.cuttable === true && typeof props.cutGid === 'number') cuttable.set(set.firstgid + tile.id, props.cutGid)
  }
  const grass = objects.data.flatMap((gid, id): GrassTile[] => {
    const cutGid = cuttable.get(gid)
    return cutGid === undefined ? [] : [{ id, cutGid, x: id % map.width, y: Math.floor(id / map.width) }]
  })
  return { map, collisionMap, grass }
}
