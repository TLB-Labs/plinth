# Dynamic blocks

Use **Insert** in the visual editor, then select a block’s **Content** tab to change its options. Preview uses the working site. Publication builds these blocks into the page HTML. Visitors do not need a script, account lookup or external service to see them.

## Navigation and collections

- **Breadcrumbs** follows parent pages or links to the post or custom entry archive. Choose a separator and whether to include the current title.
- **Entry link** links to the current, previous or next public entry of the same type. Leave the label blank to use the destination title. **Post links** shows both directions together.
- **Post list** displays selected entries or cards. Add [visitor filters](templates.md#filter-a-post-list) for instant title search, term selection and sorting.
- **Post calendar** starts on the latest month with public posts or the current entry’s month. The first day follows **Settings → General → Week starts on** (Monday by default). Pick any day on a calendar to override the site setting. Existing calendars keep their explicit choices. The month heading and adjacent months link to available archives. Days with one post open it directly. Days with multiple posts open the monthly archive. Dates follow the site time zone.
- **Tag cloud** sizes terms by public post count. **Terms list** can include empty terms. **Entry terms** shows the tags or categories assigned to this entry. All three support counts. Category totals include child categories and count each post once.
- **Result count** belongs in collection and search templates. It counts the results on the displayed page, including zero for an empty search.

## Entry details and accounts

- **Author biography**, **Author name** and **Author avatar** use the public profile. Initials stand in for a missing local portrait. The author archive link appears only for authors with public posts.
- **Entry date** uses the publication or last modification date, with optional time. The site’s language, calendar date format and time zone apply.
- **Entry type label** shows **Page** or **Post** in the site language. A custom content type uses its singular label, falling back to its registered name. Add it to a query card to identify each result. **Link to entry** links the label to the current public entry.
- **Word count** and **Time to read** use the editor’s searchable entry text, including descriptions of images. Hidden blocks, headers, footers and navigation are excluded. Reading time rounds up at the selected pace of 175, 225 or 275 words per minute.
- **Sign in or account** links to sign-in or the account screen, where the member can sign out. Published pages never embed session information or sign a visitor out by following a link.
- **RSS feed** links to the site’s own `/feed.xml`. It does not import remote feeds.

## Show a custom date

Insert **Text → Date** or type `/date` on an empty line. In **Content → Date**, choose the date and time in the time zone shown above the field. The block starts at the moment you insert it. Copies and reusable patterns keep the same moment, even when the entry is updated.

**Date format** follows **Settings → General** by default. Choose a short, medium, long or full date for this block. **Include time** shows the time using the site clock format. Turn on **Link to entry** to open the public entry from the date.

Visitors see the date in the site’s time zone. Changing that zone can change the displayed day. If a clock change skips the time you enter, choose a valid time. Use **Entry date** when the date should follow publication or editing instead.

## RSS reader

Use **Insert → Collections → RSS reader** to display entries from another site. The **RSS feed** link remains available for readers who want to subscribe to your own site.

1. Open **Content → Manage feeds** as an administrator. Import a local UTF-8 RSS or Atom XML file, or enter the direct public HTTPS feed URL and choose **Fetch and use feed**. Fetching contacts the provider from this server. Only use a public URL. All writers can see and reuse the sources, including the URL. Keep credentials and private query strings out.
2. Choose 1–20 entries and either a list or a 2–4 column grid. You can add the author, publication date and a short excerpt. Narrow screens stack the entries. Each title links to its source.
3. Publish the page. Visitors receive HTML from the site's own publication cache. Rendering a page does not contact the source or download its media.

### Refresh and remove

Local XML imports are snapshots. Remote sources use manual refresh by default. Choose **Refresh now** to update every page using that source, including published pages. **Refresh every 12 hours** enables periodic checks when the source is used by a public entry or enabled site template. **Stop automatic refresh** cancels future checks. Failed requests leave the most recent successful content in place. Safe mode pauses remote access. Removing the administrator's access disables their automatic checks.

The library holds 24 sources. Remove a source from draft content, including templates, saved patterns and Trash, and publish before removing it from the library. Sources live in SQLite. [Backups](../operations/backup.md) include them with automatic checks off. Draft exports carry references only. After transferring a site to a different database, add the sources and select them again.

### Source limits

The parser accepts up to 1 MiB of UTF-8 XML without DTDs. RSS, RDF and Atom items need a title and web link. Plinth uses up to 20 distinct entries in source order, extracts plain text from summaries and excludes enclosures. Remote links can be relative to the source URL. Local files need absolute entry links.

The server accepts direct HTTPS responses on the standard port. It checks the destination addresses before connecting and rejects redirects, private addresses and compressed responses. Use a direct URL or a file if the provider redirects. Operators should restrict outbound traffic at the network boundary as well. See the [OWASP guidance on server-side requests](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).
