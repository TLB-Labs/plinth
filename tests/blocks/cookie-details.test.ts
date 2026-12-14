import assert from 'node:assert/strict'
import test from 'node:test'
import type {ConsentCategory,CookieConsent} from '../../types/content.ts'
import {setAdminLanguage} from '../../public/admin/admin-i18n.ts'
import {renderBlock,validBlock} from '../../public/blocks/blocks.ts'
import {cookieServices,servicePolicy} from '../../public/blocks/cookie-details.ts'
import {blankStarter,elements} from '../../public/blocks/model.ts'
import {blockChoices,searchBlocks} from '../../public/editor/inserter.ts'
import {escape,mediaURL,renderPage,safeURL} from '../../public/site/render.ts'

const fresh=()=>elements['cookie-details'][2]()
const category:ConsentCategory={key:'visitor_notes',label:'Notes & reminders',description:'Remember what I <choose>.',services:[
  {name:'My "notebook"',purpose:'Restore progress.\nResume <safely>.',storage:'Local storage',retention:'Until cleared',
    url:'https://policy.example/privacy?a=1&b=2#storage'},
  {name:'Reminders',purpose:'Show a reminder when I return.'}
]}
const consent:CookieConsent={mode:'basic',container:'GTM-TEST',title:'Banner only',notice:'Notice text',categories:[
  {key:'necessary',label:'Essentials',description:'Keep the site running.',services:[]},category
]}

test('Cookie details is a native Site block with no copied configuration or public placeholder',t=>{
  t.after(()=>setAdminLanguage('en'))
  const site=blankStarter(),page=site.pages[0],block=fresh()
  const choices=()=>blockChoices({site,page,user:{role:'administrator'}})
  const match=searchBlocks(choices(),'cookie consent')[0]
  assert.equal(match.key,'cookie-details')
  assert.equal(match.category,'Site')
  assert.deepEqual(Object.keys(block).sort(),['id','type','width'])
  assert.equal(validBlock(block,mediaURL),true)
  page.children.push(block)
  assert.equal(renderPage(site,page,{}),'')
  assert.match(renderPage(site,page,{},true),/Set up cookie categories and services in Settings → Privacy\./)
  site.settings={consent:{...consent,mode:'off'}}
  assert.equal(renderPage(site,page,{}),'')
  setAdminLanguage('fr')
  assert.equal(searchBlocks(choices(),'détails des cookies')[0].title,'Détails des cookies')
  assert.match(renderPage(site,page,{},true),/Réglages → Confidentialité/)
})

test('each configured category lists its services as plain escaped content in either active mode',()=>{
  const site=blankStarter(),page=site.pages[0]
  page.children.push(fresh())
  const services=cookieServices(site,category,escape)
  assert.equal(cookieServices(site,consent.categories[0],escape),'')
  assert.match(services,/^<ul class="cookie-services" role="list">/)
  assert.match(services,/<strong>My &quot;notebook&quot;<\/strong><p>Restore progress\.\nResume &lt;safely&gt;\.<\/p>/)
  assert.match(services,/<dt>Storage<\/dt><dd>Local storage<\/dd>/)
  assert.match(services,/<dt>Retention<\/dt><dd>Until cleared<\/dd>/)
  assert.match(services,/href="https:\/\/policy.example\/privacy\?a=1&amp;b=2#storage" rel="external noreferrer"/)
  assert.match(services,/aria-label="Privacy policy for My &quot;notebook&quot;">Privacy policy<\/a>/)
  assert.ok(services.endsWith('<li><strong>Reminders</strong><p>Show a reminder when I return.</p></li></ul>'))
  for(const mode of ['basic','advanced'] as const) {
    site.settings={consent:{...consent,mode}}
    const html=renderPage(site,page,{})
    assert.ok(html.includes(services))
    assert.match(html,/<h2>Essentials<\/h2><span>Required<\/span>/)
    assert.match(html,/<h2>Notes &amp; reminders<\/h2><span>Optional<\/span>/)
    assert.match(html,/<p>Remember what I &lt;choose&gt;\.<\/p>/)
    assert.match(html,/<button type="button" data-cookie-open hidden>Cookie settings<\/button>/)
    assert.doesNotMatch(html,/GTM-TEST|Banner only|Notice text|<script|<iframe|<img/)
  }
  page.children[0].label='Review <my choices>'
  assert.match(renderPage(site,page,{}),/hidden>Review &lt;my choices&gt;<\/button>/)
  assert.equal(validBlock({...fresh(),label:12},mediaURL),false)
  site.settings={consent:{...consent,categories:[]}}
  assert.equal(renderBlock(fresh(),{escape,site,mediaURL,safeURL}),'')
})

test('each policy link must be a complete credential-free HTTPS address of at most 500 characters',()=>{
  const start='https://policy.example/'
  const limit=start+'a'.repeat(500-start.length)
  for(const good of [start,limit,'HTTPS://policy.example/consent#prefs','https://policy.example:8443/?a=b&c=d']) {
    assert.equal(servicePolicy(good),true)
  }
  for(const url of [limit+'x','http://policy.example','//host','https:///host','https://@host','https://name:pass@host',
    'javascript:alert(1)','https://host/" onclick="x','https://host\\path','https://host/\n','https://[','https://host:65536']) {
    assert.equal(servicePolicy(url),false)
    const services=cookieServices(blankStarter(),{...category,services:[{name:'Visible',purpose:'Still visible',url}]},escape)
    assert.match(services,/<p>Still visible<\/p>/)
    assert.doesNotMatch(services,/<a /)
  }
  assert.equal(servicePolicy(null),false)
})

test('visitor labels use the site language and service descriptions stay as written',()=>{
  for(const [language,required,optional,storage,retention,button] of [
    ['fr-FR','Obligatoire','Facultative','Stockage','Durée de conservation','Paramètres des cookies'],
    ['es','Obligatoria','Opcional','Almacenamiento','Periodo de conservación','Ajustes de cookies'],
    ['de','Erforderlich','Optional','Speicherung','Speicherdauer','Cookie-Einstellungen']
  ]) {
    const site={...blankStarter(),settings:{language,consent,rtl:true}}
    const html=renderBlock(fresh(),{escape,site,mediaURL,safeURL})!
    for(const word of [required,optional,storage,retention,button,'Remember what I &lt;choose&gt;.','Until cleared']) {
      assert.ok(html.includes(word),word)
    }
    assert.doesNotMatch(html,/Privacy policy for|dir="ltr"/)
  }
})
