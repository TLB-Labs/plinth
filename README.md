# Plinth

Plinth is a self-hosted TypeScript CMS with a responsive visual builder. Design pages, create reusable layouts, manage an editorial team and publish a site from one Node.js process. SQLite stores the working site and its release history. Published pages are rendered ahead of requests. The default native CSS setup needs no separate build step.

Read the [online handbook](https://tlb-labs.github.io/plinth/), [builder tour](docs/content/start/tour.md), [first-page tutorial](docs/content/start/first-page.md) or [system architecture](docs/content/developers/architecture.md). The [WordPress feature comparison](docs/content/start/parity.md) maps core workflows to Plinth, their tests and known differences.

![Plinth’s editor with a home page on the canvas, layers on the left and style controls on the right](docs/content/images/editor.jpg)

## Create a site

Use Node.js 24 or newer with npm. Choose a blank Home page or the Forma Studio sample site, then native CSS or Tailwind. The installer and runtime come from [GitHub Releases](https://github.com/TLB-Labs/plinth/releases). Leave npm's optional dependencies enabled for Sharp and esbuild.

```sh
npx --yes https://github.com/TLB-Labs/plinth/releases/latest/download/create-plinth-cms.tgz my-site
cd my-site
npm run dev
```

Open the [visual builder](http://127.0.0.1:4090/admin) or [dashboard](http://127.0.0.1:4090/admin/dashboard). The [home page](http://127.0.0.1:4090/) opens the editor until you publish. See [installation options](docs/content/start/quickstart.md) and [developing a site](docs/content/developers/site-project.md).

**Anyone who can reach the initial loopback editor has administrator access.** Create an owner in [People](http://127.0.0.1:4090/admin/people) before sharing the site. Uploads, including those used on private pages, have publicly accessible file URLs. Read [hosting and storage](docs/content/operations/hosting.md) before configuring another origin.

## What's new in v0.7.0

[Start editing at your screen size](https://tlb-labs.github.io/plinth/responsive.html), [moderate up to 200 comments across pages](https://tlb-labs.github.io/plinth/discussion.html#review-a-busy-queue) and choose a default image for social sharing. Published pages let browsers reuse plugin styles across visits.

[Build a workshop poll with Studio Events](https://tlb-labs.github.io/plinth/plugin-api.html#build-a-workshop-poll) in a native CSS or Tailwind project. The download shows how a typed plugin can list published events and accept a vote for a visible choice. Read the [upgrade and rollback notes](CHANGELOG.md) before updating.

## Changes in v0.6.0

[Move a layer with the keyboard](https://tlb-labs.github.io/plinth/romy-park.html#nest-a-layer-with-the-keyboard), [repair a form after renaming a question](https://tlb-labs.github.io/plinth/morrow.html#repair-the-bakery-form) and [check storage before cleanup](https://tlb-labs.github.io/plinth/morrow.html#check-the-bakerys-storage). [Give two Team pages different addresses](https://tlb-labs.github.io/plinth/practice-site.html#give-two-team-pages-different-addresses) and review the effects of moving their parent. New Forma Studio menus follow the original pages when their addresses change.

Administrators can [retry a failed live release](docs/content/operations/troubleshooting.md#retry-a-failed-live-release) without publishing a draft and [review a project plugin before retiring it](docs/content/developers/extensions.md#retire-a-project-plugin). Read the [upgrade and rollback notes](CHANGELOG.md) before updating. The database stays on schema 2.

## Changes in v0.5.0

See what a site release will make public and [review it before publishing](https://tlb-labs.github.io/plinth/practice-site.html#review-a-site-before-publishing). If you restore an older release or replace a draft from JSON, Plinth keeps a private copy of the saved work. [Try recovering a heading](https://tlb-labs.github.io/plinth/practice-site.html#recover-a-saved-draft) without changing the live site.

**Upgrading from before v0.5.0?** [Back up each site and its project files](docs/content/operations/hosting.md#updates), close old editor tabs and update [REST clients](docs/content/developers/api.md#review-and-replace-a-draft) that restore or publish a whole site. Version 0.5.0 introduced database schema 2. See [all changes and rollback notes](CHANGELOG.md).

## Changes in v0.4.0

Try [Plugin API 1](docs/content/developers/plugin-api.md). [Install the chart example](https://tlb-labs.github.io/plinth/plugin-api.html#install-the-chart) in a native CSS or Tailwind project. Read public entry fields through the package, check your block controls and style the result using the [theme CSS reference](docs/content/developers/theme-api.md). Check local plugin IDs and field definitions [before upgrading](docs/content/operations/hosting.md#updates).

## Changes in v0.3.0

Build [nested pages with matching slugs](docs/content/publishing/publishing.md#create-two-team-pages), [edit a layout with the keyboard](docs/content/tutorials/romy-park.md#practice-a-keyboard-edit) and [review storage before trimming history](docs/content/operations/limits.md). Published pages have clearer navigation landmarks and [choose images sized for their layout](docs/content/operations/performance.md#workshop-images).

**Before upgrading**, check any publishing clients and custom theme selectors. Version 0.3.0 retires WordPress file transfers, `/wp-json` and `/xmlrpc.php`. The [native API](docs/content/developers/api.md), [draft JSON](docs/content/operations/transfer.md) and [backups](docs/content/operations/backup.md) remain available. Read the [change list and upgrade notes](CHANGELOG.md). [Report a security issue privately](SECURITY.md).

## Features added in v0.2.0

- Activate [Forms, Calculator, Charts, Maps or Motion](docs/content/developers/extensions.md#included-plugins) on native CSS or Tailwind sites. All five are optional.
- Add [reader controls](docs/content/editor/reading.md), [progress checklists](docs/content/editor/checklists.md) and [filterable lists, tabs and carousels](docs/content/design/templates.md#filter-a-post-list). Preview [search results and social cards](docs/content/publishing/seo.md) before publishing.
- Protect accounts with [two-step sign-in](docs/content/admin/accounts.md#two-step-sign-in). Use [local spam checks or optional verification](docs/content/plugins/forms.md#protect-the-inbox) for Forms and [SMTP or sendmail](docs/content/admin/mail.md) for owner alerts.
- Describe services in one [editable cookie list](docs/content/admin/consent.md) for both the banner and policy page. Google Tag Manager with Consent Mode v2 and [local page counts](docs/content/admin/page-counts.md) are separate options.

For an existing site, [rehearse the upgrade](docs/content/operations/hosting.md#updates) on a backup before switching over. The four [video workshops](https://tlb-labs.github.io/plinth/practice-site.html) include a [guided publication review](docs/content/tutorials/practice-site.md#review-a-site-before-publishing) and 11 chapters covering the v0.2.0 additions.

## Work on the CMS

The online handbook follows `main`. Each [GitHub release](https://github.com/TLB-Labs/plinth/releases) includes a matching `plinth-docs.zip` for use offline or on a static host.

To run Plinth from source, clone the repository. This starts the Forma Studio example.

```sh
git clone https://github.com/TLB-Labs/plinth.git
cd plinth
npm ci
npm run dev
```

### Find your way around

The application uses Node.js, SQLite, TypeScript and standard browser APIs. Node runs the server directly. esbuild compiles the browser code in memory. See the [repository guide](docs/content/developers/codebase.md) to trace a feature from its UI to storage and tests.

| Path | Responsibility |
| --- | --- |
| [server.ts](server.ts) | Startup and HTTP routing |
| [server/](server/) | Publication, data storage, accounts, APIs, assets, import and integrations |
| [public/](public/) | Visual editor, dashboard, shared rendering and visitor interactions |
| [types/](types/) | Contracts shared by the server, renderer and browser |
| [plugins/](plugins/) and [themes/](themes/) | Installed operator extensions |
| [scripts/](scripts/) | Development watcher, backups, recovery, mail delivery and benchmarks |
| [tests/](tests/) | CMS tests grouped by feature |
| [docs/](docs/README.md) | Independent documentation project |

## Develop themes and plugins

From a generated site or a source checkout, run the following commands to add a block and a theme.

```sh
npm run generate -- plugin StudioNote
npm run generate -- theme Linen
npm run typecheck
```

With `npm run dev`, saving a plugin or theme restarts Plinth and reloads idle tabs. After typing, save your work and choose **Reload when ready**. Use a separate data directory for development. Deploy with `npm start` after following the [hosting and upgrade guide](docs/content/operations/hosting.md).

The editor and public site use native CSS. Add your own stylesheet in `themes/` or try the [optional Tailwind starter](themes/tailwind/README.md). The [Tailwind guide](docs/content/developers/tailwind.md) covers source detection, a TypeScript plugin and adding utilities to blocks. See [extensions](docs/content/developers/extensions.md) for the supported theme and plugin formats.

## Documentation site

[Build four complete sites](https://tlb-labs.github.io/plinth/#workshops) with narrated videos, transcripts and downloadable assets. Start with [Romy Park](https://tlb-labs.github.io/plinth/romy-park.html) to make a portfolio entirely in the visual builder. Three workshops use editable layouts. [Morrow Bakehouse](https://tlb-labs.github.io/plinth/morrow.html) introduces responsive design, [Low Signal](https://tlb-labs.github.io/plinth/low-signal.html) uses Tailwind, and [Tide Table](https://tlb-labs.github.io/plinth/tide-table.html) connects posts to reusable templates and query cards.

[Read Plinth Docs](https://tlb-labs.github.io/plinth/) or [download the static site](https://github.com/TLB-Labs/plinth/releases/latest/download/plinth-docs.zip). To build and preview all guides, run the following commands from the repository root.

```sh
npm --prefix docs ci
npm run docs:test
npm run docs:serve
```

Open [Plinth Docs](http://127.0.0.1:4092/). Copy the generated contents of `docs/site/` to any static host. The documentation can be built and hosted separately from the CMS. See the [documentation project](docs/README.md) for deployment and authoring instructions.

## Build your first page

1. Open **Pages** in the editor. Choose an entry or start from a layout. Double-click text to write directly. Drag a block from **Insert** onto the canvas, or type `/` in an empty paragraph. Click the selected block’s name in the inspector to [change its type](docs/content/editor/blocks.md#transform-a-block). Press **⌘/Ctrl + K** to search pages, layers, blocks and commands.
2. Select a section to adjust its layout and spacing. Use **Tablet** and **Mobile** to set smaller-screen overrides. In **Preview**, drag a side handle to test any width or open the saved draft in a new tab.
3. Share a header or footer using **Patterns**. Open **Site templates** on the dashboard to design posts, archive results, search, query cards and error pages. Use **Appearance** to change the theme, local fonts and site-wide styles.
4. Drafts save automatically. Under page settings, hold unfinished entries in **Draft** or **In review**. Open **Publish** to [review changes in access, schedules and shared designs](docs/content/publishing/publishing.md#review-a-site-release). Choose **Publish site** to release the ready content, design, settings and extensions together. After the first site release, you can publish one entry independently. History restores earlier work to the draft.

## Guides

| Work | Guides |
| --- | --- |
| Design | [Blocks](docs/content/editor/blocks.md), [Insert and slash commands](docs/content/editor/inserter.md), [Editor tools](docs/content/editor/builder-tools.md), [Code editor](docs/content/editor/code-editor.md), [Responsive sizing](docs/content/editor/responsive.md), [Grid and flex layouts](docs/content/editor/grid.md), [Embeds](docs/content/editor/embeds.md) |
| Reuse | [Synced patterns](docs/content/design/patterns.md), [Site templates](docs/content/design/templates.md), [Dynamic blocks](docs/content/design/widgets.md), [Content bindings](docs/content/design/bindings.md), [Global styles](docs/content/design/design.md), [Fonts](docs/content/design/fonts.md), [Navigation menus](docs/content/design/navigation.md) |
| Publish | [Pages, posts, URLs and scheduling](docs/content/publishing/publishing.md), [SEO and structured data](docs/content/publishing/seo.md), [Entry lists and bulk editing](docs/content/publishing/entry-list.md), [Media](docs/content/publishing/media.md), [Photo controls](docs/content/editor/photos.md), [Editorial collaboration](docs/content/publishing/collaboration.md), [Revisions and recovery](docs/content/publishing/revisions.md), [Discussion](docs/content/publishing/discussion.md) |
| Administer | [Dashboard](docs/content/start/dashboard.md), [People and roles](docs/content/admin/accounts.md), [Two-step sign-in](docs/content/admin/accounts.md#two-step-sign-in), [Forms and spam protection](docs/content/plugins/forms.md#protect-the-inbox), [SMTP and email notifications](docs/content/admin/mail.md), [Post by email](docs/content/publishing/post-by-email.md), [Visitor languages](docs/content/admin/i18n.md), [Privacy requests](docs/content/admin/privacy.md), [Cookie categories and GTM](docs/content/admin/consent.md), [Local page views](docs/content/admin/page-counts.md), [Site health](docs/content/operations/health.md), [Local and hosted networks](docs/content/admin/network.md) |
| Extend | [Plugin and theme development](docs/content/developers/extensions.md), [REST API](docs/content/developers/api.md), [Discoverable actions](docs/content/developers/abilities.md), [Users and comments API](docs/content/developers/community-api.md) |
| Move a site | [Plinth draft JSON](docs/content/operations/transfer.md), [Backup and restore](docs/content/operations/backup.md) |

Install versioned JSON packages through **Plugins** or **Appearance**. [Updates](http://127.0.0.1:4090/admin/updates) lets administrators search the site catalog, review versions and enable automatic updates to the draft. Operators can supply trusted TypeScript or JavaScript modules under `plugins/` and CSS in `themes/`. See the [built-in gallery](public/extensions/catalog.ts), [Quote](plugins/Quote.ts) and [Reading time](plugins/ReadingTime.ts). WordPress PHP plugins and themes require porting.

## Testing and performance

```sh
npm run typecheck
npm test
npx playwright install --only-shell chromium
npm run test:browser
npm run bench
npm run bench -- 1000
npm run bench -- 5000
```

The strict type check covers the server, browser, shipped plugins, scripts, shared types and tests. Install the Chromium headless shell once for the separate visual editor tests. Run `npm run docs:test` to type-check and test the documentation project. With FFmpeg and ffprobe installed, `npm run docs:videos` checks workshop framing, narration and caption timing. See the [repository guide](docs/content/developers/codebase.md#testing-and-performance) for setup and test coverage.

Tests and benchmarks use temporary sites. The [benchmark](docs/content/operations/performance.md) runs the client in a separate local process. It measures publishing up to 5,000 posts, reading a draft, publishing one change, home and mixed traffic, server memory and read latency during publication.

GitHub Actions tests Node.js 24 and 26, checks the handbook and verifies both starter installations. It [exercises all five included plugins on both themes](docs/content/developers/codebase.md#check-both-starter-themes) at desktop and mobile sizes. Run `npm run package` then `npm run test:package` to [check the release archives locally](docs/content/developers/codebase.md#build-a-release).

The server builds HTML, gzip and ETags before making a release live. A replacement release compiles in short batches while readers can still request the old one. Ordinary public HTML requests use in-memory buffers. Search, comments, protected content, the REST API and media have separate request paths. Startup rebuilds the public cache from SQLite. Watch memory use on large sites, especially during publication when two releases can coexist.

When you publish a body or excerpt edit to one entry, Plinth reuses previously rendered pages that cannot depend on the change. It rebuilds affected listings and pages containing dynamic queries. Shared templates, global rendering hooks, changed authors or changes to routing and visibility can require a full rebuild.

The public site and editor each use versioned URLs for scripts, styles and the bundled font. Each screen loads one combined stylesheet. The browser preloads shared editor code and gets common toolbar icons with the stylesheet. The canvas uses the available image sizes for its current zoom and the dashboard requests smaller previews. A new version is generated when the files change. Browsers can cache the versioned files for a year. Text assets support Brotli and gzip. Public HTML and the editor shell revalidate with ETags. Draft responses use `no-store`.

The working site has a 32 MiB JSON limit. The editor can send changed entries on larger sites. The database retains complete draft state, recovery copies from whole-draft replacements, per-entry revisions and release snapshots. Administrators can [review the space they use and approve cleanup](docs/content/operations/limits.md#storage-and-retention). Media files are separate. A [full backup](docs/content/operations/backup.md) includes the original files and SQLite data. Keep operator-installed code with it.

## License

[MIT](LICENSE) © 2026 TLB Labs. Keep the copyright and license notice with copies or substantial portions of the software. Inter, Lucide and other dependencies retain their own licenses.

<details>
<summary>Starter imagery and generation prompts</summary>


Generated with the built-in image generation tool. WebP files are stored locally. The second image was split into the two project images.

- [Coastal residence](public/images/coast.webp)
  > Wide landscape 16:9 cinematic photorealistic architectural editorial photograph. A striking minimalist low horizontal modernist home in rugged coastal California at golden afternoon, shot slightly from below across natural grasses. A huge cantilevered pale warm board-formed concrete fascia and sculptural deep eaves with sunlit fine grain timber underside, dark bronze floor to ceiling glass windows with golden interior, a warm oak slatted wall, stone stairs from foreground. On RIGHT two thirds the dramatic corner of the house comes forward in perspective. Left third in shadow a dark gnarled spreading mature olive tree, foliage and shadowed grasses, with muted soft pale blue sky above the house. Sun streaks, artfully cast shadows of trees across the concrete. Restrained and sophisticated warm natural tones, rich atmospheric dark shadows, tactile and real like an award-winning architecture magazine cover. Strong geometric diagonal lines. Professional tilt shift architectural photography. No people, no text, no overlays, no borders, no cars. Single photograph.
- [Courtyard house](public/images/courtyard.webp) and [woodland interior](public/images/interior.webp)
  > A diptych of TWO gorgeous distinct professional architectural magazine photos, placed side by side in equal halves touching at exact center, no gaps or border. Landscape overall format 2:1. Left square photo: a chic modern minimalist light ivory travertine angular cubist villa exterior in Ibiza, sculptural tall intersecting walls dark rectangular recess with a wooden door, olive tree branches coming from upper left corner against a pale muted dusty blue sky, bright sunshine with crisp diagonal shadows on the ivory stone. Right square photo: exquisite Japanese minimalist midcentury modern sunken living room, warm dark walnut slatted wood ceiling and wall, one large off-white sculptural paper lantern pendant, cream sofa and low dark stone coffee table, floor-to-ceiling window on right framing a green forest. Afternoon sunlight pouring in and pooling on the floor. Color film photo, highly photorealistic, beautifully composed, editorial simplicity. NO PEOPLE OR TEXT OR WATERMARKS.

</details>
