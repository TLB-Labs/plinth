import type {Block} from '../../types/blocks.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {setAdminLanguage} from '../../public/admin/admin-i18n.ts'
import {bt,blockName} from '../../public/editor/builder-i18n.ts'
import {blockChoices,searchBlocks} from '../../public/editor/inserter.ts'
import {outlineHTML,commandItems} from '../../public/editor/builder-tools.ts'
import {block,starter} from '../../public/blocks/model.ts'

test('translated block search accepts local names, accent-free input and English keywords without renaming blocks',t=>{
  t.after(()=>setAdminLanguage('en'))
  const site=starter()
  const before=structuredClone(site)
  for(const [language,gallery,term] of [['fr','Galerie','galerie'],['es','Galería','galeria'],['de','Galerie','galerie'],['en','Gallery','gallery']]) {
    setAdminLanguage(language)
    const rows=blockChoices({site,page:site.pages[0],user:{role:'administrator'}})
    for(const search of [term,'Gallery','photos']) {
      const result=searchBlocks(rows,search).find((item:{key:string})=>item.key==='gallery')
      assert.ok(result)
      assert.equal(result.title,gallery)
      assert.equal(result.category,'Media')
    }
    if (language!=='en') for (const label of ['Full height','Background source','Featured image (current entry)','Replace video','Remove video',
      'Start with a heading','Browse patterns','Start designing {title}','Page settings for {title}']) {
      assert.notEqual(bt(label),label)
    }
    assert.equal(blockName('plugin-Example','Gallery'),'Gallery')
  }
  assert.deepEqual(site,before)
})

test('the command palette, editor and outline keep authored page and layer names verbatim',t=>{
  t.after(()=>setAdminLanguage('en'))
  setAdminLanguage('de')
  const site=starter(),page=site.pages[0]
  page.title='Pages'
  page.children=[block('heading',{text:'My <title>',name:'Settings'})]
  const items=commandItems({site,page,canAdmin:true,canReview:true},(b:Block)=>b.name||b.type,()=> 'type')
  assert.equal(items.find(item=>item.action==='page:'+page.id)?.title,'Pages')
  assert.equal(items.find(item=>item.action==='select:'+page.children[0].id)?.title,'Settings')
  assert.equal(items.find(item=>item.action==='insert:heading')?.title,'Überschrift einfügen')
  assert.equal(bt('Settings'),'Einstellungen')
  assert.equal(bt('Enable {name}',{name:'Settings'}),'Settings aktivieren')
  assert.match(outlineHTML(page,undefined),/My &lt;title&gt;/)
  assert.match(outlineHTML(page,undefined),/<dt>Wörter<\/dt><dd>2<\/dd>/)
  assert.match(outlineHTML(page,undefined),/<dt>Zeichen<\/dt>/)
  assert.equal(bt('Untranslated label'),'Untranslated label')
})
