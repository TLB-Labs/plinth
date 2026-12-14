import type {Package} from '../../types/extensions.ts'
// The built-in gallery works offline. Each item is also available as a portable JSON file.
export const gallery:Package[]=[
  {kind:'theme',id:'Tidal',title:'Tidal',description:'Cool blues and geometric headings, with pill-shaped buttons.',version:'1.0.0',
    styles:{paper:'#f1f8fa',ink:'#14384c',accent:'#075d9f',heading:'Inter',body:'Inter',buttonRadius:80,headingWeight:620,
      palette:[{id:'tidal-blue',name:'Deep blue',value:'#075d9f'},{id:'tidal-mist',name:'Mist',value:'#d8ebef'}],
      elements:{caption:{size:14,italic:'italic'},link:{decoration:'underline'}}},
    templates:[
      {id:'feature-card',type:'template',slug:'query-card',title:'Tidal feature',enabled:true,children:[
        {id:'card',type:'section',name:'Feature',gap:14,padding:[0,0,25,0],children:[
          {id:'photo',type:'featured-image',link:true,radius:12},
          {id:'date',type:'post-date',dateKind:'published',size:14},
          {id:'story',type:'post-title',level:2,size:30,link:true},
          {id:'summary',type:'post-excerpt',automatic:true,size:17}
        ]}
      ]},
      {id:'index',type:'template',slug:'archive',title:'Tidal archive',enabled:true,children:[
        {id:'mast',type:'section',name:'Masthead',kind:'header',padding:[28,60,28,60],children:[{id:'home',type:'site-title',size:24}]},
        {id:'overview',type:'section',name:'Collection',padding:[64,60,68,60],gap:22,bg:'#d8ebef',bgRef:'tidal-mist',children:[
          {id:'category',type:'post-title',level:1,size:68,mobile:{size:39}},
          {id:'about',type:'archive-description',size:19}
        ]},
        {id:'stories',type:'section',name:'Stories',padding:[50,60,75,60],gap:32,children:[
          {id:'results',type:'query-results',cardId:'feature-card',columns:'2',locked:true},
          {id:'pages',type:'query-pagination'}
        ]}
      ]}
    ],
    patterns:[{id:'blue-note',name:'Tidal introduction',kind:'pattern',children:[
      {id:'note',type:'section',name:'Introduction',color:'#ffffff',bg:'#075d9f',bgRef:'tidal-blue',padding:[72,60,72,60],gap:22,children:[
        {id:'label',type:'paragraph',text:'FROM THE STUDIO',size:13,weight:600,tracking:2},
        {id:'title',type:'heading',text:'Notes from the coast.',size:58,mobile:{size:36}},
        {id:'description',type:'paragraph',text:'Explore our recent work and the ideas behind it.',size:20}
      ]}
    ]}]},
  {kind:'theme',id:'Letterpress',title:'Letterpress',description:'A bookish serif on warm paper, with understated square buttons.',version:'1.0.0',
    styles:{paper:'#f7f3e9',ink:'#2f362d',accent:'#9d3d28',heading:'Georgia',body:'Georgia',buttonRadius:2,headingWeight:400}},
  {kind:'theme',id:'Afterglow',title:'Afterglow',description:'Dark aubergine and high-contrast serif headings.',version:'1.0.0',
    styles:{paper:'#291c2d',ink:'#ffedf2',accent:'#ec8bae',heading:'Georgia',body:'Inter',buttonRadius:16,headingStyle:'italic'}},
  {kind:'plugin',apiVersion:1,id:'Notice',title:'Announcement bar',icon:'megaphone',description:'Put an announcement and a link above every page and post.',version:'1.0.0',
    settings:[{key:'message',label:'Announcement',type:'text',default:'Have a project in mind?'},
      {key:'label',label:'Link label',type:'text',default:'Get in touch ↗'},{key:'link',label:'Destination',type:'url',default:'/#contact'}],
    placement:{slot:'beforeContent',types:['page','post'],view:{tag:'aside',variant:'row',children:[
      {tag:'strong',text:'{{setting.message}}'},{tag:'a',variant:'accent',href:'{{setting.link}}',text:'{{setting.label}}'}
    ]}}},
  {kind:'plugin',apiVersion:1,id:'Testimonial',title:'Testimonial',icon:'quote',description:'An editable pull quote with client details and a project link.',version:'1.0.0',
    block:{
      fields:[{key:'quote',label:'Quotation',type:'multiline',default:'It feels like the home we always wanted.'},
        {key:'name',label:'Client',type:'text',default:'Maya Chen'},
        {key:'project',label:'Project',type:'text',default:'Courtyard House'},
        {key:'link',label:'Project link',type:'url',default:'/projects'}],
      view:{tag:'figure',variant:'stack',children:[
        {tag:'blockquote',variant:'display',text:'“{{quote}}”'},
        {tag:'figcaption',variant:'row',children:[{tag:'strong',text:'{{name}}'},{tag:'a',variant:'accent',href:'{{link}}',text:'{{project}} ↗'}]}
      ]}
    }},
  {kind:'plugin',apiVersion:1,id:'KeyFigure',title:'Key figure',icon:'sparkles',description:'Highlight one statistic, with supporting text and a source.',version:'1.0.0',
    block:{
      fields:[{key:'metric',label:'Value',type:'text',default:'24'},{key:'detail',label:'Label',type:'text',default:'Projects completed'},
        {key:'note',label:'Caption',type:'multiline',default:'Since 2019'}],
      view:{tag:'aside',variant:'card',children:[{tag:'div',variant:'stack',children:[
        {tag:'strong',variant:'display',text:'{{metric}}'},{tag:'span',text:'{{detail}}'},{tag:'small',variant:'subtle',text:'{{note}}'}
      ]}]}
    }},
  {kind:'plugin',apiVersion:1,id:'Spotlight',title:'Project spotlight',icon:'star',version:'1.0.0',
    description:'Feature a project with responsive typography, color and spacing.',
    settings:[{key:'linkText',label:'Link label',type:'text',default:'Explore project ↗'},
      {key:'linkColor',label:'Link color',type:'color',default:'#f4cfa1'}],
    block:{
      fields:[
        {key:'category',label:'Category',type:'text',default:'Residential · 2026'},
        {key:'project',label:'Project title',type:'text',default:'Courtyard House'},
        {key:'showLink',label:'Show project link',type:'boolean',default:'true'},
        {key:'link',label:'Destination',type:'url',default:'/projects'},
        {key:'paper',label:'Background',type:'color',default:'#213c36',responsive:true},
        {key:'ink',label:'Text color',type:'color',default:'#faf8f0',responsive:true},
        {key:'inset',label:'Padding (px)',type:'number',min:0,max:160,step:2,default:'32',responsive:true},
        {key:'size',label:'Title size (px)',type:'number',min:12,max:120,default:'44',responsive:true},
        {key:'alignment',label:'Alignment',type:'select',responsive:true,default:'start',options:[
          {value:'start',label:'Start'},{value:'center',label:'Center'},{value:'end',label:'End'}]}
      ],
      view:{tag:'aside',variant:'stack',style:{'background-color':'paper',color:'ink',padding:'inset',
        'align-items':'alignment','text-align':'alignment'},children:[
        {tag:'span',variant:'kicker',text:'{{category}}'},
        {tag:'h2',variant:'display',style:{'font-size':'size'},text:'{{project}}'},
        {tag:'a',showIf:'showLink',style:{color:'setting.linkColor'},href:'{{link}}',text:'{{setting.linkText}}'}
      ]}
    }}
]
