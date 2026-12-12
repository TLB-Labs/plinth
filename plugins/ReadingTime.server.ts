import type {ServerPlugin} from '../server/extensions/server-extensions.ts'
import {record} from '../server/input.ts'
import {readingMinutes} from './ReadingTime.ts'

export default {
  abilities:{
    'estimate-time':{
      label:'Estimate reading time',description:'Estimate minutes for supplied plain text using the published reading speed.',
      category:'content',permission:'write',showInRest:true,readOnly:true,
      inputSchema:{type:'object',properties:{text:{type:'string',minLength:1,maxLength:4000}},required:['text'],additionalProperties:false},
      outputSchema:{type:'object',properties:{minutes:{type:'integer',minimum:1}},required:['minutes'],additionalProperties:false},
      handle({input,settings}) {
        if(!record(input) || typeof input.text!=='string') throw Error('Expected text to estimate.')
        return {minutes:readingMinutes(input.text,settings.speed)}
      }
    }
  },
  filterHTML(html,{entry,settings,text}) {
    if(entry.type!=='post') return html
    const minutes=readingMinutes(text(),settings.speed)
    return html.replace('</head>','<meta name="reading-time" content="'+minutes+'"></head>')
  },
  routes:{
    estimate:{
      method:'GET',permission:'public',
      handle({entries,settings,params}) {
        const post=entries().find(item=>item.slug===params.get('slug'))
        if(!post) return null
        return {id:post.id,url:post.url,minutes:readingMinutes(post.text(),settings.speed)}
      }
    }
  }
} satisfies ServerPlugin
