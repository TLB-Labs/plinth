import test from 'node:test'
import assert from 'node:assert/strict'
import { block,starter } from '../../public/blocks/model.ts'
import { translate,locale,monthLabel } from '../../public/site/i18n.ts'
import { renderPage,documentHTML } from '../../public/site/render.ts'
import { dateLabel } from '../../public/site/content.ts'
import { compilePublication } from '../../server/content/publication.ts'

const options={plugins:{},themes:{Forma:''},accounts:{byId:()=>null}}
function fixture(language:string) {
  const site=starter()
  site.plugins=[]
  site.settings={language,timezone:'America/Los_Angeles',dateStyle:'long',postsPerPage:1}
  const post=site.pages.at(-1)!
  Object.assign(post,{authorId:'author',publishedAt:'2024-03-01T02:00:00Z',title:'Search',postFormat:'quote'})
  site.pages.push({...post,id:'second',title:'Second',slug:'second',children:[]})
  site.pages.push({...post,id:'secret',title:'Private text',slug:'secret',children:[],visibility:'password'})
  return {site,post}
}

test('regional UI fallback, locale-specific dates, plural categories and interpolated values stay separate',()=>{
  assert.equal(locale(), 'en-GB')
  assert.equal(locale('bad_tag'),'en-GB')
  assert.equal(locale({settings:{language:'fr-ca'}}),'fr-CA')
  assert.equal(translate('fr-CA','Search'),'Rechercher')
  assert.equal(translate('es-MX','Search'),'Buscar')
  assert.equal(translate('de-AT','Search'),'Suchen')
  assert.equal(translate('ja-JP','Search'),'Search')
  assert.equal(translate('fr','Missing key'),'Missing key')
  assert.equal(translate('fr','comments',{count:0}),'0 commentaire')
  assert.equal(translate('es','words',{count:1}),'1 palabra')
  assert.equal(translate('de','results',{count:2}),'2 Ergebnisse')
  assert.equal(translate('de','words',{count:1234}),'1.234 Wörter')
  assert.equal(translate('en','comments',{count:0}),'0 comments')
  assert.equal(translate('es','In reply to {name}',{name:'$& {name}'}),'En respuesta a $& {name}')
  const {site,post}=fixture('ja-JP')
  assert.match(dateLabel(site,post.publishedAt),/2024年2月29日/)
  assert.match(monthLabel(site,'2024/02'),/2024年2月/)
  site.settings!.language='bad_tag'
  assert.equal(dateLabel(site,post.publishedAt),'29 February 2024')
})

test('archival pages are compiled per site language and preserve paths, escaped searches and locked content',()=>{
  const {site}=fixture('fr-FR')
  const live=compilePublication(site,options)
  const html=(path:string)=>live.files.get(path)!.content.toString()
  const archive=html('/archive')
  assert.match(archive,/<html lang="fr-FR" dir="ltr"/)
  assert.match(archive,/<h1>Tous les articles<\/h1>/)
  assert.match(archive,/Page 1 sur 2/)
  assert.match(archive,/href="\/archive\/page\/2">Plus anciens/)
  assert.match(archive,/>29 février 2024</)
  assert.match(html('/archive/2024/02'),/<h1>février 2024<\/h1>/)
  assert.match(html('/archive/format/quote'),/Articles au format « Citation »/)
  assert.match(html('/archive/page/2'),/Plus récents/)
  assert.match(live.notFound.content.toString(),/Page introuvable.*revenez à l’accueil/s)
  const search=live.search(new URLSearchParams({q:'<script>{query}</script>'}))
  assert.match(search,/Résultats de recherche pour « &lt;script&gt;\{query\}&lt;\/script&gt; »/)
  assert.match(search,/aria-label="Rechercher sur ce site"/)
  assert.match(search,/Aucun résultat\./)
  assert.doesNotMatch(search,/<script>\{query\}/)
  assert.doesNotMatch(archive,/Private text/)
  const prompt=live.prompt(live.guarded.get('/secret')!.page,true)
  assert.match(prompt,/Mot de passe requis/)
  assert.match(prompt,/Le mot de passe est incorrect/)
  assert.match(prompt,/<label for="plinth-page-password">Mot de passe de la page<\/label>/)
  assert.match(prompt,/<input id="plinth-page-password" required type="password"/)
  assert.match(prompt,/Ouvrir la page/)
  assert.doesNotMatch(prompt,/Private text/)
})

test('core controls translate while original titles, text, time zones, captions and menu links survive',()=>{
  const {site,post}=fixture('es-MX')
  site.settings!.rtl=true
  site.menus=[{id:'main',name:'Search',items:[{id:'search',text:'Search <&>',url:'/archive'},{id:'menu',text:'Menu',url:'/search',nested:true}]}]
  site.primaryMenu='main'
  post.children=[
    block('nav',{children:[]}),block('post-title'),block('paragraph',{text:'All posts'}),
    block('search',{placeholder:'Search this site'}),block('shortcode',{shortcode:'[search]'}),
    block('post-format',{link:true}),block('breadcrumbs',{showCurrent:true}),
    block('comments',{commentsTitle:'Comments',formLabel:'Join the discussion'}),
    block('post-comments-link'),block('posts',{pager:'number',perPage:1}),
    block('image',{src:'/images/coast.webp',alt:'Image',caption:'Search',photo:{action:'expand'}}),
    block('embed',{source:'https://youtu.be/dQw4w9WgXcQ',title:'Video'}),
    block('file',{source:'/uploads/paper.pdf',download:true})
  ]
  const html=documentHTML(site,post,{},'')
  for (const expected of ['lang="es-MX" dir="rtl"','aria-label="Search"','aria-label="Menú"',
    'aria-label="Submenú de Search &lt;&amp;&gt;"','href="/archive"','>All posts<','>Search<',
    'placeholder="Search this site"','placeholder="Buscar en este sitio"','>Buscar<',
    'href="/archive/format/quote">Cita','aria-label="Ruta de navegación"','aria-label="Comentarios"',
    'data-title="Comments" data-label="Join the discussion"','data-timezone="America/Los_Angeles"',
    'data-date-style="long"','RSS de comentarios','Participa en la conversación',
    'data-page-label="Página 2 de 2"','aria-label="Ampliar imagen, Image"','src="/images/coast.webp"',
    '<figcaption>Search</figcaption>','Cargar vídeo de YouTube','<strong>Video</strong>',
    'href="/uploads/paper.pdf" download>Descargar PDF']) assert.ok(html.includes(expected),expected)
  assert.doesNotMatch(html,/<iframe/)
})

test('German fallback labels and localized posts pagination work alongside English custom labels',()=>{
  const {site,post}=fixture('de-DE')
  site.settings!.homeMode='latest'
  post.children=[block('post-date'),block('account-link'),block('feed-link'),block('feed-link',{linkLabel:'Subscribe via RSS'}),
    block('post-comments-link',{linkLabel:'Search'}),block('comments')]
  const html=renderPage(site,post,{})
  assert.match(html,/29\. Februar 2024/)
  for(const label of ['Mein Konto','RSS-Feed abonnieren','Subscribe via RSS','Search','An der Diskussion teilnehmen','Kommentar-RSS'])
    assert.ok(html.includes(label),label)
  const live=compilePublication(site,options)
  assert.match(live.files.get('/')!.content.toString(),/Neueste Beiträge.*Seite 1 von 2.*Weiter/s)
  assert.match(live.files.get('/page/2')!.content.toString(),/Zurück.*Seite 2 von 2/s)
})
