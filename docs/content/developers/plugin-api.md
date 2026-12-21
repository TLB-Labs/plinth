# Plugin API and compatibility

Use the exports from `plinth-cms` to build a project plugin that works across runtime updates. This walkthrough uses API 1, available from Plinth v0.4.0. The example is a complete interactive chart with a data table, keyboard controls and a choice of manual or published values.

## Install the chart

[Download StudioChart for API 1](assets/studio-chart.zip)

Follow the [Tide Table video and walkthrough](../tutorials/tide-table.md#chart-a-public-field-with-a-project-plugin) to chart two sketch times. For a shorter example with visitor counts, follow the steps below.

Start in a disposable [site project](site-project.md) with native CSS or Tailwind. Save the ZIP beside the project directory. Review its contents before installing it. The archive contains the MIT licence and two trusted TypeScript files. These run as project code and belong on the operator’s machine.

1. Stop the development server. Check that `StudioChart.ts`, `charts/plot.ts` and `charts/LICENSE.txt` are free paths under your project’s `plugins/` folder. Keep the licence beside the plotting helper when copying or [backing up the project](../operations/backup.md#create-a-snapshot).
2. From the project directory, run the commands below. The extraction skips existing files. If the project uses Tailwind, run `npm run build:css` before starting the server.
3. Open **Plugins**. Two entries have the title **Plinth Charts**. Activate the one marked **Project file**. Leave the included copy inactive for this exercise.
4. Add a custom field named `visits` to two public posts under **Details → Custom fields**. Enter `42` on one post and `75` on the other. Save both edits.
5. On a page, insert **Plinth Charts**. In **Content**, set **Data source** to **Public entries**, **Content type slug** to `post` and **Numeric field key** to `visits`. Give the chart a useful title. Publish the site.
6. Open the live page. Inspect **View data table** and use the arrow keys between points. Change one value in the editor. The live chart keeps the previous value until you publish again.

```sh
unzip -n ../studio-chart.zip 'plugins/*'
unzip -n ../studio-chart.zip LICENSE.txt -d plugins/charts
npm run typecheck
npm start
```

The project ID comes from the filename, `StudioChart`. Its source matches the included [Charts](../plugins/charts.md) plugin. The only imports are the package entry point and a local plotting helper. Rename the display title in your copy if you plan to keep both.

## Read public entries

The following smaller block adds up visits across public posts. Save it as `StudioTotal.ts` in the same directory as the chart. Restart, activate **Total visits** and insert the block on a page. The two sample values give a total of 117.

```ts
// file: plugins/StudioTotal.ts
import {publicEntries, validFieldValue, type Plugin} from 'plinth-cms'

export default {
  apiVersion: 1,
  title: 'Total visits',
  render(_block, escape, {site}) {
    let total = 0
    for (const row of publicEntries(site, {fields: ['visits']})) {
      const value = row.fields.visits?.trim()
      if (validFieldValue({type: 'decimal', min: 0}, value)) total += Number(value)
    }
    return '<p>Total visits · ' + escape(total) + '</p>'
  }
} satisfies Plugin
```

`publicEntries(site, query)` returns an iterable of objects with `id`, `title` and a separate `fields` object. Each value is a string or absent. You can stop iterating once you have enough usable rows.

| Option in `PublicEntryQuery` | Result |
| --- | --- |
| `type` | Defaults to `post`. Use `page` or a registered content type slug for another collection. |
| `category` | Restricts results to a category slug and its descendants. |
| `sort` | Accepts `newest` (default), `oldest` or `title`. |
| `fields` | Lists the keys to copy. Omit it for titles and IDs with an empty field object. |
| `details: true` | From v0.7.0, adds `url`, `slug` and `date`. The default shape stays unchanged. |

Use `url` for links. It follows the site’s permalink settings and parent pages. It begins with a slash. The date string uses the scheduled publication time once public, then the publication time, then the creation time. A legacy entry with no date returns an empty string.

```ts
import {publicEntries, type Site} from 'plinth-cms'

export function readingList(site: Site) {
  return Array.from(publicEntries(site, {details: true, sort: 'oldest'}), row => ({
    title: row.title, href: row.url, published: row.date || undefined
  }))
}
```

A public field name starts with an ASCII letter and continues with letters, digits, underscores or hyphens. Private keys such as `_notes`, `prototype` and names inherited from `Object.prototype` are excluded. Only request values intended for everyone. A valid key says nothing about whether a value is appropriate to publish.

**Which version will visitors see?** The helper reads the site supplied to your hook. Public rendering uses the release. The editor can show unsaved changes to eligible entries. Both exclude drafts, pending reviews, scheduled entries before their publication time, private or password-protected entries and the trash. The projection omits the body, author and every field you did not request. It does not restrict what trusted code can read from the rest of its context.

## Build a workshop poll

[Download Studio Events for Plinth v0.7.0 and later](assets/studio-events.zip)

This API 1 example combines a browser block, a server companion and a project inbox. Use a practice project with either native CSS or Tailwind. Older runtimes lack the required helpers.

1. Stop the development server. Review the two TypeScript files in the download. Check that `StudioEvents.ts` and `StudioEvents.server.ts` are free names in the project’s `plugins/` folder. Extract both there. Keep the licence with your copy. Run `npm run typecheck` and restart with `npm start`.
2. In **Posts**, create a public post called **Open studio**, with slug `open-studio`. In **Details → Custom fields**, set `venue` to `Print room`. Save it as **Ready for publication**.
3. Activate **Studio events** under **Plugins**. Add its block to **Home**. Optionally choose a decorative photo. Under **Content → Workshops**, name the two workshops. Turn on **Collect votes**. Try the poll in **Preview**. It should confirm that no vote was saved.
4. Publish the whole site. On the live homepage, follow the venue link, go back and vote. Check the answer in **Plugins → Studio events → Responses**. This is an informal poll. It does not reserve places or restrict each person to one vote.
5. Visit `/api/v1/extensions/StudioEvents/venue?slug=open-studio` on that site. Expect the site name, title, venue, public path and date. Try a missing slug for a 404. Change the venue in the draft and reload the endpoint. It still returns the published value.
6. Keep the original live page open in one tab. Rename an option and publish from a second tab. Try the old choice in the first tab. It should fail. Reload to see the new option. Turn off **Collect votes** and publish again to close the poll. Earlier votes stay in the inbox until an administrator removes them.

Read `workshops()` in the browser file first. The same function checks the editor’s rows during publication and rebuilds the allowed choices from the released block when a reader votes. The server receives a separate submission and checks each answer. See [choices from a published block](extensions.md#collect-choices-from-a-published-block) for the request format.

## Use the package entry point

Import runtime helpers and types from `plinth-cms`. Internal file paths, editor state and database tables can change independently of API 1.

| Export | When to use it |
| --- | --- |
| `Plugin`, `PluginContext`, `PluginField`, `BlockOptions` | Type the [browser module, block values and inspector controls](extensions.md#choose-where-to-store-block-data). |
| `PluginPackage`, `PluginView`, `Placement`, `ThemePackage` | Check a portable package before serialising it to JSON. |
| `ServerPlugin`, `ServerAbility`, `ExtensionContext` | Declare a [server companion](extensions.md#server-only-code) with explicit methods and permissions. |
| `Escape` | Type the escape function passed into a rendering helper. Escape each text or attribute value and use the context’s URL helpers for links and media. |
| `validFieldValue(field, value)` | Check a string against the field’s control and limits. The decimal check accepts `-3.5` and rejects `3 kg`. |
| `pluginRows(field, value)` | Parse a rows control’s stored JSON string. A valid empty list is `[]`. Invalid rows, missing or extra columns and invalid values return `undefined`. |
| `publicEntries`, `PublicEntryQuery`, `PublicEntry`, `PublicEntryDetails` | Iterate public rows, with optional link and date details. |
| `PublicationContext` | Type a server helper that needs released site details and an entry reader. |
| `RouteError` | Throw a reviewed, visitor-safe 4xx message from an [extension endpoint](extensions.md#extension-endpoints). |
| `walkBlocks(root, visit)` | Visit each child in document order, recursively. In validation this includes hidden layers. The root itself is skipped. |
| `imageAttrs(image, sizes)`, `ImageInfo` | Generate width, height and, where available, responsive image attributes. Use `imageAttrs(site.image?.(src), '50vw')` after checking the image path with `mediaURL`. Supply the escaped `src` and alternative text yourself. |
| `record(value)` | Type guard for a non-null, non-array object. It returns a boolean. Parse JSON text first and check each required property. |

```ts
import {record} from 'plinth-cms'

export function readTitle(input: unknown) {
  if (!record(input) || typeof input.title !== 'string') return ''
  return input.title.trim()
}
```

`Site`, `Entry`, `Block` and the other exported content types describe the data passed into a hook. See the [theme CSS reference](theme-api.md) for stable styling hooks. Use `mount(element, signal)` for browser behaviour. Release event listeners and timers when the signal aborts. Keep `render` synchronous and usable without JavaScript.

## Upgrade and recover

- **API version**. Declare the number `apiVersion: 1` on the browser module, its server companion and JSON manifests. A missing declaration defaults to 1 for older extensions. A string such as `"1"` or a different number is incompatible. Checking a module’s exports happens after import. Only install trusted code.
- **Package version**. A JSON package’s `version`, such as `"2.1.0"`, identifies your own release. Raising it does not change the API version. The [update screen](extensions.md#review-updates-and-roll-back) asks before a downgrade. A [REST update](api.md) to an earlier version requires `"allowDowngrade": true` alongside `package` for that request. Check older packages in a [draft replacement review](api.md#review-and-replace-a-draft) separately. A release or recovery copy stores JSON packages and active module names. Restore matching project files from your own backup.
- **Identity**. Use a distinct project prefix such as `Studio`. The prefix `Plinth` in any letter case is reserved for included plugins. A project file using that prefix must be migrated before upgrading. Existing JSON plugins with that prefix can still be updated and restored in their sites. New installations need a different ID. Changing a filename alone leaves saved blocks pointing at the old ID.
- **Compatibility**. The documented hooks and package exports are the API 1 contract. A breaking change to that contract requires a new API version and upgrade notes. Check the handbook bundled with the target release and run your project’s strict type check before deploying.

Rehearse on a [restored copy](../operations/backup.md). Record the chart values, update only the runtime, type-check and compare the same live page. Then stop the copy, move the active chart module outside `plugins/` and restart. A release that needs the missing module enters maintenance. An administrator can see which component failed. Publishing stays blocked. Restore the original file and its helper, restart and check the saved values again. Follow [plugin recovery](../operations/troubleshooting.md#restore-the-plugin) before making changes on a live site.

An administrator can inspect `GET /api/v1/plugins?context=edit` while the site is available. The `source` field distinguishes project files (`operator`), bundled plugins (`included`) and installed JSON plugins (`package`). Check `active` for draft activation. A failed plugin reports `status: "failed"` and a `phase` such as `browser import`. During maintenance, REST returns HTTP 503. Sign in to **Plugins** for recovery.

To [retire StudioChart](extensions.md#retire-a-project-plugin), choose **Review retirement of StudioChart** on the project row. Move the chart’s content to a replacement block before clearing the draft settings. Keep the original files until every site using the project has released the change.

## Plan access to forms

API 1 supports [fixed choices](extensions.md#collect-a-fixed-set-of-choices) and [choices from an individual published block](extensions.md#collect-choices-from-a-published-block) under the plugin’s own ID. An administrator manages the inbox. The included [Forms](../plugins/forms.md) plugin handles free text, verification and notifications. Those capabilities are separate from public entry queries.

The following is a design for future extensions. There are no grant names or settings to enable these operations in API 1.

| Operation | Permission boundary |
| --- | --- |
| Collect | Limit a grant to one site, plugin and published form. Validate against the published fields. Stop accepting submissions when that form is disabled. |
| Verify | Let the operator configure the provider. Have the server check a submission once and return only its result. Keep provider secrets and tokens out of plugin options and logs. |
| Read, export or delete | Require separate, explicit administrator approval for each operation and inbox. Collecting a response must never imply permission to retrieve earlier answers. |
| Notify | Grant permission to trigger a predefined notification to an operator-approved recipient. Keep SMTP credentials, arbitrary recipients and raw answers out of that operation. |

Each permission would start disabled, be independently revocable and be checked again on use. A grant system for these operations cannot isolate arbitrary server code. Review project modules with the same care as the application itself.
