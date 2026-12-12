import type {Block} from '../../types/blocks.ts'
import type {Site} from '../../types/content.ts'
import {adminLanguage} from '../admin/admin-i18n.ts'
import {dt} from './design-i18n.ts'
import {elementRules,paletteFor} from './design.ts'
import {icon,include,option,required} from '../admin/manage-ui.ts'
import {images} from '../blocks/model.ts'
import {escape as esc,publicStyles,renderPage} from '../site/render.ts'
import {canvasSize} from './responsive.ts'

export const bookGroups=['Overview','Text','Media','Design','Forms','Posts']
const devices={Desktop:'monitor',Tablet:'tablet',Mobile:'smartphone'}
const panels={Blocks:'[data-elements]',Global:'.theme-preview',Colors:'[data-palette]',Theme:'.theme-grid',CSS:'[data-css]'}
const baseColors=[['paper','Background'],['ink','Text'],['accent','Accent']]

export function colorSamples(site:Partial<Site>) {
  const basic=baseColors.map(([key,name])=>'<button type="button" data-base="'+key+'"><i style="background:var(--'+key+')"></i>'+esc(dt(name))+'</button>')
  const palette=paletteFor(site).map(c=>'<button type="button" data-color="'+esc(c.id)+'">'+
    '<i style="background:var(--swatch-'+esc(c.id)+')"></i>'+esc(c.name.trim()||dt('Untitled'))+'</button>')
  return basic.concat(palette).join('')
}

// All samples use local artwork and a self-contained collection. This keeps
// plugins, draft entries, menus and active templates out of the preview.
export function bookSamples(group:string,draft:Partial<Site>) {
  const picture=(i:number,caption='')=>({src:images[i],alt:dt(['Coastal home','Courtyard','Living room'][i]),caption})
  const pages=['A house on the headland','A garden enclosed','Light through timber'].map((title,i)=>({
    type:'post',id:'sample-'+i,title:dt(title),slug:'story-'+i,featuredImage:images[i],imageAlt:picture(i).alt,
    excerpt:dt(['A coastal retreat built around the evening sun.','A courtyard creates room for a family to grow.','Warm oak brings depth to a quiet interior.'][i]),
    createdAt:'2025-09-1'+(8-i)+'T12:00:00Z',children:[]
  }))
  const site:Site={theme:'',name:'',pages,settings:{...draft.settings,language:adminLanguage()==='en'?'en-GB':adminLanguage()},plugins:[]}
  const lead=dt('From the street,')
  const heading=(text:string,level=1)=>({type:'heading',text:dt(text),level})
  const paragraph=(text:string)=>({type:'paragraph',text})
  const link=(text:string)=>({id:'',type:'link',text:dt(text),url:'#'})
  const button={type:'button',text:dt('View project'),url:'#',arrow:true}
  const nav={type:'nav',menuId:'local',collapse:'never',children:['Projects','Studio','Contact'].map(link)}
  const caption={type:'image',...picture(1,dt('Courtyard House, Santa Barbara')),photo:{fit:'cover',ratio:'16:9'}}
  const sample=(label:string,key:string,...blocks:(Omit<Block,'id'> & {id?:string})[])=>{
    const element=key && dt(elementRules[key][0])
    const target=key?'<button type="button" class="sb-target" data-edit="'+key+'" aria-pressed="false" aria-label="'+esc(dt('Edit {element}',{element:adminLanguage()==='en'?element.toLowerCase():element}))+'"></button>':''
    const html=blocks.length?renderPage(site,{...pages[0],children:blocks.map(b=>({id:'',...b}))},{},false,{fragment:true}):
      '<form><select aria-label="'+esc(dt('Studio location'))+'"><option>Los Angeles</option><option>San Francisco</option></select></form>'
    return '<div class="sb-sample"><span class="sb-label">'+esc(dt(label))+'</span><div class="sb-content" inert>'+html+'</div>'+target+'</div>'
  }
  switch(group) {
    case 'Overview':return '<div class="sb-cover">'+
      '<div class="sb-cover-nav">'+sample('Brand','',{type:'brand',text:'Fieldwork',url:'#'})+sample('Navigation','navigation',nav)+'</div>'+
      '<div class="sb-cover-copy">'+sample('Headings','heading',heading('A sense of place'))+
      sample('Paragraphs','paragraph',paragraph(dt('A family home wrapped around an open garden, with space for the changing light.')))+
      sample('Buttons','button',button)+'</div>'+sample('Captions','caption',caption)+'</div>'+
      '<div class="sb-colors">'+colorSamples(draft)+'</div>'
    case 'Text':return sample('Headings','heading',heading('A sense of place'),heading('A quieter landscape',2),heading('Materials and light',3))+
      sample('Paragraphs','paragraph',{...paragraph(lead+' '+dt('the house is quiet. Through the open door, a courtyard comes into view.')),marks:[{type:'bold',start:0,end:lead.length}]})+
      sample('Links','link',{...link('Explore the collection'),arrow:true})+
      sample('Quote','quote',{type:'pullquote',text:dt('“The best rooms change with the light.”'),citation:dt('Studio journal')})+
      sample('Lists','list',{type:'list',text:['Landscape design','Architecture','Interiors'].map(name=>dt(name)).join('\n')},{type:'ordered-list',text:['Concept','Development','Construction'].map(name=>dt(name)).join('\n')})+
      sample('Code','code',{type:'code',text:'const palette = ["sand", "oak", "clay"]'})
    case 'Media':return sample('Image and caption','caption',caption)+
      sample('Gallery','',{type:'gallery',items:[picture(0),picture(1),picture(2)],columns:3,gutter:12,crop:true})+
      sample('Media and text','',{type:'media-text',source:images[2],alt:dt('Natural timber interior'),text:dt('The same palette of natural oak and pale stone continues indoors.')})
    case 'Design':return sample('Navigation','navigation',nav)+sample('Buttons','button',button)+
      sample('Grid','',{type:'section',id:'book-grid',layoutMode:'grid',gridColumns:3,tablet:{gridColumns:2},mobile:{gridColumns:1},gap:14,
        children:images.map((src,i)=>({id:'',type:'image',src,alt:picture(i).alt,photo:{fit:'cover',ratio:'2:1'}}))})+
      sample('Details','',{type:'details',open:true,summary:dt('What is the first step?'),text:dt('We begin with a site visit and a conversation.')})+
      sample('Table','',{type:'table',headerRow:true,striped:true,rows:[[dt('Project'),dt('Location'),dt('Year')],[dt('Courtyard House'),'Santa Barbara','2025'],[dt('Headland House'),'Monterey','2024']]})
    case 'Forms':return sample('Text fields','formField',{type:'search',placeholder:dt('Search the journal')})+
      sample('Drop-down lists','dropdown')+sample('Form buttons','submit',{type:'search',placeholder:dt('Find a project')})
    case 'Posts':return sample('Entry title','heading',{type:'post-title',level:1})+
      sample('Entry details','',{type:'post-meta',date:true},{type:'post-excerpt'})+
      sample('Latest posts','',{type:'posts',showDate:true,showImage:true,showExcerpt:true})
  }
  return ''
}

export function bookPreview(dialog:HTMLDialogElement,site:Site,tip='') {
  const panel=required(dialog,'.sb-preview')
  panel.innerHTML='<div class="sb-toolbar">'+
    '<select aria-label="'+esc(dt('Block group'))+'" data-group>'+bookGroups.map(name=>option(name,dt(name),'Overview')).join('')+'</select>'+
    '<div role="group" aria-label="'+esc(dt('Preview size'))+'">'+Object.entries(devices).map(([name,symbol])=>
      '<button type="button" data-device="'+name+'" aria-label="'+esc(dt(name))+'" title="'+esc(dt(name))+'">'+icon(symbol,16)+'</button>').join('')+'</div>'+
    '<span class="sb-tip">'+esc(tip)+'</span><span class="sb-size"></span></div>'+
    '<div class="sb-stage" tabindex="0" role="region" aria-label="'+esc(dt('Block samples'))+'"><div class="sb-paper"></div></div>'
  const stage=required(panel,'.sb-stage'),paper=required(panel,'.sb-paper')
  const shadow=paper.attachShadow({mode:'open'})
  shadow.innerHTML=[...publicStyles,'style-book'].map(name=>'<link rel="stylesheet" href="'+new URL(name+'.css',import.meta.url).pathname+'">').join('')+
    '<style></style><div class="site sb-sheet" dir="'+(site.settings?.rtl?'rtl':'ltr')+'"><div class="sb-examples"></div></div>'
  const buttons=panel.querySelectorAll<HTMLButtonElement>('[data-device]')
  let device=window.innerWidth<700?'Mobile':'Desktop'
  function resize() {
    const available=stage.clientWidth-2*parseFloat(getComputedStyle(stage).paddingLeft)
    const {width,scale}=canvasSize(available,device)
    paper.style.width=width+'px'
    paper.style.zoom=String(scale)
    required(panel,'.sb-size').textContent=width+' px'
    for(const choice of buttons) choice.setAttribute('aria-pressed',String(choice.dataset.device===device))
  }
  for(const button of buttons) button.onclick=()=>{device=button.dataset.device!;resize()}
  const observer=new ResizeObserver(resize)
  observer.observe(stage)
  dialog.addEventListener('close',()=>observer.disconnect(),{once:true})
  return {stage,resize,group:required<HTMLSelectElement>(panel,'[data-group]'),sheet:required(shadow,'.sb-examples'),rules:required<HTMLStyleElement>(shadow,'style')}
}

export function installStyleBook(form:HTMLFormElement,site:Site,chooseElement:(name:string)=>void) {
  const launch=required(form.parentElement!,'[data-do="style-book"]')
  const selector=required<HTMLSelectElement>(form,'[data-element-select]')
  let update:(()=>void)|undefined,css=''
  launch.onclick=()=>{
    include('style-book')
    const dialog=document.createElement('dialog')
    dialog.className='style-book'
    dialog.setAttribute('aria-label',dt('Style Book'))
    dialog.innerHTML='<header><strong>'+icon('book-open',19)+esc(dt('Style Book'))+'</strong><span class="sb-theme"></span>'+
      '<button type="button" class="mb flat" data-done>'+esc(dt('Done'))+'</button><button type="button" class="mb primary" data-save>'+esc(dt('Save changes'))+'</button></header>'+
      '<div class="sb-main"><div class="sb-preview"></div>'+
      '<section class="sb-editor" aria-label="'+esc(dt('Style settings'))+'"><div class="sb-choices" role="group" aria-label="'+esc(dt('Edit styles'))+'">'+
      Object.keys(panels).map(name=>'<button type="button" data-panel="'+name+'">'+esc(dt(name))+'</button>').join('')+'</div>'+
      '<div class="sb-controls"></div></section></div>'
    const find=(query:string)=>required(dialog,query)
    const controls=find('.sb-controls')
    const {stage,group,sheet,rules,resize}=bookPreview(dialog,site,dt('Select a sample to edit its shared style.'))
    const cards:{name:string,card:HTMLElement,slot:HTMLSpanElement}[]=[]
    // Move the actual Appearance controls within their form. Restore each
    // card to its own position when closing, including on native Escape.
    for (const [name,query] of Object.entries(panels)) {
      const card=required(form,query).closest<HTMLElement>('.setting-card')!
      const slot=document.createElement('span')
      slot.hidden=true
      card.replaceWith(slot)
      controls.append(card)
      cards.push({name,card,slot})
    }
    const save=required(form,'button.primary')
    form.append(dialog)
    let panel='Blocks',active=selector.value
    function highlight() {
      for(const btn of sheet.querySelectorAll<HTMLElement>('[data-edit]')) btn.setAttribute('aria-pressed',String(panel==='Blocks' && btn.dataset.edit===active))
    }
    function showPanel(name:string) {
      panel=name
      for(const choice of dialog.querySelectorAll<HTMLElement>('[data-panel]')) choice.setAttribute('aria-pressed',String(choice.dataset.panel===name))
      for(const item of cards) item.card.hidden=item.name!==name
      controls.scrollTop=0
      highlight()
    }
    function draw(name:string) {
      group.value=name
      sheet.innerHTML=bookSamples(name,site)
      stage.scrollTop=0
      highlight()
    }
    function matchGroup() {
      if(panel==='Blocks' && !sheet.querySelector('[data-edit="'+active+'"]')) chooseElement(required(sheet,'[data-edit]').dataset.edit!)
    }
    function reveal() {
      const target=()=>sheet.querySelector('[data-edit="'+active+'"]')
      const sections:Record<string,string>={button:'Design',navigation:'Design',caption:'Media',submit:'Forms',formField:'Forms',dropdown:'Forms'}
      if(!target()) draw(sections[active] || 'Text')
      target()?.scrollIntoView({block:'nearest'})
    }
    update=()=>{
      rules.textContent=css
      find('.sb-theme').textContent=site.theme
      const palette=sheet.querySelector('.sb-colors')
      if(palette) {
        const html=colorSamples(site)
        if(palette.innerHTML!==html) palette.innerHTML=html
      }
      if(active!==selector.value) {
        active=selector.value
        highlight()
        reveal()
      }
    }
    sheet.onclick=e=>{
      if(!(e.target instanceof Element)) return
      const {edit,base,color}=e.target.closest('button')?.dataset || {}
      if(edit) {
        showPanel('Blocks')
        chooseElement(edit)
        selector.focus()
      } else if(base) {
        showPanel('Global')
        find('[name="'+base+'"]').focus()
      } else if(color) {
        showPanel('Colors')
        const index=site.styles?.palette?.findIndex(c=>c.id===color)??-1
        const target=index>=0?find('.palette-item[data-index="'+index+'"] input[type=color]'):find('[data-swatch="'+color+'"]')
        target?.focus()
      }
    }
    group.onchange=()=>{draw(group.value);matchGroup()}
    dialog.onclick=e=>{
      if(!(e.target instanceof Element)) return
      const b=e.target.closest('button')
      if(!b) return
      if(b.hasAttribute('data-save')) return dialog.close('save')
      if(b.hasAttribute('data-done')) return dialog.close()
      if(b.dataset.panel) {showPanel(b.dataset.panel);matchGroup()}
    }
    dialog.onclose=()=>{
      update=undefined
      for(const {card,slot} of cards) {
        card.hidden=false
        slot.replaceWith(card)
      }
      dialog.remove()
      launch.focus()
      if(dialog.returnValue==='save') save.click()
    }
    showPanel('Blocks')
    draw('Overview')
    update()
    dialog.showModal()
    resize()
    reveal()
  }
  return (rules:string)=>{css=rules;update?.()}
}
