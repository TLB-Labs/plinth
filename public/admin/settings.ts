import type {Site,Term,Taxonomy,ContentType} from '../../types/content.ts'
import type {EditorState,Commit} from '../../types/admin.ts'
import type {Block} from '../../types/blocks.ts'
import type {Font,StyleHistory} from '../../types/design.ts'
import {fontChoices,mountFonts} from '../design/fonts.ts'
import {api} from '../content/entry.ts'
import {adminLanguage} from './admin-i18n.ts'
import {tr} from './settings-i18n.ts'
import {designControls} from '../design/design-controls.ts'
import {dt,designError} from '../design/design-i18n.ts'
import {privacySettings,bindPrivacySettings} from './privacy.ts'
import {bindPageCounts} from './page-counts.ts'
import {bindConsentSettings,consentSettings} from './consent-settings.ts'
import {assigned,renameTerm,taxonomyFor,termBase,termsFor,validTaxonomySlug} from '../content/taxonomies.ts'
import {escape as esc, themeCSS, mediaURL} from '../site/render.ts'
import {fonts as fontOptions,resolveExtensions} from '../extensions/extensions.ts'
import {pluginScreen,themeTools} from '../extensions/package-ui.ts'
import {dateLabel, permalink, relink, slugify, nextSlug, slugs, walkBlocks, isPublic, postFormats} from '../site/content.ts'
import {id} from '../blocks/model.ts'
import {pickMedia} from '../media/media.ts'
import {heading, icon, action, empty, input, flag, select, option, link, modal, notify, include, required, formValues, errorMessage} from './manage-ui.ts'

const card=(title:string,body:string,extra='')=>'<section class="m-card setting-card"><div class="m-panel-header"><h2>'+esc(title)+'</h2>'+extra+'</div><div class="setting-body">'+body+'</div></section>'
const row=(title:string,description:string,buttons='')=>'<div class="setting-row"><div><strong>'+esc(title)+'</strong><small>'+esc(description)+'</small></div><div class="m-row">'+buttons+'</div></div>'
const primary=()=>'<button class="mb primary">'+esc(tr('Save changes'))+'</button>'
const hint=(key:string)=>'<small>'+esc(tr(key))+'</small>'
const guard=(handler:(e:Event)=>unknown)=>async (e:Event)=>{try{await handler(e)}catch(err){notify(err,true)}}
const field=(name:string,label:string,value?:string,rows=3)=>'<label>'+esc(label)+'<textarea name="'+name+'" rows="'+rows+'">'+esc(value)+'</textarea></label>'
const group=(children:string)=>'<div class="setting-grid">'+children+'</div>'
function terms(root:HTMLElement,{site,user}:Pick<EditorState,'site'|'user'>,commit:Commit) {
  let hash=''
  try {hash=decodeURIComponent(location.hash.slice(1))} catch {}
  const group=taxonomyFor(site,hash)
  const key=group?.slug || (hash==='tags'?'tags':'categories')
  const plural=group?.name || (key==='tags'?'Tags':'Categories')
  const singular=group?.singular || (key==='tags'?'tag':'category')
  const items=termsFor(site,key)
  const tabs=[['categories','Categories'],['tags','Tags'],...(site.taxonomies||[]).map(t=>[t.slug,t.name])]
  function edit(term?:Term) {
    const parent=key==='categories'||group?.hierarchical?select('parent','Parent '+singular,term?.parent,[['','None'],...items.filter(t=>t!==term).map(t=>[t.slug,t.name])]):''
    modal((term?'Edit ':'New ')+singular,input('name','Name',term?.name,'required maxlength="150"')+
      input('slug','URL slug',term?.slug,'placeholder="Generated from name"')+parent+field('description','Description',term?.description),'Save',async values=>{
        const next=structuredClone(site)
        const name=values.name.trim()
        const slug=values.slug.trim() || slugify(name)
        if(key==='categories' && term && term.slug===site.settings?.defaultCategory && term.slug!==slug && user.role!=='administrator') throw Error('An administrator can change the default category URL under Settings → Writing.')
        if(!name || !slugs.test(slug) || items.some(t=>t!==term && t.slug===slug)) throw Error('Choose a name and unique URL slug.')
        const result={name,slug,description:values.description.trim(),parent:values.parent||''}
        const collection=key==='categories'||key==='tags'?(next[key]??=[]):taxonomyFor(next,key)!.terms
        if(!term) {
          collection.push(result)
        } else {
          collection[items.indexOf(term)]=result
          renameTerm(next,key,term.slug,slug)
          relink(next,site)
        }
        await commit(next)
      })
  }
  function remove(term:Term) {
    if(key==='categories' && term.slug===site.settings?.defaultCategory) return notify('Change the default category under Settings → Writing before deleting it.',true)
    modal('Delete '+term.name+'?','<p>This removes the '+esc(singular)+' from all entries. The entries stay in the draft.</p>','Delete',async()=>{
      const next=structuredClone(site)
      termsFor(next,key).splice(items.indexOf(term),1)
      renameTerm(next,key,term.slug,'')
      relink(next,site)
      await commit(next)
    },{danger:true})
  }
  root.innerHTML=heading('Categories & tags',(user.role==='administrator'?link('/admin/settings#content-types','Manage taxonomies','settings'):'')+action('add-term','New '+singular,'plus','primary'))+
    '<div class="m-filters">'+tabs.map(([value,label])=>'<button data-do="open-terms:'+value+'" aria-pressed="'+(value===key)+'">'+esc(label)+'</button>').join('')+'</div>'+
    '<section class="m-card">'+(items.length?items.map(t=>{
      const count=site.pages.filter(p=>!p.trashedAt && assigned(p,key).includes(t.slug)).length
      return row(t.name,termBase(key)+t.slug+(key==='categories' && t.slug===site.settings?.defaultCategory?' · Default':'')+(t.parent?' · Parent '+t.parent:'')+' · '+count+(count===1?' entry':' entries'),
        action('edit-term:'+t.slug,'Edit '+t.name,'pencil','icon-only flat')+action('remove-term:'+t.slug,'Delete '+t.name,'trash-2','icon-only flat red'))
    }).join(''):empty('No '+plural.toLowerCase()+' yet','Use '+plural.toLowerCase()+' to group content and create browsable archives.',action('add-term','New '+singular,'plus'),'tags'))+'</section>'
  root.onclick=e=>{
    if(!(e.target instanceof Element)) return
    const [doThis,slug]=e.target.closest<HTMLElement>('[data-do]')?.dataset.do?.split(':') || []
    const term=items.find(t=>t.slug===slug)
    if(doThis==='add-term' || doThis==='edit-term') edit(term)
    if(doThis==='remove-term' && term) remove(term)
    if(doThis==='open-terms') {
      history.replaceState(null,'','#'+slug)
      terms(root,{site,user},commit)
    }
  }
}
function taxonomyDialog(site:Site,commit:Commit,existing?:Taxonomy) {
  const kinds=[['post',tr('Posts')],['page',tr('Pages')],...(site.types||[]).map(t=>[t.slug,t.name])]
  modal(existing?tr('Edit taxonomy'):tr('New taxonomy'),
    group(input('singular',tr('Singular name'),existing?.singular,'required maxlength="80" placeholder="'+esc(tr('Genre'))+'"')+
      input('name',tr('Plural name'),existing?.name,'required maxlength="80" placeholder="'+esc(tr('Genres'))+'"'))+
    input('slug',tr('URL prefix'),existing?.slug,existing?'readonly':'maxlength="60" placeholder="genre"')+
    '<strong>'+esc(tr('Use with'))+'</strong>'+group(kinds.map(([key,label])=>flag('type-'+key,label,(existing?.types||['post']).includes(key))).join(''))+
    flag('hierarchical',tr('Allow parent terms'),existing?.hierarchical)+
    hint('Assign terms in entry settings. Each term has an archive under /taxonomy/.'),tr('Save taxonomy'),async values=>{
      const slug=existing?.slug || values.slug.trim() || slugify(values.singular)
      if(!validTaxonomySlug(slug) || !existing && taxonomyFor(site,slug)) throw Error(tr('Choose a unique URL prefix using letters, numbers and hyphens.'))
      const types=kinds.filter(([key])=>values['type-'+key]).map(([key])=>key)
      if(!types.length) throw Error(tr('Select at least one content type.'))
      const result={slug,types,hierarchical:!!values.hierarchical,name:values.name.trim(),singular:values.singular.trim(),terms:existing?.terms||[]}
      if(!result.hierarchical && result.terms.some(t=>t.parent)) throw Error(tr('Remove parent relationships first.'))
      const next=structuredClone(site)
      for(const page of next.pages) if(page.terms?.[slug] && !types.includes(page.type)) {
        if(page.terms[slug].length) throw Error(tr('Remove assigned terms from this content type first.'))
        delete page.terms[slug]
      }
      if(existing) next.taxonomies![site.taxonomies!.indexOf(existing)]=result
      else (next.taxonomies??=[]).push(result)
      await commit(next,{message:tr('Taxonomy saved')})
    })
}
function typeDialog(site:Site,commit:Commit,existing?:ContentType) {
  modal(existing?tr('Edit content type'):tr('New content type'),
    group(input('singular',tr('Singular name'),existing?.singular,'placeholder="'+esc(tr('Project'))+'" required')+input('name',tr('Plural name'),existing?.name,'placeholder="'+esc(tr('Projects'))+'" required'))+
    input('slug',tr('URL prefix'),existing?.slug,existing?'readonly':'placeholder="projects"')+
    input('fields',tr('Custom fields'),existing?.fields?.join(', '),'placeholder="client, location, year"')+hint('Use commas to separate field names. The builder can display each field in a Custom field block.'),
    tr('Save type'),async values=>{
      const slug=existing?.slug || values.slug.trim() || slugify(values.name)
      if(!slugs.test(slug) || site.types?.some(t=>t.slug===slug && t!==existing)) throw Error(tr('Choose a unique URL prefix.'))
      const fields=[...new Set(values.fields.split(',').map(t=>t.trim()).filter(Boolean))]
      if(!fields.every(key=>/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key))) throw Error(tr('Use simple field names beginning with a letter.'))
      const result={slug,name:values.name.trim(),singular:values.singular.trim(),fields}
      const types=existing?site.types!.map(t=>t===existing?result:t):[...(site.types||[]),result]
      await commit({...site,types},{message:tr('Content type saved')})
    })
}
function settings(root:HTMLElement,{site,mailEnabled,user,pingbacks}:Pick<EditorState,'site'|'mailEnabled'|'user'|'pingbacks'>,commit:Commit) {
  const s=site.settings || {}, discussion=s.discussion || {}, zone=s.timezone||'UTC'
  const nav=['General','Writing','Reading','Discussion','Permalinks','Privacy','Content types']
  const index=Math.max(0,nav.findIndex(tab=>slugify(tab)===location.hash.slice(1)))
  const active=nav[index]
  const tabs='<div class="m-filters">'+nav.map(name=>'<button data-tab="'+slugify(name)+'" aria-pressed="'+(active===name)+'">'+esc(tr(name))+'</button>').join('')+'</div>'
  let content=''
  const pictures={logo:s.logo||'',icon:s.icon||''}
  function imageField(key:'logo'|'icon',label:string) {
    const src=mediaURL(pictures[key])
    return '<div data-picture="'+key+'"><strong>'+esc(label)+'</strong><div class="m-row">'+(src?'<img src="'+src+'" alt="">':'')+action('choose:'+key,src?tr('Replace'):tr('Choose image'),'image')+(src?action('clear:'+key,tr('Remove'),'x','icon-only flat'):'')+'</div></div>'
  }
  if(active==='General') {
    const zones=[...new Set(['UTC','Europe/London',zone,...(Intl.supportedValuesOf?.('timeZone')||[])])]
    const weekday=new Intl.DateTimeFormat(adminLanguage(),{weekday:'long',timeZone:'UTC'})
    const weekdays=Array.from({length:7},(_,day)=>[String(day),weekday.format(Date.UTC(2023,0,1+day))])
    const formats=(['short','medium','long','full'] as const).map(value=>[value,dateLabel({...site,settings:{...s,dateStyle:value}},new Date())])
    content=card(tr('Site identity'),input('name',tr('Site name'),site.name,'required maxlength="120"')+input('tagline',tr('Tagline'),s.tagline)+
      group(imageField('logo',tr('Site logo'))+imageField('icon',tr('Browser icon')))+
      input('url',tr('Public URL'),s.url,'type="url" placeholder="'+esc(location.origin)+'"')+
      hint('Used in canonical links, feeds and the sitemap. Leave blank for this local address.'))+
      card(tr('Search identity'),group(select('publisherType',tr('Publisher type'),s.publisherType||'Organization',[['Organization',tr('Organisation')],['Person',tr('Person')]])+
        input('publisherName',tr('Publisher name'),s.publisherName,'maxlength="120" placeholder="'+esc(site.name)+'"'))+
        hint('Structured data uses the site name unless you specify a publisher. Your site logo represents the organisation.'))+
      card(tr('Language and time'),group(input('language',tr('Language code'),s.language || 'en-GB','required placeholder="en-GB" list="site-languages"')+select('timezone',tr('Time zone'),zone,zones.map(t=>[t,t])))+
        '<datalist id="site-languages"><option value="en-GB">English</option><option value="fr-FR">Français</option><option value="es-ES">Español</option><option value="de-DE">Deutsch</option></datalist>'+
        hint('Choose a language for reader controls and dates. Other valid locale codes use English labels and local date formats. Your content stays as written.')+
        group(select('dateStyle',tr('Date format'),s.dateStyle||'medium',formats)+select('clock',tr('Time format'),s.clock||'short',[['short',tr('Hours and minutes')],['medium',tr('Include seconds')]]))+
        select('weekStarts',tr('Week starts on'),String(s.weekStarts??1),weekdays)+
        flag('rtl',tr('Use a right-to-left layout on the public site'),s.rtl))+
      card(tr('Membership'),flag('registration',tr('Allow visitors to register as subscribers'),s.registration)+
        hint('Requires an owner account. Publish your site to update registration on the sign-in page.'))+
      (mailEnabled?card(tr('Email notifications'),flag('notifySignups',tr('Email the owner when a subscriber registers'),s.notifySignups)+
        flag('notifyModeration',tr('Email the owner when a comment needs review'),s.notifyModeration)+
        (site.plugins.includes('PlinthForms')?flag('notifyForms',tr('Email the owner when Plinth Forms receives a response'),s.notifyForms):'')+
        flag('notifyNotes',tr('Email eligible authors about new notes and editors when mentioned'),s.notifyNotes)+
        hint('Publish the site to apply these preferences. Owner notices omit personal details and are limited to one per type every five minutes.')):'')
  } else if(active==='Privacy') {
    content=privacySettings(site)+card(tr('Cookie consent'),consentSettings(s.consent))+card(tr('Page views'),
      flag('pageCounts',tr('Count views of public pages'),s.pageCounts)+
      hint('Plinth keeps daily totals by public path for 30 UTC days on this server. No cookies or visitor identifiers. Repeat requests and bots can count.')+
      hint('Save and publish the site to start or stop counting. Existing totals expire as usual when counting is off.')+
      '<div data-page-counts></div>')
  } else if(active==='Writing') {
    content=card(tr('New posts'),group(select('defaultCategory',tr('Default category'),s.defaultCategory||'',[['',tr('No default')],...(site.categories||[]).map(t=>[t.slug,t.name])])+
      select('defaultFormat',tr('Default post format'),s.defaultFormat||'standard',postFormats.map(([key,label])=>[key,tr(label)])))+
      hint('New posts start with these choices. A post that loses its last category receives the current default. Existing formats stay as they are.')+
      link('/admin/terms',tr('Manage categories'),'tags'))+
      card(tr('Post layouts'),hint('Assign a design to a post format in Site templates. Choose a format under Details when editing a post.')+
        link('/admin/templates',tr('Site templates'),'layout-template'))+
      card(tr('Remote publishing'),flag('xmlRpc',tr('Allow publishing clients to use XML-RPC'),s.xmlRpc)+
        '<code>'+esc(location.origin+'/xmlrpc.php')+'</code>'+
        flag('wpRestEditing',tr('Allow clients to edit posts and pages with the WordPress REST API'),s.wpRestEditing)+
        flag('wpRestTerms',tr('Allow clients to edit categories and tags with the WordPress REST API'),s.wpRestTerms)+
        '<code>'+esc(location.origin+'/wp-json/wp/v2/')+'</code>'+
        hint('Publish the site to apply this change. Use an account email and a separate application password for each client.')+
        link('/admin/people#profile',tr('Application passwords'),'key-round'))+
      card(tr('Post by email'),flag('postByEmail',tr('Accept email drafts from a trusted mail system'),s.postByEmail)+
        hint('Publish the site to apply this change. Configure the mail delivery command with an application password. Messages become posts in review. Attachments are skipped.')+
        '<code>'+esc(location.origin+'/api/v1/mail')+'</code>'+
        link('/admin/posts?status=In%20review',tr('Review posts'),'inbox'))
  } else if(active==='Reading') {
    const pages=site.pages.filter(p=>p.type==='page' && isPublic(p)).map(p=>[p.id,p.title])
    content=card(tr('Home page'),select('homeMode',tr('Your home page shows'),s.homeMode||'static',[['static',tr('A static page')],['latest',tr('Your latest posts')]])+
      '<div data-static>'+group(select('home',tr('Front page'),site.pages[0].id,pages)+
        select('postsPageId',tr('Posts page'),s.postsPageId||'',[['',tr('Use the archive only')],...pages]))+'</div>'+
      '<small data-reading-help></small>'+link('/admin/templates',tr('Design the posts page'),'layout-template'))+
      card(tr('Archives and syndication'),group(input('postsPerPage',tr('Entries per archive page'),s.postsPerPage||10,'type="number" min="1" max="100" required')+
        input('feedSize',tr('Entries in the RSS feed'),s.feedSize||20,'type="number" min="1" max="100" required'))+
        flag('fullFeed',tr('Include full text in feeds'),s.fullFeed)+
        flag('discourageSearch',tr('Discourage search engines from indexing this site'),s.discourageSearch)+
        hint('Search engine visibility is a preference. Use private or password-protected entries for restricted content.'))
  } else if(active==='Discussion') {
    content=card(tr('Default comment settings'),flag('posts',tr('Allow comments on posts'),discussion.posts!==false)+flag('pages',tr('Allow comments on pages'),discussion.pages===true)+
      hint('Individual entries can override these defaults under Publishing. Publish the site to apply discussion settings.')+
      flag('loginRequired',tr('Require readers to sign in'),discussion.loginRequired)+
      flag('requireName',tr('Require a name from guests'),discussion.requireName!==false)+
      flag('requireEmail',tr('Require a private email address from guests'),discussion.requireEmail!==false)+
      flag('trackbacks',tr('Accept incoming Trackbacks'),discussion.trackbacks===true)+
      hint('Other blogs can send unverified excerpts to the entry URL followed by /trackback/. Each requires review. Requiring sign-in disables Trackbacks.'))+
      card(tr('Pingbacks'),flag('pingbacks',tr('Verify incoming links and hold them for review'),discussion.pingbacks===true)+
        flag('notifyLinks',tr('Notify linked blogs when publishing'),discussion.notifyLinks===true)+
        hint('Only approved sites can exchange pingbacks. Incoming links require open guest comments. Publishing sends the public link and its destination.')+
        (pingbacks?'<small>'+esc(tr('Approved sites'))+'</small><ul>'+pingbacks.peers.map(peer=>'<li style="overflow-wrap:anywhere">'+esc(peer)+'</li>').join('')+
          '</ul><small>'+esc(tr('Since restart · {accepted} received by peers · {queued} queued · {failed} failed · {skipped} skipped',{accepted:pingbacks.accepted,queued:pingbacks.queued,failed:pingbacks.failed,skipped:pingbacks.skipped}))+'</small>':
          hint('Inactive until the host sets PLINTH_ORIGIN and PLINTH_PINGBACK_ORIGINS.')))+
      card(tr('Conversation'),group(input('threadDepth',tr('Thread levels'),discussion.threadDepth??2,'type="number" min="1" max="10" required')+
        input('perPage',tr('Comments per page'),discussion.perPage??20,'type="number" min="1" max="100" required'))+
        hint('Choose 1 to turn off replies, or allow up to 10 levels. Existing replies stay visible.')+
        select('order',tr('Top-level comment order'),discussion.order || 'newest',[['newest',tr('Newest first')],['oldest',tr('Oldest first')]])+
        input('closeAfterDays',tr('Close comments after this many days'),discussion.closeAfterDays||0,'type="number" min="0" max="3650" required')+
        hint('Set to 0 to keep discussions open. Existing comments stay visible.'))+
      card(tr('Moderation'),flag('moderate',tr('Review new comments before publication'),discussion.moderate!==false)+
        flag('approveReturning',tr('Automatically approve returning readers with an approved comment'),discussion.approveReturning)+
        hint('Guests must opt in to a 90-day browser cookie and use the same private email address.')+
        input('maxLinks',tr('Review comments with this many links or more'),discussion.maxLinks??0,'type="number" min="0" max="100" required')+
        hint('Set to 0 to ignore link count. These rules also apply to returning readers.')+
        field('moderationKeywords',tr('Send matches to the review queue'),discussion.moderationKeywords)+
        field('blockedKeywords',tr('Move matches directly to Trash'),discussion.blockedKeywords)+
        hint('Enter one word or phrase per line. Matches include partial words in the name, email or comment. Trash takes priority.')+
        link('/admin/comments',tr('Moderate comments'),'messages-square'))
  } else if(active==='Permalinks') {
    const structures=[['/:slug',tr('Post name')],['/:year/:month/:slug',tr('Month and name')],['/:year/:month/:day/:slug',tr('Day and name')],['/:category/:slug',tr('Category and name')],['/posts/:id',tr('Post ID')]]
    const current=s.permalink||'/:slug'
    content=card(tr('Post URLs'),select('structure',tr('URL format'),structures.some(([v])=>v===current)?current:'custom',[...structures,['custom',tr('Custom')]])+
      input('permalink',tr('Structure'),current,'required')+hint('Supported tokens include /:year, /:month, /:day, /:author, /:category, /:id and /:slug. Include a slug or ID in the path. Internal links will be updated.')+'<div class="m-example"></div>')+
      card(tr('Random posts'),flag('allowRandom',tr('Let readers discover a random public post'),s.allowRandom!==false)+
        input('randomBase',tr('Random URL base'),s.randomBase||'random','required maxlength="60"')+
        hint('Use /random on the home page or append it to an archive, such as /category/news/random. An existing page at that URL takes priority.'))
  } else {
    content=card(tr('Custom content types'),(site.types||[]).map(t=>row(t.name,'/'+t.slug+'/ · '+tr('{count} custom fields',{count:t.fields?.length || 0}),action('edit-type:'+t.slug,tr('Edit'),'pencil')+action('delete-type:'+t.slug,tr('Delete'),'trash-2','flat red'))).join('')+
      hint('Create collections such as projects, properties or books. Each has a dashboard list, entry fields, individual URLs and an archive.'),action('add-type',tr('New type'),'plus','primary'))+
      card(tr('Custom taxonomies'),(site.taxonomies||[]).map(t=>row(t.name,'/taxonomy/'+t.slug+'/ · '+tr('{count} terms',{count:t.terms.length}),
        link('/admin/terms#'+t.slug,tr('Terms'),'tags')+action('edit-taxonomy:'+t.slug,tr('Edit'),'pencil')+action('delete-taxonomy:'+t.slug,tr('Delete'),'trash-2','flat red'))).join('')+
        hint('Organize entries by topic, location or any other grouping. A taxonomy can belong to more than one content type.'),action('add-taxonomy',tr('New taxonomy'),'plus','primary'))
  }
  root.innerHTML=heading(tr('Settings'))+tabs+'<form id="site-settings" class="m-form setting-stack">'+content+(active==='Content types'?'':'<div class="m-row">'+primary()+hint('Publish the site to apply changes to live pages.')+'</div>')+'</form>'
  root.querySelector('[data-tab][aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  const form=required<HTMLFormElement>(root,'form')
  const readConsent=active==='Privacy'?bindConsentSettings(form,s.consent):undefined
  if(active==='Privacy') {
    bindPrivacySettings(form,site,commit,user)
    void bindPageCounts(form)
  }
  if(active==='Reading') {
    const [homeMode,home,postsPageId]=['homeMode','home','postsPageId'].map(name=>required<HTMLSelectElement>(form,'[name='+name+']'))
    const display=()=>{
      const latest=homeMode.value==='latest'
      required(form,'[data-static]').hidden=latest
      for(const option of postsPageId.options) option.disabled=option.value===home.value
      if(postsPageId.value===home.value) postsPageId.value=''
      required(form,'[data-reading-help]').textContent=latest?
        tr('Latest posts will replace the home page at /. The existing design stays saved and returns when you choose a static page.'):
        tr('Changing the front page gives its predecessor a new URL. A posts page displays the latest posts in place of its saved content.')
    }
    homeMode.onchange=home.onchange=display
    display()
  }
  if(active==='Permalinks') {
    const structure=required<HTMLSelectElement>(form,'[name=structure]'),path=required<HTMLInputElement>(form,'[name=permalink]')
    const example=()=>{
      const sample=site.pages.find(p=>p.type==='post') || {type:'post',id:'42',slug:'welcome',title:'Welcome',children:[],createdAt:new Date().toISOString()}
      required(form,'.m-example').textContent=(s.url||location.origin)+permalink({...site,settings:{...s,permalink:path.value}},sample)
    }
    structure.onchange=()=>{
      if(structure.value!=='custom') path.value=structure.value
      example()
    }
    path.oninput=()=>{structure.value='custom';example()}
    example()
  }
  root.onclick=guard(async e=>{
    if(!(e.target instanceof Element)) return
    const button=e.target.closest('button')
    if(!button) return
    if(button.dataset.tab) {
      history.replaceState(null,'','#'+button.dataset.tab)
      settings(root,{site,mailEnabled,user,pingbacks},commit)
    }
    const [command,key]=button.dataset.do?.split(':')||[]
    if((command==='choose'||command==='clear') && (key==='icon'||key==='logo')) {
      if(command==='choose') {
        const item=await pickMedia()
        if(!item) return
        pictures[key]=item.src
      } else pictures[key]=''
      required(form,'[data-picture="'+key+'"]').outerHTML=imageField(key,key==='logo'?tr('Site logo'):tr('Browser icon'))
    }
    const t=site.types?.find(t=>t.slug===key)
    const group=taxonomyFor(site,key)
    if(command==='add-taxonomy'||command==='edit-taxonomy') taxonomyDialog(site,commit,group)
    if(command==='delete-taxonomy' && group) {
      if(group.terms.length) throw Error(tr('Remove all terms in this taxonomy first.'))
      let used=site.templates?.some(t=>t.slug==='taxonomy-'+key)
      for(const root of [...site.pages,...(site.patterns||[]),...(site.templates||[])]) walkBlocks(root,b=>{if(b.taxonomy===key) used=true})
      if(used) throw Error(tr('Remove this taxonomy from blocks and templates first.'))
      modal(tr('Delete {name}?',{name:group.name}),'<p>'+esc(tr('This removes the empty taxonomy from the draft.'))+'</p>',tr('Delete'),()=>{
        const next=structuredClone(site)
        next.taxonomies=next.taxonomies?.filter(item=>item.slug!==key)
        for(const page of next.pages) if(page.terms) delete page.terms[key]
        return commit(next)
      },{danger:true})
    }
    if(command==='add-type' || command==='edit-type') typeDialog(site,commit,t)
    if(command==='delete-type' && t) {
      if(site.taxonomies?.some(t=>t.types.includes(key))) throw Error(tr('Remove this content type from custom taxonomies first.'))
      if(site.pages.some(p=>p.type===key)) throw Error(tr('Move or delete all entries of this type first, including trashed entries.'))
      modal(tr('Delete {name}?',{name:t.name}),'<p>'+esc(tr('The content type and its field definitions will be removed.'))+'</p>',tr('Delete'),()=>commit({...site,types:site.types?.filter(item=>item!==t)}),{danger:true})
    }
  })
  form.onsubmit=guard(async e=>{
    e.preventDefault()
    const values=formValues(form)
    const next=structuredClone(site)
    next.settings??={}
    if(active==='General') {
      next.name=values.name.trim()
      next.settings.publisherType=values.publisherType==='Person'?'Person':'Organization'
      next.settings.publisherName=values.publisherName.trim()
      if(mailEnabled) {
        Object.assign(next.settings,{notifySignups:!!values.notifySignups,notifyModeration:!!values.notifyModeration,notifyNotes:!!values.notifyNotes})
        if(site.plugins.includes('PlinthForms')) next.settings.notifyForms=!!values.notifyForms
      }
      const url=values.url.trim().replace(/\/$/,'')
      Object.assign(next.settings,{tagline:values.tagline.trim(),url,language:values.language,timezone:values.timezone,dateStyle:values.dateStyle,clock:values.clock,weekStarts:+values.weekStarts,rtl:!!values.rtl,registration:!!values.registration,...pictures})
    } else if(active==='Privacy') {
      next.settings.privacyPageId=values.privacyPageId||''
      next.settings.pageCounts=!!values.pageCounts
      const consent=readConsent?.()
      if(consent) next.settings.consent=consent
    } else if(active==='Writing') {
      next.settings.defaultCategory=values.defaultCategory
      next.settings.defaultFormat=values.defaultFormat
      next.settings.xmlRpc=!!values.xmlRpc
      next.settings.wpRestEditing=!!values.wpRestEditing
      next.settings.wpRestTerms=!!values.wpRestTerms
      next.settings.postByEmail=!!values.postByEmail
    } else if(active==='Reading') {
      Object.assign(next.settings,{homeMode:values.homeMode,postsPageId:values.homeMode==='latest'?'':values.postsPageId,
        postsPerPage:+values.postsPerPage,feedSize:+values.feedSize,fullFeed:!!values.fullFeed,discourageSearch:!!values.discourageSearch})
      if(values.homeMode==='static' && values.home!==site.pages[0].id) {
        const [home]=next.pages.splice(next.pages.findIndex(p=>p.id===values.home),1)
        next.pages[0].slug=nextSlug(next,next.pages[0].title)
        home.slug=''
        home.parentId=''
        next.pages.unshift(home)
      }
    } else if(active==='Discussion') next.settings.discussion={
      posts:!!values.posts,pages:!!values.pages,loginRequired:!!values.loginRequired,requireName:!!values.requireName,requireEmail:!!values.requireEmail,
      threadDepth:+values.threadDepth,perPage:+values.perPage,order:values.order,closeAfterDays:+values.closeAfterDays,
      moderate:!!values.moderate,approveReturning:!!values.approveReturning,maxLinks:+values.maxLinks,trackbacks:!!values.trackbacks,
      pingbacks:!!values.pingbacks,notifyLinks:!!values.notifyLinks,
      moderationKeywords:values.moderationKeywords.trim(),blockedKeywords:values.blockedKeywords.trim()
    }
    else if(active==='Permalinks') Object.assign(next.settings,{permalink:values.permalink.trim().replace(/\/$/,''),
      allowRandom:!!values.allowRandom,randomBase:values.randomBase.trim()})
    else return
    relink(next,site)
    await commit(next,{message:tr('Settings saved to draft')})
  })
}
export async function settingsScreen(root:HTMLElement,route:string,current:EditorState,commit:Commit) {
  include('settings')
  if(route==='terms') return terms(root,current,commit)
  if(route==='settings') return settings(root,current,commit)
  if(route==='navigation') return navigation(root,current,commit)
  current.catalog=await api('package-catalog')
  if(route==='plugins') return pluginScreen(root,current,commit)
  return appearance(root,current,commit)
}

async function navigation(root:HTMLElement,{site}:EditorState,commit:Commit) {
  include('navigation')
  const {mt,outline,moveBranch,removeLink,editLink,menuRows,menuControls}=await import('../content/menu-editor.ts')
  const next=structuredClone(site)
  next.menus??=[]
  let menu=next.menus!.find(m=>m.id===location.hash.slice(1)) || next.menus![0]
  if(!menu) {
    let source:Block|undefined
    walkBlocks(site.pages[0],b=>{if(!source && b.type==='nav') source=b})
    menu={id:id(),name:mt('Main navigation'),items:(source?.children||[]).filter(b=>b.type==='link').map(b=>({id:id(),text:b.text || '',url:b.url || '',external:!!b.external}))}
    next.menus!.push(menu)
    next.primaryMenu=menu.id
  }
  let rows:ReturnType<typeof outline>
  function draw(focusId?:string) {
    rows=outline(menu?.items || [])
    const chosen=menu && next.primaryMenu===menu.id
    const items=menuRows(rows)
    root.innerHTML=heading(mt('Navigation'),action('new-menu',mt('New menu'),'plus'))+
      '<div class="m-filters menu-tabs">'+next.menus!.map(m=>'<button data-do="switch:'+m.id+'" title="'+esc(m.name)+'" aria-pressed="'+(m===menu)+'">'+esc(m.name)+'</button>').join('')+'</div>'+
      '<div class="setting-stack"><div class="m-columns menu-columns">'+
      (menu?card(menu.name,'<small id="menu-help">'+esc(mt('Drag to a row’s center to nest it, or to its edges to reorder. Focus a grip and use the arrow keys to move the entire branch. Up to six levels.'))+'</small>'+
        (items?'<ol id="menu-items">'+items+'</ol>':'<p>'+esc(mt('Add links to start building a menu.'))+'</p>')+
        '<div class="m-row">'+action('add:entry',mt('Add entry'),'file-plus')+action('add:archive',mt('Archive'),'tags')+
          action('add:search',mt('Search'),'search')+action('add:custom',mt('Custom link'),'link')+'</div>',action('name',mt('Rename'),'pencil','flat'))+
        card(mt('Placement'),'<div class="m-form">'+flag('primary',mt('Use for primary navigation'),chosen)+'<small>'+esc(mt('Navigation blocks follow the site default unless you select another menu or local links in the builder.'))+'</small>'+
          flag('showSearch',mt('Include a search form'),!!menu.showSearch)+
          select('collapse',mt('Show menu button'),menu.collapse || 'phone',[['phone',mt('On phones · up to 580 px')],['tablet',mt('On tablets · up to 900 px')],['always',mt('Always')],['never',mt('Never')]])+
          '<small>'+esc(mt('Links to unavailable entries and their branches stay hidden from visitors.'))+'</small>'+
          action('remove-menu',mt('Remove menu'),'trash-2','red')+'</div>'):'')+
      '</div><div class="m-row">'+action('save-menu',mt('Save menus'),'check','primary')+'<small>'+esc(mt('Changes take effect on the next site release.'))+'</small></div></div>'
    const tabs=required(root,'.menu-tabs'),active=tabs.querySelector<HTMLElement>('[aria-pressed=true]')
    if(active && tabs.scrollWidth>tabs.clientWidth) tabs.scrollLeft=active.offsetLeft-tabs.offsetLeft-(tabs.clientWidth-active.offsetWidth)/2
    const toggle=root.querySelector<HTMLInputElement>('input[name=primary]')
    if(toggle) toggle.onchange=()=>next.primaryMenu=toggle.checked?menu.id:''
    const showSearch=root.querySelector<HTMLInputElement>('input[name=showSearch]')
    if(showSearch) showSearch.onchange=()=>menu.showSearch=showSearch.checked
    const collapse=root.querySelector<HTMLSelectElement>('select[name=collapse]')
    if(collapse) collapse.onchange=()=>menu.collapse=collapse.value
    const list=root.querySelector<HTMLElement>('#menu-items')
    if(list) menuControls(list,rows,move)
    if(focusId && list) {
      const index=rows.findIndex(row=>row.item.id===focusId)
      requestAnimationFrame(()=>list.querySelector<HTMLElement>('[data-row="'+index+'"] .nav-grip')?.focus())
    }
  }
  function move(index:number,command:string,target?:number) {
    const result=moveBranch(rows,index,command,target)
    if(!result) return notify(mt('Choose a different position within six levels.'),true)
    const item=rows[index].item
    menu.items=result
    draw(item.id)
    const row=rows.find(r=>r.item.id===item.id)!
    notify(mt('{name} moved to position {position}, level {level}',{name:item.text,position:row.index+1,level:row.depth+1}))
  }
  root.onclick=guard(async e=>{
    if(!(e.target instanceof Element)) return
    const [command,key]=e.target.closest<HTMLElement>('[data-do]')?.dataset.do?.split(':') || []
    if(!command) return
    const i=Number(key)
    switch(command) {
      case 'switch':
        menu=next.menus!.find(m=>m.id===key)!
        draw()
        root.querySelector<HTMLElement>('.menu-tabs [aria-pressed=true]')?.focus()
        break
      case 'new-menu':case 'name':
        modal(mt(command==='name'?'Rename menu':'New menu'),input('name',mt('Menu name'),command==='name'?menu.name:'','required maxlength="100"'),mt('Save'),({name})=>{
          if(!name.trim()) throw Error(mt('Enter a menu name.'))
          if(command==='new-menu') {
            menu={id:id(),name:name.trim(),items:[]}
            next.menus!.push(menu)
          } else menu.name=name.trim()
          draw()
        })
        break
      case 'remove-menu':
        modal(mt('Remove {name}?',{name:menu.name}),'<p>'+esc(mt('Blocks using it will return to their local links when you save the menus.'))+'</p>',mt('Remove'),()=>{
          if(next.primaryMenu===menu.id) next.primaryMenu=''
          for(const p of [...next.pages,...(next.templates||[]),...(next.patterns||[])]) walkBlocks(p,b=>{if(b.menuId===menu.id) b.menuId='local'})
          next.menus=next.menus!.filter(m=>m!==menu)
          menu=next.menus![0]
          draw()
        },{danger:true})
        break
      case 'up':case 'down':case 'indent':case 'outdent':move(i,command);break
      case 'remove':
        menu.items=removeLink(rows,i)
        draw((menu.items[i] || menu.items.at(-1))?.id)
        break
      case 'item':editLink(next,menu,i,'custom',draw);break
      case 'add':editLink(next,menu,undefined,key,draw);break
      case 'save-menu':
        if(menu) history.replaceState(null,'','#'+menu.id)
        await commit(next,{message:mt('Menus saved to draft')})
        break
    }
  })
  draw()
}
function appearance(root:HTMLElement,current:EditorState,commit:Commit) {
  const {site}=current
  const {themes}=resolveExtensions(site,{themes:current.themes,plugins:Object.fromEntries(current.plugins.map(key=>[key,{}]))})
  const next=structuredClone(site)
  const styles=next.styles??={}
  const families=()=>[...fontOptions.map(font=>[font,font]),...fontChoices(current.fonts)]
  const fonts=families()
  const samples=Object.entries(themes).map(([name,css])=>{
    const defaults=css.match(/\.site\s*\{([^}]*)\}/)?.[1] || ''
    return '<button type="button" class="theme-item" data-theme="'+esc(name)+'" aria-pressed="'+(name===site.theme)+'"><div style="'+esc(defaults)+'"><strong>Aa</strong><span>'+esc(dt('Design in detail'))+'</span></div><span>'+esc(name)+icon('circle-check',16)+'</span></button>'
  }).join('')
  const colors:['paper'|'ink'|'accent',string,string][]=[['paper','Background','#ffffff'],['ink','Text','#161714'],['accent','Accent','#2665f6']]
  const picker=([key,label,defaultColor]:typeof colors[number])=>'<label class="setting-color"><input type="color" name="'+key+'" value="'+esc(styles[key]||defaultColor)+'"><span>'+esc(dt(label))+'<small>'+esc(styles[key]||dt('Theme default'))+'</small></span><button type="button" class="mb flat" data-clear="'+key+'">'+esc(dt('Reset'))+'</button></label>'
  const historyAction=current.user?.role==='administrator'?action('style-history',dt('Style history'),'history'):''
  root.innerHTML=heading(dt('Appearance'),action('style-book',dt('Style Book'),'book-open')+historyAction+link('/admin',dt('Visual editor'),'pencil-ruler')+action('add-package',dt('Install theme'),'plus','primary'))+
    '<form class="m-form setting-stack">'+card(dt('Theme'),'<div class="theme-grid">'+samples+'</div>')+
    card(dt('Global styles'),'<div class="setting-grid">'+select('heading',dt('Heading font'),styles.heading || '',[['',dt('Theme default')],...fonts])+
      select('body',dt('Body font'),styles.body||'',[['',dt('Theme default')],...fonts])+'</div><div class="setting-colors">'+colors.map(picker).join('')+'</div>'+
      '<div class="theme-preview"><span>'+esc(dt('Design preview'))+'</span><strong>'+esc(dt('A sense of place'))+'</strong><p>'+esc(dt('Explore the work, stories and people behind our studio.'))+'</p><a>'+esc(dt('Learn more'))+' ↗</a></div>')+
    card(dt('Color palette'),'<small>'+esc(dt('Choose a named color in the builder to keep it linked. If you remove a color, its blocks use their saved color.'))+'</small><div data-palette></div>'+
      '<div class="m-row tone-head"><strong>'+esc(dt('Duotone presets'))+'</strong>'+action('add-tone',dt('Add duotone'),'plus','flat')+'</div>'+
      '<small>'+esc(dt('Set shadow and highlight colors, then choose Duotone on an image or gallery.'))+'</small>'+
      '<div class="theme-colors" data-inherited-tones></div><div data-tones></div><div data-tone-defs aria-hidden="true"></div>',action('add-color',dt('Add color'),'plus'))+
    card(dt('Blocks and elements'),'<div data-elements><div class="m-row"><label>'+esc(dt('Style defaults for'))+'<select data-element-select></select></label>'+
      action('reset-element',dt('Reset element'),'rotate-ccw','flat')+'</div><div data-style-sample></div><div data-element-controls></div></div>'+
      '<small>'+esc(dt('Defaults apply across the site. Local block styles and device overrides take precedence. Clear a value to inherit it.'))+'</small>')+
    card(dt('Additional CSS'),'<small>'+esc(dt('Write rules for this site. Use a class from a layer’s Settings or a selector such as {selector}. Check your changes in the Style Book.',{selector:'.node.heading'}))+'</small>'+
      '<textarea data-css aria-label="'+esc(dt('Additional CSS'))+'" aria-describedby="css-note" spellcheck="false" autocapitalize="off" maxlength="16384" rows="7" placeholder=".node.button:hover { opacity: .8 }">'+esc(styles.customCSS)+'</textarea>'+
      '<small id="css-note" role="status">'+esc(dt('Rules apply inside the site. External files, scripts and imports are disabled.'))+'</small>'+
      '<details class="css-help"><summary>'+esc(dt('Examples and supported rules'))+'</summary><pre>:scope .card {\n  border-radius: 16px;\n  box-shadow: 0 8px 24px #10204020;\n}\n@container (max-width: 580px) {\n  .node.heading {\n    color: var(--accent) !important;\n  }\n}</pre>'+
      '<small>'+esc(dt('Use layout, type and color properties. Theme variables include --paper, --ink, --accent, --display and --body. For overrides on inline styles, use !important. You can also use min-width, max-width, color scheme and reduced motion media queries.'))+'</small></details>')+
    '<div class="m-row">'+primary()+'<small>'+esc(dt('Publish the site to apply your design to all live pages.'))+'</small></div></form>'
  const form=required<HTMLFormElement>(root,'form')
  const design=designControls(form,next,themes,families,current)
  const css=required<HTMLTextAreaElement>(form,'[data-css]'),note=required(form,'#css-note')
  const revisions=root.querySelector<HTMLButtonElement>('[data-do=style-history]')
  if(revisions) revisions.onclick=guard(async()=>{
    revisions.disabled=true
    try {
      const {openStyleHistory,changedStyles}=await import('../design/style-history.ts')
      const history=await api<StyleHistory>('styles/history')
      if(!revisions.isConnected) return
      const dirty=site.theme!==next.theme || css.value!==(site.styles?.customCSS||'') || changedStyles(site.styles,styles).length>0
      openStyleHistory({current,theme:themes[site.theme],history,dirty,commit,api})
    } finally {revisions.disabled=false}
  })
  let checking:ReturnType<typeof setTimeout>|undefined
  async function checkCSS() {
    clearTimeout(checking)
    const source=css.value
    try {
      if(source && source!==styles.customCSS) await api('styles/check',{css:source})
      if(source!==css.value) return false
      if(source.trim()) styles.customCSS=source
      else delete styles.customCSS
      css.removeAttribute('aria-invalid')
      note.textContent=dt(source.trim()?'Checked. Preview updated. Save changes to keep these rules.':'No additional rules.')
      design.refresh()
      return true
    } catch(error) {
      if(source!==css.value) return false
      css.setAttribute('aria-invalid','true')
      note.textContent=designError(errorMessage(error))
      return false
    }
  }
  css.oninput=()=>{
    clearTimeout(checking)
    note.textContent=dt('Checking CSS…')
    checking=setTimeout(checkCSS,350)
  }
  function preview() {
    design.refresh()
    const el=required(root,'.theme-preview')
    el.removeAttribute('style')
    const rules=themeCSS(next,themes[next.theme])
    const values=[...rules.matchAll(/--(paper|ink|display|body|accent)\s*:\s*([^;}]+)/g)]
    for(const [,key,value] of values) el.style.setProperty('--'+key,value)
  }
  form.oninput=e=>{
    if(!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) || !e.target.name || e.target.closest('[data-elements],[data-palette]')) return
    const name=e.target.name
    if(name!=='paper' && name!=='ink' && name!=='accent' && name!=='heading' && name!=='body') return
    if(e.target.type==='color') {
      styles[name]=e.target.value
      e.target.nextElementSibling!.querySelector('small')!.textContent=e.target.value
    } else styles[name]=e.target.value
    preview()
  }
  root.onclick=e=>{
    if(!(e.target instanceof Element)) return
    const theme=e.target.closest<HTMLElement>('[data-theme]')?.dataset.theme
    if(theme) {
      next.theme=theme
      root.querySelectorAll<HTMLElement>('[data-theme]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.theme===theme)))
      preview()
    }
    const clear=e.target.closest<HTMLElement>('[data-clear]')?.dataset.clear
    if(clear==='paper'||clear==='ink'||clear==='accent') {
      delete styles[clear]
      required(form,'.setting-color [name="'+clear+'"]').nextElementSibling!.querySelector('small')!.textContent=dt('Theme default')
      preview()
    }
  }
  form.onsubmit=guard(async e=>{
    e.preventDefault()
    if(!await checkCSS()) return css.focus()
    await commit(next,{message:dt('Design saved to draft')})
  })
  const library=document.createElement('div')
  library.className='setting-stack font-library'
  root.append(library)
  mountFonts(library,{faces:current.fonts,onChange:(faces:Font[])=>{
    current.fonts=faces
    for(const element of Object.values(styles.elements||{})) if(element.font && !families().some(([key])=>key===element.font)) delete element.font
    design.resetFonts()
    for(const key of ['heading','body'] as const) {
      if(styles[key] && !families().some(([value])=>value===styles[key])) delete styles[key]
      required(form,'[name='+key+']').innerHTML=[['',dt('Theme default')],...families()].map(([value,name])=>option(value,name,styles[key]||'')).join('')
    }
    preview()
  }})
  themeTools(root,current,commit,next,themes)
  preview()
}
