import test from 'node:test'
import assert from 'node:assert/strict'
import {setAdminLanguage} from '../../public/admin/admin-i18n.ts'
import {designError,dt} from '../../public/design/design-i18n.ts'
import {bookGroups,bookSamples} from '../../public/design/style-book.ts'
import {mountFonts} from '../../public/design/fonts.ts'

test('built-in examples follow the dashboard language and keep palette names and editing targets intact',ctx=>{
  ctx.after(()=>setAdminLanguage('en'))
  const draft={settings:{language:'es-ES'},styles:{palette:[{id:'ocean',name:'Background & <Text>',value:'#0044cc'}]}}
  const before=structuredClone(draft)
  for(const [code,book,heading,search,post] of [
    ['en','Style Book','A sense of place','Search','A house on the headland'],
    ['fr','Guide des styles','L’esprit des lieux','Rechercher','Une maison sur le promontoire'],
    ['es','Libro de estilos','La esencia del lugar','Buscar','Una casa en el cabo'],
    ['de','Stilbuch','Ein Gefühl für den Ort','Suchen','Ein Haus auf der Landzunge']
  ]) {
    setAdminLanguage(code)
    const samples=Object.fromEntries(bookGroups.map(group=>[group,bookSamples(group,draft)]))
    assert.equal(dt('Style Book'),book)
    assert.ok(samples.Overview.includes(heading))
    assert.match(samples.Overview,/data-color="ocean"[^>]*>.*Background &amp; &lt;Text&gt;/)
    assert.match(samples.Overview,/data-edit="heading"/)
    assert.ok(samples.Forms.includes('>'+search+'</button>'))
    assert.ok(samples.Posts.includes(post))
    assert.doesNotMatch(Object.values(samples).join(''),/undefined|\{element\}/)
    assert.deepEqual(draft,before)
  }
})

test('CSS diagnostics retain source coordinates, identifiers and unknown server messages',ctx=>{
  ctx.after(()=>setAdminLanguage('en'))
  setAdminLanguage('de')
  assert.equal(designError('Line 2, column 5. Unsupported CSS property --paper.'),
    'Zeile 2, Spalte 5. Nicht unterstützte CSS-Eigenschaft --paper.')
  assert.equal(designError('Check the CSS on line 1, column 8.'),'Prüfe das CSS in Zeile 1, Spalte 8.')
  assert.equal(designError('Unexpected server response'),'Unexpected server response')
  assert.match(designError('This family is used in a revision. Referenced fonts must stay installed.'),/in einer Revision/)
  assert.match(designError('This family is used in a draft recovery copy. Referenced fonts must stay installed.'),/in einer Wiederherstellungskopie/)
})

test('font library translates specimens and controls without translating a family name or style value',async ctx=>{
  Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{},querySelector:()=>true}})
  ctx.after(()=>{Reflect.deleteProperty(globalThis,'document');setAdminLanguage('en')})
  setAdminLanguage('es')
  const root={innerHTML:'',onclick:null,querySelector:()=>null,querySelectorAll:()=>assert.fail('No live specimen in this test')},id='a'.repeat(32)
  await mountFonts(root,{faces:[{id,key:'pf-'+id,src:'/fonts/'+id+'.woff2',min:400,max:700,style:'italic',size:4096,family:'Background'}]})
  assert.match(root.innerHTML,/Biblioteca de fuentes/)
  assert.match(root.innerHTML,/<strong>Background<\/strong>/)
  assert.match(root.innerHTML,/400–700 · Cursiva/)
  assert.match(root.innerHTML,/font-style:italic">La esencia del lugar/)
})
