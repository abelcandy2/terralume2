import type { World } from '../world.js'
import type { Profiles } from './profile.js'
import type { Social } from './social.js'

export function worldMap(id: number, owner: boolean, world: World, profiles: Profiles, social: Social) {
  const friends = new Set(social.getFriends(id).map(friend => friend.id))
  return {
    width: world.map.width * world.map.tile,
    height: world.map.height * world.map.tile,
    points: [...world.players.values()].flatMap(player => {
      const self = id === player.id
      const profile = profiles.row.get(player.id)
      if (!profile) return []
      if (!self && !owner && (player.invisible || (!player.owner && !profiles.options(profile.accountId).map))) return []
      return [{ id:player.id, name:player.name, x:player.x, y:player.y, friend:friends.has(player.id), self }]
    }),
  }
}
