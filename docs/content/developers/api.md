# Plinth REST API

Start with `GET /api/v1` for route discovery. Paths below are relative to that root. Responses are JSON. This is a Plinth API with native editable blocks.

Use the [abilities catalog](abilities.md) to discover operations by role and inspect their JSON input and output schemas. This includes authorized draft creation and actions from published operator plugins.

For availability checks use [`/api/live` and `/api/ready`](../operations/health.md#traffic-checks) on the site's own host. Both paths sit outside `/api/v1`. A site in maintenance returns HTTP 503 for visitor requests and the public API. Keep unpublished edits locally until you have checked the draft version again. Never automatically retry a failed publication.

Visitor submissions to [Plinth Forms](../plugins/forms.md) and [fixed-choice forms](extensions.md#collect-a-fixed-set-of-choices) use a separate same-origin endpoint at `/api/forms/{plugin}`. This route is outside the versioned REST API. Review and delete responses in **Plugins → Responses** as an administrator.

From v0.3.0 the WordPress `/wp-json` and `/xmlrpc.php` publishing routes are retired. Update clients to use `/api/v1` and a Plinth application password. Existing application passwords retain their permissions.

## Read published content

GET and HEAD default to the public release, even when you include credentials. Drafts, pending submissions, scheduled entries before their publication time, Trash, private entries and protected entries are excluded. Before the first release public content lists are empty.

| Route | Result |
| --- | --- |
| `/posts`, `/pages`, `/content/{type}` | Entries by type. Append `/{id}` for one entry with plain-text content. |
| `/search?q=studio` | Search across types. Set `type=post`, `type=page` or a custom type slug to narrow the results. |
| `/categories`, `/tags`, `/types` | Public term assignments and their ancestors, or content types. Append `/{slug}` for details. |
| `/users`, `/users/{id}` | Author IDs and display names for public content, with biography, website and avatar when available. |
| `/media`, `/media/{id}` | Technical metadata for non-trashed media referenced by public content, including video posters and timed text. Filter by `kind`, for example `?kind=track` for WebVTT. |
| `/comments?pageId={id}` | Approved comments on a public entry with discussion enabled. The [published discussion settings](../publishing/discussion.md#publication-settings) control order and page size (default 20). |
| `/settings` | Site name and selected display, language, URL and feed settings. |

Single resources use `{item}`. Collections use `{items,total,page,pages,perPage}` with one-based `page` and `per_page` from 1 to 100 (default 20). Public comment threads accept `page`, ignore `per_page` and omit `perPage`. Entry lists accept `search` or `q`, `slug`, `author` (ID), `category` and `tag` (slugs), `orderby=date|updated|title` and `order=asc|desc`. The default is newest first.

A page slug can match several children. For example, `GET /api/v1/pages?slug=team` can return both `/about/team` and `/careers/team`. Check the public `url` or the draft’s `parentId` and use the selected entry’s `id` for reads and edits. When you create a page with a `parentId` and omit `slug`, Plinth generates a slug unique under that parent.

## Authentication and draft versions

[Email draft submissions](../publishing/post-by-email.md#http-delivery) have a dedicated message endpoint with delivery tracking and application-password authentication.

Create an application password under [My profile](../admin/accounts.md). A server-side client sends `Authorization: Bearer <application-password>` without a browser Origin. Keep this credential out of public scripts. Requests from the editor use the session cookie and `X-Plinth: editor`. Browser writes must send the exact same origin. Legacy Basic authentication works with the same editor headers while `PLINTH_PASSWORD` is active. An unconfigured local installation has no REST editing access.

Add `?context=edit` to read the working draft, editable fields, block trees and current integer `version`. Include that version in every JSON draft mutation, including DELETE. A successful mutation returns the saved item and next version. A stale version produces HTTP 409. Read the current draft and reconcile changes before retrying. The JSON request limit is 4 MiB. Media uses its own upload and metadata limits.

Save this TypeScript example as `draft.mts` and run `node draft.mts` with Node.js 24 or newer. Supply an application password in the `PLINTH_APP_PASSWORD` environment variable of your server-side client. Each run creates a draft on the local site.

```ts
const base = 'http://127.0.0.1:4090/api/v1'
const password = process.env.PLINTH_APP_PASSWORD
if (!password) throw Error('Set PLINTH_APP_PASSWORD')
const headers = {Authorization:'Bearer ' + password}

async function readVersion(response: Response) {
  if (!response.ok) throw Error('Request failed with HTTP ' + response.status)
  const data: unknown = await response.json()
  if (!data || typeof data !== 'object' ||
      !('version' in data) || typeof data.version !== 'number') {
    throw Error('Expected a draft version')
  }
  return data.version
}

const version = await readVersion(await fetch(base + '/posts?context=edit', {headers}))
const result = await fetch(base + '/posts', {
  method:'POST',
  headers:{...headers,'Content-Type':'application/json'},
  body:JSON.stringify({version,title:'Studio notes',content:'A first draft.'})
})
console.log('Saved draft version', await readVersion(result))
```

## Edit entries

The following operations work on `/posts`, `/pages` and `/content/{type}`. Permissions follow [Plinth roles](../admin/accounts.md). Authors work on their own posts. Contributors can submit their own drafts with `pending:true`. An editor must restore a contributor's trashed post. Administrators and editors manage pages and custom content.

| Request | Behaviour |
| --- | --- |
| POST collection | Create a draft with a required title and optional slug. |
| PATCH `/{id}` | Update selected fields. The live entry stays unchanged unless you request publication. |
| POST `/{id}/publish` | Publish this entry, including its schedule and visibility. Publish the site once in the editor first. |
| DELETE `/{id}` | Move to Trash. Include `publish:true` to remove the live entry too. Editors and administrators can send `force:true` on an already trashed, unpublished entry to permanently remove it from the draft. |
| POST `/{id}/restore` | Restore a trashed entry as a draft. |
| GET `/{id}/revisions?context=edit` | List up to 100 recent revisions. Add `/{revisionId}` before the query string to read the earlier entry. |

Use `content` for plain text in the first paragraph of the first body section. This resets that paragraph's formatting. For precise layout changes, supply the full `children` array from edit context with unique block IDs. Supply only one of these fields.

Other writable fields include `title`, `slug`, `description`, `excerpt`, `seoTitle`, `focusPhrase`, `socialTitle`, `socialDescription`, `canonicalUrl`, `featuredImage`, `imageAlt`, `authorId`, `parentId`, `fields` (a map of text values), `categories` and `tags` (slug arrays), `comments`, `sticky`, `noIndex`, `noFollow`, `visibility`, `draft`, `pending` and `publishAt` (an ISO date). Set passwords through the editor. Use `publish:true` on create or update to release that entry. For editors and administrators, this also releases categories, tags and terms for existing public taxonomies. New custom types must exist in the published configuration before publishing an individual entry.

For [search metadata](../publishing/seo.md), use `focusPhrase` for an optional editorial check of up to 120 characters. It stays out of the public response and page metadata. `socialTitle` and `socialDescription` override the Open Graph sharing text individually, with blank fields falling back to search text. Set `canonicalUrl` to an absolute HTTP or HTTPS URL of up to 2,048 characters without credentials or a fragment. Send an empty string to resume automatic canonical links. Send explicit booleans for `noIndex` and `noFollow` to control each instruction independently. When `noFollow` is absent it inherits `noIndex` for older entries. Administrators can PATCH `/settings` with `publisherType` (`Organization` or `Person`) and `publisherName` (up to 120 characters, empty to use the site name). Use `shareImage` for a local library image path and `shareImageAlt` for its description of up to 500 characters. To clear the site sharing picture, send both as empty strings. Publish the site to apply settings.

Edit lists exclude Trash by default. Use `status=all|draft|pending|ready|private|protected|scheduled|trash` for a specific view.

Posts accept `postFormat` such as `quote` or `standard`. Filter a list with `?format=quote`. Administrators can set `defaultCategory` to an existing category slug or an empty string and set `defaultFormat` under `/settings`. See [writing preferences](../publishing/publishing.md) for the format list.

## Other operations

### Taxonomies

Discover definitions at `/taxonomies` and term records at `/taxonomies/{key}/terms`. Append a slug to read, update or delete a specific record. Collections accept POST. Use PATCH for changes. The slug stays fixed after creation. As with entries, include the current draft version on writes.

Definitions require administrator access to change. Supply `singular`, `name`, an optional `slug`, `types` such as `["post","project"]` and a boolean `hierarchical` flag. Administrators and editors can manage terms using `name`, `slug`, `description` and optional `parent`. Clear assignments and child references before deleting a term. A public term listing includes terms used by released entries and their ancestors.

Assign terms using an entry field such as `"terms": {"location": ["edinburgh"]}`. A query such as `/posts?taxonomy=location&term=scotland` includes descendants. Reading preferences include `homeMode` (`static` or `latest`) and `postsPageId` (a separate public page, or an empty string).

### Settings and media

- Editors and administrators can POST to `/categories` or `/tags` with `name`, optional `slug`, `description` and `parent`. PATCH or DELETE by slug. Remove references before deleting. Slugs are fixed after creation.
- Administrators can manage custom `/types` the same way with an optional `fields` array of field names in place of `parent`. PATCH `/settings` accepts `name`, `tagline`, `url`, `language`, `timezone`, `dateStyle`, `clock`, `weekStarts` (Sunday 0 through Saturday 6), `rtl`, `logo`, `icon`, `postsPerPage`, `feedSize` and `permalink`. Publish configuration changes through the editor.
- POST one raw file to `/media?name=photo.jpg`. Authenticated media operations reuse the [media API](../publishing/media.md). Use `/api/v1/media` as the base and `context=edit` on reads. These endpoints return the media API's own record or collection shape without a draft version. Editors and administrators can also read `/media/{id}/usage?context=edit` and `/media?context=edit&unused=1`.
- [People and moderation](community-api.md) use separate record revisions for writes. Public requests still return approved comments and public bylines only.

### Designs and publication

Use authenticated `?context=edit` on these GET routes. Each mutation requires the current draft `version` in a JSON object. These resources have no public view. Collection requests support pagination and `search`.

| Route | Access and behavior |
| --- | --- |
| `/statuses`, `/block-types` | Writers can discover statuses, built-in blocks and enabled plugin blocks. Block types have a fresh `example` with IDs. Append an ID such as `/block-types/heading` to fetch one. |
| `/block-renderer` | Editors and administrators can POST a `pageId` and `block` to validate a block tree and receive `item.html` in the context of that entry. This generates a fragment without modifying the draft. Supply the site's styles in your preview. |
| `/catalog` | Administrators can list the built-in gallery merged with the [site catalog](extensions.md#site-catalog), optionally filtered by `kind=plugin` or `kind=theme`. Append the package ID to retrieve its JSON definition. |
| `/plugins`, `/themes` | Administrators can list and inspect installed items. Plugin `source` is `included`, `operator` (project file) or `package`. A failed plugin reports `status: "failed"` and its `phase` in place of its settings. All REST routes remain unavailable during maintenance. POST a `package` and optional `active` boolean. PATCH an ID with a replacement `package`, activation state or plugin `settings` object. DELETE an inactive, unused JSON package. Operator files stay on disk. |
| `/styles` | Administrators can GET or PATCH site style overrides. Set any of `heading`, `body`, `ink`, `paper`, `accent`, `palette`, [`duotones`](../design/design.md#duotone-presets), `elements` or [`customCSS`](../design/design.md#additional-css). An explicit null removes the override. Palettes, presets and elements replace their entire group. |
| `/templates` | Administrators can POST a `title` and location `slug` such as `single-post` or `archive`. Optionally include `enabled` and `children`. Omit the children to start with a native layout. PATCH by ID to set the title, enable the design or replace the block tree. GET `/{id}/revisions` and `/{id}/revisions/{revisionId}` to inspect previous designs. |
| `/patterns` | Administrators can POST a `name`, `kind` and `children`. Use a single root for `pattern` and `synced`, or multiple blocks for `template`. PATCH the name or children by ID. Preserve existing `syncKey` values when updating synced defaults so customized instances retain their values. |
| `/menus` | Administrators can POST a `name`, optional `primary` flag, `collapse` breakpoint and `items`. Each link has `text` and `url`. Use `depth` from 0 to 5 in display order. PATCH the same fields by ID. |
| `/publish` | Administrators [review the proposed site](#review-and-publish-a-site) with GET in edit context, then POST the version and review together. |
| `/releases` | Administrators can list recent releases or fetch one by ID. [Review and restore](#review-and-replace-a-draft) with GET and POST to `/{id}/restore`. |
| `/draft-copies` | Administrators can list saved recovery copies. [Review and restore](#review-and-replace-a-draft) with GET and POST to `/{id}/restore`. |

Draft copies and release comparisons can contain private site content. Keep responses and review strings out of caches, logs and shared links.

JSON plugins and themes may declare `"apiVersion": 1`. Omitting it also selects API 1. Other values return 400. New plugin IDs cannot begin with `Plinth` in any letter case. Existing JSON plugins keep their IDs.

When you PATCH a plugin or theme, the top-level `version` identifies the draft. The package’s own `version` identifies the software release. For example, replacing 1.10.0 with 1.9.0 returns 409 and leaves the draft unchanged. After reviewing the older file, send the current draft version, the full replacement `package` and `"allowDowngrade": true` together in the PATCH body. This confirms only that request. Publish the site separately when ready.

Template, menu and pattern collections also accept GET and DELETE by ID. Omitted IDs on new children and menu items are generated automatically. Include existing IDs for stable identity across edits. Delete a pattern to detach its placed copies. Delete a menu to fall back to local links. Deleting a template removes its assignments.

Errors use `{error}`. Common statuses include 400 for invalid data, 401 for missing authentication, 403 for disallowed access, 404 for missing or inaccessible entries, 405 for unsupported methods, 409 for conflicting changes and 413 for an oversized request or resulting site draft. Read the error before retrying. Splitting a request cannot make a draft that exceeds the [storage limit](../operations/limits.md#working-limits) fit.

## Review and replace a draft

**Client change in v0.5.0.** A version-only restore now returns 409. Stop any job that used it until it can present a review and obtain approval. Ask editors to save and pause, reconcile outstanding edits and [verify a backup](../operations/backup.md). These requests require administrator access.

1. Pick a release or list previous drafts with GET `/api/v1/draft-copies?context=edit`. The latter returns `item.copies` with up to 30 records in descending ID order. Each has an `id`, UTC `created` time, draft `version`, `source` (the operation that displaced it, one of `release`, `import` or `recovery`) and `bytes`. Pass a non-null `item.before` as `&before=…` for the next batch.
2. GET `/api/v1/releases/7/restore?context=edit` or `/api/v1/draft-copies/3/restore?context=edit`, substituting the selected ID. Keep the returned `version` and `item.review`. Compare `item.site` with the current saved draft.
3. Show `item.impact` to the administrator. It counts `removed` and `overwritten` entries and the affected subset with `unpublished` work. Also show `shared` changes, `templates`, package `downgrades` (kind, ID, from and to) and `bytes` needed for the new copy. A zero count of affected entries can still mean a settings change.
4. Once approved, POST `{"version":12,"review":"…"}` to the same restore path with the actual version and review string. Success returns the new `version` and `item` containing the selected `id`, `restored: true` and the new `copyId` of the displaced draft. The operation log records time, site, internal actor ID and outcome without draft contents.
5. If the version, actor, selected snapshot or running server changes, get a fresh review and ask for approval again. Never retry a conflict automatically. A missing copy or release returns 404. A failed replacement leaves the saved draft unchanged.

Restoring a copy creates another copy. Neither action publishes. A later whole-site publication can make withdrawn entries public again. Follow the separate publication flow below. See [recovery and retention](../publishing/revisions.md#recover-a-saved-draft) for storage and removal.

## Review and publish a site

**Client change in v0.5.0.** Replace the former version-only POST with two requests. Existing application passwords keep their permissions. Single-entry publication stays unchanged.

1. Authenticate as an administrator and GET `/api/v1/publish?context=edit`. The response has a top-level `version` and an `item` containing `total`, `entries`, `shared`, `templates`, `timezone`, `expiresAt` and an opaque `review` string. This request leaves the draft and release history unchanged.
2. Show the proposed changes to the publisher or compare them with an explicitly approved set. Each changed entry reports its title, ID, path, previous status, visibility and change kind. A moved address can have a `previousPath`. Interpret future `publishAt` times in the supplied time zone. Check unexpected removals, newly public or scheduled entries, template names and shared changes before confirming. In v0.6.0, check the optional `item.addresses` list too. Each notice includes `title`, `path` and `kind`. An `inherited` path includes an unavailable ancestor. A `reuse` path previously belonged to a different entry. Its `links` array identifies places to check for [literal links](../publishing/publishing.md#reuse-an-old-address). Keep responses private.
3. After approval, POST to `/api/v1/publish` with the returned version and **that same** `item.review` value. For example, the body has the shape `{"version":42,"review":"<value from item.review>"}`. Use the same account and site. A successful response contains `item.published` and the new version.
4. On 409, stop and request a new review. Never fetch a new confirmation and retry automatically. The review expires within 15 minutes, at a scheduled transition, after another save or publication, or after a server restart. If a connection drops during the POST, check release history and the live site first.
