import test from 'node:test'
import assert from 'node:assert/strict'
import {setAdminLanguage} from '../../public/admin/admin-i18n.ts'
import {t} from '../../public/admin/community-i18n.ts'
import {mountDiscussion} from '../../public/admin/discussion.ts'
import {mountNetwork} from '../../public/admin/network.ts'
import {account} from '../../public/admin/account-request.ts'

test('moderation, membership, privacy and account controls use the dashboard language and keep dynamic values literal',ctx=>{
  ctx.after(()=>setAdminLanguage('en'))
  for (const [lang,approve,sites,privacy,profile] of [
    ['en','Approve','Site network','Review erasure','Application passwords'],
    ['fr','Approuver','Réseau de sites','Examiner la demande d’effacement','Mots de passe d’application'],
    ['es','Aprobar','Red de sitios','Revisar borrado','Contraseñas de aplicación'],
    ['de','Freigeben','Website-Netzwerk','Löschung prüfen','Anwendungspasswörter']
  ]) {
    setAdminLanguage(lang)
    assert.deepEqual(['Approve','Site network','Review erasure','Application passwords'].map(key=>t(key)),[approve,sites,privacy,profile])
    const confirmation=t('The invitation for {name} ({email}) on {site} will stop working immediately.',
      {name:'Draft {site}',email:'Person@example.test',site:'Settings & Posts'})
    for (const value of ['Draft {site}','Person@example.test','Settings & Posts']) assert.ok(confirmation.includes(value))
    assert.equal(t('toString'),'toString')
    assert.equal(t('Unknown {name}',{name:'Approve'}),'Unknown Approve')
  }
})

test('comment and network screens localize controls while keeping action codes, titles, names and comments unchanged',async ctx=>{
  Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{},createElement:()=>({innerHTML:'',addEventListener(){}})}})
  ctx.after(()=>{Reflect.deleteProperty(globalThis,'document');setAdminLanguage('en')})
  const main={root:{innerHTML:''},replaceChildren(root:Node|string){if(typeof root==='object' && 'innerHTML' in root && typeof root.innerHTML==='string') this.root={get innerHTML(){return String(root.innerHTML)}}}}
  const comment={id:'entry',status:'pending',name:'Reply & Publish',text:'Comments <script>',created:'2026-01-01',
    title:'People',url:'/people',replyTo:'Draft {name}',trackback:'https://example.test/post'}
  const site={available:true,origin:'https://example.test',slug:'draft',name:'Dashboard & <Pages>',owner:'Owner',members:2}
  ctx.mock.method(globalThis,'fetch',async (path:string)=>{
    if (path==='/api/network') return Response.json({sites:[site]})
    const url=new URL(path,'https://example.test')
    assert.equal(url.pathname,'/api/comments/manage')
    assert.deepEqual(Object.fromEntries(url.searchParams),{status:'all',page:'1',perPage:'20',search:'',author:'',pageId:''})
    return Response.json({page:1,pages:2,total:21,matching:Array.from({length:21},(_,i)=>String(i)),
      entries:[{id:'entry',title:'People & <Guests>'}],comments:[comment],counts:{all:21,pending:21,approved:0,spam:0,trash:0}})
  })
  setAdminLanguage('fr')
  await mountDiscussion(main,{role:'editor'})
  const html=main.root.innerHTML
  assert.match(html,/data-comment-action="approved:entry"[^>]*>Approuver</)
  assert.match(html,/aria-label="Sélectionner le commentaire de Reply &amp; Publish"/)
  assert.match(html,/En réponse à Draft \{name\} sur/)
  assert.match(html,/>People<\/a>/)
  assert.match(html,/Comments &lt;script&gt;/)
  assert.match(html,/Source du rétrolien non vérifiée/)
  assert.match(html,/21 commentaires/)
  assert.match(html,/Rechercher des commentaires/)
  assert.match(html,/Nom exact de l’auteur/)
  assert.match(html,/Vérifier les 21 résultats/)
  assert.match(html,/People &amp; &lt;Guests&gt;/)
  assert.match(html,/Page 1 sur 2/)
  setAdminLanguage('es')
  await mountNetwork(main)
  assert.match(main.root.innerHTML,/data-state="Draft">Borrador</)
  assert.match(main.root.innerHTML,/Dashboard &amp; &lt;Pages&gt;/)
  assert.match(main.root.innerHTML,/>Owner<\/strong>/)
  assert.match(main.root.innerHTML,/2 miembros activos/)
  assert.match(main.root.innerHTML,/data-network="members".*Miembros/)
  assert.match(main.root.innerHTML,/https:\/\/example.test\/admin\/dashboard/)
})

test('only recognized account validation labels are translated, even when other errors match dictionary keys',async ctx=>{
  ctx.after(()=>setAdminLanguage('en'))
  setAdminLanguage('de')
  let message='Incorrect email or password.'
  ctx.mock.method(globalThis,'fetch',async()=>Response.json({error:message},{status:400}))
  await assert.rejects(account('/login',{}),{message:'E-Mail-Adresse oder Passwort falsch.',messageKey:message})
  for (message of ['Approve','People','Dashboard','comments','Error {name}']) {
    await assert.rejects(account('/login',{}),error=>error instanceof Error && error.message===message && !('messageKey' in error))
  }
})
