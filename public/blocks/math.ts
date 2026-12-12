import type {Escape} from '../../types/blocks.ts'
// Only known commands and fixed MathML tags reach the renderer. Invalid or
// unfinished input stays editable as plain text.
export const formulaLimit=2048
const letters:Record<string,string>={
  alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',iota:'ι',
  kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',
  upsilon:'υ',phi:'φ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',
  Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Phi:'Φ',Psi:'Ψ',Omega:'Ω'
}
const operators:Record<string,string>={
  pm:'±',mp:'∓',times:'×',div:'÷',cdot:'⋅',le:'≤',leq:'≤',ge:'≥',geq:'≥',ne:'≠',neq:'≠',
  approx:'≈',equiv:'≡',infty:'∞',sum:'∑',prod:'∏',int:'∫',partial:'∂',nabla:'∇',in:'∈',
  to:'→',rightarrow:'→',leftarrow:'←',Rightarrow:'⇒',ldots:'…',degree:'°'
}
const functions=['sin','cos','tan','log','ln','exp','min','max','lim']

export function mathML(formula:unknown,escape:Escape):string {
  if (typeof formula!=='string' || formula.length>formulaLimit || !formula.trim()) return ''
  const tokens=formula.match(/\\[a-zA-Z]+|\\.|[0-9]+(?:\.[0-9]+)?|[\s\S]/gu)!
  let pos=0
  function skip() {
    while (/\s/u.test(tokens[pos])) pos++
  }
  function requireToken(token:string) {
    skip()
    if (tokens[pos++]!==token) throw new SyntaxError()
  }
  function group(depth:number):string {
    requireToken('{')
    const body=row(depth+1)
    requireToken('}')
    return body
  }
  function atom(depth:number):string {
    skip()
    if (tokens[pos]==='{') return group(depth)
    const value=tokens[pos++]
    if (!value || ['}','^','_'].includes(value)) throw new SyntaxError()
    if (value[0]!=='\\') {
      const tag=/^\d/.test(value)?'mn':/^\p{L}$/u.test(value)?'mi':'mo'
      return '<'+tag+'>'+escape(value==='-'?'−':value)+'</'+tag+'>'
    }
    const command=value.slice(1)
    if (command==='frac') return '<mfrac>'+group(depth)+group(depth)+'</mfrac>'
    if (command==='sqrt') {
      skip()
      if (tokens[pos]!=='[') return '<msqrt>'+group(depth)+'</msqrt>'
      pos++
      const degree=tokens[pos++]
      if (!/^\d+$/.test(degree)) throw new SyntaxError()
      requireToken(']')
      return '<mroot>'+group(depth)+'<mn>'+degree+'</mn></mroot>'
    }
    if (command==='text') {
      requireToken('{')
      const start=pos
      while (pos<tokens.length && !['{','}'].includes(tokens[pos])) pos++
      const text=tokens.slice(start,pos).join('')
      requireToken('}')
      return '<mtext>'+escape(text)+'</mtext>'
    }
    if (Object.hasOwn(letters,command)) return '<mi>'+letters[command]+'</mi>'
    if (Object.hasOwn(operators,command)) return '<mo>'+operators[command]+'</mo>'
    if (functions.includes(command)) return '<mi>'+command+'</mi>'
    if (['{','}','%','_','#','&'].includes(command)) return '<mo>'+escape(command)+'</mo>'
    throw new SyntaxError()
  }
  function row(depth:number):string {
    if (depth>32) throw new SyntaxError()
    let html=''
    skip()
    while (pos<tokens.length && tokens[pos]!=='}') {
      const base=atom(depth)
      let sub='',sup=''
      skip()
      while (tokens[pos]==='^' || tokens[pos]==='_') {
        const script=tokens[pos++]
        if (script==='^' && !sup) sup=atom(depth)
        else if (script==='_' && !sub) sub=atom(depth)
        else throw new SyntaxError()
        skip()
      }
      const tag=sub && sup?'msubsup':sub?'msub':sup?'msup':''
      html+=tag?'<'+tag+'>'+base+sub+sup+'</'+tag+'>':base
    }
    if (!html) throw new SyntaxError()
    return '<mrow>'+html+'</mrow>'
  }
  try {
    const body=row(0)
    return pos===tokens.length?'<math display="block">'+body+'</math>':''
  } catch (error) {
    if (error instanceof SyntaxError) return ''
    throw error
  }
}
