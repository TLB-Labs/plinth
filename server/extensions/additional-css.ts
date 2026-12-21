import type {CssLocation,TokenStream} from 'css-tree'
import {record} from '../input.ts'
import {parse,walk,generate,lexer,tokenTypes} from 'css-tree'

// Operators can provide an unrestricted stylesheet on disk. CSS from the
// dashboard is for layout, typography and paint inside .site only.
const properties=new Set((
  'color background background-color background-image background-size background-position background-repeat '+
  'font font-family font-weight font-size font-style font-stretch font-variant font-feature-settings font-variation-settings '+
  'text-align text-wrap text-transform text-decoration text-decoration-line text-decoration-color text-decoration-style text-decoration-thickness '+
  'text-underline-offset text-shadow text-indent line-height letter-spacing word-spacing word-break overflow-wrap white-space hyphens '+
  'border border-style border-width border-color border-radius border-collapse border-spacing outline outline-offset outline-color outline-style outline-width '+
  'box-shadow box-sizing opacity aspect-ratio object-fit object-position filter '+
  'width min-width max-width height min-height max-height inline-size block-size min-inline-size max-inline-size min-block-size max-block-size '+
  'display flex flex-direction flex-grow flex-wrap flex-shrink flex-basis flex-flow justify-content justify-items justify-self '+
  'align-content align-items align-self place-content place-items place-self order gap row-gap column-gap '+
  'grid grid-template-columns grid-template-rows grid-auto-columns grid-auto-rows grid-auto-flow grid-column grid-row '+
  'list-style-type list-style-position columns column-count column-width column-rule break-inside '+
  'overflow overflow-x overflow-y vertical-align transform transform-origin transition transition-property transition-timing-function transition-duration'
).split(' '))
const edge=/^(?:(?:margin|padding)(?:-(?:top|right|bottom|left|(?:inline|block)(?:-start|-end)?))?|border-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?(?:-(?:width|color|style))?|border-(?:top|bottom)-(?:right|left)-radius)$/
const functions=new Set(('var calc min max clamp rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark '+
  'linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient '+
  'brightness contrast grayscale hue-rotate saturate sepia opacity invert drop-shadow blur '+
  'rotate translate translatex translatey scale scalex scaley skew skewx skewy repeat minmax fit-content cubic-bezier steps').split(' '))
const pseudo=new Set(('scope hover focus focus-visible focus-within active checked disabled enabled required placeholder-shown '+
  'first-child last-child only-child first-of-type last-of-type nth-child nth-of-type nth-last-child empty is where not').split(' '))

function invalid(message:string,loc?:CssLocation):never {
  const prefix=loc?'Line '+loc.start.line+', column '+loc.start.column+'. ':''
  throw Object.assign(new Error(prefix+message),{status:400})
}

export function validateCSS(source:unknown) {
  if(source==null || source==='') return
  if(typeof source!=='string' || source.length>16384) invalid('Use up to 16,384 characters of additional CSS.')
  if(/[<\\\x00]/.test(source)) invalid('Remove HTML, escapes and the less-than sign. Use max-width for narrower screens.')
  let depth=0
  try {
    const tree=parse(source,{
      positions:true,
      onParseError(error){throw error},
      onToken(this:TokenStream & {getRangeLocation(start:number,end:number):CssLocation},type,start,end,index) {
        if(this.isBlockOpenerTokenType(type) || this.isBlockCloserTokenType(type)) {
          if(this.getBlockTokenPairIndex(index)===-1) invalid('Check the matching brackets.',this.getRangeLocation(start,end))
          depth+=this.isBlockOpenerTokenType(type)?1:-1
          if(depth>12) invalid('Simplify nested expressions.',this.getRangeLocation(start,end))
        }
        if(type===tokenTypes.Comment && !source.slice(start,end).endsWith('*/')) invalid('Close this comment.',this.getRangeLocation(start,end))
      }
    })
    walk(tree,function(node) {
      const fail=(message:string)=>invalid(message,node.loc)
      switch(node.type) {
        case 'Atrule': {
          if(!['container','media'].includes(node.name)) fail('Unsupported rule @'+node.name+'. Only @media and @container are allowed in Additional CSS.')
          if(this.rule || this.atrule) fail('Move @'+node.name+' outside the enclosing rule.')
          if(!node.block) fail('Add a block of styles in braces after the query.')
          const condition=node.prelude?generate(node.prelude):''
          if(!/^\((?:min|max)-width:\d{1,4}(?:\.\d+)?(?:px|em|rem)\)$/.test(condition) &&
            !(node.name==='media' && /^\(prefers-(?:reduced-motion:(?:reduce|no-preference)|color-scheme:(?:dark|light))\)$/.test(condition))) {
            fail('Use one min-width, max-width, color scheme or motion condition.')
          }
          break
        }
        case 'Rule':
          if(this.rule || node.prelude.type!=='SelectorList') fail('Use separate rules with complete selectors.')
          break
        case 'PseudoClassSelector':
          if(!pseudo.has(node.name)) fail('Unsupported selector :'+node.name+'.')
          break
        case 'PseudoElementSelector':
          if(!['first-letter','first-line','marker','placeholder','selection'].includes(node.name)) fail('Unsupported selector ::'+node.name+'.')
          break
        case 'Raw': case 'Url': case 'NestingSelector': case 'AttributeSelector': case 'CDO': case 'CDC':
          fail('Use classes, elements and local values. External resources and attribute selectors are unavailable.')
          break
        case 'Function':
          if(!functions.has(node.name.toLowerCase())) fail('Unsupported CSS function '+node.name+'().')
          if(node.name.toLowerCase()==='var' && !/^var\(--(?:paper|ink|accent|body|display|swatch-[\w-]+)\)$/i.test(generate(node))) {
            fail('Choose a theme color, named swatch or font variable without a fallback.')
          }
          break
        case 'Declaration': {
          if(!this.rule || (!properties.has(node.property) && !edge.test(node.property))) fail('Unsupported CSS property '+node.property+'.')
          const value=generate(node.value)
          if(!value || value.length>1024) fail('Use a value of up to 1,024 characters.')
          if(!/\bvar\(/i.test(value) && lexer.matchProperty(node.property,node.value).error) fail('Check the value of '+node.property+'.')
          break
        }
      }
    })
  } catch(error) {
    if(record(error) && error.status===400) throw error
    invalid(record(error) && error.line?'Check the CSS on line '+error.line+', column '+error.column+'.':'Check the additional CSS syntax.')
  }
}
