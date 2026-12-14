import {readFileSync} from 'node:fs'
import {guides,projects,sections,type Guide,type Section,type Article} from './guides.ts'

export const release=process.env.PLINTH_DOCS_VERSION || ''
if(release && !/^v\d+\.\d+\.\d+$/.test(release)) throw Error('PLINTH_DOCS_VERSION must be a release tag such as v0.4.0.')

export const escape=(value:unknown)=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icons=new Map<string,string>()
export function icon(name:string) {
  if(!icons.has(name)) {
    const svg=readFileSync(new URL('../node_modules/lucide-static/icons/'+name+'.svg',import.meta.url),'utf8')
    icons.set(name,svg.slice(svg.indexOf('<svg')).replace('<svg','<svg aria-hidden="true"').replace(/\s+/g,' '))
  }
  return icons.get(name)!
}

const brand=`<a class="brand" href="index.html" aria-label="Plinth Docs home"><img src="assets/plinth.svg" width="29" height="29" alt="">Plinth<span>Docs</span></a>`
function frame(title:string,description:string,content:string,guide?:Guide) {
  const active=['developers','operations','tutorials'].includes(guide?.section.id||'')?guide!.section.id:'guides'
  const nav=(id:string,href:string,text:string)=>`<a href="${href}" ${id===active?'class="current"':''}>${text}</a>`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · Plinth Docs</title>
<meta name="description" content="${escape(description)}">
<link rel="icon" type="image/svg+xml" href="assets/plinth.svg">
<link rel="preload" href="assets/inter.woff2" as="font" type="font/woff2" crossorigin>
<script src="assets/theme.js"></script>
<link rel="stylesheet" href="assets/site.css">
<script defer src="assets/site.js"></script>
</head>
<body ${guide?'class="reading"':'class="home"'}>
<a class="skip" href="#main">Skip to content</a>
<header class="mast"><div class="wrap bar">
  <div class="identity">${brand}
    <a class="edition" href="quickstart.html#choose-the-matching-handbook">${release || 'Development'}</a>
  </div>
  <nav aria-label="Main">${nav('guides','index.html#guides','Guides')}${nav('tutorials','index.html#workshops','Tutorials')}${nav('developers','architecture.html','Developers')}${nav('operations','hosting.html','Hosting')}</nav>
  <div class="actions">
    <button class="search-toggle" aria-label="Search documentation" aria-keyshortcuts="Meta+k Control+k" data-dialog="search" hidden>${icon('search')}<span>Search docs</span><kbd>⌘ K</kbd></button>
    <button class="theme" type="button" aria-label="Change color theme" hidden>${icon('moon')}${icon('sun')}</button>
    <button class="menu" type="button" data-dialog="menu" aria-label="All guides" hidden>${icon('menu')}</button>
    <noscript><a href="index.html#guides">All guides</a></noscript>
  </div>
</div></header>
${content}
<footer class="footer"><div class="wrap"><span>Plinth documentation</span><a href="assets/plinth-license.txt">© TLB Labs · MIT</a><a href="index.html#guides">All guides</a><a href="troubleshooting.html">Troubleshooting</a><a href="#main">Back to top ${icon('arrow-up')}</a></div></footer>
<dialog id="menu" aria-label="All guides"><div class="drawer"><strong>All guides</strong><button data-close aria-label="Close navigation">${icon('x')}</button></div></dialog>
<dialog id="search" aria-label="Search documentation">
  <div class="search-field">${icon('search')}<input autofocus type="search" placeholder="Search all guides…" aria-label="Search all guides" role="combobox" aria-controls="results" aria-expanded="true" aria-autocomplete="list" autocomplete="off"><button data-close aria-label="Close search"><kbd>Esc</kbd></button></div>
  <div class="search-label" role="status" aria-live="polite">Loading guides…</div>
  <div id="results" role="listbox" aria-label="Results"></div>
  <div class="search-help"><kbd>↑</kbd> <kbd>↓</kbd> Navigate <kbd>↵</kbd> Open guide</div>
</dialog>
<dialog id="viewer" aria-label="Screenshot"><button data-close aria-label="Close screenshot">${icon('x')}</button><img alt=""></dialog>
</body></html>`
}

const pages=(section:Section,current?:string)=>section.pages.map(([id,name])=>
  `<a href="${id}.html"${current===id?' aria-current="page"':''}>${escape(name)}</a>`).join('')

function sidebar(guide:Guide) {
  return `<nav aria-label="Guide directory" class="sidebar"><a class="directory" href="index.html">${icon('book-open')}Documentation</a>${
    sections.map(section=>`<details ${section===guide.section?'open':''}><summary>${icon(section.icon)}${escape(section.name)}${icon('chevron-down')}</summary>
      <div>${pages(section,guide.id)}</div></details>`).join('')}</nav>`
}

function nextPage(guide:Guide|undefined,back=false) {
  if(!guide) return ''
  return `<a href="${guide.id}.html" class="${back?'previous':'next'}"><span>${back?'Previous':'Next'}</span>
    <b>${back?icon('arrow-left'):''}${escape(guide.name)}${back?'':icon('arrow-right')}</b></a>`
}
export function page(guide:Guide,{title,description,html,sections:headings}:Article) {
  const i=guides.indexOf(guide)
  const links=headings.filter(h=>h.depth<=3).map(h=>`<a href="#${h.id}" class="level-${h.depth}">${escape(h.text)}</a>`).join('')
  const outline=links?`<nav aria-label="On this page">${links}</nav>`:''
  const content=`<div class="wrap layout">
    ${sidebar(guide)}
    <main id="main">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="index.html">Docs</a>${icon('chevron-right')}<a href="index.html#${guide.section.id}">${escape(guide.section.name)}</a></nav>
      <h1>${escape(title)}</h1>
      ${links?`<details class="mini-outline"><summary>On this page ${icon('chevron-down')}</summary>${outline}</details>`:''}
      <article>${html}</article>
      <nav aria-label="Adjacent guides" class="turn">${nextPage(guides[i-1],true)}${nextPage(guides[i+1])}</nav>
    </main>
    <aside class="outline">${links?`<div>On this page</div>${outline}`:''}<a class="back" href="#main">${icon('arrow-up')} Back to top</a></aside>
  </div>`
  return frame(title,description,content,guide)
}

export function home() {
  const intro='Design pages, publish your work and extend your site with themes and plugins.'
  return frame('Documentation',intro,`<main id="main" class="wrap">
    <section class="hero">
      <div>
        <h1>Plinth<br>documentation</h1><p>${intro}</p>
        <div class="hero-actions"><a class="primary" href="quickstart.html">Get started ${icon('arrow-right')}</a><a href="#guides">Browse guides ${icon('arrow-down')}</a></div>
      </div>
      <a href="tour.html" class="studio" aria-label="Take a tour of the visual editor"><img src="assets/images/editor.jpg" alt="Forma Studio home page in the Plinth visual editor" width="1400" height="880" fetchpriority="high"></a>
    </section>
    <section id="workshops" aria-labelledby="learn">
      <div class="guide-head"><h2 id="learn">Build a complete site</h2><a href="practice-site.html">Set up a practice site ${icon('arrow-right')}</a></div>
      <div class="routes">${projects.map(({id,label,name,focus})=>`<a href="${id}.html">
        <img width="1400" height="880" src="assets/images/${id}-site.jpg" alt="">
        <div><small>${label}</small><h3>${name} ${icon('arrow-up-right')}</h3><p>${focus}</p></div>
      </a>`).join('')}</div>
    </section>
    <section id="guides">
      <div class="guide-head"><h2>All guides</h2><span>${guides.length} guides</span></div>
      <div class="catalog">${sections.map(section=>`<section id="${section.id}"><h3>${icon(section.icon)}${escape(section.name)}</h3>
        <p>${escape(section.intro)}</p><div>${pages(section)}</div></section>`).join('')}</div>
    </section>
  </main>`)
}
