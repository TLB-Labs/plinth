import { get, Agent } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCMS } from '../server.ts'
import { block, copy } from '../public/blocks/model.ts'

import type { EditorState } from '../types/admin.ts'
import type { SaveInput } from '../server/content/content-store.ts'

const count=Number(process.argv[2] || 1)
if(!Number.isInteger(count) || count<1 || count>5000) throw Error('Pass a post count between 1 and 5000.')

const dir = mkdtempSync(join(tmpdir(),'plinth-bench-'))
const server = createCMS(dir)
const agent = new Agent({keepAlive:true})
try {
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const address=server.address()
  if (!address || typeof address==='string') throw Error('Expected the benchmark HTTP server to listen on a TCP port')
  const origin='http://127.0.0.1:'+address.port
  const auth:Record<string,string> = process.env.PLINTH_PASSWORD ? { Authorization:'Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64') } : {}
  const {site,version}:EditorState=await (await fetch(origin+'/api/site',{headers:auth})).json()
  const article=site.pages.find(p=>p.type==='post')
  if(count>1) {
    if (!article) throw Error('Missing starter article')
    article.children.splice(-1,0,block('post-navigation'))
    site.categories=['design','studio','projects'].map(slug=>({name:slug,slug}))
    for(let i=1;i<count;i++) {
      const post=copy(article)
      post.slug='article-'+i
      post.title='A study in daylight '+i
      post.categories=[site.categories[i%3].slug]
      post.createdAt=new Date(Date.UTC(2026,0,1)-i*86400000).toISOString()
      site.pages.push(post)
    }
  }
  async function save(action:'draft'|'publish',version:number,input:Omit<SaveInput,'version'>={site}) {
    const body=JSON.stringify({...input,version})
    const before=performance.now()
    const result=await fetch(origin+'/api/'+action,{method:'POST',headers:{...auth,origin,'x-plinth':'editor'},body})
    const data:{error?:string;version:number}=await result.json()
    if(!result.ok) throw Error(data.error || 'Could not save fixture')
    console.log((input.patch?'one-entry ':'')+action+' in '+Math.round(performance.now()-before)+' ms with '+count+' posts ('+
      (Buffer.byteLength(body)/1024).toFixed(0)+' KiB JSON)')
    return data.version
  }
  const saved=await save('draft',version)
  const published=await save('publish',saved)
  const reading=performance.now()
  const state=await fetch(origin+'/api/site',{headers:{...auth,'X-Plinth':'editor','Accept-Encoding':'gzip'}})
  const draft:EditorState=await state.json()
  if(draft.version!==published || !draft.hasRelease) throw Error('Expected the published draft')
  console.log('Editor state fetched and parsed in '+Math.round(performance.now()-reading)+' ms ('+
    Math.round(Number(state.headers.get('content-length'))/1024)+' KiB compressed)')
  const entry=draft.site.pages.at(-1)
  if (!entry) throw Error('Expected a published entry')
  entry.excerpt='An updated description.'
  const patch={entries:[entry]}
  const updated=await save('draft',published,{patch})
  await save('publish',updated,{patch,pageId:entry.id})
  const samples:number[]=[]
  async function run(count:number, measure:boolean) {
    for(let i=0;i<count;i++) {
      const start=performance.now()
      await new Promise<void>((resolve,reject)=>{
        get(origin+'/',{agent},res=>{
          if(res.statusCode!==200) reject(Error('Unexpected status '+res.statusCode))
          res.on('end',resolve)
          res.resume()
        }).on('error',reject)
      })
      if (measure) samples.push(performance.now()-start)
    }
  }
  await run(200,false)
  const start=performance.now()
  await Promise.all(Array.from({length:10},()=>run(500,true)))
  const seconds=(performance.now()-start)/1000
  samples.sort((a,b)=>a-b)
  console.log('Local HTML only, 10 connections, '+samples.length+' requests, client and server in one process')
  console.log(Math.round(samples.length/seconds)+' req/s, median '+samples[2500].toFixed(2)+' ms, p95 '+samples[4750].toFixed(2)+' ms')
} finally {
  agent.destroy()
  await new Promise<void>(resolve=>server.close(()=>resolve()))
  rmSync(dir,{recursive:true,force:true})
}
