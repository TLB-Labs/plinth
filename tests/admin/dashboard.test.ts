import type {Entry} from '../../types/content.ts'
import type {Role} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {activityPanel,dashboardActivity,dashboardPreferences,dashboardRows} from '../../public/admin/dashboard.ts'
import {setAdminLanguage,t} from '../../public/admin/admin-i18n.ts'

const user={id:'writer',role:'author'} as const
const defaults=['site','counts','recent','publishing','quick','activity']
function browser() {
  const storage=new Map<string,string>()
  return {storage,localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value)}}
}

test('panel order and hidden controls belong to one account and browser origin',()=>{
  const host=browser()
  const prefs=dashboardPreferences(user,host)
  assert.deepEqual(prefs.order,defaults)
  prefs.order.reverse()
  prefs.hidden.add('quick')
  assert.equal(prefs.save(),true)
  const saved=dashboardPreferences(user,host)
  assert.deepEqual(saved.order,defaults.slice().reverse())
  assert.deepEqual([...saved.hidden],['quick'])
  assert.deepEqual(dashboardPreferences({id:'local'},host).order,defaults)
  assert.deepEqual(dashboardPreferences(user,browser()).order,defaults)
  assert.deepEqual(Object.keys(JSON.parse([...host.storage.values()][0])),['order','hidden'])
})

test('preferences ignore malformed data, duplicate IDs and unknown panels, and tolerate denied storage',()=>{
  const host=browser()
  host.localStorage.getItem=()=>'{'
  assert.deepEqual(dashboardPreferences(user,host).order,defaults)
  host.localStorage.getItem=()=>JSON.stringify({order:['activity',null,'recent','recent','constructor',7],hidden:['quick',{},'unknown']})
  const prefs=dashboardPreferences(user,host)
  assert.deepEqual(prefs.order,['activity','recent','site','counts','publishing','quick'])
  assert.deepEqual([...prefs.hidden],['quick'])
  const blocked=dashboardPreferences(user,{get localStorage():never{throw Error('blocked')}})
  blocked.hidden.add('publishing')
  assert.equal(blocked.save(),false)
  assert.ok(blocked.hidden.has('publishing'))
})

test('dashboard rows keep the selected reading order across compact and full-width panels',()=>{
  assert.deepEqual(dashboardRows(defaults),[['site'],['counts'],['recent','publishing','quick'],['activity']])
  assert.deepEqual(dashboardRows(['quick','counts','recent','activity']),[['quick'],['counts'],['recent'],['activity']])
  assert.deepEqual(dashboardRows(['publishing','quick','recent']),[['publishing','quick'],['recent']])
  assert.deepEqual(dashboardRows([]),[])
})

const date=(day:number)=>new Date(Date.UTC(2026,0,day)).toISOString()
const post=(id:string,fields:Partial<Entry>={}):Entry=>({id,children:[],slug:id,type:'post',authorId:user.id,title:id,draft:true,updatedAt:date(3),...fields})
const now=Date.parse(date(10))

test('Activity orders and bounds upcoming schedules and recent drafts without review, past or trashed entries',()=>{
  const pages=[post('review',{pending:true}),post('past',{draft:false,publishAt:date(9)}),post('trash',{trashedAt:date(6)}),
    ...[4,2,8,6].flatMap(day=>[post('draft'+day,{updatedAt:date(day)}),post('later'+day,{draft:false,publishAt:date(day+10)})])]
  const {scheduled,drafts}=dashboardActivity({site:{pages},user},now)
  assert.deepEqual(scheduled.map(p=>p.id),['later2','later4','later6'])
  assert.deepEqual(drafts.map(p=>p.id),['draft8','draft6','draft4'])
  assert.equal(pages[0].id,'review')
})

test('Activity excludes unavailable entries and escapes titles in each dashboard language',ctx=>{
  ctx.after(()=>setAdminLanguage('en'))
  const site={pages:[post('mine',{title:'Draft <Posts>'}),post('someone',{authorId:'other'}),post('page',{type:'page'}),
    post('soon',{draft:false,publishAt:date(12)}),post('private',{visibility:'private'})]}
  const activity=(role:Role)=>dashboardActivity({site,user:{...user,role}},now)
  assert.deepEqual(activity('subscriber'),{scheduled:[],drafts:[]})
  assert.deepEqual(activity('contributor').drafts.map(p=>p.id),['mine'])
  assert.equal(activity('contributor').scheduled.length,0)
  assert.deepEqual(activity('author').drafts.map(p=>p.id),['mine','private'])
  assert.deepEqual(activity('editor').drafts.map(p=>p.id),['mine','someone','page'])
  for(const [lang,title] of [['en','Activity'],['es','Actividad'],['fr','Activité'],['de','Aktivität']]) {
    setAdminLanguage(lang)
    const html=activityPanel({site,user:{...user,role:'contributor'}},()=>date(1))
    assert.ok(html.includes('<h2>'+title+'</h2>'))
    assert.ok(html.includes('Draft &lt;Posts&gt;'))
    assert.ok(!html.includes(t('Upcoming')))
    assert.doesNotMatch(html,/someone|private|page=soon/)
  }
})
