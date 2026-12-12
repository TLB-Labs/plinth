import type {Input} from '../../types.ts'
import {record} from '../../input.ts'
import {check} from '../../content/content-store.ts'

export const classicMethods=['blogger.getUsersBlogs','blogger.deletePost','metaWeblog.newPost','metaWeblog.editPost',
  'metaWeblog.getPost','metaWeblog.getRecentPosts','metaWeblog.getCategories','wp.getCategories','wp.getPage',
  'wp.getPages','wp.newPage','wp.editPage','wp.deletePage','wp.newCategory','wp.deleteCategory','wp.suggestCategories','wp.getTags']

export type MethodCall={method:string;params:unknown[];expectedType?:string}
type Run=(call:MethodCall,origin:string)=>Promise<unknown>
function listing(value:unknown):Input[] {
  check(Array.isArray(value) && value.every(record),'Invalid XML-RPC collection.',500)
  return value
}
function empty(value:unknown) {return !value || (typeof value==='string' || Array.isArray(value)) && !value.length}

function entry(data:unknown,publish:unknown,page=false) {
  check(record(data) && !Buffer.isBuffer(data) &&
    (publish===undefined || typeof publish==='boolean' || publish===0 || publish===1),'Expected a post and a publish flag.')
  check(!data.wp_password && empty(data.custom_fields) && empty(data.mt_tb_ping_urls),
    'Use the visual editor for protected posts or custom fields. Outgoing Trackbacks are disabled.')
  const result:Input={post_type:page?'page':'post',post_status:data.post_status||data.page_status||(publish?'publish':'draft')}
  for(const [from,to] of [['title','post_title'],['description','post_content'],['dateCreated','post_date'],
    ['date_created_gmt','post_date_gmt'],['mt_excerpt','post_excerpt'],['wp_slug','post_name'],['wp_post_format','post_format'],
    ['wp_page_parent_id','post_parent'],['plinth_version','plinth_version']]) {
    if(Object.hasOwn(data,from)) result[to]=data[from]
  }
  if(data.mt_text_more) {
    check(typeof data.description==='string' && typeof data.mt_text_more==='string','Supply both parts of the post.')
    result.post_content=data.description+'<!--more-->'+data.mt_text_more
  }
  if(data.mt_allow_comments!==undefined) {
    const flag=data.mt_allow_comments
    check((typeof flag==='string'||typeof flag==='number'||typeof flag==='boolean') && [true,false,0,1,'0','1','open','closed'].includes(flag),'Invalid comment flag.')
    result.comment_status=[1,'1',true,'open'].includes(flag)?'open':'closed'
  }
  if(!page && (data.categories || data.mt_keywords!==undefined)) {
    const terms:Input={}
    if(data.categories) terms.category=data.categories
    if(data.mt_keywords!==undefined) {
      check(typeof data.mt_keywords==='string','Supply comma-separated tags.')
      terms.post_tag=data.mt_keywords.split(',').map(t=>t.trim()).filter(Boolean)
    }
    result.terms_names=terms
  }
  return result
}

function classic(item:unknown) {
  check(record(item),'Invalid post response.',500)
  const data:Input={title:item.post_title,description:item.post_content,userid:item.post_author,
    link:item.link,permaLink:item.link,wp_slug:item.post_name,mt_excerpt:item.post_excerpt,
    mt_allow_comments:item.comment_status==='open'?1:0,plinth_version:item.plinth_version}
  if(item.post_date_gmt) {
    data.date_created_gmt=item.post_date_gmt
    data.dateCreated=item.post_date
  }
  if(item.post_type==='page') return {...data,page_id:item.post_id,page_status:item.post_status,wp_page_parent_id:item.post_parent}
  const names=(key:string)=>listing(item.terms).filter(t=>t.taxonomy===key).map(t=>t.name)
  return {...data,postid:item.post_id,post_status:item.post_status,wp_post_format:item.post_format,
    categories:names('category'),mt_keywords:names('post_tag').join(', ')}
}

// Legacy clients arrange IDs and credentials differently. Keep all reads and
// writes on the same authenticated path as the corresponding wp.* operation.
export async function classicCall(method:string,args:unknown[],origin:string,run:Run) {
  const [a,b,c,d,e,f]=args
  const call=(name:string,params:unknown[],expectedType?:string)=>run({method:'wp.'+name,params,expectedType},origin)
  switch(method) {
    case 'blogger.getUsersBlogs': return call('getUsersBlogs',[b,c])
    case 'blogger.deletePost': return call('deletePost',[1,c,d,b],'post')
    case 'metaWeblog.newPost': return call('newPost',[a,b,c,entry(d,e)])
    case 'metaWeblog.editPost': return call('editPost',[1,b,c,a,entry(d,e)],'post')
    case 'metaWeblog.getPost': return classic(await call('getPost',[1,b,c,a],'post'))
    case 'wp.newPage': return call('newPost',[a,b,c,entry(d,e,true)])
    case 'wp.editPage': return call('editPost',[a,c,d,b,entry(e,f,true)],'page')
    case 'wp.deletePage': return call('deletePost',[a,b,c,d],'page')
    case 'wp.getPage': return classic(await call('getPost',[a,c,d,b],'page'))
    case 'wp.getPages':
    case 'metaWeblog.getRecentPosts': {
      const post_type=method==='wp.getPages'?'page':'post'
      return listing(await call('getPosts',[a,b,c,{post_type,number:d??10}])).map(classic)
    }
    case 'wp.getCategories':
    case 'metaWeblog.getCategories':
      return listing(await call('getTerms',[a,b,c,'category'])).map(t=>({categoryId:t.term_id,categoryName:t.name,
        description:t.name,parentId:t.parent,htmlUrl:origin+'/category/'+t.slug,plinth_version:t.plinth_version}))
    case 'wp.newCategory': {
      check(record(d) && Object.hasOwn(d,'name') && !('taxonomy' in d) && !('parent' in d),'Supply category fields.')
      const {parent_id=0,...data}=d
      return Number(await call('newTerm',[a,b,c,{...data,taxonomy:'category',parent:parent_id}]))
    }
    case 'wp.deleteCategory': return call('deleteTerm',[a,b,c,'category',d,e])
    case 'wp.suggestCategories':
      return listing(await call('getTerms',[a,b,c,'category',{search:d,number:e??10}]))
        .map(t=>({category_id:Number(t.term_id),category_name:t.name}))
    case 'wp.getTags':
      return listing(await call('getTerms',[a,b,c,'post_tag'])).map(t=>({tag_id:Number(t.term_id),name:t.name,
        count:t.count,slug:t.slug,html_url:origin+'/tag/'+t.slug,plinth_version:t.plinth_version}))
  }
}
