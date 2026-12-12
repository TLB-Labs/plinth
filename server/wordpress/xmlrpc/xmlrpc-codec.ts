import {SaxesParser} from 'saxes'

type Node={name:string;text:string;children:Node[]}
export type XMLValue=string|number|boolean|Date|Buffer|XMLValue[]|{[key:string]:XMLValue}
export type ExternalID=(kind:string,key?:string|null)=>number
export type LocalID=(kind:string,id:number)=>string|undefined
export function integer(value:unknown) {
  if(typeof value==='number') return value
  return typeof value==='string' && /^\d{1,10}$/.test(value)?Number(value):NaN
}
function expect(ok:unknown):asserts ok {
  if(!ok) throw Object.assign(Error('Invalid XML-RPC message.'),{status:-32602})
}
function tree(buffer:Uint8Array) {
  const parser=new SaxesParser(),stack:Node[]=[]
  let root:Node|undefined,count=0
  function invalid():never {throw Object.assign(Error('Invalid XML.'),{status:-32700})}
  parser.on('error',invalid)
  parser.on('doctype',invalid)
  parser.on('processinginstruction',invalid)
  parser.on('xmldecl',d=>{
    if(d.version!=='1.0' || d.encoding && !/^utf-?8$/i.test(d.encoding)) invalid()
  })
  parser.on('opentag',({name,attributes})=>{
    if(++count>10000 || stack.length>=32 || Object.keys(attributes).length) invalid()
    const node={name,text:'',children:[]}
    if(stack.length) stack[stack.length-1].children.push(node)
    else root=node
    stack.push(node)
  })
  const append=(text:string)=>{if(stack.length) stack[stack.length-1].text+=text}
  parser.on('text',append)
  parser.on('cdata',append)
  parser.on('closetag',()=>stack.pop())
  let xml
  try {xml=new TextDecoder('utf-8',{fatal:true}).decode(buffer)} catch {invalid()}
  parser.write(xml).close()
  expect(root)
  return root
}
function children(node:Node,name:string,count?:number) {
  expect(node?.name===name && !node.text.trim() && (count===undefined || node.children.length===count))
  return node.children
}
function scalar(node:Node,name:string) {
  expect(node?.name===name && !node.children.length)
  return node.text
}
function value(node:Node):XMLValue {
  expect(node?.name==='value')
  if(!node.children.length) return node.text
  const [type]=children(node,'value',1)
  if(type.name==='array') {
    const [data]=children(type,'array',1)
    return children(data,'data').map(value)
  }
  if(type.name==='struct') {
    const object:Record<string,XMLValue>=Object.create(null)
    for(const member of children(type,'struct')) {
      const [name,item]=children(member,'member',2)
      const key=scalar(name,'name')
      expect(key && key.length<=200 && !Object.hasOwn(object,key))
      object[key]=value(item)
    }
    return object
  }
  const text=scalar(type,type.name)
  if(type.name==='string') return text
  if(type.name==='base64') {
    const bits=text.replace(/[ \t\n\r]/g,'')
    expect(bits.length%4===0 && /^[a-zA-Z0-9+/]*={0,2}$/.test(bits))
    const bytes=Buffer.from(bits,'base64')
    expect(bytes.length<=8*1024*1024 && bytes.toString('base64')===bits)
    return bytes
  }
  if(type.name==='boolean') {
    expect(text==='1' || text==='0')
    return text==='1'
  }
  if(type.name==='int' || type.name==='i4') {
    expect(/^-?\d+$/.test(text) && Number(text)>=-2147483648 && Number(text)<=2147483647)
    return Number(text)
  }
  if(type.name==='dateTime.iso8601') {
    const match=/^(\d{4})(\d{2})(\d{2})T(\d{2}:\d{2}:\d{2})Z?$/.exec(text)
    expect(match)
    const iso=match[1]+'-'+match[2]+'-'+match[3]+'T'+match[4]+'.000Z'
    const date=new Date(iso)
    expect(!Number.isNaN(date.getTime()) && date.toISOString()===iso)
    return date
  }
  expect(false)
}

export function parseCall(buffer:Uint8Array) {
  const args=children(tree(buffer),'methodCall')
  expect(args.length===1 || args.length===2)
  const method=scalar(args[0],'methodName')
  expect(/^[a-zA-Z0-9_.:/]{1,128}$/.test(method))
  const params=args[1]?children(args[1],'params'):[]
  expect(params.length<=12)
  return {method,params:params.map(p=>value(children(p,'param',1)[0]))}
}

export function parseResponse(buffer:Uint8Array) {
  const [body]=children(tree(buffer),'methodResponse',1)
  if(body.name==='fault') {
    const fault=value(children(body,'fault',1)[0])
    expect(typeof fault==='object' && 'faultCode' in fault && typeof fault.faultCode==='number' && Number.isInteger(fault.faultCode))
    return {faultCode:fault.faultCode}
  }
  const [param]=children(body,'params',1)
  return {result:value(children(param,'param',1)[0])}
}

function escape(text:string) {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\p{Cs}]/gu,'�')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
}
function typed(item:unknown):string {
  if(Buffer.isBuffer(item)) return '<base64>'+item.toString('base64')+'</base64>'
  if(item instanceof Date) return '<dateTime.iso8601>'+item.toISOString().slice(0,19).replaceAll('-','')+'</dateTime.iso8601>'
  if(Array.isArray(item)) return '<array><data>'+item.map(encodeValue).join('')+'</data></array>'
  if(typeof item==='number') {
    expect(Number.isInteger(item) && item>=-2147483648 && item<=2147483647)
    return '<int>'+item+'</int>'
  }
  if(typeof item==='boolean') return '<boolean>'+Number(item)+'</boolean>'
  if(typeof item==='string') return '<string>'+escape(item)+'</string>'
  expect(item && typeof item==='object')
  return '<struct>'+Object.entries(item).map(([key,v])=>'<member><name>'+escape(key)+'</name>'+encodeValue(v)+'</member>').join('')+'</struct>'
}
export const encodeValue=(item:unknown):string=>'<value>'+typed(item)+'</value>'
export function rpcResponse(item:unknown,fault=false) {
  const result=encodeValue(item)
  return '<?xml version="1.0" encoding="UTF-8"?>\n<methodResponse>'+
    (fault?'<fault>'+result+'</fault>':'<params><param>'+result+'</param></params>')+'</methodResponse>'
}
