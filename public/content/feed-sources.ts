import type {FeedSource} from '../../types/content.ts'
import {required,errorMessage} from '../admin/manage-ui.ts'
import {bt} from '../editor/builder-i18n.ts'
import {escape as esc} from '../site/render.ts'

type FeedOptions={
  sources:FeedSource[]
  dialog:HTMLDialogElement
  openDialog:(title:string,body:string)=>void
  request:(path:'feeds',data:object)=>Promise<{sources:FeedSource[],id?:string}>
  onChange:(sources:FeedSource[],id?:string|null)=>void
  safeMode?:boolean
}
export function manageFeeds({sources,dialog,openDialog,request,onChange,safeMode}:FeedOptions) {
  const button=(key:string,label:string,cls='secondary')=>'<button type="button" data-feed="'+key+'" class="'+cls+'">'+esc(bt(label))+'</button>'
  const status=(feed:FeedSource)=>feed.failed?bt('Using the last successful copy'):feed.url?bt(feed.automatic?'Every 12 hours':'Manual refresh'):bt('XML file')
  function view() {
    const list=sources.map((feed,i)=>'<article class="card" data-index="'+i+'"><strong>'+esc(feed.title)+'</strong>'+
      '<small>'+esc(status(feed))+' · '+esc(bt('{count} items',{count:feed.entries.length}))+'</small>'+
      (feed.url?'<small>'+esc(feed.url)+'</small>':'')+
      '<div>'+button('use','Use feed','primary')+
      (feed.url?(!safeMode?button('refresh','Refresh now'):'')+(feed.automatic || !safeMode?button('automatic',feed.automatic?'Stop automatic refresh':'Refresh every 12 hours'):''):'')+
      button('remove','Remove')+'</div></article>').join('')
    openDialog(bt('Manage feeds'),'<div class="feed-manager">'+
      '<p>'+esc(bt('Feed sources are shared with all writers. Refreshing a source also updates published pages that use it.'))+'</p>'+
      '<div class="card">'+(safeMode?'':'<label>'+esc(bt('Public RSS or Atom URL'))+'<input type="url" placeholder="https://example.com/feed.xml" name="feed-url"></label>'+
        button('load','Fetch and use feed'))+'<label>'+esc(bt('Local XML file'))+'<input type="file" name="feed-file" accept=".xml,.atom,.rss,application/xml,text/xml"></label>'+
      button('import','Import and use feed')+'</div><div role="alert" hidden></div>'+list+'</div>')
    const panel=required(dialog,'.feed-manager'),error=required(panel,'[role=alert]')
    panel.onclick=async event=>{
      const button=event.target instanceof Element && event.target.closest<HTMLElement>('[data-feed]')
      if(!button) return
      const action=button.dataset.feed
      const feed=sources[Number(button.closest('article')?.dataset.index)]
      if(action==='use') {
        onChange(sources,feed.id)
        dialog.close()
        return
      }
      let data
      error.hidden=true
      const buttons=panel.querySelectorAll('button')
      for(const control of buttons) control.disabled=true
      try {
        if(action==='import') {
          const file=required<HTMLInputElement>(panel,'[name=feed-file]').files?.[0]
          if(!file || file.size>1024*1024) throw Error(bt('Choose a feed XML file up to 1 MiB.'))
          data={action:'add',xml:new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
        } else if(action==='load') data={action:'add',url:required<HTMLInputElement>(panel,'[name=feed-url]').value.trim()}
        else {
          if(action==='remove' && !confirm(bt('Remove this feed from the library?'))) return
          if(action==='automatic' && !feed.automatic && !confirm(bt('Fetch this public URL every 12 hours while the published site uses it?'))) return
          data={action,id:feed.id,enabled:!feed.automatic}
        }
        const result=await request('feeds',data)
        sources=result.sources
        const visible=dialog.open && panel.isConnected
        onChange(sources,visible?result.id:null)
        if(visible) {
          dialog.close()
          if(!result.id) view()
        }
      } catch(err) {
        error.hidden=false
        error.textContent=bt(errorMessage(err))
        error.scrollIntoView({block:'nearest'})
      } finally {for(const control of buttons) control.disabled=false}
    }
  }
  view()
}
