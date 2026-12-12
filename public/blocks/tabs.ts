import type {Escape} from '../../types/blocks.ts'

// Labels are plain text. Panel content comes from the block or query-card renderer.
export function tabPanels(id:string|undefined,label:string,titles:string[],active:number|undefined,
  content:(index:number)=>string,escape:Escape) {
  const prefix='panel-'+escape(id)+'-'
  const buttons=titles.map((title,i)=>'<button type="button" role="tab" id="'+prefix+'tab-'+i+'" aria-controls="'+prefix+i+
    '" aria-selected="'+(i===active)+'" tabindex="'+(i===active?0:-1)+'">'+escape(title||'Tab '+(i+1))+'</button>').join('')
  return '<div role="tablist" aria-label="'+escape(label)+'">'+buttons+'</div>'+
    titles.map((_,i)=>'<div role="tabpanel" tabindex="0" id="'+prefix+i+'" aria-labelledby="'+prefix+'tab-'+i+'"'+
      (i===active?'':' hidden')+'>'+content(i)+'</div>').join('')
}
