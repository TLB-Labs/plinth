import type {ServerPlugin} from '../../server/extensions/server-extensions.ts'
import type {Package,PluginPackage,ThemePackage} from '../../types/extensions.ts'
import type {Site} from '../../types/content.ts'
import type {User} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createAccounts } from '../../server/admin/accounts.ts'
import { createContentStore,validate } from '../../server/content/content-store.ts'
import { compilePublication } from '../../server/content/publication.ts'
import { block,starter } from '../../public/blocks/model.ts'
import { gallery } from '../../public/extensions/catalog.ts'
import { comparePackageVersions,packageChanges,resolveExtensions,validatePackage } from '../../public/extensions/extensions.ts'
import { galleryUpdate,withPackage,withoutPackage } from '../../public/extensions/package-ui.ts'
import { renderPage } from '../../public/site/render.ts'
import Quote from '../../plugins/Quote.ts'
import ReadingTime from '../../plugins/ReadingTime.ts'

const builtins={plugins:{Quote,ReadingTime},themes:{Forma:'.site{--ink:#111111}'}}
test('only active interactive blocks request a visitor module, once per rendered instance',()=>{
  const site=starter()
  site.assetRoot='/_plinth/abc-1'
  site.plugins=['Counter','Static']
  const plugins={
    Counter:{render:()=>'<button>Count</button>',mount(){throw Error('Requires a browser')}},
    Static:{render:()=>'<p>Static</p>'}
  }
  const page={title:'Two counters',children:[block('plugin-Counter'),block('plugin-Static'),block('plugin-Counter')]}
  const html=renderPage(site,page,plugins)
  assert.equal(html.match(/data-plinth-mount=/g)?.length,2)
  assert.match(html,/data-plinth-mount="\/_plinth\/abc-1\/plugins\/Counter.js"/)
  assert.doesNotMatch(renderPage(site,page,plugins,true),/data-plinth-mount/)
  assert.doesNotMatch(renderPage(site,page,{...plugins,Counter:{...plugins.Counter,render:()=>''}}),/data-plinth-mount/)
  site.plugins=['Static']
  assert.doesNotMatch(renderPage(site,page,plugins),/data-plinth-mount|<button>Count/)
  assert.throws(()=>validatePackage({...example('Testimonial'),mount:'Counter'}))
})
function example(id:'Tidal'):ThemePackage
function example(id:'Notice'|'Spotlight'|'Testimonial'):PluginPackage
function example(id:string):Package {
  const item=gallery.find(p=>p.id===id)
  assert.ok(item)
  assert.equal(item.kind,id==='Tidal'?'theme':'plugin')
  return structuredClone(item)
}
test('portable manifests default to API 1 and reject other declarations for themes and plugins',()=>{
  for(const pkg of [example('Tidal'),example('Notice')]) {
    const legacy={...pkg}
    delete legacy.apiVersion
    assert.deepEqual(validatePackage(legacy),legacy)
    assert.equal(validatePackage({...pkg,apiVersion:1}).apiVersion,1)
    for(const apiVersion of [0,1.1,2,'1',true,null]) {
      assert.throws(()=>validatePackage({...pkg,apiVersion}),/apiVersion.*1/)
    }
  }
  assert.doesNotThrow(()=>withPackage(starter(),{...example('Tidal'),id:'PlinthBeach'}))
})

test('new reserved plugin IDs are blocked, while existing packages can be edited, upgraded and restored',t=>{
  const db=new DatabaseSync(':memory:')
  const accounts=createAccounts(db)
  const admin=accounts.byId('local')!
  const open=()=>createContentStore(db,accounts,builtins,site=>compilePublication(site,{...builtins,accounts}))
  let store=open()
  t.after(()=>{store.close();db.close()})
  const {site,version}=store.state(admin)
  const pkg={...example('Notice'),id:'pLiNtHNotice'}
  assert.throws(()=>withPackage(site,pkg),/reserved/)
  site.packages=[pkg]
  site.plugins.push(pkg.id)
  assert.throws(()=>store.save(admin,{site,version}),/reserved/)
  store.close()
  db.prepare('UPDATE site SET draft=?').run(JSON.stringify(site))
  store=open()
  site.name='Keep existing content'
  store.save(admin,{site,version},true)
  const updated=withPackage(site,{...pkg,version:'2.0.0'})
  store.save(admin,{site:updated,version:1})
  assert.equal(store.state(admin).site.packages?.[0].version,'2.0.0')
  const removed=withoutPackage({...site,plugins:['Quote']},'plugin',pkg.id)
  store.save(admin,{site:removed,version:2},true)
  store.save(admin,{site:store.release(admin,1),version:3})
  assert.deepEqual(store.state(admin).site.packages,[pkg])
})

test('the offline gallery offers only newer versions of the same kind and ID',()=>{
  assert.equal(comparePackageVersions('1.10.1','1.9.13'),1)
  assert.equal(comparePackageVersions('2.0.1','2.0.2'),-1)
  assert.equal(comparePackageVersions('01.00.0','1.0.0'),0)
  assert.equal(comparePackageVersions('1.0.9007199254740993','1.0.9007199254740992'),1)
  for(const pkg of gallery) {
    const older={...pkg,version:'0.9.9'}
    assert.equal(galleryUpdate(older),pkg)
    assert.equal(galleryUpdate(pkg),undefined)
    assert.equal(galleryUpdate({...pkg,version:'3.0.0'}),undefined)
    assert.equal(galleryUpdate({...older,kind:pkg.kind==='theme'?'plugin':'theme'}),undefined)
    assert.equal(galleryUpdate({...older,id:'DifferentId'}),undefined)
  }
})
test('package comparison explains capability, setting, field and design changes without rendering supplied views',()=>{
  const old=example('Notice'),next=example('Notice')
  assert.ok(next.placement?.view.children && next.settings)
  next.placement.slot='afterContent'
  next.placement.view.children[0].text='hidden-view'
  next.settings[0].default='hidden-default'
  next.settings.pop()
  next.block=example('Testimonial').block
  const changes=packageChanges(old,next)
  assert.equal(changes.find(row=>row.name==='Placement')!.after,'After content · page, post')
  assert.equal(changes.find(row=>row.name==='Setting · message')!.note,'Default changed')
  assert.equal(changes.find(row=>row.name==='Setting · link')!.after,undefined)
  assert.equal(changes.find(row=>row.name==='Block field · link')!.after,'Project link · url')
  assert.doesNotMatch(JSON.stringify(changes),/hidden-/)
  const theme=example('Tidal'),updated=example('Tidal')
  assert.ok(updated.styles.elements && updated.templates)
  updated.styles.paper='#ccff00'
  updated.styles.elements.link.decoration='none'
  updated.templates[0].children[0].name='Another title'
  updated.patterns=[]
  const rows=packageChanges(theme,updated)
  assert.deepEqual(rows.map(row=>row.name),['Background','Element · link','Template','Pattern'])
  assert.equal(rows[2].note,'Design changed')
  assert.equal(rows[3].before,'Tidal introduction')
  assert.deepEqual(packageChanges(theme,theme),[])
})
function packageStore(t:test.TestContext) {
  const db=new DatabaseSync(':memory:')
  const accounts=createAccounts(db)
  const admin=accounts.byId('local')!
  const store=createContentStore(db,accounts,builtins,site=>compilePublication(site,{...builtins,accounts}))
  t.after(()=>{store.close();db.close()})
  return {store,admin,state:()=>store.state(admin)}
}
test('one prior package survives draft changes and failed transactions, and only admins can inspect or restore it',t=>{
  const {store,admin,state}=packageStore(t)
  const first=example('Notice')
  first.version='0.9.0'
  const original=withPackage(state().site,first,false)
  original.pluginSettings={Notice:{message:'Keep this setting'}}
  store.save(admin,{site:original,version:0},true)
  const update=withPackage(state().site,galleryUpdate(first)!,false)
  assert.throws(()=>store.save(admin,{site:update,version:1},false,()=>{throw Error('Failed save')}),/Failed save/)
  assert.deepEqual(store.packageHistory(admin),[])
  assert.throws(()=>store.packageHistory(admin,'plugin','Notice'),{status:404})
  assert.throws(()=>store.save({id:'editor',name:'Editor',role:'editor'},{site:update,version:1}),{status:403})
  store.save(admin,{site:update,version:1})
  const prior=()=>store.packageHistory(admin,'plugin','Notice')
  assert.deepEqual(prior(),first)
  assert.deepEqual({...store.packageHistory(admin)[0]},{kind:'plugin',id:'Notice',version:'0.9.0'})
  for(const role of ['author','editor','subscriber'] as const) {
    assert.throws(()=>store.packageHistory({role,name:role,id:role}),{status:403})
    assert.throws(()=>store.packageHistory({role,name:role,id:role},'plugin','Notice'),{status:403})
  }
  const current=state()
  current.site.pages[0].title='Keep this draft'
  current.site.name='Changed site'
  current.site.styles={paper:'#123456'}
  current.site.pluginSettings!.Notice.message='Edited after upgrading'
  store.save(admin,current)
  const restore=withPackage(state().site,prior(),false)
  assert.throws(()=>store.save(admin,{site:restore,version:2}),{status:409})
  assert.deepEqual(prior(),first)
  store.save(admin,{site:restore,version:3})
  assert.deepEqual(state().site.packages,[first])
  assert.equal(state().site.plugins.includes('Notice'),false)
  assert.equal(state().site.name,'Changed site')
  assert.equal(state().site.styles!.paper,'#123456')
  assert.equal(state().site.pages[0].title,'Keep this draft')
  assert.equal(state().site.pluginSettings!.Notice.message,'Edited after upgrading')
  assert.equal(store.published()!.site.pages[0].title,'Home')
  assert.deepEqual(prior(),example('Notice'))
  const revised={...first,description:'Same version, changed description'}
  store.save(admin,{site:withPackage(state().site,revised,false),version:4})
  assert.deepEqual(prior(),first)
  store.save(admin,{site:withoutPackage(state().site,'plugin','Notice'),version:5})
  assert.deepEqual(store.packageHistory(admin),[])
})
test('rollback never removes used blocks, shortcodes, references in bundled designs or incompatible stored values',t=>{
  const {store,admin,state}=packageStore(t)
  const previous=example('Notice')
  const old=withPackage(state().site,previous,false)
  store.save(admin,{site:old,version:0})
  const updated={...previous,version:'2.0.0',block:example('Testimonial').block}
  const theme=example('Tidal')
  theme.patterns![0].children[0].children!.push(block('plugin-Notice'))
  const site=withPackage(withPackage(state().site,updated,false),theme,false)
  store.save(admin,{site,version:1})
  const prior=()=>store.packageHistory(admin,'plugin','Notice')
  assert.throws(()=>withPackage(state().site,prior(),false),/Tidal introduction/)
  assert.throws(()=>withoutPackage(state().site,'plugin','Notice'),/Tidal introduction/)
  const bypass=state()
  bypass.site.packages![0]=previous
  assert.throws(()=>store.save(admin,bypass),{status:400})
  assert.equal(prior().version,'1.0.0')
  const plain=withoutPackage(state().site,'theme','Tidal')
  plain.pages[1].trashedAt=new Date().toISOString()
  plain.pages[1].children.push(block('shortcode',{shortcode:'[notice quote="Example"]'}))
  assert.throws(()=>withPackage(plain,previous,false),/Projects/)
  plain.pages[1].children.pop()
  const link=block('plugin-Notice',{values:{link:'x'.repeat(5000)}})
  plain.pages[0].children.push(link)
  assert.throws(()=>withPackage(plain,updated,false),/shorter URL/)
  plain.pages[0].children.pop()
  const newer=withPackage(plain,{...example('Tidal'),version:'2.0.0'},false)
  store.save(admin,{site:withoutPackage(newer,'plugin','Notice'),version:2})
  const restoreTheme=()=>store.packageHistory(admin,'theme','Tidal')
  assert.throws(()=>store.save(admin,{site:withPackage(state().site,restoreTheme(),false),version:3}),/installed block/)
  assert.equal(state().site.packages![0].version,'2.0.0')
  assert.deepEqual(restoreTheme(),theme)
})
test('the gallery and portable updates preserve block data and separate the draft from the live release',t=>{
  const db=new DatabaseSync(':memory:')
  const accounts=createAccounts(db)
  const admin:User={role:'administrator',id:'local',name:'Admin'}
  const compile=(release:Site)=>compilePublication(release,{...builtins,accounts})
  const store=createContentStore(db,accounts,builtins,compile)
  t.after(()=>{store.close();db.close()})
  let site=store.state(admin).site
  for(const pkg of gallery) site=withPackage(site,pkg,true)
  const quote=block('plugin-Testimonial',{values:{name:'Maya & Kai',quote:'Home.',link:'/studio'}})
  const post=site.pages.find(p=>p.type==='post')
  assert.ok(post)
  post.children.push(quote)
  site.plugins.push('ReadingTime')
  site.pluginSettings={Notice:{message:'In the studio',link:'/projects'},ReadingTime:{speed:'300',label:'min'}}
  store.save(admin,{site,version:0},true)
  const html=()=>store.published()!.files.get('/'+post.slug)!.content.toString()
  assert.match(html(),/In the studio/)
  assert.match(html(),/Maya &amp; Kai/)
  assert.match(html(),/1 min</)
  assert.match(html(),/--paper:#291c2d/)
  const next=example('Testimonial')
  assert.ok(next.block?.view.children)
  next.block.view.children[0].text='Review: {{quote}}'
  next.version='2.0.0'
  site=withPackage(store.state(admin).site,next,true)
  store.save(admin,{site,version:1})
  assert.doesNotMatch(html(),/Review:/)
  store.save(admin,{site,version:2},true)
  assert.match(html(),/Review: Home\./)
  assert.match(html(),/Maya &amp; Kai/)
  assert.equal(store.release(admin,1).packages!.find(p=>p.id==='Testimonial')!.version,'1.0.0')
  assert.throws(()=>withoutPackage(site,'theme','Afterglow'),/different theme/)
  assert.throws(()=>withoutPackage(site,'plugin','Testimonial'),/Deactivate/)
  site=store.state(admin).site
  site.plugins=site.plugins.filter(k=>k!=='Testimonial')
  assert.throws(()=>withoutPackage(site,'plugin','Testimonial'),/blocks/)
  store.save(admin,{site,version:3},true)
  assert.doesNotMatch(html(),/Maya &amp; Kai/)
  const draft=store.state(admin).site
  const saved=draft.pages.find(p=>p.id===post.id)
  assert.ok(saved)
  assert.equal(saved.children.at(-1)?.values?.name,'Maya & Kai')
  saved.children.pop()
  validate(withoutPackage(draft,'plugin','Testimonial'),builtins)
})
test('packages reject executable markup, style injection, reserved fields, name collisions and unknown types',()=>{
  const changes:((p:PluginPackage)=>void)[]=[
    p=>Object.assign(p.block!.view,{tag:'script'}),p=>p.icon='../directory',p=>Object.assign(p.block!.view,{style:'color:red'}),
    p=>p.block!.fields![1].key='constructor',p=>p.block!.fields![1].key=p.block!.fields![0].key,
    p=>Object.assign(p.block!.fields![0],{type:'html'}),p=>Object.assign(p.block!.view.children![0],{onclick:'alert(1)'}),p=>p.version='unbounded'
  ]
  for(const change of changes) {
    const pkg=example('Testimonial')
    change(pkg)
    assert.throws(()=>validatePackage(pkg),{status:400})
  }
  const theme=example('Tidal')
  theme.styles.heading='Arial;}</style><script>'
  assert.throws(()=>validatePackage(theme),{status:400})
  const custom=example('Tidal')
  custom.styles.customCSS='.site{display:none}'
  assert.throws(()=>validatePackage(custom),{status:400})
  assert.throws(()=>validate(withPackage(starter(),{...example('Testimonial'),id:'Quote'},true),builtins),{status:400})
  assert.throws(()=>validate({...starter(),plugins:['ReadingTime'],pages:starter().pages.map(p=>({...p,children:[block('plugin-ReadingTime')]}))},builtins),{status:400})
})
test('values and link destinations in templates never become executable markup',()=>{
  const site=withPackage(starter(),example('Testimonial'),true)
  const page=site.pages[0]
  page.children=[block('plugin-Testimonial',{values:{quote:'</blockquote><img onerror=bad()>',name:'{{page.title}}',link:'javascript:run()'}})]
  const html=renderPage(site,page,resolveExtensions(site,builtins).plugins)
  assert.doesNotMatch(html,/<img|javascript:run/)
  assert.match(html,/&lt;img/)
  assert.match(html,/href="#"/)
  assert.match(html,/\{\{page.title\}\}/)
})
test('responsive style data is checked independently for each device',()=>{
  for(const key of ['mobile','tablet'] as const) {
    const site=starter()
    const item=site.pages[0].children[0]
    item[key]={hidden:false,tracking:1,margin:[5,-10,20,5],borderWidth:[0,1,2,3],borderStyle:'solid',borderColor:'#334455',shadow:'soft'}
    validate(site,builtins)
    for(const patch of [{shadow:'arbitrary-css'},{tracking:-20},{margin:[1,2,3]},{borderColor:'red'},{selfAlign:'bogus'},{maxWidth:'200'}]) {
      const copy=structuredClone(site)
      Object.assign(copy.pages[0].children[0][key]!,patch)
      assert.throws(()=>validate(copy,builtins),{status:400})
    }
  }
})

test('native validation, filters and lifecycle events follow committed draft and release versions only',async t=>{
  const {createServerExtensions}=await import('../../server/extensions/server-extensions.ts')
  const db=new DatabaseSync(':memory:')
  const accounts=createAccounts(db)
  const events:string[]=[]
  let renders=0
  const hooks=createServerExtensions(db,{Quote:{
    validateDraft({site}) {if(site.name==='Invalid') return 'Choose a different site name.'},
    validatePublication({site}) {if(site.name==='Not ready') return 'Site is not ready.'},
    activated({version,setOption}) {events.push('on:'+version);setOption('posts',1)},
    draftSaved({version}) {events.push('draft:'+version)},
    published({version,getOption}) {events.push('release:'+version+':'+getOption('posts'))},
    deactivated({version}) {events.push('off:'+version)},
    filterHTML(html,{entry,escape}) {
      renders++
      return html.replace('</head>','<meta name="example" content="'+escape(entry.title)+'"></head>')
    }
  }},builtins.plugins)
  const store=createContentStore(db,accounts,{...builtins,hooks},(site,mode)=>compilePublication(site,{...builtins,accounts,hooks,...mode}))
  t.after(()=>{store.close();db.close()})
  const admin=accounts.byId('local')!
  const write=async(name:string,publish=true,change:(site:Site)=>void=()=>{},beforeCommit?:()=>void)=>{
    const state=store.state(admin)
    state.site.name=name
    change(state.site)
    return await store.save(admin,state,publish,beforeCommit)
  }
  await write('Studio')
  assert.deepEqual(events,['draft:1','on:1','release:1:1'])
  assert.ok(renders>0)
  const initial=store.published()!
  assert.match(initial.files.get('/')!.content.toString(),/<meta name="example" content="Home">/)
  const count=renders
  await assert.rejects(write('Invalid',false),{status:422})
  await assert.rejects(write('Not ready'),{status:422})
  assert.equal(renders,count)
  assert.equal(store.published(),initial)
  await assert.rejects(write('Rollback',true,undefined,()=>{throw Error('Rollback')}),/Rollback/)
  assert.equal(store.state(admin).version,1)
  assert.equal(store.published(),initial)
  assert.equal(events.length,3)
  await write('Change',false)
  await write('Theme',true,site=>site.plugins=[])
  assert.deepEqual(events.slice(3),['draft:2','off:3'])
  assert.doesNotMatch(store.published()!.files.get('/')!.content.toString(),/name="example"/)
})

test('server routes isolate options, restrict permissions and verify the actor again after reading a write',async t=>{
  const {createServerExtensions}=await import('../../server/extensions/server-extensions.ts')
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const module:ServerPlugin={routes:{
    read:{method:'GET',permission:'public',handle:({getOption,setOption})=>({value:getOption('note'),writable:!!setOption})},
    write:{method:'POST',permission:'admin',handle:({input,setOption})=>{assert.ok(setOption && input && typeof input==='object' && 'value' in input);setOption('note',input.value);return true}}
  }}
  const hooks=createServerExtensions(db,{Quote:module,ReadingTime:module},builtins.plugins)
  const site=starter()
  site.plugins.push('ReadingTime')
  let actor:User={name:'Admin',id:'first',role:'administrator'}
  const call=(id:string,write=false,body=()=>({value:'My note'}))=>hooks.endpoint(site,[id,write?'write':'read'],write?'POST':'GET',new URLSearchParams(),()=>actor,async()=>body())
  assert.equal(hooks.discover(site,null).length,2)
  assert.equal(hooks.discover(site,actor).length,4)
  await call('Quote',true)
  assert.deepEqual(await call('Quote'),{value:'My note',writable:false})
  assert.deepEqual(await call('ReadingTime'),{value:null,writable:false})
  await assert.rejects(call('Quote',true,()=>({value:'a'.repeat(270000)})),{status:413})
  await assert.rejects(call('Quote',true,()=>{actor={...actor,id:'second'};return {value:'Changed'}}),{status:401})
  actor.role='editor'
  await assert.rejects(call('Quote',true),{status:403})
  assert.deepEqual(await call('Quote'),{value:'My note',writable:false})
  site.plugins=[]
  await assert.rejects(call('Quote'),{status:404})
  // @ts-expect-error JavaScript companions must also reject public writes at runtime.
  assert.throws(()=>createServerExtensions(db,{Quote:{routes:{save:{method:'POST',permission:'public',handle(){}}}}},builtins.plugins),/Invalid server route/)
})

test('portable responsive controls inherit by device without duplicating content or link labels',()=>{
  const site=withPackage(starter(),example('Spotlight'),true)
  const sample=block('plugin-Spotlight',{values:{project:'Glass & Pine',size:'50'},
    tablet:{values:{alignment:'center',inset:'14'}},mobile:{values:{size:'28',paper:'#402030'}}})
  site.pages[0].children=[sample]
  site.pluginSettings={Spotlight:{linkColor:'#4455ff',linkText:'View <project>'}}
  validate(site,builtins)
  const render=()=>renderPage(site,site.pages[0],resolveExtensions(site,builtins).plugins)
  const html=render()
  assert.equal(html.match(/Glass &amp; Pine/g)?.length,1)
  assert.match(html,/style="color:#4455ff".*>View &lt;project&gt;<\/a>/)
  assert.match(html,/font-size:var\(--plinth-field-size,50px\)/)
  assert.match(html,/@container \(max-width:900px\)[^}]*--plinth-field-inset:14px;--plinth-field-alignment:center/)
  assert.match(html,/@container \(max-width:580px\)[^}]*--plinth-field-paper:#402030;--plinth-field-size:28px/)
  sample.values.showLink='false'
  assert.doesNotMatch(render(),/View &lt;project&gt;/)
  const pkg=example('Spotlight')
  const size=pkg.block!.fields!.find(f=>f.key==='size')
  assert.ok(size?.type==='number')
  size.min=32
  assert.throws(()=>withPackage(site,pkg,true),/Home.*Title size/)
  assert.match(packageChanges(example('Spotlight'),pkg).find(row=>row.name==='Block field · size')!.note!,/limits/)
})

test('portable controls require typed bindings, valid choices and bounded device-specific values',()=>{
  const edits:((p:PluginPackage)=>void)[]=[
    p=>p.block!.fields!.find(f=>f.key==='inset')!.default='3',
    p=>Object.assign(p.block!.fields!.find(f=>f.key==='size')!,{min:-1}),
    p=>Object.assign(p.block!.fields!.find(f=>f.key==='size')!,{step:0}),
    p=>Object.assign(p.block!.fields!.find(f=>f.key==='size')!,{max:2001}),
    p=>p.block!.fields!.find(f=>f.key==='paper')!.default='red',
    p=>Object.assign(p.block!.fields!.find(f=>f.key==='showLink')!,{default:true}),
    p=>p.block!.fields!.find(f=>f.type==='select')!.options.push({value:'start',label:'Again'}),
    p=>p.block!.fields!.find(f=>f.type==='select')!.options.push({value:'url',label:'Unsafe'}),
    p=>p.block!.fields![0].responsive=true,
    p=>Object.assign(p.settings![1],{responsive:true}),
    p=>p.placement={slot:'afterContent',types:['page'],view:{tag:'p',style:{color:'paper'},text:'hi'}},
    p=>p.block!.view.showIf='setting.linkColor',
    p=>p.block!.view.style!.color='project',
    p=>p.block!.view.style!.color='missing',
    p=>p.block!.view.style!['background-image']='paper',
    p=>delete p.block!.view.style!.padding
  ]
  for(const edit of edits) {
    const pkg=example('Spotlight')
    edit(pkg)
    assert.throws(()=>validatePackage(pkg),{status:400})
  }
  const site=withPackage(starter(),example('Spotlight'),true)
  for(const overrides of [{values:{alignment:'justify'}},{values:{showLink:'1'}},{values:{paper:'#fff'}},
    {tablet:{values:{showLink:'false'}}},{mobile:{values:{size:42}}},{mobile:{values:{inset:'15'}}},
    {tablet:{values:{size:'24px;position:fixed'}}},{mobile:{values:{ink:'red'}}}]) {
    site.pages[0].children=[Object.assign(block('plugin-Spotlight'),overrides)]
    assert.throws(()=>validate(site,builtins),{status:400})
  }
  site.pages[0].children=[block('shortcode',{shortcode:'[Spotlight paper="red;position:fixed" size="24px" alignment="x"]'})]
  const html=renderPage(site,site.pages[0],resolveExtensions(site,builtins).plugins)
  assert.match(html,/--plinth-field-size,44px/)
  assert.doesNotMatch(html,/position:fixed|24px|--plinth-field-alignment,x/)
})
