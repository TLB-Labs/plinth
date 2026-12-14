# Writing and publishing

## Create content

Open **Pages**, **Posts** or a custom collection in the dashboard. Create an entry and choose its initial layout. Edit the title, URL, parent, excerpt, author, cover image and custom fields from entry settings. Use [SEO](seo.md) to preview search results and social links, choose the preferred URL and review structured data. The home page remains available at `/`. To change it, use **Settings → Reading**.

Posts can be sticky, categorised or tagged. Categories support parent categories. The dashboard has separate views for review, draft, scheduled, published, changed and trashed entries. Filter, sort and select entries for bulk actions. Removing a trashed entry permanently is separate from taking it offline.

For submissions from your mail system, configure [Post by email](post-by-email.md). Incoming messages enter the review queue.

In **Settings → Writing**, choose the initial category and format for new posts. The category also takes effect when the last category is removed. Choose a different default or clear it before deleting the current default category. Selecting a new default format leaves existing posts unchanged.

In **Settings**, choose **Save changes** before switching tabs or leaving the dashboard. In **Content types**, save each type or taxonomy in its dialog. If a warning appears, cancel to keep editing or confirm to discard that tab’s unsaved changes. A failed save leaves the edits in place. Correct the problem and save again before leaving.

Change **Post format** under **Details**. Choose Standard, Aside, Gallery, Link, Image, Quote, Status, Video, Audio or Chat. Add a **Post format** block to show the label and link to its archive. A **Post list** can filter by format. An archive such as `/archive/format/quote` is created when the format has a public post.

The default post URL uses the slug. **Settings → Permalinks** supports literal segments and the tokens `:year`, `:month`, `:day`, `:slug`, `:id`, `:category` and `:author`. A structure must include the slug or ID. Top-level pages, posts and custom entries share one set of slugs. Child pages can reuse a slug under different parents. Every complete URL must remain unique. Latin accents are simplified when generating a slug. Other scripts such as Arabic and Japanese are supported.

## Create two Team pages

1. In the editor, open **Pages → New page**. Enter **About** and save. Repeat for **Careers**.
2. Create a page titled **Team**, choose **About · /about** under **Parent page** and leave **URL slug** empty. Save, then repeat with **Careers · /careers** as the parent. Plinth leaves the current page and its descendants out of the parent list.
3. Create **Openings** and choose **Team · /careers/team** as its parent. In the dashboard, open **Pages** and check for `/about/team`, `/careers/team` and `/careers/team/openings`.
4. Mark the pages **Ready for publication** and publish the site when ready. To try a rename, use **Quick edit** on the `/careers/team` row and change **URL slug** to `people`. Publish again. The old Openings link now redirects to `/careers/people/openings`. The other Team page stays at `/about/team`.

To test a conflict before renaming, open **Quick edit** on the second Team and change its parent to **About · /about**. Saving names the page that already uses `/about/team`. Cancel or change the slug. If the conflict is in Trash, restore the other page first to change its address. Use lower-case letters, numbers and single hyphens. Plinth distinguishes a reserved slug such as `admin` from invalid punctuation or an existing address.

## Move or withdraw a parent

Each page has its own visibility. If you unpublish Careers, the public Team and Openings pages can still be found at `/careers/team` and `/careers/team/openings`. The word `careers` is still visible. Check the child paths shown in page settings, Trash and the publication review. To withdraw the entire branch, change the children too and review **Going offline**. To keep them public under a different address, move them first.

1. In **Pages → Trash**, select the unwanted parent and choose **Delete permanently**. If any child would be left without a parent, Plinth names it and opens **Move child pages first**.
2. Choose a new parent or **Top level** for each remaining child. Check the preview, including deeper paths. If `/team` is already taken, choose a different parent or cancel and edit the conflicting slug.
3. **Move child pages** saves the new paths to the draft. The parent stays in Trash until you select it again and confirm permanent deletion. Review the site before publishing. Earlier releases and backups keep their own copies.

## Reuse an old address

Renaming an entry in the editor updates known internal paths while retaining queries and anchors. On publication, previous public entry addresses redirect directly to the latest public URL. Redirects survive restart and preserve query parameters. They stop working while an entry is private or offline. This history belongs to the installation and is included in a full backup.

If a different page takes over `/careers/team`, the former redirect gives way to that page. Editors and administrators see **Review these addresses** before publishing. Check **Links to check** for page paths and names of affected menus, patterns or templates. Follow each link and decide which page it should reach. Links in external sites, custom HTML or third-party code may need a separate check. A [menu entry](../design/navigation.md#add-and-arrange-links) follows the original page. A fixed custom link goes to whichever page owns the address.

## Home and posts pages

In **Settings → Reading**, choose **Your latest posts** to use the home address as a paginated journal. Choose **A static page** to use a design of your own. Under **Front page**, choose a public page marked **Ready for publication** with no future date. Saving gives that page the address `/` and assigns the old home page a slug based on its title. You can assign a separate public page to show posts. The assigned page keeps its original design in the draft. Switching back restores that design. **Preview** shows what readers will see.

The **Posts page** design under **Site templates** controls both kinds of post index. It falls back to the general archive template or the default listing. Use **Entries per archive page** to choose the page size. Publish the site to release the change.

## Custom taxonomies

Under **Settings → Content types**, create a taxonomy such as **Location**. Choose the types it applies to and whether terms may have parents. Open **Terms** to create Scotland, then Edinburgh with Scotland as its parent. On a page or post, select Edinburgh under **Details**.

Filter the dashboard or a **Post list** by Scotland to include Edinburgh. On the public site the parent archive includes public entries assigned to any descendant. **Entry terms**, **Terms list** and **Tag cloud** also support custom taxonomies. Each taxonomy can have its own archive design under **Site templates**. Administrators control definitions. Editors can manage terms, and writers can select terms when editing entries.

## Preview without publishing

Choose **Preview** to see the design with its assigned template. Switch [device sizes or drag the edges](../editor/responsive.md#test-any-width). Once the draft has saved, select **Preview in a new tab**. There is also a **Preview draft** link in the entry list's actions menu. A preview uses the most recent server draft when you open or refresh it. The tab title starts with “Preview”.

Only people who can edit the entry can open its preview address. Templates require administrator access. A link grants no additional permission. Before owner setup, anyone with access to the loopback site can use the local administrator account.

Article and posts-index pagination stay in preview. Other links and search go to the published site. Query blocks draw from ready public entries visible to the editor. Writers with limited access see the released versions of other people's entries. Discussion blocks show examples and cannot submit live replies. Uploaded files still have public addresses.

## Visibility and releases

- The editor autosaves to the working draft. A draft save leaves the published snapshot in place.
- Mark content **Draft** or **In review** to hold it back. An author can publish their own posts after the initial site release. A contributor submits a public draft for review.
- Start with **Publish site**. [Review the whole release](#review-a-site-release) before confirming. It includes ready entries, site-wide settings, templates, active plugins and the current design. Entries marked draft, in review or trashed cease to appear in that release.
- **Publish page** or **Publish post** marks the entry ready and updates it in the existing release. For editors and administrators this also releases the current categories, tags and terms for previously published taxonomies. Unrelated page drafts and design changes stay out. A new content type or a block from a newly installed package can require a site release first.
- A future **Publish date** uses the site time zone. Set the status to **Ready for publication** and choose **Publish site**, or choose **Schedule** for a single entry after the first release. Check the time and named zone in the confirmation and in the **Scheduled** list. Plinth serves the released copy when its time arrives and updates indexes together. Later unsent edits remain drafts.
- **Private** uses signed-in role checks. **Password protected** requires a page password. Neither appears in public lists, the sitemap, REST listings or search. Protecting a page does not restrict direct access to its uploaded media. Media URLs are public.
- **History** keeps page revisions and site releases. Administrators can also [recover a saved draft](revisions.md#recover-a-saved-draft) after a whole-draft replacement. Review again before publishing. Site rollback does not change account records, moderation or files.

For a protected page in v0.2.1 and later, Plinth allows up to ten failed or pending checks per [source network](../operations/hosting.md#visitor-addresses-behind-a-proxy) and 20 across all visitors for that password in one minute. From v0.6.0, IPv6 addresses on a /64 share the same allowance. The last four attempts for a password are reserved for networks with no current attempts against it. Other page passwords and sign-in have independent limits. A successful unlock sets a site cookie for up to 24 hours. Restarting Plinth clears those passes.

## Review a site release

In the builder, choose **Publish**. From the dashboard, choose **Publish site**. Wait for **Site changes**. Plinth compares the proposed site with the last committed release, including work saved by other people. The ready count includes scheduled and restricted entries. Check each section that appears.

1. Start with **Becoming public now** and **Becoming public later**. Read the titles, addresses and previous access. A restored post can reappear after someone made it private, protected it with a password, moved it to Trash or removed it entirely. For scheduled posts, check the time and the named site time zone.
2. Review **Going offline**, **Restricted access** and **Updates to published entries**. If **Review these addresses** appears, check [children of withdrawn pages](#move-or-withdraw-a-parent) and [reused addresses](#reuse-an-old-address). A page can still be linked from another page or a menu.
3. Check **Shared changes** and **Site templates**. A change to the theme, navigation, settings or a shared template can affect pages whose text you left alone. Open the relevant settings or [compare releases](revisions.md#compare-whole-site-releases) for the detail.
4. If something is unexpected, close the dialog, correct the draft and check again. To release just one entry after the first site release, choose **Publish page** or **Publish post** instead. To release everything listed, choose **Publish site**. Check the affected addresses, search and feeds as a signed-out visitor.

The review expires after 15 minutes or at the next scheduled transition, whichever comes first. Changes to the saved draft or publication also require a fresh review. An expired review cannot publish. Reload if prompted, then read the new changes before confirming. A [failed withdrawal](../operations/hosting.md#contain-a-failed-withdrawal) can leave the previous version visible.

## Long-form writing

Insert **Classic editor** for a single visual writing area. **Custom HTML** and Classic blocks both support source editing. Use **Open visual editor**, select a range, and format it. The output accepts structural HTML, inline formatting, tables, local images and checked links. Scripts, forms, styles, remote image loads and embedded documents are excluded. A saved visual edit normalises the source. **Convert to blocks** extracts supported structures and can lose other markup. Undo restores the original block.

**More** ends the automatically generated excerpt. An explicit excerpt or description takes precedence. **Page break** creates ordered parts, with previous and next links. For example the second part of `/essay` is `/essay/page/2`. The header, footer, assigned template and access policy continue across parts.

A **Shortcode** block takes one expression. Built-ins include `[site-title]`, `[site-tagline]`, `[page-title]`, `[author]`, `[excerpt]`, `[search]`, `[posts count="3" excerpts="yes"]`, `[audio src="/uploads/example.mp3"]`, `[video src="/uploads/example.mp4"]` and `[gallery src="/images/coast.webp,/images/interior.webp"]`. Plugins can supply additional shortcodes. Unrecognised codes are marked in the editor and omitted from the public site.

## Reader routes

| URL | Content |
| --- | --- |
| `/archive`, `/archive/2026`, `/archive/2026/12` | All posts, a year or a month |
| `/category/{slug}`, `/tag/{slug}`, `/author/{id}` | Filtered collections |
| `/type/{slug}` | Custom type archive |
| `/taxonomy/{taxonomy}/{term}` | Custom term and its descendants |
| `/search?q=studio` | Search released public content, with title matches first. Add `&type=post`, `&type=page` or a [custom type filter](../design/templates.md#search-one-kind-of-content). |
| `/feed.xml`, `/feed` | RSS for posts |
| `/feed/atom`, `/feed/rss2`, `/feed/rss`, `/feed/rdf` | Atom, RSS 2.0, RSS 0.92 and RDF |
| `/category/{slug}/feed`, `/tag/{slug}/feed/atom` | Feeds for individual archives |
| `/random`, `/?random`, `/category/{slug}/random` | Temporary redirect to a random public entry |
| `/feed/comments` | Approved comments, optionally filtered by `?pageId={id}` |
| `/sitemap.xml`, `/robots.txt` | [Crawler discovery and preferences](seo.md#control-indexing-and-links) |
| `/api/v1` | REST API discovery |

Use **Settings → Permalinks** to change the random URL base or disable this feature. Search, feeds and individual pages retain their own behavior. An empty random selection returns 404. You can also filter with `?random&tag=ideas`, `?random&category_name=studio`, `?random&author=local` or `?random&post_type=project`.

Legacy `/?s=term` searches redirect to Plinth search. Older sites may have numeric IDs on existing entries. Links such as `/?p=42` and `/?page_id=42` still resolve when exactly one public entry matches and the ID is unambiguous.
