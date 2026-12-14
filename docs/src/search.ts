import type {Topic} from './guides.ts'

const terms:Record<string,string[]>={
  'backup.html':['backup','backups','restore'],
  'troubleshooting.html#a-plugin-prevents-startup':['503','http 503','maintenance','maintenance mode'],
  'accounts.html#two-step-sign-in':['2fa','two factor authentication'],
  'consent.html':['cookie banner','cookie banners'],
  'privacy.html':['gdpr'],
  'hosting.html#visitor-addresses-behind-a-proxy':['nginx']
}

export const normalize=(text:string)=>text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[-_/]+/g,' ')
export function indexTopics(topics:Topic[]) {
  return topics.map(item=>({...item,heading:normalize(item.title),name:normalize(item.guide),
    text:normalize(item.body),terms:terms[item.url]||[]}))
}

export function matches(topics:ReturnType<typeof indexTopics>,query:string) {
  if(!query) return ['quickstart','tour','first-page','first-plugin','architecture','backup'].flatMap(id=>topics.filter(row=>row.url===id+'.html'))
  const words=[...new Set(query.split(/\s+/).filter(Boolean))].slice(0,12)
  const ranked:{row:typeof topics[number];score:number}[]=[]
  for(const row of topics) {
    if(row.terms.includes(query)) {
      ranked.push({row,score:170})
      continue
    }
    let score=row.heading===query?100:row.heading.includes(query)?44:0
    if(row.name.includes(query)) score+=row.url.includes('#')?6:32
    if(row.text.includes(query)) score+=8
    let hits=0
    for(const word of words) {
      if(row.heading.includes(word)) score+=12
      else if(row.name.includes(word)) score+=4
      else if(row.terms.includes(word)) score+=10
      else if(row.text.includes(word)) score+=1
      else continue
      hits++
    }
    if(hits===words.length) ranked.push({row,score})
  }
  return ranked.sort((a,b)=>b.score-a.score).slice(0,20).map(match=>match.row)
}
