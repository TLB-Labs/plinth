import type {DB,Input,Request,Site} from '../types.ts'
import type {ServerPlugin} from './server-extensions.ts'
import {check} from '../input.ts'
import {requestAddress} from '../api/request-origin.ts'
import {select} from '../sqlite.ts'
import {allowSubmission,type Submission} from '../content/discussion.ts'
import {createFormVerifier} from '../../plugins/official/forms/verify.ts'
import plinthForms,{publishedAnswers} from '../../plugins/official/PlinthForms.server.ts'

// Operator plugins may only store choices declared by their server companion.
// The built-in form resolves its own field contract from the public release.
export function createForms(db:DB,modules:Record<string,ServerPlugin>,live:()=>Site|undefined,notifyForms?:()=>void) {
  const recent:Submission[]=[]
  const verify=createFormVerifier()
  const plugins=Object.keys(modules).filter(id=>modules[id].formChoices)
  for(const id of plugins) {
    const fields=Object.entries(modules[id].formChoices!)
    check(fields.length>0 && fields.length<=20 && fields.every(([label,options])=>
      label.trim() && label.length<=100 && !['constructor','prototype','__proto__'].includes(label) &&
      Array.isArray(options) && options.length>0 && options.every(value=>typeof value==='string' && value.trim() && value.length<=180)),
    'Invalid form choices for '+id)
  }
  if(modules.PlinthForms===plinthForms) plugins.push('PlinthForms')
  function table() {
    db.exec('CREATE TABLE IF NOT EXISTS form_responses (id INTEGER PRIMARY KEY AUTOINCREMENT, plugin TEXT NOT NULL, created TEXT NOT NULL, answers TEXT NOT NULL)')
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
    check(allowSubmission(recent,requestAddress(req)),'Try again in a minute.',429)
    const input=await body()
    const site=active(id)
    let answers
    if(modules[id]===plinthForms) {
      const {pairs,spam}=publishedAnswers(site,input)
      if(spam==='local') check(!Object.hasOwn(input,'challenge'),'Unexpected form fields.')
      else {
        await verify(spam,input.challenge,req.plinthOrigin)
        check(active(id)===site && publishedAnswers(site,input).spam===spam,'Form unavailable.',404)
      }
      answers=pairs
    } else {
      answers=Object.entries(modules[id].formChoices!).map(([label,options])=>{
        const value=input[label]
        check(Object.hasOwn(input,label) && typeof value==='string' && options.includes(value),'Choose an option for each field.')
        return [label,value]
      })
      check(Object.keys(input).length===answers.length,'Unexpected form fields.')
    }
    const encoded=JSON.stringify(answers)
    table()
    const added=db.prepare('INSERT INTO form_responses(plugin,created,answers) SELECT ?,?,? WHERE (SELECT count(*) FROM form_responses WHERE plugin=?) < 100')
      .run(id,new Date().toISOString(),encoded,id)
    check(added.changes,'This form is full. Please try again later.',409)
    if(modules[id]===plinthForms) notifyForms?.()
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
  return {plugins,submit,inbox}
}
