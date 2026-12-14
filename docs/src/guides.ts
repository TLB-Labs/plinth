// The order here is shared by the directory, sidebar and previous/next links.
// Keep file names unique across sections so guide URLs survive a move.
export interface Section {
  id:string
  name:string
  icon:string
  intro:string
  pages:[string,string][]
}

export interface Guide {id:string;name:string;section:Section}
export interface Heading {id:string;text:string;depth:number}
export interface Article {title:string;description:string;html:string;sections:Heading[]}
export interface Topic {url:string;title:string;guide:string;group:string;body:string}

export const projects=[
  {id:'romy-park',name:'Romy Park',label:'Illustrator · Visual builder',focus:'Start here to build a portfolio block by block. Upload the art, design both pages and publish without writing code.'},
  {id:'morrow',name:'Morrow Bakehouse',label:'Bakery · Native CSS',focus:'Design a responsive shop window and share the same menu across three pages.'},
  {id:'low-signal',name:'Low Signal',label:'Festival · Tailwind CSS',focus:'Build a poster, a running order and artist profiles with a custom Tailwind theme.'},
  {id:'tide-table',name:'Tide Table',label:'Journal · Native CSS',focus:'Publish an illustrated journal with custom fields, post templates and dynamic lists.'}
]

export const sections:Section[]=[
  {
    id:'start',name:'Get started',icon:'compass',
    intro:'Run Plinth locally, find your way around and publish your first page.',
    pages:[
      ['quickstart','Install Plinth'],
      ['tour','Tour the builder'],
      ['first-page','Your first page'],
      ['dashboard','Dashboard'],
      ['glossary','Glossary']
    ]
  },
  {
    id:'tutorials',name:'Site tutorials',icon:'clapperboard',
    intro:'Follow a narrated build from a blank canvas to a published site.',
    pages:[
      ['practice-site','Set up a practice site'],
      ...projects.map(({id,name}):[string,string]=>[id,name])
    ]
  },
  {
    id:'editor',name:'Visual editor',icon:'panels-top-left',
    intro:'Work on the canvas, arrange layers and adapt your design to each screen.',
    pages:[
      ['inserter','Add a block'],
      ['builder-tools','Layers and shortcuts'],
      ['blocks','Block reference'],
      ['checklists','Checklists'],
      ['reading','Reading preferences'],
      ['code-editor','Code editor'],
      ['grid','Sections, flex and grid'],
      ['responsive','Responsive design'],
      ['photos','Photos and galleries'],
      ['embeds','Embeds']
    ]
  },
  {
    id:'design',name:'Site design',icon:'palette',
    intro:'Set a visual direction and reuse the same design across your site.',
    pages:[
      ['design','Global styles'],
      ['fonts','Local fonts'],
      ['patterns','Patterns'],
      ['templates','Site templates'],
      ['navigation','Navigation menus'],
      ['bindings','Content bindings'],
      ['widgets','Dynamic blocks']
    ]
  },
  {
    id:'plugins',name:'Included plugins',icon:'puzzle',
    intro:'Activate optional blocks, edit their settings and try them in Preview.',
    pages:[
      ['forms','Plinth Forms'],
      ['motion','Plinth Motion'],
      ['maps','Plinth Maps'],
      ['charts','Plinth Charts'],
      ['calculator','Plinth Calculator']
    ]
  },
  {
    id:'publishing',name:'Content and publishing',icon:'newspaper',
    intro:'Write and schedule posts, review changes and manage your library.',
    pages:[
      ['publishing','Pages and posts'],
      ['seo','Search and structured data'],
      ['entry-list','Bulk editing'],
      ['media','Media library'],
      ['collaboration','Collaboration'],
      ['revisions','Revisions and recovery'],
      ['discussion','Comments and moderation'],
      ['post-by-email','Post by email']
    ]
  },
  {
    id:'admin',name:'Site administration',icon:'settings-2',
    intro:'Invite a team, set access levels and manage languages and privacy.',
    pages:[
      ['accounts','People and roles'],
      ['i18n','Languages'],
      ['mail','Email notifications'],
      ['privacy','Privacy requests'],
      ['consent','Cookie consent and tags'],
      ['page-counts','Page views'],
      ['network','Multiple sites']
    ]
  },
  {
    id:'developers',name:'Developers',icon:'braces',
    intro:'Trace a request, build a plugin or theme and connect another application.',
    pages:[
      ['site-project','Develop a site'],
      ['architecture','System architecture'],
      ['codebase','Repository guide'],
      ['first-plugin','Your first plugin'],
      ['extensions','Themes and plugins'],
      ['tailwind','Tailwind CSS'],
      ['api','REST API'],
      ['community-api','Users and comments API'],
      ['abilities','Discoverable actions']
    ]
  },
  {
    id:'wordpress',name:'WordPress migration',icon:'arrow-right-left',
    intro:'Move your content and designs, compare features and connect clients.',
    pages:[
      ['migration','Migration checklist'],
      ['transfer','Content transfer'],
      ['theme-import','Import a block theme'],
      ['wp-rest','WordPress REST API'],
      ['xmlrpc','XML-RPC publishing'],
      ['xmlrpc-media','XML-RPC media'],
      ['xmlrpc-comments','XML-RPC comments'],
      ['parity','Feature comparison']
    ]
  },
  {
    id:'operations',name:'Hosting and maintenance',icon:'server',
    intro:'Prepare an HTTPS host, monitor the site and rehearse a recovery.',
    pages:[
      ['hosting','Hosting and storage'],
      ['health','Site health'],
      ['performance','Measuring performance'],
      ['backup','Back up and restore'],
      ['troubleshooting','Troubleshooting']
    ]
  }
]

export const guides:Guide[]=sections.flatMap(section=>section.pages.map(([id,name])=>({id,name,section})))
