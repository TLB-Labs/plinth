# Discussion

Open **Comments** at `/admin/comments` to review submissions. Administrators and editors can approve comments, move them back to pending, mark them as spam, move them to trash, edit text and publish replies. Use **Approve** or **Move to pending** to restore a comment.

## Review a busy queue

From v0.7.0, you can review a burst of comments across multiple pages.

1. Choose a status such as **Pending**. Enter words in **Search comments** to match text or display names. **Exact author name** matches the whole display name. Two readers can use the same name. Email addresses stay private.
2. Choose an **Entry** and **20**, **50** or **100** per page, then **Filter**. The status counts reflect your filters. **Clear filters** returns to the full queue.
3. Choose a bulk action. For particular rows, tick them or use **Select all on page** and choose **Apply**. Changing pages or filters clears those ticks. To act across pages, choose **Review all 150 matches** for a 150-comment queue. That button includes all matching comments regardless of the ticks. For more than 200 matches, it reviews the newest 200. Narrow the filter or work through batches by status.
4. Read the list in the dialog. **Cancel** leaves the queue unchanged. The named action applies to those comments together. New arrivals stay outside that selection. If another moderator changed a reviewed item, refresh and review the selection again.
5. To remove comments permanently, first move them to **Trash**, then choose **Delete permanently** there. Remove replies first or select the trashed replies with their parent. Check the list before confirming. This operation cannot be undone.

## Publication settings

Open **Settings → Discussion** to configure a site. Publish the site to apply the new preferences. The controls follow the [WordPress discussion settings](https://wordpress.org/documentation/article/settings-discussion-screen/). Each page or post can override the site default with a boolean `comments` field. Omitting it uses the defaults in `site.settings.discussion`.

| Setting | Default | Effect |
| --- | --- | --- |
| `posts` | `true` | Enable comments on posts. |
| `pages` | `false` | Enable comments on pages. |
| `loginRequired` | `false` | Require a signed-in Plinth account. Set up the owner account first. |
| `trackbacks` | `false` | Accept incoming Trackbacks for review on entries open to guest comments. |
| `pingbacks` | `false` | Verify incoming links from approved sites and send them to review. |
| `notifyLinks` | `false` | Send a Pingback for new public body links to approved sites. |
| `requireName` | `true` | Ask guests for a name. When optional, blank names appear as **Anonymous**. |
| `requireEmail` | `true` | Require a private guest email. Supplied addresses must still be valid when optional. |
| `threadDepth` | `2` | Allow 1–10 levels, counting a top-level comment as level 1. Choose 1 to disable new replies. |
| `perPage` | `20` | Show 1–100 comments per reader page, including replies. Moderators choose their own queue size. |
| `order` | `newest` | Choose `newest` or `oldest` for top-level comments. Replies follow each parent in chronological order. |
| `moderate` | `true` | Hold comments and replies for review unless a signed-in administrator or editor posts them. |
| `approveReturning` | `false` | Automatically approve a returning account or a consenting guest with an approved comment. |
| `maxLinks` | `0` | Hold comments with at least this many HTTP, HTTPS or www links for review. Choose 1–100 or 0 to turn the rule off. |
| `moderationKeywords` | Empty | Send matches to the pending queue. |
| `blockedKeywords` | Empty | Move matches directly to Trash. A moderator can restore them. |
| `closeAfterDays` | `0` | Stop accepting new comments and replies after 1–3,650 days. Zero disables automatic closure. |

Enter one term per line, up to 4,000 characters per list. Matches ignore case and include partial words in the name, email address or comment. The Trash rule takes priority over the pending queue. Both lists and the link limit apply to returning readers and when general moderation is off. Signed-in administrators and editors can publish directly. Readers see “Thanks. Your comment is awaiting moderation.” in the site language when their comment does not appear immediately. The same message covers held and blocked submissions so the form does not disclose the matching rule. Optional [owner notices](../admin/mail.md#owner-notices) apply only to new pending comments.

Only currently published, public posts and pages qualify. Draft, scheduled, trashed, pending, private and password-protected content has no public discussion. Disabling discussion on an entry hides existing comments and prevents new ones. Reopening it restores approved comments. Automatic closure after a set number of days keeps the thread readable. The age is measured from the scheduled publication date, actual publication date or, for older records, the creation date.

Choose **Reply** beneath a visible comment to respond. **In reply to** jumps to the parent, even on another page. A reply needs an approved parent on the same entry and an approved chain of ancestors. Unapproving or hiding a parent hides the entire branch from public threads, counts, REST, recent comments and feeds. Restoring the parent reveals eligible replies. Reducing the thread limit leaves older conversations intact.

## Incoming Trackbacks

A [Trackback](https://wordpress.org/documentation/article/trackbacks-and-pingbacks/) lets another blog submit a title and excerpt about a post or page. **The sender and claimed link are unverified.** The Trackback receiver never visits the source or sends a notification.

An administrator can turn on **Settings → Discussion → Accept incoming Trackbacks**, save changes and publish the site. Give the other blog the public permalink with `/trackback/` appended, such as `https://example.test/news/spring/trackback/`. Only the current public entry URL works. Archives, the posts index, old permalinks and restricted entries cannot receive Trackbacks. Closing comments or requiring sign-in prevents new Trackbacks. Turning off reception and publishing leaves existing moderation records and approved comments intact.

Review **Comments → Pending** and **Spam**. Every incoming Trackback needs explicit approval, even with automatic approval enabled. Matches against blocked terms in the name, text or stored source go to Spam. The reviewer sees an **Unverified Trackback source** as plain text. Check for personal information or deceptive claims before approving. Approved items display the Trackback label, submitted blog name if present, title and excerpt as ordinary comment text. Readers can reply under the usual rules.

The [WordPress form fields](https://developer.wordpress.org/reference/functions/trackback/) are accepted by `POST` with `application/x-www-form-urlencoded` in UTF-8, up to 16 KiB. Supply an absolute HTTP or HTTPS `url` without credentials (up to 2,048 characters) and a nonempty `title`. The optional fields are `blog_name` and `excerpt`. Plinth extracts plain text and keeps up to 88, 250 and 252 characters for the blog name, title and excerpt respectively. The [XML response](https://github.com/WordPress/WordPress/blob/master/wp-trackback.php) uses `<error>0</error>` for receipt and `<error>1</error>` for rejection. It never reveals the queue or reason an entry is unavailable.

SQLite keeps one normalized source per entry until permanent deletion or erasure, including while in Spam or Trash. Fragments, a trailing slash and query strings are discarded except for a leading numeric WordPress `?p=` or `?page_id=` identifier. URLs that differ only in discarded details count as duplicates. The source field is available in the moderation queue, authenticated REST edit context and private administrator JSON export. Public threads, search, recent comments and RSS omit it. The receiver ignores credentials, guest cookies and submitted email addresses. No account or email is attached, so a request by email cannot identify these records. Review them directly in Comments for removal.

## Send a Trackback

An administrator can tell another blog about a public post or page. Delivery is manual. Publishing a page never sends a Trackback. The operator chooses recipients independently of the incoming Trackback switch and Pingback peers.

1. On the primary [hosted site](../operations/hosting.md), set `PLINTH_TRACKBACK_ORIGINS` to a comma-separated list of up to 20 other public HTTPS origins, such as `https://journal.example,https://studio.example`. Use bare origins without credentials, paths, nonstandard ports or trailing slashes. Restart Plinth. Leave the published **Public URL** empty or set it to `PLINTH_ORIGIN`. Local installations, child sites and safe mode leave sending off.
2. Open **Comments → New Trackback**. Choose the published entry and paste the [Trackback URL](https://developer.wordpress.org/reference/functions/get_trackback_url/) supplied by the other blog. Use an endpoint ending in `/trackback/` or `/wp-trackback.php?p=42` with that post’s numeric ID. A regular article URL will not work.
3. Choose **Review Trackback**. Check the destination, public URL, site name, entry title and optional excerpt. The [form](https://developer.wordpress.org/reference/functions/trackback/) uses plain text from the current release, with up to 88 characters for the site name, 250 for the title and 252 for the excerpt. An empty excerpt stays empty. No draft, body content, author email or browser cookie is sent.
4. **Cancel** leaves the other site untouched. **Send Trackback** submits the information immediately. The recipient can publish it. You cannot withdraw the message from Plinth. If the published information changed, review it again.

Plinth accepts only a direct [XML success response](https://developer.wordpress.org/reference/functions/trackback_response/) within 6.5 seconds and 16 KiB. Receipt does not mean the other site approved the comment. If receipt is uncertain, contact the site owner before trying again. There are no automatic retries. SQLite stores a digest of the published URL and destination to prevent sending a confirmed pair twice. Up to four submissions can run at once, with a maximum of ten attempts per minute per site.

## Pingbacks between approved blogs

[Pingbacks](https://www.hixie.ch/specs/pingback/pingback) let one blog notify another of a link. Both directions start off. Use a primary site with a [hosted HTTPS origin](../operations/hosting.md) and a dedicated list of trusted peers. Review the peers' content and publishing permissions before enabling either direction.

1. Set `PLINTH_PINGBACK_ORIGINS` to the other HTTPS origins, for example `https://journal.example,https://studio.example`. Restart the server. Use up to 20 exact public DNS origins, without a path, credentials, nonstandard port or trailing slash. The site's **Public URL** must be empty or match `PLINTH_ORIGIN`.
2. In **Settings → Discussion → Pingbacks**, review the approved sites. Choose either direction or both and publish the site. Child sites, local mode and safe mode do not exchange pingbacks. Remote publishing clients and incoming Trackbacks have independent switches.
3. For an incoming notification the current public entry must advertise an `X-Pingback` header. This requires open guest comments. The receiver fetches the claimed page on an approved origin and checks for an actual anchor to the entry. Source pages must return UTF-8 HTML directly, up to 1 MiB. Verification checks a link at receipt time. It cannot prove an author's identity or whether a link will stay visible.
4. Review incoming links in **Comments → Pending** or **Spam**. Their label identifies the peer hostname. Reviewers can inspect the normalized source. The title and link label are plain text. The same duplicate, spam, source visibility, storage and removal rules apply as for Trackbacks.
5. For outgoing notifications, add a link in rich text or a Link or Button block in a page or post body. Publish the entry or site. Plinth considers newly published links, including links on subsequent parts of a post. Existing links stay quiet when the setting alone changes. Menus, header and footer links and links generated by HTML, feeds or templates are excluded. A scheduled entry is checked when it becomes public on a running server.

Plinth sends only the two public URLs. A peer must advertise a same-origin endpoint with `X-Pingback` or a `link` element with `rel="pingback"`. Page URLs may include a numeric `?p=` or `?page_id=` query. Other queries and fragments are excluded from transmission. Endpoint queries are unsupported. DNS results must all be public, with no redirects, cookies or credentials. Requests time out after 6.5 seconds. A site behind a reverse proxy should also enforce rate limits at the proxy.

Outgoing work runs separately from publication. Plinth attempts up to 20 new link pairs per release, with 40 in the queue at once. Reopen Discussion for delivery counts since restart. Acceptance means the peer acknowledged the notification or had already registered it. SQLite stores a digest of the accepted pair for duplicate prevention. Pending work is held in memory and stops on shutdown. Failed or skipped items have no automatic retry.

## Discussion blocks and feeds

In the visual editor, choose **Insert** and search for `comment`. Select a block and open **Content** to adjust its options. The editor shows sample content.

| Block | Options |
| --- | --- |
| Latest comments | Display up to 1, 3, 5, 10 or 20 recent approved comments across eligible entries. Toggle dates, excerpts and the site comments RSS link. |
| Comment count | Show a number or include the word “comments”. Optionally link to the thread. |
| Comments link | Choose link text and optionally append the current count. |
| Comments | Set the heading, count, dates and RSS link. Customize the form label and place it before or after the thread. |

Place **Comments** once in the entry or its active single-entry template to replace the automatic thread above the footer. **Comment count**, **Comments link** and **Comments** follow the current entry’s discussion settings. Latest comments can appear elsewhere, including on a homepage with its own discussion turned off.

The static publication contains placeholders. JavaScript loads threads and recent comments as they approach the viewport. Moderation changes appear on the next load without republishing. The reader’s page size and order also apply to the public REST thread.

Subscribe to `/feed/comments` for the whole site or use the **Comments RSS** link on a thread for that entry. RSS follows the published feed size, with a default of 20. Each item links to the specific comment, including on older pages. Erased comments retain their anonymous placeholder in the thread to preserve replies and are excluded from recent comments and RSS.

## Privacy and access

Signed-in comments use the account’s display name and email at submission time. The local editor placeholder always counts as a guest in the public form. Visitors see display names, dates and plain text. Both the public thread and the moderation list omit private email fields. HTML is displayed as text. The server keeps comment data in SQLite until an administrator erases personal data or a moderator deletes a trashed comment.

When returning-reader approval is enabled, guests can opt in to **Remember this browser**. This requires a private email, even if ordinarily optional. The browser receives a random, HttpOnly, SameSite Strict cookie named `plinth_guest`, scoped to `/api/comments` and marked Secure on HTTPS. It expires 90 days after the last opted-in submission. Clear browser cookies or uncheck the box on a later submission to stop using it.

The server checks a digest of the cookie, site origin and normalized email against an approved guest comment submitted within 90 days. An email alone cannot bypass review. The digest stays out of comment exports and public responses. Erasing a comment’s personal data removes its digest too.

An authenticated administrator can download a private JSON export with **Export JSON**. Protect this download like the database. For individual data requests use **Tools → Privacy** and complete [verification](../admin/privacy.md) before exporting or erasing that person's information.

Public comments accept up to 4,000 characters. The server limits public submissions to ten per minute per account or guest network and 120 per minute overall. Trackbacks and Pingbacks each have separate limits of ten requests per network and 120 overall per minute. From v0.6.0 each service keeps its last 24 attempts for new sources in the same minute. IPv6 addresses on one /64 share a network. By default visitors behind one proxy share its address. Starting with v0.2.1 an operator can [enable verified visitor addresses](../operations/hosting.md#visitor-addresses-behind-a-proxy) at a trusted local proxy. IPs are used in memory for throttling and are not saved with comments. Writes under `/api/comments` require the same origin, an `X-Plinth: editor` header and a JSON body. Application passwords used by authorized reviewers can moderate through the [REST edit context](../developers/community-api.md). They cannot use the dashboard endpoints or export personal data.

## Endpoints

| Method and path | Purpose |
| --- | --- |
| `GET /api/comments?pageId=ID&page=1` | Visible entries, viewer display name, sign-in requirement and pagination. |
| `GET /api/comments?pageId=ID&commentId=UUID` | Load the page containing a visible comment. |
| `GET /api/comments/count?pageId=ID` | Public count, including visible replies. Query cards can repeat `pageId` for up to 100 entries to receive a map of eligible counts. |
| `GET /api/comments/latest?limit=5` | Most recent approved comments, with the entry title and direct link. Limit 1–20. |
| `GET /feed/comments` | RSS 2.0 for the site. Add `?pageId=ID` to restrict the feed to one public entry. |
| `POST /api/comments` | Submit `pageId`, `text`, optional `parentId`, guest `name` and `email` as required, and optional guest consent `remember: true`. |
| `GET /api/trackbacks` | Administrator list of eligible public posts and pages and approved recipient origins, when configured. |
| `POST /api/trackbacks` | Administrator review with `action: "preview"`, `pageId` and `endpoint`. After review submit the same choices with `action: "send"` and the returned `token`. Requires a browser session and same-origin editor headers. |
| `POST /api/pingback` | XML-RPC `pingback.ping` only. Requires published opt-in and an approved source. Up to 16 KiB per request, ten requests per source network and 120 total per minute, four concurrent checks. |
| `POST {permalink}/trackback/` | Receive an anonymous form submission when enabled. The final slash is optional. |
| `GET /api/comments/manage?status=all&page=1` | Moderator queue with filtered counts, entry choices and up to 200 matching IDs when results span multiple pages. Optional filters are `search`, `author` (exact display name), `pageId` and `perPage` (20, 50 or 100). |
| `POST /api/comments/manage` | For status changes or deletion, send `action`, up to 200 `ids` and `preview: true`. Review the returned comments and submit the same action and IDs with the returned `revision`, omitting `preview`. A revision is required above 20 items. For `edit` or `reply`, send `id` and `text`. |
| `GET /api/comments/export` | Administrator download of all comment records, including email. |
