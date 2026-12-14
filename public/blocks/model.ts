import type {Block,BlockOptions,Elements,Section} from '../../types/blocks.ts'
import type {Entry,Site,MenuItem} from '../../types/content.ts'
import {permalink,walkBlocks} from '../site/content.ts'
import { commentElements } from './comment-blocks.ts'
import { storyElements } from './story.ts'
import { widgetElements } from './widgets.ts'
import { blockElements } from './blocks.ts'

export const images = ['/images/coast.webp', '/images/courtyard.webp', '/images/interior.webp']
export const id = ():string => crypto.randomUUID()
export function block<T extends string,O extends BlockOptions>(type:T,options:O):Block & {type:T} & O
export function block<T extends string>(type:T):Block & {type:T}
export function block(type:string,options:BlockOptions={}):Block {
  return { id: id(), type, ...options }
}
export function section<O extends BlockOptions>(name:string,children:Block[],options:O):Section & O
export function section(name:string,children:Block[]):Section
export function section(name:string,children:Block[],options:BlockOptions={}):Section {
  return block('section', { name, children, padding: [56, 65, 56, 65], gap: 24, ...options })
}
const heading = (text:string, size = 40) => block('heading', { text, size })
const paragraph = (text:string) => block('paragraph', { text, size: 18 })
const link = (text:string, url:string, options?:BlockOptions) => block('link', { text, url, ...options })
const image = (src:string, alt:string) => block('image', { src, alt })
const button = (text:string, url:string) => block('button', { text, url, arrow: true, bg: '#191915', color: '#ffffff', radius: 50 })
const header = () => section('Header', [
  block('brand', { text: 'Forma', url: '/' }),
  block('nav', { name: 'Navigation', children: [link('Projects', '/projects'), link('Studio', '/studio'), link('Journal', '/journal')] }),
  block('button', { text: 'Contact', url: '#contact', arrow: true, outline: true, radius: 50 })
], { row: true, align: 'center', justify: 'space-between', padding: [20, 65, 20, 65], kind: 'header' })
const footer = () => section('Footer', [
  block('brand', { text: 'Forma', url: '/' }),
  link('hello@forma.studio', 'mailto:hello@forma.studio', { arrow: true })
], { kind:'footer', anchor: 'contact', row: true, justify: 'space-between', align: 'center', bg: '#1c1d19', color: '#ffffff' })
const hero = () => section('Hero section', [
  block('heading', { text: 'Spaces that\ninspire.', size: 84, level: 1 }),
  block('paragraph', { text: 'Architecture and interiors shaped by\nlight, material, and place.', size: 22 }),
  { ...button('Explore projects', '/projects'), bg: '#ffffff', color: '#171715' }
], { slides: [...images], overlay: 24, color: '#ffffff', minHeight: 555, justify: 'center', gap: 26 })
const project = (title:string, src:string) => section(title, [image(src, title), heading(title, 26)], { gap: 16, padding: [0,0,0,0] })
const tile = (title:string,src:string) => section(title,[heading(title,25)],{
  slides:[src],overlay:38,color:'#ffffff',justify:'end',padding:[24,24,24,24],minHeight:270
})
const projects = (all = false) => section(all ? 'Projects' : 'Selected projects', [
  section('Section title', all ? [{...heading('Projects', 60),level:1}] :
    [heading('Selected projects', 39), link('All projects', '/projects', { arrow: true })],
  { row: true, align: 'center', justify: 'space-between', padding: [0,0,0,0] }),
  section('Project grid', [project('Courtyard House', images[1]), project('Woodland Retreat', images[2])],
    { row: true, grid: true, padding: [0,0,0,0] }),
  ...(all ? [project('Coastal Residence', images[0])] : [])
], { gap: 32, anchor: 'projects', padding: [60,65,60,65] })
const studio = (level=2) => section('Studio', [
  {...heading('Studio'),level}, paragraph('Forma is an independent architecture and interiors practice based in California. We design quiet, enduring spaces in close collaboration with the people who inhabit them.'), link('Get in touch', '#contact', { arrow: true })
], { bg: '#f1f0ea' })

export function newPage(title:string, slug:string, sections:Block[], type = 'page'):Entry {
  return { id: id(), title, slug, type, description: '', children: [header(), ...sections, footer()] }
}
export function blankStarter():Site {
  return { name:'My site', theme:'Forma', plugins:[], pages:[
    { id:id(), title:'Home', slug:'', type:'page', description:'', children:[] }
  ] }
}
export function homeMenuItems(site:Site):MenuItem[] {
  let source:Block|undefined
  walkBlocks(site.pages[0],b=>{if(!source && b.type==='nav') source=b})
  const entries=new Map(site.pages.map(page=>[permalink(site,page),page.id]))
  return (source?.children||[]).filter(b=>b.type==='link').map(b=>{
    const url=b.url || ''
    return {id:id(),text:b.text || '',url,external:!!b.external,entryId:entries.get(url.split(/[?#]/)[0])}
  })
}
export function starter():Site {
  const site:Site={ name: 'Forma Studio', theme: 'Forma', plugins: ['Quote'], pages: [
    newPage('Home', '', [hero(), projects(), studio()]),
    newPage('Projects', 'projects', [projects(true)]),
    newPage('Studio', 'studio', [studio(1), image(images[0], 'Our work on the California coast')]),
    newPage('Journal', 'journal', [section('Journal', [{...heading('Journal',60),level:1}, block('posts')])]),
    newPage('Designing for light', 'designing-for-light', [section('Article', [
      {...heading('Designing for light',58),level:1}, image(images[2], 'Soft light in the living room'),
      paragraph('We begin with the path of the sun. In this woodland home, a deep overhang softens the midday glare while letting late afternoon light reach the far wall. The grain of the timber comes alive as the light moves across the room.')
    ])], 'post')
  ] }
  site.primaryMenu=id()
  site.menus=[{id:site.primaryMenu,name:'Main navigation',items:homeMenuItems(site)}]
  return site
}
export const elements:Elements = {
  ...blockElements(block,images),
  footnotes:['Footnotes','list-ordered',()=>block('footnotes',{size:15})],
  ...storyElements(block),
  ...widgetElements(block),
  ...commentElements(block),
  section: ['Section', 'square-dashed', () => section('Section', [], { minHeight: 160 })],
  group: ['Group','group',()=>section('Group',[],{layoutMode:'stack',minHeight:120,padding:[0,0,0,0]})],
  stack: ['Stack','rows-3',()=>section('Stack',[heading('Our studio',36),paragraph('An independent practice working across architecture and interiors.'),link('Meet the team','/studio',{arrow:true})],
    {layoutMode:'stack',gap:18,padding:[0,0,0,0]})],
  row: ['Row','columns-3',()=>section('Row',[button('View projects','/projects'),link('About the studio','/studio',{arrow:true})],
    {layoutMode:'row',align:'center',wrap:true,padding:[0,0,0,0]})],
  columns: ['Columns', 'columns-2', () => section('Columns', [project('Column one', images[1]), project('Column two', images[2])],
    {layoutMode:'grid',gridColumns:2,align:'stretch',mobile:{gridColumns:1}})],
  grid: ['Grid','layout-grid',()=>section('Grid',[tile('Courtyard House',images[1]),tile('Woodland Retreat',images[2]),tile('Coastal Residence',images[0])],
    {layoutMode:'grid',gridColumns:3,align:'stretch',tablet:{gridColumns:2},mobile:{gridColumns:1}})],
  heading: ['Heading', 'type', () => heading('New heading')],
  paragraph: ['Paragraph', 'align-left', () => paragraph('Add your text here.')],
  button: ['Button', 'rectangle-horizontal', () => button('Learn more', '/')],
  link: ['Link', 'link', () => link('New link', '/')],
  image: ['Image', 'image', () => image(images[0], '')],
  hero: ['Hero section', 'panel-top', hero],
  header: ['Header', 'panel-top', header],
  nav: ['Navigation', 'menu', () => block('nav', { children: [link('Home', '/')] })],
  brand: ['Brand', 'shapes', () => block('brand', { text: 'Forma', url: '/' })],
  posts: ['Post list', 'newspaper', () => block('posts')],
  search: ['Search','search',()=>block('search',{placeholder:''})],
  'post-title': ['Post title','heading-1',()=>block('post-title',{size:55,level:1})],
  'post-content':['Entry content','file-text',()=>block('post-content',{locked:true})],
  'query-results':['Query results','list-filter',()=>block('query-results',{showImage:true,showDate:true,showExcerpt:true,locked:true})],
  'query-pagination':['Pagination','between-horizontal-start',()=>block('query-pagination')],
  'archive-description':['Archive description','text-quote',()=>block('archive-description',{size:20})],
  'post-meta': ['Post details','calendar-days',()=>block('post-meta',{date:true,author:true,terms:true})],
  'post-format': ['Post format','shapes',()=>block('post-format',{link:true})],
  'featured-image': ['Featured image','image-plus',()=>block('featured-image')],
  'post-excerpt': ['Excerpt','text-quote',()=>block('post-excerpt',{size:20})],
  'site-title': ['Site title','house',()=>block('site-title',{size:28})],
  'site-tagline': ['Site tagline','captions',()=>block('site-tagline')],
  'site-logo': ['Site logo','scan',()=>block('site-logo',{width:15})],
  'page-list': ['Page list','list-tree',()=>block('page-list')],
  'post-terms': ['Categories','tags',()=>block('post-terms',{taxonomy:'categories'})],
  'post-navigation': ['Post links','arrow-left-right',()=>block('post-navigation')],
  'custom-field': ['Custom field','braces',()=>block('custom-field',{field:'',size:18})],
  'archive-list': ['Archives','archive',()=>block('archive-list')],
  footer: ['Footer', 'panel-bottom', footer]
}
export function copy<T extends {id:string,children?:Block[]}>(item:T):T {
  const clone = structuredClone(item)
  clone.id = id()
  if (item.children) clone.children = item.children.map(copy)
  return clone
}
