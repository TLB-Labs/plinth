import type {Site} from '../../types/content.ts'
import type {Input} from '../../server/types.ts'
import type {ServerPlugin} from '../../server/extensions/server-extensions.ts'
import {check} from '../../server/input.ts'
import {formBlocks,publishedFormBlock} from '../../server/extensions/form-blocks.ts'
import {publishable} from '../../public/site/content.ts'
import {isSingle} from '../../public/design/layouts.ts'
import {formSiteKey} from './forms/verify.ts'
import {formDefinition,matches,resultFor,validAnswer,type Answers} from './forms/schema.ts'

export default {
  apiVersion:1,
  validatePublication({site}) {
    for(const page of [...site.pages,...site.templates||[]]) {
      if(!publishable(page) || ('enabled' in page && !page.enabled)) continue
      for(const block of formBlocks(page.children,'PlinthForms')) {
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
  const {page,item,answers}=publishedFormBlock(site,'PlinthForms',input)
  const {challenge,...base}=input
  check(Buffer.byteLength(JSON.stringify(base))<=16*1024,'The form submission is too large.',413)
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
