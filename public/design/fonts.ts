import type {Font} from '../../types/design.ts'
export const fontKey=(value:unknown):value is string=>typeof value==='string' && /^pf-[a-f0-9]{32}$/.test(value)

type WebFont=Omit<Font,'family'|'size'>
function valid(face:unknown):face is WebFont {
  if(!face || typeof face!=='object' || !('key' in face && 'id' in face && 'src' in face && 'style' in face && 'min' in face && 'max' in face)) return false
  return fontKey(face?.key) && typeof face.id==='string' && /^[a-f0-9]{32}$/.test(face.id) &&
    face.src==='/fonts/'+face.id+'.woff2' && (face.style==='normal'||face.style==='italic') &&
    typeof face.min==='number' && typeof face.max==='number' && Number.isInteger(face.min) && Number.isInteger(face.max) && face.min>=1 && face.max<=1000 && face.min<=face.max
}

export function fontChoices(faces:Font[]=[]) {
  return [...new Map(faces.filter(valid).map(f=>[f.key,f.family]))]
}

export function bodyFontFile(faces:Font[]|undefined,family?:string) {
  if(!family || family==='Inter') return '/inter.woff2'
  if(!fontKey(family) || !Array.isArray(faces)) return ''
  return faces.find(f=>valid(f) && f.key===family && f.style==='normal' && f.min<=400 && f.max>=400)?.src || ''
}

export function fontCSS(faces:unknown[]=[]) {
  if(!Array.isArray(faces)) return ''
  return faces.filter(valid).map(f=>'@font-face{font-family:'+f.key+';font-style:'+f.style+
    ';font-weight:'+f.min+(f.min===f.max?'':' '+f.max)+';font-display:swap;src:url('+f.src+') format("woff2")}').join('')
}

export async function mountFonts(root:Pick<HTMLElement,'innerHTML'|'querySelector'|'querySelectorAll'|'onclick'>,{faces=[],onChange}:{faces?:Font[],onChange?:(faces:Font[])=>void}={}) {
  const {escape:esc}=await import('../site/render.ts')
  const {icon,include,modal,notify,required}=await import('../admin/manage-ui.ts')
  const {dt,designError}=await import('./design-i18n.ts')
  const label=(key:string)=>esc(dt(key))
  const fontStyle=(f:Font)=>dt(f.style==='normal'?'Normal':'Italic')
  include('fonts')
  const sample=dt('A sense of place')
  function draw() {
    root.innerHTML=`<section class="m-card fl-library" id="fonts" aria-labelledby="fl-title">
      <style>${fontCSS(faces)}</style>
      <div class="m-row"><h2 id="fl-title">${label('Font library')}</h2>
        <button class="mb" type="button" data-install>${icon('plus')}${label('Install font')}</button></div>
      <p>${label('Upload licensed WOFF2 files for this site. Use installed families in global styles and the visual editor.')}</p>
      ${faces.length?`<label class="fl-sample">${label('Sample text')}<input maxlength="120" value="${esc(sample)}"></label>
      <ul>${faces.filter(valid).map(f=>`<li>
        <div><strong>${esc(f.family)}</strong><span>${f.min===f.max?f.min:f.min+'–'+f.max} · ${esc(fontStyle(f))} · ${Math.ceil(f.size/1024)} KiB</span></div>
        <button type="button" class="mb flat" data-remove="${f.id}" aria-label="${esc(dt('Remove {name}',{name:f.family+' '+f.min+' '+fontStyle(f)}))}">${label('Remove')}</button>
        <div class="fl-specimen" style="font-family:${f.key};font-weight:${Math.min(f.max,Math.max(400,f.min))};font-style:${f.style}">${esc(sample)}</div>
      </li>`).join('')}</ul>`:`<small>${label('No additional fonts installed.')}</small>`}
    </section>`
    const input=root.querySelector<HTMLInputElement>('.fl-sample input')
    if(input) input.oninput=()=>{
      for(const el of root.querySelectorAll('.fl-specimen')) el.textContent=input.value || sample
    }
  }
  async function change(path:string,method:'POST'|'DELETE',body?:File) {
    const response=await fetch('/api/fonts'+path,{method,headers:{'X-Plinth':'editor'},body})
    const data:{faces:Font[],error?:string}=await response.json()
    if(!response.ok) throw Error(data.error?designError(data.error):dt('Could not update the font library.'))
    faces=data.faces
    draw()
    onChange?.(faces)
    notify(dt(method==='POST'?'Font installed':'Font removed'))
  }
  function install() {
    const dialog=modal(dt('Install a font'),`
      <label>${label('WOFF2 file')}<input type="file" name="file" accept=".woff2,font/woff2" required></label>
      <label>${label('Family name')}<input required name="family" maxlength="70" placeholder="Studio Sans"></label>
      <small>${label('Use the same family name to add another style or weight. Maximum file size is 4 MiB.')}</small>
      <div class="fl-weights">
        <label>${label('Style')}<select name="style"><option value="normal">${label('Normal')}</option><option value="italic">${label('Italic')}</option></select></label>
        <label>${label('Weight')}<input type="number" required min="1" max="1000" value="400" name="min"></label>
        <label>${label('Maximum')}<input type="number" min="1" max="1000" name="max" placeholder="${label('Optional')}"></label>
      </div>
      <small>${label('Enter 400 for regular or 700 for bold. For a variable font, enter its minimum and maximum weights.')}</small>
      <label class="m-flag"><input required type="checkbox">${label('I have permission to serve this font on the web.')}</label>`,
      dt('Install font'),async({family,style,min,max},form)=>{
        const file=required<HTMLInputElement>(form,'[name=file]').files?.[0]
        if(!file || !/\.woff2$/i.test(file.name) || file.size>4*1024*1024) throw Error(dt('Choose a WOFF2 file up to 4 MiB.'))
        if(max && Number(max)<Number(min)) throw Error(dt('Maximum weight must be at least the starting weight.'))
        try {await new FontFace('FontCheck',await file.arrayBuffer()).load()}
        catch {throw Error(dt('Your browser could not open this font. Choose a valid WOFF2 file.'))}
        await change('?'+new URLSearchParams({family,style,min,max:max || min}),'POST',file)
      })
    const file=required<HTMLInputElement>(dialog,'[name=file]'), family=required<HTMLInputElement>(dialog,'[name=family]')
    file.onchange=()=>{
      if(!family.value && file.files?.length) family.value=file.files[0].name.replace(/\.woff2$/i,'').replace(/[-_]+/g,' ').slice(0,70)
    }
  }
  root.onclick=event=>{
    if(!(event.target instanceof Element)) return
    if(event.target.closest('[data-install]')) return install()
    const id=event.target.closest<HTMLElement>('[data-remove]')?.dataset.remove
    if(!id) return
    const face=faces.find(f=>f.id===id)
    if(!face) return
    modal(dt('Remove font'),'<p>'+esc(dt('Remove {family} ({style}, {weight}) from this site? A family referenced by the draft, releases or revisions cannot be removed.',{family:face.family,style:fontStyle(face),weight:face.min}))+'</p>',
      dt('Remove font'),()=>change('/'+id,'DELETE'),{danger:true})
  }
  draw()
}
