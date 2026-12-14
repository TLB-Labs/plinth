import {readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {reservedPluginId} from '../public/extensions/extensions.ts'
import {projectRoot} from '../server/paths.ts'

function generate() {
  const [kind,id,...extra]=process.argv.slice(2)
  if(!['plugin','theme'].includes(kind) || !id || extra.length) {
    throw Error('Use npm run generate -- plugin StudioNote or npm run generate -- theme Linen')
  }
  if(!/^[A-Za-z][\w-]{0,63}$/.test(id) || /^(?:con|aux|prn|nul|com\d|lpt\d|constructor|prototype|toString)$/i.test(id)) {
    throw Error('Start with a letter and use up to 64 letters, digits, underscores or hyphens. Avoid reserved filenames.')
  }
  const plugin=kind==='plugin'
  if(plugin && reservedPluginId(id)) throw Error('The Plinth prefix is reserved for included plugins. Choose another name.')
  const directory=join(projectRoot,kind+'s')
  const existing=readdirSync(directory).some(file=>
    file.replace(plugin?/(?:\.server)?\.[jt]s$/i:/\.css$/i,'').toLowerCase()===id.toLowerCase())
  if(existing) throw Error('There is already a '+kind+' named '+id+'. Choose another name.')
  const title=id.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ')
  const file=id+(plugin?'.ts':'.css')
  const contents=plugin?`import type {Plugin} from 'plinth-cms'

export default {
  apiVersion: 1,
  title: '${title}',
  description: 'Adds a short note to the page.',
  icon: 'info',
  defaults: {text: 'Write your note here.'},
  render(block, escape) {
    return '<aside class="note-${id}">' + escape(block.text) + '</aside>'
  }
} satisfies Plugin
`:`.site {
  --paper: #faf8f2;
  --ink: #25281e;
  --accent: #316039;
  --display: Georgia, serif;

  & .heading {
    letter-spacing: -0.025em;
  }
}
`
  writeFileSync(join(directory,file),contents,{flag:'wx'})
  console.log('Created '+kind+'s/'+file+'. '+(plugin?'Activate it in Plugins and find it in Insert.':'Select it in Appearance.'))
}

try {generate()} catch(error) {
  console.error(error instanceof Error?error.message:error)
  process.exitCode=1
}
