# System architecture

Plinth has a TypeScript server and a browser editor. Node.js serves the editing tools and the published site from one process. SQLite keeps durable state. The server builds the public pages at publication time, which keeps ordinary page requests small.

## Follow a page from edit to visitor

```text
Visual builder or dashboard
          │
          │ Save an edit with the draft version
          ▼
Server checks permissions, structure and version
          │
          ├── Save draft ──► SQLite draft and revisions
          │
          └── Publish ─────► Render the proposed release
                                  │
                                  ▼
                            Commit in SQLite
                                  │
                                  ▼
Visitor ──► GET /visit ──► Current release in memory
                                  │
                                  ▼
                            HTML or 304
```

For example, suppose two people are editing the studio site. One changes Saturday opening hours. The other changes the global heading font. A draft save makes their changes available to colleagues. Publishing only the visit page takes its text from the draft and keeps the released theme. A whole-site publication includes both ready content and site-wide design choices.

## Editor and dashboard

The visual editor starts in `public/editor/admin.ts`. It displays layers from a tree of blocks and uses the same rendering functions as the server. The inspector changes the selected block. The editor keeps local undo steps, and the draft session sends saved changes to the server with the current version.

The dashboard starts in `public/admin/manage.ts`. Lists can load a summary of the draft. Screens that only need navigation use a smaller response. Mutations still check the current draft version. [Collaboration](../publishing/collaboration.md) explains what happens when another writer edits the same entry.

## Shared content model

Page hierarchy determines a path, while each page controls its own visibility. `public/content/entry-address.ts` guides parent selection and conflict repair. The server checks the complete tree again. For a site release, `server/content/publication-review.ts` compares the proposed addresses with the committed site and saved redirects. For a single page the dashboard and builder ask `POST /api/publish/paths` for an editor-only preview against the committed neighbours. Neither preview writes a release or changes a redirect. See [what publishing a parent changes](../publishing/publishing.md#move-or-withdraw-a-parent).

| Type | Purpose | Definition |
| --- | --- | --- |
| `Site` | The pages, active theme and plugins, settings, terms, menus and design library. | `types/content.ts` |
| `Entry` | A page, post or custom item with a stable ID, a slug and a tree of blocks. | `types/content.ts` |
| `Block` | An individual node with content, styles, responsive overrides and optional children. | `types/blocks.ts` |
| `Template` and `Pattern` | Shared page layouts and reusable content trees. | `types/content.ts` |
| `User` and `EditorState` | The current account and the information a signed-in editor can use. | `types/admin.ts` |
| `Plugin` and `Package` | Trusted module hooks and the portable JSON package format. | `types/extensions.ts` |

These interfaces describe data used by the program. HTTP payloads, uploaded packages and imported content still require runtime validation. Site authors, fonts and image lookups are supplied separately to the renderer when needed.

## Saving and publishing

1. `server.ts` dispatches the request, resolves the site and checks the session. Account permissions are enforced on the server.
2. `server/content/content-store.ts` checks the proposed changes. On larger sites an editor can submit only changed pages. The store merges them with the previous draft and validates the result.
3. For a whole-site publication, `server/content/publication-review.ts` compares the proposal with the committed snapshot. This includes entries missing from the public index. The server binds confirmation to this site, account, role, version, proposed edits and expiry. A [REST client](api.md#review-and-publish-a-site) must review the same version it publishes. Single-entry publication starts with the existing release and changes the selected entry and eligible terms. Both paths compile the proposed release using `server/content/publication.ts`, including public entries, indexes and feeds. Rendering can yield between batches while the previous release serves visitors.
4. The store checks the draft version and permissions again before committing. A competing save can cause a conflict. The previous published copy stays available if the new release fails.
5. After the transaction commits, the new in-memory release becomes current. A restart reconstructs it from SQLite. Scheduled content can trigger a refresh when its release time arrives.

The internal builder marks ordinary saves as edits and identifies deliberately removed entries. Older unmarked draft saves receive a conflict. Use the [versioned API](api.md) for integrations.

A [whole-draft replacement](api.md#review-and-replace-a-draft) is a separate administrator action. The store binds a release or recovery review to the account, draft version, selected source, ID and saved content. A JSON replacement uses the transfer preview tied to the file, mode, impact and draft version. During replacement SQLite copies the previous saved draft into `draft_copies`, verifies the copy, writes the replacement and rechecks authorisation in one transaction. This does not create a release or change the public cache. Each network site has its own database. [Retention](../operations/limits.md#storage-and-retention) is explicit.

### Rebuild and recovery

On restart, Plinth compiles the last committed release. Ordinary publication builds a candidate before replacing the live pages. A failed validation or render keeps the saved draft and release in place. After a version conflict the publisher reviews the intervening changes before deciding whether to publish again.

The process discovers project and included modules once. A failed browser build falls back to separate plugin builds to identify the bad module. Each site checks its own active IDs, required companions and validators. Check [plugin recovery](../operations/troubleshooting.md#a-plugin-prevents-startup) for the repair workflow.

A failed refresh keeps only valid output. The store rechecks scheduled visibility at the next transition. A failed rebuild after a profile or permissions change withdraws the old pages immediately. There is no persisted HTML snapshot to serve on a cold start. [Traffic checks](../operations/health.md#traffic-checks) let the host distinguish a running process from a site in maintenance.

## Serving a visitor

For an ordinary page, the request path selects a prepared file. The server uses its content type, compressed representation and ETag to answer the browser. A matching conditional request can finish with a 304 response. Published pages do not load the editing application.

`public/site/site.ts` loads controls for [reading preferences](../editor/reading.md), [checklists](../editor/checklists.md) and [filterable post lists](../design/templates.md#filter-a-post-list) only when their markup is present. Filter indexes are built from the same public rows as the cards. Reading and checklist storage requires a visitor choice and is disabled in editor previews.

When an administrator enables [cookie consent](../admin/consent.md), `server/content/consent.ts` builds the shared controls once per publication. Only public page and listing documents request the versioned cookie assets. The browser applies consent defaults before starting an optional Tag Manager container. Individual choices stay in local storage. The [page view counter](../admin/page-counts.md) works independently, grouping completed public HTML responses by path and UTC date in a bounded buffer before saving totals to SQLite.

Plinth ships [optional plugins](extensions.md#included-plugins) in `plugins/official/`. The server loads the registered modules alongside site plugins. Each site's draft and public release have separate activation lists. Page rendering collects styles for visible blocks once, even inside repeated query cards. The document head links each plugin stylesheet through the versioned visitor assets. Browsers can reuse the same file on another page. Page-specific layout rules stay in the head. The editor and standalone tutorial previews can render the same rules without a running asset server.

The visitor script in `public/site/site.ts` loads carousel controls and video covers when the page uses them. A trusted [interactive block](extensions.md#add-interaction-to-a-block) also loads its browser module when rendered. `server/assets/browser.ts` gives these assets versioned URLs. The builder uses the same interactions in Preview and keeps operator blocks selectable while editing.

[Plinth Forms](../plugins/forms.md#protect-the-inbox) renders a honeypot on published inbox forms. If the block uses an external provider, only the public site key reaches the page. The visitor starts the widget. On submission, `server/extensions/forms.ts` checks the live form and answers, then `plugins/official/forms/verify.ts` verifies the token with that provider. Plinth checks the release again before storing answers or notifying the owner.

Private pages and password prompts check access separately. Search, comments, APIs and media use their own request paths. The image service can generate smaller variants for supported originals. Direct upload addresses are public. See [media handling](../publishing/media.md).

## Import and export

The dashboard sends Plinth JSON to `server/transfer/transfer.ts`. The server validates the proposed draft, previews the changes and signs a confirmation token for that account, file, draft version and mode. Applying verifies the preview again and saves a draft. See [content transfer](../operations/transfer.md).

The editor converts pasted HTML in `server/transfer/html-blocks.ts`. It keeps supported text, lists, tables, links and player URLs. Uploaded binaries stay in the media library.

## Storage and process boundaries

Use one process per data directory. A working site has a 32 MiB JSON limit. SQLite stores the working draft, revisions, releases, accounts and other administrative records. The `media_attachments` table records optional [upload assignments](../publishing/media.md#organize-uploads-by-entry) separately from block references. Changing an assignment leaves page revisions and public URLs intact. Media originals live under `uploads/`. Keep the database and originals together when you [back up](../operations/backup.md).

Administrators manage [storage and retention](../operations/limits.md#storage-and-retention) in Tools. `server/admin/retention.ts` signs a preview of the records selected by the administrator’s policy. Confirmation rebuilds the list in a write transaction and rejects stale previews. No scheduled task runs. Trimming history never purges uploads. The media library checks remaining references separately before permanently removing an original.

`server/sqlite.ts` checks SQLite’s `PRAGMA user_version` before enabling WAL or initializing features. Empty databases and unversioned v0.2.0 and v0.2.1 sites start at zero. Schema 1 adds `plugin_requirements` for server companions and their draft and publication validators. The site remembers requirements while the plugin is active in either the draft or the latest release. Schema 2 adds the site’s private `draft_copies` table. Append future migrations in order. Plinth commits the pending migrations and their version numbers in one transaction. A failed migration rolls back the whole transaction. Reopening a current database skips migrations.

Each [network site](../admin/network.md) has separate storage and accounts. A child migrates on startup or when the primary site first writes to its database. Backup and restore preserve the schema version. Startup, network access, password resets and backup tools reject newer schemas. Follow the [rollback instructions](../operations/backup.md#upgrade-and-roll-back) to return to an earlier release.

Operator plugins and themes are shared by the process. A trusted server plugin runs with process privileges. An administrator can also install [portable packages](extensions.md) whose JSON fields are validated.

## How the code runs

A [site project](site-project.md) contains editable themes and plugins and a pinned dependency on the compiled CMS. The [source repository](codebase.md) includes the editor and server as TypeScript. Node.js 24 or newer loads these sources and site plugin files directly. Use erasable TypeScript and explicit `import type` declarations. esbuild compiles browser modules and bundles the editor at startup. The public browser receives HTML, CSS and JavaScript. The UI uses standard browser APIs without a component framework.

The documentation is an independent static project. Its build reads only its own Markdown, TypeScript, images, package assets and CSS. No running Plinth installation or database is required. See the [repository guide](codebase.md) for source locations and commands.
