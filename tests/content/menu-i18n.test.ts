import type {EditorState} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {setAdminLanguage} from '../../public/admin/admin-i18n.ts'
import {mt,menuRows,outline} from '../../public/content/menu-editor.ts'

test('menu actions and movement feedback use the dashboard language while link text and targets stay literal',ctx=>{
  ctx.after(()=>setAdminLanguage('en'))
  const items=[
    {id:'root',text:'Archive',url:'/main'},
    {id:'child',text:'Save link & <Search>',url:'/archive?x=1&y=2',depth:1}
  ]
  const before=structuredClone(items)
  for(const [language,action,level,move] of [
    ['en','Edit link','level 2','Move up'],
    ['fr','Modifier le lien','niveau 2','Monter'],
    ['es','Editar enlace','nivel 2','Subir'],
    ['de','Link bearbeiten','Ebene 2','Nach oben']
  ]) {
    setAdminLanguage(language)
    const html=menuRows(outline(items))
    assert.ok(html.includes('aria-label="'+action+' · Save link &amp; &lt;Search&gt;"'))
    assert.ok(html.includes(level))
    assert.match(html,/<strong>Archive<\/strong>/)
    assert.match(html,/data-do="outdent:1"/)
    assert.match(html,/<small>\/archive\?x=1&amp;y=2<\/small>/)
    assert.equal(mt('Move up'),move)
    const message=mt('{name} moved to position {position}, level {level}',{name:items[1].text,position:3,level:2})
    assert.ok(message.includes(items[1].text) && message.includes('3') && message.includes(level))
    assert.deepEqual(items,before)
  }
})

test('navigation settings keep the authored menu name and placement values when the interface changes',async ctx=>{
  Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{},querySelector:()=>true,getElementById:()=>null,
    createElement:()=>({dataset:{},querySelector:(key:string)=>key==='.menu-tabs'?{querySelector:()=>null}:null})}})
  Object.defineProperty(globalThis,'location',{configurable:true,value:{hash:'#example'}})
  ctx.after(()=>{Reflect.deleteProperty(globalThis,'document');Reflect.deleteProperty(globalThis,'location');setAdminLanguage('en')})
  const {settingsScreen}=await import('../../public/admin/settings.ts')
  const site={name:'Example',pages:[],theme:'Forma',plugins:[],settings:{language:'es-ES'},menus:[{id:'example',name:'New menu & <Links>',items:[],collapse:'tablet'}]}
  const root=document.createElement('main')
  const state:EditorState={site,version:0,user:{name:'Test',role:'administrator',id:'test'},authors:[],themes:{},plugins:[],fonts:[],
    releases:[],publishedPages:[],hasRelease:false,canNetwork:false,canPrivacy:true,safeMode:false,mailEnabled:false}
  setAdminLanguage('fr')
  await settingsScreen(root,'navigation',state,()=>assert.fail('rendering should not save a menu'))
  assert.match(root.innerHTML,/Nouveau menu/)
  assert.match(root.innerHTML,/<h2>New menu &amp; &lt;Links&gt;<\/h2>/)
  assert.match(root.innerHTML,/<option value="tablet" selected>Sur tablette · jusqu’à 900 px<\/option>/)
  assert.match(root.innerHTML,/Enregistrer les menus/)
  assert.equal(site.settings.language,'es-ES')
  assert.equal(site.menus[0].collapse,'tablet')
})
