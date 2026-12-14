import type {Menu,MenuItem,Site} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {menuDepth,validNavigation,validCollapse} from '../../public/content/menu-model.ts'
import {outline,moveBranch,removeLink,menuRows} from '../../public/content/menu-editor.ts'
import {renderPage} from '../../public/site/render.ts'
import {validate} from '../../server/content/content-store.ts'
import {block,blankStarter,starter,homeMenuItems} from '../../public/blocks/model.ts'
import {relink} from '../../public/site/content.ts'
import {validBlock} from '../../public/blocks/blocks.ts'

const links=(depths:number[]):MenuItem[]=>depths.map((depth,i)=>({id:'id'+i,text:'Link '+i,url:'/link-'+i,depth}))
const shape=(items:MenuItem[])=>items.map(item=>item.id.slice(2)+':'+item.depth).join(' ')
const menu=(items:MenuItem[]):Menu=>({id:'primary',name:'Main & more',items})
const context=(items:MenuItem[])=>{
  const site=starter()
  site.menus=[menu(items)]
  site.primaryMenu='primary'
  return site
}
const extensions={plugins:{Quote:{}},themes:{Forma:''},validateBlock:validBlock}
const pageHTML=(site:Site)=>renderPage(site,site.pages[0],{})

test('the studio menu follows the original entry across withdrawal, path reuse and return',()=>{
  const site=starter(),project=site.pages[1]
  const navigation=()=>pageHTML(site).match(/<nav\b.*?<\/nav>/s)?.[0]||''
  assert.match(navigation(),/href="\/projects"/)
  project.draft=true
  assert.doesNotMatch(navigation(),/Projects/)
  project.draft=false
  project.trashedAt='2026-12-01T00:00:00.000Z'
  assert.doesNotMatch(navigation(),/Projects/)
  const before=structuredClone(site)
  project.slug='original'
  site.pages.push({...project,id:'other',title:'Other',slug:'projects',trashedAt:undefined,children:[]})
  relink(site,before)
  assert.doesNotMatch(navigation(),/Projects/)
  delete project.trashedAt
  assert.match(navigation(),/href="\/original"[^>]*><span>Projects/)
  assert.doesNotMatch(navigation(),/href="\/projects"/)
  site.pages.splice(1,1)
  assert.doesNotMatch(navigation(),/Projects/)
})

test('navigation imported from local links retains fragments and does not bind off-site or explicit custom links',()=>{
  const site=starter(),nav=site.pages[0].children[0].children!.find(b=>b.type==='nav')!
  nav.children=[block('link',{text:'More',url:'/studio?from=home#contact'}),
    block('link',{text:'Other',url:'https://example.org/studio'}),block('link',{text:'Back',url:'#top'})]
  const items=homeMenuItems(site)
  assert.deepEqual(items.map(item=>item.entryId),[site.pages[2].id,undefined,undefined])
  site.menus![0].items=[...items,{id:'custom',text:'Manual',url:'/studio',literal:true}]
  const before=structuredClone(site)
  site.pages[2].slug='workshop'
  relink(site,before)
  assert.equal(items[0].url,'/workshop?from=home#contact')
  assert.match(pageHTML(site),/href="\/studio"><span>Manual/)
  site.pages[2].draft=true
  assert.doesNotMatch(pageHTML(site),/from=home/)
  assert.match(pageHTML(site),/href="\/studio"><span>Manual/)
  assert.equal(validNavigation(menu([{...items[0],literal:true}])),false)
})

test('each starter page has a main heading and a custom design keeps its own choice',()=>{
  for(const site of [starter(),blankStarter()]) for(const page of site.pages) {
    const html=renderPage(site,page,{},false,{landmarks:true})
    assert.equal(html.match(/<h1\b/g)?.length,1,page.title)
    assert.match(html,/<main [^>]*>.*<h1\b/s)
  }
  const site=blankStarter(),home=site.pages[0]
  home.children.push(block('heading',{text:'Custom heading',level:1}))
  const html=renderPage(site,home,{},false,{landmarks:true})
  assert.equal(html.match(/<h1\b/g)?.length,1)
  assert.doesNotMatch(html,/>Home</)
})

test('navigation keeps legacy nesting, primary selection, explicit menu and local builder children',()=>{
  const items=links([0,1,1,0]).map(({depth,...item})=>({...item,nested:!!depth}))
  assert.deepEqual(items.map(menuDepth),[0,1,1,0])
  assert.equal(validNavigation(menu(items)),true)
  const site=context(items), nav=site.pages[0].children[0].children!.find(b=>b.type==='nav')!
  const rendered=pageHTML(site)
  assert.match(rendered,/aria-label="Main &amp; more"/)
  assert.equal(rendered.match(/class="nav-branch"/g)?.length,1)
  assert.match(rendered,/nav-sub"><li>.*Link 1.*Link 2.*<\/ul><\/li><li>.*Link 3/)
  assert.equal((rendered.match(/class="nav-panel nav-root"/g)||[]).length,1)
  const secondary=menu(links([0]))
  secondary.id='other'
  secondary.items[0].text='Other links'
  secondary.collapse='tablet'
  site.menus!.push(secondary)
  nav.menuId='other'
  assert.match(pageHTML(site),/nav-tablet.*Other links/)
  nav.collapse='never'
  assert.match(pageHTML(site),/nav-never.*Other links/)
  nav.menuId='local'
  const local=pageHTML(site)
  assert.match(local,/nav-never.*Projects/)
  assert.doesNotMatch(local,/Other links|Link 0/)
  nav.menuId='missing'
  assert.match(pageHTML(site),/nav-never.*Projects/)
})

test('saved menus optionally keep a search form inside the disclosure, including a search-only menu',()=>{
  const site=context(links([0,1]))
  const primary=site.menus![0]
  assert.doesNotMatch(pageHTML(site),/nav-search/)
  primary.showSearch=true
  assert.doesNotThrow(()=>validate(site,extensions))
  assert.match(pageHTML(site),/Link 1.*<\/ul><\/li><li class="nav-search"><form action="\/search" method="get"[^>]+>\s*<input type="search" name="q"/)
  primary.items=[]
  assert.match(pageHTML(site),/nav-root"><li class="nav-search">/)
  site.pages[0].children[0].children!.find(b=>b.type==='nav')!.menuId='local'
  assert.doesNotMatch(pageHTML(site),/nav-search/)
  Object.assign(primary,{showSearch:'false'})
  assert.throws(()=>validate(site,extensions))
})

test('six-level disclosure menus escape options, retain noopener, mark active links and hide unavailable entry branches',()=>{
  const items=links([0,1,2,3,4,5,0])
  Object.assign(items[0],{text:'Books & "<News>"',title:'" <img>',description:'<script>content</script>',rel:'nofollow noopener',external:true})
  const site=context(items)
  items[6].url='/'
  assert.doesNotThrow(()=>validate(site,extensions))
  const html=pageHTML(site)
  assert.equal(html.match(/class="nav-branch"/g)?.length,5)
  assert.match(html,/aria-current="page"/)
  assert.match(html,/rel="nofollow noopener"/)
  assert.match(html,/title="&quot; &lt;img&gt;"/)
  assert.match(html,/&lt;script&gt;content&lt;\/script&gt;/)
  assert.doesNotMatch(html,/<script>|"<News>"/)
  items[1].entryId=site.pages[1].id
  items[1].url='/old?source=menu#part'
  assert.ok(pageHTML(site).includes('/'+site.pages[1].slug+'?source=menu#part'))
  for(const state of [{draft:true},{pending:true},{visibility:'password'},{visibility:'private'},{trashedAt:'2025-01-01'},{publishAt:'2999-01-01'}]) {
    const restricted=structuredClone(site)
    Object.assign(restricted.pages[1],state)
    assert.doesNotMatch(pageHTML(restricted),/Link [1-5]|source=menu|nav-branch/)
  }
  site.pages.splice(1,1)
  assert.doesNotMatch(pageHTML(site),/Link [1-5]|source=menu|nav-branch/)
})

test('menu validation rejects invalid hierarchy, duplicate identity, link options and collapse values',()=>{
  for(const depths of [[1],[0,2],[0,-1],[0,.5],[0,1,2,3,4,5,6]]) assert.throws(()=>validate(context(links(depths)),extensions))
  for(const invalid of [{rel:'opener'}, {rel:'nofollow" onclick="alert'}, {external:1}, {title:3},{description:'x'.repeat(301)},
    {id:'id0'},{entryId:'wrong id'}, {nested:1}]) {
    const items=links([0,1])
    Object.assign(items[1],invalid)
    assert.equal(validNavigation(menu(items)),false)
  }
  for(const value of ['phone','tablet','always','never','',undefined]) assert.equal(validCollapse(value),true)
  assert.equal(validNavigation({...menu([]),collapse:'100%'}),false)
  const site=context(links([0]))
  site.pages[0].children[0].children!.find(b=>b.type==='nav')!.collapse='100%'
  assert.throws(()=>validate(site,extensions))
})

test('moving, nesting and reparenting preserve complete branches, sibling order and identifiers',()=>{
  const original=links([0,1,2,1,0,1,0])
  const rows=outline(original)
  const move=(from:number,action:string,target?:number)=>shape(moveBranch(rows,from,action,target)!)
  assert.equal(move(0,'down'),'4:0 5:1 0:0 1:1 2:2 3:1 6:0')
  assert.equal(move(3,'up'),'0:0 3:1 1:1 2:2 4:0 5:1 6:0')
  assert.equal(move(4,'indent'),'0:0 1:1 2:2 3:1 4:1 5:2 6:0')
  assert.equal(move(1,'outdent'),'0:0 3:1 1:0 2:1 4:0 5:1 6:0')
  assert.equal(move(4,'inside',1),'0:0 1:1 2:2 4:2 5:3 3:1 6:0')
  assert.equal(move(1,'inside',-1),'0:0 3:1 4:0 5:1 6:0 1:0 2:1')
  assert.equal(move(4,'before',3),'0:0 1:1 2:2 4:1 5:2 3:1 6:0')
  assert.equal(move(1,'after',4),'0:0 3:1 4:0 5:1 1:0 2:1 6:0')
  assert.equal(shape(removeLink(rows,0)),'1:0 2:1 3:0 4:0 5:1 6:0')
  assert.equal(shape(original),'0:0 1:1 2:2 3:1 4:0 5:1 6:0')
  assert.match(menuRows(rows),/aria-label="Move Link 2, level 3"/)
})

test('dragging onto descendants and overflowing a six-level tree are rejected',()=>{
  const rows=outline(links([0,1,2,3,4,5,0,1]))
  for(const target of [0,1,3,5]) for(const action of ['inside','before','after']) assert.equal(moveBranch(rows,0,action,target),undefined)
  assert.equal(moveBranch(rows,6,'inside',4),undefined)
  assert.equal(moveBranch(rows,7,'inside',5),undefined)
  assert.equal(moveBranch(rows,0,'outdent'),undefined)
  for(const row of rows) for(const target of rows) for(const action of ['inside','before','after']) {
    const moved=moveBranch(rows,row.index,action,target.index)
    if(moved) {
      assert.equal(validNavigation(menu(moved)),true)
      assert.equal(new Set(moved.map(item=>item.id)).size,rows.length)
    }
  }
})
