interface NoteEntry {mark:Mark,number:string,id:string,source:string,index:number}
interface NoteOptions extends Pick<RenderOptions,'site'|'escape'|'safeURL'|'edit'> {
  scope:number|string
  resolve?:(block:Block)=>Block
}
import type {Block,Mark,Escape,TextRange,RenderOptions} from '../../types/blocks.ts'
import type {Entry} from '../../types/content.ts'
import {numberLabel,translate} from '../site/i18n.ts'

export const hasFootnotesBlock=(b:Pick<Partial<Block>,'type'|'children'>):boolean=>b.type==='footnotes' || !!b.children?.some(hasFootnotesBlock)
export const notesIn=(b:Pick<Block,'marks'|'text'>)=>(b.marks || []).filter(m=>m?.type==='footnote' && validNote(m,b.text)).sort((a,b)=>a.end-b.end)

export function validNote(m:Mark,text?:string) {
  return Number.isInteger(m.start) && m.start>=0 && m.end===m.start+1 && text!==undefined && m.end<=text.length &&
    !/\s/.test(text[m.start]) && typeof m.note==='string' &&
    m.note.length<=4096 && !!m.note.trim() && (m.url===undefined || typeof m.url==='string' && m.url.length<=4096)
}

export function setFootnote(block:Pick<Block,'marks'>,end:number,note?:string,url?:string) {
  const marks=(block.marks || []).filter(m=>m.type!=='footnote' || m.end!==end)
  if (note) marks.push({type:'footnote',start:end-1,end,note,...(url?{url}:{})})
  if (marks.length) block.marks=marks
  else delete block.marks
}

export function placeFootnotes(page:Pick<Entry,'children'|'footnotesHidden'>,item:Block) {
  const last=page.children.at(-1)
  const at=page.children.length-(last?.kind==='footer' || last?.name==='Footer'?1:0)
  page.children.splice(at,0,item)
  delete page.footnotesHidden
}

// Index only rendered content. A template, each repeated query card, and the
// current part of an entry have independent numbering and link destinations.
export function footnotes(layout:Pick<Entry,'children'|'footnotesHidden'>,{site,escape:esc,safeURL,edit,scope,resolve}:NoteOptions) {
  const entries:NoteEntry[]=[], refs=new Map<string,Map<number,NoteEntry>>(), anchors=new Set<string>()
  let slot:Block|undefined, hidden=false
  function visit(item:Block) {
    if (item.hidden) {
      if (hasFootnotesBlock(item)) hidden=true
      return
    }
    if (item.type==='footnotes') slot ??= item
    if (item.anchor) anchors.add(item.anchor)
    if (Array.isArray(item.marks) && item.marks.some(m=>m?.type==='footnote')) {
      const b=item.bindings && resolve?resolve(item):item
      const notes=notesIn(b)
      const positions=new Map<number,NoteEntry>()
      for (const [index,mark] of notes.entries()) {
        const number=numberLabel(site,entries.length+1)
        const id='plinth-fn-'+scope+'-'+String(item.id).replace(/[^\w-]/g,'')+'-'+index
        const entry={mark,number,id,source:item.id,index}
        entries.push(entry)
        positions.set(mark.end,entry)
      }
      if (positions.size) refs.set(item.id,positions)
    }
    if (item.type==='section') item.children!.forEach(visit)
  }
  layout.children.forEach(visit)
  for (const entry of entries) {
    while (anchors.has(entry.id) || anchors.has(entry.id+'-ref')) entry.id+='-note'
  }
  const automatic=!slot && !hidden && !layout.footnotesHidden
  const t=(key:string,number='')=>esc(translate(site,key,{number}))
  function button(entry:NoteEntry,body:string,label='') {
    return '<button type="button" data-footnote="'+esc(entry.source)+'" data-note="'+entry.index+
      '" aria-label="Edit footnote '+entry.number+label+'">'+body+'</button>'
  }
  function reference(b:Block) {
    const positions=refs.get(b.id)
    if (!positions) return
    return (mark:Mark,offset=0)=>{
      const entry=positions.get(mark.end+offset)
      if (!entry) return ''
      const {number,id}=entry
      const label=t('Footnote {number}',number)
      const text=edit?button(entry,number):slot || automatic?
        '<a id="'+id+'-ref" href="#'+id+'" aria-label="'+label+'" role="doc-noteref">'+number+'</a>':
        '<span role="note" aria-label="'+label+'">'+number+'</span>'
      return '<sup class="note-ref">'+text+'</sup>'
    }
  }
  function section(b?:Block) {
    if (slot!==b) return edit?'<span class="empty-block">Footnotes are shown in the first Footnotes block.</span>':''
    if (!entries.length) return edit?'<span class="empty-block">Select words in a text block, then choose Footnote in the toolbar.</span>':''
    const title=t('Footnotes')
    return '<section class="note-list" role="doc-endnotes" aria-label="'+title+'"><h2>'+title+'</h2><ol>'+
      entries.map(entry=>{
        const {mark,number,id}=entry
        const href=mark.url && safeURL(mark.url)
        const text='<span>'+esc(mark.note)+'</span>'
        const link=href && href!=='#'?' <a href="'+href+'">'+t('Source')+'</a>':''
        const back=' <a href="#'+id+'-ref" role="doc-backlink" aria-label="'+t('Return to reference {number}',number)+'">↩</a>'
        return edit?'<li>'+button(entry,text,'. '+esc(mark.note))+(link?' · '+t('Source'):'')+'</li>':
          '<li id="'+id+'" tabindex="-1">'+text+link+back+'</li>'
      }).join('')+'</ol></section>'
  }
  return {reference,section,append:()=>automatic && entries.length?section():''}
}

export function footnoteDialog(block:Block,end:number,range:TextRange|undefined,{page,find,openDialog,dialog,remember,changed,escape:esc,safeURL}:{
  page:Entry, find:(id:string)=>{item:Block}|undefined, dialog:HTMLDialogElement,
  openDialog:(title:string,html:string,submit:(data:Record<string,string>,form:HTMLFormElement)=>boolean|void)=>void
  remember:(field?:string,range?:TextRange)=>void, changed:()=>void, escape:Escape, safeURL:Escape
}) {
  const existing=notesIn(block).find(m=>m.end===end)
  const excerpt=block.text!.slice(Math.max(0,end-65),end)
  function apply(note?:string,url?:string) {
    if (find(block.id)?.item!==block || existing && !block.marks?.includes(existing)) return
    remember(undefined,range)
    setFootnote(block,end,note,url)
    if (note && !existing && !hasFootnotesBlock(page)) {
      placeFootnotes(page,{id:crypto.randomUUID(),type:'footnotes',size:15})
    }
    changed()
  }
  openDialog(existing?'Edit footnote':'Add footnote','<p class="note-excerpt">“'+esc(excerpt)+'”</p>'+
    '<label>Note<textarea name="note" maxlength="4096" rows="4" required autofocus>'+esc(existing?.note || '')+'</textarea></label>'+
    '<label>Source link (optional)<input name="url" maxlength="4096" placeholder="/page or https://…" value="'+esc(existing?.url || '')+'"></label>'+
    (existing?'<button type="button" class="danger" data-delete-note>Delete footnote</button>':''),
    ({note,url},form)=>{
      note=note.trim()
      url=url.trim()
      if (!note || url && safeURL(url)==='#') {
        const field=form.querySelector<HTMLInputElement|HTMLTextAreaElement>(!note?'[name=note]':'[name=url]')!
        field.setCustomValidity(!note?'Enter a note.':'Choose a page, anchor or valid web, email or telephone link.')
        field.reportValidity()
        field.oninput=()=>field.setCustomValidity('')
        return false
      }
      apply(note,url)
    })
  if (existing) dialog.querySelector<HTMLButtonElement>('[data-delete-note]')!.onclick=()=>{apply();dialog.close()}
}
