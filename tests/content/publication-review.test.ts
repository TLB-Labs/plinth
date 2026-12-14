import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {createCMS} from '../../server.ts'
import type {EditorState,PublicationReview} from '../../types/admin.ts'
import type {Entry,Site} from '../../types/content.ts'
import {block,id} from '../../public/blocks/model.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {port} from '../helpers/http.ts'
import {required} from '../helpers/values.ts'

const article=(slug:string):Entry=>({id:id(),type:'post',slug,title:'Story about '+slug,children:[block('paragraph',{text:'Published story'})]})

async function setup(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-publication-review-'))
  const server=createCMS(dir,{starter:'blank'})
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(dir,{recursive:true,force:true})
  })
  const origin='http://127.0.0.1:'+port(server)
  const visit=(path:string)=>fetch(origin+path,{redirect:'manual'})
  async function visible(post:Entry,status:number) {
    const page=await visit('/'+post.slug)
    assert.equal(page.status,status,post.slug)
    assert.equal((await page.text()).includes(post.title),status===200,post.slug)
    const feed=await visit('/feed.xml')
    assert.equal(feed.status,200)
    assert.equal((await feed.text()).includes(post.title),status===200,post.slug)
  }
  function client(cookie='') {
    const call=(path:string,data?:object,headers?:Record<string,string>)=>fetch(origin+'/api/'+path,{
      method:data?'POST':'GET',headers:{cookie,origin,'x-plinth':'editor',...headers},body:JSON.stringify(data)
    })
    async function ok(path:string,data?:object,headers?:Record<string,string>) {
      const response=await call(path,data,headers)
      if(!response.ok) assert.fail(path+' '+response.status+' '+await response.text())
      return response
    }
    const state=async ():Promise<EditorState>=>(await ok('site')).json()
    const review=async (data:object):Promise<PublicationReview>=>(await ok('publish/review',data)).json()
    async function publish({site,version}:EditorState) {
      const result=await review({site,version})
      await ok('publish',{site,version,review:result.review})
    }
    return {call,ok,state,review,publish}
  }
  const password='a temporary publication test password'
  const session=(response:Response)=>client(required(response.headers.get('set-cookie')).split(';')[0])
  const guest=client()
  const owner=session(await guest.ok('account/setup',{name:'Owner',email:'owner@example.test',password}))
  async function member(role:'editor'|'contributor') {
    const email=role+'@example.test'
    await owner.ok('account/users',{name:role,email,password,role})
    return session(await guest.ok('account/login',{email,password}))
  }
  return {owner,member,visible,visit}
}

test('an editor reviews an administrator’s restored posts alongside unrelated work before publishing',async t=>{
  const {owner,member,visible,visit}=await setup(t)
  const editor=await member('editor'),contributor=await member('contributor')
  const original=await owner.state()
  const posts=['drafted','trashed','private'].map(article)
  original.site.pages.push(...posts)
  await owner.publish(original)
  const current=await owner.state()
  const release=current.releases[0].id
  const [,draft,trash,privatePost]=current.site.pages
  draft.draft=true
  trash.trashedAt=new Date().toISOString()
  privatePost.visibility='private'
  await owner.publish(current)
  for(const post of posts) await visible(post,404)

  await owner.ok('v1/releases/'+release+'/restore',{version:(await owner.state()).version})
  const {site,version}=await editor.state()
  const home={...site.pages[0],title:'Unrelated front page edit'}
  const payload={version,patch:{entries:[home]}}
  const denied=await contributor.call('publish/review',{version,patch:{entries:[]}})
  assert.equal(denied.status,403)
  assert.doesNotMatch(await denied.text(),/Story about|private|trashed|drafted/)
  const result=await editor.review(payload)
  assert.equal(result.version,version)
  for(const [index,previous] of ['Draft','Trash','Private'].entries()) {
    const post=posts[index]
    const entry=required(result.entries.find(row=>row.id===post.id))
    assert.equal(entry.previous,previous)
    assert.equal(entry.kind,'public')
    assert.equal(entry.title,post.title)
    assert.equal(entry.path,'/'+post.slug)
  }
  assert.ok(result.entries.some(row=>row.id===home.id && row.kind==='updated'))
  assert.equal((await editor.call('publish',payload)).status,409)
  assert.equal((await owner.call('publish',{...payload,review:result.review})).status,409)
  assert.equal((await editor.call('publish',{version,patch:{entries:[]},review:result.review})).status,409)
  const unchanged=await editor.state()
  assert.equal(unchanged.version,version)
  assert.deepEqual(unchanged.site,site)
  assert.equal(unchanged.releases.length,2)
  for(const post of posts) await visible(post,404)
  assert.doesNotMatch(await (await visit('/')).text(),/Unrelated front page edit/)

  await editor.ok('publish',{...payload,review:result.review})
  for(const post of posts) await visible(post,200)
  assert.match(await (await visit('/')).text(),/Unrelated front page edit/)
})

test('native replacement shows protected and absent posts, a scheduled return and shared design changes',async t=>{
  const now=Date.parse('2026-06-01T12:00:00.000Z')
  t.mock.timers.enable({apis:['Date'],now})
  const {owner,visible}=await setup(t)
  const initial=await owner.state()
  const locked=article('locked'),later=article('later'),added=article('newcomer')
  initial.site.pages.push(locked,later)
  await owner.publish(initial)
  const transfer:{site:Site}=await (await owner.ok('transfer/json')).json()
  const restricted=await owner.state()
  const {id:passwordId}:{id:string}=await (await owner.ok('protection',{password:'a test article password'})).json()
  Object.assign(restricted.site.pages[1],{visibility:'password',passwordId})
  restricted.site.pages[2].draft=true
  await owner.publish(restricted)
  const publishAt=new Date(now+60000).toISOString()
  transfer.site.pages[2].publishAt=publishAt
  transfer.site.pages.push({...added,authorId:restricted.user.id})
  transfer.site.settings={timezone:'Europe/London',tagline:'Changed tagline'}
  transfer.site.templates=[newLayout(transfer.site,'not-found','Custom missing page')]
  const {token}:{token:string}=await (await owner.ok('transfer/preview?mode=replace',transfer)).json()
  await owner.ok('transfer/import?mode=replace',transfer,{'x-transfer-preview':token,'x-transfer-confirm':'replace'})
  const {version,site}=await owner.state()
  const result=await owner.review({version,site})
  const entry=(post:Entry)=>required(result.entries.find(row=>row.id===post.id))
  assert.equal(entry(locked).previous,'Protected')
  assert.equal(entry(locked).kind,'public')
  assert.equal(entry(added).previous,'Absent')
  assert.equal(entry(added).kind,'public')
  assert.equal(entry(later).previous,'Draft')
  assert.equal(entry(later).kind,'scheduled')
  assert.equal(entry(later).publishAt,publishAt)
  assert.equal(result.timezone,'Europe/London')
  assert.ok(result.shared.length)
  assert.ok(result.templates.length)
  assert.ok(!JSON.stringify(result).includes(passwordId))
  await visible(locked,401)
  await visible(later,404)
  await visible(added,404)

  const changed={...site.pages[0],title:'A later edit'}
  await owner.ok('draft',{patch:{entries:[changed]},version})
  assert.equal((await owner.call('publish',{site,version:version+1,review:result.review})).status,409)
  const saved=await owner.state()
  assert.equal(saved.version,version+1)
  assert.equal(saved.releases.length,2)
  assert.equal(saved.site.pages[0].title,changed.title)
  await visible(locked,401)
  await visible(added,404)
  await owner.publish(saved)
  await visible(locked,200)
  await visible(added,200)
  await visible(later,404)
  t.mock.timers.setTime(now+60001)
  await visible(later,200)
})

test('schedule boundaries and elapsed time invalidate confirmation even without another save',async t=>{
  const now=Date.parse('2026-12-14T12:00:00Z')
  t.mock.timers.enable({apis:['Date'],now})
  const {owner}=await setup(t)
  const state=await owner.state()
  const item={...article('saturday'),publishAt:new Date(now+60000).toISOString()}
  const payload={version:state.version,patch:{entries:[item],order:[state.site.pages[0].id,item.id]}}
  const initial=await owner.review(payload)
  assert.equal(initial.expiresAt,item.publishAt)
  assert.equal(initial.entries.find(p=>p.id===item.id)?.kind,'scheduled')
  t.mock.timers.setTime(now+60000)
  assert.equal((await owner.call('publish',{...payload,review:initial.review})).status,409)
  assert.equal((await owner.state()).hasRelease,false)
  const fresh=await owner.review(payload)
  assert.equal(fresh.entries.find(p=>p.id===item.id)?.kind,'public')
  t.mock.timers.setTime(now+16*60000)
  assert.equal((await owner.call('publish',{...payload,review:fresh.review})).status,409)
  assert.deepEqual((await owner.state()).site,state.site)
})

test('a parent move identifies public children and a single-entry release invalidates a site review',async t=>{
  const {owner}=await setup(t)
  const initial=await owner.state()
  const parent={...article('about'),type:'page'}
  const child={...article('team'),type:'page',parentId:parent.id}
  initial.site.pages.push(parent,child)
  await owner.publish(initial)
  const {site,version}=await owner.state()
  const proposed={version,patch:{entries:[{...site.pages[1],slug:'studio'}]}}
  const review=await owner.review(proposed)
  const moved=required(review.entries.find(p=>p.id===child.id))
  assert.equal(moved.previousPath,'/about/team')
  assert.equal(moved.path,'/studio/team')
  assert.equal(moved.kind,'updated')
  await owner.ok('publish',{version,pageId:site.pages[0].id,patch:{entries:[{...site.pages[0],title:'Just Home'}]}})
  assert.equal((await owner.call('publish',{...proposed,review:review.review})).status,409)
  assert.equal((await owner.state()).site.pages[1].slug,'about')
})
