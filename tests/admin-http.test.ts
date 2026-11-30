import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { expect,it } from 'vitest'

async function until<T>(lookup:()=>T | undefined) {
  for (let n=0;n<350;n++) {
    const value=lookup()
    if (value !== undefined) return value
    await delay(15)
  }
  throw new Error('Servidor não completou a operação esperada.')
}

it('exige e-mail e segundo código, entrega painel só ao dono e transmite mudança a duas conexões', async () => {
  const child=spawn(process.execPath,['--import','tsx','server/src/index.ts'],{
    env:{...process.env,PORT:'0',DB_PATH:':memory:',SMTP_HOST:'',OWNER_EMAIL:'owner@example.test'},
    stdio:['ignore','pipe','pipe'],
  })
  let output=''
  const record=(data:Buffer)=>{ output+=String(data) }
  child.stdout.on('data',record)
  child.stderr.on('data',record)
  const sockets:WebSocket[]=[]
  try {
    const port=await until(()=>output.match(/localhost:(\d+)/)?.[1])
    const base=`http://127.0.0.1:${port}`
    const http=async(path:string,input?:object,token?:string)=>{
      const response=await fetch(base+path,{
        method:input?'POST':'GET',
        headers:{...(input?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},
        body:input ? JSON.stringify(input) : undefined,
      })
      const data=await response.json() as Record<string,unknown>
      return {status:response.status,data}
    }
    const request=await http('/api/account/code',{email:'Owner@example.test'})
    const code=await until(()=>output.match(/identify owner@example\.test código (\d{6})/)?.[1])
    const result=await http('/api/account/verify',{id:request.data.id,code})
    const token=String(result.data.token)
    expect(token).toMatch(/^[\da-f]{64}$/)
    expect((await http('/api/admin/ui',undefined,token)).status).toBe(403)
    expect(await http('/api/admin/ui')).toMatchObject({status:403})
    const next=await http('/api/admin/code',{},token)
    const nextCode=await until(()=>output.match(/admin owner@example\.test código (\d{6})/)?.[1])
    expect(await http('/api/admin/verify',{id:next.data.id,code:nextCode},token)).toMatchObject({status:200})
    expect((await http('/api/admin/ui',undefined,token)).data.markup).toContain('Banimentos e Logs')
    const join=async(token?:string)=>{
      const socket=new WebSocket(`ws://127.0.0.1:${port}/ws`)
      sockets.push(socket)
      const snapshots: Record<string,unknown>[]=[]
      socket.on('message',raw=>{
        const parsed=JSON.parse(String(raw)) as Record<string,unknown>
        if (parsed.type==='snapshot') snapshots.push(parsed)
      })
      await once(socket,'open')
      socket.send(JSON.stringify({type:'hello',token}))
      await until(()=>snapshots.find(m=>m.season==='christmas'))
      return snapshots
    }
    const [first,second] = await Promise.all([join(token),join()])
    expect(await http('/api/admin/action',{action:'season',season:'none',snow:false},token)).toMatchObject({status:200,data:{season:'none',snow:false}})
    for (const snapshots of [first,second]) expect(await until(()=>snapshots.find(m=>m.season==='none'))).toMatchObject({snow:false})
  } finally {
    for (const socket of sockets) socket.terminate()
    if (child.exitCode===null) {
      const stopped=once(child,'exit')
      child.kill('SIGTERM')
      await stopped
    }
  }
},15_000)
