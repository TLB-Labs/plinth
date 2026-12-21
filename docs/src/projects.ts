import {cpSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {zipSync} from 'fflate'
import {projects} from './guides.ts'
import {escape,icon} from './templates.ts'

const content=join(import.meta.dirname,'../content')
const read=(file:string)=>readFileSync(file,'utf8')

export function copyProjects(assets:string) {
  cpSync(join(content,'videos'),join(assets,'videos'),{recursive:true})
  cpSync(join(content,'previews'),join(assets,'previews'),{recursive:true})
  const license=readFileSync(join(content,'../LICENSE'))
  for(const [id,paths] of Object.entries({
    'studio-chart':['StudioChart.ts','charts/plot.ts'],
    'studio-events':['StudioEvents.ts','StudioEvents.server.ts']
  })) {
    const files:Record<string,Uint8Array>={'LICENSE.txt':license}
    for(const path of paths) files['plugins/'+path]=readFileSync(join(content,'examples',id,path))
    writeFileSync(join(assets,id+'.zip'),zipSync(files,{mtime:new Date(2026,0,1)}))
  }
  for(const {id} of projects) {
    const dir=join(content,'projects',id)
    const files:Record<string,Uint8Array>={'LICENSE.txt':license}
    if(id!=='romy-park') for(const name of ['site.json','with-plugins.json']) files[name]=readFileSync(join(dir,name))
    if(id==='low-signal') files['themes/tailwind/theme.css']=readFileSync(join(dir,'themes/tailwind/theme.css'))
    for(const name of readdirSync(join(dir,'uploads')).sort()) {
      if(name.endsWith('.webp')) files['uploads/'+name]=readFileSync(join(dir,'uploads',name))
    }
    cpSync(join(dir,'uploads'),join(assets,'previews',id,'uploads'),{recursive:true})
    writeFileSync(join(assets,id+'.zip'),zipSync(files,{mtime:new Date(2026,0,1)}))
  }
}

interface Block {type:string;kind?:string;name?:string;children?:Block[]}
interface Layout {title:string;slug:string;children:Block[]}
interface Project {pages:Layout[];templates?:Layout[];styles?:{customCSS?:string}}

// Site-specific identities and references are assigned in the reader's editor.
const omit=new Set(['id','syncId','syncKey','locked','cardId'])
export function projectLayouts(id:string) {
  const dir=join(content,'projects',id)
  const {site}:{site:Project}=JSON.parse(read(join(dir,'site.json')))
  const snippets:[string,string][]=[]
  const add=(title:string,blocks:Block[])=>snippets.push([title,JSON.stringify(blocks,(key,value)=>omit.has(key)?undefined:value,2)])
  if(site.styles?.customCSS) snippets.push(['Additional CSS',site.styles.customCSS])
  if(id==='low-signal') snippets.push(['Tailwind source',read(join(dir,'themes/tailwind/theme.css'))])
  if(id==='morrow') {
    const frame=structuredClone(site.pages[0].children)
    const window=frame.find(b=>b.name==='Bakery window')!
    const welcome=window.children![0]
    welcome.children=welcome.children!.slice(0,1)
    window.children=[welcome]
    add('Home frame',frame)
  }
  for(const entry of [...site.pages,...site.templates||[]]) {
    add(entry.title,entry.slug?entry.children.filter(b=>b.kind!=='header'&&b.kind!=='footer'):entry.children)
  }
  return '<div class="layouts">'+snippets.map(([title,code])=>
    `<details><summary>${escape(title)}${icon('chevron-down')}</summary><pre><code>${escape(code)}</code></pre></details>`
  ).join('')+'</div>'
}

export function lesson(file:string,title:string) {
  const url='assets/videos/'+file
  const vtt=read(join(content,'videos',file+'.vtt')).trim().split(/\r?\n\r?\n/).slice(1)
  let duration=''
  const transcript=vtt.map(cue=>{
    const [range,...lines]=cue.split(/\r?\n/)
    const [start,end]=range.split(' --> ')
    const [hours,minutes,seconds]=start.split(':').map(Number)
    duration=end.slice(3,8)
    const time=hours*3600+minutes*60+seconds
    return `<li><button type="button" data-time="${time}" aria-label="Play from ${start.slice(3,8)}" disabled>${start.slice(3,8)}</button><span>${escape(lines.join(' '))}</span></li>`
  }).join('')
  return `<figure class="lesson">
    <video controls playsinline preload="none" poster="${url}.jpg" width="1440" height="988" aria-label="${escape(title)}">
      <source src="${url}.mp4" type="video/mp4">
      <track src="${url}.vtt" kind="captions" srclang="en" label="English">
    </video>
    <figcaption><strong>${escape(title)}</strong><span>${duration}</span>
      <a href="${url}.mp4" download aria-label="MP4 · Download ${escape(title)}">${icon('download')} MP4</a></figcaption>
    <details><summary>Transcript${icon('chevron-down')}</summary><ol>${transcript}</ol></details>
  </figure>`
}
