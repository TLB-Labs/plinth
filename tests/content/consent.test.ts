import assert from 'node:assert/strict'
import test from 'node:test'
import type {CookieConsent,Site} from '../../types/content.ts'
import {blankStarter,block,id,newPage} from '../../public/blocks/model.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {validate} from '../../server/content/content-store.ts'
import {consentHTML,validateConsent} from '../../server/content/consent.ts'
import {required} from '../helpers/values.ts'

const service={name:'Example <replay>',purpose:'Record test sessions & clicks',storage:'Local settings',retention:'Two weeks',url:'https://example.test/policy'}
const necessary={key:'necessary',label:'Required',description:'Store your preferences.',services:[]}
const custom={key:'session_replay',label:'Session replay',description:'Record interactions.',services:[service]}
const config:CookieConsent={mode:'basic',title:'Choices </h2>',notice:'Read <script>this</script>.',container:'GTM-TEST123',categories:[necessary,custom]}
const extensions={themes:{Forma:''},plugins:{}}
function publish(site:Site,safeMode=false) {
  validate(site,extensions)
  return compilePublication(site,{...extensions,assetRoot:'/_plinth/test',safeMode,accounts:{byId:()=>null}})
}
const html=(release:ReturnType<typeof publish>,path='/')=>required(release.files.get(path)).content.toString()

test('cookie controls are opt-in, escape the entire inventory and stay away from sensitive pages',()=>{
  const site=blankStarter()
  assert.doesNotMatch(html(publish(site)),/cookie-controls|plinth-cookies|tagmanager/)
  site.settings={consent:{...config,mode:'off'}}
  assert.doesNotMatch(html(publish(site)),/cookie-controls|plinth-cookies|GTM-TEST/)
  const policy=newPage('Policy','policy',[block('cookie-details')])
  site.pages.push(policy,{...newPage('Private','secret',[]),visibility:'private'},
    {...newPage('Locked','locked',[]),visibility:'password',passwordId:id()})
  site.settings={consent:config,privacyPageId:policy.id,language:'de'}
  const release=publish(site),home=html(release)
  assert.match(home,/data-container="GTM-TEST123"/)
  assert.match(home,/href="\/policy">Datenschutzerklärung/)
  assert.match(home,/Dienste und Auswahl/)
  assert.match(home,/Choices &lt;\/h2&gt;/)
  assert.match(home,/Example &lt;replay&gt;/)
  assert.match(home,/src="\/_plinth\/test\/cookie-controls.js"/)
  assert.match(home,/href="\/_plinth\/test\/cookie-controls.css"/)
  assert.doesNotMatch(home,/<script>this|https:\/\/www.googletagmanager.com/)
  assert.equal(html(release,'/policy').match(/Record test sessions &amp; clicks/g)?.length,2)
  assert.match(html(release,'/archive'),/plinth-cookies/)
  assert.equal(release.guarded.size,2)
  for(const content of [html(publish(site,true)),release.notFound.content.toString(),html(release,'/feed.xml'),
    release.search(new URLSearchParams('q=hi')),...Array.from(release.guarded.values(),v=>v.html.content.toString())]) {
    assert.doesNotMatch(content,/GTM-TEST|cookie-controls|plinth-cookies/)
  }
  policy.draft=true
  assert.doesNotMatch(html(publish(site)),/href="\/policy"/)
})

test('changing disclosure text, suppliers, consent mode, container or revision invalidates the previous choice',()=>{
  const site=blankStarter()
  const version=(value:CookieConsent)=>required(consentHTML({...site,settings:{consent:value}}).match(/data-version="([a-f0-9]+)"/))[1]
  const before=version(config)
  assert.equal(before,version(structuredClone(config)))
  for(const value of [{...config,notice:'Changed notice'},{...config,revision:id()},{...config,mode:'advanced' as const},
    {...config,container:'GTM-OTHER'},{...config,categories:[necessary,{...custom,services:[{...service,retention:'One day'}]}]}]) {
    assert.notEqual(before,version(value))
  }
})

test('validate consent modes, category keys, vendors and links at the draft boundary',()=>{
  const site=blankStarter()
  validateConsent({...config,container:undefined})
  validateConsent({...config,mode:'advanced'})
  const invalid:unknown[]=[null,[],{...config,mode:'other'},{...config,notice:'  '},{...config,mode:'advanced',container:''},
    ...['gtm-ABC123','G-1212','GTM-abcde','GTM-1234&id=other','GTM-1234" onload="bad'].map(container=>({...config,container})),
    ...[[],[custom],[necessary,necessary],[necessary,custom,custom],Array(25).fill(necessary),
      ...['','necessary','constructor','prototype','__proto__','foo.bar','-key','A','9','a'.repeat(41)].map(key=>[necessary,{...custom,key}]),
      [necessary,{...custom,services:Array(81).fill(service)}],
      ...[{name:' '},{purpose:null},{url:'http://example.test/'},{url:'https://user@example.test/'},{url:'javascript:bad()'},
        {retention:'x'.repeat(161)},{storage:'x'.repeat(301)}].map(update=>[necessary,{...custom,services:[{...service,...update}]}])
    ].map(categories=>({...config,categories}))]
  for(const consent of invalid) {
    site.settings=Object.assign({}, {consent}) as Site['settings']
    assert.throws(()=>validate(site,extensions),{status:400})
  }
})
