import test from 'node:test'
import assert from 'node:assert/strict'
import {headingFindings,lowContrast,reviewCanvas} from '../../public/editor/accessibility-review.ts'
import {setAdminLanguage} from '../../public/admin/admin-i18n.ts'
import {commandItems,outlineHTML} from '../../public/editor/builder-tools.ts'

test('heading jumps identify each skipped descent and extra H1, allowing returns up the hierarchy',()=>{
  const headings=[1,2,3,2,4,1,3].map((level,i)=>({id:'h'+i,level,text:'Title',detail:'Title '+i}))
  const results=headingFindings(headings)
  assert.deepEqual(results.map(r=>r.id),['h4','h5','h6'])
  assert.match(results[0].message,/H2 to H4/)
  assert.match(results[1].message,/Another H1/)
  assert.ok(results.every(r=>r.field==='[data-prop=level]'))
  assert.deepEqual(headingFindings([{level:2,detail:'Card title'}],true),[])
})

test('a missing main heading goes to the first heading or Insert, empty dynamic text goes to its binding',()=>{
  const empty={id:'label',type:'heading',level:2,text:'',detail:'Untitled',bindings:{text:'title'}}
  const results=headingFindings([empty])
  assert.deepEqual(results.map(r=>[r.id,r.group]),[['label','Structure'],['label','Dynamic content']])
  assert.equal(headingFindings([{...empty,bindings:undefined,level:1}])[0].field,'[data-prop=text]')
  assert.equal(headingFindings([])[0].id,undefined)
})

const transparent='rgba(0, 0, 0, 0)'
const white='rgb(255, 255, 255)'
const gray='rgb(119, 119, 119)'
const style={opacity:'1',mixBlendMode:'normal',filter:'none',backgroundImage:'none',textShadow:'none',
  backgroundColor:transparent,color:gray,fontSize:'16px',fontWeight:'400'}
const paper={...style,backgroundColor:white}

test('contrast is compared before rounding, with separate large and bold text thresholds',()=>{
  const regular=lowContrast([style,paper])
  assert.ok(regular)
  assert.ok(regular.ratio>4.47 && regular.ratio<4.48)
  assert.equal(regular.minimum,4.5)
  assert.equal(lowContrast([{...style,color:'rgb(118, 118, 118)'},paper]),undefined)
  assert.equal(lowContrast([{...style,fontSize:'24px'},paper]),undefined)
  assert.equal(lowContrast([{...style,fontWeight:'700',fontSize:'18.67px'},paper]),undefined)
  assert.equal(lowContrast([{...style,fontWeight:'700',fontSize:'18.5px'},paper])?.minimum,4.5)
  assert.equal(lowContrast([{...style,fontSize:'24px',color:'rgb(155, 155, 155)'},paper])?.minimum,3)
  assert.equal(lowContrast([{...style,color:white,backgroundColor:gray},paper])?.ratio,regular.ratio)
})

test('contrast leaves unresolved or composited paints for manual review',()=>{
  assert.equal(lowContrast([style]),undefined)
  for (const override of [
    {backgroundImage:'url("/images/coast.webp")'}, {backgroundImage:'linear-gradient(red,green)'},
    {backgroundColor:'rgba(255, 255, 255, 0.5)'}, {opacity:'0.5'}, {mixBlendMode:'screen'}, {filter:'blur(4px)'},
    {color:'rgba(0, 0, 0, 0.7)'}, {color:'color(display-p3 1 0 0)'}, {webkitTextFillColor:transparent}, {textShadow:'0px 0px 1px black'}
  ]) assert.equal(lowContrast([{...style,...override},paper]),undefined,JSON.stringify(override))
  assert.equal(lowContrast([paper,{...style,opacity:'0.5'}]),undefined)
})

test('translated review is available to authors, escapes content, preserves Spotlight and skips query card H1 prompts',()=>{
  const page={id:'p',type:'page',slug:'',title:'<img> & test',children:[]}
  let spotlight=true
  const canvas={clientWidth:390,hasAttribute:()=>spotlight,removeAttribute:()=>{spotlight=false},
    toggleAttribute:(_:string,active:boolean)=>{spotlight=active},querySelectorAll:()=>{assert.equal(spotlight,false);return []}}
  try {
    for (const [language,title] of Object.entries({en:'Accessibility review',fr:'Vérification de l’accessibilité',es:'Revisión de accesibilidad',de:'Barrierefreiheit prüfen'})) {
      setAdminLanguage(language)
      const {html,findings}=reviewCanvas(page,canvas,()=>'',()=>'')
      assert.ok(spotlight)
      assert.ok(html.includes(title))
      assert.ok(html.includes('&lt;img&gt; &amp; test'))
      assert.ok(outlineHTML(page).includes(title))
      const commands=commandItems({site:{pages:[page],plugins:[]},page,plugins:{}},()=>'',()=>'')
      assert.ok(commands.some(c=>c.action==='accessibility' && c.title===title))
      assert.equal(findings.length,1)
      assert.ok(findings[0].message.includes('H1'))
      if(language!=='en') assert.doesNotMatch(html,/No H1|Visible layers|Insert a heading/)
    }
    const card=reviewCanvas({...page,type:'template',slug:'query-card'},canvas,()=>'',()=>'')
    assert.equal(card.findings.length,0)
  } finally {setAdminLanguage('en')}
})
