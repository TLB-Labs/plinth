import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import type {Block,BlockStyle} from '../../types/blocks.ts'
import type {Input} from '../types.ts'
import {check,checkDraftKeys,record} from '../input.ts'

// Source editing accepts the same fields as the visual inspector. Keep the
// field names and JSON shapes in sync with the shared TypeScript contracts.
// The regular draft validator checks the actual block-specific constraints.
type Shape<T>={[K in keyof T]-?:NonNullable<T[K]> extends string?'string':
  NonNullable<T[K]> extends number?'number':NonNullable<T[K]> extends boolean?'boolean':
  NonNullable<T[K]> extends unknown[]?'array':NonNullable<T[K]> extends object?'object':'number|string'}
const styles={
  hidden:'boolean',fullHeight:'boolean',stickToTop:'boolean',stickyOffset:'number',size:'number',leading:'number',
  tracking:'number',weight:'number',textAlign:'string',font:'string',width:'number',maxWidth:'number',
  minHeight:'number',contentWidth:'number',padding:'array',margin:'array',borderWidth:'array',
  borderStyle:'string',radius:'number',shadow:'string',align:'string',selfAlign:'string',justify:'string',
  gap:'number',rowGap:'number',row:'boolean',grid:'boolean',wrap:'boolean',layoutMode:'string',
  gridColumns:'number',gridPattern:'string',gridSpan:'number',gridRowSpan:'number',color:'string',
  colorRef:'string',borderColor:'string',borderColorRef:'string',bg:'string',bgRef:'string',bgStart:'string',
  bgStartRef:'string',bgEnd:'string',bgEndRef:'string',bgFill:'string',bgAngle:'number',bgOpacity:'number',
  fillStart:'string',fillStartRef:'string',fillEnd:'string',fillEndRef:'string',fillAngle:'number',
  textFill:'string',textShadow:'string',overlay:'number',outline:'boolean',values:'object'
} satisfies Shape<BlockStyle>
const fields={
  ...styles,
  id:'string',type:'string',name:'string',kind:'string',anchor:'string',cssClass:'string',children:'array',
  locked:'boolean',contentOnly:'boolean',hideDesktop:'boolean',tablet:'object',mobile:'object',
  syncId:'string',syncKey:'string',syncFields:'array',bindings:'object',text:'string',marks:'array',
  level:'number',title:'string',caption:'string',label:'string',placeholder:'string',summary:'string',
  citation:'string',formula:'string',html:'string',shortcode:'string',open:'boolean',multiple:'boolean',copyCode:'boolean',checklist:'boolean',
  active:'number',start:'number',headerRow:'boolean',footerRow:'boolean',fixedLayout:'boolean',columnAlignments:'array',
  striped:'boolean',rows:'array',lineStyle:'string',
  thickness:'number',height:'number',url:'string',external:'boolean',arrow:'boolean',glyph:'string',
  showLabels:'boolean',src:'string',source:'string',alt:'string',ratio:'string',photo:'object',
  slides:'array',coverSource:'string',coverVideo:'string',items:'array',galleryMode:'string',minTileWidth:'number',columns:'number|string',
  mobileColumns:'string',tabletColumns:'string',gutter:'number',crop:'boolean',mediaRight:'boolean',
  fileLabel:'string',mediaLabel:'string',poster:'string',preload:'string',tracks:'array',transcript:'string',
  download:'boolean',playsInline:'boolean',loop:'boolean',muted:'boolean',menuId:'string',collapse:'string',
  cardId:'string',pager:'string',visitorFilter:'string',offset:'number',perPage:'number',limit:'number',sort:'string',
  sticky:'string',postType:'string',postFormat:'string',category:'string',tag:'string',authorId:'string',
  taxonomy:'string',term:'string',field:'string',exclude:'string',excludeCurrent:'boolean',
  showImage:'boolean',showDate:'boolean',showExcerpt:'boolean',automatic:'boolean',link:'boolean',
  author:'boolean',date:'boolean',terms:'boolean',showAvatar:'boolean',archiveLink:'boolean',
  avatarSize:'string',showWebsite:'boolean',showCurrent:'boolean',showCounts:'boolean',showEmpty:'boolean',
  monthSource:'string',weekStarts:'string',showMonths:'boolean',speed:'string',dateKind:'string',
  customDate:'string',dateFormat:'string',showTime:'boolean',direction:'string',destination:'string',linkLabel:'string',separator:'string',
  feedId:'string',feedCount:'string',feedColumns:'string',feedAuthor:'boolean',feedDate:'boolean',
  feedExcerpt:'boolean',feedWords:'string',commentLimit:'string',showFeed:'boolean',showLabel:'boolean',
  linkToComments:'boolean',showCount:'boolean',commentsTitle:'string',formLabel:'string',
  formPosition:'string'
} satisfies Shape<Block>

function checkFields(value:Input,allowed:Record<string,string>,path:string) {
  for (const [key,field] of Object.entries(value)) {
    check(Object.hasOwn(allowed,key),path+' has an unknown field “'+key+'”.')
    const kind=allowed[key]
    const valid=kind==='array'?Array.isArray(field):kind==='object'?record(field):
      kind==='number|string'?typeof field==='string' || Number.isFinite(field):
      kind==='number'?Number.isFinite(field):typeof field===kind
    check(valid,path+'.'+key+' has the wrong value type.')
    if (key==='tablet' || key==='mobile') {
      check(record(field))
      checkFields(field,styles,path+'.'+key)
    }
  }
}

function readBlocks(items:unknown,path:string):asserts items is Block[] {
  check(Array.isArray(items),'Expected an array of blocks at '+path+'.')
  for (const [index,item] of items.entries()) {
    const at=path+'['+index+']'
    check(record(item) && typeof item.type==='string',at+' needs a block type.')
    checkFields(item,fields,at)
    if (item.id===undefined) item.id=randomUUID()
    if (item.level!==undefined) check(Number.isInteger(item.level) && typeof item.level==='number' &&
      item.level>=1 && item.level<=6,at+' needs a heading level from 1 to 6.')
    if (item.children!==undefined) readBlocks(item.children,at+'.children')
  }
}

function protectedLayers(blocks:Block[]) {
  const result:{path:string;block:Block}[]=[]
  function visit(items:Block[],parent:string) {
    for (const [index,block] of items.entries()) {
      const path=parent+'/'+index
      if (block.locked || block.contentOnly || block.syncId || block.syncKey || block.syncFields) result.push({path,block})
      else if (block.children) visit(block.children,path+':'+block.id)
    }
  }
  visit(blocks,'')
  return result
}

export function sourceBlocks(value:unknown,original:Block[]) {
  checkDraftKeys(value)
  readBlocks(value,'blocks')
  check(isDeepStrictEqual(protectedLayers(original),protectedLayers(value)),
    'Keep locked, content-only and linked layers unchanged and in place. Unlock or detach them in the visual editor first.')
  return value
}
