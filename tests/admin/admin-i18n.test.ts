import test from 'node:test'
import assert from 'node:assert/strict'
import {adminLanguage,adminLanguages,saveLocalLanguage,setAdminLanguage,t,translateAdmin} from '../../public/admin/admin-i18n.ts'
import {translate} from '../../public/site/i18n.ts'
import {listGroups} from '../../public/content/entry-list.ts'
import {templateSelect} from '../../public/design/patterns.ts'

test('management labels use the account language and fall back to English independently of the site',ctx=>{
  ctx.after(()=>setAdminLanguage('en'))
  const site={settings:{language:'fr-CA'}}
  assert.deepEqual(Object.keys(adminLanguages),['en','fr','es','de'])
  for(const [code,profile,draft] of [['en','My profile','Draft'],['fr','Mon profil','Brouillon'],
    ['es','Mi perfil','Borrador'],['de','Mein Profil','Entwurf']]) {
    setAdminLanguage(code)
    assert.equal(adminLanguage(),code)
    assert.equal(t('My profile'),profile)
    assert.equal(t('Draft'),draft)
    assert.equal(t('Posts'),translate(code,'Posts'))
    assert.equal(t('Missing {name}',{name:'Dashboard'}),'Missing Dashboard')
    assert.equal(translate(site,'Posts'),'Articles')
  }
  for(const code of [null,'constructor','pt-BR',['fr']]) {
    assert.equal(setAdminLanguage(code),'en')
    assert.equal(translateAdmin(code,'Save changes'),'Save changes')
  }
})

test('screen-specific labels fall back to shared strings and ignore inherited keys',()=>{
  const labels=Object.create({Dashboard:['ignored','ignored','ignored']})
  labels['Open {title}']=['Ouvrir {title}','Abrir {title}','{title} öffnen']
  labels.Save=['Valider']
  const french=(key:string,values?:Record<string,string>)=>translateAdmin('fr',key,values,labels)
  assert.equal(french('Open {title}',{title:'Save'}),'Ouvrir Save')
  assert.equal(french('Save'),'Valider')
  assert.equal(french('Dashboard'),'Tableau de bord')
  assert.equal(french('Posts'),'Articles')
  assert.equal(translateAdmin('es','Save',null,labels),'Guardar')
  assert.equal(translateAdmin('en','Open {title}',{title:'Save'},labels),'Open Save')
  for(const key of ['__proto__','constructor','toString']) assert.equal(french(key),key)
})

test('authored content stays literal in labels, options and taxonomy columns',ctx=>{
  setAdminLanguage('es')
  ctx.after(()=>setAdminLanguage('en'))
  const title='Draft <Posts> & {title}'
  assert.equal(t('Quick edit {title}',{title}),'Edición rápida de «'+title+'»')
  const taxonomy={name:'Tags',slug:'labels',hierarchical:false,types:['post'],terms:[{name:'Draft',slug:'draft'}]}
  const groups=listGroups({taxonomies:[taxonomy]},'post')
  assert.deepEqual(groups.map(g=>[g.name,g.slug]),[['Categorías','categories'],['Etiquetas','tags'],['Tags','labels']])
  assert.equal(groups[2].terms[0].name,'Draft')
  const options=templateSelect({patterns:[{kind:'template',id:'custom',name:title,children:[]}]},'custom')
  assert.match(options,/Diseño predeterminado/)
  assert.match(options,/value="custom" selected>Draft &lt;Posts&gt; &amp; \{title\}/)
})

test('the pre-setup browser preference is ignored for accounts and tolerates blocked storage',ctx=>{
  const data=new Map<string,string>()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>data.get(key),setItem:(key:string,value:string)=>data.set(key,value)}})
  ctx.after(()=>{Reflect.deleteProperty(globalThis,'localStorage');setAdminLanguage('en')})
  assert.equal(setAdminLanguage(),'en')
  saveLocalLanguage('fr')
  assert.equal(setAdminLanguage(),'fr')
  assert.equal(setAdminLanguage('en'),'en')
  assert.equal(setAdminLanguage('de'),'de')
  assert.equal(setAdminLanguage(),'fr')
  globalThis.localStorage.getItem=()=>{throw Error('blocked')}
  assert.equal(setAdminLanguage(),'en')
})
