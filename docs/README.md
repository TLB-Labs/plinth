# Plinth documentation

Read the [published handbook](https://tlb-labs.github.io/plinth/) or download [the static site ZIP](https://github.com/TLB-Labs/plinth/releases/latest/download/plinth-docs.zip) from a GitHub release. GitHub Actions publishes the handbook after tests pass on main.

This folder is a standalone TypeScript project. It has its own source files, screenshots, package manifest and lockfile. Building it requires Node.js 24 or newer and npm. Reading the generated pages requires only a browser.

## Build and preview

Run these commands from this folder.

```sh
npm ci
npm test
npm start
```

Open [the documentation preview](http://127.0.0.1:4092/). The local preview server binds to loopback. It also redirects guide folders such as `/start/tour/` to the generated page. Use the `.html` address when sharing links to an independently hosted copy. Set `PORT` to change the port. For example, run `PORT=4102 npm start` in a macOS or Linux shell.

`npm test` runs strict TypeScript checks, builds the site and checks the output. After a Markdown edit, run `npm run build` to regenerate the static pages. Restart the preview server if you added or removed files.

## Host independently

Copy **only the contents of `site/`** to the public folder on a static host. Keep `assets/` beside `index.html`. Choose `index.html` as the directory index and serve HTML, JavaScript, CSS, SVG, JPEG and WOFF2 files with their normal content types. No rewrite rule or runtime is required. Relative URLs support both a domain root and a subdirectory such as `/help/plinth/`.

The font, icon artwork, screenshots and local search index ship with the site. Keep the [MIT notice](LICENSE) and the Inter and Lucide notices in the generated assets folder when distributing the site. External references open only when you follow their links. Links to `127.0.0.1:4090` point to the reader’s own Plinth installation in local tutorials.

Upload a complete build together so the guide directory and search results stay in sync. Use revalidation for HTML and the unversioned assets. Keep the source tree, dependencies, CMS database, backups and user uploads outside the public folder.

## Edit the guides

| Location | Purpose |
| --- | --- |
| `content/` | Markdown grouped by learning task. |
| `content/images/` | Screenshots from a disposable site using the starter content. |
| `src/guides.ts` | Section names, page order and stable guide identifiers. |
| `src/build.ts` | Converts Markdown to HTML and generates the local search index. |
| `src/templates.ts` | Home, guide page and navigation markup. |
| `src/site.css`, `src/site.ts` and `src/theme.ts` | Responsive layout, search, navigation and theme controls. |
| `src/site.test.ts` | Coverage of the guide directory, links, images and search destinations. |
| `site/` | Generated files ready to host. Rebuild instead of editing these by hand. |

Give every guide a unique filename and one H1 title. Add its stem and display name to `src/guides.ts`. Use relative Markdown links to other guides. Link screenshots as `![Description](../images/name.jpg)`. Use a local demo site with no private information when capturing new images.

The builder processes trusted project Markdown. Review source changes before deployment. For CMS changes, also run `node --test tests/content/guides.test.ts` at the CMS root to verify source paths, validate the JSON packages and type-check the TypeScript examples against the application.
