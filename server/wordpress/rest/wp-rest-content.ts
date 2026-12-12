import type {DB,Discussion,Site,Entry,Input} from '../../types.ts'
import type {TypeRow,AuthorRow,TermRow,EntryRow,Group,MediaRow,Snapshot} from './wp-rest-model.ts'
import type {CommentRow} from './wp-rest-comments.ts'
import {found,type Fields} from './wp-rest-query.ts'
import {acceptsReference,closed} from '../../content/discussion.ts'
import {discussionOn} from '../../../public/blocks/comment-blocks.ts'
import {permalink,textContent} from '../../../public/site/content.ts'
import {localDate} from '../../../public/content/entry.ts'
import {cleanHTML} from '../../../public/site/html.ts'
import {isEdge} from '../../../public/design/layouts.ts'
import {escape,mediaURL,renderPage,safeURL} from '../../../public/site/render.ts'
import {imageInfo} from '../../../public/site/responsive-image.ts'
import {termBase} from '../../../public/content/taxonomies.ts'
import {comments} from './wp-rest-comments.ts'

type Link={href:string;embeddable?:boolean;taxonomy?:string}
export type ReaderContext={view:Snapshot;origin:string;params:URLSearchParams;fields:Fields;discussion:Pick<Discussion,'visible'>;db:DB}
const paragraph=(text:string)=>text?'<p>'+escape(text).replaceAll('\n','<br>')+'</p>':''
const rendered=(value:string)=>({rendered:value,protected:false})
export function content(site:Site,page:Entry,origin:string) {
  // Render the body in isolation. No template, editor metadata, navigation,
  // scripts or executable plugin markup travels with the reader response.
  const children=page.children.filter(b=>!isEdge(b) && b.type!=='nav').map(b=>{
    if(b.type!=='section' || b.children?.[0]?.type!=='post-title') return b
    return {...b,children:b.children.slice(b.children[1]?.type==='post-meta'?2:1)}
  })
  const html=renderPage(site,{...page,children},{},false,{fragment:true})
  return cleanHTML(html,{escape,mediaURL:src=>mediaURL(src)?origin+src:'',safeURL:url=>{
    if(typeof url!=='string' || safeURL(url)==='#' || /^(mailto|tel):/i.test(url)) return '#'
    try {
      const href=new URL(url,origin)
      if(href.username || href.password || /(?:pass|nonce|token|secret|key|signature)=/i.test(href.search)) return '#'
      return safeURL(href.href)
    } catch {return '#'}
  }})
}

export function representations({view,origin,params,fields,discussion,db}:ReaderContext,library:Snapshot['media']) {
  const {site,types,taxonomies}=view
  const endpoint=origin+'/wp-json/wp/v2/'
  const compact=params.get('context')==='embed'
  const href=(path:string,embeddable=false)=>({href:endpoint+path,...(embeddable?{embeddable:true}:{})})
  const links=(base:string,id:number|string):Record<string,Link[]>=>({self:[href(base+'/'+id)],collection:[href(base)]})
  const path=(page:Entry)=>origin+permalink(site,page)
  const typeBase=(type:string)=>found(types.find(t=>t.slug===type)).base
  const termLink=(t:TermRow)=>origin+termBase(t.group.key)+t.slug
  const timezone=site.settings?.timezone||'UTC'
  function dates(value:string,key='date') {
    const utc=value?new Date(value).toISOString().slice(0,19):null
    return {[key]:utc?localDate(value,timezone)+utc.slice(16):null,[key+'_gmt']:utc}
  }
  function user(row:AuthorRow) {
    const {id,slug,profile}=row
    const avatar=mediaURL(profile.avatar)
    return {id,name:profile.name,slug,url:profile.url||'',description:profile.bio||'',link:origin+(row.archive?'/author/'+profile.id:'/'),
      avatar_urls:avatar?{24:origin+avatar,48:origin+avatar,96:origin+avatar}:{},_links:links('users',id)}
  }
  function term(row:TermRow,embed=false):Input {
    const {id,name,slug,description,count,parent,group}=row
    const refs=links(group.base,id)
    refs.about=[href('taxonomies/'+group.slug)]
    refs['wp:post_type']=group.types.map(type=>href(typeBase(type)+'?'+group.base+'='+id))
    const data:Input={id,count,description,name,slug,taxonomy:group.slug,link:termLink(row),_links:refs}
    if(group.hierarchical) data.parent=parent
    if(parent) {
      refs.up=[href(group.base+'/'+parent,true)]
      if(!embed && fields.embeds('up')) data._embedded={up:[term(found(group.byID.get(parent)),true)]}
    }
    return data
  }
  function media(row:MediaRow) {
    const {id,alt,slug,src,mime,width,height,size,created}=row
    const source_url=origin+src
    const details={file:src.split('/').pop(),filesize:size}
    const image=imageInfo(row)
    if(image) {
      const sizes:Record<string,{file?:string;width:number|null;height:number|null;mime_type:string;source_url:string}>={}
      for(const [i,variant] of image.variants.entries()) {
        const name=['thumbnail','medium','large'][i]||'plinth-'+variant.width
        sizes[name]={file:variant.src.split('/').pop(),width:variant.width,height:variant.height,
          mime_type:'image/webp',source_url:origin+variant.src}
      }
      sizes.full={file:details.file,width,height,mime_type:mime,source_url}
      Object.assign(details,{width,height,sizes})
    }
    return {id,...dates(created),...dates(created,'modified'),slug,status:'inherit',type:'attachment',
      link:source_url,guid:{rendered:source_url},title:{rendered:escape(alt||slug)},author:0,post:null,caption:{rendered:''},
      description:{rendered:''},alt_text:alt,media_type:mime.startsWith('image/')?'image':'file',mime_type:mime,
      media_details:details,source_url,_links:links('media',id)}
  }
  function comment(row:CommentRow,embed=false):Input {
    const post=found(view.byLocal.get(row.pageId))
    const refs=links('comments',row.id)
    refs.up=[href(typeBase(post.type)+'/'+post.id,true)]
    if(row.parent) refs['in-reply-to']=[href('comments/'+row.parent,true)]
    const data:Input={id:row.id,post:post.id,parent:row.parent||0,author:0,author_name:row.erased?'Anonymous':row.name,
      author_url:'',...dates(row.created),content:{rendered:paragraph(row.erased?'[Comment removed]':row.text)},
      link:path(post.page)+'#comment-'+row.anchor,status:'approved',type:row.type,_links:refs}
    if(!embed && fields.embeds('up')) data._embedded={up:[entry(post,true)]}
    return data
  }
  function entry(row:EntryRow,embed=false):Input {
    const {id,page,slug,author,parent}=row
    const link=path(page),base=typeBase(row.type),refs=links(base,id)
    refs.about=[href('types/'+row.type)]
    const enabled=discussionOn(site,page),open=enabled && !closed(site,page)
    const featured=page.featuredImage && (embed || fields.wants('featured_media') || fields.wants('_links') || fields.embeds('wp:featuredmedia')) ?
      library().bySrc.get(page.featuredImage):undefined
    const data:Input={id,...dates(row.date),...dates(row.modified,'modified'),guid:{rendered:link},slug,status:'publish',type:row.type,
      link,title:{rendered:escape(page.title)},author,featured_media:featured?.id||0,comment_status:open?'open':'closed',
      ping_status:acceptsReference(site,page) && (site.settings?.discussion?.trackbacks || site.settings?.discussion?.pingbacks)?'open':'closed',
      template:'',...Object.fromEntries(row.terms),_links:refs}
    if(page.type==='page') Object.assign(data,{parent,menu_order:row.position})
    if(page.type==='post') Object.assign(data,{format:page.postFormat||'standard',sticky:!!page.sticky})
    if(!embed && !compact && fields.wants('content')) data.content=rendered(content(site,page,origin))
    if(embed || fields.wants('excerpt')) {
      const excerpt=page.excerpt || textContent(page,true).trim().split(/\s+/).slice(0,55).join(' ')
      data.excerpt=rendered(paragraph(excerpt))
    }
    const related:Record<string,unknown[]>={}
    function relation(key:string,href:Link,read:()=>unknown) {
      refs[key]=[href]
      if(!embed && fields.embeds(key)) related[key]=[read()]
    }
    if(author) relation('author',href('users/'+author,true),()=>user(found(view.byUser.get(author))))
    if(parent) relation('up',href('pages/'+parent,true),()=>entry(found(view.byID.get(parent)),true))
    if(featured) relation('wp:featuredmedia',href('media/'+featured.id,true),()=>media(featured))
    if(enabled) relation('replies',href('comments?post='+id,true),()=>{
      const rows=comments(db,discussion,view,new URLSearchParams({post:String(id)}),null,{size:5,offset:0}).rows
      return rows.map(c=>comment(c,true))
    })
    for(const group of taxonomies) if(row.terms.has(group.base)) {
      const ref={...href(group.base+'?post='+id,true),taxonomy:group.slug}
      refs['wp:term']??=[]
      refs['wp:term'].push(ref)
      if(!embed && fields.embeds('wp:term')) {
        const items=(row.terms.get(group.base)||[]).slice(0,100).map(id=>term(found(group.byID.get(id)),true))
        related['wp:term']??=[]
        related['wp:term'].push(items)
      }
    }
    if(Object.keys(related).length) data._embedded=related
    return data
  }
  function search(row:EntryRow|TermRow) {
    const {id}=row
    const post='page' in row
    const base=post?typeBase(row.type):row.group.base
    const result:Input={id,title:escape(post?row.page.title:row.name),url:post?path(row.page):termLink(row),
      type:post?'post':'term',subtype:post?row.type:row.group.slug,_links:{self:[href(base+'/'+id,true)],collection:[href('search')]}}
    if(fields.embeds('self')) result._embedded={self:[post?entry(row,true):term(row,true)]}
    return result
  }
  return {entry,term,media,search,users:user,comments:comment,
    types:(t:TypeRow)=>({slug:t.slug,name:t.name,description:'',hierarchical:t.slug==='page',rest_base:t.base,rest_namespace:'wp/v2',
      taxonomies:taxonomies.filter(g=>g.types.includes(t.slug)).map(g=>g.slug),_links:{...links('types',t.slug),'wp:items':[href(t.base)]}}),
    taxonomies:(g:Group)=>({slug:g.slug,name:g.name,description:'',hierarchical:g.hierarchical,types:g.types,rest_base:g.base,rest_namespace:'wp/v2',
      _links:{...links('taxonomies',g.slug),'wp:items':[href(g.base)]}})}
}
