# Read and edit a site with WordPress REST clients

Plinth provides public reads and optional editing for posts, pages, categories and tags through a subset of the [WordPress REST API](https://developer.wordpress.org/rest-api/reference/). Publish the site first, then open `/wp-json/` on its own host. The index lists available routes. Use `/wp-json/wp/v2/` as the API base. Each network site has independent content, accounts and IDs.

Public reads require no login, PHP installation, remote service or XML-RPC setting. Public `GET` and `HEAD` requests ignore cookies and credentials. `OPTIONS` reports allowed methods. Hosted HTTPS sites allow credential-free cross-origin reads. Local HTTP previews omit cross-origin access headers. Use the [native API](../developers/api.md) for full block trees and revisions.

## First request

For [automatic discovery](https://developer.wordpress.org/rest-api/using-the-rest-api/discovery/), send `HEAD /` to the published site and follow the HTTP `Link` relation `https://api.w.org/`. The same relation appears in the HTML head. Its target belongs to the serving installation even when the site has a different public URL for canonical links.

This TypeScript example asks for up to three public posts with author and featured image data. A blank site has no posts. [Create and publish a post](../publishing/publishing.md#create-content) first to see output. Save it as `posts.mts` and run `node posts.mts` with Node.js 24 or newer after you publish the local site.

```ts
const base = 'http://127.0.0.1:4090/wp-json/wp/v2'
const response = await fetch(base + '/posts?per_page=3&_embed=author,wp:featuredmedia')
if (!response.ok) throw Error('Request failed with HTTP ' + response.status)
const data: unknown = await response.json()
if (!Array.isArray(data)) throw Error('Expected a list of posts')
const posts: unknown[] = data
for (const post of posts) {
  if (!post || typeof post !== 'object' || !('link' in post) ||
      !('title' in post) || !post.title || typeof post.title !== 'object' ||
      !('rendered' in post.title)) continue
  console.log(post.link, post.title.rendered)
  if ('_embedded' in post) console.log(post._embedded)
}
```

A post's `id`, `author`, `featured_media`, `categories` and `tags` use numeric IDs. Follow the URLs in `_links` or request a single record such as `/wp-json/wp/v2/posts/42`. The public URL of the actual page is in `link`. Keep the published site's own links intact, including its native author paths and comment anchors.

## Routes and filters

| Route under `/wp-json/wp/v2/` | Public data and common query parameters |
| --- | --- |
| [posts](https://developer.wordpress.org/rest-api/reference/posts/), [pages](https://developer.wordpress.org/rest-api/reference/pages/) | Published entries with rendered title, excerpt and body, author, dates, featured image and terms. Filter by `slug`, `search`, `author`, `author_exclude`, `parent`, `parent_exclude`, `sticky`, `after`, `before`, `modified_after`, `modified_before` or taxonomy IDs. Use `categories`, `tags` or a custom taxonomy’s REST base. Add `_exclude` to omit matches. `tax_relation` accepts `AND` or `OR`. |
| [categories](https://developer.wordpress.org/rest-api/reference/categories/), [tags](https://developer.wordpress.org/rest-api/reference/tags/) and custom term collections | Terms assigned to public entries, plus their ancestors. `count` counts direct assignments. Use `slug`, `search`, `hide_empty`, `parent` or `post`. |
| [users](https://developer.wordpress.org/rest-api/reference/users/) | Authors with public entries. Use `slug`, `search` or `has_published_posts` with content type names. The slug comes from the display name. Only public byline details and configured local avatars are included. |
| [types](https://developer.wordpress.org/rest-api/reference/post-types/), [taxonomies](https://developer.wordpress.org/rest-api/reference/taxonomies/) | Objects keyed by slug. Read a single definition by slug. Follow `rest_base` to discover custom collections. A custom name that would shadow another route or field gets a distinct base. `taxonomies?type=post` lists taxonomies attached to posts. |
| [media](https://developer.wordpress.org/rest-api/reference/media/) | Active files referenced by public entries, the site logo or the icon. Use `media_type`, `mime_type`, `search` or `slug`. Images include source URLs, dimensions and available sizes. `alt_text` uses publicly placed text. Library notes, upload names and private usage are omitted. |
| [comments](https://developer.wordpress.org/rest-api/reference/comments/) | Approved comments on public entries with discussion enabled. Use `post`, `parent`, `parent_exclude`, `search`, `type`, `before` or `after`. Hiding a parent hides its thread. Commenter identity uses the public display name with `author: 0`. Email, account links, guest identifiers and incoming reference addresses stay private. |
| [search](https://developer.wordpress.org/rest-api/reference/search-results/) | Search public entries by default or use `type=term`. Narrow results with `subtype`, for example `search?search=light&subtype=post,page`. |

Use [pagination](https://developer.wordpress.org/rest-api/using-the-rest-api/pagination/) on list routes. `page` starts at 1. `per_page` defaults to 10 and accepts 1–100. An explicit `offset` overrides the page position. Responses include `X-WP-Total` and `X-WP-TotalPages`. Page-based requests include previous and next `Link` headers when available. Use comma-separated IDs or array parameters, such as `include=9,4&orderby=include` or `include[]=9&include[]=4`. Entries default to newest first. Supported sort options vary by collection.

Use [field selection and embedding](https://developer.wordpress.org/rest-api/using-the-rest-api/global-parameters/) to control payload size. For example, `posts?slug=welcome&_fields=id,link,title.rendered` returns only selected fields. `_embed` requests related records one level deep. Limit it with relation names such as `author`, `wp:featuredmedia`, `wp:term`, `up` or `replies`. Post replies include up to five visible comments. Follow the collection link to page through the rest. When combining these options, request `_links` and `_embedded` in `_fields`.

## Enable editing for a publishing client

Editing starts disabled. Under **Settings → Writing → Remote publishing**, an administrator can allow clients to edit **posts and pages**, **categories and tags**, or both with the WordPress REST API. Save and publish the site to apply the choices. Clear an option and publish again to turn it off. XML-RPC has its own switch.

Use a server or desktop client over HTTPS or local loopback. Create a separate application password under **My profile**. Use [HTTP Basic authentication](https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/) with the account email and that password. Keep the credential out of URLs, logs and browser code. Do not send cookies, browser Origin or Fetch Metadata headers. Editing has no cross-origin browser access. Revoke the application password in the profile to stop that client.

| Request under `/wp-json/wp/v2/` | Behavior |
| --- | --- |
| `GET posts?context=edit` or `GET pages/42?context=edit` | Read permitted working copies with raw fields, `plinth_version` and a response `ETag`. Collections support pagination, `status`, `search`, `slug`, `author`, `parent`, ID filters and `_fields`. Omitting `context=edit` reads the public release. |
| `POST posts` or `POST pages` | Create a draft by default. Supply a title. A successful response has status 201 and a `Location` header. |
| `POST`, `PUT` or `PATCH` on `posts/42` or `pages/42` | Send only fields you intend to change. Omitted fields and unrelated blocks remain intact. |
| `DELETE posts/42` or `DELETE pages/42` | Move to Trash, taking a live entry offline. Permanent deletion and trashing the current home page are refused. |

Use `Content-Type: application/json` with a body up to 2 MiB. For example, a new draft can start with these fields.

```json
{
  "title": "Spring opening hours",
  "content": "<p>We open at ten on Saturdays.</p>",
  "status": "draft"
}
```

For updates and Trash, copy the response `ETag` into `If-Match` or send the numeric `plinth_version` in the JSON body. A stale tag returns 412. A stale working version or conflicting save returns 409. Reload and reconcile changes before retrying. Without either guard, a client can overwrite changes completed before its request began.

- Contributors can edit their own drafts and submit them as `pending`. Authors can publish their own posts. Editors and administrators can also manage pages and change sticky status.
- Supported fields include `title`, `content`, `excerpt`, `slug`, `status`, `date` or `date_gmt`, `comment_status` and `featured_media`. Posts also accept `categories`, `tags`, `format` and `sticky`. Pages accept `parent`. Use existing numeric term or media IDs. Changing the featured image requires upload permission. Use 0 to clear it. The equivalent XML-RPC field is `post_thumbnail`.
- For text fields send a string or an object with `raw`. Use simple article HTML and existing local media. Replacing a complex, locked or shared body can return 409. Use the visual editor for that layout. Passwords, byline reassignment, arbitrary metadata and theme changes are unsupported.
- Explicit `publish`, `private` and `future` statuses release the entry. For a schedule supply a future date, for example `date_gmt` of `2030-04-16T14:00:00`. Local dates use the site time zone. Moving a live entry to `draft` or `pending` takes it offline. Without a status, edits to an unchanged live copy update the release. An existing unpublished change keeps the edit in the draft.

## Manage categories and tags

Enable **Allow clients to edit categories and tags with the WordPress REST API** (`wpRestTerms`) to work with the draft term library using the same application credentials. This setting works independently of post editing (`wpRestEditing`). Editors and administrators can change terms. Writers including authors and contributors can look up IDs for assignment. Subscribers have no edit access.

| Request under `/wp-json/wp/v2/` | Behavior |
| --- | --- |
| `GET categories?context=edit` or `GET tags/42?context=edit` | Includes unused terms. Counts and the `post` filter cover non-trashed posts the caller can edit. Use the public collection filters, pagination and `_fields`. |
| `POST categories` or `POST tags` | Send a required `name` and optional `slug` and `description`. A new term returns 201, a numeric ID and a `Location` header. Categories also accept a numeric `parent` ID. |
| `POST`, `PUT` or `PATCH` on `categories/42` or `tags/42` | Send changed fields only. A category parent of 0 removes the parent. An explicit slug change keeps the ID and updates assignments. Only administrators can rename the default category's slug. |
| `DELETE tags/42?force=true` or `DELETE categories/42?force=true` | [Terms have no Trash](https://developer.wordpress.org/reference/classes/wp_rest_terms_controller/delete_item/). Unassign the term, move child categories and change the default category first if applicable. The response includes `deleted` and `previous`. Recreating the same slug gives it a new ID. |

Term changes save to the working draft. Publish the site to update public names, links and assignments. Public reads still include only terms used by public entries and their ancestors. To avoid overwriting another edit, use the latest draft `ETag` as `If-Match` or send `plinth_version` with the change. A DELETE without a body can also include the version in its query string. Custom taxonomies and arbitrary term metadata have no REST editing route.

## Publication and limits

- The reader uses the current release. Drafts, pending reviews, Trash, private entries, password-protected entries and future publications stay out of collection results, search, counts and single reads. Live moderation changes apply immediately.
- Public IDs share the [XML-RPC](xmlrpc.md) mapping. Plinth reserves them during publication, comment approval or the first upgrade of an existing database. Public queries never create identifiers. A REST or XML-RPC draft term rename leaves the published term and its ID intact until release. Refresh IDs after a dashboard slug change or import.
- Entry bodies use sanitized public HTML. Templates, navigation, scripts, executable plugin blocks and interactive controls are omitted. Use the canonical page for the complete visual layout. Treat plain strings such as names and descriptions as text.
- `context=view` is the default. `context=embed` omits full entry bodies. Only posts, pages, categories and tags offer authenticated editing. Errors contain `code`, `message` and `data.status`. This subset does not implement a full writable schema, arbitrary metadata, JSONP or every WordPress query argument.
