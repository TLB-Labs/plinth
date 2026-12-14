import {SaxesParser} from 'saxes'

type Node={name:string;text:string;children:Node[]}
// Pingbacks use two URL strings and either a text response or a fault.
type XMLValue=string|number|{[key:string]:XMLValue}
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
  if(type.name==='int' || type.name==='i4') {
    expect(/^-?\d+$/.test(text) && Number(text)>=-2147483648 && Number(text)<=2147483647)
    return Number(text)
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
function typed(item:XMLValue):string {
  if(typeof item==='number') {
    expect(Number.isInteger(item) && item>=-2147483648 && item<=2147483647)
    return '<int>'+item+'</int>'
  }
  if(typeof item==='string') return '<string>'+escape(item)+'</string>'
  expect(item && typeof item==='object')
  return '<struct>'+Object.entries(item).map(([key,v])=>'<member><name>'+escape(key)+'</name>'+encodeValue(v)+'</member>').join('')+'</struct>'
}
export const encodeValue=(item:XMLValue):string=>'<value>'+typed(item)+'</value>'
export function rpcResponse(item:XMLValue,fault=false) {
  const result=encodeValue(item)
  return '<?xml version="1.0" encoding="UTF-8"?>\n<methodResponse>'+
    (fault?'<fault>'+result+'</fault>':'<params><param>'+result+'</param></params>')+'</methodResponse>'
}
