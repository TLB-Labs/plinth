import type {Block,Input,Site} from '../types.ts'
import {check,record} from '../input.ts'
import {isPublic,postsIndex} from '../../public/site/content.ts'
import {archiveLayout,isEdge,layoutFor} from '../../public/design/layouts.ts'

export function* formBlocks(blocks:Block[],id:string):Generator<Block> {
  for(const block of blocks) {
    if(block.hidden) continue
    if(block.type==='plugin-'+id) yield block
    if(block.children) yield* formBlocks(block.children,id)
  }
}

// Resolve the submitted instance against the same public entry and active
// layout used by the renderer. Never trust a client-supplied field list.
export function publishedFormBlock(site:Site,id:string,input:Input) {
  const {entry,block,answers}=input
  check(typeof entry==='string' && typeof block==='string' && record(answers) &&
    Object.keys(input).every(key=>['entry','block','answers','website'].includes(key) ||
      (key==='challenge' && id==='PlinthForms')),'Check the form submission.')
  check(!Object.hasOwn(input,'website') || input.website==='','Check the form submission.',403)
  const page=site.pages.find(p=>p.id===entry && isPublic(p))
  check(page,'Form unavailable.',404)
  const index=postsIndex(site,page)
  const layout=index?archiveLayout(site,'posts-index'):layoutFor(site,page)
  const children=index?(layout?[]:page.children.filter(isEdge)):layout?page.children.filter(b=>!isEdge(b)):page.children
  for(const item of formBlocks([...children,...layout?.children||[]],id)) {
    if(item.id===block) return {page,item,answers}
  }
  throw Object.assign(new Error('Form unavailable.'),{status:404})
}
