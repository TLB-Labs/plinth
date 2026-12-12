import type {BlockOptions,RenderOptions,ContentControls,BlockFactory,Elements} from '../../types/blocks.ts'
import type {Site,Entry,DiscussionSettings} from '../../types/content.ts'
import { isPublic, permalink } from '../site/content.ts'
import { privacyURL } from '../admin/privacy-policy.ts'
import { translate } from '../site/i18n.ts'

const limits = ['1','3','5','10','20']
const defaults:Record<string,BlockOptions> = {
  'latest-comments':{commentLimit:'5',showDate:true,showExcerpt:true,showFeed:false},
  'post-comments-count':{showLabel:true,linkToComments:true},
  'post-comments-link':{linkLabel:'',showCount:false},
  comments:{commentsTitle:'',showCount:true,showDate:true,showFeed:true,formLabel:'',formPosition:'before'}
}

export function commentElements(block:BlockFactory):Elements {
  const item=(type:string,name:string,icon:string):Elements[string]=>[name,icon,()=>block(type,{...defaults[type]})]
  return {
    'latest-comments':item('latest-comments','Latest comments','messages-square'),
    'post-comments-count':item('post-comments-count','Comment count','message-square-text'),
    'post-comments-link':item('post-comments-link','Comments link','message-square-share'),
    comments:item('comments','Comments','message-circle')
  }
}

const isSettings=(value:unknown):value is Record<string,unknown>=>!!value && typeof value==='object' && !Array.isArray(value)
export function validDiscussion(settings:unknown):settings is DiscussionSettings|undefined {
  if (settings===undefined) return true
  if (!isSettings(settings)) return false
  const range=(value:unknown,min:number,max:number)=>value===undefined || (typeof value==='number' && Number.isInteger(value) && value>=min && value<=max)
  const terms=(value:unknown)=>value===undefined || (typeof value==='string' && value.length<=4000 && !value.includes('\0'))
  return ['posts','pages','moderate','loginRequired','approveReturning','requireName','requireEmail','trackbacks','pingbacks','notifyLinks']
    .every(key=>settings[key]===undefined || typeof settings[key]==='boolean') &&
    range(settings.closeAfterDays,0,3650) && range(settings.threadDepth,1,10) &&
    range(settings.perPage,1,100) && range(settings.maxLinks,0,100) &&
    (settings.order===undefined || settings.order==='newest' || settings.order==='oldest') &&
    terms(settings.moderationKeywords) && terms(settings.blockedKeywords)
}

export function validCommentBlock(b:BlockOptions) {
  if (!b.type || !Object.hasOwn(defaults,b.type)) return true
  return Object.entries(defaults[b.type]).every(([key,value])=>{
    const actual=b[key as keyof BlockOptions]
    if (actual===undefined) return true
    if (key==='commentLimit') return typeof actual==='string' && limits.includes(actual)
    if (key==='formPosition') return actual==='before' || actual==='after'
    return typeof actual===typeof value && (typeof actual!=='string' || actual.length<=250)
  })
}

export function commentInspector(b:BlockOptions,{group,dropdown,check,textInput}:Pick<ContentControls,'group'|'dropdown'|'check'|'textInput'>) {
  const date=()=>check('showDate','Show dates')
  const feed=()=>check('showFeed','RSS feed link')
  switch(b.type) {
    case 'latest-comments':return group('Latest comments',dropdown('commentLimit','Number of comments',limits.map(n=>[n,n]))+
      date()+check('showExcerpt','Show excerpts')+feed())
    case 'post-comments-count':return group('Comment count',check('showLabel','Include label')+check('linkToComments','Link to comments'))
    case 'post-comments-link':return group('Comments link',textInput('linkLabel','Link label')+check('showCount','Include count'))
    case 'comments':return group('Discussion',textInput('commentsTitle','Heading')+check('showCount','Include count')+date()+feed())+
      group('Comment form',textInput('formLabel','Form label')+dropdown('formPosition','Position',[['before','Before comments'],['after','After comments']]))
    default:return ''
  }
}

export function discussionOn(site:Site,page:Entry) {
  if (!page?.id || !['page','post'].includes(page.type) || !isPublic(page)) return false
  if (typeof page.comments==='boolean') return page.comments
  const settings = site.settings?.discussion
  return page.type==='post' ? settings?.posts!==false : settings?.pages===true
}

export function commentContent(site:Site,page:Entry,b:BlockOptions,{escape,edit}:Pick<RenderOptions,'escape'|'edit'>) {
  if (!b.type || !Object.hasOwn(defaults,b.type)) return
  if(typeof site.previewPart==='function') edit=true
  const root=escape(site.assetRoot||'')
  const enhanced=(markup:string)=>'<link rel="stylesheet" href="'+root+'/comments.css">'+markup+'<script type="module" src="'+root+'/comments.js"></script>'
  const settings = {...defaults[b.type],...b}
  const t=(key:string)=>escape(translate(site,key))
  const dates='data-timezone="'+escape(site.settings?.timezone || 'UTC')+'" data-date-style="'+escape(site.settings?.dateStyle || 'medium')+'"'
  const id = escape(page.id)
  const feed = settings.showFeed ? '<a class="comment-feed" type="application/rss+xml" href="/feed/comments'+
    (b.type==='comments'?'?pageId='+id:'')+'">'+t('Comments RSS')+'</a>' : ''
  if (b.type==='latest-comments') {
    if (edit) return '<div class="plinth-latest"><small>Latest comments · Up to '+escape(settings.commentLimit)+'</small>'+
      '<ol><li><strong>Reader</strong> on '+escape(page.title || 'Post title')+(settings.showDate?'<time>Today</time>':'')+
      (settings.showExcerpt?'<p>An excerpt from the latest approved comment.</p>':'')+'</li></ol>'+feed+'</div>'
    return enhanced(`<div class="plinth-latest" data-latest-comments="${escape(settings.commentLimit)}"
      data-date="${!!settings.showDate}" data-excerpt="${!!settings.showExcerpt}" ${dates}>
      <div class="comment-items"></div>${feed}</div>`)
  }
  if (!edit && !discussionOn(site,page)) return ''
  if (b.type==='comments') {
    const title = escape(settings.commentsTitle || '')
    const label = escape(settings.formLabel || translate(site,'Join the discussion'))
    if (edit) {
      const form = '<div class="comment-sample">'+label+'</div>'
      return '<section class="plinth-comments"><h2>'+(title || t('Comments'))+(settings.showCount?' (1)':'')+'</h2>'+
        (settings.formPosition==='before'?form:'')+'<article><strong>Reader</strong>'+(settings.showDate?'<time>Today</time>':'')+
        '<p>Approved comments and replies appear here.</p></article>'+(settings.formPosition==='after'?form:'')+feed+'</section>'
    }
    const policy=privacyURL(site)
    return enhanced(`<section class="plinth-comments" data-comments="${id}" aria-label="${t('Comments')}"${policy?' data-privacy-url="'+escape(policy)+'"':''}
      data-title="${title}" data-label="${label}" data-position="${escape(settings.formPosition)}"
      data-date="${!!settings.showDate}" data-count="${!!settings.showCount}" ${dates}>
      <noscript>${t('Enable JavaScript to read or post comments.')}</noscript>${feed}</section>`)
  }
  const count = (format:string)=>`<span data-comment-count="${id}" data-format="${format}"></span>`
  const link = (text:string)=>'<a href="'+escape(permalink(site,page))+'#comments">'+text+'</a>'
  if (b.type==='post-comments-count') {
    const text = edit ? (settings.showLabel?translate(site,'comments',{count:1}):'1') : count(settings.showLabel?'label':'number')
    const markup = settings.linkToComments ? link(text) : text
    return edit ? markup : enhanced(markup)
  }
  const markup = link(escape(settings.linkLabel || translate(site,'Join the discussion'))+(settings.showCount?(edit?' (1)':count('suffix')):''))
  return edit ? markup : enhanced(markup)
}
