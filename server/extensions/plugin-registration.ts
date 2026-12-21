import type {FormChoices,ServerPlugin} from './server-extensions.ts'
import {abilityCatalog} from '../api/abilities.ts'
import {check,record} from '../input.ts'

export const safeName=(value:unknown)=>typeof value==='string' && /^[a-zA-Z0-9][\w.-]{0,90}$/.test(value)

export function validateRoutes(id:string,routes:ServerPlugin['routes']) {
  for(const [name,route] of Object.entries(routes||{})) {
    check(safeName(name) && !name.includes('.') && ['GET','POST'].includes(route?.method) && ['public','write','site','admin'].includes(route.permission) &&
      (route.permission!=='public' || route.method==='GET') && typeof route.handle==='function','Invalid server route for '+id)
  }
}

export function validateChoices(id:string,choices:FormChoices) {
  check(record(choices),'Invalid form choices for '+id)
  const fields=Object.entries(choices)
  check(fields.length>0 && fields.length<=20 && fields.every(([label,options])=>
    label.trim() && label.length<=100 && !['constructor','prototype','__proto__'].includes(label) &&
    Array.isArray(options) && options.length>0 && options.every(value=>typeof value==='string' && value.trim() && value.length<=180)),
  'Invalid form choices for '+id)
}

// Check declarations before a single invalid companion can stop every site.
export function validateServerPlugin(id:string,plugin:ServerPlugin) {
  validateRoutes(id,plugin.routes)
  if(plugin.formChoices!==undefined && typeof plugin.formChoices!=='function') validateChoices(id,plugin.formChoices)
  const abilities=Object.entries(plugin.abilities||{})
  for(const [,ability] of abilities) check(['write','site','admin'].includes(ability?.permission),'Invalid ability permission for '+id)
  const exposed=abilities.filter(([,ability])=>ability.showInRest===true)
  if(exposed.length) abilityCatalog({abilities:exposed.map(([key,ability])=>({namespace:id,key,ability}))})
}
