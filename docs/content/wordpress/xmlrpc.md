# Publish from a desktop client

Plinth accepts a subset of the [WordPress XML-RPC post API](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_getposts/) and older publishing calls. This is optional. It uses existing Plinth accounts, editable blocks, revisions and per-entry publication. It does not install WordPress.

## Connect a client

1. Create the owner and any writer accounts in **People**. On a hosted site, finish [HTTPS setup](../operations/hosting.md) first.
2. As an administrator, enable **Settings → Writing → Allow publishing clients to use XML-RPC**. Save changes and publish the site. The setting takes effect with the site release. Turn it off and publish again to disable the endpoint.
3. As the writer, open **My profile → New application password**. Create a separate credential for each client. Keep it private. Use your account email as the username, and the new application password as the password. Interactive passwords and browser cookies do not grant access.
4. Enter the endpoint shown in Settings, ending in `/xmlrpc.php`. Use blog ID `1` for this site. Each network site has its own address, setting and accounts. Enter the endpoint manually if the client expects automatic discovery.
5. Create a test draft, check it in the visual editor, then publish. Revoke the client under **My profile** to end its access to both XML-RPC and REST.

The [XML-RPC protocol](https://xmlrpc.com/spec.md) sends the credential inside the request body. Use only loopback or HTTPS. Disable request body logging in proxies and debugging tools. Keep credentials out of URLs, screenshots and shared scripts. This follows the [WordPress application password model](https://developer.wordpress.org/advanced-administration/security/application-passwords/).

## What clients can do

Call `system.listMethods` for discovery. Other calls require an account with editing access. The server cannot read one site’s account on another site.

| Client calls | Behavior |
| --- | --- |
| `wp.getUsersBlogs`, `blogger.getUsersBlogs` | Returns this site and endpoint. |
| `wp.getProfile`, `wp.getOptions` | Returns the current writer’s profile or selected read-only site options. |
| `wp.getPosts`, `wp.getPost` | Reads editable posts and pages in the working site. Supports field selection, title search, status and type filters, sorting and pagination. The default is 10 entries and the maximum is 100. |
| `wp.newPost`, `wp.editPost`, `wp.deletePost` | Creates an entry, changes it or moves it to Trash. The IDs are stable positive integers for this database. |
| `wp.getPostFormats`, `wp.getPostStatusList` | Lists post formats and available statuses. |
| `wp.getTaxonomies`, `wp.getTaxonomy`, `wp.getTerms`, `wp.getTerm` | Discovers built-in and custom taxonomies and reads their terms from the working site. |
| `wp.newTerm`, `wp.editTerm`, `wp.deleteTerm` | Editors and administrators can change the draft term library. |
| `wp.getCategories`, `wp.suggestCategories`, `wp.newCategory`, `wp.deleteCategory`, `wp.getTags` | Older category and tag calls use the same term IDs and permissions. |
| `wp.getPage`, `wp.getPages`, `wp.newPage`, `wp.editPage`, `wp.deletePage` | Older page calls. Page writes require editor or administrator access. |
| `metaWeblog.getPost`, `metaWeblog.getRecentPosts`, `metaWeblog.getCategories`, `metaWeblog.newPost`, `metaWeblog.editPost`, `blogger.deletePost` | Older article calls. They share the post permissions and publication rules. |
| `wp.getComments`, `wp.getComment`, `wp.getCommentStatusList`, `wp.getCommentCount`, `wp.editComment`, `wp.deleteComment`, `wp.newComment` | [Review, moderate and reply to comments](xmlrpc-comments.md) as an editor or administrator. |
| `wp.uploadFile`, `metaWeblog.newMediaObject`, `wp.getMediaLibrary`, `wp.getMediaItem` | [Upload and read library files](xmlrpc-media.md). Uploaded file URLs are public. |

### Editing and release behavior

Use the [WordPress new post argument order](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_newpost/). Send the site ID, email, application password and a struct of fields. The [edit call](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_editpost/) takes the entry ID before that struct. Optional `plinth_version` is the working version returned by a read. Send it back to reject stale edits with fault 409. Clients that omit this field can overwrite newer values. Conflicting writes during a request are always rejected.

- The default for a new post is `draft`. Use `pending` for review. Contributors can save their own drafts and submit them. Authors can publish their own posts. Editors and administrators can also manage pages.
- Explicit `publish`, `private` and `future` statuses release that entry. Supply `post_date_gmt` as an XML-RPC date for a schedule. `post_date` uses the site time zone. Other site settings stay in the draft. Moving a live entry to draft, review or Trash takes it offline.
- Without a status, editing a live entry updates the release if its working copy matched the release. An existing unpublished change keeps the edit in the draft. A MetaWeblog publish flag or status is an explicit publication decision.
- Set title, excerpt, slug, parent page, post format, comment status or sticky state as permitted. Assign existing terms to posts and pages with `terms` by ID or `terms_names` by exact, unambiguous name. Use the taxonomy name as the key and an array as the value. Each taxonomy must be attached to the entry type. For date, category and slug changes, ordinary permalink and redirect behavior applies.
- Paragraphs, headings, lists, quotes, code, separators, local images, More and page breaks become native blocks. The server reads back supported content as WordPress block markup. It keeps the outer layout and dynamic title when updating a simple article. Review complex formatting in the builder. A body replacement on a complex design, including a shared or bound section, can return 409. Open it in the visual editor.

### Managing terms

Use [taxonomy discovery](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_gettaxonomies/) to find `category`, `post_tag` and any custom taxonomy slugs. Read `object_type` for attached content types and `hierarchical` for parent support. Administrators manage taxonomy definitions in the dashboard. The publishing bridge edits posts and pages.

After the usual site ID, email and application password, use these arguments.

- `wp.getTerms` takes the taxonomy name and an optional filter struct. Use `search`, `hide_empty`, `offset`, `number` (1–100, default 100), `orderby` (name, slug, count or ID) and `order` (asc or desc). Counts include non-trashed entries visible to the writer in the working site. `wp.getTerm` takes the taxonomy name and term ID.
- [Create a term](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_newterm/) with a struct containing `taxonomy`, `name` and optionally `slug`, `description` or `parent`. The result is a numeric ID encoded as a string. [Edit a term](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_editterm/) with its ID followed by a struct containing `taxonomy` and the changed fields. Use a parent ID from the same taxonomy or `0` for no parent. Older clients can use [wp.newCategory](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_newcategory/) with `parent_id` and no taxonomy field.
- [Delete a term](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_deleteterm/) with the taxonomy name and ID. For `wp.deleteCategory`, send just the ID. First remove assignments, including those in Trash, and move any child terms. Choose another default category before deleting the default. Only an administrator can change the default category’s slug.
- Send `plinth_version` from a recent term or taxonomy read in the create or edit struct, or in a final optional struct on deletion. A stale version returns fault 409. Refresh and review the latest draft before retrying.

Term writes save a draft. Review changes before the next release. Publishing an individual entry as an editor or administrator can also release the working term library. An XML-RPC slug edit keeps the term ID, updates assignments, descendants and query filters, and relinks affected entry URLs. IDs survive restarts. Dashboard saves identify terms by slug, so a dashboard slug change gives the renamed term a fresh ID. Refresh cached IDs after a dashboard rename, removal or site import.

## Protocol limits

Send UTF-8 XML by POST with `text/xml` or `application/xml` from a publishing client. Requests with browser Origin or Fetch Metadata site headers are refused. XML requests are limited to 2 MiB, or 12 MiB for base64 uploads. Decoded files are limited to 8 MiB. Post content uses the [WordPress importer](transfer.md) and its size and markup restrictions. Responses are limited to 8 MiB. Ask for fewer fields or posts if needed.

The parser rejects document types, custom entities, processing instructions, duplicate struct members and excessive nesting. The server handles one method per request. The publishing endpoint does not support multicall, remote media downloads or Pingback verification. [Pingbacks](../publishing/discussion.md#pingbacks-between-approved-blogs) use a separate endpoint and publication settings. Older clients can require other methods or field shapes. Use [native REST](../developers/api.md) for complete editable block trees and revisions.
