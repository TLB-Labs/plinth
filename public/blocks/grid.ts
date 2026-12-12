import type {Block,BlockStyle,Icon} from '../../types/blocks.ts'
import {bt} from '../editor/builder-i18n.ts'
import {deviceStyle} from '../design/responsive.ts'

const layouts=[['stack','rows-3','Stack'],['row','columns-3','Row'],['grid','layout-grid','Grid']]
const presets:[string,string,number[]][]=[
  ['2','Two equal columns',[1,1]],['2-1','Wide first column',[2,1]],['1-2','Wide last column',[1,2]],
  ['3','Three equal columns',[1,1,1]],['1-2-1','Wide middle column',[1,2,1]],['4','Four equal columns',[1,1,1,1]]
]
export const trackCount=(n:unknown):n is number=>typeof n==='number' && Number.isInteger(n) && n>=1 && n<=12
export const gridColumns=(b:BlockStyle,device:string)=>trackCount(b.gridColumns)?b.gridColumns:device==='Mobile'?1:device==='Tablet'?2:3
export const layoutMode=(b:BlockStyle)=>b.layoutMode || (b.row?'row':'stack')
export function isGrid(b:Partial<Block>,device='Desktop') {
  const style=deviceStyle(b,device)
  return style.layoutMode?style.layoutMode==='grid':!!style.grid
}

export function gridTracks(count:unknown,pattern?:string) {
  if (!trackCount(count)) return ''
  const tracks=presets.find(([key,,ratio])=>key===pattern && ratio.length===count)?.[2]
  return tracks?tracks.map(weight=>'minmax(0,'+weight+'fr)').join(' '):'repeat('+count+',minmax(0,1fr))'
}

// A span larger than the available tracks would create implicit columns.
// Generate smaller-screen limits without changing the saved child settings.
export function fitGridSpan<T extends Partial<Block>>(b:T,parent?:Partial<Block>):T & Partial<Block> {
  if (!parent || (!b.gridSpan && !b.tablet?.gridSpan && !b.mobile?.gridSpan)) return b
  const span=(device:string)=>{
    const value=deviceStyle(b,device).gridSpan
    return Math.min(trackCount(value)?value:1,gridColumns(deviceStyle(parent,device),device))
  }
  const desktop=span('Desktop'),tablet=span('Tablet'),mobile=span('Mobile')
  const next={...b,gridSpan:desktop}
  if (tablet!==desktop || b.tablet?.gridSpan) next.tablet={...b.tablet,gridSpan:tablet}
  if (mobile!==tablet || b.mobile?.gridSpan) next.mobile={...b.mobile,gridSpan:mobile}
  return next
}

export function presetStyle(key:string) {
  const preset=presets.find(([value])=>key===value)
  if (preset) return {gridColumns:preset[2].length,gridPattern:key.includes('-')?key:'equal'}
}

export function trackSelect(key:string,title:string,value:number|undefined,max=12) {
  const active=Math.min(max,value || 1)
  return '<select data-prop="'+key+'" aria-label="'+bt(title)+'"><option value="">'+bt('Auto')+'</option>'+
    Array.from({length:max},(_,i)=>'<option value="'+(i+1)+'" '+(i+1===active?'selected':'')+'>'+(i+1)+'</option>').join('')+'</select>'
}

export function layoutPicker(b:BlockStyle,icon:Icon) {
  return '<div class="layout-picker" role="group" aria-label="'+bt('Layout mode')+'">'+layouts.map(([key,symbol,name])=>
    '<button type="button" data-action="set:layoutMode:'+key+'" aria-pressed="'+(layoutMode(b)===key)+
    '" aria-label="'+bt('{mode} layout',{mode:bt(name)})+'">'+icon(symbol,15)+bt(name)+'</button>').join('')+'</div>'
}

export function presetPicker(b:BlockStyle,device:string) {
  const count=gridColumns(b,device)
  const active=presets.find(([key,,tracks])=>key===b.gridPattern && tracks.length===count)?.[0] || String(count)
  return '<div class="track-picker" role="group" aria-label="'+bt('Column presets')+'">'+presets.map(([key,name,tracks])=>
    '<button type="button" data-action="tracks:'+key+'" aria-label="'+bt(name)+'" title="'+bt(name)+'" aria-pressed="'+(active===key)+'">'+
    tracks.map(width=>'<i style="flex:'+width+'"></i>').join('')+'</button>').join('')+'</div>'
}
