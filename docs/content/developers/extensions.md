# Themes and plugins

Administrators can activate included plugins and install portable packages for editors. Operators can extend the renderer itself with trusted code. Plinth uses its own block and rendering contracts. PHP extensions require porting.

![The Plugins screen with installed modules and their activation controls](../images/plugins.jpg)

For a full project example, [download a working chart and read the API 1 guide](plugin-api.md). The [CSS reference](theme-api.md) covers stable theme variables and block selectors.

## Included plugins

In Plinth v0.2.0 or later, open **Plugins** and look for **Included with Plinth**. Choose **Activate** beside a plugin or select it under **Install plugin** and choose **Activate in this draft**. Each plugin starts off. No account, download or uploaded code is required.

- [Plinth Calculator](../plugins/calculator.md) estimates service prices and material quantities with a live breakdown.
- [Plinth Charts](../plugins/charts.md) plots editable data or numbers from public entries, with an accessible data table.
- [Plinth Maps](../plugins/maps.md) turns a local plan into an interactive map with stops, directions and links.
- [Plinth Motion](../plugins/motion.md) displays an interactive model or built-in shape, with scroll, drag and reduced motion controls.
- [Plinth Forms](../plugins/forms.md) adds conditional forms, [spam protection](../plugins/forms.md#protect-the-inbox) and guides with branching results.

Open **Insert**, add the block and edit it under **Content**. Test the page in **Preview**, then publish the site. Deactivation preserves saved blocks for later. Publish again to remove their live output. The runtime supplies updates with Plinth itself. If you use v0.1.1, [upgrade your project](../operations/hosting.md#updates) to get the five plugins.

## Install a package

1. Open **Plugins → Install plugin** or **Appearance → Install theme**. Select a gallery item or a JSON file. The package summary shows its identity, version and capabilities.
2. Keep **Activate in this draft** or **Apply to this draft** checked to try the package. Clear the box to install it inactive. Choose **Install plugin** or **Install theme** to confirm.
3. Use **Configure** on a plugin row for global fields. A block plugin appears in **Insert** while active. Select a block and use **Content** to edit its fields. Deactivation hides the block on the next publication and keeps its values.
4. Preview the draft. Publish the **site** to release plugin and theme changes across all pages.
5. **Download JSON** exports a portable copy of the package. Check its default values, links and included designs before sharing.

## Review updates and roll back

Open **Updates** to see installed packages alongside a searchable gallery of other themes and plugins. Use **Check again** to read the current catalog. A package with the same kind and ID and a higher version is an update. For example, 1.10.0 is newer than 1.9.0. Administrators can review a single change here, under **Plugins** or under **Appearance → Theme packages**. **Review all updates** lets you compare several changes and save them in one draft revision. A failed validation keeps the whole revision out of the draft.

- To use a local file, open **Install plugin** or **Install theme** and choose a JSON package with the same kind and ID. The dialog distinguishes an update, a same-version replacement and a downgrade. An identical file leaves the install button disabled.
- Compare the installed and proposed columns before confirming. The review lists changes to block support, automatic placement, field labels and types, defaults, theme styles and included designs. It flags changed layouts and defaults without displaying saved field values. Download the JSON to inspect exact templates, links and defaults.
- Updating keeps activation, selected theme and current field values. A removed field stops displaying. Its stored value can return if a later package uses that key. Appearance saves the current design preview alongside the package. Previously copied templates and patterns remain independent.
- **Restore previous** opens the same comparison for the most recently displaced package. Confirm to replace only that package in the draft. Current pages, settings, other packages and their edits stay in place. Preview the result and publish the whole site when ready.

Each site keeps one previous JSON package per installed kind and ID in SQLite. A successful rollback puts the version it displaced in that slot. Failed saves and unrelated draft edits leave it intact. The previous package and the gallery may have the same version number but come from different files. History starts with the first replacement after this feature is available. Earlier [site releases](../publishing/revisions.md) retain their own package snapshots.

Plinth checks for plugin blocks and shortcodes in pages, Trash, templates, patterns and bundled designs. Remove affected references before dropping block support. A missing plugin, unavailable font or incompatible field can also prevent a restore. Resolve the reported issue and try again. Removing a package clears its settings and previous-version slot. Deactivate a plugin or apply another theme first.

### Automatic draft updates

Select **Auto-update** on a package, or **Enable all** to include all currently eligible packages. Confirm the list of names. Future installations start with automatic updates off. Plinth checks every 12 hours while the site is running, including overdue checks after a restart. **Run auto-updates** checks enabled items immediately. Each update is validated and saved independently. A blocked package can stay on its previous version while others update. Check the row for its result and next check time.

These checks never publish the site. They use the permissions of the administrator who enabled them. Losing administrator access cancels that person's updates at the next check. The temporary local administrator also loses access after owner setup. Safe mode pauses the schedule. Manually replacing, rolling back or removing a package clears its automatic update preference. Review changes before re-enabling them. [Restoring a backup](../operations/backup.md) starts with updates off.

### Site catalog

The built-in gallery (`public/extensions/catalog.ts`) works offline. An operator can also put a UTF-8 `catalog.json` in the site's data directory, beside `plinth.sqlite`. For example, wrap two exported **Download JSON** objects in an array to offer them together. Use a separate file per network site. Write the complete file to a temporary path and rename it into place.

- Supply up to 200 validated JSON theme or plugin objects, 512 KiB each and 4 MiB in total. Give each kind and ID pair a single entry. IDs belonging to operator modules and CSS themes are reserved. Plugin IDs beginning with `Plinth` are reserved in any letter case. Leave those entries out of a site catalog. For an existing JSON plugin with that prefix, review an update by uploading the matching package on its original site.
- A site catalog package supersedes a built-in gallery item with the same kind and ID only when its version is newer. Use a new version for changed contents.
- On an invalid catalog, the gallery remains available, the dashboard displays a warning and unattended updates skip the cycle. Installation still checks the destination site's fonts, fields and designs.
- Keep write access with trusted operators. Review included content and link targets. Plinth reads local JSON files and never downloads a registry or executes package scripts. Keep an operator copy of the file with your deployment configuration.

## Create a theme

Save this object as `Rustic.plinth.json` and install it in Appearance.

```json
{
  "kind": "theme",
  "apiVersion": 1,
  "id": "Rustic",
  "title": "Rustic",
  "description": "Serif headings on warm paper",
  "version": "1.0.0",
  "styles": {
    "paper": "#fbf5ec",
    "ink": "#33271e",
    "accent": "#905034",
    "body": "Inter",
    "heading": "Georgia",
    "headingWeight": 500,
    "buttonRadius": 8
  }
}
```

Each theme needs three six-digit colours and heading and body fonts. Portable font choices are Inter, Georgia, Arial, Verdana and monospace. Site-local font keys require the corresponding font library. Optional heading styles are normal or italic. Global site style choices override the active theme’s palette and fonts. Reset a global choice to inherit the theme value. **Save variation** stores the preview's colours and fonts under another name.

Themes can supply [duotone presets](../design/design.md#duotone-presets) in `styles.duotones`. Use an array of up to 12 entries such as `{"id":"dusk","name":"Dusk","shadows":"#102850","highlights":"#f8cc99"}`. Keep IDs stable across versions. Each ID must be unique in the array and contain one to 64 ASCII letters, numbers, underscores or hyphens. Names have a 40-character limit. Both colors require six hexadecimal digits.

### Move designs between sites

In **Appearance → Theme packages**, choose **Save variation**. Include site templates or saved patterns if you want to ship layouts with the theme. These options start off because a design can contain original text, links, file references and custom block values. Check the exported JSON before sharing it. The theme captures the current preview and saves your design changes to the draft. It keeps the previewed theme active.

Install the downloaded JSON on the destination site and choose **Add designs** beside the theme. Each design is optional. Templates with an occupied location are skipped, including inactive ones. Individual and query card templates match by title. Patterns match by kind and name. Active templates keep their activation state in the draft. Review them in **Site templates** before publishing.

Each copy gets new IDs. A copied archive keeps its association to a query card copied at the same time. A synced section keeps its association when you include its matching pattern. Omitted dependencies fall back to the standard list or a detached section. Menus use the destination's primary menu or the navigation block's local links. Updating or removing a theme leaves copies in the site's library.

Try the **Tidal** package in the offline gallery. It includes a query card, an archive design, an introduction pattern and two named swatches. The `templates` and `patterns` arrays use Plinth's native block trees. Installed designs go through the same validation as their editable copies. The upload limit is 512 KiB. Supply referenced media, fonts, plugins, taxonomies and custom content types separately. Operator CSS outside the supported style properties stays with the installation.

## Create a block

```json
{
  "kind": "plugin",
  "apiVersion": 1,
  "id": "ProjectNote",
  "title": "Project note",
  "version": "1.0.0",
  "icon": "flag",
  "description": "A labelled note for a project page",
  "block": {
    "fields": [
      { "key": "label", "label": "Label", "type": "text", "default": "In progress" },
      { "key": "note", "label": "Note", "type": "multiline", "default": "Open this autumn." }
    ],
    "view": {
      "tag": "aside",
      "variant": "card",
      "children": [
        { "tag": "strong", "variant": "kicker", "text": "{{label}}" },
        { "tag": "p", "text": "{{note}}" }
      ]
    }
  }
}
```

A plugin may define a block, a placement or both. A placement has a `slot` of `beforeContent` or `afterContent`, a `types` array of content type slugs and a `view`. Global fields belong in the plugin’s `settings` array. Refer to them with `{{setting.key}}`. Views also accept `{{site.name}}` and `{{page.title}}`. Anchors use the `href` property and are checked by the same link renderer as built-in blocks.

Each view node takes a `tag` and either `text` or `children`. Use `div`, `aside`, `section`, `article`, `header`, `footer`, `figure`, `figcaption`, `blockquote`, `cite`, `p`, `h2` through `h6`, `strong`, `em`, `span`, `small`, `code`, `ul`, `ol`, `li`, `a`, `time`, `mark`, `details` or `summary`. The `PluginView` type and the package validator use the same list. A package cannot contain JavaScript, arbitrary attributes or raw CSS. Use the package ID as a shortcode to supply fields directly, such as `[ProjectNote label="New" note="Open daily"]`.

### Controls and responsive styles

Install **Project spotlight** from the offline gallery (`public/extensions/catalog.ts`). Change **Content** to edit the project and toggle the link. Use **Style → Block styles** for colors, spacing, type size and alignment. Switch to Tablet or Mobile and change a field to override just that value. **Reset** next to the control reveals its inherited value. Desktop resets to the plugin default. Copying styles between instances of the same plugin includes these controls and preserves each project's text.

A portable JSON plugin can specify up to 24 settings and 24 block fields. Give each field a unique `key` within its group, a `label` and a `type`. Start the key with a letter and use up to 56 ASCII letters, digits, underscores or hyphens. Avoid `constructor`, `prototype` and `toString`. Field values and defaults are strings, including numbers and booleans. Only `text`, `multiline` and `url` can omit the default in a portable package.

| Field type | Values and options |
| --- | --- |
| `text`, `multiline`, `url` | A single line, multiple lines or a destination. The default accepts up to 4,000 characters. Saved text can contain up to 30,000 characters and a URL up to 4,096. |
| `color` | A six-digit hex color such as `"#102850"`. |
| `number` | An integer such as `"24"`. Optional numeric `min`, `max` and `step` default to 0, 2,000 and 1. Values must fall on a step starting at the minimum. |
| `select` | Set `options` to a list of one to 32 choices such as `[{"value":"center","label":"Center"}]`. Use unique values of one to 64 ASCII letters, digits, underscores or hyphens. The default must match a choice. |
| `boolean` | A checkbox with `"true"` or `"false"`. Set `"showIf":"showLink"` on a view node to include it only when that field is checked. |

Add a field such as `{"key":"inset","label":"Padding (px)","type":"number","min":0,"max":96,"step":2,"default":"24","responsive":true}` to the example block. Bind it on the `aside` with `"style":{"padding":"inset"}`. Each property takes a field key. Use a `setting.` prefix for a global setting. Only `color`, `number` and `select` block fields bound to a style can set `responsive` to true.

- `color`, `background-color` and `border-color` take color controls.
- `gap`, `padding`, `border-radius`, `font-size` and `max-width` take numbers in pixels.
- `text-align`, `align-items`, `justify-content`, `flex-direction`, `font-weight`, `font-style` and `text-transform` take a select with supported choices (`public/extensions/plugin-fields.ts`).

The desktop value lives in `block.values`. Tablet and mobile overrides use `block.tablet.values` and `block.mobile.values`. For example `"mobile":{"values":{"inset":"12"}}` sets 12 px on mobile. Styles follow the [canvas breakpoints](../editor/responsive.md). Text and URL substitutions always use the desktop value. Invalid style arguments in a shortcode fall back to the field default.

## Rich block controls

Trusted modules can present a group of fields as a reorderable list. Declare a block field with `type: 'rows'`, an optional singular `rowLabel` and a nonempty `columns` array. Columns can use the standard controls or `decimal`. Keep nested groups, media pickers, device overrides and visibility conditions out of columns. Give each column a string default for new rows. The group's `default` is `JSON.stringify` of an array of records, one string per column key. The inspector handles the JSON while editors add, reorder and remove rows. Set `min` and `max` to bound the count. The defaults are zero and 100. The whole field must fit in 30,000 characters.

For signed numeric inputs use `type: 'decimal'` and optional `min` and `max`. Only `number` accepts `step`. A trusted module can raise the integer maximum to 9,999. To show a block field only for one selected option, set `visibleWhen: {key: 'mode', value: 'custom'}` on that field. Switching options preserves hidden values. Check the mode when rendering. Portable JSON packages keep the [standard controls](#controls-and-responsive-styles).

Use a top-level `image` field to choose a file from the local media library. Its value is a site-relative image path or an empty string. For a visual position control on each row, set `pointPicker` to an object with `image` (the image field key), `x` and `y` (decimal column keys with a range of 0–100), and `fallback` (a trusted static SVG plan). The inspector measures percentages from the left and top. The [Maps guide](../plugins/maps.md) shows how this works. URL columns can search published pages and posts.

A trusted `model` field selects a [GLB file](../publishing/media.md#add-a-3d-model) from the local library. It stores an empty string or a path under `/uploads/`. The [Motion plugin](../plugins/motion.md) uses a static poster and defers the 3D engine until the viewer approaches the viewport.

## Operator extensions

For a guided example, [create a typed block and a CSS theme](site-project.md#add-a-block-and-a-theme). Both generated projects and source checkouts support `npm run generate -- plugin StudioNote` and `npm run generate -- theme Linen`. The `plinth-cms` module exports the shared plugin types. Import `record` from it in server companions to narrow unknown JSON values to objects.

Place trusted TypeScript or JavaScript ES modules in `plugins/` and CSS in `themes/`. Use one source extension per plugin. The browser module can be `Quote.ts` or `Quote.js`, with a matching `.server.ts` or `.server.js` companion. Plinth serves browser code as JavaScript. The browser build bundles each plugin with its imported helpers and browser-compatible packages. Put local helpers in a subdirectory of `plugins/` so Plinth only discovers the entry module. Use type-only imports for contracts. The build rejects imports of server companions. Keep site-wide CSS in the theme. For local block styles, give the plugin a static `css` string scoped under a unique class. When the block renders content, published pages link its stylesheet once in the document head. A change to the static CSS versions the visitor assets after restart. Use root-relative paths for local resources. Plinth keeps styles with page-relative `url()` references or `@import` in the head so their base URL stays the same. Never interpolate editor values into the stylesheet. Choose TypeScript syntax Node.js can erase directly. Run `npm run typecheck` from the project root to check TypeScript plugins. Filenames use letters, digits, underscores and hyphens. Run `npm run dev` for automatic discovery on save, or restart a server started with `npm start`. Files are shared by sites running this installation. The editor imports plugin modules in the browser and the publisher imports them under Node. Module top-level code runs even before activation. Protect these directories and never put credentials or private logic in browser-visible modules.

A plugin can expose a synchronous `render(block, escape, context)`, `beforeContent(context)`, `afterContent(context)` or `shortcode(attributes, context)` function. Hook output is trusted HTML. Escape every user-provided string. Context includes the current site and entry, editor mode, global settings, text extraction, permalink and safe link/media helpers. Keep output deterministic, as public HTML is rendered at publication and cached. See Quote (`plugins/Quote.ts`) and ReadingTime (`plugins/ReadingTime.ts`).

For a working build pipeline, try [Tailwind CSS with a theme and TypeScript plugin](tailwind.md). CSS should be scoped to `.site`. For example, a new `themes/Ink.css` can contain the following.

```css
.site { --paper: #ffffff; --ink: #142445; --display: Georgia, serif; }
.site .button { font-weight: 700; }
```

Keep the exact versions of operator-managed code with backups. Restoring a site release or a [draft recovery copy](../publishing/revisions.md#recover-a-saved-draft) restores package data and active module names. Check package downgrades in the comparison before confirming. The executable files remain under operator control.

### Choose where to store block data

Use `defaults` to initialise a new block. The generated plugin uses `defaults: {text: 'Write your note here.'}` and reads `block.text`. Existing blocks keep their saved properties.

Use `fields` to add named inspector controls. The inspector displays the field’s `default` when the value is missing and saves edits in `block.values`. A trusted renderer receives the saved block. The Counter below reads `block.values?.label || 'Add one'` so its button still has a label if the field is missing or empty. To save initial values on insertion, also supply `defaults: {values: {label: 'Add one'}}`. For site-wide values, declare `settings` and read the resolved defaults and overrides from `context.settings`.

Plinth includes `block.text` in the entry’s plain text. It skips `block.values`, even for fields displayed by the renderer. Put important wording in a paragraph alongside the block so it reaches automatic summaries, feeds, site search and public REST content. A renderer can still publish field values in HTML. Keep secrets out of block data.

Use `satisfies Plugin` on the module and `satisfies PluginField[]` on separately declared field lists. TypeScript checks the options for each control. Plinth also checks JavaScript declarations at startup and JSON declarations on installation. A misspelling such as `nmber` fails registration.

### Add interaction to a block

The `mount` hook, deferred imports and fixed-choice forms are available in [v0.2.0 or later](../operations/hosting.md#updates).

A trusted operator block can export a `mount(element, signal)` method alongside `render`. A visitor page loads the browser module when the active block renders nonempty HTML. **Preview** in the builder reuses the editor’s installed modules. **Preview in a new tab** loads them the same way as a visitor page. Plinth calls `mount` once per rendered instance, including new instances after a preview redraw. The editable canvas shows the rendered content without running the interaction.

Create a file named `Counter.ts` in your project’s `plugins/` directory with the following code. Restart Plinth, activate **Counter** and insert it twice. Open **Preview** and check that the two buttons count independently.

```ts
import type {Plugin} from 'plinth-cms'

export default {
  title: 'Counter',
  icon: 'blocks',
  fields: [{key: 'label', label: 'Button text', type: 'text', default: 'Add one'}],
  render(block, escape) {
    return '<button type="button">' + escape(block.values?.label || 'Add one') +
      '</button> <output>0</output>'
  },
  mount(element, signal) {
    const output = element.querySelector('output')!
    element.querySelector('button')!.addEventListener('click', () => {
      output.value = String(Number(output.value) + 1)
    }, {signal})
  }
} satisfies Plugin
```

Keep DOM access inside `mount` and scope it to the supplied element. The method can return a promise. Plinth aborts the supplied signal before replacing the preview or leaving it. Pass `{signal}` to listeners on the window or document. Use an abort handler to disconnect observers, stop animation loops and release graphics resources. After an asynchronous load, check `signal.aborted` before touching the block. A visitor navigating back from the browser cache retains the original block. Render a useful initial state in case the module cannot load. Only public information belongs in the markup and browser module. JSON packages cannot register scripts, and safe mode disables operator modules.

### Defer a large dependency

The editor imports installed plugin entry modules to list them, including plugins that are switched off. A static import in one of those modules runs at the same time. To defer a map or 3D library, import it from a helper and load that helper inside the plugin’s `mount` method.

Try this small example first. Inside your project’s `plugins/` directory, create the subdirectory `chart/` and put the following code in `draw.ts`. The text stays visible even if the chart cannot load.

```ts
// file: chart/draw.ts
export function draw(element: HTMLElement) {
  const meter = document.createElement('meter')
  meter.value = 0.75
  meter.setAttribute('aria-label', 'Tickets reserved')
  element.append(meter)
}
```

In `plugins/`, create a file named `Reservations.ts` alongside the `chart/` directory.

```ts
import type {Plugin} from 'plinth-cms'

export default {
  title: 'Reservations',
  icon: 'blocks',
  fields: [],
  render() { return '<span>75% of tickets reserved</span> ' },
  async mount(element, signal) {
    const { draw } = await import('./chart/draw.ts')
    if (!signal.aborted) draw(element)
  }
} satisfies Plugin
```

Use a literal path. Plinth builds the helper and its dependencies as a separate versioned browser module. The browser requests it when a block mounts in Preview or on a visitor page. Changing the helper also changes the asset version. Use the Network panel to confirm the editing canvas can stay on its initial HTML until Preview opens.

### Use a packaged dependency

A project can keep a trusted plugin in an installed dependency. Review the code, licence and dependency tree before installing it. For a tarball from your team, keep it in the project and use `npm install --save-exact ./vendor/studio-events.tgz`. Commit the matching lockfile and keep the archive available when running `npm ci`. Plinth itself is distributed through GitHub releases.

For a dependency named `@studio/events` with separate browser and server exports, create two files in the project’s `plugins/` directory. Put `export {default} from '@studio/events/browser'` in `StudioEvents.ts` and `export {default} from '@studio/events/server'` in `StudioEvents.server.ts`. The project filenames set the plugin ID. Use a package with types that works with the project's installed `plinth-cms` version. Run `npm run typecheck`, restart the server, then test both editor and visitor pages on a practice site. Keep server imports out of the browser entry.

## Server-only code

Register [discoverable actions](abilities.md#register-an-operator-action) on server modules when clients need declared permissions and machine-readable schemas. Ordinary extension routes are also available.

A trusted plugin can have a second ES module next to the browser module. For example, ReadingTime.server.ts (`plugins/ReadingTime.server.ts`) belongs to ReadingTime.ts (`plugins/ReadingTime.ts`). Plinth never serves the server module as a public asset. It runs with the privileges of the Node process. Treat installation as a code deployment.

Activation changes are made in the draft. The release controls public hooks and endpoints. Disabled extensions keep their data. Plinth loads the modules at startup, so use hooks for work that should run only while active. The following example adds an editorial rule to a matching browser plugin.

```ts
// plugins/Byline.server.ts
import type {ServerPlugin} from 'plinth-cms'

export default {
  validatePublication({site}) {
    const missing = site.pages.find(p => p.type === 'post' &&
      !p.pending && !p.draft && !p.trashedAt && !p.excerpt?.trim())
    if (missing) return 'Add an excerpt to ' + missing.title
  },
  activated({setOption}) {
    setOption('firstRun', true)
  },
  routes: {
    status: {
      method: 'GET',
      permission: 'admin',
      handle({getOption}) {
        return {initialised: getOption('firstRun', false)}
      }
    }
  }
} satisfies ServerPlugin
```

| Hook | Timing and result |
| --- | --- |
| `validateDraft`, `validatePublication` | Run synchronously on a cloned draft or proposed release with `actorId`. Return a short error string to stop the save. Return `true` or nothing to accept. A single-entry publication receives the proposed combined site. |
| `draftSaved` | Receives `version` and `actorId` after every successful draft or publication commit. |
| `activated`, `deactivated`, `published` | Run after the release commits. Deactivation receives the prior settings. Publication and activation receive the new settings. Startup and scheduled refreshes rebuild HTML without repeating these events. |
| `filterHTML(html, context)` | Return the complete HTML string synchronously. Context provides `entry` with identity, title, type, slug and visibility, `path`, and `text()`. Archives and error pages can have no ID. Output is trusted. Use `escape()` for content. |

All hooks receive `id`, `siteName`, resolved `settings`, `escape` and `getOption(key, fallback)` in their context. Post-commit hooks also receive `setOption(key, value)` and may return promises. Post-commit failures are logged. They cannot roll back a stored release. These callbacks do not form a durable job queue.

From v0.7.0, **activated**, **published** and **deactivated** also receive the same `site` summary and `entries` reader as routes and abilities. Deactivation uses the previous release. The summary has `name`, `url`, `tagline`, `language` and `timezone`. The URL is the configured site address, then the hosted origin, or an empty string for an unconfigured local site. Draft saves keep their existing context. Full site copies remain confined to the two validation hooks on the server.

### Extension endpoints

Discover routes with `GET /api/v1`. Activate Reading time and publish the site with at least one public post. On Forma Studio, try `/api/v1/extensions/ReadingTime/estimate?slug=designing-for-light`. On your own site, replace `designing-for-light` with a published post’s slug. The result is wrapped in `{item}`. Missing items return 404. Deactivating a plugin removes its routes on publication.

Declare a route as an object under `routes` with `method`, `permission` and `handle(context)`. Start each route name with a letter or digit and use letters, digits, hyphens and underscores. Declare `GET` or `POST`. A `GET` route also handles HEAD requests. Only `GET` can use `permission: 'public'`.

Authenticated routes and plugin [abilities](abilities.md#register-an-operator-action) accept `write` for contributors and above, `site` for editors and administrators, or `admin` for administrators. The `account` permission is reserved for built-in actions. See the [REST authentication rules](api.md).

Handlers receive `params` as URLSearchParams, the authenticated `actor` ID and role when required, and `entries(type)` for summaries of public entries of the chosen type, defaulting to posts. Each summary includes `id`, `type`, `title`, `slug`, `url`, `date`, `summary`, `text()` and an independent `fields` object. Use `entries('post', ['visits'])` to copy selected [public fields](plugin-api.md#read-public-entries). Without the second argument the field object is empty. POST handlers additionally receive a JSON `input` object up to 1 MiB and `setOption`. Each site and plugin has its own SQLite key space. Keep each JSON value within 256 KiB. Pass `undefined` to delete a key. Options are independent of draft revisions and included in database backups. Avoid putting personal data or secrets in these options.

To return an expected error, throw `new RouteError(404, 'Event not found.')` from a route handler. Import `RouteError` from `plinth-cms`. Choose an integer from 400 to 499 and a public message of 1–500 characters. The response contains `{"error":"Event not found."}`. Keep private input and stack traces out of that message. Ordinary exceptions receive a generic response.

### Collect a fixed set of choices

For a small poll or project brief, an operator plugin can declare a choice form. Each response must contain exactly one of the specified strings for every field. Free text, file uploads, missing answers and extra keys are rejected. A form does not give the visitor access to an authenticated extension route.

For a plugin named `Brief.ts`, add `Brief.server.ts` beside it in the project’s `plugins/` directory.

```ts
import type {ServerPlugin} from 'plinth-cms'

export default {
  formChoices: {
    Format: ['Illustration', 'Website'],
    Schedule: ['This quarter', 'Next quarter']
  }
} satisfies ServerPlugin
```

Render labelled select inputs in the matching browser block. From its `mount` method, handle the visitor’s submit action with a same-origin request. Use the same labels and values as the server. A helper under `plugins/` can share the choices. Keep the browser independent of the server companion.

```ts
const response = await fetch('/api/forms/Brief', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Plinth': 'form' },
  body: JSON.stringify({ Format: 'Website', Schedule: 'Next quarter' })
})
if (!response.ok) throw Error('The brief was not saved. Please try again.')
```

A successful request returns HTTP 201 with `{"received":true}`. The API accepts requests only while the plugin is active in the published site. To rehearse without saving, handle the demonstration locally when `location.pathname` is `/admin` or `/admin/preview`. The form accepts up to 20 fields in a JSON body of at most 16 KiB. Field names can contain up to 100 characters and choices up to 180. Form requests share a limit of ten attempts per [source network](../operations/hosting.md#visitor-addresses-behind-a-proxy) and 120 per site each minute, with the final 24 reserved for new sources. With the default settings, visitors behind one proxy share its allowance.

Each plugin has its own inbox of 100 responses shared across its blocks. A full inbox returns HTTP 409 and retains all earlier responses. Tell the visitor their response was not saved and offer another way to contact the site. The [dashboard and email warnings](../plugins/forms.md#review-and-remove-responses) apply to the included Plinth Forms plugin.

Administrators can open **Plugins → Responses** beside the plugin name. In v0.2.2 and later, **Export responses (JSON)** downloads the current inbox from the administrator-only route `GET /api/form-inbox/Brief` for this example. Each record has an `id`, a UTC timestamp in `created` and an ordered array of label and value pairs in `answers`. Select responses and choose **Delete selected** to remove them permanently. Deactivating and publishing closes the form. Review the inbox before removing the operator files. The inbox stores the answers and submission time in SQLite independently of releases. Database backups include these records. Keep choices free of personal data.

### Collect choices from a published block

From v0.7.0, a server companion can use a synchronous `formChoices` function instead of a fixed object. Try the [Studio Events workshop](plugin-api.md#build-a-workshop-poll). Use an explicit editor control to open or close the form.

```ts
import type {ServerPlugin} from 'plinth-cms'

export default {
  apiVersion: 1,
  formChoices({block}) {
    const {open, first, second} = block.values
    if (open !== 'true' || !first?.trim() || !second?.trim()) return null
    return {Session: [first.trim(), second.trim()]}
  }
} satisfies ServerPlugin
```

For that example, use a browser block with a boolean `open` control and text controls named `first` and `second`. Submit the same-origin request described above with a different body.

```json
{
  "entry": "public-entry-id",
  "block": "published-block-id",
  "website": "",
  "answers": {"Session": "Morning"}
}
```

Use the actual page and block IDs from rendering. Leave the hidden `website` input empty. The server checks the current public entry, active layout, plugin ID, block and hidden ancestors before it calls the companion. A callback receives `entry` with ID, title, slug, URL and date, and `block` with ID and a read-only copy of the stored values. Share any missing-value defaults with your renderer. It receives no visitor answers. Return `null` to close the form or a `FormChoices` object with 1–20 labels of up to 100 characters each and non-empty string options of up to 180 characters.

Only declared choices go into the plugin’s inbox. Changing the choices takes effect on publication. A stale value is rejected. This path also uses the local ten-minute submission limits of [Plinth Forms](../plugins/forms.md). A choice callback gives no access to other inboxes, verification tokens, email or arbitrary public POST routes. For an event that needs contact details, a challenge or mail notices, use an accompanying **Plinth Forms** block for registration.

### Retire a project plugin

Use **Deactivate** to turn off a plugin temporarily and keep its settings. For permanent removal, keep the matching browser module, helpers and server companion installed while you prepare the draft. Work through each site sharing the project.

1. [Back up the site and project](../operations/backup.md). If the plugin accepts submissions, export its inbox from **Plugins → Responses**. You need the companion installed to access that inbox.
2. As an administrator, open **Plugins** and choose **Review retirement of Quote** under **Project file**, substituting your plugin ID. Check the draft and published site separately. The review counts stored settings and lists each affected entry, site template, pattern or theme design. Match the path, item ID and block ID when titles repeat. Shortcodes show the tag without its arguments.
3. Replace each listed draft block and shortcode with content you intend to keep. Check inactive templates, designs in installed theme packages and entries in Trash too. Save your changes and open the review again. **Cancel** leaves the draft unchanged.
4. When the draft has no remaining blocks or shortcodes for the plugin, type the exact ID and choose **Retire from draft**. This deactivates the plugin and clears its saved draft settings. If the draft already has neither, skip this step. A changed draft requires a fresh review.
5. If the published site still refers to the plugin, [review and publish the whole site](../publishing/publishing.md#review-a-site-release). Publishing a single entry leaves the live plugin list in place. Check other pending changes before publishing. Verify the affected pages and routes while signed out.
6. Once every site is clear of draft and live dependencies, stop the server, move the plugin files outside `plugins/` and restart. Keep any helpers other modules use. Check readiness, the public site and an unrelated draft save.

The review shows site totals for retained releases and draft recovery copies. Older snapshots can still require the original files. Retirement leaves those snapshots, entry revisions, plugin options and inbox responses in place. It does not create a new recovery copy. To reinstall, restore the trusted files under the same ID and restart. Check the inbox and stored options before activating the plugin again. Recreate any draft settings you cleared.

### Recover from a broken operator plugin

Rehearse each change against a [restored copy](../operations/troubleshooting.md#a-plugin-prevents-startup) before restarting the live installation. Test a page that renders your block, saved settings, any server hooks and the editor. In v0.2.2 and later, duplicate IDs, import errors, invalid declarations and browser build failures disable the affected module pair. Unrelated sites can still serve their own releases. Check **Plugins** for the failed step.

Keep the module name stable. A site records the server companions and draft and publication validators used by its active modules. Removing a required companion or validator blocks further use until it is restored or the dependency is retired. Check the file set manually during the first upgrade from an older database. Validate synchronously and return a useful message for a rejected edit. If your hook throws, Plinth reports the plugin and phase without passing the underlying exception to the browser.

Restore trusted files and restart normally to rebuild the committed release. To retire a plugin whose draft cannot open, [review removal in safe mode](../operations/troubleshooting.md#retire-a-plugin-from-a-broken-draft). A reviewer must publish the new draft separately. A successful import still executes trusted code with server privileges. Keep untrusted code out of the project.
