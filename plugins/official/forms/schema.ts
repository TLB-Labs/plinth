import type {PluginField} from '../../../types/extensions.ts'
import {pluginRows} from '../../../public/extensions/plugin-fields.ts'

const question='How will you join?'
const questions=[
  {label:question,kind:'choice',choices:'In person\nOnline',required:'true',when:'',equals:''},
  {label:'Preferred time',kind:'choice',choices:'Morning\nAfternoon',required:'true',when:question,equals:'In person'}
]
const results=[{when:question,equals:'Online',message:'Choose a quiet spot and check your connection before the workshop.'}]
const condition=[
  {key:'when',type:'text',label:'Question to match',default:''},
  {key:'equals',type:'text',label:'Selected choice',default:''}
] satisfies PluginField[]
export const fields:PluginField[]=[
  {key:'title',type:'text',label:'Form title',default:'Plan your workshop'},
  {key:'intro',type:'multiline',label:'Introduction',default:''},
  {key:'steps',type:'boolean',label:'One question at a time',default:'false'},
  {key:'collect',type:'boolean',label:'Save responses in the inbox',default:'true'},
  {key:'spam',type:'select',label:'Spam protection',default:'local',visibleWhen:{key:'collect',value:'true'},options:[
    {value:'local',label:'Local checks and honeypot'},
    {value:'turnstile',label:'Cloudflare Turnstile'},
    {value:'recaptcha',label:'Google reCAPTCHA v2'},
    {value:'hcaptcha',label:'hCaptcha'}
  ]},
  {key:'questions',type:'rows',label:'Questions',rowLabel:'Question',min:1,max:20,default:JSON.stringify(questions),columns:[
    {key:'label',type:'text',label:'Question',default:''},
    {key:'kind',type:'select',label:'Answer type',default:'choice',options:[
      {value:'choice',label:'Choose one'},{value:'multiple',label:'Choose several'},
      {value:'text',label:'Short text'},{value:'email',label:'Email'},{value:'message',label:'Message'}
    ]},
    {key:'required',type:'boolean',label:'Required',default:'true'},
    {key:'choices',type:'multiline',label:'Choices, one per line',default:''},
    {...condition[0],label:'Show only for earlier question'},condition[1]
  ]},
  {key:'results',type:'rows',label:'Results, first match wins',rowLabel:'Result',min:0,max:20,default:JSON.stringify(results),columns:[
    ...condition,{key:'message',type:'multiline',label:'Result message',default:''}
  ]},
  {key:'fallback',type:'multiline',label:'Default result',default:'Thanks for sharing your preferences.'},
  {key:'button',type:'text',label:'Finish button text',default:''}
]
const defaults=Object.fromEntries(fields.map(field=>[field.key,field.default??'']))
type Condition={when:string,equals:string}
type Result=Condition & {message:string}
export type Question=Condition & {label:string,kind:string,required:boolean,choices:string[]}
export type Answers=Record<string,string|string[]>
export const limits:Record<string,number>={text:200,email:254,message:4000}

export function formDefinition(values?:Record<string,string>) {
  const config={...defaults,...values}
  const title=config.title.trim(),fallback=config.fallback.trim()
  const spam=config.collect==='true'?config.spam:'local'
  if(spam!=='local' && spam!=='turnstile' && spam!=='recaptcha' && spam!=='hcaptcha') return 'Choose a spam protection method.'
  if(!title || title.length>100) return 'Give the form a title of up to 100 characters.'
  if(!fallback || fallback.length>1000) return 'Add a default result of up to 1,000 characters.'
  if(config.intro.length>2000 || config.button.length>80) return 'Use up to 2,000 characters for the introduction and 80 for the button.'
  const rows=(key:string)=>pluginRows(fields.find(field=>field.key===key)!,config[key])
  const questionRows=rows('questions'),resultRows=rows('results')
  if(!questionRows) return 'Add between 1 and 20 questions.'
  if(!resultRows) return 'Use up to 20 results.'
  const questions:Question[]=[],results:Result[]=[]
  const match=({when,equals}:Condition)=>questions.some(q=>q.label===when && q.choices.includes(equals))
  for(const row of questionRows) {
    const label=row.label.trim(),kind=row.kind
    const number=questions.length+1
    if(!label || label.length>100 || /[\r\n\0]/.test(label) || questions.some(q=>q.label===label))
      return 'Give question '+number+' a unique label of up to 100 characters.'
    const choices=['choice','multiple'].includes(kind)?row.choices.split('\n').map(c=>c.trim()).filter(Boolean):[]
    if(!Object.hasOwn(limits,kind) && (!choices.length || choices.length>20 ||
      new Set(choices).size!==choices.length || choices.some(c=>c.length>180 || /[\r\0]/.test(c))))
      return 'Give question '+number+' 1–20 different choices of up to 180 characters each, one per line.'
    const when=row.when.trim(),equals=row.equals.trim()
    if((when || equals) && !match({when,equals})) return 'For question '+number+', match an earlier question and one of its choices exactly.'
    questions.push({label,kind,choices,required:row.required==='true',when,equals})
  }
  for(const row of resultRows) {
    const when=row.when.trim(),equals=row.equals.trim(),message=row.message.trim()
    if(!when || !equals || !match({when,equals}) || !message || message.length>1000)
      return 'For result '+(results.length+1)+', match a question and choice exactly and add a message of up to 1,000 characters.'
    results.push({when,equals,message})
  }
  return {title,spam,intro:config.intro,steps:config.steps==='true',collect:config.collect==='true',button:config.button.trim(),
    questions,results,fallback} as const
}
export type FormDefinition=Exclude<ReturnType<typeof formDefinition>,string>

export function matches({when,equals}:Condition,answers:Answers) {
  if(!when) return true
  const value=answers[when]
  return Array.isArray(value)?value.includes(equals):value===equals
}
export function resultFor(form:FormDefinition,answers:Answers) {
  return form.results.find(rule=>matches(rule,answers))?.message??form.fallback
}
export function validAnswer(q:Question,value:unknown):value is string|string[] {
  if(q.kind==='multiple') return Array.isArray(value) && (!q.required || value.length>0) && value.length<=q.choices.length &&
    new Set(value).size===value.length && value.every(choice=>typeof choice==='string' && q.choices.includes(choice))
  if(typeof value!=='string') return false
  if(!value) return !q.required
  if(q.kind==='choice') return q.choices.includes(value)
  return value.length<=limits[q.kind] && !!value.trim() && !value.includes('\0') && (q.kind==='message' || !/[\r\n]/.test(value)) &&
    (q.kind!=='email' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value))
}
