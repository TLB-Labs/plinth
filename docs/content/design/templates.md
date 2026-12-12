# Design a site template

**Site templates** controls how Plinth presents content when it renders a site. **Patterns → Templates** in the builder copies a starting arrangement into a page. Editing that copy changes only that page unless it contains a synced pattern.

![The Site templates browser and its layout previews](../images/templates.jpg)

## Browse designs

Open **Site templates** in the dashboard. **Grid view** shows the top of each draft design in the current theme. Choose a saved thumbnail or title to open the editor. Under **Available layouts**, choose a design to start a new template. Browsing these examples leaves the site unchanged.

Search by template name or location, such as “Posts” or “Search results”. Filter to saved, active, inactive or available designs. **Needs attention** finds templates with a missing or repeated required block. Open the design and keep exactly one visible copy of the block named in the warning. **List view** keeps the same actions without loading thumbnails. The browser tab remembers your view when session storage is available.

Individual layouts show how many entries use them. Their thumbnails use an assigned entry when available, then a matching example. Previews load near the viewport and are static. Scripts, external players and operator-installed plugin code stay off. Use **Preview** in the editor to check the full page and its interactive blocks.

Choose [**Patterns and parts**](patterns.md#manage-and-publish) to browse reusable sections, headers and footers. Choose a linked copy count to open a specific instance in an entry or site template.

## Individual pages and posts

1. Open **Site templates** on the dashboard and choose **Posts**, **Pages**, **Front page**, a custom content type or **Individual entries**. Give the design a name.
2. Choose an example from **Preview with**. The locked **Entry content** block displays the example’s body. Add elements before or after it. The content stays on the original entry. Changes in the design apply wherever it is assigned.
3. A single-entry template needs exactly one visible **Entry content** block. The editor can save an incomplete template as a draft. Publish validates the design before replacing the live release.
4. Use **Preview** on an entry to check the whole result. **Publish site** applies the template. The ordinary editor keeps the entry's blocks directly editable.

The new template copies the front page’s header and footer when present. Use [**Share header site-wide** or **Share footer site-wide**](patterns.md#share-headers-and-footers) to link those parts across entries and full-page templates. When a template wraps an entry, the template’s header and footer replace the entry’s own outer header and footer.

In an entry’s settings, **Site layout** can pick a named individual template, use the entry alone or select the automatic hierarchy. An explicit active template wins, followed by the front page template on the home page, then the type-specific default. Without an active match the entry renders as designed. Deactivating or deleting a template keeps the entry content.

For a post, a format template such as **Quote posts** takes precedence over **Posts**. An explicit individual assignment still wins. A separate **Post format archives** design controls collection pages. Operator themes can style an individual post using a selector such as `.site[data-format="quote"]`.

## Archives, search and missing pages

**All archives** covers post collections. Category, tag, date, author and custom-type archive templates override it for their respective collections. Search and 404 pages have independent designs. Default layouts remain available whenever the relevant template is absent or inactive.

A collection template needs one visible **Query results** block. Its title, description, result count, results and pagination use the visitor’s current collection or search. Search escapes the submitted query. A missing URL keeps its HTTP 404 status with a custom design.

## Query cards

Use **Site templates → Query card** to design each result. Include a linked title or **Entry link** to let visitors open it. Post details, dates, author, featured image, excerpt and custom fields resolve against each item. Plotting a second post list inside a card would make the template recursive, so those controls are excluded.

On a **Post list** or **Query results** block choose **Content → Result design → Layout** and select the card. Set one to four columns. Smaller screens reduce the count automatically.

Post lists can filter by content type, category, tag and author, skip entries, exclude the current entry, change sorting, set a limit, and use **Load more** or previous/next navigation. List pagination progressively reveals the rendered items in the browser. Archive pagination uses separate published URLs. Choose a sensible limit for large lists.

Template revisions appear in the builder's **History** panel. Administrators can restore an earlier design to the draft. Site-wide releases retain the full set of designs.
