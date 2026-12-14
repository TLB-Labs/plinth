// Checked by npm run typecheck against the same exports an operator imports.
import type {Plugin,PluginField,PluginPackage,PluginView,PublicEntryQuery,ServerAbility,ServerPlugin} from 'plinth-cms'

const name={key:'name',label:'Name',type:'text'} satisfies PluginField
const options=[{label:'Left',value:'left'}]
const fields:PluginField[]=[
  name,{key:'side',label:'Side',type:'select',options,default:'left',responsive:true},
  {key:'size',label:'Size',type:'number',min:0,max:60,step:2,default:'20'},
  {key:'rates',label:'Rates',type:'rows',min:1,columns:[name,{key:'fee',label:'Fee',type:'decimal',min:-5}]}
]
const plugin:Plugin={fields,render(block,escape){return escape(block.values?.name)}}
const view:PluginView={tag:'aside',children:[{tag:'p',text:'{{name}}'}]}
const routes:ServerPlugin['routes']={
  list:{method:'GET',permission:'public',handle:({entries})=>entries()},
  save:{method:'POST',permission:'site',handle:({input})=>input}
}
const permission:ServerAbility['permission']='write'

// @ts-expect-error API declarations use the supported number on both sides.
const browserVersion:Plugin['apiVersion']=2
// @ts-expect-error A string cannot declare a server API version.
const serverVersion:ServerPlugin['apiVersion']='1'
// @ts-expect-error A JSON package targets the same supported API.
const packageVersion:PluginPackage['apiVersion']=0
// @ts-expect-error Public queries only accept the documented sort orders.
const badOrder:PublicEntryQuery={sort:'updated'}
// @ts-expect-error Unknown controls must fail at the declaration.
const typo:PluginField={...name,type:'nmber'}
// @ts-expect-error Only select fields accept choices.
const misplaced:PluginField={...name,options}
// @ts-expect-error A select needs its choices.
const missingOptions:PluginField={...name,type:'select'}
// @ts-expect-error Text has no numeric range.
const limits:PluginField={...name,min:1}
// @ts-expect-error Decimal inputs accept fractional values without a step.
const decimal:PluginField={...name,type:'decimal',step:1}
// @ts-expect-error Only a repeating group takes columns.
const columns:PluginField={...name,columns:[name]}
// @ts-expect-error Rows require columns.
const incomplete:PluginField={...name,type:'rows'}
// @ts-expect-error Nested rows are unsupported.
const nested:PluginField={...name,type:'rows',columns:[{...name,type:'rows',columns:[name]}]}
// @ts-expect-error Text is shared between devices.
const responsive:PluginField={...name,responsive:true}
// @ts-expect-error Row columns have no device overrides.
const column:PluginField={...name,type:'rows',columns:[{...name,type:'number',responsive:true}]}
// @ts-expect-error A media picker belongs to a block.
const settings:Plugin['settings']=[{...name,type:'image'}]
// @ts-expect-error Portable JSON packages only support standard controls.
const portable:PluginPackage['block']={fields:[{...name,type:'decimal'}],view}
// @ts-expect-error A portable numeric control needs a default value.
const missingDefault:PluginPackage['block']={fields:[{...name,type:'number'}],view}
// @ts-expect-error Views use a fixed set of tags, including in children.
const markup:PluginView={tag:'aside',children:[{tag:'script',text:''}]}
// @ts-expect-error Only GET and POST can be declared.
const method:ServerPlugin['routes']={read:{method:'DELET',permission:'admin',handle(){}}}
// @ts-expect-error Unknown roles cannot grant access.
const role:ServerPlugin['routes']={read:{method:'GET',permission:'superuser',handle(){}}}
// @ts-expect-error Public routes are read-only.
const post:ServerPlugin['routes']={save:{method:'POST',permission:'public',handle(){}}}
// @ts-expect-error The account permission belongs to the core.
const account:ServerAbility['permission']='account'
// @ts-expect-error Plugin abilities always require authentication.
const ability:ServerAbility['permission']='public'
