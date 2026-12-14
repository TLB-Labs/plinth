import type {Block} from '../../types/blocks.ts'
import type {Site} from '../../types/content.ts'
import type {Input} from '../../server/types.ts'
import type {ServerPlugin} from '../../server/extensions/server-extensions.ts'
import {check,record} from '../../server/input.ts'
import {isPublic,postsIndex,publishable} from '../../public/site/content.ts'
import {archiveLayout,isEdge,isSingle,layoutFor} from '../../public/design/layouts.ts'
import {formSiteKey} from './forms/verify.ts'
import {formDefinition,matches,resultFor,validAnswer,type Answers} from './forms/schema.ts'

function* forms(blocks:Block[]):Generator<Block> {
  for(const block of blocks) {
    if(block.hidden) continue
    if(block.type==='plugin-PlinthForms') yield block
    if(block.children) yield* forms(block.children)
  }
}

export default {
  apiVersion:1,
  validatePublication({site}) {
    for(const page of [...site.pages,...site.templates||[]]) {
      if(!publishable(page) || ('enabled' in page && !page.enabled)) continue
      for(const block of forms(page.children)) {
        const form=formDefinition(block.values)
        if(typeof form==='string') return page.title+' · '+form
        if(form.collect && form.spam!=='local' && !formSiteKey(form.spam))
          return page.title+' · Ask the site operator to configure both keys for '+form.spam+' or choose local spam protection.'
        if(form.collect && page.type==='template' && !isSingle(page.slug) && page.slug!=='posts-index')
          return page.title+' · Put forms that save answers on an entry or its page template.'
      }
    }
  }
} satisfies ServerPlugin

export function publishedAnswers(site:Site,input:Input) {
  const {entry,block,answers}=input
  check(typeof entry==='string' && typeof block==='string' && record(answers) &&
    Object.keys(input).every(key=>['entry','block','answers','website','challenge'].includes(key)),'Check the form submission.')
  check(!Object.hasOwn(input,'website') || input.website==='','Check the form submission.',403)
  const {challenge,...base}=input
  check(Buffer.byteLength(JSON.stringify(base))<=16*1024,'The form submission is too large.',413)
  const page=site.pages.find(p=>p.id===entry && isPublic(p))
  check(page,'Form unavailable.',404)
  const index=postsIndex(site,page)
  const layout=index?archiveLayout(site,'posts-index'):layoutFor(site,page)
  const children=index?(layout?[]:page.children.filter(isEdge)):layout?page.children.filter(b=>!isEdge(b)):page.children
  const item=Array.from(forms([...children,...layout?.children||[]])).find(b=>b.id===block)
  check(item,'Form unavailable.',404)
  const form=formDefinition(item.values)
  check(typeof form!=='string' && form.collect,'Form unavailable.',404)
  const accepted:Answers=Object.create(null)
  const pairs=[['Form',form.title],['Page',page.title]]
  for(const q of form.questions) {
    if(!matches(q,accepted)) continue
    const value=answers[q.label]
    check(Object.hasOwn(answers,q.label) && validAnswer(q,value),'Check the answer to “'+q.label+'”.')
    accepted[q.label]=value
    pairs.push([q.label,Array.isArray(value)?value.join(', '):value.trim()])
  }
  check(Object.keys(accepted).length===Object.keys(answers).length,'Unexpected form fields.')
  pairs.push(['Result',resultFor(form,accepted)])
  return {pairs,spam:form.spam}
}
