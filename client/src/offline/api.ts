type LocalRequest = (path: string, body?: object) => unknown
let current: LocalRequest | undefined

export function registerLocalApi(request: LocalRequest) {
  current = request
  return () => { if (current === request) current = undefined }
}

export function localRequest(path: string, body?: object) {
  if (!current) throw new Error('Abra seu vilarejo para continuar.')
  return current(path, body)
}
