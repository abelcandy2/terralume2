import type { InventoryView, ItemId, SlotId } from '../../../shared/features.js'
import type { Store } from '../db.js'

export function createInventory({ db }: Store) {
  const slots = db.prepare<[number], InventoryView['slots'][number]>('SELECT slot,item_id AS item FROM equipped_slots WHERE character_id=? ORDER BY slot')
  const items = db.prepare<[number], InventoryView['items'][number]>('SELECT item_id AS item,quantity FROM inventory_items WHERE character_id=? AND quantity>0 ORDER BY item_id')
  const count = db.prepare<[number, ItemId], { quantity: number }>('SELECT quantity FROM inventory_items WHERE character_id=? AND item_id=?')
  const set = db.prepare('INSERT INTO inventory_items VALUES(?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET quantity=excluded.quantity')
  const setSlot = db.prepare('UPDATE equipped_slots SET item_id=? WHERE character_id=? AND slot=?')
  const initialize = db.transaction((id: number) => {
    if (slots.all(id).length) return
    db.prepare("INSERT INTO equipped_slots VALUES(?,1,'bomb'),(?,2,'bow')").run(id,id)
    for (const [item,quantity] of [['bomb',3],['bow',1],['arrow',20],['potion',3]] as const) set.run(id,item,quantity)
  })
  function view(id: number): InventoryView {
    initialize(id)
    return { slots: slots.all(id), items: items.all(id) }
  }
  const quantity = (id: number, item: ItemId) => { initialize(id); return count.get(id,item)?.quantity ?? 0 }
  const change = db.transaction((id: number, item: ItemId, delta: number, preserveSlot = false) => {
    const next = quantity(id,item) + delta
    if (next < 0 || next > 9999) throw new Error('Quantidade indisponível.')
    set.run(id,item,next)
    if (!next && !preserveSlot) db.prepare('UPDATE equipped_slots SET item_id=NULL WHERE character_id=? AND item_id=?').run(id,item)
    return next
  })
  const equip = db.transaction((id: number, slot: SlotId, item: NonNullable<InventoryView['slots'][number]['item']>) => {
    if (!quantity(id,item)) throw new Error('Item indisponível.')
    const existing = slots.all(id)
    const previous = existing.find(entry => entry.slot === slot)?.item ?? null
    const other = existing.find(entry => entry.slot !== slot && entry.item === item)
    if (other) setSlot.run(previous,id,other.slot)
    setSlot.run(item,id,slot)
    return view(id)
  })
  return { view, quantity, change, equip }
}
export type Inventory = ReturnType<typeof createInventory>
