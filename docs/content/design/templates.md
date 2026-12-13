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

### Search one kind of content

Add a **Search** block to a page. Under **Content → Search → Content type**, choose **Pages**, **Posts** or a custom type. For example, select **Recipes** and set the placeholder to “Search recipes”. The form submits to `/search?q=pasta&type=recipe` when a visitor searches for “pasta”. The type stays selected through pagination and a new search from the results page.

Use **All content** for a general search. A Search block in the results template follows the visitor’s filter unless you assign it a specific type. Plinth lists exact title matches first, followed by titles containing all the search words, then entries that match elsewhere. Only public entries appear.

## Query cards

Use **Site templates → Query card** to design each result. Include a linked title or **Entry link** to let visitors open it. Post details, dates, author, featured image, excerpt and custom fields resolve against each item. Plotting a second post list inside a card would make the template recursive, so those controls are excluded.

On a **Post list** or **Query results** block choose **Content → Result design → Layout** and select the card. Set one to four columns. Smaller screens reduce the count automatically.

Post lists can filter by content type, category, tag and author, skip entries, exclude the current entry, change sorting and set a limit. **Load more**, **Previous and next**, **Tabs** and **Carousel** reveal the rendered items in the browser. Archive pagination uses separate published URLs. Choose a sensible limit for large lists.

Template revisions appear in the builder's **History** panel. Administrators can restore an earlier design to the draft. Site-wide releases retain the full set of designs.

## Filter a post list

For a journal with a small back catalogue, visitors can narrow the stories without leaving the page. If you installed v0.1.1, [run Plinth from source](../start/quickstart.md#work-on-plinth-itself) to follow these steps.

1. Select **Post list**. Under **Content → Query**, choose the entries to include and set **Limit** high enough to cover them. Review **Skip** and **Skip current entry** in **Pagination**.
2. Set **Visitor filters** to **Search and sort** for a title search and an order menu. Choose **Categories**, **Tags** or a taxonomy attached to the selected content type to add a term menu. Only terms used in this list appear. Choosing a parent includes entries in its child terms.
3. Use the standard list or a query card. Pick **No pagination**, **Previous and next** or **Load more**. Switching to **Tabs** or **Carousel** hides these filters until you change navigation back.
4. In **Preview**, search for part of a title and sort by date or title. Try a term, an empty result and **Reset**. Changing a filter starts on the first page. Reset restores your original order.

The browser works with the public entries already rendered in that list. It sends no search words to the server and saves no choices. Without JavaScript, readers get the full selected list with its links. For a large archive or a whole-site search, use a **Search** block and paginated results.

## Build tabs from entries

If you installed v0.1.1, [run Plinth from source](../start/quickstart.md#work-on-plinth-itself) to use **Tabs** or **Carousel** on a post list.

For a product selector, create a query card with a **Featured image**, **Excerpt** and a link bound to the entry permalink. Add a **Post list** to the page, select your product type under **Query** and choose the card under **Result design**. Set **Pagination → Navigation** to **Tabs**.

Each entry title becomes a tab. Its full card appears underneath. With one match, only the card appears. Keep titles short and use **Limit** and the query order to choose which tabs appear. In Preview, focus the first tab and use the arrow keys, Home or End to change panels. Edit the underlying entry and publish to update both the panel and its destination.

For a few hand-written text panels, use the **Tabs** block.

## Feature stories in a carousel

1. Give two or more posts a common tag, such as “Featured”. Fill in the featured image and excerpt for each.
2. In a **Query card**, add a featured image, a linked post title and an excerpt. For text over photography, set the card section’s cover to the entry’s featured image.
3. On the page, insert a **Post list**. In **Content → Query**, choose that tag and set **Limit** to a small number, such as four. Under **Result design**, choose the card. Set **Pagination → Navigation** to **Carousel**.
4. Open **Preview**. Each slide shows one entry, including its own headline and link. Use the arrows, swipe horizontally or focus a control and press the arrow keys, Home or End. Up to eight entries get individual slide buttons. With one result, the entry appears without controls.

Slides stay still until a visitor chooses **Play slides**. They advance every seven seconds and pause on manual navigation, when the pointer enters the carousel or when the tab becomes hidden. Edit a featured post or change which posts carry the tag and publish again to update the selection. A section’s background slideshow remains useful when only the photograph should change.
