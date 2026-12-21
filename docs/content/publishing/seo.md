# Search previews and structured data

Use **SEO** in page or post settings to see how a link could look in search results or on a social network. The previews and checks run in Plinth. Nothing is submitted to an external service.

## Set the publisher

1. In **Settings → General**, check **Site name**, **Tagline** and **Site logo**. For **Public URL**, enter the site address, such as `https://studio.example`, without a path. Leave it blank to use the server address.
2. Under **Search identity**, choose **Organisation** or **Person**. Enter a **Publisher name** if it differs from the site name. For example, a journal called *Tide Table* might have an individual publisher.
3. Choose a **Default sharing image** and enter a **Sharing image description** if you want a picture for pages without featured images. Use a library image you can share publicly. Leave it empty to omit the image on those pages.
4. Choose **Save changes**. Use **Publish site** when you are ready to release site settings. Publishing one entry uses the site's previously released settings.

## Prepare an entry

1. Open **Pages** in the builder. Use the menu beside the page or post title to open its settings. In the dashboard you can also open an entry's settings from its actions menu.
2. Under **General**, check the title, URL slug and excerpt. Choose **Set featured image** and describe the picture in **Image description**. For a post, check the author and publication date under **Publishing**.
3. Open **SEO**. **Search preview** shows the proposed address, title and description. Plinth includes the parent path for a child page and applies your [permalink structure](publishing.md#create-content) to posts.
4. Try a **Search title** such as *Open studio day · Forma Studio*. Leave it blank to combine the entry title with the site name. A search title leaves the heading on the page alone.
5. In **SEO description**, write a useful summary such as *Visit the drawing room, meet the architects and walk through our new courtyard garden.* A blank description uses the excerpt, then an extract from the content.
6. Switch to **Social share**. Check the picture, title and description together. An entry's featured image and its description take precedence over the site default. The default only affects sharing cards. Return to **General** to replace the picture or edit its description.
7. Review **Publishing checks**. These highlight issues such as duplicate titles among entries you can edit, missing image descriptions and text cut off in the preview. Character counts describe the displayed text. Search engines and social networks choose their own layouts and can change or shorten the text.
8. Choose **Save**, then [publish](publishing.md#visibility-and-releases) when ready. An entry still in draft or scheduled for the future stays out of the public sitemap.

If a chart, map or form is the main content, write an excerpt or SEO description. Automatic extracts skip plugin fields such as chart labels and form introductions. Add a paragraph with the key information so readers can also find it in site search and full-text feeds.

When **Your latest posts** replaces the home page, the listing uses its own heading and the site tagline. Return to **A static page** under **Settings → Reading** to use that page's saved search title, summary and featured image.

## Review search language and sharing

Expand **Focus phrase** and enter words a reader might search for, such as *open studio*. Plinth checks whether those words appear together in the search title, description and entry text, ignoring case and extra spaces. A listing has no individual body to check. The saved phrase is an editorial note. It stays out of public HTML and search metadata. Use natural language and keep alternatives that read better. These checks do not predict rankings.

Under **Sharing text**, try a **Social title** like *Come behind the studio doors* and a **Social description** with the event date. Select **Social share** to see the result. These fields change the Open Graph text, leaving the page heading and search result alone. Clear either field to reuse its search equivalent.

## Choose the preferred address

Leave **Canonical URL** blank for an original entry. Its preferred address then follows future slug and permalink changes. If you republish a story from another publication, enter the full HTTP or HTTPS address of the original. Omit credentials and any `#fragment`. A fixed address stays in place until you change or clear it.

A canonical preference leaves the copy accessible at its own address. Plinth uses the preferred address for the canonical link and the social URL. A copy pointing elsewhere drops out of the sitemap and gets no separate structured data. Later pages of a multi-page entry keep their own addresses. See [Google's guidance on canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).

## Control indexing and links

| Choice | Effect after publication |
| --- | --- |
| Neither box checked | Search engines may index the entry and follow its links. |
| **Discourage search engines from indexing this entry** | Adds `noindex` and excludes the entry from `/sitemap.xml` and structured data. |
| **Ask search engines not to follow links on this entry** | Adds `nofollow`. The entry can still be indexed and included in the sitemap. |
| Both boxes checked | Sends both instructions. Older entries with indexing disabled retain both until you change them. |

**Settings → Reading** can discourage indexing across the entire site. This overrides entry settings, requests `noindex, nofollow`, blocks crawling in `/robots.txt` and leaves the sitemap empty. A crawler blocked by `robots.txt` may never read the page instructions. See [Google's robots guidance](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag).

**Use [Private or Password protected](publishing.md#visibility-and-releases) for restricted content.** An indexing preference leaves a public entry available to visitors, on-site search and relevant feeds. Direct media addresses remain public.

## Check the published result

Open the published address and view the page source. Look for `rel="canonical"`, the description, Open Graph sharing fields and `application/ld+json`. Compare the preferred address with `/sitemap.xml`. A signed-in draft preview always discourages indexing and omits structured data.

An empty description is omitted. Later pages in an archive or a split entry have their page number in the browser title. A missing page has no canonical link. A site with no user accounts omits the temporary local administrator from the article author field.

Plinth writes linked JSON-LD into eligible public pages during publication. A `WebSite` points to the publisher. A `WebPage` describes an entry, and `CollectionPage` describes listings. A post also has a `BlogPosting` linked to the page, with the actual post title, public author and archive link, dates and featured image when available. Search results, errors and protected entries omit this data.

These fields help crawlers interpret the publication. A particular result format is never guaranteed. Read more about [site names](https://developers.google.com/search/docs/appearance/site-names), [organisations](https://developers.google.com/search/docs/appearance/structured-data/organization) and [articles](https://developers.google.com/search/docs/appearance/structured-data/article).
