# Develop a site

[Create a site](../start/quickstart.md) and open its folder in your editor. The installer keeps the files you change separate from the CMS. Each site selects a specific Plinth release on GitHub. No registry account or global tooling is required.

## What to commit

| Path | Purpose |
| --- | --- |
| `plugins/` | TypeScript modules and optional server companions. Quote and ReadingTime are examples. |
| `themes/` | CSS for the canvas and published site. Tailwind projects also have a source stylesheet in `themes/tailwind/`. |
| `package.json` | Scripts, release URL, development tools and first-run choices. |
| `package-lock.json` | The dependency tree and archive integrity values from npm. |
| `tsconfig.json` | Strict TypeScript checks for site plugins. |
| `PLINTH-LICENSE.txt` | TLB Labs’ copyright and MIT notice for the supplied software. |

Commit these files and the generated README and `.gitignore`. Keep `data/`, local secrets, generated Tailwind output and `node_modules/` out of Git. [Back up the data](../operations/backup.md) independently. The `plinth` fields in the manifest initialize a new site. Change an existing site's name in **Settings** and its theme in **Appearance**.

[Included plugins](extensions.md#included-plugins) live inside the runtime. Activate them in **Plugins**. Keep your own modules at the top level of `plugins/` and use a distinct ID. Since v0.4.0, the `Plinth` prefix is reserved in any letter case. Read the [API 1 upgrade notes](plugin-api.md#upgrade-and-recover) before changing an existing ID. In v0.2.2 and later a duplicate ID disables both copies. Sites using that plugin can enter [maintenance](../operations/troubleshooting.md#a-plugin-prevents-startup).

## Add a block and a theme

Run the development server in one terminal. Run the following commands from the same project in another.

```sh
npm run generate -- plugin StudioNote
npm run generate -- theme Linen
npm run typecheck
```

The generator creates a typed **Studio Note** block and a scoped **Linen** stylesheet. Use an ID beginning with a letter and up to 64 letters, digits, underscores or hyphens. Plinth refuses to replace existing files. The filename is the saved identity. Keep it stable when you change the displayed title.

Open the **StudioNote.ts** file in `plugins/`. Change the default text or the HTML in `render`. The block gets a `note-StudioNote` class. Add a rule at the end of **Linen.css** in `themes/`.

```css
.site .note-StudioNote {
  border-inline-start: 0.25rem solid var(--accent);
  padding: 1rem;
  background: color-mix(in srgb, var(--accent) 8%, var(--paper));
}
```

1. In **Plugins**, find **Studio Note** and choose **Activate**. The **Project file** label identifies plugins loaded from the project's files.
2. In **Appearance**, select **Linen**, scroll down and choose **Save changes**.
3. In the builder, open **Insert**, find **Studio Note** and add it to the page. Choose **Content** and edit the words. The note should have a green border and a tinted background.
4. Preview the page and check the result on mobile. Publish the site when you are ready to share the new design.

## Edit and reload

`npm run dev` watches plugin files, their helper subdirectories and top-level theme stylesheets. Keep browser helpers in a folder under `plugins/` and [defer large imports](extensions.md#defer-a-large-dependency) until the block mounts. On [Tailwind projects](tailwind.md) the command also watches the theme source and plugin classes. Saving a file restarts the local server. An idle tab reloads automatically. After typing or when a dialog is open, wait for **Saved** or submit the form, then choose **Reload when ready**. A broken module can prevent saving. Keep the tab open. Check the terminal for the site, plugin ID and failed step, then sign in as an administrator and open [Plugin recovery](../operations/troubleshooting.md#a-plugin-prevents-startup). Plinth omits exception text from these diagnostics. Check the matching source and dependencies locally. Save the corrected files and wait for the restart. Under `npm start`, restart Plinth yourself.

`npm run typecheck` checks plugins against Plinth's exported types. Use `import type {Plugin}` or `import type {ServerPlugin}` from `plinth-cms`. Browser modules run in Node and in the editor. Blocks with a [mount method](extensions.md#add-interaction-to-a-block) also load their module on visitor pages. Use type-only imports for types and escape every value in rendered HTML. For working runtime imports, [install an external chart](plugin-api.md#install-the-chart) in either project style. Keep private logic in the matching server companion. See [operator extensions](extensions.md#operator-extensions) for hooks, settings and routes.

## Deploy an existing project

Install from the committed lockfile with `npm ci`. For a Tailwind project, run `npm run build:css` with development dependencies installed and include the resulting CSS. Run `npm start` for a server without watching or live reload. Never expose the temporary local administrator. Follow the [hosting and upgrade guide](../operations/hosting.md) to create an owner, configure the origin and rehearse a release.

For changes to the editor, API or publishing engine, use the [CMS repository](codebase.md). Changes inside a site's `node_modules/` disappear on the next clean install.
