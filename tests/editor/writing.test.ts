import type {Block,BlockOptions} from '../../types/blocks.ts'
import type {Site} from '../../types/content.ts'
import {required} from '../helpers/values.ts'
import {officePaste} from '../helpers/office-paste.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {htmlBlocks} from '../../server/transfer/html-blocks.ts'
import {formatRange,insertInlineLink,linkShortcut,renderInline,updateText,validMarks} from '../../public/editor/format.ts'
import {escape,safeURL} from '../../public/site/render.ts'
import {block} from '../../public/blocks/model.ts'
import {canIndent,listCaret,listChange,listPaste,listRows,writeList} from '../../public/blocks/lists.ts'
import {joinTextBlocks,matchingLinks,pasteParts,splitTextBlock,writingShortcut} from '../../public/editor/writing.ts'

const paragraph=(text:string,fields:BlockOptions={})=>block('paragraph',{text,...fields})
const markup=(b:Parameters<typeof renderInline>[0])=>renderInline(b,escape,safeURL)

test('list indentation moves an entire branch, preserves absolute marks and guards missing parents',()=>{
  const b=block('list',{text:'Root\nBranch\n  Leaf 🌿\nNext',anchor:'tree'})
  formatRange(b,14,21,'link','/garden',true)
  const rows=listRows(b), selection={start:1,end:4}
  assert.equal(canIndent(rows,0,1),false)
  assert.equal(canIndent(rows,1,-1),false)
  assert.equal(canIndent(rows,2,1),false)
  const change=required(listChange(rows,1,selection,'indent'))
  assert.deepEqual(change.caret,{item:1,...selection})
  const added=writeList({...b},change.rows)
  assert.equal(added.text,'Root\n  Branch\n    Leaf 🌿\nNext')
  assert.deepEqual(added.marks,[{type:'link',href:'/garden',external:true,start:18,end:25}])
  assert.deepEqual(listCaret(added,25),{item:2,start:7,end:7})
  assert.deepEqual(listCaret(added,16),{item:2,start:0,end:0})
  const removed=required(listChange(listRows(added),1,selection,'outdent'))
  assert.deepEqual(writeList({...added},removed.rows),b)
  assert.equal(writeList({...b},rows).text,b.text)
})

test('list item edits clip and rejoin formatting, outdent nested blanks, and keep children together',()=>{
  const b=block('ordered-list',{text:'Root\n  First\n  Second',start:4})
  formatRange(b,7,12,'italic')
  const pos=(n:number)=>({start:n,end:n})
  const split=required(listChange(listRows(b),1,pos(2),'Enter'))
  assert.deepEqual(split.caret,{item:2,...pos(0)})
  const edited=writeList({...b},split.rows)
  assert.equal(edited.text,'Root\n  Fi\n  rst\n  Second')
  assert.ok(validMarks(edited))
  const joined=required(listChange(listRows(edited),1,pos(2),'Delete'))
  assert.deepEqual(writeList({...b},joined.rows),b)
  const raised=required(listChange(listRows(b),1,pos(0),'Backspace'))
  assert.equal(writeList({...b},raised.rows).text,'Root\nFirst\n  Second')
  const empty=required(listChange(listRows(b),0,pos(4),'Enter'))
  assert.equal(writeList({...b},empty.rows).text,'Root\n  \n  First\n  Second')
  assert.equal(required(listChange(empty.rows,1,pos(0),'Enter')).rows[1].depth,0)
  assert.equal(listChange(listRows(b),0,pos(0),'Backspace'),undefined)
  const branch=listRows({...b,text:'A\n  B\n    C\n  D'})
  assert.equal(writeList({...b},required(listChange(branch,0,pos(1),'Delete')).rows).text,'AB\n  C\n  D')
})

test('multiline paste rebases nested rows and the caret relative to the item being edited',()=>{
  const b=block('list',{text:'A\n  B\nC'})
  const pasted={text:'One\n  Two',caret:9,marks:[{type:'code',start:6,end:9}]}
  const change=listPaste(listRows(b),1,pasted)
  assert.deepEqual(change.caret,{item:2,start:3,end:3})
  const next=writeList({...b},change.rows)
  assert.equal(next.text,'A\n  One\n    Two\nC')
  assert.deepEqual(next.marks,[{type:'code',start:12,end:15}])
  updateText(next,'Beginning'+next.text.slice(1))
  assert.equal(markup(listRows(next)[2]),'<code>Two</code>')
})

test('bulk changes to indentation in Content keep links and styles on each unchanged item',()=>{
  const b=block('list',{text:'Root\nBranch\n  Leaf\nNext'})
  formatRange(b,5,11,'link','/studio',true)
  formatRange(b,14,18,'bold')
  const original=structuredClone(b)
  updateText(b,'Root\n  Branch\n    Leaf\nNext')
  assert.equal(markup(listRows(b)[1]),'<a href="/studio" target="_blank" rel="noopener noreferrer">Branch</a>')
  assert.equal(markup(listRows(b)[2]),'<strong>Leaf</strong>')
  updateText(b,original.text)
  assert.deepEqual(b,original)
})

test('split and rejoin keep inline links, Unicode, nested marks and independent responsive styles',()=>{
  const b=paragraph('A🍏 café',{name:'Lead',anchor:'next',mobile:{size:15},tablet:{padding:[5,4,3,2]}})
  formatRange(b,0,b.text.length,'link','/menu',true)
  formatRange(b,1,7,'bold')
  formatRange(b,3,8,'italic')
  const original=structuredClone(b)
  const [first,next]=required(splitTextBlock(b,{start:5,end:5}))
  assert.equal(first.id,b.id)
  assert.equal(first.anchor,'next')
  assert.equal(first.name,'Lead')
  assert.notEqual(next.id,b.id)
  assert.equal(next.anchor,undefined)
  assert.equal(next.name,undefined)
  assert.deepEqual(next.mobile,b.mobile)
  assert.deepEqual(next.tablet,b.tablet)
  assert.notEqual(required(next.tablet).padding,required(b.tablet).padding)
  assert.equal(first.text,'A🍏 c')
  assert.equal(next.text,'afé')
  assert.ok(validMarks(first) && validMarks(next))
  assert.equal(markup(next),'<a href="/menu" target="_blank" rel="noopener noreferrer"><strong><em>af</em></strong><em>é</em></a>')
  const beforeJoin=structuredClone(first)
  assert.deepEqual(joinTextBlocks(first,next),original)
  assert.deepEqual(first,beforeJoin)
  assert.deepEqual(b,original)
})

test('splitting a selected range removes just the selection and starts a body paragraph after any heading',()=>{
  for (let level=1;level<=6;level++) {
    const b=block('heading',{level,size:16,text:'Map of Paris',mobile:{size:14}})
    formatRange(b,0,6,'bold')
    formatRange(b,4,6,'italic')
    formatRange(b,4,12,'link','/paris')
    const [heading,next]=required(splitTextBlock(b,{start:3,end:7}))
    assert.equal(heading.level,level)
    assert.equal(heading.mobile?.size,14)
    assert.equal(markup(heading),'<strong>Map</strong>')
    assert.equal(next.type,'paragraph')
    assert.equal(next.level,undefined)
    assert.equal(next.mobile,undefined)
    assert.equal(markup(next),'<a href="/paris">Paris</a>')
    const [,blank]=required(splitTextBlock(b,{start:12,end:12}))
    assert.equal(blank.text,'')
    assert.equal(blank.marks,undefined)
    assert.deepEqual(joinTextBlocks(blank,b),b)
    const [above,original]=required(splitTextBlock(b,{start:0,end:0}))
    assert.equal(above.type,'paragraph')
    assert.equal(above.text,'')
    assert.equal(above.marks,undefined)
    assert.equal(original,b)
  }
})

test('joining avoids changing the destination of an adjacent link or dropping an explicit anchor',()=>{
  const first=paragraph('a',{anchor:'first'}), next=paragraph('b')
  formatRange(first,0,1,'link','/menu')
  formatRange(next,0,1,'link','/menu',true)
  const joined=joinTextBlocks(first,next)
  assert.ok(joined?.marks)
  assert.equal(joined.anchor,'first')
  assert.equal(joined.marks.length,2)
  assert.equal(joined.marks[1].external,true)
  assert.equal(joinTextBlocks(next,first),undefined)
  assert.equal(joinTextBlocks(paragraph(''),first),first)
})

test('text flow stops at protected, hidden, bound and non-flowing blocks',()=>{
  const normal=paragraph('First')
  for (const fields of [{locked:true},{hidden:true},{syncId:'shared'},{syncKey:'key'},{syncFields:['text']},
    {bindings:{text:'title'}},...['list','ordered-list','code','preformatted','verse','pullquote','details','media-text'].map(type=>({type}))]) {
    const protectedBlock=paragraph('Protected',fields)
    assert.equal(splitTextBlock(protectedBlock,{start:1,end:1}),undefined)
    assert.equal(joinTextBlocks(normal,protectedBlock),undefined)
    assert.equal(joinTextBlocks(protectedBlock,normal),undefined)
  }
})

test('typing a paragraph prefix preserves identity and rebases formatting without consuming later lines',()=>{
  const source=paragraph('##Title\nSecond line',{anchor:'intro',syncKey:'part',width:70})
  formatRange(source,1,7,'bold')
  const result=required(writingShortcut(source,2))
  assert.equal(result.type,'heading')
  assert.equal(result.level,2)
  assert.equal(result.id,source.id)
  assert.equal(result.width,70)
  assert.equal(result.anchor,'intro')
  assert.equal(result.syncKey,'part')
  assert.equal(markup(result),'<strong>Title</strong>\nSecond line')
  assert.equal(markup(source),'#<strong>#Title</strong>\nSecond line')
  for (let level=1;level<=6;level++) assert.equal(writingShortcut(paragraph('#'.repeat(level)),level)?.level,level)
  assert.equal(writingShortcut(paragraph('>'),1)?.type,'pullquote')
  for (const prefix of ['-','*','+']) assert.equal(writingShortcut(paragraph(prefix),1)?.type,'list')
  for (const prefix of ['12.','12)']) {
    const list=required(writingShortcut(paragraph(prefix),3))
    assert.equal(list.type,'ordered-list')
    assert.equal(list.start,12)
  }
})

test('ordinary writing, slash commands and locks stay untouched while list shortcuts preserve formatting',()=>{
  for (const text of ['','/','#######','pre-','\n#','0.','- ','>>','999999.']) {
    assert.equal(writingShortcut(paragraph(text),text.length),undefined)
  }
  assert.equal(writingShortcut(paragraph('#',{locked:true}),1),undefined)
  assert.equal(writingShortcut(block('heading',{text:'#'}),1),undefined)
  const b=paragraph('-Text')
  formatRange(b,1,5,'italic')
  assert.equal(markup(required(writingShortcut(b,1))),'<em>Text</em>')
})

test('inline HTML paste clips surrounding links and keeps only supported styles and safe destinations',()=>{
  const b=paragraph('A😀B')
  formatRange(b,0,4,'link','/original')
  const blocks=htmlBlocks('<p><strong>New</strong> <a target="_blank" href="/東京"><em>link</em></a></p>'+
    '<p><a href="javascript:bad()">No script</a><script>bad()</script><br><u>ok</u></p>')
  const pasted=pasteParts(b,{start:1,end:3},blocks)
  assert.ok(pasted && 'text' in pasted)
  assert.equal(pasted.text,'ANew link\nNo script\nokB')
  assert.equal(pasted.caret,pasted.text.length-1)
  assert.ok(validMarks({...b,...pasted}))
  assert.equal(markup({...b,...pasted}),'<a href="/original">A</a><strong>New</strong> '+
    '<a href="/東京" target="_blank" rel="noopener noreferrer"><em>link</em></a>\nNo script\n<u>ok</u><a href="/original">B</a>')
  assert.equal(markup(b),'<a href="/original">A😀B</a>')
})

test('whole paragraph paste converts supported blocks without copying duplicate anchors or old formatting',()=>{
  const b=paragraph('Old',{anchor:'intro',width:60})
  formatRange(b,0,3,'bold')
  const range={start:0,end:3}
  const source=htmlBlocks('<h3 id="unsafe">Start</h3><blockquote>Next</blockquote><ol start="3"><li>Apple</li><li>Pear</li></ol>')
  const paste=pasteParts(b,range,source)
  assert.ok(paste && 'parts' in paste)
  const parts:Block[]=paste.parts
  assert.deepEqual(parts.map(p=>p.type),['heading','pullquote','ordered-list'])
  assert.equal(parts[0].id,b.id)
  assert.equal(parts[0].anchor,'intro')
  assert.equal(parts[0].width,60)
  assert.equal(parts[0].marks,undefined)
  assert.equal(parts[2].text,'Apple\nPear')
  assert.equal(parts[2].start,3)
  assert.equal(new Set(parts.map(p=>p.id)).size,3)
  for (const changes of [{locked:true},{syncId:'pattern'},{type:'heading'}]) {
    const inline=pasteParts({...b,...changes},range,source)
    assert.ok(inline && 'text' in inline)
    assert.equal(inline.text,'Start\nNext\nApple\nPear')
    assert.ok(!('parts' in inline))
  }
  assert.equal(pasteParts(b,range,[]),undefined)
  assert.equal(pasteParts(b,range,[{id:'html',type:'custom-html',html:'<script>'}]),undefined)
})

test('link marks keep distinct new-tab behavior when adjacent and reject non-boolean settings',()=>{
  const b=paragraph('abc')
  formatRange(b,0,1,'link','/page')
  formatRange(b,1,2,'link','/page',true)
  formatRange(b,2,3,'link','/page',true)
  assert.equal(markup(b),'<a href="/page">a</a><a href="/page" target="_blank" rel="noopener noreferrer">bc</a>')
  Object.assign(required(b.marks)[1],{external:'yes'})
  assert.equal(validMarks(b),false)
  assert.equal(markup(b),'<a href="/page">a</a>bc')
})

test('page search includes public Unicode permalinks, excludes unpublished and restricted entries',()=>{
  const page={children:[],type:'page',id:'main',title:'Our Studio',slug:'studio'}
  const child={children:[],type:'page',id:'child',parentId:'main',title:'東京 café',slug:'東京'}
  const site:Site={name:'Test',theme:'Forma',plugins:[],pages:[page,child,...([{visibility:'private'},{visibility:'password'},{draft:true},{pending:true},
    {trashedAt:'2024-01-01'},{publishAt:'2999-01-01'}] as const).map(flags=>({...page,title:'Private data',...flags}))]}
  const result=[{title:child.title,url:'/studio/東京'}]
  assert.deepEqual(matchingLinks(site,'東京'),result)
  assert.deepEqual(matchingLinks(site,'/studio/東京'),result)
  assert.deepEqual(matchingLinks(site,'STUDIO CAFE\u0301'),result)
  assert.deepEqual(matchingLinks(site,'Private'),[])
  assert.equal(matchingLinks(site,'').length,2)
})

test('the bracket shortcut links a title without absorbing following text or disturbing nearby styles',()=>{
  const b={type:'paragraph',text:'View [[, then read.'}
  formatRange(b,0,7,'bold')
  formatRange(b,14,18,'italic')
  const trigger=required(linkShortcut(b,7))
  assert.deepEqual(trigger,{start:5,end:7})
  const caret=insertInlineLink(b,trigger,'Our 🌿\nStudio','/studio',true)
  assert.equal(b.text,'View Our 🌿 Studio, then read.')
  assert.deepEqual(caret,{start:18,end:18})
  assert.equal(markup(b),'<strong>View </strong><a href="/studio" target="_blank" rel="noopener noreferrer"><strong>Our 🌿 Studio</strong></a>, then <em>read</em>.')
  updateText(b,b.text.replace(',', ' now,'),caret)
  assert.match(markup(b),/Studio<\/strong><\/a><strong> now<\/strong>, then <em>read<\/em>/)
  assert.equal(validMarks(b),true)
})

test('link suggestions preserve literal brackets in code and links, and support insertion at a caret',()=>{
  const b={type:'paragraph',text:'[[ and [[ and [[['}
  formatRange(b,0,2,'code')
  formatRange(b,7,9,'link','/example')
  for (const offset of [0,1,2,4,9,b.text.length]) assert.equal(linkShortcut(b,offset),undefined)
  insertInlineLink(b,{start:0,end:0},'<New> & safe','/example?x=1&y=2')
  assert.match(markup(b),/^<a href="\/example\?x=1&amp;y=2">&lt;New&gt; &amp; safe<\/a><code>\[\[<\/code>/)
  assert.equal(validMarks(b),true)
})

test('subscript and superscript replace each other on overlapping ranges and survive HTML conversion',()=>{
  const b=paragraph('H2O and x23')
  formatRange(b,1,2,'subscript')
  formatRange(b,9,11,'superscript')
  assert.equal(markup(b),'H<sub>2</sub>O and x<sup>23</sup>')
  formatRange(b,10,11,'subscript')
  const html='H<sub>2</sub>O and x<sup>2</sup><sub>3</sub>'
  assert.equal(markup(b),html)
  const [converted]=htmlBlocks('<p>'+html+'</p>')
  assert.equal(validMarks(converted),true)
  assert.equal(markup(converted),html)
})

for(const [source,html] of Object.entries(officePaste)) test(source+' paste keeps inline emphasis and a single editable list',()=>{
  const blocks=htmlBlocks(html)
  assert.deepEqual(blocks.map(b=>b.type),['paragraph','list'])
  assert.equal(markup(blocks[0]),'Plain <strong>bold</strong> <em>italic</em>')
  assert.equal(markup(blocks[1]),'<strong>One</strong>\n<em>Two</em>')
  assert.ok(blocks.every(b=>validMarks(b)))
})

test('office paste recognises only list markers and safe formatting, discarding markup and styling',()=>{
  const blocks=htmlBlocks(`<p>1. Plain text</p>
    <p style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">3.&nbsp; </span><span style="font-weight:bold;background:url(unsafe)" onclick="unsafe()">Three</span></p>
    <p class="MsoListParagraph">4. <a href="javascript:unsafe()">Four</a><script>unsafe()</script></p>
    <p class="MsoListParagraph">• <span style="font-style:italic;color:red">Next</span></p>
    <p>End</p>`)
  assert.deepEqual(blocks.map(b=>b.type),['paragraph','ordered-list','list','paragraph'])
  assert.equal(blocks[0].text,'1. Plain text')
  assert.equal(blocks[1].start,3)
  assert.equal(markup(blocks[1]),'<strong>Three</strong>\nFour')
  assert.equal(markup(blocks[2]),'<em>Next</em>')
  assert.doesNotMatch(JSON.stringify(blocks),/unsafe|onclick|javascript|color:red|mso-list/)
})
