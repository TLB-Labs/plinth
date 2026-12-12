import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCMS } from '../server.ts'

const count=Number(process.argv[2] || 1)
if(!Number.isInteger(count) || count<1 || count>5000) throw Error('Pass a post count between 1 and 5000.')

function memory(stage:string) {
  const {rss,heapUsed,external}=process.memoryUsage()
  const mib=(bytes:number)=>(bytes/1024/1024).toFixed(1)
  console.log('Server memory '+stage+' (MiB) RSS '+mib(rss)+', heap used '+mib(heapUsed)+
    ', external '+mib(external)+', peak RSS '+mib(process.resourceUsage().maxRSS*1024))
}

const dir=mkdtempSync(join(tmpdir(),'plinth-bench-'))
try {
  const server=createCMS(dir)
  try {
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    const address=server.address()
    if (!address || typeof address==='string') throw Error('Expected a local TCP port')
    console.log('Loopback, separate client and server, Node '+process.version+' '+process.platform+' '+process.arch)
    memory('at startup')
    const client=fork(new URL('./bench-client.ts',import.meta.url))
    client.on('message',(stage:unknown)=>{
      if(typeof stage!=='string') throw Error('Missing benchmark stage')
      memory(stage)
      client.send('sampled')
    })
    client.send({port:address.port,count})
    await once(client,'exit')
    if(client.exitCode!==0) throw Error('Benchmark client failed with '+(client.signalCode || client.exitCode))
    memory('after reads')
  } finally {
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
} finally {
  rmSync(dir,{recursive:true,force:true})
}
