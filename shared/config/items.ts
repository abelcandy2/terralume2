export const ITEMS = {
  bomb: { name: 'Bomba', icon: '●' }, bow: { name: 'Arco', icon: '➶' },
  arrow: { name: 'Flechas', icon: '⟶' }, potion: { name: 'Poção', icon: '✚' },
} as const
export const ITEM_IDS = ['bomb','bow','arrow','potion'] as const
export const EQUIPPABLE = ['bomb','bow','potion'] as const
export const FUSE_MS = 2000
export const GROUND_ITEM_MS = 60_000
export const ITEM_COOLDOWN_MS = 450
