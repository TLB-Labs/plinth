import {translate} from './i18n.ts'

export function mountCollections(root:ParentNode,signal:AbortSignal) {
  for(const collection of root.querySelectorAll<HTMLElement>('.site [data-collection]')) {
    const tools=collection.querySelector<HTMLFieldSetElement>(':scope > .collection-tools')!
    const search=tools.querySelector('input')!
    const facet=tools.querySelector<HTMLSelectElement>('[data-facet]')
    const order=tools.querySelector<HTMLSelectElement>('[data-order]')!
    const status=tools.querySelector<HTMLElement>('[role=status]')!
    const set=collection.querySelector<HTMLElement>(':scope > .loop-set')!
    const list=set.querySelector<HTMLElement>(':scope > .entry-grid')||set
    const nav=collection.querySelector<HTMLElement>(':scope > .pagination')
    const previous=nav?.querySelector<HTMLButtonElement>('[data-filter-page="previous"]')
    const next=nav?.querySelector<HTMLButtonElement>('[data-filter-page="next"],[data-filter-page="more"]')
    const more=next?.dataset.filterPage==='more'
    const locale=collection.dataset.locale
    const fold=(value:string)=>value.toLocaleLowerCase(locale).normalize('NFD').replace(/\p{M}/gu,'')
    const index:[string,string,string[]][]=JSON.parse(collection.dataset.collection!)
    const items=index.map(([title,date,terms],i)=>({title,date,terms,key:fold(title),element:list.children[i] as HTMLElement}))
    const size=Number(collection.dataset.size)||items.length
    let page=1,current='',ordered=items
    function update() {
      if(current!==order.value) {
        current=order.value
        if(current==='az'||current==='za') {
          const collator=new Intl.Collator(locale,{numeric:true,sensitivity:'base'})
          ordered=items.toSorted((a,b)=>collator.compare(a.title,b.title)*(current==='az'?1:-1))
        } else if(current==='new'||current==='old') {
          ordered=items.toSorted((a,b)=>a.date.localeCompare(b.date)*(current==='old'?1:-1))
        } else ordered=items
        list.append(...ordered.map(item=>item.element))
      }
      const query=fold(search.value.trim())
      const term=facet?.value
      const start=more?0:(page-1)*size
      let count=0
      for(const item of ordered) {
        const match=(!query||item.key.includes(query)) && (!term||item.terms.includes(term))
        item.element.hidden=!match || count<start || count>=page*size
        if(match) count++
      }
      status.textContent=count?translate(locale,'results',{count}):translate(locale,'No matches found.')
      if(nav && next) {
        const total=Math.ceil(count/size)
        nav.hidden=total<=1
        next.disabled=page>=total
        if(previous) previous.disabled=page===1
        nav.querySelector('span')!.textContent=translate(locale,'Page {page} of {total}',{page,total})
      }
    }
    function filter() {
      page=1
      update()
    }
    tools.addEventListener('input',filter,{signal})
    tools.querySelector('button')!.addEventListener('click',()=>{
      search.value=order.value=''
      if(facet) facet.value=''
      filter()
      search.focus()
    },{signal})
    nav?.addEventListener('click',e=>{
      if(e.target!==previous && e.target!==next) return
      page+=e.target===previous?-1:1
      update()
      if(!more) set.focus()
    },{signal})
    update()
    tools.hidden=false
  }
}
