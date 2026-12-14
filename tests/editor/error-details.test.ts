import test from 'node:test'
import assert from 'node:assert/strict'
import {api} from '../../public/content/entry.ts'
import {draftSession} from '../../public/editor/collaboration.ts'
import {appendErrorDetails,errorReport} from '../../public/editor/error-details.ts'
import {setAdminLanguage} from '../../public/admin/admin-i18n.ts'

test('error disclosure actions are localized while the displayed and copied report stays unchanged',async ctx=>{
  const nodes={summary:{textContent:''},pre:{textContent:'',focus(){}},button:{textContent:'',onclick:async()=>{}},span:{textContent:''}}
  let copied:string|undefined,selected:string|undefined
  Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{},createElement:()=>({querySelector:(key:keyof typeof nodes)=>nodes[key]})}})
  Object.defineProperty(globalThis,'window',{configurable:true,value:{getSelection:()=>({selectAllChildren:(node:typeof nodes.pre)=>selected=node.textContent})}})
  const original=Object.getOwnPropertyDescriptor(navigator,'clipboard')
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:(text:string)=>copied=text}})
  ctx.after(()=>{
    if(original) Object.defineProperty(navigator,'clipboard',original)
    else Reflect.deleteProperty(navigator,'clipboard')
    Reflect.deleteProperty(globalThis,'document')
    Reflect.deleteProperty(globalThis,'window')
    setAdminLanguage('en')
  })
  const error={message:'Private validation details',status:400}
  const report=errorReport(error,'draft')
  for(const [language,title,copy,feedback] of [
    ['en','Error details','Copy details','Details copied.'],
    ['fr','Détails de l’erreur','Copier les détails','Détails copiés.'],
    ['es','Detalles del error','Copiar detalles','Detalles copiados.'],
    ['de','Fehlerdetails','Details kopieren','Details kopiert.']
  ]) {
    setAdminLanguage(language)
    appendErrorDetails({append(){}},error,'draft')
    assert.equal(nodes.summary.textContent,title)
    assert.equal(nodes.button.textContent,copy)
    assert.equal(nodes.pre.textContent,report)
    await nodes.button.onclick()
    assert.equal(copied,report)
    assert.equal(nodes.span.textContent,feedback)
  }
  navigator.clipboard.writeText=()=>{throw Error('Unavailable')}
  await nodes.button.onclick()
  assert.equal(selected,report)
  assert.match(nodes.span.textContent,/Details ausgewählt/)
})

test('diagnostics use only approved actions, verbatim public messages and integer HTTP status codes',()=>{
  const privateText='Private title by writer@example.test https://user:pass@example.test/admin/login?key=secret#token'
  const error={status:422,reportAction:'draft',message:privateText,stack:'private server details',cause:{key:'password'}}
  assert.equal(errorReport(error),[
    'Action · Save draft','Message · The server rejected the changes.','HTTP status · 422',
    'Next step · Review the validation message and correct the issue before retrying.'
  ].join('\n'))
  assert.match(errorReport({message:'Enter a title.'},'entry'),/Message · Enter a title\./)
  for (const status of [0,600,123.456,'403 /admin/login?token=secret',{},null]) {
    const text=errorReport({...error,message:'Enter a title. '+privateText,status,reportAction:privateText})
    assert.match(text,/Dashboard action/)
    assert.match(text,/HTTP status · Unavailable/)
    assert.doesNotMatch(text,/Enter a title|private|admin|https|@|secret|token|pass|login|\?/i)
  }
  assert.doesNotMatch(errorReport(privateText,'constructor'),/Private|example|constructor|pass/)
})

test('reports offer recovery steps for access, size, validation, overload and offline publication',()=>{
  for(const [status,hint] of [[401,/Sign in again/],[403,/permissions/],[404,/still available/],
    [409,/review the latest changes/],[413,/Reduce the size/],[429,/Wait a few minutes/],[503,/site administrator/]] as const) {
    const report=errorReport({status,message:'Private message'},'draft')
    assert.match(report,hint)
    assert.doesNotMatch(report,/Private message/)
  }
  const offline=errorReport(new TypeError('Failed to fetch /api/publish?token=secret'),'publish')
  assert.match(offline,/Publish site/)
  assert.match(offline,/HTTP status · Unavailable/)
  assert.match(offline,/Check the live site and History/)
  assert.match(offline,/check the connection/)
  assert.doesNotMatch(offline,/api|secret|token/)
})

test('dashboard requests preserve a failed response status and action without diagnostics copying request or response text',async t=>{
  t.mock.method(globalThis,'fetch',async (path:string)=>({
    ok:false,status:path==='/api/site'?502:400,
    async json() {
      if(path==='/api/site') throw SyntaxError('HTML proxy response with a private URL')
      return {error:'Private server text and user@example.test'}
    }
  }))
  for(const [path,body,action,status] of [
    ['draft',{site:'Private draft'},'Save draft',400],['publish',{pageId:'Private ID'},'Publish entry',400],
    ['publish',{},'Publish site',400],['site',undefined,'Load draft',502],['other?key=private',{},'Dashboard action',400]
  ] as const) {
    await assert.rejects(api(path,body),error=>{
      const report=errorReport(error)
      assert.ok(error && typeof error==='object' && 'status' in error)
      assert.equal(error.status,status)
      assert.ok(report.startsWith('Action · '+action+'\n'))
      assert.ok(report.includes('HTTP status · '+status))
      assert.doesNotMatch(report,/private|@example|key=|proxy|\/api/i)
      return true
    })
  }
})

test('a response without a saved version cannot confirm publication',async t=>{
  t.mock.method(globalThis,'fetch',async()=>({ok:true,status:200,json:async()=>({})}))
  await assert.rejects(api('publish',{}),{message:/Publication not confirmed.*previous page may still be public/})
})

test('review later keeps the local draft and a useful 409 report without either editor’s text',async()=>{
  const user={id:'author',role:'author',name:'Author'} as const
  const site=(title:string)=>({name:'Draft',theme:'Forma',plugins:[],pages:[{id:'entry',type:'post',title,slug:'entry',children:[]}]})
  const state={site:site('Local wording'),change:1,saved:0,undo:[],redo:[]}
  const session=draftSession({site:site('Old wording'),version:1,user,read:()=>state,
    apply:()=>assert.fail('A paused conflict must not change local work'),busy:()=>false,resolve:()=>null,
    request:async path=>{
      if(path==='site') return {site:site('Other wording'),version:2,user}
      throw Object.assign(Error('Secret'),{status:409})
    }})
  await assert.rejects(session.save(),error=>{
    const report=errorReport(error,'draft')
    assert.ok(error && typeof error==='object' && 'paused' in error)
    assert.equal(error.paused,true)
    assert.match(report,/HTTP status · 409/)
    assert.match(report,/Review edits/)
    assert.doesNotMatch(report,/wording|Secret|author/)
    return true
  })
  assert.equal(state.site.pages[0].title,'Local wording')
})
