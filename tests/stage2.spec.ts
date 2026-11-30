import { expect, test, type Page } from '@playwright/test'

async function enter(page: Page) {
  await page.goto('/?debug=1')
  await page.getByRole('button',{name:'Jogar'}).click()
  await expect(page.locator('#debug')).toHaveAttribute('data-x', /\d+/)
}
async function tapOwn(page: Page) {
  const bounds = await page.locator('#game canvas').boundingBox()
  if (!bounds) throw new Error('Canvas indisponível.')
  await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2-12)
}

test('identificar abre o formulário e perfil, opções e inventário funcionam no canvas', async ({page}) => {
  await page.goto('/')
  await page.getByRole('button',{name:'Identificar'}).click()
  await expect(page.getByRole('textbox',{name:'E-mail'})).toBeVisible()
  await page.getByRole('button',{name:'Voltar'}).click()
  await enter(page)
  await tapOwn(page)
  const panel = page.locator('#feature-dialog')
  await expect(panel.getByRole('heading',{name:'player'})).toBeVisible()
  await panel.getByRole('button',{name:'1 / 3'}).click()
  await expect(panel.getByText('Baddy Kills')).toBeVisible()
  await panel.getByRole('button',{name:'2 / 3'}).click()
  await expect(panel.getByRole('heading',{name:'Troféus'})).toBeVisible()
  await panel.getByRole('button',{name:'Editar'}).click()
  await panel.getByRole('button',{name:'Opções'}).click()
  await panel.getByLabel('Ocultar gralats').check()
  await panel.getByRole('button',{name:'Salvar'}).click()
  await expect(panel.getByLabel('Ocultar gralats')).toBeChecked()
  await panel.getByRole('button',{name:'Voltar'}).click()
  await panel.getByRole('button',{name:'1 · Bomba'}).click()
  await expect(panel.getByRole('heading',{name:'Inventário · Slot 1'})).toBeVisible()
  await panel.getByRole('button',{name:/Arco ×1/}).click()
  await expect(panel.getByRole('status')).toHaveText('Equipado · Arco')
})

test('menu, ranking, mapa e acesso negado ao HTML de admin para jogador', async ({page}) => {
  await enter(page)
  await page.getByRole('button',{name:'Menu',exact:true}).click()
  const panel = page.locator('#feature-dialog')
  await expect(panel.getByRole('button',{name:'Casas Em breve'})).toBeDisabled()
  await expect(panel.getByRole('button',{name:'Admin'})).toHaveCount(0)
  const admin = await page.request.get('/api/admin/ui')
  expect(admin.status()).toBeGreaterThanOrEqual(400)
  expect(await admin.text()).not.toContain('Economia')
  await panel.getByRole('button',{name:'Pontuações'}).click()
  await panel.getByLabel('Ranking').selectOption('monsters')
  await panel.getByLabel('Período').selectOption('week')
  await expect(panel.getByText('Nenhuma pontuação no período.')).toBeVisible()
  await panel.getByRole('button',{name:'Voltar'}).click()
  await panel.getByRole('button',{name:'Mapa',exact:false}).click()
  await expect(panel.getByText(/no mapa/)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-snow','on')
})

test('em landscape, joystick e item mantêm dois toques independentes com neve ativa', async ({browser,baseURL}) => {
  const context = await browser.newContext({ baseURL, viewport:{width:844,height:390}, hasTouch:true, isMobile:true, deviceScaleFactor:1 })
  try {
    const page = await context.newPage()
    await enter(page)
    const slot = page.getByRole('button',{name:'Usar item 1'})
    const pad = page.locator('#joystick')
    await expect(slot).toBeVisible()
    const padBox = await pad.boundingBox(), slotBox = await slot.boundingBox()
    if (!padBox || !slotBox) throw new Error('Controles touch indisponíveis.')
    const cdp = await context.newCDPSession(page)
    const joystick = {x:padBox.x+padBox.width*.73,y:padBox.y+padBox.height*.27,id:1}
    const action = {x:slotBox.x+slotBox.width/2,y:slotBox.y+slotBox.height/2,id:2}
    const debug = page.locator('#debug')
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[joystick]})
    await expect(debug).toHaveAttribute('data-vx','1')
    await expect(debug).toHaveAttribute('data-vy','-1')
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[joystick,action]})
    await expect(debug).toHaveAttribute('data-vx','1')
    await expect(debug).toHaveAttribute('data-vy','-1')
    const token = await page.evaluate(() => localStorage.getItem('terralume.guest'))
    if (!token) throw new Error('Convidado indisponível.')
    await expect.poll(async () => {
      const state = await page.request.post('/api/game',{headers:{Authorization:`Bearer ${token}`},data:{kind:'inventory'}})
      const body = await state.json() as {items?:{item:string;quantity:number}[]}
      return body.items?.find(entry=>entry.item==='bomb')?.quantity
    }).toBe(2)
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await expect(debug).toHaveAttribute('data-vx','0')
    await expect(page.locator('html')).toHaveAttribute('data-snow','on')
    await expect.poll(async () => Number((await debug.textContent())?.match(/(\d+) FPS/)?.[1] ?? 0)).toBeGreaterThan(0)
  } finally { await context.close() }
})
