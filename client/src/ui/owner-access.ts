import { z } from 'zod'
import { accountResult } from '../../../shared/account.js'
import { element } from './profile.js'
import { button, message, request, show } from './account.js'

export function openOwnerAccess(back: () => void) {
  const { body } = show('Admin',back)
  const status = element('p','Confirme sua identidade com um novo código de seis dígitos.')
  status.setAttribute('role','status')
  const ask = button('Enviar código',() => {
    ask.disabled = true
    status.textContent = 'Enviando…'
    void request('/api/admin/code',accountResult,{}).then(result => {
      if (!('id' in result)) throw new Error('Código indisponível.')
      const form = element('form')
      const field = element('input')
      field.inputMode = 'numeric'; field.pattern = '[0-9]{6}'; field.maxLength = 6; field.required = true
      field.autocomplete = 'one-time-code'; field.setAttribute('aria-label','Código do dono')
      const submit = element('button','Desbloquear painel')
      form.append(field,submit)
      body.replaceChildren(status,form)
      status.textContent = 'Código enviado. Ele vale 15 minutos.'
      field.focus()
      form.onsubmit = event => {
        event.preventDefault()
        submit.disabled = true
        status.textContent = 'Validando…'
        void request('/api/admin/verify',accountResult,{id:result.id,code:field.value}).then(() => mount(back))
          .catch(error => { status.textContent=message(error) }).finally(() => { submit.disabled=false })
      }
    }).catch(error => { status.textContent=message(error) }).finally(() => { ask.disabled=false })
  })
  body.append(status,ask)
}

async function mount(back: () => void) {
  const { body } = show('Admin',back)
  body.textContent='Carregando…'
  try {
    const { markup } = await request('/api/admin/ui',z.object({markup:z.string()}))
    const template = document.createElement('template')
    template.innerHTML = markup
    body.replaceChildren(template.content)
    const status = body.querySelector<HTMLElement>('[role=status]')
    const tabs = body.querySelectorAll<HTMLButtonElement>('[data-tab]')
    for (const tab of tabs) tab.onclick = () => {
      for (const section of body.querySelectorAll<HTMLElement>('[data-section]')) section.hidden = section.dataset.section !== tab.dataset.tab
      for (const control of tabs) control.disabled = control === tab
      if (status) status.textContent=''
    }
    if (tabs[0]) tabs[0].disabled = true
    for (const form of body.querySelectorAll<HTMLFormElement>('form[data-action]')) form.onsubmit = event => {
      event.preventDefault()
      if (form.dataset.confirm === 'true' && !confirm('Aplicar esta ação?')) return
      let payload: Record<string,unknown>
      try {
        payload = { action:form.dataset.action }
        for (const control of form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[name]')) {
          if (control instanceof HTMLInputElement && control.type === 'checkbox') payload[control.name] = control.checked
          else if (!control.value && !control.required) continue
          else if (control instanceof HTMLInputElement && ['number','range'].includes(control.type)) payload[control.name] = Number(control.value)
          else if (control.dataset.type === 'json') payload[control.name] = JSON.parse(control.value) as unknown
          else payload[control.name] = control.value
        }
        if (form.dataset.confirm === 'true') payload.confirm=true
      } catch { if (status) status.textContent='JSON inválido.'; return }
      const submit = form.querySelector('button')
      if (submit) submit.disabled = true
      if (status) status.textContent = 'Executando…'
      void request('/api/admin/action',z.unknown(),payload).then(result => {
        if (status) {
          status.replaceChildren()
          if (Array.isArray(result) && result.every(row => row && typeof row === 'object')) {
            const rows = result as Record<string,unknown>[]
            if (!rows.length) status.textContent='Nenhum resultado.'
            else for (const row of rows) {
              const line = element('div', JSON.stringify(row), 'feature-row')
              if (payload.action === 'players') line.append(button('Selecionar jogador', () => {
                for (const input of body.querySelectorAll<HTMLInputElement>('section:not([hidden]) input[name=target]')) input.value=String(row.id)
              }))
              status.append(line)
            }
          } else status.textContent = JSON.stringify(result,null,2)
        }
        if (payload.action === 'config' || payload.action === 'reloadConfig' || payload.action === 'applyConfig') {
          const config = body.querySelector<HTMLTextAreaElement>('[data-type=json]')
          if (config) config.value=JSON.stringify(result,null,2)
        }
      }).catch(error => { if (status) status.textContent=message(error) }).finally(() => { if (submit) submit.disabled=false })
    }
    body.querySelector<HTMLFormElement>('form[data-action=players]')?.requestSubmit()
  } catch (error) { body.textContent=message(error) }
}
