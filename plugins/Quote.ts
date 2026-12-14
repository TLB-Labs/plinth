import type {Plugin} from 'plinth-cms'
// Installed extensions are trusted ES modules, shared by the builder and publisher.
export default {
  apiVersion:1,
  title: 'Pull quote',
  description: 'Adds an editorial quotation block to Insert.',
  icon: 'quote',
  defaults: { text: 'Good design begins with listening.', size: 32 },
  shortcode({text},{escape}) {
    return '<blockquote>“'+escape(text)+'”</blockquote>'
  },
  render(item, escape) {
    return '<blockquote>“' + escape(item.text) + '”</blockquote>'
  }
} satisfies Plugin
