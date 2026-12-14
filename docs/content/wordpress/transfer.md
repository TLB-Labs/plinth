# Content transfer

Administrators can open **Tools** at `/admin/tools` to download or import the current draft. Keep exports private. They include unpublished, private and protected content.

1. Download a Plinth JSON copy before replacing content.
2. Choose a UTF-8 JSON or WXR file up to 34 MiB and select the import mode.
3. Preview the counts, entries and privacy warnings. For WordPress XML, open **WordPress import options** to change mappings and select **Update preview**. Optionally [match and upload originals](#local-wordpress-originals). Review the refreshed preview, check the confirmation box and apply the import.
4. Review the saved draft, links, media, dates, authors and visibility in the editor. Publish separately when ready.

**Merge** keeps the current settings. WordPress XML supports merge only. Resolve any [WordPress import conflicts](#wordpress-import-conflicts) before uploading originals. **Replace** accepts Plinth JSON only and replaces the entire draft including settings. Neither mode changes the published release. If the draft changes, preview the file again.

## Plinth JSON

The export carries the site's draft, including editable blocks, settings, terms and media references. It excludes uploaded binaries, accounts, passwords, release history and revisions. Use the same installed themes and plugins at the destination. Restore referenced uploads separately.

**Merge** keeps an existing entry with the same Plinth ID. Otherwise it checks the slug under the matching destination parent. For example, having `/about/team` still lets you merge `/careers/team` and its children. If `/careers/team` already exists, new pages beneath it join that branch. Top-level pages, posts and custom entries share one set of slugs.

Native merges add missing terms, content types, field names and compatible taxonomy definitions. Shared taxonomies keep the destination’s labels and existing terms. Matching hierarchies gain missing terms and content type associations. If one definition is flat and the other hierarchical, the preview lists the conflict and imported entries lose those assignments.

**Replace** keeps imported [cookie categories and services](../admin/consent.md) as editable content, removes the imported Tag Manager container ID and switches consent and [page counts](../admin/page-counts.md) off in the draft. Review the policy, settings and tags before publishing. The JSON file does not carry page totals or individual visitors’ choices.

Entries whose author is missing become drafts assigned to the importer. The public homepage must remain available, so it is reassigned without becoming a draft. If a password reference cannot be resolved, the entry becomes a private draft. Set a new password before making it available.

## WordPress WXR

Import accepts WXR 1.x. It never fetches files, runs shortcodes, creates users or publishes a release. It rejects XML document types and custom entity declarations. Each content body is limited to 1 MiB and each file to 10,000 items. The resulting draft must fit the 32 MiB site limit.

### WordPress import conflicts

Plinth keeps a previously imported entry when the export’s site address and positive WordPress ID identify it uniquely, even after a slug change. A slug alone cannot establish that match. Unsupported types, unselected custom types and auto-drafts are skipped.

Plinth requires a unique slug across all entries. WordPress can use `team` for both `/services/team/` and `/careers/team/`, or `news` for both a page and a post. Either case blocks the whole merge. A slug already taken in the draft, a reserved slug, a repeated WordPress ID or a repeated source URL can also block it.

**WordPress import blocked** lists conflicts separately from the first 20 entries. Check the source titles, IDs and paths, affected children, content links and menu links. Give conflicting entries distinct slugs in a copy of the source site, check their links and export again. If a custom type is unnecessary, skip it and choose **Update preview**. A blocked import saves no draft, menus or comments and offers no uploads. Files already uploaded remain in **Media** with public URLs.

### What transfers

- Posts and pages retain ordinary statuses, post formats, dates, excerpts, sticky flags, categories, tags and parent pages when available. Passwords are discarded and passworded entries become private drafts. Private and trashed entries do not add taxonomy terms to public archives.
- Recognized source links and numeric post links are rewritten to Plinth paths, including links to previously imported entries and simple HTML anchors. Check unresolved links, redirects and references to skipped content.
- Headings, paragraphs, quotes, preformatted text, inline formatting and links become editable blocks. Subscript and superscript retain their formatting. Links can retain a new-tab target. Review plugin markup and unrecognized shortcodes separately.

### Block layouts

The importer reads [WordPress block delimiters and saved HTML](https://developer.wordpress.org/block-editor/getting-started/fundamentals/markup-representation-block/) together. A group, row, column set, column, button row or cover becomes an editable section. Column grids stack on phones. Equal widths and common 2:1, 1:2 and 1:2:1 proportions are supported. [Covers](../editor/photos.md#section-covers) keep editable text, full height or a pixel minimum height, overlay strength and the focal point when provided. A cover can use the entry’s featured image, a matched image or a matched video with its poster. Missing files are omitted. Theme CSS and scripts are never installed.

**Reusable blocks and patterns.** Include the `wp_block` items in the same WXR file as their [WordPress block references](https://developer.wordpress.org/reference/functions/render_block_core_block/). Preview lists new patterns, linked instances, editable copies and omissions. You can import a pattern library on its own. Published, unprotected definitions with unique IDs become patterns in the draft. Multiple top-level blocks are grouped in a section. Review the designs in **Patterns** before publishing.

Ordinary references stay synced. Nested references become editable copies inside the outer design. WordPress [unsynced or partially synced patterns](https://developer.wordpress.org/reference/functions/wp_create_initial_post_meta/) become unsynced designs. A reference with custom content overrides is omitted, as are unavailable definitions and circular references. Preview stops above eight pattern levels, 10,000 expanded copies or 8 MiB of expanded copies.

Reimport matches patterns by source site and WordPress ID. If the export lacks a site URL, a fingerprint of the definition takes its place. Existing designs remain unchanged. New references link only when the supplied definition converts to the same synced design. Otherwise they use a separate editable copy of the imported content. WXR export writes the content of each instance. Use Plinth JSON with **Replace draft** to carry the complete library and its sync relationships between Plinth sites.

Ordered and unordered lists, disclosure panels, rectangular tables, separators, spacers, More markers and page breaks become native blocks. Nested lists become indented lines. List items and table cells keep plain text. [Tables](../editor/blocks.md#tables) keep column headings, a single final footer row, fixed layouts and the first supported alignment in each column. Irregular tables become paragraphs. A disclosure panel has a plain summary and one rich-text body. Check merged cells, complex nesting, separator styles and links in table cells separately.

Recognized styles include pixel font size, weight, letter spacing, unitless line height, alignment, six-digit hex colors, pixel padding, margins and gaps. Simple element IDs become anchors. Supported core blocks retain short, valid custom CSS class names from the block settings or saved wrapper. Plinth omits generated WordPress layout, alignment, size and style classes. Check for matching styles on the destination. Theme presets, arbitrary CSS, responsive overrides and unsupported units do not transfer. Unknown blocks retain readable saved content where possible. Dynamic blocks without saved HTML may be empty. The preview flags unrecognized blocks and malformed or oversized settings. Block settings are limited to 32 KiB per comment.

### Import options

**Authors.** By default the importing administrator owns each entry. The original public byline is stored in the editable `wordpress_author` field. Missing names and email-like names receive numbered labels. Choose an existing writer to change ownership and display the assigned author. Review permissions before assigning confidential drafts.

**Content types and fields.** Custom types are skipped by default. Create a type from its source name or map it to an existing type, posts or pages. Only selected plain text custom fields are copied. Underscore-prefixed, credential-like, structured or invalid values are skipped and only the first accepted value per key is kept. Entries with selected fields or mapped custom types stay in draft. Review values before publication, as field names alone cannot establish sensitivity.

**Taxonomies.** Create a native taxonomy to preserve assigned terms, descriptions and ancestors. The importer infers hierarchy from parent links and attaches a new taxonomy to the imported content types. Alternatively, map to an existing taxonomy, which keeps its own terms and accepts assignments only on attached types. Flat destinations omit parent links. Converting to regular tags or categories prefixes slugs with the original taxonomy name. Unselected custom taxonomies are skipped.

**Existing media.** Exact active library paths can be reused automatically. To match moved files, enable unique filename matching and check the listed files before accepting. Ambiguous filenames and Trash are excluded. The importer uses attachment IDs, alternative text and captions for featured images, figures and galleries, including classic gallery ID lists. [Galleries](../editor/photos.md#feature-a-photo-in-the-grid) retain supported grid or row layouts, pixel gaps and cropping. Fixed grids can keep the size of each tile. Local audio and video can retain captions, preload, loop and mute settings. Video can also keep a matched poster and inline playback. Local PDF links preserve the download choice. Unmatched media may remain as links or be omitted. Reusing a library file leaves its metadata unchanged.

**Comments.** Opt in to import regular approved or pending comments on newly imported public WordPress posts or pages. All go to the moderation queue as **Guest** with no original account, author name, email, IP address or website metadata. The plain text can still contain personal information. Review it before approving. Plinth preserves nested replies up to ten levels. Replies beyond that limit or with missing or cyclic parents become top-level comments. Spam, pingbacks, invalid dates without a fallback and empty or overlong bodies can be skipped. The draft and comment inserts commit together. The queue is separate from draft history, so a later draft replacement does not undo moderation records.

### Navigation menus

In **Tools**, preview the WXR file, open **WordPress import options**, select **Import inactive menus** and choose **Update preview**. Review new menu names, eligible links, linked navigation blocks and omissions. Confirmation creates draft menus in **Navigation**. The primary menu and existing menus stay unchanged. A matching name is skipped. Classic menus take precedence over same-name block menus in the file.

The importer reads [classic menu items](https://developer.wordpress.org/reference/functions/wp_update_nav_menu_item/) and published, unprotected [WordPress navigation records](https://make.wordpress.org/core/2022/01/07/the-new-navigation-block/) with unique IDs. It preserves sibling order, up to six levels, labels, descriptions, title attributes, new-tab targets and valid link relationships. Page and post links use the matched destination entry. Categories and tags must be assigned to public entries in the transfer. For custom archives, include the custom taxonomy on export and map it on import.

Block menus support Home, [Navigation Link](https://developer.wordpress.org/block-editor/reference-guides/core-blocks/core-blocks-design/core-block-navigation-link/) and [Submenu](https://developer.wordpress.org/block-editor/reference-guides/core-blocks/core-blocks-design/core-block-navigation-submenu/) blocks. When a submenu only supplies a label, its eligible children move up one level in place. The six-level limit still applies to the original tree. A hidden or unsafe parent excludes its entire branch.

Navigation blocks in newly imported entries can reference new menus from the same file by numeric WordPress ID. These menus can appear on those entries when published. Missing references never fall back to a local menu. WordPress’s always and never overlay settings map to always and never collapsing the menu. Other navigation blocks use the phone breakpoint.

- Draft, private, protected, scheduled, trashed and skipped destinations are excluded. Importing a menu after its entries were already imported can therefore omit those entry links. Include menus and content together.
- Links to other sites can use HTTP or HTTPS. Plinth checks the URL format without contacting the destination. Local links must match a transferred entry or archive, the home or search route, or a fragment. Links containing credentials or sensitive query keys, email and phone links, duplicate siblings, malformed parent relationships and children of omitted links are skipped.
- Theme menu locations, inline fallback menus, navigation inside reusable patterns, arbitrary breakpoints, dynamic page lists, search forms and other unsupported navigation blocks do not transfer. Preview counts skipped records, items and references separately.
- Each block menu can contain up to 1 MiB of markup. Import at most 10,000 menu items per file. The total number of items repeated through entry navigation references is also limited to 10,000.

### Local WordPress originals

1. Preview the XML and finish choosing the entry types and mappings. **Local WordPress originals** appears for missing, supported attachments referenced by entries that will be imported. It excludes suggestions from private, passworded and trashed entries. Skipped entries, unreferenced attachments, unsupported formats and URLs without a matching attachment record produce no suggestions.
2. Choose the source site's **Uploads folder**, usually `wp-content/uploads`, or select **Individual files**. The browser compares paths locally without sending a directory listing. Plinth prefers the WordPress `_wp_attached_file` path, falling back to the attachment URL path. A folder distinguishes `2023/03/photo.jpg` from `2024/05/photo.jpg`. Individual files require a unique name on each side. Choose originals, not generated thumbnail sizes. If your browser lacks folder selection, individual files still work.
3. Review the path pairs and expand **Metadata** before checking any files. **Upload selected originals** immediately creates library items with **public URLs**, even if you never import or publish the draft. Upload only material you can share publicly. File bytes can include embedded personal information. Titles, image alt text, captions and descriptions are copied as plain text within the [media library](../publishing/media.md) limits. The server checks file signatures and rejects unsupported content.
4. Files are processed one at a time, up to 50 per batch. **Stop after this file** leaves completed uploads in place. A successful upload is matched by WordPress attachment ID to the new Plinth URL. Review the refreshed preview and upload another batch if needed. **Import into draft** is a separate confirmation. It does not upload files or change the live release.

Keep this Tools screen open. The selected files and ID mappings are held in this browser view until the export file or mode changes, you leave the screen or the draft import succeeds. Retry a failed metadata save here to reuse the uploaded file. If an upload response was lost, check **Media** before retrying because the server may have saved it. After a reload, existing unique filenames can be matched again through import options. For duplicate filenames, check the uploaded originals before starting over. Cancelling does not remove files from Media.

### Export choices

**Download XML** exports all draft-site posts and pages with portable HTML, category and tag assignments, and author display names. Protected content becomes draft text without a password. **WordPress export options** lets you choose all types or one type, an assigned author, a category including descendants, a working status and inclusive dates in the site timezone. Entries without dates are omitted when filtering by date. Check the counts before downloading selected XML. Changes to the site between preview and download can change those counts.

- **Media** includes active library items referenced by the selection. Attachment records carry absolute URLs, titles, descriptions, captions and alternative text. Featured images point to those records. The receiving site needs access to the originals. Missing and trashed files are skipped. Plinth never fetches them automatically.
- **Taxonomies** adds custom term assignments and the selected terms’ ancestors and descriptions. Register custom types and taxonomies on a WordPress destination first.
- **Classic menus** exports eligible links from saved menus as classic menu items. WordPress block-theme navigation objects are import-only. [Check the navigation rules](#navigation-menus) before filtering entries.
- **Comments** includes approved, non-erased comments on entries with public discussion enabled in both draft and release. Every ancestor of a reply must also be approved and non-erased. Authors become Guest. Account identifiers, emails and IP addresses are omitted.
- **Custom fields** includes only selected plain text values. Structured, private and credential-like fields are skipped. Check the text of entries, files, fields and comments before sharing. Automatic filtering cannot identify every personal detail.

The exporter writes WordPress core block markup for headings, paragraphs, groups, simple column grids, buttons, lists, details, tables, separators, spacers, code, images and page or excerpt boundaries. Simple text typography, spacing, anchors and custom CSS classes can travel with those blocks. Tabs and accordions become open disclosure panels. Featured-image covers stay linked to the entry. With **Media** selected, a single image or video becomes a Cover block, and slideshows become groups with separate images. A video may also include its poster. Other inactive sources are omitted. Other supported media and embeds can use generated HTML or links. Raw author HTML is converted to supported content before export.

Review the result in the destination editor. Theme styling, custom grid spans, complex image links, dynamic blocks, plugin settings and account records do not round-trip through WXR. Use Plinth JSON to retain the original design or [a full backup](../operations/backup.md) for site recovery.
