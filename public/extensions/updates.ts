import type {Package,PackageCatalog} from '../../types/extensions.ts'
import type {EditorState,Commit} from '../../types/admin.ts'
import {api} from '../content/entry.ts'
import {adminLanguage} from '../admin/admin-i18n.ts'
import {t} from './package-i18n.ts'
import {escape as esc} from '../site/render.ts'
import {action,heading,icon,include,modal,notify} from '../admin/manage-ui.ts'
import {galleryUpdate,installPackage,pkgIcon,reviewTable,reviewVersion,updatePackages} from './package-ui.ts'

const key=(p:Pick<Package,'kind'|'id'>)=>p.kind+'/'+p.id
export async function updateScreen(root:HTMLElement,current:EditorState,commit:Commit,refresh:()=>Promise<void>) {
  include('settings')
  include('package-ui')
  include('updates')
  const catalog=current.catalog=await api<PackageCatalog>('package-catalog')
  const installed=current.site.packages||[]
  const available=new Map(catalog.packages.map(p=>[key(p),p]))
  const automatic=new Map(catalog.automatic.map(p=>[key(p),p]))
  const updates=installed.filter(p=>galleryUpdate(p,catalog.packages))
  const more=catalog.packages.filter(pkg=>!installed.some(p=>key(p)===key(pkg)))
  const count=updates.length
  const kindLabel=(p:Package)=>t(p.kind==='plugin'?'Plugin':'Theme')
  const origin=(p:Package)=>t(catalog.local.includes(key(p))?'Site catalog':'Built-in gallery')
  const versions=(p:Package)=>esc(kindLabel(p))+' · v'+esc(p.version)
  const status=(p:Package)=>{
    const auto=automatic.get(key(p))
    if(!auto) return ''
    const detail={waiting:'',updated:t('Updated from v{version}',{version:auto.previous||''}),blocked:t('Update blocked. Review the changes.'),
      unavailable:t('Package unavailable'),current:t('Up to date')}[auto.status]
    const date=new Date(auto.next).toLocaleString(adminLanguage(),{dateStyle:'medium',timeStyle:'short'})
    return '<small class="update-note">'+(detail?esc(detail)+' · ':'')+esc(current.safeMode?t('Paused'):t('Next check {date}',{date}))+'</small>'
  }
  const title=count?t('Updates available · {count}',{count}):installed.length?t('No updates available'):t('No packages installed')
  const notice=catalog.warning?t('The site catalog could not be read. Automatic updates are paused.')+' '+(catalog.issue||''):
    current.safeMode?t('Automatic updates are paused in safe mode.'):''
  root.innerHTML=heading(t('Updates'),action('check-again',t('Check again'),'refresh-cw'))+
    '<div class="update-list"><section class="m-card update-summary"><span class="'+(count?'has-updates':'')+'">'+
    icon(count?'circle-arrow-up':'package-check',24)+'</span><div><h2>'+esc(title)+'</h2>'+
    '<p>'+esc(t('Updates go to the draft. Publish the site when you’re ready.'))+'</p></div>'+
    (count>1?action('all-updates',t('Review all updates'),'arrow-up-circle','primary'):'')+'</section>'+
    (notice?'<p class="update-warning" role="alert">'+esc(notice)+'</p>':'')+
    (installed.length?'<section class="m-card"><div class="m-panel-header"><h2>'+esc(t('Installed packages'))+'</h2>'+
      (automatic.size && !notice?action('run-auto',t('Run auto-updates'),'refresh-cw','flat'):'')+'</div>'+
      installed.map((pkg,i)=>{
        const id=key(pkg),target=available.get(id),update=galleryUpdate(pkg,catalog.packages)
        const old=catalog.history.find(p=>key(p)===id)
        const auto=automatic.has(id)
        return '<div class="setting-row update-row">'+pkgIcon(pkg)+'<div><strong>'+esc(pkg.title)+'</strong>'+
          '<small>'+versions(pkg)+' · '+esc(target?origin(target):t('Uploaded file'))+'</small>'+status(pkg)+'</div>'+
          '<div class="m-row">'+(old?action('restore-pkg:'+i,t('Restore v{version}',{version:old.version}),'history','flat'):'')+
          (update?action('update-pkg:'+i,t('Review v{version}',{version:update.version}),'arrow-up-circle','primary'):'')+
          '</div>'+(auto || target && !notice?'<label class="update-toggle"><input type="checkbox" data-auto="'+i+'" '+
            (auto?'checked':'')+' aria-label="'+esc(t('Auto-update {name}',{name:pkg.title}))+'">'+esc(t('Auto-update'))+'</label>':'')+'</div>'
      }).join('')+
      '<div class="update-bulk"><span>'+esc(t('Check automatically every 12 hours.'))+'</span><div class="m-row">'+
      (installed.some(p=>available.has(key(p)) && !automatic.has(key(p))) && !notice?action('auto-all',t('Enable all'),undefined,'flat'):'')+
      (automatic.size?action('auto-none',t('Disable all'),undefined,'flat'):'')+'</div></div></section>':'')+
    (more.length?'<section class="update-directory"><div class="m-toolbar"><h2>'+esc(t('Package catalog'))+'</h2><label class="m-search">'+icon('search')+
      '<input type="search" id="package-search" aria-label="'+esc(t('Search packages'))+'" placeholder="'+esc(t('Search packages'))+'"></label>'+
      '<select id="package-kind" aria-label="'+esc(t('Package type'))+'"><option value="">'+esc(t('All packages'))+'</option><option value="plugin">'+
      esc(t('Plugins'))+'</option><option value="theme">'+esc(t('Themes'))+'</option></select></div>'+
      '<div class="update-grid">'+more.map((p,i)=>'<article class="m-card" data-index="'+i+'"><div class="m-row">'+pkgIcon(p)+
        '<div><h3>'+esc(p.title)+'</h3><small>'+versions(p)+'</small></div></div><p>'+esc(p.description)+'</p>'+
        '<footer class="m-row"><small>'+esc(origin(p))+'</small>'+action('install-pkg:'+i,t('Review'),'plus')+'</footer></article>').join('')+
      '</div><p class="m-caption" role="status" hidden>'+esc(t('No matching packages.'))+'</p></section>':'')+'</div>'
  const search=root.querySelector<HTMLInputElement>('#package-search'),kind=root.querySelector<HTMLSelectElement>('#package-kind')
  if(search && kind) search.oninput=kind.onchange=()=>{
    const query=search.value.trim().toLowerCase()
    let shown=0
    for(const el of root.querySelectorAll<HTMLElement>('[data-index]')) {
      const pkg=more[Number(el.dataset.index)]
      el.hidden=!!kind.value && pkg.kind!==kind.value || ![pkg.id,pkg.title,pkg.description].some(v=>v?.toLowerCase().includes(query))
      if(!el.hidden) shown++
    }
    root.querySelector<HTMLElement>('.update-directory [role=status]')!.hidden=shown>0
  }
  function configure(packages:Package[],enabled:boolean) {
    const description=enabled?t('Apply newer versions from the built-in gallery and site catalog to the draft every 12 hours. The public site stays unchanged.'):
      t('Keep the current draft versions and stop automatic updates for these packages.')
    return modal(t(enabled?'Enable automatic updates?':'Disable automatic updates?'),'<p>'+esc(description)+'</p><ul>'+
      packages.map(p=>'<li>'+esc(p.title)+'</li>').join('')+'</ul>',t(enabled?'Enable':'Disable'),async()=>{
        await api('package-catalog',{action:'configure',ids:packages.map(key),version:current.version,enabled})
        await refresh()
        notify(t('Update preferences saved'))
      })
  }
  root.onchange=e=>{
    if(!(e.target instanceof HTMLInputElement) || !e.target.matches('[data-auto]')) return
    const enabled=e.target.checked
    e.target.checked=!enabled
    configure([installed[Number(e.target.dataset.auto)]],enabled)
  }
  root.onclick=async event=>{
    if(!(event.target instanceof Element)) return
    const button=event.target.closest<HTMLButtonElement>('button[data-do]')
    if(!button?.dataset.do) return
    const [command,index]=button.dataset.do.split(':')
    try {
      if(command==='check-again') {
        button.disabled=true
        await refresh()
        notify(t('Catalog checked'))
      }
      if(command==='update-pkg' || command==='restore-pkg') return reviewVersion(command==='update-pkg'?'review-update':'review-rollback',installed[Number(index)],current,commit)
      if(command==='install-pkg') return installPackage(more[Number(index)].kind,current,commit,more[Number(index)])
      if(command==='auto-all') return configure(installed.filter(p=>available.has(key(p)) && !automatic.has(key(p))),true)
      if(command==='auto-none') return configure(installed.filter(p=>automatic.has(key(p))),false)
      if(command==='run-auto') {
        return modal(t('Run automatic updates?'),'<p>'+esc(t('Check all enabled packages now and save compatible updates to the draft.'))+'</p>',t('Run auto-updates'),async()=>{
          const result=await api<{updated:number,skipped:number}>('package-catalog',{action:'run',version:current.version})
          await refresh()
          notify(t('{updated} updated · {skipped} skipped',result))
        })
      }
      if(command==='all-updates') {
        const detail=updates.map(p=>{
          const next=available.get(key(p))!
          return '<strong>'+esc(p.title)+' · v'+p.version+' → v'+next.version+'</strong>'+reviewTable(p,next)
        }).join('')
        return modal(t('Review all updates'),'<p>'+esc(t('Save these updates together. Manual replacement turns off auto-updates for these packages.'))+'</p>'+detail,
          t('Update draft'),async()=>commit(updatePackages(current.site,catalog.packages),{message:t('Draft updated')}),{wide:true})
      }
    } catch(error) {notify(error,true)}
    finally {button.disabled=false}
  }
}
