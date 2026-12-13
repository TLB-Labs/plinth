// Money, areas and percentages use hundredths so an exact pack boundary stays exact.
export function hundredths(value:string) {
  const match=/^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(value.trim().replace(/^\./,'0.'))
  return match?Number(match[1])*100+Number((match[2]||'').padEnd(2,'0')):NaN
}

export interface Price {name:string;cost:number}
interface Estimate {
  choice:Price
  extras:Price[]
  fee:number
  tax:number
  amount:number
  material?:{coverage:number;waste:number;unit:string}
}

export function estimate({choice,extras,fee,tax,amount,material}:Estimate,money:(value:number)=>string) {
  const lines:[string,string][]=[]
  let count=amount
  if(material) {
    const {coverage,waste,unit}=material
    if(!Number.isInteger(amount) || amount<1 || amount>99999999 || !(coverage>0) || !(waste>=0 && waste<=10000)) return
    const required=amount*(10000+waste)
    count=Math.ceil(required/(coverage*10000))
    lines.push(['Area including '+waste/100+'% waste',Math.ceil(required/10000)/100+' '+unit],
      ['Coverage per pack',coverage/100+' '+unit],['Packs needed',String(count)],['Coverage supplied',count*coverage/100+' '+unit])
  } else if(!Number.isInteger(amount) || amount<1 || amount>9999) return

  const base=count*choice.cost
  const subtotal=base+extras.reduce((total,extra)=>total+extra.cost,0)+fee
  if(!Number.isSafeInteger(subtotal*10000) || subtotal<0 || !(tax>=0 && tax<=10000)) return
  const taxAmount=Math.round(subtotal*tax/10000)
  lines.push([choice.name+' · '+count+' × '+money(choice.cost),money(base)])
  for(const extra of extras) lines.push([extra.name,money(extra.cost)])
  if(fee) lines.push(['Fixed fee',money(fee)])
  if(tax) lines.push(['Subtotal',money(subtotal)],['Tax ('+tax/100+'%)',money(taxAmount)])
  return {lines,total:money(subtotal+taxAmount)}
}
