import { expect, test, type Page } from '@playwright/test'

const position = (page: Page) => page.locator('#debug').evaluate(node => ({
  x: Number(node.dataset.x), y: Number(node.dataset.y),
  vx: Number(node.dataset.vx), vy: Number(node.dataset.vy),
}))

test('segurar ↑ e → move os dois eixos e soltar ↑ mantém →', async ({ page }) => {
  await page.goto('/?debug=1')
  await page.getByRole('button', { name: 'Jogar' }).click()
  const debug = page.locator('#debug')
  await expect(debug).toHaveAttribute('data-x', /\d+/)
  const start = await position(page)
  await page.keyboard.down('ArrowUp')
  await page.keyboard.down('ArrowRight')
  await expect.poll(async () => {
    const current = await position(page)
    return current.vx === 1 && current.vy === -1
      ? Math.min(current.x - start.x, start.y - current.y)
      : 0
  }, { intervals: [20, 35, 50] }).toBeGreaterThan(13)
  await page.keyboard.up('ArrowUp')
  const release = await position(page)
  await expect(debug).toHaveAttribute('data-vy', '0')
  await expect.poll(async () => (await position(page)).x - release.x, { intervals: [20, 35, 50] }).toBeGreaterThan(10)
  expect(Math.abs((await position(page)).y - release.y)).toBeLessThan(8)
  await page.keyboard.up('ArrowRight')
})

test('↑ e L respondem em diagonal e Tab limpa as teclas com RTT de 150 ms', async ({ page }) => {
  await page.goto('/?debug=1&latency=150')
  await page.getByRole('button', { name: 'Jogar' }).click()
  const debug = page.locator('#debug')
  await expect(debug).toHaveAttribute('data-x', /\d+/)
  await expect.poll(async () => Number((await page.locator('#ping').textContent())?.match(/^\d+/)?.[0] ?? 0)).toBeGreaterThanOrEqual(140)
  const start = await position(page)
  await page.keyboard.down('ArrowUp')
  await page.keyboard.down('KeyL')
  await expect.poll(async () => {
    const current = await position(page)
    return Math.min(current.x - start.x, start.y - current.y)
  }).toBeGreaterThan(14)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('textbox', { name: 'Mensagem' })).toBeFocused()
  await expect(debug).toHaveAttribute('data-vx', '0')
  await expect(debug).toHaveAttribute('data-vy', '0')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('textbox', { name: 'Mensagem' })).toBeHidden()
  await expect(debug).toHaveAttribute('data-vx', '0')
  await page.keyboard.up('ArrowUp')
  await page.keyboard.up('KeyL')
})
