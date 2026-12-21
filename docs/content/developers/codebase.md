# Repository guide

This guide covers the CMS repository. If you used the installer, see [Develop a site](site-project.md) for your project's layout.

Start at `server.ts` to trace an HTTP route. Start at `public/editor/admin.ts` to follow a selection on the canvas. Look in `types/` when you need to understand the shape of the data they share.

## Top-level folders

```text
server.ts    Starts the server and routes requests
server/      Server-only code, permissions, storage and integrations
public/      Editor, dashboard, shared rendering and visitor code
types/       Shared TypeScript definitions
plugins/     Site modules at the top level, included plugins under official/
themes/      Operator CSS themes
scripts/     Installer, generators, dev server, releases, backups, mail and benchmarks
tests/       Test suites grouped by feature
docs/        Independent documentation project
data/        Local database and uploads created at runtime
```

The last directory is private. Never deploy the repository root or the data directory as a static site. The standalone documentation output is `docs/site/`.

## Find the feature

| I want to change | Start here | Check |
| --- | --- | --- |
| Editing, tools and shortcuts | `public/editor/admin.ts`, `public/editor/inspector.ts` and `public/editor/builder-tools.ts` | `tests/editor/builder-tools.test.ts` and `tests/editor/inspector.test.ts` |
| Inline text, links and typing shortcuts | `public/editor/format.ts` and `public/editor/writing.ts` | `tests/editor/writing.test.ts` |
| Source editing | `public/editor/code-editor.ts` and `server/content/block-source.ts` | `tests/editor/code-editor.test.ts` and `tests/content/cms.test.ts` |
| Converting and arranging layers | `public/editor/transforms.ts` and `public/editor/selection.ts` | `tests/editor/transforms.test.ts` and `tests/editor/selection.test.ts` |
| Block creation and markup | `public/blocks/model.ts`, `public/blocks/blocks.ts` and `public/site/render.ts` | `tests/blocks/blocks.test.ts` |
| Shared defaults from the inspector | `public/editor/inspector.ts`, `public/editor/builder-tools.ts` and `public/design/design.ts` | `tests/editor/inspector.test.ts` and `tests/design/design.test.ts` |
| Site styles and templates | `public/design/design.ts` and `public/design/layouts.ts` | `tests/design/design.test.ts` and `tests/design/layouts.test.ts` |
| Query cards, tabs, carousels and search | `public/blocks/loop.ts`, `public/blocks/tabs.ts`, `public/site/carousel.ts`, `public/blocks/dynamic.ts` and `server/content/publication.ts` | `tests/design/layouts.test.ts` and `tests/content/cms.test.ts` |
| [Visitor filters](../design/templates.md#filter-a-post-list) | `public/blocks/loop.ts` and `public/site/collection-controls.ts` | `tests/blocks/collection.test.ts` and `tests/browser/collection.browser.ts` |
| [Checklists](../editor/checklists.md) and [reading preferences](../editor/reading.md) | `public/blocks/checklist.ts`, `public/blocks/reading-preferences.ts`, `public/site/checklist-controls.ts` and `public/site/reading-controls.ts` | `tests/browser/checklist.browser.ts` and `tests/browser/reading.browser.ts` |
| Page addresses, entry links and reparenting | `public/content/entry-address.ts`, `public/content/entry.ts`, `server/content/publication-review.ts` | `tests/browser/publication-review.browser.ts`, `tests/browser/revisions.browser.ts` |
| Unsaved dashboard forms and focus | `public/admin/manage-ui.ts` and `public/admin/settings.ts` | `tests/browser/dashboard-edits.browser.ts` |
| Saved menus and mobile search | `public/content/menu-model.ts`, `public/admin/settings.ts` and `public/site/navigation.ts` | `tests/content/navigation.test.ts` |
| [Search and structured data](../publishing/seo.md) | `public/content/search-panel.ts`, `public/site/search-metadata.ts` and `server/content/publication.ts` | `tests/content/search-metadata.test.ts` and `tests/browser/search-metadata.browser.ts` |
| [Database upgrades](../operations/backup.md#upgrade-and-roll-back) | `server/sqlite.ts`, `server/admin/network.ts`, `scripts/backup.ts` | `tests/admin/backup.test.ts` and `tests/admin/network.test.ts` |
| [Plugin recovery](../operations/troubleshooting.md#a-plugin-prevents-startup) | `server/extensions/installed.ts`, `server/extensions/plugin-recovery.ts`, `server/assets/editor-assets.ts`, `public/extensions/package-ui.ts` | `tests/extensions/installed.test.ts`, `tests/extensions/recovery.test.ts` and `tests/browser/recovery.browser.ts` |
| Keyboard editing, layer announcements and caret | `public/editor/admin.ts` and `public/editor/format.ts` | `tests/browser/layers.browser.ts` |
| Published image sizing and keyboard navigation | `public/site/render.ts`, `public/site/responsive-image.ts` and `public/site/cookie-controls.ts` | `tests/browser/visitor.browser.ts` |
| Page drafts and releases | `server/content/content-store.ts` and `server/content/publication.ts` | `tests/content/cms.test.ts` |
| [Saved draft recovery](../publishing/revisions.md#recover-a-saved-draft) | `server/content/content-store.ts`, `public/content/revisions.ts`, `server/transfer/transfer.ts` and `server/admin/retention.ts` | `tests/content/draft-copies.test.ts`, `tests/browser/draft-copies.browser.ts` and `tests/admin/draft-retention.test.ts` |
| [Whole-site review](../publishing/publishing.md#review-a-site-release) | `server/content/publication-review.ts` and `public/content/publication-review.ts` | `tests/content/publication-review.test.ts` and `tests/browser/publication-review.browser.ts` |
| [Two-step sign-in](../admin/accounts.md#two-step-sign-in) and [sign-in security](../operations/health.md#sign-in-security) | `server/admin/two-factor.ts`, `server/admin/accounts.ts`, `public/admin/accounts.ts`, `public/admin/login.ts` and `public/admin/health.ts` | `tests/admin/accounts.test.ts`, `tests/admin/backup.test.ts` and `tests/browser/security.browser.ts` |
| [Transactional mail](../admin/mail.md) and [Forms alerts](../plugins/forms.md#email-the-owner) | `server/admin/mail.ts`, `server/admin/accounts.ts` and `server/extensions/forms.ts` | `tests/admin/mail.test.ts`, `tests/admin/smtp.test.ts` and `tests/browser/forms.browser.ts` |
| [Cookie consent and Tag Manager](../admin/consent.md) | `public/admin/consent-settings.ts`, `server/content/consent.ts`, `public/blocks/cookie-details.ts` and `public/site/cookie-controls.ts` | `tests/content/consent.test.ts`, `tests/blocks/cookie-details.test.ts`, `tests/browser/consent-settings.browser.ts` and `tests/browser/consent.browser.ts` |
| [Local page views](../admin/page-counts.md) | `server/admin/page-counts.ts`, `server.ts` and `public/admin/page-counts.ts` | `tests/admin/page-counts.test.ts` and `tests/browser/page-counts.browser.ts` |
| [Trusted proxy](../operations/hosting.md#visitor-addresses-behind-a-proxy) and sign-in limits | `server.ts`, `server/api/request-origin.ts`, `server/admin/attempts.ts` and `server/admin/accounts.ts` | `tests/api/request-origin.test.ts`, `tests/admin/attempts.test.ts`, `tests/admin/accounts.test.ts` and `tests/content/cms.test.ts` |
| Storage totals, preview and manual cleanup | `server/admin/retention.ts`, `public/admin/retention.ts` and `types/retention.ts` | `tests/admin/backup.test.ts`, `tests/admin/health.test.ts` and `tests/browser/retention.browser.ts` |
| Privacy and manual response review | `server/admin/privacy.ts` and `public/admin/privacy.ts` | `tests/admin/privacy.test.ts` |
| Roles and sessions | `server/admin/accounts.ts` and `public/admin/accounts.ts` | `tests/admin/accounts.test.ts` |
| Media and image variants | `server/media/media.ts` and `public/media/media.ts` | `tests/media/media.test.ts` |
| Plugins, interactive blocks and packages | `types/extensions.ts`, `public/extensions/extensions.ts`, `public/site/site.ts` and `server/extensions/server-extensions.ts` | `tests/extensions/extensions.test.ts` and `tests/extensions/browser-plugin.test.ts` |
| [Plugin API 1](plugin-api.md), field types and public entry queries | `types/index.ts`, `types/extensions.ts`, `public/site/content.ts` and `public/extensions/plugin-fields.ts` | `tests/extensions/public-plugin.test.ts`, `tests/extensions/plugin-contract.types.ts` and `scripts/test-release.ts` |
| [Theme CSS hooks](theme-api.md) | `public/site/render.ts` and `public/site/site.css` | `tests/browser/plugin-themes.variants.ts` |
| Included plugins and repeating fields | `server/extensions/installed.ts`, `public/extensions/plugin-fields.ts` and `public/editor/plugin-rows.ts` | `tests/extensions/official.test.ts` and `tests/browser/official.browser.ts` |
| [Plinth Forms](../plugins/forms.md) | `plugins/official/PlinthForms.ts` and `plugins/official/PlinthForms.server.ts` | `tests/extensions/official-forms.test.ts` and `tests/browser/forms.browser.ts` |
| [Plinth Calculator](../plugins/calculator.md) | `plugins/official/PlinthCalculator.ts` and `plugins/official/calculator/estimate.ts` | `tests/extensions/official-calculator.test.ts` and `tests/browser/calculator.browser.ts` |
| [Plinth Charts](../plugins/charts.md) | `plugins/official/PlinthCharts.ts` and `plugins/official/charts/plot.ts` | `tests/extensions/official-charts.test.ts` and `tests/browser/charts.browser.ts` |
| [Plinth Maps](../plugins/maps.md) | `plugins/official/PlinthMaps.ts` and `plugins/official/maps/controls.ts` | `tests/extensions/official-maps.test.ts` and `tests/browser/maps.browser.ts` |
| [Plinth Motion](../plugins/motion.md) | `plugins/official/PlinthMotion.ts` and `plugins/official/glb.ts` | `tests/extensions/official-motion.test.ts` and `tests/browser/motion.browser.ts` |
| [Forms spam protection](../plugins/forms.md#protect-the-inbox) | `plugins/official/forms/schema.ts`, `plugins/official/forms/challenge.ts`, `plugins/official/forms/verify.ts` and `server/extensions/forms.ts` | `tests/extensions/form-verification.test.ts` and `tests/browser/forms-protection.browser.ts` |
| Choice forms and the response inbox | `server/extensions/forms.ts`, `public/extensions/package-ui.ts` and `server.ts` | `tests/extensions/forms.test.ts` and `tests/content/cms.test.ts` |
| Public and editor APIs | `server/api/rest.ts` and `server.ts` | `tests/api/rest.test.ts` |
| Content transfer and native draft JSON | `server/transfer/transfer.ts`, `public/admin/transfer.ts` and `types/transfer.ts` | `tests/transfer/transfer.test.ts` and `tests/browser/transfer.browser.ts` |
| HTML paste and block conversion | `server/transfer/html-blocks.ts` | `tests/editor/writing.test.ts` and `tests/blocks/embeds.test.ts` |
| Browser bundles | `server/assets/browser.ts` and `server/assets/editor-assets.ts` | `tests/content/cms.test.ts` |

## Develop locally

After `npm ci`, run `npm run dev` from the project root. The watcher in `scripts/dev.ts` starts the regular server and restarts it after edits to `server.ts`, server modules, the browser sources, plugins or top-level theme CSS. A broken import appears in the terminal. Save a corrected file to restart.

Use a separate local data directory for experiments. The development server reloads idle browser tabs after a restart. If you have typed or opened a dialog, save your work and choose **Reload when ready**. Wait for **Saved** before editing source files. Stop the watcher with **Ctrl + C**. Normal hosting uses `npm start` without the watcher.

Themes can be handwritten CSS or output from a tool such as [Tailwind CSS](tailwind.md). Operator code and themes load at process startup. Changes to these files can affect an existing release on restart. Test them separately from your live installation.

## Work on a feature

For a new designer-facing capability, consider a [JSON block](first-plugin.md) or [operator extension](extensions.md#operator-extensions) before modifying the core. Existing design components live with their features. Browser source names must be unique because the asset server publishes flat JavaScript and CSS URLs.

For a core change, start with a focused test. Follow the saved field from its TypeScript definition through validation, editing and rendering. For a new `data-prop` control handled by `setInspectorValue`, add its field to the matching list of numbers, toggles or strings in `public/editor/inspector.ts`. That handler ignores unknown keys and mismatched values. Update the matching field shape in `server/content/block-source.ts` when changing the shared block contract. Check both the draft and the visitor result. If a control has a new label, update the [dashboard translations](../admin/i18n.md). Update the relevant guide and runnable examples when changing behavior.

## Testing and performance

Run these commands from the repository root after installing dependencies with `npm ci`.

```sh
npm run typecheck
node --test tests/content/cms.test.ts
npm test
npx playwright install --only-shell chromium
npm run test:browser
npm run bench -- 1000
```

The benchmark accepts 1 to 5,000 posts. It starts a disposable site on loopback and removes that site when the run completes or the benchmark client fails. It leaves your working site alone.

Strict TypeScript covers the CMS, browser modules, shipped plugins, scripts, shared types and tests. The documentation project has its own strict configuration. Type checking emits no files. Starting the server runs the code without checking types. The full CMS suite runs one file at a time against temporary sites. It also checks the handbook’s source paths, validates its package examples and compiles its TypeScript examples against the project. Run `node --test tests/content/guides.test.ts` to check these separately.

The separate browser suite in `tests/browser/` starts a temporary site and drives the real editor in headless Chromium. Install the headless shell once and repeat the install after a Playwright upgrade. On a clean Linux runner, add `--with-deps` to install system libraries. The tests exercise page creation, desktop and phone layouts, both preview modes, and the boundary between saved drafts and published pages.

### Verify keyboard editing with VoiceOver

**Live VoiceOver listening is outstanding for the Layers changes introduced in v0.3.0.** The automated tests in `tests/browser/layers.browser.ts` exercise [Romy Park](../tutorials/romy-park.md#practice-a-keyboard-edit) at its original size and with 450 additional layers. They check the accessibility tree, focus and status text. Speech and timing still need a listener.

On a Mac available for testing, enable VoiceOver and repeat the lesson in Safari. Navigate into the second column and listen for the layer name, nesting level and selected state. Edit the paragraph, return focus to the tree, move it, then undo. Confirm the new position is announced once after each action. Save, reload and publish from the keyboard. Repeat on the larger page. Record the macOS and Safari versions, any missed or duplicate announcements and where focus lands.

### Check both starter themes

Run `npm --prefix themes/tailwind ci` and `npm --prefix themes/tailwind run build`, then `npm run test:themes`. This separate Chromium check publishes all five included plugins together on both Forma and the compiled Tailwind starter. It exercises the controls at 1440 × 900 and 360 × 800, checks that the panels fit, verifies the [CSS hooks](theme-api.md) and confirms that Tailwind utilities reach the published blocks. It also exercises the Forms honeypot and all three optional provider flows on both themes with local stand-ins for browser widgets and server verification. Set `PLINTH_THEME_SCREENSHOTS=output/playwright/plugin-themes` to keep a full-page image for each combination. GitHub Actions runs these tests after compiling the optional theme.

### Workshop checks

For workshop changes, run `npm run docs:videos` with FFmpeg (including libx264) and ffprobe available. It decodes each recording and checks the frame size, grey padding, audio and caption timing. Review visual composition and narration by playing the edited chapter as well.

The CMS uses [`skipLibCheck`](https://www.typescriptlang.org/tsconfig/skipLibCheck.html) because `saxes` 6.0.0 has four unconstrained generic handlers in its declaration file. TypeScript still checks Plinth's calls to the parser. This setting skips consistency checks inside all declaration files. Keep Plinth types in ordinary `.ts` modules. When updating the parser, run `npm run typecheck -- --skipLibCheck false` and remove the setting once that passes.

The [performance guide](../operations/performance.md) explains how to compare full and incremental publishes, home and mixed traffic, latency during publication and server memory. The client runs in a separate process on the same machine.

## Build a release

Run `npm run package` to produce the installer and runtime archives in `output/release/`. Run `npm run test:package` to install both starters in temporary folders using those archives. The check needs npm registry access for dependencies. It exercises strict plugin types, browser assets, publishing, backup, restore, an owner with two-step sign-in and an original upload. The restored project must retain an unpublished draft, settings, a rendered block and a server hook. A disposable project also exercises missing files with and without settings, a broken import or browser build, a duplicate ID, a missing companion, safe mode and a throwing publication validator. Verify that an administrator can inspect the problem and that a successful repair brings back the original release.

Both candidate starters run the [Studio Events workshop](plugin-api.md#build-a-workshop-poll). The checks cover strict types, public links and route errors, changing a choice, closing the poll and retaining the correct votes in its inbox.

The test also installs the [StudioChart example](plugin-api.md#install-the-chart) as project source on both starters. It checks public values, the browser module, excluded entries and recovery after a missing file or unsupported API declaration. To rehearse an upgrade between two builds that support these helpers, save the first pair of archives elsewhere, build the second pair, and use the first directory as the argument below. The test compares the installed archive hashes, plugin source bytes, chart settings and rendered values. Versions before v0.4.0 support the general upgrade rehearsal only.

To rehearse an upgrade, download the prior version’s `create-plinth-cms.tgz` and `plinth-cms.tgz` from the same trusted GitHub release. Verify both against that release’s `SHA256SUMS`. Pass their directory after building the candidate.

```sh
npm run test:package -- /path/to/verified-prior-release
```

The test creates sites with the prior installer and runtime. It upgrades separate project copies from the local candidate archive, runs clean installs and checks the restored sites. It covers a schema 2 to schema 2 upgrade from v0.5.0 or v0.6.0 as well as migration to schema 2 from schema 0 (v0.2.0 and v0.2.1) or schema 1 (v0.2.2 through v0.4.0), compares saved drafts and releases, reopens the candidate and verifies the previous installation against fresh restores of the original snapshots. Current builds also check draft recovery copies after a JSON replacement and backup restore. For a v0.2.2 source it enables the former publishing adapters, then verifies that upgrading retires the routes while native REST, the draft export and numeric links work. A fresh restore on v0.2.2 checks that the earlier routes still work there. Use the [operator checklist](../operations/troubleshooting.md#a-plugin-prevents-startup) for your own files and data.

GitHub Actions tests pull requests and pushes to main on Node.js 24 and 26. Successful main builds publish the standalone handbook labelled **Development**. For a release ZIP, the workflow sets `PLINTH_DOCS_VERSION` to the verified tag so the handbook labels every page and pins installer commands to the release. A pushed version tag matching the root manifest, such as `v0.7.0`, runs the same checks and publishes the two archives, static docs ZIP and SHA-256 checksums as a [GitHub release](https://github.com/TLB-Labs/plinth/releases). The installer and runtime are distributed through GitHub only.

## Build the documentation separately

The `docs/` project has its own lockfile. To copy just the documentation project to another machine, take `docs/content/`, `docs/src/`, the two package files, `tsconfig.json`, `LICENSE` and its README. Run these commands from that folder.

```sh
npm ci
npm run typecheck
npm test
npm start
```

Open [the documentation preview](http://127.0.0.1:4092/). To deploy, copy the contents of `site/` to a static web root or subdirectory. Serve `index.html` as the directory index. All local links are relative. No CMS credentials, rewrite rules or server runtime are needed on the public host.

The [workshops](../tutorials/practice-site.md) include static previews of the published sites. When changing the renderer, a theme or a sample project, run `npm --prefix themes/tailwind ci` once and `npm run docs:previews` from the CMS root. Review the generated pages in `docs/content/previews/` and run `npm run docs:test`. CI compares the previews with the current renderer and compiled theme. Readers who only build the handbook use the saved snapshots.
