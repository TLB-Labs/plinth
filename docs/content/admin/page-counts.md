# Page views

Plinth can count requests for public pages on your own server. Counting starts **off** and works independently of the [cookie banner and Google Tag Manager](consent.md). If you use v0.1.1, [run Plinth from source](../start/quickstart.md#work-on-plinth-itself) for this feature. Use the report to see which paths received the most views and how daily totals changed. A view is a request, so one reader can contribute several views. Automated requests can also count.

Watch the [festival workshop](../tutorials/low-signal.md#give-festival-visitors-a-choice) to see one visitor generate three page views while changing cookie choices.

## Start counting

1. As an administrator, open **Settings → Privacy → Page views**.
2. Select **Count views of public pages** and choose **Save changes**. The switch belongs to the draft. **Counting off** or **Counting on** shows the published setting.
3. In **Dashboard**, choose **Publish site** and confirm the release. Only an administrator can publish a change to this preference. Publishing one entry leaves the existing site preference in place.
4. Open two different pages on the published site. Return to **Settings → Privacy** and choose **Refresh counts**. Previewing a draft leaves the report unchanged.

## Read the report

**Today**, **Last 7 days** and **Last 30 days** include the current day. The day changes at midnight UTC, regardless of the site's time zone. The bars run from oldest to newest. Expand **Daily views (UTC)** for the exact numbers, with the newest day first.

**Top public paths** shows up to ten paths in order of views over the last 30 days. The home page is `/`. A path that is no longer public drops out of the list. Its previous views still contribute to daily totals until they expire.

Plinth counts a successful `GET` when it serves a published public HTML document with status `200`. This includes static archives. A link such as `/visit?campaign=spring` counts under `/visit`. The counter ignores the query string.

Search results, redirects, errors, admin screens, previews, private pages, password-protected pages, feeds and assets are excluded. Requests that receive a `304` cache response and views served entirely from a browser or proxy cache are also excluded. Treat totals as a guide to activity.

## Storage and clearing

The counter saves only the UTC day, public path and total in the site's SQLite database. It sets no cookies, runs no visitor script and stores no visitor identifier, IP address, browser details or referring URL. Public paths can contain names, so choose slugs with care. Review the [privacy policy](privacy.md) and any separate hosting or proxy logs for your site.

Plinth batches updates for up to 15 seconds and flushes them when you refresh the report or shut down normally. An abrupt stop can lose recent views. Plinth keeps today and the previous 29 UTC days. It removes expired rows at the day boundary or when the server next starts.

- To stop counting, untick **Count views of public pages**, save and publish the site. Previous totals remain until they expire.
- To remove totals immediately, choose **Clear counts** and confirm. This clears stored and pending counts for the whole site. If counting is still on, the next qualifying view starts a new total. Existing [backups](../operations/backup.md) may retain earlier counts.
