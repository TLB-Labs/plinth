import type {Entry,Site} from '../../types/content.ts'
import {adminLanguage,translateAdmin} from '../admin/admin-i18n.ts'
import {required} from '../admin/manage-ui.ts'
import {localMedia} from '../blocks/blocks.ts'
import {excerpt,postsIndex,textContent} from '../site/content.ts'
import {translate} from '../site/i18n.ts'
import {escape as esc,mediaURL} from '../site/render.ts'
import {canonicalURL,searchMetadata,searchTitle} from '../site/search-metadata.ts'

const messages={
  'Focus phrase':['Expression cible','Frase clave','Fokusphrase'],
  'Check where a reader’s search phrase appears.':['Vérifiez où apparaissent les mots recherchés par un lecteur.','Comprueba dónde aparece la frase que busca tu lector.','Prüfe, wo der Suchbegriff im Text erscheint.'],
  'Found':['Présente','Presente','Gefunden'],
  'Absent':['Absente','Ausente','Fehlt'],
  'Entry text':['Contenu','Texto de la entrada','Beitragstext'],
  'Sharing text':['Texte de partage','Texto para compartir','Text zum Teilen'],
  'Social title':['Titre du partage','Título para redes','Titel zum Teilen'],
  'Social description':['Description du partage','Descripción para redes','Beschreibung zum Teilen'],
  'Leave blank to use the search text.':['Laissez vide pour utiliser les textes de recherche.','Deja estos campos en blanco para usar el texto de búsqueda.','Leer lassen, um den Suchtext zu übernehmen.'],
  'Canonical URL':['URL canonique','URL canónica','Kanonische URL'],
  'Leave blank to use this entry’s address. Set another URL only for a copy.':['Laissez vide pour utiliser l’adresse de ce contenu. Indiquez une autre URL uniquement pour une copie.','Deja el campo vacío para usar la dirección de este contenido. Indica otra URL solo si es una copia.','Leer lassen, um die eigene Adresse zu verwenden. Nur bei einer Kopie eine andere URL angeben.'],
  'Enter a full HTTP or HTTPS URL without credentials or a fragment.':['Saisissez une URL HTTP ou HTTPS complète sans identifiants ni fragment.','Escribe una URL HTTP o HTTPS completa sin credenciales ni fragmento.','Eine vollständige HTTP- oder HTTPS-URL ohne Anmeldedaten oder Fragment eingeben.'],
  'Ask search engines not to follow links on this entry':['Demander aux moteurs de recherche de ne pas suivre les liens de ce contenu','Pedir a los buscadores que no sigan los enlaces de este contenido','Suchmaschinen bitten, den Links dieses Eintrags nicht zu folgen'],
  'Search preview':['Aperçu dans les résultats','Vista en buscadores','Suchvorschau'],
  'Social share':['Partage social','Redes sociales','Soziale Medien'],
  'This preview cuts off some text. Put the most useful words first.':['Cet aperçu tronque une partie du texte. Placez les mots les plus importants au début.','Esta vista recorta parte del texto. Pon primero las palabras más útiles.','Diese Vorschau schneidet Text ab. Stelle die wichtigsten Wörter an den Anfang.'],
  'Publishing checks':['Vérifications avant publication','Comprobaciones de publicación','Prüfung vor Veröffentlichung'],
  '{count} characters':['{count} caractères','{count} caracteres','{count} Zeichen'],
  'Another entry uses this search title. Give each a distinct title.':['Un autre contenu a le même titre de recherche. Choisissez un titre unique.','Otro contenido utiliza este título de búsqueda. Elige un título distinto.','Ein anderer Eintrag hat diesen Suchtitel. Wähle einen eindeutigen Titel.'],
  'Another entry uses this description. Summarise what makes this one different.':['Un autre contenu a la même description. Résumez ce qui distingue celui-ci.','Otro contenido usa esta descripción. Resume lo que distingue a este.','Ein anderer Eintrag hat diese Beschreibung. Beschreibe, was diesen hier auszeichnet.'],
  'Add a description to explain what readers will find.':['Décrivez ce que les lecteurs trouveront ici.','Añade una descripción que explique qué encontrará el lector.','Ergänze eine Beschreibung des Inhalts.'],
  'The description comes from your excerpt.':['La description provient de votre extrait.','La descripción procede del extracto.','Die Beschreibung stammt aus dem Auszug.'],
  'The description comes from your content. Enter your own summary to replace it.':['La description provient du contenu. Modifiez-la pour choisir votre propre texte.','La descripción procede del contenido. Edítala para elegir tus propias palabras.','Die Beschreibung stammt aus dem Inhalt. Passe sie nach deinen Wünschen an.'],
  'Add a featured image in General for social sharing.':['Ajoutez une image mise en avant dans Général pour les réseaux sociaux.','Añade una imagen destacada en General para las redes sociales.','Füge unter Allgemein ein Beitragsbild für soziale Medien hinzu.'],
  'Describe the featured image in General for people using screen readers.':['Décrivez l’image mise en avant dans Général pour les personnes utilisant un lecteur d’écran.','Describe la imagen destacada en General para quienes usan lectores de pantalla.','Beschreibe das Beitragsbild unter Allgemein für Menschen mit Screenreader.'],
  'Reading settings discourage indexing across this site.':['Les réglages de lecture déconseillent l’indexation de tout le site.','Los ajustes de lectura desaconsejan indexar todo el sitio.','Die Leseeinstellungen bitten Suchmaschinen, die gesamte Website nicht zu indexieren.'],
  'Restricted entries stay out of the sitemap.':['Les contenus protégés sont exclus du plan du site.','El mapa del sitio excluye los contenidos restringidos.','Geschützte Einträge fehlen in der Sitemap.'],
  'Noindex excludes this address from the sitemap. The entry can still be public.':['Noindex exclut cette adresse du plan du site. Le contenu peut rester public.','Noindex excluye esta dirección del mapa del sitio. El contenido puede seguir siendo público.','Noindex schließt diese Adresse aus der Sitemap aus. Der Eintrag kann weiterhin öffentlich sein.'],
  'The canonical URL points elsewhere. This address stays out of the sitemap.':['L’URL canonique désigne une autre page. Cette adresse est exclue du plan du site.','La URL canónica apunta a otra página. Esta dirección queda fuera del mapa del sitio.','Die kanonische URL verweist auf eine andere Seite. Diese Adresse fehlt in der Sitemap.'],
  'The latest posts home page uses its own heading and the site tagline.':['L’accueil des derniers articles utilise son propre titre et le slogan du site.','La portada de las últimas entradas utiliza su propio título y el lema del sitio.','Die Startseite mit den neuesten Beiträgen verwendet ihre eigene Überschrift und den Untertitel der Website.'],
  'On public release':['À la publication publique','Al publicar','Bei Veröffentlichung'],
  'Sitemap':['Plan du site','Mapa del sitio','Sitemap'],
  'Set your public URL in General settings before launch.':['Renseignez l’URL publique dans les réglages généraux avant le lancement.','Indica la URL pública en los ajustes generales antes del lanzamiento.','Lege vor dem Start die öffentliche URL in den allgemeinen Einstellungen fest.']
}
const tr=(key:string,values?:Record<string,number>)=>translateAdmin(adminLanguage(),key,values,messages)
const normal=(text:string)=>text.trim().replace(/\s+/g,' ').toLowerCase()

export function mountSearchPanel(root:HTMLElement,site:Site,entry:Entry) {
  const index=postsIndex(site,entry),latest=index && !entry.slug
  const titles=new Set<string>(),descriptions=new Set<string>()
  for(const row of site.pages) if(row.id!==entry.id && !row.trashedAt) {
    titles.add(normal(searchTitle(site,row)))
    if(row.description || row.excerpt) descriptions.add(normal(row.description || row.excerpt || ''))
  }
  const fallback=index?'':excerpt({...entry,description:'',excerpt:''})
  root.innerHTML=`
    <div class="search-fields">
      <label><span>${esc(tr('Search title'))}<small aria-hidden="true" data-length="title"></small></span>
        <input name="seoTitle" maxlength="30000" value="${esc(latest?'':entry.seoTitle)}" ${latest?'disabled':''}></label>
      <label><span>${esc(tr('SEO description'))}<small aria-hidden="true" data-length="description"></small></span>
        <textarea rows="4" name="description" maxlength="30000" ${latest?'disabled':''}>${esc(latest?'':entry.description)}</textarea></label>
      <label>${esc(tr('Canonical URL'))}
        <input name="canonicalUrl" type="url" maxlength="2048" spellcheck="false" value="${esc(entry.canonicalUrl)}" aria-describedby="canonical-hint"></label>
      <small id="canonical-hint">${esc(tr('Leave blank to use this entry’s address. Set another URL only for a copy.'))}</small>
      <label class="entry-flag"><input type="checkbox" name="noIndex" ${entry.noIndex?'checked':''}>${esc(tr('Discourage search engines from indexing this entry'))}</label>
      <label class="entry-flag"><input type="checkbox" name="noFollow" ${(entry.noFollow??entry.noIndex)?'checked':''}>${esc(tr('Ask search engines not to follow links on this entry'))}</label>
      <details class="search-extra">
        <summary>${esc(tr('Focus phrase'))}</summary>
        <label>${esc(tr('Check where a reader’s search phrase appears.'))}
          <input name="focusPhrase" aria-label="${esc(tr('Focus phrase'))}" maxlength="120" value="${esc(entry.focusPhrase)}"></label>
        <div data-phrase-checks aria-live="polite"></div>
      </details>
      <details class="search-extra">
        <summary>${esc(tr('Sharing text'))}</summary>
        <small>${esc(tr('Leave blank to use the search text.'))}</small>
        <label>${esc(tr('Social title'))}<input name="socialTitle" maxlength="30000" value="${esc(entry.socialTitle)}"></label>
        <label>${esc(tr('Social description'))}<textarea name="socialDescription" maxlength="30000" rows="3">${esc(entry.socialDescription)}</textarea></label>
      </details>
    </div>
    <div class="search-results">
      <div class="search-switch"><button type="button" data-view="search" aria-pressed="true">${esc(tr('Search preview'))}</button>
        <button type="button" data-view="share" aria-pressed="false">${esc(tr('Social share'))}</button></div>
      <div class="entry-snippet"><img hidden alt=""><div><small dir="auto"></small><strong dir="auto"></strong><span dir="auto"></span></div></div>
      <strong>${esc(tr('Publishing checks'))}</strong>
      <div data-checks aria-live="polite"></div>
    </div>`
  const title=required<HTMLInputElement>(root,'[name=seoTitle]')
  const description=required<HTMLTextAreaElement>(root,'[name=description]')
  const phrase=required<HTMLInputElement>(root,'[name=focusPhrase]')
  const findings=required(root,'[data-phrase-checks]')
  const socialTitle=required<HTMLInputElement>(root,'[name=socialTitle]')
  const socialDescription=required<HTMLTextAreaElement>(root,'[name=socialDescription]')
  const body=index?'':normal(textContent(entry))
  const canonical=required<HTMLInputElement>(root,'[name=canonicalUrl]')
  const noIndex=required<HTMLInputElement>(root,'[name=noIndex]')
  const noFollow=required<HTMLInputElement>(root,'[name=noFollow]')
  const preview=required(root,'.entry-snippet')
  const photo=required<HTMLImageElement>(preview,'img')
  const heading=required(preview,'strong'),summaryText=required(preview,'span')
  const checks=required(root,'[data-checks]')
  let page=entry,share=false
  function update() {
    const settings=site.settings
    const summary=latest?settings?.tagline || '':page.excerpt || fallback
    const draft={...page,seoTitle:title.value.trim(),description:description.value.trim() || summary,excerpt:'',children:[],
      canonicalUrl:canonical.value.trim(),noIndex:noIndex.checked,noFollow:noFollow.checked}
    const meta=searchMetadata(site,draft,settings?.url || location.origin)
    const invalid=draft.canonicalUrl && !canonicalURL(draft.canonicalUrl)
    const problem=invalid?tr('Enter a full HTTP or HTTPS URL without credentials or a fragment.'):''
    canonical.setCustomValidity(problem)
    canonical.setAttribute('aria-invalid',String(!!invalid))
    canonical.placeholder=meta.url
    title.placeholder=page.title+' — '+site.name
    description.placeholder=summary || tr('Describe this entry for search results.')
    for(const key of ['title','description'] as const) {
      required(root,'[data-length='+key+']').textContent=tr('{count} characters',{count:Array.from(meta[key]).length})
    }
    const featured=latest?'':localMedia(page.featuredImage,'image',mediaURL)
    const image=featured || localMedia(settings?.shareImage,'image',mediaURL)
    preview.classList.toggle('is-share',share)
    photo.hidden=!share || !image
    if(!photo.hidden && photo.getAttribute('src')!==image) photo.src=image
    photo.alt=(featured?page.imageAlt:settings?.shareImageAlt) || ''
    required(preview,'small').textContent=share?site.name:meta.canonical
    heading.textContent=share && socialTitle.value.trim() || meta.title
    summaryText.textContent=share && socialDescription.value.trim() || meta.description
    socialTitle.placeholder=meta.title
    socialDescription.placeholder=meta.description
    const query=normal(phrase.value)
    const locations=[['Search title',normal(meta.title)],['SEO description',normal(meta.description)]]
    if(!index) locations.push(['Entry text',body])
    const matches=query?locations.map(([key,value])=>'<div>'+esc(tr(key))+' · <strong>'+
      esc(tr(value.includes(query)?'Found':'Absent'))+'</strong></div>').join(''):''
    if(findings.innerHTML!==matches) findings.innerHTML=matches
    const notes:string[]=[]
    if(problem) notes.push(problem)
    if(page.visibility && page.visibility!=='public') notes.push(tr('Restricted entries stay out of the sitemap.'))
    else if(settings?.discourageSearch) notes.push(tr('Reading settings discourage indexing across this site.'))
    else if(meta.noIndex) notes.push(tr('Noindex excludes this address from the sitemap. The entry can still be public.'))
    else if(meta.url!==meta.canonical) notes.push(tr('The canonical URL points elsewhere. This address stays out of the sitemap.'))
    if(!settings?.url && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)) notes.push(tr('Set your public URL in General settings before launch.'))
    if([heading,summaryText].some(el=>el.scrollHeight>el.clientHeight+1)) notes.push(tr('This preview cuts off some text. Put the most useful words first.'))
    if(latest) notes.push(tr('The latest posts home page uses its own heading and the site tagline.'))
    else {
      if(titles.has(normal(meta.title))) notes.push(tr('Another entry uses this search title. Give each a distinct title.'))
      if(!meta.description) notes.push(tr('Add a description to explain what readers will find.'))
      else if(descriptions.has(normal(meta.description))) notes.push(tr('Another entry uses this description. Summarise what makes this one different.'))
      else if(!description.value.trim()) notes.push(tr(page.excerpt?'The description comes from your excerpt.':'The description comes from your content. Enter your own summary to replace it.'))
      if(!image) notes.push(tr('Add a featured image in General for social sharing.'))
      else if(featured && !page.imageAlt?.trim()) notes.push(tr('Describe the featured image in General for people using screen readers.'))
    }
    const schema=page.type==='post'?'BlogPosting':index?'CollectionPage':'WebPage'
    const status=[meta.noIndex?'noindex':'index',meta.noFollow?'nofollow':'follow']
    if(!invalid && !meta.noIndex && meta.url===meta.canonical) status.push(tr('Sitemap'),schema)
    const hints='<small>'+esc(tr('On public release'))+'</small><div class="search-summary">'+status.map(item=>'<span>'+esc(item)+'</span>').join('')+
      '</div>'+(notes.length?'<ul>'+notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul>':'')
    if(checks.innerHTML!==hints) checks.innerHTML=hints
  }
  root.oninput=update
  const views=root.querySelectorAll<HTMLButtonElement>('[data-view]')
  for(const view of views) view.onclick=()=>{
    share=view.dataset.view==='share'
    for(const button of views) button.setAttribute('aria-pressed',String(button===view))
    update()
  }
  return (current:Entry)=>{
    page=latest?{...current,title:translate(site,'Latest posts')}:current
    update()
  }
}
