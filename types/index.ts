// Public contracts for operator plugins. Type-only imports disappear in the browser.
export type {Plugin,PluginContext,PluginField,PluginPackage,PluginView,ThemePackage,Placement} from './extensions.ts'
export type {ServerPlugin,ServerAbility,ExtensionContext} from '../server/extensions/server-extensions.ts'
export type {Block,BlockOptions,Section} from './blocks.ts'
export type {Entry,Site,Pattern,Template,SiteSettings,CookieConsent,ConsentCategory,ConsentService} from './content.ts'
export type {Design} from './design.ts'
export {record} from '../server/input.ts'
