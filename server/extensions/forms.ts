import type {DB,Input,Request,Site} from '../types.ts'
import type {FormChoices,FormChoiceContext,ServerPlugin} from './server-extensions.ts'
import {publishedFormBlock} from './form-blocks.ts'
import {pageDate,permalink} from '../../public/site/content.ts'
import {logOperation} from '../operations.ts'
import {check} from '../input.ts'
import {requestAddress,sourceGroup} from '../api/request-origin.ts'
import {validateChoices} from './plugin-registration.ts'
import {select} from '../sqlite.ts'
import {allowSubmission,type Submission} from '../content/discussion.ts'
import {createFormVerifier} from '../../plugins/official/forms/verify.ts'

// Pass only a copy of the published instance to the operator. Visitor input
// is checked separately so a callback cannot approve an arbitrary answer.
function blockChoices(site:Site,id:string,fn:(context:FormChoiceContext)=>FormChoices|null,input:Input,origin?:string) {
  const {page,item,answers}=publishedFormBlock(site,id,input)
  let choices:FormChoices|null
  try {
    choices=fn({
      entry:{id:page.id,title:page.title,slug:page.slug,url:permalink(site,page),date:pageDate(page)},
      block:{id:item.id,values:Object.freeze({...item.values})}
    })
    if(choices instanceof Promise) {
      void choices.catch(()=>{})
      throw Error('Use a synchronous choice function.')
    }
    if(choices!==null) validateChoices(id,choices)
  } catch {
    logOperation(origin,'plugin request','failed',{plugin:id,phase:'form choices',next:'Check the server companion.'})
    check(false,'Form unavailable.',503)
  }
  check(choices,'Form unavailable.',404)
  return {choices,answers}
}

export function createForms(db:DB,modules:Record<string,ServerPlugin>,live:()=>Site|undefined,notifyForms?:(nearCapacity:boolean)=>void,origin?:string) {
  const recent:Submission[]=[]
  const collected:{plugin:string;source:string;time:number;nearCapacity:boolean}[]=[]
  const verify=createFormVerifier()
  const plugins=Object.keys(modules).filter(id=>modules[id].formChoices)
  for(const id of plugins) {
    const choices=modules[id].formChoices!
    if(typeof choices!=='function') validateChoices(id,choices)
  }
  if(modules.PlinthForms?.validatePublication) plugins.push('PlinthForms')
  function table() {
    db.exec('CREATE TABLE IF NOT EXISTS form_responses (id INTEGER PRIMARY KEY AUTOINCREMENT, plugin TEXT NOT NULL, created TEXT NOT NULL, answers TEXT NOT NULL)')
  }
  function formCount(id='PlinthForms') {
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='form_responses'").get()) return 0
    return select(db,'SELECT count(*) AS total FROM form_responses WHERE plugin=?',{total:'number'}).one(id).total
  }
  function active(id:string) {
    const site=live()
    check(plugins.includes(id) && site && site.plugins.includes(id),'Form unavailable.',404)
    return site
  }
  async function submit(req:Request,id:string,body:()=>Promise<Input>) {
    active(id)
    check(req.method==='POST','Use POST.',405)
    check(req.plinthOrigin && req.headers.origin===req.plinthOrigin && req.headers['x-plinth']==='form' &&
      (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site']==='same-origin'),'Only same-origin form submissions are allowed.',403)
    check(req.headers['content-type']?.split(';')[0].trim().toLowerCase()==='application/json','Send JSON.',415)
    const address=requestAddress(req)
    check(allowSubmission(recent,address),'Your response was not saved. Try again in a minute.',429)
    const input=await body()
    // Keep an unavailable optional companion out of shared server startup.
    const forms=id==='PlinthForms'?await import('../../plugins/official/PlinthForms.server.ts'):null
    const site=active(id)
    let answers,local=false
    if(forms) {
      const {publishedAnswers}=forms
      const {pairs,spam}=publishedAnswers(site,input)
      if(spam==='local') {
        check(!Object.hasOwn(input,'challenge'),'Unexpected form fields.')
        local=true
      }
      else {
        await verify(spam,input.challenge,req.plinthOrigin)
        check(active(id)===site && publishedAnswers(site,input).spam===spam,'Form unavailable.',404)
      }
      answers=pairs
    } else {
      const declared=modules[id].formChoices!
      const form=typeof declared==='function'?blockChoices(site,id,declared,input,origin):{choices:declared,answers:input}
      local=typeof declared==='function'
      answers=Object.entries(form.choices).map(([label,options])=>{
        const value=form.answers[label]
        check(Object.hasOwn(form.answers,label) && typeof value==='string' && options.includes(value),'Choose an option for each field.')
        return [label,value]
      })
      check(Object.keys(form.answers).length===answers.length,'Unexpected form fields.')
    }
    const encoded=JSON.stringify(answers)
    table()
    const contact=forms && site.pluginSettings?.PlinthForms?.fullContact?.trim()
    const time=Date.now()
    const source=sourceGroup(address)
    const count=local?formCount(id):0
    if(local && count<100) {
      // The minute budget bounds this short history. It stays out of answers,
      // database snapshots, notices and exports. Count only committed writes.
      while(collected.length && collected[0].time<=time-600000) collected.shift()
      const prior=collected.filter(item=>item.plugin===id && item.source===source)
      check(prior.length<10 && (count<90 || !prior.some(item=>item.nearCapacity)),
        'Your response was not saved. Please wait ten minutes before trying again.'+(contact?' '+contact:''),429)
    }
    const added=db.prepare('INSERT INTO form_responses(plugin,created,answers) SELECT ?,?,? WHERE (SELECT count(*) FROM form_responses WHERE plugin=?) < 100')
      .run(id,new Date().toISOString(),encoded,id)
    check(added.changes,'The inbox is full. Your response was not saved. '+(contact || 'Please try again later.'),409)
    if(local) collected.push({plugin:id,source,time,nearCapacity:count>=90})
    if(forms) notifyForms?.(formCount()>=90)
    return {received:true}
  }
  function inbox(id:string,input?:Input) {
    check(plugins.includes(id),'Unknown form.',404)
    table()
    if(input) {
      const ids=input.remove
      check(Array.isArray(ids) && ids.length>0 && ids.length<=100 && ids.every(value=>Number.isSafeInteger(value) && value>0),'Select responses to remove.')
      db.prepare('DELETE FROM form_responses WHERE plugin=? AND id IN (SELECT value FROM json_each(?))').run(id,JSON.stringify(ids))
    }
    const rows=select(db,'SELECT id,created,answers FROM form_responses WHERE plugin=? ORDER BY id DESC',{id:'number',created:'text',answers:'text'}).all(id)
    return rows.map(row=>({...row,answers:JSON.parse(row.answers) as [string,string][]}))
  }
  return {plugins,submit,inbox,formCount}
}
