# Use Tailwind CSS in Plinth

Build a theme, style a block in the visual editor and add a typed plugin. The starter uses Tailwind CSS v4 at build time. Visitors receive regular CSS with the selected theme. The CMS, the editor and this documentation site work without installing Tailwind.

The [theme CSS reference](theme-api.md) and [downloadable chart](plugin-api.md#install-the-chart) work with both starters.

## Build the starter

Work on a local development copy. Starting Plinth reloads installed operator themes and plugins for every site using that process.

In a [new site](../start/quickstart.md), choose **studio** and **tailwind**. Run `npm run dev` in the project folder. The installer has already built the stylesheet and selected Tailwind as the initial theme. One terminal runs both the compiler and the server.

For a **CMS repository checkout**, install the optional compiler separately. Run the following commands from the repository root.

```sh
npm ci
npm --prefix themes/tailwind ci
npm --prefix themes/tailwind run build
npm run dev
```

The [Tailwind CLI](https://tailwindcss.com/docs/installation/tailwind-cli) compiles `themes/tailwind/theme.css` to `themes/Tailwind.css`. Plinth discovers CSS files directly inside `themes/` at startup. No Tailwind configuration goes into the CMS database.

1. Open [the local builder](http://127.0.0.1:4090/admin) as an administrator.
2. If Tailwind is inactive, find it in **Themes** and choose **Apply theme**.
3. Select the paragraph in the home page cover. Open **Settings → Additional CSS classes**.

## Use classes in the builder

Paste the following into the field. The starter lists all these classes in its source.

```text
tw:uppercase tw:rounded-2xl tw:bg-teal-50 tw:text-teal-900 tw:p-4 tw:@md:p-8 tw:shadow-lg
```

![A paragraph styled with Tailwind utilities on the starter cover](../images/tailwind.jpg)

Switch between Desktop and Mobile. The paragraph uses one rem of padding by default and two when its container is at least 28 rem wide. Plinth makes the site a CSS container, so [container variants](https://tailwindcss.com/docs/responsive-design#container-queries) such as `tw:@md:p-8` respond to the editor canvas. A viewport variant like `tw:md:px-6` follows the browser window instead.

The field accepts simple class names and a subset of utility syntax. Use spaces or line breaks between classes. Individual tokens can contain up to 64 characters and the whole field up to 255.

| Pattern | Examples |
| --- | --- |
| Prefix and state | `tw:font-bold`, `tw:hover:text-teal-600`, `tw:focus-visible:ring-2` |
| Screen and container | `md:grid-cols-2`, `sm:hover:w-1/2`, `tw:@container`, `tw:@md:p-8` |
| Measurements | `-mt-2`, `gap-1.5`, `tracking-[0.125em]`, `w-[95%]` |
| Color, opacity and priority | `tw:bg-[#254dcc]`, `bg-teal-500/50`, `tw:font-bold!` |

A valid class only takes effect if your theme provides the matching CSS. The starter requires the `tw:` prefix for its utilities. Bracketed values are restricted to hexadecimal colors and numbers with supported units. The field excludes URLs, functions, arbitrary selectors and declarations. Use a named class such as `studio-note` with rules in the theme for more advanced styling. The dashboard’s [Additional CSS](../design/design.md#additional-css) has its own restrictions.

## Choose the utilities to ship

Tailwind reads source files. It cannot see words typed into the SQLite draft. In the starter stylesheet, `source(none)` turns off automatic scanning. An explicit [source list](https://tailwindcss.com/docs/detecting-classes-in-source-files) keeps the output predictable.

- `@source "../../plugins";` scans the operator plugins shipped with the site. Write whole class names in the source, including the prefix. A string made from a color name and a number at runtime will not be detected.
- `@source inline("tw:rounded-2xl tw:shadow-lg");` includes utilities that editors can apply even when a plugin never uses them. Add your own choices in this file, then rebuild.
- The two CSS imports use `prefix(tw)` and omit [Preflight](https://tailwindcss.com/docs/preflight#disabling-preflight). This avoids applying a global reset to the editor. Custom theme selectors belong under `.site`. The `.studio-note` example combines native CSS nesting and `@apply`.

## Try a TypeScript plugin

Keep `npm run dev` running. It watches the source stylesheet and complete class names in plugins. In a second terminal, run `npm run generate -- plugin StudioNotice` from the project root. Replace the contents of the generated `StudioNotice.ts` in `plugins/` with the following code. This example uses two background colors that are absent from the starter’s inline list. It gives Tailwind both complete names and chooses between them by entry type.

```ts
import type {Plugin} from 'plinth-cms'

export default {
  title: 'Studio notice',
  description: 'An editable message styled by the active Tailwind theme.',
  icon: 'info',
  defaults: {text: 'The studio is open on Saturdays.'},
  render(block, escape, {page}) {
    const color = page.type === 'post' ? 'tw:bg-sky-100' : 'tw:bg-amber-100'
    return `<aside class="${color} tw:rounded-xl tw:p-5 tw:text-slate-900">
      <strong>${escape(block.text)}</strong>
    </aside>`
  }
} satisfies Plugin
```

Run `npm run typecheck` from the root. Wait for Tailwind to finish and the CMS to restart. The builder reloads automatically or offers **Reload when ready** after input. Open **Plugins** and enable **Studio notice**. Search for it in **Insert**, add it and edit the words in **Content**. The background on a page is amber. Insert a copy in a post to see blue. See [operator extensions](extensions.md#operator-extensions) before installing code you did not write.

## Ship the theme

Run `npm run build:css` in a generated project or `npm --prefix themes/tailwind run build` in the CMS repository to generate a minified stylesheet. Include the generated CSS and any operator plugin files in the deployment. The compiled file is ignored by Git. Build it before starting a fresh deployment that uses this theme. Production needs the CMS dependencies only.

Use **Publish site** to release a change of active theme, plugin or shared design. A restart can immediately affect published pages that already use those files. Keep the exact deployed versions of operator files with your [backups](../operations/backup.md).

## Troubleshoot a missing style

1. Check that **Tailwind** is active and that the field shows no validation message.
2. Check the source list and spelling, including the prefix. A class in the database needs an explicit source entry unless it also appears in scanned source code.
3. Confirm the CLI finished, the server restarted and the browser was refreshed. With `npm start`, restart Plinth manually after changing files.
4. Check the computed styles in the browser. Existing block overrides and more specific theme rules can take precedence. Clear the conflicting local value, use a scoped selector, or compile a specific important utility such as `tw:font-bold!` when you intend to override it.
