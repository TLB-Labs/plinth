import type {Block,TextRun,TextBlock} from '../../types/blocks.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { block, images } from '../../public/blocks/model.ts'
import { escape, safeURL, mediaURL } from '../../public/site/render.ts'
import { blockElements, renderBlock, validBlock, blockInspector, applyBlockMedia, embedURL } from '../../public/blocks/blocks.ts'
import { renderInline, formatRange, updateText } from '../../public/editor/format.ts'
import {alignColumn,editTable,selectTableCell} from '../../public/blocks/table.ts'
import { mathML, formulaLimit } from '../../public/blocks/math.ts'

const elements = blockElements(block,images)
const make = (type:string)=>elements[type][2]()
const render = (b:Parameters<typeof renderBlock>[0],edit=false)=>{
  const html=renderBlock(b,{escape,safeURL,mediaURL,edit})
  assert.ok(html!==undefined)
  return html
}
const inline = (b:Parameters<typeof renderInline>[0])=>renderInline(b,escape,safeURL)
const inspect = (b:Block)=>blockInspector(b,{escape,mediaURL,group:(name,html)=>html,field:(name,html)=>html,icon:()=>''})

test('numbered and bulleted lists nest under the parent item, with safe local formatting',()=>{
  const b:TextBlock=block('ordered-list',{text:'One\n  Two\n    <&>\n  More\u2028lines\nLast',start:12})
  formatRange(b,0,9,'bold')
  formatRange(b,6,9,'link','/studio',true)
  assert.equal(validBlock(b,mediaURL),true)
  assert.equal(render(b),'<ol start="12"><li><strong>One</strong><ol><li><a href="/studio" target="_blank" rel="noopener noreferrer">'+
    '<strong>Two</strong></a><ol><li>&lt;&amp;&gt;</li></ol></li><li>More<br>lines</li></ol></li><li>Last</li></ol>')
  const edit=render(b,true)
  assert.match(edit,/<li><span data-block-text="item:0"><strong>One<\/strong><\/span><ol><li><span data-block-text="item:1">/)
  assert.doesNotMatch(render(b),/data-block-text|contenteditable/)
  b.type='list'
  formatRange(b,6,9,'link','javascript:alert(1)')
  assert.match(render(b),/^<ul><li><strong>One<\/strong><ul><li><a href="#">/)
  assert.doesNotMatch(render(b),/javascript:|<ol| start=/)
  b.marks![0].end=500
  assert.equal(validBlock(b,mediaURL),false)
})

test('all block factories provide independent, editable values and omit editor controls on publication',()=>{
  for (const [name,[,,factory]] of Object.entries(elements)) {
    const b = factory()
    assert.equal(b.type,name)
    assert.notEqual(factory().id,b.id)
    assert.equal(validBlock(b,mediaURL),true,name)
    assert.ok(render(b,true),name)
    assert.doesNotMatch(render(b),/data-block-|data-action|block-setup|contenteditable/)
    if (!('text' in b)) assert.match(inspect(b),/data-block-/,name)
  }
  assert.equal(renderBlock({type:'plugin-Quote'},{escape,safeURL,mediaURL}),undefined)
  const gallery = make('gallery')
  gallery.items![0].alt = 'Changed'
  assert.equal(make('gallery').items![0].alt,'')
})

test('copying a literal code block is opt-in and enabled in Preview and on the site',()=>{
  const code=make('code')
  assert.doesNotMatch(render(code),/data-copy-code/)
  code.copyCode=true
  code.text='<tag>\n  second line'
  assert.match(render(code),/&lt;tag&gt;\n  second line<\/code><\/pre><button type="button" data-copy-code/)
  assert.match(render(code,true),/disabled>Copy code/)
  assert.match(inspect(code),/data-block-field="copyCode" checked/)
  assert.equal(validBlock(code,mediaURL),true)
  assert.equal(validBlock(Object.assign({...code},{copyCode:'false'}),mediaURL),false)
  code.text=''
  assert.doesNotMatch(render(code),/data-copy-code/)
})

test('lists, code, disclosure, quote and spacing use semantic markup with escaped content',()=>{
  const text = 'First\n<img onerror="x">'
  assert.equal(render({type:'ordered-list',text,start:4}),'<ol start="4"><li>First</li><li>&lt;img onerror=&quot;x&quot;&gt;</li></ol>')
  assert.match(render({type:'list',text}),/^<ul>/)
  assert.match(render({type:'code',text}),/^<pre><code class="copy">First\n&lt;img/)
  assert.match(render({type:'preformatted',text}),/^<pre class="copy">First\n&lt;img/)
  assert.match(render({type:'details',summary:'<b>',text,open:true}),/^<details open><summary>&lt;b&gt;<\/summary>/)
  assert.match(render({type:'pullquote',text,citation:'<b>'}),/<figcaption>&lt;b&gt;<\/figcaption>/)
  assert.equal(render({type:'spacer',height:72}),'<div aria-hidden="true" style="height:72px"></div>')
  assert.doesNotMatch(render({type:'separator',lineStyle:'url(https://bad)',thickness:'"'}),/url\(/)
})

test('tabs pair each tab with a panel and accordion groups are independent',()=>{
  const tabs=make('tabs')
  tabs.active=1
  tabs.items![1]={title:'<Second>',text:'Body & notes\nLine 2'}
  const html=render(tabs), prefix='panel-'+tabs.id+'-'
  assert.ok(html.includes('id="'+prefix+'tab-1" aria-controls="'+prefix+'1" aria-selected="true" tabindex="0">&lt;Second&gt;'))
  assert.ok(html.includes('id="'+prefix+'0" aria-labelledby="'+prefix+'tab-0" hidden'))
  assert.match(html,/Body &amp; notes\nLine 2/)
  assert.match(render(tabs,true),/data-block-text="panelText:1"/)
  assert.match(inspect(tabs),/data-block-field="itemField:1:title" value="&lt;Second&gt;"/)
  assert.match(inspect(tabs),/data-block-action="addItem"/)
  const accordion=make('accordion')
  const group='name="panel-'+accordion.id+'-group"'
  assert.equal(render(accordion).split(group).length-1,2)
  assert.equal(render(accordion).split(' open>').length-1,1)
  assert.ok(!render(make('accordion')).includes(group))
  accordion.active=-1
  accordion.multiple=true
  assert.equal(validBlock(accordion,mediaURL),true)
  assert.doesNotMatch(render(accordion),/ name=| open>/)
  for (const invalid of [{active:2},{active:-1},{items:[]},{items:[null]},{items:[{title:'T',text:0}],active:0}]) {
    assert.equal(validBlock({...tabs,...invalid},mediaURL),false)
  }
})

test('playlist picks only local audio, supports track replacement and never starts on page load',()=>{
  const list=make('playlist')
  let changes=0
  const choose=(item:Parameters<typeof applyBlockMedia>[1],index:number)=>applyBlockMedia(list,item,index,()=>changes++)
  assert.equal(render(list),'')
  assert.equal(choose({kind:'image',src:images[0]},0),false)
  assert.ok(choose({kind:'audio',src:'/uploads/one.wav',title:'First'},0))
  assert.ok(choose({kind:'audio',src:'/uploads/two.mp3',title:'Second'},1))
  list.items![0].artist='A & B'
  assert.ok(choose({kind:'audio',src:'/uploads/new.ogg',title:'New "track"'},0))
  assert.equal(changes,3)
  assert.equal(validBlock(list,mediaURL),true)
  const html=render(list)
  assert.match(html,/audio controls preload="none" aria-label="New &quot;track&quot;" src="\/uploads\/new.ogg"/)
  assert.match(html,/data-track="\/uploads\/new.ogg" aria-current="true"/)
  assert.match(html,/<small>A &amp; B<\/small>/)
  assert.match(html,/data-track="\/uploads\/two.mp3"/)
  assert.doesNotMatch(html,/autoplay|one.wav/)
  assert.match(inspect(list),/data-block-field="itemField:1:artist"/)
  for (const src of ['/uploads/photo.jpg','https://example.test/music.wav','/uploads/../song.wav','javascript:bad']) {
    const bad={...list,items:[{src,title:'Wrong',artist:''}]}
    assert.equal(validBlock(bad,mediaURL),false)
    assert.equal(render(bad),'')
  }
})

test('icon glyphs and social networks are allowlisted and links use the shared URL policy',()=>{
  const icon=make('icon')
  assert.match(render(icon),/aria-hidden="true".*\/icons\/heart.svg/)
  icon.glyph='heart);background:url(https://bad)'
  assert.equal(validBlock(icon,mediaURL),false)
  assert.equal(render(icon),'')
  Object.assign(icon,{glyph:'map-pin',url:'javascript:alert(1)',label:'Find <us>'})
  assert.match(render(icon),/role="img" aria-label="Find &lt;us&gt;"/)
  assert.doesNotMatch(render(icon),/<a |javascript:/)
  icon.url='/visit?a=1&b=2'
  assert.match(render(icon),/href="\/visit\?a=1&amp;b=2"/)
  const social=make('social-icons')
  assert.equal(render(social),'')
  assert.match(render(social,true),/missing-link/)
  social.external=social.showLabels=true
  social.items![0].url='https://example.test/photo'
  social.items![0].label='Photos "on film"'
  social.items![1].url='//bad'
  social.items![2].url='data:text/html,anything'
  assert.match(render(social),/aria-label="Photos &quot;on film&quot;" target="_blank" rel="noopener noreferrer"/)
  assert.doesNotMatch(render(social),/bad|data:text|missing-link/)
  social.items![0].network='__proto__'
  assert.equal(validBlock(social,mediaURL),false)
  assert.equal(render(social),'')
})

test('verse keeps whitespace, line breaks and inline formatting',()=>{
  const verse=make('verse')
  formatRange(verse,0,2,'italic')
  assert.match(render(verse),/<em>At<\/em> first light\n    a line of sun\ncrosses the floor\./)
  assert.equal(validBlock(verse,mediaURL),true)
})

test('native equations render nested scripts, fractions, radicals, symbols and escaped text',()=>{
  assert.match(render(make('math')),/<math display="block">.*<mfrac>.*<mo>±<\/mo>.*<msqrt>.*<msup>/)
  const source='\\sum_{n=1}^{\\infty} \\frac{\\pi}{\\sqrt[3]{a_n}} \\leq x^2_i'
  const html=mathML(source,escape)
  assert.match(html,/<msubsup><mo>∑<\/mo>/)
  assert.match(html,/<mo>∞<\/mo>.*<mi>π<\/mi>.*<mroot>.*<msub>.*<mn>3<\/mn><\/mroot>/)
  assert.match(html,/<mo>≤<\/mo><msubsup><mi>x<\/mi><mi>i<\/mi><mn>2<\/mn>/)
  const text=mathML('\\text{</mtext><script>evil</script>} < 3',escape)
  assert.match(text,/&lt;script&gt;evil&lt;\/script&gt;/)
  assert.doesNotMatch(text,/<script>/)
})

test('incomplete, unsupported or excessive formulas stay literal and cannot emit markup',()=>{
  for (const formula of ['a_{b','\\sqrt{}','a^2^3','\\frac{x}','\\bad{<img>}','a}','{'.repeat(33)+'x'+'}'.repeat(33)]) {
    assert.equal(mathML(formula,escape),'')
    assert.equal(render({type:'math',formula}),'<code>'+escape(formula)+'</code>')
  }
  const long='x'.repeat(formulaLimit+1)
  assert.equal(mathML(long,escape),'')
  assert.equal(validBlock({...make('math'),formula:long},mediaURL),false)
})

test('table header row, body, caption and cell controls preserve strings and reject malformed rows',()=>{
  const table = {...make('table'),caption:'A&B',rows:[['Column','Year'],['<b>','2025']]}
  assert.match(render(table),/<caption>A&amp;B<\/caption><thead><tr><th scope="col">Column/)
  assert.match(render(table),/<tbody><tr><td>&lt;b&gt;<\/td>/)
  assert.match(render(table,true),/data-block-text="cell:1:1"/)
  assert.match(inspect(table),/data-block-field="cell:1:1" value="2025"/)
  table.headerRow = false
  assert.doesNotMatch(render(table),/<th/)
  for (const rows of [[],[[]],[['one'],['two','three']],[null],[[{}]]]) {
    assert.equal(validBlock({...table,rows},mediaURL),false)
  }
})

test('table edits follow the active cell and keep column alignment with the data',()=>{
  const table=block('table',{rows:[['Name','Total'],['One','50'],['All','50']],headerRow:true,footerRow:true})
  selectTableCell(table,'cell:1:1')
  alignColumn(table,'right')
  assert.equal(editTable(table,'columnBefore'),'cell:1:1')
  assert.deepEqual(table.rows,[['Name','','Total'],['One','','50'],['All','','50']])
  assert.deepEqual(table.columnAlignments,['','','right'])
  alignColumn(table,'center')
  assert.equal(editTable(table,'rowAbove'),'cell:1:1')
  assert.equal(editTable(table,'rowBelow'),'cell:2:1')
  assert.deepEqual(table.rows[2],['','',''])
  assert.deepEqual(table.rows[3],['One','','50'])
  assert.equal(editTable(table,'removeRow'),'cell:2:1')
  assert.equal(editTable(table,'removeColumn'),'cell:2:1')
  assert.deepEqual(table.columnAlignments,['','right'])
  assert.equal(editTable(table,'columnAfter'),'cell:2:2')
  assert.deepEqual(table.columnAlignments,['','right',''])
  assert.equal(validBlock(table,mediaURL),true)
  assert.match(inspect(table),/aria-current="true" data-block-field="cell:2:2"/)
  selectTableCell(table,'cell:2:1')
  alignColumn(table,'')
  assert.equal(table.columnAlignments,undefined)
})

test('table structure and labels survive edits to the last row and column',()=>{
  const table=block('table',{rows:[['Label'],['Total']],headerRow:true,footerRow:true})
  assert.equal(editTable(table,'removeColumn'),undefined)
  selectTableCell(table,'cell:1:0')
  assert.equal(editTable(table,'removeRow'),'cell:0:0')
  assert.equal(table.footerRow,false)
  assert.equal(table.headerRow,true)
  assert.equal(editTable(table,'removeRow'),undefined)
  assert.deepEqual(table.rows,[['Label']])
  assert.equal(validBlock({...table,footerRow:true},mediaURL),false)
  assert.match(inspect(table),/data-block-field="footerRow" [^>]*disabled/)
  assert.match(inspect(table),/data-block-action="removeColumn" [^>]*disabled/)
  editTable(table,'rowBelow')
  selectTableCell(table,'cell:0:0')
  editTable(table,'removeRow')
  assert.equal(table.headerRow,false)
  assert.equal(validBlock(table,mediaURL),true)
})

test('fixed tables publish semantic sections and only validated column alignment',()=>{
  const table:Block=block('table',{rows:[['Day','Hours'],['Mon','8'],['Total','8']],headerRow:true,footerRow:true,
    columnAlignments:['left','right'],fixedLayout:true,striped:true})
  const html=render(table)
  assert.match(html,/table-layout:fixed;min-width:10em/)
  assert.match(html,/<th scope="col" class="cell-right">Hours<\/th>/)
  assert.match(html,/<\/tbody><tfoot><tr><td class="cell-left">Total<\/td><td class="cell-right">8<\/td><\/tr><\/tfoot>/)
  assert.doesNotMatch(html,/data-block-|data-table-/)
  assert.match(render(table,true),/<tfoot>.*data-block-text="cell:2:1"/)
  for(const fields of [{columnAlignments:['right']},{columnAlignments:[null,'left']},{columnAlignments:['','wide']},
    {columnAlignments:1},{fixedLayout:'yes'},{footerRow:1},{headerRow:'false'},{striped:0}]) {
    assert.equal(validBlock({...table,...fields},mediaURL),false)
  }
})

test('media selection keeps image alt text and captions, chooses the correct gallery slot and restricts source kinds',()=>{
  const item = {src:'/uploads/a.jpg',kind:'image' as const,alt:'A "picture"',caption:'Studio <view>'}
  let edits = 0
  const remember = ()=>edits++
  for (const type of ['image','gallery','media-text']) {
    const b = type==='image'?block('image'):make(type)
    assert.equal(applyBlockMedia(b,item,1,remember),true)
    assert.match(render(b),/src="\/uploads\/a.jpg" alt="A &quot;picture&quot;"/)
    assert.match(render(b),/<figcaption>Studio &lt;view&gt;<\/figcaption>/)
    if (type==='gallery') assert.equal(b.items![0].src,images[0])
    assert.equal(applyBlockMedia(b,{...item,kind:'video'},0,remember),false)
  }
  assert.equal(edits,3)
  for (const [type,kind,ext] of [['video','video','mp4'],['audio','audio','m4a'],['file','document','pdf']] as const) {
    const b = make(type)
    assert.equal(render(b),'')
    assert.ok(applyBlockMedia(b,{src:'/uploads/file.'+ext,kind,title:'A & B'},0,remember))
    assert.ok(validBlock(b,mediaURL))
    assert.match(render(b),type==='file'?/download>A &amp; B<\/a>/:/controls preload="none"/)
    assert.doesNotMatch(render(b),/autoplay/)
    b.source = '/uploads/wrong.jpg'
    assert.equal(validBlock(b,mediaURL),false)
    assert.equal(render(b),'')
  }
  assert.equal(validBlock({type:'image',src:'/uploads/wrong.mp4'},mediaURL),false)
})

test('embed providers are allowlisted and raw query strings, hosts, credentials and markup never reach the frame',()=>{
  const youtube = 'https://www.youtube-nocookie.com/embed/AbcDeFg_1-2'
  assert.equal(embedURL('https://youtu.be/AbcDeFg_1-2?t=11'),youtube)
  assert.equal(embedURL('https://www.youtube.com/watch?v=AbcDeFg_1-2&autoplay=1'),youtube)
  assert.equal(embedURL(youtube),youtube)
  assert.equal(embedURL('https://vimeo.com/123?autoplay=1'),'https://player.vimeo.com/video/123')
  for (const source of ['https://vimeo.com.evil/123','https://evil@vimeo.com/123','javascript:alert(1)','http://vimeo.com/123','https://youtube.com/embed/not-an-id','<iframe>']) {
    assert.equal(embedURL(source),'')
    assert.equal(render({type:'embed',source}),'')
  }
  const html = render({type:'embed',source:youtube,title:'"><script>x</script>'})
  assert.match(html,/data-embed-load="https:\/\/www.youtube.com\/watch\?v=AbcDeFg_1-2"/)
  assert.doesNotMatch(html,/<iframe|<script>|autoplay=|srcdoc/)
})

test('inline formatting handles crossing ranges, split toggles and a single link around multiple styles',()=>{
  const b:TextRun = {type:'paragraph',text:'abcdef'}
  formatRange(b,0,4,'bold')
  formatRange(b,2,6,'italic')
  formatRange(b,0,6,'link','/page?a=1&b=2')
  assert.equal(inline(b),'<a href="/page?a=1&amp;b=2"><strong>ab<em>cd</em></strong><em>ef</em></a>')
  formatRange(b,1,3,'clear')
  assert.equal(inline(b),'<a href="/page?a=1&amp;b=2"><strong>a</strong></a>bc<a href="/page?a=1&amp;b=2"><strong><em>d</em></strong><em>ef</em></a>')
  formatRange(b,0,6,'clear')
  for (const [type,tag] of [['underline','u'],['strike','s'],['highlight','mark'],['code','code']]) {
    formatRange(b,0,6,type)
    assert.equal(inline(b),'<'+tag+'>abcdef</'+tag+'>')
    formatRange(b,0,6,type)
    assert.equal(inline(b),'abcdef')
  }
  assert.equal(b.marks,undefined)
})

test('range boundaries follow direct and inspector edits, including emoji and repeated letters',()=>{
  const b:TextRun = {type:'heading',text:'A 🦉 flies'}
  formatRange(b,2,4,'bold')
  updateText(b,'An 🦉 flies')
  assert.equal(inline(b),'An <strong>🦉</strong> flies')
  updateText(b,'An owl flies')
  assert.equal(inline(b),'An <strong>owl</strong> flies')
  updateText(b,'An owll flies',{start:5,end:5})
  assert.equal(inline(b),'An <strong>owll</strong> flies')
  updateText(b,'An owlet flies',{start:3,end:7})
  updateText(b,'An owlets flies',{start:8,end:8})
  assert.equal(inline(b),'An <strong>owlets</strong> flies')
  updateText(b,'An flies',{start:3,end:10})
  assert.equal(inline(b),'An flies')
  assert.equal(b.marks,undefined)
})

test('invalid marks do not introduce raw HTML, unknown tags, unsafe links or nested anchor markup',()=>{
  const b:Parameters<typeof renderInline>[0] = {type:'paragraph',text:'<img>',marks:[{type:'link',start:0,end:5,href:'javascript:x()'}]}
  assert.equal(inline(b),'<a href="#">&lt;img&gt;</a>')
  assert.equal(inline({...b,type:'button'}),'&lt;img&gt;')
  for (const mark of [{type:'script',start:0,end:2},{type:'bold',start:1,end:99},{type:'link',start:0,end:1},null]) {
    b.marks = [mark]
    assert.equal(validBlock(b,mediaURL),false)
    assert.equal(inline(b),'&lt;img&gt;')
  }
})

test('native players stay opt-in with no autoplay and preserve accessible captions and poster settings',()=>{
  const video=make('video')
  const edits=[]
  const choose=(item:Parameters<typeof applyBlockMedia>[1],slot:Parameters<typeof applyBlockMedia>[2])=>applyBlockMedia(video,item,slot,()=>edits.push(structuredClone(video)))
  assert.ok(choose({kind:'video',src:'/uploads/movie.webm',caption:'Film'},0))
  assert.equal(render(video),'<figure><video controls preload="none" src="/uploads/movie.webm"></video><figcaption>Film</figcaption></figure>')
  assert.ok(choose({kind:'image',src:'/uploads/poster.webp'},'poster'))
  assert.ok(choose({kind:'track',src:'/uploads/one.vtt',title:'English <CC>'},{slot:'track',language:'en-GB'}))
  video.tracks![0].default=true
  assert.ok(choose({kind:'track',src:'/uploads/two.vtt',title:'Replacement'},{slot:'track',pos:0}))
  assert.equal(edits.length,4)
  assert.deepEqual(video.tracks,[{src:'/uploads/two.vtt',label:'English <CC>',kind:'captions',language:'en-GB',default:true}])
  Object.assign(video,{preload:'metadata',loop:true,muted:true,playsInline:true,mediaLabel:'Film "one"',transcript:'One\n<script>Two</script>'})
  assert.ok(validBlock(video,mediaURL))
  const html=renderBlock(video,{escape,mediaURL,safeURL,site:{pages:[],name:'',theme:'',plugins:[],settings:{language:'fr'}},
    image:src=>({src,width:2400,height:1600,variants:[{src:'/uploads/sizes/1200'+src+'.webp',width:1200,height:800}]})})!
  assert.match(html,/preload="metadata" src="\/uploads\/movie.webm" aria-label="Film &quot;one&quot;" loop muted playsinline poster="\/uploads\/sizes\/1200\/uploads\/poster.webp.webp"/)
  assert.match(html,/<track kind="captions" label="English &lt;CC&gt;" srclang="en-GB" src="\/uploads\/two.vtt" default>/)
  assert.match(html,/<summary>Transcription<\/summary><p>One\n&lt;script&gt;Two&lt;\/script&gt;/)
  assert.match(html,/Télécharger English &lt;CC&gt;/)
  assert.doesNotMatch(html,/autoplay|<script>/)
  assert.match(render(video,true),/preload="none"/)
  assert.match(inspect(video),/Remove poster/)
  assert.match(inspect(video),/Replace WebVTT/)
})

test('audio and video exclude unsafe player options, external tracks, duplicate defaults and invalid languages',()=>{
  const track={src:'/uploads/cues.vtt',label:'English',language:'en',kind:'captions',default:true}
  const audio={...make('audio'),source:'/uploads/music.wav',tracks:[track]}
  assert.ok(validBlock(audio,mediaURL))
  assert.match(render(audio),/<audio controls preload="none"[^>]*><track/)
  assert.match(render(audio),/<summary>Text tracks<\/summary>/)
  assert.doesNotMatch(inspect(audio),/Choose poster|Play inline/)
  const video={...make('video'),source:'/uploads/film.mp4'}
  for(const invalid of [{src:'https://remote.test/cues.vtt'},{src:'/uploads/../private.vtt'},{src:'/uploads/cue.webm'},
    {language:'en_US'},{kind:'metadata'},{default:1},{label:'  '}]) {
    const bad={...video,tracks:[{...track,...invalid}]}
    assert.equal(validBlock(bad,mediaURL),false)
    assert.doesNotMatch(render(bad),/<track|remote.test/)
  }
  for(const invalid of [{poster:'https://remote.test/poster.png'},{poster:'/uploads/movie.mp4'},{muted:'on'},{loop:1},
    {playsInline:1},{preload:'javascript:'},{tracks:[track,{...track,language:'fr'}]},{tracks:[track,{...track,default:false}]}]) {
    assert.equal(validBlock({...video,...invalid},mediaURL),false)
  }
  assert.equal(validBlock({...audio,poster:images[0]},mediaURL),false)
})
