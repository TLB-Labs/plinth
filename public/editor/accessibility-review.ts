import {adminLanguage,translateAdmin} from '../admin/admin-i18n.ts'
import {bt} from './builder-i18n.ts'
import {walkBlocks} from '../site/content.ts'
import {escape as esc} from '../site/render.ts'

import type {Block,Icon} from '../../types/blocks.ts'
import type {Entry} from '../../types/content.ts'

export type Finding={id?:string;group:string;field:string;message:string;detail:string}
type Heading={id?:string;level:number;text?:string;type?:string;detail:string;bindings?:Block['bindings']}
type Paint=Pick<CSSStyleDeclaration,'color'|'fontSize'|'fontWeight'|'backgroundColor'|'backgroundImage'|'textShadow'|'opacity'|'filter'|'mixBlendMode'> &
  {webkitTextFillColor?:string}
type Label=(block:Block)=>string
type Canvas=Pick<HTMLElement,'clientWidth'|'hasAttribute'|'removeAttribute'> & {
  toggleAttribute:(name:string,enabled:boolean)=>unknown
  querySelectorAll:<E extends Element>(selector:string)=>Iterable<E>
}

const messages={
  'Headings':['Titres','Encabezados','Überschriften'],
  'Media and labels':['Médias et libellés','Medios y etiquetas','Medien und Beschriftungen'],
  'Text contrast':['Contraste du texte','Contraste del texto','Textkontrast'],
  'Visible layers only. Check the full page with its template and other widths in Preview.':['Seuls les calques visibles sont examinés. Vérifiez la page entière avec son modèle et à différentes largeurs dans l’aperçu.','Solo se revisan las capas visibles. En la vista previa, comprueba la página completa con su plantilla y con otros anchos.','Nur sichtbare Ebenen. Prüfe die ganze Seite mit ihrem Template und bei anderen Breiten in der Vorschau.'],
  'Check text over photos, gradients and transparent backgrounds manually.':['Vérifiez manuellement le texte sur les photos, les dégradés et les fonds transparents.','Comprueba a mano el texto sobre fotos, degradados y fondos transparentes.','Prüfe Text auf Fotos, Verläufen und transparenten Hintergründen von Hand.'],
  'Nothing flagged in these checks.':['Aucun point à signaler pour ces vérifications.','Estas comprobaciones no han detectado problemas.','Bei diesen Prüfungen ist nichts aufgefallen.'],
  'No H1 here. Does the template provide one?':['Aucun H1 ici. Le modèle en fournit-il un ?','Aquí no hay H1. ¿Lo aporta la plantilla?','Hier gibt es keine H1. Enthält das Template eine?'],
  'Insert a heading':['Insérer un titre','Insertar un encabezado','Überschrift einfügen'],
  'Another H1. Keep one main heading.':['Autre H1. Gardez un seul titre principal.','Otro H1. Mantén un único encabezado principal.','Weitere H1. Behalte eine Hauptüberschrift.'],
  'Level skipped from {from} to {to}.':['Niveau sauté de {from} à {to}.','Se ha saltado un nivel de {from} a {to}.','Ebene von {from} zu {to} übersprungen.'],
  'Add text to this heading.':['Ajoutez du texte à ce titre.','Añade texto a este encabezado.','Gib Text für diese Überschrift ein.'],
  'Add alt text unless decorative.':['Ajoutez un texte alternatif sauf si l’image est décorative.','Añade texto alternativo salvo que la imagen sea decorativa.','Gib einen Alternativtext ein, außer bei rein dekorativen Bildern.'],
  'Describe the link destination in the alt text.':['Décrivez la destination du lien dans le texte alternatif.','Describe el destino del enlace en el texto alternativo.','Beschreibe das Linkziel im Alternativtext.'],
  'Name this media player.':['Nommez ce lecteur multimédia.','Asigna un nombre al reproductor.','Gib diesem Mediaplayer einen Namen.'],
  'Add a button label.':['Nommez ce bouton.','Añade una etiqueta al botón.','Beschrifte diesen Button.'],
  'Add descriptive link text.':['Ajoutez un texte de lien descriptif.','Añade texto descriptivo al enlace.','Gib einen aussagekräftigen Linktext ein.'],
  '{ratio}∶1 contrast. Aim for {minimum}∶1.':['Contraste de {ratio}∶1. Visez {minimum}∶1.','Contraste de {ratio}∶1. Busca al menos {minimum}∶1.','Kontrast von {ratio}∶1. Ziel sind mindestens {minimum}∶1.']
}
const t=(key:string,values?:Record<string,string|number>)=>translateAdmin(adminLanguage(),key,values,messages)
const compact=(text:string)=>text.replace(/\s+/g,' ').trim().slice(0,90)

export function headingFindings(headings:Heading[],card=false) {
  const findings:Finding[]=[]
  function issue(heading:Heading|undefined,message:string) {
    findings.push({id:heading?.id,group:'Structure',field:'[data-prop=level]',message,
      detail:heading?.detail || t('Insert a heading')})
  }
  if (!card && !headings.some(h=>h.level===1)) issue(headings[0],t('No H1 here. Does the template provide one?'))
  let main=false,previous
  for (const heading of headings) {
    const {level}=heading
    if (level===1) {
      if (main) issue(heading,t('Another H1. Keep one main heading.'))
      main=true
    }
    if (previous && level>previous+1) issue(heading,t('Level skipped from {from} to {to}.',{from:'H'+previous,to:'H'+level}))
    if (!heading.text && heading.type==='heading') findings.push({...heading,...textField(heading),message:t('Add text to this heading.')})
    previous=level
  }
  return findings
}

// Only use solid computed sRGB values. Unknown color spaces, partial alpha
// and paint effects require checking the actual composition in Preview.
function luminance(css:string) {
  const rgb=/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(css)
  if (!rgb) return
  const [r,g,b]=rgb.slice(1).map(value=>{
    const c=Number(value)/255
    return c<=0.04045?c/12.92:((c+.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b
}
export function lowContrast(styles:Paint[]) {
  const text=styles[0]
  const foreground=luminance(text.webkitTextFillColor || text.color)
  if (foreground==null || text.textShadow!=='none') return
  let background
  for (const style of styles) {
    if (style.opacity!=='1' || style.filter!=='none' || style.mixBlendMode!=='normal') return
    if (background!=null) continue
    if (style.backgroundImage!=='none') return
    if (style.backgroundColor==='rgba(0, 0, 0, 0)') continue
    background=luminance(style.backgroundColor)
    if (background==null) return
  }
  if (background==null) return
  const ratio=(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05)
  const minimum=parseFloat(text.fontSize)>=(Number(text.fontWeight)>=700?14*4/3:24)?3:4.5
  if (ratio<minimum) return {ratio,minimum}
}

function textField(block:Pick<Block,'bindings'>) {
  return block.bindings?.text?{group:'Dynamic content',field:'[data-binding=text]'}:{group:'Text',field:'[data-prop=text]'}
}
function altField(block:Block,index:number) {
  if (block.bindings?.alt) return {group:'Dynamic content',field:'[data-binding=alt]'}
  if (block.type==='gallery') return {group:'Gallery',field:'[data-block-field="galleryAlt:'+index+'"]'}
  if (block.type==='media-text') return {group:'Image',field:'[data-block-field=alt]'}
  if (block.type==='featured-image') return {group:'Page',field:'[data-action^="page-options:"]'}
  return {group:block.bindings?.src?'Fallback image':'Image',field:'[data-prop=alt]'}
}
const hasName=(el:Element)=>el.getAttribute('aria-label')?.trim() || el.textContent?.trim() || el.querySelector('img')?.alt.trim()
function checkLabels(b:Block,el:HTMLElement,label:string,findings:Finding[]) {
  const id=b.id
  if (['image','gallery','media-text','featured-image'].includes(b.type)) {
    el.querySelectorAll('img').forEach((img,i)=>{
      if (img.alt.trim() || !img.getClientRects().length) return
      const link=img.closest('a')
      const message=link && !hasName(link)?t('Describe the link destination in the alt text.'):t('Add alt text unless decorative.')
      const detail=label+(b.type==='gallery'?' '+(i+1):'')+' · '+(img.getAttribute('src') || '').split('/').pop()
      findings.push({id,...altField(b,i),message,detail})
    })
  } else if (['audio','video'].includes(b.type)) {
    const player=el.querySelector(b.type)
    if (player && !hasName(player)) findings.push({id,group:'Media',field:'[data-block-field=mediaLabel]',message:t('Name this media player.'),detail:label+' · '+(b.source || '').split('/').pop()})
  } else if (['link','button','brand'].includes(b.type) && !hasName(el)) {
    findings.push({id,...textField(b),message:b.type==='button'?t('Add a button label.'):t('Add descriptive link text.'),detail:label+' · '+el.getAttribute('href')})
  } else if (b.text!==undefined && Array.from(el.querySelectorAll('.copy a[href]')).some(link=>!hasName(link))) {
    findings.push({id,...textField(b),message:t('Add descriptive link text.'),detail:label+' · '+compact(el.innerText)})
  }
}

// Check actual text runs (including marks and inline links) once the editor
// has resolved theme colors, bindings, fonts and breakpoint overrides.
function layerContrast(el:HTMLElement,canvas:Canvas,style:(node:Element)=>CSSStyleDeclaration) {
  if (el.closest('.backdrop') || el.querySelector('.empty-block')) return
  let worst
  for (const node of [el,...el.querySelectorAll<HTMLElement>('*')]) {
    if (!Array.from(node.childNodes).some(n=>n.nodeType===3 && n.textContent?.trim())) continue
    if (!node.getClientRects().length || style(node).visibility!=='visible' || node.closest('svg,[aria-hidden=true]')) continue
    const styles=[]
    for (let parent:HTMLElement|null=node;parent;parent=parent.parentElement) {
      styles.push(style(parent))
      if (parent===canvas) break
    }
    const result=lowContrast(styles)
    if (result && (!worst || result.ratio/result.minimum<worst.ratio/worst.minimum)) worst={...result,text:compact(node.innerText)}
  }
  return worst
}

function scan(page:Entry,canvas:Canvas,label:Label) {
  const blocks=new Map<string,Block>(),styles=new Map<Element,CSSStyleDeclaration>()
  const headings:Heading[]=[],labels:Finding[]=[],contrast:Finding[]=[]
  walkBlocks(page,b=>blocks.set(b.id,b))
  function style(el:Element) {
    const value=styles.get(el) || getComputedStyle(el)
    styles.set(el,value)
    return value
  }
  for (const el of canvas.querySelectorAll<HTMLElement>('.node[data-id]')) {
    const b=blocks.get(el.dataset.id || '')
    if (!b || !el.getClientRects().length || style(el).visibility!=='visible') continue
    const {id,type}=b
    if (['heading','post-title'].includes(type)) {
      const level=Number(el.tagName[1]),text=compact(el.innerText)
      headings.push({id,type,level,text,bindings:b.bindings,detail:'H'+level+' · '+(text || label(b))})
    }
    if (!(type==='featured-image' && page.type==='template')) checkLabels(b,el,label(b),labels)
    if (!['heading','post-title','paragraph','post-excerpt','site-title','site-tagline','link','button','brand','list','ordered-list','media-text','verse','pullquote'].includes(type)) continue
    const result=layerContrast(el,canvas,style)
    if (result) contrast.push({id,group:'Typography',field:'[data-prop=color]',detail:label(b)+' · '+result.text,
      message:t('{ratio}∶1 contrast. Aim for {minimum}∶1.',{ratio:Math.floor(result.ratio*100)/100,minimum:result.minimum})})
  }
  return {'Headings':headingFindings(headings,page.type==='template' && page.slug==='query-card'),'Media and labels':labels,'Text contrast':contrast}
}

export function reviewCanvas(page:Entry,canvas:Canvas,label:Label,icon:Icon) {
  const spotlight=canvas.hasAttribute('data-spotlight')
  if (spotlight) canvas.removeAttribute('data-spotlight')
  let groups
  try { groups=scan(page,canvas,label) }
  finally { if (spotlight) canvas.toggleAttribute('data-spotlight',true) }
  const findings:Finding[]=[]
  const rows=Object.entries(groups).map(([title,items])=>items.length?
    '<section><h3>'+esc(t(title))+' <span>'+items.length+'</span></h3>'+
    items.map(item=>'<button type="button" data-finding="'+(findings.push(item)-1)+'"><span>'+esc(item.message)+
      '<small>'+esc(item.detail)+'</small></span>'+icon('chevron-right',15)+'</button>').join('')+'</section>':'').join('')
  const html='<div class="dialog-head"><h2>'+esc(bt('Accessibility review'))+'</h2>'+
    '<button type="button" class="icon-btn" aria-label="'+bt('Close')+'" data-review-close>'+icon('x')+'</button></div>'+
    '<div class="review-scope"><strong>'+esc(page.title)+'</strong><span>'+canvas.clientWidth+' px</span></div>'+
    '<p>'+esc(t('Visible layers only. Check the full page with its template and other widths in Preview.'))+'</p>'+
    '<div class="review-results">'+(rows || '<strong>'+esc(t('Nothing flagged in these checks.'))+'</strong>')+'</div>'+
    '<p>'+esc(t('Check text over photos, gradients and transparent backgrounds manually.'))+'</p>'
  return {html,findings}
}
