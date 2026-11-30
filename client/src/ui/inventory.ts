import { ITEMS } from '../../../shared/config/items.js'
import { inventoryView, type InventoryView, type SlotId } from '../../../shared/features.js'
import { button, message, request, show } from './account.js'
import { element } from './profile.js'

export const getInventory = () => request('/api/game', inventoryView, { kind: 'inventory' })
export async function openInventory(slot: SlotId, back: () => void) {
  const { body } = show(`Inventário · Slot ${slot}`, back)
  const status = element('p', 'Carregando…')
  status.setAttribute('role','status')
  body.append(status)
  const grid = element('div', '', 'inventory-grid')
  body.append(grid)
  const render = (data: InventoryView) => {
    const current = data.slots.find(entry => entry.slot === slot)?.item
    status.textContent = current ? `Equipado · ${ITEMS[current].name}` : 'Slot vazio'
    grid.replaceChildren()
    for (const { item, quantity } of data.items) {
      const cell = element('div','','inventory-cell')
      const equip = button(`${ITEMS[item].icon} ${ITEMS[item].name} ×${quantity}`, () => {
        void request('/api/game', inventoryView, { kind: 'equip', item, slot }).then(render).catch(error => { status.textContent = message(error) })
      })
      equip.disabled = item === 'arrow'
      cell.append(equip, button('Largar 1', () => {
        if (!confirm(`Largar 1 de ${ITEMS[item].name}?`)) return
        void request('/api/game', inventoryView, { kind: 'drop', item, quantity: 1 }).then(render).catch(error => { status.textContent = message(error) })
      }))
      grid.append(cell)
    }
    for (let i = data.items.length; i < 20; i++) grid.append(element('div','','inventory-cell empty'))
  }
  try { render(await getInventory()) }
  catch (error) { status.textContent = message(error) }
}
