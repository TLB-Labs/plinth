import { once } from 'node:events'
import { get, Agent } from 'node:http'
import { record } from '../server/input.ts'
import { permalink } from '../public/site/content.ts'
import { block, copy } from '../public/blocks/model.ts'

import type { EditorState } from '../types/admin.ts'
import type { SaveInput } from '../server/content/content-store.ts'

if(!process.send) throw Error('Start the benchmark with npm run bench')
const config:unknown=(await once(process,'message'))[0]
if(!record(config) || typeof config.port!=='number' || typeof config.count!=='number') throw Error('Expected benchmark configuration')
const {port,count}=config
const origin='http://127.0.0.1:'+port
// Finish sampling the server before the next request can change its memory use.
async function checkpoint(stage:string) {
  const sampled=once(process,'message')
  process.send?.(stage)
  await sampled
}
const agent=new Agent({keepAlive:true,maxSockets:10})
try {
  const auth:Record<string,string> = process.env.PLINTH_PASSWORD ? { Authorization:'Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64') } : {}
  const initial=await fetch(origin+'/api/site',{headers:auth,redirect:'error'})
  if(!initial.ok) throw Error('Could not read starter site, HTTP '+initial.status)
  const {site,version}:EditorState=await initial.json()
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
    const headers={...auth,origin,'x-plinth':'editor'}
    let body=JSON.stringify({...input,version,intent:action==='draft'?'edit':undefined})
    if(action==='publish' && !input.pageId) {
      const start=performance.now()
      const response=await fetch(origin+'/api/publish/review',{method:'POST',redirect:'error',headers,body})
      const result:unknown=await response.json()
      if(!response.ok || !record(result) || typeof result.review!=='string') throw Error('Expected a publication review')
      console.log('Review in '+Math.round(performance.now()-start)+' ms')
      body=JSON.stringify({...input,version,review:result.review})
    }
    const before=performance.now()
    const result=await fetch(origin+'/api/'+action,{method:'POST',redirect:'error',headers,body})
    const data:unknown=await result.json()
    if(!record(data) || !result.ok || data.version!==version+1)
      throw Error(record(data) && typeof data.error==='string'?data.error:'Unexpected '+action+' result')
    console.log((input.patch?'one-entry ':'')+action+' in '+Math.round(performance.now()-before)+' ms with '+count+(count===1?' post (':' posts (')+
      (Buffer.byteLength(body)/1024).toFixed(0)+' KiB JSON)')
    return version+1
  }
  const saved=await save('draft',version)
  const published=await save('publish',saved)
  await checkpoint('after full publish')
  const reading=performance.now()
  const state=await fetch(origin+'/api/site',{redirect:'error',headers:{...auth,'X-Plinth':'editor','Accept-Encoding':'gzip'}})
  if(!state.ok || state.headers.get('content-encoding')!=='gzip') throw Error('Expected gzip editor state')
  const draft:EditorState=await state.json()
  if(draft.version!==published || !draft.hasRelease) throw Error('Expected the published draft')
  console.log('Editor state fetched and parsed in '+Math.round(performance.now()-reading)+' ms ('+
    Math.round(Number(state.headers.get('content-length'))/1024)+' KiB compressed)')
  await checkpoint('after editor read')
  const posts=draft.site.pages.filter(page=>page.type==='post')
  if(posts.length!==count) throw Error('Expected '+count+' published posts, received '+posts.length)
  const entry=posts.at(-1)
  if (!entry) throw Error('Expected a published entry')
  entry.excerpt='An updated description.'
  const patch={entries:[entry]}
  const updated=await save('draft',published,{patch})
  const current=await save('publish',updated,{patch,pageId:entry.id})
  await checkpoint('after one-entry publish')

  type Visit={path:string,encoding?:'br'|'gzip',etag?:string}
  function read({path,encoding,etag}:Visit) {
    const headers:Record<string,string>={'Accept-Encoding':encoding || 'identity'}
    if(etag) headers['If-None-Match']=etag
    return new Promise<{bytes:number,tag?:string}>((resolve,reject)=>{
      get(origin+path,{agent,headers},res=>{
        let bytes=0
        res.on('data',(chunk:Buffer)=>{bytes+=chunk.length})
        res.on('error',reject)
        res.on('end',()=>{
          const expected=etag?304:200
          if(res.statusCode!==expected) return reject(Error(path+' expected '+expected+', got '+res.statusCode))
          if(etag ? bytes!==0 || res.headers.etag!==etag : !bytes || res.headers['content-encoding']!==encoding)
            return reject(Error(path+' unexpected response ('+bytes+' bytes, '+(res.headers['content-encoding']||'identity')+')'))
          resolve({bytes,tag:res.headers.etag})
        })
      }).on('error',reject)
    })
  }
  function summary(label:string,samples:number[]) {
    samples.sort((a,b)=>a-b)
    const rank=(p:number)=>samples[Math.ceil(p*samples.length)-1].toFixed(2)
    console.log(label+', '+samples.length+' requests, median '+rank(.5)+' ms, p95 '+rank(.95)+' ms, max '+rank(1)+' ms')
  }
  async function measure(label:string,total:number,visit:(i:number)=>Visit) {
    const samples:number[]=[]
    let bytes=0,conditional=0,next=0
    const started=performance.now()
    await Promise.all(Array.from({length:10},async()=>{
      while(next<total) {
        const target=visit(next++)
        const before=performance.now()
        const result=await read(target)
        samples.push(performance.now()-before)
        bytes+=result.bytes
        if(target.etag) conditional++
      }
    }))
    const seconds=(performance.now()-started)/1000
    summary(label+' on 10 connections',samples)
    console.log(Math.round(samples.length/seconds)+' req/s, '+Math.round(bytes/1024)+' KiB bodies, '+conditional+' HTTP 304')
  }

  for(let i=0;i<200;i++) await read({path:'/'})
  await measure('Home HTML',5000,()=>({path:'/'}))

  const home=await fetch(origin+'/',{redirect:'error'})
  const root=(await home.text()).match(/href="(\/_plinth\/[\w-]+)\/site\.css"/)?.[1]
  const etag=home.headers.get('etag')
  if(!root || !etag) throw Error('Expected a versioned stylesheet and home page ETag')
  const paths=posts.map(post=>permalink(draft.site,post))
  await measure('Mixed reads',1000,i=>{
    switch(i%10) {
      case 0: case 1: return {path:'/',encoding:'gzip'}
      case 2: case 3: {
        const index=Math.floor(i/10)*2+i%2
        return {path:paths[Math.floor(index*paths.length/200)],encoding:'gzip'}
      }
      case 4: return {path:'/archive',encoding:'gzip'}
      case 5: case 6: return {path:'/',etag}
      case 7: return {path:root+'/site.css',encoding:'br'}
      case 8: return {path:root+'/site.js',encoding:'br'}
      default: return {path:'/search?q=light'}
    }
  })

  await checkpoint('after mixed reads')
  const path=permalink(draft.site,entry)
  const target={path,encoding:'gzip'} as const
  const before=await read(target)
  const marker='This paragraph was published during the read test.'
  entry.children.splice(-1,0,block('paragraph',{text:marker}))
  const samples:number[]=[]
  console.log('Publishing one more edit with readers active')
  const tags=new Set<string|undefined>()
  let publishing=true
  async function reader() {
    while(publishing) {
      const start=performance.now()
      const result=await read(target)
      samples.push(performance.now()-start)
      tags.add(result.tag)
    }
  }
  await Promise.all([
    save('publish',current,{patch,pageId:entry.id}).finally(()=>{publishing=false}),
    ...Array.from({length:10},reader)
  ])
  const after=await fetch(origin+path,{redirect:'error'})
  const tag=after.headers.get('etag')
  if(!after.ok || !before.tag || !tag || before.tag===tag || !(await after.text()).includes(marker))
    throw Error('Edited post was not published with a new ETag')
  for(const seen of tags) if(seen!==before.tag && seen!==tag) throw Error('Unexpected post version during publication')
  summary('Reads started during one-entry publish on 10 connections',samples)
} finally {
  agent.destroy()
}
