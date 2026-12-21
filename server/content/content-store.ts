import type {DB,Entry,Site,SiteSettings,User,Block,Pattern,Publication,Extensions,SiteSetup} from '../types.ts'
import type {Package} from '../../types/extensions.ts'
import type {DraftPatch,PluginIssue,PluginRecovery,PluginRetirement,PublicationReview} from '../../types/admin.ts'
import {addressNotices,publicationChanges,sharedChanges} from './publication-review.ts'
import type {DraftCopy,ReplacementImpact,ReplacementReview} from '../../types/transfer.ts'
import {PluginFailure,repairStep} from '../extensions/plugin-recovery.ts'
import {logOperation} from '../operations.ts'
import {createDraftCopies,select} from '../sqlite.ts'
import {localMedia} from '../../public/blocks/blocks.ts'
import {validLoop} from '../../public/blocks/loop.ts'
import {validBindings} from '../../public/blocks/bindings.ts'
import {validateTaxonomies,termsFor,renameTerm} from '../../public/content/taxonomies.ts'
import {validDesign,validEffects,validClasses} from '../../public/design/design.ts'
import {validateCSS} from '../extensions/additional-css.ts'
import {validNavigation,validCollapse} from '../../public/content/menu-model.ts'
import {validCommentBlock,validDiscussion} from '../../public/blocks/comment-blocks.ts'
import {validStory} from '../../public/blocks/story.ts'
import {validWidget} from '../../public/blocks/widgets.ts'
import {validatePatterns,detachUnmatched} from '../../public/design/patterns.ts'
import { isDeepStrictEqual as equal } from 'node:util'
import { createHmac,randomBytes,randomUUID } from 'node:crypto'
import { blankStarter, starter, elements } from '../../public/blocks/model.ts'
import { coverImage, mediaURL, safeURL } from '../../public/site/render.ts'
import { nextSlug, permalink, relink, reserved, slugKey, slugs, publishable, available, validPostFormat, walkBlocks } from '../../public/site/content.ts'
import {canonicalURL} from '../../public/site/search-metadata.ts'
import { can, requirePermission } from '../admin/accounts.ts'
import {fontKey} from '../../public/design/fonts.ts'
import { comparePackageVersions, reservedPluginId, resolveExtensions, validatePluginBlock } from '../../public/extensions/extensions.ts'
import { validateTemplates, isTemplate, layoutOnly, missingSlot } from '../../public/design/layouts.ts'
import {check,checkDraftSize,errorStatus} from '../input.ts'
import {validateConsent} from './consent.ts'
import {sourceBlocks} from './block-source.ts'

export {check}
type Known=Set<Entry>|null|undefined
type ContentNode=(Entry|Block|Pattern) & {type?:string;footnotesHidden?:boolean;contentOnly?:boolean}
type ContentAccounts={byId(id:string):User|null|undefined}
export type SaveInput={version:number;site?:Site;patch?:DraftPatch;pageId?:string;removed?:string[]}
type HistoryRow={id:number;created:string}
type SaveResult={version:number;time:string;releases:HistoryRow[];copyId?:number}
type FullState={view?:undefined;cover?:undefined;version:number;hasRelease:boolean;site:Site;releases:HistoryRow[];publishedPages:(Pick<Entry,'id'|'updatedAt'|'publishAt'|'visibility'> & {url:string})[]}
type CompactState=Pick<FullState,'version'|'hasRelease'> & {
  cover?:string;site:Pick<Site,'name'|'types'|'tags'|'categories'|'taxonomies'|'settings'> & {pages:Omit<Entry,'children'>[]}
} & ({view:'entries'} & Pick<FullState,'publishedPages'|'releases'> | {view:'navigation';publishedPages?:undefined;releases?:undefined})
type StateOptions={readOnly?:boolean;view?:string|null}
type CompileOptions<P>={previous:P|null;cooperative?:boolean;bodyEdit?:string|null}
const validID=(value:unknown):value is string=>typeof value==='string' && /^[\w-]{1,100}$/.test(value)
const text=(value:unknown,max=500):value is string=>typeof value==='string' && value.length<=max
const record=(value:unknown)=>value && typeof value==='object' && !Array.isArray(value)
const isoDate=(value:unknown)=>typeof value==='string' && !Number.isNaN(Date.parse(value))
const list=<T>(items:T[]|undefined,test:(item:T)=>unknown)=>Array.isArray(items) && items.every(test)
const validSlug=(value:unknown)=>text(value,250) && slugs.test(value) && value===value.normalize('NFC')
const styleChoices={
  layoutMode:['stack','row','grid'],
  gridPattern:['equal','2-1','1-2','1-2-1'],
  borderStyle:['none','solid','dashed','dotted','double'],
  shadow:['none','soft','medium','deep'],
  selfAlign:['auto','start','center','end','stretch']
}
function styles(b:Partial<Block>) {
  for(const key of ['gridColumns','gridSpan','gridRowSpan'] as const) {
    if(b[key]!=null) check(Number.isInteger(b[key]) && b[key]>=1 && b[key]<=12,'Invalid '+key)
  }
  if(b.rowGap!=null) check(Number.isFinite(b.rowGap) && b.rowGap>=0 && b.rowGap<=500,'Invalid row gap')
  if(b.wrap!=null) check(typeof b.wrap==='boolean','Invalid wrapping setting')
  if(b.fullHeight!==undefined) check(typeof b.fullHeight==='boolean','Invalid full height setting')
  if(b.stickToTop!==undefined) check(typeof b.stickToTop==='boolean','Invalid sticky position')
  if(b.stickyOffset!==undefined) check(Number.isFinite(b.stickyOffset) && b.stickyOffset>=0 && b.stickyOffset<=500,'Invalid sticky offset')
  if (b.padding!=null) check(list(b.padding,Number.isFinite) && b.padding.length===4)
  for(const [key,min,max] of [['margin',-500,500],['borderWidth',0,50]] as const) {
    if(b[key]!=null) check(list(b[key],n=>Number.isFinite(n) && n>=min && n<=max) && b[key].length===4,'Invalid '+key)
  }
  for(const [key,min,max] of [['tracking',-10,30],['maxWidth',0,4000],['contentWidth',0,4000]] as const) {
    if(b[key]!=null) check(Number.isFinite(b[key]) && b[key]>=min && b[key]<=max,'Invalid '+key)
  }
  for(const key of Object.keys(styleChoices) as (keyof typeof styleChoices)[]) if(b[key]!=null) check(styleChoices[key].includes(b[key]),'Invalid '+key)
  for(const key of ['hidden','hideDesktop','locked'] as const) if(b[key]!=null) check(typeof b[key]==='boolean','Invalid '+key)
  for(const key of ['gap','width','radius','minHeight','leading','weight','size','overlay','level','limit'] as const) {
    if(b[key]!=null) check(Number.isFinite(b[key]) && Math.abs(b[key])<=100000,'Invalid numeric style')
  }
  check(validEffects(b),'Choose valid colors, gradients and text effects')
  if (b.slides!=null) check(list(b.slides,mediaURL),'Invalid background image')
}
function validateSettings(s?:SiteSettings) {
  if(!s) return
  check(record(s))
  check(validDiscussion(s.discussion),'Check discussion settings')
  if(s.consent!==undefined) validateConsent(s.consent)
  if(s.pageCounts!==undefined) check(typeof s.pageCounts==='boolean','Check the site preferences.')
  if(s.weekStarts!==undefined) check(Number.isInteger(s.weekStarts) && s.weekStarts>=0 && s.weekStarts<=6,'Choose a day of the week.')
  for(const field of ['notifySignups','notifyModeration','notifyForms','notifyNotes','registration','rtl','discourageSearch','fullFeed','postByEmail'] as const) if(s[field]!=null) check(typeof s[field]==='boolean','Check the site preferences.')
  if(s.publisherType!==undefined) check(s.publisherType==='Organization' || s.publisherType==='Person','Choose a publisher type.')
  if(s.shareImage!==undefined && s.shareImage!=='') check(localMedia(s.shareImage,'image',mediaURL),'Choose a sharing image from the library.')
  if(s.shareImageAlt!==undefined) check(text(s.shareImageAlt,500),'Describe the sharing image in up to 500 characters.')
  if(s.publisherName!==undefined) check(text(s.publisherName,120),'Choose a publisher name of up to 120 characters.')
  if(s.homeMode!=null) check(['static','latest'].includes(s.homeMode),'Choose how to display the home page.')
  if(s.defaultFormat!=null) check(validPostFormat(s.defaultFormat),'Choose a valid default post format.')
  if(s.allowRandom!=null) check(typeof s.allowRandom==='boolean','Check the random post setting.')
  if(s.randomBase!=null) check(validSlug(s.randomBase) && s.randomBase.length<=60 && !reserved.has(s.randomBase),'Choose a random URL base using letters, digits and hyphens.')
  for(const key of ['postsPerPage','feedSize'] as const) if(s[key]!=null) check(Number.isInteger(s[key]) && s[key]>=1 && s[key]<=100,'Use a number from 1 to 100 for the page or feed size.')
  if (s.permalink) {
    check(text(s.permalink,200) && /^\/(?:[a-z0-9-]+|:(?:slug|year|month|day|id|category|author))(?:\/(?:[a-z0-9-]+|:(?:slug|year|month|day|id|category|author)))*$/.test(s.permalink) &&
      /:(?:slug|id)(?:\/|$)/.test(s.permalink) && !reserved.has(s.permalink.split('/')[1]), 'Use a unique permalink with /:slug or /:id')
  }
  if(s.url) {
    let url
    try { url=new URL(s.url) } catch {}
    check(url && ['https:','http:'].includes(url.protocol) && url.origin===s.url,'Site URL must be a complete HTTP or HTTPS origin')
  }
  if(s.language) check(text(s.language,32) && /^[a-zA-Z0-9-]+$/.test(s.language),'Choose a valid site language')
  try { new Intl.DateTimeFormat(s.language||'en-GB',{timeZone:s.timezone||'UTC', dateStyle:s.dateStyle||'medium',timeStyle:s.clock||'short'}) }
  catch {check(false,'Invalid language, date format or time zone')}
  for(const key of ['icon','logo'] as const) if(s[key]) check(mediaURL(s[key]),'Choose a site image from the library')
}
function validateHierarchy(items:{slug:string;id?:string;parent?:string;parentId?:string}[],key:'slug'|'id',parent:'parent'|'parentId') {
  const map=new Map(items.map(t=>[t[key],t]))
  for(const row of items) {
    const seen=new Set([row[key]])
    let next=row[parent]
    while(next) {
      check(map.has(next),parent==='parentId'?'Choose an available parent page. Move child pages before deleting their parent.':'Choose an available parent term.')
      check(!seen.has(next),parent==='parentId'?'This would create a circular parent relationship.':'This would create a circular term relationship.')
      check(seen.size<32,'Choose a parent closer to the top level.')
      seen.add(next)
      next=map.get(next)?.[parent]
    }
  }
}
export function validate(site:Site,extensions:Extensions,unchanged?:Known,actor?:User) {
  check(record(site))
  check(!['image','fonts','assetRoot','recoveryKey','formSiteKey'].some(key=>Object.hasOwn(site,key)),'Keep editor session and media data separate from site content')
  const {plugins,themes}=resolveExtensions(site,extensions)
  const {validateBlock}=extensions
  const installed=new Set(extensions.fonts?.().map(face=>face.key))
  const checkFont=(key?:string)=>check(!key || !fontKey(key) || installed.has(key),'Install the selected font before using it.')
  check(validDesign(site.styles),'Check global styles, palette names and element settings.')
  validateCSS(site.styles?.customCSS)
  for(const style of Object.values(site.styles?.elements||{})) checkFont(style.font)
  checkFont(site.styles?.body)
  checkFont(site.styles?.heading)
  for(const pkg of site.packages||[]) if(pkg.kind==='theme') {
    checkFont(pkg.styles.body)
    checkFont(pkg.styles.heading)
    for(const style of Object.values(pkg.styles.elements||{})) checkFont(style.font)
  }
  check(text(site.name,120) && site.name.trim() && typeof site.theme==='string' && Object.hasOwn(themes,site.theme),'Choose a site name and installed theme')
  check(list(site.plugins,key=>typeof key==='string' && Object.hasOwn(plugins,key)) && new Set(site.plugins).size===site.plugins.length,'Choose installed plugins')
  check(Array.isArray(site.pages) && site.pages[0]?.slug==='' && site.pages[0].type==='page' &&
    available(site.pages[0]) && !site.pages[0].parentId && (!site.pages[0].visibility || site.pages[0].visibility==='public'),'The home page must be public and available')
  validateSettings(site.settings)
  if(site.settings?.privacyPageId) check(validID(site.settings.privacyPageId) &&
    site.pages.some(p=>p?.id===site.settings?.privacyPageId && p.type==='page'),
    'Choose a privacy page under Settings → Privacy or clear that selection before deleting the page.')
  if(site.settings?.postsPageId) {
    const index=site.pages.find(p=>p?.id===site.settings?.postsPageId)
    check(site.settings.homeMode!=='latest' && index?.type==='page' && index.slug && available(index) && (!index.visibility || index.visibility==='public'),
      'Select a public posts page separate from your front page, or change Settings → Reading first.')
  }
  if(site.menus!=null) {
    const seen=new Set()
    check(Array.isArray(site.menus))
    for(const menu of site.menus) {
      check(record(menu) && validID(menu.id) && !seen.has(menu.id) && text(menu.name,100) && menu.name.trim(),'Choose a unique menu name and identifier')
      seen.add(menu.id)
      check(validNavigation(menu) && list(menu.items,item=>record(item) && validID(item.id) && text(item.text,150) && item.text.trim() && text(item.url,4096) && safeURL(item.url)!=='#'),'Invalid menu link')
    }
    if(site.primaryMenu) check(seen.has(site.primaryMenu),'Select an existing primary menu')
  }
  const types=new Set(['page','post'])
  if(site.types) {
    check(Array.isArray(site.types))
    for (const item of site.types) {
      check(record(item) && validSlug(item.slug) && !types.has(item.slug) && !reserved.has(item.slug) && text(item.name,80) && item.name.trim() &&
        (!item.fields || list(item.fields,key=>typeof key==='string' && /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key))),'Choose a unique content type and valid fields')
      types.add(item.slug)
    }
  }
  validateTaxonomies(site,types,check,validateHierarchy)
  for(const kind of ['categories','tags'] as const) {
    const seen=new Set()
    if(!site[kind]) continue
    check(Array.isArray(site[kind]))
    for(const term of site[kind]) {
      check(record(term) && validSlug(term.slug) && !seen.has(term.slug) && text(term.name,150) && term.name.trim(),'Choose a unique term URL and name')
      seen.add(term.slug)
    }
    validateHierarchy(site[kind],'slug','parent')
  }
  const paths=new Map<string,Entry>()
  if(site.settings?.defaultCategory) check(site.categories?.some(t=>t.slug===site.settings?.defaultCategory),'Choose an existing default category under Settings → Writing.')
  const ids=new Set()
  function register(b:{id:string}) {
    check(!ids.has(b.id),'Block identifiers must be unique')
    ids.add(b.id)
  }
  function isLayer(b:ContentNode):b is Block {return typeof b.type==='string'}
  function validateNode(b:ContentNode,depth:number,template=isTemplate(b)) {
    check(record(b) && depth<32 && validID(b.id),'Block identifiers must be unique')
    if (b.footnotesHidden!==undefined) check(!depth && typeof b.footnotesHidden==='boolean','Invalid footnote visibility')
    if(b.contentOnly!==undefined) check(depth && b.type==='section' && typeof b.contentOnly==='boolean','Invalid content-only section')
    register(b)
    if(depth) {
      check(isLayer(b) && (Object.hasOwn(elements,b.type) || (b.type.startsWith('plugin-') && Object.hasOwn(plugins,b.type.slice(7)))),'Choose an installed block')
      check(template || !layoutOnly.has(b.type),'Layout blocks belong in site templates')
      if(b.type.startsWith('plugin-')) {
        const plugin=plugins[b.type.slice(7)]
        check(typeof plugin.render==='function','This plugin does not provide a block')
        validatePluginBlock(plugin.fields,b)
      }
      if(b.name!=null) check(text(b.name))
      if(b.text!=null) check(text(b.text,1024*1024),'Invalid block text')
      if(b.url!=null) check(text(b.url,4096),'Invalid link')
      if(Array.isArray(b.marks)) for (const m of b.marks) if (m?.type==='footnote' && m.url!==undefined) {
        check(text(m.url,4096) && safeURL(m.url)!=='#','Invalid footnote source link')
      }
      if(b.external!=null) check(typeof b.external==='boolean','Choose a valid link target.')
      if(b.coverSource!==undefined) check(b.type==='section' && ['images','featured','video'].includes(b.coverSource),'Choose a valid section background.')
      if(b.coverVideo!==undefined) check(b.type==='section' && localMedia(b.coverVideo,'video',mediaURL),'Choose a background video from the library.')
      if(b.type==='nav') check(validCollapse(b.collapse),'Choose a valid menu breakpoint.')
      if(b.type==='search' && b.postType!==undefined && b.postType!=='') check(validSlug(b.postType),'Choose a valid content type for search.')
      if(b.src!=null) check(mediaURL(b.src),'Choose a media file from the library')
      if(b.anchor) check(text(b.anchor,200),'Invalid anchor')
      if(b.cssClass!=null) check(validClasses(b.cssClass),'Use supported CSS class names separated by spaces, without a leading dot.')
      checkFont(b.font)
      styles(b)
      for(const override of [b.tablet,b.mobile] as const) if(override!=null) {check(record(override));checkFont(override.font);styles(override)}
      check(validCommentBlock(b),'Invalid comment block settings')
      check(validStory(b),'Invalid HTML or shortcode')
      check(validLoop(b),'Invalid post list options')
      check(validBindings(b),'Invalid block binding')
      if(b.type==='posts' && b.postFormat) check(validPostFormat(b.postFormat),'Choose a valid post format for the list.')
      check(validWidget(b,site),'Invalid widget setting')
      if(validateBlock) check(validateBlock(b,mediaURL),'Invalid '+b.type+' content')
    }
    if(!depth || b.type==='section' || b.type==='nav') {
      check(Array.isArray(b.children),'Missing block list')
      b.children.forEach(child=>validateNode(child,depth+1,template))
    } else check(b.children==null,'Only containers can hold layers')
  }
  for(const pkg of site.packages||[]) if(pkg.kind==='theme' && (pkg.templates || pkg.patterns)) {
    const designs={pages:[],types:site.types,taxonomies:site.taxonomies,templates:pkg.templates,patterns:pkg.patterns}
    validateTemplates(designs,validateNode,check)
    validatePatterns(designs,validateNode,check)
    ids.clear()
  }
  const slugsUsed=new Map<string,Entry>()
  for(const p of site.pages) {
    check(record(p) && text(p.title,300) && p.title.trim() && types.has(p.type),'Enter a title and choose a valid content type')
    if(p.parentId) check(p.type==='page' && validID(p.parentId),'Choose a valid parent page')
    check(p.slug==='' || validSlug(p.slug),'Use lower-case letters, numbers and single hyphens between words.')
    check(!reserved.has(p.slug),'This URL slug is reserved by Plinth. Choose another slug.')
    const existing=slugsUsed.get(slugKey(p))
    if(existing) check(false,can(actor,'site')?'“'+existing.title+'” and “'+p.title+'” both use the URL slug “'+p.slug+'”. Change the slug or parent and check Trash.':
      'Another entry already uses this URL slug. Change the slug or parent and check Trash.')
    slugsUsed.set(slugKey(p),p)
    check(!p.authorId || validID(p.authorId),'Invalid author')
    check(!p.visibility || ['public','private','password'].includes(p.visibility),'Invalid visibility')
    check(!('password' in p),'Set page passwords using the protection control')
    if(p.visibility==='password') check(validID(p.passwordId),'Set the page password first')
    for(const key of ['createdAt','publishedAt','updatedAt','publishAt','trashedAt'] as const) if(p[key]) check(isoDate(p[key]),'Choose a valid date')
    for(const key of ['categories','tags'] as const) if(p[key]) check(list(p[key],validSlug),'Choose valid categories and tags')
    if(p.canonicalUrl!==undefined) check(p.canonicalUrl==='' || canonicalURL(p.canonicalUrl),'Enter a full HTTP or HTTPS canonical URL without credentials or a fragment.')
    for(const key of ['noIndex','noFollow'] as const) if(p[key]!==undefined) check(typeof p[key]==='boolean','Choose valid search preferences.')
    if(p.featuredImage) check(mediaURL(p.featuredImage),'Choose a featured image from the library')
    if(p.postFormat!=null) check(p.type==='post' && validPostFormat(p.postFormat),'Choose a valid post format.')
    if(p.layoutId) check(validID(p.layoutId),'Choose a valid template ID')
    if(p.fields) check(record(p.fields) && Object.entries(p.fields).every(([key,value])=>/^[\w-]+$/.test(key) && text(value,30000)),'Custom fields must have simple keys and text values')
    if(p.focusPhrase!==undefined) check(text(p.focusPhrase,120),'Use a focus phrase of up to 120 characters.')
    for(const key of ['socialTitle','socialDescription'] as const) if(p[key]!==undefined) check(text(p[key],30000),'Invalid sharing text.')
    for(const key of ['description','excerpt','seoTitle'] as const) if(p[key]!=null) check(text(p[key],30000),'Invalid description')
    // Previously checked immutable trees still participate in the site's ID namespace.
    if(unchanged?.has(p)) {
      register(p)
      walkBlocks(p,register)
    } else validateNode(p,0)
  }
  validateTemplates(site,validateNode,check)
  validatePatterns(changedTrees(site,unchanged),validateNode,check)
  validateHierarchy(site.pages.filter(p=>p.type==='page'),'id','parentId')
  for(const p of site.pages) {
    const path=permalink(site,p).slice(1)
    const other=paths.get(path)
    if(other) check(false,can(actor,'site')?'“'+other.title+'” and “'+p.title+'” both use the URL /'+path+'. Change one address.':'A page URL conflicts with another route')
    check(!reserved.has(path.split('/')[0]),'A page URL conflicts with another route')
    paths.set(path,p)
  }
}

function restricted(site:Site,user:User):Site {
  if(can(user,'admin')) return site
  let settings=site.settings
  if(settings?.discussion && ('moderationKeywords' in settings.discussion || 'blockedKeywords' in settings.discussion)) {
    const {moderationKeywords,blockedKeywords,...discussion}=settings.discussion
    settings={...settings,discussion}
  }
  if(can(user,'site')) return {...site,settings}
  return {name:site.name,theme:site.theme,plugins:site.plugins,settings,styles:site.styles,
    packages:site.packages,pluginSettings:site.pluginSettings,templates:site.templates,
    categories:site.categories,tags:site.tags,taxonomies:site.taxonomies,types:site.types,
    pages:site.pages.filter(p=>can(user,'edit',p))}
}

function changedTrees(site:Site,unchanged:Known) {
  return unchanged?{...site,pages:site.pages.filter(p=>!unchanged.has(p))}:site
}

// A body-only edit cannot change collection membership, ordering, permalinks
// or visibility. Any other changed field takes the complete rendering path.
function sameListing(before:Entry,after:Entry) {
  const key=({children,description,excerpt,seoTitle,fields,updatedAt,...rest}:Entry)=>rest
  return equal(key(before),key(after))
}

function applyPatch(base:Site,patch:DraftPatch,unchanged:Known) {
  check(record(patch) && list(patch.entries,p=>record(p)&&validID(p.id)),'Invalid page changes')
  const {pages,...metadata}=base
  const order=patch.order??pages.map(p=>p.id)
  check(list(order,validID) && new Set(order).size===order.length,'Invalid page order')
  const updates=new Map(patch.entries.map(p=>[p.id,p]))
  const current=new Map(pages.map(p=>[p.id,p]))
  check(updates.size===patch.entries.length,'Duplicate page change')
  if(patch.metadata!==undefined) check(record(patch.metadata)&&!Object.hasOwn(patch.metadata,'pages'),'Invalid site details')
  const next={...structuredClone(patch.metadata??metadata),pages:order.map(id=>{
    const entry=updates.get(id)
    if(entry) {updates.delete(id);return entry}
    const page=current.get(id)
    check(page,'Unknown page in this draft',403)
    if(!unchanged) return structuredClone(page)
    unchanged.add(page)
    return page
  })}
  check(!updates.size,'Missing page in the new order')
  return next
}

function mergePermissions(before:Site,input:Site,user:User,accounts:ContentAccounts,extensions:Extensions,unchanged:Known) {
  check(record(input) && Array.isArray(input.pages) && input.pages.every(record))
  const previous=new Map(before.pages.map(p=>[p.id,p]))
  if(!can(user,'admin')) {
    const {pages, categories,tags,...original}=restricted(before,user)
    const {pages:next, categories:nextCategories,tags:nextTags,...rest}=input
    const allowed:typeof original=JSON.parse(JSON.stringify(original))
    const proposed:typeof rest=JSON.parse(JSON.stringify(rest))
    if(can(user,'site') && Array.isArray(allowed.taxonomies) && Array.isArray(proposed.taxonomies)) {
      for(const group of allowed.taxonomies) {
        const candidate=proposed.taxonomies.find(t=>t?.slug===group.slug)
        if(candidate) group.terms=candidate.terms
      }
    }
    if(can(user,'site') && (['menus','patterns','templates'] as const).some(key=>!equal(allowed[key],proposed[key]))) {
      // Reproduce the editor's URL and filter updates, then compare every other design field.
      validate(input,extensions,undefined,user)
      relink({...allowed,pages:next},before,()=>false)
      for(const key of ['categories','tags',...(before.taxonomies||[]).map(t=>t.slug)]) {
        const old=new Set(termsFor(before,key).map(t=>t.slug))
        const current=new Set(termsFor(input,key).map(t=>t.slug))
        const removed=[...old].filter(slug=>!current.has(slug))
        const added=[...current].filter(slug=>!old.has(slug))
        if(removed.length===1 && added.length<=1) {
          renameTerm({...allowed,pages:[]},key,removed[0],added[0]||'')
        }
      }
    }
    check(equal(allowed,proposed),'Only administrators can change site configuration',403)
    if(can(user,'site')) input.settings=before.settings
    if(!can(user,'site')) {
      check(equal(categories,nextCategories) && equal(tags,nextTags),'You cannot change the term library',403)
      const edited=new Map(next.map(p=>[p.id,p]))
      check(edited.size===next.length,'Duplicate content ID')
      for(const p of next) {
        const old=previous.get(p.id)
        if(old) requirePermission(user,'edit',old)
        check(p.type==='post' && p.authorId===user.id,'Only your own posts can be edited',403)
        if(user.role==='contributor') {
          check(p.draft===true && !p.publishAt && (!p.visibility || p.visibility==='public'),'Contributors can submit drafts for review',403)
        }
      }
      for(const p of pages) check(edited.has(p.id),'Move a post to trash instead of removing it',403)
      const {pages:all,...details}=before
      const combined:Site={...structuredClone(details),pages:[...all.map(p=>{
        const replacement=edited.get(p.id)
        if(replacement) return replacement
        if(!unchanged) return structuredClone(p)
        unchanged.add(p)
        return p
      }),...next.filter(p=>!previous.has(p.id))]}
      return combined
    }
  }
  for(const p of input.pages) {
    if(p.authorId && p.authorId!==previous.get(p.id)?.authorId) {
      const person=accounts.byId(p.authorId)
      check(can(person,'write'),'Choose an active author')
    }
  }
  return input
}

export function createContentStore<P extends Partial<Publication>=Publication>(db:DB, accounts:ContentAccounts, extensions:Extensions,
  compile:(site:Site,mode:CompileOptions<P>)=>P|Promise<P>|null,setup:SiteSetup & {origin?:string;child?:boolean}={}) {
  // Standalone stores used by embedders can start with an empty, unversioned database.
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='draft_copies'").get()) {
    check(db.prepare('PRAGMA user_version').get()?.user_version===0,'Draft recovery storage is missing. Restore a verified backup.',503)
    db.exec(createDraftCopies)
  }
  db.exec(`CREATE TABLE IF NOT EXISTS site (id INTEGER PRIMARY KEY, version INTEGER, draft TEXT);
    CREATE TABLE IF NOT EXISTS releases (id INTEGER PRIMARY KEY, created TEXT, content TEXT);
    CREATE TABLE IF NOT EXISTS package_history (kind TEXT, id TEXT, content TEXT NOT NULL, PRIMARY KEY(kind,id));
    CREATE TABLE IF NOT EXISTS package_updates (kind TEXT, id TEXT, actor TEXT NOT NULL, next INTEGER NOT NULL,
      status TEXT NOT NULL, previous TEXT, PRIMARY KEY(kind,id));
    CREATE TABLE IF NOT EXISTS revisions (id INTEGER PRIMARY KEY, pageId TEXT, created TEXT, actor TEXT, content TEXT);
    CREATE INDEX IF NOT EXISTS page_history ON revisions(pageId,id);
    CREATE TABLE IF NOT EXISTS moved_paths (path TEXT PRIMARY KEY, pageId TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS protections (id TEXT PRIMARY KEY, hash TEXT NOT NULL);`)
  const moved=new Map(select(db,'SELECT path,pageId FROM moved_paths',{path:'text',pageId:'text'}).all().map(r=>[r.path,r.pageId]))
  const rememberMove=db.prepare('INSERT OR REPLACE INTO moved_paths(path,pageId) VALUES(?,?)')
  const forgetMove=db.prepare('DELETE FROM moved_paths WHERE path=?')
  const current=select(db,'SELECT version,draft FROM site WHERE id=1',{version:'number',draft:'text'})
  const latest=select(db,'SELECT content,created FROM releases ORDER BY id DESC LIMIT 1',{content:'text',created:'text'}).get()
  const history=select(db,'SELECT id,created FROM releases ORDER BY id DESC LIMIT 30',{id:'number',created:'text'})
  const addRevision=db.prepare('INSERT INTO revisions (pageId,created,actor,content) VALUES (?,?,?,?)')
  const now=new Date().toISOString()
  if(!current.get()) {
    const initial=setup.starter==='blank'?blankStarter():starter()
    if(setup.initialSiteName) initial.name=setup.initialSiteName
    if(setup.initialTheme) {
      check(Object.hasOwn(extensions.themes,setup.initialTheme),'Build or install the chosen starter theme before starting Plinth.')
      initial.theme=setup.initialTheme
    }
    for(const p of initial.pages) Object.assign(p,{authorId:'local',createdAt:now,updatedAt:now})
    db.prepare('INSERT INTO site VALUES (1,0,?)').run(JSON.stringify(initial))
  }
  const row=current.one()
  let draft:Site=JSON.parse(row.draft),version=row.version
  let draftChecked=false,releaseChecked=false
  let live:Site|null=latest ? JSON.parse(latest.content) : null
  // Sites created before author metadata existed keep their block IDs and original content.
  for(const state of [draft,live] as const) {
    if(!state) continue
    for(const p of state.pages) {
      p.authorId ||= 'local'
      p.createdAt ||= latest?.created || now
      p.updatedAt ||= p.createdAt
    }
  }
  const recovery=extensions.recovery
  recovery?.record(draft,live)
  let issues=recovery?.inspect(draft,live)||[]
  let refreshFailure:PluginIssue|undefined
  let published:P|null=null, timer:NodeJS.Timeout|undefined, refreshCount=0, nextRefresh:number|null=null
  function clearFailure(previous:P|null) {
    if(refreshFailure && published) {
      logOperation(setup.origin,'refresh',previous?'refresh recovered':'left maintenance, public pages ready',{plugin:refreshFailure.id||undefined,phase:refreshFailure.phase,
        next:'Check readiness and the affected public pages.'})
    }
    refreshFailure=undefined
  }
  function refresh(allowPrevious=true) {
    refreshCount++
    const previous=published
    try {
      if(live) recovery?.requireActive(live)
      const result=live ? compile(live,{previous}) : null
      check(!(result instanceof Promise),'Expected a synchronous publication refresh',500)
      published=result
      clearFailure(previous)
    } catch(error) {
      // A profile or permissions change invalidates the old bytes immediately.
      // A feed refresh can retain them only until the next scheduled transition.
      if(!allowPrevious || previous?.next && previous.next<=Date.now()) published=null
      const failure=error instanceof PluginFailure?{id:error.id,phase:error.phase,live:true}:
        {id:'',phase:'release rendering',live:true}
      if(!refreshFailure || !!previous!==!!published || failure.id!==refreshFailure.id || failure.phase!==refreshFailure.phase) {
        logOperation(setup.origin,'refresh',published?'last valid pages retained':'entered maintenance, public pages unavailable',
          {plugin:failure.id||undefined,phase:failure.phase,next:repairStep(failure.phase)})
      }
      refreshFailure=failure
      schedule()
      return
    }
    schedule()
    if(previous?.next && previous.next<=Date.now()) extensions.pingbacks?.published(published,previous)
  }
  function retryRelease(user:User) {
    requirePermission(user,'admin')
    check(!recovery?.safeMode,'Restore the matching files and restart outside safe mode.',409)
    check(live && (refreshFailure || published?.renderFailure),'No failed release to retry. Reload Plugins.',409)
    // Recompile only the committed snapshot. A retry is not a publication or a new release.
    refresh()
    check(published && !refreshFailure,published?'The rebuild failed. The last valid pages are still being served.':
      'The rebuild failed. Visitors still see a maintenance message.',503)
    return {ready:true}
  }
  function schedule() {
    clearTimeout(timer)
    nextRefresh=published?.next??null
    if(!published && live && refreshFailure) {
      const now=Date.now()
      for(const page of live.pages) {
        const time=page.publishAt && publishable(page) && Date.parse(page.publishAt)
        if(time && time>now && (!nextRefresh || time<nextRefresh)) nextRefresh=time
      }
    }
    if(nextRefresh) timer=setTimeout(refresh,Math.min(2147483000,Math.max(1,nextRefresh-Date.now()))).unref()
  }
  refresh()
  for(const {id,phase,draft:used,live:active} of issues) {
    if(id===refreshFailure?.id && phase===refreshFailure.phase || !active && !used && setup.child) continue
    logOperation(setup.origin,'plugin startup',active?'release blocked':used?'draft blocked':'unused plugin disabled',
      {plugin:id,phase,next:repairStep(phase)})
  }
  function diagnostics():PluginRecovery|undefined {
    const failure=refreshFailure || published?.renderFailure
    if(!issues.length && !failure) return
    const list=issues.slice()
    if(failure) {
      const index=list.findIndex(i=>i.id===failure.id && i.phase===failure.phase)
      if(index<0) list.push(failure)
      else list[index]={...list[index],...failure}
    }
    return {status:failure?published?'retained':'maintenance':'ready',issues:list}
  }
  function reviewPlugin(user:User,input:Record<string,unknown>):PluginRetirement {
    requirePermission(user,'admin')
    const {id}=input
    check(recovery && typeof id==='string','Choose a project plugin.')
    check(input.version===version,'The draft changed. Review the removal again.',409)
    if(recovery.safeMode) check(issues.some(issue=>issue.id===id && issue.draft),'Choose a plugin in the recovery list.')
    const review=createHmac('sha256',reviewKey).update(JSON.stringify(['retire',user.id,version,id,recovery.safeMode])).digest('hex')
    return {...recovery.retirement(draft,live,id),review}
  }
  function retirePlugin(user:User,input:Record<string,unknown>) {
    const {id,confirm}=input
    const reviewed=reviewPlugin(user,input)
    check(!recovery?.safeMode,'Use reviewed removal in safe mode.',409)
    check(input.review===reviewed.review,'Review this plugin again before retiring it.',409)
    check(typeof id==='string' && confirm===id,'Type the plugin ID to confirm removal.')
    check(!reviewed.draft.locations.length,'Replace the listed blocks and shortcodes before retiring the plugin.',409)
    check(reviewed.draft.active || reviewed.draft.settings,'This draft no longer uses the plugin.',409)
    const site=structuredClone(draft)
    site.plugins=site.plugins.filter(name=>name!==id)
    if(site.pluginSettings) delete site.pluginSettings[id]
    return save(user,{site,version},false)
  }
  function removePlugin(user:User,input:Record<string,unknown>) {
    requirePermission(user,'admin')
    const {id,version:reviewed,confirm}=input
    check(recovery && typeof id==='string' && issues.some(issue=>issue.id===id && issue.draft),'Choose a plugin in the recovery list.')
    check(reviewed===version,'The draft changed. Review the removal again.',409)
    check(confirm===id,'Type the plugin ID to confirm removal.')
    return saveChange(user,{site:recovery.remove(draft,id),version},false,undefined,true)
  }
  function releases(user:User) {return can(user,'site') ? history.all() : []}
  function styleHistory(user:User) {
    requirePermission(user,'admin')
    const rows=select(db,"SELECT id,created,actor,content FROM revisions WHERE pageId='@styles' ORDER BY id DESC LIMIT 30",{id:'number',created:'text?',actor:'text?',content:'text'}).all()
    return {version,revisions:rows.map(({id,created,actor,content})=>({id,created,
      actor:actor?accounts.byId(actor)?.name || 'Former editor':null,...(JSON.parse(content) as Pick<Site,'theme'|'styles'>)}))}
  }
  function rememberStyles(next:Site,time:string,user:User) {
    if(equal(draft.styles??{},next.styles??{})) return
    const snapshot=(site:Site)=>JSON.stringify({theme:site.theme,styles:site.styles??{}})
    if(!db.prepare("SELECT 1 FROM revisions WHERE pageId='@styles' LIMIT 1").get()) {
      addRevision.run('@styles',null,null,snapshot(draft))
    }
    addRevision.run('@styles',time,user.id,snapshot(next))
    db.exec("DELETE FROM revisions WHERE pageId='@styles' AND id < (SELECT id FROM revisions WHERE pageId='@styles' ORDER BY id DESC LIMIT 1 OFFSET 29)")
  }
  function packageHistory(user:User):Pick<Package,'kind'|'id'|'version'>[]
  function packageHistory(user:User,kind:string,id:string):Package
  function packageHistory(user:User,kind?:string,id?:string) {
    requirePermission(user,'admin')
    if (kind===undefined) return select(db,"SELECT kind,id,json_extract(content,'$.version') AS version FROM package_history",{kind:'text',id:'text',version:'text'}).all()
      .map(({kind,id,version})=>{
        check(kind==='plugin' || kind==='theme','Invalid package history.',500)
        return {kind,id,version}
      })
    check(id)
    const row=select(db,'SELECT content FROM package_history WHERE kind=? AND id=?',{content:'text'}).get(kind,id)
    check(row,'No earlier package is available.',404)
    const pkg:Package=JSON.parse(row.content)
    return pkg
  }
  // A replacement, including a rollback, keeps just the displaced package.
  function rememberPackages(next:Site) {
    const byId=new Map((next.packages||[]).map(pkg=>[pkg.kind+'/'+pkg.id,pkg]))
    for (const pkg of draft.packages||[]) {
      const replacement=byId.get(pkg.kind+'/'+pkg.id)
      if (equal(pkg,replacement)) continue
      // Uninstalling or manually replacing a package also cancels unattended updates.
      db.prepare('DELETE FROM package_updates WHERE kind=? AND id=?').run(pkg.kind,pkg.id)
      if (!replacement) db.prepare('DELETE FROM package_history WHERE kind=? AND id=?').run(pkg.kind,pkg.id)
      else db.prepare('INSERT OR REPLACE INTO package_history VALUES (?,?,?)')
        .run(pkg.kind,pkg.id,JSON.stringify(pkg))
    }
  }
  function releaseHistory(user:User,before?:number|string|null) {
    requirePermission(user,'admin')
    check(before==null || (/^[1-9]\d*$/.test(String(before)) && Number.isSafeInteger(Number(before))),'Invalid release cursor.')
    const releases=select(db,'SELECT id,created FROM releases WHERE id<? ORDER BY id DESC LIMIT 31',{id:'number',created:'text'})
      .all(before==null?Number.MAX_SAFE_INTEGER:Number(before))
    const more=releases.length>30
    if (more) releases.pop()
    return {releases,before:more?releases[releases.length-1].id:null}
  }
  function state(user:User,options?:{readOnly?:boolean;view?:undefined}):FullState
  function state(user:User,options:StateOptions):ReturnType<typeof readState>
  function state(user:User,options:StateOptions={}) {return readState(user,options)}
  function readState(user:User,{readOnly=false,view}:StateOptions):FullState|CompactState {
    requirePermission(user,'write')
    if(view==='navigation') return {view,version,hasRelease:!!live,site:{name:draft.name,types:can(user,'site')?draft.types:undefined,pages:[]}}
    const visible=restricted(draft,user)
    const ids=new Set(visible.pages.map(p=>p.id))
    const snapshot=live
    const publishedPages=snapshot?snapshot.pages.filter(p=>ids.has(p.id) && publishable(p)).map(p=>({
      id:p.id, url:permalink(snapshot,p), updatedAt:p.updatedAt, publishAt:p.publishAt, visibility:p.visibility
    })):[]
    const summary={version,releases:releases(user),publishedPages,hasRelease:!!live}
    if(view==='entries' && visible.pages.length>=10) {
      const {name,types,categories,tags,taxonomies,settings={}}=visible
      const {permalink,timezone,dateStyle,clock,postsPageId}=settings
      const home=visible.pages.find(p=>!p.slug)
      const section=home?.children.find(b=>!b.hidden && coverImage(b,home))
      const cover=home && section && coverImage(section,home)
      const pages=visible.pages.map(({id,type,title,slug,parentId,authorId,draft,pending,trashedAt,publishAt,publishedAt,createdAt,
        updatedAt,visibility,featuredImage,categories,tags,terms,excerpt,description})=>({
        id,type,title,slug,parentId,authorId,draft,pending,trashedAt,publishAt,publishedAt,createdAt,updatedAt,visibility,
        featuredImage,categories,tags,terms,excerpt,description}))
      return {...summary,view,cover,site:{name,types,categories,tags,taxonomies,pages,settings:{permalink,timezone,dateStyle,clock,postsPageId}}}
    }
    return {...summary,site:readOnly?visible:structuredClone(visible)}
  }
  function checkBlocks(user:User,input:Record<string,unknown>) {
    requirePermission(user,'write')
    check(input.version===version,'The draft changed. Copy your edits and reopen the code editor.',409)
    const page=draft.pages.find(p=>p.id===input.pageId) || draft.templates?.find(t=>t.id===input.pageId)
    check(page && !page.trashedAt,'Choose an existing page or template.',404)
    requirePermission(user,isTemplate(page)?'admin':'edit',page)
    const children=sourceBlocks(input.blocks,page.children)
    const next={...draft,pages:draft.pages.map(p=>p===page?{...p,children}:p),
      templates:draft.templates?.map(t=>t===page?{...t,children}:t)}
    validate(next,extensions,draftChecked?new Set(draft.pages):null)
    if (isTemplate(page)) {
      const issue=missingSlot({...page,children})
      check(!issue,issue)
    }
    checkDraftSize(JSON.stringify(next))
    extensions.hooks?.validate(next,'validateDraft',user)
    return {blocks:children}
  }
  function publishOne(site:Site,id:string,user:User) {
    const page=site.pages.find(p=>p.id===id)
    check(page,'Select an existing page',404)
    requirePermission(user,'publish',page)
    check(live || (can(user,'admin') && !page.slug),'Publish the site once before publishing individual entries',409)
    const {pages,...metadata}=live || {...site,pages:[]}
    const next={...structuredClone(metadata),pages:pages.slice()}
    if(can(user,'site')) {
      next.categories=site.categories
      next.tags=site.tags
      for(const t of next.taxonomies||[]) {
        const current=site.taxonomies?.find(group=>group.slug===t.slug)
        if(current) t.terms=current.terms
      }
    }
    const index=next.pages.findIndex(p=>p.id===id)
    if(index<0) next.pages.push(structuredClone(page))
    else next.pages[index]=structuredClone(page)
    const moved=live && index>=0 && permalink(live,pages[index])!==permalink(next,page)
    const unchanged=releaseChecked && !moved ? new Set(pages) : null
    if(!unchanged) next.pages=structuredClone(next.pages)
    validate(next,extensions,unchanged,user)
    if(moved && live) relink(next,live,p=>p.id!==id)
    detachUnmatched(changedTrees(next,unchanged))
    const local=unchanged && index>0 && sameListing(pages[index],page) &&
      equal(metadata.categories,next.categories) && equal(metadata.tags,next.tags) && equal(metadata.taxonomies,next.taxonomies)
    return {release:next,bodyEdit:local?id:null}
  }
  // This per-site key also invalidates open reviews on restart. Sign the unmodified request,
  // before normalisation supplies server timestamps and resolves the author's permissions.
  const reviewKey=randomBytes(32)
  function signature(user:User,{version,site,patch,removed}:SaveInput,expires:number) {
    return expires+'.'+createHmac('sha256',reviewKey)
      .update(JSON.stringify([user.id,user.role,version,site,patch,removed,expires])).digest('hex')
  }
  function reviewPublication(user:User,input:SaveInput):PublicationReview {
    requirePermission(user,'site')
    check(!input.pageId,'Choose a whole-site release to review.')
    const now=Date.now()
    const {next}=prepareChange(user,structuredClone(input),true,false)
    const changes=publicationChanges(live,next,now)
    const addresses=addressNotices(live,next,now,moved)
    return {...changes,...(addresses.length?{addresses}:{}),version,review:signature(user,input,Date.parse(changes.expiresAt))}
  }
  function reviewEntryPaths(user:User,input:SaveInput) {
    requirePermission(user,'site')
    check(typeof input.pageId==='string' && input.pageId,'Choose a single entry.')
    const {release}=prepareChange(user,structuredClone(input),true,false)
    return {addresses:addressNotices(live,release!,Date.now(),moved,input.pageId)}
  }
  function publish(user:User,input:SaveInput,review:unknown,beforeCommit:()=>void) {
    if(input.pageId) return save(user,input,true,beforeCommit)
    requirePermission(user,'site')
    const expires=typeof review==='string'?Number(review.split('.',1)[0]):0
    const message='Review the current site changes again before publishing.'
    check(input.version===version && expires>Date.now() && review===signature(user,input,expires),message,409)
    return save(user,input,true,()=>{
      check(expires>Date.now(),message,409)
      beforeCommit()
    })
  }
  function save(user:User,input:SaveInput,publish?:false,beforeCommit?:()=>void):SaveResult
  function save(user:User,input:SaveInput,publish:boolean,beforeCommit?:()=>void):SaveResult|Promise<SaveResult>
  function save(user:User,input:SaveInput,publish=false,beforeCommit?:()=>void) {
    function failed(error:unknown):never {
      const plugin=error instanceof PluginFailure?error:undefined
      const status=errorStatus(error)
      if(!(error instanceof Error) || (!plugin && (!publish || status>=500))) throw error
      const publication=publish?!live?'No release has been published.':published?
        'The last valid pages are still being served. The previous page may still be public. Check the live site and History.':
        'Public pages are temporarily unavailable. The previous page may still be public in caches. Check readiness before reopening traffic.':undefined
      if(plugin) logOperation(setup.origin,publish?'publication':'draft save',publication?'rejected. '+publication:'rejected',
        {plugin:plugin.id,phase:plugin.phase,next:'Check the plugin and restart after file changes.'})
      const issue=plugin && can(user,'admin')?{id:plugin.id,phase:plugin.phase}:undefined
      const reason=plugin && !issue?'A plugin failed. Contact a site administrator.':error.message
      throw Object.assign(Error([reason,publication].filter(Boolean).join(' ')),{status,publication,issue,reason})
    }
    try {
      const result=saveChange(user,input,publish,beforeCommit,false)
      return result instanceof Promise?result.catch(failed):result
    } catch(error) {return failed(error)}
  }
  function prepareChange(user:User,input:SaveInput,publish:boolean,removing:boolean,replacing?:DraftCopy['source']) {
    requirePermission(user,'write')
    check(input?.version===version,'A newer draft exists. Reload before editing further.',409)
    check(!publish || !recovery?.safeMode,'Restart outside safe mode and review the draft before publishing.',422)
    check(removing || !issues.some(issue=>issue.draft),can(user,'admin')?
      'A draft plugin needs repair. Open Plugins to review the affected content.':
      'A draft plugin needs repair. Ask an administrator to review Plugins.',422)
    check(!(input.site && input.patch),'Submit one draft or a set of changes')
    // Changing settings, type definitions, patterns or packages requires rechecking every tree.
    const unchanged=draftChecked && input.patch && input.patch.metadata===undefined ? new Set<Entry>() : null
    const site=input.patch?applyPatch(restricted(draft,user),input.patch,unchanged):input.site
    check(site)
    const next=mergePermissions(draft,site,user,accounts,extensions,unchanged)
    const previous=new Map(draft.pages.map(p=>[p.id,p]))
    // A normal edit must account for every saved entry. Undoing a creation and a
    // deliberate permanent deletion identify the specific IDs being removed.
    if(!replacing && version>0 && (!input.patch || input.patch.order || input.removed)) {
      const retained=new Set(next.pages.map(p=>p.id))
      const missing=draft.pages.filter(p=>!retained.has(p.id)).map(p=>p.id)
      check(equal(missing,input.removed??[]),'This save would remove entries. Review the draft and use a replacement action instead.',409)
      if(missing.length && can(user,'site')) {
        const child=next.pages.find(p=>p.parentId && previous.has(p.parentId) && !retained.has(p.parentId))
        if(child) check(false,'Move “'+child.title+'” ('+permalink(draft,previous.get(child.id) || child)+') before deleting its parent.')
      }
    }
    const changed:Entry[]=[]
    const time=new Date().toISOString()
    for(const [i,p] of next.pages.entries()) {
      const old=previous.get(p.id)
      if(replacing==='release' || replacing==='recovery') {
        // An existing snapshot already has the intended dates, author and taxonomy choices.
        if(old && !equal(old,p)) changed.push(old)
        if(p.visibility==='password') check(validID(p.passwordId) && db.prepare('SELECT 1 FROM protections WHERE id=?').get(p.passwordId),'The saved page password is no longer available.',409)
        continue
      }
      if(unchanged?.has(p)) {
        if(publish && (!input.pageId || input.pageId===p.id) && publishable(p) && !p.publishedAt) {
          next.pages[i]={...p,publishedAt:p.publishAt||time}
          unchanged.add(next.pages[i])
        }
        continue
      }
      if(p.type==='post') {
        if(!old && p.postFormat===undefined && next.settings?.defaultFormat) p.postFormat=next.settings.defaultFormat
        if((!old || old.categories?.length) && (p.categories==null || Array.isArray(p.categories) && !p.categories.length) &&
          next.settings?.defaultCategory) p.categories=[next.settings.defaultCategory]
      }
      p.authorId ||= old?.authorId || user.id
      p.createdAt ||= old?.createdAt || time
      p.updatedAt=old?.updatedAt || time
      if(old?.publishedAt) p.publishedAt=old.publishedAt
      if(!equal(old,p)) {
        if(old) changed.push(old)
        p.updatedAt=time
      }
      if(publish && (!input.pageId || input.pageId===p.id) && publishable(p)) p.publishedAt ||= p.publishAt || time
      if(p.visibility==='password') check(validID(p.passwordId) && db.prepare('SELECT 1 FROM protections WHERE id=?').get(p.passwordId),'Set the page password first')
    }
    if(removing) {
      // Only the server-generated removal can preserve other unavailable blocks.
      const stubs=Object.fromEntries(issues.filter(i=>i.draft).map(i=>[i.id,{render:()=>''}]))
      validate(next,{...extensions,plugins:{...extensions.plugins,...stubs}})
    } else {
      validate(next,extensions,unchanged,user)
      recovery?.requireActive(next)
    }
    // A release restore can bring back an exact package removed from the current draft.
    for(const pkg of next.packages||[]) {
      if(pkg.kind!=='plugin' || !reservedPluginId(pkg.id) || draft.packages?.some(p=>p.kind==='plugin' && p.id===pkg.id)) continue
      check(replacing==='recovery' || db.prepare("SELECT 1 FROM releases, json_each(releases.content,'$.packages') AS package WHERE package.value=? LIMIT 1").get(JSON.stringify(pkg)),
        pkg.id+' is reserved. Choose a plugin ID that does not start with Plinth.')
    }
    if(replacing!=='release' && replacing!=='recovery') detachUnmatched(changedTrees(next,unchanged))
    for(const item of next.templates||[]) {
      const old=draft.templates?.find(t=>t.id===item.id)
      if(old && !equal(item,old)) changed.push(old)
    }
    let release:Site|undefined,bodyEdit:string|null|undefined
    if(publish) {
      if(input.pageId) ({release,bodyEdit}=publishOne(next,input.pageId,user))
      else {
        requirePermission(user,'site')
        if((next.settings?.pageCounts===true)!==(live?.settings?.pageCounts===true) ||
          !equal(next.settings?.consent,live?.settings?.consent)) requirePermission(user,'admin')
        release=next
      }
    }
    if(release) recovery?.requireActive(release)
    const content=JSON.stringify(next)
    checkDraftSize(content)
    return {content,next,release,bodyEdit,changed,time,unchanged}
  }
  function saveChange(user:User,input:SaveInput,publish:boolean,beforeCommit:(()=>void)|undefined,removing:boolean,replacing?:DraftCopy['source']) {
    const {content,next,release,bodyEdit,changed,time,unchanged}=prepareChange(user,input,publish,removing,replacing)
    extensions.hooks?.validate(next,'validateDraft',user)
    if(release) extensions.hooks?.validate(release,'validatePublication',user)
    const generation=refreshCount
    // Older HTML can keep serving while a large replacement is prepared.
    const compiled=release && compile(release,{previous:published,cooperative:true,bodyEdit})
    return compiled instanceof Promise?compiled.then(commit):commit(compiled)
    function commit(compiled:P|null|undefined) {
      check(input.version===version && (!release || generation===refreshCount),'The site changed during publication. Reload and try again.',409)
      const moves:[string,string|null][]=[]
      if(compiled?.paths && compiled.files && published?.paths) {
        for(const [id,oldPath] of published.paths) {
          if(oldPath!=='/' && oldPath!==compiled.paths.get(id) && !compiled.files.has(oldPath)) moves.push([oldPath,id])
        }
        for(const path of moved.keys()) if(compiled.files.has(path)) moves.push([path,null])
      }
      let copyId:number|undefined
      db.exec('BEGIN IMMEDIATE')
      try {
        if(replacing) {
          // Copy the actual saved bytes under the same write lock as the draft update.
          const copy=db.prepare(`INSERT INTO draft_copies(version,created,actor,source,content)
            SELECT version,?,?,?,draft FROM site WHERE id=1 AND version=?`).run(time,user.id,replacing,version)
          check(copy.changes===1,'Could not protect the previous draft. Reload and review the replacement again.',409)
          copyId=Number(copy.lastInsertRowid)
          check(db.prepare('SELECT 1 FROM draft_copies c JOIN site s ON c.version=s.version AND c.content=s.draft WHERE s.id=1 AND c.id=?').get(copyId),
            'Could not verify the recovery copy. The saved draft is unchanged.',500)
        }
        const result=db.prepare('UPDATE site SET version=version+1,draft=? WHERE id=1 AND version=?').run(content,version)
        check(result.changes,'The site was updated by another process. Reload the server.',409)
        if (!unchanged && draft.packages?.length && !equal(draft.packages,next.packages)) rememberPackages(next)
        rememberStyles(next,time,user)
        for(const p of changed) addRevision.run(p.id,time,user.id,JSON.stringify(p))
        if(release) db.prepare('INSERT INTO releases (created,content) VALUES (?,?)').run(time,release===next?content:JSON.stringify(release))
        for(const [path,id] of moves) id?rememberMove.run(path,id):forgetMove.run(path)
        beforeCommit?.()
        if(recovery && (!equal(draft.plugins,next.plugins) || release && !equal(live?.plugins,release.plugins))) {
          recovery.record(next,release||live)
        }
        db.exec('COMMIT')
      } catch(err) {db.exec('ROLLBACK');throw err}
      draft=next
      draftChecked=true
      version++
      const prior=published?.site || live
      if(release) {
        for(const [path,id] of moves) id?moved.set(path,id):moved.delete(path)
        live=release
        releaseChecked=true
        const previous=published
        published=compiled??null
        clearFailure(previous)
        schedule()
        extensions.pingbacks?.published(published,previous)
      }
      if(recovery && (removing || issues.length && release)) issues=recovery.inspect(draft,live)
      extensions.hooks?.committed(draft,compiled?.site || release,prior,user,version)
      return {version,releases:releases(user),time,...(copyId===undefined?{}:{copyId})}
    }
  }
  function revisions(user:User,pageId:string):(HistoryRow & {actor:string})[]
  function revisions(user:User,pageId:string,id:number):Entry
  function revisions(user:User,pageId:string,id?:number) {
    const page=draft.pages.find(p=>p.id===pageId) || draft.templates?.find(p=>p.id===pageId)
    check(page,'Content not found',404)
    requirePermission(user,isTemplate(page)?'admin':'edit',page)
    if(id!==undefined) {
      const record=select(db,'SELECT content FROM revisions WHERE pageId=? AND id=?',{content:'text'}).get(pageId,id)
      check(record,'Revision not found',404)
      const previous:Entry=JSON.parse(record.content)
      requirePermission(user,'edit',previous)
      return previous
    }
    return select(db,'SELECT id,created,actor FROM revisions WHERE pageId=? ORDER BY id DESC LIMIT 100',{id:'number',created:'text',actor:'text'}).all(pageId)
      .map(r=>({...r,actor:accounts.byId(r.actor)?.name || 'Former editor'}))
  }
  function release(user:User,id:number) {
    requirePermission(user,'site')
    const row=select(db,'SELECT content FROM releases WHERE id=?',{content:'text'}).get(id)
    check(row,'Release not found',404)
    return restricted(JSON.parse(row.content),user)
  }
  function reviewReplacement(user:User,replacement:Site) {
    requirePermission(user,'admin')
    const selected=new Map(replacement.pages.map(p=>[p.id,p]))
    const committed=new Map(live?.pages.map(p=>[p.id,p]))
    const {bytes}=select(db,'SELECT octet_length(draft) AS bytes FROM site WHERE id=1',{bytes:'number'}).one()
    const impact:ReplacementImpact={removed:0,overwritten:0,unpublished:0,bytes,downgrades:[],...sharedChanges(draft,replacement)}
    for(const pkg of replacement.packages||[]) {
      const current=draft.packages?.find(p=>p.id===pkg.id && p.kind===pkg.kind)
      if(current && comparePackageVersions(pkg.version,current.version)<0) {
        impact.downgrades.push({kind:pkg.kind,id:pkg.id,from:current.version,to:pkg.version})
      }
    }
    function content({createdAt,updatedAt,publishedAt,...entry}:Entry) {return entry}
    for(const page of draft.pages) {
      const next=selected.get(page.id)
      if(next && equal(content(page),content(next))) continue
      if(next) impact.overwritten++
      else impact.removed++
      const published=committed.get(page.id)
      if(!published || !publishable(published) || !equal(content(page),content(published))) impact.unpublished++
    }
    return {version,impact}
  }
  function draftCopies(user:User,before:string|null=null) {
    requirePermission(user,'admin')
    check(before===null || (/^[1-9]\d*$/.test(before) && Number.isSafeInteger(Number(before))),'Invalid copy cursor.')
    const copies=select(db,`SELECT id,created,version,source,octet_length(content) AS bytes
      FROM draft_copies WHERE id<? ORDER BY id DESC LIMIT 31`,{id:'number',created:'text',version:'number',source:'text',bytes:'number'})
      .all(before===null?Number.MAX_SAFE_INTEGER:Number(before))
    const more=copies.length>30
    if(more) copies.pop()
    return {copies,before:more?copies[copies.length-1].id:null}
  }
  function reviewRestore(user:User,source:'release'|'recovery',id:number):ReplacementReview {
    requirePermission(user,'admin')
    check(Number.isSafeInteger(id) && id>0,'Choose a saved version.')
    const row=select(db,source==='release'?'SELECT content FROM releases WHERE id=?':'SELECT content FROM draft_copies WHERE id=?',
      {content:'text'}).get(id)
    check(row,source==='release'?'Release not found':'Draft recovery copy not found',404)
    const site:Site=JSON.parse(row.content)
    const review=createHmac('sha256',reviewKey).update(JSON.stringify(['restore',user.id,version,source,id])).update(row.content).digest('hex')
    return {site,review,...reviewReplacement(user,site)}
  }
  function replace(user:User,site:Site,expected:number,source:DraftCopy['source'],verify:()=>void) {
    requirePermission(user,'admin')
    verify()
    const saved=saveChange(user,{site,version:expected},false,verify,false,source)
    check(!(saved instanceof Promise) && saved.copyId!==undefined,'The replacement could not be confirmed.',500)
    return {version:saved.version,copyId:saved.copyId}
  }
  function restore(user:User,source:'release'|'recovery',id:number,input:{version?:unknown,review?:unknown},verify:()=>void) {
    requirePermission(user,'admin')
    const message='Review the current draft and the selected version again before replacing.'
    check(input.version===version && typeof input.review==='string',message,409)
    const proposed=reviewRestore(user,source,id)
    check(proposed.review===input.review,message,409)
    return replace(user,proposed.site,version,source,verify)
  }
  function replaceImport(user:User,site:Site,expected:number,verify:()=>void) {
    return replace(user,site,expected,'import',verify)
  }
  function addProtection(hash:string) {
    const id=randomUUID()
    db.prepare('INSERT INTO protections VALUES (?,?)').run(id,hash)
    return id
  }
  return {state,save,publish,reviewPublication,reviewEntryPaths,checkBlocks,release,reviewReplacement,reviewRestore,draftCopies,restore,replaceImport,
    releaseHistory,packageHistory,styleHistory,revisions,addProtection,refresh,retryRelease,diagnostics,reviewPlugin,retirePlugin,removePlugin,
    nextSlug:(title:string)=>nextSlug(draft,title),
    movedPath(path:string){const id=moved.get(path);return id && published?.paths?.get(id)},
    editing(id:string){return {page:draft.pages.find(p=>p.id===id) || draft.templates?.find(t=>t.id===id),version}},
    protection:(id:string)=>select(db,'SELECT hash FROM protections WHERE id=?',{hash:'text'}).get(id)?.hash,
    published(){if(nextRefresh && Date.now()>=nextRefresh) refresh();return published},
    ready(){return !live || !!published},
    liveIdentity(){return {name:live?.name,language:live?.settings?.language}},
    close(){clearTimeout(timer)}}
}
