import type {Plugin} from 'plinth-cms'
export function readingMinutes(text:string,setting?:string) {
  const speed=Math.max(50,Math.min(1000,Number(setting)||220))
  const words=text.split(/\s+/).filter(Boolean).length
  return Math.max(1,Math.ceil(words/speed))
}

export default {
  apiVersion:1,
  title:'Reading time',
  icon:'clock',
  version:'1.0.0',
  description:'Adds a reading estimate at the start of each article.',
  settings:[
    {key:'speed',type:'text',label:'Words per minute',default:'220'},
    {key:'label',type:'text',label:'Text after the number',default:'min read'}
  ],
  beforeContent({page,settings,escape,textContent}) {
    if(page.type!=='post') return ''
    return '<small class="ext-kicker">'+readingMinutes(textContent(page),settings.speed)+' '+escape(settings.label)+'</small>'
  }
} satisfies Plugin
