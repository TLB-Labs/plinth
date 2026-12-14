import type {Site,SiteSettings} from '../../types/content.ts'
import type {EditorState} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {setAdminLanguage,t} from '../../public/admin/admin-i18n.ts'
import {tr} from '../../public/admin/settings-i18n.ts'

test('sign-in, invitation and recovery instructions follow the selected interface language',ctx=>{
  ctx.after(()=>setAdminLanguage('en'))
  for(const [language,signIn,register,reset] of [
    ['en','Sign in','Create account','Reset password'],
    ['fr','Se connecter','Créer le compte','Réinitialiser le mot de passe'],
    ['es','Iniciar sesión','Crear cuenta','Restablecer contraseña'],
    ['de','Anmelden','Konto erstellen','Passwort zurücksetzen']
  ]) {
    setAdminLanguage(language)
    assert.equal(t('Sign in'),signIn)
    assert.equal(t('Create account'),register)
    assert.equal(t('Reset password'),reset)
    if(language!=='en') for(const label of ['Forgot your password?','Accept invitation','Confirm password',
      'This link is invalid or has expired. Ask an administrator for a new one.']) assert.notEqual(t(label),label)
  }
})

test('settings localize controls while preserving weekday numbers, site language, identifiers and authored labels',async ctx=>{
  Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{},querySelector:()=>true,getElementById:()=>null,
    createElement:()=>({querySelector:(key:string)=>key==='form'?{dataset:{},querySelectorAll:()=>[]}:null})}})
  Object.defineProperty(globalThis,'location',{configurable:true,value:{hash:'#general',origin:'https://example.test'}})
  ctx.after(()=>{Reflect.deleteProperty(globalThis,'document');Reflect.deleteProperty(globalThis,'location');setAdminLanguage('en')})
  const {settingsScreen}=await import('../../public/admin/settings.ts')
  const {privacySettings}=await import('../../public/admin/privacy.ts')
  const site:Site & {settings:SiteSettings}={name:'Writing',theme:'',plugins:[],settings:{language:'es-ES',defaultFormat:'video',defaultCategory:'general'},
    categories:[{slug:'general',name:'Settings'}],pages:[{id:'example',slug:'example',children:[],title:'General & Draft',type:'page',draft:true}]}
  const root=document.createElement('main')
  const state:EditorState={site,version:0,user:{name:'Test',role:'administrator',id:'test'},authors:[],themes:{},plugins:[],fonts:[],
    releases:[],publishedPages:[],hasRelease:false,canNetwork:false,canPrivacy:true,safeMode:false,mailEnabled:false}
  async function render(tab:string) {
    location.hash='#'+tab
    await settingsScreen(root,'settings',state,()=>assert.fail('rendering settings must not commit'))
    return root.innerHTML
  }
  setAdminLanguage('fr')
  const general=await render('general')
  assert.match(general,/data-tab="permalinks"[^>]*>Permaliens</)
  assert.match(general,/name="name" value="Writing"/)
  assert.match(general,/name="language" value="es-ES"/)
  assert.match(general,/Premier jour de la semaine<select name="weekStarts">/)
  assert.match(general,/<option value="1" selected>lundi<\/option>/)
  assert.doesNotMatch(general,/name="notifyForms"/)
  state.mailEnabled=true
  assert.doesNotMatch(await render('general'),/name="notifyForms"/)
  site.plugins=['PlinthForms']
  site.settings.notifyForms=true
  assert.match(await render('general'),/name="notifyForms" checked>[^<]*Plinth Forms/)
  state.mailEnabled=false
  assert.doesNotMatch(await render('general'),/name="notifyForms"/)
  const writing=await render('writing')
  assert.doesNotMatch(writing,/wpRest|xmlRpc|wp-json|xmlrpc\.php|WordPress/)
  assert.match(writing,/name="postByEmail"/)
  assert.match(writing,/https:\/\/example\.test\/api\/v1\/mail/)
  assert.match(writing,/<option value="general" selected>Settings<\/option>/)
  assert.match(writing,/<option value="video" selected>Vidéo<\/option>/)
  assert.match(privacySettings(site),/General &amp; Draft · Brouillon/)
  assert.equal(site.settings.weekStarts,undefined)
  site.settings.weekStarts=0
  setAdminLanguage('de')
  assert.match(await render('general'),/<option value="0" selected>Sonntag<\/option>/)
  assert.match(await render('discussion'),/name="threadDepth" value="2"/)
  assert.equal(tr('Default category'),'Standardkategorie')
  assert.equal(tr('Delete {name}?',{name:'Draft'}),'„Draft“ löschen?')
  assert.equal(site.settings.language,'es-ES')
})
