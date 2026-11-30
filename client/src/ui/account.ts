import { z } from 'zod'
import { accountResult } from '../../../shared/account.js'
import { offlineEdition } from '../offline/mode.js'
import { localRequest } from '../offline/api.js'
import { TOKEN_KEY, url } from '../net.js'

export async function request<T>(path: string, schema: z.ZodType<T>, body?: object): Promise<T> {
  if (offlineEdition) return schema.parse(localRequest(path,body))
  const token = localStorage.getItem(TOKEN_KEY)
  const response = await fetch(url(path), {
    method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(12000),
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data: unknown = await response.json().catch(() => ({}))
  if (!response.ok) {
    const parsed = z.object({ error: z.string() }).safeParse(data)
    throw new Error(parsed.success ? parsed.data.error : 'O servidor recusou o pedido.')
  }
  return schema.parse(data)
}

export function dialog() {
  const element = document.querySelector<HTMLDialogElement>('#feature-dialog')
  if (!element) throw new Error('Janela indisponível.')
  return element
}
export function show(heading: string, back?: () => void) {
  const panel = dialog()
  const title = document.createElement('h2')
  title.textContent = heading
  const body = document.createElement('div')
  body.className = 'feature-body'
  const footer = document.createElement('footer')
  const close = button('Voltar', () => back ? back() : panel.close())
  close.className = 'feature-back'
  footer.append(close)
  panel.onkeydown = null
  panel.replaceChildren(title, body, footer)
  window.dispatchEvent(new Event('terralume:panel'))
  panel.onclose = () => window.dispatchEvent(new Event('terralume:panel-close'))
  if (!panel.open) panel.showModal()
  return { panel, title, body, footer }
}
export function button(label: string, action: () => void) {
  const control = document.createElement('button')
  control.type = 'button'
  control.textContent = label
  control.onclick = action
  return control
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível concluir.'
}

export async function identify(back?: () => void) {
  const { body } = show('Identificar', back)
  const status = document.createElement('p')
  status.setAttribute('role', 'status')
  status.textContent = 'Carregando…'
  body.append(status)
  try {
    const account = await request('/api/account/me', accountResult)
    if ('verified' in account && account.verified) {
      status.textContent = 'Conta identificada por e-mail.'
      body.append(button('Sair', () => {
        if (!confirm('Sair da conta neste navegador?')) return
        void request('/api/account/logout', accountResult, {}).then(() => {
          localStorage.removeItem(TOKEN_KEY)
          location.reload()
        }).catch(error => { status.textContent = message(error) })
      }))
      return
    }
  } catch (error) { status.textContent = message(error); return }
  status.textContent = 'Informe seu e-mail para receber um código de uso único.'
  const form = document.createElement('form')
  const field = document.createElement('input')
  field.type = 'email'
  field.required = true
  field.autocomplete = 'email'
  field.setAttribute('aria-label', 'E-mail')
  const submit = document.createElement('button')
  submit.textContent = 'Enviar código'
  form.append(field, submit)
  body.prepend(form)
  let id: string | undefined
  form.onsubmit = event => {
    event.preventDefault()
    submit.disabled = true
    void (async () => {
      if (!id) {
        const result = await request('/api/account/code', accountResult, { email: field.value.trim() })
        if (!('id' in result)) throw new Error('Código indisponível.')
        id = result.id
        field.type = 'text'
        field.value = ''
        field.inputMode = 'numeric'
        field.autocomplete = 'one-time-code'
        field.pattern = '[0-9]{6}'
        field.maxLength = 6
        field.setAttribute('aria-label', 'Código')
        submit.textContent = 'Confirmar código'
        status.textContent = 'O código de seis dígitos vale por 10 minutos.'
        field.focus()
      } else {
        const payload = { id, code: field.value }
        let result = await request('/api/account/verify', accountResult, payload)
        if ('confirm' in result) {
          if (!confirm('Este e-mail já tem uma conta. Entrar nela descarta o convidado atual. Continuar?')) return
          result = await request('/api/account/verify', accountResult, { ...payload, confirm: true })
        }
        if ('token' in result) {
          localStorage.setItem(TOKEN_KEY, result.token)
          sessionStorage.setItem('terralume.enter','yes')
          location.reload()
        }
      }
    })().catch(error => { status.textContent = message(error) }).finally(() => { submit.disabled = false })
  }
}
